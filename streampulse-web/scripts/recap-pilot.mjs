/** Build-only, reviewed aggregate snapshots. No network, chat text or scoring engine. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { differingFacts, distinctFacts, MIN_DISTINCT_FACTS, usualFacts, USUAL_MIN_STREAMS, USUAL_ZONES } from './usual-times.mjs'
import { filesUnder, isDocument, ownPicture } from './data-pages.mjs'
import { renderUsualSummary, usualMetadata, usualStructuredData } from './usual-page.mjs'

export const SITE_ORIGIN = 'https://streampulse.stream'
export const FALLBACK_PATH = '/analytics-fallback'
const LOGIN = /^[a-z0-9_]{1,25}$/
const ID = /^\d{1,30}$/
const RESERVED = new Set(['hub', 'emotes', 'streams', 'explore', 'moments', 'newsroom', 'settings'])
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
const BUILD_TIME_FILE = '.recap-pilot-build-time.local'
const AVATAR_URL = /^https:\/\/static-cdn\.jtvnw\.net\/jtv_user_pictures\/[A-Za-z0-9._-]+\.(?:png|jpe?g|webp)$/
const RECAP_PICTURE_HOSTS = ['twitch', 'seventv', 'ffz', 'bttv']
/** Twitch's seek-bar preview for a replay: sheets of 5 by 10 frames, 220 by 124 px each. */
const SHEET = { columns: 5, rows: 10 }
const SHEET_URL = /^https:\/\/[a-z0-9]+\.cloudfront\.net\/[\w-]+\/storyboards\/(\d+)-high-\d+\.jpg$/
// The hero shows the picture at 48 CSS px (144 device px at 3x): Twitch's 150x150 rendition is enough, and a
// 300x300 PNG is 3-5x its bytes (Kai Cenat 155 KB vs 50 KB). Same rule as src/lib/twitchProfileImage.ts.
const AVATAR_RENDITION = /^(https:\/\/static-cdn\.jtvnw\.net\/[^?#]*-profile_image-)(\d{2,4})x\2(\.(?:png|jpe?g|webp))$/i
export function heroAvatarUrl(url, size = 150) {
  const match = AVATAR_RENDITION.exec(url)
  return match && Number(match[2]) > size ? `${match[1]}${size}x${size}${match[3]}` : url
}
const EMOTE_PROVIDERS = new Set(['twitch', 'seventv', 'ffz', 'bttv'])
export const PROVIDER_LABELS = { twitch: 'Twitch', seventv: '7TV', ffz: 'FFZ', bttv: 'BTTV' }
/** Every page is checked by a person, so the list stays as long as one person can keep checked. */
export const MAX_PAGES = 60
const PAGE_KEYS = ['kind', 'login', 'streamId', 'displayName', 'avatarUrl', 'game', 'title', 'description', 'summary', 'startedAt', 'durationSeconds', 'nonMissingRollupMinutes', 'coverage', 'moments', 'topEmotes', 'review', 'replay', 'channelSample', 'broadcastStats', 'usual']

function fail(message) { throw new Error(`Recap pilot: ${message}`) }
function record(value, label, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`)
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`${label}: unsupported field ${key}`)
}
function text(value, label, maximum = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) fail(`${label} must be nonempty bounded text`)
  return value.trim()
}
function integer(value, label, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum) fail(`${label} must be a nonnegative safe integer`)
}
function signedInteger(value, label) {
  if (!Number.isSafeInteger(value)) fail(`${label} must be a safe integer`)
}
function date(value, label) {
  if (typeof value !== 'string' || !ISO.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 19) !== value.slice(0, 19)) fail(`${label} must be a UTC timestamp`)
}

/**
 * `usual`: the last four weeks' ended streams, from which the page says when a channel usually goes live
 * (scripts/usual-times.mjs). Every sentence on the page is worked out from these totals, never typed in.
 */
function validateUsual(page, label, now) {
  const usual = page.usual
  record(usual, `${label}.usual`, ['streams', 'emotes', 'emotesUnsettled', 'emotesPartial', 'timeZone', 'madeUp'])
  if (page.kind !== 'channel' || !page.channelSample) fail(`${label}: usual needs a channel page with its last stream in channelSample`)
  if (!Array.isArray(usual.streams) || usual.streams.length > 80) fail(`${label}.usual.streams must be a list of at most 80 streams`)
  const ids = new Set()
  for (const stream of usual.streams) {
    record(stream, `${label}.usual.stream`, ['streamId', 'startedAt', 'durationSeconds', 'measuredMinutes', 'messages', 'averageViewers', 'hourlyRates'])
    if (typeof stream.streamId !== 'string' || !ID.test(stream.streamId) || ids.has(stream.streamId)) fail(`${label}: invalid or repeated usual streamId`)
    ids.add(stream.streamId)
    date(stream.startedAt, 'usual.startedAt')
    for (const key of ['durationSeconds', 'measuredMinutes', 'messages']) integer(stream[key], `usual.${key}`)
    if (stream.averageViewers !== undefined) integer(stream.averageViewers, 'usual.averageViewers')
    if (stream.measuredMinutes > Math.ceil(stream.durationSeconds / 60)) fail(`${label}: usual measured minutes exceed the stream`)
    if (!Array.isArray(stream.hourlyRates) || stream.hourlyRates.length > Math.ceil(stream.durationSeconds / 3600)) fail(`${label}: usual.hourlyRates runs past the stream`)
    for (const rate of stream.hourlyRates) integer(rate, 'usual.hourlyRates')
    if (Date.parse(stream.startedAt) + stream.durationSeconds * 1000 > Date.parse(page.review.reviewedAt)) fail(`${label}: a usual stream had not ended at its review`)
  }
  if (!Array.isArray(usual.emotes) || usual.emotes.length < 1 || usual.emotes.length > 5) fail(`${label}.usual.emotes must have 1-5 emotes`)
  for (const emote of usual.emotes) {
    record(emote, `${label}.usual.emote`, ['code', 'count', 'services', 'imageUrl'])
    text(emote.code, 'usual emote code', 100)
    integer(emote.count, 'usual emote count')
    // One name can come from several services. Each says how much of the count is its own, and the parts are the whole.
    if (!Array.isArray(emote.services) || !emote.services.length) fail(`${label}: ${emote.code} needs the services its count comes from`)
    for (const service of emote.services) {
      record(service, `${label}.usual.emote.service`, ['provider', 'count'])
      integer(service.count, 'usual emote service count')
      if (!service.count) fail(`${label}: ${emote.code} names a service that counted none of it`)
      if (!EMOTE_PROVIDERS.has(service.provider)) fail(`${label}: unsupported usual emote provider ${service.provider}`)
    }
    if (new Set(emote.services.map(service => service.provider)).size !== emote.services.length) fail(`${label}: ${emote.code} names one service twice`)
    if (emote.services.some((service, index) => index && service.count > emote.services[index - 1].count)) fail(`${label}: ${emote.code}'s services must run from most to least`)
    if (emote.services.reduce((sum, service) => sum + service.count, 0) !== emote.count) fail(`${label}: ${emote.code}'s services do not add up to its count`)
    if (emote.imageUrl !== undefined && !emote.services.some(service => ownPicture(service.provider, emote.imageUrl))) fail(`${label}: usual emote imageUrl must be the service's own picture`)
  }
  const named = usual.emotes.map(emote => emote.code.toLowerCase())
  if (usual.emotesUnsettled !== undefined) {
    // Names that could belong in the list, but whose saved counts can't be trusted. Nothing may then claim to be the most used.
    if (!Array.isArray(usual.emotesUnsettled) || usual.emotesUnsettled.length < 1 || usual.emotesUnsettled.length > 10) fail(`${label}.usual.emotesUnsettled must name 1-10 emotes`)
    for (const code of usual.emotesUnsettled) named.push(text(code, 'uncounted emote code', 100).toLowerCase())
    for (const key of ['title', 'description', 'summary']) if (/\bmost[- ]used emote|\b(?:used|counted) most\b/i.test(page[key] ?? '')) fail(`${label}.${key}: can't name a most used emote while some have no count`)
  }
  if (new Set(named).size !== named.length) fail(`${label}: a usual emote is named twice`)
  if (typeof usual.emotesPartial !== 'boolean') fail(`${label}.usual.emotesPartial must say whether the emote counts are partial`)
  if (usual.timeZone !== undefined && !Object.hasOwn(USUAL_ZONES, usual.timeZone)) fail(`${label}: unsupported usual.timeZone`)
  if (usual.madeUp !== undefined && usual.madeUp !== true) fail(`${label}: usual.madeUp marks a demo page`)
  const facts = usualFacts(usual.streams, { now, timeZone: usual.timeZone })
  if (!facts) fail(`${label}: usual needs ${USUAL_MIN_STREAMS} ended streams in 28 days with 90% of their minutes measured`)
  if (facts.last.streamId !== page.channelSample.streamId || facts.last.messages !== page.channelSample.messages) fail(`${label}: channelSample must be the newest usual stream`)
  return { ...usual, facts }
}

/**
 * The draft gate: 60 stream minutes or 30 measured ones, honest coverage, and the stream's own top 3 moments.
 * Once a review window ends, the page stays published as a dated archive (owner decision 2026-12-04).
 * `localOnlyFrom`: pages at this index and after come from a local demo manifest (RECAP_PILOT_LOCAL_EXTRA). They
 * need no approval, pass every other rule, and are marked localOnly: noindex, out of the sitemap and the lists.
 */
export function validatePilot(input, { now = new Date(), localOnlyFrom = Infinity } = {}) {
  record(input, 'manifest', ['schemaVersion', 'pages'])
  if (input.schemaVersion !== 1 || !Array.isArray(input.pages) || input.pages.length > MAX_PAGES) fail(`expected schemaVersion 1 and at most ${MAX_PAGES} pilot pages`)
  const paths = new Set()
  const summaries = new Set()
  const titles = new Set()
  const descriptions = new Set()
  const pages = input.pages.map((page, index) => {
    const label = `pages[${index}]`
    record(page, label, PAGE_KEYS)
    if (!['channel', 'stream'].includes(page.kind) || (typeof page.login !== 'string' || !LOGIN.test(page.login)) || RESERVED.has(page.login)) fail(`${label}: invalid kind or login`)
    if (page.kind === 'stream' ? (typeof page.streamId !== 'string' || !ID.test(page.streamId)) : page.streamId !== undefined) fail(`${label}: invalid stream identity`)
    for (const key of ['displayName', 'title', 'description', 'summary']) text(page[key], `${label}.${key}`, key === 'summary' ? 4000 : 320)
    if (page.avatarUrl !== undefined) {
      const avatar = text(page.avatarUrl, `${label}.avatarUrl`, 300)
      if (!AVATAR_URL.test(avatar)) fail(`${label}: avatarUrl must be a Twitch static-cdn profile image URL`)
    }
    if (page.game !== undefined) text(page.game, `${label}.game`, 200)
    date(page.startedAt, `${label}.startedAt`)
    integer(page.durationSeconds, `${label}.durationSeconds`)
    integer(page.nonMissingRollupMinutes, `${label}.nonMissingRollupMinutes`)
    if (page.nonMissingRollupMinutes > Math.ceil(page.durationSeconds / 60)) fail(`${label}: measured minutes exceed stream duration`)
    if (page.durationSeconds < 3600 && page.nonMissingRollupMinutes < 30) fail(`${label}: insufficient measured duration`)
    if (page.broadcastStats !== undefined) {
      if (page.channelSample !== undefined) fail(`${label}: conflicting broadcast measurements`)
      record(page.broadcastStats, `${label}.broadcastStats`, ['messages', 'peakPerMinute'])
      const { messages, peakPerMinute } = page.broadcastStats
      integer(messages, 'broadcastStats.messages')
      integer(peakPerMinute, 'broadcastStats.peakPerMinute')
      if (peakPerMinute > messages || messages > peakPerMinute * page.nonMissingRollupMinutes) fail(`${label}: broadcast figures disagree`)
    }
    if (page.channelSample !== undefined) {
      const sample = page.channelSample
      record(sample, 'channelSample', ['streamId', 'firstMinuteOffsetSeconds', 'messages', 'peakPerMinute', 'totalEmoteUses', 'peakViewers', 'activityBins', 'recentStreams'])
      if (page.kind !== 'channel' || typeof sample.streamId !== 'string' || !ID.test(sample.streamId)) fail('channelSample must identify a broadcast on a channel page')
      for (const key of ['firstMinuteOffsetSeconds', 'messages', 'peakPerMinute']) {
        if (!Number.isSafeInteger(sample[key]) || sample[key] < 0) fail(`invalid channelSample ${key}`)
      }
      const measured = page.nonMissingRollupMinutes
      const windowMinutes = Math.ceil((page.durationSeconds - sample.firstMinuteOffsetSeconds) / 60)
      if (!Number.isSafeInteger(measured) || measured < 1 || measured > windowMinutes ||
        sample.peakPerMinute > sample.messages || sample.messages > sample.peakPerMinute * measured) fail('channelSample measurements disagree')
      if (sample.totalEmoteUses !== undefined && (!Number.isSafeInteger(sample.totalEmoteUses) || sample.totalEmoteUses < 0)) fail('invalid channelSample totalEmoteUses')
      if (sample.peakViewers !== undefined && (!Number.isSafeInteger(sample.peakViewers) || sample.peakViewers < 1)) fail('invalid channelSample peakViewers')
      if (sample.activityBins !== undefined) {
        if (!Array.isArray(sample.activityBins) || sample.activityBins.length < 12 || sample.activityBins.length > 48) fail('channelSample.activityBins must have 12-48 bins')
        let maxBin = 0
        for (const bin of sample.activityBins) {
          if (!Number.isSafeInteger(bin) || bin < 0 || bin > sample.peakPerMinute) fail('channelSample.activityBins value out of range')
          if (bin > maxBin) maxBin = bin
        }
        if (sample.peakPerMinute > 0 && maxBin !== sample.peakPerMinute) fail('channelSample.activityBins maximum must equal channelSample.peakPerMinute')
      }
      if (sample.recentStreams !== undefined) {
        if (!Array.isArray(sample.recentStreams) || sample.recentStreams.length < 1 || sample.recentStreams.length > 6) fail('channelSample.recentStreams must have 1-6 broadcasts')
        const recentIds = new Set()
        for (const item of sample.recentStreams) {
          record(item, `${label}.channelSample.recentStreams`, ['streamId', 'startedAt', 'durationSeconds', 'messages', 'peakViewers', 'game'])
          if (typeof item.streamId !== 'string' || !ID.test(item.streamId)) fail('invalid recentStreams streamId')
          if (recentIds.has(item.streamId)) fail(`${label}: duplicate recentStreams streamId ${item.streamId}`)
          recentIds.add(item.streamId)
          date(item.startedAt, 'recentStreams.startedAt')
          integer(item.durationSeconds, 'recentStreams.durationSeconds')
          integer(item.messages, 'recentStreams.messages')
          if (item.streamId === sample.streamId && item.messages !== sample.messages) {
            fail(`${label}: featured recentStreams message total (${item.messages}) disagrees with channelSample.messages (${sample.messages})`)
          }
          if (item.peakViewers !== undefined) integer(item.peakViewers, 'recentStreams.peakViewers')
          if (item.game !== undefined) text(item.game, 'recentStreams.game', 200)
        }
      }
    }
    record(page.coverage, `${label}.coverage`, ['state', 'description'])
    if (!['complete', 'partial'].includes(page.coverage.state)) fail(`${label}: unknown coverage cannot qualify`)
    text(page.coverage.description, `${label}.coverage.description`)
    // The stream's own top 3 (owner decision 2026-11-05): at least three measured moments, ranked within
    // that stream. It replaces "three moments scoring 70+ or a documented peak chat threshold", which no
    // sampled stream passed. Scores are relative to the stream, so no absolute score is required.
    if (!Array.isArray(page.moments) || page.moments.length < 3 || page.moments.length > 20) fail(`${label}: needs the stream's top 3 measured moments (3-20 moments)`)
    const offsets = new Set()
    for (const moment of page.moments) {
      record(moment, `${label}.moment`, ['offsetSeconds', 'score', 'chatCount', 'emoteCount', 'topEmotes'])
      integer(moment.offsetSeconds, `${label}.moment.offsetSeconds`, page.durationSeconds)
      if (page.channelSample && (moment.offsetSeconds < page.channelSample.firstMinuteOffsetSeconds || moment.offsetSeconds >= page.durationSeconds)) fail('channelSample moment outside measured window')
      integer(moment.score, `${label}.moment.score`, 100)
      if (offsets.has(moment.offsetSeconds)) fail(`${label}: duplicate moment offset`)
      offsets.add(moment.offsetSeconds)
      for (const key of ['chatCount', 'emoteCount']) if (moment[key] !== undefined) integer(moment[key], `${label}.moment.${key}`)
      if (moment.topEmotes !== undefined) {
        if (!Array.isArray(moment.topEmotes) || moment.topEmotes.length < 1 || moment.topEmotes.length > 3) fail(`${label}.moment.topEmotes must have 1-3 emotes`)
        const seenMomentEmotes = new Set()
        let momentTopSum = 0
        for (const em of moment.topEmotes) {
          record(em, `${label}.moment.topEmote`, ['code', 'count'])
          const code = text(em.code, 'moment emote code', 100)
          if (seenMomentEmotes.has(code)) fail(`${label}: duplicate moment topEmote ${code}`)
          seenMomentEmotes.add(code)
          integer(em.count, 'moment emote count')
          if (moment.emoteCount !== undefined && em.count > moment.emoteCount) fail(`${label}: moment topEmote count exceeds moment.emoteCount`)
          momentTopSum += em.count
        }
        if (moment.emoteCount !== undefined && momentTopSum > moment.emoteCount) fail(`${label}: moment topEmotes sum exceeds moment.emoteCount`)
      }
    }
    if (!Array.isArray(page.topEmotes) || !page.topEmotes.length || page.topEmotes.length > 10) fail(`${label}: requires measured top emotes`)
    let listedEmoteSum = 0
    const seenTopEmotes = new Set()
    for (const emote of page.topEmotes) {
      record(emote, `${label}.emote`, ['code', 'count', 'provider'])
      const code = text(emote.code, 'emote code', 100)
      if (seenTopEmotes.has(code)) fail(`${label}: duplicate topEmotes code ${code}`)
      seenTopEmotes.add(code)
      integer(emote.count, 'emote count')
      listedEmoteSum += emote.count
      if (emote.provider !== undefined && !EMOTE_PROVIDERS.has(emote.provider)) fail(`${label}: unsupported emote provider ${emote.provider}`)
    }
    if (page.channelSample?.totalEmoteUses !== undefined && page.channelSample.totalEmoteUses < listedEmoteSum) {
      fail(`${label}: channelSample.totalEmoteUses is smaller than listed topEmotes sum`)
    }
    record(page.review, `${label}.review`, ['approved', 'reviewedAt', 'expiresAt', 'sourceUrl', 'notes'])
    const localOnly = index >= localOnlyFrom
    if (page.review.approved !== true && !localOnly) fail(`${label}: manual review is required`)
    date(page.review.reviewedAt, 'reviewedAt')
    date(page.review.expiresAt, 'review expiresAt')
    if (Date.parse(page.review.expiresAt) <= Date.parse(page.review.reviewedAt)) fail(`${label}: review ends before it starts`)
    if (page.channelSample && Date.parse(page.startedAt) + page.durationSeconds * 1000 > Date.parse(page.review.reviewedAt)) fail('channelSample ends after its review')
    if (Date.parse(page.review.reviewedAt) > now.getTime()) fail(`${label}: review is future-dated`)
    text(page.review.notes, 'review notes')
    const source = new URL(page.review.sourceUrl)
    const sourcePath = page.kind === 'stream' ? `/v1/portal/analytics/streams/${page.streamId}/recap` : `/v1/portal/analytics/channels/${page.login}/live`
    if (source.origin !== 'https://api.streampulse.stream' || source.pathname !== sourcePath || source.username || source.password || source.search || source.hash) fail(`${label}: source must match this sanitized portal analytics identity`)
    if (page.replay !== undefined) {
      record(page.replay, `${label}.replay`, ['state', 'vodId', 'alignmentOffsetSeconds', 'durationSeconds', 'checkedAt', 'expiresAt'])
      if (!['available', 'unavailable'].includes(page.replay.state)) fail(`${label}: invalid replay state`)
      if (page.replay.state === 'available') {
        if (typeof page.replay.vodId !== 'string' || !ID.test(page.replay.vodId)) fail(`${label}: replay needs exact VOD identity and alignment`)
        signedInteger(page.replay.alignmentOffsetSeconds, `${label}.replay.alignmentOffsetSeconds`)
        integer(page.replay.durationSeconds, 'VOD duration')
        date(page.replay.checkedAt, 'replay checkedAt')
        date(page.replay.expiresAt, 'replay expiresAt')
        if (Date.parse(page.replay.checkedAt) > now.getTime() || Date.parse(page.replay.expiresAt) <= Date.parse(page.replay.checkedAt)) fail(`${label}: invalid replay verification window`)
      } else if (Object.keys(page.replay).some(key => key !== 'state')) fail(`${label}: unavailable replay must not carry a VOD capability`)
    }
    const path = `/analytics/${page.login}${page.kind === 'stream' ? `/${page.streamId}` : ''}`
    if (paths.has(path) || summaries.has(page.summary.trim()) || titles.has(page.title.trim()) || descriptions.has(page.description.trim())) fail(`${label}: duplicate path or explanatory summary`)
    paths.add(path); summaries.add(page.summary.trim()); titles.add(page.title.trim()); descriptions.add(page.description.trim())
    // Owner decision 2026-12-04 ("Keep, as archives"): after the review window the page stays up as an
    // archived snapshot. Only its live links go: the replay actions and the timeline link.
    const archived = Date.parse(page.review.expiresAt) <= now.getTime()
    const replay = !archived && page.replay?.state === 'available' && Date.parse(page.replay.expiresAt) > now.getTime() ? page.replay : null
    const usual = page.usual === undefined ? undefined : validateUsual(page, label, now)
    const result = { ...page, path, replay, archived, ...(usual ? { usual } : {}), ...(localOnly ? { localOnly: true } : {}) }
    return usual ? { ...result, ...usualMetadata(result) } : result
  })
  // Pages with swapped numbers are not worth a search result: each must differ from every other one.
  const usualPages = pages.filter(page => page.usual)
  usualPages.forEach((page, index) => {
    for (const other of usualPages.slice(index + 1)) {
      const facts = [page, other].map(({ usual }) => distinctFacts(usual.facts, usual.emotes[0].code))
      if (differingFacts(...facts) < MIN_DISTINCT_FACTS) fail(`${page.path} and ${other.path}: fewer than ${MIN_DISTINCT_FACTS} facts differ`)
    }
  })
  return pages.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}

export function readPilot(path, options) { return validatePilot(JSON.parse(readFileSync(path, 'utf8')), options) }

/** The environment variable that adds a local demo manifest's pages, marked localOnly (never set for a deploy). */
export const LOCAL_EXTRA_ENV = 'RECAP_PILOT_LOCAL_EXTRA'
export function loadPilot(root, { now = new Date(), localExtra = process.env[LOCAL_EXTRA_ENV] } = {}) {
  const manifest = JSON.parse(readFileSync(join(root, 'content', 'recap-pilot.json'), 'utf8'))
  if (!localExtra) return validatePilot(manifest, { now })
  const extra = JSON.parse(readFileSync(localExtra, 'utf8'))
  record(extra, 'local extra manifest', ['schemaVersion', 'pages'])
  if (extra.schemaVersion !== 1 || !Array.isArray(extra.pages) || !Array.isArray(manifest.pages)) fail('local extra manifest: expected schemaVersion 1 and a pages list')
  // A draft for an address that already has a reviewed page takes its place, so a rewrite can be read before it is approved.
  const address = page => `${page?.login}/${page?.streamId ?? ''}`
  const drafted = new Set(extra.pages.map(address))
  const kept = manifest.pages.filter(page => !drafted.has(address(page)))
  return validatePilot({ schemaVersion: 1, pages: [...kept, ...extra.pages] }, { now, localOnlyFrom: kept.length })
}

export function preparePilot(root, { now = new Date(), build = false, localExtra = process.env[LOCAL_EXTRA_ENV], emotePages = {} } = {}) {
  const pages = loadPilot(root, { now, localExtra })
  writeRuntimeManifests(root, pages, emotePages)
  if (build) writeFileSync(join(root, BUILD_TIME_FILE), `${now.toISOString()}\n`)
  return pages
}

export function readBuildPilot(root, { localExtra = process.env[LOCAL_EXTRA_ENV] } = {}) {
  const timestamp = readFileSync(join(root, BUILD_TIME_FILE), 'utf8').trim()
  date(timestamp, 'build time')
  return loadPilot(root, { now: new Date(timestamp), localExtra })
}

/** Why a production deploy must not run: the local demo switch is set, or the generated files carry a local page. */
export function localOnlyDeployBlockers(webRoot, env = process.env) {
  const blockers = env[LOCAL_EXTRA_ENV] ? [`${LOCAL_EXTRA_ENV} is set; local draft pages are for local demos only`] : []
  const generated = join(webRoot, 'src', 'generated', 'recap-page-paths.json')
  if (existsSync(generated)) {
    const local = JSON.parse(readFileSync(generated, 'utf8')).filter(entry => entry?.localOnly === true).map(entry => entry.path)
    if (local.length) blockers.push(`src/generated/recap-page-paths.json lists local draft pages: ${local.join(', ')}`)
  }
  // A document at an address nobody approved is a draft, whether or not it is marked as one.
  const approved = approvedRecapFiles(webRoot)
  const rendered = join(webRoot, 'dist', '_recap-pages')
  const local = filesUnder(rendered).filter(file => isDocument(file) && (!approved.has(relative(join(webRoot, 'dist'), file).replaceAll('\\', '/')) || readFileSync(file, 'utf8').includes('data-local-candidate')))
  if (local.length) blockers.push(`dist/_recap-pages holds ${local.length} unapproved page(s): ${local.slice(0, 5).map(file => relative(rendered, file).replaceAll('\\', '/')).join(', ')}. Delete dist and build again`)
  return blockers
}

/** The document a page is written to, under dist. */
export const recapFile = page => `_recap-pages/${page.login}${page.kind === 'stream' ? `/${page.streamId}` : ''}/index.html`
function approvedRecapFiles(webRoot) {
  const manifest = join(webRoot, 'content', 'recap-pilot.json')
  return new Set(existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')).pages.filter(page => page?.review?.approved === true).map(recapFile) : [])
}

export function metadataForPage(page) {
  return { title: page.title, description: page.description, canonicalPath: page.path, robots: page.localOnly ? 'noindex,nofollow' : 'index,follow' }
}
/** The page heading: the title without the brand suffix, which belongs in the tab title only. */
export function recapHeading(page) {
  return page.heading ?? page.title.replace(/\s+[—–-]\s+StreamPulse$/, '')
}
// Keep the index independent of editorial wording, including the order of peaks and totals.
function chatTotals(page) {
  const stats = page.channelSample ?? page.broadcastStats
  if (!stats) fail(`${page.path}: /recaps needs broadcastStats for a page without channelSample`)
  return { messages: stats.messages, peakPerMinute: stats.peakPerMinute }
}
/** Where the broadcast was measured, for the strip on /recaps. A broadcast recap kept no gap positions. */
function recapStrip(page) {
  const sample = page.channelSample
  const featured = sample?.recentStreams?.find(stream => stream.streamId === sample.streamId)
  const recordedSeconds = sample ? featured?.durationSeconds ?? null : page.durationSeconds
  const measuredFromSeconds = sample?.firstMinuteOffsetSeconds ?? 0
  return {
    lengthSeconds: Math.max(page.durationSeconds, recordedSeconds ?? 0),
    recordedSeconds,
    measuredFromSeconds,
    measuredToSeconds: sample ? measuredFromSeconds + page.nonMissingRollupMinutes * 60 : page.durationSeconds,
    gapsKept: Boolean(sample) || page.coverage.state === 'complete',
    ...(sample?.activityBins ? { bins: sample.activityBins } : {}),
  }
}
/**
 * The pictures a recap may show, each looked at by a person. `emotes` by channel and code
 * (content/recap-emote-pictures.json): a code means another picture in another chat, so a picture is never borrowed
 * from one channel for another. `faces` by channel, and `frames` by replay and moment: which Twitch preview sheet and
 * which of its 50 frames (content/recap-stream-pictures.json). `recordings` by stream: the recording whose frame a
 * recap with no checked replay may show on its card. It offers nothing to watch.
 */
export function readRecapPictures(root) {
  const read = name => {
    const file = join(root, 'content', `${name}.json`)
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  }
  const emotes = read('recap-emote-pictures')
  for (const [login, codes] of Object.entries(emotes)) {
    for (const [code, url] of Object.entries(codes)) {
      if (!RECAP_PICTURE_HOSTS.some(provider => ownPicture(provider, url))) throw new Error(`recap-emote-pictures: ${login}.${code} must be the emote service's own picture`)
    }
  }
  const { faces = {}, recordings = {}, frames = {} } = read('recap-stream-pictures')
  for (const [login, url] of Object.entries(faces)) if (!AVATAR_URL.test(url)) throw new Error(`recap-stream-pictures: faces.${login} must be Twitch's own profile picture`)
  for (const [vodId, moments] of Object.entries(frames)) {
    for (const [offset, { sheet, tile }] of Object.entries(moments)) {
      if (SHEET_URL.exec(sheet)?.[1] !== vodId) throw new Error(`recap-stream-pictures: frames.${vodId}.${offset} must be that replay's own preview sheet`)
      if (!Number.isInteger(tile) || tile < 0 || tile >= SHEET.columns * SHEET.rows) throw new Error(`recap-stream-pictures: frames.${vodId}.${offset} has no such frame`)
    }
  }
  for (const [streamId, vodId] of Object.entries(recordings)) {
    if (!/^\d+$/.test(streamId) || !Object.hasOwn(frames, vodId)) throw new Error(`recap-stream-pictures: recordings.${streamId} needs a recording with frames`)
  }
  return { emotes, faces, recordings, frames }
}
/**
 * The one emote a recap's poster shows: the most used one with a known picture in the minute that stood out most, or
 * in the whole broadcast where that minute kept no emotes. `of` says which, so the page never claims the wrong one.
 */
function recapCover(page, top, pictures) {
  const known = pictures.emotes?.[page.login] ?? {}
  const pick = (emotes, of) => {
    const emote = [...(emotes ?? [])].sort((a, b) => b.count - a.count).find(({ code }) => Object.hasOwn(known, code))
    return emote ? { code: emote.code, imageUrl: known[emote.code], of } : null
  }
  return pick(top?.topEmotes, 'minute') ?? pick(page.topEmotes, 'stream')
}
/** The stream itself at the minute that stood out most, or null once there is no recording to take it from. */
function recapFrame(page, top, pictures, playable) {
  const vodId = playable ? page.replay.vodId : pictures.recordings?.[page.streamId ?? page.channelSample?.streamId]
  return pictures.frames?.[vodId]?.[top.offsetSeconds] ?? null
}
/** Newest first, for /recaps: what its posters show, all from the manifest. */
export function recapIndex(pages, pictures = {}) {
  return pages.filter(page => !page.localOnly).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt) || (a.path < b.path ? -1 : 1))
    .map(page => {
      // The stream's own top three, highest score first (ties keep the reviewed order).
      const moments = [...page.moments].sort((a, b) => b.score - a.score).slice(0, 3)
      const top = moments[0]
      const replayLink = replayUrl(page, top)
      const cover = recapCover(page, top, pictures)
      const frame = recapFrame(page, top, pictures, Boolean(replayLink))
      return {
        path: page.path, heading: recapHeading(page), description: page.description,
        kind: page.kind, login: page.login, name: page.displayName,
        startedAt: page.startedAt, reviewedAt: page.review.reviewedAt, archived: page.archived,
        ...(page.game ? { game: page.game } : {}),
        ...(page.usual ? { usual: true } : {}),
        tone: recapTone(page.login),
        ...(page.avatarUrl ?? pictures.faces?.[page.login] ? { avatarUrl: page.avatarUrl ?? pictures.faces[page.login] } : {}),
        ...(cover ? { cover } : {}),
        ...(frame ? { frame } : {}),
        coverage: page.coverage.state, measuredMinutes: page.nonMissingRollupMinutes,
        ...chatTotals(page),
        strip: recapStrip(page),
        moments: moments.map(({ offsetSeconds, score, chatCount, emoteCount }) => ({ offsetSeconds, score, chatCount, emoteCount })),
        ...(replayLink ? { replay: {
          url: replayLink, vodSeconds: replayOffsetSeconds(page, top), checkedAt: page.replay.checkedAt,
          shiftSeconds: page.replay.alignmentOffsetSeconds, topEmotes: top.topEmotes ?? [],
        } } : {}),
        related: selectCrosslink(page, pages)?.path ?? null,
      }
    })
}
export function writeRuntimeManifests(root, pages, emotePages = {}) {
  const dir = join(root, 'src', 'generated')
  const channelDir = join(dir, 'reviewed-channel-stats')
  const json = value => `${JSON.stringify(value, null, 2)}\n`
  // Work out every file before removing any, so a page that cannot be listed leaves the last good files in place.
  const pictures = readRecapPictures(root)
  const list = json(recapIndex(pages, pictures))
  // One tiny JSON chunk per reviewed channel: loaded on demand during in-app navigation only.
  const channelFiles = pages.filter(page => page.channelSample)
    .map(page => [join(channelDir, `${page.login}.json`), json({ path: page.path, html: renderRecapSummary(page, pages, emotePages, pictures) })])
  const paths = json(pages.map(page => ({ path: page.path, category: page.kind === 'channel' ? 'channel_summary' : 'stream_recap', ...(page.localOnly ? { localOnly: true } : {}) })))
  // The app shows a reviewed summary only where `robots` says index. A local draft is shown too, so it says
  // `draft` as well, and the page's own robots tag stays noindex (PageMetadata.tsx).
  const metadata = json(Object.fromEntries(pages.map(page => [page.path, { ...metadataForPage(page), robots: 'index,follow', ...(page.localOnly ? { draft: true } : {}) }])))
  mkdirSync(channelDir, { recursive: true })
  // Remove legacy monolithic reviewed-channel-stats.json so it cannot re-enter the shared entry chunk.
  const legacyFile = join(dir, 'reviewed-channel-stats.json')
  if (existsSync(legacyFile)) rmSync(legacyFile)
  for (const file of readdirSync(channelDir)) {
    if (file.endsWith('.json')) rmSync(join(channelDir, file))
  }
  writeFileSync(join(dir, 'recap-page-list.json'), list)
  for (const [file, body] of channelFiles) writeFileSync(file, body)
  writeFileSync(join(dir, 'recap-page-paths.json'), paths)
  writeFileSync(join(dir, 'recap-page-metadata.json'), metadata)
}

export function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
/** A UTC date for readers, written like the Changelog's ("Oct 17, 2026"), with the exact time kept in the tag. */
const RECAP_DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export function recapDate(iso) {
  return `<time datetime="${escapeHtml(iso)}">${escapeHtml(RECAP_DATE.format(new Date(iso)))}</time>`
}
/** The same without the year, for a stream listed beside a dated one ("Oct 17"). */
const RECAP_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
/**
 * The day a stream started. The file keeps the UTC day; the app rewrites these to the reader's own day, the one the
 * stream page shows (src/lib/localDay.ts).
 */
function streamDay(iso, year = true) {
  return `<time datetime="${escapeHtml(iso)}" data-local-day="${year ? 'year' : 'day'}">${escapeHtml((year ? RECAP_DATE : RECAP_DAY).format(new Date(iso)))}</time>`
}
/** A count for readers, with separators ("3,602 uses"), as the channel stats metrics write theirs. */
function plural(count, one, many) {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`
}
/** What chat did in a moment's minute, in words ("679 chat messages and 862 emote uses"), or '' with no counts. */
export function momentCounts(moment) {
  return [
    moment.chatCount === undefined ? null : plural(moment.chatCount, 'chat message', 'chat messages'),
    moment.emoteCount === undefined ? null : plural(moment.emoteCount, 'emote use', 'emote uses'),
  ].filter(Boolean).join(' and ')
}
export function timestamp(seconds) {
  const total = Math.floor(seconds)
  return `${Math.floor(total / 3600)}:${String(Math.floor(total / 60) % 60).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
export function replayOffsetSeconds(page, moment) {
  const offset = page.replay && moment.offsetSeconds + page.replay.alignmentOffsetSeconds
  if (!page.replay || offset < 0 || offset >= page.replay.durationSeconds) return null
  return Math.floor(offset)
}
export function replayUrl(page, moment) {
  const offset = replayOffsetSeconds(page, moment)
  if (offset === null) return null
  return `https://www.twitch.tv/videos/${page.replay.vodId}?t=${offset}s`
}

/** Deterministic opposite-kind crosslink for the same creator (newest broadcast first). */
export function selectCrosslink(page, pages) {
  return [...pages]
    .filter(other => other.login === page.login && other.kind !== page.kind && other.path !== page.path)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt) || (a.path < b.path ? -1 : 1))[0] ?? null
}

/** Up to five other reviewed recaps: this channel's first, then the newest. */
export function otherRecaps(page, pages) {
  const sameChannel = other => other.login === page.login ? 0 : 1
  return pages.filter(other => other.path !== page.path && !other.localOnly)
    .sort((a, b) => sameChannel(a) - sameChannel(b) || Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, 5)
}

/**
 * One convention for every page (profiles, reviewed descriptions, ES/PT-BR guides): a length of time
 * written in hours and minutes is rounded to the nearest minute (Kai Cenat's 9,871 s archive is
 * "2h 45m"). A position on a clock (stream 2:22:47, chart axis 2:43) is truncated instead, the way
 * a video player shows it, so a link never points past the moment it names.
 */
export function shortDuration(seconds) {
  const totalMinutes = Math.round(seconds / 60)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

/** Each streamer keeps one colour, behind their pictures here and on /recaps; a new one takes the next by its name. All are dark enough for white text. */
const TONES = {
  caseoh_: '#7a4a1f', xqc: '#1f5570', hasanabi: '#7a2f3f', caedrel: '#2f5f3f',
  kaicenat: '#8a3a1e', piratesoftware: '#1c5c5a', ishowspeed: '#75611b', zackrawrr: '#3b4783',
}
export function recapTone(login) {
  const tones = Object.values(TONES)
  return Object.hasOwn(TONES, login) ? TONES[login] : tones[[...login].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % tones.length]
}

/** Initials under a creator's picture, the account page's rule: "Kai Cenat" → KC, "CaseOh" → CA. */
export function avatarInitials(name) {
  const letters = String(name ?? '').replace(/[^\p{L}\p{N}]/gu, '')
  return (letters.slice(0, 1) + (String(name ?? '').match(/[_\s-](\p{L})/u)?.[1] ?? letters.slice(1, 2))).toUpperCase() || '·'
}

/** A creator's picture over their initials, which show while it loads and if Twitch has replaced it. */
function faceMarkup(page, pictures, size, loading) {
  const url = page.avatarUrl ?? pictures.faces?.[page.login]
  const image = url ? `<img src="${escapeHtml(heroAvatarUrl(url, size > 35 ? 150 : 70))}" alt="" width="${size}" height="${size}" loading="${loading}" decoding="async" referrerpolicy="no-referrer" />` : ''
  return `<span class="recap-show__face" aria-hidden="true"><span>${escapeHtml(avatarInitials(page.displayName))}</span>${image}</span>`
}

/** An emote's picture in this channel's chat, or null: a code is never shown with another channel's picture. */
function emotePicture(page, pictures, code) {
  const known = pictures.emotes?.[page.login] ?? {}
  return Object.hasOwn(known, code) ? known[code] : null
}
function emoteImage(url, size, loading = 'lazy') {
  return `<img class="recap-show__emote" src="${escapeHtml(url)}" alt="" width="${size}" height="${size}" loading="${loading}" decoding="async" />`
}

/** Twitch's preview sheet for the replay, cropped to the frame we checked for this moment. Its 220px frames come 5 to a row. */
function frameMarkup(page, moment, pictures) {
  const frame = page.replay && replayOffsetSeconds(page, moment) !== null ? pictures.frames?.[page.replay.vodId]?.[moment.offsetSeconds] : undefined
  if (!frame) return ''
  const x = (frame.tile % SHEET.columns) / (SHEET.columns - 1) * 100
  const y = Math.floor(frame.tile / SHEET.columns) / (SHEET.rows - 1) * 100
  return `<span class="recap-show__frame" style="background-image:url('${escapeHtml(frame.sheet)}');background-position:${x.toFixed(2)}% ${y.toFixed(2)}%"></span>`
}

const PLAY_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1l8 5-8 5z"/></svg>'
const listWords = parts => parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`

/** "Just Chatting, Fear Not: Christmas Night and 2 more", from a category list kept as "A · B · C". */
function gameWords(game) {
  const parts = game.split(' · ').map(part => part.trim()).filter(Boolean)
  return parts.length <= 2 ? parts.join(', ') : `${parts.slice(0, 2).join(', ')} and ${parts.length - 2} more`
}

/** What chat did in a moment's minute: its two most used emotes where we kept them, else its counts. */
function reactionWords(moment) {
  if (moment.topEmotes?.length) return listWords(moment.topEmotes.slice(0, 2).map(emote => `${emote.count.toLocaleString('en-US')} ${emote.code}`))
  return listWords([
    moment.chatCount === undefined ? null : plural(moment.chatCount, 'message', 'messages'),
    moment.emoteCount === undefined ? null : plural(moment.emoteCount, 'emote', 'emotes'),
  ].filter(Boolean))
}

/** The stream from its first counted minute to its end: chat's line where we kept it, and where each top reaction sits. */
function wholeStreamMarkup(page, moments, pictures) {
  const sample = page.channelSample
  const bins = sample?.activityBins?.length > 1 && Math.max(...sample.activityBins) > 0 ? sample.activityBins : null
  const from = sample?.firstMinuteOffsetSeconds ?? 0
  const at = moment => Math.min(100, Math.max(0, (moment.offsetSeconds - from) / Math.max(1, page.durationSeconds - from) * 100))
  const round = value => Number(value.toFixed(2))
  let line = ''
  let level = () => 50
  if (bins) {
    const max = Math.max(...bins)
    const points = bins.map((value, index) => [(index + 0.5) / bins.length * 100, 100 - value / max * 100])
    // The same ease between two points as the drawn curve, so a dot sits on the line.
    level = x => {
      const index = Math.min(points.length - 2, Math.max(0, Math.floor(x / 100 * points.length - 0.5)))
      const [a, b] = [points[index], points[index + 1]]
      const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])))
      return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t)
    }
    let path = `M0 ${round(points[0][1])}L${round(points[0][0])} ${round(points[0][1])}`
    for (let index = 1; index < points.length; index++) {
      const [a, b] = [points[index - 1], points[index]]
      const middle = round((a[0] + b[0]) / 2)
      path += `C${middle} ${round(a[1])} ${middle} ${round(b[1])} ${round(b[0])} ${round(b[1])}`
    }
    path += `L100 ${round(points.at(-1)[1])}`
    const label = `Chat messages a minute from ${timestamp(from)} to ${timestamp(page.durationSeconds)}. The busiest minute had ${sample.peakPerMinute.toLocaleString('en-US')}.`
    line = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(label)}"><path class="recap-show__area" d="${path}L100 100L0 100Z"/><path class="recap-show__line" d="${path}" vector-effect="non-scaling-stroke"/></svg>`
  }
  const dots = moments.map((moment, index) => `<span class="recap-show__dot${index ? '' : ' recap-show__dot--top'}" style="left:${round(at(moment))}%;top:${round(level(at(moment)))}%"></span>`).join('')
  // Only a pin that would cover a stronger reaction's pin is left out: its dot stays, and its own card names its time.
  const pictured = moments.every(moment => moment.topEmotes?.some(emote => emotePicture(page, pictures, emote.code)))
  const gap = pictured ? { wide: 9, narrow: 13 } : { wide: 14, narrow: 22 }
  const placed = { wide: [], narrow: [] }
  const pins = moments.map((moment, index) => {
    const x = at(moment)
    const fits = Object.fromEntries(Object.entries(gap).map(([width, least]) => [width, placed[width].every(other => Math.abs(other - x) >= least)]))
    for (const width of Object.keys(fits)) if (fits[width]) placed[width].push(x)
    if (!fits.wide) return ''
    const time = timestamp(moment.offsetSeconds)
    const inside = pictured
      ? emoteImage(emotePicture(page, pictures, moment.topEmotes.find(emote => emotePicture(page, pictures, emote.code)).code), index ? 36 : 46)
      : `<span>${time}</span>`
    return `<a class="recap-show__pin${index ? '' : ' recap-show__pin--top'}${fits.narrow ? '' : ' recap-show__pin--wide'}" href="#moment-${moment.offsetSeconds}" aria-label="Go to the reaction at ${time}" style="--x:${round(x)}%;--y:${round(100 - level(x))}">${inside}</a>`
  }).join('')
  const busiest = (sample ?? page.broadcastStats)?.peakPerMinute
  const timeline = sample && !page.archived
    ? ` <a href="/analytics/${page.login}/${sample.streamId}">See every minute</a>` : ''
  return `<section class="recap-show__whole" aria-labelledby="recap-whole"><h2 id="recap-whole">The whole stream</h2><div class="recap-show__chart${bins ? '' : ' recap-show__chart--flat'}${pictured ? '' : ' recap-show__chart--times'}"><div class="recap-show__plot">${line}${dots}</div>${pins}<span class="recap-show__from">${timestamp(from)}</span><span class="recap-show__to">${timestamp(page.durationSeconds)}</span></div><p>The ${pictured ? 'emotes' : 'dots'} mark the three minutes that stood out.${busiest === undefined ? '' : ` The busiest minute had ${plural(busiest, 'message', 'messages')}.`}${timeline}</p></section>`
}

/** The channel's other recorded streams from around then. Their ends can be hours late, so no length is shown. */
function otherStreamsMarkup(page) {
  const streams = (page.channelSample?.recentStreams ?? []).filter(stream => stream.streamId !== page.channelSample.streamId)
  if (!streams.length) return ''
  const week = streams.every(stream => Math.abs(Date.parse(stream.startedAt) - Date.parse(page.startedAt)) <= 7 * 86_400_000)
  const rows = streams.map(stream => {
    const date = streamDay(stream.startedAt, false)
    return `<li>${page.archived ? `<b>${date}</b>` : `<a href="/analytics/${page.login}/${stream.streamId}">${date}</a>`}<span>${stream.game ? escapeHtml(gameWords(stream.game)) : ''}</span><span>${plural(stream.messages, 'message', 'messages')}</span></li>`
  }).join('')
  return `<section class="recap-show__others" aria-labelledby="recap-others"><h2 id="recap-others">Other ${escapeHtml(page.displayName)} streams ${week ? 'that week' : 'around then'}</h2><ul>${rows}</ul></section>`
}

function moreRecapsMarkup(page, pages, pictures) {
  const others = otherRecaps(page, pages).slice(0, 4)
  if (!others.length) return ''
  const posters = others.map(other => {
    const top = [...other.moments].sort((a, b) => b.score - a.score)[0]
    const cover = recapCover(other, top, pictures)
    return `<li><a href="${escapeHtml(other.path)}"><span class="recap-show__poster" style="background:${recapTone(other.login)}">${cover ? emoteImage(cover.imageUrl, 112) : ''}<b><span class="sr-only">Top reaction at </span>${timestamp(top.offsetSeconds)}</b></span><span class="recap-show__who">${faceMarkup(other, pictures, 28, 'lazy')}<b>${escapeHtml(other.displayName)}<span class="sr-only"> Twitch chat ${other.kind === 'channel' ? 'stats' : 'recap'}</span></b> ${streamDay(other.startedAt, false)}</span></a></li>`
  }).join('')
  return `<section class="recap-show__more" aria-labelledby="recap-more"><h2 id="recap-more">More recaps</h2><ul>${posters}</ul></section>`
}

function aboutMarkup(page) {
  const sample = page.channelSample
  const missedMinutes = Math.round((sample?.firstMinuteOffsetSeconds ?? 0) / 60)
  const spannedMinutes = Math.ceil(page.durationSeconds / 60)
  const missed = sample
    ? missedMinutes > 0 ? ` We missed the first ${missedMinutes === 1 ? 'minute' : `${missedMinutes} minutes`}.` : ''
    : page.coverage.state === 'partial' && page.nonMissingRollupMinutes < spannedMinutes ? ` We counted ${page.nonMissingRollupMinutes.toLocaleString('en-US')} of its ${spannedMinutes.toLocaleString('en-US')} minutes.` : ''
  // The page this recap links to has every minute, and the replay when Twitch gave us one. A recap can't tell, so it only speaks for itself.
  const streamPage = Boolean(sample && !page.archived)
  const totals = sample?.activityBins || streamPage ? '' : ' This recap keeps totals, not every minute.'
  const shift = page.replay?.alignmentOffsetSeconds ?? 0
  const replay = page.replay
    ? `We checked the replay on ${recapDate(page.replay.checkedAt)}. Twitch can remove it at any time.${shift ? ` Times here count from the start of the stream, and Twitch’s player shows them ${plural(Math.abs(shift), 'second', 'seconds')} ${shift < 0 ? 'earlier' : 'later'}.` : ''}`
    : `This recap has no replay link.${streamPage ? ' If we have one, it’s on the stream page.' : ''}`
  const facts = [
    escapeHtml(page.coverage.description),
    sample?.totalEmoteUses === undefined ? null : `${plural(sample.totalEmoteUses, 'emote', 'emotes')} counted in ${plural(page.nonMissingRollupMinutes, 'minute', 'minutes')}.`,
    sample?.peakViewers === undefined ? null : `${sample.peakViewers.toLocaleString('en-US')} viewers at the peak.`,
    page.archived ? null : `Reviewed ${recapDate(page.review.reviewedAt)}.`,
  ].filter(Boolean).join(' ')
  return `<section class="recap-show__about" aria-labelledby="recap-about"><h2 id="recap-about">About these numbers</h2><p>We count messages and emotes each minute, never who said what. A top reaction is a minute that stood out from the rest of the stream, so it isn’t always the busiest.${missed}${totals} ${replay}</p><details><summary>Exactly what we counted</summary><p>${escapeHtml(page.summary)}</p><p>${facts}</p></details><p class="recap-show__links"><a href="/guides/find-twitch-moments">How we find top reactions</a><a href="/recaps">All recaps</a></p></section>`
}

/**
 * One stream's recap (board one-site-board-20261229, pick "Show page"): the minute chat reacted hardest, big and
 * playable, the next two beside the whole stream, then its emotes. The Twitch player is src/ui/recapShowPlayer.ts.
 */
export function renderRecapSummary(page, pages = [], emotePages = {}, pictures = {}) {
  if (page.usual) return renderUsualSummary(page, pages, emotePages)
  const sample = page.channelSample
  const name = escapeHtml(page.displayName)
  const heading = page.kind === 'channel' ? `${name} Twitch chat stats`
    : escapeHtml(recapHeading(page)).replace(RECAP_DATE.format(new Date(page.startedAt)), () => streamDay(page.startedAt))
  const moments = [...page.moments].sort((a, b) => b.score - a.score).slice(0, 3)
  const top = moments[0]
  const topUrl = replayUrl(page, top)
  // Only the featured stream's length was checked against its minutes.
  const recordedSeconds = sample ? sample.recentStreams?.find(stream => stream.streamId === sample.streamId)?.durationSeconds : page.durationSeconds
  const length = recordedSeconds === undefined ? `${shortDuration(page.nonMissingRollupMinutes * 60)} of chat counted` : `${shortDuration(recordedSeconds)} live`
  const messages = (sample ?? page.broadcastStats)?.messages
  const facts = `${streamDay(page.startedAt)}, ${length}${page.game ? `, ${escapeHtml(gameWords(page.game))}` : ''}.${messages === undefined ? '' : ` ${plural(messages, 'message', 'messages')}.`}`

  const pictured = (emotes, most) => emotes.map(emote => ({ ...emote, url: emotePicture(page, pictures, emote.code) })).filter(emote => emote.url).slice(0, most)
  // A minute that kept no emotes shows the stream's own, and says so.
  const minuteEmotes = pictured(top.topEmotes ?? [], 3)
  const heroEmotes = minuteEmotes.length ? minuteEmotes : pictured(page.topEmotes, 3)
  const burst = (emotes, sizes, loading) => emotes.map((emote, index) => emoteImage(emote.url, sizes[index], loading)).join('')
  const heroBurst = heroEmotes.length
    ? `<div class="recap-show__burst" aria-hidden="true"><div>${burst(heroEmotes, [210, 130, 90], 'eager')}</div>${minuteEmotes.length ? '' : '<p>Most used all stream</p>'}</div>` : ''

  const latest = page.kind === 'channel' ? `<a class="recap-show__latest" href="/analytics/${page.login}?view=latest" rel="nofollow">Latest stream</a>` : ''
  const onTwitch = `<a class="btn btn-secondary" href="${escapeHtml(topUrl ?? `https://www.twitch.tv/${page.login}`)}" rel="noopener noreferrer">Open on Twitch</a>`
  const lead = topUrl
    ? `<a class="btn btn-primary recap-show__here" href="${escapeHtml(topUrl)}" rel="noopener noreferrer" data-recap-play="${timestamp(top.offsetSeconds)}">${PLAY_ICON}Play it here</a>`
    : sample && !page.archived ? `<a class="btn btn-primary" href="/analytics/${page.login}/${sample.streamId}">See every minute</a>` : ''
  const words = reactionWords(top)
  const separator = '<span aria-hidden="true">›</span>'
  const hero = `<header class="recap-show__hero${topUrl ? '' : ' recap-show__hero--still'}" id="moment-${top.offsetSeconds}" data-recap-stage><div class="recap-show__art" aria-hidden="true">${frameMarkup(page, top, pictures)}</div>${heroBurst}<div class="recap-show__lead"><nav class="recap-show__crumbs" aria-label="Breadcrumb"><a href="/">Home</a>${separator}<a href="/recaps">Recaps</a></nav>${faceMarkup(page, pictures, 64, 'eager')}<h1>${heading}</h1>${page.archived ? `<p class="recap-archived">Archived snapshot · Reviewed ${recapDate(page.review.reviewedAt)}</p>` : ''}<p>${facts}</p><p class="recap-show__headline">Chat reacted hardest at <b>${timestamp(top.offsetSeconds)}</b></p>${words ? `<p>${escapeHtml(words)}, all in one minute.</p>` : ''}<p class="recap-show__actions">${lead}${onTwitch}${latest}</p></div></header>`

  const cards = moments.slice(1).map(moment => {
    const time = timestamp(moment.offsetSeconds)
    const url = replayUrl(page, moment)
    const play = url ? `<a class="recap-show__play" href="${escapeHtml(url)}" rel="noopener noreferrer" data-recap-play="${time}" aria-label="Watch the reaction at ${time}"><span>${PLAY_ICON}</span></a>` : ''
    // With no replay to play, the card opens its second on the stream page, where there is one.
    const open = !url && sample && !page.archived ? `<a class="recap-show__open" href="/analytics/${page.login}/${sample.streamId}#t=${Math.floor(moment.offsetSeconds)}" aria-label="Open the stream at ${time}"></a>` : ''
    const emotes = pictured(moment.topEmotes ?? [], 3)
    return `<article class="recap-show__card${url ? '' : ' recap-show__card--still'}" id="moment-${moment.offsetSeconds}">${frameMarkup(page, moment, pictures)}${emotes.length ? `<div class="recap-show__burst" aria-hidden="true"><div>${burst(emotes, [56, 40, 30], 'lazy')}</div></div>` : ''}${play}${open}<p><b>${time}</b><span>${escapeHtml(reactionWords(moment))}</span></p></article>`
  }).join('')

  const mostUsed = Math.max(1, ...page.topEmotes.map(emote => emote.count))
  const emotes = page.topEmotes.map(emote => {
    const url = emotePicture(page, pictures, emote.code)
    const scale = Math.max(0.5, Math.sqrt(emote.count / mostUsed)).toFixed(2)
    return `<li style="--scale:${scale}">${url ? emoteImage(url, 138) : ''}<b>${escapeHtml(emote.code)}</b><span>${emote.count.toLocaleString('en-US')}<span class="sr-only"> ${emote.count === 1 ? 'use' : 'uses'}</span></span></li>`
  }).join('')
  const used = emotes ? `<section class="recap-show__used" aria-labelledby="recap-used"><h2 id="recap-used">Emotes chat used most</h2><ol>${emotes}</ol></section>` : ''
  const others = otherStreamsMarkup(page)

  return `<article class="recap-show" data-recap-summary style="--tone:${recapTone(page.login)}">${hero}<div class="recap-show__row">${cards}${wholeStreamMarkup(page, moments, pictures)}</div>${others ? `<div class="recap-show__two">${used}${others}</div>` : used}${moreRecapsMarkup(page, pages, pictures)}${aboutMarkup(page)}</article>`
}

export function recapStructuredData(page) {
  return JSON.stringify(page.usual ? usualStructuredData(page) : {
    '@context': 'https://schema.org', '@type': 'WebPage',
    name: page.title, description: page.description, url: `${SITE_ORIGIN}${page.path}`,
    dateModified: page.review.reviewedAt,
    ...(page.kind === 'channel' ? {
      about: { '@type': 'Person', name: page.displayName, sameAs: `https://www.twitch.tv/${page.login}` },
    } : {}),
    breadcrumb: { '@type': 'BreadcrumbList', name: recapHeading(page), itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Recaps', item: `${SITE_ORIGIN}/recaps` },
      { '@type': 'ListItem', position: 3, name: recapHeading(page), item: `${SITE_ORIGIN}${page.path}` },
    ] },
    mainEntity: { '@type': 'ItemList', name: 'Measured chat reactions',
      itemListElement: [...page.moments].sort((a, b) => b.score - a.score).slice(0, 3).map((moment, index) => ({
        '@type': 'ListItem', position: index + 1, name: `Reaction at ${timestamp(moment.offsetSeconds)}${momentCounts(moment) ? `: ${momentCounts(moment)}` : ''}`,
        url: replayUrl(page, moment) ?? `${SITE_ORIGIN}${page.path}#moment-${moment.offsetSeconds}`,
      })),
    },
  }).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026')
}

/** Reuse the real built analytics document (assets/CSP), replacing only its public snapshot. */
export function renderRecapDocument(shell, page, pages = [], emotePages = {}, pictures = {}) {
  let html = shell.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(page.title)}</title>`)
  const canonical = `${SITE_ORIGIN}${page.path}`
  const meta = (attribute, key, value) => {
    const tag = `<meta ${attribute}="${key}" content="${escapeHtml(value)}" />`
    const pattern = new RegExp(`<meta\\s+${attribute}="${key}"[^>]*>`, 'i')
    html = pattern.test(html) ? html.replace(pattern, () => tag) : html.replace('</head>', () => `${tag}</head>`)
  }
  for (const [attribute, key, value] of [
    ['name', 'description', page.description], ['name', 'robots', metadataForPage(page).robots],
    ['property', 'og:title', page.title], ['property', 'og:description', page.description], ['property', 'og:url', canonical],
    ['name', 'twitter:title', page.title], ['name', 'twitter:description', page.description],
  ]) meta(attribute, key, value)
  const canonicalTag = `<link rel="canonical" href="${canonical}" />`
  html = html.replace(/<link\s+rel="canonical"[^>]*>/i, () => canonicalTag)
  const boundary = /<!--public-root:start-->[\s\S]*?<!--public-root:end-->/
  if (!boundary.test(html)) fail('missing public root markers in the built document')
  const summary = renderRecapSummary(page, pages, emotePages, pictures)
  // The summary is written once, so the document has one h1. The app copies it from #root into the
  // empty template before it starts (src/ui/reviewedRecapTemplate.ts).
  html = html.replace(boundary, () => `<!--public-root:start--><div id="root" data-prerendered>${summary}</div><!--public-root:end--><template id="reviewed-recap-summary" data-canonical-path="${page.path}"></template>`)
  return html.replace('</head>', () => `<script type="application/ld+json">${recapStructuredData(page)}</script></head>`)
}

/** Explicit static rules precede all dynamic matches: Pages redirects beat assets. */
export function recapRedirects(source, pages) {
  const marker = '# Reviewed recap pilot routes are inserted here at build time.'
  if (!source.includes(marker)) fail('missing reviewed route insertion marker')
  const rules = pages.flatMap(page => {
    const target = `/_recap-pages/${page.login}${page.kind === 'stream' ? `/${page.streamId}` : ''}/`
    const legacy = `/s/${page.login}${page.kind === 'stream' ? `/${page.streamId}` : ''}`
    const aliases = [page.path, legacy]
    if (page.kind === 'stream') aliases.push(`/analytics/${page.login}/s/${page.streamId}`)
    // One URL per recap: the trailing-slash forms redirect to it instead of serving a second copy.
    return [...aliases.map(path => `${path} ${target} 200`), ...aliases.map(path => `${path}/ ${page.path} 301`)]
  })
  return source.replace(marker, `${marker}\n${rules.join('\n')}`)
}

export function sitemapWithRecaps(source, pages) {
  return source.replace('</urlset>', `${pages.filter(page => !page.localOnly).map(page => `  <url><loc>${SITE_ORIGIN}${page.path}</loc><lastmod>${page.review.reviewedAt}</lastmod></url>`).join('\n')}\n</urlset>`)
}

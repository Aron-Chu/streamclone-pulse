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
// The hero shows the picture at 48 CSS px (144 device px at 3x): Twitch's 150x150 rendition is enough, and a
// 300x300 PNG is 3-5x its bytes (Kai Cenat 155 KB vs 50 KB). Same rule as src/lib/twitchProfileImage.ts.
const AVATAR_RENDITION = /^(https:\/\/static-cdn\.jtvnw\.net\/[^?#]*-profile_image-)(\d{2,4})x\2(\.(?:png|jpe?g|webp))$/i
export function heroAvatarUrl(url) {
  const match = AVATAR_RENDITION.exec(url)
  return match && Number(match[2]) > 150 ? `${match[1]}150x150${match[3]}` : url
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
/** Newest first, for /recaps: what its rows, replay cards and busiest-minute bars show, all from the manifest. */
export function recapIndex(pages) {
  return pages.filter(page => !page.localOnly).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt) || (a.path < b.path ? -1 : 1))
    .map(page => {
      // The stream's own top three, highest score first (ties keep the reviewed order).
      const moments = [...page.moments].sort((a, b) => b.score - a.score).slice(0, 3)
      const top = moments[0]
      const replayLink = replayUrl(page, top)
      return {
        path: page.path, heading: recapHeading(page), description: page.description,
        kind: page.kind, login: page.login, name: page.displayName,
        startedAt: page.startedAt, reviewedAt: page.review.reviewedAt, archived: page.archived,
        ...(page.game ? { game: page.game } : {}),
        ...(page.usual ? { usual: true } : {}),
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
  const list = json(recapIndex(pages))
  // One tiny JSON chunk per reviewed channel: loaded on demand during in-app navigation only.
  const channelFiles = pages.filter(page => page.channelSample)
    .map(page => [join(channelDir, `${page.login}.json`), json({ path: page.path, html: renderRecapSummary(page, pages, emotePages) })])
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
/** One reaction row in words: what chat did in that minute, then its score within the stream. */
export function momentWords(moment) {
  const counts = momentCounts(moment)
  return `${counts ? `${counts} in that minute. ` : ''}Reaction score ${moment.score} of 100.`
}
export function timestamp(seconds) {
  const total = Math.floor(seconds)
  return `${Math.floor(total / 3600)}:${String(Math.floor(total / 60) % 60).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
function shortElapsed(seconds) {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  return `${h}:${String(m).padStart(2, '0')}`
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

/** Up to five other reviewed recaps: this channel's first, then the newest, excluding any already crosslinked path. */
export function otherRecaps(page, pages, { excludePath } = {}) {
  const sameChannel = other => other.login === page.login ? 0 : 1
  return pages.filter(other => other.path !== page.path && other.path !== excludePath && !other.localOnly)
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

/** Narrowest chart plot we lay pins out for (a 320px phone, or 200% zoom at 640px), and a wide one from 640px up. */
export const PIN_PLOT_WIDTHS = { narrow: 180, wide: 520 }
/** A pin's label is 28px wide; 6px apart is the closest two labels sit on one level. */
const PIN_LABEL_PX = 28
const PIN_GAP_PX = 6

/**
 * Stack reaction pins onto levels so their labels never overlap at a given plot width, while every
 * pin keeps its true time: the stem always points at the measured minute, and only a label near the
 * edge slides inward (at most half its width) to stay inside the chart. Overlap can only shrink as
 * the plot widens, so levels that fit the narrow width fit every wider one.
 */
export function placePinLevels(items, plotWidthPx) {
  const half = PIN_LABEL_PX / 2
  const labelCenter = pct => Math.min(plotWidthPx - half, Math.max(half, (pct / 100) * plotWidthPx))
  const lastOnLevel = []
  const levels = new Map()
  for (const item of [...items].sort((a, b) => a.pct - b.pct || a.rank - b.rank)) {
    const center = labelCenter(item.pct)
    let level = lastOnLevel.findIndex(previous => center - previous >= PIN_LABEL_PX + PIN_GAP_PX)
    if (level === -1) level = lastOnLevel.length
    lastOnLevel[level] = center
    levels.set(item.rank, level)
  }
  return levels
}

function activityChartMarkup(page, sortedMoments) {
  const sample = page.channelSample
  const bins = sample?.activityBins
  if (!bins?.length || sample.peakPerMinute <= 0) return ''
  const width = 640
  const height = 120
  const plotTop = 8
  const plotBottom = 116
  const plotHeight = plotBottom - plotTop
  const maxVal = Math.max(sample.peakPerMinute, ...bins)
  const midVal = Math.round(maxVal / 2)
  const start = Date.parse(page.startedAt)
  const firstMs = start + sample.firstMinuteOffsetSeconds * 1000
  const endMs = start + page.durationSeconds * 1000
  const midMs = Math.round((firstMs + endMs) / 2)
  const utcHM = ms => new Date(ms).toISOString().slice(11, 16)
  const span = Math.max(1, page.durationSeconds - sample.firstMinuteOffsetSeconds)
  const binSpanSec = span / bins.length

  const top3 = sortedMoments.slice(0, 3)
  const momentBins = new Map()
  const rawMarkers = top3.map((moment, idx) => {
    const frac = Math.min(0.9999, Math.max(0, (moment.offsetSeconds - sample.firstMinuteOffsetSeconds) / span))
    const binIdx = Math.min(bins.length - 1, Math.floor(frac * bins.length))
    if (!momentBins.has(binIdx)) momentBins.set(binIdx, [])
    momentBins.get(binIdx).push(idx + 1)
    return { rank: idx + 1, moment, rawPct: frac * 100 }
  })
  const narrowLevels = placePinLevels(rawMarkers.map(({ rank, rawPct }) => ({ rank, pct: rawPct })), PIN_PLOT_WIDTHS.narrow)
  const wideLevels = placePinLevels(rawMarkers.map(({ rank, rawPct }) => ({ rank, pct: rawPct })), PIN_PLOT_WIDTHS.wide)
  const levelCount = levels => Math.max(1, ...[...levels.values()].map(level => level + 1))
  // Pins mark each ranked reaction's measured minute on the plot; they are a picture of the jump links below.
  const pins = rawMarkers.map(({ rank, rawPct }) => {
    const pct = rawPct.toFixed(2)
    return `<span class="recap-chart__pin" style="--x:${pct}%;--level:${narrowLevels.get(rank)};--level-wide:${wideLevels.get(rank)}"><span class="recap-chart__pin-label">${rank}</span></span>`
  }).join('')
  const pinRow = rawMarkers.length
    ? `<div class="recap-chart__pins" aria-hidden="true" style="--levels:${levelCount(narrowLevels)};--levels-wide:${levelCount(wideLevels)}">${pins}</div>`
    : ''
  const jumpLinks = rawMarkers.map(({ rank, moment }) => {
    const tLabel = timestamp(moment.offsetSeconds)
    const aria = `Jump to reaction #${rank} at ${tLabel} (score ${moment.score} of 100)`
    return `<li><a class="recap-chart__jump" href="#moment-${moment.offsetSeconds}" aria-label="${escapeHtml(aria)}"><span class="recap-chart__jump-rank">${rank}</span><span class="sc-tnum">${tLabel}</span></a></li>`
  }).join('')
  const jumpRow = jumpLinks ? `<ol class="recap-chart__jumps" aria-label="Jump to ranked reactions">${jumpLinks}</ol>` : ''

  const gap = 3
  const barW = Math.max(4, (width - gap * (bins.length - 1)) / bins.length)
  const bars = bins.map((val, i) => {
    const h = Math.max(2, (val / maxVal) * plotHeight)
    const x = (i * (barW + gap)).toFixed(1)
    const y = (plotBottom - h).toFixed(1)
    const fill = momentBins.has(i) ? 'hsl(258 90% 70% / 0.94)' : 'hsl(189 94% 55% / 0.78)'
    return `<rect x="${x}" y="${y}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${fill}" />`
  }).join('')

  const midY = (plotBottom - plotHeight / 2).toFixed(1)
  const label = `${page.displayName} chat activity chart across ${page.nonMissingRollupMinutes} measured minutes, peaking at ${sample.peakPerMinute.toLocaleString('en-US')} messages per minute.`

  const tableRows = bins.map((val, i) => {
    const bStartSec = Math.round(sample.firstMinuteOffsetSeconds + i * binSpanSec)
    const bEndSec = Math.round(sample.firstMinuteOffsetSeconds + (i + 1) * binSpanSec)
    const bStartMs = start + bStartSec * 1000
    const bEndMs = start + bEndSec * 1000
    const ranks = momentBins.get(i)
    const note = ranks ? ranks.map(r => `#${r}`).join(', ') : '—'
    return `<tr><td class="sc-tnum"><span class="recap-chart__cell-main">${shortElapsed(bStartSec)}–${shortElapsed(bEndSec)}</span><span class="recap-chart__cell-sub">${utcHM(bStartMs)}–${utcHM(bEndMs)}</span></td><td class="sc-tnum">${val.toLocaleString('en-US')}<wbr>/min</td><td>${note}</td></tr>`
  }).join('')

  return `<section class="recap-activity" aria-labelledby="recap-activity-title"><h2 id="recap-activity-title">Chat activity across the measured window</h2><p class="recap-section-note">Each bar shows the highest single-minute chat rate inside that equal time slice (${page.nonMissingRollupMinutes.toLocaleString('en-US')} measured minutes; raw chat peaked at ${sample.peakPerMinute.toLocaleString('en-US')}/min). Violet bars mark intervals containing the top three ranked reactions, which combine chat and emote spikes rather than raw speed alone.</p><div class="recap-chart" role="figure" aria-label="${escapeHtml(label)}"><div class="recap-chart__head"><span class="recap-chart__legend"><span class="recap-chart__swatch recap-chart__swatch--cyan" aria-hidden="true"></span>Peak msgs/min</span><span class="recap-chart__legend"><span class="recap-chart__swatch recap-chart__swatch--violet" aria-hidden="true"></span>Top 3 reactions</span><span class="recap-chart__scale sc-tnum">Max ${maxVal.toLocaleString('en-US')}/min · Mid ${midVal.toLocaleString('en-US')}/min</span></div><div class="recap-chart__plot">${pinRow}<svg class="recap-activity__svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(label)}"><title>${escapeHtml(label)}</title><line x1="0" y1="${plotTop}" x2="${width}" y2="${plotTop}" stroke="rgb(255 255 255 / 0.12)" stroke-dasharray="3 3" /><line x1="0" y1="${midY}" x2="${width}" y2="${midY}" stroke="rgb(255 255 255 / 0.08)" stroke-dasharray="3 3" /><line x1="0" y1="${plotBottom}" x2="${width}" y2="${plotBottom}" stroke="rgb(255 255 255 / 0.16)" />${bars}</svg></div><div class="recap-chart__axis sc-tnum"><span><strong>${utcHM(firstMs)} UTC</strong><em>${shortElapsed(sample.firstMinuteOffsetSeconds)}</em></span><span><strong>${utcHM(midMs)} UTC</strong><em>${shortElapsed(Math.round((sample.firstMinuteOffsetSeconds + page.durationSeconds) / 2))}</em></span><span><strong>${utcHM(endMs)} UTC</strong><em>${shortElapsed(page.durationSeconds)}</em></span></div>${jumpRow}</div><details class="recap-chart__data"><summary>View all ${bins.length} interval peaks as a table</summary><div class="recap-chart__table-wrap"><table class="recap-chart__table"><thead><tr><th scope="col">Stream time · UTC</th><th scope="col">Peak rate</th><th scope="col">Top 3</th></tr></thead><tbody>${tableRows}</tbody></table></div></details></section>`
}

function recentStreamsMarkup(page, reviewed) {
  const streams = page.channelSample?.recentStreams
  if (!streams?.length) return ''
  const featuredId = page.channelSample.streamId
  const rows = streams.map(item => {
    const isFeatured = item.streamId === featuredId
    const dateCell = recapDate(item.startedAt)
    // Only the featured row's length was checked against its minutes. Other rows use recorded ends,
    // which can be hours late (one ended when the next broadcast started), so they show the date alone.
    const streamLabel = isFeatured ? `${dateCell} · ${shortDuration(item.durationSeconds)}` : dateCell
    const badge = isFeatured ? ' <span class="recap-recent__badge">Featured</span>' : ''
    const titleCell = page.archived
      ? `<span class="recap-recent__title">${streamLabel}${badge}</span>`
      : `<a class="recap-recent__link" href="/analytics/${page.login}/${item.streamId}">${streamLabel}</a>${badge}`
    const gameCell = item.game ? escapeHtml(item.game) : '—'
    const viewersCell = item.peakViewers !== undefined ? item.peakViewers.toLocaleString('en-US') : '—'
    const rowClass = isFeatured ? ' class="recap-recent__featured"' : ''
    return `<tr${rowClass}><td data-label="Broadcast (UTC)">${titleCell}</td><td data-label="Category">${gameCell}</td><td class="sc-tnum" data-label="Messages">${item.messages.toLocaleString('en-US')}</td><td class="sc-tnum" data-label="Peak viewers">${viewersCell}</td></tr>`
  }).join('')
  return `<section class="recap-recent" aria-labelledby="recap-recent-title"><h2 id="recap-recent-title">Recent tracked broadcasts</h2><p class="recap-section-note">Ended broadcasts tracked by StreamPulse as of ${reviewed}. The featured broadcast uses its verified measured-minute message total; other rows show catalog message totals and peak viewers captured at review time, not checked minute by minute.</p><div class="recap-table-wrap"><table class="recap-table"><thead><tr><th scope="col">Broadcast (UTC)</th><th scope="col">Category</th><th scope="col">Messages</th><th scope="col">Peak viewers</th></tr></thead><tbody>${rows}</tbody></table></div></section>`
}

function categoryMarkup(game) {
  if (!game) return ''
  const parts = game.split(' · ').map(part => part.trim()).filter(Boolean)
  if (parts.length <= 2) return `<span class="recap-meta__pill">${escapeHtml(game)}</span>`
  const head = parts.slice(0, 2).join(' · ')
  const rest = parts.slice(2).join(' · ')
  return `<span class="recap-meta__pill">${escapeHtml(head)}</span><details class="recap-meta__more"><summary>+${parts.length - 2} more</summary><span class="recap-meta__more-list">${escapeHtml(rest)}</span></details>`
}

function channelHeaderAndMetricsMarkup(page, sortedMoments) {
  const sample = page.channelSample
  const start = Date.parse(page.startedAt)
  const first = new Date(start + sample.firstMinuteOffsetSeconds * 1000).toISOString()
  const end = new Date(start + page.durationSeconds * 1000).toISOString()
  const endDate = first.slice(0, 10) === end.slice(0, 10) ? '' : `${recapDate(end)} at `
  const window = `${recapDate(first)} at ${first.slice(11, 16)} to ${endDate}${end.slice(11, 16)} UTC`
  const avgPerMin = Math.round(sample.messages / page.nonMissingRollupMinutes)
  const metrics = [
    ['Chat messages', sample.messages.toLocaleString('en-US'), `${avgPerMin.toLocaleString('en-US')} / min avg`],
    ['Peak rate', `${sample.peakPerMinute.toLocaleString('en-US')}/min`, 'busiest measured minute'],
    ['Measured chat', `${page.nonMissingRollupMinutes.toLocaleString('en-US')} min`, page.coverage.state === 'complete' ? 'complete coverage' : 'consecutive minutes'],
  ]
  if (sample.peakViewers !== undefined) {
    metrics.push(['Peak viewers', sample.peakViewers.toLocaleString('en-US'), sample.totalEmoteUses !== undefined ? `${sample.totalEmoteUses.toLocaleString('en-US')} emote uses` : ''])
  } else if (sample.totalEmoteUses !== undefined) {
    metrics.push(['Measured emotes', sample.totalEmoteUses.toLocaleString('en-US'), 'all tracked providers'])
  }
  const twitchLink = `<a href="https://www.twitch.tv/${escapeHtml(page.login)}" rel="noopener noreferrer">twitch.tv/${escapeHtml(page.login)}</a>`
  const gamePill = categoryMarkup(page.game)
  const topMoment = sortedMoments[0]
  const topUrl = topMoment ? replayUrl(page, topMoment) : null
  const topVodOffset = topMoment ? replayOffsetSeconds(page, topMoment) : null
  const topStreamTime = topMoment ? timestamp(topMoment.offsetSeconds) : ''
  const topReplayTime = topVodOffset !== null ? timestamp(topVodOffset) : null
  const topClockLabel = topReplayTime && topReplayTime !== topStreamTime
    ? `Stream ${topStreamTime} · Twitch replay ${topReplayTime}`
    : `Stream ${topStreamTime}`
  const topEmotesInline = topMoment?.topEmotes?.length
    ? `Led by ${topMoment.topEmotes.map(em => `${escapeHtml(em.code)} (${em.count.toLocaleString('en-US')})`).join(', ')}.`
    : ''
  const topReplayCta = topUrl
    ? `<a class="btn btn-primary recap-spotlight__cta" href="${escapeHtml(topUrl)}" rel="noopener noreferrer">Watch on Twitch at ${topReplayTime ?? topStreamTime}</a>`
    : ''
  const timeline = page.archived ? '' : `<a class="btn ${topUrl ? 'btn-secondary' : 'btn-primary'}" href="/analytics/${page.login}/${sample.streamId}">Explore this broadcast’s timeline</a>`
  const latest = `<a class="btn btn-secondary" href="/analytics/${page.login}?view=latest" rel="nofollow">Open the latest broadcast in Analytics</a>`
  const replayCheckedNote = topUrl && page.replay
    ? `<p class="recap-spotlight__note">Replay link checked ${recapDate(page.replay.checkedAt)}. Twitch may remove or restrict VODs.</p>`
    : ''

  const spotlight = topMoment
    ? `<section class="recap-spotlight" aria-label="Top measured reaction"><div class="recap-spotlight__eyebrow"><span class="recap-moment__rank">#1</span><span class="recap-spotlight__title">Top measured reaction</span><span class="recap-spotlight__clock sc-tnum">${topClockLabel}</span></div>${topReplayCta ? `<div class="recap-actions recap-actions--primary">${topReplayCta}</div>` : ''}<p class="recap-spotlight__stats sc-tnum">${momentCounts(topMoment) ? `${momentCounts(topMoment)} · ` : ''}Reaction score ${topMoment.score}/100</p>${topEmotesInline ? `<p class="recap-spotlight__emotes">${topEmotesInline}</p>` : ''}<div class="recap-actions">${timeline}${latest}</div>${replayCheckedNote}</section>`
    : `<div class="recap-actions">${timeline}${latest}</div>`

  return `<div class="recap-meta"><p>Measured from ${window}.</p><div class="recap-meta__links">${twitchLink}${gamePill}</div></div><dl class="channel-stats-metrics">${metrics.map(([label, value, sub]) => `<div><dt>${label}</dt><dd>${value}</dd>${sub ? `<dd class="recap-metric-sub">${escapeHtml(sub)}</dd>` : ''}</div>`).join('')}</dl>${spotlight}`
}

/** Initials under a creator's picture, the account page's rule: "Kai Cenat" → KC, "CaseOh" → CA. */
export function avatarInitials(name) {
  const letters = String(name ?? '').replace(/[^\p{L}\p{N}]/gu, '')
  return (letters.slice(0, 1) + (String(name ?? '').match(/[_\s-](\p{L})/u)?.[1] ?? letters.slice(1, 2))).toUpperCase() || '·'
}

export function renderRecapSummary(page, pages = [], emotePages = {}) {
  if (page.usual) return renderUsualSummary(page, pages, emotePages)
  const heading = escapeHtml(recapHeading(page))
  const separator = '<span class="recap-breadcrumb__sep" aria-hidden="true">›</span>'
  const breadcrumb = `<nav class="muted public-document__back recap-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a>${separator}<a href="/recaps">Recaps</a>${separator}<span aria-current="page">${heading}</span></nav>`
  const titleBlock = page.avatarUrl
    ? `<header class="recap-hero"><span class="recap-avatar" aria-hidden="true"><span class="recap-avatar__initials">${escapeHtml(avatarInitials(page.displayName))}</span><img src="${escapeHtml(heroAvatarUrl(page.avatarUrl))}" alt="" width="48" height="48" loading="eager" decoding="async" referrerpolicy="no-referrer" /></span><h1>${heading}</h1></header>`
    : `<h1>${heading}</h1>`
  const sortedMoments = [...page.moments].sort((a, b) => b.score - a.score)
  const crosslinkTarget = selectCrosslink(page, pages)
  const others = otherRecaps(page, pages, { excludePath: crosslinkTarget?.path })
  // A profile links its creator's newest reviewed broadcast, which can start after the profile's own sample.
  const crosslinkLabel = page.kind !== 'channel' ? 'Channel profile'
    : `${Date.parse(crosslinkTarget?.startedAt) > Date.parse(page.startedAt) ? 'Later' : 'Earlier'} reviewed broadcast recap`
  const crosslink = crosslinkTarget
    ? `<p class="recap-crosslink">${crosslinkLabel}: <a href="${escapeHtml(crosslinkTarget.path)}">${escapeHtml(recapHeading(crosslinkTarget))}</a>.</p>`
    : ''
  const more = others.length ? `<h2>More recaps</h2><ul>${others.map(other => `<li><a href="${escapeHtml(other.path)}">${escapeHtml(recapHeading(other))}</a></li>`).join('')}</ul>` : ''
  const moments = sortedMoments.map((moment, idx) => {
    const label = timestamp(moment.offsetSeconds)
    const url = replayUrl(page, moment)
    const vodOffset = replayOffsetSeconds(page, moment)
    if (!page.channelSample && !moment.topEmotes?.length) {
      const time = url ? `<a href="${escapeHtml(url)}" rel="noopener noreferrer">Watch ${label} on Twitch</a>` : label
      return `<li id="moment-${moment.offsetSeconds}">${time} — ${momentWords(moment)}</li>`
    }
    const replayTime = vodOffset !== null ? timestamp(vodOffset) : null
    const alignDelta = page.replay?.alignmentOffsetSeconds ?? 0
    const clockLine = replayTime && alignDelta !== 0
      ? `Stream ${label} · Twitch replay ${replayTime} (${alignDelta > 0 ? `+${alignDelta}` : alignDelta}s)`
      : `Stream ${label}`
    const momentEmotes = moment.topEmotes?.length
      ? `<span class="recap-moment__emotes">Leading emotes in that minute: ${moment.topEmotes.map(em => `${escapeHtml(em.code)} (${em.count.toLocaleString('en-US')})`).join(', ')}.</span>`
      : ''
    const replayBtn = url
      ? `<a class="recap-replay-btn" href="${escapeHtml(url)}" rel="noopener noreferrer">Watch ${replayTime ?? label} on Twitch</a>`
      : ''
    return `<li id="moment-${moment.offsetSeconds}" class="recap-moment"><span class="recap-moment__rank" aria-hidden="true">#${idx + 1}</span><div class="recap-moment__body"><div class="recap-moment__head"><strong class="recap-moment__time">${clockLine}</strong> — ${momentWords(moment)}</div>${momentEmotes}${replayBtn}</div></li>`
  }).join('')

  const reviewed = recapDate(page.review.reviewedAt)
  const archived = page.archived ? `<p class="muted recap-archived">Archived snapshot · Reviewed ${reviewed}</p>` : ''
  const reviewLine = page.archived ? '' : `<p>Reviewed ${reviewed}. This summary is a reviewed snapshot.</p>`
  const intro = page.channelSample
    ? `${channelHeaderAndMetricsMarkup(page, sortedMoments)}<div class="recap-lead"><p>${escapeHtml(page.summary)}</p></div>`
    : `<p>${escapeHtml(page.summary)}</p><p>Stream started ${recapDate(page.startedAt)}. Recorded duration: ${timestamp(page.durationSeconds)}.</p><p>Game/category: ${page.game === undefined ? 'not available in this reviewed snapshot' : escapeHtml(page.game)}.</p>`
  const activityChart = page.channelSample ? activityChartMarkup(page, sortedMoments) : ''
  const recentStreams = page.channelSample ? recentStreamsMarkup(page, reviewed) : ''

  const maxEmote = Math.max(1, ...page.topEmotes.map(e => e.count))
  const totalEmotes = page.channelSample?.totalEmoteUses
  const useRichEmotes = Boolean(page.channelSample || page.topEmotes.some(e => e.provider))
  const emoteRows = page.topEmotes.map(emote => {
    if (!useRichEmotes) return `<li>${escapeHtml(emote.code)}: ${plural(emote.count, 'use', 'uses')}</li>`
    const pct = Math.max(3, Math.round((emote.count / maxEmote) * 100))
    const providerTag = emote.provider ? `<span class="recap-emote__provider">${PROVIDER_LABELS[emote.provider]}</span>` : ''
    const share = totalEmotes ? ` <span class="recap-emote__share">(${((emote.count / totalEmotes) * 100).toFixed(1)}%)</span>` : ''
    return `<li class="recap-emote"><div class="recap-emote__row"><span class="recap-emote__code">${escapeHtml(emote.code)}${providerTag}</span><span class="recap-emote__count sc-tnum">${plural(emote.count, 'use', 'uses')}${share}</span></div><div class="recap-emote__bar" aria-hidden="true"><span style="width:${pct}%"></span></div></li>`
  }).join('')
  const emoteDenominatorNote = totalEmotes !== undefined
    ? `<p class="recap-section-note">Percentages are calculated out of ${totalEmotes.toLocaleString('en-US')} total measured emote uses across the ${page.nonMissingRollupMinutes.toLocaleString('en-US')} measured minutes.</p>`
    : ''

  return `<article class="public-document panel" data-recap-summary>${breadcrumb}${titleBlock}${archived}${intro}${activityChart}<h2>Top chat reactions</h2><ol class="${page.channelSample ? 'recap-moments' : ''}">${moments}</ol>${page.replay ? `<p class="recap-section-note">Replay availability was checked ${recapDate(page.replay.checkedAt)}. Twitch may remove or restrict it.</p>` : '<p class="recap-section-note">No verified Twitch replay is currently available for this stream, so the times above have no replay links.</p>'}<h2>Most-used emotes in the measured data</h2><ul class="${useRichEmotes ? 'recap-emotes' : ''}">${emoteRows}</ul>${emoteDenominatorNote}${recentStreams}${crosslink}<h2>Coverage</h2><p>${escapeHtml(page.coverage.description)}</p>${reviewLine}<p class="recap-section-note">Counts are aggregated from minute rollups; missing minutes are excluded rather than treated as zero. Scores rank reactions within this broadcast only.${page.moments.some(moment => moment.topEmotes?.length) ? ' Per-moment leading emotes reflect the broadcast recap’s minute rollups, including localized burst emotes outside the stream’s overall top 15.' : ''} StreamPulse does not publish raw chat text.</p>${more}<p class="recap-footer-links"><a href="/help#install">Get StreamPulse for tracked Twitch streams</a> · <a href="/analytics">Explore tracked channels</a> · <a href="/guides/find-twitch-moments">How reactions are measured</a> · <a href="/guides/twitch-vod-timestamps">VOD timestamp builder</a> · <a href="/recaps">All recaps</a></p></article>`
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
      itemListElement: [...page.moments].sort((a, b) => b.score - a.score).map((moment, index) => ({
        '@type': 'ListItem', position: index + 1, name: `Reaction at ${timestamp(moment.offsetSeconds)}${momentCounts(moment) ? `: ${momentCounts(moment)}` : ''}`,
        url: replayUrl(page, moment) ?? `${SITE_ORIGIN}${page.path}#moment-${moment.offsetSeconds}`,
      })),
    },
  }).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026')
}

/** Reuse the real built analytics document (assets/CSP), replacing only its public snapshot. */
export function renderRecapDocument(shell, page, pages = [], emotePages = {}) {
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
  const summary = renderRecapSummary(page, pages, emotePages)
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

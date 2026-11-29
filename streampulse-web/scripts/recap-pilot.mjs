/** Build-only, reviewed aggregate snapshots. No network, chat text or scoring engine. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const SITE_ORIGIN = 'https://streampulse.stream'
export const FALLBACK_PATH = '/analytics-fallback'
const LOGIN = /^[a-z0-9_]{1,25}$/
const ID = /^\d{1,30}$/
const RESERVED = new Set(['hub', 'emotes', 'streams', 'explore', 'moments', 'newsroom', 'settings'])
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
const PAGE_KEYS = ['kind', 'login', 'streamId', 'displayName', 'game', 'title', 'description', 'summary', 'startedAt', 'durationSeconds', 'nonMissingRollupMinutes', 'coverage', 'moments', 'topEmotes', 'review', 'replay', 'channelSample']

function fail(message) { throw new Error(`Recap pilot: ${message}`) }
function record(value, label, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`)
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`${label}: unsupported field ${key}`)
}
function text(value, label, maximum = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) fail(`${label} must be nonempty bounded text`)
  return value.trim()
}
function number(value, label, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isFinite(value) || value < 0 || value > maximum) fail(`${label} must be finite and nonnegative`)
}
function date(value, label) {
  if (typeof value !== 'string' || !ISO.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 19) !== value.slice(0, 19)) fail(`${label} must be a UTC timestamp`)
}

/**
 * The draft gate: 60 stream minutes or 30 measured ones, honest coverage, and the stream's own top 3 moments.
 * Snapshot approvals expire. An explicit rolling channel approval keeps a dated fallback on its canonical page
 * while subsequent broadcasts are qualified independently.
 */
export function validatePilot(input, { now = new Date(), warn = message => console.warn(`Recap pilot: ${message}`) } = {}) {
  record(input, 'manifest', ['schemaVersion', 'pages'])
  if (input.schemaVersion !== 1 || !Array.isArray(input.pages) || input.pages.length > 20) fail('expected schemaVersion 1 and at most 20 pilot pages')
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
    if (page.game !== undefined) text(page.game, `${label}.game`, 200)
    date(page.startedAt, `${label}.startedAt`)
    number(page.durationSeconds, `${label}.durationSeconds`)
    number(page.nonMissingRollupMinutes, `${label}.nonMissingRollupMinutes`)
    if (page.nonMissingRollupMinutes > Math.ceil(page.durationSeconds / 60)) fail(`${label}: measured minutes exceed stream duration`)
    if (page.durationSeconds < 3600 && page.nonMissingRollupMinutes < 30) fail(`${label}: insufficient measured duration`)
    if (page.channelSample !== undefined) {
      const sample = page.channelSample
      record(sample, 'channelSample', ['streamId', 'firstMinuteOffsetSeconds', 'messages', 'peakPerMinute'])
      if (page.kind !== 'channel' || typeof sample.streamId !== 'string' || !ID.test(sample.streamId)) fail('channelSample must identify a broadcast on a channel page')
      for (const key of ['firstMinuteOffsetSeconds', 'messages', 'peakPerMinute']) {
        if (!Number.isSafeInteger(sample[key]) || sample[key] < 0) fail(`invalid channelSample ${key}`)
      }
      const measured = page.nonMissingRollupMinutes
      const windowMinutes = Math.ceil((page.durationSeconds - sample.firstMinuteOffsetSeconds) / 60)
      if (!Number.isSafeInteger(measured) || measured < 1 || measured > windowMinutes ||
        sample.peakPerMinute > sample.messages || sample.messages > sample.peakPerMinute * measured) fail('channelSample measurements disagree')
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
      record(moment, `${label}.moment`, ['offsetSeconds', 'score', 'chatCount', 'emoteCount'])
      number(moment.offsetSeconds, `${label}.moment.offsetSeconds`, page.durationSeconds)
      if (page.channelSample && (moment.offsetSeconds < page.channelSample.firstMinuteOffsetSeconds || moment.offsetSeconds >= page.durationSeconds)) fail('channelSample moment outside measured window')
      number(moment.score, `${label}.moment.score`, 100)
      if (offsets.has(moment.offsetSeconds)) fail(`${label}: duplicate moment offset`)
      offsets.add(moment.offsetSeconds)
      for (const key of ['chatCount', 'emoteCount']) if (moment[key] !== undefined) number(moment[key], `${label}.moment.${key}`)
    }
    if (!Array.isArray(page.topEmotes) || !page.topEmotes.length || page.topEmotes.length > 10) fail(`${label}: requires measured top emotes`)
    for (const emote of page.topEmotes) {
      record(emote, `${label}.emote`, ['code', 'count'])
      text(emote.code, 'emote code', 100)
      number(emote.count, 'emote count')
    }
    record(page.review, `${label}.review`, ['approved', 'reviewedAt', 'expiresAt', 'scope', 'sourceUrl', 'notes'])
    if (page.review.approved !== true) fail(`${label}: manual review is required`)
    date(page.review.reviewedAt, 'reviewedAt')
    const rolling = page.review.scope === 'rolling-channel'
    if (page.review.scope !== undefined && !rolling) fail(`${label}: invalid review scope`)
    if (rolling) {
      if (!page.channelSample || page.review.expiresAt !== undefined) fail(`${label}: rolling-channel approval requires a reviewed channel sample and no snapshot expiry`)
    } else {
      date(page.review.expiresAt, 'review expiresAt')
      if (Date.parse(page.review.expiresAt) <= Date.parse(page.review.reviewedAt)) fail(`${label}: review ends before it starts`)
    }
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
        if (typeof page.replay.vodId !== 'string' || !ID.test(page.replay.vodId) || !Number.isFinite(page.replay.alignmentOffsetSeconds)) fail(`${label}: replay needs exact VOD identity and alignment`)
        number(page.replay.durationSeconds, 'VOD duration')
        date(page.replay.checkedAt, 'replay checkedAt')
        date(page.replay.expiresAt, 'replay expiresAt')
        if (Date.parse(page.replay.checkedAt) > now.getTime() || Date.parse(page.replay.expiresAt) <= Date.parse(page.replay.checkedAt)) fail(`${label}: invalid replay verification window`)
      } else if (Object.keys(page.replay).some(key => key !== 'state')) fail(`${label}: unavailable replay must not carry a VOD capability`)
    }
    const path = `/analytics/${page.login}${page.kind === 'stream' ? `/${page.streamId}` : ''}`
    if (paths.has(path) || summaries.has(page.summary.trim()) || titles.has(page.title.trim()) || descriptions.has(page.description.trim())) fail(`${label}: duplicate path or explanatory summary`)
    paths.add(path); summaries.add(page.summary.trim()); titles.add(page.title.trim()); descriptions.add(page.description.trim())
    if (!rolling && Date.parse(page.review.expiresAt) <= now.getTime()) {
      warn(`${label} ${path}: review expired at ${page.review.expiresAt}; left out until it is reviewed again`)
      return null
    }
    const replay = page.replay?.state === 'available' && Date.parse(page.replay.expiresAt) > now.getTime() ? page.replay : null
    return { ...page, path, replay }
  })
  return pages.filter(Boolean).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}

export function readPilot(path, options) { return validatePilot(JSON.parse(readFileSync(path, 'utf8')), options) }
export function metadataForPage(page) {
  return { title: page.title, description: page.description, canonicalPath: page.path, robots: 'index,follow' }
}
/** The page heading: the title without the brand suffix, which belongs in the tab title only. */
export function recapHeading(page) {
  return page.title.replace(/\s+[—–-]\s+StreamPulse$/, '')
}
/** Newest first, for /recaps. */
export function recapIndex(pages) {
  return [...pages].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt) || (a.path < b.path ? -1 : 1))
    .map(page => ({ path: page.path, heading: recapHeading(page), description: page.description,
      ...(page.channelSample ? { channelName: page.displayName } : {}) }))
}
export function channelBaseline(page) {
  return { login: page.login, streamId: page.channelSample.streamId, startedAt: page.startedAt, endedAt: null,
    firstOffset: page.channelSample.firstMinuteOffsetSeconds, lastOffset: page.durationSeconds - 60,
    measured: page.nonMissingRollupMinutes, messages: page.channelSample.messages }
}
export function writeRuntimeManifests(root, pages) {
  const dir = join(root, 'src', 'generated')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'recap-page-list.json'), `${JSON.stringify(recapIndex(pages), null, 2)}\n`)
  // An in-app visit has no prerendered document template. Use the same reviewed, escaped markup.
  const channels = Object.fromEntries(pages.filter(page => page.channelSample).map(page =>
    [page.path, { heading: recapHeading(page), baseline: channelBaseline(page), html: renderRecapSummary(page, pages) }]))
  writeFileSync(join(dir, 'reviewed-channel-stats.json'), `${JSON.stringify(channels, null, 2)}\n`)
  writeFileSync(join(dir, 'recap-page-paths.json'), `${JSON.stringify(pages.map(page => ({ path: page.path, category: page.kind === 'channel' ? 'channel_summary' : 'stream_recap' })), null, 2)}\n`)
  writeFileSync(join(dir, 'recap-page-metadata.json'), `${JSON.stringify(Object.fromEntries(pages.map(page => [page.path, metadataForPage(page)])), null, 2)}\n`)
}

export function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
/** A UTC date for readers, written like the Changelog's ("Oct 17, 2026"), with the exact time kept in the tag. */
const RECAP_DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export function recapDate(iso) {
  return `<time datetime="${escapeHtml(iso)}">${escapeHtml(RECAP_DATE.format(new Date(iso)))}</time>`
}
function timestamp(seconds) {
  const total = Math.floor(seconds)
  return `${Math.floor(total / 3600)}:${String(Math.floor(total / 60) % 60).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
export function replayUrl(page, moment) {
  const offset = page.replay && moment.offsetSeconds + page.replay.alignmentOffsetSeconds
  if (!page.replay || offset < 0 || offset >= page.replay.durationSeconds) return null
  return `https://www.twitch.tv/videos/${page.replay.vodId}?t=${Math.floor(offset)}s`
}

/** Up to five other reviewed recaps: this channel's first, then the newest. */
export function otherRecaps(page, pages) {
  const sameChannel = other => other.login === page.login ? 0 : 1
  return pages.filter(other => other.path !== page.path)
    .sort((a, b) => sameChannel(a) - sameChannel(b) || Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, 5)
}

function channelStatsMarkup(page) {
  const sample = page.channelSample
  const start = Date.parse(page.startedAt)
  const first = new Date(start + sample.firstMinuteOffsetSeconds * 1000).toISOString()
  const end = new Date(start + page.durationSeconds * 1000).toISOString()
  const endDate = first.slice(0, 10) === end.slice(0, 10) ? '' : `${recapDate(end)} at `
  const window = `${recapDate(first)} at ${first.slice(11, 16)} to ${endDate}${end.slice(11, 16)} UTC`
  const metrics = [
    ['Chat messages', sample.messages],
    ['Peak messages per minute', sample.peakPerMinute],
    ['Measured minutes', page.nonMissingRollupMinutes],
  ]
  return `<p>Measured from ${window}.</p><dl class="channel-stats-metrics">${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${value.toLocaleString('en-US')}</dd></div>`).join('')}</dl><p><a href="/analytics/${page.login}/${sample.streamId}">Explore this broadcast’s timeline</a></p>`
}

export function renderRecapSummary(page, pages = []) {
  const heading = escapeHtml(recapHeading(page))
  const separator = '<span class="recap-breadcrumb__sep" aria-hidden="true">›</span>'
  const breadcrumb = `<nav class="muted public-document__back recap-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a>${separator}<a href="/recaps">Recaps</a>${separator}<span aria-current="page">${heading}</span></nav>`
  const others = otherRecaps(page, pages)
  const more = others.length ? `<h2>More recaps</h2><ul>${others.map(other => `<li><a href="${escapeHtml(other.path)}">${escapeHtml(recapHeading(other))}</a></li>`).join('')}</ul>` : ''
  const moments = [...page.moments].sort((a, b) => b.score - a.score).map(moment => {
    const label = timestamp(moment.offsetSeconds)
    const url = replayUrl(page, moment)
    return `<li id="moment-${moment.offsetSeconds}">${url ? `<a href="${escapeHtml(url)}" rel="noopener noreferrer">${label}: watch the reaction</a>` : `${label}: reaction recorded`} — score ${moment.score}${moment.chatCount === undefined ? '' : `; ${moment.chatCount} chat messages in this minute`}${moment.emoteCount === undefined ? '' : `; ${moment.emoteCount} emote uses`}</li>`
  }).join('')
  const timeframe = page.channelSample ? channelStatsMarkup(page) : `<p>Stream started ${recapDate(page.startedAt)}. Recorded duration: ${timestamp(page.durationSeconds)}.</p>`
  const category = page.channelSample && !page.game ? '' : `<p>Game/category: ${page.game === undefined ? 'not available in this reviewed snapshot' : escapeHtml(page.game)}.</p>`
  const summary = `<p>${escapeHtml(page.summary)}</p>${page.channelSample ? '<p>This measured window stays here until a finished broadcast has enough verified data.</p>' : ''}`
  const intro = page.channelSample ? timeframe + summary : summary + timeframe
  return `<article class="public-document panel" data-recap-summary>${breadcrumb}<h1>${heading}</h1>${intro}${category}<h2>Coverage</h2><p>${escapeHtml(page.coverage.state)}: ${escapeHtml(page.coverage.description)}</p><p>Reviewed ${recapDate(page.review.reviewedAt)}. This is a reviewed snapshot; the interactive page shows current availability.</p><h2>Top chat reactions</h2><ol>${moments}</ol>${page.replay ? `<p>Replay availability was checked ${recapDate(page.replay.checkedAt)}. Twitch may remove or restrict it.</p>` : '<p>Archive summary: no verified replay is currently available. Reaction measurements remain below; replay links are disabled.</p>'}<h2>Most-used emotes in the measured data</h2><ul>${page.topEmotes.map(emote => `<li>${escapeHtml(emote.code)}: ${emote.count} uses</li>`).join('')}</ul>${more}<p><a href="/help#install">Get StreamPulse for tracked Twitch streams</a> · <a href="/analytics">Explore tracked channels</a></p></article>`
}

export function recapStructuredData(page, finished) {
  return JSON.stringify({
    '@context': 'https://schema.org', '@type': 'WebPage',
    name: page.title, description: page.description, url: `${SITE_ORIGIN}${page.path}`,
    dateModified: pageModifiedAt(page, finished),
    breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Recaps', item: `${SITE_ORIGIN}/recaps` },
      { '@type': 'ListItem', position: 3, name: recapHeading(page), item: `${SITE_ORIGIN}${page.path}` },
    ] },
    mainEntity: { '@type': 'ItemList', name: 'Measured chat reactions',
      itemListElement: [...(finished?.moments ?? page.moments)].sort((a, b) => b.score - a.score).map((moment, index) => ({
        '@type': 'ListItem', position: index + 1, name: `Reaction at ${timestamp(moment.offsetSeconds)}; score ${moment.score}`,
        url: (!finished && replayUrl(page, moment)) || `${SITE_ORIGIN}${page.path}#moment-${moment.offsetSeconds}`,
      })),
    },
  }).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026')
}

/** Reuse the real built analytics document (assets/CSP), replacing only its public snapshot. */
export function renderRecapDocument(shell, page, pages = [], finished, finishedHtml) {
  let html = shell.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(page.title)}</title>`)
  const canonical = `${SITE_ORIGIN}${page.path}`
  const meta = (attribute, key, value) => {
    const tag = `<meta ${attribute}="${key}" content="${escapeHtml(value)}" />`
    const pattern = new RegExp(`<meta\\s+${attribute}="${key}"[^>]*>`, 'i')
    html = pattern.test(html) ? html.replace(pattern, () => tag) : html.replace('</head>', () => `${tag}</head>`)
  }
  for (const [attribute, key, value] of [
    ['name', 'description', page.description], ['name', 'robots', 'index,follow'],
    ['property', 'og:title', page.title], ['property', 'og:description', page.description], ['property', 'og:url', canonical],
    ['name', 'twitter:title', page.title], ['name', 'twitter:description', page.description],
  ]) meta(attribute, key, value)
  const canonicalTag = `<link rel="canonical" href="${canonical}" />`
  html = html.replace(/<link\s+rel="canonical"[^>]*>/i, () => canonicalTag)
  const boundary = /<!--public-root:start-->[\s\S]*?<!--public-root:end-->/
  if (!boundary.test(html)) fail('missing public root markers in the built document')
  const summary = finishedHtml ?? renderRecapSummary(page, pages)
  html = html.replace(boundary, () => `<!--public-root:start--><div id="root" data-prerendered>${summary}</div><!--public-root:end--><template id="reviewed-recap-summary" data-canonical-path="${page.path}">${summary}</template>`)
  const initialStats = finished ? `<script type="application/json" id="published-channel-stats">${JSON.stringify(finished).replaceAll('<', '\\u003c')}</script>` : ''
  return html.replace('</head>', () => `${initialStats}<script type="application/ld+json">${recapStructuredData(page, finished)}</script></head>`)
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

function pageModifiedAt(page, finished) {
  return finished && Date.parse(finished.endedAt) > Date.parse(page.review.reviewedAt) ? finished.endedAt : page.review.reviewedAt
}
export function sitemapWithRecaps(source, pages, finishedByPath = {}) {
  return source.replace('</urlset>', `${pages.map(page => `  <url><loc>${SITE_ORIGIN}${page.path}</loc><lastmod>${pageModifiedAt(page, finishedByPath[page.path])}</lastmod></url>`).join('\n')}\n</urlset>`)
}

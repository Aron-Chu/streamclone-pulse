import { createElement } from 'react'
import { renderToString } from 'react-dom/server.browser'
import manifest from '../../content/recap-pilot.json'
import { advancesChannelStats, latestChannelStats, publishedChannelStats } from '../../src/lib/channelStats.mjs'
import { FinishedChannelSummary } from '../../src/ui/FinishedChannelSummary'

const LOGIN = 'piratesoftware'
const PATH = `/analytics/${LOGIN}`
const CANONICAL = `https://streampulse.stream${PATH}`
const API = 'https://api.streampulse.stream/v1/portal/analytics'
const INTERVAL = 5 * 60_000
const entry = manifest.pages.find(page => page.login === LOGIN && page.kind === 'channel')
const sample = entry?.channelSample
const approved = sample && entry.review.approved && entry.review.scope === 'rolling-channel'
const seed = approved ? { login: LOGIN, streamId: sample.streamId, startedAt: entry.startedAt,
  endedAt: null, firstOffset: sample.firstMinuteOffsetSeconds, lastOffset: entry.durationSeconds - 60,
  measured: entry.nonMissingRollupMinutes, messages: sample.messages } : null
const heading = entry?.title.replace(/\s+[—–-]\s+StreamPulse$/, '')

const ROOT = /<!--public-root:start-->[\s\S]*?<!--public-root:end-->/
const TEMPLATE = /<template id="reviewed-recap-summary" data-canonical-path="\/analytics\/piratesoftware">[\s\S]*?<\/template>/
const EMBED = /<script type="application\/json" id="published-channel-stats">([^<]*)<\/script>/
const SCHEMA = /<script type="application\/ld\+json">([^<]*)<\/script>/g

function parse(text) {
  try { return JSON.parse(text) } catch { return null }
}

function json(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

async function boundedText(response, maxBytes) {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      size += value.byteLength
      if (size > maxBytes) throw new Error('Response exceeded size limit')
      text += decoder.decode(value, { stream: true })
    }
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

function approvedDocument(html) {
  return html.includes(`<link rel="canonical" href="${CANONICAL}" />`) &&
    html.includes('<meta name="robots" content="index,follow" />') && ROOT.test(html) && TEMPLATE.test(html)
}

export function refreshDocument(html, record) {
  if (!seed || !approvedDocument(html)) return html
  const stats = publishedChannelStats(record?.sample, seed)
  if (!stats || typeof record.publishedAt !== 'string' || !Number.isFinite(Date.parse(record.publishedAt)) ||
      Date.parse(record.publishedAt) < Date.parse(stats.endedAt) || Date.parse(record.publishedAt) > Date.now()) return html
  const embedded = publishedChannelStats(parse(html.match(EMBED)?.[1]), seed)
  if (embedded && !advancesChannelStats(stats, embedded)) return html

  const schemaTag = [...html.matchAll(SCHEMA)].find(([, data]) => {
    const entity = parse(data)
    return entity?.url === CANONICAL && entity?.['@type'] === 'WebPage' && entity.mainEntity?.['@type'] === 'ItemList'
  })
  if (!schemaTag) return html
  const markup = renderToString(createElement(FinishedChannelSummary, { heading, stats }))
  const schema = parse(schemaTag[1])
  schema.dateModified = record.publishedAt
  schema.mainEntity.itemListElement = stats.moments.map((moment, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: `Reaction at ${moment.offsetSeconds} seconds`,
    url: `${CANONICAL}#moment-${moment.offsetSeconds}`,
  }))
  const embeddedTag = `<script type="application/json" id="published-channel-stats">${json(stats)}</script>`
  return html.replace(ROOT, () => `<!--public-root:start--><div id="root" data-prerendered>${markup}</div><!--public-root:end-->`)
    .replace(TEMPLATE, () => `<template id="reviewed-recap-summary" data-canonical-path="${PATH}">${markup}</template>`)
    .replace(EMBED, '')
    .replace(schemaTag[0], () => `${embeddedTag}<script type="application/ld+json">${json(schema)}</script>`)
}

export async function handleRequest(request, env, origin = fetch) {
  const url = new URL(request.url)
  if (url.origin !== 'https://streampulse.stream' || url.pathname !== PATH) return new Response(null, { status: 404 })
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })

  // A public copy, independent of visitor identity or tracking query strings.
  let upstream
  try {
    upstream = await origin(CANONICAL, { headers: { Accept: 'text/html' }, credentials: 'omit', redirect: 'manual', signal: AbortSignal.timeout(7000) })
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
  const fallback = () => request.method === 'HEAD' ? new Response(null, upstream) : upstream
  if (!seed || upstream.status !== 200 || upstream.headers.has('set-cookie') ||
      upstream.headers.has('x-robots-tag') || !upstream.headers.get('content-type')?.includes('text/html')) return fallback()
  try {
    const html = await boundedText(upstream.clone(), 1024 * 1024)
    if (!approvedDocument(html)) return fallback()
    const stub = env.PIRATE_STATS.get(env.PIRATE_STATS.idFromName(LOGIN))
    const stored = await stub.fetch('https://channel-stats.internal/snapshot', { signal: AbortSignal.timeout(2000) })
    if (!stored.ok) return fallback()
    const output = refreshDocument(html, await stored.json())
    if (output === html) return fallback()

    const headers = new Headers(upstream.headers)
    for (const name of ['content-length', 'content-encoding', 'last-modified', 'etag', 'cdn-cache-control', 'cloudflare-cdn-cache-control']) headers.delete(name)
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
    void upstream.body?.cancel().catch(() => {})
    return new Response(request.method === 'HEAD' ? null : output, { headers })
  } catch { return fallback() }
}

export class PirateSoftwareStats {
  constructor(ctx) {
    this.storage = ctx.storage
  }

  async fetch(request) {
    if (request.method !== 'GET' || new URL(request.url).pathname !== '/snapshot') return new Response(null, { status: 404 })
    if (await this.storage.getAlarm() === null) await this.storage.setAlarm(Date.now() + 1000)
    return Response.json(await this.storage.get('published') ?? null)
  }

  async alarm() {
    if (!seed) return
    await this.storage.setAlarm(Date.now() + INTERVAL)
    try {
      const before = publishedChannelStats((await this.storage.get('published'))?.sample, seed)
      const signal = AbortSignal.timeout(25_000)
      const candidate = await latestChannelStats(before ?? seed, async path => {
        const response = await fetch(API + path, { headers: { Accept: 'application/json' }, credentials: 'omit', redirect: 'manual', signal })
        if (!response.ok) throw Object.assign(new Error('Portal read failed'), { status: response.status })
        if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Expected portal JSON')
        return JSON.parse(await boundedText(response, 4 * 1024 * 1024))
      }, signal)
      if (!candidate) return
      await this.storage.transaction(async txn => {
        const previous = publishedChannelStats((await txn.get('published'))?.sample, seed)
        if (advancesChannelStats(candidate, previous ?? seed)) {
          await txn.put('published', { sample: candidate, publishedAt: new Date().toISOString() })
        }
      })
    } catch {
      console.warn('PirateSoftware snapshot refresh failed; retaining the saved broadcast.')
    }
  }
}

export default { fetch: (request, env) => handleRequest(request, env) }

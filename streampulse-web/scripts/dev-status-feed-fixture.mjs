#!/usr/bin/env node
/**
 * Dev-only status snapshot server, so /status can be looked at in every scenario without the
 * status probe. It serves the status-feed v1 fixtures in scripts/fixtures/statusFeedFixtures.mjs,
 * built fresh against the clock on every read. Made-up times and counts only.
 *
 * Usage (two terminals):
 *   npm run dev:status-feed
 *   VITE_STATUS_FEED_URL=http://127.0.0.1:8099/status/feed.json npm run dev
 * Pick a scenario by opening http://127.0.0.1:8099/scenario/<name>:
 *   healthy, unreachable, errors, chat-behind, checks-stopped, stale, none
 * The page reads again within a minute, or at once with Check again.
 *
 * It also answers the page's own browser check (/v1/extension/health) to suit the scenario, so
 * the preview needs no live API: start vite with VITE_ALLOW_LOCAL_BACKEND=1 and open
 * /status?spBackend=http://127.0.0.1:8099 (the dev build stores it before the first request).
 *
 * 8099 is the local port the page's connect-src allows, the same one dev-discovery-fixture.mjs
 * uses, so run one of the two at a time.
 */

import { createServer } from 'node:http'
import { STATUS_FEED_SCENARIOS, statusFeedFixture } from './fixtures/statusFeedFixtures.mjs'

const PORT = Number(process.env.SP_STATUS_FEED_PORT || 8099)
const HOST = '127.0.0.1'
// Only the portal's own dev origins, plus any listed in SP_STATUS_FEED_ORIGINS. Not a wildcard.
const ALLOWED_ORIGINS = new Set([
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:5174',
  ...(process.env.SP_STATUS_FEED_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean),
])
let scenario = STATUS_FEED_SCENARIOS.includes(process.env.SP_STATUS_FEED_SCENARIO) ? process.env.SP_STATUS_FEED_SCENARIO : 'healthy'

function send(request, response, status, body, type = 'application/json') {
  const origin = request.headers.origin
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin)
    response.setHeader('Vary', 'Origin')
  }
  response.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Accept')
  response.setHeader('Cache-Control', 'no-store')
  response.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` })
  response.end(request.method === 'HEAD' ? undefined : body)
}

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', `http://${HOST}:${PORT}`)
  if (request.method === 'OPTIONS') return send(request, response, 204, '')
  if (request.method !== 'GET' && request.method !== 'HEAD') return send(request, response, 405, JSON.stringify({ error: 'method_not_allowed' }))
  if (pathname === '/status/feed.json') {
    const feed = statusFeedFixture(scenario)
    return feed ? send(request, response, 200, JSON.stringify(feed)) : send(request, response, 404, JSON.stringify({ error: 'not_found' }))
  }
  if (pathname === '/v1/extension/health') {
    // Servers that can't be reached drop the connection; API errors answer 503.
    if (scenario === 'unreachable') return request.socket.destroy()
    if (scenario === 'errors') return send(request, response, 503, JSON.stringify({ error: 'unavailable' }))
    return send(request, response, 200, JSON.stringify({ ok: true, version: 'fixture' }))
  }
  const pick = /^\/scenario\/([a-z-]+)$/.exec(pathname)
  if (pick) {
    if (!STATUS_FEED_SCENARIOS.includes(pick[1])) return send(request, response, 404, `Unknown scenario. Pick one of: ${STATUS_FEED_SCENARIOS.join(', ')}\n`, 'text/plain')
    scenario = pick[1]
    console.log(`[status-feed] scenario: ${scenario}`)
    return send(request, response, 200, `Scenario: ${scenario}\n`, 'text/plain')
  }
  if (pathname === '/') return send(request, response, 200, `Scenario: ${scenario}\nPick one at /scenario/<name>: ${STATUS_FEED_SCENARIOS.join(', ')}\n`, 'text/plain')
  return send(request, response, 404, JSON.stringify({ error: 'not_found' }))
})

server.listen(PORT, HOST, () => {
  console.log(`[status-feed] listening on http://${HOST}:${PORT} · scenario: ${scenario}`)
})

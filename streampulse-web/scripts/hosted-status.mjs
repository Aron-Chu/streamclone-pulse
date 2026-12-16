#!/usr/bin/env node
/**
 * Viewer status against the configured hosted API (default: api.streampulse.stream).
 * Usage: VITE_BACKEND_URL=https://api.streampulse.stream npm run status:hosted
 *
 * Ignores localhost from .env files and from CLI VITE_BACKEND_URL — status:hosted always probes production.
 */

import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isHostedApiUrl, HOSTED_API_ORIGIN } from '../../scripts/lib/hosted-api-origin.mjs'

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_API = HOSTED_API_ORIGIN
const LOCAL_PATTERN = /localhost|127\.0\.0\.1|laptopworker|:8090/i

function isLocalBackend(url) {
  return LOCAL_PATTERN.test(url)
}

/**
 * status:hosted may only probe the hosted API hostname — never an env/file override
 * that points elsewhere (CodeQL js/file-access-to-http).
 */
function readBackendUrl() {
  const cli = process.env.VITE_BACKEND_URL?.trim().replace(/\/+$/, '')
  if (cli) {
    if (isLocalBackend(cli) || !isHostedApiUrl(cli)) {
      console.warn('[status:hosted] ignoring non-hosted VITE_BACKEND_URL — using hosted default')
      return DEFAULT_API
    }
    return DEFAULT_API
  }
  for (const name of ['.env.development.local', '.env.local', '.env']) {
    const path = resolve(webRoot, name)
    if (!existsSync(path)) continue
    const text = readFileSync(path, 'utf8')
    const match = text.match(/^VITE_BACKEND_URL=(.+)$/m)
    if (match) {
      const fromFile = match[1].trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '')
      if (isLocalBackend(fromFile) || !isHostedApiUrl(fromFile)) {
        console.warn(`[status:hosted] ignoring non-hosted URL in ${name} — using hosted default`)
      }
      // Always use the hardcoded hosted origin for outbound probes.
      return DEFAULT_API
    }
  }
  return DEFAULT_API
}

async function fetchJson(url) {
  const started = Date.now()
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) })
  const latencyMs = Date.now() - started
  if (!res.ok) {
    throw new Error(`${url} → HTTP ${res.status}`)
  }
  return { data: await res.json(), latencyMs }
}

function line(label, value) {
  console.log(`  ${label.padEnd(22)} ${value}`)
}

function requireKeys(obj, keys, label) {
  const missing = keys.filter((k) => obj?.[k] === undefined)
  if (missing.length > 0) {
    throw new Error(`${label} missing keys: ${missing.join(', ')}`)
  }
}

const base = readBackendUrl()
let portalVersion = 'dev'
try {
  const pkg = JSON.parse(readFileSync(resolve(webRoot, 'package.json'), 'utf8'))
  portalVersion = pkg.version ?? 'dev'
} catch {
  /* ignore */
}

console.log(`\nStreamPulse hosted status\n  API: ${base}\n  Portal pkg: ${portalVersion}\n`)

try {
  const { data: health, latencyMs: healthMs } = await fetchJson(`${base}/v1/extension/health`)
  line('Extension health', health.ok ? `OK (${healthMs}ms)` : 'FAIL')
  line('Version', health.version ?? '—')
} catch (err) {
  console.error(`  Extension health FAIL: ${err instanceof Error ? err.message : err}`)
  process.exitCode = 1
}

try {
  const { data: status, latencyMs: statusMs } = await fetchJson(`${base}/v1/public/status`)
  requireKeys(status, ['status', 'api', 'degraded', 'updatedAt'], 'public status')
  line('Public status', `${status.status} (${statusMs}ms)`)
  line('Status degraded', String(status.degraded))
  line('Status updated', status.updatedAt ?? '—')
} catch (err) {
  console.error(`  Public status FAIL: ${err instanceof Error ? err.message : err}`)
  process.exitCode = 1
}

try {
  const { data: hub, latencyMs: hubMs } = await fetchJson(`${base}/v1/public/hub`)
  requireKeys(hub, ['generatedAt', 'poolSize', 'coverage', 'corpus'], 'public hub')
  const cov = hub.coverage ?? {}
  const corpus = hub.corpus ?? {}

  console.log('\nLive coverage')
  line('Hub latency', `${hubMs}ms`)
  line('Coverage state', cov.state ?? '—')
  line('Live channels', String(cov.liveChannels ?? '—'))

  console.log('\nCorpus (aggregates)')
  line('Streams tracked', String(corpus.streamsTracked ?? '—'))
  line('Chat processed', String(corpus.chatMessagesProcessed ?? '—'))
  line('VODs analyzed', String(corpus.vodsAnalyzed ?? '—'))
  line('Emotes indexed', String(corpus.emotesIndexed ?? '—'))
  line('Hub live rows', String((hub.liveChannels ?? []).length))
  line('Activity points', String((hub.activity?.points ?? []).length))
  line('Live moments status', String(hub.livePulseMomentsStatus ?? '—'))
} catch (err) {
  console.error(`  Hub/corpus FAIL: ${err instanceof Error ? err.message : err}`)
  process.exitCode = 1
}

try {
  const bucketT = Math.floor(Date.now() / 1000 / 60) * 60
  const { data: moments, latencyMs } = await fetchJson(
    `${base}/v1/public/hub/moments?bucketT=${bucketT}&limit=5`,
  )
  requireKeys(moments, ['status', 'moments', 'bucketT'], 'hub moments')
  line('\nHub moments sample', `HTTP OK (${latencyMs}ms)`)
  line('  status', moments.status ?? '—')
  line('  count', String((moments.moments ?? []).length))
} catch (err) {
  console.error(`  Hub moments FAIL: ${err instanceof Error ? err.message : err}`)
  process.exitCode = 1
}

try {
  const { data: live, latencyMs } = await fetchJson(
    `${base}/v1/portal/analytics/channels/xqc/live`,
  )
  line('\nSample channel (xqc)', `HTTP OK (${latencyMs}ms)`)
  line('  state', live.state ?? '—')
  line('  rollup buckets', String(live.rollups?.length ?? 0))
} catch (err) {
  console.error(`  Portal sample FAIL: ${err instanceof Error ? err.message : err}`)
  process.exitCode = 1
}

console.log('\nDev backend hints')
line('Portal env file', existsSync(resolve(webRoot, '.env.development.local')) ? 'present' : 'missing (uses code default)')
line('Resolved API', base)
console.log(
  '\nIf charts still load localhost data in the browser, clear sessionStorage:\n  sessionStorage.removeItem("sp.backendUrlOverride")\n',
)

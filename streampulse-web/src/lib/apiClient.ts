import { DEFAULT_BACKEND_URL, getBackendUrlOverride } from './auth'

export type ApiErrorKind = 'unreachable' | 'aborted' | 'timeout' | 'response_too_large' | 'unauthorized' | 'rate_limited' | 'server' | 'bad_request'
export interface ApiError { kind: ApiErrorKind; message: string; status: number; code?: string; body?: unknown; hint?: string; retryAfterMs?: number }
export interface ApiClientOptions extends Omit<RequestInit, 'body'> {
  gated?: boolean
  /** Body credentials or personal data: enforce the destination, as for a gated call. */
  sensitive?: boolean
  timeoutMs?: number
  maxResponseBytes?: number
  /** Enables mutation retry only when the server supports this idempotency key. */
  idempotencyKey?: string
  /**
   * The origin builds this read slowly (the public hub): a second attempt would
   * start its build over. None after a 504 (the edge gave up waiting on it), or
   * once 30 s have passed in this read.
   */
  slowOrigin?: boolean
  /** The first attempt's answer, when the document asked for this address before the page's code ran (scripts/hub-early.js). */
  early?: EarlyRead
  /** Called when a good answer's headers arrive, before its body is read. */
  onAnswer?: () => void
  body?: BodyInit | Record<string, unknown> | null
}
/** A read under way: its body is already being read, as text. */
export interface EarlyRead { url: string; receivedAt: number; response: Promise<Response>; text?: Promise<string>; abort(): void }
export interface ApiClientResult<T> { data: T; cache?: 'HIT' | 'MISS' | 'BYPASS'; status: number; receivedAt?: number; hubCopyAge?: string | null; responseAge?: string | null; responseDate?: string | null; responseCacheControl?: string | null }

const DEFAULT_TIMEOUT_MS = 8_000
const DEFAULT_MAX_RESPONSE_BYTES = 4 * 1024 * 1024
const SLOW_ORIGIN_RETRY_WINDOW_MS = 30_000
const SAFE_RETRY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const GATED_PATH = /^\/v1\/(?:extension|analytics|portal|pulse)(?:\/|$)/

export function getBackendUrl(): string { return (getBackendUrlOverride() ?? DEFAULT_BACKEND_URL).replace(/\/+$/, '') }
function buildUrl(path: string): string { return new URL(path, `${getBackendUrl()}/`).toString() }
function assertCredentialDestination(url: string): void {
  const destination = new URL(url)
  const trusted = new URL(getBackendUrl())
  if (destination.origin !== trusted.origin || !GATED_PATH.test(destination.pathname)) {
    throw new TypeError('Credential-bearing API request is outside the trusted StreamPulse boundary')
  }
}
function jitter(ms: number): number { return ms + Math.floor(Math.random() * 400) }
function abortReason(signal: AbortSignal): unknown { return signal.reason ?? new DOMException('Aborted', 'AbortError') }
async function abortableSleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) throw { kind: 'aborted', message: 'Request was cancelled', status: 0 } satisfies ApiError
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(done, ms)
    function done() { signal?.removeEventListener('abort', cancelled); resolve() }
    function cancelled() { window.clearTimeout(timer); reject({ kind: 'aborted', message: 'Request was cancelled', status: 0 } satisfies ApiError) }
    signal?.addEventListener('abort', cancelled, { once: true })
  })
}
function deadlineSignal(caller: AbortSignal | null | undefined, timeoutMs: number) {
  const controller = new AbortController()
  let timedOut = false
  const forward = () => controller.abort(caller?.reason)
  if (caller?.aborted) forward(); else caller?.addEventListener('abort', forward, { once: true })
  const timer = window.setTimeout(() => { timedOut = true; controller.abort(new DOMException('Request deadline exceeded', 'TimeoutError')) }, timeoutMs)
  return { signal: controller.signal, timedOut: () => timedOut, dispose: () => { window.clearTimeout(timer); caller?.removeEventListener('abort', forward) } }
}
async function readBody(res: Response, signal: AbortSignal, maxBytes: number): Promise<unknown> {
  const declared = Number(res.headers.get('Content-Length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    void res.body?.cancel('response too large').catch(() => undefined)
    throw { kind: 'response_too_large', message: 'API response exceeds the allowed size', status: res.status } satisfies ApiError
  }
  const reader = res.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let received = 0
  let rejectCancelled: ((reason?: unknown) => void) | undefined
  const onAbort = () => rejectCancelled?.(abortReason(signal))
  const cancelled = new Promise<never>((_resolve, reject) => {
    rejectCancelled = reject
    if (signal.aborted) reject(abortReason(signal)); else signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), cancelled])
      if (done) break
      received += value.byteLength
      if (received > maxBytes) {
        void reader.cancel('response too large')
        throw { kind: 'response_too_large', message: 'API response exceeds the allowed size', status: res.status } satisfies ApiError
      }
      chunks.push(value)
    }
  } catch (error) {
    if (signal.aborted) void reader.cancel(abortReason(signal)).catch(() => undefined)
    throw error
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
  const combined = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength }
  return parseBody(new TextDecoder().decode(combined), res)
}
function parseBody(text: string, res: Response): unknown {
  if (!text) return null
  try { return JSON.parse(text) as unknown } catch {
    if (res.ok) {
      throw { kind: 'server', message: 'API returned invalid JSON', status: res.status, code: 'invalid_json_response' } satisfies ApiError
    }
    return { error: text }
  }
}

/** The early read's body: cut off with `signal`, and held to the same size. */
async function readEarlyBody(early: EarlyRead, res: Response, maxBytes: number): Promise<unknown> {
  const text = await (early.text ?? res.text())
  if (text.length > maxBytes) throw { kind: 'response_too_large', message: 'API response exceeds the allowed size', status: res.status } satisfies ApiError
  return parseBody(text, res)
}

export function normalizeApiError(status: number, body: unknown, retryAfterHeader?: string | null): ApiError {
  const record = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const hint = typeof record.hint === 'string' ? record.hint : undefined
  const message = typeof record.error === 'string' ? record.error : typeof record.message === 'string' ? record.message : `HTTP ${status}`
  const code = typeof record.code === 'string' ? record.code : typeof record.error === 'string' ? record.error : undefined
  let retryAfterMs: number | undefined
  if (retryAfterHeader?.trim()) {
    const raw = retryAfterHeader.trim()
    if (/^\d+$/.test(raw)) retryAfterMs = Math.min(120_000, Math.max(1_000, Math.round(Number(raw) * 1000)))
    else { const when = Date.parse(raw); if (Number.isFinite(when)) retryAfterMs = Math.min(120_000, Math.max(1_000, when - Date.now())) }
  }
  if (status === 401) return { kind: 'unauthorized', message, status, code, body, hint, retryAfterMs }
  if (status === 429) return { kind: 'rate_limited', message, status, code, body, hint, retryAfterMs }
  if (status >= 500) return { kind: 'server', message, status, code, body, hint, retryAfterMs }
  return { kind: 'bad_request', message, status, code, body, hint, retryAfterMs }
}
function parseCacheHeader(value: string | null): ApiClientResult<unknown>['cache'] {
  const upper = value?.toUpperCase() ?? ''
  if (upper.includes('HIT')) return 'HIT'; if (upper.includes('MISS')) return 'MISS'; if (upper.includes('BYPASS')) return 'BYPASS'; return undefined
}
export function isApiError(value: unknown): value is ApiError { return typeof value === 'object' && value !== null && 'kind' in value && typeof (value as ApiError).kind === 'string' }

export async function apiClient<T = unknown>(path: string, options: ApiClientOptions = {}): Promise<ApiClientResult<T>> {
  const { gated = false, sensitive = false, timeoutMs = DEFAULT_TIMEOUT_MS, maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES, idempotencyKey, slowOrigin = false, early, onAnswer, headers, body, signal: callerSignal, ...rest } = options
  const url = buildUrl(path)
  const requestHeaders = new Headers(headers)
  // A caller-supplied credential must obey the same boundary as a gated call.
  const credentialBearing = gated || sensitive || requestHeaders.has('Authorization') || rest.credentials === 'include'
  if (credentialBearing) assertCredentialDestination(url)
  if (!requestHeaders.has('Accept')) requestHeaders.set('Accept', 'application/json')
  if (idempotencyKey?.trim()) requestHeaders.set('Idempotency-Key', idempotencyKey.trim())
  let requestBody: BodyInit | undefined
  if (body instanceof FormData || typeof body === 'string' || body instanceof Blob) requestBody = body
  else if (body != null) { requestHeaders.set('Content-Type', 'application/json'); requestBody = JSON.stringify(body) }
  const method = (rest.method ?? 'GET').toUpperCase()
  const retryable = SAFE_RETRY_METHODS.has(method) || Boolean(idempotencyKey?.trim())
  let lastError: ApiError | null = null
  // One budget spans all attempts, backoff and body reads, not a fresh deadline
  // per attempt. Credential-bearing redirects fail closed at the fetch boundary.
  const deadline = deadlineSignal(callerSignal, timeoutMs)
  const startedAt = Date.now()
  // the early read ends with this one
  const endEarly = () => early?.abort()
  if (deadline.signal.aborted) endEarly(); else if (early) deadline.signal.addEventListener('abort', endEarly, { once: true })
  const slowOriginRetries = () => !slowOrigin || Date.now() - startedAt < SLOW_ORIGIN_RETRY_WINDOW_MS
  try {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const taken = attempt === 0 && early?.url === url ? early : null
      const response = taken ? await taken.response : await fetch(url, { ...rest, redirect: credentialBearing ? 'error' : rest.redirect, headers: requestHeaders, body: requestBody, cache: rest.cache ?? 'no-store', signal: deadline.signal })
      // Capture at headers, so body transfer and adoption of a primed request count toward age.
      const receivedAt = taken?.receivedAt || Date.now()
      if (response.ok) onAnswer?.()
      const payload = taken ? await readEarlyBody(taken, response, maxResponseBytes) : await readBody(response, deadline.signal, maxResponseBytes)
      const cache = parseCacheHeader(response.headers.get('X-Cache'))
      if (!response.ok) {
        const error = normalizeApiError(response.status, payload, response.headers.get('Retry-After'))
        // A server that names its own Retry-After has said when to come back; a
        // second request a few hundred ms later would only repeat its answer.
        // A 503 is the API shedding load: it is not asked again either, whether or
        // not its Retry-After reaches the page (cross-origin, CORS can hide it).
        if (response.status >= 500 && response.status !== 503 && !(slowOrigin && response.status === 504) && slowOriginRetries() &&
          retryable && attempt === 0 && error.retryAfterMs === undefined) { lastError = error; await abortableSleep(jitter(250), deadline.signal); continue }
        throw error
      }
      return { data: payload as T, cache, status: response.status, receivedAt, hubCopyAge: response.headers.get('x-hub-copy-age-seconds'), responseAge: response.headers.get('age'), responseDate: response.headers.get('date'), responseCacheControl: response.headers.get('cache-control') }
    } catch (error) {
      if (isApiError(error)) throw error
      if (deadline.signal.aborted) throw error
      const unreachable: ApiError = { kind: 'unreachable', message: error instanceof Error ? error.message : 'Network error', status: 0 }
      if (retryable && attempt === 0 && slowOriginRetries()) { lastError = unreachable; await abortableSleep(jitter(250), deadline.signal); continue }
      throw lastError ?? unreachable
    }
  }
  throw lastError ?? { kind: 'server', message: 'Request failed', status: 0 }
  } catch (error) {
    if (deadline.timedOut()) throw { kind: 'timeout', message: 'Request deadline exceeded', status: 0 } satisfies ApiError
    if (callerSignal?.aborted) throw { kind: 'aborted', message: 'Request was cancelled', status: 0 } satisfies ApiError
    throw error
  } finally { if (early) deadline.signal.removeEventListener('abort', endEarly); deadline.dispose() }
}

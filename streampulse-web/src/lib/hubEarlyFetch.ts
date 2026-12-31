/**
 * Primed hub fetch (plan §2.6). `main.tsx` calls `primePublicHub(location)`
 * before React mounts, so the hub JSON request starts while the analytics
 * chunk is still downloading. `fetchPublicHubBase` adopts the primed promise
 * when its path matches.
 *
 * Imports only ./apiClient, ./portalTimeouts and ./hubWindows: this module is
 * in the entry chunk and must not pull publicHub.ts or packages/* in.
 */
import { apiClient, getBackendUrl, type ApiClientResult, type ApiError, type EarlyRead } from './apiClient'
import { SLOW_READ_TIMEOUT_MS } from './portalTimeouts'
import { parseHubWindowParam, type HubApiWindow } from './hubWindows'

export type HubPathProjection = 'moments' | 'tickers'

/** How long a primed request stays adoptable after it starts. */
export const PRIMED_HUB_TTL_MS = 10_000

/** The hub page path, without trailing slashes. */
const HUB_PAGE_PATH = '/analytics'
/** The Moments page: its list and its Latest view both open on the 30-minute moments read. */
const MOMENTS_PAGE_PATH = '/analytics/moments'

/** `/v1/public/hub?activityWindow=…[&include=…]` (moved from publicHub.ts). */
export function publicHubPath(activityWindow?: HubApiWindow, projection?: HubPathProjection): string {
  const params = new URLSearchParams({ activityWindow: activityWindow ?? '24h' })
  if (projection === 'moments') params.set('include', 'livePulseMoments')
  if (projection === 'tickers') params.set('include', 'topEmotes,topMovers')
  return `/v1/public/hub?${params.toString()}`
}

/**
 * The 24h-and-longer bodies get the slow-read deadline; the small 30-minute
 * bodies keep apiClient's default (undefined). The moments read is the Moments
 * page's only source and prod builds it in 4.5–10 s, so it gets the slow
 * deadline at any window. usePublicHubData shows its fallback at this
 * deadline but keeps the read itself going until HUB_READ_HARD_CAP_MS.
 */
export function hubReadTimeoutMs(activityWindow?: HubApiWindow, projection?: HubPathProjection): number | undefined {
  if (projection === 'moments') return SLOW_READ_TIMEOUT_MS
  return activityWindow === '30m' || activityWindow === 'recent' ? undefined : SLOW_READ_TIMEOUT_MS
}

/**
 * apiClient deadline for usePublicHubData's own hub read (and the primed one it
 * adopts). A busy API can take longer than the deadline above to build the
 * body; the page shows its fallback meanwhile and the real hub when it lands.
 */
export const HUB_READ_HARD_CAP_MS = 90_000

export interface HubLocationLike {
  pathname: string
  search: string
}

export interface PrimedHubRequest {
  path: string
  activityWindow: HubApiWindow
  timeoutMs: number | undefined
}

/** The hub request `/analytics` or `/analytics/moments` makes on mount, or null on any other route. */
export function primedHubRequestForLocation(location: HubLocationLike | null | undefined): PrimedHubRequest | null {
  if (!location || typeof location.pathname !== 'string') return null
  const pathname = location.pathname.replace(/\/+$/, '') || '/'
  if (pathname === MOMENTS_PAGE_PATH) {
    const params = new URLSearchParams(location.search)
    // Saved, Clips, Explore, sessions and an open History moment never read it.
    if (params.has('collection') || (params.has('view') && params.get('view') !== 'recent')) return null
    return { path: publicHubPath('30m', 'moments'), activityWindow: '30m', timeoutMs: HUB_READ_HARD_CAP_MS }
  }
  if (pathname !== HUB_PAGE_PATH) return null
  const activityWindow = parseHubWindowParam(location.search)
  return { path: publicHubPath(activityWindow), activityWindow, timeoutMs: HUB_READ_HARD_CAP_MS }
}

type HubResult = ApiClientResult<unknown>

interface PrimedSlot {
  path: string
  backendUrl: string
  startedAt: number
  promise: Promise<HubResult>
  /** The good answer, once its body is read. */
  result?: HubResult
  /** Settles once the origin has answered, its body still on the way. */
  answered: Promise<void>
  /** Ends the request: nobody will read it, so the origin need not build it. */
  abort: () => void
}

let slot: PrimedSlot | null = null
let unclaimedTimer: ReturnType<typeof setTimeout> | undefined

/** Drops `primed` and ends its request, unless an adopter took it meanwhile. */
function dropUnclaimed(primed: PrimedSlot): void {
  if (slot !== primed) return
  slot = null
  primed.abort()
}

declare global {
  interface Window { __spHubEarly?: EarlyRead }
}

/** The read the Hub's document started (scripts/hub-early.js), once: ended here when it is for another address. */
function documentRead(url: string): EarlyRead | undefined {
  const early = window.__spHubEarly
  if (!early) return undefined
  delete window.__spHubEarly
  if (early.url === url) return early
  early.abort()
  return undefined
}

function now(): number {
  return Date.now()
}

/**
 * Starts the first hub request for `/analytics` or `/analytics/moments` once per page load. Returns
 * the primed path, or null when the location is neither (or a request is
 * already primed).
 */
export function primePublicHub(location: HubLocationLike | null | undefined = typeof window !== 'undefined' ? window.location : null): string | null {
  if (slot) return null
  const request = primedHubRequestForLocation(location)
  if (!request) return null
  let backendUrl: string
  try {
    backendUrl = getBackendUrl()
  } catch {
    return null
  }
  const controller = new AbortController()
  let onAnswer!: () => void
  const answered = new Promise<void>((resolve) => { onAnswer = resolve })
  const promise = apiClient<unknown>(request.path, {
    timeoutMs: request.timeoutMs, signal: controller.signal, slowOrigin: true, early: documentRead(backendUrl + request.path), onAnswer,
  })
  // Nobody may adopt it (another route, a later visit): never surface an
  // unhandled rejection. The adopter still sees the rejection on its own chain.
  promise.then((result) => { primed.result = result }, () => undefined)
  const primed: PrimedSlot = {
    path: request.path,
    backendUrl,
    startedAt: now(),
    promise,
    answered,
    abort: () => controller.abort(new DOMException('primed hub read unclaimed', 'AbortError')),
  }
  slot = primed
  // Still unclaimed once it can no longer be adopted.
  clearTimeout(unclaimedTimer)
  unclaimedTimer = setTimeout(() => dropUnclaimed(primed), PRIMED_HUB_TTL_MS + 1)
  return request.path
}

function abortedError(): ApiError {
  return { kind: 'aborted', message: 'Request was cancelled', status: 0 }
}

/**
 * Hands the primed promise over once, within 10 s, when `path` matches. The
 * caller's abort rejects its own promise and puts the primed request back, so
 * a StrictMode remount (or the next consumer) can still adopt it in the same
 * tick; left unclaimed after that (the window changed), the request ends.
 * `onAnswer` runs once the origin has answered, its body still on the way.
 */
export function takePrimedPublicHub<T = unknown>(path: string, signal?: AbortSignal | null, onAnswer?: () => void): Promise<ApiClientResult<T>> | null {
  const current = slot
  if (!current) return null
  if (now() - current.startedAt > PRIMED_HUB_TTL_MS) {
    dropUnclaimed(current)
    return null
  }
  if (current.path !== path) return null
  let backendUrl: string
  try {
    backendUrl = getBackendUrl()
  } catch {
    return null
  }
  if (current.backendUrl !== backendUrl) {
    dropUnclaimed(current)
    return null
  }
  if (signal?.aborted) return null
  slot = null
  if (onAnswer) void current.answered.then(onAnswer)
  const primed = current.promise as Promise<ApiClientResult<T>>
  if (!signal) return primed
  return new Promise<ApiClientResult<T>>((resolve, reject) => {
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      // Restore for the next consumer while still fresh and unclaimed.
      if (!slot && now() - current.startedAt <= PRIMED_HUB_TTL_MS) {
        slot = current
        setTimeout(() => dropUnclaimed(current), 0)
      } else {
        current.abort()
      }
      reject(abortedError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
    primed.then(
      (value) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

/** The primed answer for `path` when it is already here, left in place for takePrimedPublicHub. */
export function readyPrimedPublicHub<T = unknown>(path: string): ApiClientResult<T> | null {
  if (!slot?.result || slot.path !== path || now() - slot.startedAt > PRIMED_HUB_TTL_MS) return null
  try {
    return slot.backendUrl === getBackendUrl() ? slot.result as ApiClientResult<T> : null
  } catch {
    return null
  }
}

/** True while a primed request waits to be adopted (diagnostics/tests). */
export function hasPrimedPublicHub(): boolean {
  return slot !== null && now() - slot.startedAt <= PRIMED_HUB_TTL_MS
}

export function resetPrimedPublicHubForTests(): void {
  clearTimeout(unclaimedTimer)
  slot?.abort()
  slot = null
}

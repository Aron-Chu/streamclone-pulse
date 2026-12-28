/**
 * Production GET_PULSE coordinator — cache freshness, coalesce, soft SWR failures.
 * Extracted for exact request-matrix tests against real policy + coalesce behavior.
 */
import type { ExtensionCoverageTierResponse } from '../shared/messages.ts'
import type { PulseCacheWindow, PulseCacheEntry } from '../shared/storage.ts'
import {
  classifyPulseCacheFreshness,
  planGetPulseNetwork,
} from './pulseRequestPolicy.ts'
import {
  coalesceInFlight,
  isPulseAbsence,
  pulseColdFailureCooldownMs,
  shouldAllowPulseRevalidate,
  PULSE_IDLE_KEY_MS,
  PULSE_REVALIDATE_MIN_GAP_MS,
} from './pulseRevalidateGate.ts'

export type PulsePayload = NonNullable<PulseCacheEntry['payload']>

export type GetPulseResult = {
  payload: PulsePayload | null
  coverageTier: ExtensionCoverageTierResponse | null
  error?: string
  /** Soft warning when stale revalidate failed but cached payload was returned. */
  staleRefreshWarning?: boolean
  network: {
    syncFetches: number
    asyncRevalidatesScheduled: number
    watchRegistrations: number
  }
}

export type PulseFetchDeps = {
  getCached: (
    login: string,
    window: PulseCacheWindow,
    streamId?: string,
  ) => Promise<PulseCacheEntry | null>
  getCoverage: (login: string) => Promise<ExtensionCoverageTierResponse | null>
  fetchPulse: (
    login: string,
    window: PulseCacheWindow,
    forceCoverage: boolean,
    streamId?: string,
  ) => Promise<{
    payload: PulsePayload | null
    coverageTier: ExtensionCoverageTierResponse | null
    error?: string
  }>
  ensureTracked?: (login: string) => Promise<void>
  isTracked?: (login: string) => boolean
  /** Broadcast successful payload updates (SWR). */
  onBroadcast?: (
    login: string,
    payload: PulsePayload | null,
    error: string | undefined,
    coverageTier: ExtensionCoverageTierResponse | null | undefined,
    meta?: { softStaleFailure?: boolean; streamId?: string; window?: PulseCacheWindow },
  ) => void
  now?: () => number
}

export type PulseCoordinatorState = {
  syncInFlight: Map<string, Promise<GetPulseResult>>
  revalidateInFlight: Map<string, Promise<void>>
  lastRevalidateAt: Map<string, number>
  lastRevalidateFailureAt: Map<string, number>
  /** Cold loads that failed in a row (0: the last answer was "not there"), kept until one succeeds or nobody asks for a while. */
  coldFailures: Map<string, { count: number; at: number; error: string }>
}

export function createPulseCoordinatorState(): PulseCoordinatorState {
  return {
    syncInFlight: new Map(),
    revalidateInFlight: new Map(),
    lastRevalidateAt: new Map(),
    lastRevalidateFailureAt: new Map(),
    coldFailures: new Map(),
  }
}

/** Drops what is kept about channels nobody has asked for in a while. */
function forgetIdleKeys(state: PulseCoordinatorState, now: number): void {
  const idle = (at: number) => now - at >= PULSE_IDLE_KEY_MS
  for (const [key, failed] of state.coldFailures) if (idle(failed.at)) state.coldFailures.delete(key)
  for (const times of [state.lastRevalidateAt, state.lastRevalidateFailureAt]) {
    for (const [key, at] of times) if (idle(at)) times.delete(key)
  }
}

export function pulseCacheKey(
  login: string,
  window: PulseCacheWindow,
  streamId?: string,
): string {
  const sid = String(streamId ?? '').trim()
  return `${login.trim().toLowerCase()}:${window}:${sid || '-'}`
}

/**
 * Full history is optional enrichment. If that one-shot request fails, return
 * the activation-matched recent cache instead of making callers replace a
 * healthy live chart with an empty/error payload.
 */
async function recentFallback(
  args: { login: string; streamId?: string },
  window: PulseCacheWindow,
  deps: PulseFetchDeps,
): Promise<PulsePayload | null> {
  const requestedStreamId = String(args.streamId ?? '').trim()
  if (window !== 'full' || !requestedStreamId) return null
  const recent = (await deps.getCached(args.login, 'recent', requestedStreamId))?.payload
  return recent && String(recent.streamId ?? '').trim() === requestedStreamId ? recent : null
}

/**
 * Handle one GET_PULSE: fresh→0 net, stale→cache+1 revalidate, cold→1 coalesced sync.
 * A cold load that just failed answers later callers from that failure for a few seconds.
 * Stale revalidate failures never clear the cached response (soft warning only).
 */
export async function handleGetPulse(
  args: {
    login: string
    window: PulseCacheWindow
    streamId?: string
    allowWatch?: boolean
    forceCoverage?: boolean
    explicitFull?: boolean
    /** A viewer's Retry: the cache is what failed to refresh, so skip it. */
    fresh?: boolean
  },
  deps: PulseFetchDeps,
  state: PulseCoordinatorState,
): Promise<GetPulseResult> {
  const now = deps.now ?? Date.now
  const window = args.window === 'full' ? 'full' : 'recent'
  const forceCoverage = Boolean(args.forceCoverage)
  const key = pulseCacheKey(args.login, window, args.streamId)
  const network = { syncFetches: 0, asyncRevalidatesScheduled: 0, watchRegistrations: 0 }
  forgetIdleKeys(state, now())

  const cached = await deps.getCached(args.login, window, args.streamId)
  const ageMs = cached ? now() - cached.fetchedAt : null
  const freshness = classifyPulseCacheFreshness(ageMs)
  const plan = planGetPulseNetwork({
    freshness,
    window,
    explicitFull: args.explicitFull || window === 'full',
  })

  if (cached && !plan.syncFetch && !args.fresh) {
    const coverage =
      (await deps.getCoverage(args.login)) ?? null
    if (plan.asyncRevalidate) {
      const scheduled = scheduleSoftRevalidate(
        {
          login: args.login,
          window,
          forceCoverage,
          key,
          streamId: args.streamId,
        },
        deps,
        state,
        now,
      )
      if (scheduled) network.asyncRevalidatesScheduled = 1
    }
    return {
      payload: cached.payload,
      coverageTier: coverage,
      network,
    }
  }

  // The API just failed this load: more tabs or reloads add no requests until the wait is over.
  const failed = state.coldFailures.get(key)
  if (failed && !args.fresh && !forceCoverage && now() - failed.at < pulseColdFailureCooldownMs(failed.count)) {
    return { payload: await recentFallback(args, window, deps), coverageTier: null, error: failed.error, network }
  }

  // Cold path — optional watch registration then coalesced sync fetch.
  // Watch failure must not block Pulse fetch.
  if (args.allowWatch && deps.ensureTracked) {
    try {
      await deps.ensureTracked(args.login)
      network.watchRegistrations = 1
    } catch {
      network.watchRegistrations = 0
    }
  }

  return coalesceInFlight(state.syncInFlight, key, async () => {
    // Re-check cache inside coalesce (second tab may have populated it).
    const again = args.fresh ? null : await deps.getCached(args.login, window, args.streamId)
    if (again) {
      const age2 = now() - again.fetchedAt
      const fresh2 = classifyPulseCacheFreshness(age2)
      if (fresh2 !== 'cold') {
        const coverage = (await deps.getCoverage(args.login)) ?? null
        const plan2 = planGetPulseNetwork({ freshness: fresh2, window })
        if (plan2.asyncRevalidate) {
          scheduleSoftRevalidate(
            { login: args.login, window, forceCoverage, key, streamId: args.streamId },
            deps,
            state,
            now,
          )
        }
        return {
          payload: again.payload,
          coverageTier: coverage,
          network: { ...network, syncFetches: 0 },
        }
      }
    }

    network.syncFetches = 1
    const fetched = await deps.fetchPulse(args.login, window, forceCoverage, args.streamId)
    const returnedPayload = fetched.payload ?? await recentFallback(args, window, deps)
    if (fetched.payload) {
      deps.onBroadcast?.(
        args.login,
        fetched.payload,
        undefined,
        fetched.coverageTier,
        { streamId: args.streamId ?? fetched.payload.streamId, window },
      )
      state.coldFailures.delete(key)
      state.lastRevalidateFailureAt.delete(key)
      state.lastRevalidateAt.set(key, now())
    } else if (fetched.error) {
      state.lastRevalidateFailureAt.set(key, now())
      const count = isPulseAbsence(fetched.error) ? 0 : (state.coldFailures.get(key)?.count ?? 0) + 1
      state.coldFailures.set(key, { count, at: now(), error: fetched.error })
      deps.onBroadcast?.(
        args.login,
        returnedPayload,
        fetched.error,
        null,
        { streamId: args.streamId, window },
      )
    }
    return {
      payload: returnedPayload,
      coverageTier: fetched.coverageTier,
      error: fetched.error,
      network,
    }
  })
}

function scheduleSoftRevalidate(
  args: {
    login: string
    window: PulseCacheWindow
    forceCoverage: boolean
    streamId?: string
    key: string
  },
  deps: PulseFetchDeps,
  state: PulseCoordinatorState,
  now: () => number,
): boolean {
  if (
    !shouldAllowPulseRevalidate(state.lastRevalidateAt.get(args.key), now(), {
      force: args.forceCoverage,
      lastFailureAtMs: state.lastRevalidateFailureAt.get(args.key),
    })
  ) {
    return false
  }
  void coalesceInFlight(state.revalidateInFlight, args.key, async () => {
    try {
       const fetched = await deps.fetchPulse(args.login, args.window, args.forceCoverage, args.streamId)
      if (fetched.error || !fetched.payload) {
        state.lastRevalidateFailureAt.set(args.key, now())
        // Soft failure — do not broadcast a fatal null+error that blanks the overlay.
        deps.onBroadcast?.(
          args.login,
          null,
          undefined,
          undefined,
          { softStaleFailure: true, streamId: args.streamId, window: args.window },
        )
        return
      }
      state.lastRevalidateFailureAt.delete(args.key)
      state.lastRevalidateAt.set(args.key, now())
      deps.onBroadcast?.(
        args.login,
        fetched.payload,
        undefined,
        fetched.coverageTier,
        { streamId: args.streamId ?? fetched.payload.streamId, window: args.window },
      )
    } catch {
      state.lastRevalidateFailureAt.set(args.key, now())
      deps.onBroadcast?.(
        args.login,
        null,
        undefined,
        undefined,
        { softStaleFailure: true, streamId: args.streamId, window: args.window },
      )
    }
  })
  return true
}

export { PULSE_REVALIDATE_MIN_GAP_MS }

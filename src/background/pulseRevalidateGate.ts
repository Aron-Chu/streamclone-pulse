/** Minimum gap between successful stale-while-revalidate pulse fetches for the same cache key. */
export const PULSE_REVALIDATE_MIN_GAP_MS = 5_000

/** Cooldown after a failed revalidate before the same key may retry (unless force). */
export const PULSE_REVALIDATE_FAILURE_COOLDOWN_MS = 15_000

/** Longest wait after a failed cold load: under a lone tab's own first retry, so that is never held back. */
export const PULSE_COLD_FAILURE_COOLDOWN_CAP_MS = 20_000

/** "Not there" is an answer, not an outage: tabs asking together share it, and the next ask goes out. */
export const PULSE_ABSENT_SHARE_MS = 1_000

/** Longer than any poll's wait, so a key idle this long belongs to nobody. */
export const PULSE_IDLE_KEY_MS = 5 * 60_000

/** The channel has no such stream (404 or 410), as opposed to an API that is down or busy. */
export function isPulseAbsence(error: string): boolean {
  return /^pulse (404|410)$/.test(error)
}

/** How long a failed cold load answers for every tab before the next request: 5, 10, then 20 seconds. */
export function pulseColdFailureCooldownMs(consecutiveFailures: number): number {
  if (consecutiveFailures === 0) return PULSE_ABSENT_SHARE_MS
  return Math.min(PULSE_COLD_FAILURE_COOLDOWN_CAP_MS, PULSE_REVALIDATE_MIN_GAP_MS * 2 ** Math.max(0, consecutiveFailures - 1))
}

/**
 * Gate for GET_PULSE cache-hit revalidation.
 * Force bypasses the gap; otherwise a recent success or failure cooldown must not fan out again.
 */
export function shouldAllowPulseRevalidate(
  lastRevalidateAtMs: number | undefined,
  nowMs: number,
  options?: {
    force?: boolean
    minGapMs?: number
    lastFailureAtMs?: number
    failureCooldownMs?: number
  },
): boolean {
  if (options?.force) return true
  const failureCooldownMs = options?.failureCooldownMs ?? PULSE_REVALIDATE_FAILURE_COOLDOWN_MS
  const lastFailure = options?.lastFailureAtMs ?? 0
  if (lastFailure > 0 && nowMs - lastFailure < failureCooldownMs) {
    return false
  }
  const minGapMs = options?.minGapMs ?? PULSE_REVALIDATE_MIN_GAP_MS
  const lastAt = lastRevalidateAtMs ?? 0
  return nowMs - lastAt >= minGapMs
}

/**
 * Single-flight / coalesce helper: if a promise is already in-flight for `key`,
 * return it; otherwise start `factory`, store it, and clear on settle.
 */
export function coalesceInFlight<T>(
  map: Map<string, Promise<T>>,
  key: string,
  factory: () => Promise<T>,
): Promise<T> {
  const existing = map.get(key)
  if (existing) return existing
  const task = factory().finally(() => {
    if (map.get(key) === task) map.delete(key)
  })
  map.set(key, task)
  return task
}

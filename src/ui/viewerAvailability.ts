import type { LiveStats, LiveViewerMetadata } from '@streampulse/pulse-core'
import type { PulsePayload } from '../shared/messages.ts'
import type { TopViewers } from '../shared/topSlotContract.ts'

export type ViewerAvailability = 'visible' | 'historical' | 'paused' | 'absent'

export interface ViewerAvailabilityInput {
  sampleCount: number
  samplesInRange: number
  isLive: boolean
  latestSampleOffsetSeconds?: number | null
  currentOffsetSeconds?: number | null
  /** The newest chat minute held. Samples come with the minutes, which close a minute or two after the clock. */
  newestMinuteOffsetSeconds?: number | null
  pauseThresholdSeconds?: number
}

/** Minutes close a minute or two late; none for this long means they have stalled. */
const MINUTES_STALLED_SECONDS = 180

/**
 * Classify the viewer timeline without treating a headline viewer snapshot as
 * a sampled point. Gaps remain data gaps; this helper only describes what the
 * client can honestly render. A live timeline is delayed when its newest sample
 * trails the newest chat minute, or the clock once the minutes themselves stall
 * (3 minutes, past the 1-2 a minute takes to close): against the clock alone, every
 * late-closing minute read as a delay.
 */
export function classifyViewerAvailability({
  sampleCount,
  samplesInRange,
  isLive,
  latestSampleOffsetSeconds = null,
  currentOffsetSeconds = null,
  newestMinuteOffsetSeconds = null,
  pauseThresholdSeconds = 120,
}: ViewerAvailabilityInput): ViewerAvailability {
  if (!Number.isFinite(sampleCount) || sampleCount <= 0) return 'absent'
  if (!Number.isFinite(samplesInRange) || samplesInRange <= 0) return 'historical'
  const now = Number.isFinite(newestMinuteOffsetSeconds)
    ? Math.max(newestMinuteOffsetSeconds!, (currentOffsetSeconds ?? 0) - MINUTES_STALLED_SECONDS)
    : currentOffsetSeconds
  if (
    isLive
    && Number.isFinite(latestSampleOffsetSeconds)
    && Number.isFinite(now)
    && (latestSampleOffsetSeconds ?? 0) < (now ?? 0) - pauseThresholdSeconds
  ) {
    return 'paused'
  }
  return 'visible'
}

/**
 * Right now's viewer headline, from its deriveLiveStats result and delay.
 * `paused`: the viewer timeline is delayed, so its 5m change is "—".
 */
export function topViewers(
  stats: Pick<LiveStats, 'currentViewers' | 'viewerDelta5m' | 'viewerState' | 'viewerSource'>,
  liveMetadata: LiveViewerMetadata | null | undefined,
  paused: boolean,
): TopViewers {
  const stale = stats.viewerState === 'stale'
  return {
    count: stale ? null : stats.currentViewers,
    delta5m: paused ? null : stats.viewerDelta5m,
    state: stats.viewerState,
    lastKnown: stale ? liveMetadata?.viewerCount ?? undefined : undefined,
    ageSeconds: stats.viewerSource === 'liveMetadata' ? liveMetadata?.freshnessSeconds ?? null : undefined,
  }
}

/** The newest chat minute a payload holds (filled-in gaps aside), or null with none. */
export function newestMinuteOffset(payload: Pick<PulsePayload, 'rollups' | 'fullRollups'>): number | null {
  let newest: number | null = null
  for (const rollups of [payload.fullRollups ?? [], payload.rollups]) {
    for (const rollup of rollups) if (!rollup.missing && (newest === null || rollup.offsetSeconds > newest)) newest = rollup.offsetSeconds
  }
  return newest
}

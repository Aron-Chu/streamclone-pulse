import type { PublicHub } from './publicHub'
import { peakActivityViewers as computePeakActivityViewers } from './hubActivitySummary'

export function livePoolViewerSum(hub: PublicHub): number {
  if (hub.activity.livePoolViewerSum != null && hub.activity.livePoolViewerSum > 0) {
    return hub.activity.livePoolViewerSum
  }
  return hub.liveChannels.reduce((sum, ch) => sum + (ch.viewers ?? 0), 0)
}

export function activityViewersBelowLivePool(hub: PublicHub): boolean {
  if (hub.activity.windowMinutes <= 30 || hub.liveChannels.length < 2) return false
  const livePoolViewers = livePoolViewerSum(hub)
  const peakViewers = computePeakActivityViewers(hub.activity.points, hub.activity.windowMinutes)
  return (
    livePoolViewers > 0 &&
    peakViewers > 0 &&
    peakViewers < livePoolViewers * 0.75
  )
}

export function hubMetricLegend(hub: PublicHub): string {
  const live = hub.coverage.liveChannels
  return live > 0 ? `${live} live ${live === 1 ? 'channel' : 'channels'}` : 'Tracked channels'
}

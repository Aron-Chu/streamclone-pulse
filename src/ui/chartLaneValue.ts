import type { ExtensionRollup } from '../shared/messages.ts'
import { isUnrecordedMinute, minuteEmoteTotal } from './chartRollupUtils.ts'
import { extensionRollupViewerCount } from './extensionChartAdapter.ts'

export type ChartLane = 'chat' | 'emotes' | 'viewers'

/** What a minute reads on a line; null when it was never recorded, which is not zero. */
export function laneValue(rollup: ExtensionRollup, lane: ChartLane): number | null {
  const value = lane === 'viewers'
    ? extensionRollupViewerCount(rollup)
    : isUnrecordedMinute(rollup) ? null : lane === 'chat' ? rollup.chatCount : minuteEmoteTotal(rollup)
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

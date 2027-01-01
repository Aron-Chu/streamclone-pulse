import { recapMomentAnalyticalOffset, type RollupEmoteHit } from '@streampulse/pulse-core'
import type { AnalyticsMinuteRollup, AnalyticsTopEmote, PulseRecapMoment } from '../apiTypes.ts'
import { minuteEmotesWithSnapshot, momentRowNamesNotCaptured, momentSnapshotFor, resolveMomentRowRollup } from './momentRowDisplay.ts'
import { busiestChatMinute, sessionLengthLabel } from './sessionLayout.ts'

export interface SessionBusiestMinute {
  /** Seconds into the stream, at the moment's own offset when the minute is one of the page's moments. */
  offsetSeconds: number
  /** "1h 22m in". */
  when: string
  chat: number
  /** Its most used emote; null when the minute named too few of its emotes to say. */
  emote: RollupEmoteHit | null
}

/** The stream's busiest chat minute with its top emote, or null when no chat was measured. */
export function sessionBusiestMinute(args: {
  rollups: AnalyticsMinuteRollup[] | null | undefined
  startedAt: string | null | undefined
  moments?: readonly PulseRecapMoment[]
  topEmotesCatalog?: AnalyticsTopEmote[]
}): SessionBusiestMinute | null {
  const { rollups, startedAt, moments, topEmotesCatalog } = args
  const busiest = busiestChatMinute(rollups, startedAt)
  if (!busiest || !rollups || !startedAt) return null
  const { row } = busiest
  const moment = moments?.find(item => resolveMomentRowRollup({ moment: item, rollups, streamStartedAt: startedAt }) === row)
  const emote = momentRowNamesNotCaptured(row)
    ? null
    : minuteEmotesWithSnapshot({ rollup: row, snapshot: moment ? momentSnapshotFor(moment, row, topEmotesCatalog) : undefined, topEmotesCatalog, limit: 1 })[0] ?? null
  const minutes = Math.floor(busiest.offsetSeconds / 60)
  return {
    offsetSeconds: moment ? recapMomentAnalyticalOffset(moment) : busiest.offsetSeconds,
    when: minutes ? `${sessionLengthLabel(minutes * 60_000)} in` : 'At the start',
    chat: busiest.count,
    emote,
  }
}

export interface ChannelStatsBaseline {
  login: string
  streamId: string
  startedAt: string
  endedAt: string | null
  firstOffset: number
  lastOffset: number
  measured: number
  messages: number
}
export interface FinishedChannelStats extends ChannelStatsBaseline {
  endedAt: string
  peak: number
  emoteUses: number
  moments: { offsetSeconds: number; score: number; chatCount: number; emoteCount: number }[]
  topEmotes: { code: string; count: number }[]
}
export function advancesChannelStats(candidate: FinishedChannelStats | null, baseline: ChannelStatsBaseline): boolean
export function publishedChannelStats(data: unknown, baseline: ChannelStatsBaseline): FinishedChannelStats | null
export function latestChannelStats(baseline: ChannelStatsBaseline, read: (path: string) => Promise<unknown>, signal?: AbortSignal): Promise<FinishedChannelStats | null>

/**
 * A Channels row's last 30 minutes (real products board C1, 29 Nov): viewers, chat and emote uses a minute, read
 * once when the row opens from the stream's own minutes (/v1/portal/analytics/streams/:streamId/minutes, the read the
 * stream page makes). Every figure is the server's count for that minute; a minute it did not measure stays a gap.
 *
 * Only closed minutes: the backend writes the open minute as it goes (collector flushOpenMinuteToStore, every poll),
 * so the newest row can be part of a minute. A minute counts once a whole poll ran after it ended: it ended at least
 * CHANNEL_MINUTE_SETTLE_MS before the reply's updatedAt, so its last seconds are written too (the review, 29 Nov).
 */
import type { PortalStreamMinutesResponse } from '../../../../lib/figmaSessionAnalytics'
import { hubClock } from './hubV5Model'

/** Minutes the open row shows. */
export const CHANNEL_MINUTES = 30
/** One collector poll (15 s): a minute is whole once a poll has run after it ended. */
export const CHANNEL_MINUTE_SETTLE_MS = 15_000
/**
 * Older than this, the open row names its latest minute's time instead of saying "now". From the backend code
 * (29 Nov): closed minutes are written on each 15 s collector poll and the route keeps a reply 45 s, and a minute
 * waits one poll to settle, so a live stream's newest whole minute is normally up to about 2¼ minutes behind; anything
 * older is said. The open row judges this against the clock while it stays open, not once.
 */
export const CHANNEL_MINUTES_FRESH_MS = 2 * 60_000 + 30_000

/** The reply's minute rows, with the two fields the stream page's type leaves out (both sent by the backend). */
type MinuteRow = PortalStreamMinutesResponse['minutes'][number] & { totalEmoteCount?: number; viewerSamples?: number }

export interface ChannelMinute {
  viewers: number | null
  chat: number | null
  emotes: number | null
}

export interface ChannelMinutes {
  /** Oldest first, CHANNEL_MINUTES long; null figures were not measured. */
  slots: ChannelMinute[]
  /** When the newest slot ended (wall clock, ms), when the reply says when the stream started. */
  lastEndMs: number | null
  /**
   * How old the newest slot was when the server wrote the reply (its updatedAt less the slot's end), so its age never
   * leans on the viewer's clock, which can be wrong either way (hubDataAge). Null without updatedAt.
   */
  lagMs: number | null
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const NONE: ChannelMinute = { viewers: null, chat: null, emotes: null }

function minuteOf(row: MinuteRow): ChannelMinute {
  if (row.missing) return NONE
  const sampled = finite(row.viewerSamples) ? row.viewerSamples > 0 : true
  const seen = [row.viewerLatest, row.viewerMax, row.viewerAvg].find((v) => finite(v) && v > 0)
  const viewers = sampled && finite(seen) ? seen : null
  // chatCount and totalEmoteCount are left out when zero (omitempty); chatMissing says chat was not read.
  const chat = row.chatMissing ? null : finite(row.chatCount) ? row.chatCount : 0
  const emotes = row.chatMissing ? null : finite(row.totalEmoteCount) ? row.totalEmoteCount : 0
  return { viewers, chat, emotes }
}

/** The 30 closed minutes up to the newest one, or null when the reply has no closed minute. */
export function channelMinutesFrom(reply: Pick<PortalStreamMinutesResponse, 'startedAt' | 'updatedAt' | 'minutes'> | null | undefined): ChannelMinutes | null {
  const rows = (reply?.minutes ?? []).filter((row): row is MinuteRow => finite(row?.offsetSeconds))
  if (!rows.length) return null
  const started = Date.parse(reply?.startedAt ?? '')
  const updated = reply?.updatedAt
  const endOf = (row: MinuteRow) => (Number.isFinite(started) ? started + row.offsetSeconds * 1000 + 60_000 : null)
  const closed = rows.filter((row) => {
    const end = endOf(row)
    return end == null || !finite(updated) || end <= updated - CHANNEL_MINUTE_SETTLE_MS
  })
  if (!closed.length) return null
  const byMinute = new Map<number, MinuteRow>()
  for (const row of closed) byMinute.set(Math.round(row.offsetSeconds / 60), row)
  const last = Math.max(...byMinute.keys())
  const slots = Array.from({ length: CHANNEL_MINUTES }, (_, i) => {
    const row = byMinute.get(last - (CHANNEL_MINUTES - 1) + i)
    return row ? minuteOf(row) : NONE
  })
  if (slots.every((s) => s.viewers == null && s.chat == null && s.emotes == null)) return null
  const lastEndMs = endOf(byMinute.get(last)!)
  return { slots, lastEndMs, lagMs: lastEndMs != null && finite(updated) ? Math.max(0, updated - lastEndMs) : null }
}

/**
 * The newest minute is fresh enough to be called "now". Its age is its lag at the reply plus the time since the
 * reply was read, each measured on one clock, so a viewer's clock set minutes fast or slow changes nothing (the
 * review, 29 Nov). A route-cached reply's own age (up to 45 s) isn't known, and is left out. Without updatedAt, the
 * viewer's clock against the minute's end is all there is.
 */
export function channelMinutesFresh(minutes: ChannelMinutes, readAtMs: number, nowMs: number): boolean {
  if (minutes.lagMs != null) return minutes.lagMs + Math.max(0, nowMs - readAtMs) <= CHANNEL_MINUTES_FRESH_MS
  return minutes.lastEndMs == null || nowMs - minutes.lastEndMs <= CHANNEL_MINUTES_FRESH_MS
}

/** A minute's start time ("8:41 PM"), on the Hub's one clock format. */
export function channelMinuteTime(minutes: ChannelMinutes, index: number): string | null {
  if (minutes.lastEndMs == null) return null
  return hubClock(minutes.lastEndMs - (CHANNEL_MINUTES - index) * 60_000)
}

/** Where the slot sits: "Now", "4 min ago", or its clock time when the newest minute is not fresh. */
export function channelMinuteLabel(minutes: ChannelMinutes, index: number, fresh: boolean): string {
  const back = CHANNEL_MINUTES - 1 - index
  if (!fresh) return channelMinuteTime(minutes, index) ?? `${back} min before the latest`
  return back === 0 ? 'Now' : `${back} min ago`
}

/** Runs of measured points, so a gap is never drawn across. */
export function measuredRuns(values: readonly (number | null)[]): { i: number; v: number }[][] {
  const runs: { i: number; v: number }[][] = []
  values.forEach((v, i) => {
    if (v == null) return
    if (i > 0 && values[i - 1] != null) runs[runs.length - 1]!.push({ i, v })
    else runs.push([{ i, v }])
  })
  return runs
}

/**
 * The viewers line's own scale: it spans at least a tenth of the count, so a 1% wobble stays flat (board C1), with
 * room under the line for its area.
 */
export function viewerScale(values: readonly (number | null)[]): { lo: number; hi: number } | null {
  const seen = values.filter(finite)
  if (!seen.length) return null
  const lo = Math.min(...seen)
  const hi = Math.max(...seen)
  const span = Math.max(1, hi * 0.1, hi - lo)
  return { lo: lo - span * 0.8, hi: hi + span * 0.15 }
}

/** Chat and emotes share one scale from zero, a little over the busiest minute. */
export function countScale(minutes: ChannelMinutes): number {
  const top = Math.max(0, ...minutes.slots.flatMap((s) => [s.chat ?? 0, s.emotes ?? 0]))
  return top > 0 ? top * 1.12 : 1
}

/** The newest and oldest measured viewer counts in the window, for the open row's line. */
export function viewerChange(minutes: ChannelMinutes): { now: number; pct: number; minutes: number } | null {
  const seen = minutes.slots.map((s, i) => ({ v: s.viewers, i })).filter((x): x is { v: number; i: number } => x.v != null)
  if (!seen.length) return null
  const first = seen[0]!
  const last = seen[seen.length - 1]!
  return { now: last.v, pct: first.v > 0 ? Math.round(((last.v - first.v) / first.v) * 100) : 0, minutes: last.i - first.i }
}

/** The busiest chat minute in the window (the latest of a tie). */
export function busiestChat(minutes: ChannelMinutes): { value: number; index: number } | null {
  let best: { value: number; index: number } | null = null
  minutes.slots.forEach((s, index) => {
    if (s.chat != null && (!best || s.chat >= best.value)) best = { value: s.chat, index }
  })
  return best
}

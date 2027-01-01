/**
 * What the hub's Picking up now rail (HubV5PickingUp) and Top moments today
 * share with the rest of the page: Picking up, the age line and the × words. Pure
 * functions over the hub payload; every time and figure is one the backend
 * sent, nothing is estimated.
 *
 * - Picking up: live channels whose chat over the last 5 minutes ran at least
 *   1.5× their own average, at least 30 a minute and 20 more than usual,
 *   strongest × first (the number each row shows; P1, 11-02), then the most
 *   more messages a minute.
 */
import type { HubLiveChannel, PublicHub } from '../../../../lib/publicHub'
import { screenerMetricMultiplier } from '../../../../lib/channelScreenerContract'
import { formatHubClockAt, formatHubInt, hasFullChatWindow, hubClock, hubClockRange } from './hubV5Model'

export const FEED_UP_MIN = 1.5
export const FEED_NOW_MIN = 30
export const FEED_ADD_MIN = 20
/** The dot greys once the data is older than this. */
export const FEED_STALE_MS = 2 * 60_000

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

interface GateMetric {
  state?: string
  multiplier?: number | null
  baselineMeasuredMinutes?: number | null
}
/** The comparison gate (Q4): ready, at least 10 measured minutes behind it, and a number. */
function q4(m: GateMetric | null | undefined): m is GateMetric & { multiplier: number } {
  return !!m && m.state === 'ready' && finite(m.baselineMeasuredMinutes) && m.baselineMeasuredMinutes >= 10 && finite(m.multiplier)
}

/** A channel whose last 5 minutes of chat ran 1.5×+ its own average, 30+ a minute and 20+ more than usual. */
export function screenerHot(c: HubLiveChannel | null | undefined): boolean {
  const s = c?.screenerV1?.chat
  return !!c && !!s && hasFullChatWindow(c) && q4(s) && screenerMetricMultiplier(c.screenerV1, 'chat') != null
    && s.multiplier! >= FEED_UP_MIN && s.currentPerMin >= FEED_NOW_MIN && finite(s.absoluteDeltaPerMin) && s.absoluteDeltaPerMin >= FEED_ADD_MIN
}

/** "4:25 PM", to the minute and never rounded up (the "as of" line). */
export function feedClockFloor(t: number): string {
  return formatHubClockAt(new Date(Math.floor(t / 60_000) * 60_000))
}

/** "just now", "12 min ago", else the clock time. */
export function feedAgo(at: number, nowMs: number): string {
  const m = Math.max(0, Math.floor((nowMs - at) / 60_000))
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : hubClock(at)
}

/** The header's age line: "as of 4:25 PM", and how old once that is a minute or more ("3 min old"; from an hour, "17 h old"). */
export function feedFreshText(asOf: number | null, nowMs: number): string {
  if (asOf == null) return ''
  const m = Math.floor(Math.round((nowMs - asOf) / 1000) / 60)
  return `as of ${feedClockFloor(asOf)}${m >= 1 ? ` · ${m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`} old` : ''}`
}

/** The data is over 2 minutes old: the section greys (its dot and its list). */
export const feedStale = (asOf: number | null, nowMs: number): boolean => asOf != null && nowMs - asOf > FEED_STALE_MS

export const feedMore = (n: number) => formatHubInt(Math.round(n))

export interface FeedUpRow {
  login: string
  name: string
  cat: string | null
  streamId: string
  avatar: string | null
  x: number
  add: number
  /** Messages a minute now, and its usual. */
  now: number
  usual: number
}

export interface FeedUp {
  up: FeedUpRow[]
  /** The 5-minute window most Picking up channels share, as sent ("4:20–4:25 PM"). */
  upWindow: string
}

function commonWindow(rows: readonly HubLiveChannel[]): string {
  const tally = new Map<string, { a: number; b: number; n: number }>()
  for (const c of rows) {
    const w = c.screenerV1?.currentWindow
    if (!w || !finite(w.start) || !finite(w.end)) continue
    const k = `${w.start}|${w.end}`
    const t = tally.get(k) ?? { a: w.start, b: w.end, n: 0 }
    t.n += 1
    tally.set(k, t)
  }
  const top = [...tally.values()].sort((x, y) => y.n - x.n)[0]
  return top ? hubClockRange(top.a, top.b) : ''
}

export interface FeedClimbRow {
  login: string
  name: string
  cat: string | null
  streamId: string
  avatar: string | null
  /** How much busier the last 5 minutes ran than the 5 before, in percent, as the backend sent it. */
  pct: number
}

/**
 * Climbing (11-21), while Picking up can't tell: the backend's own surge picks, the hub's `moments` of kind
 * chat_spike or emote_spike. The backend picks a live channel whose chat and emotes over the last 5 minutes ran
 * at least 60% above the 5 minutes before, with at least 30 chat messages (or 8 7TV emotes) a minute; the
 * moment's magnitude is that rise (streampulse-backend hub_overview.go). Nothing is picked here: each pick is
 * joined to its live row for the picture, game and stream link, biggest rise first.
 */
export function feedClimbing(hub: Pick<PublicHub, 'liveChannels' | 'moments'> | null | undefined): FeedClimbRow[] {
  const live = new Map<string, HubLiveChannel>()
  for (const c of hub?.liveChannels ?? []) live.set(c.login.toLowerCase(), c)
  const seen = new Set<string>()
  const rows: FeedClimbRow[] = []
  for (const m of hub?.moments ?? []) {
    if (m.kind !== 'chat_spike' && m.kind !== 'emote_spike') continue
    const login = m.login?.toLowerCase()
    const c = login ? live.get(login) : undefined
    if (!login || !c || seen.has(login) || !finite(m.magnitude) || m.magnitude <= 0) continue
    seen.add(login)
    rows.push({ login, name: c.displayName || c.login, cat: c.category || null, streamId: c.streamId || '', avatar: c.profileImageUrl || null, pct: m.magnitude })
  }
  return rows.sort((a, b) => b.pct - a.pct)
}

/** "+93%": the rise, whole percent. */
export const feedPct = (pct: number) => `+${formatHubInt(Math.round(pct))}%`

/** Picking up: chat 1.5×+ usual with the floors above, strongest × first, then most more messages a minute. */
export function feedUp(hub: Pick<PublicHub, 'liveChannels'> | null | undefined): FeedUp {
  const hot = (hub?.liveChannels ?? []).filter((c) => screenerHot(c))
    .sort((a, b) => b.screenerV1!.chat!.multiplier! - a.screenerV1!.chat!.multiplier!
      || b.screenerV1!.chat!.absoluteDeltaPerMin! - a.screenerV1!.chat!.absoluteDeltaPerMin!)
  return {
    up: hot.map((c) => ({
      login: c.login.toLowerCase(), name: c.displayName || c.login, cat: c.category || null, streamId: c.streamId || '', avatar: c.profileImageUrl || null,
      x: c.screenerV1!.chat!.multiplier!, add: c.screenerV1!.chat!.absoluteDeltaPerMin!,
      now: c.screenerV1!.chat!.currentPerMin, usual: c.screenerV1!.chat!.currentPerMin - c.screenerV1!.chat!.absoluteDeltaPerMin!,
    })),
    upWindow: commonWindow(hot),
  }
}

/**
 * The Hub's live wire (VITE_PUBLIC_HUB_WIRE, BUILD-PLAN slices 3 and 4; mock f-hub.html): one list of the
 * day's moments (useTopToday) and the channels picking up now (feedUp), newest first, on one ruler from 0 to
 * 8× each channel's own usual. Pure functions; every time and figure is one the hub or the Moments list sent.
 *
 * - Listed from 1.5× (today's rules for both lists). A moment with no × (a stream's first 20 minutes, the
 *   counts disagree, a busiest-minute fill) has no place on a × ruler, so the wire leaves it out; beside the
 *   graph, when few rows have a ×, such moments fill in after them up to WIRE_FILL_TO (wireOlderRows), each
 *   saying why it has none, with no ruler.
 * - A pick's time is the answer's ("as of"), the end of the 5 minutes it was judged on.
 * - A row is new when the previous poll did not list it. From 3× a new row lands with motion, from 6× a
 *   moment also counts up and shows the 8 s line over the plot. Only a row from the last 15 minutes lands:
 *   an old moment the list only now sends (a refreshed list, another game) is listed quietly.
 */
import { formatLiftRatio } from '@streampulse/pulse-core'
import type { FeedUpRow } from './hubV5FeedModel'
import { feedAgo, feedFreshText, feedMore, feedStale } from './hubV5FeedModel'
import { channelHref } from './hubV5Model'
import type { TopView } from './HubV5TopMoments'
import { TOP_KEEP_MS, topFigureWords, topRowWhy, type TopRowData } from './hubV5TopModel'

/** Listed from 1.5× (Top moments' and Picking up's own floor). */
export const WIRE_LIST_MIN = 1.5
/** A new row lands with motion from 3×. */
export const WIRE_ANIMATE_MIN = 3
/** A new moment from 6× also counts up and shows the 8 s line. */
export const WIRE_BIG_MIN = 6
/** The ruler's end. */
export const WIRE_RULER_MAX = 8
/** Only a row this recent lands as an arrival. */
export const WIRE_ARRIVE_MS = TOP_KEEP_MS
/** How long the big line stays over the plot. */
export const WIRE_BIG_MS = 8_000

export type WireType = 'mom' | 'pick'
export type WireFilter = 'all' | 'mom' | 'pick'

export interface WireRow {
  /** `m|<moment id>` or `p|<login>|<stream>`: one channel can be both a moment and a pick. */
  id: string
  type: WireType
  login: string
  name: string
  avatar: string | null
  game: string | null
  /** × its own usual. */
  x: number
  /** Epoch ms: the moment's minute, or the answer a pick was judged in. */
  at: number
  /** What rose; a pick is chat. */
  kind: 'chat' | 'emotes'
  /** The moment's top emote, for an emote moment. */
  emote: { name: string; imageUrl: string | null } | null
  /** A pick's extra messages a minute. */
  add: number | null
  streamId: string
  /** The moment in Moments, or the stream page. */
  href: string
}

export interface WireInput {
  shown: Pick<TopView, 'rows'> | null
  up: readonly FeedUpRow[]
  upAsOf: number | null
  avatars?: ReadonlyMap<string, string>
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Newest first, then the stronger ×, then the id, so two polls of the same data list the same order. */
export function wireSort(a: WireRow, b: WireRow): number {
  return b.at - a.at || b.x - a.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

function momentRow(r: TopRowData, avatars?: ReadonlyMap<string, string>): WireRow | null {
  if (!finite(r.x) || r.x < WIRE_LIST_MIN || !finite(r.at)) return null
  const emote = r.kind === 'emotes' ? r.emote ?? null : null
  return {
    id: `m|${r.id}`, type: 'mom', login: r.login, name: r.name, avatar: r.avatar ?? avatars?.get(r.login) ?? null,
    game: r.game, x: r.x, at: r.at, kind: r.kind, emote: emote ? { name: emote.name, imageUrl: emote.imageUrl ?? null } : null,
    add: null, streamId: r.streamId, href: r.href,
  }
}

function pickRow(u: FeedUpRow, at: number): WireRow | null {
  if (!finite(u.x) || u.x < WIRE_LIST_MIN) return null
  return {
    id: `p|${u.login}|${u.streamId}`, type: 'pick', login: u.login, name: u.name, avatar: u.avatar, game: u.cat,
    x: u.x, at, kind: 'chat', emote: null, add: finite(u.add) ? u.add : null, streamId: u.streamId,
    href: channelHref({ login: u.login, streamId: u.streamId }),
  }
}

/** The wire's rows: the day's moments with a × of 1.5 or more and the channels picking up, newest first. */
export function wireRows({ shown, up, upAsOf, avatars }: WireInput): WireRow[] {
  const rows: WireRow[] = []
  const seen = new Set<string>()
  const add = (row: WireRow | null) => {
    if (!row || seen.has(row.id)) return
    seen.add(row.id)
    rows.push(row)
  }
  for (const r of shown?.rows ?? []) add(momentRow(r, avatars))
  if (upAsOf != null) for (const u of up) add(pickRow(u, upAsOf))
  return rows.sort(wireSort)
}

/**
 * Beside the graph the wire fills to this many rows when few have a × (board call 27, the board's 8): after them
 * the day's other moments from the same list, each with its own reason and time.
 */
export const WIRE_FILL_TO = 8

/** One of the day's moments with no × (WIRE_FILL_TO): it says why and its rate a minute, never a ×. */
export interface WireOlderRow {
  /** `o|<moment id>`. */
  id: string
  type: 'older'
  login: string
  name: string
  avatar: string | null
  game: string | null
  /** Epoch ms of the moment's minute. */
  at: number
  kind: 'chat' | 'emotes'
  /** "Busiest minute", "Early in the stream", "Stream start", "Not compared". */
  why: string
  /** Its rate a minute. */
  rate: number | null
  /** Its words for a label: "Busiest minute, 1,204 chat a minute". */
  figure: string
}

/**
 * Up to `room` of the day's moments the wire leaves out for having no × (a busiest-minute fill, a stream's first
 * 20 minutes, counts that disagree), newest first. They come after the wire's own rows and never land.
 */
export function wireOlderRows(shown: Pick<TopView, 'rows'> | null, room: number, avatars?: ReadonlyMap<string, string>): WireOlderRow[] {
  if (room <= 0) return []
  const out: WireOlderRow[] = []
  for (const r of shown?.rows ?? []) {
    if (finite(r.x) || !r.plain || !finite(r.at)) continue
    const why = topRowWhy(r)
    if (!why) continue
    out.push({
      id: `o|${r.id}`, type: 'older', login: r.login, name: r.name, avatar: r.avatar ?? avatars?.get(r.login) ?? null,
      game: r.game, at: r.at, kind: r.kind, why, rate: finite(r.rate) ? r.rate : null, figure: topFigureWords(r),
    })
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, room)
}

/** An older row's words for screen readers. */
export const wireOlderAria = (row: WireOlderRow, nowMs: number) =>
  `${row.name}${row.game ? `, ${row.game}` : ''}, ${row.figure}, ${wireWhen(row.at, nowMs)}. Shows it on the graph.`

/**
 * Picks All lists, the strongest first: a pick is judged in the latest answer, so it is always the newest row,
 * and a busy hour's twenty of them would bury every moment. Picking up lists them all.
 */
export const WIRE_ALL_PICKS = 3

/** The picks All leaves to Picking up: every one past the strongest WIRE_ALL_PICKS. */
function picksLeftOut(rows: readonly WireRow[]): Set<string> {
  const picks = rows.filter((r) => r.type === 'pick')
  if (picks.length <= WIRE_ALL_PICKS) return new Set()
  const strongest = picks.slice().sort((a, b) => b.x - a.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return new Set(strongest.slice(WIRE_ALL_PICKS).map((r) => r.id))
}

export function wireFiltered(rows: readonly WireRow[], filter: WireFilter): WireRow[] {
  if (filter !== 'all') return rows.filter((r) => r.type === filter)
  const out = picksLeftOut(rows)
  return out.size ? rows.filter((r) => !out.has(r.id)) : rows.slice()
}

/** How many picks All leaves to Picking up. */
export const wirePicksLeft = (rows: readonly WireRow[], filter: WireFilter) => (filter === 'all' ? picksLeftOut(rows).size : 0)

export type WireLevel = 'none' | 'open' | 'big'

/** How a new row lands: nothing under 3×, it opens from 3×, and a moment from 6× is big. */
export function wireLevel(row: Pick<WireRow, 'type' | 'x'>): WireLevel {
  if (row.x >= WIRE_BIG_MIN && row.type === 'mom') return 'big'
  return row.x >= WIRE_ANIMATE_MIN ? 'open' : 'none'
}

export interface WireArrival {
  row: WireRow
  level: Exclude<WireLevel, 'none'>
}

/**
 * The rows this poll lists that the previous one did not, from 3× and the last 15 minutes, newest first.
 * The first poll (`prev` null) has nothing to compare with: no arrivals.
 */
export function wireArrivals(prev: ReadonlySet<string> | null, rows: readonly WireRow[], asOf: number | null): WireArrival[] {
  if (!prev || asOf == null) return []
  const out: WireArrival[] = []
  for (const row of rows) {
    if (prev.has(row.id) || asOf - row.at > WIRE_ARRIVE_MS) continue
    const level = wireLevel(row)
    if (level !== 'none') out.push({ row, level })
  }
  return out
}

/** The one arrival that drops onto the graph and rings: a big one first, then the newest. */
export function wireLead(arrivals: readonly WireArrival[]): WireArrival | null {
  return arrivals.find((a) => a.level === 'big') ?? arrivals[0] ?? null
}

/** New rows on `next` that `prev` did not list (Pause's count). */
export function wireNewCount(prev: readonly WireRow[], next: readonly WireRow[]): number {
  const had = new Set(prev.map((r) => r.id))
  return next.reduce((n, r) => n + (had.has(r.id) ? 0 : 1), 0)
}

/** The ruler's fill, percent of 0 to 8×. */
export const wireRuler = (x: number) => Math.round(Math.max(0, Math.min(1, x / WIRE_RULER_MAX)) * 1000) / 10
/** Where 3× sits on the ruler, percent. */
export const WIRE_RULER_TICK = (WIRE_ANIMATE_MIN / WIRE_RULER_MAX) * 100

/** "6.4×". */
export const wireX = (x: number) => `${formatLiftRatio(x)}×`

/** "12 min ago", under a minute "just now", from an hour the clock time: always the row's own time. */
export const wireWhen = (at: number, nowMs: number) => feedAgo(at, nowMs)

/** "+74/min" for a pick. */
export const wireAdd = (add: number | null) => (add == null ? null : `+${feedMore(add)}/min`)

/**
 * The "as of" line: the older of the two answers the wire merges, so it never claims the newer one's time
 * for the other's rows.
 */
export function wireAsOf(listAsOf: number | null, upAsOf: number | null): number | null {
  if (listAsOf == null) return upAsOf
  if (upAsOf == null) return listAsOf
  return Math.min(listAsOf, upAsOf)
}

export const wireFresh = (asOf: number | null, nowMs: number) => feedFreshText(asOf, nowMs)
export const wireStale = (asOf: number | null, nowMs: number) => asOf == null || feedStale(asOf, nowMs)

/**
 * The foot: what the list shows of the filter's rows, the picks All leaves to Picking up (`picksLeft`), and the
 * rows with no × listed after them (`older`).
 */
export function wireCount(total: number, shown: number, filter: WireFilter, picksLeft = 0, older = 0): string {
  if (!total && !picksLeft && !older) return 'Nothing yet'
  const more = total - shown
  const parts: string[] = []
  if (more > 0) parts.push(filter === 'pick' ? `${more} more picking up` : `${more} earlier today`)
  if (picksLeft > 0) parts.push(`${picksLeft} more picking up`)
  if (!parts.length && total) parts.push(`All ${total} shown`)
  if (older > 0) parts.push(`${older} with no ×`)
  return parts.join(' · ')
}

/** The filter's line with no rows. */
export function wireEmpty(filter: WireFilter): string {
  if (filter === 'pick') return 'Nothing is picking up right now.'
  if (filter === 'mom') return `No moments at ${WIRE_LIST_MIN}× or more yet today.`
  return `No moments or channels at ${WIRE_LIST_MIN}× or more yet.`
}

/** What a row says after its ×: "more emotes", "more chat". */
export const wireWhat = (row: Pick<WireRow, 'kind'>) => `more ${row.kind}`

/** A row's words for screen readers (its visible text is hidden from them). */
export function wireAria(row: WireRow, nowMs: number): string {
  const figure = `${formatLiftRatio(row.x)} times its usual ${row.kind}`
  const what = row.type === 'pick'
    ? `picking up, ${figure}${row.add != null ? `, ${feedMore(row.add)} more messages a minute` : ''}`
    : `${figure}${row.emote ? `, ${row.emote.name}` : ''}`
  return `${row.name}${row.game ? `, ${row.game}` : ''}, ${what}, ${wireWhen(row.at, nowMs)}. Shows it on the graph.`
}

/** The big line's words. */
export const wireBigAria = (row: WireRow, nowMs: number) =>
  `Big moment: ${row.name}, ${formatLiftRatio(row.x)} times its usual ${row.kind}, ${wireWhen(row.at, nowMs)}. Shows it on the graph.`

/** The rule under the head, in the wire's own thresholds. */
export const WIRE_RULE = `Moments and channels picking up at ${WIRE_LIST_MIN}× a channel’s own usual or more. From ${WIRE_ANIMATE_MIN}× a new one lands on the graph.`

/** The count-up's value at q (0 to 1): 1× to x, easing out. */
export const wireCountAt = (x: number, q: number) => 1 + (x - 1) * (1 - (1 - Math.max(0, Math.min(1, q))) ** 3)

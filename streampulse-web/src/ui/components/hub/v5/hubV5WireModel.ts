/**
 * The Hub's Live wire (VITE_PUBLIC_HUB_WIRE; Live wire 1, 1 Jan 2027), in two lists. Pure functions; every time and
 * figure is one the hub or the Moments list sent.
 *
 * - Picking up now: channels whose chat is well above their own usual (feedUp's rule and floors), strongest first. ×
 *   is said only here, and always means "times this channel's usual chat".
 * - Latest spikes: the hub's newest moments and the day's strongest from the Moments list, newest first, one row per
 *   burst. Each says its count: an emote spike its top emote's, the rest messages a minute.
 * - A spike is new when the last poll listed none from that channel within the burst. Only one from the last
 *   15 minutes lands: an old moment the list only now sends is listed quietly. From 3× it also drops onto the graph,
 *   and from 6× it shows the 8 s line over the plot.
 */
import { formatLiftRatio } from '@streampulse/pulse-core'
import { TOP_BURST_MS } from '../../../../lib/momentsChecked'
import type { FeedUpRow } from './hubV5FeedModel'
import { feedFreshText, feedStale } from './hubV5FeedModel'
import { channelHref, formatHubInt, hubClock } from './hubV5Model'
import { TOP_KEEP_MS, topRowWhy, type TopRowData } from './hubV5TopModel'

/** Picking up's own floor. */
export const WIRE_LIST_MIN = 1.5
/** A new spike drops onto the graph from 3×. */
export const WIRE_ANIMATE_MIN = 3
/** A new spike from 6× also shows the 8 s line. */
export const WIRE_BIG_MIN = 6
/** Only a spike this recent lands as an arrival. */
export const WIRE_ARRIVE_MS = TOP_KEEP_MS
/** How long the big line, and a new row's marks, stay. */
export const WIRE_BIG_MS = 8_000
/** Spikes listed. */
export const WIRE_SPIKES = 16
/** With fewer spikes than this, channels' busiest minutes fill the list. */
export const WIRE_FILL_TO = 8
/** Channels All lists under Picking up now: one big one, then three. Picking up lists them all. */
export const WIRE_ALL_PICKS = 4
/** A spike under this many a minute is a handful of messages in a near-empty chat: not listed. */
export const WIRE_SPIKE_MIN = 5
/** Messages a minute from which a spike gets the bigger row. */
export const WIRE_LOUD = 1_000
/** The lead's emotes come from a spike of its own this recent. */
export const WIRE_LEAD_EMOTES_MS = 30 * 60_000

export type WireFilter = 'all' | 'mom' | 'pick'

export interface WireEmote { name: string; imageUrl: string | null; count: number }

/** A channel picking up now. */
export interface WirePick {
  /** `p|<login>|<stream>`. */
  id: string
  login: string
  name: string
  avatar: string | null
  game: string | null
  /** × its own usual chat. */
  x: number
  /** Epoch ms of the answer it was judged in. */
  at: number
  /** Messages a minute now, and its usual. */
  now: number
  usual: number
  href: string
}

/** A spike. */
export interface WireSpike {
  /** `s|<login>|<minute>`: the same from either source. */
  id: string
  login: string
  name: string
  avatar: string | null
  game: string | null
  /** Epoch ms of its minute. */
  at: number
  kind: 'chat' | 'emotes'
  /** × its usual, null when it has none (`why` says so). */
  x: number | null
  /** "Early in the stream", "Busiest minute": why there is no ×. */
  why: string | null
  /** Messages, or emotes, a minute. */
  rate: number | null
  /** Its top emotes, at most 3. */
  emotes: WireEmote[]
  /** The moment in Moments. */
  href: string
  /** A channel's busiest minute, there to fill a short list: never new. */
  fill: boolean
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const sameBurst = (a: Pick<WireSpike, 'login' | 'at'>, b: Pick<WireSpike, 'login' | 'at'>) =>
  a.login === b.login && Math.abs(a.at - b.at) < TOP_BURST_MS

export function wirePicks(up: readonly FeedUpRow[], at: number | null): WirePick[] {
  if (at == null) return []
  return up.filter((u) => finite(u.x) && u.x >= WIRE_LIST_MIN).map((u) => ({
    id: `p|${u.login}|${u.streamId}`, login: u.login, name: u.name, avatar: u.avatar, game: u.cat,
    x: u.x, at, now: u.now, usual: u.usual, href: channelHref({ login: u.login, streamId: u.streamId }),
  }))
}

function spikeRow(r: TopRowData, avatars?: ReadonlyMap<string, string>): WireSpike | null {
  if (!finite(r.at)) return null
  const emotes = (r.emotes ?? []).filter((e) => e.name && e.count > 0).slice(0, 3)
    .map((e) => ({ name: e.name, imageUrl: e.imageUrl ?? null, count: e.count }))
  const rate = finite(r.rate) ? r.rate : null
  if (rate == null && !(r.kind === 'emotes' && emotes.length)) return null
  if ((rate ?? emotes[0]!.count) < WIRE_SPIKE_MIN) return null
  return {
    id: `s|${r.login}|${Math.floor(r.at / 60_000)}`, login: r.login, name: r.name, avatar: r.avatar ?? avatars?.get(r.login) ?? null,
    game: r.game, at: r.at, kind: r.kind, x: finite(r.x) ? r.x : null, why: finite(r.x) ? null : topRowWhy(r), rate, emotes, href: r.href,
    fill: r.plain === 'busiest',
  }
}

/** Newest first, then by id, so two polls of the same data list the same order. */
const newest = (a: WireSpike, b: WireSpike) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * `latest`: this answer's own moments, which the day's list may not have yet. `day`: the day's strongest. A burst both
 * have keeps the answer's row.
 */
export function wireSpikes(latest: readonly TopRowData[], day: readonly TopRowData[], avatars?: ReadonlyMap<string, string>): WireSpike[] {
  const kept: WireSpike[] = []
  const add = (r: TopRowData) => {
    const row = spikeRow(r, avatars)
    if (row && !kept.some((k) => sameBurst(k, row))) kept.push(row)
  }
  const all = [...latest, ...day]
  all.filter((r) => r.plain !== 'busiest').forEach(add)
  kept.sort(newest)
  const fill = all.filter((r) => r.plain === 'busiest').sort((a, b) => b.at - a.at)
  for (const r of fill) {
    if (kept.length >= WIRE_FILL_TO) break
    add(r)
  }
  return kept.sort(newest).slice(0, WIRE_SPIKES)
}

/** The spikes `next` lists that `prev` had none of, newest first. */
export const wireUnseen = (prev: readonly WireSpike[], next: readonly WireSpike[]): WireSpike[] =>
  next.filter((r) => !r.fill && !prev.some((p) => sameBurst(p, r)))

/** Those of them that land: from the last 15 minutes. */
export function wireNew(prev: readonly WireSpike[], next: readonly WireSpike[], nowMs: number): WireSpike[] {
  return wireUnseen(prev, next).filter((r) => nowMs - r.at <= WIRE_ARRIVE_MS)
}

export type WireLevel = 'none' | 'open' | 'big'

/** How a new spike lands on the graph: nothing under 3× (or with no ×), a mark from 3×, the line from 6×. */
export function wireLevel(row: Pick<WireSpike, 'x'>): WireLevel {
  if (row.x == null || row.x < WIRE_ANIMATE_MIN) return 'none'
  return row.x >= WIRE_BIG_MIN ? 'big' : 'open'
}

/** The one new spike that drops onto the graph: a big one first, then the newest. */
export function wireLead(came: readonly WireSpike[]): WireSpike | null {
  return came.find((r) => wireLevel(r) === 'big') ?? came.find((r) => wireLevel(r) === 'open') ?? null
}

/** A busy chat's spike, with the bigger row. */
export const wireLoud = (row: Pick<WireSpike, 'rate'>) => row.rate != null && row.rate >= WIRE_LOUD

/** What the lead's chat is posting: the emotes of its own newest spike in the last 30 minutes. */
export function wireLeadEmotes(pick: Pick<WirePick, 'login'>, spikes: readonly WireSpike[], nowMs: number): WireEmote[] {
  return spikes.find((s) => s.login === pick.login && nowMs - s.at <= WIRE_LEAD_EMOTES_MS)?.emotes ?? []
}

/** "6.4×". */
export const wireX = (x: number) => `${formatLiftRatio(x)}×`

/** A spike's figure and its words: "36" "odudutRISOS", or "1,230" "chat a minute". */
export function wireSaid(row: Pick<WireSpike, 'kind' | 'rate' | 'emotes'>): { n: string; what: string } {
  const top = row.kind === 'emotes' ? row.emotes[0] : undefined
  if (top) return { n: formatHubInt(top.count), what: top.name }
  return { n: formatHubInt(Math.round(row.rate ?? 0)), what: row.kind === 'chat' ? 'chat a minute' : 'emotes a minute' }
}

/** "145 a minute, usually about 42". */
export const wireAgainst = (pick: Pick<WirePick, 'now' | 'usual'>) =>
  `${formatHubInt(Math.round(pick.now))} a minute, usually about ${formatHubInt(Math.round(pick.usual))}`

/** A spike's clock time, the viewer's own. */
export const wireClock = (at: number) => hubClock(at)

/** When the list is from: the older of its two answers, so it never claims the newer one's time for the other's rows. */
export function wireAsOf(listAsOf: number | null, upAsOf: number | null): number | null {
  if (listAsOf == null) return upAsOf
  if (upAsOf == null) return listAsOf
  return Math.min(listAsOf, upAsOf)
}

export const wireFresh = (asOf: number | null, nowMs: number) => feedFreshText(asOf, nowMs)
export const wireStale = (asOf: number | null, nowMs: number) => asOf == null || feedStale(asOf, nowMs)

/** What a spike rose in: "more emotes", "more chat". */
export const wireWhat = (row: Pick<WireSpike, 'kind'>) => `more ${row.kind}`

/** A channel's words for screen readers. */
export const wirePickAria = (p: WirePick) =>
  `${p.name}${p.game ? `, ${p.game}` : ''}, ${formatLiftRatio(p.x)} times its usual chat, ${wireAgainst(p)}`

/** A spike's words for screen readers. */
export function wireSpikeAria(row: WireSpike): string {
  const said = wireSaid(row)
  const than = row.x != null ? `, ${formatLiftRatio(row.x)} times its usual ${row.kind}` : row.why ? `, ${row.why.toLowerCase()}` : ''
  return `${row.name}${row.game ? `, ${row.game}` : ''}, ${said.n} ${said.what}${than}, at ${wireClock(row.at)}`
}

/** The big line's words. */
export const wireBigAria = (row: WireSpike) =>
  `Big moment: ${row.name}, ${formatLiftRatio(row.x ?? 0)} times its usual ${row.kind}, at ${wireClock(row.at)}. Shows it on the graph.`

/** The count-up's value at q (0 to 1): 1× to x, easing out. */
export const wireCountAt = (x: number, q: number) => 1 + (x - 1) * (1 - (1 - Math.max(0, Math.min(1, q))) ** 3)

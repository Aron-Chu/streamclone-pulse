import { providerKey } from '../../../../lib/hubProviderKey'
/**
 * The emote map (R5-13, re-done as r4 A2 on 2026-10-21, then restyled the
 * same day as r5 C1 quiet tiles and r6 D2 field frames; mockups
 * emotemap-moments-r4, emotemap-r5, emotemap-r6): a treemap in three framed
 * provider fields, a tile's size the emote's uses and its picture the hero,
 * with a ranked list under it where the last hour against its
 * own pace shows as a change chip. Since the 10-22 board (Z1, K1) every emote
 * has a tile, the map zooms, and a tile's fill shows that pace too.
 * Data: each closed activity interval's top 10 emotes with their counts
 * (activity.points[].topEmotes), added up per emote, so uses outside an emote's
 * top-10 intervals are not in it. Every size, share and pace here is a sum of
 * those sent counts; nothing is estimated.
 * Since the 10-30 board (W1, C1) chips re-cut the same counts to a shorter
 * window, and a selected emote shows them per interval with its busiest one,
 * whose streams one hub/moments read lists.
 */
import { sanitizeEmoteImageUrl } from '../../../../lib/emoteAssetUrl'
import type { HubActivityPoint, HubBucketEmote, HubEmote, HubLivePulseMoment } from '../../../../lib/publicHub'
import { formatHubInt, hubClock, hubClockRange, momentReasonLabel, momentRowsV5 } from './hubV5Model'

export interface HubEmoteAgg {
  id: string
  e: HubBucketEmote
  prov: string
  /** Uses over the whole window (while in a top 10). */
  c24: number
  /** Uses in the last hour (while in a top 10). */
  c1h: number
  /** Intervals it made a top 10 in. */
  n: number
  peak: number
  peakT: number
  /** The last hour against its own pace over the window, both counted the same way. */
  pace: number
  /** In a top 10 this hour and never before it. */
  isNew: boolean
  /** Its count in each interval it made a top 10 in, oldest first: the chips and the timeline cut these. */
  series: Array<{ t: number; c: number }>
}

export interface HubEmoteMapData {
  emotes: HubEmoteAgg[]
  byId: ReadonlyMap<string, HubEmoteAgg>
  intervals: number
  /** Each closed interval's start, oldest first. */
  times: number[]
  lastHourIntervals: number
  t0: number
  t1: number
  hourFrom: number
  bucketMinutes: number
  /** Share of all emote uses the top-10 lists hold, percent. */
  cover: number | null
  /** The window holds more than the last hour, in intervals short enough to tell it apart. */
  paceOk: boolean
  /** "24 h", or the span the hub served. */
  windowLabel: string
}

export const PROVIDER_NAMES: Record<string, string> = { twitch: 'Twitch', seventv: '7TV', bttv: 'BTTV', ffz: 'FFZ' }
/** 7TV is "seventv" in the hub's payload; the indexer also writes "7tv". Both are 7TV everywhere on the map. */
const canonProvider = providerKey
export const providerName = (p: string) => PROVIDER_NAMES[canonProvider(p)] || p

/** Provider, picture and name: the same name on two providers is two emotes. */
// Distinguish same-name emotes (even from one provider) without putting an
// image URL in the address. Only compare keys among exact matches by name.
export function emoteVariant(id: string): string {
  let key = 0
  for (let i = 0; i < id.length; i++) key = Math.imul(key, 31) + id.charCodeAt(i)
  return (key >>> 0).toString(36)
}

export const emoteMapId = (e: Pick<HubBucketEmote, 'provider' | 'imageUrl' | 'name'>) => `${providerKey(e.provider)}|${e.imageUrl || ''}|${e.name}`

const HOUR = 60 * 60_000

function windowLabel(spanMinutes: number, bucketMinutes: number): string {
  if (Math.abs(spanMinutes - 1440) <= 2 * bucketMinutes) return '24 h'
  if (spanMinutes < 120) return `${Math.round(spanMinutes)} min`
  if (spanMinutes < 2880) return `${Math.round(spanMinutes / 60)} h`
  return `${Math.round(spanMinutes / 1440)} days`
}

export function emoteMapData(points: readonly HubActivityPoint[], bucketMinutes: number): HubEmoteMapData | null {
  const bm = Number.isFinite(bucketMinutes) && bucketMinutes > 0 ? bucketMinutes : 6
  const slot = bm * 60_000
  // the open live edge has no list yet
  const closed = points
    .filter((p) => p && Number.isFinite(p.t) && p.bucketComplete !== false && Array.isArray(p.topEmotes) && p.topEmotes.length > 0)
    .slice()
    .sort((a, b) => a.t - b.t)
  if (!closed.length) return null
  const nbt = closed.length
  const t0 = closed[0]!.t
  const t1 = closed[nbt - 1]!.t + slot
  const hourFrom = t1 - HOUR
  const lastN = closed.filter((p) => p.t >= hourFrom).length
  const agg = new Map<string, HubEmoteAgg>()
  let all = 0
  let emo = 0
  for (const p of closed) {
    const inHour = p.t >= hourFrom
    emo += Number.isFinite(p.emotes) ? p.emotes! : 0
    for (const e of p.topEmotes!) {
      if (!e || !e.name || !Number.isFinite(e.count) || e.count <= 0) continue
      const id = emoteMapId(e)
      let a = agg.get(id)
      if (!a) agg.set(id, (a = { id, e, prov: providerKey(e.provider) || 'other', c24: 0, c1h: 0, n: 0, peak: 0, peakT: 0, pace: 0, isNew: false, series: [] }))
      a.c24 += e.count
      a.n += 1
      a.series.push({ t: p.t, c: e.count })
      all += e.count
      if (inHour) a.c1h += e.count
      if (e.count > a.peak) {
        a.peak = e.count
        a.peakT = p.t
      }
    }
  }
  const emotes = [...agg.values()]
  for (const a of emotes) {
    a.pace = a.c1h && lastN ? (a.c1h / lastN) / (a.c24 / nbt) : 0
    a.isNew = a.c1h > 0 && a.c1h === a.c24
  }
  return {
    emotes,
    byId: agg,
    intervals: nbt,
    times: closed.map((p) => p.t),
    lastHourIntervals: lastN,
    t0,
    t1,
    hourFrom,
    bucketMinutes: bm,
    cover: emo > 0 ? (all / emo) * 100 : null,
    paceOk: lastN > 0 && lastN < nbt && bm <= 30,
    windowLabel: windowLabel((t1 - t0) / 60_000, bm),
  }
}

/**
 * What emoteMapData reads from the points, in one pass and without sorting:
 * the closed count, the first and last closed t, the bucket length, and the
 * summed counts, list lengths and emote totals of the last 3 closed intervals. A poll that
 * changes none of these (the usual repeat of the same closed buckets) leaves
 * the map's data as it was, so its layout and tiles skip; a revised or newly
 * closed interval changes it.
 */
export function emoteMapSignature(points: readonly HubActivityPoint[], bucketMinutes: number): string {
  let n = 0
  let first = Infinity
  // the last 3 closed points by t, newest first
  const last: HubActivityPoint[] = []
  for (const p of points) {
    if (!p || !Number.isFinite(p.t) || p.bucketComplete === false || !Array.isArray(p.topEmotes) || p.topEmotes.length === 0) continue
    n += 1
    if (p.t < first) first = p.t
    let i = last.length
    while (i > 0 && last[i - 1]!.t < p.t) i -= 1
    if (i < 3) {
      last.splice(i, 0, p)
      if (last.length > 3) last.pop()
    }
  }
  let tail = ''
  for (const p of last) {
    let sum = 0
    for (const e of p.topEmotes!) sum += e && Number.isFinite(e.count) ? e.count : 0
    tail += `|${p.t}:${p.topEmotes!.length}:${sum}:${p.emotes ?? ''}`
  }
  return `${n}|${n ? first : ''}|${bucketMinutes}${tail}`
}

/** emoteMapData, but the previous result while the points' signature is unchanged. */
export function keepEmoteMapData(
  prev: { sig: string; data: HubEmoteMapData | null } | null,
  points: readonly HubActivityPoint[],
  bucketMinutes: number,
): { sig: string; data: HubEmoteMapData | null } {
  const sig = emoteMapSignature(points, bucketMinutes)
  return prev && prev.sig === sig ? prev : { sig, data: emoteMapData(points, bucketMinutes) }
}

/* ---------- pace: the last hour against the emote's own pace, as a change chip ---------- */

export interface EmoteChange {
  dir: 'up' | 'dn' | 'fl'
  /** "↗ +38%", "↘ −20%", "→ +2%", "new", "–". */
  text: string
  /** For screen readers and the card. */
  words: string
}

/** P5 (14 Dec): the change chip's mark for an emote with too little history to compare, the guardrail policy's unknown. */
export const EMOTE_CHANGE_UNKNOWN = '—'

/**
 * Under 5% either way reads as flat; no top 10 this hour is a dash, not −100%. Given the window's closed intervals
 * (P5, call 40's rule), a percent shows only for an emote that made a top 10 in over half of them: under that, its
 * pace counts the intervals it missed as nothing, so the chip reads "—", too little history to compare.
 */
export function emoteChange(a: Pick<HubEmoteAgg, 'c1h' | 'pace' | 'isNew'> & { n?: number }, windowLabel = '24 h', intervals?: number): EmoteChange {
  if (!a.c1h) return { dir: 'fl', text: '–', words: 'no top 10 in the last hour' }
  if (a.isNew) return { dir: 'up', text: 'new', words: 'new this hour: no top 10 before it' }
  if (intervals != null && a.n != null && a.n * 2 <= intervals) return { dir: 'fl', text: EMOTE_CHANGE_UNKNOWN, words: 'too little history to compare' }
  const d = Math.round((a.pace - 1) * 100)
  const abs = Math.abs(d)
  if (abs < 5) return { dir: 'fl', text: `→ ${d < 0 ? '−' : '+'}${abs}%`, words: `about its ${windowLabel} pace` }
  return d > 0
    ? { dir: 'up', text: `↗ +${abs}%`, words: `${abs}% above its ${windowLabel} pace` }
    : { dir: 'dn', text: `↘ −${abs}%`, words: `${abs}% below its ${windowLabel} pace` }
}

export function emotePaceText(a: Pick<HubEmoteAgg, 'c1h' | 'pace' | 'isNew'>, windowLabel = '24 h'): string {
  if (!a.c1h) return 'no top 10 in the last hour'
  if (a.isNew) return 'new this hour: no top 10 before it'
  return `${(Math.round(a.pace * 10) / 10).toFixed(1)}× its ${windowLabel} pace`
}

/** "about a fifth", "about a quarter"; "about 22%" when no plain fraction is within 2.5 points. */
export function emoteCoverWords(cover: number): string {
  const plain: readonly [number, string][] = [[10, 'a tenth'], [20, 'a fifth'], [25, 'a quarter'], [100 / 3, 'a third'], [50, 'half'], [200 / 3, 'two thirds'], [75, 'three quarters']]
  const near = plain.reduce<[number, string] | null>((best, f) => (Math.abs(f[0] - cover) <= 2.5 && (!best || Math.abs(f[0] - cover) < Math.abs(best[0] - cover)) ? f : best), null)
  return `about ${near ? near[1] : `${Math.round(cover)}%`}`
}

/**
 * P1 (14 Dec): under the Hub map's Most used, once: what a count counts (the Emotes page says it at its foot). The lists hold only each interval's top 10, so a count
 * is a floor on what chat used, and a share is of what was counted.
 */
export function emoteCountedNote(data: Pick<HubEmoteMapData, 'bucketMinutes' | 'cover'>): string {
  const cover = data.cover != null && data.cover > 0 ? `, ${emoteCoverWords(data.cover)} of all emote uses` : ''
  return `Counted: uses in each ${data.bucketMinutes}-minute interval’s top 10${cover}, so real totals are higher. % = share of what was counted.`
}

/** "26%", "4.1%", "0.42%", "<0.1%". */
export function emoteSharePct(x: number): string {
  return `${x >= 10 ? x.toFixed(0) : x >= 1 ? x.toFixed(1) : x >= 0.1 ? x.toFixed(2) : '<0.1'}%`
}

/**
 * The picture for a tile drawn `px` wide, sized to how it is drawn: Twitch 1.0 and
 * 7TV 1x up to 28 px, 2.0 and 2x above that. Twitch 3.0 and 7TV 4x only in the
 * zoomed map, and only for a picture wider than the 2.0 / 2x file (56 / 64 px).
 * Up to 20 px Twitch's still (not animated) file.
 */
export function emoteImageAt(url: string | undefined, px: number, zoomed = false): string {
  if (!url) return ''
  if (/^https?:\/\/static-cdn\.jtvnw\.net\/emoticons\/v2\//.test(url)) {
    const scale = px <= 28 ? '1.0' : zoomed && px > 56 ? '3.0' : '2.0'
    const sized = url.replace(/\/[123]\.0$/, `/${scale}`)
    return px <= 20 ? sized.replace(/(\/emoticons\/v2\/[^/]+\/)default\//, '$1static/') : sized
  }
  if (/^https?:\/\/cdn\.7tv\.app\/emote\//.test(url)) {
    const scale = px <= 28 ? '1x' : zoomed && px > 64 ? '4x' : '2x'
    return url.replace(/\/[1-4]x\.(webp|avif|png|gif)$/, `/${scale}.$1`)
  }
  return url
}

/**
 * A (10-31 board): a map tile's picture file, at the scale its side needs on
 * this screen (px × device pixels) and, unless it plays, a still: 600 moving
 * pictures were a large part of the map's cost. Twitch serves a still of any
 * emote; 7TV only of an animated one (a still emote's _static file is a 404),
 * so a 7TV still needs the hub's animated flag. Other hosts pass through.
 */
export function tilePicUrl(url: string | undefined, px: number, play: boolean, animated: boolean, dpr = 1): string {
  if (!url) return ''
  const need = px * dpr
  const tw = /^(https?:\/\/static-cdn\.jtvnw\.net\/emoticons\/v2\/[^/]+\/)(?:default|static|animated)(\/[^/]+\/)[123]\.0$/.exec(url)
  if (tw) return `${tw[1]}${play ? 'default' : 'static'}${tw[2]}${need > 56 ? '3.0' : need > 28 ? '2.0' : '1.0'}`
  const sv = /^(https?:\/\/cdn\.7tv\.app\/emote\/[^/]+\/)[1-4]x(?:_static)?\.(?:webp|avif|png|gif)$/.exec(url)
  if (sv) return `${sv[1]}${need > 96 ? 4 : need > 64 ? 3 : need > 32 ? 2 : 1}x${!play && animated ? '_static' : ''}.webp`
  return url
}

/** Provider and name: how the hub's top emotes (the ones with an animated flag) match a tile. */
export const emoteFlagKey = (prov: string | undefined, name: string) => `${providerKey(prov) || 'other'}|${name}`

const FLAG_SEP = '\n'

/**
 * The hub's animated top emotes as one string (sorted flag keys, one per
 * line), so a memo keyed on it survives a poll that sends the same flags in
 * new objects or a new order.
 */
export function animatedFlagsKey(top: readonly HubEmote[] | undefined): string {
  const keys: string[] = []
  for (const e of top ?? []) if (e?.animated && e.name) keys.push(emoteFlagKey(e.provider, e.name))
  return keys.sort().join(FLAG_SEP)
}

/** The set animatedFlagsKey describes. */
export function animatedFlagsFromKey(key: string): ReadonlySet<string> {
  return new Set(key ? key.split(FLAG_SEP) : [])
}

/** The hub's top emotes that move, by emoteFlagKey: the 7TV ones have a still file. */
export function animatedFlags(top: readonly HubEmote[] | undefined): ReadonlySet<string> {
  return animatedFlagsFromKey(animatedFlagsKey(top))
}

/* ---------- squarified treemap (Bruls, Huizing, van Wijk) ---------- */

export interface Rect { x: number; y: number; w: number; h: number }
export type Placed<T> = Rect & { it: T }

/** The remaining rect once a row of this total area is laid along its shorter side. */
function shrink(r: Rect, s: number) {
  if (r.w >= r.h) {
    const w = r.h ? s / r.h : 0
    r.x += w
    r.w -= w
  } else {
    const h = r.w ? s / r.w : 0
    r.y += h
    r.h -= h
  }
}

/**
 * Squarify's rows: a row takes the next item while that does not make its
 * worst aspect ratio worse. The row's sum, largest and smallest grow with it,
 * so each test is O(1) instead of a pass over the row.
 */
export function chooseRows<T extends { area: number }>(items: readonly T[], rect: Rect): T[][] {
  const rows: T[][] = []
  const r = { ...rect }
  let row: T[] = []
  let s = 0
  let mx = 0
  let mn = Infinity
  const worst = (sum: number, big: number, small: number, len: number) => {
    const s2 = sum * sum
    const l2 = len * len
    return Math.max((l2 * big) / s2, s2 / (l2 * small))
  }
  for (let i = 0; i < items.length;) {
    const len = Math.min(r.w, r.h)
    const it = items[i]!
    if (!row.length || worst(s + it.area, Math.max(mx, it.area), Math.min(mn, it.area), len) <= worst(s, mx, mn, len)) {
      row.push(it)
      s += it.area
      mx = Math.max(mx, it.area)
      mn = Math.min(mn, it.area)
      i += 1
    } else {
      rows.push(row)
      shrink(r, s)
      row = []
      s = 0
      mx = 0
      mn = Infinity
    }
  }
  if (row.length) rows.push(row)
  return rows
}

/** Lays rows into the rect in order, each along the shorter side of what is left. */
export function layRows<T extends { area: number }>(rows: readonly (readonly T[])[], rect: Rect): Placed<T>[] {
  const out: Placed<T>[] = []
  const r = { ...rect }
  for (const rw of rows) {
    const s = rw.reduce((x, it) => x + it.area, 0)
    if (r.w >= r.h) {
      const w = r.h ? s / r.h : 0
      let y = r.y
      for (const it of rw) {
        const h = w ? it.area / w : 0
        out.push({ it, x: r.x, y, w, h })
        y += h
      }
    } else {
      const h = r.w ? s / r.w : 0
      let x = r.x
      for (const it of rw) {
        const w = h ? it.area / h : 0
        out.push({ it, x, y: r.y, w, h })
        x += w
      }
    }
    shrink(r, s)
  }
  return out
}

export function squarify<T extends { area: number }>(items: readonly T[], rect: Rect): Placed<T>[] {
  return layRows(chooseRows(items, rect), rect)
}

/** Area-weighted mean of max(w/h, h/w): 1 is all squares, and long slivers push it up. */
export function layoutAspect<T extends { area: number }>(placed: readonly Placed<T>[]): number {
  let s = 0
  let a = 0
  for (const p of placed) {
    if (!(p.w > 0 && p.h > 0)) continue
    s += Math.max(p.w / p.h, p.h / p.w) * p.it.area
    a += p.it.area
  }
  return a ? s / a : 1
}

/**
 * M1 sticky rows (10-31 board): keep the last layout's rows (who shares a row,
 * in what order) and only resize them, so a poll moves tiles a little instead
 * of reshuffling them; newcomers squarify into what is left. When the kept rows
 * get less square than a fresh layout by more than the slack, the fresh one wins.
 */
export function stickyRows<T extends { area: number; key: string }>(
  items: readonly T[], rect: Rect, prev: readonly (readonly string[])[] | null | undefined, slack: number,
): { rows: T[][]; fresh: boolean } {
  const fresh = chooseRows(items, rect)
  if (!prev?.length) return { rows: fresh, fresh: true }
  const byKey = new Map(items.map((it) => [it.key, it]))
  const rows: T[][] = []
  const kept = new Set<string>()
  for (const keys of prev) {
    const row: T[] = []
    for (const k of keys) {
      const it = byKey.get(k)
      if (it && !kept.has(k)) {
        row.push(it)
        kept.add(k)
      }
    }
    if (row.length) rows.push(row)
  }
  const rest = items.filter((it) => !kept.has(it.key))
  if (rest.length) {
    const r = { ...rect }
    for (const row of rows) shrink(r, row.reduce((x, it) => x + it.area, 0))
    for (const row of chooseRows(rest, r)) rows.push(row)
  }
  return layoutAspect(layRows(rows, rect)) <= layoutAspect(layRows(fresh, rect)) * slack ? { rows, fresh: false } : { rows: fresh, fresh: true }
}

/* ---------- W1 window chips (10-30 board): the standard stops that fit the loaded answer ---------- */

/** An hour (or any span) of the answer: the Emotes page's day strip cuts the map to the intervals with from <= t < to. */
export interface EmoteMapRange { from: number; to: number; label: string }

/** 'all' is the whole answer; a number is its last that many minutes, cut on interval edges; a range is that span. */
export type HubEmoteWindow = 'all' | number | EmoteMapRange

export const isEmoteRange = (win: HubEmoteWindow | null | undefined): win is EmoteMapRange => typeof win === 'object' && win != null

/** One window: a range is the same span whatever its label. */
export function sameEmoteWindow(a: HubEmoteWindow | undefined, b: HubEmoteWindow | undefined): boolean {
  if (isEmoteRange(a) || isEmoteRange(b)) return isEmoteRange(a) && isEmoteRange(b) && a.from === b.from && a.to === b.to
  return a === b
}

/** A window as a key: "all", "60", "r:<from>-<to>". */
export const emoteWindowKey = (win: HubEmoteWindow): string => (isEmoteRange(win) ? `r:${win.from}-${win.to}` : String(win))

export interface EmoteChip { win: HubEmoteWindow; label: string }

/** The page's window names, and the shorter stops under them. */
const STOPS: ReadonlyArray<{ m: number; label: string }> = [
  { m: 5, label: '5m' }, { m: 15, label: '15m' }, { m: 30, label: '30m' }, { m: 60, label: '1h' }, { m: 360, label: '6h' },
  { m: 1440, label: '24h' }, { m: 10_080, label: '7d' }, { m: 43_200, label: '1mo' }, { m: 129_600, label: '3mo' }, { m: 525_600, label: '1 year' },
]

/** A span no stop names, in the same short style ("10h", "12d"). */
function chipLabel(minutes: number): string {
  if (minutes < 120) return `${Math.round(minutes)}m`
  if (minutes < 2880) return `${Math.round(minutes / 60)}h`
  return `${Math.round(minutes / 1440)}d`
}

/**
 * The chips: the 3 longest stops that hold at least 4 intervals, are shorter
 * than the answer and not named like it, then the whole answer, named by its
 * stop (30m · 1h · 6h · 24h; 5m · 15m · 30m on the live-pool fallback). One
 * chip is no choice, so none.
 */
export function emoteMapChips(data: Pick<HubEmoteMapData, 't0' | 't1' | 'bucketMinutes'>): EmoteChip[] {
  const span = (data.t1 - data.t0) / 60_000
  const near = Math.max(2 * data.bucketMinutes, span * 0.05)
  const all = STOPS.find((s) => Math.abs(s.m - span) <= near)?.label ?? chipLabel(span)
  // a 6h stop beside a 6.4 h answer named "6h" would be two chips with one name
  const chips: EmoteChip[] = STOPS
    .filter((s) => s.m >= 4 * data.bucketMinutes && s.m < span - near && s.label !== all)
    .slice(-3)
    .map((s) => ({ win: s.m, label: s.label }))
  return chips.length ? [...chips, { win: 'all', label: all }] : []
}

/** Where a window starts: the intervals that start at or after it are in it. */
export function emoteWindowFrom(data: Pick<HubEmoteMapData, 't0' | 't1'>, win: HubEmoteWindow): number {
  if (isEmoteRange(win)) return Math.max(data.t0, win.from)
  return win === 'all' ? data.t0 : Math.max(data.t0, data.t1 - win * 60_000)
}

/** Where a window ends: the intervals that start before it are in it (a range's `to`, else the answer's end). */
export function emoteWindowTo(data: Pick<HubEmoteMapData, 't1'>, win: HubEmoteWindow): number {
  return isEmoteRange(win) ? Math.min(data.t1, win.to) : data.t1
}

/** In a window: an interval that starts at t. */
const inWindow = (t: number, from: number, to: number) => t >= from && t < to

/** The minutes a window covers: whole intervals, so 6h on 42-minute intervals is 5.6 h. */
export function emoteWindowMinutes(data: Pick<HubEmoteMapData, 't0' | 't1' | 'bucketMinutes'>, win: HubEmoteWindow): number {
  const span = (data.t1 - data.t0) / 60_000
  if (isEmoteRange(win)) return Math.max(0, (emoteWindowTo(data, win) - emoteWindowFrom(data, win)) / 60_000)
  return win === 'all' ? span : Math.min(span, Math.floor(win / data.bucketMinutes) * data.bucketMinutes)
}

/** "24 h", "1 h", "30 min", "6 days": the span a window covers; a range's own label ("3:00–4:00 PM"). */
export function emoteWindowLabel(data: HubEmoteMapData, win: HubEmoteWindow): string {
  if (isEmoteRange(win)) return win.label
  if (win === 'all') return data.windowLabel
  const m = emoteWindowMinutes(data, win)
  return m === 60 ? '1 h' : windowLabel(m, data.bucketMinutes)
}

/** "last 24 h", "last hour", "last 30 min": for the list, the tiles and the cards; a range's label. */
export function emoteWindowWords(data: HubEmoteMapData, win: HubEmoteWindow): string {
  if (isEmoteRange(win)) return win.label
  return win !== 'all' && emoteWindowMinutes(data, win) === 60 ? 'last hour' : `last ${emoteWindowLabel(data, win)}`
}

/** "the last 24 h", "the last hour"; a range's label alone: for "in …", "Not in …", "Showing …". */
export function emoteWindowThe(data: HubEmoteMapData, win: HubEmoteWindow): string {
  return isEmoteRange(win) ? win.label : `the ${emoteWindowWords(data, win)}`
}

/* ---------- the layout (r4 A2; mockup emotemap-moments-r4) ---------- */

/**
 * Three fields: Twitch, 7TV, and BTTV with FFZ. Four provider hues fail the
 * colour-blind check once every field can touch every other; three pass.
 */
export type EmoteField = 'twitch' | 'seventv' | 'other' | 'bttv' | 'ffz'
export const EMOTE_FIELDS: readonly EmoteField[] = ['twitch', 'seventv', 'other']
export const FIELD_NAMES: Record<EmoteField, string> = { twitch: 'Twitch', seventv: '7TV', other: 'BTTV & FFZ', bttv: 'BTTV', ffz: 'FFZ' }
export const fieldOf = (prov: string): EmoteField => {
  const key = canonProvider(prov)
  return key === 'twitch' || key === 'seventv' ? key : 'other'
}

/**
 * The Emotes page's provider split: four fields, Twitch, 7TV, BTTV and FFZ, always in that order (each framed
 * with its name and a second cue besides colour), then Other for an emote with no known provider.
 */
export const EMOTE_PROVIDERS: readonly EmoteField[] = ['twitch', 'seventv', 'bttv', 'ffz']
const SPLIT_FIELDS: readonly EmoteField[] = [...EMOTE_PROVIDERS, 'other']
export const splitFieldOf = (raw: string): EmoteField => {
  const prov = canonProvider(raw)
  return prov === 'twitch' || prov === 'seventv' || prov === 'bttv' || prov === 'ffz' ? prov : 'other'
}
/** A field's name: "BTTV & FFZ" on the Hub's three fields, "Other" in the split. */
export const emoteFieldName = (field: EmoteField, split = false) => (split && field === 'other' ? 'Other' : FIELD_NAMES[field])

/** How the Emotes page cuts the map: four provider fields, and optionally one provider alone. */
/** fold: false draws every emote on the split map (desktop, call 2C); left out, the split folds its tail (P3). */
export interface EmoteMapCut { split?: boolean; only?: EmoteField | null; fold?: boolean }
export const emoteCutKey = (cut: EmoteMapCut | null | undefined): string => (cut?.split || cut?.only ? `${cut.split ? 's' : ''}|${cut.only ?? ''}${cut.fold === false ? '|all' : ''}` : '')

/** Each provider's emotes and uses in a window (the split's fields), and every use in it. */
export function emoteProviderTotals(data: HubEmoteMapData, win: HubEmoteWindow): { by: Record<EmoteField, { n: number; v: number }>; total: number } {
  const by = Object.fromEntries(SPLIT_FIELDS.map((f) => [f, { n: 0, v: 0 }])) as Record<EmoteField, { n: number; v: number }>
  let total = 0
  for (const a of data.emotes) {
    const v = emoteMapValue(a, win, data)
    if (!(v > 0)) continue
    const g = by[splitFieldOf(a.prov)]!
    g.n += 1
    g.v += v
    total += v
  }
  return { by, total }
}

/**
 * What a tile can hold (r5 C1, kept in r6): xl and l the picture over the name and the
 * share; row (wide and short) the picture, then the name and, from 150 px wide,
 * the share on one line; m the picture and the name; s the picture; xs a picture
 * from 12 px, else nothing.
 * The tile pads 8 px top and bottom, a name is 18 px and a share 16 px, so each
 * class's lines fit whole.
 */
export type TileSize = 'xl' | 'l' | 'row' | 'm' | 's' | 'xs'
export function tileSize(w: number, h: number): TileSize {
  if (w >= 118 && h >= 104) return 'xl'
  if (w >= 84 && h >= 92) return 'l'
  if (w >= 112 && h >= 36) return 'row'
  if (w >= 64 && h >= 68) return 'm'
  if (w >= 21 && h >= 18) return 's'
  return 'xs'
}

/**
 * The picture's side for a tile of this class and inner size (0: none). An xl
 * picture grows with its tile up to 112 px (zoomed in, Z1); on the Emotes page
 * (grow; P3, 14 Dec: big tiles were a dark block with a small picture in a
 * corner) it takes 60% of the width, or the height its name and share leave,
 * up to 128 px (7TV's largest file). An xs tile still shows its picture from 12 px.
 */
export function tilePic(size: TileSize, w: number, h: number, grow = false): number {
  if (size === 'xl') return grow ? Math.min(128, Math.max(48, Math.round(Math.min((w - 16) * 0.6, h - 62)))) : Math.min(112, Math.max(48, Math.round(Math.min(w, h) * 0.42)))
  if (size === 'l') return 36
  if (size === 'row') return Math.min(30, h - 10)
  if (size === 'm') return 28
  if (size === 's') return Math.round(Math.max(12, Math.min(32, w - 6, h - 6)))
  return Math.min(w, h) >= 12 ? Math.round(Math.min(w, h) - 4) : 0
}

export interface TileFace {
  size: TileSize
  /** The picture's side in px (0: none). */
  pic: number
  name: boolean
  val: boolean
}

/** A map this narrow (a phone's) gives a small tile's name only the room it needs in full: half a name is noise there. */
export const NAME_FIT_MAP_WIDTH = 480
/** One character of a small tile's name, in px, and the padding around it. */
const NAME_CHAR_PX = 7
const NAME_PAD_PX = 12

/**
 * What a tile shows at this inner size; the map asks again for its size on screen, so zooming in brings names back.
 * `chars` (phones): the name's length, so a small tile drops a name it would cut. Tapping the tile still gives it.
 */
export function tileFace(w: number, h: number, grow = false, chars = 0): TileFace {
  const size = tileSize(w, h)
  return {
    size,
    pic: tilePic(size, w, h, grow),
    name: size === 'xl' || size === 'l' || size === 'row' || (size === 'm' && (!chars || chars * NAME_CHAR_PX + NAME_PAD_PX <= w)),
    val: size === 'xl' || size === 'l' || (size === 'row' && w >= 150),
  }
}

export interface MapField extends Rect { field: EmoteField; name: string; v: number; share: string }
export interface MapTile extends Rect, TileFace {
  field: EmoteField
  a: HubEmoteAgg
  v: number
  rank: number
  share: string
  /** The "+N more" tile it is folded into (MapFold.key); none: drawn at rest. */
  in?: string
}
/**
 * P3 (14 Dec, Aron's ★): a provider's smaller emotes folded into one "+N more" tile, as big as their uses
 * together. Its emotes are laid out inside it and drawn once it opens (foldsOpen); a long tail folds again inside.
 */
export interface MapFold extends Rect {
  /** "twitch/1"; the fold inside it "twitch/2". */
  key: string
  field: EmoteField
  /** The fold it sits in; null: in its field. */
  parent: string | null
  depth: number
  /** Emotes folded into it, the folds inside it included. */
  n: number
  v: number
  share: string
}
export interface MapLayout {
  fields: MapField[]
  /** Every emote's tile, folded ones included (in). */
  tiles: MapTile[]
  /** The Emotes page's "+N more" tiles, a fold before the folds inside it; none on the Hub. */
  folds: MapFold[]
  /** Every emote in this view, most used first. */
  ranked: Array<{ a: HubEmoteAgg; v: number }>
  /** Emotes in this view. */
  count: number
  total: number
  /** What the shares are of when it differs from total: every use in the window, when one provider is shown alone. */
  shareTotal?: number
  /** Its rows of keys, for the next poll's sticky layout (M1). */
  memo: MapMemo
}

/** A layout's rows: the fields' rows of field names, and each field's (and fold's) rows of emote ids. */
export interface MapMemo {
  fields: string[][] | null
  tiles: Partial<Record<string, string[][]>>
}

/**
 * P3: the Emotes page draws about one tile at rest per this many square px of map, so a 390 px phone (a 358 × 322
 * map) draws about 82 instead of every emote (about 610). Set by the phone benchmark (390 px, 2×, CPU 4×; 14 Dec):
 * load and zoom cost the same from 500 to 2000 px² and far less than drawing every emote, and every value from 500
 * to 1400 shows the same ~43 tiles big enough for a 12 px picture; 1400 draws the fewest picture-less tiles before
 * that number falls (38 at 2000). Numbers in the live-preview MANIFEST.
 */
export const EMOTE_TILE_AREA = 1400
/** However small the map, it draws at least this many tiles at rest. */
export const EMOTE_TILE_MIN = 40
/** Each provider keeps at least its first few tiles; a fold is only made of 2 or more emotes. */
const FOLD_KEEP = 3

/** P3: how many tiles the Emotes page's map draws at rest, and inside each fold once it opens. */
export function emoteTileLimit(W: number, H: number, area = EMOTE_TILE_AREA): number {
  return Math.max(EMOTE_TILE_MIN, Math.round((W * H) / area))
}

/** A fold's emotes, for its label: "Twitch emotes"; "emotes from other providers". */
export const foldWhat = (field: EmoteField) => (field === 'other' ? 'emotes from other providers' : `${FIELD_NAMES[field]} emotes`)

/**
 * What a "+N more" tile shows at this size on screen: 3 "+372 more" over "11% of counted uses · tap to zoom",
 * wrapped to 2 lines (150 px wide), 3 (96 px) or 4 (72 px, a phone's narrow 7TV frame); 2 "+372 more" and the
 * share alone; 1 "+372"; 0 its frame.
 */
export type FoldFace = 0 | 1 | 2 | 3
export function foldFace(w: number, h: number): FoldFace {
  if ((w >= 150 && h >= 58) || (w >= 96 && h >= 76) || (w >= 72 && h >= 92)) return 3
  if (w >= 72 && h >= 54) return 2
  if (w >= 40 && h >= 24) return 1
  return 0
}

/** A fold opens once the camera rests zoomed in with it this big on screen (its short side, or this share of the view). */
export const FOLD_OPEN_PX = 160
export const FOLD_OPEN_SHARE = 0.25
const NO_FOLDS: ReadonlySet<string> = new Set()

/**
 * The folds whose emotes are drawn at a resting view: zoomed in, a fold on screen opens once it is big enough
 * there, or at the closest zoom, or when it was asked for (tapped, or holding what Find emote found) with the
 * folds it sits in. A fold inside a fold opens only once that one is open; at 1× every fold is shut.
 */
export function foldsOpen(folds: readonly MapFold[], v: MapView, W: number, H: number, asked?: string | null): ReadonlySet<string> {
  if (!folds.length || v.k <= 1 + 1e-3 || W <= 0 || H <= 0) return NO_FOLDS
  const byKey = new Map(folds.map((f) => [f.key, f]))
  const want = new Set<string>()
  for (let k = asked ?? null; k; k = byKey.get(k)?.parent ?? null) want.add(k)
  const atMax = v.k >= EMOTE_ZOOM_MAX - 1e-3
  const out = new Set<string>()
  for (const f of folds) {
    if (f.parent && !out.has(f.parent)) continue
    const s = mapRectOnScreen(f, v, W, H)
    if (s.x >= W || s.y >= H || s.x + s.w <= 0 || s.y + s.h <= 0) continue
    if (want.has(f.key) || atMax || Math.min(s.w, s.h) >= FOLD_OPEN_PX || s.w * s.h >= W * H * FOLD_OPEN_SHARE) out.add(f.key)
  }
  return out.size ? out : NO_FOLDS
}

/** M1's slack: kept rows may be this much less square than a fresh layout before it takes over. */
export const EMOTE_STICKY_SLACK = 1.25

/** r6 D2 field frames: a field's tiles sit this far inside it, so its frame shows around them. */
export const EMOTE_FIELD_INSET = 4

/** The map's height: desktop min(460, max(300, W × 0.5)); phone min(400, max(300, W × 0.9)); taller × 1.8 (≤ 1000). */
export function emoteMapHeight(width: number, phone: boolean, tall: boolean, tallFrom = 0): number {
  const b = phone ? Math.min(400, Math.max(300, width * 0.9)) : Math.min(460, Math.max(300, width * 0.5))
  return Math.round(tall ? Math.min(1000, Math.max(b, tallFrom) * 1.8) : b)
}

/** Its uses in a window: the whole answer, or its counts from the window's start on. */
export function emoteMapValue(a: HubEmoteAgg, win: HubEmoteWindow, data: Pick<HubEmoteMapData, 't0' | 't1'>): number {
  if (win === 'all') return a.c24
  const from = emoteWindowFrom(data, win)
  let v = 0
  if (isEmoteRange(win)) {
    for (const x of a.series) if (inWindow(x.t, from, win.to)) v += x.c
    return v
  }
  for (const x of a.series) if (x.t >= from) v += x.c
  return v
}

/** Its numbers in a window for the hover card: uses, its busiest interval (the first if tied) and its top-10 intervals. */
export function emoteInWindow(data: HubEmoteMapData, a: HubEmoteAgg, win: HubEmoteWindow): { v: number; peak: number; peakT: number; n: number; intervals: number } {
  if (win === 'all') return { v: a.c24, peak: a.peak, peakT: a.peakT, n: a.n, intervals: data.intervals }
  const from = emoteWindowFrom(data, win)
  const to = isEmoteRange(win) ? win.to : Infinity
  const out = { v: 0, peak: 0, peakT: 0, n: 0, intervals: data.times.filter((t) => inWindow(t, from, to)).length }
  for (const x of a.series) {
    if (!inWindow(x.t, from, to)) continue
    out.v += x.c
    out.n += 1
    if (x.c > out.peak) {
      out.peak = x.c
      out.peakT = x.t
    }
  }
  return out
}

/**
 * The map's layout. Pass the last layout's memo to keep its rows (M1 sticky
 * rows, for a poll); without one it is a fresh squarify. Fields come out most
 * used first and tiles by field, then rank, however the rows fell.
 * The Emotes page's cut: split lays out four provider fields in their fixed
 * order (Twitch, 7TV, BTTV, FFZ, then Other); only keeps one provider's emotes,
 * sized among themselves, while every share stays a share of all emote uses
 * in the window (shareTotal).
 * P3 (the cut only, unless it says fold: false): about emoteTileLimit tiles are drawn at rest, the most
 * used, and each field keeps at least its first 3; the rest of a field folds
 * into one "+N more" tile (a MapFold) as big as their uses together. Its
 * emotes are laid out inside it, again at most that many with the rest folded
 * further, and keep their tiles in `tiles` with `in` set; ranked and count
 * still hold every emote.
 */
export function emoteMapLayout(
  data: HubEmoteMapData, win: HubEmoteWindow, W: number, H: number, memo?: MapMemo | null, slack = EMOTE_STICKY_SLACK,
  cut?: EmoteMapCut | null, tileArea = EMOTE_TILE_AREA,
): MapLayout {
  const split = Boolean(cut?.split || cut?.only)
  const fieldFor = split ? splitFieldOf : fieldOf
  const every = data.emotes
    .map((a) => ({ a, v: emoteMapValue(a, win, data) }))
    .filter((x) => x.v > 0)
    .sort((x, y) => y.v - x.v || x.a.id.localeCompare(y.a.id))
  const only = cut?.only ?? null
  const ranked = only ? every.filter((x) => fieldFor(x.a.prov) === only) : every
  const total = ranked.reduce((s, x) => s + x.v, 0)
  const of = only ? every.reduce((s, x) => s + x.v, 0) : total
  const out: MapLayout = { fields: [], tiles: [], folds: [], ranked, count: ranked.length, total, memo: { fields: null, tiles: {} } }
  if (only) out.shareTotal = of
  if (!ranked.length || W <= 0 || H <= 0 || total <= 0) return out
  const rank = new Map(ranked.map((x, i) => [x.a.id, i + 1]))
  const groups = (split ? SPLIT_FIELDS : EMOTE_FIELDS).map((field) => {
    const xs = ranked.filter((x) => fieldFor(x.a.prov) === field)
    return { field, xs, v: xs.reduce((s, x) => s + x.v, 0) }
  }).filter((g) => g.v > 0)
  // P3: the most used `limit` are drawn at rest (a prefix of each field, since both are most used first)
  const limit = split && cut?.fold !== false ? emoteTileLimit(W, H, tileArea) : Infinity
  const top = new Set(ranked.slice(0, Number.isFinite(limit) ? limit : ranked.length).map((x) => x.a.id))
  type Item = { key: string; area: number; x2: { a: HubEmoteAgg; v: number } | null; tail: Array<{ a: HubEmoteAgg; v: number }> | null; tv: number }
  /** Lays a field's (or a fold's) emotes into rect, folding its tail when it has more than it may draw. */
  const lay = (field: EmoteField, xs: Array<{ a: HubEmoteAgg; v: number }>, rect: Rect, memoKey: string, parent: MapFold | null) => {
    const v = xs.reduce((s, x) => s + x.v, 0)
    if (!(v > 0) || rect.w <= 0 || rect.h <= 0) return
    let keep = xs.length
    if (Number.isFinite(limit)) {
      keep = parent ? limit : Math.max(FOLD_KEEP, xs.filter((x) => top.has(x.a.id)).length)
      if (xs.length - keep < 2) keep = xs.length
    }
    const scale = (rect.w * rect.h) / v
    const items: Item[] = xs.slice(0, keep).map((x2) => ({ key: x2.a.id, area: x2.v * scale, x2, tail: null, tv: x2.v }))
    const depth = (parent?.depth ?? 0) + 1
    const foldKey = `${field}/${depth}`
    if (keep < xs.length) {
      const tail = xs.slice(keep)
      const tv = tail.reduce((s, x) => s + x.v, 0)
      // last, as the ★ board draws it: the rest of the field after the tiles drawn, so it takes what the rows leave
      items.push({ key: `fold:${foldKey}`, area: tv * scale, x2: null, tail, tv })
    }
    // Z1 (10-22): every tile drawn here gets its place, however small; zooming in makes room for it
    const rows = stickyRows(items, rect, memo?.tiles[memoKey], slack)
    out.memo.tiles[memoKey] = rows.rows.map((row) => row.map((it) => it.key))
    for (const t of layRows(rows.rows, rect)) {
      const it = t.it
      if (it.x2) {
        out.tiles.push({
          field, a: it.x2.a, v: it.x2.v, rank: rank.get(it.x2.a.id) ?? 0, share: emoteSharePct((it.x2.v / of) * 100),
          // 2 px seams: each tile gives up 1 px on every side
          ...tileFace(t.w - 2, t.h - 2, split, W < NAME_FIT_MAP_WIDTH ? it.x2.a.e.name.length : 0),
          x: t.x, y: t.y, w: t.w, h: t.h,
          ...(parent ? { in: parent.key } : {}),
        })
        continue
      }
      const fold: MapFold = { key: foldKey, field, parent: parent?.key ?? null, depth, n: it.tail!.length, v: it.tv, share: emoteSharePct((it.tv / of) * 100), x: t.x, y: t.y, w: t.w, h: t.h }
      out.folds.push(fold)
      // its emotes sit 3 px in, so its dashed frame shows around them once it opens
      const inset = t.w > 12 && t.h > 12 ? 3 : 0
      lay(field, it.tail!, { x: t.x + inset, y: t.y + inset, w: t.w - 2 * inset, h: t.h - 2 * inset }, foldKey, fold)
    }
  }
  // the split keeps its fixed order, so a provider stays where it was from one window to the next
  if (!split) groups.sort((p, q) => q.v - p.v)
  const order = new Map(groups.map((g, i) => [g.field, i]))
  const scale = (W * H) / total
  const rect = { x: 0, y: 0, w: W, h: H }
  const fieldRows = stickyRows(groups.map((g) => ({ key: g.field as string, area: g.v * scale, g })), rect, memo?.fields, slack)
  out.memo.fields = fieldRows.rows.map((row) => row.map((it) => it.key))
  for (const p of layRows(fieldRows.rows, rect)) {
    const { field, xs, v } = p.it.g
    out.fields.push({ field, name: emoteFieldName(field, split), v, share: emoteSharePct((v / of) * 100), x: p.x, y: p.y, w: p.w, h: p.h })
    // the field's frame takes its outer 4 px (none on a sliver); its tiles share what is inside
    const inset = p.w > 12 && p.h > 12 ? EMOTE_FIELD_INSET : 0
    const inner = { x: p.x + inset, y: p.y + inset, w: p.w - 2 * inset, h: p.h - 2 * inset }
    if (inner.w <= 0 || inner.h <= 0) continue
    lay(field, xs, inner, field, null)
  }
  out.fields.sort((p, q) => order.get(p.field)! - order.get(q.field)!)
  out.tiles.sort((p, q) => order.get(p.field)! - order.get(q.field)! || p.rank - q.rank)
  out.folds.sort((p, q) => order.get(p.field)! - order.get(q.field)! || p.depth - q.depth)
  return out
}

/**
 * How far a new layout moves the tiles both layouts have: their mean centre
 * move, and the share whose centre moves over 24 px. M1 glides a small move
 * and fades a reshuffle (over 0.45), since 200 tiles crossing read as noise.
 */
export function emoteMapDrift(prev: readonly MapTile[], next: readonly MapTile[]): { n: number; mean: number; jump: number } {
  const was = new Map(prev.map((t) => [t.a.id, t]))
  let n = 0
  let sum = 0
  let jumps = 0
  for (const t of next) {
    const p = was.get(t.a.id)
    if (!p) continue
    const d = Math.hypot(t.x + t.w / 2 - (p.x + p.w / 2), t.y + t.h / 2 - (p.y + p.h / 2))
    n += 1
    sum += d
    if (d > 24) jumps += 1
  }
  return { n, mean: n ? sum / n : 0, jump: n ? jumps / n : 0 }
}

/** M1: a reshuffle past this share of jumping tiles fades the map instead of gliding it. */
export const EMOTE_FADE_JUMP = 0.45

/* ---------- M1 motion (10-31 board): how the map gets from one layout to the next ---------- */

export type MapMove = 'first' | 'glide' | 'fade' | 'still' | 'reflow'
export interface MapLayer { gen: number; layout: MapLayout; out?: boolean }
export interface MapShown {
  data: HubEmoteMapData
  win: HubEmoteWindow
  /** The Emotes page's cut (emoteCutKey); none on the Hub. */
  cut?: string
  W: number
  H: number
  /** The live layer last; a fade keeps the layer it replaces before it until that has faded out. */
  layers: MapLayer[]
  /** Tiles a glide drops: they fade out where they were. */
  gone: MapTile[]
  /** Frames a re-flow drops: they fade out where they were. */
  goneFields?: MapField[]
  move: MapMove
  /** The layout a glide starts from. */
  from: MapLayout | null
  gen: number
  /** One per move, for the effect that runs it. */
  tid: number
}

/**
 * The map's next layout and how it gets there. A poll keeps the rows (sticky)
 * and glides, unless most tiles would still move over 24 px: then it fades to
 * a fresh layout, as another window does. A new size lays out afresh, as the
 * map did before M1 (the rows suit its shape, and the first answer often lands
 * before its height settles). That is still (dragging a window lays the map out
 * every frame), unless asked to glide (Taller map). Reduced motion is always
 * still; the first layout with tiles fades in.
 * The Emotes page (reflow): another window, range or provider re-flows the
 * same layer instead of fading, so the tiles both layouts have can glide to
 * their new place; the named tiles that leave (at most EMOTE_REFLOW_GONE) and
 * the frames that leave fade where they were, smaller ones just go. Under
 * reduced motion that is a fade instead of a glide, which the site's
 * reduced-motion rule (theme.ts) plays instantly.
 */
export function emoteMapNext(
  prev: MapShown | null, data: HubEmoteMapData, win: HubEmoteWindow, W: number, H: number,
  opts: { reduce?: boolean; glideResize?: boolean; reflow?: boolean; cut?: EmoteMapCut | null } = {},
): MapShown {
  const tid = (prev?.tid ?? 0) + 1
  const cut = opts.cut ?? null
  const ck = emoteCutKey(cut)
  const shown = (s: MapShown): MapShown => (ck ? { ...s, cut: ck } : s)
  const live = prev?.layers[prev.layers.length - 1]
  if (!prev || !live?.layout.tiles.length) {
    const gen = (prev?.gen ?? 0) + 1
    return shown({ data, win, W, H, layers: [{ gen, layout: emoteMapLayout(data, win, W, H, null, undefined, cut) }], gone: [], move: 'first', from: null, gen, tid })
  }
  let layout: MapLayout
  let move: MapMove
  if (!sameEmoteWindow(prev.win, win) || (prev.cut ?? '') !== ck) {
    layout = emoteMapLayout(data, win, W, H, null, undefined, cut)
    move = opts.reflow ? 'reflow' : 'fade'
  } else if (prev.W !== W || prev.H !== H) {
    layout = emoteMapLayout(data, win, W, H, null, undefined, cut)
    move = opts.glideResize ? 'glide' : 'still'
  } else {
    layout = emoteMapLayout(data, win, W, H, live.layout.memo, undefined, cut)
    if (emoteMapDrift(live.layout.tiles, layout.tiles).jump > EMOTE_FADE_JUMP) {
      layout = emoteMapLayout(data, win, W, H, null, undefined, cut)
      move = opts.reflow ? 'reflow' : 'fade'
    } else move = 'glide'
  }
  if (!layout.tiles.length) move = 'still'
  else if (opts.reduce) move = move === 'reflow' ? 'fade' : 'still'
  const fading = prev.layers.filter((l) => l.out)
  if (move === 'fade') {
    const gen = prev.gen + 1
    return shown({ data, win, W, H, layers: [...fading, { ...live, out: true }, { gen, layout }], gone: [], move, from: null, gen, tid })
  }
  const ids = new Set(layout.tiles.map((t) => t.a.id))
  const left = move === 'glide' || move === 'reflow' ? live.layout.tiles.filter((t) => !ids.has(t.a.id)) : []
  const next: MapShown = {
    data, win, W, H,
    layers: [...fading, { gen: live.gen, layout }],
    // a re-flow lets only the named tiles fade out: hundreds of dots fading would cost more than they say
    gone: move === 'reflow' ? left.filter((t) => t.name).sort((p, q) => q.w * q.h - p.w * p.h).slice(0, EMOTE_REFLOW_GONE) : left,
    move,
    from: move === 'glide' || move === 'reflow' ? live.layout : null,
    gen: prev.gen,
    tid,
  }
  if (move === 'reflow') {
    const fields = new Set(layout.fields.map((f) => f.field))
    next.goneFields = live.layout.fields.filter((f) => !fields.has(f.field))
  }
  return shown(next)
}

/** A re-flow fades out at most this many leaving named tiles. */
export const EMOTE_REFLOW_GONE = 60

/**
 * M1's glide: a damped spring's progress (ω 13/s, ζ 0.8, about 1.5% over)
 * at n + 1 even steps through ms, ending on 1, for a CSS linear() easing.
 */
export function springCurve(omega = 13, zeta = 0.8, ms = 460, n = 30): number[] {
  const wd = omega * Math.sqrt(1 - zeta * zeta)
  const out: number[] = []
  for (let i = 0; i <= n; i += 1) {
    const t = ((i / n) * ms) / 1000
    out.push(1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t)))
  }
  out[n] = 1
  return out
}

/* ---------- Z1 zoom (10-22 board): the wheel, a drag, a pinch and fly-to over the map ---------- */

export const EMOTE_ZOOM_MAX = 8
/** Scale k, then a shift in px: a point at x in the map shows at x × k + tx. */
export interface MapView { k: number; tx: number; ty: number }
export const MAP_VIEW_1X: MapView = { k: 1, tx: 0, ty: 0 }

/** Within 1×–8×, and the map always covers the whole view. */
export function clampMapView(v: MapView, W: number, H: number): MapView {
  const k = Math.max(1, Math.min(EMOTE_ZOOM_MAX, v.k))
  return { k, tx: Math.min(0, Math.max(W - W * k, v.tx)), ty: Math.min(0, Math.max(H - H * k, v.ty)) }
}

/** Zoom to k about a point of the view, which stays where it is. */
export function zoomMapAt(v: MapView, px: number, py: number, k: number, W: number, H: number): MapView {
  const k2 = Math.max(1, Math.min(EMOTE_ZOOM_MAX, k))
  return clampMapView({ k: k2, tx: px - (px - v.tx) * (k2 / v.k), ty: py - (py - v.ty) * (k2 / v.k) }, W, H)
}

/** Into a field: fitted to the view and at least 2.5×; a field that overflows it starts at its top-left. */
export function fieldMapView(f: Rect, W: number, H: number): MapView {
  const k = Math.min(EMOTE_ZOOM_MAX, Math.max(2.5, Math.min(W / f.w, H / f.h) * 0.98))
  const tx = f.w * k <= W ? -f.x * k + (W - f.w * k) / 2 : -f.x * k
  const ty = f.h * k <= H ? -f.y * k + (H - f.h * k) / 2 : -f.y * k
  return clampMapView({ k, tx, ty }, W, H)
}

/** The same view moved just enough to show the whole rect (centred on it when it is out of sight). */
export function mapViewShowing(v: MapView, r: Rect, W: number, H: number): MapView {
  const s = mapRectOnScreen(r, v, W, H)
  if (s.cl + s.cr + s.ct + s.cb === 0) return v
  return clampMapView({ k: v.k, tx: W / 2 - (r.x + r.w / 2) * v.k, ty: H / 2 - (r.y + r.h / 2) * v.k }, W, H)
}

/**
 * Find emote (3A, 11-02): a tile centred and zoomed until it is about 40% of
 * the view's short side, within 1×–8×. A tile already that big keeps the
 * whole map.
 */
export function tileMapView(t: Rect, W: number, H: number): MapView {
  if (W <= 0 || H <= 0 || t.w <= 0 || t.h <= 0) return MAP_VIEW_1X
  const k = Math.max(1, Math.min(EMOTE_ZOOM_MAX, (Math.min(W, H) * 0.4) / Math.max(t.w, t.h)))
  if (k <= 1 + 1e-3) return MAP_VIEW_1X
  return clampMapView({ k, tx: W / 2 - (t.x + t.w / 2) * k, ty: H / 2 - (t.y + t.h / 2) * k }, W, H)
}

/**
 * Find emote: the best match for typed text among ranked emotes (2+
 * characters): the exact name as typed, then any case, then a name that
 * starts with it, then one holding it; more uses first within each.
 */
export function findMapEmote<T extends { a: HubEmoteAgg; v: number }>(ranked: readonly T[], raw: string): T | null {
  const q = raw.trim()
  if (q.length < 2) return null
  const lower = q.toLowerCase()
  let best: T | null = null
  let bestRank = 4
  for (const x of ranked) {
    const name = x.a.e.name
    const n = name.toLowerCase()
    const rank = name === q ? 0 : n === lower ? 1 : n.startsWith(lower) ? 2 : n.includes(lower) ? 3 : 4
    if (rank < bestRank || (rank === bestRank && rank < 4 && best && x.v > best.v)) {
      best = x
      bestRank = rank
    }
  }
  return bestRank < 4 ? best : null
}

/** A map rect on screen, with how much of it each edge of the view cuts off. */
export function mapRectOnScreen(r: Rect, v: MapView, W: number, H: number): Rect & { cl: number; ct: number; cr: number; cb: number } {
  const x = r.x * v.k + v.tx
  const y = r.y * v.k + v.ty
  const w = r.w * v.k
  const h = r.h * v.k
  return { x, y, w, h, cl: Math.max(0, -x), ct: Math.max(0, -y), cr: Math.max(0, x + w - W), cb: Math.max(0, y + h - H) }
}

/* ---------- A (10-31 board): what tiles show once the camera settles, and which pictures move ---------- */

/** A tile's face at the settled zoom, when that is not its layout face; cut by the view's edge, a pad keeps it in the part on show. */
export interface TileFit { face: TileFace; pad?: string }
export const NO_TILE_FITS: ReadonlyMap<string, TileFit> = new Map()
/** Only tiles this near the view (screen px) re-fit when the camera settles. */
export const TILE_FIT_MARGIN = 48

const fitPx = (n: number) => `${n.toFixed(1)}px`
const sameFace = (p: TileFace, q: TileFace) => p.size === q.size && p.pic === q.pic && p.name === q.name && p.val === q.val

/**
 * The tiles' faces at a settled zoom. Only tiles within 48 px of the view are
 * measured, by a rectangle test over the layout (an observer re-checked every
 * tile on every frame of a glide); the rest keep the face they had. An entry
 * that comes out the same is the same object, so its tile skips a render.
 * At 1× every tile shows its layout face.
 */
export function tileFits(
  tiles: readonly MapTile[], v: MapView, W: number, H: number, prev: ReadonlyMap<string, TileFit> = NO_TILE_FITS, grow = false,
): ReadonlyMap<string, TileFit> {
  if (v.k <= 1 + 1e-3 || W <= 0 || H <= 0) return NO_TILE_FITS
  const out = new Map(prev)
  const m = TILE_FIT_MARGIN / v.k
  const x0 = -v.tx / v.k - m
  const y0 = -v.ty / v.k - m
  const x1 = (W - v.tx) / v.k + m
  const y1 = (H - v.ty) / v.k + m
  for (const t of tiles) {
    if (t.x + t.w <= x0 || t.x >= x1 || t.y + t.h <= y0 || t.y >= y1) continue
    const s = mapRectOnScreen(t, v, W, H)
    const shown = s.x < W && s.y < H && s.x + s.w > 0 && s.y + s.h > 0
    const chars = W < NAME_FIT_MAP_WIDTH ? t.a.e?.name.length ?? 0 : 0
    // one bigger than the view keeps its picture and name in the part on show
    const face = shown ? tileFace(Math.max(0, s.w - 2 - s.cl - s.cr), Math.max(0, s.h - 2 - s.ct - s.cb), grow, chars) : tileFace(s.w - 2, s.h - 2, grow, chars)
    const cut = shown && s.cl + s.ct + s.cr + s.cb > 0 && face.size !== 's' && face.size !== 'xs'
    const pad = cut ? `${fitPx(8 + s.ct)} ${fitPx(8 + s.cr)} ${fitPx(8 + s.cb)} ${fitPx(8 + s.cl)}` : undefined
    const was = out.get(t.a.id)
    if (!was || was.pad !== pad || !sameFace(was.face, face)) out.set(t.a.id, pad ? { face, pad } : { face })
  }
  return out
}

/** A (10-31 board): how many map pictures move at once; the rest show a still. */
export const EMOTE_PLAYING = 8

/** The pictures that move: the most used tiles on screen whose picture is 28 px or more. */
export function playingTiles(
  tiles: readonly MapTile[], v: MapView, W: number, H: number, fits: ReadonlyMap<string, TileFit> = NO_TILE_FITS, n = EMOTE_PLAYING,
): Set<string> {
  const x0 = -v.tx / v.k
  const y0 = -v.ty / v.k
  const x1 = (W - v.tx) / v.k
  const y1 = (H - v.ty) / v.k
  const pool = tiles.filter((t) => t.x + t.w > x0 && t.x < x1 && t.y + t.h > y0 && t.y < y1 && (fits.get(t.a.id)?.face.pic ?? t.pic) >= 28)
  pool.sort((p, q) => p.rank - q.rank)
  return new Set(pool.slice(0, n).map((t) => t.a.id))
}

/* ---------- K1 pace heat (10-22 board): a tile's fill is its last hour against its own pace ---------- */

/** Under this many uses in the window, a pace is noise and the tile stays neutral. */
export const PACE_HEAT_MIN_USES = 30

export interface PaceHeat {
  dir: 'up' | 'dn'
  /** Percent of the rising or cooling colour in the tile's fill, 18–58. */
  mix: number
}

/**
 * |log2 pace| past a dead zone of 0.26 (within about ±20% stays neutral), full
 * at 1.46 (2.75 times or a third). No top 10 this hour stays neutral like its
 * "–" chip; a new emote is taking off.
 */
export function paceHeat(a: Pick<HubEmoteAgg, 'c24' | 'c1h' | 'pace'>): PaceHeat | null {
  if (a.c24 < PACE_HEAT_MIN_USES || !a.c1h || !(a.pace > 0)) return null
  const l = Math.log2(a.pace)
  const over = Math.abs(l) - 0.26
  if (over < 0) return null
  return { dir: l > 0 ? 'up' : 'dn', mix: Math.round(18 + Math.min(1, over / 1.2) * 40) }
}

/**
 * "120 emotes · sized by uses · last 24 h"; one provider alone says its shares
 * are still of every emote use ("12 BTTV emotes · shares of all emote uses ·
 * last 24 h"), on the same line so nothing above the map moves when it is
 * picked. A chip under a day gives its clock
 * span, since its cut lands on interval edges (the 24h chip of a 7-day answer,
 * 23.8 h on 42-minute intervals, still reads "last 24 h"). While the backend
 * serves its live-pool fallback the line says the longer history is behind
 * instead, then the span.
 */
/**
 * The map's meta line. The Emotes page: "610 emotes reached a top 10 · bigger means more uses · last 24 h", since the
 * count is of emotes that made a list, not of every emote chat used. The Hub keeps its shorter line, with counted
 * uses (P1).
 */
export function emoteMapMeta(data: HubEmoteMapData, layout: MapLayout, win: HubEmoteWindow, behind?: string | null, provider?: string | null, split = false): string {
  const span = isEmoteRange(win)
    ? win.label
    : win !== 'all' && win < 1440
      ? hubClockRange(data.t1 - emoteWindowMinutes(data, win) * 60_000, data.t1)
      : emoteWindowWords(data, win)
  const one = layout.count === 1
  const what = `${provider ? `${provider} ` : ''}${one ? 'emote' : 'emotes'}${split ? ' reached a top 10' : ''}`
  return behind ? `${behind} · ${span}` : `${formatHubInt(layout.count)} ${what} · ${split ? 'bigger means more uses' : 'sized by counted uses'} · ${span}`
}

export function emoteMapTip(data: HubEmoteMapData, split = false): string {
  return `The hub sends each ${data.bucketMinutes}-minute interval’s top 10 emotes with their counts (${data.intervals} intervals here). The map adds them up: ${formatHubInt(data.emotes.length)} different emotes made a top 10 in the last ${data.windowLabel}. `
    + 'Uses outside an emote’s top-10 intervals are not sent, so smaller emotes count low'
    + (data.cover != null ? `; the lists hold about ${Math.round(data.cover)}% of all emote uses` : '') + '. '
    + (split
      ? 'The frames are the providers, each named: Twitch, 7TV, BTTV (a double line) and FFZ (dashed). '
        + (data.paceOk ? `Color Pace tints a tile by its last hour (the last ${data.lastHourIntervals} intervals) against its own ${data.windowLabel} pace: orange is taking off, blue is cooling, plain is about its pace or under ${PACE_HEAT_MIN_USES} uses. ` : '')
        + 'Size is counted uses; a share is of all counted uses in the window, also when one provider is shown alone. '
      : (data.paceOk
        ? `A tile’s color is its last hour (the last ${data.lastHourIntervals} intervals) against its own ${data.windowLabel} pace, counted the same way: orange is taking off, blue is cooling, plain is about its pace or under ${PACE_HEAT_MIN_USES} uses. In the list, ↗ and ↘ give the same. The frames are the providers (BTTV and FFZ share one). `
        : 'The three colors are the providers (BTTV and FFZ share one). ')
        + 'Size is counted uses; the share is of all counted uses on the map. ')
    + (split
      ? 'Each provider’s smallest emotes share one “+N more” tile as big as their uses together: open it, or use Find emote, to reach them. Zoom with + and − or scroll over the map, drag to move, double-click to zoom in or out. '
      : 'Every emote is on it: scroll or pinch over the map to zoom in, drag to move, double-click to zoom in or out. ')
    + 'The window chips add up only the last intervals of the same lists. '
    + 'Click an emote to see its uses per interval, the busiest one marked, and the streams in that interval that had it in their top 3.'
}

/* ---------- C1 (10-30 board): a selected emote's spike, and who drove it ---------- */

export interface EmoteSpike {
  /**
   * One bar per interval of the window, oldest first: its count, null where it
   * made no top 10, undefined where the hub sent no list at all (an outage, not
   * a quiet emote).
   */
  bars: Array<number | null | undefined>
  /** The busiest bar (-1: none; the first if tied), its interval's start and its count. */
  peak: number
  peakT: number
  peakCount: number
}

function firstRangeSlot(data: HubEmoteMapData, from: number, slot: number) {
  return data.t0 + Math.ceil((from - data.t0) / slot) * slot
}

export function emoteSpike(data: HubEmoteMapData, a: HubEmoteAgg, win: HubEmoteWindow): EmoteSpike {
  const slot = data.bucketMinutes * 60_000
  const range = isEmoteRange(win)
  const from = emoteWindowFrom(data, win)
  const to = range ? win.to : Infinity
  const aligned = firstRangeSlot(data, from, slot)
  const n = range ? Math.max(0, Math.ceil((to - aligned) / slot))
    : Math.max(1, Math.round(emoteWindowMinutes(data, win) / data.bucketMinutes))
  const start = range ? aligned : data.t1 - n * slot
  const at = (t: number) => Math.min(n - 1, Math.max(0, Math.floor((t - start) / slot)))
  const bars: Array<number | null | undefined> = Array.from({ length: n }, () => undefined)
  for (const t of data.times) if (inWindow(t, from, to)) bars[at(t)] = null
  const starts: number[] = []
  for (const x of a.series) {
    if (!inWindow(x.t, from, to)) continue
    const i = at(x.t)
    bars[i] = (bars[i] ?? 0) + x.c
    starts[i] = x.t
  }
  let peak = -1
  for (let i = 0; i < n; i += 1) if (bars[i] != null && (peak < 0 || bars[i]! > bars[peak]!)) peak = i
  return { bars, peak, peakT: peak >= 0 ? starts[peak]! : 0, peakCount: peak >= 0 ? bars[peak]! : 0 }
}

/** A lock whose counted intervals all sit within an hour of each other (1A, hub keepers board 27 Nov). */
export interface EmoteBurst {
  /** How many intervals counted it. */
  counted: number
  /** It counted in one interval only. */
  only: boolean
}

/**
 * 1A: an emote whose top-10 intervals all sit within an hour reads as one
 * burst, so the lock draws it zoomed to its busiest interval instead of as one
 * bar in the window's ~240. null otherwise, and in a window of fewer than 30
 * intervals, whose bars already read.
 */
export function emoteBurst(spike: EmoteSpike, bucketMinutes: number): EmoteBurst | null {
  if (spike.peak < 0 || spike.bars.length < 30) return null
  let first = -1
  let last = -1
  let counted = 0
  spike.bars.forEach((c, i) => {
    if (typeof c !== 'number' || !(c > 0)) return
    if (first < 0) first = i
    last = i
    counted += 1
  })
  if (!counted || (last - first) * Math.max(1, bucketMinutes) >= 60) return null
  return { counted, only: counted === 1 }
}

export interface BurstLabel {
  /** The pin's label: its rate and stream, its rate alone, or none (its avatar still shows, and Who drove it lists it). */
  show: 'full' | 'rate' | 'none'
  /** Which way the label runs from its pin: left-aligned near the left edge, right-aligned near the right, else centred. */
  side: 'l' | 'c' | 'r'
}

/** The longest stream name a burst pin's label spells out; a longer one ends in an ellipsis. */
export const BURST_NAME_CHARS = 14

/**
 * 1A: which burst-card pins keep a label, so no two labels overlap and none
 * runs off the card. The busiest stream labels first; a pin whose label would
 * collide drops the name, then the label. Widths are estimated from the 12 px
 * label type; names show only on a card 420 px or wider, as on the board.
 */
export function burstPinLabels(
  pins: readonly { x: number; rate: string; name: string; uses: number }[],
  width: number,
): BurstLabel[] {
  const out: BurstLabel[] = pins.map(() => ({ show: 'none', side: 'c' }))
  if (!(width > 0)) return out
  const taken: Array<[number, number]> = []
  const order = pins.map((_, i) => i).sort((a, b) => pins[b]!.uses - pins[a]!.uses || a - b)
  for (const i of order) {
    const p = pins[i]!
    const px = Math.min(1, Math.max(0, p.x)) * width
    const rateW = p.rate.length * 7.2
    const tries: Array<['full' | 'rate', number]> = []
    if (width >= 420 && p.name) tries.push(['full', rateW + 4 + Math.min(p.name.length, BURST_NAME_CHARS) * 6.8])
    tries.push(['rate', rateW])
    for (const [show, w] of tries) {
      const side = px - w / 2 < 0 ? 'l' : px + w / 2 > width ? 'r' : 'c'
      const left = side === 'l' ? px - 10 : side === 'r' ? px + 10 - w : px - w / 2
      if (left < 0 || left + w > width) continue
      if (taken.some(([l, r]) => left < r + 8 && left + w > l - 8)) continue
      taken.push([left, left + w])
      out[i] = { show, side }
      break
    }
  }
  return out
}

const DAY: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }

/** "Oct 12", "Oct 12–13", "Sep 30–Oct 2": the days from a to b. */
function dayRange(a: number, b: number): string {
  const da = new Date(a)
  const db = new Date(b)
  if (da.toDateString() === db.toDateString()) return da.toLocaleDateString('en-US', DAY)
  const sameMonth = da.getMonth() === db.getMonth() && da.getFullYear() === db.getFullYear()
  return `${da.toLocaleDateString('en-US', DAY)}–${sameMonth ? db.getDate() : db.toLocaleDateString('en-US', DAY)}`
}

/**
 * When an interval was: its clock span in a window of a day or less
 * ("2:00–2:06 PM"), with its day in a longer one ("Oct 24, 7:00–7:42 PM"), and
 * its days when an interval is a day or longer ("Oct 12–13").
 */
export function emoteIntervalLabel(data: Pick<HubEmoteMapData, 't0' | 't1' | 'bucketMinutes'>, win: HubEmoteWindow, t: number): string {
  const end = t + data.bucketMinutes * 60_000
  if (data.bucketMinutes >= 1440) return dayRange(t, end - 1)
  const clock = hubClockRange(t, end)
  return emoteWindowMinutes(data, win) > 1440 + data.bucketMinutes ? `${new Date(t).toLocaleDateString('en-US', DAY)}, ${clock}` : clock
}

/** Uses a minute over an interval: "936", "12", "4.2", "<0.1" (a long interval never reads 0). */
export function emotePerMinute(count: number, bucketMinutes: number): string {
  const r = count / Math.max(1, bucketMinutes)
  if (r >= 9.95) return formatHubInt(Math.round(r))
  if (r >= 0.05) return String(Math.round(r * 10) / 10)
  return r > 0 ? '<0.1' : '0'
}

/* ---------- a selected emote's chart (4A, 11-22) ---------- */

const NICE = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]

/** The chart's top line: the first round rate a minute at or above the busiest bar's ("500", "10", "2.5", "0.15"). */
export function emoteNiceTop(rate: number): number {
  if (!(rate > 0)) return 1
  const k = 10 ** Math.floor(Math.log10(rate))
  const m = NICE.find((x) => x * k >= rate * (1 - 1e-9)) ?? 10
  return Number((m * k).toPrecision(3))
}

/** A rate a minute on the chart's scale: "936", "12", "2.5", "0.15". */
export function emoteRateLabel(rate: number): string {
  return rate >= 9.95 ? formatHubInt(Math.round(rate)) : String(Number(rate.toPrecision(2)))
}

/** "6-minute bars", "1-hour bars", "36.5-hour bars", "1-day bars". */
export function emoteBarWords(bucketMinutes: number): string {
  if (bucketMinutes >= 1440 && bucketMinutes % 1440 === 0) return `${bucketMinutes / 1440}-day bars`
  if (bucketMinutes >= 60) return `${Math.round(bucketMinutes / 6) / 10}-hour bars`
  return `${bucketMinutes}-minute bars`
}

/** "Nov 22, 8:00 AM to 2:00 PM", "Nov 21, 2:00 PM to Nov 22, 2:00 PM"; days alone for day bars. */
export function emoteSpanWords(start: number, end: number, bucketMinutes: number): string {
  const day = (t: number) => new Date(t).toLocaleDateString('en-US', DAY)
  if (bucketMinutes >= 1440) return `${day(start)} to ${day(end - 1)}`
  return day(start) === day(end)
    ? `${day(start)}, ${hubClock(start)} to ${hubClock(end)}`
    : `${day(start)}, ${hubClock(start)} to ${day(end)}, ${hubClock(end)}`
}

const TICK_STEPS = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080]

/**
 * The marks under the chart: round local times (a day's start for day marks), at most five, none past 86% of the
 * width where the end label sits; `x` is the share of the width.
 */
export function emoteAxisTicks(start: number, end: number): Array<{ x: number; label: string }> {
  const span = (end - start) / 60_000
  if (!(span > 0)) return []
  const step = TICK_STEPS.find((s) => span / s <= 5) ?? Math.ceil(span / 5 / 1440) * 1440
  const ms = step * 60_000
  const off = new Date(start).getTimezoneOffset() * 60_000
  const out: Array<{ x: number; label: string }> = []
  for (let t = Math.ceil((start - off) / ms) * ms + off; t < end; t += ms) {
    const x = (t - start) / (end - start)
    if (x > 0.86) break
    out.push({ x, label: step >= 1440 ? new Date(t).toLocaleDateString('en-US', DAY) : hubClock(t) })
  }
  return out
}

export interface EmoteDriver {
  m: HubLivePulseMoment
  /** The stream's uses of this emote in that minute. */
  uses: number
}

/**
 * C1's "Who drove it": of an interval's busiest chats (hub/moments, one row a
 * stream), those with this emote in their top 3, matched by provider and name;
 * most uses first, one row a channel.
 */
export function emoteDrivers(rows: readonly HubLivePulseMoment[], a: Pick<HubEmoteAgg, 'e' | 'prov'>, limit = 5): EmoteDriver[] {
  const best = new Map<string, EmoteDriver>()
  for (const m of rows) {
    if (!m?.login) continue
    const hit = (m.topEmotes ?? []).slice(0, 3).find((e) => e?.name && isSameEmote(e, a))
    const uses = hit && Number.isFinite(hit.count) ? hit.count : 0
    if (uses <= 0) continue
    const key = m.login.toLowerCase()
    const was = best.get(key)
    if (!was || uses > was.uses) best.set(key, { m, uses })
  }
  return [...best.values()].sort((p, q) => q.uses - p.uses || (q.m.at ?? 0) - (p.m.at ?? 0)).slice(0, limit)
}

/* ---------- where chat spammed an emote: the hub's live moments it led ---------- */

export interface EmoteMomentRowSource {
  series: 'chat' | 'emotes'
  topEmote: Pick<HubBucketEmote, 'name' | 'provider'> | null
  cmp: { x: number } | { why: string }
  at: number | null
}

/** The same emote: provider and name (the name alone merged 7TV and BTTV Clap). */
export function isSameEmote(e: Pick<HubBucketEmote, 'name' | 'provider'>, a: Pick<HubEmoteAgg, 'e' | 'prov'>): boolean {
  return e.name === a.e.name && (!e.provider || providerKey(e.provider) === providerKey(a.prov))
}

/** Emote spikes whose named top emote is this one, biggest × first, then newest. */
export function emoteMomentRows<T extends EmoteMomentRowSource>(rows: readonly T[], a: Pick<HubEmoteAgg, 'e' | 'prov'>, limit = 10): T[] {
  const x = (r: T) => ('x' in r.cmp ? r.cmp.x : -1)
  return rows
    .filter((r) => r.series === 'emotes' && r.topEmote && isSameEmote(r.topEmote, a))
    .slice()
    .sort((p, q) => x(q) - x(p) || (q.at ?? 0) - (p.at ?? 0))
    .slice(0, limit)
}

/** The tile an arrow key moves to: the nearest centre in that direction (across counts double). */
export function nearestTile<T extends Rect>(tiles: readonly T[], from: T, dx: number, dy: number): T | null {
  const cx = from.x + from.w / 2
  const cy = from.y + from.h / 2
  let best = Infinity
  let next: T | null = null
  for (const t of tiles) {
    if (t === from) continue
    const ex = t.x + t.w / 2 - cx
    const ey = t.y + t.h / 2 - cy
    const along = ex * dx + ey * dy
    const across = Math.abs(ex * dy + ey * dx)
    if (along <= 1) continue
    const score = along + across * 2
    if (score < best) {
      best = score
      next = t
    }
  }
  return next
}

/* ---------- the hero's conveyor (R5-15 at Soft; mockup hub-hero.js) ---------- */

export interface ConveyorEmote {
  url: string
  w: number
  name: string
  /** The emote map's id for it (provider, picture, name), so the hero's card reads the map's own share. */
  id: string
  provider: string
}

/**
 * The 120 emotes chat used most over the closed intervals (summed from each
 * interval's top 10), each weighted uses^0.6 so an emote used more turns up
 * more often. Only emotes with a picture. The belt shows no numbers; the card
 * of the emote under the pointer does (conveyorCardWords).
 */
export function conveyorEmotes(points: readonly HubActivityPoint[], limit = 120): ConveyorEmote[] {
  const m = new Map<string, { url: string; n: number; name: string; id: string; provider: string }>()
  for (const p of points) {
    if (!p || p.bucketComplete === false || !Array.isArray(p.topEmotes)) continue
    for (const e of p.topEmotes) {
      if (!e?.imageUrl || !e.name || !Number.isFinite(e.count) || e.count <= 0) continue
      const k = `${e.name}|${e.imageUrl}`
      const o = m.get(k)
      if (o) o.n += e.count
      else m.set(k, { url: e.imageUrl, n: e.count, name: e.name, id: emoteMapId(e), provider: canonProvider(e.provider) || 'other' })
    }
  }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, limit)
    .map((e) => ({ url: e.url, w: e.n ** 0.6, name: e.name, id: e.id, provider: e.provider }))
}

/** One key per emote picture, whatever size or still its URL asks for, so a moment's emote finds its copies on the belt. */
export function conveyorPicKey(url: string): string {
  const m = /^https?:\/\/(static-cdn\.jtvnw\.net\/emoticons\/v2|cdn\.7tv\.app\/emote|cdn\.betterttv\.net\/emote|cdn\.frankerfacez\.com\/emote)\/([^/]+)\//.exec(url)
  return m ? `${m[1]}|${m[2]}` : url
}

export interface ConveyorSpike {
  name: string
  /** The channel's display name. */
  channel: string
  /** The emote's count in the spike's minute, as its row on the Hub gives it. */
  uses: number
  at: number
}

/** How long a spike colours the belt: Busiest now's "now". */
export const CONVEYOR_SPIKE_MS = 5 * 60_000
/** The row label an emote spike gets on the Hub, from the same wording table. */
const EMOTE_SPIKE = momentReasonLabel('emote_spike', undefined)

/**
 * The hero's colour (C3 in the round 4 board's Mix, 11-22): the emotes of an
 * emote spike that is still on, its minute within 5 minutes of now on a
 * channel live in the same answer. Each spike lends its top 3 emotes, the ones
 * its row on the Hub shows. Keyed by picture (two emotes can share a name);
 * the newest spike wins. Empty when nothing is spiking, and the belt is
 * then exactly as before.
 */
export function conveyorSpikes(
  moments: readonly HubLivePulseMoment[] | undefined, live: readonly { login: string }[], nowMs: number,
): ReadonlyMap<string, ConveyorSpike> {
  const out = new Map<string, ConveyorSpike>()
  if (!moments?.length || !Number.isFinite(nowMs)) return out
  const on = new Set(live.map((c) => c.login.toLowerCase()))
  for (const row of momentRowsV5(moments)) {
    const at = row.at
    if (row.label !== EMOTE_SPIKE || at == null || nowMs - at > CONVEYOR_SPIKE_MS || at - nowMs > 60_000) continue
    if (!on.has(row.login.toLowerCase())) continue
    const top = (row.moment.topEmotes ?? [])
      .filter((e) => e?.imageUrl && e.name && Number.isFinite(e.count) && e.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
    for (const e of top) {
      const url = sanitizeEmoteImageUrl(e.imageUrl)
      const key = url ? conveyorPicKey(url) : ''
      if (key && !out.has(key)) out.set(key, { name: e.name, channel: row.displayName, uses: e.count, at })
    }
  }
  return out
}

export interface ConveyorShares {
  /** Each emote's share of every use the emote map counts, by the map's id: "21%". */
  byId: ReadonlyMap<string, string>
  /** The map's window: "24 h", or the span the hub served. */
  window: string
}

/** The emote map's own share for each emote (its "of the map" over the whole window), for the hero's card. */
export function conveyorShares(data: HubEmoteMapData | null): ConveyorShares | null {
  if (!data) return null
  let total = 0
  for (const a of data.emotes) total += a.c24
  if (total <= 0) return null
  return { byId: new Map(data.emotes.map((a) => [a.id, emoteSharePct((a.c24 / total) * 100)])), window: data.windowLabel }
}

export interface ConveyorWord { text: string; kind?: 'name' | 'fig' }
/** The separator between the card's parts, always a word of its own. */
export const CONVEYOR_SEP = ' · '

/**
 * The card over the emote under the pointer: its live spike ("DinoDance ·
 * spiking in ohnePixel’s chat now · 115 uses in the spike"), else its share
 * ("LUL · 21% of counted uses, last 24 h · Twitch"), else its name and provider.
 */
export function conveyorCardWords(
  e: Pick<ConveyorEmote, 'name' | 'id' | 'provider'>, spike: ConveyorSpike | undefined, shares: ConveyorShares | null,
): ConveyorWord[] {
  // each " · " is its own word (CONVEYOR_SEP), so the card can keep every "· …" part in one piece when it wraps
  const out: ConveyorWord[] = [{ text: e.name, kind: 'name' }]
  if (spike) {
    out.push({ text: CONVEYOR_SEP }, { text: `spiking in ${spike.channel}’s chat now` }, { text: CONVEYOR_SEP },
      { text: formatHubInt(spike.uses), kind: 'fig' }, { text: spike.uses === 1 ? ' use in the spike' : ' uses in the spike' })
    return out
  }
  const share = shares?.byId.get(e.id)
  if (shares && share) out.push({ text: CONVEYOR_SEP }, { text: share, kind: 'fig' }, { text: ` of counted uses, last ${shares.window}` })
  if (e.provider && e.provider !== 'other') out.push({ text: CONVEYOR_SEP }, { text: providerName(e.provider) })
  return out
}

/** Seeded randoms (an LCG), so the rows land the same way on every load. */
export function conveyorRng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

/* ---------- 1C (emote lock board, 7 Dec): a locked emote's day rows ---------- */

/**
 * What one interval of the window holds for the locked emote. used: in that
 * interval's top 10, so a real count. refill: the same, but the list includes
 * chat refilled from VODs after an outage, so the count is a lower bound. tick:
 * chat was recorded but its count is unknown (under the top 10, or no list at
 * all). quiet: chat was recorded and had no emotes, a real zero. gap: nothing
 * recorded.
 */
export type DayCellKind = 'used' | 'refill' | 'tick' | 'quiet' | 'gap'

export interface DayCellPiece {
  /** Its row, and where it starts and ends across that row, 0 to 1. */
  r: number
  x0: number
  x1: number
}

export interface DayCell {
  t: number
  kind: DayCellKind
  /** Uses in the interval (used and refill only, else 0). */
  count: number
  /** A tick for an interval that sent no emote list at all, rather than one it missed. */
  noList?: boolean
  /** Split where the interval crosses a row's end. */
  pieces: DayCellPiece[]
}

/** One row per: 30 min (an hour or less, from the window's start), hour, 6 hours, day, week or month. */
export type DayRowUnit = 'half' | 'hour' | 'six' | 'day' | 'week' | 'month'

export interface DayRow {
  start: number
  end: number
  label: string
}

export interface DayGrid {
  unit: DayRowUnit
  /** "30 min", "hour", "6 hours", "day", "week", "month". */
  unitWords: string
  rows: DayRow[]
  /** Ticks over the rows: where across a row, and its words. */
  ticks: Array<{ x: number; label: string }>
  start: number
  end: number
  slot: number
  cells: DayCell[]
  /** The busiest counted interval (-1: none; the first if tied). */
  peak: number
  /** The highest count, the top of the colour scale. */
  top: number
  /** Uses counted in the window's intervals. */
  total: number
  /** Minutes of live chat recorded, and of refilled intervals, in whole intervals. */
  recordedMinutes: number
  refilledMinutes: number
  marks: Record<DayCellKind, boolean>
}

const DAY_MS = 86_400_000
const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: 'short' }
const MONTH: Intl.DateTimeFormatOptions = { month: 'short' }
const UNIT_MS: Record<DayRowUnit, number> = { half: 30 * 60_000, hour: HOUR, six: 6 * HOUR, day: DAY_MS, week: 7 * DAY_MS, month: 31 * DAY_MS }
const UNIT_WORDS: Record<DayRowUnit, string> = { half: '30 min', hour: 'hour', six: '6 hours', day: 'day', week: 'week', month: 'month' }

/** The row size for a window of `minutes`: a handful of rows, never hundreds. */
export function dayRowUnit(minutes: number): DayRowUnit {
  if (minutes <= 60) return 'half'
  if (minutes <= 7 * 60) return 'hour'
  if (minutes <= 26 * 60) return 'six'
  if (minutes <= 8.5 * 1440) return 'day'
  if (minutes <= 45 * 1440) return 'week'
  return 'month'
}

type CalendarUnit = Exclude<DayRowUnit, 'half'>

/**
 * How long a row is for placing time across it: its real length, so a daylight
 * saving day of 23 or 25 hours still spans the row; a month on a 31-day scale,
 * so shorter months end short and the day ticks line up, or its real length
 * where that is longer (a 31-day month with the extra hour of a clock change is
 * 745 hours, and its last hour still gets its width).
 */
const rowMs = (unit: DayRowUnit, row: Pick<DayRow, 'start' | 'end'>) => (
  unit === 'half' ? UNIT_MS.half : unit === 'month' ? Math.max(UNIT_MS.month, row.end - row.start) : row.end - row.start
)

/** The local start of the row `t` falls in, and the next row's (calendar rows follow the viewer's clock, daylight saving included). */
function rowStartAt(t: number, unit: CalendarUnit, next = 0): number {
  const d = new Date(t)
  const [y, mo, day, h] = [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]
  if (unit === 'month') return new Date(y, mo + next, 1).getTime()
  if (unit === 'week') return new Date(y, mo, day - ((d.getDay() + 6) % 7) + 7 * next).getTime()
  if (unit === 'day') return new Date(y, mo, day + next).getTime()
  if (unit === 'six') return new Date(y, mo, day, h - (h % 6) + 6 * next).getTime()
  return new Date(y, mo, day, h + next).getTime()
}

/** "3 PM" for a round hour, else hubClock's "3:30 PM". */
const roundClock = (t: number) => hubClock(t).replace(':00', '')

function rowLabel(unit: DayRowUnit, s: number, prev: number | null, end: number): string {
  const d = new Date(s)
  if (unit === 'half' || unit === 'hour') return hubClock(s)
  if (unit === 'six') {
    const newDay = prev == null || new Date(prev).toDateString() !== d.toDateString()
    return newDay ? `${d.toLocaleDateString('en-US', WEEKDAY)} ${roundClock(s)}` : roundClock(s)
  }
  if (unit === 'day') return `${d.toLocaleDateString('en-US', WEEKDAY)} ${d.getDate()}`
  if (unit === 'week') return d.toLocaleDateString('en-US', DAY)
  const sameYear = d.getFullYear() === new Date(end).getFullYear()
  return sameYear ? d.toLocaleDateString('en-US', MONTH) : `${d.toLocaleDateString('en-US', MONTH)} ${d.getFullYear()}`
}

function rowTicks(unit: DayRowUnit, start: number): Array<{ x: number; label: string }> {
  if (unit === 'half') return [0, 10, 20, 30].map((m) => ({ x: m / 30, label: hubClock(start + m * 60_000) }))
  if (unit === 'hour') return [':00', ':15', ':30', ':45'].map((label, i) => ({ x: i / 4, label }))
  if (unit === 'six') return [0, 2, 4, 6].map((h) => ({ x: h / 6, label: `+${h} h` }))
  if (unit === 'day') return ['12 AM', '6 AM', '12 PM', '6 PM', '12 AM'].map((label, i) => ({ x: i / 4, label }))
  if (unit === 'week') return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => ({ x: (i + 0.5) / 7, label }))
  return [1, 8, 15, 22, 29].map((day) => ({ x: (day - 1) / 31, label: String(day) }))
}

const finitePoint = (p: HubActivityPoint | null | undefined): p is HubActivityPoint => Boolean(p) && Number.isFinite(p!.t)
// As the bar card reads it: chat counts as measured only where the backend says
// so. It sets the flag only when chat or emotes are above 0, and before 27 Nov
// left it out when false, so a point without it is unmeasured, never a quiet 0.
const measuredChat = (p: HubActivityPoint) => p.hasChatRollup === true && !p.gapKind && Number.isFinite(p.chat) && p.bucketComplete !== false

/**
 * 1C: the window's intervals for one emote, laid out as rows of real time. The
 * whole window runs from the first point the hub sent (the chart's grid, its
 * unrecorded stretches included) to the end of the last closed interval, listed
 * or not: quiet or unrecorded intervals after the last list still show. Only a
 * point the backend marks closed counts there (it leaves the flag off the open
 * one). A chip cuts the map's own window, so it ends where the map's lists end
 * and its count matches the map's.
 */
export function emoteDayGrid(points: readonly HubActivityPoint[], data: HubEmoteMapData, a: Pick<HubEmoteAgg, 'id'>, win: HubEmoteWindow): DayGrid {
  const bm = data.bucketMinutes
  const slot = bm * 60_000
  let end = data.t1
  let first = data.t0
  for (const p of points) {
    if (!finitePoint(p)) continue
    if (p.t < first) first = p.t
    if (win === 'all' && p.bucketComplete === true && p.t + slot > end) end = p.t + slot
  }
  let n: number
  let start: number
  if (isEmoteRange(win)) {
    // a range: its own intervals, from its start (or the first point) to its end (or the answer's)
    start = firstRangeSlot(data, Math.max(first, win.from), slot)
    end = Math.min(end, win.to)
    n = Math.max(0, Math.ceil((end - start) / slot))
  } else {
    const all = Math.max(1, Math.round((end - first) / slot))
    n = win === 'all' ? all : Math.max(1, Math.min(all, Math.floor(win / bm)))
    start = end - n * slot
  }
  const bySlot: HubActivityPoint[][] = Array.from({ length: n }, () => [])
  for (const p of points) {
    if (!finitePoint(p) || p.t < start || p.t >= end) continue
    bySlot[Math.floor((p.t - start) / slot)]!.push(p)
  }
  const marks: Record<DayCellKind, boolean> = { used: false, refill: false, tick: false, quiet: false, gap: false }
  let recordedMinutes = 0
  let refilledMinutes = 0
  let total = 0
  const cells = bySlot.map((group, i): Omit<DayCell, 'pieces'> => {
    const t = start + i * slot
    const listed = group.filter((p) => p.bucketComplete !== false && Array.isArray(p.topEmotes) && p.topEmotes.length > 0)
    const refilled = group.some((p) => p.refilled === true)
    let cell: Omit<DayCell, 'pieces'>
    if (listed.length) {
      let count = 0
      for (const p of listed) for (const e of p.topEmotes!) if (e && Number.isFinite(e.count) && e.count > 0 && emoteMapId(e) === a.id) count += e.count
      cell = count > 0 ? { t, kind: refilled ? 'refill' : 'used', count } : { t, kind: 'tick', count: 0 }
    } else {
      const measured = group.filter(measuredChat)
      if (!measured.length) cell = { t, kind: 'gap', count: 0 }
      else if (measured.every((p) => (Number.isFinite(p.emotes) ? p.emotes === 0 : p.chat === 0))) cell = { t, kind: 'quiet', count: 0 }
      else cell = { t, kind: 'tick', count: 0, noList: true }
    }
    if (cell.kind !== 'gap') {
      if (refilled) refilledMinutes += bm
      else recordedMinutes += bm
    }
    total += cell.count
    marks[cell.kind] = true
    return cell
  })
  let peak = -1
  cells.forEach((c, i) => {
    if (c.count > 0 && (peak < 0 || c.count > cells[peak]!.count)) peak = i
  })
  const unit = dayRowUnit(n * bm)
  const rows: DayRow[] = []
  if (unit === 'half') for (let s = start; s < end; s += UNIT_MS.half) rows.push({ start: s, end: s + UNIT_MS.half, label: '' })
  else for (let s = rowStartAt(start, unit); s < end; s = rowStartAt(s, unit, 1)) rows.push({ start: s, end: rowStartAt(s, unit, 1), label: '' })
  rows.forEach((r, i) => { r.label = rowLabel(unit, r.start, i ? rows[i - 1]!.start : null, end) })
  const frac = (t: number, r: DayRow) => Math.min(1, Math.max(0, (t - r.start) / rowMs(unit, r)))
  let ri = 0
  const placed: DayCell[] = cells.map((c) => {
    const pieces: DayCellPiece[] = []
    const t1 = c.t + slot
    while (ri < rows.length - 1 && rows[ri]!.end <= c.t) ri += 1
    for (let r = ri; r < rows.length && rows[r]!.start < t1; r += 1) {
      const a0 = Math.max(c.t, rows[r]!.start)
      const a1 = Math.min(t1, rows[r]!.end)
      if (a1 > a0) pieces.push({ r, x0: frac(a0, rows[r]!), x1: frac(a1, rows[r]!) })
    }
    return { ...c, pieces }
  })
  return {
    unit,
    unitWords: UNIT_WORDS[unit],
    rows,
    ticks: rowTicks(unit, start),
    start,
    end,
    slot,
    cells: placed,
    peak,
    top: peak >= 0 ? cells[peak]!.count : 0,
    total,
    recordedMinutes,
    refilledMinutes,
    marks,
  }
}

/** Where `t` sits: its row and how far across, or null outside the rows. */
export function dayGridAt(grid: Pick<DayGrid, 'rows' | 'unit'>, t: number): { r: number; x: number } | null {
  const r = grid.rows.findIndex((row) => t >= row.start && t <= row.end)
  if (r < 0) return null
  return { r, x: Math.min(1, Math.max(0, (t - grid.rows[r]!.start) / rowMs(grid.unit, grid.rows[r]!))) }
}

/** The part of row r inside the window, 0 to 1 across it: the track runs only there. */
export function dayRowSpan(grid: Pick<DayGrid, 'rows' | 'unit' | 'start' | 'end'>, r: number): [number, number] {
  const row = grid.rows[r]
  if (!row) return [0, 0]
  const L = rowMs(grid.unit, row)
  const a = Math.max(row.start, grid.start)
  const b = Math.min(row.end, grid.end)
  return b > a ? [(a - row.start) / L, (b - row.start) / L] : [0, 0]
}

/** The first run of 3 or more unrecorded intervals, labelled once where it starts (the board's "not recorded · with its span"). */
export function dayGridGapRun(grid: Pick<DayGrid, 'cells' | 'slot'>, min = 3): { from: number; to: number; i: number } | null {
  for (let i = 0; i < grid.cells.length; i += 1) {
    if (grid.cells[i]!.kind !== 'gap') continue
    let j = i
    while (j + 1 < grid.cells.length && grid.cells[j + 1]!.kind === 'gap') j += 1
    if (j - i + 1 >= min) return { from: grid.cells[i]!.t, to: grid.cells[j]!.t + grid.slot, i }
    i = j
  }
  return null
}

/** The interval under a point on a row (x across it, 0 to 1); -1 where none sits. */
export function dayGridCellAt(grid: Pick<DayGrid, 'rows' | 'unit' | 'start' | 'slot' | 'cells'>, r: number, x: number): number {
  const row = grid.rows[r]
  if (!row) return -1
  const t = row.start + Math.min(1, Math.max(0, x)) * rowMs(grid.unit, row)
  if (t >= row.end || t < grid.start) return -1
  const i = Math.floor((t - grid.start) / grid.slot)
  return i < grid.cells.length ? i : -1
}

/** A time the lock's facts name, floored so it never reads more than was there: "6 d 21 h", "21 h", "40 min". */
export function dayGridDuration(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h} h`
  const d = Math.floor(h / 24)
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`
}

/** A cell's colour step, 1 to 8, from its count against the busiest (k^0.75, as the board drew it); 0 for no count. */
export function dayCellLevel(count: number, top: number): number {
  if (!(top > 0) || !(count > 0)) return 0
  return Math.min(8, 1 + Math.floor(Math.pow(Math.min(1, count / top), 0.75) * 8))
}

/**
 * The emote's own hue from its picture's pixels (RGBA), for the rows' ramp: the
 * opaque pixels, the more colourful ones weighing more, as an OKLCH hue and
 * chroma. null for a grey picture or one with too few opaque pixels; the rows
 * then keep the amber ramp.
 */
export function emoteTintFromPixels(px: ArrayLike<number>): { hue: number; chroma: number } | null {
  let r = 0
  let g = 0
  let b = 0
  let w = 0
  let opaque = 0
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3]! < 128) continue
    opaque += 1
    const [R, G, B] = [px[i]!, px[i + 1]!, px[i + 2]!]
    const sat = (Math.max(R, G, B) - Math.min(R, G, B)) / 255
    const weight = 0.05 + sat * sat
    r += R * weight
    g += G * weight
    b += B * weight
    w += weight
  }
  if (opaque < 8 || w <= 0) return null
  const lin = (c: number) => {
    const v = c / w / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B2 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const chroma = Math.hypot(A, B2)
  if (chroma < 0.035) return null
  return { hue: Math.round(((Math.atan2(B2, A) * 180) / Math.PI + 360) % 360), chroma: Math.round(chroma * 1000) / 1000 }
}

/** The rows' ramp in that hue: a dark low end and a light high end, lightness held in a band so the cells read on the panel whatever the picture. */
export function emoteTintRamp(tint: { hue: number; chroma: number }): { lo: string; hi: string } {
  const c = Math.min(0.14, Math.max(0.09, tint.chroma))
  return { lo: `oklch(0.36 ${Math.min(0.07, c * 0.5).toFixed(3)} ${tint.hue})`, hi: `oklch(0.82 ${c.toFixed(3)} ${tint.hue})` }
}

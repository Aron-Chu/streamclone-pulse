/**
 * The Emotes page's two graphs (mock e-emotes, hub reformat board 10 Dec):
 * "Busiest this hour", each emote's uses this hour against what its own pace
 * predicts, and "Rank through the day", the eight most used in the last hour
 * ranked hour by hour. Both read the emote map's own aggregates
 * (hubV5EmoteMapModel), so a bar or a line says what its tile, its chip and its
 * Trending row say: the same uses, the same change words, the same heat floor.
 * Counts are sums of each interval's top 10, so they are lower bounds. Pure
 * functions; the view only draws what comes out.
 */
import { formatHubInt, hubClock, hubClockRange } from './hubV5Model'
import {
  EMOTE_CHANGE_UNKNOWN, PACE_HEAT_MIN_USES, emoteChange, providerName,
  type EmoteChange, type HubEmoteAgg, type HubEmoteMapData,
} from './hubV5EmoteMapModel'
import { dayHourLabel } from './hubV5EmoteDayModel'
import { emotePaceUses } from './hubV5EmoteTrendModel'

/** Rows on "Busiest this hour". */
export const BIG_ROWS = 10
/** A bar longer than this many times the next is cut short with a break, so the rest stay readable. */
export const BIG_CUT_RATIO = 2
/** The bars' entrance sweeps top to bottom within this, ms. */
export const BIG_STAGGER_MS = 300
/** Lines on "Rank through the day". */
export const BUMP_LINES = 8
/** Ranks drawn on their own row; a lower one (or none) sits on the "lower" row under them. */
export const BUMP_ROWS = 10
/** Each graph's drawing height, px: the loading box is this tall too. */
export const GRAPH_H = 320

const HOUR = 60 * 60_000

export interface Box { l: number; r: number; t: number; b: number }
export interface GraphTick { at: number; label: string; one?: boolean }

/** "LUL", or its first 13 characters and an ellipsis. */
export function graphName(name: string, max = 14): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name
}

/** 7TV is "seventv" in the hub's payload; "7tv" reads the same. */
export const graphProvider = (prov: string) => (prov === '7tv' ? 'seventv' : prov)

/* ---------- Busiest this hour ---------- */

/**
 * One row of "Busiest this hour": its uses this hour as a bar, and a mark where its own pace puts it. The bar's
 * part past the mark is the extra uses Trending ranks by (warm); a bar short of its mark leaves the shortfall
 * as a pale cool stretch. Under 5% either way (the map's chip) neither is drawn.
 */
export interface BigRow {
  a: HubEmoteAgg
  /** Its counted uses in the last hour; with no pace, over the window. */
  uses: number
  /** What its own pace predicts for the hour (0 when it is new this hour); null with no pace. */
  pace: number | null
  /** Where its bar ends on the track, 0–1. */
  w: number
  /** Where its pace mark sits on the track, 0–1; null with no pace. */
  u: number | null
  /** Its bar or mark runs past the scale: drawn to the end, with a break. */
  cut: boolean
  change: EmoteChange
  usesText: string
  /** Its entrance delay, ms: the bars grow top to bottom. */
  delay: number
  /** What a screen reader hears for it. */
  name: string
}

export interface BigLayout {
  paceOk: boolean
  /** The most used this hour first. */
  rows: BigRow[]
  /** Emotes in the running before the cap. */
  eligible: number
}

/**
 * "Busiest this hour": the BIG_ROWS emotes with the most uses this hour or the most its pace predicts (so a big
 * emote that cooled stays in view), most used this hour first. One scale for every row; when the longest
 * runs past BIG_CUT_RATIO times the next it is cut short with a break, so the rest stay readable, and its
 * figure still says how many. An emote in no top 10 this hour is left out: under each interval's 10th place
 * it is not counted, so its bar would claim nothing. Without a pace (the map's paceOk) the bars are each
 * emote's uses over the window and nothing is marked.
 */
export function bigLayout(data: HubEmoteMapData): BigLayout {
  const paceOk = data.paceOk
  const predicts = (a: HubEmoteAgg) => (a.isNew || emoteChange(a, data.windowLabel, data.intervals).text === EMOTE_CHANGE_UNKNOWN ? 0 : emotePaceUses(a, data))
  const uses = (a: HubEmoteAgg) => (paceOk ? a.c1h : a.c24)
  const reach = (a: HubEmoteAgg) => (paceOk ? Math.max(a.c1h, predicts(a)) : a.c24)
  const byId = (p: HubEmoteAgg, q: HubEmoteAgg) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0)
  const pool = data.emotes.filter((a) => (paceOk ? a.c1h > 0 : true) && reach(a) >= PACE_HEAT_MIN_USES)
  const picked = [...pool]
    .sort((p, q) => reach(q) - reach(p) || q.c24 - p.c24 || byId(p, q))
    .slice(0, BIG_ROWS)
    .sort((p, q) => uses(q) - uses(p) || q.c24 - p.c24 || byId(p, q))
  const reaches = picked.map(reach).sort((p, q) => q - p)
  const top = reaches[0] ?? 0
  const next = reaches[1] ?? 0
  const scale = next > 0 && top > BIG_CUT_RATIO * next ? next * 1.3 : top
  const rows = picked.map((a, i): BigRow => {
    const n = uses(a)
    // P5 (call 40's rule): a top 10 in half the window's intervals or fewer is too little history for a pace; its bar
    // shows this hour's uses with no mark, and its chip reads "—"
    const change = emoteChange(a, data.windowLabel, data.intervals)
    const short = change.text === EMOTE_CHANGE_UNKNOWN
    const pace = paceOk && !short ? predicts(a) : null
    const usesText = formatHubInt(n)
    const provider = providerName(a.prov)
    const said = !paceOk
      ? `${usesText} uses in the last ${data.windowLabel}; its pace needs more than an hour of history`
      : a.isNew
        ? `${usesText} uses in the last hour, new this hour: no top 10 before it`
        : short
          ? `${usesText} uses in the last hour; too little history to compare with its ${data.windowLabel} pace`
          : `${usesText} uses in the last hour; its own ${data.windowLabel} pace predicts ${formatHubInt(Math.round(pace ?? 0))}, ${change.words}`
    return {
      a,
      uses: n,
      pace,
      w: scale > 0 ? Math.min(1, n / scale) : 0,
      u: pace == null || !(scale > 0) ? null : Math.min(1, pace / scale),
      cut: n > scale || (pace ?? 0) > scale,
      change,
      usesText,
      delay: picked.length > 1 ? Math.round((i / (picked.length - 1)) * BIG_STAGGER_MS) : 0,
      name: `${a.e.name}, ${provider}, ${said}. Shows it on the map.`,
    }
  })
  return { paceOk, rows, eligible: pool.length }
}

/** Arrow keys over the rows: up and down by one, Home and End to the ends. */
export function bigStep(rows: readonly Pick<BigRow, 'a'>[], from: string | null, key: string): string | null {
  if (!rows.length) return null
  const i = Math.max(0, rows.findIndex((r) => r.a.id === from))
  if (key === 'Home') return rows[0]!.a.id
  if (key === 'End') return rows[rows.length - 1]!.a.id
  if (key === 'ArrowUp') return rows[Math.max(0, i - 1)]!.a.id
  if (key === 'ArrowDown') return rows[Math.min(rows.length - 1, i + 1)]!.a.id
  return null
}

/* ---------- Rank through the day ---------- */

export interface BumpBin {
  start: number
  end: number
  /** The hub sent at least one list in it; without one the lines break there. */
  has: boolean
}

/**
 * The window in equal steps ending at its last closed interval, so the last
 * step is the map's "last hour": an hour each, or longer when the intervals
 * are (or the window would need more than 24 steps). At most 24, oldest first.
 */
export function bumpBins(data: Pick<HubEmoteMapData, 't0' | 't1' | 'bucketMinutes' | 'times'>): { bins: BumpBin[]; binMinutes: number } {
  const span = data.t1 - data.t0
  let bin = HOUR
  if (data.bucketMinutes * 60_000 > bin) bin = Math.ceil(data.bucketMinutes / 60) * HOUR
  if (span / bin > 24) bin = Math.ceil(span / 24 / HOUR) * HOUR
  const n = Math.min(24, Math.floor(span / bin + 1e-9))
  const bins: BumpBin[] = []
  for (let i = 0; i < n; i += 1) {
    const start = data.t1 - (n - i) * bin
    const end = start + bin
    bins.push({ start, end, has: data.times.some((t) => t >= start && t < end) })
  }
  return { bins, binMinutes: bin / 60_000 }
}

export interface BumpRanks {
  /** The most used in the last step (BUMP_LINES at most), most used first. */
  top: HubEmoteAgg[]
  /** Per top emote: its rank in each step among every emote (null: in no top 10 then; undefined: no lists then). */
  ranks: Map<string, Array<number | null | undefined>>
  /** Per top emote: its uses in each step. */
  counts: Map<string, number[]>
}

/** Each step's uses per emote (its series summed), and the rank that gives among all of them. */
export function bumpRanks(data: Pick<HubEmoteMapData, 'emotes'>, bins: readonly BumpBin[]): BumpRanks {
  const n = bins.length
  const t0 = n ? bins[0]!.start : 0
  const bin = n ? bins[0]!.end - bins[0]!.start : 1
  const sums = new Map<string, number[]>()
  for (const a of data.emotes) {
    const row = Array.from({ length: n }, () => 0)
    for (const s of a.series) {
      const i = Math.floor((s.t - t0) / bin)
      if (i >= 0 && i < n) row[i]! += s.c
    }
    sums.set(a.id, row)
  }
  const cmp = (i: number) => (p: HubEmoteAgg, q: HubEmoteAgg) =>
    sums.get(q.id)![i]! - sums.get(p.id)![i]! || q.c24 - p.c24 || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0)
  const rankAt: Array<Map<string, number>> = bins.map((b, i) => {
    const m = new Map<string, number>()
    if (!b.has) return m
    data.emotes.filter((a) => sums.get(a.id)![i]! > 0).sort(cmp(i)).forEach((a, k) => m.set(a.id, k + 1))
    return m
  })
  const last = n - 1
  const top = n ? data.emotes.filter((a) => sums.get(a.id)![last]! > 0).sort(cmp(last)).slice(0, BUMP_LINES) : []
  const ranks = new Map<string, Array<number | null | undefined>>()
  const counts = new Map<string, number[]>()
  for (const a of top) {
    ranks.set(a.id, bins.map((b, i) => (b.has ? rankAt[i]!.get(a.id) ?? null : undefined)))
    counts.set(a.id, sums.get(a.id)!)
  }
  return { top, ranks, counts }
}

export interface BumpPoint {
  x: number
  y: number
  rank: number | null
  count: number
  /** On the "lower" row: ranked under BUMP_ROWS, or in no top 10. */
  low: boolean
}
export interface BumpLine {
  a: HubEmoteAgg
  /** Its rank in the last step. */
  now: number
  /** One per step; null where the hub sent no lists. */
  points: Array<BumpPoint | null>
  /** Straight segments between the steps it ranks in at both ends; broken anywhere else. */
  d: string
  /** The steps it enters or leaves the ranks by (one end on the "lower" row): drawn faint and dashed. */
  edge: string
  endY: number
  /** What a screen reader hears for it. */
  name: string
}

export interface BumpLayout {
  W: number
  H: number
  plot: Box
  bins: Array<BumpBin & { x: number }>
  binMinutes: number
  lines: BumpLine[]
  yTicks: GraphTick[]
  xTicks: GraphTick[]
  /** The "lower" row: a rank under BUMP_ROWS, or in no top 10. */
  floorY: number
  /** Between two ranks, px. */
  step: number
}

/** "hour", "3 hours". */
export function bumpStepWords(binMinutes: number): string {
  const h = Math.round(binMinutes / 60)
  return h === 1 ? 'hour' : `${h} hours`
}

/**
 * A line's two paths, straight from step to step. `d`: the steps it ranks in
 * at both ends, one stroke while it stays in the ranks. `edge`: each step with
 * one end on the "lower" row, where it enters or leaves them, as a short stub
 * from the ranked end (BUMP_STUB of the way down), not a stroke to the floor:
 * on live data most of the eight drop in and out of the top 10 hour to hour,
 * and full strokes to the floor read as a tangle. A step on the "lower" row at
 * both ends draws nothing, so no line runs along the floor, and neither does a
 * step next to one without lists.
 */
export function bumpPaths(points: ReadonlyArray<BumpPoint | null>): { d: string; edge: string } {
  const at = (p: Pick<BumpPoint, 'x' | 'y'>) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`
  const toward = (from: BumpPoint, to: BumpPoint) => ({ x: from.x + (to.x - from.x) * BUMP_STUB, y: from.y + (to.y - from.y) * BUMP_STUB })
  let d = ''
  let edge = ''
  let pen: BumpPoint | null = null
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i - 1]
    const q = points[i]
    if (!p || !q || (p.low && q.low)) continue
    if (p.low || q.low) {
      edge += p.low ? `M${at(toward(q, p))}L${at(q)}` : `M${at(p)}L${at(toward(p, q))}`
      continue
    }
    if (pen !== p) d += `M${at(p)}`
    d += `L${at(q)}`
    pen = q
  }
  return { d, edge }
}

/** How far a stub into or out of the ranks reaches toward the "lower" row. */
export const BUMP_STUB = 0.3

/** Its rank in a step, in words: "rank 3", "in no top 10". */
export const bumpRankWords = (rank: number | null) => (rank == null ? 'in no top 10' : `rank ${rank}`)

/**
 * "Rank through the day" laid out W × H px: rank 1 at the top, one row per rank
 * to BUMP_ROWS, then a "lower" row; one straight-stepped line per emote, drawn
 * only where it ranks (bumpPaths); the right-hand column holds the names. Null
 * while fewer than two steps have lists.
 */
export function bumpLayout(data: HubEmoteMapData, W: number, H = GRAPH_H): BumpLayout | null {
  const { bins, binMinutes } = bumpBins(data)
  if (bins.filter((b) => b.has).length < 2) return null
  const { top, ranks, counts } = bumpRanks(data, bins)
  if (!top.length) return null
  const R = W < 420 ? 104 : 140
  const plot: Box = { l: 40, r: Math.max(80, W - R), t: 8, b: H - 28 }
  const n = bins.length
  const xOf = (i: number) => plot.l + 8 + (n > 1 ? (i / (n - 1)) * (plot.r - plot.l - 16) : 0)
  const step = (plot.b - plot.t - 16) / (BUMP_ROWS + 0.5)
  const rowY = (r: number) => plot.t + 8 + (r - 1) * step
  const floorY = plot.b - 8
  const low = (r: number | null) => r == null || r > BUMP_ROWS
  const yOf = (r: number | null) => (low(r) ? floorY : rowY(r!))
  const words = bumpStepWords(binMinutes)
  const first = bins.findIndex((b) => b.has)
  const lines: BumpLine[] = top.map((a) => {
    const rk = ranks.get(a.id)!
    const ct = counts.get(a.id)!
    const points = bins.map((b, i): BumpPoint | null => {
      if (!b.has) return null
      const rank = rk[i] ?? null
      return { x: xOf(i), y: yOf(rank), rank, count: ct[i]!, low: low(rank) }
    })
    const now = rk[n - 1] ?? 0
    const r0 = rk[first] ?? null
    const when = `in the ${words} to ${hubClock(bins[first]!.end)}`
    const moved = r0 == null ? `in no top 10 ${when}` : r0 > now ? `up from ${r0} ${when}` : r0 < now ? `down from ${r0} ${when}` : `also ${now} ${when}`
    return {
      a, now, points, ...bumpPaths(points), endY: rowY(now),
      name: `${a.e.name}, ${providerName(a.prov)}, rank ${now} in the last ${words}, ${moved}. Shows it on the map.`,
    }
  })
  const yTicks: GraphTick[] = [1, 5, BUMP_ROWS].map((r) => ({ at: rowY(r), label: String(r) }))
  yTicks.push({ at: floorY, label: 'lower' })
  return { W, H, plot, bins: bins.map((b, i) => ({ ...b, x: xOf(i) })), binMinutes, lines, yTicks, xTicks: bumpClockTicks(bins[0]!.end, bins[n - 1]!.end, xOf(0), xOf(n - 1)), floorY, step }
}

/** Hours between two clock labels on the rank chart, the smallest that leaves 64 px between them. */
const BUMP_TICK_HOURS = [1, 2, 3, 4, 6, 12] as const

/**
 * The rank chart's clock labels: whole local hours ("6 PM", as the day strip
 * writes them), every 1, 2, 3, 4, 6 or 12 hours so they sit at least 64 px
 * apart, placed by time between the first step's end (x0) and the last's (x1).
 */
export function bumpClockTicks(t0: number, t1: number, x0: number, x1: number): GraphTick[] {
  if (!(t1 > t0) || !(x1 > x0)) return []
  const pxPerHour = (x1 - x0) / ((t1 - t0) / 3_600_000)
  const every = BUMP_TICK_HOURS.find((h) => h * pxPerHour >= 64) ?? 24
  const at = (t: number) => x0 + ((t - t0) / (t1 - t0)) * (x1 - x0)
  const ticks: GraphTick[] = []
  const d = new Date(t1)
  d.setMinutes(0, 0, 0)
  for (let t = d.getTime(); t >= t0; ) {
    if (new Date(t).getHours() % every === 0) ticks.push({ at: at(t), label: dayHourLabel(t) })
    const prev = new Date(t)
    prev.setHours(prev.getHours() - 1)
    // A nonexistent local hour can normalize back to the same instant.
    t = prev.getTime() < t ? prev.getTime() : t - 3_600_000
  }
  return ticks.reverse()
}

/**
 * The line nearest a point: the step nearest the pointer's x, then the line
 * nearest its y there among those ranked on their own row. No line is drawn
 * along the "lower" row, so pointing there finds none (the keyboard still
 * steps through those hours).
 */
export function nearestBump(layout: BumpLayout, px: number, py: number): { id: string; bin: number } | null {
  if (px < layout.plot.l - 8 || px > layout.plot.r + 8 || py < layout.plot.t - 8 || py > layout.plot.b + 8) return null
  let bin = -1
  let bx = Infinity
  layout.bins.forEach((b, i) => {
    if (b.has && Math.abs(b.x - px) < bx) {
      bx = Math.abs(b.x - px)
      bin = i
    }
  })
  if (bin < 0) return null
  let best: { id: string; bin: number } | null = null
  let by = Math.max(12, layout.step * 0.6)
  for (const l of layout.lines) {
    const p = l.points[bin]
    if (p && !p.low && Math.abs(p.y - py) < by) {
      by = Math.abs(p.y - py)
      best = { id: l.a.id, bin }
    }
  }
  return best
}

/** A line's readout for one step: "rank 3 · 1:36–2:36 PM · 1,234 uses". */
export function bumpReadout(layout: BumpLayout, line: BumpLine, bin: number): string {
  const p = line.points[bin]
  const b = layout.bins[bin]
  if (!p || !b) return ''
  const range = hubClockRange(b.start, b.end)
  return p.rank == null ? `in no top 10 · ${range}` : `${bumpRankWords(p.rank)} · ${range} · ${formatHubInt(p.count)} uses`
}

/** The step a keyboard walk along a line lands on: the next one with lists that way, or where it is. */
export function bumpBinStep(layout: BumpLayout, bin: number, dir: 1 | -1): number {
  for (let i = bin + dir; i >= 0 && i < layout.bins.length; i += dir) if (layout.bins[i]!.has) return i
  return bin
}

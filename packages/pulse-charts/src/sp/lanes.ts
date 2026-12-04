/**
 * Lanes mode (opt-in; d3-v2 session-original, chart.js layoutLanes and
 * renderLanes): stacked lanes on one time axis. Every path here is in data
 * units (x = sample index, y = plot px) for the scaled group, built per data,
 * level or settled zoom, never per frame.
 *
 * - Bars: slot averages at the bar level, one rect per slot with a measured
 *   value, standing on the lane floor (no peak caps, F3).
 * - Trend: a 3-slot moving average of the line-level slots, as a monotone curve.
 * - Area / line: the line-level slot averages; a lone point is a dot.
 * - A break narrower than minHatchPx px between two measured slots is joined
 *   (unless the lane sets bridge: false); hatches that narrow are not drawn.
 */
import { barWidthPx } from './bars.ts'
import { SP_BAND_PX } from './layout.ts'
import { niceTicks } from './scale.ts'
import type { SpChartData, SpLane, SpLaneBox, SpLayout, SpValuePanel } from './types.ts'

/** Lane head strip: room for the caption chip above the data. */
export const SP_LANE_HEAD = 20
export const SP_LANE_GAP = 12
/** Lane line weight [whole stream, zoomed in] when the lane sets none. */
export const SP_LANE_WIDTH: readonly [number, number] = [1.55, 2.15]

const fin = Number.isFinite
const r2 = (v: number) => Math.round(v * 100) / 100
const r1 = (v: number) => Math.round(v * 10) / 10

/** The series a lane reads, or null for a lane drawn from `lines`. */
export function laneSeries(d: SpChartData, L: SpLane): ArrayLike<number> | null {
  if (L.lines) return null
  if (L.key === 'chat') return d.chat
  if (L.key === 'emotes') return d.emotes
  if (L.key === 'viewers') return d.viewers
  return L.key === 'overlay' ? d.overlay ?? null : null
}

/**
 * A lane's plotted maximum over the measured samples (its own series, or every line), within samples [a, b] when
 * given (a fractional range takes every sample it touches).
 */
export function laneRawMax(d: SpChartData, L: SpLane, a = 0, b = Infinity): number {
  const all = L.lines ? L.lines.map(l => l.values) : [laneSeries(d, L)]
  let m = 0
  for (const v of all) if (v) for (let i = Math.max(0, Math.floor(a)), e = Math.min(v.length - 1, Math.ceil(b)); i <= e; i += 1) if (d.coverage[i] !== 2 && v[i]! > m) m = v[i]!
  return m
}

/** capOutliers: views shorter than this many samples (an hour of minutes) always show the tallest value. */
export const SP_LANE_CAP_MIN_SAMPLES = 60
/** capOutliers: the cap starts when the tallest value in view is over this many times the 99th percentile. */
export const SP_LANE_CAP_RATIO = 4
/** capOutliers: a capped lane's scale reaches this many times the 99th percentile. */
export const SP_LANE_CAP_REACH = 1.6
/** capOutliers: the samples either side of the tallest one that its wave may cover (ten minutes on a session). */
export const SP_LANE_CAP_WAVE = 10

const p99Of = (s: Float64Array) => s[Math.floor(0.99 * (s.length - 1))]!

/**
 * The value a lane's y-scale fits: laneRawMax, unless the lane sets capOutliers and a few samples in a view of
 * SP_LANE_CAP_MIN_SAMPLES or more stand over SP_LANE_CAP_RATIO times the 99th percentile of every measured value in
 * view. A stream's goodbye wave is the case: 1,032 emotes a minute where 99 % of minutes stay at 112 or under, which
 * flattened 11 hours into the floor. Then the scale reaches SP_LANE_CAP_REACH times that percentile, so the busiest
 * ordinary minutes still fill the lane. Zoomed in to under an hour, the lane always fits its tallest value.
 *
 * A wave longer than 1 % of the view lifts that percentile into itself (xQc 28 Nov: 7 of 592 minutes over 200, so the
 * percentile was 233 and 812 stood only 3.5 times over it). So the test also measures the view without the
 * SP_LANE_CAP_WAVE samples either side of the tallest one; the scale still reaches from the whole view's percentile,
 * and a stretch longer than that window is the stream's shape, never capped.
 */
export function laneScaleMax(d: SpChartData, L: SpLane, a = 0, b = Infinity): number {
  const raw = laneRawMax(d, L, a, b)
  if (!L.capOutliers || !(raw > 0)) return raw
  const all = L.lines ? L.lines.map(l => l.values) : [laneSeries(d, L)]
  const i0 = Math.max(0, Math.floor(a))
  const buf: number[] = []
  let peak = -1
  for (const v of all) {
    if (!v) continue
    for (let i = i0, e = Math.min(v.length - 1, Math.ceil(b)); i <= e; i += 1) {
      if (d.coverage[i] !== 2 && fin(v[i]!)) {
        buf.push(v[i]!)
        if (peak < 0 && v[i] === raw) peak = i
      }
    }
  }
  if (buf.length < SP_LANE_CAP_MIN_SAMPLES) return raw
  const sorted = Float64Array.from(buf).sort()
  const p99 = p99Of(sorted)
  if (!(p99 > 0)) return raw
  if (raw > SP_LANE_CAP_RATIO * p99) return SP_LANE_CAP_REACH * p99
  // Leaving the wave out raises each order statistic or keeps it, so a floor of the rest's percentile comes from the
  // sorted view: if raw does not pass that, the rest cannot pass either (Chat on every stream stops here).
  const cut = (2 * SP_LANE_CAP_WAVE + 1) * all.length
  if (!(raw > SP_LANE_CAP_RATIO * sorted[Math.max(0, Math.floor(0.99 * (sorted.length - cut - 1)))]!)) return raw
  const rest: number[] = []
  for (const v of all) {
    if (!v) continue
    for (let i = i0, e = Math.min(v.length - 1, Math.ceil(b)); i <= e; i += 1) {
      if (Math.abs(i - peak) > SP_LANE_CAP_WAVE && d.coverage[i] !== 2 && fin(v[i]!)) rest.push(v[i]!)
    }
  }
  if (rest.length < SP_LANE_CAP_MIN_SAMPLES) return raw
  const restP99 = p99Of(Float64Array.from(rest).sort())
  return restP99 > 0 && raw > SP_LANE_CAP_RATIO * restP99 ? Math.min(raw, SP_LANE_CAP_REACH * p99) : raw
}

/** A value over a capped lane's top: the run's tallest sample (index, value) and its line's colour. */
export interface SpLaneOver { key: string; i: number; v: number; color: string }

/**
 * The runs of samples in [a, b] over a lane's drawn max, one mark per run at its tallest sample. Runs closer than
 * `minGap` samples join, so the marks never crowd. Only for lanes whose tallest value in view passes their max.
 */
export function laneOverMarks(d: SpChartData, L: SpLane, box: SpLaneBox, a: number, b: number, minGap: number): SpLaneOver[] {
  if (!L.capOutliers || !(box.raw > box.max)) return []
  const src = L.lines ?? [{ key: L.key, color: L.color, values: laneSeries(d, L) }]
  const out: SpLaneOver[] = []
  let cur: SpLaneOver | null = null, lastOver = -Infinity
  for (let i = Math.max(0, Math.floor(a)), e = Math.min(d.coverage.length - 1, Math.ceil(b)); i <= e; i += 1) {
    if (d.coverage[i] === 2) continue
    let v = -Infinity, color = L.color
    for (const s of src) {
      const x = s.values ? s.values[i]! : NaN
      if (fin(x) && x > v) {
        v = x
        color = s.color
      }
    }
    if (!(v > box.max)) continue
    if (cur && i - lastOver <= minGap) {
      if (v > cur.v) Object.assign(cur, { i, v, color })
    } else out.push((cur = { key: L.key + ':' + i, i, v, color }))
    lastOver = i
  }
  return out
}

/** laneFit headroom: the tallest value in view stands at 1 / 1.1 of the lane's data height or lower. */
export const SP_LANE_FIT_HEADROOM = 1.1

/** A laneFit scale max: the max in view plus the headroom, rounded up to two significant figures, at least 1. */
export function laneFitMax(raw: number): number {
  if (!(raw > 0)) return 1
  const v = raw * SP_LANE_FIT_HEADROOM, mag = 10 ** (Math.floor(Math.log10(v)) - 1)
  return Math.max(1, +(Math.ceil(v / mag - 1e-9) * mag).toPrecision(2))
}

export interface SpLaneLayoutInput {
  width: number
  height: number
  tickColumn: number
  band: boolean
  topPx: number
  gap: number
  lanes: readonly SpLane[]
  /** laneRawMax per lane. */
  raw: readonly number[]
  /** laneScaleMax per lane, when it differs from raw (capOutliers); the scale follows it. */
  scale?: readonly number[] | null
  /** laneFit: a lane's max is laneFitMax(raw), not the nice tick at or above raw. */
  fit?: boolean
}

/**
 * Lanes share the plot under the band row by weight, `gap` px apart (a lane's
 * own gap wins; none above the first); the last lane takes the rest. A lane's
 * data top sits min(20, 40 % of its height) under its top.
 */
export function laneLayout(i: SpLaneLayoutInput): SpLayout {
  const plotWidth = Math.max(40, i.width - i.tickColumn)
  const H = i.height
  const band = i.band ? SP_BAND_PX : 0
  const gapOf = (L: SpLane, k: number) => (k === 0 ? 0 : L.gap ?? i.gap)
  const wt = (L: SpLane) => L.weight ?? 1
  const avail = Math.max(0, H - band - i.lanes.reduce((a, L, k) => a + gapOf(L, k), 0))
  const sum = i.lanes.reduce((a, L) => a + wt(L), 0) || 1
  let y = band
  const lanes = i.lanes.map((L, k): SpLaneBox => {
    y += gapOf(L, k)
    const h = k === i.lanes.length - 1 ? Math.max(0, H - y) : Math.round((avail * wt(L)) / sum)
    const raw = i.raw[k] ?? 0
    const fitTo = i.scale?.[k] ?? raw
    const ticks = i.fit ? [0, laneFitMax(fitTo)] : niceTicks(fitTo, 4)
    const box = { key: L.key, raw, x: 0, y, width: plotWidth, height: h, dataTop: y + Math.min(SP_LANE_HEAD, Math.round(h * 0.4)), max: ticks[ticks.length - 1]! || 1, ticks }
    y += h
    return box
  })
  const first = lanes[0], last = lanes[lanes.length - 1]
  const rates: SpValuePanel | null =
    first && last ? { x: 0, y: first.y, width: plotWidth, height: last.y + last.height - first.y, dataTop: first.dataTop, max: first.max, ticks: [] } : null
  return {
    width: i.width,
    plotWidth,
    height: H,
    tickColumn: i.tickColumn,
    top: i.topPx > 0 ? { x: 0, y: 0, width: plotWidth, height: i.topPx } : null,
    band: band ? { x: 0, y: 0, width: plotWidth, height: band } : null,
    rates,
    viewers: null,
    lanes,
  }
}

/** Lane max tick (session-original fmtTick): 40K, 1.5K, 800. */
export const laneTick = (v: number): string =>
  v >= 1e6 ? String(Math.round(v / 1e5) / 10).replace(/\.0$/, '') + 'M' : v >= 1e3 ? String(Math.round(v / 100) / 10).replace(/\.0$/, '') + 'K' : String(v)

const en = new Intl.NumberFormat('en-US')

/** Caption figures in the stat cards' format (prod count()): 34.3K, 1.2M, 757. */
export const laneFigure = (v: number | null | undefined): string =>
  v == null || !fin(v) ? '—' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : en.format(Math.round(v))

/** Stroke width for a zoom: [far, near] eased by 1 - sqrt(visible share of the samples). */
export const laneWidth = (w: readonly [number, number], visible: number, n: number): number =>
  w[0] + (w[1] - w[0]) * (1 - Math.sqrt(Math.min(1, visible / Math.max(1, n))))

/**
 * Slots of `step` samples (the first starts `phase` samples early) that meet
 * samples [a, b): each slot's mean over its measured samples (null when none)
 * and whether it is partial (an unmeasured sample beside measured ones).
 */
export function slotWalk(
  values: ArrayLike<number>,
  coverage: ArrayLike<number>,
  step: number,
  phase: number,
  a: number,
  b: number,
  each: (i0: number, i1: number, avg: number | null, partial: boolean) => void,
): void {
  const n = values.length
  const end = Math.min(b, n)
  for (let g = Math.floor((Math.max(0, a) + phase) / step) * step - phase; g < end; g += step) {
    const i0 = Math.max(0, g), i1 = Math.min(n, g + step)
    let sum = 0, count = 0, miss = false
    for (let i = i0; i < i1; i += 1) {
      const v = values[i]!
      if (coverage[i] === 2) miss = true
      else if (fin(v)) {
        sum += v
        count += 1
      }
    }
    each(i0, i1, count ? sum / count : null, miss && count > 0)
  }
}

/** One lane bar in data units: op is its fill opacity; `i` its slot's first sample (the React key, stable across zoom). */
export interface SpLaneBar { i: number; x: number; y: number; w: number; h: number; op: number; partial: boolean }

export interface SpLaneBarArgs {
  values: ArrayLike<number>
  coverage: ArrayLike<number>
  box: SpValuePanel
  lane: SpLane
  step: number
  phase: number
  /** Sample window [a, b). */
  a: number
  b: number
  /** Px per sample at the settled view. */
  sx: number
  rule?: 'prod'
  /** Bars outside [s0, s1) dim (x 0.4). */
  sel: readonly [number, number] | null
}

export function laneBars(o: SpLaneBarArgs): SpLaneBar[] {
  const { box, lane: L, sx } = o
  const floor = box.y + box.height
  const bop = L.barOpacity ?? 1
  const thr = L.spikeAbs ?? Infinity
  const spike = L.spikeOpacity != null && thr > 0 && fin(thr)
  const minBar = L.minBarPx ?? 0
  const pitch = o.step * sx
  const wU = barWidthPx(pitch, o.rule) / sx
  const gapU = (pitch > 9 ? 2 : pitch > 4 ? 1 : 0.5) / sx
  const out: SpLaneBar[] = []
  slotWalk(o.values, o.coverage, o.step, o.phase, o.a, o.b, (i0, i1, v, partial) => {
    if (v == null) return
    const yv = floor - (v / box.max) * (floor - box.dataTop)
    // with laneFit a bar outside the settled view can pass the lane top: the chart clips each lane
    const h = Math.max(minBar, floor - yv)
    const dim = o.sel != null && (i1 <= o.sel[0] || i0 >= o.sel[1])
    const op = Math.round((spike && v > thr ? L.spikeOpacity! : bop) * (partial ? 0.5 : 1) * (dim ? 0.4 : 1) * 1000) / 1000
    const x = o.rule === 'prod' ? (i0 + i1) / 2 - wU / 2 : i0 + gapU / 2
    const w = o.rule === 'prod' ? wU : Math.max(0.6 / sx, i1 - i0 - gapU)
    out.push({ i: i0, x: Math.round(x * 1e4) / 1e4, y: r1(floor - h), w: Math.round(w * 1e4) / 1e4, h: r1(h), op, partial })
  })
  return out
}

/**
 * Lane bars as stroked paths: one vertical segment per bar (butt caps, stroke width = bar width), one path per
 * (opacity, width, partial) group. Same geometry as a rect per bar, but a few elements to restyle: with laneFit the
 * chart writes each path's stroke-width per frame so the bars follow the zoom between settles.
 */
export interface SpLaneBarPath { key: string; d: string; w: number; op: number; partial: boolean; count: number }

export function laneBarPaths(bars: readonly SpLaneBar[]): SpLaneBarPath[] {
  const by = new Map<string, SpLaneBarPath>()
  for (const b of bars) {
    const key = b.op + '|' + b.w + (b.partial ? '|p' : '')
    let g = by.get(key)
    if (!g) by.set(key, (g = { key, d: '', w: b.w, op: b.op, partial: b.partial, count: 0 }))
    g.d += 'M' + Math.round((b.x + b.w / 2) * 1e4) / 1e4 + ' ' + b.y + 'V' + r1(b.y + b.h)
    g.count += 1
  }
  return [...by.values()]
}

/** Slot centres and averages over the whole data at a step (NaN = no value). */
export function laneSlots(values: ArrayLike<number>, coverage: ArrayLike<number>, step: number, phase: number) {
  const x: number[] = [], x0: number[] = [], x1: number[] = [], v: number[] = []
  slotWalk(values, coverage, step, phase, 0, values.length, (i0, i1, avg) => {
    x0.push(i0)
    x1.push(i1)
    x.push((i0 + i1) / 2)
    v.push(avg ?? NaN)
  })
  return { x, x0, x1, v }
}

/** 3-slot moving average of the measured slots; NaN where the slot itself has no value. */
export function movingAverage3(v: readonly number[]): number[] {
  return v.map((c, i) => {
    if (!fin(c)) return NaN
    let s = 0, k = 0
    for (let j = i - 1; j <= i + 1; j += 1) {
      const w = v[j]
      if (w != null && fin(w)) {
        s += w
        k += 1
      }
    }
    return s / k
  })
}

/** About this many px of chart go into one point of a bars lane's trend (smoothing A, 27 Nov board). */
export const TREND_SPAN_PX = 10

/**
 * The trend's window in slots at a zoom: about TREND_SPAN_PX of chart, odd, never under 3 (today's
 * movingAverage3). slotPx is one slot's width in px at the settled view.
 */
export function trendWindow(slotPx: number): number {
  if (!(slotPx > 0)) return 3
  const w = Math.max(3, Math.round(TREND_SPAN_PX / slotPx))
  return w % 2 ? w : w + 1
}

/** The bars-lane trend at a window: today's flat 3-slot average at 3 (close views stay as they were), else triangle weights. */
export function trendAverage(v: readonly number[], w: number): number[] {
  return w <= 3 ? movingAverage3(v) : triangleAverage(v, w)
}

/**
 * Centred, triangle-weighted average of the measured slots over w slots (w odd); NaN where the slot
 * itself has no value, so the line still stops there. Value-less neighbours drop out of the weights.
 */
export function triangleAverage(v: readonly number[], w: number): number[] {
  const h = Math.max(1, Math.floor(w / 2))
  return v.map((c, i) => {
    if (!fin(c)) return NaN
    let s = 0, k = 0
    for (let j = -h; j <= h; j += 1) {
      const x = v[i + j]
      if (x == null || !fin(x)) continue
      const wt = h + 1 - Math.abs(j)
      s += x * wt
      k += wt
    }
    return s / k
  })
}

type Pt = { x: number; y: number }

/**
 * Runs of measured slots. A run of value-less slots between two measured ones
 * narrower than minU samples is stepped over (the run continues across it).
 */
export function laneRuns(s: { x: number[]; x0: number[]; x1: number[] }, v: readonly number[], y: (value: number) => number, minU: number): Pt[][] {
  const n = v.length
  const bridge = new Uint8Array(n)
  if (minU > 0) {
    let s0 = -1
    for (let i = 0; i < n; i += 1) {
      if (!fin(v[i]!)) {
        if (s0 < 0 && i > 0) s0 = i
        continue
      }
      if (s0 >= 0 && s.x1[i - 1]! - s.x0[s0]! < minU) bridge.fill(1, s0, i)
      s0 = -1
    }
  }
  const runs: Pt[][] = []
  let run: Pt[] | null = null
  for (let i = 0; i < n; i += 1) {
    const val = v[i]!
    if (!fin(val)) {
      if (!(bridge[i] && run)) run = null
      continue
    }
    if (!run) runs.push((run = []))
    run.push({ x: s.x[i]!, y: y(val) })
  }
  return runs
}

/**
 * A held series (viewers: sampled every few minutes, the figure held between samples) as its sample points: the
 * first point of each stretch of equal values, plus the run's last point so the line still reaches its end. A
 * curve through every point keeps the steps; through these it runs from sample to sample.
 */
export function heldKnots(run: readonly Pt[]): Pt[] {
  const n = run.length
  if (n < 3) return run.slice()
  const out: Pt[] = [run[0]!]
  for (let i = 1; i < n - 1; i += 1) if (run[i]!.y !== run[i - 1]!.y) out.push(run[i]!)
  out.push(run[n - 1]!)
  return out
}

const at = (p: Pt) => r2(p.x) + ' ' + r1(p.y)

/** Monotone cubic through points (d3 curveMonotoneX slopes, flat ends): no bump past a neighbour. */
export function monoPath(P: readonly Pt[]): string {
  const n = P.length
  let d = 'M' + at(P[0]!)
  if (n < 3) return n === 2 ? d + 'L' + at(P[1]!) : d
  const h: number[] = [], s: number[] = [], t: number[] = [0]
  const sg = (v: number) => (v < 0 ? -1 : 1)
  for (let i = 0; i < n - 1; i += 1) {
    h[i] = P[i + 1]!.x - P[i]!.x
    s[i] = h[i] ? (P[i + 1]!.y - P[i]!.y) / h[i]! : 0
  }
  for (let i = 1; i < n - 1; i += 1) {
    const q = (s[i - 1]! * h[i]! + s[i]! * h[i - 1]!) / (h[i - 1]! + h[i]! || 1)
    t[i] = (sg(s[i - 1]!) + sg(s[i]!)) * Math.min(Math.abs(s[i - 1]!), Math.abs(s[i]!), 0.5 * Math.abs(q)) || 0
  }
  t[n - 1] = 0
  for (let i = 0; i < n - 1; i += 1) {
    const a = P[i]!, b = P[i + 1]!, dx = h[i]! / 3
    d += 'C' + r2(a.x + dx) + ' ' + r1(a.y + dx * t[i]!) + ' ' + r2(b.x - dx) + ' ' + r1(b.y - dx * t[i + 1]!) + ' ' + at(b)
  }
  return d
}

/** A lane series as paths: line, lone-point dots and (area lanes) the fill down to `floor`. */
export interface SpLanePaths { line: string; dots: string; fill: string }

export function lanePaths(runs: readonly Pt[][], smooth: boolean, area: boolean, floor: number, dots = true): SpLanePaths {
  let line = '', dot = '', fill = ''
  const f = r1(floor)
  for (const r of runs) {
    if (r.length === 1) {
      if (dots) dot += 'M' + at(r[0]!) + 'h0'
      continue
    }
    const d = smooth ? monoPath(r) : 'M' + r.map(at).join('L')
    line += d
    if (area) fill += d + 'L' + r2(r[r.length - 1]!.x) + ' ' + f + 'L' + r2(r[0]!.x) + ' ' + f + 'Z'
  }
  return { line, dots: dot, fill }
}

/** Samples [a, b) of the bar slots holding [u0, u1) at a level (the band snaps outward to whole bars). */
export function snapToSlots(u0: number, u1: number, step: number, phase: number, n: number): [number, number] {
  const a = Math.floor((u0 + phase) / step) * step - phase
  const b = Math.ceil((Math.max(u1, u0 + 1e-6) + phase) / step) * step - phase
  return [Math.max(0, a), Math.min(n, Math.max(b, a + 1))]
}

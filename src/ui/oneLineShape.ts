/** The single graph's geometry (content/one-line.js): pure, so it can be tested without drawing. */

/** Points along the line, whatever the range, so any two lines can turn into each other. */
export const POINTS = 96
/** The most bars across; a longer range puts a few minutes in each. */
const BARS = 60
/** Room over the tallest point for an emote. */
const TOP = 36

export interface OneLineShape {
  /** Each point's height on the page; NaN where nothing was recorded. */
  ys: number[]
  /** Each point's row. */
  at: number[]
  /** Points that are a spike's own minute. */
  spikes: number[]
  /** Each bar's top. */
  tops: number[]
  /** The bar a row is in. */
  bar: (row: number) => number
}

/**
 * `values`: one per row, null where nothing was recorded. `spikeRows`: rows
 * whose height the line keeps whole. `floor`: lines that never fall near zero
 * (viewers) start under their lowest point and keep no spikes.
 */
export function oneLineShape(values: ReadonlyArray<number | null>, spikeRows: readonly number[], height: number, floor: boolean): OneLineShape {
  const n = values.length
  const rowOf = (i: number) => i / (POINTS - 1) * (n - 1)
  const reach = Math.max(0.8, n / POINTS * 1.5)
  const at = Array.from({ length: POINTS }, (_, i) => Math.round(rowOf(i)))
  const v = at.map((row, i) => {
    if (values[row] == null) return Number.NaN
    const centre = rowOf(i)
    let sum = 0
    let weight = 0
    for (let j = Math.max(0, Math.ceil(centre - reach * 2)); j <= Math.min(n - 1, centre + reach * 2); j++) {
      const value = values[j]
      if (value == null) continue
      const g = Math.exp(-(((j - centre) / reach) ** 2))
      sum += value * g
      weight += g
    }
    return sum / weight
  })
  const spikes: number[] = []
  if (!floor) {
    for (const row of spikeRows) {
      const top = values[row]
      if (top == null) continue
      const i = n > 1 ? Math.round(row / (n - 1) * (POINTS - 1)) : POINTS - 1
      const base = Number.isNaN(v[i]!) ? 0 : v[i]!
      v[i] = top
      at[i] = row
      spikes.push(i)
      // Rounded shoulders, so the line rolls over a spike instead of stabbing up to it.
      ;[0.72, 0.34, 0.12].forEach((share, k) => {
        for (const j of [i - k - 1, i + k + 1]) {
          if (v[j] == null || Number.isNaN(v[j])) continue
          v[j] = Math.max(v[j]!, Math.min(top, v[j]! + (top - base) * share))
        }
      })
    }
  }
  // The line ends on the latest minute's own number.
  const last = values[n - 1]
  if (last != null) v[POINTS - 1] = last

  const per = Math.max(1, Math.ceil(n / BARS))
  const count = Math.max(1, Math.ceil(n / per))
  const bar = (row: number) => count - 1 - Math.floor((n - 1 - row) / per)
  const tall = new Array<number>(count).fill(0)
  values.forEach((value, row) => { if (value != null) tall[bar(row)] = Math.max(tall[bar(row)]!, value) })

  const known = v.filter(value => !Number.isNaN(value))
  const high = Math.max(0, ...known, ...(floor ? [] : tall))
  const low = floor && known.length > 0 ? Math.min(...known) - (high - Math.min(...known)) * 0.15 : 0
  const y = (value: number) => height - 4 - (value - low) / (high - low || 1) * (height - 4 - TOP)
  return { ys: v.map(y), at, spikes, tops: tall.map(value => (value > 0 ? y(value) : height)), bar }
}

/** A smooth line through every point that never overshoots a peak; it breaks where a point is missing. */
export function curve(ys: readonly number[], width: number, floor?: number): string {
  const dx = width / (ys.length - 1)
  let d = ''
  for (let start = 0; start < ys.length; start++) {
    if (Number.isNaN(ys[start]!)) continue
    let end = start
    while (end + 1 < ys.length && !Number.isNaN(ys[end + 1]!)) end++
    d += piece(ys.slice(start, end + 1), start * dx, dx, floor)
    start = end
  }
  return d
}

function piece(p: readonly number[], from: number, dx: number, floor?: number): string {
  const f = (value: number) => value.toFixed(1)
  const n = p.length
  const slope = p.slice(1).map((y, i) => (y - p[i]!) / dx)
  const tangent = p.map((_, i) => {
    if (n === 1) return 0
    if (i === 0) return slope[0]!
    if (i === n - 1) return slope[n - 2]!
    const a = slope[i - 1]!
    const b = slope[i]!
    return a * b <= 0 ? 0 : 2 * a * b / (a + b)
  })
  let d = `M${f(from)} ${f(p[0]!)}`
  // One recorded point alone still shows.
  if (n === 1) d += 'h.1'
  for (let i = 0; i < n - 1; i++) {
    const x = from + i * dx
    d += `C${f(x + dx / 3)} ${f(p[i]! + tangent[i]! * dx / 3)} ${f(x + dx * 2 / 3)} ${f(p[i + 1]! - tangent[i + 1]! * dx / 3)} ${f(x + dx)} ${f(p[i + 1]!)}`
  }
  return floor == null ? d : `${d}V${floor}H${f(from)}Z`
}

/** Bars with softly rounded tops, as one path. */
export function barPath(tops: readonly number[], width: number, base: number): string {
  const slot = width / tops.length
  const gap = Math.min(2, slot * 0.28)
  const w = slot - gap
  const r = Math.min(2, w / 2)
  return tops.map((top, i) => {
    if (base - top < 0.5) return ''
    const y = Math.min(top, base - r)
    return `M${(i * slot + gap / 2).toFixed(1)} ${base}V${(y + r).toFixed(1)}q0 ${-r} ${r} ${-r}h${(w - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}V${base}Z`
  }).join('')
}

/** From one shape's heights to another's; a point only one of them has is simply there or not. */
export function between(a: readonly number[], b: readonly number[], k: number): number[] {
  return b.map((to, i) => (Number.isNaN(a[i] ?? Number.NaN) || Number.isNaN(to) ? to : a[i]! + (to - a[i]!) * k))
}

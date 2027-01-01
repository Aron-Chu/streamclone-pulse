/**
 * A drawn line's height at one x, read from its path text. Asking the browser (getPointAtLength) walks the whole
 * line on every call: tens of ms per pointer move on a long stream.
 */

/** x0, y0, x1, y1, and a curve's two control points. */
type Seg = readonly number[]

/** The pieces of a line of M, L and C commands, left to right. Anything else (a lone point's `h0`) draws no piece. */
export function lineSegs(d: string): Seg[] {
  const out: Seg[] = []
  let x = 0, y = 0
  for (const [, k, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const v = rest!.trim().split(/[\s,]+/).map(Number)
    if (k !== 'M' && k !== 'L' && k !== 'C') continue
    const [X, Y] = v.slice(-2) as [number, number]
    if (k === 'L') out.push([x, y, X, Y])
    if (k === 'C') out.push([x, y, X, Y, v[0]!, v[1]!, v[2]!, v[3]!])
    x = X
    y = Y
  }
  return out
}

/** The line's y at x, or null over a break in it. `slack`: how far past a drawn end still counts. */
export function lineYAt(segs: readonly Seg[], x: number, slack = 0): number | null {
  let lo = 0, hi = segs.length - 1
  if (hi < 0) return null
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (segs[mid]![2]! < x) lo = mid + 1
    else hi = mid
  }
  const s = segs[lo]!, prev = segs[lo - 1]
  const [x0, y0, x1, y1] = s as [number, number, number, number]
  if (x < x0) return x0 - x <= slack ? y0 : prev && x - prev[2]! <= slack ? prev[3]! : null
  if (x > x1) return x - x1 <= slack ? y1 : null
  if (s.length === 4) return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
  const cubic = (a: number, b: number, c: number, e: number, t: number) => {
    const r = 1 - t
    return r * r * r * a + 3 * r * r * t * b + 3 * r * t * t * c + t * t * t * e
  }
  let a = 0, b = 1
  for (let i = 0; i < 18; i += 1) {
    const t = (a + b) / 2
    if (cubic(x0, s[4]!, s[6]!, x1, t) < x) a = t
    else b = t
  }
  return cubic(y0, s[5]!, s[7]!, y1, b)
}

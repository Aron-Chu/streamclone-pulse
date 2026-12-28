import { describe, expect, it } from 'vitest'
import { lineSegs, lineYAt } from '../src/sp/lineAt.ts'
import { lanePaths, monoPath } from '../src/sp/lanes.ts'

describe('line height at a point', () => {
  it('reads straight lines between their samples', () => {
    const s = lineSegs('M0.5 10L1.5 20L2.5 0')
    expect(lineYAt(s, 1)).toBe(15)
    expect(lineYAt(s, 1.5)).toBe(20)
    expect(lineYAt(s, 2)).toBe(10)
  })
  it('passes through every sample of a smooth line and never past a neighbour', () => {
    const P = [40, 12, 30, 30, 5].map((y, i) => ({ x: i + 0.5, y })), s = lineSegs(monoPath(P))
    for (const p of P) expect(lineYAt(s, p.x)).toBeCloseTo(p.y, 1)
    const mid = lineYAt(s, 1)!
    expect(mid).toBeGreaterThan(12)
    expect(mid).toBeLessThan(40)
  })
  it('says nothing over a break, or for a lone point', () => {
    const run = (x: number) => [{ x, y: 5 }, { x: x + 1, y: 7 }]
    const s = lineSegs(lanePaths([run(0), run(5)], true, false, 0).line)
    expect(lineYAt(s, 3)).toBeNull()
    expect(lineYAt(s, 1.2, 0.3)).toBe(7)
    expect(lineYAt(s, 4.8, 0.3)).toBe(5)
    expect(lineYAt(s, 9)).toBeNull()
    expect(lineYAt(lineSegs('M3 4h0'), 3)).toBeNull()
  })
})

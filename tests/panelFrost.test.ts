import { describe, expect, it } from 'vitest'
import { frostAlpha } from '../src/ui/panelFrost.ts'
import { hasRidge, RIDGE_MIN_MINUTES, ridgeMinutes, ridgeRuns, ridgeSpan, ridgeTopMinute } from '../src/ui/ChatRidge.tsx'
import type { ExtensionRollup } from '../src/shared/messages.ts'

const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const lum = ([r, g, b]: number[]) => 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!)
const TINT = [16, 14, 24]
const META = lum([0xb9, 0xb9, 0xc8])
const ratioOver = (wall: number[], a: number) => (META + 0.05) / (lum(wall.map((c, i) => c * (1 - a) + TINT[i]! * a)) + 0.05)

describe('G1 frost', () => {
  it('keeps the floor over a dark picture', () => {
    expect(frostAlpha([20, 18, 30])).toBe(0.42)
    expect(frostAlpha([20, 18, 30], 0.6)).toBe(0.6)
  })

  it('adds just enough dark for grey text to reach 4.7:1 over a bright picture', () => {
    for (const wall of [[255, 255, 255], [250, 220, 90], [120, 160, 230]]) {
      const a = frostAlpha(wall)
      expect(a).toBeGreaterThan(0.42)
      expect(ratioOver(wall, a)).toBeGreaterThanOrEqual(4.7)
      expect(ratioOver(wall, a - 0.02)).toBeLessThan(4.7)
    }
  })
})

describe('chat ridge minutes', () => {
  it('keeps read minutes only, one per minute, oldest first', () => {
    const at = (offsetSeconds: number, chatCount: number, missing = false) => ({ offsetSeconds, chatCount, missing } as unknown as ExtensionRollup)
    const minutes = ridgeMinutes([at(120, 5), at(0, 3), at(60, 0, true), at(120, 7)])
    expect(minutes.map(m => [m.offsetSeconds, m.chatCount])).toEqual([[0, 3], [120, 7]])
  })

  const at = (offsetSeconds: number, chatCount = 20, missing = false) => ({ offsetSeconds, chatCount, missing } as unknown as ExtensionRollup)

  it('breaks the ridge where a minute has no record, instead of drawing across it', () => {
    // Read 0-9 min and 20-29 min; 10-19 min have no record (one is flagged missing).
    const read = [...Array.from({ length: 10 }, (_, i) => at(i * 60)), at(15 * 60, 0, true), ...Array.from({ length: 10 }, (_, i) => at((20 + i) * 60))]
    const minutes = ridgeMinutes(read)
    expect(hasRidge(minutes)).toBe(true)
    const runs = ridgeRuns(minutes)
    expect(runs.map(run => [run[0]!.offsetSeconds, run[run.length - 1]!.offsetSeconds])).toEqual([[0, 540], [1200, 1740]])
    // No run reaches into the unread minutes, so nothing is drawn as a value there.
    for (const run of runs) for (const minute of run) expect(minute.offsetSeconds < 600 || minute.offsetSeconds >= 1200).toBe(true)
    // The time axis is the stream's clock: the gap keeps its width.
    expect(ridgeSpan(minutes)).toEqual({ start: 0, end: 1800 })
  })

  it('draws no ridge from fewer than RIDGE_MIN_MINUTES read minutes, however far apart they are', () => {
    // Nine records five minutes apart over 45 minutes, plus two in one minute: nine read minutes.
    const sparse = [...Array.from({ length: 9 }, (_, i) => at(i * 300)), at(2430), at(2410)]
    const minutes = ridgeMinutes(sparse)
    expect(minutes).toHaveLength(9)
    expect(RIDGE_MIN_MINUTES).toBe(10)
    expect(hasRidge(minutes)).toBe(false)
    // Each sparse record stands alone: one-minute runs, never a line between them.
    expect(ridgeRuns(minutes).every(run => run.length === 1)).toBe(true)
    expect(hasRidge(ridgeMinutes([...sparse, at(3000)]))).toBe(true)
  })

  it('stands the Top flag on the nearest read minute within a minute of the moment, and on none past that', () => {
    const at = (offsetSeconds: number) => ({ offsetSeconds, chatCount: 1 } as unknown as ExtensionRollup)
    const minutes = ridgeMinutes([at(0), at(60), at(120), at(600), at(660)])
    // Its own minute when it was read.
    expect(ridgeTopMinute(minutes, 95)?.offsetSeconds).toBe(60)
    // A gap: the read minute next to it, the nearer of the two sides.
    const gapped = ridgeMinutes([at(0), at(60), at(240), at(300)])
    expect(ridgeTopMinute(gapped, 130)?.offsetSeconds).toBe(60)
    expect(ridgeTopMinute(gapped, 190)?.offsetSeconds).toBe(240)
    // Nothing read within a minute: no flag (it used to stand on 600, minutes later).
    expect(ridgeTopMinute(minutes, 330)).toBeUndefined()
    expect(ridgeTopMinute([], 30)).toBeUndefined()
  })
})
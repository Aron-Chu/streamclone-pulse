import { describe, expect, it } from 'vitest'
import { reactionLeadInOffset } from '@streampulse/pulse-core'
import type { ExtensionRollup } from '../src/shared/messages.ts'
import { rollupToRecapHeatPoint } from '../src/ui/recapChartPeaks.ts'
import {
  buildRecapChartSeries,
  downsampleTimeline,
  normalizeChartValue,
  prepareRecapChartRollups,
  rollupChartActivityScore,
  zeroFillRollupsForRecap,
} from '../src/ui/recapChartPrep.ts'

function minuteRollup(offsetSeconds: number, chatCount: number, emotes = 0): ExtensionRollup {
  return {
    offsetSeconds,
    chatCount,
    sevenTvEmoteCount: emotes,
    totalEmoteCount: emotes,
  }
}

describe('downsampleTimeline', () => {
  it('keeps the highest-activity minute in each bucket', () => {
    const minutes = Array.from({ length: 480 }, (_, index) =>
      minuteRollup(index * 60, index === 240 ? 900 : 5),
    )
    const downsampled = downsampleTimeline(minutes, 240, rollupChartActivityScore)
    const peak = downsampled.find(rollup => rollup.chatCount === 900)
    expect(peak).toBeDefined()
    expect(peak?.offsetSeconds).toBe(240 * 60)
  })
})

describe('buildRecapChartSeries', () => {
  it('normalizes stream max chat to 100', () => {
    const series = buildRecapChartSeries([
      minuteRollup(0, 10),
      minuteRollup(60, 500),
      minuteRollup(120, 100),
    ])
    expect(series.map(point => point.chatNorm)).toEqual([2, 100, 20])
  })

  it('computes heat from normalized chat and emotes', () => {
    const series = buildRecapChartSeries([minuteRollup(0, 100, 50)])
    expect(series[0]?.heat).toBe(85)
  })
})

describe('prepareRecapChartRollups', () => {
  it('zero-fills and downsamples long streams', () => {
    const sparse: ExtensionRollup[] = [
      minuteRollup(0, 1),
      minuteRollup(12_000, 800),
      minuteRollup(24_000, 2),
    ]
    const prepared = prepareRecapChartRollups(sparse, 24_000, 120)
    expect(prepared.length).toBeLessThanOrEqual(122)
    expect(prepared.some(rollup => rollup.chatCount === 800)).toBe(true)
  })
})

describe('zeroFillRollupsForRecap', () => {
  it('keeps the full VOD domain while marking the untracked prefix missing', () => {
    const filled = zeroFillRollupsForRecap([minuteRollup(1800, 20)], 0, 1860, 1800)
    expect(filled[0]).toMatchObject({ offsetSeconds: 0, missing: true })
    expect(filled[0]).not.toHaveProperty('unrecorded')
    expect(filled.find(rollup => rollup.offsetSeconds === 1800)?.missing).not.toBe(true)
  })

  it('marks a minute it filled in as not recorded, never as a counted zero', () => {
    const filled = zeroFillRollupsForRecap([minuteRollup(0, 20), minuteRollup(180, 12)], 0, 180)
    expect(filled.map(rollup => rollup.unrecorded === true)).toEqual([false, true, true, false])
  })

  it('marks a declared chat tail gap unavailable instead of drawing zero activity', () => {
    const filled = zeroFillRollupsForRecap(
      [minuteRollup(0, 20), minuteRollup(3600, 12)],
      0,
      7200,
      0,
      [{ fromOffsetSeconds: 3660, toOffsetSeconds: 7140 }],
    )
    expect(filled.find(rollup => rollup.offsetSeconds === 3600)?.missing).toBe(false)
    expect(filled.find(rollup => rollup.offsetSeconds === 3660)?.missing).toBe(true)
    expect(filled.find(rollup => rollup.offsetSeconds === 7140)?.missing).toBe(true)
  })
})

// A stream rarely starts on the minute, so its rows sit on e.g. :58. Coverage
// counts from the start rounded down to the minute, so it calls that row 60.
describe('zeroFillRollupsForRecap on a stream that started mid-minute', () => {
  const at58 = (minutes: number[]): ExtensionRollup[] =>
    minutes.map(minute => minuteRollup(minute * 60 + 58, 10 + minute))

  it('keeps each minute at its real time, so Jump opens on it', () => {
    const filled = zeroFillRollupsForRecap(at58([0, 1, 2, 115]), 0, 7000, 58)
    const clicked = filled.find(rollup => rollup.chatCount === 125)!
    expect(clicked.offsetSeconds).toBe(6958)
    expect(reactionLeadInOffset(rollupToRecapHeatPoint(clicked, undefined, []), 5)).toBe(6953)
  })

  it('puts the minutes it fills in on the same seconds', () => {
    const filled = zeroFillRollupsForRecap(at58([0, 3]), 0, 300, 58)
    expect(filled.map(rollup => rollup.offsetSeconds)).toEqual([58, 118, 178, 238, 298])
    expect(filled.map(rollup => rollup.unrecorded === true)).toEqual([false, true, true, false, true])
  })

  it('keeps both the short opening minute and the one after it', () => {
    const filled = zeroFillRollupsForRecap([minuteRollup(0, 7), ...at58([0, 1])], 0, 170)
    expect(filled.map(rollup => [rollup.offsetSeconds, rollup.chatCount])).toEqual([[0, 7], [58, 10], [118, 11]])
  })

  it('does not call the first recorded minute missing', () => {
    expect(zeroFillRollupsForRecap(at58([0, 1]), 0, 170, 60).map(rollup => rollup.missing)).toEqual([false, false])
    const late = zeroFillRollupsForRecap(at58([2, 3]), 0, 290, 178)
    expect(late.map(rollup => [rollup.offsetSeconds, rollup.missing])).toEqual([
      [58, true], [118, true], [178, false], [238, false],
    ])
  })

  it('keeps a last minute that began just after the stated end, and fills in none there', () => {
    expect(zeroFillRollupsForRecap(at58([0, 1]), 0, 60).map(rollup => rollup.offsetSeconds)).toEqual([58, 118])
    expect(zeroFillRollupsForRecap(at58([0]), 0, 60).map(rollup => rollup.offsetSeconds)).toEqual([58])
  })

  it('marks exactly the minutes coverage says were not read', () => {
    // Rows on :21 are 60, 120, ... to coverage. Rows 81 to 201 were never read.
    const rows = [21, 261, 321].map(offset => minuteRollup(offset, 9))
    const filled = zeroFillRollupsForRecap(rows, 0, 330, 21, [{ fromOffsetSeconds: 120, toOffsetSeconds: 240 }])
    expect(filled.map(rollup => [rollup.offsetSeconds, rollup.missing])).toEqual([
      [21, false], [81, true], [141, true], [201, true], [261, false], [321, false],
    ])
  })
})

describe('normalizeChartValue', () => {
  it('clamps to 0-100', () => {
    expect(normalizeChartValue(50, 100)).toBe(50)
    expect(normalizeChartValue(150, 100)).toBe(100)
    expect(normalizeChartValue(0, 0)).toBe(0)
  })
})

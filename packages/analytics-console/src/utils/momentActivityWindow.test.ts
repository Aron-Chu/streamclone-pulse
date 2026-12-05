/**
 * The reel card's twenty-one minutes (board stream-moment-cards ★ C1): the stream's own minute rollups placed around
 * the moment's minute, in the Moments card's slots. A minute is never filled in.
 */
import { describe, expect, it } from 'vitest'
import type { AnalyticsMinuteRollup } from '../apiTypes.ts'
import { momentActivityWindow } from './momentRowDisplay.ts'

const START = '2026-09-08T18:00:30Z'
const minute = (n: number, extra: Partial<AnalyticsMinuteRollup> = {}): AnalyticsMinuteRollup => ({
  // rollups sit on whole minutes; the stream started 30 s into one
  minuteTs: new Date(Date.parse('2026-09-08T18:00:00Z') + n * 60_000).toISOString(),
  chatCount: 50 + n,
  ...extra,
})

describe('momentActivityWindow', () => {
  it("places each minute by its distance from the moment's minute, ten either side", () => {
    // 0:15:00 into the stream is 18:15:30, in minute 15
    const window = momentActivityWindow({ offsetSeconds: 900, streamStartedAt: START, rollups: Array.from({ length: 40 }, (_, n) => minute(n)) })!
    expect(window.slots).toHaveLength(21)
    expect(window.slots[0]).toEqual({ relative: -10, state: 'measured', chatPerMin: 55 })
    expect(window.slots[10]).toEqual({ relative: 0, state: 'measured', chatPerMin: 65 })
    expect(window.slots[20]).toEqual({ relative: 10, state: 'measured', chatPerMin: 75 })
  })

  it('names a missing minute, an unrecorded one and one past the data, and carries emotes only when counted', () => {
    const rollups = [
      minute(14, { missing: true }),
      minute(15, { totalEmoteCount: 30 }),
      minute(16, { chatCount: undefined }),
      minute(17, { totalEmoteCount: 0 }),
    ]
    const slots = momentActivityWindow({ offsetSeconds: 900, streamStartedAt: START, rollups })!.slots
    const at = (relative: number) => slots.find((slot) => slot.relative === relative)
    expect(at(-1)).toEqual({ relative: -1, state: 'unmeasured', chatPerMin: null })
    expect(at(0)).toEqual({ relative: 0, state: 'measured', chatPerMin: 65, emotesPerMin: 30 })
    expect(at(1)).toEqual({ relative: 1, state: 'unrecorded', chatPerMin: null })
    expect(at(2)).toEqual({ relative: 2, state: 'measured', chatPerMin: 67 })
    expect(at(-5)).toEqual({ relative: -5, state: 'outside', chatPerMin: null })
  })

  it('leaves out minutes before the stream began', () => {
    const before = { minuteTs: '2026-09-08T17:58:00Z', chatCount: 999 }
    const slots = momentActivityWindow({ offsetSeconds: 60, streamStartedAt: START, rollups: [before, minute(1)] })!.slots
    expect(slots.some((slot) => slot.chatPerMin === 999)).toBe(false)
  })

  it('is null without a start, without rollups, or without one measured minute near the moment', () => {
    expect(momentActivityWindow({ offsetSeconds: 900, rollups: [minute(15)] })).toBeNull()
    expect(momentActivityWindow({ offsetSeconds: 900, streamStartedAt: START, rollups: [] })).toBeNull()
    expect(momentActivityWindow({ offsetSeconds: 900, streamStartedAt: START, rollups: [minute(15, { missing: true }), minute(40)] })).toBeNull()
  })
})

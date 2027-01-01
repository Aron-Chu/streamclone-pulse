import { describe, expect, it } from 'vitest'
import { untrackedLeadSeconds, untrackedRanges } from './untrackedRanges.ts'

const range = (from: number, to: number) => ({ fromOffsetSeconds: from, toOffsetSeconds: to })
const from = (first: number) => Array.from({ length: 5 }, (_, i) => first + i * 60)

describe('untracked ranges', () => {
  // The server ends a range at the start of its last missing minute, so 600 seconds arrive as 0–540.
  it.each([120, 180, 600])('an opening of %i s reads the same with and without the coverage start', seconds => {
    const missingRanges = [range(0, seconds - 60)]
    expect(untrackedLeadSeconds({ coverageStartOffsetSeconds: seconds, missingRanges, measuredOffsets: from(seconds) })).toBe(seconds)
    expect(untrackedLeadSeconds({ coverageStartOffsetSeconds: seconds, missingRanges })).toBe(seconds)
    expect(untrackedLeadSeconds({ missingRanges, measuredOffsets: from(seconds) })).toBe(seconds)
    expect(untrackedRanges({ coverageStartOffsetSeconds: seconds, missingRanges, measuredOffsets: from(seconds) })).toEqual([{ fromSec: 0, toSec: seconds }])
  })

  it('an opening shorter than a minute already ends at its first measured second', () => {
    expect(untrackedLeadSeconds({ missingRanges: [range(0, 54)], measuredOffsets: from(54) })).toBe(54)
  })

  it('a gap in the middle ends where the next measured minute starts', () => {
    const missingRanges = [range(240, 540)]
    expect(untrackedRanges({ missingRanges, measuredOffsets: [0, 60, 120, 180, ...from(600)] })).toEqual([{ fromSec: 240, toSec: 600 }])
    // an end that already is a measured minute stays
    expect(untrackedRanges({ missingRanges, measuredOffsets: [0, 60, 120, 180, ...from(540)] })).toEqual([{ fromSec: 240, toSec: 540 }])
    // nothing measured near it: only what the server said
    expect(untrackedRanges({ missingRanges, measuredOffsets: [0, 1200] })).toEqual([{ fromSec: 240, toSec: 540 }])
    expect(untrackedLeadSeconds({ missingRanges })).toBeNull()
  })

  it('leaves out what is no range: one minute that may be quiet, backwards, or not a number', () => {
    expect(untrackedRanges({ coverageStartOffsetSeconds: 0, missingRanges: [range(300, 300), range(600, 300), range(Number.NaN, 60)] })).toEqual([])
    expect(untrackedRanges({})).toEqual([])
  })
})

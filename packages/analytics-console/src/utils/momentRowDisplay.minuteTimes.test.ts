import { describe, expect, it } from 'vitest'
import type { AnalyticsMinuteRollup, PulseRecapMoment } from '../apiTypes.ts'
import { minuteFormClock, momentRowMomentClock, resolveMomentRowRollup } from './momentRowDisplay.ts'

// session review ★A (10 Dec): "Times drop the fake ':00' seconds", in the session layout v2 only
describe('minute times', () => {
  it('a minute-only moment reads h:mm, and is no longer "about" anything', () => {
    expect(momentRowMomentClock({ offsetSeconds: 4954 })).toEqual({ text: '1:22:00', approximate: true })
    expect(momentRowMomentClock({ offsetSeconds: 4954 }, true)).toEqual({ text: '1:22', approximate: false })
    expect(momentRowMomentClock({ offsetSeconds: 59 }, true)).toEqual({ text: '0:00', approximate: false })
  })

  it('a second-precise moment keeps its seconds', () => {
    const exact = { offsetSeconds: 4954, precisionSeconds: 1, reactionOnsetOffsetSeconds: 4954 }
    expect(momentRowMomentClock(exact, true)).toEqual(momentRowMomentClock(exact))
    expect(momentRowMomentClock(exact, true).text).toBe('1:22:34')
  })

  it('leaves a clock it cannot read alone', () => {
    expect(minuteFormClock({ text: '1:22:00', approximate: false })).toEqual({ text: '1:22:00', approximate: false })
    expect(minuteFormClock({ text: '1:22:30', approximate: true })).toEqual({ text: '1:22:30', approximate: true })
  })
})

describe('the minute a moment row reads', () => {
  const streamStartedAt = '2026-12-10T10:00:00Z'
  const row = (minute: string, more = {}) => ({ minuteTs: `2026-12-10T${minute}:00Z`, ...more }) as AnalyticsMinuteRollup
  const at = (offsetSeconds: number, rollups: AnalyticsMinuteRollup[], started = streamStartedAt) =>
    resolveMomentRowRollup({ moment: { offsetSeconds } as PulseRecapMoment, rollups, streamStartedAt: started })

  it('is the exact one: not a neighbour, a missing one or one held twice', () => {
    const rows = [row('09:59'), row('10:00'), row('10:01', { missing: true }), row('10:03'), row('10:03')]
    expect(at(0, rows)).toBe(rows[1])
    expect(at(60, rows)).toBeNull()
    expect(at(120, rows)).toBeNull()
    expect(at(180, rows)).toBeNull()
  })

  it('reads the same minutes again when the stream’s start is corrected', () => {
    const rows = [row('10:00'), row('10:01')]
    expect(at(60, rows)).toBe(rows[1])
    expect(at(60, rows, '2026-12-10T09:59:00Z')).toBe(rows[0])
  })
})

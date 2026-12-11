import { describe, expect, it } from 'vitest'
import { minuteFormClock, momentRowMomentClock } from './momentRowDisplay.ts'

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

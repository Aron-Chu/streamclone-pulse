import { describe, expect, it } from 'vitest'
import { dayLabel, dayWord } from '../src/lib/statusFeed'

// Clocks in this zone go forward on 8 Mar 2026, so the 23-hour day happens whichever zone the runner
// is in (CI runs in UTC, which has none). Vitest gives each file its own process, so the zone stays here.
process.env.TZ = 'EST5EDT'

describe('status day words', () => {
  const at = (month: number, day: number, hour: number, minute = 0) => new Date(2026, month, day, hour, minute).getTime()

  it('says nothing for today, yesterday for the day before, and the date before that', () => {
    const now = at(11, 6, 15, 30)
    expect(dayWord(at(11, 6, 0, 5), now)).toBe('')
    expect(dayWord(at(11, 5, 23, 59), now)).toBe('yesterday')
    expect(dayWord(at(11, 5, 0, 1), now)).toBe('yesterday')
    expect(dayWord(at(11, 4, 23, 59), now)).toBe(dayLabel(at(11, 4, 23, 59)))
  })

  it('counts yesterday by the calendar, not 24 hours back, after a 23-hour day', () => {
    expect(at(2, 9, 0, 30) - at(2, 8, 0, 30)).toBe(23 * 3_600_000)
    // 24 hours before 00:30 on 9 Mar is 23:30 on 7 Mar.
    expect(dayWord(at(2, 8, 12), at(2, 9, 0, 30))).toBe('yesterday')
  })
})

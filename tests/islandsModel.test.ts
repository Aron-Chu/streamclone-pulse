import { describe, expect, it } from 'vitest'
import type { ExtensionEmote, ExtensionRollup, PastVodRow } from '../src/shared/messages.ts'
import {
  calendarStreams,
  chatPerMinute,
  chatRank,
  formatSpan,
  listDays,
  median,
  pastOnly,
  rankWords,
  risingEmotes,
  streamCalendar,
  usualOf,
  usualStart,
  usualTone,
  willItLast,
} from '../src/ui/islands/islandsModel.ts'

const row = (streamId: string, extra: Partial<PastVodRow> = {}): PastVodRow =>
  ({ streamId, title: streamId, analyticsStatus: 'ready', ...extra }) as PastVodRow
const minute = (index: number, chatCount: number, extra: Partial<ExtensionRollup> = {}): ExtensionRollup =>
  ({ offsetSeconds: index * 60, chatCount, sevenTvEmoteCount: 0, finalized: true, ...extra })
const emote = (name: string, count: number): ExtensionEmote => ({ id: name, name, count })
// Local dates, so the calendar tests read the same in any time zone.
const at = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m, d, h, mi)

describe('Versus usual (★I1, ★I2)', () => {
  it('leaves the live stream out of its own usual', () => {
    const rows = [row('a'), row('live', { analyticsStatus: 'current-live' }), row('b'), row('now')]
    expect(pastOnly(rows, 'now').map(r => r.streamId)).toEqual(['a', 'b'])
  })

  it('needs 3 past streams with the figure, and skips zeros and gaps', () => {
    const rows = [row('a', { avgViewers: 100 }), row('b', { avgViewers: 200 }), row('c', { avgViewers: 0 }), row('d')]
    expect(usualOf(rows, null, r => r.avgViewers)).toBeNull()
    expect(usualOf([...rows, row('e', { avgViewers: 300 })], null, r => r.avgViewers)).toEqual({ value: 200, streams: 3 })
    expect(usualOf([...rows, row('e', { avgViewers: 300 })], 'e', r => r.avgViewers)).toBeNull()
  })

  it('takes the middle of the past streams, so one big stream does not pull the usual up (★2A)', () => {
    const rows = [row('a', { avgViewers: 120 }), row('b', { avgViewers: 1000 }), row('c', { avgViewers: 100 })]
    expect(usualOf(rows, null, r => r.avgViewers)).toEqual({ value: 120, streams: 3 })
    // An even count takes the two middle streams' mean; the average would be 337.5.
    expect(usualOf([...rows, row('d', { avgViewers: 130 })], null, r => r.avgViewers)).toEqual({ value: 125, streams: 4 })
  })

  it('reads a past stream\'s chat a minute from its total and length', () => {
    expect(chatPerMinute(row('a', { chatMessages: 600, durationMinutes: 120 }))).toBe(5)
    expect(chatPerMinute(row('a', { chatMessages: 600 }))).toBeNull()
    expect(chatPerMinute(row('a', { durationMinutes: 120 }))).toBeNull()
  })

  it('judges the tone as shown, to one place', () => {
    expect(usualTone(1.16)).toBe('up')
    expect(usualTone(1.14)).toBe('level')
    expect(usualTone(0.84)).toBe('down')
    expect(usualTone(0.86)).toBe('level')
    expect(usualTone(1)).toBe('level')
  })

  it('takes the middle value', () => {
    expect(median([])).toBeNull()
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
  })
})

describe('Chat range (★I3)', () => {
  it('waits for 15 recorded minutes, skipping gaps, filled-in and unfinished minutes', () => {
    const rollups = Array.from({ length: 14 }, (_, i) => minute(i, 10))
    rollups.push(minute(14, 0, { missing: true }), minute(15, 0, { unrecorded: true }), minute(16, 99, { finalized: false }))
    expect(chatRank(rollups)).toEqual({ minutes: 14 })
  })

  it('ranks the newest minute among the others, with the earliest busiest', () => {
    const counts = [5, 40, 10, 40, 12, 3, 8, 9, 7, 6, 11, 2, 4, 1, 20]
    // Out of order on purpose: the rank follows the minute, not the array.
    const rollups = counts.map((count, i) => minute(i, count)).reverse()
    const rank = chatRank(rollups)
    expect(rank.minutes).toBe(15)
    expect(rank.count).toBe(20)
    expect(rank.share).toBeCloseTo(12 / 14)
    expect(rank.busiest).toEqual({ count: 40, offsetSeconds: 60 })
    // ★2A's histogram: 25 bars of 2 messages each, up past the busiest.
    expect(rank.step).toBe(2)
    expect(rank.bins).toHaveLength(25)
    expect(rank.bins!.reduce((sum, n) => sum + n, 0)).toBe(15)
    expect(rank.bins![20]).toBe(2)
    expect(rank.bins![10]).toBe(1)
  })

  it('ends the histogram just past the busiest minute, in the last bar', () => {
    const rank = chatRank([...Array.from({ length: 14 }, (_, i) => minute(i, 54)), minute(14, 620)])
    expect(rank.step).toBe(25)
    expect(rank.bins![2]).toBe(14)
    expect(rank.bins![24]).toBe(1)
  })

  it('counts a tie as half, so a minute tied for the busiest or the quietest says so', () => {
    const tied = (counts: number[]) => chatRank(counts.map((count, i) => minute(i, count)))
    // 14 others: 1 quieter, 13 tied at 50 with the newest. Counting only the quieter called it "Quieter than 9 in 10".
    expect(tied([10, ...Array(13).fill(50), 50]).share).toBe(1)
    expect(rankWords(tied([10, ...Array(13).fill(50), 50]).share!, 'so far')).toBe('Busiest minute so far')
    expect(tied([90, ...Array(13).fill(5), 5]).share).toBe(0)
    // 4 quieter, 6 tied, 4 busier: (4 + 6 / 2) / 14.
    expect(tied([1, 1, 1, 1, ...Array(6).fill(20), 30, 30, 30, 30, 20]).share).toBeCloseTo(7 / 14)
  })

  it('says it in words', () => {
    expect(rankWords(1, 'so far')).toBe('Busiest minute so far')
    expect(rankWords(0, 'in the last hour')).toBe('Quietest minute in the last hour')
    expect(rankWords(12 / 14, 'in the last hour')).toBe('Busier than 8 in 10 minutes in the last hour')
    expect(rankWords(0.5, 'so far')).toBe('Busier than 5 in 10 minutes so far')
    expect(rankWords(0.1, 'so far')).toBe('Quieter than 9 in 10 minutes so far')
  })
})

describe('Rising emotes (★I5)', () => {
  const tenMinutes = (early: ExtensionEmote[][], late: ExtensionEmote[][]) => [
    ...Array.from({ length: 5 }, (_, i) => minute(i, 10, { topEmotes: early[i] ?? [] })),
    ...Array.from({ length: 5 }, (_, i) => minute(5 + i, 10, { topEmotes: late[i] ?? [] })),
  ]

  function rows(minutes: ExtensionRollup[]) {
    const result = risingEmotes(minutes)
    if (typeof result === 'string') throw new Error(result)
    return result
  }

  it('shows recording progress, then distinguishes absent lists from unchanged counts', () => {
    expect(risingEmotes(Array.from({ length: 9 }, (_, i) => minute(i, 10)))).toBe('9 of 10 consecutive minutes recorded')
    expect(risingEmotes(Array.from({ length: 10 }, (_, i) => minute(i, 10)))).toBe('No emotes listed in the last 10 minutes.')
    const flat = Array.from({ length: 10 }, (_, i) => minute(i, 10, { topEmotes: [emote('K', 3)] }))
    expect(risingEmotes(flat)).toEqual([])
    expect(risingEmotes([...flat, minute(10, 10, { topEmotes: [emote('K', 7)] })])).toMatchObject([{ gain: 4 }])
  })

  // Five earlier minutes whose lists end at 4 uses (KEKW), and five later ones.
  const early = (extra: ExtensionEmote[] = []) => Array.from({ length: 5 }, (_, i) => [emote('Pog', 10), emote('KEKW', 4), ...(i ? [] : extra)])

  it('counts a minute an emote was off the list at that list\'s lowest count, not 0 (★1A)', () => {
    const rising = rows(tenMinutes(
      early(),
      Array.from({ length: 5 }, () => [emote('KEKW', 6), emote('LUL', 5), emote('tiny', 1)]),
    ))!
    // LUL: 25 against 5 × 4 = 20, so +5, not +25. tiny: 5 against 20 is no rise, though 0 would make it one.
    expect(rising.map(item => [item.emote.name, item.gain, item.count])).toEqual([['KEKW', 10, 30], ['LUL', 5, 25]])
    expect(rising[1].isNew).toBe(true)
    expect(rising[0].isNew).toBe(false)
  })

  it('calls an emote new only when it was in none of the 5 earlier lists', () => {
    const rising = rows(tenMinutes(early([emote('LUL', 1)]), Array.from({ length: 5 }, () => [emote('LUL', 5)])))!
    // Listed once before at 1, at the floor of 4 the other four minutes: 25 against 17.
    expect(rising).toMatchObject([{ gain: 8, isNew: false }])
  })

  it('keeps each emote\'s ten minutes for the spark, oldest first, 0 where it was off the list', () => {
    const rising = rows(tenMinutes(early(), [[emote('LUL', 3)], [], [emote('LUL', 9)], [emote('LUL', 12)], [emote('LUL', 20)]]))!
    expect(rising[0].spark).toEqual([0, 0, 0, 0, 0, 3, 0, 9, 12, 20])
  })

  it('orders by gain, then by uses', () => {
    const before = Array.from({ length: 5 }, () => [emote('x', 1), emote('b', 2)])
    const rising = rows(tenMinutes(before, [[emote('a', 10), emote('b', 15), emote('c', 7)]]))!
    expect(rising.map(item => [item.emote.name, item.gain])).toEqual([['b', 5], ['a', 5], ['c', 2]])
  })

  it('stops at the limit', () => {
    const late = [['a', 'b', 'c', 'd', 'e'].map(name => emote(name, 5))]
    expect(risingEmotes(tenMinutes([], late), 4)).toHaveLength(4)
  })

  it('waits again after a gap, rather than compare two stretches apart in time', () => {
    const late = Array.from({ length: 5 }, () => [emote('LUL', 9)])
    const gapped = tenMinutes(early(), late).map((m, i) => (i >= 5 ? { ...m, offsetSeconds: m.offsetSeconds + 20 * 60 } : m))
    expect(risingEmotes(gapped)).toBe('5 of 10 consecutive minutes recorded')
    // Uneven stamps a few seconds off the minute still count as next to each other.
    const jitter = tenMinutes(early(), late).map((m, i) => ({ ...m, offsetSeconds: m.offsetSeconds + (i % 2 ? 7 : 0) }))
    expect(rows(jitter)).toHaveLength(1)
  })
})

describe('Stream calendar (★I6)', () => {
  // Wednesday 9 December 2026, 21:00 local.
  const now = at(2026, 11, 9, 21, 0)

  it('lays out 5 weeks, Monday first, ending this Sunday, with 30 days in range', () => {
    const calendar = streamCalendar([], now)
    expect(calendar.days).toHaveLength(35)
    expect(calendar.days[0].date.getDay()).toBe(1)
    expect(calendar.days[34].date).toEqual(at(2026, 11, 13))
    expect(calendar.days.filter(day => day.inRange)).toHaveLength(30)
    expect(calendar.days.find(day => day.today)?.date).toEqual(at(2026, 11, 9))
    expect(calendar.usualDays).toEqual([])
    expect(calendar.nextLikely).toBeNull()
    expect(calendar.usualStartMinutes).toBeNull()
  })

  it('reads starts either side of midnight as midnight, not noon', () => {
    const streams = [at(2026, 11, 1, 23, 50), at(2026, 10, 24, 0, 10), at(2026, 11, 8, 0, 5), at(2026, 11, 3, 23, 55)]
      .map(start => ({ startedAt: start.toISOString(), minutes: 60 }))
    expect(streamCalendar(streams, now).usualStartMinutes).toBe(0)
    expect(usualStart([23 * 60 + 50, 10])).toBe(0)
    expect(usualStart([18 * 60, 19 * 60, 23 * 60])).toBe(19 * 60)
    expect(usualStart([])).toBeNull()
  })

  it('counts hours a day, opens the longest stream, and finds the usual days', () => {
    const streams = [
      { startedAt: at(2026, 11, 1, 19, 0).toISOString(), minutes: 120, videoId: 'v1' },
      { startedAt: at(2026, 11, 1, 23, 0).toISOString(), minutes: 180, videoId: 'v2' },
      { startedAt: at(2026, 10, 24, 19, 20).toISOString(), minutes: 60, videoId: 'v3' },
      { startedAt: at(2026, 11, 3, 20, 0).toISOString(), minutes: 90 },
      { startedAt: at(2026, 10, 26, 18, 40).toISOString(), minutes: 30, videoId: 'v4' },
      // Older than 30 days, and later than now: neither counts.
      { startedAt: at(2026, 9, 1, 19, 0).toISOString(), minutes: 600, videoId: 'old' },
      { startedAt: at(2026, 11, 10, 19, 0).toISOString(), minutes: 600, videoId: 'later' },
    ]
    const calendar = streamCalendar(streams, now)
    expect(calendar.streams).toBe(5)
    expect(calendar.hours).toBeCloseTo(8)
    const tuesday = calendar.days.find(day => day.date.getTime() === at(2026, 11, 1).getTime())!
    expect(tuesday.hours).toBe(5)
    expect(tuesday.videoId).toBe('v2')
    expect(calendar.maxHours).toBe(5)
    // Tuesdays (24 Nov, 1 Dec twice) and Thursdays (26 Nov, 3 Dec).
    expect(calendar.usualDays).toEqual([1, 3])
    expect(listDays(calendar.usualDays)).toBe('Tue and Thu')
    expect(calendar.usualStartMinutes).toBe(19 * 60 + 30)
    expect(calendar.nextLikely).toEqual(at(2026, 11, 10))
    expect(calendar.days.find(day => day.next)?.date).toEqual(at(2026, 11, 10))
  })

  it('looks from tomorrow once today has a stream, and marks the live day', () => {
    const streams = [
      { startedAt: at(2026, 11, 2, 19, 0).toISOString(), minutes: 60, videoId: 'a' },
      { startedAt: at(2026, 10, 25, 19, 0).toISOString(), minutes: 60, videoId: 'b' },
      { startedAt: at(2026, 11, 9, 19, 0).toISOString(), minutes: 120, live: true },
    ]
    const calendar = streamCalendar(streams, now)
    expect(calendar.days.find(day => day.today)?.live).toBe(true)
    expect(calendar.nextLikely).toEqual(at(2026, 11, 16))
  })

  it('includes the full thirtieth day on a Monday and keeps totals aligned with the squares', () => {
    // Monday 14 December 2026 includes Sunday 15 November, in the first row.
    const monday = at(2026, 11, 14, 21, 0)
    const calendar = streamCalendar([
      { startedAt: at(2026, 10, 15, 19, 0).toISOString(), minutes: 60, videoId: 'off-grid' },
      { startedAt: at(2026, 10, 16, 19, 0).toISOString(), minutes: 120, videoId: 'first-cell' },
    ], monday)
    expect(calendar.days[0].date).toEqual(at(2026, 10, 9))
    const visible = calendar.days.filter(day => day.inRange)
    expect(visible).toHaveLength(30)
    expect(calendar.streams).toBe(2)
    expect(calendar.hours).toBeCloseTo(3)
    expect(visible[0].videoId).toBe('off-grid')
    expect(visible[1].videoId).toBe('first-cell')
  })

  it('shows 30 local days on every weekday, including leap years and daylight saving changes', () => {
    for (let i = 0; i < 366; i++) {
      const now = new Date(2024, 0, 1 + i, 21)
      const { days } = streamCalendar([], now)
      expect(days[0].date.getDay()).toBe(1)
      expect(days[days.length - 1].date.getDay()).toBe(0)
      const visible = days.filter(day => day.inRange)
      expect(visible).toHaveLength(30)
      expect(visible[0].date).toEqual(new Date(2024, 0, 1 + i - 29))
      expect(visible[visible.length - 1].today).toBe(true)
    }
  })

  it('takes past rows only, with a start', () => {
    const rows = [
      row('a', { startedAt: '2026-12-01T19:00:00Z', durationMinutes: 60, videoId: 'v' }),
      row('b'),
      row('c', { startedAt: 'nope' }),
      row('live', { startedAt: '2026-12-09T19:00:00Z' }),
    ]
    expect(calendarStreams(rows, 'live')).toEqual([{ startedAt: '2026-12-01T19:00:00Z', minutes: 60, videoId: 'v' }])
  })

  it('names the days', () => {
    expect(listDays([])).toBe('')
    expect(listDays([5])).toBe('Sat')
    expect(listDays([1, 3, 5])).toBe('Tue, Thu and Sat')
  })
})

describe('Will it last? (★I4)', () => {
  const now = Date.UTC(2026, 11, 9, 21, 0)
  const startedAt = now - 2 * 3_600_000

  it('puts the battery against the stream\'s usual end', () => {
    const short = willItLast(now, startedAt, 300, 2 * 3600)
    expect(short.streamEnd).toBe(now + 3 * 3_600_000)
    expect(short.batteryEnd).toBe(now + 2 * 3_600_000)
    expect(short.short).toBe(true)
    expect(short.span).toBeCloseTo(3 * 3_600_000 * 1.03)
    expect(willItLast(now, startedAt, 300, 5 * 3600).short).toBe(false)
  })

  it('leaves the battery unknown while the API can\'t tell, and never ends a stream before now', () => {
    const unknown = willItLast(now, startedAt, 60, Infinity)
    expect(unknown.batteryEnd).toBeNull()
    expect(unknown.short).toBe(false)
    expect(unknown.streamEnd).toBe(now)
    expect(unknown.span).toBeCloseTo(60_000 * 1.03)
  })

  it('formats a span', () => {
    expect(formatSpan(45 * 60_000)).toBe('45 min')
    expect(formatSpan(5 * 3_600_000)).toBe('5 h')
    expect(formatSpan(5 * 3_600_000 + 10 * 60_000)).toBe('5 h 10 min')
    expect(formatSpan(-1)).toBe('0 min')
  })
})

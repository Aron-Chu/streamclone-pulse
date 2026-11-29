import { describe, expect, it, vi } from 'vitest'
import type { DiscoveryDay } from '../src/lib/discoveryCatalogue'
import type { RankedMoment } from '../src/lib/discoveryRanked'
import {
  archiveCalendarDays, archiveDayLabel, archiveMomentDay,
  archiveMonthDays, archiveMonthName, archiveMonthRange, archiveMonths, archiveMonthsFor, archiveNights, archiveRows, archiveScopeParams,
  archiveSelectedMonth, archiveStreamerMonths, archiveMomentClock, readArchiveOrder,
  ARCHIVE_COMPARE_PAGES, archiveCompareMoment, archiveCompareScope, archiveNext, archiveRankWords, archiveSeeMore,
  archivePickState,
} from '../src/lib/momentsArchive'
import type { ArchiveMonthSummary } from '../src/lib/discoveryArchive'
import { normalizeRankedDiscovery } from '../src/lib/discoveryRanked'
import { NOV, v2Months, v2Page } from './fixtures/momentArchiveV2'

const measured = (day: string, chatMessages: number, extra: Partial<DiscoveryDay> = {}): DiscoveryDay => ({
  day, state: 'measured', coverage: 'partial', streams: 2, measuredStreamMinutes: 90, chatMessages, emoteUses: 10, detections: 3, ...extra,
})
const quiet = (day: string): DiscoveryDay => ({
  day, state: 'no_measurement', coverage: 'none', streams: 0, measuredStreamMinutes: 0, chatMessages: null, emoteUses: null, detections: null,
})
const row = (rank: number, at: string, extra: Partial<RankedMoment> = {}) => ({
  key: `k${rank}`, detectionId: `d${rank}`, rank, score: 10 - rank, at: Date.parse(at), login: `channel${rank}`, label: `Reaction ${rank}`,
  streamId: 's', offsetSeconds: 60, ...extra,
}) as unknown as RankedMoment

describe('archive months', () => {
  it('lists this server month and the three before it, each clipped to the certified days', () => {
    expect(archiveMonths('2026-11-27', '2026-10-28', '2026-11-27')).toEqual([
      { month: '2026-11', label: 'November', short: 'Nov', from: '2026-11-01', to: '2026-11-27' },
      { month: '2026-10', label: 'October', short: 'Oct', from: '2026-10-28', to: '2026-11-01' },
      { month: '2026-09', label: 'September', short: 'Sep', from: null, to: null },
      { month: '2026-08', label: 'August', short: 'Aug', from: null, to: null },
    ])
  })
  it('names the year only for a month in an earlier server year', () => {
    expect(archiveMonths('2027-01-05', '2026-12-01', '2027-01-05').map(month => month.label)).toEqual(['January', 'December 2026', 'November 2026', 'October 2026'])
  })
  it('keeps to the recent days History certifies, and gives no months when the dates cannot be checked', () => {
    const now = new Date('2026-11-27T12:00:00Z')
    const range = archiveMonthsFor(now, '2026-08-01', '2026-11-27')!
    expect(range.today).toBe('2026-11-27')
    expect(range.months.map(month => [month.month, month.from])).toEqual([['2026-11', '2026-11-01'], ['2026-10', '2026-10-28'], ['2026-09', null], ['2026-08', null]])
    expect(archiveMonthsFor(now, '2026-11-27', '2026-11-27')).toBeNull()
    expect(archiveMonthsFor(now, '2026-11-01', '2026-11-28')).toBeNull()
  })
  it('takes the archive’s own bounds on v2, with no 30-day cap', () => {
    const now = new Date('2026-11-27T12:00:00Z')
    const range = archiveMonthsFor(now, '2026-08-01', '2026-11-27', 2)!
    expect(range.months.map(month => [month.month, month.from, month.to])).toEqual([
      ['2026-11', '2026-11-01', '2026-11-27'], ['2026-10', '2026-10-01', '2026-11-01'], ['2026-09', '2026-09-01', '2026-10-01'], ['2026-08', '2026-08-01', '2026-09-01']])
    expect(archiveMonthsFor(now, '2026-08-01', '2026-11-28', 2)).toBeNull()
    expect(archiveMonthsFor(now, 'August', '2026-11-27', 2)).toBeNull()
    expect(archiveScopeParams(new URLSearchParams('view=history'), now, '2026-08-01', '2026-11-27', 2).get('month')).toBe('2026-11')
  })
  it('clips a month to the archive the way the ranked read does', () => {
    expect(archiveMonthRange('2026-08', '2026-08-04', '2026-11-27')).toEqual({ from: '2026-08-04', to: '2026-09-01' })
    expect(archiveMonthRange('2026-11', '2026-08-04', '2026-11-27')).toEqual({ from: '2026-11-01', to: '2026-11-27' })
    expect(archiveMonthRange('2026-07', '2026-08-04', '2026-11-27')).toBeNull()
    expect(archiveMonthRange('2026-13', '2026-08-04', '2026-11-27')).toBeNull()
  })
})

describe('archive selection in the URL', () => {
  const months = archiveMonths('2026-11-27', '2026-10-28', '2026-11-27')
  it('takes the day’s month, then the month, then the newest certified month', () => {
    expect(archiveSelectedMonth(new URLSearchParams('day=2026-10-30&month=2026-11'), months)).toBe('2026-10')
    expect(archiveSelectedMonth(new URLSearchParams('month=2026-10'), months)).toBe('2026-10')
    expect(archiveSelectedMonth(new URLSearchParams(), months)).toBe('2026-11')
    expect(archiveSelectedMonth(new URLSearchParams(), months.map(month => month.month === '2026-11' ? { ...month, from: null, to: null } : month))).toBe('2026-10')
  })
  it('turns a malformed month or day into no month, so the page names the problem instead of crashing', () => {
    for (const query of ['month=november', 'month=banana', 'month=2026-13', 'day=yesterday', 'day=2026-02-30', 'day=yesterday&month=2026-11']) {
      expect(archiveSelectedMonth(new URLSearchParams(query), months)).toBeNull()
    }
    // An empty value is no value, as before.
    expect(archiveSelectedMonth(new URLSearchParams('month=&day='), months)).toBe('2026-11')
  })
  it('reads on for a shared link’s moment past the loaded rows, and says when it is not there', () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({ detectionId: `dm_${index + 1}` }))
    expect(archivePickState(null, rows, true)).toBe('none')
    expect(archivePickState('dm_7', rows, true)).toBe('found')
    expect(archivePickState('dm_51', rows, true)).toBe('seek')
    expect(archivePickState('dm_51', [...rows, { detectionId: 'dm_51' }], true)).toBe('found')
    expect(archivePickState('dm_51', rows, false)).toBe('missing')
  })
  it('fills in the month before the first ranked read, and leaves a chosen month or day alone', () => {
    const now = new Date('2026-11-27T12:00:00Z')
    const plain = new URLSearchParams('view=history&category=Games')
    const filled = archiveScopeParams(plain, now, '2026-10-28', '2026-11-27')
    expect(filled.get('month')).toBe('2026-11')
    expect(filled.get('category')).toBe('Games')
    expect(plain.has('month')).toBe(false)
    const chosen = new URLSearchParams('view=history&day=2026-10-30')
    expect(archiveScopeParams(chosen, now, '2026-10-28', '2026-11-27')).toBe(chosen)
    expect(archiveScopeParams(plain, now, '2026-11-27', '2026-11-27')).toBe(plain)
  })
  it('reads Newest only when asked, Biggest otherwise', () => {
    expect(readArchiveOrder('newest')).toBe('newest')
    for (const value of [null, '', 'oldest', 'NEWEST']) expect(readArchiveOrder(value)).toBe('biggest')
  })
})

describe('archive month days', () => {
  it('gives every UTC day of the month the server’s state (v1), and no nights: v1 sends none', () => {
    const days = archiveMonthDays('2026-11', [measured('2026-11-02', 4000), quiet('2026-11-03'), measured('2026-11-04', 1000)], '2026-11-27')
    expect(days).toHaveLength(30)
    expect(days[0]).toEqual({ day: '2026-11-01', state: 'outside', chatMessages: null, peakChatPerMin: null, moments: null, night: false })
    expect(days[1]).toEqual({ day: '2026-11-02', state: 'measured', chatMessages: 4000, peakChatPerMin: null, moments: 3, night: false })
    expect(days[2]).toEqual({ day: '2026-11-03', state: 'no_measurement', chatMessages: null, peakChatPerMin: null, moments: null, night: false })
    expect(days[26]!.state).toBe('future')
    expect(days[29]!.state).toBe('future')
    expect(archiveNights(days).size).toBe(0)
  })
  it('draws the archive’s (v2) month from its first page: not archived is outside, never 0, and nights group by UTC day', () => {
    const data = normalizeRankedDiscovery(v2Page(NOV), NOV)
    const days = archiveCalendarDays('2026-11', { days: data.days!, nights: data.nights! }, '2026-11-27')
    expect(days).toHaveLength(30)
    expect(days[11]).toEqual({ day: '2026-11-12', state: 'measured', chatMessages: null, peakChatPerMin: 899, moments: 3, night: true })
    expect(days[1]).toEqual({ day: '2026-11-02', state: 'no_measurement', chatMessages: null, peakChatPerMin: null, moments: null, night: false })
    expect(days[0]).toMatchObject({ state: 'measured', moments: 0, peakChatPerMin: null })
    expect(days.slice(26).every(day => day.state === 'future')).toBe(true)
    expect([...archiveNights(days)]).toEqual(['2026-11-12'])
    const july = archiveCalendarDays('2026-07', { days: [{ day: '2026-07-31', state: 'not_archived', streams: null, measuredMinutes: null, moments: null, best: null }], nights: [] }, '2026-11-27')
    expect(july[30]).toEqual({ day: '2026-07-31', state: 'outside', chatMessages: null, peakChatPerMin: null, moments: null, night: false })
    expect(archiveCalendarDays('2026-11', undefined, '2026-11-27').filter(day => day.state === 'outside')).toHaveLength(26)
  })
  it('labels days and moments in UTC', () => {
    expect(archiveDayLabel('2026-11-02')).toBe('Nov 2')
    expect(archiveMomentDay({ at: Date.parse('2026-11-02T23:59:59Z') })).toBe('2026-11-02')
    expect(archiveMomentDay({ at: undefined as unknown as number })).toBeNull()
  })
})

describe('archive clocks', () => {
  it('names the month and writes a moment’s time in the reader’s zone, the date leading when it isn’t the UTC day', () => {
    expect(archiveMonthName('2026-11-12')).toBe('November')
    // ICU may put a narrow no-break space before AM/PM
    const clock = (at: string, day: string, zone: string) => archiveMomentClock(Date.parse(at), day, zone).replace(/\s/g, ' ')
    expect(clock('2026-11-12T22:23:45Z', '2026-11-12', 'UTC')).toBe('10:23 PM UTC')
    expect(clock('2026-11-12T13:28:00Z', '2026-11-12', 'America/Phoenix')).toBe('6:28 AM MST')
    // an evening moment west of Greenwich falls on the local day before its UTC day: the date leads
    expect(clock('2026-11-12T03:00:00Z', '2026-11-12', 'America/Phoenix')).toBe('Nov 11, 8:00 PM MST')
  })
})

describe('archive rows', () => {
  const items = [
    row(1, '2026-11-03T10:00:00Z', { displayName: 'Alpha', category: 'Just Chatting', topEmotes: [{ name: 'KEKW', count: 9 }] }),
    row(2, '2026-11-09T10:00:00Z', { category: 'Elden Ring' }),
    row(3, '2026-11-09T10:00:00Z', { category: 'Elden Ring', topEmotes: [{ name: 'Pog', count: 4 }] }),
  ]
  it('keeps the server’s rank for Biggest and sorts Newest by time, rank breaking ties', () => {
    expect(archiveRows(items, 'biggest', '').map(item => item.rank)).toEqual([1, 2, 3])
    expect(archiveRows(items, 'newest', '').map(item => item.rank)).toEqual([2, 3, 1])
    expect(items.map(item => item.rank)).toEqual([1, 2, 3])
  })
  it('searches the loaded rows by channel, name, game and emote, every word', () => {
    expect(archiveRows(items, 'biggest', 'alpha').map(item => item.rank)).toEqual([1])
    expect(archiveRows(items, 'biggest', 'elden').map(item => item.rank)).toEqual([2, 3])
    expect(archiveRows(items, 'biggest', 'elden pog').map(item => item.rank)).toEqual([3])
    expect(archiveRows(items, 'biggest', 'kekw').map(item => item.rank)).toEqual([1])
    expect(archiveRows(items, 'biggest', '  ').map(item => item.rank)).toEqual([1, 2, 3])
    expect(archiveRows(items, 'biggest', 'nobody')).toEqual([])
  })
})

describe('a picked streamer’s months', () => {
  const summary = (month: string, moments: number | null): ArchiveMonthSummary =>
    ({ month, state: moments === null ? 'no_measurement' : 'measured', archivedDays: 30, streams: 3, measuredMinutes: 400, moments })

  it('waits for the streamer’s availability', () => {
    expect(archiveStreamerMonths(undefined, '2026-11-27', '2026-08-01', '2026-11-27')).toBeNull()
  })

  it('lists only months with their moments, newest first, clipped to the archive', () => {
    expect(archiveStreamerMonths(v2Months() as ArchiveMonthSummary[], '2026-11-27', '2026-08-15', '2026-11-27')).toEqual([
      { month: '2026-11', label: 'November', short: 'Nov', from: '2026-11-01', to: '2026-11-27' },
      { month: '2026-09', label: 'September', short: 'Sep', from: '2026-09-01', to: '2026-10-01' },
      { month: '2026-08', label: 'August', short: 'Aug', from: '2026-08-15', to: '2026-09-01' },
    ])
  })

  it('keeps the newest four, names another year, and is empty when the streamer has none', () => {
    const months = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02'].map(month => summary(month, 4))
    expect(archiveStreamerMonths(months, '2026-02-20', '2025-10-01', '2026-02-20')!.map(item => item.label))
      .toEqual(['February', 'January', 'December 2025', 'November 2025'])
    expect(archiveStreamerMonths([summary('2026-11', 0), summary('2026-10', null)], '2026-11-27', '2026-08-01', '2026-11-27')).toEqual([])
  })
})

describe('phones: the moment first (board phone 4)', () => {
  const scope = { game: null, creator: null, query: '', where: 'November', day: false, newest: false }
  it('says the rank in the list’s own words, naming any filter', () => {
    expect(archiveRankWords(1, 69, scope)).toBe('#1 of 69 in November, by chat a minute')
    expect(archiveRankWords(3, 12, { ...scope, game: 'Just Chatting', where: 'Nov 2', day: true })).toBe('#3 of 12 Just Chatting moments on Nov 2, by chat a minute')
    expect(archiveRankWords(2, 5, { ...scope, query: 'pog', newest: true })).toBe('#2 of 5 matching “pog” in November, newest first')
    expect(archiveRankWords(1, 1, { ...scope, game: 'Just Chatting', where: 'Nov 2', day: true })).toBe('The only Just Chatting moment on Nov 2')
    expect(archiveRankWords(1, 1200, { ...scope, creator: 'caedrel' })).toBe(`#1 of ${(1200).toLocaleString()} moments from caedrel in November, by chat a minute`)
    // The against-usual ranking says so, as its pill does; it never claims chat a minute.
    expect(archiveRankWords(4, 69, { ...scope, top: true })).toBe('#4 of 69 in November, against usual')
  })

  it('walks the list in its order, names the rank it goes to, and stops at the end', () => {
    const rows = [row(1, '2026-11-02T20:00:00Z'), row(2, '2026-11-03T20:00:00Z'), row(3, '2026-11-04T20:00:00Z')]
    expect(archiveNext(rows, 'k1', false)).toEqual({ moment: rows[1], position: 2 })
    expect(archiveNext(rows, 'k2', true)).toEqual({ moment: rows[2], position: 3 })
    expect(archiveNext(rows, 'k3', false)).toBeNull()
    // Past the loaded rows, Next names the next place and waits for the server's next page.
    expect(archiveNext(rows, 'k3', true)).toEqual({ moment: null, position: 4 })
    expect(archiveNext(rows, 'missing', true)).toBeNull()
    // A filtered or searched list is walked as shown, not by the server's rank.
    const shown = [rows[2]!, rows[0]!]
    expect(archiveNext(shown, 'k3', false)).toEqual({ moment: rows[0], position: 2 })
  })

  it('offers the rest of the day only when one game’s link is the only match', () => {
    const facets = [{ count: 1 }, { count: 4 }, { count: 2 }]
    expect(archiveSeeMore(1, true, '', false, facets)).toBe(6)
    expect(archiveSeeMore(2, true, '', false, facets)).toBeNull()
    expect(archiveSeeMore(1, false, '', false, facets)).toBeNull()
    expect(archiveSeeMore(1, true, 'pog', false, facets)).toBeNull()
    expect(archiveSeeMore(1, true, '', true, facets)).toBeNull()
    expect(archiveSeeMore(1, true, '', false, [{ count: 1 }])).toBeNull()
  })
})

describe('Compare reads the other channel’s moment', () => {
  const at = Date.parse('2026-11-02T03:14:30Z')
  const wanted = { id: 'd2', login: 'channel2', at }
  const page = (items: RankedMoment[], nextCursor: string | null = null) => ({ items, nextCursor })

  it('reuses a loaded moment without a read', async () => {
    const loaded = [row(1, '2026-11-02T03:14:00Z'), row(2, '2026-11-02T03:14:00Z')]
    const read = vi.fn()
    await expect(archiveCompareMoment(wanted, loaded, read)).resolves.toBe(loaded[1])
    expect(read).not.toHaveBeenCalled()
  })

  it('reads that login’s UTC day through the v2 route and pages until the id turns up', async () => {
    const found = row(2, '2026-11-02T03:14:00Z')
    const read = vi.fn()
      .mockResolvedValueOnce(page([row(7, '2026-11-02T01:00:00Z'), row(8, '2026-11-02T02:00:00Z')], 'c1'))
      .mockResolvedValueOnce(page([found]))
    await expect(archiveCompareMoment(wanted, [], read)).resolves.toBe(found)
    const day = { from: '2026-11-02', to: '2026-11-03', creator: 'channel2', category: '', categoryMissing: false, sort: 'volume', version: 2, limit: 50 }
    expect(read.mock.calls).toEqual([[day, '', 1], [day, 'c1', 3]])
  })

  it('says nothing was found when the day has no such id, and stops paging', async () => {
    const read = vi.fn().mockResolvedValue(page([row(7, '2026-11-02T01:00:00Z')], 'more'))
    await expect(archiveCompareMoment(wanted, [], read)).resolves.toBeNull()
    expect(read).toHaveBeenCalledTimes(ARCHIVE_COMPARE_PAGES)
    expect(archiveCompareScope('Not A Login!', at)).toBeNull()
    await expect(archiveCompareMoment({ ...wanted, login: 'Not A Login!' }, [], read)).resolves.toBeNull()
  })

  it('passes a failed read on, so the card keeps the first chart and says so', async () => {
    const read = vi.fn().mockRejectedValue(new Error('offline'))
    await expect(archiveCompareMoment(wanted, [], read)).rejects.toThrow('offline')
  })
})

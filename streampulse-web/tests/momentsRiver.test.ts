import { afterEach, describe, expect, it, vi } from 'vitest'
import { ARCHIVE_UNKNOWN_GAME, type ArchiveCalendarDay, type ArchiveWindowMinute } from '../src/lib/discoveryArchive'
import type { RankedDiscovery, RankedFacet, RankedMoment } from '../src/lib/discoveryRanked'
import {
  RIVER_BEST_LIMIT, RIVER_DAY_LIMIT, pickerCells, pickerScale, riverAddDays, riverDayInfo, riverDayLabel, riverDayMeta, riverDayName, riverDayScope,
  riverGameShort, riverGameSlots, riverLine, riverLiveGame, riverLiveOrder, riverLinePath, riverLinePeak, riverMarkLabel, riverMomentDay, riverMonthBusiest, riverMonthDays,
  riverMonthPeak, riverMonthScope, riverMonths, riverStartMark, riverTickWidth, riverValidDay,
} from '../src/lib/momentsRiver'

const fetchRankedDiscovery = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/discoveryRanked', async importActual => ({ ...(await importActual<typeof import('../src/lib/discoveryRanked')>()), fetchRankedDiscovery }))
const { RiverStore, riverScopeKey } = await import('../src/hooks/useRiverReads')

// Synthetic: every login and count here is made up.
const measured = (day: string, moments: number, chatPerMin: number | null = null): ArchiveCalendarDay => ({
  day, state: 'measured', streams: 2, measuredMinutes: 100, moments,
  best: chatPerMin == null ? null : { id: `dm_${day}`, login: 'fixturealpha', displayName: 'FixtureAlpha', at: Date.parse(`${day}T03:00:00Z`), chatPerMin },
})
const gap = (day: string): ArchiveCalendarDay => ({ day, state: 'no_measurement', streams: 0, measuredMinutes: 0, moments: null, best: null })

describe('the river’s months and days', () => {
  it('lists months newest first from today back to the archive’s first', () => {
    expect(riverMonths('2026-08-15', '2026-11-28')).toEqual(['2026-11', '2026-10', '2026-09', '2026-08'])
    expect(riverMonths('2026-11-28', '2026-11-01')).toEqual([])
    expect(riverMonths('nope', '2026-11-28')).toEqual([])
  })

  it('lists a month’s days newest first, none after today or before the archive', () => {
    const november = riverMonthDays('2026-11', '2026-08-15', '2026-11-28')
    expect(november[0]).toBe('2026-11-28')
    expect(november.at(-1)).toBe('2026-11-01')
    expect(november).toHaveLength(28)
    const august = riverMonthDays('2026-08', '2026-08-15', '2026-11-28')
    expect([august[0], august.at(-1), august.length]).toEqual(['2026-08-31', '2026-08-15', 17])
  })

  it('validates and adds UTC days', () => {
    expect(riverValidDay('2026-02-30')).toBe(false)
    expect(riverValidDay('2026-11-28')).toBe(true)
    expect(riverAddDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('the reads it makes', () => {
  it('reads a month inside the archive’s bounds, its 10 biggest, with the game when one is picked', () => {
    expect(riverMonthScope('2026-11', '2026-08-15', '2026-11-28', '', '')).toEqual({ from: '2026-11-01', to: '2026-11-28', creator: '', category: '', categoryMissing: false, sort: 'volume', version: 2, limit: RIVER_BEST_LIMIT })
    expect(riverMonthScope('2026-08', '2026-08-15', '2026-11-28', '509658', 'fixturealpha')).toMatchObject({ from: '2026-08-15', to: '2026-09-01', categoryId: '509658', creator: 'fixturealpha' })
    expect(riverMonthScope('2026-12', '2026-08-15', '2026-11-28', '', '')).toBeNull()
  })

  it('reads one day at a time, biggest or newest first', () => {
    expect(riverDayScope('2026-11-27', 'newest', 'none', '')).toEqual({ from: '2026-11-27', to: '2026-11-28', creator: '', category: '', categoryMissing: false, sort: 'newest', version: 2, limit: RIVER_DAY_LIMIT, categoryId: 'none' })
    expect(riverDayScope('2026-11-27', 'biggest', '', '').sort).toBe('volume')
  })
})

describe('what a day says', () => {
  const calendar = [measured('2026-11-26', 12, 1400), gap('2026-11-25'), measured('2026-11-24', 0)]
  it('takes its state from the month’s read; the archive’s end and later aren’t archived; unread days wait', () => {
    expect(riverDayInfo('2026-11-28', calendar, '2026-11-28').state).toBe('not_archived')
    expect(riverDayInfo('2026-11-26', calendar, '2026-11-28')).toMatchObject({ state: 'measured', moments: 12 })
    expect(riverDayInfo('2026-11-25', calendar, '2026-11-28').state).toBe('no_measurement')
    expect(riverDayInfo('2026-11-20', calendar, '2026-11-28').state).toBe('pending')
    expect(riverDayInfo('2026-11-20', undefined, '2026-11-28').state).toBe('pending')
  })

  it('names Today and Yesterday, any other day by its date', () => {
    expect(riverDayName('2026-11-28', '2026-11-28')).toEqual({ name: 'Today', date: 'Sat 28 Nov' })
    expect(riverDayName('2026-11-27', '2026-11-28').name).toBe('Yesterday')
    expect(riverDayName('2026-11-02', '2026-11-28')).toEqual({ name: 'Mon 2 Nov', date: null })
    expect(riverDayLabel('2026-11-28')).toBe('Sat 28 Nov')
  })

  it('says its count and biggest from the server, and with a search only what was loaded', () => {
    const info = riverDayInfo('2026-11-26', calendar, '2026-11-28')
    expect(riverDayMeta(info, null, '')).toBe('12 moments · biggest 1,400 by FixtureAlpha')
    expect(riverDayMeta(info, { shown: 2, items: 12, more: false }, 'kekw')).toBe('2 of 12 moments match')
    expect(riverDayMeta(info, { shown: 1, items: 20, more: true }, 'kekw')).toBe('1 match among the first 20 loaded')
    expect(riverDayMeta(riverDayInfo('2026-11-24', calendar, '2026-11-28'), null, '')).toBe('No moments')
    expect(riverDayMeta(riverDayInfo('2026-11-20', calendar, '2026-11-28'), null, '')).toBe('')
  })

  it('labels the phone’s month bar from the mark you’re on', () => {
    expect(riverMarkLabel('live', '2026-11-28')).toBe('Live now')
    expect(riverMarkLabel('2026-10', '2026-11-28')).toBe('October')
    expect(riverMarkLabel('2026-11-27', '2026-11-28')).toBe('Yesterday')
  })

  it('opens on a link’s day or month only inside the archive', () => {
    expect(riverStartMark(new URLSearchParams('day=2026-11-12'), '2026-08-15', '2026-11-28')).toBe('2026-11-12')
    expect(riverStartMark(new URLSearchParams('day=2026-08-01'), '2026-08-15', '2026-11-28')).toBeNull()
    expect(riverStartMark(new URLSearchParams('month=2026-08'), '2026-08-15', '2026-11-28')).toBe('2026-08')
    expect(riverStartMark(new URLSearchParams('month=2026-12'), '2026-08-15', '2026-11-28')).toBeNull()
  })

  it('puts a moment in its UTC day', () => {
    expect(riverMomentDay(Date.parse('2026-11-27T23:59:00Z'))).toBe('2026-11-27')
    expect(riverMomentDay(undefined)).toBeNull()
  })
})

describe('the calendar and the rail', () => {
  it('starts each month on Monday', () => {
    expect(pickerCells('2026-11')).toMatchObject({ lead: 6 })
    expect(pickerCells('2026-11').days).toHaveLength(30)
    expect(pickerCells('2026-06')).toMatchObject({ lead: 0 })
  })

  it('sizes a day’s line by its peak against the month’s, never under 0.3', () => {
    expect(pickerScale(null, 100)).toBe(0)
    expect(pickerScale(5, 100)).toBe(0.3)
    expect(pickerScale(100, 100)).toBe(1)
    const month = [measured('2026-11-26', 12, 1400), measured('2026-11-25', 40, 900), gap('2026-11-24')]
    expect(riverMonthPeak(month)).toBe(1400)
    expect(riverMonthBusiest(month)).toBe(40)
    expect(riverMonthPeak(undefined)).toBe(0)
  })

  it('sizes a tick by the day’s count, at least 6 px', () => {
    expect(riverTickWidth(0, 40)).toBe(0)
    expect(riverTickWidth(1, 400)).toBe(6)
    expect(riverTickWidth(40, 40)).toBe(92)
  })
})

describe('cards', () => {
  const minute = (chat: number | null): ArchiveWindowMinute => (chat == null ? { state: 'not_recorded' } : { state: 'measured', chat, emotes: 1, top: [] }) as ArchiveWindowMinute
  it('draws the chat line from the window, broken where a minute wasn’t measured', () => {
    expect(riverLine(undefined)).toBeNull()
    const values = riverLine([minute(10), minute(40), minute(null), minute(20), minute(30)])
    expect(values).toEqual([10, 40, null, 20, 30])
    expect(riverLinePath(values!, 200, 56).line.match(/M/g)).toHaveLength(2)
    expect(riverLinePeak(values!)).toEqual({ x: 25, y: (6 / 56) * 100 })
    expect(riverLinePeak([null, 0])).toBeNull()
  })

  it('gives the four biggest games a colour, by the server’s counts', () => {
    const facet = (categoryId: string | undefined, count: number): RankedFacet => ({ category: categoryId ?? '', categoryMissing: !categoryId, count, artwork: null, ...(categoryId ? { categoryId } : {}) })
    const slots = riverGameSlots([facet('1', 5), facet(undefined, 99), facet('2', 9), facet('3', 1), facet('4', 7), facet('5', 3)])
    expect([...slots]).toEqual([['2', 0], ['4', 1], ['1', 2], ['5', 3]])
  })

  it('finds a live moment’s game by its name among the archive’s games', () => {
    const facets: RankedFacet[] = [
      { category: 'Just Chatting', categoryMissing: false, count: 40, artwork: null, categoryId: '509658' },
      { category: 'Minecraft', categoryMissing: false, count: 2, artwork: null, categoryId: '27471' },
      { category: 'minecraft ', categoryMissing: false, count: 9, artwork: null, categoryId: '27471b' },
      { category: '', categoryMissing: true, count: 5, artwork: null },
    ]
    expect(riverLiveGame({ category: 'Just Chatting' }, facets)).toBe('509658')
    expect(riverLiveGame({ category: ' just chatting' }, facets)).toBe('509658')
    expect(riverLiveGame({ category: 'Minecraft' }, facets)).toBe('27471b')
    expect(riverLiveGame({ category: 'Fortnite' }, facets)).toBeNull()
    expect(riverLiveGame({}, facets)).toBe(ARCHIVE_UNKNOWN_GAME)
    expect(riverLiveGame({ category: '  ' }, facets)).toBe(ARCHIVE_UNKNOWN_GAME)
    expect(riverLiveGame({ category: 'Fortnite', categoryId: '33214' }, facets)).toBe('33214')
    expect(riverLiveGame({ category: 'Just Chatting' }, [])).toBeNull()
  })

  it('orders Live now by the page’s order: Newest by time, Biggest by the card’s × with the newer first among equals', () => {
    const rows = [
      { key: 'a', at: 1_000, lift: 2.5 }, { key: 'b', at: 4_000, lift: null }, { key: 'c', at: 3_000, lift: 21 },
      { key: 'd', at: 2_000, lift: 2.5 }, { key: 'e', at: 5_000, lift: 4.5 },
    ]
    const keys = (order: 'biggest' | 'newest') => riverLiveOrder(rows, order, row => row.lift).map(row => row.key)
    expect(keys('newest')).toEqual(['e', 'b', 'c', 'd', 'a'])
    expect(keys('biggest')).toEqual(['c', 'e', 'd', 'a', 'b'])
    expect(rows.map(row => row.key)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('shortens a game to its initials', () => {
    expect(riverGameShort('Just Chatting')).toBe('JC')
    expect(riverGameShort('Grand Theft Auto V')).toBe('GTA')
    expect(riverGameShort('Minecraft')).toBe('MIN')
    expect(riverGameShort(null)).toBe('?')
  })
})

describe('the river’s reads', () => {
  afterEach(() => fetchRankedDiscovery.mockReset())
  const page = (items: Partial<RankedMoment>[], nextCursor: string | null): RankedDiscovery => ({ schemaVersion: 2, items, nextCursor } as unknown as RankedDiscovery)
  const scope = riverDayScope('2026-11-27', 'biggest', '', '')

  it('reads a scope once, keeps it, and reads the next page on with its ranks', async () => {
    fetchRankedDiscovery.mockResolvedValueOnce(page([
      { key: 'a', detectionId: 'a', rank: 1, score: 3 }, { key: 'b', detectionId: 'b', rank: 2, score: 2 },
    ], 'c1')).mockResolvedValueOnce(page([{ key: 'c', detectionId: 'c', rank: 3, score: 1 }], null))
    const store = new RiverStore()
    store.request(scope, 'day')
    store.request(scope, 'day')
    expect(fetchRankedDiscovery).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('ready'))
    store.loadMore(scope, 'day')
    expect(fetchRankedDiscovery).toHaveBeenLastCalledWith(scope, expect.any(AbortSignal), 'c1', 3)
    await vi.waitFor(() => expect(store.get(scope)?.more).toBe(false))
    expect(store.get(scope)?.items.map(item => item.key)).toEqual(['a', 'b', 'c'])
    expect(store.get(scope)?.cursor).toBeNull()
    expect(store.getKey(riverScopeKey(scope))).toBe(store.get(scope))
  })

  it('keeps visible rows and starts from page one when the server invalidates the cursor', async () => {
    const first = page([{ key: 'old' }], 'expired')
    fetchRankedDiscovery.mockResolvedValueOnce(first)
      .mockRejectedValueOnce({ kind: 'bad_request', status: 400, code: 'invalid_cursor' })
      .mockResolvedValueOnce(page([{ key: 'new' }], null))
    const store = new RiverStore()
    store.request(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('ready'))
    store.loadMore(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.cursor).toBeNull())
    expect(store.get(scope)?.items).toEqual(first.items)
    store.retry(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.items[0]?.key).toBe('new'))
    expect(fetchRankedDiscovery).toHaveBeenLastCalledWith(scope, expect.any(AbortSignal))
  })

  it('keeps the first page when a cursor page comes from a different snapshot', async () => {
    const first = page([{ key: 'a', detectionId: 'a', rank: 1, score: 4 }], 'c1')
    const next = page([{ key: 'b', detectionId: 'b', rank: 2, score: 3 }], null)
    fetchRankedDiscovery.mockResolvedValueOnce({ ...first, asOf: '2026-11-27T12:00:00Z' })
      .mockResolvedValueOnce({ ...next, asOf: '2026-11-27T12:00:01Z' })
    const store = new RiverStore()
    store.request(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('ready'))
    store.loadMore(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.error).toBeTruthy())
    expect(store.get(scope)?.items).toEqual(first.items)
    expect(store.get(scope)?.cursor).toBe('c1')
  })

  it('says a failed read plainly and reads it again only on Try again', async () => {
    fetchRankedDiscovery.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(page([{ key: 'a' }], null))
    const store = new RiverStore()
    store.request(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('error'))
    expect(store.get(scope)?.error).toBe('Couldn’t load these moments.')
    store.request(scope, 'day')
    expect(fetchRankedDiscovery).toHaveBeenCalledTimes(1)
    store.retry(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('ready'))
  })

  it('hides an answer for other archive dates than the ones checked', async () => {
    const answer = (start: string): RankedDiscovery => ({ ...page([{ key: 'a' }], null), schemaVersion: 2, indexedRetentionStart: start, certifiedThroughExclusive: '2026-11-28', certificateGeneration: null } as unknown as RankedDiscovery)
    fetchRankedDiscovery.mockResolvedValueOnce(answer('2026-07-01')).mockResolvedValueOnce(answer('2026-08-15'))
    const store = new RiverStore({ start: '2026-08-15', through: '2026-11-28', generation: null })
    store.request(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('error'))
    expect(store.get(scope)?.items).toEqual([])
    expect(store.get(scope)?.error).toBe('These moments didn’t match the archive’s checked dates, so they’re hidden. Try again.')
    store.retry(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('ready'))
    expect(store.get(scope)?.items.map(item => item.key)).toEqual(['a'])
  })

  it('discards a whole snapshot when a continuation reports a receding archive', async () => {
    const start = '2026-08-15'
    const month = riverMonthScope('2026-11', start, '2026-11-28', '', '')!
    const answer = (items: Partial<RankedMoment>[], cursor: string | null, through: string | null): RankedDiscovery =>
      ({ ...page(items, cursor), schemaVersion: 2, indexedRetentionStart: through ? start : null, certifiedThroughExclusive: through, certificateGeneration: null })
    fetchRankedDiscovery.mockResolvedValueOnce(answer([{ key: 'old' }], 'stale-cursor', '2026-11-29'))
      .mockImplementationOnce((_scope, signal) => new Promise(() => {
        signal?.addEventListener('abort', aborted)
      }))
      .mockResolvedValueOnce(answer([], null, '2026-11-28'))
    const aborted = vi.fn()
    const store = new RiverStore({ start, through: '2026-11-28', generation: null })
    store.request(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('ready'))
    store.request(month, 'month')
    store.loadMore(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)).toBeUndefined())
    expect(store.get(month)).toBeUndefined()
    expect(aborted).toHaveBeenCalledOnce()
    store.request(scope, 'day')
    expect(fetchRankedDiscovery).toHaveBeenCalledTimes(3)
  })

  it('counts month reads apart from day rows', async () => {
    fetchRankedDiscovery.mockResolvedValue(page([], null))
    const store = new RiverStore()
    const month = riverMonthScope('2026-11', '2026-08-15', '2026-11-28', '', '')!
    store.request(scope, 'day')
    await vi.waitFor(() => expect(store.get(scope)?.status).toBe('ready'))
    expect(store.monthVersion).toBe(0)
    store.request(month, 'month')
    await vi.waitFor(() => expect(store.get(month)?.status).toBe('ready'))
    expect(store.monthVersion).toBe(2)
    store.dispose()
    expect(store.get(month)).toBeUndefined()
  })
})

import { describe, expect, it, vi } from 'vitest'
import {
  appendRankedPage, fetchRankedDiscovery, normalizeRankedDiscovery, readHistoryRankedScope, readRankedScope, type RankedScope,
} from '../src/lib/discoveryRanked'
import { archiveMinuteOf, archiveMinuteWindow, archiveNightDays, archiveNightMinutes, archiveStreamerPrefix, readArchiveStreamers } from '../src/lib/discoveryArchive'
import { ARCHIVE_EMPTY_MESSAGE, normalizeRankedAvailability } from '../src/lib/discoveryAvailability'
import { momentUsualBadge } from '../src/lib/momentComparison'
import { NOV, V2_NOW, v2Archive, v2Availability, v2BareItem, v2Item, v2Page, v2Streamer, v2Streamers, v2Window } from './fixtures/momentArchiveV2'

// A v1 page (the 30-day certified contract), as discoveryRanked.test.ts builds it.
const v1Scope: RankedScope = { from: '2026-09-13', to: '2026-09-14', creator: '', category: '', categoryMissing: false, sort: 'volume' }
function rankedFixture(rank = 1) {
  return { schemaVersion: 1, state: 'ready', scope: 'indexed_completed_public_irc_streams', ...v1Scope, login: undefined,
    category: null, sort: 'volume', asOf: '2026-09-13T12:00:00Z', rankingVersion: 'synthetic-v1', indexedRetentionStart: '2026-08-16',
    indexedRetentionAttestedAt: '2026-09-13T11:59:00Z', certifiedThroughExclusive: '2026-09-14', certificateGeneration: 1,
    facets: [{ category: 'Games', categoryMissing: false, count: 2, artwork: null }],
    items: [{ id: `dm_${rank.toString(16).padStart(32, '0')}`, login: 'creator', streamId: 'stream1', offsetSeconds: rank * 60,
      at: Date.parse('2026-09-13T10:00:00Z'), label: `Reaction ${rank}`, category: 'Games', categorySource: 'measured_segment',
      chatPerMin: 5 - rank, emotesPerMin: 2, source: 'stored_irc', revision: 1, rank, score: 5 - rank, rankingVersion: 'synthetic-v1',
      scoreExplanation: 'Synthetic measured reaction score', categoryMissing: false }], nextCursor: rank === 1 ? 'cursor-one' : null,
    coverage: { state: 'partial', scope: 'time_and_creator_completed_broadcasts_only', indexedStreams: 2, measuredMinutes: 80 },
    eligibility: { scope: 'time_creator_category_before_pagination', totalDetections: 5, rankedDetections: 2, excludedDetections: 3 },
    freshness: 'ready', projectionUpdatedAt: '2026-09-13T11:00:00Z', dataThrough: '2026-09-13T11:00:00Z' }
}

const read = (body: unknown, scope: RankedScope = NOV, firstRank = 1) => normalizeRankedDiscovery(body, scope, firstRank)

describe('archive (v2) ranked page', () => {
  it('reads the archive’s rows, days, nights and games in the shared shape', () => {
    const data = read(v2Page(NOV))
    expect(data).toMatchObject({ schemaVersion: 2, sort: 'volume', from: '2026-11-01', to: '2026-11-27', categoryId: null,
      indexedRetentionStart: '2026-08-01', certifiedThroughExclusive: '2026-11-27', certificateGeneration: null, freshness: 'ready',
      coverage: { state: 'partial', scope: 'moment_archive', indexedStreams: 12, measuredMinutes: 4000 },
      eligibility: { scope: 'moment_archive', totalDetections: 5, rankedDetections: 3, excludedDetections: 2 } })
    expect(data.archive).toEqual(v2Archive())
    const [first] = data.items
    expect(first).toMatchObject({ detectionId: v2Item(1).id, rank: 1, score: 899, chatPerMin: 899, emotesPerMin: 60, login: 'fixturealpha',
      displayName: 'FixtureAlpha', categoryId: '509658', category: 'Just Chatting', vodId: '2300000001', vodOffsetSeconds: 5000,
      clipId: 'FixtureClip1', clipUrl: 'https://clips.twitch.tv/FixtureClip1', scoreExplanation: 'Chat messages in the peak minute', evidenceAsOf: '2026-11-27T12:00:00Z',
      usual: { chatPerMin: 300, emotesPerMin: 20, chatMultiplier: 2.9, emoteMultiplier: 3, baselineMinutes: 45 } })
    expect(first!.topEmotes?.map(emote => emote.name)).toEqual(['KEKW', 'Pog'])
    expect(first!.window).toHaveLength(21)
    expect(first!.window![10]).toEqual({ state: 'measured', chat: 899, emotes: 60, top: [
      { name: 'KEKW', provider: '7tv', imageUrl: 'https://cdn.7tv.app/emote/fixture-kekw/1x.webp', count: 30 }, { name: 'Pog', provider: 'bttv', count: 12 }] })
    expect(data.days).toHaveLength(26)
    expect(data.days!.find(entry => entry.day === '2026-11-12')).toMatchObject({ state: 'measured', moments: 3, best: { chatPerMin: 899 } })
    expect(data.days!.find(entry => entry.day === '2026-11-02')).toEqual({ day: '2026-11-02', state: 'no_measurement', streams: 0, measuredMinutes: 0, moments: null, best: null })
    expect(data.nights).toEqual([{ at: v2Item(1).at, channels: 6, moments: [{ id: v2Item(1).id, login: 'fixturealpha', chatPerMin: 899 }] }])
    expect(data.facets).toEqual([
      { category: 'Just Chatting', categoryMissing: false, count: 2, artwork: null, categoryId: '509658' },
      { category: 'Unknown', categoryMissing: true, count: 1, artwork: null }])
  })

  it('reads a moment with no usual, no video, and unrecorded or out-of-stream minutes, and never turns a gap into 0', () => {
    const [bare] = read(v2Page(NOV, [v2BareItem(1)])).items
    expect(bare!.usual).toBeUndefined()
    expect(bare!.vodId).toBeUndefined(); expect(bare!.vodOffsetSeconds).toBeUndefined()
    expect(bare!.clipId).toBeUndefined(); expect(bare!.clipUrl).toBeUndefined()
    expect(bare!.window!.map(minute => minute.state).filter(state => state !== 'measured')).toEqual(['outside_stream', 'outside_stream', 'outside_stream', 'not_recorded', 'not_recorded'])
    const window = archiveMinuteWindow(bare!.window!)
    expect(window.slots[0]).toEqual({ relative: -10, state: 'outside', chatPerMin: null })
    expect(window.slots[7]).toEqual({ relative: -3, state: 'unmeasured', chatPerMin: null })
    expect(window.slots[10]).toMatchObject({ relative: 0, state: 'measured', chatPerMin: 899 })
    expect(window.measuredMinutes).toBe(16)
    expect(momentUsualBadge(bare!.usual)).toBeNull()
  })

  // The exact bytes Go's MomentArchiveMinute marshals for a measured minute with no top emotes:
  // pinned by the backend's TestMomentArchiveMinuteWireOmitsEmptyTop.
  const GO_MEASURED_NO_TOP = '{"state":"measured","chat":7,"emotes":0}'

  it('keeps the chart when a measured minute the backend sent without top has no top emotes', () => {
    const window = v2Window(899) as Array<Record<string, unknown>>
    window[4] = JSON.parse(GO_MEASURED_NO_TOP)
    window[13] = { state: 'not_recorded' }
    const [item] = read(v2Page(NOV, [v2Item(1, { window })])).items
    expect(item!.window).toHaveLength(21)
    expect(item!.window![4]).toEqual({ state: 'measured', chat: 7, emotes: 0, top: [] })
    expect(item!.window![13]).toEqual({ state: 'not_recorded' })
    const chart = archiveMinuteWindow(item!.window!)
    expect(chart.slots[4]).toMatchObject({ relative: -6, state: 'measured', chatPerMin: 7 })
    expect(chart.slots[13]).toEqual({ relative: 3, state: 'unmeasured', chatPerMin: null })
    expect(chart.slots[10]).toMatchObject({ state: 'measured', chatPerMin: 899 })
  })

  it('still refuses a measured minute with a malformed count or top, whatever the empty-top rule allows', () => {
    for (const bad of [
      { state: 'measured', chat: -1, emotes: 0 },
      { state: 'measured', chat: 7 },
      { state: 'measured', chat: 7, emotes: 0, top: null },
      { state: 'measured', chat: 7, emotes: 0, top: 'KEKW' },
      { state: 'measured', chat: 7, emotes: 0, top: [[0, 1], [0, 1], [0, 1], [0, 1]] },
      { state: 'measured', chat: 7.5, emotes: 0 },
      { state: 'gap' },
    ]) {
      const window = v2Window(899) as Array<Record<string, unknown>>
      window[4] = bad
      const [item] = read(v2Page(NOV, [v2Item(1, { window })])).items
      expect(item!.window, JSON.stringify(bad)).toBeUndefined()
    }
  })

  it('leaves out an optional field that does not check out, and reads no field the archive does not send', () => {
    const odd = v2Item(1, { usual: { ...v2Item(1).usual, basis: 'made_up' }, clipUrl: 'https://example.com/FixtureClip1', vodId: 'v123',
      categoryId: 'abc', window: v2Window(5), boxArtUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/1-{width}x{height}.jpg',
      profileImageUrl: 'https://static-cdn.jtvnw.net/jtv_user_pictures/x.png', kind: 'emote_burst', comparison: { chat: { multiplier: 9 } } })
    const moment = read(v2Page(NOV, [odd])).items[0] as unknown as Record<string, unknown>
    for (const field of ['usual', 'clipId', 'clipUrl', 'vodId', 'vodOffsetSeconds', 'categoryId', 'window', 'boxArtUrl', 'profileImageUrl', 'comparison', 'reactionSignal']) {
      expect(moment[field], field).toBeUndefined()
    }
    expect(moment.chatPerMin).toBe(899)
    const zero = read(v2Page(NOV, [v2Item(1, { usual: { ...v2Item(1).usual, chatMultiplier: 0, emoteMultiplier: undefined } })])).items[0]!
    expect(zero.usual).toEqual({ chatPerMin: 300, emotesPerMin: 20, baselineMinutes: 45 })
  })

  it('reads Newest, whose score is the time', () => {
    const scope = { ...NOV, sort: 'newest' as const }
    const late = v2Item(1, { score: v2Item(2).at, chatPerMin: 400, window: v2Window(400) }), early = v2Item(2, { score: v2Item(1).at, at: v2Item(1).at, offsetSeconds: 9000, chatPerMin: 500, window: v2Window(500) })
    Object.assign(late, { at: v2Item(2).at })
    const data = read(v2Page(scope, [late, early]), scope)
    expect(data.sort).toBe('newest')
    expect(data.items.map(item => item.chatPerMin)).toEqual([400, 500])
    expect(() => read(v2Page(scope, [early, late]), scope)).toThrow(/could not be verified/)
  })

  it('fails closed on the other contract, a changed echo, broken order or a misplaced calendar', () => {
    const good = v2Page(NOV)
    expect(() => read(rankedFixture(), NOV)).toThrow(/could not be verified/)
    expect(() => normalizeRankedDiscovery(good, v1Scope)).toThrow(/could not be verified/)
    for (const change of [
      { sort: 'top' }, { categoryId: '509658' }, { login: 'someoneelse' }, { from: '2026-11-02' }, { scope: 'indexed_completed_public_irc_streams' },
      { archive: { ...v2Archive(), freshness: 'fresh' } }, { totals: { moments: 1, ranked: 3 } }, { coverage: { state: 'none', streams: 12, measuredMinutes: 4000 } },
      { items: [v2Item(2), v2Item(1)] }, { items: [v2Item(1, { score: 5 })] }, { items: [v2Item(1, { at: Date.parse('2026-11-27T00:00:00Z') })] },
      { items: [v2Item(1), v2Item(2, { id: v2Item(1).id })] }, { items: [v2Item(1, { login: 'Not A Login' })] },
      { days: undefined }, { nights: undefined }, { categories: undefined }, { days: good.days!.slice(1) },
      { nextCursor: 'more', items: [] },
    ]) expect(() => read({ ...good, ...change }), JSON.stringify(change)).toThrow(/could not be verified/)
    // A day the archive does not hold must say so, never pass as a quiet day.
    const october = { ...NOV, from: '2026-07-31', to: '2026-08-02' }
    const days = [{ day: '2026-07-31', state: 'no_measurement', streams: 0, measuredMinutes: 0, moments: null, best: null },
      { day: '2026-08-01', state: 'no_measurement', streams: 0, measuredMinutes: 0, moments: null, best: null }]
    expect(() => read(v2Page(october, [], { days, totals: { moments: 0, ranked: 0 } }), october)).toThrow(/could not be verified/)
    expect(read(v2Page(october, [], { totals: { moments: 0, ranked: 0 } }), october).days![0]!.state).toBe('not_archived')
  })

  it('reads the clip frame only with a clip and only from Twitch’s image hosts', () => {
    const frame = 'https://clips-media-assets2.twitch.tv/fixture-frame-480x272.jpg'
    expect(read(v2Page(NOV, [v2Item(1, { clipThumbnailUrl: frame })])).items[0]!.clipThumbnailUrl).toBe(frame)
    for (const over of [{ clipThumbnailUrl: 'https://example.com/frame.jpg' }, { clipThumbnailUrl: 'http://static-cdn.jtvnw.net/frame.jpg' },
      { clipThumbnailUrl: frame, clipId: undefined, clipUrl: undefined }]) {
      expect(read(v2Page(NOV, [v2Item(1, over)])).items[0]!.clipThumbnailUrl, JSON.stringify(over)).toBeUndefined()
    }
  })

  it('picks the unknown game with categoryId=none, whose rows carry no game', () => {
    const unknown = { ...NOV, categoryId: 'none' }
    const { categoryId: _id, category: _name, ...item } = v2Item(1)
    const data = read(v2Page(unknown, [item]), unknown)
    expect(data).toMatchObject({ categoryId: 'none', categoryMissing: true, category: 'Unknown' })
    expect(() => read(v2Page(unknown, [v2Item(1)]), unknown)).toThrow(/could not be verified/)
    expect(readHistoryRankedScope(new URLSearchParams('month=2026-11&categoryId=none'), V2_NOW, '2026-08-01', '2026-11-27', 2).categoryId).toBe('none')
  })

  it('keeps a day’s best only when its score is the volume score', () => {
    const days = v2Page(NOV).days!.map(day => day.best ? { ...day, best: { ...day.best, score: 899 } } : day)
    expect(read(v2Page(NOV, undefined, { days })).days!.find(day => day.day === '2026-11-12')!.best).toMatchObject({ chatPerMin: 899 })
    const off = days.map(day => day.best ? { ...day, best: { ...day.best, score: 2.9 } } : day)
    expect(read(v2Page(NOV, undefined, { days: off })).days!.find(day => day.day === '2026-11-12')!.best).toBeNull()
  })

  it('reads top on one channel as the server’s multiplier, rounded to 2 places, and refuses a row without one', () => {
    const top = { ...NOV, sort: 'top' as const, creator: 'fixturealpha' }
    const row = (rank: number, multiplier: number | undefined) => v2Item(rank, { score: multiplier == null ? 1 : Math.round(multiplier * 100) / 100,
      usual: { ...v2Item(rank).usual, chatMultiplier: multiplier } })
    const page = (items: unknown[]) => v2Page(top, items, { rankingVersion: 'channel_multiplier_v1' })
    const data = read(page([row(1, 4.256), row(2, 2.9)]), top)
    expect(data.items.map(item => item.score)).toEqual([4.26, 2.9])
    expect(data.items[0]!.scoreExplanation).toBe('Peak chat against this stream’s earlier average')
    expect(() => read(page([row(1, undefined)]), top)).toThrow(/could not be verified/)
    expect(() => read(page([v2Item(1, { score: 9 })]), top)).toThrow(/could not be verified/)
  })

  it('orders top rows by their raw scores even when the visible multipliers tie', () => {
    const top = { ...NOV, sort: 'top' as const, creator: 'fixturealpha' }
    const at = Date.parse('2026-11-12T10:00:00Z')
    const first = v2Item(1, { at, score: 4.124, usual: { ...v2Item(1).usual, chatMultiplier: 4.12 } })
    const second = v2Item(2, { at: at + 5 * 3_600_000, score: 4.121, usual: { ...v2Item(2).usual, chatMultiplier: 4.12 } })
    const rankingVersion = 'channel_multiplier_v1'
    const together = read(v2Page(top, [first, second], { rankingVersion }), top)
    expect(together.items.map(item => [item.score, item.usual?.chatMultiplier])).toEqual([[4.124, 4.12], [4.121, 4.12]])
    const initial = read(v2Page(top, [first], { rankingVersion, nextCursor: 'next' }), top)
    const continuation = read(v2Page(top, [second], { rankingVersion }, 2), top, 2)
    expect(appendRankedPage(initial, continuation).items).toEqual(together.items)
    expect(() => read(v2Page(top, [{ ...first, score: 4.126 }], { rankingVersion }), top)).toThrow(/could not be verified/)
  })

  it('drops a night that breaks shape, since a night only draws a ring', () => {
    const nights = [{ at: v2Item(1).at, channels: 4, moments: [] }, { at: v2Item(1).at + 1, channels: 9, moments: [] }, ...v2Page(NOV).nights!]
    expect(read(v2Page(NOV, undefined, { nights })).nights).toHaveLength(1)
  })

  it('appends a cursor page to the first page’s snapshot, and refuses another snapshot or a mixed contract', () => {
    const first = read(v2Page(NOV, [v2Item(1), v2Item(2)], { nextCursor: 'next-1' }))
    const second = read(v2Page(NOV, [v2Item(3)], {}, 3), NOV, 3)
    expect(second.days).toBeUndefined()
    const joined = appendRankedPage(first, second)
    expect(joined.items.map(item => item.rank)).toEqual([1, 2, 3])
    expect(joined.days).toHaveLength(26)
    expect(joined.nextCursor).toBeNull()
    expect(() => read(v2Page(NOV, [v2Item(3)], { days: [] }, 3), NOV, 3)).toThrow()
    expect(() => appendRankedPage(first, { ...second, asOf: '2026-11-27T12:05:00Z' })).toThrow()
    expect(() => appendRankedPage(first, first)).toThrow()
    expect(() => appendRankedPage(first, normalizeRankedDiscovery(rankedFixture(2), v1Scope, 2))).toThrow()
  })
})

describe('archive nights', () => {
  it('groups the server’s night minutes by UTC day and keeps its channel count, counting nothing', () => {
    const at = Date.parse('2026-11-12T23:59:00Z')
    const nights = [{ at, channels: 7, moments: [] }, { at: Date.parse('2026-11-13T00:00:00Z'), channels: 5, moments: [] }]
    expect([...archiveNightDays(nights)]).toEqual(['2026-11-12', '2026-11-13'])
    expect(archiveNightMinutes(nights).get(at)).toBe(7)
    expect(archiveMinuteOf(at + 59_999)).toBe(at)
    expect(archiveMinuteOf(undefined)).toBeNull()
  })
})

describe('× usual', () => {
  it('shows only the server’s multiplier, chat first unless the moment is an emote one', () => {
    expect(momentUsualBadge({ chatMultiplier: 2.9, emoteMultiplier: 3 })).toMatchObject({ series: 'chat', label: 'Chat' })
    expect(momentUsualBadge({ chatMultiplier: 2.9, emoteMultiplier: 3 }, 'emotes')).toMatchObject({ series: 'emotes' })
    expect(momentUsualBadge({ emoteMultiplier: 3 })).toMatchObject({ series: 'emotes' })
    expect(momentUsualBadge({ chatMultiplier: 0.5 })).toBeNull()
    expect(momentUsualBadge(undefined)).toBeNull()
  })
})

describe('archive (v2) availability', () => {
  it('takes the archive’s bounds and months, with no certificate to age out', () => {
    const read = normalizeRankedAvailability(v2Availability())
    expect(read).toMatchObject({ schemaVersion: 2, certifiedFrom: '2026-08-01', certifiedThroughExclusive: '2026-11-27', certificateGeneration: null,
      verifiedAt: '2026-11-27T12:00:00Z', login: '', days: [] })
    expect(read.months!.map(month => month.month)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11'])
    expect(read.archive).toEqual(v2Archive())
    expect(normalizeRankedAvailability(v2Availability({ login: 'fixturealpha' }), 'fixturealpha').login).toBe('fixturealpha')
  })
  it('reads an archive with no settled day yet as an empty answer, not a failure, in each shape the sweep leaves', () => {
    for (const archive of [
      // Never swept.
      v2Archive({ from: null, throughExclusive: null, sweptAt: null, freshness: 'stale' }),
      // Swept with no streams yet: no start, an end.
      v2Archive({ from: null, throughExclusive: '2026-11-27' }),
      // Swept while its first streams settle: the end is before the first full day.
      v2Archive({ from: '2026-11-27', throughExclusive: '2026-11-26' }),
      v2Archive({ from: '2026-11-27', throughExclusive: '2026-11-27' }),
    ]) {
      const read = normalizeRankedAvailability(v2Availability({ archive, months: [] }))
      expect(read, JSON.stringify(archive)).toMatchObject({ schemaVersion: 2, certifiedFrom: '', certifiedThroughExclusive: '', months: [], archive })
    }
    // Months for an archive with no settled day, or a start with no end, are still broken answers.
    expect(() => normalizeRankedAvailability(v2Availability({ archive: v2Archive({ from: null, throughExclusive: '2026-11-27' }) }))).toThrow(/could not be verified/)
    expect(() => normalizeRankedAvailability(v2Availability({ archive: v2Archive({ throughExclusive: null }), months: [] }))).toThrow(/could not be verified/)
    expect(ARCHIVE_EMPTY_MESSAGE).toMatch(/no settled days yet/)
  })
  it('rejects a broken archive answer', () => {
    for (const change of [
      { scope: 'indexed_completed_public_irc_streams' }, { state: 'warming' }, { login: 'someoneelse' }, { serverToday: '2026-11-26' },
      { archive: v2Archive({ throughExclusive: '2026-11-28' }) }, { archive: v2Archive({ sweptAt: null }) },
      { months: v2Availability().months.slice(1) }, { months: v2Availability().months.slice(0, 3) },
      { months: v2Availability().months.map(month => month.month === '2026-10' ? { ...month, moments: 0 } : month) },
    ]) expect(() => normalizeRankedAvailability(v2Availability(change)), JSON.stringify(change)).toThrow(/could not be verified/)
  })
})

describe('archive (v2) URL scope', () => {
  const history = (query: string) => readHistoryRankedScope(new URLSearchParams(query), V2_NOW, '2026-08-01', '2026-11-27', 2)
  it('reads a month or a day inside the archive with no 30-day cap, Biggest or Newest, and a game by id', () => {
    expect(history('month=2026-08')).toEqual({ from: '2026-08-01', to: '2026-09-01', creator: '', category: '', categoryMissing: false, sort: 'volume', version: 2 })
    expect(history('month=2026-11&order=newest').sort).toBe('newest')
    expect(history('day=2026-11-12&categoryId=509658')).toMatchObject({ from: '2026-11-12', to: '2026-11-13', categoryId: '509658' })
    expect(history('month=2026-11')).toMatchObject({ from: '2026-11-01', to: '2026-11-27' })
  })
  it('sends sort=top to the server as asked, so its not-calibrated gate answers it', () => {
    expect(history('month=2026-11&sort=top').sort).toBe('top')
    expect(() => history('month=2026-11&sort=hot')).toThrow(/Biggest or Newest/)
  })
  it('asks for the game again on a v1 name filter, and refuses a month or day outside the archive', () => {
    expect(() => history('month=2026-11&category=Games')).toThrow(/game again/)
    expect(() => history('month=2026-11&categoryId=abc')).toThrow(/valid game/)
    expect(() => history('month=2026-07')).toThrow(/archive covers 2026-08-01 through 2026-11-26/)
    expect(() => history('day=2026-11-27')).toThrow(/archive covers/)
    expect(() => readHistoryRankedScope(new URLSearchParams('categoryId=509658'), V2_NOW, '2026-08-01', '2026-11-27', 1)).toThrow(/game again/)
  })
  it('gives Explore the game id on v2 and keeps the name filter on v1', () => {
    const explore = (query: string, version: 1 | 2) => readRankedScope(new URLSearchParams(query), V2_NOW, '2026-08-01', '2026-11-27', version)
    expect(explore('categoryId=509658', 2)).toMatchObject({ version: 2, categoryId: '509658', sort: 'volume' })
    expect(() => explore('category=Games', 2)).toThrow(/game again/)
    expect(explore('category=Games', 1)).toMatchObject({ category: 'Games' })
    expect(explore('category=Games', 1).version).toBeUndefined()
  })
})

describe('archive (v2) request', () => {
  it('sends each server only its own filters', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(v2Page({ ...NOV, categoryId: '509658', limit: 1 }, [v2Item(1)]))))
    try {
      await fetchRankedDiscovery({ ...NOV, categoryId: '509658', limit: 1 }, new AbortController().signal)
      const url = new URL(String(spy.mock.calls[0]![0]))
      expect(url.pathname).toBe('/v1/public/discovery/ranked')
      expect(Object.fromEntries(url.searchParams)).toEqual({ from: '2026-11-01', to: '2026-11-27', sort: 'volume', limit: '1', categoryId: '509658' })
    } finally { spy.mockRestore() }
  })
})

describe('archive streamer search (GET /ranked/streamers)', () => {
  it('takes 2 to 25 of a-z, 0-9 or _ as the prefix, lowercased and trimmed', () => {
    expect(archiveStreamerPrefix(' FiX ')).toBe('fix')
    expect(archiveStreamerPrefix('a_1')).toBe('a_1')
    expect(archiveStreamerPrefix('x'.repeat(25))).toBe('x'.repeat(25))
    for (const text of ['', 'f', 'x'.repeat(26), 'fix ture', 'fix-ture', 'KEKW!', 'élan']) expect(archiveStreamerPrefix(text)).toBeNull()
  })

  it('reads the channels, most moments first, with the display name only where the archive has one', () => {
    const answer = readArchiveStreamers(v2Streamers('fixture', { more: true }), 'fixture')
    expect(answer.prefix).toBe('fixture')
    expect(answer.more).toBe(true)
    expect(answer.archive).toEqual(v2Archive())
    expect(answer.streamers).toEqual([
      { login: 'fixturealpha', displayName: 'FixtureAlpha', moments: 142, firstMonth: '2026-09', lastMonth: '2026-11' },
      { login: 'fixturebeta', moments: 9, firstMonth: '2026-11', lastMonth: '2026-11' },
      { login: 'fixturegamma', displayName: 'Fixture_Gamma', moments: 9, firstMonth: '2026-08', lastMonth: '2026-09' },
    ])
    expect(readArchiveStreamers(v2Streamers('zz'), 'zz').streamers).toEqual([])
  })

  it('accepts no channels before the first sweep, and nothing else then', () => {
    const unswept = v2Archive({ from: null, throughExclusive: null, sweptAt: null, freshness: 'stale' })
    expect(readArchiveStreamers(v2Streamers('fixture', { archive: unswept, streamers: [] }), 'fixture').streamers).toEqual([])
    expect(() => readArchiveStreamers(v2Streamers('fixture', { archive: unswept }), 'fixture')).toThrow('could not be verified')
  })

  it.each([
    ['an answer for other text', v2Streamers('fixt'), 'fixture'],
    ['a channel that does not start with the text', v2Streamers('fixture', { streamers: [v2Streamer('quietcaster', 3)] }), 'fixture'],
    ['fewer moments first', v2Streamers('fixture', { streamers: [v2Streamer('fixturebeta', 9), v2Streamer('fixturealpha', 142)] }), 'fixture'],
    ['a tie out of login order', v2Streamers('fixture', { streamers: [v2Streamer('fixturegamma', 9), v2Streamer('fixturebeta', 9)] }), 'fixture'],
    ['a repeated channel', v2Streamers('fixture', { streamers: [v2Streamer('fixturebeta', 9), v2Streamer('fixturebeta', 9)] }), 'fixture'],
    ['a month before the archive', v2Streamers('fixture', { streamers: [v2Streamer('fixturebeta', 9, '2026-07')] }), 'fixture'],
    ['a month after it', v2Streamers('fixture', { streamers: [v2Streamer('fixturebeta', 9, '2026-11', '2026-12')] }), 'fixture'],
    ['months in the wrong order', v2Streamers('fixture', { streamers: [v2Streamer('fixturebeta', 9, '2026-11', '2026-09')] }), 'fixture'],
    ['no moments', v2Streamers('fixture', { streamers: [v2Streamer('fixturebeta', 0)] }), 'fixture'],
    ['more than 8', v2Streamers('fixture', { streamers: Array.from({ length: 9 }, (_, i) => v2Streamer(`fixture${i}`, 20 - i)) }), 'fixture'],
    ['a missing more', v2Streamers('fixture', { more: undefined }), 'fixture'],
    ['another scope', v2Streamers('fixture', { scope: 'indexed_completed_public_irc_streams' }), 'fixture'],
    ['a broken archive block', v2Streamers('fixture', { archive: v2Archive({ freshness: 'fresh' }) }), 'fixture'],
  ])('refuses %s', (_name, body, prefix) => {
    expect(() => readArchiveStreamers(body, prefix)).toThrow('The streamer search answer could not be verified.')
  })
})

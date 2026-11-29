/**
 * Synthetic Moments archive (schemaVersion 2) answers, shaped from the backend's
 * field notes of 27 Nov. Every channel, id, clip and count here is made up; none
 * of it is production data.
 */
import type { RankedScope } from '../../src/lib/discoveryRanked'

export const V2_AS_OF = '2026-11-27T12:00:00Z'
export const V2_NOW = new Date(V2_AS_OF)
const DAY = 86_400_000
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const v2Archive = (over: Record<string, unknown> = {}) => ({
  from: '2026-08-01', throughExclusive: '2026-11-27', sweptAt: '2026-11-27T06:00:00Z', freshness: 'ready',
  selection: 'top3_per_stream_v1', detectorVersion: 'detector-fixture-1', ...over,
})

/** Aug to Nov 2026, oldest first: the months the archive's bounds span. */
export const v2Months = () => [
  { month: '2026-08', state: 'measured', archivedDays: 31, streams: 40, measuredMinutes: 9000, moments: 120 },
  { month: '2026-09', state: 'measured', archivedDays: 30, streams: 38, measuredMinutes: 8800, moments: 114 },
  { month: '2026-10', state: 'no_measurement', archivedDays: 31, streams: 0, measuredMinutes: 0, moments: null },
  { month: '2026-11', state: 'measured', archivedDays: 26, streams: 20, measuredMinutes: 5000, moments: 60 },
]

export const v2Availability = (over: Record<string, unknown> = {}) => ({
  schemaVersion: 2, state: 'ready', scope: 'moment_archive', asOf: V2_AS_OF, serverToday: '2026-11-27', login: null,
  archive: v2Archive(), months: v2Months(), ...over,
})

/** The page's emote dictionary; a window minute's top pairs index into it. */
export const v2Emotes = () => [
  { name: 'KEKW', provider: '7tv', imageUrl: 'https://cdn.7tv.app/emote/fixture-kekw/1x.webp' },
  { name: 'Pog', provider: 'bttv' },
]

/** 21 measured minutes around a peak of `peak` chat a minute. */
export const v2Window = (peak: number) => Array.from({ length: 21 }, (_, index) => index === 10
  ? { state: 'measured', chat: peak, emotes: 60, top: [[0, 30], [1, 12]] }
  : { state: 'measured', chat: Math.max(1, Math.round(peak / 3) - Math.abs(index - 10)), emotes: 10, top: [[1, 2]] })

export const NOV: RankedScope = { from: '2026-11-01', to: '2026-11-27', creator: '', category: '', categoryMissing: false, sort: 'volume', version: 2 }
const PEAK_AT = Date.parse('2026-11-12T03:00:00Z')

/** One archived moment, Biggest order: score = chatPerMin = 900 − rank. */
export function v2Item(rank: number, over: Record<string, unknown> = {}) {
  const chatPerMin = 900 - rank
  return {
    id: `dm_${rank.toString(16).padStart(32, '0')}`, rank, score: chatPerMin, login: 'fixturealpha', displayName: 'FixtureAlpha',
    streamId: 'stream-fixture-1', at: PEAK_AT + rank * 25 * 60_000, offsetSeconds: 3600 + rank * 1500, label: 'Chat spike',
    categoryId: '509658', category: 'Just Chatting', chatPerMin, emotesPerMin: 60,
    topEmotes: [{ name: 'KEKW', provider: '7tv', imageUrl: 'https://cdn.7tv.app/emote/fixture-kekw/1x.webp', count: 30 }, { name: 'Pog', provider: 'bttv', count: 12 }],
    vodId: '2300000001', vodOffsetSeconds: 3500 + rank * 1500, clipId: `FixtureClip${rank}`, clipUrl: `https://clips.twitch.tv/FixtureClip${rank}`,
    usual: { chatPerMin: 300, emotesPerMin: 20, chatMultiplier: 2.9, emoteMultiplier: 3, baselineMinutes: 45, basis: 'stream_average_before_peak' },
    window: v2Window(chatPerMin), ...over,
  }
}

/**
 * The bare minimum the archive may send for a moment: no usual (baseline not
 * ready), no VOD and no clip, and a window with unrecorded minutes and minutes
 * before the stream started.
 */
export function v2BareItem(rank: number) {
  const { usual: _usual, vodId: _vod, vodOffsetSeconds: _offset, clipId: _clip, clipUrl: _url, ...item } = v2Item(rank)
  const window = v2Window(item.chatPerMin) as Array<Record<string, unknown>>
  for (const index of [0, 1, 2]) window[index] = { state: 'outside_stream' }
  for (const index of [7, 13]) window[index] = { state: 'not_recorded' }
  return { ...item, window }
}

/** Every day of the scope: the 12th measured with its best moment, the rest measured quietly or not measured. */
export function v2Days(scope: Pick<RankedScope, 'from' | 'to'>, archive = v2Archive()) {
  const length = (Date.parse(scope.to) - Date.parse(scope.from)) / DAY
  return Array.from({ length }, (_, index) => {
    const date = day(Date.parse(scope.from) + index * DAY)
    if (date < archive.from || date >= archive.throughExclusive) return { day: date, state: 'not_archived', streams: null, measuredMinutes: null, moments: null, best: null }
    if (date === '2026-11-12') return { day: date, state: 'measured', streams: 4, measuredMinutes: 600, moments: 3,
      best: { id: v2Item(1).id, login: 'fixturealpha', displayName: 'FixtureAlpha', at: v2Item(1).at, chatPerMin: 899 } }
    if (index % 2) return { day: date, state: 'no_measurement', streams: 0, measuredMinutes: 0, moments: null, best: null }
    return { day: date, state: 'measured', streams: 2, measuredMinutes: 200, moments: 0, best: null }
  })
}

/** One night, in the minute the first moment peaked. */
export const v2Nights = () => [{ at: v2Item(1).at, channels: 6, moments: [{ id: v2Item(1).id, login: 'fixturealpha', chatPerMin: 899 }] }]
export const v2Categories = () => [{ categoryId: '509658', category: 'Just Chatting', count: 2 }, { categoryId: null, category: null, count: 1 }]

/** A ranked page. firstRank 1 carries days, nights and categories; a cursor page leaves them out. */
export function v2Page(scope: RankedScope, items: unknown[] = [v2Item(1), v2Item(2)], over: Record<string, unknown> = {}, firstRank = 1) {
  const sort = scope.sort ?? 'top'
  return {
    schemaVersion: 2, state: 'ready', scope: 'moment_archive', archive: v2Archive(),
    from: scope.from, to: scope.to, sort, login: scope.creator || null, categoryId: scope.categoryId ?? null,
    asOf: V2_AS_OF, rankingVersion: sort === 'newest' ? 'newest_v1' : 'volume_v1',
    totals: { moments: 5, ranked: 3 }, coverage: { state: 'partial', streams: 12, measuredMinutes: 4000 },
    items, emotes: v2Emotes(), nextCursor: null,
    ...(firstRank === 1 ? { days: v2Days(scope), nights: v2Nights(), categories: v2Categories() } : {}),
    ...over,
  }
}

/** One channel in the archive search's answer (GET /ranked/streamers), shaped from the backend's contract of 27 Nov. */
export const v2Streamer = (login: string, moments: number, firstMonth = '2026-08', lastMonth = '2026-11', displayName?: string) =>
  ({ login, ...(displayName ? { displayName } : {}), moments, firstMonth, lastMonth })

/** The made-up channels the search knows, most moments first, then login. */
export const v2StreamerList = () => [
  v2Streamer('fixturealpha', 142, '2026-09', '2026-11', 'FixtureAlpha'),
  v2Streamer('fixturebeta', 9, '2026-11', '2026-11'),
  v2Streamer('fixturegamma', 9, '2026-08', '2026-09', 'Fixture_Gamma'),
  v2Streamer('quietcaster', 3, '2026-08', '2026-08'),
]

/** The archive search's answer for a prefix: up to 8 of the known channels that start with it. */
export function v2Streamers(prefix: string, over: Record<string, unknown> = {}) {
  return {
    schemaVersion: 2, state: 'ready', scope: 'moment_archive', asOf: V2_AS_OF, prefix, archive: v2Archive(),
    streamers: v2StreamerList().filter(streamer => streamer.login.startsWith(prefix)).slice(0, 8), more: false, ...over,
  }
}

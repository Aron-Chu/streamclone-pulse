import { fromHubMoment, validVodId } from './discoveryMoments'
import type { RankedDiscovery, RankedFacet, RankedMoment, RankedScope } from './discoveryRanked'
import type { MomentMinuteWindow } from './momentMinuteWindow'

/**
 * The Moments archive contract (schemaVersion 2, from the backend's field notes of
 * 27 Nov): a permanent archive of the top 3 moments of every settled stream, read
 * through the same two routes as v1. The shared normalizers branch on the version
 * here, so History and Explore read either server.
 *
 * Every figure is the server's (F8): nothing here ranks a moment, computes × usual,
 * or turns an unrecorded minute into a zero. Required fields that break the contract
 * fail the whole page closed; optional fields are typed one by one, and one that
 * doesn't check out is left out, as the server leaves out what it doesn't know.
 */

export interface ArchiveBlock {
  /** First UTC day held in full; null until the first sweep. */
  from: string | null
  /** Streams that started before this UTC day are archived; null until the first sweep. */
  throughExclusive: string | null
  sweptAt: string | null
  freshness: 'ready' | 'stale'
  selection: string
  detectorVersion: string
}

/** The stream's earlier average, as the server sends it. The multipliers are the server's division, never the page's. */
export interface ArchiveUsual {
  chatPerMin: number
  emotesPerMin: number
  chatMultiplier?: number
  emoteMultiplier?: number
  baselineMinutes: number
}

export interface ArchiveEmote { name: string; provider: string; imageUrl?: string }

/** One minute of the ±10 around the peak. not_recorded is a gap, never 0. */
export type ArchiveWindowMinute =
  | { state: 'measured'; chat: number; emotes: number; top: Array<ArchiveEmote & { count: number }> }
  | { state: 'not_recorded' }
  | { state: 'outside_stream' }

export interface ArchiveBest { id: string; login: string; displayName?: string; at: number; chatPerMin: number }

export interface ArchiveCalendarDay {
  day: string
  state: 'measured' | 'no_measurement' | 'not_archived'
  streams: number | null
  measuredMinutes: number | null
  moments: number | null
  best: ArchiveBest | null
}

/** A whole-site night: five or more channels peaked in the same UTC minute (the server's count). */
export interface ArchiveNight { at: number; channels: number; moments: Array<{ id: string; login: string; chatPerMin: number }> }

export interface ArchiveMonthSummary {
  month: string
  state: 'measured' | 'no_measurement'
  archivedDays: number
  streams: number
  measuredMinutes: number
  moments: number | null
}

/** The month's strip: the first page's days and nights for a month range. */
export interface ArchiveCalendar { days: ArchiveCalendarDay[]; nights: ArchiveNight[] }

/** Rows per ranked read; the server allows 1–50. */
export const ARCHIVE_READ_LIMIT = 50
export const ARCHIVE_WINDOW_MINUTES = 21
export const ARCHIVE_PEAK_INDEX = 10
/** The archive's ranked range is 1 to 31 UTC days. */
export const ARCHIVE_MAX_RANGE_DAYS = 31

const DAY_MS = 86_400_000
const MINUTE_MS = 60_000
const object = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const archiveValidDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && utcDay(Date.parse(v)) === v
const instant = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(v)
  && archiveValidDay(v.slice(0, 10)) && Number.isFinite(Date.parse(v))
const momentId = (v: unknown): v is string => typeof v === 'string' && /^dm_[a-f0-9]{32}$/.test(v)
const twitchLogin = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9_]{1,25}$/.test(v)
const streamIdentifier = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 220 && !/[\s\u0000-\u001f]/.test(v)
export const archiveCategoryId = (v: unknown): v is string => typeof v === 'string' && /^\d{1,20}$/.test(v)
/** The archive's game filter value for moments whose game is unknown (the null/null bucket in categories). */
export const ARCHIVE_UNKNOWN_GAME = 'none'
/** A game filter the archive reads: a category id, or none for the unknown game. */
export const archiveGameFilterValue = (v: unknown): v is string => v === ARCHIVE_UNKNOWN_GAME || archiveCategoryId(v)
/** Twitch's own image hosts, the only ones a clip frame may come from (the backend's rule). */
const twitchImage = (v: unknown): v is string => typeof v === 'string' && v.length <= 2048 && /^https:\/\/(static-cdn\.jtvnw\.net|clips-media-assets2\.twitch\.tv)\/[^\s]+$/.test(v)
const https = (v: unknown): v is string => typeof v === 'string' && v.length <= 2048 && /^https:\/\/[^\s]+$/.test(v)
const bad = (): never => { throw new Error('The moments answer could not be verified. Reload to try again.') }

/** The shared archive block, or null when it breaks the contract. */
export function readArchiveBlock(value: unknown): ArchiveBlock | null {
  const a = object(value)
  const from = a.from ?? null, through = a.throughExclusive ?? null, swept = a.sweptAt ?? null
  // Before a first full day settles, a swept archive can say where its sweep reached with no start yet (no streams),
  // or a start after that point (its first streams still settling): both are an empty archive, not a broken answer.
  if ((from !== null && !archiveValidDay(from)) || (through !== null && !archiveValidDay(through)) || (from !== null && through === null)
    || (swept !== null && !instant(swept))
    || (a.freshness !== 'ready' && a.freshness !== 'stale') || (swept === null && a.freshness !== 'stale')
    || !text(a.selection, 100) || !text(a.detectorVersion, 200)) return null
  return { from: from as string | null, throughExclusive: through as string | null, sweptAt: swept as string | null,
    freshness: a.freshness, selection: a.selection, detectorVersion: a.detectorVersion }
}

/** One channel the archive search found (GET /v1/public/discovery/ranked/streamers). */
export interface MomentArchiveStreamer {
  /** Lowercase; passed unchanged as `login` to availability and ranked. */
  login: string
  /** The latest display name the archive holds; absent when there is none. */
  displayName?: string
  /** Archived moments inside the archive's bounds: the sum of this login's availability months. */
  moments: number
  /** YYYY-MM (UTC): the first and last month with one of those moments. */
  firstMonth: string
  lastMonth: string
}

/** The archive search's answer for one login prefix. */
export interface MomentArchiveStreamersResponse {
  schemaVersion: 2
  state: 'ready'
  scope: 'moment_archive'
  asOf: string
  /** The prefix as matched, lowercased: an answer for older text is dropped. */
  prefix: string
  archive: ArchiveBlock
  /** Up to 8: most moments first, then login in byte order. Empty when nothing matches, or before the first sweep. */
  streamers: MomentArchiveStreamer[]
  /** More channels match than are listed. */
  more: boolean
}

/** The most channels one search answer lists. */
export const ARCHIVE_STREAMERS_MAX = 8

/** The search box's text as the route's prefix: 2 to 25 of a-z, 0-9 or _, lowercased. Null for text it can't take. */
export function archiveStreamerPrefix(value: string): string | null {
  const prefix = value.trim().toLowerCase()
  return /^[a-z0-9_]{2,25}$/.test(prefix) ? prefix : null
}

const yearMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)

/** The archive search's answer, or a throw when it breaks the contract (a wrong prefix, order, bound or field). */
export function readArchiveStreamers(value: unknown, prefix: string): MomentArchiveStreamersResponse {
  const invalid = (): never => { throw new Error('The streamer search answer could not be verified.') }
  const body = object(value)
  if (body.schemaVersion !== 2 || body.state !== 'ready' || body.scope !== 'moment_archive' || !instant(body.asOf)
    || body.prefix !== prefix || typeof body.more !== 'boolean' || !Array.isArray(body.streamers) || body.streamers.length > ARCHIVE_STREAMERS_MAX) return invalid()
  const archive = readArchiveBlock(body.archive)
  if (!archive) return invalid()
  // A streamer's months sit inside the archive's own: from its first month to the month before its end.
  const first = archive.from?.slice(0, 7) ?? null
  const last = archive.throughExclusive ? utcDay(Date.parse(archive.throughExclusive) - DAY_MS).slice(0, 7) : null
  if ((!first || !last) && body.streamers.length) return invalid()
  const streamers = (body.streamers as unknown[]).map((entry, index, all): MomentArchiveStreamer => {
    const s = object(entry)
    if (!twitchLogin(s.login) || !s.login.startsWith(prefix) || !count(s.moments) || s.moments < 1
      || !yearMonth(s.firstMonth) || !yearMonth(s.lastMonth) || s.firstMonth > s.lastMonth || s.firstMonth < first! || s.lastMonth > last!
      || (s.displayName !== undefined && !text(s.displayName, 100))) return invalid()
    const before = index ? object(all[index - 1]) : null
    // Most moments first, then login in byte order; a repeat breaks the order too.
    if (before && !((before.moments as number) > s.moments || (before.moments === s.moments && (before.login as string) < s.login))) return invalid()
    return { login: s.login, ...(s.displayName !== undefined ? { displayName: s.displayName as string } : {}), moments: s.moments, firstMonth: s.firstMonth, lastMonth: s.lastMonth }
  })
  return { schemaVersion: 2, state: 'ready', scope: 'moment_archive', asOf: body.asOf, prefix, archive, streamers, more: body.more }
}

/** The availability route's months, oldest first, one per month from the archive's first day to its last. */
export function readArchiveMonths(value: unknown, archive: ArchiveBlock): ArchiveMonthSummary[] | null {
  if (!Array.isArray(value)) return null
  if (!archive.from || !archive.throughExclusive || archive.from >= archive.throughExclusive) return value.length === 0 ? [] : null
  const first = archive.from.slice(0, 7)
  const last = utcDay(Date.parse(archive.throughExclusive) - DAY_MS).slice(0, 7)
  const months: ArchiveMonthSummary[] = []
  let expected = first
  for (const entry of value) {
    const m = object(entry)
    if (m.month !== expected || (m.state !== 'measured' && m.state !== 'no_measurement') || !count(m.archivedDays) || m.archivedDays < 1 || m.archivedDays > 31
      || !count(m.streams) || !count(m.measuredMinutes) || (m.state === 'measured' ? !count(m.moments) : m.moments !== null)) return null
    months.push({ month: m.month, state: m.state, archivedDays: m.archivedDays, streams: m.streams, measuredMinutes: m.measuredMinutes, moments: m.moments as number | null })
    expected = new Date(Date.UTC(Number(expected.slice(0, 4)), Number(expected.slice(5, 7)), 1)).toISOString().slice(0, 7)
  }
  return months.length && months[months.length - 1]!.month === last ? months : null
}

function readEmote(value: unknown): ArchiveEmote | null {
  const e = object(value)
  if (!text(e.name, 100) || !text(e.provider, 40)) return null
  return { name: e.name, provider: e.provider, ...(https(e.imageUrl) ? { imageUrl: e.imageUrl } : {}) }
}

/** The 21 minutes around the peak, with each minute's top emotes resolved from the page's dictionary. Left out when any minute breaks shape. */
function readWindow(value: unknown, emotes: ReadonlyArray<ArchiveEmote | null>, chatPerMin: number): ArchiveWindowMinute[] | undefined {
  if (!Array.isArray(value) || value.length !== ARCHIVE_WINDOW_MINUTES) return undefined
  const minutes: ArchiveWindowMinute[] = []
  for (const entry of value) {
    const w = object(entry)
    if (w.state === 'not_recorded' || w.state === 'outside_stream') { minutes.push({ state: w.state }); continue }
    // The backend leaves out an empty `top`: a measured minute with no top emotes still has its counts.
    const sentTop = w.top === undefined ? [] : w.top
    if (w.state !== 'measured' || !count(w.chat) || !count(w.emotes) || !Array.isArray(sentTop) || sentTop.length > 3) return undefined
    const top = sentTop.flatMap(pair => {
      if (!Array.isArray(pair) || pair.length !== 2 || !count(pair[0]) || !count(pair[1])) return []
      const emote = emotes[pair[0]]
      return emote ? [{ ...emote, count: pair[1] }] : []
    })
    minutes.push({ state: 'measured', chat: w.chat, emotes: w.emotes, top })
  }
  // The peak is the moment's own minute: measured, with the row's own count.
  const peak = minutes[ARCHIVE_PEAK_INDEX]!
  return peak.state === 'measured' && peak.chat === chatPerMin ? minutes : undefined
}

function readUsual(value: unknown): ArchiveUsual | undefined {
  if (value === undefined) return undefined
  const u = object(value)
  if (!finite(u.chatPerMin) || u.chatPerMin < 0 || !finite(u.emotesPerMin) || u.emotesPerMin < 0 || !count(u.baselineMinutes) || u.baselineMinutes < 1
    || u.basis !== 'stream_average_before_peak') return undefined
  const multiplier = (v: unknown) => finite(v) && v > 0 ? v : undefined
  const chatMultiplier = multiplier(u.chatMultiplier), emoteMultiplier = multiplier(u.emoteMultiplier)
  return { chatPerMin: u.chatPerMin, emotesPerMin: u.emotesPerMin, baselineMinutes: u.baselineMinutes,
    ...(chatMultiplier != null ? { chatMultiplier } : {}), ...(emoteMultiplier != null ? { emoteMultiplier } : {}) }
}

function readBest(value: unknown): ArchiveBest | null {
  const b = object(value)
  // score is always the volume score (= chatPerMin), whatever the page's sort.
  if (!momentId(b.id) || !twitchLogin(b.login) || !count(b.at) || !count(b.chatPerMin) || (b.score !== undefined && b.score !== b.chatPerMin)) return null
  return { id: b.id, login: b.login, at: b.at, chatPerMin: b.chatPerMin, ...(text(b.displayName, 100) ? { displayName: b.displayName } : {}) }
}

/** One entry per requested UTC day, in order. A day outside the archive is not_archived, never 0. */
function readDays(value: unknown, scope: RankedScope, archive: ArchiveBlock): ArchiveCalendarDay[] {
  const length = (Date.parse(scope.to) - Date.parse(scope.from)) / DAY_MS
  if (!Array.isArray(value) || value.length !== length) return bad()
  return value.map((entry, index) => {
    const d = object(entry)
    const day = utcDay(Date.parse(scope.from) + index * DAY_MS)
    const inside = Boolean(archive.from && archive.throughExclusive && day >= archive.from && day < archive.throughExclusive)
    if (d.day !== day) return bad()
    if (d.state === 'not_archived') {
      if (d.streams !== null || d.measuredMinutes !== null || d.moments !== null || (d.best ?? null) !== null) return bad()
      return { day, state: 'not_archived' as const, streams: null, measuredMinutes: null, moments: null, best: null }
    }
    if (!inside) return bad()
    if (d.state === 'no_measurement') {
      if (d.streams !== 0 || d.measuredMinutes !== 0 || d.moments !== null || (d.best ?? null) !== null) return bad()
      return { day, state: 'no_measurement' as const, streams: 0, measuredMinutes: 0, moments: null, best: null }
    }
    if (d.state !== 'measured' || !count(d.streams) || !count(d.measuredMinutes) || !count(d.moments)) return bad()
    // The day's best moment is a display hint: one that doesn't check out is left out.
    const best = d.moments > 0 ? readBest(d.best) : null
    return { day, state: 'measured' as const, streams: d.streams as number, measuredMinutes: d.measuredMinutes as number, moments: d.moments as number,
      best: best && utcDay(best.at) === day ? best : null }
  })
}

/** The range's whole-site nights. A night that doesn't check out is left out; it only draws a ring. */
function readNights(value: unknown, scope: RankedScope): ArchiveNight[] {
  if (!Array.isArray(value) || value.length > 10) return bad()
  const from = Date.parse(scope.from), to = Date.parse(scope.to)
  return value.flatMap(entry => {
    const n = object(entry)
    if (!count(n.at) || n.at % MINUTE_MS !== 0 || n.at < from || n.at >= to || !count(n.channels) || n.channels < 5 || !Array.isArray(n.moments) || n.moments.length > 10) return []
    const moments = n.moments.flatMap(item => {
      const m = object(item)
      return momentId(m.id) && twitchLogin(m.login) && count(m.chatPerMin) ? [{ id: m.id, login: m.login, chatPerMin: m.chatPerMin }] : []
    })
    return [{ at: n.at, channels: n.channels, moments }]
  })
}

/** The first page's games, largest first. The unknown bucket (no id) is picked with categoryId=none. */
function readCategories(value: unknown): RankedFacet[] {
  if (!Array.isArray(value) || value.length > 50) return bad()
  const seen = new Set<string>()
  return value.flatMap(entry => {
    const c = object(entry)
    const id = c.categoryId ?? null, name = c.category ?? null
    if ((id !== null && !archiveCategoryId(id)) || (name !== null && !text(name, 150)) || !count(c.count) || c.count < 1) return []
    const key = id ?? '__unknown__'
    if (seen.has(key)) return []
    seen.add(key)
    return [{ category: (name as string | null) ?? (id ? 'Unnamed game' : 'Unknown'), categoryMissing: id === null, count: c.count, artwork: null,
      ...(id ? { categoryId: id as string } : {}) }]
  })
}

const SCORE_WORDS: Record<string, string> = {
  volume_v1: 'Chat messages in the peak minute',
  newest_v1: 'Newest first',
  channel_multiplier_v1: 'Peak chat against this stream’s earlier average',
}

function ordered(a: RankedMoment, b: RankedMoment) {
  return b.rank === a.rank + 1 && (a.score > b.score || (a.score === b.score && (a.at! > b.at! || (a.at === b.at && a.detectionId > b.detectionId))))
}

/** A v2 ranked page, in the shared RankedDiscovery shape (the v1 certificate fields carry the archive's bounds). */
export function normalizeArchiveRanked(value: unknown, scope: RankedScope, firstRank = 1): RankedDiscovery {
  const b = object(value), c = object(b.coverage), t = object(b.totals)
  const sort = scope.sort ?? 'top'
  const limit = scope.limit ?? ARCHIVE_READ_LIMIT
  const archive = readArchiveBlock(b.archive)
  if (scope.version !== 2 || b.schemaVersion !== 2 || b.state !== 'ready' || b.scope !== 'moment_archive' || !archive
    || b.from !== scope.from || b.to !== scope.to || b.sort !== sort || (b.login ?? '') !== scope.creator || (b.categoryId ?? '') !== (scope.categoryId ?? '')
    || !instant(b.asOf) || !text(b.rankingVersion, 100) || !count(t.moments) || !count(t.ranked) || t.ranked > t.moments
    || (c.state !== 'partial' && c.state !== 'none') || !count(c.streams) || !count(c.measuredMinutes)
    || !Array.isArray(b.items) || b.items.length > limit || !Array.isArray(b.emotes) || b.emotes.length > 4000
    || (b.nextCursor !== null && (!text(b.nextCursor, 2048) || !b.items.length))
    || (c.state === 'none' && (c.streams !== 0 || c.measuredMinutes !== 0 || b.items.length > 0 || t.moments !== 0))
    || !count(firstRank) || firstRank < 1 || (b.items.length > 0 && firstRank + b.items.length - 1 > t.ranked)) return bad()
  const first = firstRank === 1
  // days, nights and categories come on the first page only, and always there.
  if (first ? !Array.isArray(b.days) || !Array.isArray(b.nights) || !Array.isArray(b.categories) : b.days !== undefined || b.nights !== undefined || b.categories !== undefined) return bad()
  const rankingVersion = b.rankingVersion
  const emotes = b.emotes.map(readEmote)
  const from = Date.parse(scope.from), to = Date.parse(scope.to)
  const ids = new Set<string>(), keys = new Set<string>()
  const items: RankedMoment[] = b.items.map((entry, index) => {
    const m = object(entry)
    if (!momentId(m.id) || m.rank !== firstRank + index || !finite(m.score) || !twitchLogin(m.login) || (scope.creator && m.login !== scope.creator)
      || !streamIdentifier(m.streamId) || !count(m.at) || m.at < from || m.at >= to || !count(m.offsetSeconds) || !text(m.label, 300)
      || !count(m.chatPerMin) || !count(m.emotesPerMin) || !Array.isArray(m.topEmotes)
      || (rankingVersion === 'volume_v1' && m.score !== m.chatPerMin) || (rankingVersion === 'newest_v1' && m.score !== m.at)
      || (scope.categoryId && (scope.categoryId === ARCHIVE_UNKNOWN_GAME ? m.categoryId != null : m.categoryId !== scope.categoryId))) return bad()
    const categoryId = archiveCategoryId(m.categoryId) ? m.categoryId : undefined
    const category = text(m.category, 150) ? m.category : undefined
    const topEmotes = m.topEmotes.slice(0, 3).flatMap(item => {
      const emote = readEmote(item), raw = object(item)
      return emote && count(raw.count) ? [{ ...emote, count: raw.count }] : []
    })
    const vodId = validVodId(m.vodId) ? m.vodId : undefined
    const clip = typeof m.clipId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(m.clipId) && m.clipUrl === `https://clips.twitch.tv/${m.clipId}`
      ? { clipId: m.clipId, clipUrl: m.clipUrl } : {}
    const usual = readUsual(m.usual)
    // The score keeps the precision used by the cursor; the displayed multiplier is rounded.
    if (rankingVersion === 'channel_multiplier_v1' && (usual?.chatMultiplier == null || m.score <= 0
      || Math.round(m.score * 100) !== Math.round(usual.chatMultiplier * 100))) return bad()
    const window = readWindow(m.window, emotes, m.chatPerMin)
    const thumbnail = 'clipId' in clip && twitchImage(m.clipThumbnailUrl) ? { clipThumbnailUrl: m.clipThumbnailUrl } : {}
    const moment = fromHubMoment({ login: m.login, streamId: m.streamId, offsetSeconds: m.offsetSeconds, at: m.at, label: m.label,
      displayName: text(m.displayName, 100) ? m.displayName : undefined, category, categoryId, chatPerMin: m.chatPerMin, emotesPerMin: m.emotesPerMin,
      topEmotes, vodId })
    if (!moment || ids.has(m.id) || keys.has(moment.key)) return bad()
    ids.add(m.id); keys.add(moment.key)
    return { ...moment, chatPerMin: m.chatPerMin, emotesPerMin: m.emotesPerMin, detectionId: m.id, rank: m.rank, score: m.score, rankingVersion,
      scoreExplanation: SCORE_WORDS[rankingVersion] ?? rankingVersion, categoryMissing: !category, evidenceAsOf: b.asOf as string,
      ...(vodId && count(m.vodOffsetSeconds) ? { vodOffsetSeconds: m.vodOffsetSeconds } : {}),
      ...clip, ...thumbnail, ...(usual ? { usual } : {}), ...(window ? { window } : {}) }
  })
  if (items.some((m, i) => i > 0 && !ordered(items[i - 1]!, m))) return bad()
  const facets = first ? readCategories(b.categories) : []
  const days = first ? readDays(b.days, scope, archive) : undefined
  const nights = first ? readNights(b.nights, scope) : undefined
  return { schemaVersion: 2, state: 'ready', from: scope.from, to: scope.to, creator: scope.creator,
    category: scope.categoryId === ARCHIVE_UNKNOWN_GAME ? 'Unknown' : scope.categoryId ? facets.find(f => f.categoryId === scope.categoryId)?.category ?? null : null,
    categoryMissing: scope.categoryId === ARCHIVE_UNKNOWN_GAME, categoryId: scope.categoryId ?? null, sort, asOf: b.asOf as string, rankingVersion, items, facets,
    nextCursor: b.nextCursor as string | null,
    coverage: { state: c.state, scope: 'moment_archive', indexedStreams: c.streams as number, measuredMinutes: c.measuredMinutes as number },
    eligibility: { scope: 'moment_archive', totalDetections: t.moments, rankedDetections: t.ranked, excludedDetections: t.moments - t.ranked },
    freshness: archive.freshness, projectionUpdatedAt: archive.sweptAt, dataThrough: null,
    indexedRetentionStart: archive.from, indexedRetentionAttestedAt: null, certifiedThroughExclusive: archive.throughExclusive, certificateGeneration: null,
    archive, ...(days ? { days } : {}), ...(nights ? { nights } : {}) }
}

/** A v2 cursor page joined to the pages before it: the first page's days, nights, games and totals stay; the snapshot must match. */
export function appendArchivePage(previous: RankedDiscovery, page: RankedDiscovery): RankedDiscovery {
  const identity = (d: RankedDiscovery) => JSON.stringify([d.from, d.to, d.sort, d.creator, d.categoryId, d.asOf, d.rankingVersion, d.indexedRetentionStart])
  if (previous.schemaVersion !== 2 || page.schemaVersion !== 2 || identity(previous) !== identity(page) || !page.items.length || !previous.items.length
    || !ordered(previous.items[previous.items.length - 1]!, page.items[0]!) || page.items.some(m => previous.items.some(p => p.key === m.key || p.detectionId === m.detectionId))) return bad()
  return { ...previous, nextCursor: page.nextCursor, items: [...previous.items, ...page.items] }
}

/** The archive's 21 minutes as the window the card's chart and replay already draw (±10 is all they read). */
export function archiveMinuteWindow(window: readonly ArchiveWindowMinute[]): MomentMinuteWindow {
  const slots = window.map((minute, index) => {
    const relative = index - ARCHIVE_PEAK_INDEX
    return minute.state === 'measured' ? { relative, state: 'measured' as const, chatPerMin: minute.chat, emotesPerMin: minute.emotes }
      : { relative, state: minute.state === 'not_recorded' ? 'unmeasured' as const : 'outside' as const, chatPerMin: null }
  })
  return { slots, measuredMinutes: slots.filter(slot => slot.state === 'measured').length, unrecordedMinutes: 0, complete: true }
}

/** The UTC days with a whole-site night: grouping the nights' minutes by day, nothing more. */
export function archiveNightDays(nights: readonly ArchiveNight[]): ReadonlySet<string> {
  return new Set(nights.map(night => utcDay(night.at)))
}

/** Each night's minute, with the server's channel count, for a moment's ring. */
export function archiveNightMinutes(nights: readonly ArchiveNight[]): ReadonlyMap<number, number> {
  return new Map(nights.map(night => [night.at, night.channels]))
}

/** The minute a moment peaked in, to match against a night's minute. */
export function archiveMinuteOf(at: number | undefined): number | null {
  return at != null && Number.isFinite(at) ? Math.floor(at / MINUTE_MS) * MINUTE_MS : null
}

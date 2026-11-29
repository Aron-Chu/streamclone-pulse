import type { DiscoveryDay } from './discoveryCatalogue'
import { historyRecentWindow, type RankedDiscovery, type RankedMoment, type RankedScope, type RankedVersion } from './discoveryRanked'
import { archiveNightDays, archiveValidDay, type ArchiveCalendar, type ArchiveMonthSummary } from './discoveryArchive'

/**
 * The Moments archive (History, Aron's round 4 board, 27 Nov): four month
 * buttons and the month's moments ranked by the server. Nothing here scores a
 * moment (F8): Biggest is the server's rank, Newest is the time the moment
 * happened. Its heat strip was dropped with the Day river (Aron, 28 Nov).
 */
export const ARCHIVE_MONTHS = 4
/** Rows shown at a time; the server pages in 50s behind them. */
export const ARCHIVE_PAGE_ROWS = 25
export type ArchiveOrder = 'biggest' | 'newest'

export interface ArchiveMonth {
  /** YYYY-MM, UTC. */
  month: string
  /** "November", or "November 2025" when it is not this server year. */
  label: string
  short: string
  /** The month's days the server has certified, end exclusive; null when none are. */
  from: string | null
  to: string | null
}

export interface ArchiveDay {
  day: string
  /** future: after the server's today. outside: before or after the certified (or archived) days. */
  state: 'measured' | 'no_measurement' | 'outside' | 'future'
  /** v1: the chat the server counted that day. The archive (v2) sends no day total. */
  chatMessages: number | null
  /** v2: the chat a minute of the day's biggest moment under the filters (the server's best). */
  peakChatPerMin: number | null
  /** v1: the day's detections. v2: its archived moments. */
  moments: number | null
  /** v2: a whole-site night fell on this UTC day. v1 has no nights. */
  night: boolean
}

/** "November", the Month view's label. */
export const archiveMonthName = (day: string) => MONTH_LONG.format(new Date(`${day.slice(0, 7)}-01T00:00:00Z`))

/**
 * A moment's time in the reader's own zone, named, the way the card writes it (formatMomentOccurrence):
 * "7:24 AM MST". The days stay UTC days, so when the local date isn't the UTC day the moment is filed under,
 * the date leads: "Nov 1, 8:00 PM MST".
 * `timeZone` is for tests.
 */
export function archiveMomentClock(at: number, utcDay: string, timeZone?: string): string {
  const format = localFormats(timeZone ?? ''), when = new Date(at), time = format.time.format(when)
  const { year, month, day } = Object.fromEntries(format.key.formatToParts(when).map(part => [part.type, part.value]))
  return [year, month, day].join("-") === utcDay ? time : `${format.date.format(when)}, ${time}`
}
const LOCAL_FORMATS = new Map<string, { time: Intl.DateTimeFormat; date: Intl.DateTimeFormat; key: Intl.DateTimeFormat }>()
function localFormats(timeZone: string) {
  let formats = LOCAL_FORMATS.get(timeZone)
  if (!formats) {
    const zone = timeZone ? { timeZone } : {}
    formats = {
      time: new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short', ...zone }),
      date: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', ...zone }),
      key: new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', ...zone }),
    }
    LOCAL_FORMATS.set(timeZone, formats)
  }
  return formats
}

const DAY_MS = 86_400_000
/** Built once: toLocaleString with options builds a new formatter per call. */
const MONTH_LONG = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' })
const MONTH_SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
const DAY_LABEL = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const dayLabels = new Map<string, string>()
const utc = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const monthStart = (month: string) => Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)
const nextMonth = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 7)

/** The archive's months, newest first: this server month and the three before it, each clipped to the certified days. */
export function archiveMonths(serverToday: string, certifiedFrom: string, certifiedThroughExclusive: string, count = ARCHIVE_MONTHS): ArchiveMonth[] {
  const year = serverToday.slice(0, 4)
  const months: ArchiveMonth[] = []
  let ms = monthStart(serverToday.slice(0, 7))
  for (let index = 0; index < count; index += 1) {
    const month = new Date(ms).toISOString().slice(0, 7)
    const start = `${month}-01`
    const end = `${nextMonth(month)}-01`
    const from = start > certifiedFrom ? start : certifiedFrom
    const to = end < certifiedThroughExclusive ? end : certifiedThroughExclusive
    const date = new Date(ms)
    months.push(monthEntry(month, year, from < to ? from : null, from < to ? to : null))
    ms = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1)
  }
  return months
}

function monthEntry(month: string, year: string, from: string | null, to: string | null): ArchiveMonth {
  const date = new Date(monthStart(month))
  const name = MONTH_LONG.format(date)
  return { month, label: month.slice(0, 4) === year ? name : `${name} ${month.slice(0, 4)}`, short: MONTH_SHORT.format(date), from, to }
}

/**
 * A picked streamer's months (v2): only those the availability read lists with
 * at least one of their moments, newest first, the newest `count` (the same
 * four buttons as the whole site). Null until that read has answered; a
 * month with no measurement (moments null) or none of theirs is left out.
 */
export function archiveStreamerMonths(summaries: readonly ArchiveMonthSummary[] | undefined, serverToday: string, from: string, throughExclusive: string, count = ARCHIVE_MONTHS): ArchiveMonth[] | null {
  if (!summaries) return null
  const year = serverToday.slice(0, 4)
  return summaries.filter(item => (item.moments ?? 0) > 0).reverse().slice(0, count).flatMap(item => {
    const range = archiveMonthRange(item.month, from, throughExclusive)
    return range ? [monthEntry(item.month, year, range.from, range.to)] : []
  })
}

const blank = (day: string, state: 'outside' | 'future'): ArchiveDay => ({ day, state, chatMessages: null, peakChatPerMin: null, moments: null, night: false })

/** Every UTC day of the month (v1), with what the server's availability says about it. v1 marks no nights. */
export function archiveMonthDays(month: string, days: readonly DiscoveryDay[] | undefined, serverToday: string): ArchiveDay[] {
  const byDay = new Map((days ?? []).map(day => [day.day, day]))
  const out: ArchiveDay[] = []
  const end = monthStart(nextMonth(month))
  for (let ms = monthStart(month); ms < end; ms += DAY_MS) {
    const day = utc(ms)
    const cell = byDay.get(day)
    if (day >= serverToday) out.push(blank(day, 'future'))
    else if (!cell) out.push(blank(day, 'outside'))
    else out.push({ day, state: cell.state === 'measured' ? 'measured' : 'no_measurement',
      chatMessages: cell.state === 'measured' ? cell.chatMessages : null, peakChatPerMin: null,
      moments: cell.state === 'measured' ? cell.detections : null, night: false })
  }
  return out
}

/**
 * Every UTC day of the month (v2), from the month's first ranked page:
 * not_archived is outside (not recorded, never 0); a measured day keeps its
 * biggest moment's chat a minute; a night is a day the server listed one on.
 */
export function archiveCalendarDays(month: string, calendar: ArchiveCalendar | undefined, serverToday: string): ArchiveDay[] {
  const byDay = new Map((calendar?.days ?? []).map(day => [day.day, day]))
  const nights = archiveNightDays(calendar?.nights ?? [])
  const out: ArchiveDay[] = []
  const end = monthStart(nextMonth(month))
  for (let ms = monthStart(month); ms < end; ms += DAY_MS) {
    const day = utc(ms)
    const cell = byDay.get(day)
    if (day >= serverToday) out.push(blank(day, 'future'))
    else if (!cell || cell.state === 'not_archived') out.push(blank(day, 'outside'))
    else out.push({ day, state: cell.state, chatMessages: null, peakChatPerMin: cell.state === 'measured' ? cell.best?.chatPerMin ?? null : null,
      moments: cell.state === 'measured' ? cell.moments : null, night: nights.has(day) })
  }
  return out
}

/** The days the server marked as whole-site nights. */
export function archiveNights(days: readonly ArchiveDay[]): ReadonlySet<string> {
  return new Set(days.filter(day => day.night).map(day => day.day))
}

/** A moment's UTC day, for the nights ring. */
export function archiveMomentDay(moment: Pick<RankedMoment, 'at'>): string | null {
  return moment.at != null && Number.isFinite(moment.at) ? utc(moment.at) : null
}

export function readArchiveOrder(value: string | null): ArchiveOrder {
  return value === 'newest' ? 'newest' : 'biggest'
}

/** What search matches: the channel, its name, the game, the label and the moment's emotes. */
export function archiveSearchText(moment: Pick<RankedMoment, 'displayName' | 'login' | 'category' | 'label' | 'topEmotes'>): string {
  return [moment.displayName, moment.login, moment.category, moment.label, ...(moment.topEmotes ?? []).map(emote => emote.name)]
    .filter(Boolean).join(' ').toLowerCase()
}

/**
 * The rows in the order asked: Biggest keeps the server's rank; Newest is the
 * time each moment happened, latest first, rank breaking ties. Search narrows
 * the loaded rows only, and the page says so.
 */
export function archiveRows(items: readonly RankedMoment[], order: ArchiveOrder, query: string): RankedMoment[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matched = words.length ? items.filter(moment => { const text = archiveSearchText(moment); return words.every(word => text.includes(word)) }) : [...items]
  if (order === 'newest') matched.sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || a.rank - b.rank)
  return matched
}

/** "Nov 12", the row's day. */
export function archiveDayLabel(day: string): string {
  let label = dayLabels.get(day)
  if (label == null) {
    const date = new Date(`${day}T00:00:00Z`)
    label = Number.isNaN(date.getTime()) ? 'Invalid Date' : DAY_LABEL.format(date)
    if (dayLabels.size > 500) dayLabels.clear()
    dayLabels.set(day, label)
  }
  return label
}

/**
 * The archive's months, or null when its dates can't be checked. v1: only the
 * recent days History certifies count (HISTORY_RECENT_DAYS), and a month outside
 * them shows, disabled, until the backend keeps it. v2: the archive's own bounds,
 * which are kept, so no cap.
 */
export function archiveMonthsFor(now: Date, retentionFrom: string, certifiedThroughExclusive: string, version: RankedVersion = 1): { today: string; months: ArchiveMonth[] } | null {
  if (version === 2) {
    const today = utc(Date.parse(now.toISOString().slice(0, 10)))
    if (!archiveValidDay(retentionFrom) || !archiveValidDay(certifiedThroughExclusive) || retentionFrom >= certifiedThroughExclusive || certifiedThroughExclusive > today) return null
    return { today, months: archiveMonths(today, retentionFrom, certifiedThroughExclusive) }
  }
  try {
    const recent = historyRecentWindow(now, retentionFrom, certifiedThroughExclusive)
    return { today: recent.today, months: archiveMonths(recent.today, recent.from, recent.to) }
  } catch {
    return null
  }
}

/** A month's days inside the archive's bounds, end exclusive, or null when it holds none (the same clip the ranked read makes). */
export function archiveMonthRange(month: string, from: string, throughExclusive: string): { from: string; to: string } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null
  const start = `${month}-01`, end = `${nextMonth(month)}-01`
  const lower = start > from ? start : from, upper = end < throughExclusive ? end : throughExclusive
  return lower < upper ? { from: lower, to: upper } : null
}

/**
 * The month the archive shows: the URL's (or its day's), else the newest month with certified days.
 * A malformed one ("november", "yesterday") is null, so the page's "Choose a valid UTC month." shows instead of a crash.
 */
export function archiveSelectedMonth(params: URLSearchParams, months: readonly ArchiveMonth[]): string | null {
  const day = params.get('day')
  if (day) return archiveValidDay(day) ? day.slice(0, 7) : null
  const asked = params.get('month')
  if (asked) return /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : null
  return months.find(month => month.from)?.month ?? null
}

/**
 * A shared link's moment against the loaded rows: found; another page to read (the link may point past the first 50,
 * up to the list's own 1,000 cap, the rows a person could reach with Show more); or missing, which the archive says.
 */
export function archivePickState(pick: string | null, rows: readonly Pick<RankedMoment, 'detectionId'>[], canReadMore: boolean): 'none' | 'found' | 'seek' | 'missing' {
  if (!pick) return 'none'
  if (rows.some(row => row.detectionId === pick)) return 'found'
  return canReadMore ? 'seek' : 'missing'
}

/**
 * History's URL with the archive's month filled in, so the first ranked read is
 * already the month on screen and never the whole recent window first.
 */
export function archiveScopeParams(params: URLSearchParams, now: Date, retentionFrom: string, certifiedThroughExclusive: string, version: RankedVersion = 1): URLSearchParams {
  if (params.get('month') || params.get('day')) return params
  const range = archiveMonthsFor(now, retentionFrom, certifiedThroughExclusive, version)
  const month = range ? archiveSelectedMonth(params, range.months) : null
  if (!month) return params
  const next = new URLSearchParams(params)
  next.set('month', month)
  return next
}

/*
 * Phones open on one moment (Aron's pick, board phone 4, 28 Nov): the rank line, Next, "See N more" and Compare.
 * Every number here is one the page already has: a place in the loaded list, the server's totals and counts (F8).
 */

/** What the rank line says the list is: the filters that are set, where, and in which order. */
export interface ArchiveRankScope {
  /** The game filter's name, or null for every game. */
  game: string | null
  creator: string | null
  query: string
  /** "Nov 12" for a picked day, else "November". */
  where: string
  day: boolean
  newest: boolean
  /** The server's "against usual" ranking (sort=top), which the Browse pill names. */
  top?: boolean
}

/**
 * The phone's rank line: "#1 of 69 in November, by chat a minute", naming the filters that are set
 * ("#2 of 5 Just Chatting moments on Nov 2, …", "… matching “kekw” …"), or "The only … moment on Nov 2".
 * The place is the moment's in the loaded list; the total is the server's count, or the matches when searching.
 */
export function archiveRankWords(position: number, total: number, scope: ArchiveRankScope): string {
  const query = scope.query.trim()
  const kind = `${scope.game ? `${scope.game} ` : ''}moment`
  const from = scope.creator ? ` from ${scope.creator}` : ''
  const matching = query ? ` matching “${query}”` : ''
  const where = `${scope.day ? 'on' : 'in'} ${scope.where}`
  if (total <= 1 && position === 1) return `The only ${kind}${from}${matching} ${where}`
  const what = scope.game || scope.creator ? ` ${kind}s${from}` : ''
  return `#${position.toLocaleString()} of ${total.toLocaleString()}${what}${matching} ${where}, ${scope.newest ? 'newest first' : scope.top ? 'against usual' : 'by chat a minute'}`
}

/**
 * Next walks the list as it stands, in its sort and filters: the row after this one, and the place it goes to.
 * At the last loaded row, more may load: Next still names the place, and its moment comes with the next page.
 */
export function archiveNext<T extends { key: string }>(rows: readonly T[], key: string, canLoad: boolean): { moment: T | null; position: number } | null {
  const index = rows.findIndex(row => row.key === key)
  if (index < 0) return null
  const moment = rows[index + 1] ?? null
  return moment || canLoad ? { moment, position: index + 2 } : null
}

/**
 * A link's game filter left one moment: how many more the same day (or month) holds in every game, from the server's
 * game counts, or null when there are none or the list isn't down to the one. Search narrows rows, not the counts, so it never offers this.
 */
export function archiveSeeMore(rows: number, gamePicked: boolean, query: string, canLoad: boolean, facets: readonly { count: number }[]): number | null {
  if (rows !== 1 || !gamePicked || query.trim() || canLoad) return null
  const all = facets.reduce((sum, facet) => sum + facet.count, 0)
  return all > 1 ? all - 1 : null
}

/** A channel's moments on the UTC day of a minute: the v2 read Compare uses for a moment the list hasn't loaded. */
export function archiveCompareScope(login: string, at: number): RankedScope | null {
  if (!Number.isFinite(at) || !/^[a-z0-9_]{1,25}$/.test(login)) return null
  const from = utc(at), to = utc(Date.parse(`${from}T00:00:00Z`) + DAY_MS)
  return { from, to, creator: login, category: '', categoryMissing: false, sort: 'volume', version: 2, limit: 50 }
}

/** At most this many pages of one channel's day are read to find a night's moment (50 a page). */
export const ARCHIVE_COMPARE_PAGES = 4

/**
 * The other channel's moment for Compare: one the list already holds, by its id; otherwise that channel's UTC day,
 * read page by page until the id turns up. Null when it isn't there; a failed read throws, and the card says so.
 */
export async function archiveCompareMoment(
  wanted: { id: string; login: string; at: number },
  loaded: readonly RankedMoment[],
  read: (scope: RankedScope, cursor: string, firstRank: number) => Promise<Pick<RankedDiscovery, 'items' | 'nextCursor'>>,
): Promise<RankedMoment | null> {
  const held = loaded.find(moment => moment.detectionId === wanted.id)
  if (held) return held
  const scope = archiveCompareScope(wanted.login, wanted.at)
  if (!scope) return null
  let cursor = '', firstRank = 1
  for (let page = 0; page < ARCHIVE_COMPARE_PAGES; page += 1) {
    const result = await read(scope, cursor, firstRank)
    const found = result.items.find(moment => moment.detectionId === wanted.id)
    if (found) return found
    if (!result.nextCursor) return null
    cursor = result.nextCursor
    firstRank += result.items.length
  }
  return null
}

/**
 * The Moments Day river (Aron's pick A + calendar picker, 28 Nov): Live now, then every
 * UTC day back to the archive's start, newest first. Pure helpers: the days and months it
 * lists, their names, the reads it makes, the calendar's cells and the cards' chat line.
 * Every number comes from the server; nothing here scores a moment or works out a "× usual".
 */
import { ARCHIVE_UNKNOWN_GAME, type ArchiveBest, type ArchiveCalendarDay, type ArchiveWindowMinute } from './discoveryArchive'
import type { RankedFacet, RankedScope } from './discoveryRanked'

/** A day row's first read, and each read after it as the row scrolls sideways. */
export const RIVER_DAY_LIMIT = 20
/** "Best of <month>": a past month's biggest. */
export const RIVER_BEST_LIMIT = 10
/** The game colours the river has: the biggest four games get one each. */
export const RIVER_GAME_SLOTS = 4
/** The query the phone layout starts at (the archive's). */
export const RIVER_PHONE_QUERY = '(max-width: 850px)'

const DAY_MS = 86_400_000
const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
export const riverValidDay = (value: string | null | undefined): value is string => Boolean(value && DAY_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value))
export const riverValidMonth = (value: string | null | undefined): value is string => Boolean(value && MONTH_RE.test(value))
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const riverAddDays = (day: string, count: number) => utcDay(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS)
function nextMonth(month: string): string {
  const year = Number(month.slice(0, 4)), index = Number(month.slice(5, 7))
  return index === 12 ? `${year + 1}-01` : `${year}-${String(index + 1).padStart(2, '0')}`
}
function previousMonth(month: string): string {
  const year = Number(month.slice(0, 4)), index = Number(month.slice(5, 7))
  return index === 1 ? `${year - 1}-12` : `${year}-${String(index - 1).padStart(2, '0')}`
}

/** The river's months, newest first: today's month back to the archive's first. */
export function riverMonths(archiveFrom: string, today: string): string[] {
  if (!riverValidDay(archiveFrom) || !riverValidDay(today) || archiveFrom > today) return []
  const out: string[] = []
  for (let month = today.slice(0, 7); month >= archiveFrom.slice(0, 7) && out.length < 240; month = previousMonth(month)) out.push(month)
  return out
}

/** A month's days in the river, newest first: none after today, none before the archive's start. */
export function riverMonthDays(month: string, archiveFrom: string, today: string): string[] {
  if (!riverValidMonth(month)) return []
  const out: string[] = []
  for (let day = riverAddDays(`${nextMonth(month)}-01`, -1); day.startsWith(month); day = riverAddDays(day, -1)) {
    if (day > today) continue
    if (day < archiveFrom) break
    out.push(day)
  }
  return out
}

/** The read that fills a month: its days' counts and biggest (the calendar), its games, and its 10 biggest. */
export function riverMonthScope(month: string, archiveFrom: string, throughExclusive: string, categoryId: string, creator: string): RankedScope | null {
  if (!riverValidMonth(month)) return null
  const start = `${month}-01`, end = `${nextMonth(month)}-01`
  const from = start > archiveFrom ? start : archiveFrom, to = end < throughExclusive ? end : throughExclusive
  if (from >= to) return null
  return { from, to, creator, category: '', categoryMissing: false, sort: 'volume', version: 2, limit: RIVER_BEST_LIMIT, ...(categoryId ? { categoryId } : {}) }
}

/** The read that fills one day's row, biggest or newest first. */
export function riverDayScope(day: string, order: 'biggest' | 'newest', categoryId: string, creator: string): RankedScope {
  return { from: day, to: riverAddDays(day, 1), creator, category: '', categoryMissing: false, sort: order === 'newest' ? 'newest' : 'volume', version: 2, limit: RIVER_DAY_LIMIT, ...(categoryId ? { categoryId } : {}) }
}

export type RiverDayState = ArchiveCalendarDay['state'] | 'pending'
export interface RiverDayInfo { state: RiverDayState; moments: number | null; best: ArchiveBest | null }
/**
 * What the month's read says of a day. A day at or after the archive's end isn't archived yet;
 * one the read didn't list waits for it (pending), and so does every day while it loads.
 */
export function riverDayInfo(day: string, calendar: readonly ArchiveCalendarDay[] | undefined, throughExclusive: string): RiverDayInfo {
  if (day >= throughExclusive) return { state: 'not_archived', moments: null, best: null }
  const found = calendar?.find(item => item.day === day)
  return found ? { state: found.state, moments: found.moments, best: found.best } : { state: 'pending', moments: null, best: null }
}

const WEEKDAY_DAY_MONTH = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const DAY_MONTH_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const LONG_DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const MONTH_LONG = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' })
const MONTH_SHORT = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const at = (day: string) => new Date(`${day}T00:00:00Z`)
/** "Sat 28 Nov" (UTC). */
export const riverDayLabel = (day: string) => WEEKDAY_DAY_MONTH.format(at(day)).replace(',', '')
/** "Saturday 28 November" (UTC), for what a screen reader hears. */
export const riverDayLong = (day: string) => LONG_DAY.format(at(day)).replace(',', '')
/** "1 August 2026". */
export const riverDateLong = (day: string) => DAY_MONTH_YEAR.format(at(day))
/** "November" / "Nov". */
export const riverMonthName = (month: string, short = false) => (short ? MONTH_SHORT : MONTH_LONG).format(at(`${month}-01`))
/** A day row's heading: Today and Yesterday by name, with the date beside them; any other day by its date. */
export function riverDayName(day: string, today: string): { name: string; date: string | null } {
  if (day === today) return { name: 'Today', date: riverDayLabel(day) }
  if (day === riverAddDays(today, -1)) return { name: 'Yesterday', date: riverDayLabel(day) }
  return { name: riverDayLabel(day), date: null }
}

/** The card's chat line: each of the 21 minutes' chat, null where it wasn't measured. Null without a window. */
export function riverLine(window: readonly ArchiveWindowMinute[] | undefined): (number | null)[] | null {
  if (!window || window.length < 2) return null
  const values = window.map(minute => minute.state === 'measured' && Number.isFinite(minute.chat) ? minute.chat : null)
  return values.some(value => value != null && value > 0) ? values : null
}

/** The line and its fill for a w × h box, the peak minute at the top; a minute not measured breaks it. */
export function riverLinePath(values: readonly (number | null)[], w: number, h: number): { line: string; area: string } {
  const max = Math.max(1, ...values.map(value => value ?? 0))
  const step = values.length > 1 ? w / (values.length - 1) : w
  let line = '', area = '', run: [number, number][] = []
  const flush = () => {
    if (run.length > 1) {
      const d = run.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')
      line += d
      area += `${d}L${run.at(-1)![0].toFixed(1)} ${h}L${run[0]![0].toFixed(1)} ${h}Z`
    }
    run = []
  }
  values.forEach((value, index) => {
    if (value == null) { flush(); return }
    run.push([index * step, h - 2 - (value / max) * (h - 8)])
  })
  flush()
  return { line, area }
}

/** The calendar's month: how many blanks lead the first week (Monday first) and its days in order. */
export function pickerCells(month: string): { lead: number; days: string[] } {
  if (!riverValidMonth(month)) return { lead: 0, days: [] }
  const days: string[] = []
  for (let day = `${month}-01`; day.startsWith(month); day = riverAddDays(day, 1)) days.push(day)
  return { lead: (at(days[0]!).getUTCDay() + 6) % 7, days }
}

/** A calendar day's line: its biggest moment's peak against the month's biggest, never under 0.3 so a quiet day still shows. */
export function pickerScale(peak: number | null | undefined, max: number): number {
  if (peak == null || !Number.isFinite(peak) || peak <= 0 || !(max > 0)) return 0
  return Math.max(0.3, Math.min(1, peak / max))
}

/** The month's biggest peak, for scaling its days' lines and ticks. */
export const riverMonthPeak = (calendar: readonly ArchiveCalendarDay[] | undefined) =>
  Math.max(0, ...(calendar ?? []).map(day => day.state === 'measured' && day.best && Number.isFinite(day.best.chatPerMin) ? day.best.chatPerMin : 0))
/** The month's busiest day, for scaling the rail's ticks. */
export const riverMonthBusiest = (calendar: readonly ArchiveCalendarDay[] | undefined) =>
  Math.max(0, ...(calendar ?? []).map(day => day.state === 'measured' && day.moments != null ? day.moments : 0))
/** A rail tick's length: the day's count against the month's busiest, at least 6 px so a quiet day shows. */
export const riverTickWidth = (count: number | null, busiest: number, full = 92) => count && busiest > 0 ? Math.max(6, Math.round((count / busiest) * full)) : 0

/** The game filter's value for a facet: its id, or the archive's word for the moments with no known game. */
export const riverFacetValue = (facet: Pick<RankedFacet, 'categoryId'>) => facet.categoryId ?? ARCHIVE_UNKNOWN_GAME
/** The four biggest games' colour slots, by the order the server counts them; the rest have none. */
export function riverGameSlots(facets: readonly RankedFacet[]): Map<string, number> {
  const slots = new Map<string, number>()
  for (const facet of [...facets].filter(item => item.categoryId).sort((a, b) => b.count - a.count)) {
    if (slots.size >= RIVER_GAME_SLOTS) break
    slots.set(facet.categoryId!, slots.size)
  }
  return slots
}
/**
 * A live moment's game, for its colour and the game filter. The hub sends a game's name and no id,
 * so the name is looked up among the archive's games (the chips' catalogue). A name the archive
 * doesn't list has no game here: grey, and hidden while a game is picked. A moment with no game
 * at all is the archive's unknown game.
 */
export function riverLiveGame(moment: { category?: string; categoryId?: string }, facets: readonly RankedFacet[]): string | null {
  if (moment.categoryId) return moment.categoryId
  const name = moment.category?.trim().toLowerCase()
  if (!name) return ARCHIVE_UNKNOWN_GAME
  let found: RankedFacet | undefined
  for (const facet of facets) {
    if (facet.categoryId && facet.category.trim().toLowerCase() === name && (!found || facet.count > found.count)) found = facet
  }
  return found?.categoryId ?? null
}
/**
 * Live now in the page's order (O2, 5 Dec): Newest puts the newest first; Biggest puts the biggest × a card shows first
 * (`lift`, the × as the card shows it), cards with no × after those, and the newer first among equals, so two cards that read 6.2× go newer first.
 */
export function riverLiveOrder<T extends { at?: number | null }>(moments: readonly T[], order: 'biggest' | 'newest', lift: (moment: T) => number | null): T[] {
  const newer = (a: T, b: T) => (b.at ?? 0) - (a.at ?? 0)
  if (order === 'newest') return [...moments].sort(newer)
  const lifts = new Map(moments.map(moment => [moment, lift(moment) ?? -1]))
  return [...moments].sort((a, b) => lifts.get(b)! - lifts.get(a)! || newer(a, b))
}
/** A game's short tile: its initials ("Just Chatting" → JC), or its first three letters. */
export function riverGameShort(name: string | null | undefined): string {
  const words = (name ?? '').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  if (words.length === 1) return Array.from(words[0]!).slice(0, 3).join('').toUpperCase()
  return words.slice(0, 3).map(word => Array.from(word)[0]!).join('').toUpperCase()
}

/** Which river mark (live, a month or a day) a link or a scroll stands on. */
export type RiverMark = 'live' | string
/** The URL's day or month to open on, when it is inside the river. */
export function riverStartMark(params: URLSearchParams, archiveFrom: string, today: string): RiverMark | null {
  const day = params.get('day')
  if (riverValidDay(day) && day >= archiveFrom && day <= today) return day
  const month = params.get('month')
  if (riverValidMonth(month) && month >= archiveFrom.slice(0, 7) && month <= today.slice(0, 7)) return month
  return null
}

/** Where the card's peak dot sits in the line's box, in percent: the line's highest minute. */
export function riverLinePeak(values: readonly (number | null)[], h = 56): { x: number; y: number } | null {
  let index = -1, max = 0
  values.forEach((value, at) => { if (value != null && value > max) { max = value; index = at } })
  if (index < 0) return null
  const x = values.length > 1 ? (index / (values.length - 1)) * 100 : 50
  return { x, y: ((h - 2 - (h - 8)) / h) * 100 }
}

/** The UTC day a moment's minute falls in. */
export const riverMomentDay = (at: number | undefined): string | null => at != null && Number.isFinite(at) ? utcDay(at) : null

const COUNT = new Intl.NumberFormat('en-GB')
/**
 * A day row's line, every number the server's: its moments and its biggest (the month's read), or
 * with a search, how many of the loaded ones match (a search can't count what isn't loaded).
 */
export function riverDayMeta(info: RiverDayInfo, loaded: { shown: number; items: number; more: boolean } | null, query: string): string {
  if (info.state === 'pending') return ''
  const total = info.moments ?? 0
  if (!total) return 'No moments'
  if (query) {
    if (!loaded) return ''
    return loaded.more ? `${COUNT.format(loaded.shown)} match among the first ${COUNT.format(loaded.items)} loaded` : `${COUNT.format(loaded.shown)} of ${COUNT.format(total)} moments match`
  }
  const best = info.best, who = best ? best.displayName || best.login : ''
  const peak = best && Number.isFinite(best.chatPerMin) ? COUNT.format(Math.round(best.chatPerMin)) : null
  return `${COUNT.format(total)} moment${total === 1 ? '' : 's'}${peak && who ? ` · biggest ${peak} by ${who}` : ''}`
}

/** What the phone's month bar says you're on: Live now, a month, or a day by name. */
export function riverMarkLabel(mark: RiverMark, today: string): string {
  if (mark === 'live') return 'Live now'
  if (riverValidMonth(mark)) return riverMonthName(mark)
  return riverValidDay(mark) ? riverDayName(mark, today).name : ''
}

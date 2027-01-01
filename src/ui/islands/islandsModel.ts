/**
 * The islands' arithmetic (★I1-I6), pure so it is tested apart from React. It
 * ships in content/islands.js; twitch.js's "× usual" chip (★I1) imports only
 * usualOf and usualTone, so its share stays small.
 */
import type { ExtensionEmote, ExtensionRollup, PastVodRow } from '../../shared/messages.ts'

/** Past streams needed before "usual" means anything. */
export const USUAL_MIN_STREAMS = 3
/** Recorded minutes Chat range waits for. */
export const RANK_MINUTES = 15
/** Rising emotes compares this many minutes with the same many before. */
export const RISE_MINUTES = 5
/** An emote used fewer times than this in the last minutes is noise, not a rise. */
export const RISE_FLOOR = 3

/** Past streams only: the live one is still running, so its figures are no usual. */
export function pastOnly(rows: readonly PastVodRow[], liveId?: string | null): PastVodRow[] {
  return rows.filter(row => row.analyticsStatus !== 'current-live' && (!liveId || row.streamId !== liveId))
}

export interface Usual {
  value: number
  /** Past streams the value is the middle of. */
  streams: number
}

/** The middle (median) of a figure over the past streams that have it, once 3 do; else null. One big stream doesn't pull it. */
export function usualOf(
  rows: readonly PastVodRow[],
  liveId: string | null | undefined,
  pick: (row: PastVodRow) => number | null | undefined,
): Usual | null {
  const values: number[] = []
  for (const row of pastOnly(rows, liveId)) {
    const value = pick(row)
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) values.push(value)
  }
  if (values.length < USUAL_MIN_STREAMS) return null
  // Inline, not median(): twitch.js's chip carries usualOf, and the call would pull median() in too.
  values.sort((a, b) => a - b)
  return { value: (values[(values.length - 1) >> 1] + values[values.length >> 1]) / 2, streams: values.length }
}

/** A past stream's chat messages a minute, from its total and its length. */
export function chatPerMinute(row: PastVodRow): number | null {
  const messages = row.chatMessages ?? 0
  const minutes = row.durationMinutes ?? 0
  return messages > 0 && minutes > 0 ? messages / minutes : null
}

export type UsualTone = 'up' | 'down' | 'level'

/** Judged as shown, to one place: 1.2× and above is up, 0.8× and below is down, between is level. */
export function usualTone(ratio: number): UsualTone {
  const shown = Math.round(ratio * 10) / 10
  return shown >= 1.2 ? 'up' : shown <= 0.8 ? 'down' : 'level'
}

const DAY = 24 * 60
/**
 * The middle start time, the short way round the clock: 11:50 PM and 12:10 AM sit 20 minutes apart, so a
 * midnight streamer's middle is midnight, not noon.
 */
export function usualStart(minutes: readonly number[]): number | null {
  if (!minutes.length) return null
  const apart = (minute: number, from: number) => ((minute - from + DAY * 1.5) % DAY) - DAY / 2
  const total = (from: number) => minutes.reduce((sum, minute) => sum + Math.abs(apart(minute, from)), 0)
  const centre = minutes.reduce((best, minute) => (total(minute) < total(best) ? minute : best))
  return (centre + median(minutes.map(minute => apart(minute, centre)))! + DAY) % DAY
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** The minutes the chart recorded, oldest first: no gaps, no filled-in minutes, no minute still counting. */
export function recordedMinutes(rollups: readonly ExtensionRollup[]): ExtensionRollup[] {
  return rollups
    .filter(rollup => !rollup.missing && !rollup.unrecorded && rollup.finalized !== false)
    .sort((a, b) => a.offsetSeconds - b.offsetSeconds)
}

export interface ChatRank {
  /** Recorded minutes so far. */
  minutes: number
  /**
   * Of the other minutes, the share this one is busier than (0-1), a tie
   * counting as half: 1 when no other minute is busier, 0 when none is quieter.
   * Absent until RANK_MINUTES.
   */
  share?: number
  /** Start of the latest complete sample, even if recording has gaps. */
  latestOffset?: number
  /** This minute's chat messages. */
  count?: number
  /** The busiest minute so far, the earliest on a tie. */
  busiest?: { count: number; offsetSeconds: number }
  /** The minutes by chat, in RANK_BINS equal steps of `step` messages from 0 past the busiest. */
  bins?: number[]
  step?: number
}

/** Chat range's histogram bars. */
export const RANK_BINS = 25

/** Where the newest recorded minute of chat ranks among the others. */
export function chatRank(rollups: readonly ExtensionRollup[]): ChatRank {
  const minutes = recordedMinutes(rollups)
  const n = minutes.length
  if (n < RANK_MINUTES) return { minutes: n }
  const count = minutes[n - 1].chatCount
  let below = 0
  let above = 0
  let busiest = minutes[0]
  minutes.forEach((minute, index) => {
    if (index < n - 1) {
      if (minute.chatCount < count) below += 1
      else if (minute.chatCount > count) above += 1
    }
    if (minute.chatCount > busiest.chatCount) busiest = minute
  })
  const share = !above ? 1 : !below ? 0 : (below + (n - 1 - below - above) / 2) / (n - 1)
  const step = Math.ceil((busiest.chatCount + 1) / RANK_BINS)
  const bins = Array<number>(RANK_BINS).fill(0)
  for (const minute of minutes) bins[Math.floor(minute.chatCount / step)] += 1
  return { minutes: n, share, count, latestOffset: minutes[n - 1].offsetSeconds, busiest: { count: busiest.chatCount, offsetSeconds: busiest.offsetSeconds }, bins, step }
}

/** Chat range's heading, for a rank with a share: "Quieter than 9 in 10 minutes so far". */
export function rankWords(share: number, span: string): string {
  if (share >= 1) return `Busiest minute ${span}`
  if (share <= 0) return `Quietest minute ${span}`
  return share >= 0.5
    ? `Busier than ${Math.floor(share * 10)} in 10 minutes ${span}`
    : `Quieter than ${Math.floor((1 - share) * 10)} in 10 minutes ${span}`
}

export interface RisingEmote {
  emote: ExtensionEmote
  /** Uses in the last RISE_MINUTES minutes. */
  count: number
  /** Uses gained on the RISE_MINUTES before (★1A, 11 Dec). */
  gain: number
  /** In none of the RISE_MINUTES before's top lists. */
  isNew: boolean
  /** Uses each of the last RISE_MINUTES * 2 minutes, oldest first; 0 where it wasn't listed. */
  spark: number[]
}

export const emoteKey = (emote: ExtensionEmote): string => emote.id ?? emote.providerEmoteId ?? emote.name

/**
 * The emotes chat just started using: the last 5 minutes' top-list uses
 * against the 5 before, most gained first. A minute an emote was off its list
 * counts there at that list's lowest count (topSlotModel.ts climbing()'s
 * floor), so a gain errs low rather than high. Show progress until 10 consecutive minutes are recorded.
 */
export function risingEmotes(rollups: readonly ExtensionRollup[], limit = 4): RisingEmote[] | string {
  return compareEmotes(recordedMinutes(rollups), limit)
}

/** Input is the finalized, ordered minutes used for the widget's time label. */
export function compareEmotes(recorded: readonly ExtensionRollup[], limit: number): RisingEmote[] | string {
  const minutes = recorded.slice(-RISE_MINUTES * 2)
  for (let i = minutes.length - 1; i > 0; i--) {
    if (minutes[i].offsetSeconds - minutes[i - 1].offsetSeconds > 90) {
      minutes.splice(0, i)
      break
    }
  }
  if (minutes.length < RISE_MINUTES * 2) return `${minutes.length} of 10 consecutive minutes recorded`
  const emotes = new Map<string, ExtensionEmote>()
  const lists = minutes.map(minute => {
    const counts = new Map<string, number>()
    for (const emote of minute.topEmotes ?? []) {
      if (!(emote.count > 0)) continue
      const key = emoteKey(emote)
      emotes.set(key, emote)
      counts.set(key, (counts.get(key) ?? 0) + emote.count)
    }
    return counts
  })
  if (!emotes.size) return 'No emotes listed in the last 10 minutes.'
  const floors = lists.map(counts => (counts.size ? Math.min(...counts.values()) : 0))
  const rising: RisingEmote[] = []
  for (const [key, emote] of emotes) {
    const spark = lists.map(counts => counts.get(key) ?? 0)
    let count = 0
    let before = 0
    spark.forEach((uses, index) => {
      if (index < RISE_MINUTES) before += uses || floors[index]
      else count += uses
    })
    const gain = count - before
    if (count >= RISE_FLOOR && gain > 0) rising.push({ emote, count, gain, isNew: !spark.slice(0, RISE_MINUTES).some(Boolean), spark })
  }
  return rising.sort((a, b) => b.gain - a.gain || b.count - a.count).slice(0, limit)
}

/** Monday first. */
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const weekday = (date: Date): number => (date.getDay() + 6) % 7
const dayKey = (date: Date): string => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
const startOfDay = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate())

export interface CalendarDay {
  date: Date
  /** Within the last 30 days. Older and later days draw blank. */
  inRange: boolean
  today: boolean
  /** Hours streamed that day, live time so far included. */
  hours: number
  /** The day's longest stream's VOD, which a click opens. */
  videoId?: string
  live: boolean
  /** The likely next stream day. */
  next: boolean
}

export interface StreamCalendar {
  /** Whole weeks covering 30 days, Monday first, through this week's Sunday. */
  days: CalendarDay[]
  streams: number
  hours: number
  /** The longest day's hours: the brightness scale's top. */
  maxHours: number
  /** Weekdays with 2 or more streams, Monday first. */
  usualDays: number[]
  /** The middle start time, in minutes after midnight, rounded to 30. Null with no usual days. */
  usualStartMinutes: number | null
  /** The next usual day from today (or tomorrow, once today has a stream), within a week. */
  nextLikely: Date | null
}

/** One stream on the calendar: a past one, or the live one so far. */
export interface CalendarStream {
  startedAt: string
  minutes: number
  videoId?: string
  live?: boolean
}

/** Past rows as calendar streams; the live one is left to the caller, from the panel's own figures. */
export function calendarStreams(rows: readonly PastVodRow[], liveId?: string | null): CalendarStream[] {
  const streams: CalendarStream[] = []
  for (const row of pastOnly(rows, liveId)) {
    if (row.startedAt && Number.isFinite(Date.parse(row.startedAt))) {
      streams.push({ startedAt: row.startedAt, minutes: row.durationMinutes ?? 0, videoId: row.videoId })
    }
  }
  return streams
}

/** The last 30 days of streams, the weekdays this channel usually streams on, and its likely next day. */
export function streamCalendar(streams: readonly CalendarStream[], now: Date): StreamCalendar {
  const today = startOfDay(now)
  // Work in calendar days so daylight-saving transitions cannot shift a cell.
  const rangeStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29)
  const leading = weekday(rangeStart)
  const first = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate() - leading)
  const cells = Math.ceil((leading + 30) / 7) * 7
  const byDay = new Map<string, { hours: number; longest: number; videoId?: string; live: boolean }>()
  const perWeekday = Array<number>(7).fill(0)
  const starts: number[] = []
  let count = 0
  let total = 0
  for (const stream of streams) {
    const start = new Date(stream.startedAt)
    if (!Number.isFinite(start.getTime()) || start < rangeStart || start.getTime() > now.getTime()) continue
    const hours = Math.max(0, stream.minutes) / 60
    const key = dayKey(start)
    const day = byDay.get(key) ?? { hours: 0, longest: -1, live: false }
    day.hours += hours
    if (hours > day.longest && stream.videoId) {
      day.longest = hours
      day.videoId = stream.videoId
    }
    day.live ||= !!stream.live
    byDay.set(key, day)
    perWeekday[weekday(start)] += 1
    starts.push(start.getHours() * 60 + start.getMinutes())
    count += 1
    total += hours
  }
  const usualDays = perWeekday.flatMap((streamsOn, day) => (streamsOn >= 2 ? [day] : []))
  let nextLikely: Date | null = null
  if (usualDays.length) {
    for (let ahead = byDay.has(dayKey(today)) ? 1 : 0; ahead <= 7 && !nextLikely; ahead += 1) {
      const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead)
      if (usualDays.includes(weekday(day))) nextLikely = day
    }
  }
  const middle = usualStart(starts)
  const days: CalendarDay[] = []
  let maxHours = 0
  for (let index = 0; index < cells; index += 1) {
    const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + index)
    const inRange = date >= rangeStart && date <= today
    const day = inRange ? byDay.get(dayKey(date)) : undefined
    if (day && day.hours > maxHours) maxHours = day.hours
    days.push({
      date,
      inRange,
      today: date.getTime() === today.getTime(),
      hours: day?.hours ?? 0,
      videoId: day?.videoId,
      live: day?.live ?? false,
      next: nextLikely != null && date.getTime() === nextLikely.getTime(),
    })
  }
  return {
    days,
    streams: count,
    hours: total,
    maxHours,
    usualDays,
    usualStartMinutes: usualDays.length && middle != null ? (Math.round(middle / 30) * 30) % DAY : null,
    nextLikely,
  }
}

/** "Tue, Thu and Sat". */
export function listDays(days: readonly number[]): string {
  const names = days.map(day => WEEKDAYS[day])
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? ''
}

export interface WillItLast {
  /** When the stream usually ends, by its middle length. */
  streamEnd: number
  /** When the battery runs out at its present rate; null while that is unknown. */
  batteryEnd: number | null
  /** The battery runs out first. */
  short: boolean
  /** The bars' common clock: both run from now to here. */
  span: number
}

/**
 * The battery against this stream's usual end. `startedAt` and `usualMinutes`
 * set the end; `dischargingTime` is the Battery API's seconds left, Infinity
 * while it can't tell.
 */
export function willItLast(now: number, startedAt: number, usualMinutes: number, dischargingTime: number): WillItLast {
  const streamEnd = Math.max(now, startedAt + usualMinutes * 60_000)
  const batteryEnd = Number.isFinite(dischargingTime) && dischargingTime > 0 ? now + dischargingTime * 1000 : null
  const span = Math.max(streamEnd, batteryEnd ?? 0, now + 60_000) - now
  return { streamEnd, batteryEnd, short: batteryEnd != null && batteryEnd < streamEnd, span: span * 1.03 }
}

/** "45 min", "5 h", "5 h 10 min". */
export function formatSpan(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

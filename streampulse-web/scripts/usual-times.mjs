/**
 * What is usual on a channel, worked out from its last 28 days of ended broadcasts: when it goes live, how
 * often that holds, how long it stays, and what chat is like. Pure functions over reviewed totals: no
 * network, no chat text. scripts/recap-pilot.mjs validates and publishes the result.
 */
export const USUAL_WINDOW_DAYS = 28
/** Fewer ended streams than this, or less of their time measured, and nothing is called usual. */
export const USUAL_MIN_STREAMS = 10
export const USUAL_MIN_MEASURED_SHARE = 0.9
/** A start time is steady when this share of streams began within this many minutes of it. */
export const STEADY_WITHIN_MINUTES = 60
export const STEADY_SHARE = 0.8
/** A day of the week is a usual one when it had a stream in at least this many of the four weeks. */
const USUAL_DAY_WEEKS = 3
/** A stream that begins this soon after the last one ended is that stream restarted, not a new start. */
const RESTART_MINUTES = 60
/** Without a newer stream for this long, a start time is an old one, not a usual one. */
export const USUAL_STALE_DAYS = 14
/**
 * The reference clocks a page can be written in. Each page names the one it uses: it is a clock to measure on, and
 * says nothing about where a streamer or their chat lives. The others are shown beside a steady start.
 */
export const USUAL_ZONES = {
  'America/New_York': { short: 'ET', long: 'Eastern Time', place: 'New York' },
  'Europe/London': { short: 'UK time', long: 'UK time', place: 'London' },
  'Europe/Berlin': { short: 'CET', long: 'Central European Time', place: 'Berlin' },
  'Europe/Moscow': { short: 'Moscow time', long: 'Moscow Time', place: 'Moscow' },
  'Asia/Tokyo': { short: 'JST', long: 'Japan Time', place: 'Tokyo' },
}
export const USUAL_TIME_ZONE = 'America/New_York'
const DAY_MS = 86_400_000
const DAY_MINUTES = 1440
/**
 * The one freshness rule, for the streamer pages, the overview and the reader's own clock: a pattern counts as
 * current until 14 days after the last measured stream ended, that moment included.
 */
export const usualFreshUntil = lastEnd => new Date(lastEnd).getTime() + USUAL_STALE_DAYS * DAY_MS
export const usualIsFresh = (lastEnd, now) => new Date(now).getTime() <= usualFreshUntil(lastEnd)
/** "Nov 24 to Dec 21, 2026": the dates the numbers cover, so the sentence stays true however old the page gets. */
export function periodWords(from, to) {
  const words = (date, year) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
  return `${words(from, from.slice(0, 4) !== to.slice(0, 4))} to ${words(to, true)}`
}
/** Monday first, as the week strip draws them. */
export const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const PARTS = new Map()
function partsIn(timeZone) {
  if (!PARTS.has(timeZone)) PARTS.set(timeZone, new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }))
  return PARTS.get(timeZone)
}
/** The wall clock in a time zone: its calendar day (as a day number) and its minute of the day. */
export function zoneClock(ms, timeZone = USUAL_TIME_ZONE) {
  const part = Object.fromEntries(partsIn(timeZone).formatToParts(new Date(ms)).map(({ type, value }) => [type, Number(value)]))
  return { day: Date.UTC(part.year, part.month - 1, part.day) / DAY_MS, minute: part.hour * 60 + part.minute }
}
/** Day number 0 (1 Jan 1970) was a Thursday; 0 here is Monday. */
const weekday = day => (day + 3) % 7

export function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
/** Signed minutes from `usual` to `minute` the short way round the clock, so 11:50 PM is 20 before 12:10 AM. */
export function clockDistance(minute, usual) {
  return ((minute - usual + DAY_MINUTES * 1.5) % DAY_MINUTES) - DAY_MINUTES / 2
}
/**
 * The start time the others sit closest to, then the median around it, to the whole minute. Everything the page
 * says uses this same minute: the time shown, the hour either side of it, the count, and the 80% test.
 */
function centralMinute(minutes) {
  let best = minutes[0]
  let bestTotal = Infinity
  for (const candidate of minutes) {
    const total = minutes.reduce((sum, minute) => sum + Math.abs(clockDistance(minute, candidate)), 0)
    if (total < bestTotal) { best = candidate; bestTotal = total }
  }
  const shifted = best + median(minutes.map(minute => clockDistance(minute, best)))
  return ((Math.round(shifted) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES
}
const near = (minutes, usual) => minutes.filter(minute => Math.abs(clockDistance(minute, usual)) <= STEADY_WITHIN_MINUTES).length

/**
 * The start-time test. The time is learned from the older half of the streams and checked on the newer half,
 * so a schedule that has just changed does not pass; the count the page states covers every stream.
 */
export function startTimeTest(minutesOldestFirst) {
  const half = Math.floor(minutesOldestFirst.length / 2)
  const newer = minutesOldestFirst.slice(half)
  const usualMinute = centralMinute(minutesOldestFirst)
  const within = near(minutesOldestFirst, usualMinute)
  const held = near(newer, centralMinute(minutesOldestFirst.slice(0, half))) / newer.length
  return { usualMinute, within, total: minutesOldestFirst.length, steady: held >= STEADY_SHARE && within / minutesOldestFirst.length >= STEADY_SHARE }
}

/** `streams`: ended broadcasts. Returns null when there are too few, or too little of them was measured. */
export function usualFacts(streams, { now, timeZone = USUAL_TIME_ZONE }) {
  const all = [...streams].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
  if (!all.length) return null
  const windowEnd = Date.parse(all.at(-1).startedAt)
  // The day numbers of the window: 28 whole days, ending with the newest stream's.
  const lastDay = zoneClock(windowEnd, timeZone).day
  const firstDay = lastDay - USUAL_WINDOW_DAYS + 1
  const sorted = all.filter(stream => zoneClock(Date.parse(stream.startedAt), timeZone).day >= firstDay)
  const minutesOf = stream => Math.ceil(stream.durationSeconds / 60)
  const total = sorted.reduce((sum, stream) => sum + minutesOf(stream), 0)
  const measured = sorted.reduce((sum, stream) => sum + stream.measuredMinutes, 0)
  if (sorted.length < USUAL_MIN_STREAMS || measured / total < USUAL_MIN_MEASURED_SHARE) return null

  // One entry per time the streamer went live; a restart carries on the stream before it.
  const starts = []
  let previousEnd = -Infinity
  for (const stream of sorted) {
    const start = Date.parse(stream.startedAt)
    const end = start + stream.durationSeconds * 1000
    if (start - previousEnd < RESTART_MINUTES * 60_000) {
      const last = starts.at(-1)
      last.endMs = Math.max(last.endMs, end)
    } else starts.push({ startMs: start, endMs: end, ...zoneClock(start, timeZone) })
    previousEnd = Math.max(previousEnd, end)
  }
  if (starts.length < USUAL_MIN_STREAMS) return null
  const test = startTimeTest(starts.map(start => start.minute))
  // A usual 11:50 PM stream that starts at 12:10 AM still belongs to the evening it was due.
  const slot = start => {
    if (!test.steady) return start.day
    const due = start.minute - clockDistance(start.minute, test.usualMinute)
    return start.day + Math.floor(due / DAY_MINUTES)
  }
  const placed = starts.map(start => ({ ...start, slotDay: slot(start) }))
  const days = WEEK_DAYS.map((name, index) => {
    const on = placed.filter(start => weekday(start.slotDay) === index)
    return { name, weeks: Math.min(4, new Set(on.map(start => start.slotDay)).size), starts: on }
  })
  const rate = stream => stream.messages / stream.measuredMinutes
  const rated = sorted.filter(stream => stream.measuredMinutes > 0)
  const last = sorted.at(-1)
  const lastEnd = windowEnd + last.durationSeconds * 1000
  // Chat speed by hour into the stream: only hours at least half of the streams reached.
  const hours = []
  for (let hour = 0; ; hour++) {
    const reached = sorted.filter(stream => stream.hourlyRates[hour] !== undefined).map(stream => stream.hourlyRates[hour])
    if (reached.length < sorted.length / 2) break
    hours.push(Math.round(median(reached)))
  }
  const viewers = sorted.map(stream => stream.averageViewers).filter(value => value !== undefined)
  const usualRate = median(rated.map(rate))
  const others = median(rated.filter(stream => stream !== last).map(rate))
  return {
    timeZone,
    fresh: usualIsFresh(lastEnd, now),
    lastEnd: new Date(lastEnd).toISOString(),
    freshUntil: new Date(usualFreshUntil(lastEnd)).toISOString(),
    firstDate: new Date(firstDay * DAY_MS).toISOString().slice(0, 10),
    lastDate: new Date(lastDay * DAY_MS).toISOString().slice(0, 10),
    streams: sorted.length,
    ...test,
    days,
    usualDays: days.map((day, index) => day.weeks >= USUAL_DAY_WEEKS ? index : -1).filter(index => index >= 0),
    lengthMinutes: Math.round(median(starts.map(start => (start.endMs - start.startMs) / 60_000)) / 10) * 10,
    rate: Math.round(usualRate),
    hours,
    busiestHour: hours.length ? hours.indexOf(Math.max(...hours)) : null,
    viewers: viewers.length >= sorted.length / 2 ? { median: Math.round(median(viewers)), streams: viewers.length } : null,
    measuredShare: measured / total,
    last: { ...last, rate: Math.round(rate(last)), change: others ? Math.round((rate(last) / others - 1) * 100) : 0 },
    recent: sorted.slice(-6).reverse(),
  }
}

/** "7:02 PM", to the minute: rounding it further would name a time the count beside it was not measured from. */
export function clockWords(minute) {
  const rounded = Math.round(minute) % DAY_MINUTES
  const hour = Math.floor(rounded / 60)
  return `${hour % 12 || 12}:${String(rounded % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`
}
/** "Monday to Friday", "Tuesday, Thursday and Sunday", "every day", or null with no usual days. */
export function dayWords(indexes) {
  if (!indexes.length) return null
  if (indexes.length === 7) return 'every day'
  // A run may cross the week's end: Friday to Monday.
  const starts = indexes.filter(index => !indexes.includes((index + 6) % 7))
  if (starts.length === 1 && indexes.length >= 3) return `${WEEK_DAYS[starts[0]]} to ${WEEK_DAYS[(starts[0] + indexes.length - 1) % 7]}`
  const names = indexes.map(index => WEEK_DAYS[index])
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}
/**
 * A usual start on another clock: the time there, and the days it falls on there. `at` is the date to convert on,
 * because the two places may not change their clocks in the same week. Throws for a time zone the browser lacks.
 */
export function usualStartIn({ minute, days, timeZone }, viewerZone, at) {
  const day = zoneClock(at, timeZone).day
  // The wall clock read as UTC, then moved by how far that moment's local clock is from the wanted one.
  const wanted = day * DAY_MS + minute * 60_000
  let instant = wanted
  for (let pass = 0; pass < 2; pass++) {
    const seen = zoneClock(instant, timeZone)
    instant += wanted - (seen.day * DAY_MS + seen.minute * 60_000)
  }
  const there = zoneClock(instant, viewerZone)
  return { minute: there.minute, days: days.map(index => (index + there.day - day + 7) % 7).sort((a, b) => a - b), dayShift: there.day - day }
}
export function lengthWords(minutes) {
  const hours = Math.floor(minutes / 60)
  return [hours ? `${hours} h` : '', minutes % 60 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ') || '0 min'
}

/** What this page says that another streamer's page would not, as compared by `sharedFacts`. */
export function distinctFacts(facts, topEmote) {
  return {
    start: facts.steady ? clockWords(facts.usualMinute) : 'none',
    days: facts.usualDays.join(','),
    length: facts.lengthMinutes,
    rate: facts.rate,
    busiestHour: facts.busiestHour,
    viewers: facts.viewers?.median ?? 'none',
    topEmote,
  }
}
export const MIN_DISTINCT_FACTS = 3
export function differingFacts(a, b) {
  return Object.keys(a).filter(key => a[key] !== b[key]).length
}

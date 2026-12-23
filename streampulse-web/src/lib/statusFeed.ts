/**
 * The public status snapshot (status-feed v1) and the words /status shows for it.
 *
 * The status probe checks the site, the API, live chat, Moments and sign-in once a minute from
 * outside our servers and writes one snapshot (contract: docs/website-portal/status-feed-v1.md).
 * The snapshot carries states, times and fixed keys only; every sentence a visitor reads is
 * written here, from those keys. Nobody writes the page or its incidents by hand.
 *
 * A snapshot older than three minutes means the probe stopped: every part then reads Unknown,
 * never a stale Working (guardrail policy: unknown is never shown as working).
 */
import { apiClient } from './apiClient'

export const STATUS_POLL_MS = 60_000
export const STATUS_STALE_MS = 3 * 60_000
/** How far ahead of this browser's clock a snapshot may be stamped: a clock off by less either way still reads it. */
export const STATUS_SKEW_MS = STATUS_STALE_MS
const MINUTE = 60_000
const MAX_FEED_BYTES = 256 * 1024

/** Where the page reads the snapshot. Default: the site's own address (open question Q1: a
 *  second address for when the site itself is down). */
export function statusFeedUrl(): string {
  return import.meta.env.VITE_STATUS_FEED_URL?.trim() || '/status/feed.json'
}

export const PARTS = ['site', 'api', 'chat', 'moments', 'signin'] as const
export type PartId = typeof PARTS[number]
export type PartState = 'up' | 'down' | 'unknown'
export type Overall = 'up' | 'partial' | 'down' | 'unknown'
export type Cause = 'unreachable' | 'api_errors' | 'chat_behind' | 'checks_stopped'
export type LineState = 'up' | 'down' | 'first' | 'unknown'

export interface LogRun {
  from: number; to: number; n: number; key: string; state: LineState
  parts?: PartId[]; minutes?: number; alerted?: boolean; chatAge?: number; chatMinute?: number
}
export interface DayRow { day: string; up: number; down: number; unknown: number }
export interface IncidentEvent { at: number; kind: string; key: string; n?: number; parts?: PartId[] }
export interface Incident {
  id: string; parts: (PartId | 'checks')[]; state: 'ongoing' | 'resolved'; start: number; end: number | null; events: IncidentEvent[]
}
export interface StatusFeed {
  generatedAt: number; overall: Overall; since: number | null; passingSince: number | null
  cause: Cause | null; stoppedAt: number | null
  chat: { newestMinute: number | null; behindMinutes: number | null }
  components: Record<PartId, { state: PartState | 'off'; since: number | null }>
  log: LogRun[]; days: DayRow[]; incidents: Incident[]
}

/* ---------- Reading the snapshot ---------- */

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const time = (value: unknown): number | null => {
  if (typeof value !== 'string') return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return null
  // Date.parse rolls an impossible date forward (30 Feb reads as 2 Mar), so the date written must be the date read.
  const written = /^(\d{4})-(\d{2})-(\d{2})T/.exec(value)
  if (!written) return null
  const [year, month, day] = [Number(written[1]), Number(written[2]) - 1, Number(written[3])]
  const date = new Date(Date.UTC(year, month, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day ? ms : null
}
const count = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined)
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? value as T : fallback)
const partsOf = (value: unknown): PartId[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const parts = value.filter((part): part is PartId => PARTS.includes(part as PartId))
  return parts.length ? parts : undefined
}

/**
 * The snapshot's overall state, unless it says up while a part it shows does not read up:
 * then the parts decide, by the probe's own rule (API down is down, another part down is partial, else unknown).
 */
function honestOverall(said: Overall, parts: StatusFeed['components']): Overall {
  const shown = PARTS.filter(part => parts[part].state !== 'off').map(part => parts[part].state)
  if (said !== 'up' || shown.every(state => state === 'up')) return said
  return parts.api.state === 'down' ? 'down' : shown.includes('down') ? 'partial' : 'unknown'
}

/** A snapshot this page can show, or null. Anything unexpected inside it reads as unknown. */
export function parseStatusFeed(raw: unknown): StatusFeed | null {
  if (!record(raw) || raw.v !== 1) return null
  const generatedAt = time(raw.generatedAt)
  if (generatedAt == null) return null
  const components = record(raw.components) ? raw.components : {}
  const chat = record(raw.chat) ? raw.chat : {}
  const log: LogRun[] = (Array.isArray(raw.log) ? raw.log : []).slice(0, 50).flatMap((run): LogRun[] => {
    if (!record(run)) return []
    const from = time(run.from)
    const to = time(run.to)
    const n = count(run.n)
    if (from == null || to == null || !n || typeof run.key !== 'string') return []
    return [{
      from, to, n: Math.round(n), key: run.key, state: oneOf(run.state, ['up', 'down', 'first', 'unknown'] as const, 'unknown'),
      parts: partsOf(run.parts), minutes: count(run.minutes), alerted: run.alerted === true || undefined,
      chatAge: count(run.chatAge), chatMinute: time(run.chatMinute) ?? undefined,
    }]
  })
  const days: DayRow[] = (Array.isArray(raw.days) ? raw.days : []).slice(-90).flatMap((row): DayRow[] =>
    record(row) && typeof row.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.day)
      ? [{ day: row.day, up: count(row.up) ?? 0, down: count(row.down) ?? 0, unknown: count(row.unknown) ?? 0 }]
      : [])
  const incidents: Incident[] = (Array.isArray(raw.incidents) ? raw.incidents : []).slice(0, 20).flatMap((incident): Incident[] => {
    if (!record(incident) || typeof incident.id !== 'string' || !Array.isArray(incident.parts)) return []
    const start = time(incident.start)
    if (start == null) return []
    const parts = incident.parts.filter((part): part is PartId | 'checks' => part === 'checks' || PARTS.includes(part as PartId))
    if (!parts.length) return []
    const events: IncidentEvent[] = (Array.isArray(incident.events) ? incident.events : []).slice(0, 24).flatMap((event): IncidentEvent[] => {
      const at = record(event) ? time(event.at) : null
      return record(event) && at != null && typeof event.kind === 'string' && typeof event.key === 'string'
        ? [{ at, kind: event.kind, key: event.key, n: count(event.n), parts: partsOf(event.parts) }]
        : []
    })
    return [{ id: incident.id, parts, state: incident.state === 'resolved' ? 'resolved' : 'ongoing', start, end: time(incident.end), events }]
  })
  const parts = Object.fromEntries(PARTS.map(part => {
    const entry = record(components[part]) ? components[part] as Record<string, unknown> : {}
    return [part, { state: oneOf(entry.state, ['up', 'down', 'unknown', 'off'] as const, 'unknown'), since: time(entry.since) }]
  })) as StatusFeed['components']
  return {
    generatedAt,
    overall: honestOverall(oneOf(raw.overall, ['up', 'partial', 'down', 'unknown'] as const, 'unknown'), parts),
    since: time(raw.since),
    passingSince: time(raw.passingSince),
    cause: oneOf(raw.cause, ['unreachable', 'api_errors', 'chat_behind', 'checks_stopped', ''] as const, '') || null,
    stoppedAt: time(raw.stoppedAt),
    chat: { newestMinute: time(chat.newestMinute), behindMinutes: count(chat.behindMinutes) ?? null },
    components: parts,
    log, days, incidents,
  }
}

/** The latest snapshot, or null when there is none (missing, not JSON, not status-feed v1, or stamped too far ahead). */
export async function readStatusFeed(signal?: AbortSignal): Promise<StatusFeed | null> {
  try {
    const url = new URL(statusFeedUrl(), window.location.origin).toString()
    const { data } = await apiClient<unknown>(url, { signal, timeoutMs: 8_000, maxResponseBytes: MAX_FEED_BYTES })
    const feed = parseStatusFeed(data)
    // A snapshot stamped far ahead would never age into Unknown, so failed re-reads would keep it Working.
    return feed && feed.generatedAt - Date.now() <= STATUS_SKEW_MS ? feed : null
  } catch {
    return null
  }
}

/* ---------- Words ---------- */

const LABEL: Record<PartId, string> = { site: 'Website', api: 'API', chat: 'Live chat', moments: 'Moments', signin: 'Sign-in' }
const LOWER: Record<PartId | 'checks', string> = { site: 'website', api: 'API', chat: 'live chat', moments: 'Moments', signin: 'sign-in', checks: 'our checks' }
export const OVERALL_WORD: Record<Overall, string> = { up: 'All working', partial: 'Partly down', down: 'Down', unknown: 'Unknown' }
export const STATE_WORD: Record<PartState, string> = { up: 'Working', down: 'Down', unknown: 'Unknown' }

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const ORDER: readonly (PartId | 'checks')[] = [...PARTS, 'checks']
/** Parts in the order the page lists its rows, whatever order the snapshot gave. */
function list(parts: readonly (PartId | 'checks')[]): string {
  const words = [...parts].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map(part => LOWER[part])
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}
export function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}
export function dayLabel(ms: number): string {
  return new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' })
}
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()
/** The day of a time, said the way `when` says it: '' for today, then 'yesterday', then the date. */
export function dayWord(ms: number, now: number): string {
  if (sameDay(ms, now)) return ''
  // The calendar day before, not 24 hours back: a day with a clock change is 23 or 25 hours long.
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  return sameDay(ms, yesterday.getTime()) ? 'yesterday' : dayLabel(ms)
}
/** A time, with its day when it is not today. */
export function when(ms: number, now: number): string {
  const day = dayWord(ms, now)
  if (!day) return clock(ms)
  return day === 'yesterday' ? `${clock(ms)} yesterday` : `${clock(ms)}, ${day}`
}
export function span(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours >= 48) return `${Math.floor(hours / 24)} days`
  return hours ? `${hours} h ${rest} min` : `${rest} min`
}
const checks = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'check' : 'checks'}`

const CAUSE: Record<Exclude<Cause, 'checks_stopped'>, (feed: StatusFeed) => string> = {
  unreachable: () => "Our servers can't be reached.",
  api_errors: () => 'Our API is returning errors.',
  chat_behind: feed => `Live chat is ${feed.chat.behindMinutes ?? 'some'} min behind.`,
}

/** One check-log line, from its fixed key (log-v1). Only what the check decided, in fixed words. */
export function logSentence(run: LogRun): string {
  const parts = run.parts ?? []
  const chatMinute = run.chatMinute != null ? clock(run.chatMinute) : null
  const text = (() => {
    switch (run.key) {
      case 'all_ok': return run.chatAge != null ? `Everything answered. Newest chat minute ${run.chatAge} min old.` : 'Everything answered.'
      case 'chat_lag': return `Everything answered. Live chat ${run.chatAge ?? 'a few'} min behind, still Working.`
      case 'unreachable': return "Website loads. Our servers don't answer."
      case 'nothing_answers': return 'Nothing answers, not even the website.'
      case 'api_errors': return `Website loads. API returns errors.${chatMinute ? ` Newest chat minute ${chatMinute}.` : ''}`
      case 'chat_behind': return `Everything else answers. Newest chat minute ${chatMinute ?? 'unknown'}.`
      case 'site_down': return "Website doesn't load. Everything else answers."
      case 'parts_down': return `${capital(list(parts))} ${parts.length > 1 ? 'are' : 'is'} down. Everything else answers.`
      case 'parts_unknown': return `Not checked: ${list(parts)}.`
      case 'blocked': return "Our check couldn't reach StreamPulse. Counted as Unknown."
      case 'first_fail': return parts.length ? `First failed check for ${list(parts)}. Not Down yet.` : 'First failed check. One miss can be a blip, so not Down yet.'
      case 'first_api_error': return 'First API error. Not Down yet.'
      case 'marked_down': return 'Second failed check in a row: marked Down.'
      case 'api_errors_marked_down': return 'Second API error in a row: marked Down.'
      case 'chat_marked_down': return run.chatAge != null ? `Newest chat minute is ${run.chatAge} min old: Live chat marked Down.` : 'Live chat fell behind: marked Down.'
      case 'part_marked_down': return `Second failed check in a row: ${list(parts)} marked Down.`
      case 'alert_api_errors': return `API errors for ${run.minutes ?? 5} min.`
      case 'alert_chat_behind': return `Live chat behind for ${run.minutes ?? 15} min.`
      case 'first_pass': return 'First check passed. Working again after two in a row.'
      case 'marked_up': return 'Second check passed in a row: marked Working.'
      case 'checks_back': return 'Checks back. Everything answered.'
      default: return 'A check ran.'
    }
  })()
  return run.alerted ? `${text} We were alerted.` : text
}

export interface LogLine { at: number; from?: number; state: LineState | 'fold'; text: string; fold: boolean }
export interface PartRow { id: PartId; label: string; state: PartState; note: string }
export interface IncidentLine { label: string; at: number; text: string; tone: 'up' | 'down' | 'unknown' }
export interface IncidentCard { id: string; title: string; date: string; tag: string; tone: 'up' | 'down' | 'unknown'; ongoing: boolean; events: IncidentLine[] }
export interface DayBar { day: string; label: string; up: number; down: number; unknown: number; none: boolean }

export interface StatusView {
  overall: Overall
  /** The line under the headline: a fixed cause sentence, or when it began. */
  sub: string
  banner: { tone: 'up' | 'down' | 'unknown'; head: string; duration: string; data: { label: string | null; text: string } | null }
  checked: string
  parts: PartRow[]
  log: LogLine[]
  incidents: IncidentCard[]
  days: DayBar[]
}

function lastReading(feed: StatusFeed): string {
  return feed.overall === 'up' ? 'Working' : feed.overall === 'unknown' ? 'Unknown' : 'Down'
}

function partNote(id: PartId, state: PartState, feed: StatusFeed): string {
  const apiDown = feed.components.api.state === 'down'
  const behind = feed.chat.behindMinutes
  const newest = feed.chat.newestMinute != null ? clock(feed.chat.newestMinute) : null
  if (state === 'unknown') return 'Not checked.'
  if (id === 'site') return state === 'up' ? (apiDown ? "Pages load. Charts can't get data." : 'Pages load.') : "Pages don't load right now."
  if (id === 'api') return state === 'up' ? 'Charts, the live hub and the Twitch panel get data.' : feed.cause === 'api_errors' ? 'Returning errors.' : "Can't be reached."
  if (id === 'chat') {
    if (state === 'up') return newest ? `Newest minute ${newest}${behind ? ` · ${behind} min behind` : ''}.` : 'Chat is being read.'
    if (apiDown && feed.cause === 'unreachable') return "Can't be shown while our servers can't be reached."
    return newest ? `Newest minute ${newest} · ${behind ?? 'some'} min behind.` : 'No chat read.'
  }
  if (id === 'moments') return state === 'up' ? 'Moments pages open.' : "Can't open right now. Moments you saved stay on your device."
  return state === 'up' ? 'Signing in with Twitch works.' : "Can't sign in right now."
}

/** Each run of the log as lines, newest first. The newest run shows its last three minutes one by
 *  one; every run folds the rest into one line ("1,194 more checks · same result"). */
function logLines(log: LogRun[]): LogLine[] {
  const lines: LogLine[] = []
  log.forEach((run, index) => {
    if (run.key === 'no_check') {
      lines.push({ at: run.to, from: run.from, state: 'unknown', fold: true, text: `${checks(run.n)} missed · every part showed Unknown, never Working` })
      return
    }
    const shown = Math.min(run.n, index === 0 ? 3 : 1)
    for (let i = 0; i < shown; i += 1) lines.push({ at: run.to - i * MINUTE, state: run.state, fold: false, text: logSentence(run) })
    if (run.n > shown) lines.push({ at: run.to - shown * MINUTE, from: run.from, state: 'fold', fold: true, text: `${checks(run.n - shown).replace(/ check/, ' more check')} · same result` })
  })
  return lines
}

const EVENT_TONE = (event: IncidentEvent): IncidentLine['tone'] =>
  event.kind === 'back' || event.key === 'part_back' ? 'up' : event.kind === 'no_check' ? 'unknown' : 'down'

function eventLine(event: IncidentEvent): IncidentLine {
  const parts = event.parts ?? []
  const base = { at: event.at, tone: EVENT_TONE(event) }
  switch (`${event.kind}/${event.key}`) {
    case 'down/unreachable': return { ...base, label: 'Down', text: "Our servers can't be reached. Marked Down after two failed checks in a row." }
    case 'down/api_errors': return { ...base, label: 'Down', text: 'Our API is returning errors. Marked Down after two errors in a row.' }
    case 'down/chat_behind': return { ...base, label: 'Down', text: 'Live chat fell too far behind. Marked Down.' }
    case 'down/part_down': return { ...base, label: 'Down', text: `${capital(list(parts))} marked Down after two failed checks in a row.` }
    case 'update/chat_down': return { ...base, label: 'Live chat down', text: 'Live chat marked Down.' }
    case 'update/part_down': return { ...base, label: `${capital(list(parts))} down`, text: 'Marked Down after two failed checks in a row.' }
    case 'update/part_back': return { ...base, label: `${capital(list(parts))} back`, text: 'Checks pass again.' }
    case 'update/alerted': return { ...base, label: 'Alerted', text: 'We were alerted.' }
    case 'back/back': return { ...base, label: 'Back', text: 'Checks pass again.' }
    case 'back/checks_back': return { ...base, label: 'Back', text: 'Checks back.' }
    case 'no_check/no_check': return { ...base, label: 'No check', text: `No check for ${event.n ?? 'a few'} min. Every part showed Unknown, never Working.` }
    case 'no_check/blocked': return { ...base, label: 'No check', text: "Our checks couldn't reach StreamPulse. Every part shows Unknown, never Working." }
    default: return { ...base, label: 'Update', text: 'The check changed state.' }
  }
}

function incidentCard(incident: Incident, now: number, stale: boolean): IncidentCard {
  const ours = incident.parts.includes('checks')
  const minutes = ((incident.end ?? now) - incident.start) / MINUTE
  const events = incident.events.map(eventLine)
  let tag: string
  let tone: IncidentCard['tone']
  if (incident.state === 'resolved') {
    tag = `${ours ? 'Back' : 'Resolved'} · ${span(minutes)}`
    tone = 'up'
  } else if (ours || stale) {
    tag = 'Unknown'
    tone = 'unknown'
  } else {
    tag = 'Ongoing'
    tone = 'down'
    const chatOnly = incident.parts.length === 1 && incident.parts[0] === 'chat'
    events.unshift({ at: now, tone: 'down', label: chatOnly ? 'Still behind' : 'Still down', text: `${span(minutes)} so far. Checking every minute.` })
  }
  return { id: incident.id, title: ours ? 'Our checks' : capital(list(incident.parts)), date: dayLabel(incident.start), tag, tone, ongoing: incident.state === 'ongoing', events }
}

function dayBars(days: DayRow[], now: number): DayBar[] {
  const byDay = new Map(days.map(row => [row.day, row]))
  const first = days[0]?.day
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate())
  return Array.from({ length: 90 }, (_, index) => {
    const at = today - (89 - index) * 1440 * MINUTE
    const day = new Date(at).toISOString().slice(0, 10)
    const name = new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' })
    const row = byDay.get(day)
    if (!row || !(row.up + row.down + row.unknown)) return { day, label: `${name}: ${!first || day < first ? 'no checks yet' : 'no checks'}`, up: 0, down: 0, unknown: 0, none: true }
    const what = row.down ? `down ${span(row.down)}` : row.unknown ? `unknown ${span(row.unknown)}` : 'no problems'
    return { day, label: `${name}: ${what}`, up: row.up, down: row.down, unknown: row.unknown, none: false }
  })
}

/** Everything /status shows, from the latest snapshot (or none) at `now`. */
export function statusView(feed: StatusFeed | null, now: number): StatusView {
  if (!feed) {
    return {
      overall: 'unknown',
      sub: "We can't read our checks right now.",
      banner: { tone: 'unknown', head: 'No check to show', duration: '', data: { label: 'Your data', text: "Your charts and saved Moments don't depend on our checks." } },
      checked: 'No check read',
      parts: PARTS.map(id => ({ id, label: LABEL[id], state: 'unknown', note: 'Not checked.' })),
      log: [], incidents: [], days: [],
    }
  }
  const age = now - feed.generatedAt
  const stale = age > STATUS_STALE_MS
  const shown = PARTS.filter(id => feed.components[id].state !== 'off')
  const ago = Math.max(0, Math.floor(age / MINUTE))
  const days = dayBars(feed.days, now)

  if (stale) {
    // The probe stopped: every part reads Unknown, and the page adds the "no check" line itself.
    const from = feed.generatedAt + MINUTE
    const missed = Math.max(1, Math.floor((now - from) / MINUTE) + 1)
    const wasUp = feed.overall === 'up'
    return {
      overall: 'unknown',
      sub: `Our checks stopped at ${when(feed.generatedAt, now)}.${wasUp ? ' Nothing is known to be wrong.' : ''}`,
      banner: {
        tone: 'unknown', head: `Unknown since ${when(from, now)}`, duration: ` · ${span((now - from) / MINUTE)}`,
        data: { label: 'Your data', text: wasUp ? "Nothing is known to be wrong. Your charts and Moments don't depend on our checks." : "Your charts and saved Moments don't depend on our checks." },
      },
      checked: `Last check ${clock(feed.generatedAt)} · ${ago} min ago`,
      parts: shown.map(id => ({ id, label: LABEL[id], state: 'unknown', note: `Last reading ${clock(feed.generatedAt)}: ${STATE_WORD[feed.components[id].state as PartState] ?? 'Unknown'}.` })),
      log: [
        { at: now - (now % MINUTE), from, state: 'unknown', fold: true, text: `${checks(missed)} missed · every part shows Unknown, never Working` },
        ...logLines(feed.log),
      ],
      incidents: [
        {
          id: `stale-${feed.generatedAt}`, title: 'Our checks', date: dayLabel(from), tag: 'Unknown', tone: 'unknown', ongoing: true,
          events: [{ at: from, tone: 'unknown', label: 'No check', text: `Every part shows Unknown, never Working. The last check, at ${clock(feed.generatedAt)}, found ${wasUp ? 'everything working' : 'a problem'}.` }],
        },
        ...feed.incidents.map(incident => incidentCard(incident, now, true)),
      ],
      days,
    }
  }

  const overall = feed.overall
  const cause = feed.cause === 'checks_stopped'
    ? `Our checks stopped at ${when(feed.stoppedAt ?? feed.generatedAt, now)}.`
    : feed.cause ? CAUSE[feed.cause](feed) : ''
  const since = feed.since
  const sub = cause || (since != null && overall !== 'up' ? `Since ${when(since, now)}.` : '')
  const down = shown.filter(id => feed.components[id].state === 'down')
  const head = overall === 'up'
    ? (feed.passingSince != null ? `Every check passed since ${when(feed.passingSince, now)}` : 'Every check passed')
    : overall === 'down' ? `Down since ${when(since ?? feed.generatedAt, now)}`
    : overall === 'partial' ? `${down.length === 1 ? `${LABEL[down[0]]} down` : 'Partly down'} since ${when(since ?? feed.generatedAt, now)}`
    : `Unknown since ${when(since ?? feed.generatedAt, now)}`
  const newest = feed.chat.newestMinute != null ? clock(feed.chat.newestMinute) : null
  const data = overall === 'up'
    ? (newest ? { label: null, text: `Newest chat minute ${newest}.` } : null)
    : feed.cause === 'unreachable' ? { label: 'Your data', text: "Chat isn't being read while our servers can't be reached. Charts may show a gap for that time." }
    : feed.cause === 'api_errors' ? { label: 'Your data', text: feed.components.chat.state === 'down' ? `Live chat is ${feed.chat.behindMinutes ?? 'some'} min behind.` : 'Charts may not load until the API answers again.' }
    : feed.cause === 'chat_behind' ? { label: 'Your data', text: `Chat after ${newest ?? 'the newest minute'} isn't in charts yet.` }
    : overall === 'unknown' ? { label: 'Your data', text: "Your charts and saved Moments don't depend on our checks." }
    : down.includes('moments') ? { label: 'Your data', text: 'Moments you saved stay on your device.' }
    : null
  return {
    overall, sub,
    banner: { tone: overall === 'up' ? 'up' : overall === 'unknown' ? 'unknown' : 'down', head, duration: overall !== 'up' && since != null ? ` · ${span((now - since) / MINUTE)}` : '', data },
    checked: `Checked ${clock(feed.generatedAt)}`,
    parts: shown.map(id => {
      const state = feed.components[id].state as PartState
      return { id, label: LABEL[id], state, note: partNote(id, state, feed) }
    }),
    log: logLines(feed.log),
    incidents: feed.incidents.map(incident => incidentCard(incident, now, false)),
    days,
  }
}

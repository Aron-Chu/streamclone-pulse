/**
 * The session page's second layout (the portal's VITE_PUBLIC_SESSION_LAYOUT; the host passes `sessionLayout="v2"`,
 * the package never reads the portal's env). Without it the page is exactly as shipped.
 *
 * Boards: artifacts/session-review-20261210/page.html (the ★ picks together) and hub-reformat-20261210/d-session.html.
 * This file holds the pure parts: the streams list's short titles, the header's date and time range, the tiles'
 * second lines, the moment link and the minute table's page. The session stays count-only: no score, no "× usual".
 */
import type { AnalyticsMinuteRollup, AnalyticsTopEmote } from '../apiTypes.ts'

export type SessionLayout = 'shipped' | 'v2'

// ---- the streams list: one line of the words that differ ----

export interface StreamTitleTrim {
  /** Words every title starts with: kept for screen readers and the hover title, not shown. */
  prefix: string
  /** The words shown on the row's one line. */
  shown: string
  /** An ending most titles share: kept for screen readers and the hover title, not shown. */
  suffix: string
}

const words = (title: string): string[] => title.trim().split(/\s+/).filter(Boolean)
const sameWord = (a: string, b: string): boolean => a.toLocaleLowerCase('en-US') === b.toLocaleLowerCase('en-US')
function sameRun(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((word, i) => sameWord(word, b[i]!))
}

/** An ending is trimmed only when at least this share of the titles end with it. */
const SHARED_ENDING_SHARE = 0.5
/** A trimmed title keeps at least this many words. */
const MIN_SHOWN_WORDS = 2

/**
 * The rows' short titles (session review 10 Dec, fact 5): drop the words every title starts with, then from each
 * title the longest ending that at least half of the titles share, keeping two words or more. A null title (the
 * list's stand-in line for a stream with no title) is shown as it is and counts for neither rule.
 */
export function streamListTitleTrims(titles: readonly (string | null)[]): StreamTitleTrim[] {
  const tokens = titles.map(title => (title == null ? null : words(title)))
  const real = tokens.filter((t): t is string[] => t != null && t.length > 0)
  const asIs = (title: string | null): StreamTitleTrim => ({ prefix: '', shown: (title ?? '').trim(), suffix: '' })
  if (real.length < 2) return titles.map(asIs)

  // the words every title starts with; each title keeps at least MIN_SHOWN_WORDS
  let pre = 0
  const first = real[0]!
  while (pre < first.length && real.every(t => t.length > pre + MIN_SHOWN_WORDS && sameWord(t[pre]!, first[pre]!))) pre += 1
  const rests = real.map(t => t.slice(pre))
  const need = Math.max(2, Math.ceil(real.length * SHARED_ENDING_SHARE))

  return titles.map((title, index) => {
    const t = tokens[index]
    if (t == null || t.length === 0) return asIs(title)
    const rest = t.slice(pre)
    let cut = 0
    for (let k = rest.length - MIN_SHOWN_WORDS; k >= 1; k -= 1) {
      const ending = rest.slice(-k)
      let shared = 0
      for (const other of rests) if (other.length >= k && sameRun(other.slice(-k), ending)) shared += 1
      if (shared >= need) {
        cut = k
        break
      }
    }
    const shown = rest.slice(0, rest.length - cut)
    return {
      prefix: pre ? `${t.slice(0, pre).join(' ')} ` : '',
      shown: shown.join(' '),
      suffix: cut ? ` ${rest.slice(rest.length - cut).join(' ')}` : '',
    }
  })
}

// ---- the header ----

const DATE: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }

function validMs(value: string | number | null | undefined): number | null {
  if (value == null) return null
  const ms = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

/** "Dec 9 stream": the h1's grey half, the stream's start date. */
export function sessionHeadingDate(startedAt: string | null | undefined, timeZone?: string): string | null {
  const ms = validMs(startedAt)
  return ms == null ? null : `${new Date(ms).toLocaleDateString('en-US', { ...DATE, timeZone })} stream`
}

function zoneName(ms: number, timeZone?: string): string {
  const part = new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZoneName: 'short', timeZone })
    .formatToParts(new Date(ms))
    .find(p => p.type === 'timeZoneName')
  return part?.value ?? ''
}

/**
 * The header's one time range: "Dec 9, 11:42 AM – 8:51 PM MST" for an ended stream (the end on its own date when
 * it is another day), "Dec 10, from 11:42 AM MST" while it runs. Null without a start.
 */
export function sessionTimeRange(args: {
  startedAt: string | null | undefined
  /** The stream's end: its endedAt, else its newest measured minute. */
  endMs?: number | null
  ended: boolean
  timeZone?: string
}): string | null {
  const start = validMs(args.startedAt)
  if (start == null) return null
  const tz = args.timeZone
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { ...DATE, timeZone: tz })
  const time = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { ...TIME, timeZone: tz })
  const end = args.ended ? validMs(args.endMs ?? null) : null
  if (end == null || end <= start) {
    const zone = zoneName(start, tz)
    return args.ended ? `${day(start)}, ${time(start)}${zone ? ` ${zone}` : ''}` : `${day(start)}, from ${time(start)}${zone ? ` ${zone}` : ''}`
  }
  const startZone = zoneName(start, tz)
  const zone = zoneName(end, tz)
  const endPart = day(end) === day(start) ? time(end) : `${day(end)}, ${time(end)}`
  const startSuffix = startZone && startZone !== zone ? ` ${startZone}` : ''
  return `${day(start)}, ${time(start)}${startSuffix} – ${endPart}${zone ? ` ${zone}` : ''}`
}

/** The newest measured minute's start (ms): an ended stream's end when the backend blanks endedAt. */
export function newestMinuteMs(rollups: readonly AnalyticsMinuteRollup[] | null | undefined): number | null {
  let newest: number | null = null
  for (const row of rollups ?? []) {
    if (row.missing) continue
    const ms = Date.parse(row.minuteTs)
    if (Number.isFinite(ms) && (newest == null || ms > newest)) newest = ms
  }
  return newest
}

/** "1:22": hours and minutes into the stream. */
export function sessionHm(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** "9h 11m", "45m". */
export function sessionLengthLabel(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h}h ${m}m` : `${m}m`
}

/** The busiest measured chat minute: its count and where it sits in the stream. */
export function busiestChatMinute(
  rollups: readonly AnalyticsMinuteRollup[] | null | undefined,
  startedAt: string | null | undefined,
): { count: number; offsetSeconds: number } | null {
  const start = validMs(startedAt)
  if (start == null) return null
  let best: { count: number; offsetSeconds: number } | null = null
  for (const row of rollups ?? []) {
    if (row.missing) continue
    const chat = row.chatCount ?? 0
    const ms = Date.parse(row.minuteTs)
    if (!(chat > 0) || !Number.isFinite(ms)) continue
    if (!best || chat > best.count) best = { count: chat, offsetSeconds: Math.max(0, Math.round((ms - start) / 1000)) }
  }
  return best
}

/** The stream's most used emote (the Emotes tab's first row). */
export function mostUsedEmote(emotes: readonly AnalyticsTopEmote[] | null | undefined): { name: string; count: number } | null {
  let best: AnalyticsTopEmote | null = null
  for (const emote of emotes ?? []) if ((emote.count ?? 0) > 0 && (!best || emote.count > best.count)) best = emote
  return best ? { name: best.name, count: best.count } : null
}

// ---- the picked minute's link ----

/** The page's address with `#t=<seconds>` (parseDeepLinkOffset reads it first); the rest of the address is kept. */
export function momentLinkHref(href: string, seconds: number | null): string {
  const url = new URL(href)
  const hash = new URLSearchParams(url.hash.slice(1))
  if (seconds == null) {
    if (hash.has('t')) {
      hash.delete('t')
      url.hash = hash.toString()
    }
    // Legacy links are also read on reload.
    url.searchParams.delete('offset')
    url.searchParams.delete('t')
  } else {
    hash.set('t', String(Math.max(0, Math.floor(seconds))))
    url.hash = hash.toString()
  }
  return url.toString()
}

// ---- the minute table ----

/** The minute table's page (0 is the newest 120 minutes) that holds `minuteTs`, or null when no row has it. */
export function minuteTablePageFor(
  rows: readonly { minuteTs: string }[],
  minuteTs: string | null | undefined,
  pageSize = 120,
): number | null {
  if (!minuteTs) return null
  const index = rows.findIndex(row => row.minuteTs === minuteTs)
  if (index < 0) return null
  return Math.floor((rows.length - 1 - index) / pageSize)
}

// ---- the Emotes tab: each row's share of the stream's emote uses ----

/** "12%", "<1%"; null when there is no total. */
export function emoteShareLabel(countValue: number, total: number): string | null {
  if (!(total > 0) || !(countValue >= 0)) return null
  const pct = (countValue / total) * 100
  if (pct > 0 && pct < 1) return '<1%'
  return `${Math.round(pct)}%`
}

/** The map's provider field for an emote's provider: twitch, seventv, bttv, ffz or other. */
export function emoteProviderField(provider: string | null | undefined): 'twitch' | 'seventv' | 'bttv' | 'ffz' | 'other' {
  const p = (provider ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  if (p === 'twitch') return 'twitch'
  if (p === '7tv' || p === 'seventv') return 'seventv'
  if (p === 'bttv' || p === 'betterttv') return 'bttv'
  if (p === 'ffz' || p === 'frankerfacez') return 'ffz'
  return 'other'
}

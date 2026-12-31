import { formatMomentOffset, momentClockDisplay, reactionLeadInOffset, reactionMomentWindow, type LiveHeatEmote, type LiveHeatPoint } from '@streampulse/pulse-core'
import type { ExtensionRollup, PulsePayload } from '../../shared/messages.ts'
import { rollupAtOffset, rollupEmoteCount } from '../recapMomentMetrics.ts'
import { t, uiLanguage } from '../uiText.ts'
import { recapReadSpan, recapStreamDurationSeconds } from '../recapChartPeaks.ts'

/** The recap cover's numbers and rows: pure, and only what Pulse measured. */

export const BEST_COUNT = 5

/** Translates, then puts the numbers in: fill('Watch the best {n}', { n: 5 }). */
export const fill = (english: string, values: Record<string, string | number>): string =>
  t(english).replace(/\{(\w+)\}/g, (whole, key: string) => String(values[key] ?? whole))

export const minuteOf = (point: { offsetSeconds: number }): number => Math.floor(point.offsetSeconds / 60)

const EDGE_SECONDS = 600

/**
 * The strongest first. Chat's busiest minute leads even where the ranking,
 * which weighs a minute against the ones around it, left it out: the stats
 * card names it. Hello and goodbye spam only counts when too little else is left.
 * One spike runs over a few minutes, so a minute within three of a kept one is the same moment.
 */
export function strongestPoints(ranked: readonly LiveHeatPoint[], rollups: ExtensionRollup[], count = BEST_COUNT): LiveHeatPoint[] {
  const read = ranked.filter(point => !point.missing && !point.collecting)
  const inside = read.filter(point => !point.streamEdge)
  const peak = busiest(rollups, rollup => rollup.chatCount)
  const last = rollups.reduce((end, rollup) => Math.max(end, rollup.offsetSeconds), 0)
  if (peak && inside.length >= 2 && peak.offsetSeconds >= EDGE_SECONDS && peak.offsetSeconds <= last - EDGE_SECONDS) {
    inside.unshift(minutePoint(peak, ranked))
  }
  const kept: LiveHeatPoint[] = []
  for (const point of inside.length >= 2 ? inside : read) {
    if (kept.length < count && !kept.some(other => Math.abs(minuteOf(other) - minuteOf(point)) < 3)) kept.push(point)
  }
  return kept
}

/** The strongest five, in the order they happened. */
export const bestPoints = (ranked: readonly LiveHeatPoint[], rollups: ExtensionRollup[]): LiveHeatPoint[] =>
  strongestPoints(ranked, rollups).sort((a, b) => a.offsetSeconds - b.offsetSeconds)

const compact = (value: number): string =>
  new Intl.NumberFormat('en-US', { notation: value >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value)

/** "10h 26m", "48m". */
export function formatSpan(seconds: number): string {
  const minutes = Math.max(1, Math.floor(seconds / 60))
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`
}

function busiest(rollups: readonly ExtensionRollup[], value: (rollup: ExtensionRollup) => number): ExtensionRollup | null {
  let best: ExtensionRollup | null = null
  for (const rollup of rollups) {
    if (!rollup.missing && !rollup.unrecorded && value(rollup) > (best ? value(best) : 0)) best = rollup
  }
  return best
}

export interface Figure {
  /** "851" or "×141". */
  value: string
  emote?: LiveHeatEmote
  /** What the number, or the minute, counts. */
  note: string
  /** Both as a row's heading: "LOL ×111", "851 messages". */
  label: string
  /** Chat's own peak. */
  busiest?: boolean
}

/** One moment's number: chat's own peak shows its messages, the rest their top emote. */
export function figureOf(point: LiveHeatPoint, rollups: ExtensionRollup[]): Figure {
  const emote = point.topEmotes.find(item => item.count > 0)
  const peak = busiest(rollups, rollup => rollup.chatCount)
  const messages = point.chatCountUnknown ? 0 : rollupAtOffset(rollups, point.offsetSeconds)?.chatCount || point.chatCount
  if (peak && messages > 0 && Math.floor(peak.offsetSeconds / 60) === minuteOf(point)) {
    return { value: compact(peak.chatCount), emote, note: t('messages in the busiest minute'), label: fill('{n} messages', { n: compact(peak.chatCount) }), busiest: true }
  }
  if (emote) {
    const emotes = point.emoteCountUnknown ? 0 : rollupEmoteCount(rollupAtOffset(rollups, point.offsetSeconds)) || point.emoteCount
    return { value: `×${compact(emote.count)}`, emote, note: emotes > emote.count ? fill('{n} emotes that minute', { n: compact(emotes) }) : emote.name, label: `${emote.name} ×${compact(emote.count)}` }
  }
  return messages > 0 ? { value: compact(messages), note: t('messages that minute'), label: fill('{n} messages', { n: compact(messages) }) } : { value: '', note: point.reasonLabel, label: t(point.reasonLabel) }
}

export interface TourStop {
  point: LiveHeatPoint
  /** Seconds of the VOD. */
  from: number
  to: number
}

const TAIL_SECONDS = 8
const SHORTEST_SECONDS = 45

/** Each moment from just before chat reacted to just after, on the VOD's clock. */
export function tourStops(points: readonly LiveHeatPoint[], vodOriginDeltaSeconds = 0): TourStop[] {
  const stops: TourStop[] = []
  for (const point of points) {
    const start = reactionLeadInOffset(point, 5)
    const from = Math.max(0, start - vodOriginDeltaSeconds)
    const to = Math.max(reactionMomentWindow(point).endSeconds + TAIL_SECONDS, start + SHORTEST_SECONDS) - vodOriginDeltaSeconds
    // Before the VOD begins there is nothing to play.
    if (to - from >= 10) stops.push({ point, from, to })
  }
  return stops
}

export const tourMinutes = (stops: readonly TourStop[]): number =>
  Math.max(1, Math.round(stops.reduce((sum, stop) => sum + stop.to - stop.from, 0) / 60))

export interface StoryRow {
  offsetSeconds: number
  title: string
  detail: string
  emote?: LiveHeatEmote
  /** The moment a picture and a jump go to; none for the last row. */
  point?: LiveHeatPoint
  picture?: boolean
  /** Chat's loudest minute, drawn biggest. */
  lead?: boolean
}

function minutePoint(rollup: ExtensionRollup, points: readonly LiveHeatPoint[]): LiveHeatPoint {
  const listed = points.find(point => minuteOf(point) === Math.floor(rollup.offsetSeconds / 60))
  if (listed) return listed
  return {
    minuteTs: '', offsetSeconds: rollup.offsetSeconds, score: 0, estimated: false, reason: 'manual', reasonLabel: 'Moment',
    chatCount: rollup.chatCount, emoteCount: rollupEmoteCount(rollup), topEmotes: (rollup.topEmotes ?? []) as LiveHeatEmote[], collecting: false,
  }
}

/** Start to end, one row a minute, when at least three things were measured. */
export function storyRows(payload: PulsePayload, points: readonly LiveHeatPoint[], rollups: ExtensionRollup[]): StoryRow[] {
  const rows: StoryRow[] = []
  const taken = new Set<number>()
  const add = (point: LiveHeatPoint, title: string, detail: string, picture = true, emote: LiveHeatEmote | undefined = picture ? point.topEmotes.find(item => item.count > 0) : undefined): void => {
    if (taken.has(minuteOf(point))) return
    taken.add(minuteOf(point))
    rows.push({ offsetSeconds: momentClockDisplay(point).approximate ? minuteOf(point) * 60 : point.offsetSeconds, title: t(title), detail, emote, point, picture, lead: title === 'Chat at its loudest' })
  }
  const row = (rollup: ExtensionRollup | null, title: string, detail: (rollup: ExtensionRollup) => string, picture = true, emote?: LiveHeatEmote): void => {
    if (rollup) add(minutePoint(rollup, points), title, detail(rollup), picture, emote)
  }
  row(busiest(rollups, rollup => rollup.chatCount), 'Chat at its loudest', rollup => fill('{n} messages in one minute', { n: compact(rollup.chatCount) }))
  row(busiest(rollups, rollupEmoteCount), 'Most emotes in a minute', rollup => fill('{n} emotes', { n: compact(rollupEmoteCount(rollup)) }))
  let top: { rollup: ExtensionRollup; emote: LiveHeatEmote } | null = null
  for (const rollup of rollups) {
    for (const emote of rollup.missing ? [] : rollup.topEmotes ?? []) {
      if ((emote.count ?? 0) > (top?.emote.count ?? 0)) top = { rollup, emote: emote as LiveHeatEmote }
    }
  }
  const lead = top
  if (lead) row(lead.rollup, 'One emote takes over', () => `${lead.emote.name} ×${compact(lead.emote.count)}`, true, lead.emote)
  const first = bestPoints(points, rollups)[0]
  if (first) add(first, 'It takes off', figureOf(first, rollups).label)
  row(busiest(rollups, rollup => rollup.viewerCount ?? 0), 'Most people watching', rollup => fill('{n} viewers', { n: compact(rollup.viewerCount ?? 0) }), false)
  if (rows.length < 3) return []
  const end = recapStreamDurationSeconds(payload)
  const total = payload.recap?.totalMessages ?? rollups.reduce((sum, rollup) => sum + (rollup.missing ? 0 : rollup.chatCount), 0)
  if (end > 0) rows.push({ offsetSeconds: end, title: t('Stream ends'), detail: total > 0 ? fill('{n} messages in all', { n: compact(total) }) : '' })
  return rows.sort((a, b) => a.offsetSeconds - b.offsetSeconds)
}

/** "10h 26m, start to end", or the part Pulse read. */
export function storyTitle(payload: PulsePayload): string {
  const read = recapReadSpan(payload)
  const whole = formatSpan(recapStreamDurationSeconds(payload))
  if (read.full) return fill('{time}, start to end', { time: whole })
  return read.lateStartSeconds ? fill('Read from {time} on', { time: formatMomentOffset(read.lateStartSeconds) }) : fill('{part} of {whole} read', { part: formatSpan(read.readSeconds), whole })
}

/** First and last watched minute, both included. */
export type MinuteRange = readonly [number, number]

export const sawMinute = (ranges: readonly MinuteRange[], minute: number): boolean => ranges.some(([from, to]) => minute >= from && minute <= to)

/** "Last live yesterday · 10h 48m". */
export function lastLive(payload: PulsePayload, now = new Date()): string {
  const duration = recapStreamDurationSeconds(payload)
  const started = Date.parse(payload.startedAt ?? '')
  const ended = Date.parse(payload.endedAt ?? payload.latestEndedAt ?? '') || (started && duration ? started + duration * 1000 : NaN)
  if (!Number.isFinite(ended)) return ''
  const day = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const days = Math.round((day(now) - day(new Date(ended))) / 86_400_000)
  const when = days <= 0 ? t('Last live today') : days === 1 ? t('Last live yesterday') : days < 7 ? fill('Last live {n} days ago', { n: days })
    : fill('Last live on {date}', { date: new Date(ended).toLocaleDateString(uiLanguage(), { month: 'long', day: 'numeric' }) })
  return duration ? `${when} · ${formatSpan(duration)}` : when
}

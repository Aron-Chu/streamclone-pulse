import { computeTrend, type LiveHeatPoint } from '@streampulse/pulse-core'
import { extensionEmoteImageUrls } from '../../shared/emoteUrl.ts'
import type { ExtensionEmote, ExtensionRollup, PulsePayload } from '../../shared/messages.ts'
import { TOP_WIDE, type TopWidget } from '../../shared/topSlotContract.ts'
import type { TubeEmote } from './emoteTube.ts'

export const isWide = (id: TopWidget): boolean => (TOP_WIDE as readonly string[]).includes(id)

/**
 * ★G1, a tap on a gallery tile. `pick` is the left half, then the right; `half`
 * is where the next small one goes. A wide one takes the whole top. A small one
 * fills that half, or leaves when tapped again: the one left moves to the left
 * half, and nothing left is the tube.
 */
export function pickTop(pick: readonly TopWidget[], id: TopWidget, half: number): { pick: TopWidget[]; half: number } {
  if (isWide(id)) return { pick: [id], half: 1 }
  if (isWide(pick[0])) return { pick: [id], half: 1 }
  if (pick.includes(id)) {
    const rest = pick.filter(other => other !== id)
    return rest.length ? { pick: rest, half: 1 } : { pick: ['tube'], half: 1 }
  }
  const halves = [pick[0], pick[1]]
  halves[half ? 1 : 0] = id
  const next = halves.filter(Boolean) as TopWidget[]
  return { pick: next, half: next.length < 2 ? 1 : half }
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** ★T3: a stream offset as Twitch's player writes it, "2:04:00" past an hour and "4:30" under one. */
export const streamClock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const ms = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
  return h ? `${h}:${ms}` : ms.replace(/^0/, '')
}

/** "2h 05m", or "45m" under an hour. */
export const streamLength = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  return hours ? `${hours}h ${pad(minutes)}m` : `${minutes}m`
}

/** "1m ago": how old a minute's figure is. */
export const ago = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds))
  return s >= 3600 ? `${Math.floor(s / 3600)}h ago` : s >= 60 ? `${Math.floor(s / 60)}m ago` : 'just now'
}

/** Seconds since the stream started, or null without a start time. */
export const streamSeconds = (startedAt: string | undefined, now: number): number | null => {
  const start = Date.parse(startedAt ?? '')
  return Number.isFinite(start) ? Math.max(0, (now - start) / 1000) : null
}

/** A minute the backend closed with its counts (pulse-core's completed-minute rule). */
export const finished = (r: ExtensionRollup): boolean => !r.missing && !r.unrecorded
  && (typeof r.finalized === 'boolean' ? r.finalized : (r.viewerSamples ?? 0) > 0 || r.chatCount > 0 || (r.totalEmoteCount ?? 0) > 0)

export const minutesOf = (payload: PulsePayload): ExtensionRollup[] =>
  payload.rollups.length ? payload.rollups : payload.fullRollups ?? []

/** The last finished minute of the stream so far. */
export const lastFinished = (payload: PulsePayload): ExtensionRollup | undefined => minutesOf(payload).filter(finished).pop()

/** The recorded minute that holds stream offset `offset`. */
export const minuteAt = (payload: PulsePayload, offset: number): ExtensionRollup | undefined =>
  (payload.fullRollups?.length ? payload.fullRollups : payload.rollups).find(r => !r.missing && offset >= r.offsetSeconds && offset < r.offsetSeconds + 60)

/** A spike the backend marked in the minute starting at `start`. */
export const peakIn = (payload: PulsePayload, start: number): boolean =>
  (payload.peaks ?? []).some(peak => peak.offsetSeconds >= start && peak.offsetSeconds < start + 60)

/** A minute's top emotes, most used first, with a picture each can be drawn from. */
export const emoteRows = (emotes: readonly ExtensionEmote[] | undefined, backendUrl: string): TubeEmote[] =>
  [...emotes ?? []]
    .filter(emote => emote.count > 0)
    .sort((a, b) => b.count - a.count)
    .map(emote => ({ name: emote.name, src: extensionEmoteImageUrls(emote, backendUrl, 2)[0], n: emote.count }))

/** The emotes of the last 30 seconds of chat, most used first. */
export function windowRows(window: ReadonlyArray<{ at: number; emotes: readonly TubeEmote[] }>, now: number): TubeEmote[] {
  const by = new Map<string, TubeEmote>()
  for (const second of window) {
    if (now - second.at > 30_000) continue
    for (const emote of second.emotes) {
      const seen = by.get(emote.name)
      if (seen) seen.n += emote.n
      else by.set(emote.name, { ...emote })
    }
  }
  return [...by.values()].sort((a, b) => b.n - a.n)
}

/**
 * ★3B: Chat right now over the last 30 seconds: the average of each second's lines a minute, and a trace
 * of ten 3-second bars, oldest first (null: no reading in those 3 s).
 */
export function windowRate(window: ReadonlyArray<{ at: number; rate: number }>, now: number): { perMinute?: number; trace: (number | null)[] } {
  const bars: number[][] = Array.from({ length: 10 }, () => [])
  for (const second of window) {
    const age = now - second.at
    if (age >= 0 && age <= 30_000) bars[9 - Math.min(9, Math.floor(age / 3000))].push(second.rate)
  }
  const mean = (rates: number[]): number => rates.reduce((sum, n) => sum + n, 0) / rates.length
  const all = bars.flat()
  return { perMinute: all.length ? Math.round(mean(all)) : undefined, trace: bars.map(rates => (rates.length ? mean(rates) : null)) }
}

/** A finished minute's viewers: a sampled minute without a count is a measured 0; a minute without samples is unknown. */
export const viewersOf = (r: ExtensionRollup): number | null =>
  (r.viewerSamples ?? 0) > 0 ? r.viewerCount ?? 0 : r.viewerSamples == null && (r.viewerCount ?? 0) > 0 ? r.viewerCount! : null

/**
 * ★T1: the emotes climbing in the last finished minute, by Right now's arrow
 * rule (computeTrend) against their average over the up to 5 finished minutes
 * before it. A minute that does not list an emote counts it at that minute's
 * lowest listed count, the most it can have had, so a climb is never overstated.
 * None until two minutes have finished.
 */
export function climbing(payload: PulsePayload): Set<string> {
  const done = minutesOf(payload).filter(finished).slice(-6)
  const last = done.pop()
  const up = new Set<string>()
  if (!last || !done.length) return up
  const before = done.map(r => {
    const counts = new Map((r.topEmotes ?? []).map(e => [e.name, e.count]))
    return { counts, floor: Math.min(...counts.values()) }
  })
  for (const emote of last.topEmotes ?? []) {
    const average = before.reduce((sum, m) => sum + (m.counts.get(emote.name) ?? (Number.isFinite(m.floor) ? m.floor : 0)), 0) / before.length
    if (emote.count > 0 && computeTrend(emote.count, average) === 'up') up.add(emote.name)
  }
  return up
}

/** The chart's latest spike. Its list is ranked by reaction, so the latest is the largest offset, not the first. */
export const latestSpike = (points: readonly LiveHeatPoint[]): LiveHeatPoint | undefined =>
  points.reduce<LiveHeatPoint | undefined>((latest, point) => (!latest || point.offsetSeconds > latest.offsetSeconds ? point : latest), undefined)

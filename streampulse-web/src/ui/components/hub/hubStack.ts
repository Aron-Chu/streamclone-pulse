/**
 * What the hub graph draws (L1, picked 30 Dec): one measure as bars, Twitch
 * stacked on Kick, and one line over them. Pure: the chart, the numbers and the
 * key all read from here.
 *
 * - Chat, emotes and "usual" are counts a minute, so their line shares the
 *   bars' scale. Viewers are not: that line keeps its own shape and is read
 *   from the figure on it, never from the bars' axis.
 * - Minutes nobody counted are gaps. Kick's missing minutes leave Twitch's part
 *   of the bar standing alone.
 */
import { niceTicks, type SpChartData } from '@streampulse/pulse-charts/spchart'
import type { HubActivityPoint } from '../../../lib/publicHub'
import type { HubActivitySpModel } from './hubActivitySpModel'

export type HubBarKey = 'chat' | 'emotes' | 'viewers'
export type HubLineKey = HubBarKey | 'usual' | 'off'
export interface HubSites { twitch: boolean; kick: boolean }

/** A viewer line uses this much of the space the bars have. */
const OWN_SCALE_SHARE = 0.97

export const HUB_LINE_NAMES: Record<HubLineKey, string> = { viewers: 'Watching', emotes: 'Emotes', chat: 'Chat', usual: 'Usual', off: 'Off' }

/** The lines on offer: whatever the bars are not showing, and nothing we have no numbers for. */
export function hubLineChoices(bars: HubBarKey, has: { viewers: boolean; usual: boolean }): HubLineKey[] {
  const keys: HubLineKey[] = ['viewers', 'emotes', 'chat']
  return [...keys.filter((key) => key !== bars && (key !== 'viewers' || has.viewers)), ...(has.usual ? (['usual'] as const) : []), 'off']
}

/** The picked line, or the nearest one on offer when the bars took it (or its numbers went away). */
export function hubLineFor(picked: HubLineKey, choices: readonly HubLineKey[]): HubLineKey {
  return choices.includes(picked) ? picked : choices[0]!
}

/** Twitch and Kick added up on the graph's own bars. A bar Kick was not counted on keeps Twitch's number. */
export function hubBothSites(twitch: readonly HubActivityPoint[], kick: readonly HubActivityPoint[]): HubActivityPoint[] {
  const byTime = new Map(kick.map((point) => [point.t, point]))
  return twitch.map((point) => {
    const more = byTime.get(point.t)
    if (!more || more.hasChatRollup !== true || point.hasChatRollup !== true) return point
    return { ...point, chat: point.chat + more.chat, ...(point.emotes != null ? { emotes: point.emotes + (more.emotes ?? 0) } : {}), other: (point.other ?? 0) + (more.emotes ?? 0) }
  })
}

export interface HubStack {
  /** `chat` is the bars' measure and `overlay` the line as drawn; `emotes` and `viewers` stay as served. */
  data: SpChartData
  /** The line's real values a sample, for the figure on it. */
  line: ArrayLike<number> | null
  /** The bars' tallest sample. */
  peak: number
}

const peakOf = (values: ArrayLike<number>, coverage: ArrayLike<number>) => {
  let peak = 0
  for (let i = 0; i < values.length; i += 1) if (coverage[i] !== 2 && values[i]! > peak) peak = values[i]!
  return peak
}

/** Viewers are read every few minutes: at one-minute bars the line joins readings this close together. */
const JOIN_READINGS_MS = 10 * 60_000

/** The same values with short spaces between two readings filled along a straight line; longer ones stay gaps. */
export function joinReadings(values: ArrayLike<number>, stepMs: number): Float64Array {
  const out = Float64Array.from(values)
  let last = -1
  for (let i = 0; i < out.length; i += 1) {
    if (!Number.isFinite(out[i])) continue
    if (last >= 0 && i - last > 1 && (i - last) * stepMs <= JOIN_READINGS_MS) {
      for (let j = last + 1; j < i; j += 1) out[j] = out[last]! + ((out[i]! - out[last]!) * (j - last)) / (i - last)
    }
    last = i
  }
  return out
}

export function hubStack(model: HubActivitySpModel, bars: HubBarKey, line: HubLineKey, usual: ArrayLike<number> | null = null): HubStack {
  const { data } = model
  const values = data[bars]
  // a bar with no viewer sample is a gap of its own
  const coverage = bars === 'viewers' ? Uint8Array.from({ length: model.count }, (_, i) => (Number.isFinite(values[i]) ? 0 : 2)) : data.coverage
  const real = line === 'off' ? null : line === 'usual' ? usual : data[line]
  const peak = peakOf(values, coverage)
  let overlay: ArrayLike<number> | null = real && line === 'viewers' ? joinReadings(real, data.stepMs) : real
  if (real && overlay && line !== 'usual' && (line === 'viewers' || bars === 'viewers')) {
    // another unit: the line takes the bars' space, and its figure says how much
    const ticks = niceTicks(peak, 3)
    const top = peakOf(real, data.coverage)
    const scale = top > 0 ? ((ticks[ticks.length - 1] || 1) * OWN_SCALE_SHARE) / top : 0
    overlay = Float64Array.from(overlay, (value) => value * scale)
  }
  return { data: { ...data, chat: values, coverage, overlay }, line: real, peak }
}

/** Mean of the counted samples in [from, to); NaN when there are none. */
export function sampleMean(values: ArrayLike<number> | null | undefined, coverage: ArrayLike<number>, from: number, to: number): number {
  let sum = 0
  let count = 0
  for (let i = from; values && i < to; i += 1) {
    if (coverage[i] === 2 || !Number.isFinite(values[i])) continue
    sum += values[i]!
    count += 1
  }
  return count ? sum / count : Number.NaN
}

/**
 * Kick's part of a bar both sites are drawn on: its count over every minute the
 * bar averages, so the two parts add up to the bar. `partial` when Kick missed
 * some of those minutes, which makes it a minimum. Null when it missed them all.
 */
export function kickPart(kick: HubActivitySpModel, values: ArrayLike<number>, coverage: ArrayLike<number>, from: number, to: number): { value: number; partial: boolean } | null {
  let sum = 0
  let minutes = 0
  let counted = 0
  for (let i = from; i < to; i += 1) {
    if (coverage[i] === 2) continue
    minutes += 1
    if (kick.data.coverage[i] === 2 || !Number.isFinite(values[i])) continue
    sum += values[i]!
    counted += 1
  }
  return counted ? { value: sum / minutes, partial: counted < minutes } : null
}

export interface HubGap { startMs: number; endMs: number }

/**
 * Kick's missing stretch to point at: the longest run of bars Twitch was counted
 * on and Kick was not, after Kick's first counted bar. `since` is that first
 * bar, when Kick starts later than the graph does.
 */
export function hubKickGap(twitch: HubActivitySpModel, kick: HubActivitySpModel): { gap: HubGap | null; since: number | null } {
  const { startMs, stepMs } = kick.data
  const counted = (model: HubActivitySpModel, i: number) => model.data.coverage[i] !== 2
  let first = 0
  while (first < kick.count && !counted(kick, first)) first += 1
  if (first >= kick.count) return { gap: null, since: null }
  let best: [number, number] | null = null
  for (let i = first; i < kick.count; i += 1) {
    if (counted(kick, i) || !counted(twitch, i)) continue
    const from = i
    while (i + 1 < kick.count && !counted(kick, i + 1) && counted(twitch, i + 1)) i += 1
    if (!best || i + 1 - from > best[1] - best[0]) best = [from, i + 1]
  }
  return {
    gap: best && { startMs: startMs + best[0] * stepMs, endMs: startMs + best[1] * stepMs },
    since: first > 0 ? startMs + first * stepMs : null,
  }
}

/**
 * The day in emotes, on the Emotes page (mock e-emotes): one bar per closed
 * clock hour of the window, its emote uses summed from the map's own counts
 * (each interval's top 10, HubEmoteAgg.series), split by provider. Uses outside
 * an emote's top-10 intervals are never sent, so every total is a lower bound,
 * as every count on the map is. Nothing here estimates.
 */
import type { HubEmoteMapData } from './hubV5EmoteMapModel'
import { formatHubInt, hubClock, hubClockRange } from './hubV5Model'

export type DayProvider = 'twitch' | 'seventv' | 'bttv' | 'ffz' | 'other'
/** Bottom to top in a bar; "other" is a provider the hub names that is none of the four, drawn only when sent. */
export const DAY_PROVIDERS: readonly DayProvider[] = ['twitch', 'seventv', 'bttv', 'ffz', 'other']
const DAY_PROVIDER_NAMES: Record<DayProvider, string> = { twitch: 'Twitch', seventv: '7TV', bttv: 'BTTV', ffz: 'FFZ', other: 'other' }

/** One step of Play the day. */
export const DAY_STEP_MS = 1200
/** A bar's rise on first view, and the most the stagger adds across all of them. */
export const DAY_RISE_MS = 420
export const DAY_STAGGER_MS = 300

const HOUR = 60 * 60_000

/** The provider's stack in a bar. The hub spells 7TV either way. */
export function dayProvider(prov: string): DayProvider {
  const p = prov.toLowerCase()
  return p === 'twitch' ? 'twitch' : p === 'seventv' || p === '7tv' ? 'seventv' : p === 'bttv' ? 'bttv' : p === 'ffz' ? 'ffz' : 'other'
}

export interface EmoteDayHour {
  /** The hour's start on the viewer's clock, and its end: the map's range is from <= t < to. */
  from: number
  to: number
  /** Its intervals' summed top-10 counts: at least this many uses. */
  total: number
  by: Record<DayProvider, number>
}

/** The start of the clock hour t falls in, on the viewer's own clock. */
export function localHourStart(t: number): number {
  const d = new Date(t)
  d.setMinutes(0, 0, 0)
  return d.getTime()
}

/**
 * Every clock hour wholly inside the answer (its first interval's start to its last closed interval's end), oldest
 * first, each interval counted in the hour its start falls in. None when the intervals are longer than an hour.
 */
export function emoteDayHours(data: Pick<HubEmoteMapData, 'emotes' | 't0' | 't1' | 'bucketMinutes'> | null): EmoteDayHour[] {
  if (!data || !(data.bucketMinutes <= 60)) return []
  let first = localHourStart(data.t0)
  if (first < data.t0) first += Math.ceil((data.t0 - first) / HOUR) * HOUR
  const n = Math.floor((data.t1 - first) / HOUR)
  if (!(n > 0)) return []
  const hours: EmoteDayHour[] = Array.from({ length: n }, (_, i) => ({
    from: first + i * HOUR,
    to: first + (i + 1) * HOUR,
    total: 0,
    by: { twitch: 0, seventv: 0, bttv: 0, ffz: 0, other: 0 },
  }))
  for (const a of data.emotes) {
    const p = dayProvider(a.prov)
    for (const s of a.series) {
      const i = Math.floor((s.t - first) / HOUR)
      if (i < 0 || i >= n) continue
      hours[i]!.by[p] += s.c
      hours[i]!.total += s.c
    }
  }
  return hours
}

/** "2 PM" under a bar: the hub's clock without a zero minute. */
export const dayHourLabel = (t: number) => hubClock(t).replace(/:00(?=\s)/, '')

/** Every third clock hour carries its label (12 AM, 3 AM, ...), every sixth on a phone, so labels never shift on a poll. */
export function dayLabelStep(t: number): 0 | 3 | 6 {
  const h = new Date(t).getHours()
  return h % 6 === 0 ? 6 : h % 3 === 0 ? 3 : 0
}

/** The line beside the heading: what the map shows. */
export function dayStatus(hour: Pick<EmoteDayHour, 'from' | 'to'> | null, windowLabel: string): string {
  return hour ? `Showing ${hubClockRange(hour.from, hour.to)}` : `Showing the last ${windowLabel}`
}

export const dayBackLabel = (windowLabel: string) => `Back to ${windowLabel}`

function pct(x: number): string {
  const p = Math.round(x * 100)
  return p < 1 ? '<1%' : `${p}%`
}

/** What a bar says to a screen reader: "2:00–3:00 PM: at least 12,345 uses. Twitch 75%, 7TV 24%, BTTV <1%". */
export function dayHourWords(h: EmoteDayHour): string {
  const when = hubClockRange(h.from, h.to)
  if (!(h.total > 0)) return `${when}: no emote counts`
  const mix = DAY_PROVIDERS.filter((p) => h.by[p] > 0).map((p) => `${DAY_PROVIDER_NAMES[p]} ${pct(h.by[p] / h.total)}`)
  return `${when}: at least ${formatHubInt(h.total)} uses. ${mix.join(', ')}`
}

/** A bar's delay in its first rise: together never more than DAY_STAGGER_MS. */
export const dayRiseDelay = (i: number, n: number) => (n > 1 ? Math.round((i * Math.min(14, DAY_STAGGER_MS / (n - 1)))) : 0)

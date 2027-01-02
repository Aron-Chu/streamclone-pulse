/**
 * What the Kick pages read (/kick and /kick/<channel>, VITE_PUBLIC_KICK_PAGES).
 *
 * GET /v1/public/kick, /v1/public/kick/<slug>: the channels we count and one channel's last 24 hours (the backend's
 * docs/public-kick-channel.md). A minute with no row was quiet or was missed: it is unknown, never zero.
 *
 * GET /v1/public/kick-ranking?window=24h|7d|30d (default 7d): not built on the server yet (1 Jan 2027). What the pages
 * expect of it:
 *   { schemaVersion: 1, platform: 'kick', window, generatedAt,
 *     days: ['2026-12-25', …],                     the last seven whole UTC days, oldest first, whatever the window
 *     channels: [{ slug, name?, chat, days: [n | null, …], timesUsual? }] }   every counted channel, most chat first
 * `chat` adds up the window's counted messages. A channel's `days` line up with the top-level `days`; null is a day
 * we counted too little of, or one with no counted chat from this channel: unknown, never zero. `timesUsual` is its recent chat against its own usual at this time of day, left out when we can't say.
 */
import { apiClient } from './apiClient'

export type KickWindow = '24h' | '7d' | '30d'
/** `chatPerMin` averages the minutes with chat in the last 35. Left out when the last five had none. */
export interface KickCounted { slug: string; chatPerMin?: number }
export interface KickList { countingNow: boolean; total: number; channels: KickCounted[] }
export interface KickRanked { slug: string; name: string; chat: number; days: (number | null)[]; timesUsual?: number }
export interface KickRanking { window: KickWindow; days: string[]; channels: KickRanked[] }
export interface KickMinute { t: number; chat: number }
/** Null: we don't count this channel. It says nothing about whether Kick has it. */
export type KickChannel = { countingNow: boolean; chatActive: boolean; start: number; end: number; partlyMinutes: number; minutes: KickMinute[] } | null

export const KICK_SLUG = /^[a-z0-9_-]{1,64}$/
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
const time = (value: unknown) => typeof value === 'string' ? Date.parse(value) : Number.NaN
const slugOf = (row: { slug?: unknown } | null | undefined) => typeof row?.slug === 'string' && KICK_SLUG.test(row.slug) ? row.slug : null
const DAY = /^\d{4}-\d{2}-\d{2}$/

async function read(path: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  const { data } = await apiClient<Record<string, unknown> | null>(path, { signal })
  if (!data || data.schemaVersion !== 1 || data.platform !== 'kick') throw new Error(`Unexpected answer from ${path}`)
  return data
}
const rows = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : []

export async function fetchKickList(signal: AbortSignal): Promise<KickList> {
  const data = await read('/v1/public/kick', signal)
  const channels = rows<{ slug?: string; chatPerMin?: number }>(data.channels).flatMap((row): KickCounted[] => {
    const slug = slugOf(row)
    return slug ? [{ slug, ...(number(row.chatPerMin) ? { chatPerMin: row.chatPerMin } : {}) }] : []
  })
  return { countingNow: data.countingNow === true, total: number(data.total) ? data.total : channels.length, channels }
}

export async function fetchKickRanking(window: KickWindow, signal: AbortSignal): Promise<KickRanking> {
  const data = await read(`/v1/public/kick-ranking?window=${window}`, signal)
  // Another window's numbers under this window's name would be wrong, so they count as no answer.
  if (data.window !== window || !Array.isArray(data.channels)) throw new Error('Unexpected Kick ranking')
  const days = rows<string>(data.days).filter((day) => typeof day === 'string' && DAY.test(day)).slice(-7)
  const channels = rows<Partial<KickRanked>>(data.channels).flatMap((row): KickRanked[] => {
    const slug = slugOf(row)
    if (!slug || !number(row.chat)) return []
    const own = rows<number | null>(row.days)
    return [{
      slug, name: typeof row.name === 'string' && row.name.trim() ? row.name.trim().slice(0, 64) : slug, chat: row.chat,
      days: days.map((_, index) => own.length === days.length && number(own[index]) ? own[index] : null),
      ...(number(row.timesUsual) ? { timesUsual: row.timesUsual } : {}),
    }]
  })
  return { window, days, channels: channels.sort((a, b) => b.chat - a.chat || (a.slug < b.slug ? -1 : 1)) }
}

export async function fetchKickChannel(slug: string, signal: AbortSignal): Promise<KickChannel> {
  const data = await read(`/v1/public/kick/${encodeURIComponent(slug)}`, signal)
  if (data.counted === false) return null
  const start = time(data.start), end = time(data.end)
  if (!(end > start)) throw new Error('Unexpected Kick channel')
  const minutes = rows<{ t?: string; chat?: number }>(data.minutes).flatMap((row): KickMinute[] => {
    const t = time(row?.t)
    return t >= start && t < end && number(row.chat) ? [{ t, chat: row.chat }] : []
  })
  const partly = (data.totals as { partlyMinutes?: unknown } | undefined)?.partlyMinutes
  return { countingNow: data.countingNow === true, chatActive: data.chatActive === true, start, end, partlyMinutes: number(partly) ? partly : 0, minutes }
}

const QUARTER = 15 * 60_000
export interface QuarterBar { at: number; perMin: number | null }
/**
 * Counts as 15-minute bars of messages a minute, averaged over the minutes that were counted. A quarter with none is
 * null. `span` is how many minutes each count covers.
 */
export function quarterBars(counts: readonly KickMinute[], start: number, end: number, span = 1): QuarterBar[] {
  const sums = new Map<number, { chat: number; minutes: number }>()
  for (const { t, chat } of counts) {
    const at = Math.floor((t - start) / QUARTER)
    const sum = sums.get(at) ?? { chat: 0, minutes: 0 }
    sums.set(at, { chat: sum.chat + chat, minutes: sum.minutes + span })
  }
  return Array.from({ length: Math.ceil((end - start) / QUARTER) }, (_, index) => {
    const sum = sums.get(index)
    return { at: start + index * QUARTER, perMin: sum ? sum.chat / sum.minutes : null }
  })
}

/** The average of the minutes that had chat in the last 35, as the list counts it. Null when the last five had none. */
export function recentRate(channel: NonNullable<KickChannel>): number | null {
  const recent = channel.minutes.filter((minute) => minute.chat > 0 && minute.t >= channel.end - 35 * 60_000)
  return channel.chatActive && recent.length ? recent.reduce((sum, minute) => sum + minute.chat, 0) / recent.length : null
}

import { displayMomentReasonLabel, reactionAnalyticalOffset } from '@streampulse/pulse-core'
import type { ExtensionPeak } from '../shared/messages.ts'
import type { HubLive } from '../shared/hubSnapshot.ts'
import { getBackendUrl } from '../shared/storage.ts'
import { keptVodOriginDelta } from '../shared/vodOriginAlignment.ts'
import { getYourStreamers, type StreamerRow } from '../shared/yourStreamers.ts'
import { fetchWithTimeout, readResponseText } from './api.ts'
import { loadHubLive } from './hubSnapshot.ts'

/** Feeds read per answer: the five busiest live ones (★S2). */
export const STREAMER_FEEDS = 5
/** Each feed is read at most once in this long, however many tabs ask. */
export const STREAMER_FEED_MS = 2 * 60_000

type Moment = NonNullable<StreamerRow['moment']>
/** When each feed was last read and what it said, by login. */
type Kept = Record<string, { at: number; moment: Moment | null }>

/** In storage.session, so a worker Chrome stopped and restarted still keeps the 2-minute limit. */
const SESSION_KEY = 'yourStreamersFeeds:v1'

export interface YourStreamersDeps {
  now: () => number
  list: () => Promise<string[]>
  live: () => Promise<HubLive[]>
  feed: (login: string) => Promise<unknown>
  read: () => Promise<Kept>
  write: (value: Kept) => Promise<void>
}

/**
 * One channel's public Pulse feed. No credential and no cookies: the request
 * says which channel, never who asked or what else is on their list.
 */
export async function fetchPublicFeed(login: string, root?: string): Promise<unknown> {
  const base = root ?? await getBackendUrl()
  const res = await fetchWithTimeout(`${base}/v1/extension/pulse/channels/${encodeURIComponent(login)}`, { headers: { Accept: 'application/json' }, credentials: 'omit' }, { timeoutMs: 8_000 })
  if (!res.ok) throw new Error(`pulse ${res.status}`)
  return JSON.parse(await readResponseText(res, 8 * 1024 * 1024))
}

const defaultDeps: YourStreamersDeps = {
  now: () => Date.now(),
  list: getYourStreamers,
  live: () => loadHubLive(),
  feed: login => fetchPublicFeed(login),
  read: async () => {
    const stored = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY]
    return stored && typeof stored === 'object' ? stored as Kept : {}
  },
  write: value => chrome.storage.session.set({ [SESSION_KEY]: value }),
}

/**
 * The stream's latest moment, from StreamPulse only: the newest peak that is
 * not hello or goodbye spam. Its replay link is the VOD at that second, as the
 * panel's own jumps open it; without a VOD id there is no link, never a guess.
 */
export function latestMoment(raw: unknown): Moment | null {
  if (!raw || typeof raw !== 'object') return null
  const feed = raw as { isLive?: unknown; startedAt?: unknown; vodId?: unknown; vodOriginDeltaSeconds?: unknown; peaks?: unknown }
  const start = typeof feed.startedAt === 'string' ? Date.parse(feed.startedAt) : NaN
  if (feed.isLive !== true || !Number.isFinite(start) || !Array.isArray(feed.peaks)) return null
  const peak = (feed.peaks as ExtensionPeak[])
    .filter(p => p && typeof p.offsetSeconds === 'number' && Number.isFinite(p.offsetSeconds) && p.offsetSeconds >= 0 && !p.streamEdge)
    .sort((a, b) => b.offsetSeconds - a.offsetSeconds)[0]
  if (!peak) return null
  const second = reactionAnalyticalOffset(peak)
  const vod = typeof feed.vodId === 'string' && /^\d+$/.test(feed.vodId) ? feed.vodId : null
  const moment: Moment = { label: displayMomentReasonLabel(peak.reasons?.[0] ?? '', peak.reasonLabel), at: start + second * 1000 }
  if (vod) moment.href = `https://www.twitch.tv/videos/${vod}?t=${Math.max(0, second - (keptVodOriginDelta(feed.vodOriginDeltaSeconds) ?? 0))}s`
  return moment
}

/** Feeds being read now, so tabs asking together share one request. */
const feeds = new Map<string, { at: number; moment: Promise<Moment | null> }>()

/**
 * Your streamers who are live now, busiest first, each of the busiest five with
 * its latest moment. The list is read here, never taken from the asking tab.
 * `here` is the channel the tab shows: its display name comes back when the hub
 * knows it, for the card's "Add" line.
 */
export async function loadYourStreamers(here?: string, deps: YourStreamersDeps = defaultDeps): Promise<{ live: StreamerRow[]; here?: string }> {
  const [list, live] = await Promise.all([deps.list(), deps.live()])
  const wanted = new Set(list)
  const rows: StreamerRow[] = live
    .filter(channel => wanted.has(channel.login))
    .sort((a, b) => b.viewers - a.viewers)
    .map(({ login, displayName, category, viewers }) => ({ login, name: displayName, category, viewers }))
  const now = deps.now()
  const fresh = (at: number): boolean => now - at >= 0 && now - at < STREAMER_FEED_MS
  for (const [login, kept] of feeds) if (!fresh(kept.at)) feeds.delete(login)
  const saved = await deps.read().catch((): Kept => ({}))
  const next: Kept = {}
  let read = false
  await Promise.all(rows.slice(0, STREAMER_FEEDS).map(async row => {
    let kept = saved[row.login]
    if (!kept || !fresh(kept.at)) {
      let reading = feeds.get(row.login)
      if (!reading) feeds.set(row.login, reading = { at: now, moment: deps.feed(row.login).then(latestMoment, () => null) })
      kept = { at: reading.at, moment: await reading.moment }
      read = true
    }
    next[row.login] = kept
    if (kept.moment) row.moment = kept.moment
  }))
  if (read || Object.keys(saved).length !== Object.keys(next).length) await deps.write(next).catch(() => undefined)
  const name = here ? live.find(channel => channel.login === here)?.displayName : undefined
  return name ? { live: rows, here: name } : { live: rows }
}

/** Forgets the feeds being read, as a restarted worker does (tests). */
export function clearStreamerFeeds(): void {
  feeds.clear()
}

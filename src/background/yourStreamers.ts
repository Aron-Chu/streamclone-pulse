import { displayMomentReasonLabel, reactionAnalyticalOffset } from '@streampulse/pulse-core'
import type { ExtensionPeak, ExtensionRollup } from '../shared/messages.ts'
import type { HubLive } from '../shared/hubSnapshot.ts'
import { getBackendUrl } from '../shared/storage.ts'
import { keptVodOriginDelta } from '../shared/vodOriginAlignment.ts'
import type { FollowsSummary } from '../shared/twitchFollows.ts'
import { getHiddenFollows, getYourStreamers, type StreamerRow } from '../shared/yourStreamers.ts'
import { fetchWithTimeout, readResponseText } from './api.ts'
import { loadHubLive } from './hubSnapshot.ts'
import type { FollowLive, FollowsAnswer } from './twitchFollows.ts'
import { twitchFollows } from './twitchFollowsRuntime.ts'

/** Feeds read per answer: the five busiest live ones (★S2). */
export const STREAMER_FEEDS = 5
/** Each feed is read at most once in this long, however many tabs ask. */
export const STREAMER_FEED_MS = 2 * 60_000

type Moment = NonNullable<StreamerRow['moment']>
/** When each feed was last read and what it said, by login. */
type Read = { moment: Moment | null; pace?: ChatPace }
type Kept = Record<string, { at: number } & Read>

/** In storage.session, so a worker Chrome stopped and restarted still keeps the 2-minute limit. */
const SESSION_KEY = 'yourStreamersFeeds:v2'

export interface YourStreamersDeps {
  now: () => number
  list: () => Promise<string[]>
  live: () => Promise<HubLive[]>
  feed: (login: string) => Promise<unknown>
  read: () => Promise<Kept>
  write: (value: Kept) => Promise<void>
  /** Your Twitch follows (★U1), given the names added: unset, the widget works as before Twitch. */
  twitch?: (added: string[]) => Promise<FollowsAnswer>
  /** Follows hidden from the widget on this device. */
  hidden?: () => Promise<string[]>
  /** Profile pictures from Twitch, by login. */
  pics?: (logins: string[]) => Promise<ReadonlyMap<string, string>>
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
  twitch: added => twitchFollows.answer(added),
  hidden: getHiddenFollows,
  pics: logins => twitchFollows.pictures(logins),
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

type ChatPace = Pick<StreamerRow, 'spark' | 'ratio'>
const SPARK_MINUTES = 30
/** Fewer recorded minutes than this say nothing about a channel's usual. */
const USUAL_MINUTES = 15
/** Below this a minute is only a little busier, which is not worth a tag. */
const HOT_RATIO = 1.8

/**
 * How busy a live channel's chat is, from the finished minutes of the same feed: the last half
 * hour, and the last minute against the middle one. Minutes StreamPulse did not record are left
 * out, never counted as quiet; a chart that ends more than five minutes ago says nothing about now.
 */
export function chatPace(raw: unknown, now: number): ChatPace {
  const feed = (raw && typeof raw === 'object' ? raw : {}) as { isLive?: unknown; startedAt?: unknown; rollups?: unknown }
  const start = typeof feed.startedAt === 'string' ? Date.parse(feed.startedAt) : NaN
  if (feed.isLive !== true || !Number.isFinite(start) || !Array.isArray(feed.rollups)) return {}
  const minutes = (feed.rollups as Partial<ExtensionRollup>[])
    .filter((r): r is ExtensionRollup => !!r && !r.missing && r.finalized !== false && Number.isFinite(r.offsetSeconds) && Number.isFinite(r.chatCount) && r.chatCount! >= 0 && start + r.offsetSeconds! * 1000 + 60_000 <= now)
    .sort((a, b) => a.offsetSeconds - b.offsetSeconds)
  const last = minutes[minutes.length - 1]
  if (!last || now - (start + last.offsetSeconds * 1000) > 6 * 60_000) return {}
  const spark = minutes.filter(r => r.offsetSeconds > last.offsetSeconds - SPARK_MINUTES * 60).map(r => r.chatCount)
  const pace: ChatPace = spark.length > 4 ? { spark } : {}
  const usual = minutes.map(r => r.chatCount).sort((a, b) => a - b)[minutes.length >> 1]
  const ratio = usual > 0 ? last.chatCount / usual : 0
  if (minutes.length >= USUAL_MINUTES && ratio >= HOT_RATIO) pace.ratio = Math.round(ratio * 10) / 10
  return pace
}

/** Feeds being read now, so tabs asking together share one request. */
const feeds = new Map<string, { at: number; read: Promise<Read> }>()

const fromTwitch = ({ login, name, category, viewers, startedAt }: FollowLive): StreamerRow =>
  startedAt == null ? { login, name, category, viewers } : { login, name, category, viewers, startedAt }

type Answered = { live: StreamerRow[]; here?: string; follows?: FollowsSummary }

/**
 * Your streamers who are live now, busiest first, each of the busiest five with
 * its latest moment. The list is read here, never taken from the asking tab.
 * `here` is the channel the tab shows: its display name comes back when the hub
 * knows it, for the card's "Add" line.
 *
 * With Twitch connected (★U1) the live ones are every live follow plus the
 * names added, as Twitch tells it; the hub is asked only for display names and
 * which channels StreamPulse charts, so a moment is never asked for a channel
 * it does not track. Hidden follows stay in the answer, marked, and get no moment.
 */
export async function loadYourStreamers(here?: string, deps: YourStreamersDeps = defaultDeps): Promise<Answered> {
  const list = await deps.list()
  const twitch = await deps.twitch?.(list).catch(() => undefined)
  const connected = twitch?.state === 'on' && !!twitch.follows
  // Not connected (or Twitch could not be read): the hub's top 250, as before.
  const live = connected ? await deps.live().catch((): HubLive[] => []) : await deps.live()
  const wanted = new Set(list)
  let rows: StreamerRow[]
  if (connected) {
    const hidden = new Set(await deps.hidden?.().catch(() => []) ?? [])
    const byLogin = new Map<string, StreamerRow>()
    for (const follow of twitch.follows!) byLogin.set(follow.login, fromTwitch(follow))
    // The names added: as Twitch says, or from the hub when that read failed.
    const added = twitch.added ?? live.filter(channel => wanted.has(channel.login)).map(({ login, displayName, category, viewers }) => ({ login, name: displayName, category, viewers, startedAt: null }))
    for (const channel of added) if (wanted.has(channel.login) && !byLogin.has(channel.login)) byLogin.set(channel.login, fromTwitch(channel))
    rows = [...byLogin.values()].sort((a, b) => b.viewers - a.viewers)
    for (const row of rows) {
      if (wanted.has(row.login)) row.added = true
      else if (hidden.has(row.login)) row.hidden = true
    }
  } else {
    rows = live
      .filter(channel => wanted.has(channel.login))
      .sort((a, b) => b.viewers - a.viewers)
      .map(({ login, displayName, category, viewers }) => ({ login, name: displayName, category, viewers }))
    // Connected, but Twitch could not be read this time: these are the names added, tagged as such.
    if (twitch?.state === 'on') for (const row of rows) row.added = true
  }
  const charted = new Set(live.map(channel => channel.login))
  const now = deps.now()
  const fresh = (at: number): boolean => now - at >= 0 && now - at < STREAMER_FEED_MS
  for (const [login, kept] of feeds) if (!fresh(kept.at)) feeds.delete(login)
  const saved = await deps.read().catch((): Kept => ({}))
  const next: Kept = {}
  let read = false
  const pics = connected ? deps.pics?.(rows.filter(row => !row.hidden).map(row => row.login)).catch(() => undefined) : undefined
  await Promise.all(rows.filter(row => !row.hidden).slice(0, STREAMER_FEEDS).filter(row => charted.has(row.login)).map(async row => {
    let kept = saved[row.login]
    if (!kept || !fresh(kept.at)) {
      let reading = feeds.get(row.login)
      if (!reading) feeds.set(row.login, reading = { at: now, read: deps.feed(row.login).then(raw => ({ moment: latestMoment(raw), pace: chatPace(raw, now) }), () => ({ moment: null })) })
      kept = { at: reading.at, ...await reading.read }
      read = true
    }
    next[row.login] = kept
    if (kept.moment) row.moment = kept.moment
    Object.assign(row, kept.pace)
  }))
  if (read || Object.keys(saved).length !== Object.keys(next).length) await deps.write(next).catch(() => undefined)
  const faces = await pics
  for (const row of rows) {
    const pic = faces?.get(row.login)
    if (pic) row.pic = pic
  }
  const name = here ? live.find(channel => channel.login === here)?.displayName ?? rows.find(row => row.login === here)?.name : undefined
  const answer: Answered = name ? { live: rows, here: name } : { live: rows }
  if (twitch) {
    answer.follows = connected && typeof twitch.total === 'number'
      ? { state: twitch.state, notLive: Math.max(0, twitch.total - twitch.follows!.length) }
      : { state: twitch.state }
  }
  return answer
}

/** Forgets the feeds being read, as a restarted worker does (tests). */
export function clearStreamerFeeds(): void {
  feeds.clear()
}

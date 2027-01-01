import { normalizeLogin } from './login.ts'

/**
 * Your streamers (the top widget, ★S2 with ★L1): the channels a viewer added
 * from the widget's card. Kept in this browser's extension sync storage, so
 * Chrome syncs it where Chrome sync is on. StreamPulse never receives it as a
 * list: the worker asks only for the public charts of the ones live now.
 */
export const YOUR_STREAMERS_KEY = 'yourStreamers'
/** Plenty for a hand-picked list; past it, the oldest one goes. */
export const YOUR_STREAMERS_MAX = 50

/** One of Your streamers live now, as the widget's card shows it. */
export interface StreamerRow {
  login: string
  name: string
  category: string | null
  viewers: number
  /** Its latest moment from StreamPulse: the label, when it happened (epoch ms), and its replay when Twitch has one. */
  moment?: { label: string; at: number; href?: string }
  /** With Twitch connected (★U1): on the list of names added here (its tag reads "added"; Remove, not Hide). */
  added?: true
  /** With Twitch connected: a follow hidden from this widget (never unfollowed on Twitch). */
  hidden?: true
  /** With Twitch connected: when the stream went live (epoch ms), from Twitch. */
  startedAt?: number
  /** With Twitch connected: its profile picture on Twitch's image host. */
  pic?: string
  /** Its last half hour of chat per minute, oldest first, from its public StreamPulse chart. */
  spark?: number[]
  /** Its last minute of chat against the middle minute of its recent chart, when well above it. */
  ratio?: number
}

/** Follows hidden from Your streamers on this device (★U1): logins, newest last. */
export const YOUR_STREAMERS_HIDDEN_KEY = 'yourStreamersHidden'
/** Enough for a long follow list; past it, the oldest hide goes. */
const HIDDEN_MAX = 500

export async function getHiddenFollows(): Promise<string[]> {
  const raw = (await chrome.storage.local.get(YOUR_STREAMERS_HIDDEN_KEY))[YOUR_STREAMERS_HIDDEN_KEY]
  const logins = (Array.isArray(raw) ? raw : []).map(value => (typeof value === 'string' ? normalizeLogin(value) : null))
  return [...new Set(logins.filter((login): login is string => !!login))].slice(-HIDDEN_MAX)
}

/** Hides a follow from this widget, or shows it again. Twitch is never told. */
export async function changeHiddenFollows(login: string, hide: boolean): Promise<string[]> {
  const list = (await getHiddenFollows()).filter(item => item !== login)
  const next = (hide ? [...list, login] : list).slice(-HIDDEN_MAX)
  await chrome.storage.local.set({ [YOUR_STREAMERS_HIDDEN_KEY]: next })
  return next
}

/** Valid logins in the order they were added (newest last), each once, at most YOUR_STREAMERS_MAX. */
export function normalizeYourStreamers(raw: unknown): string[] {
  const logins = (Array.isArray(raw) ? raw : []).map(value => (typeof value === 'string' ? normalizeLogin(value) : null))
  return [...new Set(logins.filter((login): login is string => !!login))].slice(-YOUR_STREAMERS_MAX)
}

export async function getYourStreamers(): Promise<string[]> {
  return normalizeYourStreamers((await chrome.storage.sync.get(YOUR_STREAMERS_KEY))[YOUR_STREAMERS_KEY])
}

/** Adds or removes one channel; another tab's open widget hears it through storage. */
export async function changeYourStreamers(login: string, add: boolean): Promise<string[]> {
  const list = (await getYourStreamers()).filter(item => item !== login)
  const next = normalizeYourStreamers(add ? [...list, login] : list)
  await chrome.storage.sync.set({ [YOUR_STREAMERS_KEY]: next })
  return next
}

/**
 * Your Twitch follows, for Your streamers (board widget-ideas ★T1 with ★U1).
 *
 * Twitch's own sign-in window gives this extension a token that can only read
 * who you follow (`user:read:follows`). It is separate from the StreamPulse
 * account sign-in: no account, no server. The token stays in this browser, in
 * the worker's private IndexedDB (never chrome.storage, which Twitch tabs can
 * read), is read and used by the extension's worker only, and
 * only ever goes to Twitch (api.twitch.tv and id.twitch.tv), never to a
 * StreamPulse host. Twitch tabs ask the worker through runtime messages.
 */

/** This build has a Twitch app (PULSE_TWITCH_FOLLOWS_CLIENT_ID), so it can offer Connect. Every bundle knows this much; only the worker has the ID. */
export const FOLLOWS_BUILD: boolean = typeof __TWITCH_FOLLOWS_BUILD__ !== 'undefined' && __TWITCH_FOLLOWS_BUILD__

/** The one permission asked for, and the only one a token may carry. */
export const TWITCH_FOLLOWS_SCOPE = 'user:read:follows'

/** The worker's private IndexedDB only (privateExtensionStorage): never chrome.storage, never sync. */
export const TWITCH_FOLLOWS_KEY = 'twitchFollows:v1'

/**
 * In storage.local, apart from the token: only whether Twitch is connected ('on')
 * or ended it ('ended'); unset, it is not. No token, no login. Your streamers
 * and Settings read it to draw, so a Twitch tab never asks the worker about
 * the token just to look, and a change in one tab reaches every tab.
 */
export const TWITCH_FOLLOWS_STATE_KEY = 'twitchFollowsState'

export type FollowsFlag = 'on' | 'ended' | undefined

export const followsFlag = (value: unknown): FollowsFlag => (value === 'on' || value === 'ended' ? value : undefined)

export async function getFollowsFlag(): Promise<FollowsFlag> {
  return followsFlag((await chrome.storage.local.get(TWITCH_FOLLOWS_STATE_KEY))[TWITCH_FOLLOWS_STATE_KEY])
}

/**
 * - `none`: this build has no Twitch app (no client ID), so nothing offers Connect;
 * - `off`: not connected;
 * - `on`: connected;
 * - `ended`: Twitch ended the token (a 401); Your streamers falls back to the names added until Reconnect.
 */
export type FollowsState = 'none' | 'off' | 'on' | 'ended'

export type FollowsError = 'cancelled' | 'state_mismatch' | 'scope_mismatch' | 'client_mismatch' | 'invalid_response' | 'unavailable'

export interface FollowsStatus {
  state: FollowsState
  /** The Twitch login the token belongs to, for Settings. */
  login?: string
  error?: FollowsError
}

/** What Your streamers' card says about follows: its state and, connected, how many follows are not live. */
export interface FollowsSummary {
  state: FollowsState
  notLive?: number
}

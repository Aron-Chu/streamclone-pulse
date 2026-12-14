import { TWITCH_FOLLOWS_KEY, TWITCH_FOLLOWS_STATE_KEY } from '../shared/twitchFollows.ts'
import { readPrivateRecord, writePrivateRecord } from './privateExtensionStorage.ts'
import { TwitchFollows } from './twitchFollows.ts'

type IdentityApi = {
  launchWebAuthFlow?: (details: { url: string; interactive: boolean }) => Promise<string | undefined>
  getRedirectURL?: (path?: string) => string
}

// Looked up at each use: Firefox has `browser.identity`, Chromium `chrome.identity`.
const identity = (): IdentityApi | undefined =>
  (globalThis as { browser?: { identity?: IdentityApi } }).browser?.identity
  ?? (globalThis as { chrome?: { identity?: IdentityApi } }).chrome?.identity

/** Set at build time from PULSE_TWITCH_FOLLOWS_CLIENT_ID; empty, the build offers no Connect. */
const CLIENT_ID = typeof __TWITCH_FOLLOWS_CLIENT_ID__ !== 'undefined' && /^[a-z0-9]{1,64}$/.test(__TWITCH_FOLLOWS_CLIENT_ID__) ? __TWITCH_FOLLOWS_CLIENT_ID__ : ''

export const twitchFollows = new TwitchFollows({
  clientId: CLIENT_ID,
  fetch: (input, init) => fetch(input, init),
  launchWebAuthFlow: details => {
    const launch = identity()?.launchWebAuthFlow
    return typeof launch === 'function' ? launch(details) : Promise.reject(new Error('no identity'))
  },
  redirectUrl: () => identity()?.getRedirectURL?.() ?? '',
  // The token lives in the worker's private IndexedDB, like the device and
  // account credentials: Twitch tabs can read chrome.storage.local, never this.
  read: async () => (await readPrivateRecord(TWITCH_FOLLOWS_KEY)) ?? null,
  // storage.local gets only the on/ended flag, for the tabs to draw (never the token).
  write: async value => {
    await writePrivateRecord(TWITCH_FOLLOWS_KEY, value)
    if (value == null) await chrome.storage.local.remove([TWITCH_FOLLOWS_STATE_KEY])
    else await chrome.storage.local.set({ [TWITCH_FOLLOWS_STATE_KEY]: 'ended' in value ? 'ended' : 'on' })
  },
  now: () => Date.now(),
  state: () => crypto.randomUUID(),
})

import { normalizeLogin } from '../shared/login.ts'
import type { BackgroundRequest } from '../shared/messages.ts'
import { isSupportedTwitchUrl } from '../shared/twitchUrl.ts'

export { isSupportedTwitchUrl }

export interface RuntimeSenderLike {
  id?: string
  url?: string
  origin?: string
  frameId?: number
  tab?: { url?: string }
}

function isExtensionPageUrl(url: string | undefined, extensionId: string): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'chrome-extension:') return parsed.hostname === extensionId
    return parsed.protocol === 'moz-extension:' && Boolean(parsed.hostname)
  } catch {
    return false
  }
}

export function isExtensionPageSender(sender: RuntimeSenderLike, extensionId: string): boolean {
  if (!sender.id || sender.id !== extensionId || !isExtensionPageUrl(sender.url, extensionId)) return false
  // Firefox may include the options/popup tab on a runtime message. It is
  // still trusted only when that tab is also an extension-owned page.
  return !sender.tab || isExtensionPageUrl(sender.tab.url, extensionId)
}

export function isTrustedTwitchTopFrameSender(sender: RuntimeSenderLike, extensionId: string): boolean {
  return Boolean(sender.id === extensionId && sender.frameId === 0 && isSupportedTwitchUrl(sender.tab?.url))
}

/**
 * Which senders may invoke each message.
 *
 * - `extension-page`: options/popup only. Account, device and watchlist
 *   operations live here so a Twitch content script can never reach them.
 * - `twitch-channel`: extension pages, or a top-frame Twitch tab whose URL
 *   matches the requested login.
 * - `twitch-any`: extension pages, or any top-frame Twitch tab.
 * - `twitch-channel-or-vod`: same channel rule, or an exact requested VOD URL.
 *   A VOD address names no channel, so the messages in VOD_OWNER_BOUND pass
 *   there only for the channel StreamPulse's server named as that VOD's.
 *
 * The Settings window's framed My Moments page sits apart from all four: it
 * reaches only WINDOW_FRAME_MESSAGES, whatever their scope.
 *
 * Exhaustive Record, not a set with a permissive fallback. Adding a message
 * type without classifying it is a type error, not a silent grant to the
 * content script.
 */
export type MessageSenderScope = 'extension-page' | 'twitch-channel' | 'twitch-channel-or-vod' | 'twitch-any'

export const MESSAGE_SENDER_SCOPE: Record<BackgroundRequest['type'], MessageSenderScope> = {
  SUPPORTER_ACCOUNT: 'extension-page',
  // Opens the Twitch auth window and stores credentials: never from a Twitch
  // content script, which also runs on id.twitch.tv.
  TWITCH_SIGN_IN: 'extension-page',
  SUPPORTER_BILLING: 'extension-page',
  SUPPORTER_RESTORE: 'extension-page',
  SUPPORTER_DEVICES: 'extension-page',
  SUPPORTER_ENTITLEMENT: 'extension-page',
  SUPPORTER_COSMETICS: 'extension-page',
  UI_COPY: 'twitch-any',
  SUPPORTER_APPEARANCE: 'twitch-any',
  SUPPORTER_FINISH_INTENT: 'extension-page',
  // A Twitch tab asks for the Afterglow header look, the panel wallpaper or the Moment Card drawer in its own frame only.
  AFTERGLOW_SCRIPT: 'twitch-any',
  WALLPAPER_SCRIPT: 'twitch-any',
  // The wallpaper engine in a Twitch tab asks for Emote City's drawing in its own frame only.
  WALLPAPER_CITY_SCRIPT: 'twitch-any',
  SUPPORTER_CHAT_BADGE: 'extension-page',
  SUPPORTER_TWITCH_LINK: 'extension-page',
  CHAT_BADGES: 'twitch-any',
  // A Twitch tab showing Pulse asks for the moment-pictures script in its own frame only.
  MOMENT_FRAMES_SCRIPT: 'twitch-any',
  // The frames script answers the worker's picture requests for its own tab; the worker checks each (momentPictures.ts).
  MOMENT_PICTURE: 'twitch-any',
  // A Twitch tab's stream recap asks for the Catch me up script in its own frame only.
  CATCH_ME_UP_SCRIPT: 'twitch-any',
  // A Twitch tab's panel asks for the Settings window's script in its own frame only.
  SETTINGS_WINDOW_SCRIPT: 'twitch-any',
  // A Twitch tab's panel asks for the Stream recap script in its own frame only.
  RECAP_SCRIPT: 'twitch-any',
  // A Twitch tab's panel asks for its edit mode script in its own frame only.
  ARRANGE_SCRIPT: 'twitch-any',
  // A Twitch tab's panel asks for the script of its top (the emote tube) in its own frame only.
  TOP_SLOT_SCRIPT: 'twitch-any',
  MY_MOMENTS_SCRIPT: 'twitch-any',
  ISLANDS_SCRIPT: 'twitch-any',
  // The top's Your streamers widget: its script in the asking frame, and who of the browser's own
  // list is live now. The list is read by the worker; the tab sends at most its own channel's login.
  STREAMERS_SCRIPT: 'twitch-any',
  YOUR_STREAMERS: 'twitch-any',
  // The top's smaller widgets: their script in the asking frame, and the hub's top 250 in one game.
  TOP_MORE_SCRIPT: 'twitch-any',
  // The bar's Clip button: its press script in the asking frame.
  CLIP_PRESS_SCRIPT: 'twitch-any',
  CLIP_REPLAY: 'twitch-channel-or-vod',
  // The Chat tab's While you were away card: its script in the asking frame.
  AWAY_CARD_SCRIPT: 'twitch-any',
  GAME_LIVE: 'twitch-any',
  // Your Twitch follows: state, Connect (Twitch's own window) and Disconnect. The token stays in the worker.
  TWITCH_FOLLOWS: 'twitch-any',
  ENROLL_DEVICE: 'extension-page',
  GET_DEVICE_AUTH_STATUS: 'extension-page',
  ROTATE_DEVICE: 'extension-page',
  REVOKE_DEVICE: 'extension-page',
  LIST_WATCHLIST: 'extension-page',
  ADD_WATCHLIST: 'extension-page',
  REMOVE_WATCHLIST: 'extension-page',
  SYNC_WATCHLIST: 'extension-page',
  DELETE_BOOKMARK: 'extension-page',
  MY_MOMENTS: 'extension-page',
  // The popup, and Across Twitch's Busiest on the top of the panel: the public hub's aggregates and channel
  // metadata, read without a credential and kept by the worker, so a Twitch tab may ask too.
  HUB_SNAPSHOT: 'twitch-any',
  // The panel's My Moments reads its rows' minutes on its own channel or VOD page only. The
  // stream id is not tied to the channel: the minutes are public and read without a credential.
  MOMENT_MINUTE: 'twitch-channel-or-vod',
  // The panel's History of the channel it shows; the worker filters to that login. Every channel's
  // History (MY_MOMENTS) stays 'extension-page'.
  CHANNEL_HISTORY: 'twitch-channel-or-vod',
  // The panel's My Moments pictures, as its History: the worker answers for moments of that login only (keptPictures).
  KEPT_PICTURES: 'twitch-channel-or-vod',
  MOMENT_CAPTURE: 'twitch-any',
  GET_PULSE_DEBUG_LOG: 'extension-page',
  CLEAR_PULSE_DEBUG_LOG: 'extension-page',
  TRACK: 'twitch-channel',
  UNTRACK: 'twitch-channel',
  GET_PULSE: 'twitch-channel',
  GET_COVERAGE: 'twitch-channel',
  GET_ALWAYS_TRACKED: 'twitch-channel',
  GET_CLIP: 'twitch-channel-or-vod',
  HINT_VOD: 'twitch-channel',
  DISCOVER_LIVE_VOD: 'twitch-channel',
  LOAD_MISSED_MOMENTS: 'twitch-channel',
  GET_PULSE_BACKFILL_STATUS: 'twitch-channel',
  // A growing live VOD page shows the channel's Past streams too.
  LIST_PAST_VODS: 'twitch-channel-or-vod',
  LIST_BOOKMARKS: 'twitch-channel-or-vod',
  SAVE_BOOKMARK: 'twitch-channel-or-vod',
  // Only a bookmark of that channel, stream or VOD; the worker checks (removePanelBookmark).
  REMOVE_BOOKMARK: 'twitch-channel-or-vod',
  HEALTH: 'twitch-any',
  GET_UPDATE_CHECK_CAPABILITY: 'twitch-any',
  CHECK_FOR_UPDATE: 'twitch-any',
  OPEN_FEEDBACK: 'twitch-any',
  SUBMIT_FEEDBACK: 'extension-page',
  OPEN_SETTINGS_HOST: 'twitch-any',
  REPORT_EXTENSION_DIAGNOSTIC: 'twitch-any',
  EMIT_EXTENSION_ANALYTICS: 'twitch-any',
  PREPARE_ANALYTICS_CONSENT_GRANT: 'extension-page',
  SET_ANALYTICS_CONSENT: 'extension-page',
  SET_AUTO_UPDATE: 'twitch-any',
  FETCH_EMOTE_IMAGE: 'twitch-any',
  GET_PULSE_VOD: 'twitch-any',
  APPEND_PULSE_DEBUG: 'twitch-any',
}

/** Own entries only, so inherited object keys cannot resolve to a scope. */
const SCOPE_BY_MESSAGE_TYPE = new Map<string, MessageSenderScope>(Object.entries(MESSAGE_SENDER_SCOPE))

/**
 * The panel messages that read or change this device's saves and History for
 * one channel. On a /videos/<id> page the address names no channel, and the
 * page can't vouch for one, so these pass there only when the asked login is
 * the one StreamPulse's server named as that VOD's channel (vodOwners.ts).
 * The other VOD-page messages read public Pulse data.
 */
export const VOD_OWNER_BOUND: ReadonlySet<string> = new Set<BackgroundRequest['type']>([
  'CHANNEL_HISTORY', 'KEPT_PICTURES', 'LIST_BOOKMARKS', 'REMOVE_BOOKMARK', 'SAVE_BOOKMARK',
])

/** The Settings window's framed My Moments page: web-accessible on www.twitch.tv only, at a per-session address (manifests). */
export const WINDOW_FRAME_PATH = '/window-frame/index.html'

/** The Settings window's framed Supporter page (board supporter-door ★2A): the same rules, its own page, its own list below. */
export const WINDOW_FRAME_SUPPORTER_PATH = '/window-frame/supporter.html'

/**
 * What that framed page may send. It is our own page, but it sits inside a
 * Twitch tab, so it reaches My Moments (narrowed again by windowFrameMayRun),
 * a minute's public chat numbers and opening the StreamPulse page. Never
 * accounts, devices, Supporter or the panel's channel messages.
 */
export const WINDOW_FRAME_MESSAGES: ReadonlySet<string> = new Set<BackgroundRequest['type']>(['MY_MOMENTS', 'MOMENT_MINUTE', 'OPEN_SETTINGS_HOST'])

/**
 * What the framed Supporter page may send: the membership card and the Your
 * look studio. It reads membership, signs in with Twitch, opens Stripe's
 * checkout or portal, and saves looks. Which action of each is narrowed again
 * by supporterFrameMayRun (windowFrameRules.ts): no sign out, no account data,
 * no devices, restore, chat badge changes or My Moments. Those stay on the
 * StreamPulse page.
 */
export const WINDOW_FRAME_SUPPORTER_MESSAGES: ReadonlySet<string> = new Set<BackgroundRequest['type']>([
  'SUPPORTER_ENTITLEMENT', 'SUPPORTER_APPEARANCE', 'SUPPORTER_ACCOUNT', 'SUPPORTER_BILLING', 'TWITCH_SIGN_IN',
  'SUPPORTER_FINISH_INTENT', 'SUPPORTER_COSMETICS', 'SUPPORTER_CHAT_BADGE', 'OPEN_SETTINGS_HOST',
])

/** The Settings window's framed In chat page (board widgets-clip round 2, ★7A): the same rules, its own page, its own list below. */
export const WINDOW_FRAME_IN_CHAT_PATH = '/window-frame/in-chat.html'

/**
 * What the framed In chat page may send: your membership (to draw your line
 * and know Seen in chat's state), Seen in chat's read, on and off, and
 * opening the StreamPulse page. Which action is narrowed again by
 * inChatFrameMayRun (windowFrameRules.ts): no wave change, nothing else.
 */
export const WINDOW_FRAME_IN_CHAT_MESSAGES: ReadonlySet<string> = new Set<BackgroundRequest['type']>([
  'SUPPORTER_ENTITLEMENT', 'SUPPORTER_CHAT_BADGE', 'OPEN_SETTINGS_HOST',
])

export type WindowFrameKind = 'feedback' | 'moments' | 'supporter' | 'in-chat'

/**
 * Which framed page sent this, if any: our extension, a child frame (never
 * the tab itself), a document at our own origin and exactly one of the three
 * paths, in a tab whose address is Twitch. A Twitch page can't load any of
 * them itself: its address is the per-session one only a content script knows.
 */
export function windowFrameSenderKind(sender: RuntimeSenderLike, extensionId: string, ownOrigin?: string): WindowFrameKind | null {
  if (!sender.id || sender.id !== extensionId) return null
  if (typeof sender.frameId !== 'number' || sender.frameId <= 0) return null
  if (!isSupportedTwitchUrl(sender.tab?.url)) return null
  // Chrome names our pages by the extension's id; Firefox by this install's own moz-extension:// UUID.
  const ours = (origin: string) => origin === `chrome-extension://${extensionId}` || origin === ownOrigin
  if (sender.origin !== undefined && !ours(sender.origin)) return null
  try {
    // Scheme and host, not URL.origin: outside a browser an extension scheme's origin reads as 'null'.
    const url = new URL(sender.url ?? '')
    if (!ours(`${url.protocol}//${url.host}`)) return null
    if (url.pathname === WINDOW_FRAME_PATH && url.searchParams.has('feedback')) return 'feedback'
    return url.pathname === WINDOW_FRAME_PATH ? 'moments'
      : url.pathname === WINDOW_FRAME_SUPPORTER_PATH ? 'supporter'
        : url.pathname === WINDOW_FRAME_IN_CHAT_PATH ? 'in-chat' : null
  } catch {
    return null
  }
}

/** The framed My Moments page (windowFrameSenderKind). */
export function isWindowFrameSender(sender: RuntimeSenderLike, extensionId: string, ownOrigin?: string): boolean {
  return windowFrameSenderKind(sender, extensionId, ownOrigin) === 'moments'
}

/**
 * Authorizes one runtime message by sender. `login` is required only for
 * `twitch-channel` messages; pass the message's own login. `vodOwner` is the
 * channel the server named for `vodId`, or null when it never did.
 */
export function isSenderAuthorizedForMessage(
  messageType: string,
  login: string | undefined,
  sender: RuntimeSenderLike,
  extensionId: string,
  vodId?: string,
  vodOwner?: string | null,
  /** The extension's own origin where it isn't chrome-extension://<id> (Firefox's per-install moz-extension:// UUID). */
  ownOrigin?: string,
): boolean {
  if (!sender.id || sender.id !== extensionId) return false
  // Own-property lookup only. Plain indexing would resolve `__proto__` and
  // `toString` to inherited values and authorize an unclassified type.
  const scope = SCOPE_BY_MESSAGE_TYPE.get(messageType)
  if (scope !== 'extension-page' && scope !== 'twitch-channel' && scope !== 'twitch-channel-or-vod' && scope !== 'twitch-any') return false
  const frame = windowFrameSenderKind(sender, extensionId, ownOrigin)
  if (frame === 'feedback') return messageType === 'SUBMIT_FEEDBACK'
  if (frame === 'moments') return WINDOW_FRAME_MESSAGES.has(messageType)
  if (frame === 'supporter') return WINDOW_FRAME_SUPPORTER_MESSAGES.has(messageType)
  if (frame === 'in-chat') return WINDOW_FRAME_IN_CHAT_MESSAGES.has(messageType)
  if (scope === 'extension-page') return isExtensionPageSender(sender, extensionId)
  if (isExtensionPageSender(sender, extensionId)) return true
  if (!isTrustedTwitchTopFrameSender(sender, extensionId)) return false
  if (scope === 'twitch-any') return true
  if (scope === 'twitch-channel-or-vod' && login && vodId && /^\d+$/.test(vodId)) {
    const path = new URL(sender.tab!.url!).pathname
    if (path === `/videos/${vodId}` || path === `/videos/${vodId}/`) {
      return !VOD_OWNER_BOUND.has(messageType) || (!!vodOwner && normalizeLogin(login) === vodOwner)
    }
  }
  return Boolean(login && tabUrlMatchesPulseLogin(sender.tab?.url, login))
}

export function tabUrlMatchesPulseLogin(url: string | undefined, login: string): boolean {
  const normalizedLogin = normalizeLogin(login)
  if (!isSupportedTwitchUrl(url) || !url || !normalizedLogin) return false
  try {
    const { pathname } = new URL(url)
    const path = pathname.toLowerCase()
    const needle = `/${normalizedLogin}`
    return path === needle || path.startsWith(`${needle}/`)
  } catch {
    return false
  }
}

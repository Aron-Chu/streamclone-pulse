import { languagePreference } from './uiLanguage.ts'
import { feedbackArea, feedbackBody } from './feedback.ts'
import { normalizeLogin } from './login.ts'
import { parseMyMoments } from './myMoments.ts'
import { parseMomentPicture } from './momentPictureMessages.ts'
import { validBookmarkCursor, validBookmarkPageLimit } from './bookmarkPage.ts'
import { keptVodOriginDelta, resolveVodOriginAlignment } from './vodOriginAlignment.ts'
import { lookExtrasOf } from './supporterLook.ts'
import { validOptionalGame, type KeptGame } from './keptGame.ts'
import { ACCOUNT_DELETE_PHRASE, ACCOUNT_SELF_SERVICE_ENABLED } from './accountSelfService.ts'
import type { BackgroundRequest, CreatePulseBookmarkInput, KeptPictureAsk } from './messages.ts'

const KNOWN_MESSAGE_TYPES = new Set<string>([
  'MY_MOMENTS',
  'MOMENT_CAPTURE',
  'CHANNEL_HISTORY',
  'KEPT_PICTURES',
  'SUPPORTER_ACCOUNT',
  'TWITCH_SIGN_IN',
  'SUPPORTER_ENTITLEMENT',
  'SUPPORTER_COSMETICS',
  'UI_COPY',
  'SUPPORTER_APPEARANCE',
  'SUPPORTER_FINISH_INTENT',
  'AFTERGLOW_SCRIPT',
  'WALLPAPER_SCRIPT',
  'WALLPAPER_CITY_SCRIPT',
  'WALLPAPER_SCENES_SCRIPT',
  'SUPPORTER_CHAT_BADGE',
  'SUPPORTER_TWITCH_LINK',
  'CHAT_BADGES',
  'MOMENT_FRAMES_SCRIPT',
  'MOMENT_PICTURE',
  'CATCH_ME_UP_SCRIPT',
  'SETTINGS_WINDOW_SCRIPT',
  'RECAP_SCRIPT',
  'ARRANGE_SCRIPT',
  'TOP_SLOT_SCRIPT',
  'MY_MOMENTS_SCRIPT',
  'ISLANDS_SCRIPT',
  'STREAMERS_SCRIPT',
  'TOP_MORE_SCRIPT',
  'CLIP_REPLAY',
  'AWAY_CARD_SCRIPT',
  'ONE_LINE_SCRIPT',
  'CHAT_PAGE_SCRIPT',
  'GLASS_SCRIPT',
  'LIVE_CARDS_SCRIPT',
  'THEATRE_CHAT_SCRIPT',
  'MOTION_SCRIPT',
  'TWITCH_FOLLOWS',
  'GAME_LIVE',
  'SUPPORTER_BILLING',
  'SUPPORTER_RESTORE',
  'SUPPORTER_DEVICES',
  'TRACK',
  'UNTRACK',
  'GET_PULSE',
  'GET_COVERAGE',
  'GET_ALWAYS_TRACKED',
  'GET_CLIP',
  'HEALTH',
  'HUB_SNAPSHOT',
  'YOUR_STREAMERS',
  'MOMENT_MINUTE',
  'GET_UPDATE_CHECK_CAPABILITY',
  'CHECK_FOR_UPDATE',
  'SUBMIT_FEEDBACK',
  'OPEN_FEEDBACK',
  'OPEN_SETTINGS_HOST',
  'LIST_BOOKMARKS',
  'SAVE_BOOKMARK',
  'DELETE_BOOKMARK',
  'REMOVE_BOOKMARK',
  'LIST_WATCHLIST',
  'ADD_WATCHLIST',
  'REMOVE_WATCHLIST',
  'SYNC_WATCHLIST',
  'SET_AUTO_UPDATE',
  'LIST_PAST_VODS',
  'FETCH_EMOTE_IMAGE',
  'HINT_VOD',
  'DISCOVER_LIVE_VOD',
  'GET_PULSE_VOD',
  'LOAD_MISSED_MOMENTS',
  'GET_PULSE_BACKFILL_STATUS',
  'GET_PULSE_DEBUG_LOG',
  'APPEND_PULSE_DEBUG',
  'CLEAR_PULSE_DEBUG_LOG',
  'REPORT_EXTENSION_DIAGNOSTIC',
  'EMIT_EXTENSION_ANALYTICS',
  'PREPARE_ANALYTICS_CONSENT_GRANT',
  'SET_ANALYTICS_CONSENT',
  'ENROLL_DEVICE',
  'GET_DEVICE_AUTH_STATUS',
  'ROTATE_DEVICE',
  'REVOKE_DEVICE',
])

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function requireLogin(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return normalizeLogin(value)
}

function optionalString(value: unknown): string | undefined {
  if (value == null) return undefined
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function requireString(value: unknown): string | null {
  return optionalString(value) ?? null
}

function optionalBoolean(value: unknown): boolean | undefined {
  if (value == null) return undefined
  return typeof value === 'boolean' ? value : undefined
}

function optionalNonNegInt(value: unknown): number | undefined {
  if (value == null) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined
  return Math.floor(value)
}

function parseBookmarkInput(raw: unknown): CreatePulseBookmarkInput | null {
  if (!isObject(raw)) return null
  const offsetSeconds = optionalNonNegInt(raw.offsetSeconds)
  if (offsetSeconds == null) return null
  if (raw.source !== 'extension') return null
  return {
    login: requireLogin(raw.login) ?? undefined,
    streamId: optionalString(raw.streamId),
    vodId: optionalString(raw.vodId),
    offsetSeconds,
    label: optionalString(raw.label),
    notes: optionalString(raw.notes),
    score: optionalNonNegInt(raw.score),
    source: 'extension',
  }
}

/**
 * Validate untrusted runtime messages before the service worker acts on them.
 * Returns null when the message must be ignored / rejected.
 */
export function parseBackgroundRequest(raw: unknown): BackgroundRequest | null {
  if (!isObject(raw)) return null
  const type = raw.type
  if (typeof type !== 'string' || !KNOWN_MESSAGE_TYPES.has(type)) return null

  switch (type) {
    case 'TRACK':
    case 'UNTRACK':
    case 'GET_COVERAGE': {
      const login = requireLogin(raw.login)
      if (!login) return null
      return { type, login }
    }
    case 'DISCOVER_LIVE_VOD': {
      const login = requireLogin(raw.login)
      if (!login) return null
      const streamId =
        typeof raw.streamId === 'string' && /^\d{6,20}$/.test(raw.streamId.trim())
          ? raw.streamId.trim()
          : undefined
      return streamId ? { type, login, streamId } : { type, login }
    }
    case 'GET_PULSE': {
      const login = requireLogin(raw.login)
      if (!login) return null
      const window = raw.window === 'full' || raw.window === 'recent' ? raw.window : undefined
      return {
        type,
        login,
        watch: optionalBoolean(raw.watch),
        window,
        streamId: optionalString(raw.streamId),
        ...(raw.fresh === true ? { fresh: true } : {}),
      }
    }
    case 'GET_CLIP': {
      const login = requireLogin(raw.login)
      if (!login) return null
      return {
        type,
        login,
        startedAt: optionalString(raw.startedAt),
        endedAt: optionalString(raw.endedAt),
        streamId: optionalString(raw.streamId),
        vodId: optionalString(raw.vodId),
        isLive: optionalBoolean(raw.isLive),
      }
    }
    case 'ADD_WATCHLIST':
    case 'REMOVE_WATCHLIST': {
      const login = requireLogin(raw.login)
      if (!login) return null
      return { type, login }
    }
    case 'LIST_PAST_VODS': {
      const login = requireLogin(raw.login)
      if (!login) return null
      if (raw.contextVodId !== undefined && (typeof raw.contextVodId !== 'string' || !/^\d+$/.test(raw.contextVodId))) return null
      return {
        type,
        login,
        liveStreamId: optionalString(raw.liveStreamId),
        isLive: optionalBoolean(raw.isLive),
        ...(raw.contextVodId !== undefined ? { contextVodId: raw.contextVodId as string } : {}),
      }
    }
    case 'FETCH_EMOTE_IMAGE': {
      if (typeof raw.url !== 'string' || !raw.url.trim()) return null
      return { type, url: raw.url.trim() }
    }
    case 'HINT_VOD': {
      const login = requireLogin(raw.login)
      const streamId = requireString(raw.streamId)
      const vodId = requireString(raw.vodId)
      if (!login || !streamId || !vodId) return null
      return { type, login, streamId, vodId }
    }
    case 'GET_PULSE_VOD': {
      const vodId = requireString(raw.vodId)
      if (!vodId) return null
      const streamId = optionalString(raw.streamId)
      if (streamId && !/^[A-Za-z0-9_-]{1,64}$/.test(streamId)) return null
      const window = raw.window === 'full' || raw.window === 'recent' ? raw.window : undefined
      // A placeholder or malformed channel is dropped, never a reason to refuse the VOD.
      const login = requireLogin(raw.login) ?? undefined
      return { type, vodId, streamId, window, ...(login ? { login } : {}) }
    }
    case 'LOAD_MISSED_MOMENTS': {
      const login = requireLogin(raw.login)
      const streamId = requireString(raw.streamId)
      if (!login || !streamId) return null
      return {
        type,
        login,
        streamId,
        vodId: optionalString(raw.vodId),
        fromOffsetSeconds: optionalNonNegInt(raw.fromOffsetSeconds),
        toOffsetSeconds: optionalNonNegInt(raw.toOffsetSeconds),
      }
    }
    case 'GET_PULSE_BACKFILL_STATUS': {
      const jobId = requireString(raw.jobId)
      const login = requireLogin(raw.login)
      if (!jobId || !login) return null
      return { type, jobId, login }
    }
    case 'MY_MOMENTS':
    case 'MOMENT_CAPTURE':
      return parseMyMoments(raw)
    case 'MOMENT_PICTURE':
      return parseMomentPicture(raw)
    case 'LIST_BOOKMARKS': {
      if (raw.contextVodId !== undefined && (typeof raw.contextVodId !== 'string' || !/^\d+$/.test(raw.contextVodId))) return null
      if (raw.limit !== undefined && !validBookmarkPageLimit(raw.limit)) return null
      if (raw.cursor !== undefined && !validBookmarkCursor(raw.cursor)) return null
      let login: string | undefined
      if (raw.login != null) {
        const normalized = requireLogin(raw.login)
        if (!normalized) return null
        login = normalized
      }
      return {
        type,
        login,
        streamId: optionalString(raw.streamId),
        vodId: optionalString(raw.vodId),
        ...(raw.contextVodId !== undefined ? { contextVodId: raw.contextVodId as string } : {}),
        ...(raw.limit !== undefined ? { limit: raw.limit as number } : {}),
        ...(raw.cursor !== undefined ? { cursor: raw.cursor as string } : {}),
      }
    }
    case 'SAVE_BOOKMARK': {
      const bookmark = parseBookmarkInput(raw.bookmark)
      if (!bookmark) return null
      // A delta belongs to the VOD it was reported for: never without one. Zero
      // is the identity mapping, so it is accepted and not kept.
      const rawDelta = raw.vodOriginDeltaSeconds
      if (rawDelta !== undefined && (typeof rawDelta !== 'number' || resolveVodOriginAlignment(rawDelta).kind !== 'aligned' || !bookmark.vodId)) return null
      const delta = keptVodOriginDelta(rawDelta)
      if (!validOptionalGame(raw.game)) return null
      const extra = { ...(delta === undefined ? {} : { vodOriginDeltaSeconds: delta }), ...(raw.game === undefined ? {} : { game: raw.game as KeptGame }) }
      if (raw.restoreOf === undefined) return { type, bookmark, ...extra }
      const restoreOf = requireString(raw.restoreOf)
      if (!restoreOf || restoreOf.length > 200) return null
      return { type, bookmark, restoreOf, ...extra }
    }
    case 'DELETE_BOOKMARK': {
      const id = requireString(raw.id)
      if (!id) return null
      return { type, id }
    }
    case 'REMOVE_BOOKMARK': {
      const id = requireString(raw.id)
      const login = requireLogin(raw.login)
      if (!id || id.length > 200 || !login) return null
      if (raw.contextVodId !== undefined && (typeof raw.contextVodId !== 'string' || !/^\d+$/.test(raw.contextVodId))) return null
      return {
        type,
        id,
        login,
        streamId: optionalString(raw.streamId),
        vodId: optionalString(raw.vodId),
        ...(raw.contextVodId !== undefined ? { contextVodId: raw.contextVodId as string } : {}),
      }
    }
    case 'SET_AUTO_UPDATE': {
      if (typeof raw.enabled !== 'boolean') return null
      return { type, enabled: raw.enabled }
    }
    case 'HEALTH':
      return { type, force: optionalBoolean(raw.force) }
    case 'CHANNEL_HISTORY': {
      if (Object.keys(raw).some(key => key !== 'type' && key !== 'login' && key !== 'contextVodId')) return null
      const login = requireLogin(raw.login)
      if (!login) return null
      if (raw.contextVodId !== undefined && (typeof raw.contextVodId !== 'string' || !/^\d{1,20}$/.test(raw.contextVodId))) return null
      return { type, login, ...(raw.contextVodId !== undefined ? { contextVodId: raw.contextVodId as string } : {}) }
    }
    case 'KEPT_PICTURES': {
      // The panel's rows of one channel (at most 100 saves and 50 History entries): a numeric stream or VOD id and a whole second within a week each.
      if (Object.keys(raw).some(key => key !== 'type' && key !== 'login' && key !== 'contextVodId' && key !== 'moments')) return null
      const login = requireLogin(raw.login)
      if (!login || !Array.isArray(raw.moments) || !raw.moments.length || raw.moments.length > 150) return null
      if (raw.contextVodId !== undefined && (typeof raw.contextVodId !== 'string' || !/^\d{1,20}$/.test(raw.contextVodId))) return null
      const id = (value: unknown) => value === undefined || (typeof value === 'string' && /^\d{1,20}$/.test(value))
      const moments: KeptPictureAsk[] = []
      for (const moment of raw.moments) {
        if (!isObject(moment) || Object.keys(moment).some(key => key !== 'streamId' && key !== 'vodId' && key !== 'offsetSeconds')) return null
        const { streamId, vodId, offsetSeconds: offset } = moment
        if (!id(streamId) || !id(vodId) || (streamId === undefined && vodId === undefined)) return null
        if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0 || offset > 7 * 86_400) return null
        moments.push({ ...(streamId === undefined ? {} : { streamId: streamId as string }), ...(vodId === undefined ? {} : { vodId: vodId as string }), offsetSeconds: offset })
      }
      return { type, login, ...(raw.contextVodId !== undefined ? { contextVodId: raw.contextVodId as string } : {}), moments }
    }
    case 'MOMENT_MINUTE': {
      // A Twitch stream id and a whole-second offset within a week; nothing else reaches the URL.
      if (typeof raw.streamId !== 'string' || !/^\d{1,20}$/.test(raw.streamId)) return null
      const offset = raw.offsetSeconds
      if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0 || offset > 7 * 86_400) return null
      // The panel names its channel, and a VOD page its VOD, for the sender check; the full page names neither.
      const login = raw.login === undefined ? undefined : requireLogin(raw.login)
      if (raw.login !== undefined && !login) return null
      if (raw.contextVodId !== undefined && (typeof raw.contextVodId !== 'string' || !/^\d{1,20}$/.test(raw.contextVodId))) return null
      return {
        type, streamId: raw.streamId, offsetSeconds: offset,
        ...(login ? { login } : {}),
        ...(raw.contextVodId !== undefined ? { contextVodId: raw.contextVodId as string } : {}),
      }
    }
    case 'SUBMIT_FEEDBACK':
      return feedbackBody(raw.body) ? { type, body: raw.body } : null
    case 'OPEN_FEEDBACK':
      return feedbackArea(raw.area) ? { type, area: raw.area } : null
    case 'HUB_SNAPSHOT':
    case 'GET_UPDATE_CHECK_CAPABILITY':
    case 'CHECK_FOR_UPDATE':
      return { type }
    case 'CLIP_REPLAY': {
      const { vodId, seconds } = raw
      const login = requireLogin(raw.login)
      if (!login || Object.keys(raw).length !== 4 || typeof vodId !== 'string' || !/^[1-9]\d{0,19}$/.test(vodId)
          || typeof seconds !== 'number' || !Number.isSafeInteger(seconds) || seconds < 0) return null
      return { type, login, vodId, seconds }
    }
    case 'OPEN_SETTINGS_HOST': {
      // Navigation is always resolved by the worker. Reject attempts to smuggle
      // a caller-controlled destination into this content-script-reachable action.
      if ('url' in raw || 'path' in raw || 'target' in raw) return null
      const section =
        raw.section === 'moments' || raw.section === 'pulse' || raw.section === 'supporter' || raw.section === 'account' || raw.section === 'privacy' || raw.section === 'updates' || raw.section === 'help' || raw.section === 'developer' || raw.section === 'wallpapers' || raw.section === 'pulse-background' || raw.section === 'moments-history' || raw.section === 'moments-storage'
          ? raw.section
          : raw.section == null ? undefined : null
      if (section === null) return null
      return section ? { type, section } : { type }
    }
    case 'SUPPORTER_ACCOUNT': {
      if (Object.keys(raw).some(key => key !== 'type' && key !== 'action')) return null
      const action = raw.action
      return action === 'status' || action === 'start' || action === 'poll' || action === 'cancel' || action === 'disconnect'
        ? { type, action } : null
    }
    case 'TWITCH_SIGN_IN': {
      // Exact shapes only: no URL, redirect, token or surface ever comes from a page.
      const keys = Object.keys(raw)
      if (raw.action === 'status') return keys.length === 2 ? { type, action: 'status' } : null
      if (raw.action === 'sign_out_everywhere') {
        if (keys.some(key => !['type', 'action', 'confirm'].includes(key))) return null
        if (raw.confirm === undefined || raw.confirm === false) return { type, action: 'sign_out_everywhere' }
        return raw.confirm === true ? { type, action: 'sign_out_everywhere', confirm: true } : null
      }
      if (raw.action === 'export_account' || raw.action === 'delete_account' || raw.action === 'delete_account_check') {
        // Built only with the switch on; otherwise a page cannot name them at all.
        if (!ACCOUNT_SELF_SERVICE_ENABLED) return null
        if (raw.action === 'delete_account_check') return keys.length === 2 ? { type, action: 'delete_account_check' } : null
        if (keys.some(key => !['type', 'action', 'confirm'].includes(key))) return null
        if (raw.action === 'delete_account') return raw.confirm === ACCOUNT_DELETE_PHRASE ? { type, action: 'delete_account', confirm: ACCOUNT_DELETE_PHRASE } : null
        if (raw.confirm === undefined || raw.confirm === false) return { type, action: 'export_account' }
        return raw.confirm === true ? { type, action: 'export_account', confirm: true } : null
      }
      if (raw.action !== 'sign_in' || keys.some(key => !['type', 'action', 'mode', 'forceVerify'].includes(key))) return null
      if (raw.mode !== 'interactive' && raw.mode !== 'silent') return null
      if (raw.forceVerify === undefined || raw.forceVerify === false) return { type, action: 'sign_in', mode: raw.mode }
      // Choosing another account always needs the window.
      return raw.forceVerify === true && raw.mode === 'interactive' ? { type, action: 'sign_in', mode: 'interactive', forceVerify: true } : null
    }
    case 'SUPPORTER_BILLING':
      if (Object.keys(raw).some(key => key !== 'type' && key !== 'action')) return null
      return raw.action === 'status' || raw.action === 'check' || raw.action === 'checkout' || raw.action === 'resume' || raw.action === 'portal' || raw.action === 'portal_confirm' ? { type, action: raw.action } : null
    case 'SUPPORTER_RESTORE':
      if (Object.keys(raw).some(key => key !== 'type' && key !== 'action')) return null
      return raw.action === 'status' || raw.action === 'start' || raw.action === 'check' || raw.action === 'cancel' ? { type, action: raw.action } : null
    case 'SUPPORTER_DEVICES': {
      const deviceId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value)
      if (raw.action === 'list' && Object.keys(raw).every(key => ['type', 'action', 'cursor'].includes(key)) && (raw.cursor === undefined || deviceId(raw.cursor))) return { type, action: 'list', ...(typeof raw.cursor === 'string' ? { cursor: raw.cursor } : {}) }
      if (raw.action === 'revoke' && Object.keys(raw).every(key => ['type', 'action', 'deviceId'].includes(key)) && deviceId(raw.deviceId)) return { type, action: 'revoke', deviceId: raw.deviceId }
      return null
    }
    case 'SUPPORTER_COSMETICS':
      if (Object.keys(raw).some(key => !['type', 'enabled', 'finish'].includes(key))) return null
      return typeof raw.enabled === 'boolean' && (raw.finish === 'glass' || raw.finish === 'etched' || raw.finish === 'halo') ? { type, enabled: raw.enabled, finish: raw.finish } : null
    case 'SUPPORTER_FINISH_INTENT': {
      if (Object.keys(raw).some(key => key !== 'type' && key !== 'finish' && key !== 'look')) return null
      // A look rides only with a finish being chosen; reads and clears carry none.
      if (!('finish' in raw)) return 'look' in raw ? null : { type }
      if (raw.finish === null) return 'look' in raw ? null : { type, finish: null }
      if (raw.finish !== 'glass' && raw.finish !== 'etched' && raw.finish !== 'halo') return null
      if (!('look' in raw)) return { type, finish: raw.finish }
      const look = lookExtrasOf(raw.look)
      return look ? { type, finish: raw.finish, look } : null
    }
    case 'SUPPORTER_CHAT_BADGE': {
      const keys = Object.keys(raw)
      if (raw.action === 'status' || raw.action === 'on' || raw.action === 'off') return keys.length === 2 ? { type, action: raw.action } : null
      if (raw.action !== 'style' || keys.length !== 3) return null
      return raw.wave === 'smooth' || raw.wave === 'ripple' || raw.wave === 'chrome' || raw.wave === 'aurora' ? { type, action: 'style', wave: raw.wave } : null
    }
    case 'SUPPORTER_TWITCH_LINK':
      return (raw.action === 'link' || raw.action === 'unlink') && Object.keys(raw).length === 2 ? { type, action: raw.action } : null
    case 'CHAT_BADGES': {
      const keys = Object.keys(raw)
      if (keys.some(key => key !== 'type' && key !== 'have')) return null
      if (raw.have === undefined) return { type }
      return typeof raw.have === 'string' && /^[0-9]{1,16}\.[0-9]{1,16}$/.test(raw.have) ? { type, have: raw.have } : null
    }
    case 'UI_COPY': {
      const language = languagePreference(raw.language)
      return language !== 'auto' && language !== 'en' && Object.keys(raw).length === 2 ? { type, language } : null
    }
    // `held`: a page answering the worker's change signal; the worker answers from the read it holds.
    case 'SUPPORTER_ENTITLEMENT':
    case 'SUPPORTER_APPEARANCE': {
      const keys = Object.keys(raw)
      if (keys.length === 2 && raw.held === true) return { type, held: true }
      return keys.length === 1 ? { type } : null
    }
    // No file, tab or frame comes from the caller: the worker injects one fixed script into the sender's own frame.
    case 'AFTERGLOW_SCRIPT':
    case 'WALLPAPER_SCRIPT':
    case 'WALLPAPER_CITY_SCRIPT':
    case 'WALLPAPER_SCENES_SCRIPT':
    case 'MOMENT_FRAMES_SCRIPT':
    case 'CATCH_ME_UP_SCRIPT':
    case 'SETTINGS_WINDOW_SCRIPT':
    case 'RECAP_SCRIPT':
    case 'ARRANGE_SCRIPT':
    case 'TOP_SLOT_SCRIPT':
    case 'MY_MOMENTS_SCRIPT':
    case 'ISLANDS_SCRIPT':
    case 'STREAMERS_SCRIPT':
    case 'TOP_MORE_SCRIPT':
    case 'AWAY_CARD_SCRIPT':
    case 'ONE_LINE_SCRIPT':
    case 'CHAT_PAGE_SCRIPT':
    case 'GLASS_SCRIPT':
    case 'LIVE_CARDS_SCRIPT':
    case 'THEATRE_CHAT_SCRIPT':
    case 'MOTION_SCRIPT':
      return Object.keys(raw).length === 1 ? { type } : null
    // Exact shapes only: no URL, redirect, scope or token ever comes from a tab.
    case 'TWITCH_FOLLOWS':
      return Object.keys(raw).length === 2 && (raw.action === 'status' || raw.action === 'connect' || raw.action === 'disconnect')
        ? { type, action: raw.action } : null
    // A game name as Twitch shows it, and at most the tab's own channel, which is left out.
    case 'GAME_LIVE': {
      const category = typeof raw.category === 'string' ? raw.category.trim() : ''
      if (!category || category.length > 200) return null
      if (raw.login === undefined) return Object.keys(raw).length === 2 ? { type, category } : null
      const login = requireLogin(raw.login)
      return login && Object.keys(raw).length === 3 ? { type, category, login } : null
    }
    // Only the tab's own channel, for its display name; the list itself is never taken from the caller.
    case 'YOUR_STREAMERS': {
      if (raw.login === undefined) return Object.keys(raw).length === 1 ? { type } : null
      const login = requireLogin(raw.login)
      return login && Object.keys(raw).length === 2 ? { type, login } : null
    }
    case 'GET_DEVICE_AUTH_STATUS':
    case 'ROTATE_DEVICE':
    case 'REVOKE_DEVICE':
    case 'LIST_WATCHLIST':
    case 'SYNC_WATCHLIST':
      return { type }
    case 'GET_ALWAYS_TRACKED': {
      const login = requireLogin(raw.login)
      if (!login) return null
      return { type, login }
    }
    case 'GET_PULSE_DEBUG_LOG':
      return { type: 'GET_PULSE_DEBUG_LOG' }
    case 'CLEAR_PULSE_DEBUG_LOG':
      return { type: 'CLEAR_PULSE_DEBUG_LOG' }
    case 'ENROLL_DEVICE': {
      if (typeof raw.betaKey !== 'string') return null
      const betaKey = raw.betaKey.trim()
      if (betaKey.length < 8 || betaKey.length > 256) return null
      return { type, betaKey }
    }
    case 'REPORT_EXTENSION_DIAGNOSTIC': {
      const feature =
        raw.feature === 'overlay' ||
        raw.feature === 'coverage' ||
        raw.feature === 'backfill' ||
        raw.feature === 'watchlist' ||
        raw.feature === 'options' ||
        raw.feature === 'service_worker' ||
        raw.feature === 'playback' ||
        raw.feature === 'unknown'
          ? raw.feature
          : null
      const event =
        raw.event === 'uncaught_error' ||
        raw.event === 'unhandled_rejection' ||
        raw.event === 'render_error' ||
        raw.event === 'api_error'
          ? raw.event
          : null
      const error =
        raw.error === 'type_error' ||
        raw.error === 'network_error' ||
        raw.error === 'timeout' ||
        raw.error === 'abort' ||
        raw.error === 'unknown'
          ? raw.error
          : null
      if (!feature || !event || !error) {
        return null
      }
      const frames = Array.isArray(raw.frames)
        ? raw.frames
            .filter(item => item && typeof item === 'object' && !Array.isArray(item))
            .slice(0, 20)
            .map(item => {
              const frame = item as Record<string, unknown>
              return {
                bundle: typeof frame.bundle === 'string' ? frame.bundle : undefined,
                line: typeof frame.line === 'number' ? frame.line : undefined,
                column: typeof frame.column === 'number' ? frame.column : undefined,
              }
            })
        : undefined
      // surface/release/target/manifest are derived in the service worker — ignore payload.
      return {
        type,
        feature,
        event,
        error,
        frames,
      }
    }
    case 'EMIT_EXTENSION_ANALYTICS': {
      if (raw.name !== 'pulse_load_completed' && raw.name !== 'extension_error_shown') return null
      return { type, name: raw.name }
    }
    case 'PREPARE_ANALYTICS_CONSENT_GRANT': {
      return Object.keys(raw).every(key => key === 'type') ? { type } : null
    }
    case 'SET_ANALYTICS_CONSENT': {
      if (Object.keys(raw).some(key => key !== 'type' && key !== 'granted' && key !== 'grantTicket')) return null
      if (typeof raw.granted !== 'boolean') return null
      if (raw.grantTicket === undefined) return { type, granted: raw.granted }
      if (!raw.granted || typeof raw.grantTicket !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw.grantTicket)) return null
      return { type, granted: true, grantTicket: raw.grantTicket }
    }
    case 'APPEND_PULSE_DEBUG': {
      if (!isObject(raw.entry)) return null
      const entry = raw.entry
      if (typeof entry.ts !== 'number' || !Number.isFinite(entry.ts)) return null
      if (typeof entry.step !== 'string' || !entry.step.trim()) return null
      if (typeof entry.message !== 'string') return null
      if (entry.level !== 'info' && entry.level !== 'warn' && entry.level !== 'error') return null
      const data =
        entry.data == null
          ? undefined
          : isObject(entry.data)
            ? (entry.data as Record<string, unknown>)
            : undefined
      if (entry.data != null && data == null) return null
      return {
        type,
        entry: {
          ts: Math.floor(entry.ts),
          step: entry.step as import('./pulseDebug.ts').PulseDebugStep,
          message: entry.message,
          level: entry.level,
          ...(data ? { data } : {}),
        },
      }
    }
    default:
      return null
  }
}

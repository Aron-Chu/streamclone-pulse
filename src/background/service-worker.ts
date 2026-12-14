import { uiCatalog } from '../shared/uiCatalog.ts'
import { announceMyMomentsChanged, bindReplayLookups, channelHistory, handleMyMoments, handlePicture, keptPictures, listPanelBookmarks, removePanelBookmark, savePanelBookmark, wantSavedPicture } from './myMoments.ts'
import { gameLive, loadHubLive, loadHubSnapshot } from './hubSnapshot.ts'
import { twitchFollows } from './twitchFollowsRuntime.ts'
import { loadYourStreamers } from './yourStreamers.ts'
import { loadMomentMinute } from './momentMinute.ts'
import {
  addPulseWatchlist,
  createPulseBookmark,
  deletePulseWatchlist,
  deletePulseBookmark,
  enrollDevice,
  fetchAlwaysTracked,
  fetchExtensionCoverage,
  fetchExtensionHealth,
  fetchExtensionMe,
  fetchPastVodRows,
  fetchPulseBackfillStatus,
  fetchPulseChannel,
  fetchPulseWatchlist,
  fetchPulseVod,
  fetchStreamClips,
  postPulseBackfill,
  postVodHint,
  postWatchChannel,
  postExtensionDiagnostic,
  sendFeedback,
  revokeDevice,
  rotateDevice,
  setAlwaysTracked,
} from './api.ts'
import {
  classifyDeviceAuthError,
  clearDeviceCredential,
  getDeviceCredential,
  isDeviceCredentialInvalidatedError,
  isDeviceCredentialLive,
  safeDeviceAuthErrorMessage,
} from './deviceAuth.ts'
import { pageAlwaysTracked } from './alwaysTracked.ts'
import { fetchEmoteImageBytes } from './emoteImageFetch.ts'
import { isTracked, listTrackedLogins, trackLogin, untrackLogin } from './tracking.ts'
import type { BackgroundRequest, BackgroundResponse, DeviceAuthStatus, ExtensionCoverageTierResponse, PastVodRow, PulseUpdateMessage, ProtectChannelSyncStatus, ProtectSyncOperation, ProtectSyncState, VodPulseUpdateMessage, WatchlistSyncStatus } from '../shared/messages.ts'
import { parseBackgroundRequest } from '../shared/parseBackgroundRequest.ts'
import { openSettingsHost } from './settingsHost.ts'
import { resumePendingLink, retireSupporterLeftovers, supporterAccount, supporterPayFirst, watchPendingLink } from './supporterAccountRuntime.ts'
import { supporterAppearanceReply } from './supporterAppearance.ts'
import { openReplayClip } from './vodClip.ts'
import { BUILD_CHANGED_NOTE, injectHostedChunk } from './injectChunk.ts'
import { chatBadgeList, chatBadgeOptIn, installChatBadges, reconcileChatBadges } from './chatBadgeRuntime.ts'
import { installChatEffects, reconcileChatEffects } from './chatEffectsRuntime.ts'
import { twitchSignIn } from './twitchSignInRuntime.ts'
import {
  EXTENSION_DIAGNOSTICS_INGEST_ENABLED,
  isDiagnosticsConsentEnabled,
  sanitizeDiagnosticsFrames,
} from '../shared/diagnosticsConsent.ts'
import {
  buildTrustedDiagnosticPayload,
  clearPendingDiagnosticsWork,
  deriveDiagnosticsSurface,
  installBackgroundDiagnosticsEmitters,
  isTrustedDiagnosticsSender,
  trackDiagnosticsWork,
  trustedDiagnosticsBuildMeta,
} from '../shared/extensionDiagnostics.ts'
import { getBackendUrl, getSessionCoverage, getSessionPulse, getSupporterEarlyLook, getSupporterPaintStyle, isHostedBackendUrl, setAutoUpdateEnabled, cacheSessionPulseIfEnabled, setSessionCoverage, type ProtectSyncStorageState, type PulseCacheWindow } from '../shared/storage.ts'
import { sanitizePulseErrorMessage } from '../shared/pulseError.ts'
import { DEFAULT_SUPPORTER_PAINT } from '../shared/supporterPaint.ts'
import {
  loadTrustedWatchlist,
  recordTrustedWatchlistAdd,
  recordTrustedWatchlistRemove,
  resetTrustedProtectPrincipalIfChanged,
  updateTrustedWatchlist,
  type TrustedWatchlistIntentRecord,
} from './watchlistIntent.ts'
import {
  appendPulseDebugEntryDirect,
  clearPulseDebugLog,
  getPulseDebugEnabled,
  getPulseDebugLog,
  initPulseDebug,
  pulseDebug,
} from '../shared/pulseDebug.ts'
import { isSenderAuthorizedForMessage, isWindowFrameSender, tabUrlMatchesPulseLogin, VOD_OWNER_BOUND, windowFrameSenderKind } from './pulseBroadcastTargets.ts'
import { framedPageMayRun } from './windowFrameRules.ts'
import { rememberVodOwner, vodOwnerOf } from './vodOwners.ts'
import { discoverLiveVodIdFromGqlInTab, vodFrameInTab, vodPicturesInTab } from './twitchPageGql.ts'
import {
  awaitPulsePrefetchInFlight,
  handleTwitchTabUpdate,
} from './pulsePrefetch.ts'
import {
  createPulseCoordinatorState,
  handleGetPulse,
} from './pulseGetCoordinator.ts'
import {
  createWatchCoordinatorState,
  ensureWatchCoalesced,
} from './watchCoordinator.ts'
import {
  classifyProtectError,
  classifyProtectHttpStatus,
  protectStatusMessage,
} from './alwaysTrackedSync.ts'
import {
  EXTENSION_ANALYTICS_INGEST_ENABLED,
  emitAnalyticsEvents,
  type AnalyticsEmitEventName,
} from '../shared/extensionAnalytics.ts'
import { issueAnalyticsConsentGrantTicket, setAnalyticsConsentGranted } from '../shared/analyticsConsent.ts'
import { FIREFOX_TECHNICAL_DATA_PERMISSION } from '../shared/firefoxDataConsent.ts'
import { createExtensionHealthCache } from './extensionHealthCache.ts'
import { getUpdateCheckCapability, requestBrowserUpdateCheck } from './extensionUpdateCheck.ts'

void initPulseDebug()

const pulseCoord = createPulseCoordinatorState()
const watchCoord = createWatchCoordinatorState()
const extensionHealthCache = createExtensionHealthCache()
/** Soft stale-refresh notice for content overlays (non-fatal). */
const softStaleFailureByLogin = new Map<string, number>()
/** Whether the last answered Supporter appearance was a membership; a failed read then keeps it instead of lending early access. */
let appearanceMember = false

type ProtectWriteOutcome = {
  login: string
  operation: ProtectSyncOperation
  state: ProtectSyncState | 'removed'
  status?: number
  message?: string
}

async function executeProtectWrite(login: string, track: boolean): Promise<ProtectWriteOutcome> {
  const operation: ProtectSyncOperation = track ? 'add' : 'remove'
  try {
    const hosted = await hostedBackend()
    if (hosted && !isDeviceCredentialLive(await getDeviceCredential())) {
      return {
        login,
        operation,
        state: 'unauthorized',
        message: protectStatusMessage('unauthorized', operation),
      }
    }
    const result = hosted
      ? track ? await addPulseWatchlist(login) : await deletePulseWatchlist(login)
      : await setAlwaysTracked(login, track)
    if (result.ok) {
      return { login, operation, state: track ? 'protected' : 'removed' }
    }
    const state = classifyProtectHttpStatus(result.status, operation)
    return {
      login,
      operation,
      state,
      status: result.status,
      message: protectStatusMessage(state, operation, result.status),
    }
  } catch (error) {
    const state = classifyProtectError(error)
    return {
      login,
      operation,
      state,
      message: protectStatusMessage(state, operation),
    }
  }
}

async function applyAlwaysTrackedPlan(plan: {
  trackTrue: string[]
  trackFalse: string[]
}): Promise<ProtectWriteOutcome[]> {
  return Promise.all([
    ...plan.trackTrue.map(login => executeProtectWrite(login, true)),
    ...plan.trackFalse.map(login => executeProtectWrite(login, false)),
  ])
}

async function hostedBackend(): Promise<boolean> {
  return isHostedBackendUrl(await getBackendUrl())
}

const PROTECT_STATE_PRIORITY: Record<ProtectSyncState | 'idle', number> = {
  idle: 0,
  protected: 1,
  pending: 2,
  retry: 3,
  failure: 4,
  cap: 5,
  unauthorized: 6,
}

function statusFromStorageState(
  state: ProtectSyncStorageState,
  localChannels: string[],
  unconfirmedLegacy: string[] = [],
): WatchlistSyncStatus {
  const channels: Record<string, ProtectChannelSyncStatus> = {}
  const visibleLogins = new Set([...localChannels, ...state.tombstones])
  for (const login of visibleLogins) {
    const record = state.channels[login]
    if (record) {
      channels[login] = { ...record }
      continue
    }
    if (state.serverConfirmed.includes(login)) {
      channels[login] = { state: 'protected' }
    }
  }
  let overall: WatchlistSyncStatus['overall'] = 'idle'
  for (const record of Object.values(channels)) {
    if (PROTECT_STATE_PRIORITY[record.state] > PROTECT_STATE_PRIORITY[overall]) {
      overall = record.state
    }
  }
  return {
    overall,
    channels,
    serverConfirmed: [...state.serverConfirmed],
    tombstones: [...state.tombstones],
    ...(unconfirmedLegacy.length > 0 ? { legacyUnconfirmed: [...unconfirmedLegacy] } : {}),
  }
}

function setProtectChannelState(
  state: ProtectSyncStorageState,
  login: string,
  next: ProtectChannelSyncStatus,
): void {
  state.channels[login] = { ...next, updatedAt: Date.now() }
}

function markProtectPlanPending(
  state: ProtectSyncStorageState,
  plan: { trackTrue: string[]; trackFalse: string[] },
): void {
  for (const login of plan.trackTrue) {
    setProtectChannelState(state, login, { state: 'pending', operation: 'add' })
    state.tombstones = state.tombstones.filter(item => item !== login)
  }
  for (const login of plan.trackFalse) {
    setProtectChannelState(state, login, { state: 'pending', operation: 'remove' })
    if (!state.tombstones.includes(login)) state.tombstones = [...state.tombstones, login].sort()
  }
}

function applyProtectOutcomes(
  record: TrustedWatchlistIntentRecord,
  outcomes: ProtectWriteOutcome[],
  restoreLegacyOnCap?: ReadonlySet<string>,
): void {
  const state = record.syncState
  for (const outcome of outcomes) {
    if (outcome.operation === 'add' && (!record.channels.includes(outcome.login) || record.unconfirmedLegacy.includes(outcome.login))) {
      continue
    }
    if (outcome.operation === 'remove' && (record.channels.includes(outcome.login) || !state.tombstones.includes(outcome.login))) {
      continue
    }
    if (outcome.state === 'removed') {
      state.serverConfirmed = state.serverConfirmed.filter(login => login !== outcome.login)
      state.tombstones = state.tombstones.filter(login => login !== outcome.login)
      delete state.channels[outcome.login]
      continue
    }
    if (outcome.state === 'protected') {
      if (!state.serverConfirmed.includes(outcome.login)) {
        state.serverConfirmed = [...state.serverConfirmed, outcome.login].sort()
      }
      state.tombstones = state.tombstones.filter(login => login !== outcome.login)
    }
    setProtectChannelState(state, outcome.login, {
      state: outcome.state,
      operation: outcome.operation,
      ...(outcome.status ? { status: outcome.status } : {}),
      ...(outcome.message ? { message: outcome.message } : {}),
    })
    if (
      outcome.operation === 'add'
      && outcome.state === 'cap'
      && restoreLegacyOnCap?.has(outcome.login)
      && !record.unconfirmedLegacy.includes(outcome.login)
    ) {
      record.unconfirmedLegacy = [...record.unconfirmedLegacy, outcome.login].sort()
    }
  }
}

function shouldRetryProtectAdd(
  record: ProtectChannelSyncStatus | undefined,
  force: boolean,
): boolean {
  if (!record || record.state === 'protected') return !record
  if (force) return true
  return record.state !== 'unauthorized' && record.state !== 'cap'
}

function markProtectReadFailure(
  state: ProtectSyncStorageState,
  localChannels: string[],
  tombstones: string[],
  error: unknown,
  unconfirmedLegacy: readonly string[] = [],
): void {
  const status = classifyProtectError(error)
  const unconfirmedSet = new Set(unconfirmedLegacy)
  state.serverConfirmed = status === 'unauthorized' ? [] : state.serverConfirmed
  for (const login of localChannels) {
    // Preserve watchlist-full cap guidance across transient offline startups so
    // Settings still shows "Try again" until the user clicks or auth drops.
    if (status !== 'unauthorized' && unconfirmedSet.has(login) && state.channels[login]?.state === 'cap') {
      continue
    }
    setProtectChannelState(state, login, {
      state: status,
      operation: 'add',
      message: protectStatusMessage(status, 'add'),
    })
  }
  for (const login of tombstones) {
    setProtectChannelState(state, login, {
      state: status,
      operation: 'remove',
      message: protectStatusMessage(status, 'remove'),
    })
  }
}

async function loadCoverageTier(
  login: string,
  force = false,
): Promise<ExtensionCoverageTierResponse | null> {
  if (!force) {
    const cached = await getSessionCoverage(login)
    if (cached) return cached.coverageTier
  }
  try {
    const coverageTier = await fetchExtensionCoverage(login)
    if (coverageTier) {
      await setSessionCoverage(login, { coverageTier, fetchedAt: Date.now() })
    }
    return coverageTier
  } catch {
    return null
  }
}

async function cachePulseIfEnabled(
  login: string,
  payload: NonNullable<PulseUpdateMessage['payload']>,
  window: PulseCacheWindow,
  requestedStreamId?: string,
): Promise<void> {
  const expected = String(requestedStreamId ?? '').trim()
  const actual = String(payload.streamId ?? '').trim()
  if (expected && actual !== expected) {
    throw new Error('pulse_stream_mismatch')
  }
  await cacheSessionPulseIfEnabled(login, {
    payload,
    fetchedAt: Date.now(),
    window,
    streamId: actual,
  })
}

async function refreshPulse(
  login: string,
  window: PulseCacheWindow = 'recent',
  forceCoverage = false,
  streamId?: string,
): Promise<void> {
  // Coalesced via handleGetPulse cold path (same in-flight map as GET_PULSE).
  const result = await handleGetPulse(
    { login, window, streamId, forceCoverage, allowWatch: false },
    pulseFetchDeps(),
    pulseCoord,
  )
  if (result.error && !result.payload) {
    broadcastPulse(login, null, result.error, null, streamId)
  }
}

function pulseFetchDeps() {
  return {
    getCached: getSessionPulse,
    getCoverage: async (login: string) => {
      const cached = await getSessionCoverage(login)
      return cached?.coverageTier ?? null
    },
    fetchPulse: peekPulse,
    ensureTracked,
    isTracked,
    onBroadcast: (
      login: string,
      payload: PulseUpdateMessage['payload'],
      error: string | undefined,
      coverageTier: ExtensionCoverageTierResponse | null | undefined,
      meta?: { softStaleFailure?: boolean; streamId?: string; window?: PulseCacheWindow },
    ) => {
      if (meta?.softStaleFailure) {
        softStaleFailureByLogin.set(login.toLowerCase(), Date.now())
        // Soft: notify listeners without clearing cached payload.
        const message: PulseUpdateMessage = {
          type: 'PULSE_UPDATE',
          login,
          payload: null,
          streamId: meta?.streamId,
          error: undefined,
          coverageTier: undefined,
          softStaleRefresh: true,
        }
        chrome.runtime.sendMessage(message).catch(() => {})
        void chrome.tabs
          .query({ url: ['*://*.twitch.tv/*'] })
          .then(tabs => {
            for (const tab of tabs) {
              if (!tab.id) continue
              if (!tabUrlMatchesPulseLogin(tab.url, login)) continue
              chrome.tabs.sendMessage(tab.id, message).catch(() => {})
            }
          })
          .catch(() => {})
        return
      }
      softStaleFailureByLogin.delete(login.toLowerCase())
        broadcastPulse(login, payload, error, coverageTier, meta?.streamId)
    },
  }
}

async function peekPulse(
  login: string,
  window: PulseCacheWindow = 'recent',
  forceCoverage = false,
  streamId?: string,
): Promise<{
  payload: PulseUpdateMessage['payload']
  coverageTier: ExtensionCoverageTierResponse | null
  error?: string
}> {
  try {
    const [payload, coverageTier] = await Promise.all([
      fetchPulseChannel(login, { window, streamId }),
      loadCoverageTier(login, forceCoverage),
    ])
      await cachePulseIfEnabled(login, payload, window, streamId)
    return { payload, coverageTier }
  } catch (err) {
    return {
      payload: null,
      coverageTier: null,
      error: sanitizePulseErrorMessage(err),
    }
  }
}

async function getDeviceAuthStatus(): Promise<DeviceAuthStatus> {
  const credential = await getDeviceCredential()
  if (!isDeviceCredentialLive(credential)) {
    return { connected: false, state: 'not_connected', error: 'device_not_connected' }
  }
  try {
    const me = await fetchExtensionMe()
    if (
      me.principalKind !== 'device'
      || me.principalId !== credential.principalId
      || me.deviceId !== credential.deviceId
    ) {
      await clearDeviceCredential()
      await markProtectCredentialUnavailable('device_identity_mismatch')
      return { connected: false, state: 'unauthorized', error: 'device_identity_mismatch' }
    }
    return {
      connected: true,
      state: 'connected',
      principalId: credential.principalId,
      deviceId: credential.deviceId,
      expiresAt: credential.expiresAt,
      watchlistCount: me.watchlistCount,
    }
  } catch (err) {
    if (isDeviceCredentialInvalidatedError(err)) {
      await clearDeviceCredential()
      await markProtectCredentialUnavailable('device_authorization_required')
      return {
        connected: false,
        state: 'unauthorized',
        error: safeDeviceAuthErrorMessage(err, 'device_authorization_required'),
      }
    }
    return {
      connected: true,
      state: classifyDeviceAuthError(err),
      principalId: credential.principalId,
      deviceId: credential.deviceId,
      expiresAt: credential.expiresAt,
      error: safeDeviceAuthErrorMessage(err, 'device_status_failed'),
    }
  }
}

async function markProtectCredentialUnavailable(message: string): Promise<void> {
  await updateTrustedWatchlist(draft => {
    draft.syncState.serverConfirmed = []
    markProtectReadFailure(draft.syncState, draft.channels, draft.syncState.tombstones, new Error(message))
  }).catch(() => undefined)
}

function messageLogin(message: BackgroundRequest): string | undefined {
  switch (message.type) {
    case 'TRACK':
    case 'UNTRACK':
    case 'GET_PULSE':
    case 'GET_COVERAGE':
    case 'GET_ALWAYS_TRACKED':
    case 'GET_CLIP':
    case 'CLIP_REPLAY':
    case 'HINT_VOD':
    case 'DISCOVER_LIVE_VOD':
    case 'LOAD_MISSED_MOMENTS':
    case 'GET_PULSE_BACKFILL_STATUS':
    case 'LIST_PAST_VODS':
      return message.login
    case 'LIST_BOOKMARKS':
      return message.login
    case 'SAVE_BOOKMARK':
      return message.bookmark.login
    case 'REMOVE_BOOKMARK':
    case 'MOMENT_MINUTE':
    case 'CHANNEL_HISTORY':
    case 'KEPT_PICTURES':
      return message.login
    default:
      return undefined
  }
}

async function isAuthorizedRuntimeSender(message: BackgroundRequest, sender: chrome.runtime.MessageSender): Promise<boolean> {
  const vodId = message.type === 'SAVE_BOOKMARK' ? message.bookmark.vodId
    : message.type === 'LIST_BOOKMARKS' ? message.contextVodId ?? message.vodId
      : message.type === 'REMOVE_BOOKMARK' ? message.contextVodId ?? message.vodId
        : message.type === 'GET_CLIP' || message.type === 'CLIP_REPLAY' ? message.vodId
          : message.type === 'LIST_PAST_VODS' || message.type === 'MOMENT_MINUTE' || message.type === 'CHANNEL_HISTORY' || message.type === 'KEPT_PICTURES' ? message.contextVodId : undefined
  // On a VOD page, saves and History pass only for the channel the server named for that VOD.
  const vodOwner = vodId && VOD_OWNER_BOUND.has(message.type) ? await vodOwnerOf(vodId).catch(() => null) : null
  if (!isSenderAuthorizedForMessage(message.type, messageLogin(message), sender, chrome.runtime.id, vodId, vodOwner, ownOrigin())) return false
  // The framed Supporter page: only the actions its card and Your look need. The framed In chat page: Seen in chat's read, on and off.
  return framedPageMayRun(windowFrameSenderKind(sender, chrome.runtime.id, ownOrigin()), message)
}

/** This install's pages' origin: chrome-extension://<id>, or on Firefox moz-extension://<this install's own UUID>. */
const ownOrigin = () => chrome.runtime.getURL('').replace(/\/$/, '')

function broadcastPulse(
  login: string,
  payload: PulseUpdateMessage['payload'],
  error?: string,
  coverageTier?: ExtensionCoverageTierResponse | null,
  streamId?: string,
): void {
  const message: PulseUpdateMessage = {
    type: 'PULSE_UPDATE',
    login,
    payload,
    streamId: String(streamId ?? payload?.streamId ?? '').trim() || undefined,
    error,
    coverageTier,
  }
  chrome.runtime.sendMessage(message).catch(() => {
    // No listeners when overlay is closed.
  })
  void chrome.tabs
    .query({ url: ['*://*.twitch.tv/*'] })
    .then(tabs => {
      for (const tab of tabs) {
        if (!tab.id) continue
        // Skip unrelated Twitch tabs; keep all tabs for this login (multi-tab OK).
        if (!tabUrlMatchesPulseLogin(tab.url, login)) continue
        chrome.tabs.sendMessage(tab.id, message).catch(() => {})
      }
    })
    .catch(() => {})
}

/**
 * Local BFF only: coalesced watch registration + one coalesced initial refresh.
 * Does not start a recurring SW scheduler — content livePoll owns that.
 * Watch failure does not throw (Pulse fetch still runs); trackLogin only on watch OK.
 */
async function ensureTracked(login: string): Promise<void> {
  if (await hostedBackend()) {
    return
  }
  await ensureWatchCoalesced(
    login,
    {
      postWatch: postWatchChannel,
      onWatchSuccess: trackedLogin => {
        trackLogin(trackedLogin)
      },
    },
    watchCoord,
  )
  await handleGetPulse(
    { login, window: 'recent', allowWatch: false },
    { ...pulseFetchDeps(), ensureTracked: undefined },
    pulseCoord,
  )
}

async function syncWatchlistToBackend(force = false): Promise<TrustedWatchlistIntentRecord | null> {
  const hosted = await hostedBackend()
  const credential = hosted ? await getDeviceCredential() : null
  const principalId = credential?.principalId

  let initial: TrustedWatchlistIntentRecord
  try {
    const updated = await updateTrustedWatchlist(draft => {
      resetTrustedProtectPrincipalIfChanged(draft, principalId)
      if (hosted && !isDeviceCredentialLive(credential)) {
        draft.syncState.serverConfirmed = []
        markProtectReadFailure(
          draft.syncState,
          draft.channels,
          draft.syncState.tombstones,
          new Error('device_authorization_required'),
        )
      }
    })
    initial = updated.record
  } catch {
    return null
  }

  if (hosted && !isDeviceCredentialLive(credential)) {
    return initial
  }

  let serverChannels: string[]
  try {
    serverChannels = hosted ? await fetchPulseWatchlist() : await fetchAlwaysTracked()
  } catch (error) {
    try {
      const failed = await updateTrustedWatchlist(draft => {
        markProtectReadFailure(draft.syncState, draft.channels, draft.syncState.tombstones, error, draft.unconfirmedLegacy)
      })
      return failed.record
    } catch {
      return null
    }
  }

  let plan: { trackTrue: string[]; trackFalse: string[] }
  let afterPlan: TrustedWatchlistIntentRecord
  try {
    const planned = await updateTrustedWatchlist(draft => {
      const state = draft.syncState
      state.serverConfirmed = [...new Set(serverChannels)].sort()
      const channelSet = new Set(draft.channels)
      const unconfirmedSet = new Set(draft.unconfirmedLegacy)
      const nextPlan = {
        trackTrue: [] as string[],
        trackFalse: state.tombstones.filter(login => !channelSet.has(login)),
      }
      for (const login of draft.channels) {
        if (state.serverConfirmed.includes(login)) {
          setProtectChannelState(state, login, { state: 'protected' })
          state.tombstones = state.tombstones.filter(item => item !== login)
          unconfirmedSet.delete(login)
          continue
        }
        // Pre-upgrade legacy-only channels stay visible in `draft.channels`, but
        // never auto-add to the backend until explicitly chosen via ADD_WATCHLIST.
        // Keep an explicit watchlist-full (409) cap state so Settings continues
        // offering "Try again" across reopen/restart without auto-retrying.
        if (unconfirmedSet.has(login)) {
          if (state.channels[login]?.state !== 'cap') {
            delete state.channels[login]
          }
          continue
        }
        const existing = state.channels[login]
        if (existing?.state === 'protected') {
          setProtectChannelState(state, login, { state: 'pending', operation: 'add' })
        }
        if (shouldRetryProtectAdd(state.channels[login], force)) {
          nextPlan.trackTrue.push(login)
        }
      }
      draft.unconfirmedLegacy = [...unconfirmedSet].sort()
      markProtectPlanPending(state, nextPlan)
      return nextPlan
    })
    plan = planned.value
    afterPlan = planned.record
  } catch {
    return null
  }

  let latest = afterPlan
  if (plan.trackTrue.length > 0 || plan.trackFalse.length > 0) {
    const outcomes = await applyAlwaysTrackedPlan(plan)
    try {
      const applied = await updateTrustedWatchlist(draft => {
        applyProtectOutcomes(draft, outcomes)
      })
      latest = applied.record
    } catch {
      return null
    }
  }

  if (!hosted) {
    const unconfirmed = new Set(latest.unconfirmedLegacy)
    for (const login of latest.channels) {
      if (unconfirmed.has(login)) continue
      if (!isTracked(login)) {
        await ensureTracked(login)
      }
    }
  }

  return latest
}

const PAST_VODS_CACHE_MS = 5 * 60 * 1000
const pastVodsCache = new Map<string, { rows: PastVodRow[]; fetchedAt: number }>()

async function listPastVods(
  login: string,
  options?: { liveStreamId?: string; isLive?: boolean },
): Promise<PastVodRow[]> {
  const key = `${login.toLowerCase()}:${options?.isLive ? options.liveStreamId ?? 'live' : 'offline'}`
  const cached = pastVodsCache.get(key)
  const now = Date.now()

  if (cached && now - cached.fetchedAt < PAST_VODS_CACHE_MS) {
    return cached.rows
  }

  const rows = await fetchPastVodRows(login, {
    liveStreamId: options?.liveStreamId,
    isLive: options?.isLive,
  })
  pastVodsCache.set(key, { rows, fetchedAt: now })
  return rows
}

// Stream-only bookmarks get their replay when My Moments opens: stream history,
// then DISCOVER_LIVE_VOD's lookup in an open tab of that channel, if any.
bindReplayLookups({
  pastVods: login => listPastVods(login),
  liveArchive: async (login, streamId) => {
    const tab = (await chrome.tabs.query({ url: ['*://*.twitch.tv/*'] })).find(item => item.id && tabUrlMatchesPulseLogin(item.url, login))
    return tab?.id ? discoverLiveVodIdFromGqlInTab(tab.id, login, streamId) : null
  },
})

// Do not sync chrome.storage.sync.watchlist changes from storage.onChanged:
// storage.sync is writable by Twitch content scripts and onChanged carries no
// sender identity, so reacting to it would bypass the extension-page boundary
// on ADD_WATCHLIST / REMOVE_WATCHLIST / SYNC_WATCHLIST.

// Firefox users can withdraw this browser-owned permission outside Settings.
// Deny synchronously in this worker and remove its separate analytics grant.
chrome.permissions?.onRemoved?.addListener(removed => {
  const dataCollection = (removed as unknown as { data_collection?: unknown }).data_collection
  if (!Array.isArray(dataCollection) || !dataCollection.includes(FIREFOX_TECHNICAL_DATA_PERMISSION)) return
  void setAnalyticsConsentGranted(false).catch(() => {
    // The worker remains denied in memory if storage fails.
  })
})

chrome.runtime.onMessage.addListener((rawMessage, sender, sendResponse) => {
  void (async () => {
    if (!sender.id || sender.id !== chrome.runtime.id) {
      sendResponse({ error: 'unauthorized_sender' })
      return
    }
    const message = parseBackgroundRequest(rawMessage)
    if (!message) {
      sendResponse({ error: 'invalid_message' })
      return
    }
    if (!await isAuthorizedRuntimeSender(message, sender)) {
      sendResponse({ error: 'unauthorized_sender' })
      return
    }
    try {
      switch (message.type) {
        case 'UI_COPY':
          sendResponse({ type: message.type, strings: uiCatalog(message.language) })
          return
        case 'TRACK': {
          if (await hostedBackend()) {
            const cached = await getSessionPulse(message.login, 'recent')
            sendResponse({
              type: 'PULSE_UPDATE',
              login: message.login,
              payload: cached?.payload ?? null,
              error: 'extension_watch_disabled',
            } satisfies PulseUpdateMessage)
            return
          }
          await ensureTracked(message.login)
          const cached = await getSessionPulse(message.login, 'recent')
          sendResponse({
            type: 'PULSE_UPDATE',
            login: message.login,
            payload: cached?.payload ?? null,
          } satisfies PulseUpdateMessage)
          return
        }
        case 'UNTRACK': {
          untrackLogin(message.login)
          sendResponse({ ok: true })
          return
        }
        case 'GET_PULSE': {
          const window: PulseCacheWindow = message.window === 'full' ? 'full' : 'recent'
          const hosted = await hostedBackend()
          const allowWatch = Boolean(message.watch) && !hosted
          await awaitPulsePrefetchInFlight(message.login)
          const result = await handleGetPulse(
            {
              login: message.login,
              window,
              streamId: message.streamId,
              allowWatch,
              explicitFull: window === 'full',
              fresh: message.fresh === true,
            },
            pulseFetchDeps(),
            pulseCoord,
          )
          sendResponse({
            type: 'PULSE_UPDATE',
            login: message.login,
            payload: result.payload,
            coverageTier: result.coverageTier,
            error: result.error,
            softStaleRefresh: result.staleRefreshWarning,
          } satisfies PulseUpdateMessage)
          return
        }
        case 'GET_PULSE_VOD': {
          try {
            const vodPulse = await fetchPulseVod(message.vodId, {
              streamId: message.streamId,
              window: message.window,
              login: message.login,
            })
            // Before the answer: the panel takes its channel from it and asks for that channel's saves next.
            await rememberVodOwner(message.vodId, vodPulse.channelLogin ?? vodPulse.login).catch(() => undefined)
            sendResponse({
              type: 'VOD_PULSE_UPDATE',
              vodId: message.vodId,
              vodPulse,
            } satisfies VodPulseUpdateMessage)
          } catch (err) {
            sendResponse({
              type: 'VOD_PULSE_UPDATE',
              vodId: message.vodId,
              vodPulse: null,
              error: err instanceof Error ? err.message : 'vod_pulse_failed',
            } satisfies VodPulseUpdateMessage)
          }
          return
        }
        case 'GET_COVERAGE': {
          try {
            const cachedCoverage = await getSessionCoverage(message.login)
            const coverageTier = cachedCoverage?.coverageTier ?? await loadCoverageTier(message.login)
            const pulseCache = await getSessionPulse(message.login, 'recent')
            sendResponse({
              type: 'PULSE_UPDATE',
              login: message.login,
              payload: pulseCache?.payload ?? null,
              coverageTier,
            } satisfies PulseUpdateMessage)
          } catch (err) {
            sendResponse({
              type: 'PULSE_UPDATE',
              login: message.login,
              payload: null,
              error: err instanceof Error ? err.message : 'coverage_failed',
            } satisfies PulseUpdateMessage)
          }
          return
        }
        case 'GET_ALWAYS_TRACKED': {
          try {
            // Only the current channel's status; no request without a device key (it could only 401).
            sendResponse({
              type: 'ALWAYS_TRACKED',
              channels: await pageAlwaysTracked(message.login, {
                hosted: hostedBackend,
                credential: getDeviceCredential,
                fetchHosted: () => fetchPulseWatchlist(),
                fetchLocal: fetchAlwaysTracked,
              }),
            } satisfies BackgroundResponse)
          } catch (err) {
            sendResponse({
              type: 'ALWAYS_TRACKED',
              channels: [],
              error: err instanceof Error ? err.message : 'always_tracked_failed',
            } satisfies BackgroundResponse)
          }
          return
        }
        case 'DISCOVER_LIVE_VOD': {
          try {
            const tabId = sender.tab?.id
            if (!tabId) {
              sendResponse({
                type: 'DISCOVER_LIVE_VOD',
                result: { vodId: null, streamId: null, source: null, gqlErrors: ['no_twitch_tab'] },
                error: 'no_twitch_tab',
              } satisfies BackgroundResponse)
              return
            }
            const result = await discoverLiveVodIdFromGqlInTab(
              tabId,
              message.login,
              message.streamId,
            )
            sendResponse({ type: 'DISCOVER_LIVE_VOD', result } satisfies BackgroundResponse)
          } catch (err) {
            sendResponse({
              type: 'DISCOVER_LIVE_VOD',
              result: { vodId: null, streamId: null, source: null, gqlErrors: [err instanceof Error ? err.message : 'discover_failed'] },
              error: err instanceof Error ? err.message : 'discover_failed',
            } satisfies BackgroundResponse)
          }
          return
        }
        case 'HINT_VOD': {
          try {
            const result = await postVodHint(message.login, {
              streamId: message.streamId,
              vodId: message.vodId,
            })
            await refreshPulse(message.login, 'full', true, message.streamId)
            sendResponse({ ok: true, vodId: result.vodId ?? message.vodId })
          } catch (err) {
            await pulseDebug(
              'vod.hint.api',
              err instanceof Error ? err.message : 'vod hint failed',
              { login: message.login, streamId: message.streamId, vodId: message.vodId },
              'warn',
            )
            sendResponse({ ok: false, error: err instanceof Error ? err.message : 'vod_hint_failed' })
          }
          return
        }
        case 'LOAD_MISSED_MOMENTS': {
          const job = await postPulseBackfill(message.login, {
            streamId: message.streamId,
            vodId: message.vodId,
            fromOffsetSeconds: message.fromOffsetSeconds,
            toOffsetSeconds: message.toOffsetSeconds,
          })
          if (job.status === 'already_available' || job.status === 'done') {
            await refreshPulse(message.login, 'full', true, message.streamId)
          }
          sendResponse({ type: 'PULSE_BACKFILL', job } satisfies BackgroundResponse)
          return
        }
        case 'GET_PULSE_BACKFILL_STATUS': {
          const job = await fetchPulseBackfillStatus(message.jobId)
          if (job.login !== message.login) {
            sendResponse({ type: 'PULSE_BACKFILL_STATUS', job: null, error: 'backfill_login_mismatch' } satisfies BackgroundResponse)
            return
          }
          if (job.status === 'done' || job.status === 'already_available') {
            await refreshPulse(message.login, 'full', true, job.streamId)
          }
          sendResponse({ type: 'PULSE_BACKFILL_STATUS', job } satisfies BackgroundResponse)
          return
        }
        case 'GET_CLIP': {
          const clips = await fetchStreamClips(message.login, {
            startedAt: message.startedAt,
            endedAt: message.endedAt,
            streamId: message.streamId,
            vodId: message.vodId,
            isLive: message.isLive,
          })
          sendResponse({ type: 'CLIP', clip: clips[0] ?? null, clips } satisfies BackgroundResponse)
          return
        }
        case 'HEALTH': {
          const backendUrl = await getBackendUrl()
          const result = await extensionHealthCache.read(
            backendUrl,
            () => fetchExtensionHealth(backendUrl),
            { force: message.force },
          )
          if (!result.ok) {
            sendResponse({
              type: 'HEALTH',
              ok: false,
              checkedAt: result.checkedAt,
              cached: result.cached,
              error: result.error,
            } satisfies BackgroundResponse)
            return
          }
          const health = result.value
          sendResponse({
            type: 'HEALTH',
            ok: health.ok,
            version: health.version,
            hostedMode: health.hostedMode,
            helixEnabled: health.helixEnabled,
            identityComplete: health.identityComplete,
            viewerSampling: health.viewerSampling,
            checkedAt: result.checkedAt,
            cached: result.cached,
          } satisfies BackgroundResponse)
          return
        }
        case 'GET_UPDATE_CHECK_CAPABILITY': {
          sendResponse(getUpdateCheckCapability() satisfies BackgroundResponse)
          return
        }
        case 'SUBMIT_FEEDBACK':
          sendResponse(await sendFeedback(message.body))
          return
        case 'OPEN_FEEDBACK':
          await chrome.tabs.create({ url: chrome.runtime.getURL('window-frame/index.html?feedback=' + message.area) })
          sendResponse({ ok: true })
          return
        case 'CHECK_FOR_UPDATE': {
          sendResponse(await requestBrowserUpdateCheck() satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_ENTITLEMENT': {
          // A page answering the change signal gets the read the worker holds, never a new one.
          const entitlement = message.held ? await supporterAccount.heldEntitlement() : await supporterAccount.entitlement()
          sendResponse({ type: 'SUPPORTER_ENTITLEMENT', entitlement } satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_COSMETICS': {
          sendResponse({ type: 'SUPPORTER_COSMETICS', ok: await supporterAccount.saveCosmetics({ enabled: message.enabled, finish: message.finish }) } satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_APPEARANCE': {
          // Every visible Twitch tab asks about once a minute; they share the worker's read.
          // The change signal is answered from the read that wrote it.
          const entitlement = message.held ? await supporterAccount.heldEntitlement() : await supporterAccount.cachedEntitlement()
          const reply = await supporterAppearanceReply(entitlement, () => getSupporterPaintStyle().catch(() => DEFAULT_SUPPORTER_PAINT), () => getSupporterEarlyLook().then(look => look.finish, () => null), undefined, appearanceMember)
          if (!reply.unverified) appearanceMember = reply.perks === true && reply.early !== true
          sendResponse(reply satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_ACCOUNT': {
          // Every disconnect is a user sign-out: silent Twitch sign-in must not
          // undo it. The marker never blocks the disconnect itself.
          if (message.action === 'disconnect') await twitchSignIn.markSignedOutByUser().catch(() => undefined)
          const account = await supporterAccount.run(message.action)
          if (account.state === 'pending') watchPendingLink()
          sendResponse({ type: 'SUPPORTER_ACCOUNT', account } satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_BILLING': {
          const billing = await supporterPayFirst.billing(message.action)
          if (await supporterPayFirst.hasPending()) watchPendingLink()
          sendResponse({ type: 'SUPPORTER_BILLING', billing } satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_RESTORE': {
          // Restore with email is retired; the email never leaves this handler.
          sendResponse({ type: 'SUPPORTER_RESTORE', restore: await supporterPayFirst.restore() } satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_DEVICES': {
          const devices = await supporterPayFirst.devices(message.action, message.action === 'revoke' ? message.deviceId : undefined, message.action === 'list' ? message.cursor : undefined)
          sendResponse({ type: 'SUPPORTER_DEVICES', devices } satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_FINISH_INTENT': {
          const finish = message.finish === undefined ? await supporterAccount.finishIntent() : await supporterAccount.setFinishIntent(message.finish, message.look)
          const details = finish === null ? null : await supporterAccount.finishIntentDetails()
          sendResponse({ type: 'SUPPORTER_FINISH_INTENT', finish, ...(details && details.finish === finish ? { setAt: details.setAt, ...(details.look ? { look: details.look } : {}) } : {}) } satisfies BackgroundResponse)
          return
        }
        case 'CHAT_BADGES': {
          sendResponse(await chatBadgeList.ask(message.have) satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_CHAT_BADGE': {
          // From the In chat frame inside Twitch's page, Twitch's own approve page is the last step, not the frame's click.
          sendResponse((message.action === 'on' ? await chatBadgeOptIn.on(windowFrameSenderKind(sender, chrome.runtime.id, ownOrigin()) === 'in-chat')
            : message.action === 'off' ? await chatBadgeOptIn.off()
              : message.action === 'style' ? await chatBadgeOptIn.style(message.wave)
                : await chatBadgeOptIn.status()) satisfies BackgroundResponse)
          return
        }
        case 'SUPPORTER_TWITCH_LINK': {
          sendResponse((message.action === 'link' ? await chatBadgeOptIn.linkTwitch() : await chatBadgeOptIn.unlinkTwitch()) satisfies BackgroundResponse)
          return
        }
        case 'AFTERGLOW_SCRIPT':
        case 'WALLPAPER_SCRIPT':
        case 'WALLPAPER_CITY_SCRIPT':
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
        case 'CLIP_PRESS_SCRIPT':
        case 'AWAY_CARD_SCRIPT': {
          const injected = await injectHostedChunk(chrome.scripting, sender, message.type)
          sendResponse({
            type: message.type,
            ok: injected === true,
            ...(injected === 'stale' ? { buildNote: BUILD_CHANGED_NOTE } : {}),
          } satisfies BackgroundResponse)
          return
        }
        case 'TWITCH_SIGN_IN': {
          const answer = message.action === 'status' ? await twitchSignIn.status()
            : message.action === 'sign_out_everywhere' ? await twitchSignIn.signOutEverywhere(message.confirm === true ? 'interactive' : 'silent')
              : message.action === 'export_account' ? await twitchSignIn.exportAccount(message.confirm === true ? 'interactive' : 'silent')
                : message.action === 'delete_account' ? await twitchSignIn.deleteAccount()
                  : message.action === 'delete_account_check' ? await twitchSignIn.checkDeleted()
                    : await twitchSignIn.signIn(message.mode, message.forceVerify === true)
          sendResponse(answer satisfies BackgroundResponse)
          return
        }
        case 'CLIP_REPLAY': {
          const ok = await openReplayClip(message.vodId, message.seconds).catch(() => false)
          sendResponse({ type: message.type, ok } satisfies BackgroundResponse)
          return
        }
        case 'OPEN_SETTINGS_HOST': {
          try {
            await openSettingsHost(chrome.tabs, path => chrome.runtime.getURL(path), message.section)
            sendResponse({ type: 'OPEN_SETTINGS_HOST', ok: true } satisfies BackgroundResponse)
          } catch {
            sendResponse({ type: 'OPEN_SETTINGS_HOST', ok: false, error: 'settings_host_open_failed' } satisfies BackgroundResponse)
          }
          return
        }
        case 'GET_DEVICE_AUTH_STATUS': {
          sendResponse({ type: 'DEVICE_AUTH', status: await getDeviceAuthStatus() } satisfies BackgroundResponse)
          return
        }
        case 'ENROLL_DEVICE': {
          await enrollDevice(message.betaKey)
          await syncWatchlistToBackend(true)
          sendResponse({ type: 'DEVICE_AUTH', status: await getDeviceAuthStatus() } satisfies BackgroundResponse)
          return
        }
        case 'ROTATE_DEVICE': {
          await rotateDevice()
          sendResponse({ type: 'DEVICE_AUTH', status: await getDeviceAuthStatus() } satisfies BackgroundResponse)
          return
        }
        case 'REVOKE_DEVICE': {
          await revokeDevice()
          await markProtectCredentialUnavailable('device_authorization_required')
          sendResponse({
            type: 'DEVICE_AUTH',
            status: { connected: false, state: 'unauthorized', error: 'device_revoked' },
          } satisfies BackgroundResponse)
          return
        }
        case 'REPORT_EXTENSION_DIAGNOSTIC': {
          // Validate extension-only sender (id + origin/URL). Never trust payload surface/release.
          if (!isTrustedDiagnosticsSender(sender)) {
            sendResponse({ ok: true })
            return
          }
          // Client kill + consent: hosted ingest remains inactive / default-off.
          if (!EXTENSION_DIAGNOSTICS_INGEST_ENABLED || !(await isDiagnosticsConsentEnabled())) {
            clearPendingDiagnosticsWork()
            sendResponse({ ok: true })
            return
          }
          const surface = deriveDiagnosticsSurface(sender)
          if (!surface) {
            sendResponse({ ok: true })
            return
          }
          const build = trustedDiagnosticsBuildMeta()
          const frames = sanitizeDiagnosticsFrames(message.frames)
          const payload = buildTrustedDiagnosticPayload({
            feature: message.feature,
            event: message.event,
            error: message.error,
            frames,
            surface,
            build,
          })
          const work = trackDiagnosticsWork()
          try {
            if (work.signal.aborted) {
              sendResponse({ ok: true })
              return
            }
            // Re-check consent immediately before one-shot send (withdrawal race).
            if (!(await isDiagnosticsConsentEnabled()) || !EXTENSION_DIAGNOSTICS_INGEST_ENABLED) {
              sendResponse({ ok: true })
              return
            }
            const backendUrl = await getBackendUrl()
            if (backendUrl.trim()) {
              // No retries, no durable queue, never pulseDebug.
              await postExtensionDiagnostic(payload, backendUrl, { signal: work.signal })
            }
          } catch {
            // Lossy by design — diagnostics must never affect Pulse UX.
          } finally {
            work.abort()
          }
          sendResponse({ ok: true })
          return
        }
        case 'PREPARE_ANALYTICS_CONSENT_GRANT': {
          if (!EXTENSION_ANALYTICS_INGEST_ENABLED) {
            sendResponse({ ok: false, error: 'analytics_disabled' })
            return
          }
          sendResponse({ ok: true, grantTicket: await issueAnalyticsConsentGrantTicket() })
          return
        }
        case 'SET_ANALYTICS_CONSENT': {
          // The settings page requests Firefox permission with the user gesture;
          // the worker verifies it and owns consent writes and pending sends.
          if (message.granted && !EXTENSION_ANALYTICS_INGEST_ENABLED) {
            sendResponse({ ok: false, error: 'analytics_disabled' })
            return
          }
          try {
            await setAnalyticsConsentGranted(message.granted, undefined, {
              requireExistingPlatformPermission: true,
              requireGrantTicket: message.granted,
              grantTicket: message.grantTicket,
            })
          } catch (error) {
            if (error instanceof Error && error.message === 'analytics_consent_superseded') {
              sendResponse({ ok: false, error: 'analytics_consent_superseded' })
              return
            }
            throw error
          }
          sendResponse({ ok: true })
          return
        }
        case 'EMIT_EXTENSION_ANALYTICS': {
          if (sender.id !== chrome.runtime.id) {
            sendResponse({ ok: true })
            return
          }
          const name = message.name as AnalyticsEmitEventName
          if (name === 'pulse_load_completed' || name === 'extension_error_shown') {
            void emitAnalyticsEvents([name])
          }
          sendResponse({ ok: true })
          return
        }
        case 'GET_PULSE_DEBUG_LOG': {
          sendResponse({ type: 'PULSE_DEBUG_LOG', entries: await getPulseDebugLog() } satisfies BackgroundResponse)
          return
        }
        case 'APPEND_PULSE_DEBUG': {
          if (await getPulseDebugEnabled()) {
            await appendPulseDebugEntryDirect(message.entry)
          }
          sendResponse({ ok: true } satisfies BackgroundResponse)
          return
        }
        case 'CLEAR_PULSE_DEBUG_LOG': {
          await clearPulseDebugLog()
          sendResponse({ ok: true } satisfies BackgroundResponse)
          return
        }
        case 'LIST_WATCHLIST': {
          const record = await loadTrustedWatchlist()
          if (!record) {
            sendResponse({ type: 'WATCHLIST', channels: [], error: 'watchlist_storage_unavailable' } satisfies BackgroundResponse)
            return
          }
          sendResponse({
            type: 'WATCHLIST',
            channels: record.channels,
            sync: statusFromStorageState(record.syncState, record.channels, record.unconfirmedLegacy),
          } satisfies BackgroundResponse)
          return
        }
        case 'ADD_WATCHLIST': {
          const hosted = await hostedBackend()
          const credential = hosted ? await getDeviceCredential() : null
          let added: Awaited<ReturnType<typeof recordTrustedWatchlistAdd>>
          try {
            added = await recordTrustedWatchlistAdd(message.login, credential?.principalId, true)
          } catch (err) {
            sendResponse({
              type: 'WATCHLIST',
              channels: [],
              error: err instanceof Error && err.message === 'invalid_channel' ? 'invalid_channel' : 'watchlist_storage_unavailable',
            } satisfies BackgroundResponse)
            return
          }
          let latest = added.record
          if (added.needsBackendAdd) {
            const outcome = await executeProtectWrite(added.login, true)
            const restoreLegacyOnCap = added.wasUnconfirmedLegacy ? new Set([added.login]) : undefined
            try {
              const applied = await updateTrustedWatchlist(draft => {
                applyProtectOutcomes(draft, [outcome], restoreLegacyOnCap)
              })
              latest = applied.record
            } catch {
              sendResponse({ type: 'WATCHLIST', channels: latest.channels, error: 'watchlist_storage_unavailable' } satisfies BackgroundResponse)
              return
            }
          }
          sendResponse({
            type: 'WATCHLIST',
            channels: latest.channels,
            sync: statusFromStorageState(latest.syncState, latest.channels, latest.unconfirmedLegacy),
          } satisfies BackgroundResponse)
          return
        }
        case 'REMOVE_WATCHLIST': {
          const hosted = await hostedBackend()
          const credential = hosted ? await getDeviceCredential() : null
          let removed: Awaited<ReturnType<typeof recordTrustedWatchlistRemove>>
          try {
            removed = await recordTrustedWatchlistRemove(message.login, credential?.principalId, true)
          } catch {
            sendResponse({
              type: 'WATCHLIST',
              channels: [],
              error: 'watchlist_storage_unavailable',
            } satisfies BackgroundResponse)
            return
          }
          let latest = removed.record
          if (removed.login && removed.needsBackendRemove) {
            const outcome = await executeProtectWrite(removed.login, false)
            try {
              const applied = await updateTrustedWatchlist(draft => {
                applyProtectOutcomes(draft, [outcome])
              })
              latest = applied.record
            } catch {
              sendResponse({ type: 'WATCHLIST', channels: latest.channels, error: 'watchlist_storage_unavailable' } satisfies BackgroundResponse)
              return
            }
          }
          sendResponse({
            type: 'WATCHLIST',
            channels: latest.channels,
            sync: statusFromStorageState(latest.syncState, latest.channels, latest.unconfirmedLegacy),
          } satisfies BackgroundResponse)
          return
        }
        case 'SYNC_WATCHLIST': {
          const record = await syncWatchlistToBackend()
          if (!record) {
            sendResponse({ type: 'SYNC_WATCHLIST', channels: [], error: 'watchlist_storage_unavailable' } satisfies BackgroundResponse)
            return
          }
          sendResponse({
            type: 'SYNC_WATCHLIST',
            channels: record.channels,
            sync: statusFromStorageState(record.syncState, record.channels, record.unconfirmedLegacy),
          } satisfies BackgroundResponse)
          return
        }
        case 'HUB_SNAPSHOT': {
          try {
            sendResponse({ type: 'HUB_SNAPSHOT', snapshot: await loadHubSnapshot() } satisfies BackgroundResponse)
          } catch (err) {
            sendResponse({ type: 'HUB_SNAPSHOT', snapshot: null, error: err instanceof Error ? err.message : 'hub_unavailable' } satisfies BackgroundResponse)
          }
          return
        }
        case 'TWITCH_FOLLOWS': {
          const status = message.action === 'connect' ? await twitchFollows.connect()
            : message.action === 'disconnect' ? await twitchFollows.disconnect()
              : await twitchFollows.status()
          sendResponse({ type: 'TWITCH_FOLLOWS', ...status } satisfies BackgroundResponse)
          return
        }
        case 'GAME_LIVE': {
          try {
            sendResponse({ type: 'GAME_LIVE', live: gameLive(await loadHubLive(), message.category, message.login) } satisfies BackgroundResponse)
          } catch (err) {
            sendResponse({ type: 'GAME_LIVE', live: null, error: err instanceof Error ? err.message : 'hub_unavailable' } satisfies BackgroundResponse)
          }
          return
        }
        case 'YOUR_STREAMERS': {
          try {
            sendResponse({ type: 'YOUR_STREAMERS', ...await loadYourStreamers(message.login) } satisfies BackgroundResponse)
          } catch (err) {
            sendResponse({ type: 'YOUR_STREAMERS', live: null, error: err instanceof Error ? err.message : 'live_unavailable' } satisfies BackgroundResponse)
          }
          return
        }
        case 'MOMENT_MINUTE': {
          try {
            sendResponse({ type: 'MOMENT_MINUTE', context: await loadMomentMinute(message.streamId, message.offsetSeconds) } satisfies BackgroundResponse)
          } catch (err) {
            sendResponse({ type: 'MOMENT_MINUTE', context: null, error: err instanceof Error ? err.message : 'minute_unavailable' } satisfies BackgroundResponse)
          }
          return
        }
        case 'CHANNEL_HISTORY': {
          sendResponse(await channelHistory(message.login, sender))
          return
        }
        case 'KEPT_PICTURES': {
          sendResponse(await keptPictures(message.login, message.moments, sender))
          return
        }
        case 'MY_MOMENTS':
        case 'MOMENT_CAPTURE': {
          sendResponse(await handleMyMoments(message, sender, isWindowFrameSender(sender, chrome.runtime.id, ownOrigin())))
          return
        }
        case 'LIST_BOOKMARKS': {
          sendResponse(await listPanelBookmarks(message, sender))
          return
        }
        case 'SAVE_BOOKMARK': {
          // Tells an open My Moments page, as a remove does.
          sendResponse(await savePanelBookmark(message, sender))
          void wantSavedPicture(message.bookmark, sender)
          return
        }
        case 'MOMENT_PICTURE': {
          if (message.action === 'vod') {
            // Read in the asking Twitch tab, as Twitch's own page reads them; nothing is kept.
            const tabId = sender.tab?.id
            sendResponse({ type: 'MOMENT_PICTURE', vod: tabId == null ? null : await vodPicturesInTab(tabId, message.vodId) } satisfies BackgroundResponse)
            return
          }
          if (message.action === 'vodFrame') {
            // Read in the asking Twitch tab; the JPEG goes back to that tab only.
            const tabId = sender.tab?.id
            sendResponse({ type: 'MOMENT_PICTURE', frame: tabId == null ? null : await vodFrameInTab(tabId, message.vodId, message.seconds, message.height) } satisfies BackgroundResponse)
            return
          }
          sendResponse(await handlePicture(message, sender) satisfies BackgroundResponse)
          return
        }
        case 'DELETE_BOOKMARK': {
          await deletePulseBookmark(message.id)
          sendResponse({ type: 'DELETE_BOOKMARK', ok: true } satisfies BackgroundResponse)
          announceMyMomentsChanged()
          return
        }
        case 'REMOVE_BOOKMARK': {
          sendResponse(await removePanelBookmark(message, sender))
          return
        }
        case 'SET_AUTO_UPDATE': {
          // Persist only — content livePoll reads this preference; no SW interval.
          await setAutoUpdateEnabled(message.enabled)
          sendResponse({ ok: true })
          return
        }
        case 'LIST_PAST_VODS': {
          try {
            const items = await listPastVods(message.login, {
              liveStreamId: message.liveStreamId,
              isLive: message.isLive,
            })
            sendResponse({ type: 'PAST_VODS', items } satisfies BackgroundResponse)
          } catch (err) {
            sendResponse({
              type: 'PAST_VODS',
              items: [],
              error: err instanceof Error ? err.message : 'past_vods_failed',
            } satisfies BackgroundResponse)
          }
          return
        }
        case 'FETCH_EMOTE_IMAGE': {
          try {
            const image = await fetchEmoteImageBytes(message.url)
            sendResponse({
              type: 'EMOTE_IMAGE',
              mimeType: image.mimeType,
              buffer: image.buffer,
            } satisfies BackgroundResponse)
          } catch (err) {
            sendResponse({
              type: 'EMOTE_IMAGE',
              error: err instanceof Error ? err.message : 'emote_image_failed',
            } satisfies BackgroundResponse)
          }
          return
        }
        default:
          sendResponse({ error: 'unknown_message' })
      }
    } catch (err) {
      const messageText = err instanceof Error ? err.message : 'error'
      switch (message.type) {
        case 'PREPARE_ANALYTICS_CONSENT_GRANT':
        case 'SET_ANALYTICS_CONSENT':
          sendResponse({ ok: false, error: 'analytics_consent_update_failed' })
          return
        case 'LOAD_MISSED_MOMENTS':
          sendResponse({ type: 'PULSE_BACKFILL', job: null, error: messageText } satisfies BackgroundResponse)
          return
        case 'GET_PULSE_BACKFILL_STATUS':
          sendResponse({ type: 'PULSE_BACKFILL_STATUS', job: null, error: messageText } satisfies BackgroundResponse)
          return
        case 'LIST_PAST_VODS':
          sendResponse({ type: 'PAST_VODS', items: [], error: messageText } satisfies BackgroundResponse)
          return
        case 'GET_PULSE_VOD':
          sendResponse({
            type: 'VOD_PULSE_UPDATE',
            vodId: 'vodId' in message ? message.vodId : '',
            vodPulse: null,
            error: messageText,
          } satisfies VodPulseUpdateMessage)
          return
        case 'ENROLL_DEVICE':
        case 'GET_DEVICE_AUTH_STATUS':
        case 'ROTATE_DEVICE':
        case 'REVOKE_DEVICE':
          if (message.type !== 'ENROLL_DEVICE' && isDeviceCredentialInvalidatedError(err)) {
            await clearDeviceCredential()
            await markProtectCredentialUnavailable('device_authorization_required')
          }
          {
            const credential = await getDeviceCredential()
            const state = classifyDeviceAuthError(err)
            const connected = isDeviceCredentialLive(credential)
            const status: DeviceAuthStatus = {
              connected,
              state: connected ? state : state === 'cap' ? 'cap' : state === 'retry' ? 'retry' : 'unauthorized',
              ...(connected ? { deviceId: credential.deviceId, expiresAt: credential.expiresAt } : {}),
              error: safeDeviceAuthErrorMessage(err, 'device_operation_failed'),
            }
          sendResponse({
            type: 'DEVICE_AUTH',
            status,
          } satisfies BackgroundResponse)
          }
          return
        default:
          sendResponse({
            type: 'PULSE_UPDATE',
            login: 'login' in message ? (message.login ?? '') : '',
            payload: null,
            error: messageText,
          } satisfies PulseUpdateMessage)
      }
    }
  })()
  // The handler performs async work before every response. Keep Chrome's
  // response channel open while tabs.create/fetch/storage operations finish.
  return true
})

// Start legacy credential migration even if the user never opens settings.
void getDeviceCredential()

// A worker restarted while a link request waited picks the wait back up.
void resumePendingLink()
void retireSupporterLeftovers().catch(() => undefined)

chrome.runtime.onStartup.addListener(() => {
  void reconcileChatBadges()
  void reconcileChatEffects()
  void (async () => {
    await syncWatchlistToBackend()
    if (await hostedBackend()) return
    for (const login of listTrackedLogins()) {
      await ensureTracked(login)
    }
  })()
})

chrome.runtime.onInstalled.addListener(details => {
  void reconcileChatBadges()
  void reconcileChatEffects()
  // The only moment silent Twitch sign-in may later be tried (no-op while the flag is off).
  if (details?.reason === 'install') void twitchSignIn.markFirstInstall().catch(() => undefined)
  void syncWatchlistToBackend().catch(() => undefined)
})

// No import() in this worker: Chromium forbids it in extension service workers,
// and Vite's preload helper throws on `document`. storage.local also stays open
// to content scripts for now (the VOD analytics bridge and the panel's consent
// and debug reads use it). Device and account bearers live in extension-origin IndexedDB.

installBackgroundDiagnosticsEmitters()
installChatBadges()
installChatEffects()

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  handleTwitchTabUpdate(changeInfo, tab)
})

export {}

import { contextInvalidated, onContextInvalidated, onPulseUpdate, onVodPulseUpdate, sendBackgroundMessage } from './bridge.ts'

import { createLivePollController } from './livePoll.ts'

import {
  ensureUniqueOverlayHosts,
  mountOverlay,
  unmountOverlay,
  updateOverlayContext,
  updateOverlayLogin,
  updateOverlayPayload,
  updateOverlayVodState,
} from './mount.tsx'

import { overlaySessionKey, placeholderLoginForContext, shouldActivateOverlay } from './contentActivation.ts'
import {
  createActivationGate,
  isSameChannelActivationCurrent,
  isVodActivationCurrent,
} from './activationGate.ts'
import { createRoutePathTracker, createRouteSyncScheduler } from './routeSyncScheduler.ts'

import { parseTwitchPage, detectTwitchChannelLive, type TwitchPageContext } from './twitch.ts'

import type { PulseUpdateMessage, VodPulseUpdateMessage } from '../shared/messages.ts'
import { backgroundErrorMessage, EXTENSION_RECONNECT_MESSAGE } from '../shared/backgroundResponse.ts'
import {
  requestPulseLoadCompletedAnalytics,
  resetAnalyticsActivationLatches,
} from '../shared/extensionAnalytics.ts'

import {
  type AutoTrackPolicy,
  getAutoTrackPolicy,
  getAutoUpdateEnabled,
  getBackendUrl,
  getPollIntervalMs,
  AUTO_UPDATE_ENABLED_KEY,
  CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY,
  POLL_INTERVAL_MS_KEY,
  isHostedBackendUrl,
  isLocalStackBackendUrl,
} from '../shared/storage.ts'

import { getWatchlist } from '../shared/watchlist.ts'

import { isPulseRosterEligible } from '../ui/pulseEligibility.ts'

import { vodPulseToChannelPayload } from '../vod/vodPulseToChannelPayload.ts'
import { isSupportedTwitchUrl } from '../shared/twitchUrl.ts'
import { readVodAnalyticsBridge } from '../shared/vodAnalyticsBridge.ts'

if (isSupportedTwitchUrl(window.location.href)) {
type ActiveSession =
  | { kind: 'channel'; login: string }
  | { kind: 'vod'; vodId: string; login: string; streamId: string | null; liveDvr: boolean }

let activeSession: ActiveSession | null = null
/** Accepted live stream identity for rejecting late login-only broadcasts. */
let activeStreamId: string | null = null

let lastPageIsLive = false
/** When a live broadcast of another stream last asked for a refresh (stream restart). */
let restartRefreshAt = 0

let lastCollecting = false

let lastRosterEligible = true

let sessionOpenedAtMs: number | null = null

let overlayPrefsListenerInstalled = false

/** Production activation gate — tests import createActivationGate from activationGate.ts. */
const activationGate = createActivationGate()

const livePoll = createLivePollController(() => parseTwitchPage(window.location.pathname))
let livePollConfigGeneration = 0

function hydrateLivePollPreferences(): void {
  const generation = ++livePollConfigGeneration
  void Promise.all([getAutoUpdateEnabled(), getPollIntervalMs()]).then(([enabled, intervalMs]) => {
    if (generation !== livePollConfigGeneration) return
    livePoll.configure({ enabled, intervalMs })
  })
}

hydrateLivePollPreferences()

/**
 * The one place the live poll learns what this channel is: charted on the
 * chart cadence, or off the list and rechecked every 10 minutes.
 */
function syncLivePoll(login: string, context: TwitchPageContext, hosted: boolean): void {
  livePoll.sync(login, context, lastCollecting && lastRosterEligible, hosted, !lastRosterEligible)
}
const VOD_LIVE_POLL_INTERVAL_MS = 30_000
let vodLivePollTimer: ReturnType<typeof setTimeout> | null = null
let vodLivePollInFlight = false

function stopVodLivePoll(): void {
  if (vodLivePollTimer) {
    clearTimeout(vodLivePollTimer)
    vodLivePollTimer = null
  }
}

function scheduleVodLivePoll(vodId: string, streamId: string): void {
  stopVodLivePoll()
  vodLivePollTimer = setTimeout(() => {
    void pollGrowingVod(vodId, streamId)
  }, VOD_LIVE_POLL_INTERVAL_MS)
}

async function pollGrowingVod(vodId: string, streamId: string): Promise<void> {
  if (vodLivePollInFlight) return
  if (
    !activeSession
    || activeSession.kind !== 'vod'
    || activeSession.vodId !== vodId
    || !activeSession.liveDvr
    || activeSession.streamId !== streamId
  ) {
    return
  }

  vodLivePollInFlight = true
  try {
    const result = await fetchVodPulseResult(vodId, streamId)
    if (
      !activeSession
      || activeSession.kind !== 'vod'
      || activeSession.vodId !== vodId
      || activeSession.streamId !== streamId
    ) {
      return
    }
    applyVodPulseMessage(result)
  } finally {
    vodLivePollInFlight = false
    if (
      activeSession?.kind === 'vod'
      && activeSession.vodId === vodId
      && activeSession.liveDvr
      && activeSession.streamId === streamId
    ) {
      scheduleVodLivePoll(vodId, streamId)
    }
  }
}

function setLivePollWindow(window: 'recent' | 'full'): void {
  livePoll.setPollWindow(window)
}

const overlayMountOptions = {
  onLivePollWindowChange: setLivePollWindow,
  livePollStore: livePoll,
} as const

function installOverlayPrefsListener(): void {
  if (overlayPrefsListenerInstalled) return
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return
  overlayPrefsListenerInstalled = true
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return
    if (changes[AUTO_UPDATE_ENABLED_KEY]) {
      livePollConfigGeneration += 1
      const stored = changes[AUTO_UPDATE_ENABLED_KEY].newValue
      livePoll.setEnabled(stored === undefined ? true : Boolean(stored))
    }
    if (changes[POLL_INTERVAL_MS_KEY]) {
      const generation = ++livePollConfigGeneration
      void getPollIntervalMs().then(intervalMs => {
        if (generation !== livePollConfigGeneration) return
        livePoll.configure({ enabled: livePoll.getSnapshot().enabled, intervalMs })
      })
    }
    if (!changes[CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY] && !changes.overlayPlacement) return
    const context = parseTwitchPage(window.location.pathname)
    if (!activeSession) return
    if (context.kind === 'channel' && activeSession.kind === 'channel' && context.login === activeSession.login) {
      updateOverlayContext(context)
    }
    if (context.kind === 'vod' && activeSession.kind === 'vod' && context.vodId === activeSession.vodId) {
      updateOverlayContext(context)
    }
  })
}

installOverlayPrefsListener()

/**
 * A worker that never answers is not empty data.
 *
 * `sendBackgroundMessage` resolves — it does not throw — when the extension
 * context has been invalidated, which is what happens to an open Twitch tab
 * whenever the extension is reloaded. Treating that envelope as "no payload
 * yet" left the panel on "Loading Pulse" forever with nothing telling the
 * reader that a page refresh is all it needs.
 */
function pulseTransportError(response: unknown): string {
  return backgroundErrorMessage(response, EXTENSION_RECONNECT_MESSAGE) ?? EXTENSION_RECONNECT_MESSAGE
}

async function refreshChannelPulse(login: string): Promise<void> {
  const response = await sendBackgroundMessage({ type: 'GET_PULSE', login, watch: false })
  if (!activeSession || activeSession.kind !== 'channel' || activeSession.login !== login) return
  if (!('type' in response) || response.type !== 'PULSE_UPDATE') {
    // Null payload keeps any chart already on screen; only the error lane moves.
    updateOverlayPayload(null, pulseTransportError(response), null, { authoritative: true })
    return
  }
  if (response.payload?.streamId) activeStreamId = response.payload.streamId.trim()
  updateOverlayPayload(response.payload, response.error, response.coverageTier ?? null, { authoritative: true })
}

async function fetchChannelPulse(login: string): Promise<PulseUpdateMessage> {
  const response = await sendBackgroundMessage({ type: 'GET_PULSE', login, watch: false })
  if ('type' in response && response.type === 'PULSE_UPDATE') {
    return response
  }
  return { type: 'PULSE_UPDATE', login, payload: null, error: pulseTransportError(response) }
}

async function loadInitialChannelPayload(
  pulse: Promise<PulseUpdateMessage>,
  login: string,
  autoTrack: boolean,
  hosted: boolean,
): Promise<PulseUpdateMessage> {
  const response = await pulse

  if (hosted || !autoTrack || !isPulseRosterEligible(response.payload)) {
    return response
  }

  const tracked = await sendBackgroundMessage({ type: 'TRACK', login })
  if ('type' in tracked && tracked.type === 'PULSE_UPDATE') {
    return tracked
  }

  return response
}

function applyVodPulseMessage(message: VodPulseUpdateMessage): void {
  if (!activeSession || activeSession.kind !== 'vod' || activeSession.vodId !== message.vodId) {
    return
  }

  updateOverlayVodState({
    vodPulse: message.vodPulse,
    loading: false,
  })

  const payload = message.vodPulse ? vodPulseToChannelPayload(message.vodPulse, activeSession.login) : null
  const channelLogin = (message.vodPulse?.channelLogin ?? message.vodPulse?.login)?.trim().toLowerCase()
  const streamId = payload?.streamId?.trim() || null
  const isLiveDvr = payload?.mode === 'live_dvr' && Boolean(streamId)

  // A candidate page response is not enough to bind a stream. Only the
  // backend's validated live response may establish this exact identity.
  if (isLiveDvr) {
    if (activeSession.streamId && activeSession.streamId !== streamId) return
    activeSession = {
      kind: 'vod',
      vodId: message.vodId,
      login: channelLogin || activeSession.login,
      streamId,
      liveDvr: true,
    }
    activeStreamId = streamId
    if (channelLogin) updateOverlayLogin(channelLogin)
  } else if (payload?.mode === 'vod' && payload.vodId) {
    activeSession = {
      kind: 'vod',
      vodId: message.vodId,
      login: channelLogin || activeSession.login,
      streamId: payload.streamId?.trim() || null,
      liveDvr: false,
    }
    stopVodLivePoll()
    if (channelLogin) updateOverlayLogin(channelLogin)
  }

  if (message.vodPulse && !message.error) {
    requestPulseLoadCompletedAnalytics()
  }

  // Missing / syncing coverage is a status VodPulseStatusCard explains, not a
  // transport failure: keep coverageMessage out of the error lane, and clear an
  // earlier failure once the worker has answered ('' wins over a kept error).
  updateOverlayPayload(payload, message.error ?? (message.vodPulse ? '' : undefined))

  if (isLiveDvr && streamId) {
    scheduleVodLivePoll(message.vodId, streamId)
  }
}

/** Fetch only — caller applies after generation check. */
async function fetchVodPulseResult(
  vodId: string,
  streamId?: string,
  window: 'recent' | 'full' = 'recent',
): Promise<VodPulseUpdateMessage> {
  // A rejected worker call (e.g. a closed message port) is a failed load, not a pending one.
  const login = activeSession?.kind === 'vod' && activeSession.vodId === vodId ? activeSession.login : undefined
  const response = await sendBackgroundMessage({ type: 'GET_PULSE_VOD', vodId, streamId, window, login }).catch(() => null)
  if (response && 'type' in response && response.type === 'VOD_PULSE_UPDATE') {
    return response
  }
  return {
    type: 'VOD_PULSE_UPDATE',
    vodId,
    vodPulse: null,
    error: response ? pulseTransportError(response) : 'request_failed',
  }
}

async function activateChannel(context: TwitchPageContext): Promise<void> {
  const login = context.login
  if (!login) {
    deactivate()
    return
  }

  installOverlayPrefsListener()

  const pageIsLive = detectTwitchChannelLive(context)
  const intendedLogin = login
  const intendedPath = window.location.pathname

  if (activeSession?.kind === 'channel' && activeSession.login === login) {
    // Same channel (Twitch rewrites the URL while it boots): never cancel this
    // channel's first load still in flight. A real navigation still does.
    const generation = activationGate.current()
    updateOverlayContext(context)
    updateOverlayVodState({ vodPulse: null, loading: false })
    if (pageIsLive !== lastPageIsLive) {
      void refreshChannelPulse(login)
    }
    lastPageIsLive = pageIsLive
    const hostedNow = isHostedBackendUrl(await getBackendUrl())
    if (
      !isSameChannelActivationCurrent({
        generation,
        gateCurrent: activationGate.current(),
        activeSession,
        intendedLogin,
      })
    ) {
      return
    }
    syncLivePoll(login, context, hostedNow)
    return
  }

  const generation = activationGate.begin()
  resetAnalyticsActivationLatches()

  // Ask for the chart first: the worker answers while the settings load. A
  // superseded activation never reads it, so its rejection is handled here.
  const pulse = fetchChannelPulse(intendedLogin)
  const answered = pulse.catch(() => {})
  // With no panel up yet, the empty one waits a moment for that answer, as the
  // route debounce used to: a channel with nothing to chart then opens on Chat,
  // never on Pulse's loading card.
  const firstAnswer = !activeSession && Promise.race([answered, new Promise(resolve => setTimeout(resolve, NAV_DEBOUNCE_MS))])

  // Capture session intent before any await that could race with navigation.
  activeSession = { kind: 'channel', login: intendedLogin }
  activeStreamId = null
  sessionOpenedAtMs = Date.now()
  lastCollecting = false
  lastRosterEligible = true
  lastPageIsLive = pageIsLive

  const [backendUrl] = await Promise.all([getBackendUrl(), firstAnswer])
  if (generation !== activationGate.current()) return
  if (activeSession?.kind !== 'channel' || activeSession.login !== intendedLogin) return
  if (window.location.pathname !== intendedPath && parseTwitchPage(window.location.pathname).login !== intendedLogin) {
    return
  }

  const hosted = isHostedBackendUrl(backendUrl)
  const localStack = isLocalStackBackendUrl(backendUrl)

  mountOverlay(intendedLogin, null, context, {
    sessionOpenedAtMs,
    onPulseRefresh: () => refreshChannelPulse(intendedLogin),
    ...overlayMountOptions,
  })
  updateOverlayVodState({ vodPulse: null, loading: false })
  syncLivePoll(intendedLogin, context, hosted)

  // Only the local dev stack tracks on its own, so only it reads these. Elsewhere nothing
  // but an answer already in is awaited between the empty panel above and the answer's
  // panel below, so the worker's copy of that answer can't land in between and draw it
  // first: it comes after, and the panel skips it as already drawn.
  const [policy, watchlist]: [AutoTrackPolicy, string[]] = localStack
    ? await Promise.all([getAutoTrackPolicy(), getWatchlist()])
    : ['off', []]
  if (generation !== activationGate.current()) return
  if (activeSession?.kind !== 'channel' || activeSession.login !== intendedLogin) return

  const onWatchlist = watchlist.includes(intendedLogin.toLowerCase())
  const autoTrack = localStack && (policy === 'followed' || (policy === 'ask' && onWatchlist))
  const message = await loadInitialChannelPayload(pulse, intendedLogin, autoTrack, hosted)
    // A rejected worker call (e.g. a closed message port) is a failed load, not a pending one.
    .catch((): PulseUpdateMessage => ({ type: 'PULSE_UPDATE', login: intendedLogin, payload: null, error: 'request_failed' }))
  if (generation !== activationGate.current()) return
  if (activeSession?.kind !== 'channel' || activeSession.login !== intendedLogin) return

  const payload = message.payload
  activeStreamId = payload?.streamId?.trim() || null
  lastCollecting = payload?.tracking ?? false
  lastRosterEligible = isPulseRosterEligible(payload)

  const contextNow = parseTwitchPage(window.location.pathname)
  if (contextNow.kind !== 'channel' || contextNow.login !== intendedLogin) return

  mountOverlay(intendedLogin, payload, contextNow, {
    sessionOpenedAtMs,
    error: message.error,
    coverageTier: message.coverageTier ?? null,
    pendingTrackPrompt: localStack && policy === 'ask' && !autoTrack && !payload?.tracking && lastRosterEligible,
    onPulseRefresh: () => refreshChannelPulse(intendedLogin),
    ...overlayMountOptions,
  })

  if (payload && !message.error) {
    requestPulseLoadCompletedAnalytics()
  }

  syncLivePoll(intendedLogin, contextNow, hosted)
}

async function activateVod(context: TwitchPageContext): Promise<void> {
  const vodId = context.vodId
  if (!vodId) {
    deactivate()
    return
  }

  installOverlayPrefsListener()
  livePoll.stop()

  const login = placeholderLoginForContext(context)

  if (activeSession?.kind === 'vod' && activeSession.vodId === vodId) {
    updateOverlayContext(context)
    return
  }

  const generation = activationGate.begin()
  stopVodLivePoll()

  resetAnalyticsActivationLatches()
  activeSession = { kind: 'vod', vodId, login, streamId: null, liveDvr: false }
  activeStreamId = null
  sessionOpenedAtMs = Date.now()
  lastCollecting = false
  lastRosterEligible = true
  lastPageIsLive = false

  mountOverlay(login, null, context, {
    sessionOpenedAtMs,
    ...overlayMountOptions,
    onPulseRefresh: async () => {
      const currentStreamId = activeSession?.kind === 'vod' && activeSession.vodId === vodId
        ? activeSession.streamId ?? undefined
        : undefined
      const result = await fetchVodPulseResult(vodId, currentStreamId)
      if (activeSession?.kind !== 'vod' || activeSession.vodId !== vodId) return
      applyVodPulseMessage(result)
    },
  })
  updateOverlayVodState({ vodPulse: null, loading: true })

  const bridge = await readVodAnalyticsBridge(vodId)
  if (
    !isVodActivationCurrent({
      generation,
      gateCurrent: activationGate.current(),
      activeSession,
      intendedVodId: vodId,
    })
  ) {
    return
  }
  if (bridge?.login && activeSession.kind === 'vod' && activeSession.login !== bridge.login) {
    activeSession = { ...activeSession, login: bridge.login }
    updateOverlayLogin(bridge.login)
  }

  const result = await fetchVodPulseResult(vodId, bridge?.streamId)
  if (
    !isVodActivationCurrent({
      generation,
      gateCurrent: activationGate.current(),
      activeSession,
      intendedVodId: vodId,
    })
  ) {
    return
  }
  applyVodPulseMessage(result)
}

function deactivate(): void {
  activationGate.cancel()
  activeSession = null
  activeStreamId = null
  stopVodLivePoll()
  vodLivePollInFlight = false
  sessionOpenedAtMs = null
  lastPageIsLive = false
  lastCollecting = false
  lastRosterEligible = true
  livePoll.stop()
  updateOverlayVodState({ vodPulse: null, loading: false })
  unmountOverlay()
}

const NAV_DEBOUNCE_MS = 350

function syncFromLocation(): void {
  const context = parseTwitchPage(window.location.pathname)
  // Reinjection / duplicate DOM hosts can appear without a full remount.
  ensureUniqueOverlayHosts()

  if (!shouldActivateOverlay(context)) {
    deactivate()
    return
  }

  if (context.kind === 'vod') {
    void activateVod(context)
    return
  }

  void activateChannel(context)
}

onPulseUpdate((message: PulseUpdateMessage) => {
  if (!activeSession || activeSession.kind !== 'channel' || message.login !== activeSession.login) {
    return
  }

  const broadcastStreamId = message.streamId?.trim()
  const payloadStreamId = message.payload?.streamId?.trim()
  // Service-worker broadcasts are stream-scoped. A login-only one (the live
  // poll never sends a stream id) may still move the soft-stale / error lane,
  // which keeps the chart on screen, but it can never replace the payload.
  if (!broadcastStreamId) {
    if (!message.payload && (message.softStaleRefresh || message.error)) {
      updateOverlayPayload(null, message.error, undefined, { softStaleRefresh: message.softStaleRefresh })
    }
    return
  }
  if (payloadStreamId && payloadStreamId !== broadcastStreamId) return
  if (activeStreamId && activeStreamId !== broadcastStreamId) {
    // The channel restarted: a live payload of a new stream while the page reads
    // live. Never mix it in; take it through one authoritative refresh, at most
    // every 30 s, which moves the panel to the new stream.
    if (message.payload?.isLive && lastPageIsLive && Date.now() - restartRefreshAt > 30_000) {
      restartRefreshAt = Date.now()
      void refreshChannelPulse(activeSession.login)
    }
    return
  }
  if (message.payload && !payloadStreamId) return
  activeStreamId = broadcastStreamId

  if (message.softStaleRefresh) {
    updateOverlayPayload(null, undefined, message.coverageTier ?? null, { softStaleRefresh: true })
    return
  }

  updateOverlayPayload(message.payload, message.error, message.coverageTier ?? null)


  lastCollecting = message.payload?.tracking ?? false
  lastRosterEligible = isPulseRosterEligible(message.payload)

  const context = parseTwitchPage(window.location.pathname)
  const sessionLogin = activeSession.login

  if (context.kind === 'channel' && context.login === sessionLogin) {
    const generationSnapshot = activationGate.current()
    void getBackendUrl().then(url => {
      if (generationSnapshot !== activationGate.current()) return
      if (!activeSession || activeSession.kind !== 'channel' || activeSession.login !== sessionLogin) return
      syncLivePoll(sessionLogin, context, isHostedBackendUrl(url))
    })
  }
})

onVodPulseUpdate((message: VodPulseUpdateMessage) => {
  applyVodPulseMessage(message)
})

onContextInvalidated(() => {
  // The extension updated or reloaded under this tab. No poll can succeed
  // again, so stop them and let the panel ask for a reload instead of freezing.
  // Runs on every detection, so each step must be idempotent.
  livePoll.stop()
  stopVodLivePoll()
  updateOverlayPayload(null, EXTENSION_RECONNECT_MESSAGE)
})

const NAV_MAX_WAIT_MS = 1_200

const routeSync = createRouteSyncScheduler(syncFromLocation, {
  debounceMs: NAV_DEBOUNCE_MS,
  maxWaitMs: NAV_MAX_WAIT_MS,
})

const routePathTracker = createRoutePathTracker(window.location.pathname)

function scheduleRouteSync(force = false): void {
  const pathname = window.location.pathname
  const pathChanged = routePathTracker.observe(pathname)
  if (!force && !pathChanged) return
  if (force) routePathTracker.mark(pathname)
  routeSync.schedule()
}

// Chat geometry has its own filtered observer in twitchChat.ts. This observer
// is only a fallback for URL changes that do not emit a history event.
const observer = new MutationObserver(() => {
  scheduleRouteSync()
})

observer.observe(document.documentElement, { childList: true, subtree: true })
window.addEventListener('popstate', () => scheduleRouteSync(true))

const originalPushState = history.pushState.bind(history)
history.pushState = (...args) => {
  originalPushState(...args)
  scheduleRouteSync(true)
}

const originalReplaceState = history.replaceState.bind(history)
history.replaceState = (...args) => {
  originalReplaceState(...args)
  scheduleRouteSync(true)
}

// An idle or background tab makes no bridge calls: check on return and on the
// 5 s tick, which also keeps a live-state flip from restarting a dead poll.
document.addEventListener('visibilitychange', () => {
  contextInvalidated()
})

setInterval(() => {
  if (contextInvalidated()) return
  if (!activeSession || activeSession.kind !== 'channel') return

  const context = parseTwitchPage(window.location.pathname)
  const sessionKey = overlaySessionKey(context)

  if (sessionKey !== activeSession.login) return

  const pageIsLive = detectTwitchChannelLive(context)
  const login = activeSession.login

  if (pageIsLive !== lastPageIsLive) {
    void refreshChannelPulse(login)
    lastPageIsLive = pageIsLive
    updateOverlayContext(context)
    const generationSnapshot = activationGate.current()
    void getBackendUrl().then(url => {
      if (generationSnapshot !== activationGate.current()) return
      if (!activeSession || activeSession.kind !== 'channel' || activeSession.login !== login) return
      syncLivePoll(login, context, isHostedBackendUrl(url))
    })
  }
}, 5000)

// The page is already settled at document_idle: check it now. Only later URL
// changes wait out the debounce.
syncFromLocation()
}

export {}

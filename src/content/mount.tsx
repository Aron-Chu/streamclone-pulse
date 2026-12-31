import { startTransition, type ComponentProps } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { Overlay, type SidebarTabChangeSource } from '../ui/Overlay.tsx'
import type { SettingsAsk } from '../shared/settingsWindowContract.ts'
import { mergePulsePayload, samePayloadValue } from '../background/pulsePayloadMerge.ts'
import { resolveOverlayErrorState } from '../shared/pulseError.ts'
import type { ExtensionCoverageTierResponse, PulsePayload, PulseUpdateMessage } from '../shared/messages.ts'
import type { ExtensionVodPulseResponse } from '../types/vodPulseTypes.ts'
import type { PulseCacheWindow } from '../shared/storage.ts'
import {
  DEFAULT_CHAT_CLOSED_PULSE_DOCK_ENABLED,
  DEFAULT_OVERLAY_MODE,
  DEFAULT_OVERLAY_PLACEMENT,
  DEFAULT_SIDEBAR_TAB,
  getOverlayDisplayPreferences,
  getSidebarTab,
  getChatClosedPulseDockEnabled,
  getThemePreference,
  themeFromStorageChange,
  CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY,
  type OverlayMode,
  type OverlayPlacement,
  type SidebarTab,
} from '../shared/storage.ts'
import { applyAccentTheme } from '../ui/overlayTheme.ts'
import { hostedChunkLoader } from '../ui/hostedChunk.ts'
import { PulsePortalContext } from '../ui/pulsePortalContext.ts'
import { overlayStyles as BASE_STYLE } from '../ui/overlayStyles.ts'
import { EXIT_MS } from '../ui/useExitPresence.ts'
import { prefersReducedMotion } from '../ui/motion/useReducedMotion.ts'
import { EASE_OUT, GLIDE_ID } from '../ui/motion/curves.ts'
import {
  observeChatSnapLayout,
  buildSidebarBodyRect,
  scheduleNativeChatFocusHandoff,
  SIDEBAR_MINI_PANEL_HEIGHT,
  SIDEBAR_COLLAPSED_PILL_HEIGHT,
  resolveChatDockBottomY,
  dockSpan,
  measureChatRect,
  type ChatRectSnapshot,
  type NativeChatFocusHandoff,
  type SidebarSnapLayout,
} from './twitchChat.ts'
import {
  resolveOverlayHostVisibility,
  SIDEBAR_FLOAT_FALLBACK_MS,
  SIDEBAR_FLOAT_QUICK_MS,
  snapLayoutNeedsRender,
  type OverlayHostVisibility,
} from './resolveOverlayHostVisibility.ts'
import { applyTwitchSidebarChromeHides, liftTwitchNotifications } from './twitchSidebarChrome.ts'
import { isTwitchChattersListShown, toggleTwitchChatters } from './twitchChatControls.ts'
import type { TwitchPageContext } from './twitch.ts'
import { detectTwitchChannelLive, getPrimaryVideo } from './twitch.ts'
import { installContentDiagnosticsEmitters } from '../shared/extensionDiagnostics.ts'
import { EXTENSION_DIAGNOSTICS_INGEST_ENABLED } from '../shared/diagnosticsConsent.ts'
import type { LivePollController } from './livePoll.ts'

/** The panel's glass bar and Stream light (content/glass.js). */
const loadGlass = hostedChunkLoader('GLASS_SCRIPT', () => globalThis.__pulseGlass)

const TAB_HOST_ID = 'streamclone-pulse-tabs'
const PANEL_HOST_ID = 'streamclone-pulse-root'

export const PULSE_TABS_HOST_ID = TAB_HOST_ID
export const PULSE_ROOT_HOST_ID = PANEL_HOST_ID

/** Twitch marks <html> with its theme; the tab row is transparent over Twitch's header. */
export function twitchTheme(root: Element): 'light' | 'dark' {
  return root.classList.contains('tw-root--theme-light') ? 'light' : 'dark'
}

let themeListenerInstalled = false

function installThemeSyncListener(): void {
  if (themeListenerInstalled) return
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return
  themeListenerInstalled = true
  chrome.storage.onChanged.addListener((changes, area) => {
    const next = area === 'sync' ? themeFromStorageChange(changes) : undefined
    if (next) applyAccentTheme(next)
  })
}

export interface OverlayMountOptions {
  pendingTrackPrompt?: boolean
  onTrackStarted?: () => void
  sessionOpenedAtMs?: number | null
  coverageTier?: ExtensionCoverageTierResponse | null
  onPulseRefresh?: () => Promise<void>
  onLivePollWindowChange?: (window: PulseCacheWindow) => void
  livePollStore?: Pick<LivePollController, 'getSnapshot' | 'subscribe'>
  softStaleRefreshWarning?: boolean
  /** Failed first load: render the error state, not an endless "Loading Pulse". */
  error?: string
}

export function applyOverlayPayloadUpdate(
  previous: PulsePayload | null,
  incoming: PulsePayload | null,
  options?: { allowStreamChange?: boolean },
): PulsePayload | null {
  if (!incoming) return previous
  const previousStreamId = previous?.streamId?.trim() ?? ''
  const incomingStreamId = incoming.streamId?.trim() ?? ''
  if (previousStreamId && (!incomingStreamId || previousStreamId !== incomingStreamId)) {
    return options?.allowStreamChange ? incoming : previous
  }
  return previous ? mergePulsePayload(previous, incoming) : incoming
}


let tabsRoot: Root | null = null
let panelRoot: Root | null = null
let tabsHostEl: HTMLElement | null = null
let panelHostEl: HTMLElement | null = null
let tabsShadowRoot: ShadowRoot | null = null
let panelShadowRoot: ShadowRoot | null = null
let lastTabsRenderKey = ''
let lastPanelPayloadRef: PulsePayload | null | undefined = undefined
let lastPanelError: string | undefined
let lastPanelCoverageTier: ExtensionCoverageTierResponse | null | undefined = undefined
let lastPanelMinute = 0

/** Remembers what the panel just drew, so an identical poll that follows can skip React. */
function notePanelDrawn(): void {
  lastPanelPayloadRef = currentPayload
  lastPanelError = currentError
  lastPanelCoverageTier = currentCoverageTier
  lastPanelMinute = Math.floor(Date.now() / 60_000)
}
let currentLogin = ''
let currentContext: TwitchPageContext = { kind: 'non-channel', login: null, vodId: null }
let currentVodPulse: ExtensionVodPulseResponse | null = null
let currentVodPulseLoading = false
let currentOptions: OverlayMountOptions = {}
let stopObserve: (() => void) | null = null
let sidebarLayout: SidebarSnapLayout | null = null
let storedPlacement: OverlayPlacement = DEFAULT_OVERLAY_PLACEMENT
let placementResolved = false
let sidebarFallbackToFloat = false
let sidebarFallbackTimer: number | null = null
let dockTimer = 0
let panelHideTimer = 0
/** Set by a click from Chat to Pulse: the next sidebar layout fades the panel in. */
let panelEnterPending = false
/** The panel's fade in over Twitch's chat, while it runs. */
let panelEnter: Animation | null = null
/** How long the panel takes to fade in over Twitch's chat. */
const ENTER_MS = 160
let chatClosedPulseDockEnabled = false
let mountStorageListenerInstalled = false
let overlayDiagnosticsInstalled = false
let overlayHostObserver: MutationObserver | null = null
let overlayHostReconcileTimer: ReturnType<typeof setTimeout> | null = null
let twitchThemeObserver: MutationObserver | null = null
let nativeChatFocusHandoff: NativeChatFocusHandoff | null = null

/**
 * Both hosts carry the Pulse accent. The tabs host carries Twitch's theme, so
 * the Chat / Pulse tabs match Twitch; the panel stays dark on both Twitch
 * themes, as 0.2.7 did (L1, 1 Dec), so its wallpaper shows on either.
 */
function syncTwitchTheme(): void {
  const root = document.documentElement
  const theme = twitchTheme(root)
  for (const host of [tabsHostEl, panelHostEl]) {
    if (host) {
      host.dataset.twitchTheme = host === panelHostEl ? 'dark' : theme
      host.dataset.pulseAccent = root.dataset.pulseAccent ?? ''
    }
  }
}

function installOverlayDiagnosticsOnce(): void {
  // While ingest is compiled off every emitter is a no-op, so the bundle can
  // drop the listeners and everything they pull in.
  if (!EXTENSION_DIAGNOSTICS_INGEST_ENABLED || overlayDiagnosticsInstalled) return
  overlayDiagnosticsInstalled = true
  installContentDiagnosticsEmitters({ feature: 'overlay' })
}

function cancelChatFocusSchedule(): void {
  nativeChatFocusHandoff?.cancel()
  nativeChatFocusHandoff = null
}

/** Tell chart/rail surfaces to release pointer capture before Chat owns the body. */
function cancelPulseInteractions(keepPageFocus = false): void {
  cancelChatFocusSchedule()
  document.dispatchEvent(new CustomEvent('streampulse:deactivate-interactions'))
  const activeElements = [
    tabsShadowRoot?.activeElement,
    panelShadowRoot?.activeElement,
    // An automatic switch never takes focus from Twitch's chat box.
    keepPageFocus ? null : document.activeElement,
  ]
  for (const element of activeElements) {
    if (element instanceof HTMLElement) element.blur()
  }
}

function scheduleNativeChatFocus(): void {
  cancelChatFocusSchedule()
  nativeChatFocusHandoff = scheduleNativeChatFocusHandoff({ doc: document })
}

let currentSidebarTab: SidebarTab = 'pulse'
/**
 * Chat for this channel visit only: it has nothing to chart, or the reader
 * chose Back to chat. Never saved, so the next channel opens on the reader's tab.
 */
let autoChat = false
/** What the toolbar popup last asked the Settings window to open at, and when (board supporter-door ★1C). */
let settingsAsk: SettingsAsk | undefined
/** Which channel visit autoChat belongs to (login, VOD and session start). */
let autoChatVisit = ''
let currentOverlayMode: OverlayMode = 'expanded'
let currentPayload: PulsePayload | null = null
let currentError: string | undefined
let currentCoverageTier: ExtensionCoverageTierResponse | null = null
let displayPreferenceRequestId = 0

/**
 * The mount owns the split CHAT/PULSE tab state. Keep these handlers outside
 * renderOverlay so React's tab-shell effects do not restart on every payload
 * poll and race a user's click with a second storage hydration.
 */
function handleSidebarTabChange(
  tab: SidebarTab,
  source: SidebarTabChangeSource = 'sync',
): void {
  const shown = shownSidebarTab()
  panelEnterPending = source === 'user' && tab === 'pulse' && shown === 'chat'
  // Twitch's chatters list keeps its Community header over the tabs and pushes
  // Pulse down out of view: close it on the way to Pulse, while chat still shows.
  // Only when the list is surely open: the toggle would open it on a guess.
  if (tab === 'pulse' && source === 'user' && isTwitchChattersListShown()) toggleTwitchChatters()
  if (source === 'auto') autoChat = true
  // A click on the tab already shown changes nothing: an automatic Chat stays
  // this visit's, and the saved tab stays the reader's.
  else if (source === 'sync' || tab !== shown) {
    if (source === 'user') autoChat = false
    currentSidebarTab = tab
  }
  if (shownSidebarTab() !== shown || source === 'user') cancelPulseInteractions(source === 'auto')
  renderOverlay(currentPayload, currentError)
  // The click's own layout has used it by now; no later layout may fade.
  panelEnterPending = false
  if (tab === 'chat' && source === 'user') scheduleNativeChatFocus()
}

/** The tab on screen: the saved one, unless this visit has nothing to chart. */
function shownSidebarTab(): SidebarTab {
  return autoChat ? 'chat' : currentSidebarTab
}

/** The Chat tab shows the While you were away note, docked where the mini dock sits. */
let chatNoteShown = false
/** The note's height as it last said it: its list opens (away card ★E1). 0: the dock's own. */
let chatNoteHeight = 0

function handleChatNoteChange(shown: boolean, closedByReader = false, height?: number): void {
  const nextHeight = shown ? height ?? chatNoteHeight : 0
  if (shown === chatNoteShown && nextHeight === chatNoteHeight) return
  chatNoteShown = shown
  chatNoteHeight = nextHeight
  applyHostVisibility(currentHostVisibility())
  // × hands focus back to Twitch's chat box, as switching to Chat does.
  if (closedByReader && shownSidebarTab() === 'chat') scheduleNativeChatFocus()
}

function handleOverlayModeChange(mode: OverlayMode): void {
  currentOverlayMode = mode
  renderOverlay(currentPayload, currentError)
}

/**
 * Each host is stamped with this install's extension id. Two StreamPulse
 * installs in one browser (a store copy beside an unpacked one) share the host
 * ids, so without the stamp each purged the other's panel. Read once while the
 * runtime is valid: an orphaned script loses chrome.runtime.id.
 */
let hostOwnerId: string | undefined
/** Another install's panel was on the page when this one mounted: the first copy keeps the page. */
let yieldedToOtherInstall = false

function ownHostOwnerId(): string {
  hostOwnerId ||= typeof chrome === 'undefined' ? undefined : chrome.runtime?.id
  return hostOwnerId ?? ''
}

/** Unstamped hosts (builds before the stamp, or an orphan an update left behind) count as this install's. */
function isOwnHost(node: Element): boolean {
  const owner = node.getAttribute('data-streampulse-owner')
  return !owner || owner === ownHostOwnerId()
}

function otherInstallHostPresent(): boolean {
  return Array.from(document.documentElement.children).some(node => isOverlayHost(node) && !isOwnHost(node))
}

// Hosts are only ever appended to <html> (createShadowHost), so duplicates are
// found among its direct children, never by walking the whole document.
function purgeExtraHosts(id: string, keep: HTMLElement | null): void {
  // Do not use `#id` selectors — browsers may collapse duplicate IDs to one match.
  for (const node of Array.from(document.documentElement.children)) {
    if (node.id === id && node !== keep && isOwnHost(node)) node.remove()
  }
}

function isOverlayHost(node: Node): boolean {
  return node instanceof Element && (node.id === TAB_HOST_ID || node.id === PANEL_HOST_ID)
}

function reconcileOverlayHosts(): void {
  if (!tabsHostEl?.isConnected) {
    stopObserve?.()
    stopObserve = null
    tabsRoot?.unmount()
    tabsRoot = null
    tabsHostEl = null
    tabsShadowRoot = null
  }
  if (!panelHostEl?.isConnected) {
    panelRoot?.unmount()
    panelRoot = null
    panelHostEl = null
    panelShadowRoot = null
  }
  purgeExtraHosts(TAB_HOST_ID, tabsHostEl)
  purgeExtraHosts(PANEL_HOST_ID, panelHostEl)
}

/** Public: drop orphan duplicate hosts without resetting overlay payload. */
export function ensureUniqueOverlayHosts(): void {
  reconcileOverlayHosts()
}

function installOverlayHostObserver(): void {
  if (overlayHostObserver || typeof MutationObserver === 'undefined' || !document.documentElement) return
  overlayHostObserver = new MutationObserver(mutations => {
    // Twitch and extension reinjection can append a second host without changing
    // the route. Reconcile that mutation immediately instead of waiting for the
    // debounced route scheduler, while ignoring normal chat/page churn.
    if (!mutations.some(mutation => Array.from(mutation.addedNodes).some(isOverlayHost))) return
    if (overlayHostReconcileTimer != null) return
    overlayHostReconcileTimer = setTimeout(() => {
      overlayHostReconcileTimer = null
      reconcileOverlayHosts()
    }, 50)
  })
  // Direct children only: chat churn deeper in the page never reaches this callback.
  overlayHostObserver.observe(document.documentElement, { childList: true })
}

function createShadowHost(id: string): { host: HTMLElement; shadow: ShadowRoot; root: Root } {
  const host = document.createElement('div')
  host.id = id
  host.dataset.streampulseBuild = typeof __EXTENSION_BUILD_ID__ !== 'undefined' ? __EXTENSION_BUILD_ID__ : 'unknown'
  host.dataset.streampulseTarget = typeof __EXTENSION_TARGET__ !== 'undefined' ? __EXTENSION_TARGET__ : 'unknown'
  host.dataset.streampulseOwner = ownHostOwnerId()
  document.documentElement.appendChild(host)
  // Development builds keep the existing inspection hook for mocked E2E tests.
  // Store targets use a closed root so Twitch page scripts cannot inspect controls.
  const shadow = host.attachShadow({ mode: __EXTENSION_STORE_BUILD__ ? 'closed' : 'open' })
  const style = document.createElement('style')
  style.textContent = BASE_STYLE
  const componentStyles = document.createElement('link')
  componentStyles.rel = 'stylesheet'
  // Firefox can retain the previous stylesheet when an open tab reloads after an upgrade.
  componentStyles.href = chrome.runtime.getURL('content/shadow.css') + '?v=' + host.dataset.streampulseBuild
  host.dataset.streampulseStyles = 'loading'
  host.style.visibility = 'hidden'
  componentStyles.addEventListener('load', () => {
    host.dataset.streampulseStyles = 'loaded'
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        host.style.visibility = ''
        // Colour fades switch on a frame after the reveal (overlayStyles).
        window.requestAnimationFrame(() => { host.dataset.pulseReady = '' })
      })
    })
  }, { once: true })
  componentStyles.addEventListener('error', () => {
    host.dataset.streampulseStyles = 'error'
    host.style.visibility = ''
    host.dataset.pulseReady = ''
  }, { once: true })
  shadow.append(style, componentStyles)
  const mountPoint = document.createElement('div')
  mountPoint.className = 'pulse-root'
  shadow.appendChild(mountPoint)
  return { host, shadow, root: createRoot(mountPoint) }
}

function applyFixedRect(host: HTMLElement | null, rect: ChatRectSnapshot | null, visible: boolean): void {
  if (!host) return
  if (!visible || !rect || rect.width < 40 || rect.height < 8) {
    host.style.display = 'none'
    return
  }
  host.style.display = 'block'
  host.style.transform = 'none'
  host.style.top = `${rect.top}px`
  host.style.left = `${rect.left}px`
  host.style.width = `${rect.width}px`
  host.style.height = `${rect.height}px`
  host.style.right = 'auto'
  host.style.bottom = 'auto'
  host.style.overflow = 'hidden'
}

/** Hides the sidebar panel host once its exit has played (or at once). */
function hidePanelHost(): void {
  clearPanelHideTimer()
  applyFixedRect(panelHostEl, null, false)
  if (panelHostEl) panelHostEl.style.overflow = ''
}

function clearPanelHideTimer(): void {
  window.clearTimeout(panelHideTimer)
  panelHideTimer = 0
}

function stopDockTimer(): void {
  window.clearInterval(dockTimer)
  dockTimer = 0
}

function syncDockSpan(): void {
  if (!panelHostEl) return stopDockTimer()
  const { x, w } = dockSpan(getPrimaryVideo()?.getBoundingClientRect(), measureChatRect(), window.innerWidth,
    document.querySelector('.side-nav')?.getBoundingClientRect().right)
  panelHostEl.style.setProperty('--pulse-dock-x', `${x}px`)
  panelHostEl.style.setProperty('--pulse-dock-w', `${w}px`)
}

/**
 * With chat closed, Twitch's Expand chat button sits at the window's top right,
 * where the floating panel would cover it and leave chat no way back. The panel
 * starts under it instead (--pulse-right-clear, read by .placement-right).
 */
function syncRightClear(placement: OverlayPlacement): void {
  if (!panelHostEl) return
  const button = placement === 'right'
    ? document.querySelector('[data-a-target="right-column__toggle-collapse-btn"]')?.getBoundingClientRect()
    : undefined
  if (button && button.width > 0 && button.bottom > 0 && button.right > window.innerWidth - 420) {
    panelHostEl.style.setProperty('--pulse-right-clear', `${Math.round(button.bottom + 8)}px`)
  } else panelHostEl.style.removeProperty('--pulse-right-clear')
}

function applyFloatingHost(host: HTMLElement | null): void {
  if (!host) return
  host.style.display = 'block'
  host.style.top = ''
  host.style.left = ''
  host.style.width = ''
  host.style.height = ''
  host.style.transform = ''
  host.style.overflow = ''
}

function clearSidebarFallbackTimer(): void {
  if (sidebarFallbackTimer != null) {
    window.clearTimeout(sidebarFallbackTimer)
    sidebarFallbackTimer = null
  }
}

function resetSidebarFallback(): void {
  clearSidebarFallbackTimer()
  sidebarFallbackToFloat = false
}

function scheduleSidebarFallback(): void {
  if (!chatClosedPulseDockEnabled || storedPlacement !== 'sidebar' || sidebarLayout != null || sidebarFallbackToFloat) return
  clearSidebarFallbackTimer()
  sidebarFallbackTimer = window.setTimeout(() => {
    sidebarFallbackTimer = null
    if (storedPlacement === 'sidebar' && sidebarLayout == null) {
      sidebarFallbackToFloat = true
      renderOverlay(currentPayload, currentError)
    }
    // Twitch's Expand chat button means the reader closed chat: no page change to wait out.
  }, document.querySelector('[data-a-target="right-column__toggle-collapse-btn"][aria-label*="Expand" i]') ? SIDEBAR_FLOAT_QUICK_MS : SIDEBAR_FLOAT_FALLBACK_MS)
}

function buildDockHostRect(
  bodyRect: ChatRectSnapshot,
  column: ChatRectSnapshot,
  dockHeight: number,
): ChatRectSnapshot {
  const dockBottom = resolveChatDockBottomY(document, bodyRect.bottom, column)
  const top = Math.max(bodyRect.top, dockBottom - dockHeight)
  return {
    ...bodyRect,
    top,
    height: Math.max(28, dockBottom - top),
    bottom: dockBottom,
  }
}

function applySidebarSnapLayout(): void {
  if (!sidebarLayout) return

  const pulseTabActive = shownSidebarTab() === 'pulse'
  // Inside chat ignores a saved Mini: Mini only applies when Pulse floats.
  const collapsed = currentOverlayMode === 'collapsed'
  // A click from Chat to Pulse fades the panel in over Twitch's chat instead of
  // cutting to it. Not while the panel is still leaving: that exit is cancelled
  // where it stands, nor from the While you were away strip, already on
  // screen. Reduced motion: it cuts.
  const enter = panelEnterPending && pulseTabActive && !collapsed && !panelHideTimer && !chatNoteShown
    && typeof panelHostEl?.animate === 'function' && !prefersReducedMotion()
  panelEnterPending = false
  // Pulse owns the body, so hide Twitch's native message chrome while it is
  // active. Chat owns the body, so remove the style entirely and restore all
  // native banners/messages when the user switches back. The collapsed
  // dock covers only the bottom of the column, so chat messages stay readable.
  // While the panel fades in, Twitch's lines stay under it until it covers them.
  applyTwitchSidebarChromeHides(pulseTabActive, pulseTabActive && !collapsed && !enter && !panelEnter)
  applyFixedRect(tabsHostEl, sidebarLayout.header, true)

  const showPanel = pulseTabActive
  if (!showPanel && chatNoteShown && panelHostEl) {
    clearPanelHideTimer()
    // Chat stays Twitch's; only the note's strip under the chat header is Pulse's,
    // floating over the oldest lines so new lines stay clear and chat never moves.
    const body = buildSidebarBodyRect(sidebarLayout)
    // As tall as the note, never shorter than the dock nor past the chat's foot.
    const height = Math.min(Math.max(chatNoteHeight, SIDEBAR_MINI_PANEL_HEIGHT), body.height)
    applyFixedRect(panelHostEl, { ...body, height, bottom: body.top + height }, true)
    panelHostEl.style.overflow = 'hidden'
    panelHostEl.removeAttribute('aria-hidden')
    ;(panelHostEl as HTMLElement & { inert?: boolean }).inert = false
    return
  }
  if (!showPanel) {
    if (panelHostEl) {
      panelHostEl.setAttribute('aria-hidden', 'true')
      ;(panelHostEl as HTMLElement & { inert?: boolean }).inert = true
    }
    // A panel shown in the chat column plays its exit first (Overlay's
    // useExitPresence); the timer is kept across the layout calls that follow,
    // not restarted. The floating host is unsized: a chat-column shell drawn in
    // it fills the whole page, so a panel coming from the floating dock just
    // goes, as Twitch's chat opens over its spot.
    if (panelHostEl?.style.display === 'block' && panelHostEl.style.width && !prefersReducedMotion()) {
      panelHideTimer ||= window.setTimeout(hidePanelHost, EXIT_MS + 40)
    } else hidePanelHost()
    return
  }

  clearPanelHideTimer()
  if (panelHostEl) {
    panelHostEl.removeAttribute('aria-hidden')
    ;(panelHostEl as HTMLElement & { inert?: boolean }).inert = false
  }

  const bodyRect = buildSidebarBodyRect(sidebarLayout)

  if (collapsed) {
    const collapsedRect = buildDockHostRect(
      bodyRect,
      sidebarLayout.column,
      SIDEBAR_COLLAPSED_PILL_HEIGHT,
    )
    applyFixedRect(panelHostEl, collapsedRect, true)
    if (panelHostEl) panelHostEl.style.overflow = 'visible'
    return
  }

  applyFixedRect(panelHostEl, bodyRect, true)
  if (panelHostEl) panelHostEl.style.overflow = 'hidden'
  if (enter && panelHostEl) fadePanelIn(panelHostEl)
}

/**
 * Chat to Pulse: the panel fades in over Twitch's chat (ENTER_MS), which stays
 * drawn under it; then the layout runs again and hides Twitch's lines behind the
 * opaque panel. Going back to Chat midway lets the fade run on under the
 * panel's own exit, so nothing jumps.
 */
function fadePanelIn(host: HTMLElement): void {
  panelEnter?.cancel()
  const fade = host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ENTER_MS, easing: EASE_OUT })
  panelEnter = fade
  const settle = (): void => {
    if (panelEnter !== fade) return
    panelEnter = null
    if (lastHostMode === 'sidebar') applySidebarSnapLayout()
  }
  fade.addEventListener('finish', settle)
  fade.addEventListener('cancel', settle)
}

/** How the panel last showed, where ('' when hidden), and where the full panel was as it left there. */
let lastHostMode: OverlayHostVisibility['mode'] | null = null
let lastSpot = ''
let leftSpot: { x: number; y: number; at: number } | null = null
/** How long the panel glides to a new spot (longer the farther, up to GLIDE_MAX_MS), and how soon after leaving the old one it still may. */
const GLIDE_MS = 180
const GLIDE_MAX_MS = 240
const GLIDE_WINDOW_MS = 400

/**
 * Notes where the panel shows, and where the full panel was as it left its last
 * spot (the mini dock and the pill just give way). True for a move between two
 * spots it shows in.
 */
const fullPanel = (spot: string) => panelShadowRoot?.querySelector<HTMLElement>(`.pulse-shell.placement-${spot}.mode-expanded`)

function noteSpot(visibility: OverlayHostVisibility): boolean {
  const spot = visibility.mode === 'hidden' ? '' : visibility.effectivePlacement
  if (spot === lastSpot) return false
  const rect = fullPanel(lastSpot)?.getBoundingClientRect()
  if (rect?.width) leftSpot = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, at: performance.now() }
  const moved = lastSpot && spot
  lastSpot = spot
  return !!moved
}

/**
 * The panel changes spot (Where Pulse sits, or chat reopening from the floating
 * dock): it glides there from where it was, centre to centre, instead of jumping
 * or fading in again. Its size snaps; only its place moves. Reduced motion: it
 * just jumps.
 *
 * In the chat column the host moves (a sized box); floating, the panel itself
 * does (fixed to the window, so a moved host would carry it). The panel is
 * already drawn in its new spot (renderOverlay's flushSync), so the glide
 * starts in the same frame; a spot that isn't showing yet just jumps.
 */
/** Ends what can end (a looping animation can't). */
function settle(runs: Animation[]): void {
  for (const run of runs) try { run.finish() } catch { /* a loop: it keeps playing */ }
}
function glideToSpot(host: HTMLElement | null): void {
  const from = leftSpot
  const spot = lastSpot
  leftSpot = null
  const shell = fullPanel(spot)
  const to = shell?.getBoundingClientRect()
  if (!host || !from || !shell || !to?.width || host.style.display !== 'block' || performance.now() - from.at > GLIDE_WINDOW_MS) return
  // Reduced motion shortens every change to a 0.01ms transition or fade, which still waits a
  // frame or more to start: the panel would show blank, or at its old size, first. It jumps.
  if (prefersReducedMotion()) return void settle(shell.getAnimations({ subtree: true }))
  const dx = Math.round(from.x - to.left - to.width / 2)
  const dy = Math.round(from.y - to.top - to.height / 2)
  const mover = spot === 'sidebar' ? host : shell
  // Floating, it arrives by the glide: its fade in would blink it out first.
  if (mover === shell) settle(shell.getAnimations())
  if (dx || dy) mover.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: Math.min(GLIDE_MAX_MS, GLIDE_MS + Math.hypot(dx, dy) / 12), easing: EASE_OUT, id: GLIDE_ID })
}

function applyHostVisibility(visibility: OverlayHostVisibility): void {
  noteSpot(visibility)
  lastHostMode = visibility.mode
  if (visibility.mode === 'sidebar') {
    stopDockTimer()
    applySidebarSnapLayout()
    if (leftSpot && currentSidebarTab === 'pulse') glideToSpot(panelHostEl)
    return
  }

  applyTwitchSidebarChromeHides(false)
  applyFixedRect(tabsHostEl, null, false)
  clearPanelHideTimer()

  if (visibility.mode === 'floating') {
    if (visibility.effectivePlacement === 'bottom') {
      syncDockSpan()
      // Skipped in a hidden tab (G9): nothing there to line up with.
      dockTimer ||= window.setInterval(() => document.hidden || syncDockSpan(), 400)
    } else stopDockTimer()
    syncRightClear(visibility.effectivePlacement)
    applyFloatingHost(panelHostEl)
    if (leftSpot) glideToSpot(panelHostEl)
  } else {
    stopDockTimer()
    applyFixedRect(panelHostEl, null, false)
    if (panelHostEl) panelHostEl.style.overflow = ''
  }
  if (panelHostEl) {
    panelHostEl.removeAttribute('aria-hidden')
    ;(panelHostEl as HTMLElement & { inert?: boolean }).inert = false
  }
}

function currentHostVisibility(): OverlayHostVisibility {
  return resolveOverlayHostVisibility({
    storedPlacement,
    sidebarLayoutPresent: sidebarLayout !== null,
    sidebarFallbackToFloat,
    placementResolved,
    chatClosedPulseDockEnabled,
    autoChat,
  })
}

function syncSidebarObserver(): void {
  if (!placementResolved || storedPlacement !== 'sidebar') {
    stopObserve?.()
    stopObserve = null
    if (storedPlacement !== 'sidebar') {
      sidebarLayout = null
      resetSidebarFallback()
    }
    return
  }
  startSidebarObserver()
}

function installMountStorageListener(): void {
  if (mountStorageListenerInstalled) return
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return
  mountStorageListenerInstalled = true
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return
    if (changes.overlayPlacement || changes.overlayMode || changes[CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY] || changes.sidebarTab) {
      // Initial hydration performs a coherent read after legacy migrations. Let it
      // finish instead of allowing the migration's own storage event to cancel it.
      if (!placementResolved) return
      const requestId = ++displayPreferenceRequestId
      void Promise.all([getOverlayDisplayPreferences(), getChatClosedPulseDockEnabled(), getSidebarTab()]).then(([display, dockEnabled, tab]) => {
        if (requestId !== displayPreferenceRequestId) return
        storedPlacement = display.placement
        currentOverlayMode = display.mode
        currentSidebarTab = tab
        chatClosedPulseDockEnabled = dockEnabled
        if (!dockEnabled) {
          resetSidebarFallback()
        }
        syncSidebarObserver()
        renderOverlay(currentPayload, currentError)
      })
    }
  })
  if (chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message: unknown, _sender: unknown, reply: (heard: boolean) => void) => {
      if (message && typeof message === 'object' && 'type' in message && message.type === 'OPEN_PULSE_SIDEBAR') {
        autoChat = false
        // The popup's gear, My Moments and Supporter: the panel opens its Settings window there, and says it heard.
        if ('settings' in message) settingsAsk = { section: message.settings as SettingsAsk['section'], at: Date.now() }
        currentSidebarTab = 'pulse'
        currentOverlayMode = 'expanded'
        syncSidebarObserver()
        renderOverlay(currentPayload, currentError)
        reply(true)
      }
    })
  }
}

function renderOverlay(payload: PulsePayload | null, error?: string): void {
  // The other install owns the hosts and Twitch's chat hide style (one shared id).
  if (yieldedToOtherInstall) return
  const visibility = currentHostVisibility()
  const { effectivePlacement, sidebarSnapped } = visibility

  const pageIsLive = detectTwitchChannelLive(currentContext)

  const sharedProps = {
    login: currentLogin,
    context: currentContext,
    payload,
    error,
    pageIsLive,
    pendingTrackPrompt: currentOptions.pendingTrackPrompt ?? false,
    onTrackStarted: currentOptions.onTrackStarted,
    sessionOpenedAtMs: currentOptions.sessionOpenedAtMs ?? null,
    settingsAsk,
    coverageTier: currentCoverageTier,
    effectivePlacement,
    sidebarSnapped,
    panelHostWidth: sidebarLayout?.panel.width ?? sidebarLayout?.column.width ?? 0,
    sidebarTab: shownSidebarTab(),
    overlayMode: currentOverlayMode,
    onSidebarTabChange: handleSidebarTabChange,
    onOverlayModeChange: handleOverlayModeChange,
    onPulseRefresh: currentOptions.onPulseRefresh,
    onPulsePayloadUpdate: (message: PulseUpdateMessage) => {
      updateOverlayPayload(message.payload, message.error, message.coverageTier ?? null, { authoritative: true })
    },
    onLivePollWindowChange: currentOptions.onLivePollWindowChange,
    livePollStore: currentOptions.livePollStore,
    onChatNoteChange: handleChatNoteChange,
    softStaleRefreshWarning: currentOptions.softStaleRefreshWarning ?? false,
    vodPulse: currentVodPulse,
    vodPulseLoading: currentVodPulseLoading,
  }

  // A move draws the panel in its new spot at once, with its host: a frame
  // between them shows it nowhere.
  if (noteSpot(visibility)) flushSync(() => paintOverlay(visibility, sharedProps))
  else paintOverlay(visibility, sharedProps)
  applyHostVisibility(visibility)

  if (placementResolved && chatClosedPulseDockEnabled && storedPlacement === 'sidebar' && sidebarLayout == null) {
    scheduleSidebarFallback()
  } else if (sidebarLayout != null || !chatClosedPulseDockEnabled) {
    resetSidebarFallback()
  }
}

function paintOverlay({ effectivePlacement, sidebarSnapped }: OverlayHostVisibility, sharedProps: ComponentProps<typeof Overlay>): void {
  if (sidebarSnapped) {
    const tabsKey = [
      effectivePlacement,
      shownSidebarTab(),
      currentOverlayMode,
      sidebarSnapped ? '1' : '0',
    ].join('|')
    if (tabsKey !== lastTabsRenderKey) {
      lastTabsRenderKey = tabsKey
      tabsRoot?.render(
        <PulsePortalContext.Provider value={tabsShadowRoot}>
          <Overlay
            login={currentLogin}
            context={currentContext}
            payload={null}
            effectivePlacement={effectivePlacement}
            sidebarSnapped
            sidebarPart="tabs"
            sidebarTab={shownSidebarTab()}
            overlayMode={currentOverlayMode}
            onSidebarTabChange={sharedProps.onSidebarTabChange}
            onOverlayModeChange={sharedProps.onOverlayModeChange}
          />
        </PulsePortalContext.Provider>,
      )
    }
    panelRoot?.render(
      <PulsePortalContext.Provider value={panelShadowRoot}>
        <Overlay {...sharedProps} sidebarPart="body" />
      </PulsePortalContext.Provider>,
    )
  } else {
    lastTabsRenderKey = ''
    tabsRoot?.render(null)
    panelRoot?.render(
      <PulsePortalContext.Provider value={panelShadowRoot}>
        <Overlay {...sharedProps} sidebarPart="full" />
      </PulsePortalContext.Provider>,
    )
  }
}

function startSidebarObserver(): void {
  stopObserve?.()
  // Seed with the placed layout so a restart (navigation, settings) holds it
  // through a brief chat remount instead of hiding the hosts.
  stopObserve = observeChatSnapLayout(next => {
    const previous = sidebarLayout
    sidebarLayout = next
    if (next != null) resetSidebarFallback()
    // A move or resize only restyles the hosts; React renders only when the
    // panel appears, disappears or crosses the compact-width line.
    if (snapLayoutNeedsRender(previous, next)) renderOverlay(currentPayload, currentError)
    else applyHostVisibility(currentHostVisibility())
  }, sidebarLayout)
}

export function mountOverlay(
  login: string,
  initial: PulsePayload | null,
  context: TwitchPageContext,
  options: OverlayMountOptions = {},
): void {
  reconcileOverlayHosts()
  // First copy wins: stay off the page until the other install's panel leaves
  // (the next mount after that takes over).
  yieldedToOtherInstall = !tabsHostEl && !panelHostEl && otherInstallHostPresent()
  if (yieldedToOtherInstall) return
  const needsDisplayHydration = !tabsHostEl || !panelHostEl
  // A new channel visit opens on the reader's own tab again.
  const visit = `${login}:${context.vodId ?? ''}:${options.sessionOpenedAtMs ?? ''}`
  if (visit !== autoChatVisit) {
    autoChatVisit = visit
    autoChat = false
  }
  currentLogin = login
  currentContext = context
  currentOptions = options
  currentPayload = initial
  currentError = options.error
  currentCoverageTier = options.coverageTier ?? null
  if (needsDisplayHydration) {
    storedPlacement = DEFAULT_OVERLAY_PLACEMENT
    currentOverlayMode = DEFAULT_OVERLAY_MODE
    currentSidebarTab = DEFAULT_SIDEBAR_TAB
    chatClosedPulseDockEnabled = DEFAULT_CHAT_CLOSED_PULSE_DOCK_ENABLED
    placementResolved = false
    resetSidebarFallback()
  }

  if (!tabsHostEl) {
    const tabs = createShadowHost(TAB_HOST_ID)
    tabsHostEl = tabs.host
    tabsShadowRoot = tabs.shadow
    tabsRoot = tabs.root
    liftTwitchNotifications(true)
  }
  if (!panelHostEl) {
    const panel = createShadowHost(PANEL_HOST_ID)
    panelHostEl = panel.host
    panelShadowRoot = panel.shadow
    panelRoot = panel.root
    void loadGlass().then(glass => { if (tabsShadowRoot && panelShadowRoot) glass?.(tabsShadowRoot, panelShadowRoot) })
  }
  installOverlayHostObserver()
  if (!twitchThemeObserver) {
    // <html> class only, never the subtree: Twitch toggles it on theme switch.
    twitchThemeObserver = new MutationObserver(syncTwitchTheme)
    twitchThemeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-pulse-accent'] })
  }
  syncTwitchTheme()

  installThemeSyncListener()
  installMountStorageListener()
  installOverlayDiagnosticsOnce()
  void getThemePreference().then(pref => applyAccentTheme(pref))
  syncSidebarObserver()
  renderOverlay(currentPayload, currentError)
  // The first fetch's answer comes back and is also sent to this tab: its
  // second copy then takes the identical-poll skip.
  notePanelDrawn()

  if (!needsDisplayHydration) return

  const requestId = ++displayPreferenceRequestId
  void Promise.all([
    getOverlayDisplayPreferences(),
    getSidebarTab(),
    getThemePreference(),
    getChatClosedPulseDockEnabled(),
  ]).then(([display, tab, themePref, dockEnabled]) => {
      if (requestId !== displayPreferenceRequestId || !panelRoot) return
      applyAccentTheme(themePref)
      storedPlacement = display.placement
      currentOverlayMode = display.mode
      currentSidebarTab = tab
      chatClosedPulseDockEnabled = dockEnabled
      placementResolved = true
      if (!dockEnabled) {
        resetSidebarFallback()
      }
      syncSidebarObserver()
      renderOverlay(currentPayload, currentError)
    },
  )
}

export function updateOverlayPayload(
  payload: PulsePayload | null,
  error?: string,
  coverageTier?: ExtensionCoverageTierResponse | null,
  meta?: { softStaleRefresh?: boolean; authoritative?: boolean },
): void {
  if (!panelRoot || !currentLogin) return
  const previousPayload = currentPayload
  if (meta?.softStaleRefresh) {
    // Keep cached chart; surface a bounded nonblocking warning via options/error lane.
    // With no chart on screen an error card stays: there is nothing to keep.
    if (currentPayload) currentError = undefined
    currentOptions = {
      ...currentOptions,
      softStaleRefreshWarning: true,
    }
    notePanelDrawn()
    renderOverlay(currentPayload, currentError)
    return
  }
  if (payload) {
    const nextPayload = applyOverlayPayloadUpdate(currentPayload, payload, {
      allowStreamChange: meta?.authoritative,
    })
    const streamMismatch = Boolean(
      currentPayload?.streamId
      && nextPayload === currentPayload
      && currentPayload.streamId !== payload.streamId,
    )
    if (streamMismatch) return
    currentPayload = nextPayload
    // Only new data ends "Live refresh paused": the cache handing back the
    // same chart while offline is not a recovery (QUAL-2).
    if (nextPayload !== previousPayload) {
      currentOptions = { ...currentOptions, softStaleRefreshWarning: false }
    }
  }
  currentError = resolveOverlayErrorState(currentError, payload, error)
  // null only means the worker had no tier to hand (a failed request, or its
  // 60 s coverage cache lapsed), not that the channel left the pool. Keep the
  // last one; mountOverlay resets it when the channel changes (STATE-1/QUAL-2).
  // Every message brings a new tier object: keep the old one when nothing in
  // it changed, so an identical poll still takes the skip below.
  if (coverageTier && !samePayloadValue(coverageTier, currentCoverageTier)) {
    currentCoverageTier = coverageTier
  }
  // Identical poll after merge: skip React work (tabs shell never needed chart payloads).
  // A new minute still draws: the header's "Xh YYm · started" reads the clock as it renders.
  if (
    currentPayload === previousPayload
    && currentPayload === lastPanelPayloadRef
    && currentError === lastPanelError
    && currentCoverageTier === lastPanelCoverageTier
    && Math.floor(Date.now() / 60_000) === lastPanelMinute
  ) {
    return
  }
  notePanelDrawn()
  // A poll that only refreshes the chart already on screen renders as a
  // transition: React splits the work across frames instead of blocking one.
  if (previousPayload && currentPayload && !currentError) {
    startTransition(() => renderOverlay(currentPayload, currentError))
    return
  }
  renderOverlay(currentPayload, currentError)
}

export function updateOverlayContext(context: TwitchPageContext): void {
  currentContext = context
  renderOverlay(currentPayload, currentError)
}

export function updateOverlayLogin(login: string): void {
  if (!login || login === currentLogin) return
  currentLogin = login
  renderOverlay(currentPayload, currentError)
}

export function updateOverlayVodState(input: {
  vodPulse?: ExtensionVodPulseResponse | null
  loading?: boolean
}): void {
  if (input.vodPulse !== undefined) {
    currentVodPulse = input.vodPulse
  }
  if (input.loading !== undefined) {
    currentVodPulseLoading = input.loading
  }
  renderOverlay(currentPayload, currentError)
}

export function unmountOverlay(): void {
  stopDockTimer()
  cancelChatFocusSchedule()
  displayPreferenceRequestId += 1
  overlayHostObserver?.disconnect()
  overlayHostObserver = null
  twitchThemeObserver?.disconnect()
  twitchThemeObserver = null
  if (overlayHostReconcileTimer != null) {
    clearTimeout(overlayHostReconcileTimer)
    overlayHostReconcileTimer = null
  }
  stopObserve?.()
  stopObserve = null
  sidebarLayout = null
  placementResolved = false
  chatClosedPulseDockEnabled = false
  resetSidebarFallback()
  clearPanelHideTimer()
  if (!yieldedToOtherInstall) { applyTwitchSidebarChromeHides(false); liftTwitchNotifications(false) }
  yieldedToOtherInstall = false
  tabsRoot?.unmount()
  panelRoot?.unmount()
  tabsRoot = null
  panelRoot = null
  tabsHostEl?.remove()
  panelHostEl?.remove()
  tabsHostEl = null
  panelHostEl = null
  tabsShadowRoot = null
  panelShadowRoot = null
  purgeExtraHosts(TAB_HOST_ID, null)
  purgeExtraHosts(PANEL_HOST_ID, null)
  lastTabsRenderKey = ''
  lastPanelPayloadRef = undefined
  lastPanelError = undefined
  lastPanelCoverageTier = undefined
  currentLogin = ''
  currentVodPulse = null
  currentVodPulseLoading = false
  currentOptions = {}
  currentPayload = null
  currentError = undefined
  currentCoverageTier = null
  currentSidebarTab = 'pulse'
  autoChat = false
  autoChatVisit = ''
  currentOverlayMode = 'expanded'
}

export function currentChannelLogin(): string {
  return currentLogin
}

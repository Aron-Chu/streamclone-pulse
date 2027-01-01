import { useUiLanguage } from './useUiLanguage.ts'
import { languageChanges } from '../content/overlayLanguage.ts'
import { t, uiLanguage } from './uiText.ts'
import { FeedbackButton } from './FeedbackButton.tsx'
import { memo, useEffect, useMemo, useRef, useState, useCallback, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { CSSProperties, ReactNode } from 'react'
import { PanelLeavesContext } from './panelLeaves.ts'
import {
  formatMomentOffset,
  LIVE_HEAT_MIN_COMPLETED_ROLLUPS,
  reactionAnalyticalOffset,
  reactionLeadInOffset,
  reactionMomentWindow,
  type LiveHeatPoint,
} from '@streampulse/pulse-core'
import { CollapsedPill } from './CollapsedPill.tsx'
import { AwayCardSlot } from './AwayCardSlot.tsx'
import type { LiveCardsProps } from '../shared/liveCardsContract.ts'
import { LiveCardsSlot, MiniDockSlot, PlayerCatchUpSlot } from './LiveCardsSlot.tsx'
import { useNewMoments } from './newMoments.ts'
import { useAwayNote } from './awayNote.ts'
import { LiveStatsBand } from './LiveStatsBand.tsx'
import { MostReactedSection } from './MostReactedSection.tsx'
import { CoverageCard } from './CoverageCard.tsx'
import { loadSettingsWindow } from './settingsWindowLoader.ts'
import { usePulsePortalRoot } from './pulsePortalContext.ts'
import type { SettingsAsk, SettingsWindowView } from '../shared/settingsWindowContract.ts'
import { loadMyMoments } from './myMomentsLoader.ts'
import { WINDOW_FRAME_SUPPORTER_DOCUMENT, windowFrameAvailable } from '../windowFrame/frameProtocol.ts'
import type { MyMomentsPanelView } from '../shared/myMomentsContract.ts'
import { useSupporterAppearanceDetails } from './useSupporterAppearance.ts'
import { StreamPulseTitleBlock, streamPulseHeaderChrome, streamPulseHeaderChromeSidebar } from './StreamPulseTitleBlock.tsx'
import { PulseBannerBackdrop, afterglowSignal, channelBanner, usePulseBanner } from './PulseBanner.tsx'
import { useReleaseNews } from './useReleaseNews.tsx'
import { usePanelWallpaper } from './PulseWallpaper.tsx'
import type { PanelTryOn } from '../shared/panelTryOn.ts'
import { usePanelFrost } from './panelFrost.ts'
import { useIslandsRise, useWallpaperDepth } from './motion/panelMotion.ts'
import { revealCardBelow, useKeepPressedInPlace } from './keepPressedInPlace.ts'
import { PulseActionBar, pulseHubHref } from './PulseActionBar.tsx'
import { usePanelArrange } from './usePanelArrange.tsx'
import { FOLLOWS_ISLAND, PanelIslands } from './PanelIslands.tsx'
import { useUsualViewers } from './usualViewers.ts'
import { EXITING, EXIT_MS, useExitPresence } from './useExitPresence.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'
import { recapStreamDurationSeconds, rollupToRecapHeatPoint } from './recapChartPeaks.ts'
import { buildRecapEmoteCatalog } from './recapEmotes.ts'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { PanelErrorBoundary, ReloadButton, reloadPage, StateCard } from './PanelErrorBoundary.tsx'
import { ButtonIcon } from './ButtonIcon.tsx'
import { STATUS_URL } from '../shared/siteUrls.ts'
import { TOP_MOMENTS_TITLE } from './mostReacted.ts'
import type { ExtensionClip, ExtensionCoverageTierResponse, ExtensionPeak, ExtensionRollup, PulseBackfillJob, PulsePayload, PulseUpdateMessage } from '../shared/messages.ts'
import { buildHubAnalyticsUrl, defaultWebAnalyticsBaseUrlForApi, openStreamAnalytics, resolveStreamAnalyticsHref } from '../shared/analyticsLinks.ts'
import {
  DEFAULT_BACKEND_URL,
  FIRST_RUN_LINE_DISMISSED_KEY,
  getAutoUpdateEnabled,
  getBackendUrl,
  getFirstRunLineDismissed,
  getVodJumpChartPinEnabled,
  getOverlayDisplayPreferences,
  getSidebarTab,
  isHostedBackendUrl,
  isLocalStackBackendUrl,
  setFirstRunLineDismissed,
  setOverlayMode,
  setSidebarTab,
  type OverlayMode,
  type OverlayPlacement,
  type SidebarTab,
  type PulseCacheWindow,
  type PulseBannerPreference,
} from '../shared/storage.ts'
import { buildTwitchVodUrl } from '../shared/pastVods.ts'
import { readVodAnalyticsBridge, rememberVodAnalyticsBridge } from '../shared/vodAnalyticsBridge.ts'
import { rememberMomentArrival, takeMomentArrival, type MomentArrival } from '../shared/momentArrival.ts'
import { keptVodOriginDelta } from '../shared/vodOriginAlignment.ts'
import { jumpHistoryReference, keptMomentSecond } from './keptMoment.ts'
import {
  pulseSurfaceStatusLabel,
  resolvePulsePanelSections,
  resolvePulsePanelSurfaceState,
  type PulsePanelSurfaceState,
} from './pulsePanelLayout.ts'
import { theme } from './theme.ts'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { buildChange, EXTENSION_RECONNECT_MESSAGE } from '../shared/backgroundResponse.ts'
import { NOT_CHARTED_TITLE } from '../shared/notCharted.ts'
import {
  activationFromOverlay,
  createBackfillOperationController,
  delay,
  isAbortError,
  type BackfillOperationToken,
} from './backfillOperation.ts'
import {
  hasStableFullHistoryActivation,
  hasValidatedFullHistory,
  sameFullHistoryActivation,
  type FullHistoryRequestResult,
} from '../shared/fullHistoryAuth.ts'
import {
  isTwitchChattersOpen,
  readTwitchCollapseLabel,
  clickTwitchCollapseChat,
  toggleTwitchChatters,
} from '../content/twitchChatControls.ts'
import { getPrimaryVideo, seekPlaybackOffset, seekPlaybackOffsetVerified, streamOffsetSecondsForLiveSeek, type TwitchPageContext } from '../content/twitch.ts'
import { observeMomentPlayback } from '../content/momentPlayback.ts'
import { keptGameAt } from './momentPicture.ts'
import { discoverLiveVodIdFromDom } from '../content/twitchVodDiscovery.ts'
import { SIDEBAR_COMPACT_WIDTH } from '../content/resolveOverlayHostVisibility.ts'
import { effectivePulseIsLive, pulsePayloadForDisplay } from './effectivePulseLive.ts'
import { isPulseRosterEligible } from './pulseEligibility.ts'
import { PulseLiveUnavailablePanel } from './PulseLiveUnavailablePanel.tsx'
import { PulseNotChartedPanel } from './PulseNotChartedPanel.tsx'
import { PulseSidebarSkeleton } from './PulseSidebarSkeleton.tsx'
import { coverageTierStatusLabel, resolvePulseLiveAccess } from './resolvePulseLiveAccess.ts'
import { PULSE_STREAM_START_TOLERANCE_SEC } from './coverageStartHint.ts'
import { StartingCard } from './StartingCard.tsx'
import {
  evaluateBackfillRefresh,
  isPulseBackfillTerminal,
  resolvePulseCoverage,
  shouldShowMissedMomentsBanner,
  shouldShowStreamStartAction,
  canShowVodBackfillCTA,
  formatSpan,
} from './missedMoments.ts'
import { initPulseDebug, pulseDebug } from '../shared/pulseDebug.ts'
import { resolveMostReactedHeat, sortLiveHeatPoints } from './mostReacted.ts'
import { MomentBookmarkToast, MomentBookmarksProvider, endedStreamVodId } from './momentBookmarks.tsx'
import { useArchiveVodId, useLiveVodId, useMomentCapture } from './momentPicture.ts'
import { LazyPastVods, LazyStreamRecap } from './lazyRecap.tsx'
import { useChatSpike, useSpikeNote, useSpikeTally } from './useChatSpeed.ts'
import { TopSlotHost } from './topSlot/TopSlotHost.tsx'
import type { TopSlotProps } from '../shared/topSlotContract.ts'
import { seedChatSpeed } from '../content/chatSpeed.ts'
import type { SpikeEmotePick } from '../shared/storage.ts'
import { recapTopPoint } from './recapChartPeaks.ts'
import { resolveRecapUiState } from './recapUiState.ts'
import { formatPulseApiError } from './pulseApiErrors.ts'
import { resolveJumpMomentAction, type JumpNote } from './jumpMomentAction.ts'
import { liveOriginDelta } from './liveCards/catchUp.ts'
import { keepPolledMinutes, type ChartTimelineWindow } from './chatActivityEmotes.ts'
import type { ExtensionVodPulseResponse } from '../types/vodPulseTypes.ts'
import { resolveVodPulseState, MAX_VOD_SECONDS } from '../vod/normalizeVodPulseFetch.ts'
import { vodFullHistoryUpdate } from '../vod/vodPulseToChannelPayload.ts'
import { PulseSidebarTabs } from './PulseSidebarTabs.tsx'
import { safeImageUrl, safeTwitchNavigationUrl } from '../shared/safeUrl.ts'
import { clockTime } from './clockTime.ts'
import { layFullHistoryUnderPoll } from '../background/pulsePayloadMerge.ts'
import type { LivePollController } from '../content/livePoll.ts'

/** An arrival locks the nearest minute within this, as saves and pins match. */
const ARRIVAL_MATCH_SECONDS = 90
/** Scrubbing further than this from the arrival's moment unlocks it. */
const ARRIVAL_UNLOCK_SECONDS = 180
/** How long an arrival's reveal waits for its chip, while the recap script loads. */
const ARRIVAL_REVEAL_WAIT_MS = 10_000
/** The arrival chip's words before the second it landed on. */
const ARRIVAL_LABEL: Record<MomentArrival['source'], string> = {
  library: 'From My Moments · ',
  popup: 'From My Moments · ',
  panel: 'From Pulse · ',
  link: 'Opened at ',
}

function coverageErrorMessage(raw: string | null | undefined, fallback: string): string {
  return formatPulseApiError(raw) ?? fallback
}

/** 'auto': Chat for this channel visit only, never saved as the reader's tab. */
export type SidebarTabChangeSource = 'user' | 'sync' | 'auto'

interface OverlayProps {
  login: string
  context: TwitchPageContext
  payload: PulsePayload | null
  error?: string
  pendingTrackPrompt?: boolean
  onTrackStarted?: () => void
  sessionOpenedAtMs?: number | null
  /** The toolbar popup asked for the Settings window: its gear, My Moments or Supporter (mount.tsx; board supporter-door ★1C). */
  settingsAsk?: SettingsAsk
  coverageTier?: ExtensionCoverageTierResponse | null
  effectivePlacement?: OverlayPlacement
  sidebarSnapped?: boolean
  sidebarPart?: 'tabs' | 'body' | 'full'
  panelHostWidth?: number
  pageIsLive?: boolean
  /** When sidebar snap splits tabs + body hosts, mount owns tab/mode truth. */
  sidebarTab?: SidebarTab
  overlayMode?: OverlayMode
  onSidebarTabChange?: (tab: SidebarTab, source?: SidebarTabChangeSource) => void
  onOverlayModeChange?: (mode: OverlayMode) => void
  onPulseRefresh?: () => Promise<void>
  onPulsePayloadUpdate?: (message: PulseUpdateMessage) => void
  onLivePollWindowChange?: (window: PulseCacheWindow) => void
  livePollStore?: Pick<LivePollController, 'getSnapshot' | 'subscribe'>
  /** The Chat tab shows the While you were away note: the mount docks the body host above the chat box. */
  /** height: the note's own, once its list opens (away card ★E1); left out, the last one stays. */
  onChatNoteChange?: (shown: boolean, closedByReader?: boolean, height?: number) => void
  vodPulse?: ExtensionVodPulseResponse | null
  vodPulseLoading?: boolean
  /** Cached chart still shown; refresh failed softly. */
  softStaleRefreshWarning?: boolean
}

type NoticeKind = 'ok' | 'warn' | 'info'

/** Old responses must not repaint the Clip Spike card after navigation/unmount. */
export function shouldApplyTopClipResponse(requestId: number, currentRequestId: number): boolean {
  return requestId === currentRequestId
}

export function Overlay(props: OverlayProps) {
  useUiLanguage(languageChanges)
  if (props.sidebarPart === 'tabs') {
    return <OverlayTabsShell {...props} />
  }
  return <OverlayMain {...props} />
}

/** Lightweight CHAT/PULSE header — must not own data-fetch/recap/chart effects. */
function OverlayTabsShell({
  effectivePlacement,
  sidebarTab: sidebarTabProp,
  overlayMode: overlayModeProp,
  onSidebarTabChange,
  onOverlayModeChange,
}: OverlayProps) {
  const [placement, setPlacementState] = useState<OverlayPlacement>('right')
  const [sidebarTab, setSidebarTabState] = useState<SidebarTab>('pulse')
  const [mode, setModeState] = useState<OverlayMode>('expanded')
  const controlledSidebarTab = sidebarTabProp != null

  useEffect(() => {
    let mounted = true
    let displayRequestId = 0
    let tabRequestId = 0
    const refreshDisplay = () => {
      const requestId = ++displayRequestId
      void getOverlayDisplayPreferences().then(display => {
        if (!mounted || requestId !== displayRequestId) return
        setModeState(display.mode)
        setPlacementState(display.placement)
        onOverlayModeChange?.(display.mode)
      })
    }
    const refreshTab = () => {
      if (controlledSidebarTab) return
      const requestId = ++tabRequestId
      void getSidebarTab().then(tab => {
        if (!mounted || requestId !== tabRequestId) return
        setSidebarTabState(tab)
        onSidebarTabChange?.(tab, 'sync')
      })
    }
    void (async () => {
      const displayId = ++displayRequestId
      const tabId = ++tabRequestId
      const [display, storedSidebarTab] = await Promise.all([
        getOverlayDisplayPreferences(),
        controlledSidebarTab ? Promise.resolve<SidebarTab | null>(null) : getSidebarTab(),
      ])
      if (!mounted) return
      if (displayId === displayRequestId) {
        setModeState(display.mode)
        setPlacementState(display.placement)
      }
      if (!controlledSidebarTab && storedSidebarTab != null && tabId === tabRequestId) {
        setSidebarTabState(storedSidebarTab)
        onSidebarTabChange?.(storedSidebarTab, 'sync')
      }
    })()
    const storageHandler = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'sync') return
      if (changes.overlayMode || changes.overlayPlacement) {
        refreshDisplay()
      }
      if (changes.sidebarTab && !controlledSidebarTab) {
        refreshTab()
      }
    }
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener(storageHandler)
    }
    return () => {
      mounted = false
      if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        chrome.storage.onChanged.removeListener(storageHandler)
      }
    }
  // In snapped mode mount.tsx owns tab state. Keeping a second async storage
  // reader here lets a late read win over a direct CHAT/PULSE click.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledSidebarTab])

  const resolvedPlacement = effectivePlacement ?? placement
  const resolvedMode = overlayModeProp ?? mode
  const resolvedSidebarTab = sidebarTabProp ?? sidebarTab

  async function persistSidebarTab(next: SidebarTab): Promise<void> {
    if (next === 'pulse' && resolvedMode === 'collapsed') {
      setModeState('expanded')
      await setOverlayMode('expanded').catch(() => {})
      onOverlayModeChange?.('expanded')
    }
    const changed = next !== resolvedSidebarTab
    setSidebarTabState(next)
    // The content mount must hide/show the panel synchronously on a direct
    // click. Waiting for sync storage here leaves the old Pulse host intercepting
    // Twitch chat during the transition window.
    onSidebarTabChange?.(next, 'user')
    // A click on the tab already shown is no new choice, so an automatic Chat
    // (a channel with nothing to chart) is never saved through it.
    if (changed) await setSidebarTab(next).catch(() => {})
  }

  if (resolvedPlacement === 'hidden') {
    return null
  }

  const tabsShellClass = ['pulse-shell', `placement-${resolvedPlacement}`, 'pulse-sidebar-header-tabs'].join(' ')
  return (
    <section
      lang={uiLanguage()} className={tabsShellClass}
      style={styles.headerTabsShell}
      aria-label="Chat or Pulse"
    >
      <SidebarHeaderBar active={resolvedSidebarTab} onChange={tab => void persistSidebarTab(tab)} />
    </section>
  )
}

function OverlayMain({
  login,
  context,
  payload,
  error: reportedError,
  pendingTrackPrompt = false,
  onTrackStarted,
  sessionOpenedAtMs = null,
  settingsAsk,
  coverageTier = null,
  effectivePlacement,
  sidebarSnapped = false,
  sidebarPart = 'full',
  panelHostWidth,
  pageIsLive = false,
  sidebarTab: sidebarTabProp,
  overlayMode: overlayModeProp,
  onSidebarTabChange,
  onOverlayModeChange,
  onPulseRefresh,
  onPulsePayloadUpdate,
  onLivePollWindowChange,
  vodPulse = null,
  vodPulseLoading = false,
  softStaleRefreshWarning = false,
  livePollStore,
  onChatNoteChange,
}: OverlayProps) {
  // A worker or network that never answers must not leave "Loading Pulse" up
  // forever: offer Try now after 10 s, and treat 30 s of silence as an outage.
  // Try now starts both clocks again (the epoch is part of the key).
  const [stallEpoch, setStallEpoch] = useState(0)
  const loadKey = `${login}:${context.vodId ?? ''}:${sessionOpenedAtMs ?? ''}:${stallEpoch}`
  const awaitingData = !reportedError && !payload && !vodPulse
  const [loadStall, setLoadStall] = useState<[string, number]>(['', 0])
  useEffect(() => {
    if (!awaitingData) return
    const soft = setTimeout(() => setLoadStall([loadKey, 1]), 10_000)
    // A replay stops waiting after 20 s and says why (VodPulseStatusCard).
    const hard = setTimeout(() => setLoadStall([loadKey, 2]), context.kind === 'vod' ? 20_000 : 30_000)
    return () => {
      clearTimeout(soft)
      clearTimeout(hard)
    }
  }, [awaitingData, loadKey, context.kind])
  const loadStallStage = awaitingData && loadStall[0] === loadKey ? loadStall[1] : 0
  const error = reportedError || (loadStallStage > 1 ? 'request_failed' : undefined)
  // When the chart on screen last came back clean, for the paused strip's "showing <time>".
  const [shownAt, setShownAt] = useState(0)
  useEffect(() => {
    if (payload && !reportedError) setShownAt(Date.now())
  }, [payload, reportedError])
  const [mode, setModeState] = useState<OverlayMode>('expanded')
  const [placement, setPlacementState] = useState<OverlayPlacement>('right')
  const banner = usePulseBanner()
  const keepPressedInPlace = useKeepPressedInPlace()
  const [sidebarTab, setSidebarTabState] = useState<SidebarTab>('pulse')
  const controlledSidebarTab = sidebarTabProp != null
  const [backendUrl, setBackendUrlState] = useState(DEFAULT_BACKEND_URL)
  const shellRef = useRef<HTMLElement | null>(null)
  // The panel as state too, so the islands' frost can start once it exists.
  const [shellEl, setShellEl] = useState<HTMLElement | null>(null)
  const setShell = useCallback((element: HTMLElement | null) => {
    shellRef.current = element
    setShellEl(element)
  }, [])
  // Twitch light mode has no wallpaper: it is not loaded, drawn or frosted there, and there is no open sky.
  const twitchLight = useHostTwitchLight(shellEl)
  // A look being tried in this tab's Settings window, worn until it closes (panelTryOn.ts).
  const [tried, setTried] = useState<PanelTryOn | null>(null)
  const wallpaper = usePanelWallpaper(login, payload, backendUrl, twitchLight, context.kind === 'channel', tried)
  const [notice, setNotice] = useState<{ kind: NoticeKind; text: string } | null>(null)
  const [trackBusy, setTrackBusy] = useState(false)
  // Only Try now's own request: Track and the other refresh buttons never show "Trying…" here.
  const [retryBusy, setRetryBusy] = useState(false)
  // Still loading after 10 s, or a Try now out: the slow row stands in for "Loading Pulse".
  const slow = Boolean(loadStallStage) || retryBusy
  const [awaitingTrack, setAwaitingTrack] = useState(pendingTrackPrompt)
  const [autoUpdate, setAutoUpdate] = useState(true)
  const [streamClips, setStreamClips] = useState<ExtensionClip[]>([])
  const [streamClipsState, setStreamClipsState] = useState<'loading' | 'ready' | 'error'>('loading')
  const topClipRequestRef = useRef(0)
  const [fullTimeline, setFullTimeline] = useState(false)
  const [fullHistoryPayload, setFullHistoryPayload] = useState<PulsePayload | null>(null)
  const [missedBusy, setMissedBusy] = useState(false)
  const [missedRefreshed, setMissedRefreshed] = useState(false)
  const [missedJob, setMissedJob] = useState<PulseBackfillJob | null>(null)
  const [coverageLastCheck, setCoverageLastCheck] = useState<number | null>(null)
  const [coverageCheckError, setCoverageCheckError] = useState<string | null>(null)
  // The Settings window opens from the bar's gear (board settings-window, ★B); it ships in content/settings-window.js (src/ui/settingsWindowLoader.ts).
  const [menuOpen, setMenuOpen] = useState(false)
  const closeSettings = useCallback(() => setMenuOpen(false), [])
  const portalRoot = usePulsePortalRoot()
  usePanelFrost(shellEl, wallpaper.canvas, wallpaper.painted, wallpaper.frost, wallpaper.scrim)
  const wallpaperSky = wallpaper.shown && !twitchLight
  // Checked by shape (F6): a page element with this id can show through window's named access.
  const [SettingsView, setSettingsView] = useState<SettingsWindowView | null>(() => typeof globalThis.__pulseSettingsWindow === 'function' ? globalThis.__pulseSettingsWindow : null)
  const settingsRequest = useRef(0)
  // ★ P2: the bar's bookmark opens this channel's saves over the panel; it ships in content/my-moments.js (src/ui/myMomentsLoader.ts).
  const [momentsOpen, setMomentsOpen] = useState(false)
  // The Settings window has My Moments as a tab (Chrome and Edge builds); it opens there on every channel from the panel's All channels.
  const [momentsFramed] = useState(windowFrameAvailable)
  const [settingsAllMoments, setSettingsAllMoments] = useState(false)
  // Supporter's door (board supporter-door ★1A ★1C): the header's chip and the toolbar popup's row open
  // the Settings window at Supporter, framed; a build that can't frame it opens the StreamPulse page there.
  const [supporterFramed] = useState(() => windowFrameAvailable(WINDOW_FRAME_SUPPORTER_DOCUMENT))
  const [settingsSupporter, setSettingsSupporter] = useState(false)
  // A Supporter's tab reads Your look; the header reports it from the check it already runs.
  const [member, setMember] = useState(false)
  const closeMoments = useCallback(() => setMomentsOpen(false), [])
  const [MyMoments, setMyMoments] = useState<MyMomentsPanelView | null>(() => typeof globalThis.__pulseMyMoments === 'function' ? globalThis.__pulseMyMoments : null)
  const momentsRequest = useRef(0)
  const [chartPinOffset, setChartPinOffset] = useState<number | null>(null)
  const [vodJumpChartPinEnabled, setVodJumpChartPinEnabled] = useState(true)
  // Hidden until storage says the reader hasn't dismissed it.
  const [firstRunLine, setFirstRunLine] = useState(false)
  // Dismissed, it fades out (EXIT_MS) instead of vanishing on the click.
  const [firstRunShown, firstRunLeaving] = useExitPresence(firstRunLine)
  const [mostReactedPinOffset, setMostReactedPinOffset] = useState<number | null>(null)
  const [mostReactedPreviewOffset, setMostReactedPreviewOffset] = useState<number | null>(null)
  const [chartMinuteSelection, setChartMinuteSelection] = useState<ExtensionRollup | null>(null)
  const jumpBusyRef = useRef(false)
  const [alwaysTrackedLogins, setAlwaysTrackedLogins] = useState<string[]>([])
  // Route/session identity is deliberately separate from payload.vodId. A
  // channel payload can gain its linked VOD asynchronously without becoming a
  // new UI surface, while a real channel/VOD/stream transition must clear all
  // chart and notice state.
  const activationIdentity = [
    login,
    payload?.streamId ?? '',
    context.kind,
    context.vodId ?? '',
    payload?.startedAt ?? '',
  ].join(':')
  const surfaceIdentity = [
    activationIdentity,
    effectivePulseIsLive(payload, pageIsLive, context) ? 'live' : 'recap',
    payload?.mode ?? '',
  ].join(':')
  /** Activation + generation + abort — obsolete backfill/Full ops must not mutate UI. */
  const jumpSurfaceRef = useRef(surfaceIdentity)
  jumpSurfaceRef.current = surfaceIdentity
  const backfillOpsRef = useRef(createBackfillOperationController())
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      backfillOpsRef.current.invalidate()
    }
  }, [])

  useEffect(() => {
    // The chart's effects run before this one, so when a VOD's first payload
    // arrives its Full request has already begun for the new stream. Only end
    // operations that belong to another stream (VOD-5).
    const op = backfillOpsRef.current.current()
    if (!op || !sameFullHistoryActivation(op.activation, currentActivation())) {
      backfillOpsRef.current.invalidate()
    }
    setMissedBusy(false)
    setMissedJob(null)
    setFullTimeline(false)
    setFullHistoryPayload(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset per identity; currentActivation reads this render
  }, [login, payload?.streamId, context.vodId])

  useEffect(() => {
    setNotice(null)
  }, [surfaceIdentity])

  // Recurring live poll always stays on window=recent. Explicit full-timeline
  // actions (requestFullTimeline) are one-shot fetches; do not flip the poll window.
  useEffect(() => {
    onLivePollWindowChange?.('recent')
  }, [onLivePollWindowChange])

  function currentActivation() {
    return activationFromOverlay({
      login,
      streamId: payload?.streamId,
      vodId: payload?.vodId ?? context.vodId,
      startedAt: payload?.startedAt,
    })
  }

  // The first recent poll can replace an activation payload that arrived with
  // fullRollups. Keep that validated source in the activation cache too; a
  // user should not lose Full stream merely because the background poll has
  // the intentionally smaller recent shape. Explicit Full requests still
  // replace this cache with their newer validated response below.
  useEffect(() => {
    if (!payload) return
    const activation = currentActivation()
    if (!hasValidatedFullHistory(payload, activation)) return
    setFullHistoryPayload(current => {
      if (current && hasValidatedFullHistory(current, activation)) return current
      return payload
    })
    setFullTimeline(true)
    // Activation identity is the cache boundary; currentActivation is derived
    // from the same values and intentionally not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activationIdentity, payload])

  // Without this, a panel open for more than an hour loses the minutes between
  // the Full history it loaded and the hour each poll carries.
  useEffect(() => {
    if (payload) setFullHistoryPayload(current => current && keepPolledMinutes(current, payload))
  }, [payload])

  function tokenIsLive(token: BackfillOperationToken | null | undefined): boolean {
    return Boolean(
      mountedRef.current
      && token?.isCurrent()
      && sameFullHistoryActivation(token.activation, currentActivation()),
    )
  }

  function applyPulseResponse(
    response: PulseUpdateMessage | { type?: string; payload?: PulsePayload | null },
    token?: BackfillOperationToken | null,
  ): PulsePayload | null {
    if (token && !tokenIsLive(token)) return null
    if (response.type !== 'PULSE_UPDATE') return null
    const message = response as PulseUpdateMessage
    if (message.payload) {
      onPulsePayloadUpdate?.(message)
      return message.payload
    }
    return null
  }

  /**
   * Transport only — does not mutate busy/Full/payload. `latest` asks for the
   * channel's current stream; `fresh` skips the worker's cache (a viewer's Retry).
   */
  async function fetchPulseTransport(full = false, latest = false, fresh = false): Promise<{
    response: unknown
    payload: PulsePayload | null
  }> {
    if (context.kind === 'vod' && context.vodId) {
      if (full) return fetchVodFullTransport(context.vodId)
      await onPulseRefresh?.()
      return { response: null, payload }
    }
    const response = await sendBackgroundMessage({
      type: 'GET_PULSE',
      login,
      watch: false,
      window: full ? 'full' : 'recent',
      streamId: latest ? undefined : payload?.streamId,
      ...(fresh ? { fresh: true } : {}),
    })
    const next =
      response && typeof response === 'object' && 'type' in response && response.type === 'PULSE_UPDATE'
        ? (response as PulseUpdateMessage).payload
        : null
    return { response, payload: next }
  }

  /**
   * A VOD's Full request asks for the VOD's own full window and hands it back
   * shaped like the channel's Full answer. The VOD refresh only polls the
   * recent window, so a growing VOD's Full chart started late (VOD-5).
   */
  async function fetchVodFullTransport(vodId: string): Promise<{
    response: PulseUpdateMessage | null
    payload: PulsePayload | null
  }> {
    const response = await sendBackgroundMessage({
      type: 'GET_PULSE_VOD',
      vodId,
      streamId: payload?.streamId ?? undefined,
      window: 'full',
      login,
    })
    const update = vodFullHistoryUpdate(response, login)
    return { response: update, payload: update?.payload ?? null }
  }

  function handleChartWindowChange(window: ChartTimelineWindow): void {
    if (window !== 'full') {
      setFullTimeline(false)
    }
  }

  const handleMostReactedPin = useCallback((offsetSeconds: number | null) => {
    setMostReactedPreviewOffset(null)
    setMostReactedPinOffset(offsetSeconds)
    setChartPinOffset(offsetSeconds)
    setChartMinuteSelection(null)
  }, [])

  const handleChartPin = useCallback((offsetSeconds: number | null) => {
    setMostReactedPreviewOffset(null)
    setChartPinOffset(offsetSeconds)
    // A chart click is a raw minute selection, not a ranked-moment selection.
    // Clear any prior ranked pin so Most Reacted can render the minute inspector
    // even when the clicked bucket is near a backend-ranked moment.
    setMostReactedPinOffset(null)
    if (offsetSeconds == null) setChartMinuteSelection(null)
  }, [])

  const handleChartMinuteSelect = useCallback((rollup: ExtensionRollup | null) => {
    setMostReactedPreviewOffset(null)
    setChartMinuteSelection(rollup)
  }, [])

  // The same function on every render, so the memoised chart does not draw
  // again for a new one. It runs the latest jumpMoment.
  const jumpMomentRef = useRef(jumpMoment)
  jumpMomentRef.current = jumpMoment
  // A chart minute: Jump reads only its second and its name (History's title).
  const jumpToOffset = useCallback((offsetSeconds: number): Promise<JumpNote | null> => (
    jumpMomentRef.current({ offsetSeconds, reasonLabel: 'Chart minute' } as LiveHeatPoint)
  ), [])
  const handleMomentSelect = useCallback((peak: ExtensionPeak) => {
    handleMostReactedPin(reactionAnalyticalOffset(peak))
  }, [handleMostReactedPin])

  const [clipPoint, setClipPoint] = useState<LiveHeatPoint | null>(null)
  useEffect(() => { setClipPoint(null) }, [payload?.streamId, context.vodId])
  const clipSelectionRef = useRef(0)
  async function selectClip(clip: ExtensionClip) {
    const request = ++clipSelectionRef.current
    const surface = surfaceIdentity
    const isCurrent = () => mountedRef.current && jumpSurfaceRef.current === surface && clipSelectionRef.current === request
    const offset = clip.vodOffsetSeconds
    if (typeof offset !== 'number' || !Number.isFinite(offset) || offset < 0 || !clip.videoId || !chartSourcePayload) {
      setNotice({ kind: 'warn', text: 'Clip timestamp unavailable.' })
      return
    }
    let source = chartSourcePayload
    let vodId = source.vodId ?? context.vodId
    try {
      if (!vodId && source.streamId) {
        const history = await sendBackgroundMessage({ type: 'LIST_PAST_VODS', login, liveStreamId: source.streamId, isLive: source.isLive })
        if (!isCurrent()) return
        if ('type' in history && history.type === 'PAST_VODS') {
          vodId = history.items.find(item => item.streamId === source.streamId && item.videoId)?.videoId ?? null
        }
      }
      if (!vodId || clip.videoId !== vodId) {
        setNotice({ kind: 'warn', text: 'This clip could not be matched to this stream.' })
        return
      }
      // Twitch gives the clip's place in the VOD; the chart counts from go-live, so a kept origin delta goes back on (vodOriginAlignment.ts).
      const locked = await lockMinuteAt(offset + (keptVodOriginDelta(source.vodOriginDeltaSeconds) ?? 0), source, isCurrent)
      if (locked === null) return
      setNotice(locked ? null : { kind: 'warn', text: 'No chart data is available for this clip minute.' })
    } catch {
      if (isCurrent()) setNotice({ kind: 'warn', text: 'Could not load this clip moment. Try again.' })
    }
  }

  /**
   * Locks the chart minute holding a stream second, with its card open, as a
   * picked clip does. An arrival also takes the nearest minute within 90 s
   * when none holds it. True once locked, false with no chart data there, and
   * null when the panel moved on meanwhile.
   */
  async function lockMinuteAt(offset: number, from: PulsePayload, isCurrent: () => boolean, nearest = false): Promise<boolean | null> {
    let source = from
    // Buckets start where the stream's wall-clock minutes fall, often
    // mid-minute, and the chart files each under its floored minute. Match on
    // that grid so the card and readout show the minute the second is in.
    const minute = (seconds: number) => Math.floor(seconds / 60) * 60
    const findBucket = (data: PulsePayload) => {
      const rows = (data.fullRollups?.length ? data.fullRollups : data.rollups ?? []).filter(row => !row.missing)
      const inside = rows.find(row => minute(row.offsetSeconds) === minute(offset))
      if (inside || !nearest) return inside
      const gap = (row: ExtensionRollup) => {
        const start = minute(row.offsetSeconds)
        return offset < start ? start - offset : offset - start - 59
      }
      return rows.filter(row => gap(row) <= ARRIVAL_MATCH_SECONDS).sort((a, b) => gap(a) - gap(b))[0]
    }
    let bucket = findBucket(source)
    if (!bucket) {
      const result = await requestFullTimeline()
      if (!isCurrent()) return null
      if (result.ok) { source = result.payload; bucket = findBucket(source) }
    }
    if (!bucket) return false
    setClipPoint(rollupToRecapHeatPoint(bucket, source.startedAt, buildRecapEmoteCatalog(source)))
    handleChartPin(bucket.offsetSeconds)
    handleChartMinuteSelect(bucket)
    return true
  }

  useEffect(() => {
    let mounted = true
    void sendBackgroundMessage({ type: 'GET_ALWAYS_TRACKED', login }).then(response => {
      if (!mounted) return
      if ('channels' in response && Array.isArray(response.channels)) {
        setAlwaysTrackedLogins(response.channels)
      }
    })
    return () => {
      mounted = false
    }
  }, [login, payload?.streamId])

  useEffect(() => {
    void initPulseDebug()
  }, [])

  useEffect(() => {
    setAwaitingTrack(pendingTrackPrompt && !payload?.tracking)
  }, [pendingTrackPrompt, payload?.tracking])

  useEffect(() => {
    let mounted = true
    let displayRequestId = 0
    let tabRequestId = 0
    let backendRequestId = 0
    let autoUpdateRequestId = 0
    const refreshDisplay = () => {
      const requestId = ++displayRequestId
      void getOverlayDisplayPreferences().then(display => {
        if (!mounted || requestId !== displayRequestId) return
        setModeState(display.mode)
        setPlacementState(display.placement)
        onOverlayModeChange?.(display.mode)
      })
    }
    void (async () => {
      const displayId = ++displayRequestId
      const tabId = ++tabRequestId
      const backendId = ++backendRequestId
      const autoUpdateId = ++autoUpdateRequestId
      const [display, storedBackend, storedSidebarTab, storedAutoUpdate] = await Promise.all([
        getOverlayDisplayPreferences(),
        getBackendUrl(),
        controlledSidebarTab ? Promise.resolve<SidebarTab | null>(null) : getSidebarTab(),
        getAutoUpdateEnabled(),
      ])
      if (!mounted) return
      if (displayId === displayRequestId) {
        setModeState(display.mode)
        setPlacementState(display.placement)
      }
      void getVodJumpChartPinEnabled().then(value => {
        if (mounted) setVodJumpChartPinEnabled(value)
      })
      void getFirstRunLineDismissed().then(dismissed => {
        if (mounted) setFirstRunLine(!dismissed)
      })
      if (backendId === backendRequestId) setBackendUrlState(storedBackend)
      if (!controlledSidebarTab && storedSidebarTab != null && tabId === tabRequestId) {
        setSidebarTabState(storedSidebarTab)
        onSidebarTabChange?.(storedSidebarTab, 'sync')
      }
      if (autoUpdateId === autoUpdateRequestId) setAutoUpdate(storedAutoUpdate)
    })()
    const storageHandler = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'sync') return
      if (changes.overlayMode || changes.overlayPlacement) {
        refreshDisplay()
      }
      if (changes.sidebarTab && !controlledSidebarTab) {
        const requestId = ++tabRequestId
        void getSidebarTab().then(tab => {
          if (!mounted || requestId !== tabRequestId) return
          setSidebarTabState(tab)
          onSidebarTabChange?.(tab, 'sync')
        })
      }
      if (changes.backendUrl) {
        const requestId = ++backendRequestId
        void getBackendUrl().then(next => {
          if (mounted && requestId === backendRequestId) setBackendUrlState(next)
        })
      }
      if (changes.autoUpdateEnabled) {
        const requestId = ++autoUpdateRequestId
        void getAutoUpdateEnabled().then(next => {
          if (mounted && requestId === autoUpdateRequestId) setAutoUpdate(next)
        })
      }
      if (changes.vodJumpChartPinEnabled) {
        void getVodJumpChartPinEnabled().then(value => {
          if (mounted) setVodJumpChartPinEnabled(value)
        })
      }
      // Dismissed in another tab: gone here too.
      if (changes[FIRST_RUN_LINE_DISMISSED_KEY]?.newValue === true) setFirstRunLine(false)
    }
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener(storageHandler)
    }
    return () => {
      mounted = false
      if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        chrome.storage.onChanged.removeListener(storageHandler)
      }
    }
  // The snapped mount is the single source of truth for CHAT/PULSE. The
  // backend/auto-update readers still hydrate once, but sidebar storage is not
  // allowed to race a user click.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarTabProp != null])

  useEffect(() => {
    const requestId = ++topClipRequestRef.current
    setStreamClips([])
    setStreamClipsState('loading')
    if (!payload) return
    void loadTopClip(requestId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh only when the clip activation changes
  }, [surfaceIdentity, payload?.startedAt, payload?.endedAt, payload?.latestEndedAt, payload?.vodId, payload?.isLive])

  useEffect(() => {
    setFullTimeline(false)
    setMissedBusy(false)
    setMissedRefreshed(false)
    setMissedJob(null)
    setCoverageCheckError(null)
    setChartPinOffset(null)
    setMostReactedPinOffset(null)
    setMostReactedPreviewOffset(null)
    setChartMinuteSelection(null)
  }, [surfaceIdentity])

  // Chart data can arrive or change while the viewer is using Settings.
  // Only leaving the channel or replay should dismiss it and cancel a pending open.
  useEffect(() => {
    settingsRequest.current += 1
    setMenuOpen(false)
  }, [login, context.kind, context.vodId])

  useEffect(() => {
    function clearOnEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape') handleMostReactedPin(null)
    }

    document.addEventListener('keydown', clearOnEscape)
    return () => document.removeEventListener('keydown', clearOnEscape)
  }, [handleMostReactedPin])

  // L2: one pop-up at a time. A press on Twitch's page or in one of its dialogs
  // closes Pulse's hover card: a pointer press, or Enter/Space pressed on
  // something of Twitch's (a dialog opened from the keyboard). A press inside
  // Pulse's host does not count, and a notice that appears on its own, even one
  // that takes focus, changes nothing (no focusin). Listens only while it is
  // open. The Settings window needs none of this: it is modal, so Twitch's page
  // can't be pressed behind it, and a press on its dimmed backdrop closes it.
  const layered = mostReactedPreviewOffset != null
  useEffect(() => {
    const shell = shellRef.current
    const root = shell?.getRootNode()
    const host = root instanceof ShadowRoot ? root.host : shell
    if (!layered || !host) return
    function closeLayers(event: Event): void {
      if (event.composedPath().includes(host!)) return
      setMostReactedPreviewOffset(null)
    }
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Enter' || event.key === ' ') closeLayers(event)
    }
    document.addEventListener('pointerdown', closeLayers, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', closeLayers, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [layered])

  const chartSourcePayload = useMemo(() => {
    if (!payload || !fullHistoryPayload) return payload
    return layFullHistoryUnderPoll(payload, fullHistoryPayload)
  }, [fullHistoryPayload, payload])
  const displayPayload = chartSourcePayload ? pulsePayloadForDisplay(chartSourcePayload, pageIsLive, context) : null
  const uiIsLive = effectivePulseIsLive(payload, pageIsLive, context)
  const pulseSupported = isPulseRosterEligible(payload)
  const hostedBackend = isHostedBackendUrl(backendUrl)
  const localStackBackend = isLocalStackBackendUrl(backendUrl)
  const pulseLiveAccess = resolvePulseLiveAccess({
    payload,
    coverageTier,
    alwaysTrackedLogins,
    sessionOpenedAtMs,
    pageIsLive,
    hosted: hostedBackend,
  })
  const mostReactedHeat = displayPayload ? resolveMostReactedHeat(displayPayload) : null
  const warming = Boolean(uiIsLive && mostReactedHeat && !mostReactedHeat.visible)
  // An ended stream's payload names no VOD; its pictures and cover need it.
  const archiveVodId = useArchiveVodId(context.login, payload?.streamId, context.kind === 'channel' && !uiIsLive && !payload?.vodId)
  // A live stream's payload names no VOD either; exact frames read the one Twitch is recording.
  const liveVodId = useLiveVodId(context.login, payload?.streamId, context.kind === 'channel' && uiIsLive && !payload?.vodId)
  // Moment pictures: frames of this tab's player, kept around ranked moments.
  // A VOD's frames count only on the VOD the analytics belong to.
  useMomentCapture(
    {
      key: payload?.streamId,
      api: backendUrl,
      login: context.login,
      vodId: payload?.vodId ?? archiveVodId ?? liveVodId,
      live: context.kind === 'channel' && uiIsLive,
      startedAt: payload?.startedAt,
      vod: context.kind === 'vod' && Boolean(payload?.vodId) && context.vodId === payload?.vodId,
      vodOriginDeltaSeconds: payload?.vodOriginDeltaSeconds,
    },
    [
      ...(mostReactedHeat?.points ?? []).map(point => point.offsetSeconds),
      ...(payload?.recap?.topMoments ?? []).map(moment => moment.offsetSeconds),
      ...(payload?.peaks ?? []).map(peak => peak.offsetSeconds),
    ],
    getPrimaryVideo,
  )
  // The listed moments, so a bookmark near two shows on the nearer one.
  const bookmarkMomentsKey = [
    ...(mostReactedHeat?.points ?? []),
    ...(payload?.recap?.topMoments ?? []),
    ...(payload?.peaks ?? []),
  ].map(point => reactionAnalyticalOffset(point)).join(',')
  const bookmarkMomentOffsets = useMemo(
    () => (bookmarkMomentsKey ? [...new Set(bookmarkMomentsKey.split(',').map(Number))] : []),
    [bookmarkMomentsKey],
  )
  const panelSections = payload
    ? resolvePulsePanelSections(payload, {
        liveHeatVisible: Boolean(mostReactedHeat?.visible),
        warming,
        pageIsLive,
        pulseLiveAccess: pulseLiveAccess.state,
        error,
        pulseSupported,
      })
    : null
  // A VOD answered without chart data (missing / syncing replay) is a status,
  // not an outage: VodPulseStatusCard explains it, the header must not say
  // Loading or Unavailable.
  const vodStatusOnly = Boolean(vodPulse && !payload && !error)
  const panelSurfaceState = vodStatusOnly ? 'offline_empty' : resolvePulsePanelSurfaceState({
    payload,
    error,
    pageIsLive,
    pulseLiveAccess: pulseLiveAccess.state,
    pulseSupported,
  })
  // Nothing to chart on this channel (off the list, or live while StreamPulse
  // isn't reading its chat): the mount shows Chat, once per visit, unsaved.
  const nothingToChart = context.kind === 'channel' && (panelSurfaceState === 'unsupported'
    || (hostedBackend && panelSurfaceState === 'live_untracked' && !payload?.tracking))
  const autoChatVisitRef = useRef('')
  useEffect(() => {
    if (!nothingToChart || autoChatVisitRef.current === loadKey) return
    autoChatVisitRef.current = loadKey
    onSidebarTabChange?.('chat', 'auto')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per channel visit
  }, [nothingToChart, loadKey])
  const recapCoverageTier = coverageTier
  const recapUiState = payload
    ? resolveRecapUiState({
        isLive: uiIsLive,
        tracking: payload.tracking,
        streamId: payload.streamId,
        recap: payload.recap,
        pollError: error ?? null,
        payload,
        coverage: recapCoverageTier,
      })
    : null
  const coverageStart = pulseLiveAccess.coverageStartOffsetSeconds
  const resolvedPlacement = effectivePlacement ?? placement
  const savedMode = overlayModeProp ?? mode
  // Mini only applies when Pulse floats: Inside chat keeps the full panel, so the lit Pulse tab never shows only a strip.
  const resolvedMode = savedMode === 'mini' && resolvedPlacement === 'sidebar' ? 'expanded' : savedMode
  const resolvedSidebarTab = sidebarTabProp ?? sidebarTab
  const showSidebarTabs = sidebarSnapped && resolvedPlacement === 'sidebar' && sidebarPart !== 'body'
  const sidebarBodyOnly = sidebarPart === 'body'
  const isVodPage = context.kind === 'vod' && payload?.mode !== 'live_dvr'
  const hasRecapPanel = Boolean(
    payload
    && pulseSupported
    && panelSections?.showRecap
    && panelSurfaceState !== 'identity_mismatch',
  )
  const showHostedOfflineFallback = Boolean(
    !isVodPage
    && payload
    && panelSections?.showOffline
    && !hasRecapPanel,
  )
  const canRenderPayload = Boolean(payload && panelSurfaceState !== 'identity_mismatch')
  // T-A open sky: the nameplate's start time on a live stream charted in full. Its Latest spike row went with F1 (30 Nov notes board).
  const skyLive = !isVodPage && canRenderPayload && pulseSupported && pulseLiveAccess.state === 'full_live' && displayPayload != null && uiIsLive
  const sky = wallpaperSky ? 'open' : undefined
  // "2 new" on the pill and dock: live channels charted in full only; replays keep "Top moment".
  const liveMomentsListed = context.kind === 'channel' && uiIsLive && canRenderPayload && pulseSupported
    && pulseLiveAccess.state === 'full_live' && Boolean(panelSections?.showMostReacted)
  const newMoments = useNewMoments({
    login,
    streamId: payload?.streamId,
    points: mostReactedHeat?.points,
    currentOffsetSeconds: payload?.currentOffsetSeconds,
    active: liveMomentsListed,
    open: resolvedMode === 'expanded',
    autoUpdate,
    livePollStore,
  })
  // While you were away: the same live channels, on the sidebar's Chat tab only.
  const away = useAwayNote({
    active: liveMomentsListed && sidebarBodyOnly && resolvedSidebarTab === 'chat' && resolvedPlacement !== 'hidden',
    streamKey: `${login.toLowerCase()} ${payload?.streamId ?? ''}`,
    points: mostReactedHeat?.points,
    currentOffsetSeconds: payload?.currentOffsetSeconds,
  })
  const awayNoteShown = away.note != null
  // Set by ×, so the mount hands focus back to Twitch's chat box.
  const awayClosedByReader = useRef(false)
  useEffect(() => {
    if (!awayNoteShown) return
    onChatNoteChange?.(true)
    return () => {
      onChatNoteChange?.(false, awayClosedByReader.current)
      awayClosedByReader.current = false
    }
  }, [awayNoteShown, onChatNoteChange])
  // A replay of a stream that is still live shows the live chart: its minute card opens under it.
  const liveChartShown = canRenderPayload && pulseSupported && pulseLiveAccess.state === 'full_live' && Boolean(panelSections?.showLiveStatsBand)
  const hubInChart = liveChartShown && Boolean(displayPayload)

  // Board E: a Watch link that opened this VOD locks its moment's minute, with
  // its card open, and says where the viewer came from until they unlock it.
  const [pendingArrival, setPendingArrival] = useState<MomentArrival | null>(null)
  const [arrival, setArrival] = useState<{ source: MomentArrival['source']; at: number; vodSecond: number } | null>(null)
  const [arrivalNotice, setArrivalNotice] = useState<{ key: number; text: string } | null>(null)
  const arrivalWatchRef = useRef<(() => void) | null>(null)
  // The early watch starts before the chart loads, so it reads the latest payload when capture begins.
  const arrivalPayloadRef = useRef(payload)
  arrivalPayloadRef.current = payload
  useEffect(() => {
    setPendingArrival(null)
    setArrival(null)
    if (context.kind !== 'vod' || !context.vodId) return
    let active = true
    void takeMomentArrival(context.vodId).then(found => {
      if (!active || !found) return
      setPendingArrival(found)
      // Watch links know the VOD playback target before the chart responds.
      if (canWatchArrivalWithoutChart(found)) {
        watchArrival(found, found.offsetSeconds, found.vodSecond, keptVodOriginDelta(found.vodOriginDeltaSeconds))
      }
    })
    return () => {
      active = false
      arrivalWatchRef.current?.()
    }
  }, [context.kind, context.vodId])

  useEffect(() => {
    const found = pendingArrival
    const source = chartSourcePayload
    if (!found || !source || !canRenderPayload || !(isVodPage || liveChartShown)) return
    if (source.vodId && source.vodId !== found.vodId) return
    // Wait for the chart: the first payload can come without its minutes.
    if (!(source.fullRollups?.length || source.rollups?.length)) return
    setPendingArrival(null)
    const surface = surfaceIdentity
    const isCurrent = () => mountedRef.current && jumpSurfaceRef.current === surface
    const delta = Number.isFinite(source.vodOriginDeltaSeconds) ? source.vodOriginDeltaSeconds! : 0
    const at = found.clock === 'stream' ? found.offsetSeconds : found.offsetSeconds + delta
    void lockMinuteAt(at, source, isCurrent, true).then(locked => {
      if (!locked || !isCurrent()) return
      setArrival({ source: found.source, at, vodSecond: Math.max(0, at - delta) })
      // Only a Pulse link counts toward History; any other timestamped link
      // is just where the player started.
      if (found.source !== 'link' && !canWatchArrivalWithoutChart(found)) watchArrival(found, at, Math.max(0, at - delta), source.vodId === found.vodId ? keptVodOriginDelta(source.vodOriginDeltaSeconds) : undefined)
    }).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lockMinuteAt reads this render's state
  }, [pendingArrival, chartSourcePayload, canRenderPayload, isVodPage, liveChartShown, surfaceIdentity])

  function canWatchArrivalWithoutChart(found: MomentArrival): found is MomentArrival & { vodSecond: number } {
    return found.source !== 'link' && Boolean(found.login)
      && typeof found.vodSecond === 'number' && Number.isFinite(found.vodSecond) && found.vodSecond >= 0
  }

  /**
   * History counts an arrival once 10 s of it plays, as after a jump in this
   * tab. `vodOriginDeltaSeconds`: this VOD's, so the entry's link lands there too.
   */
  function watchArrival(found: MomentArrival, at: number, vodSecond: number, vodOriginDeltaSeconds?: number): void {
    arrivalWatchRef.current?.()
    const start = Math.max(0, vodSecond - 5)
    const end = start + 60
    const deadline = Date.now() + 30_000
    const arrivalPath = location.pathname
    // Twitch applies ?t= once its player loads; capture starts when it has.
    const timer = setInterval(() => {
      const video = getPrimaryVideo()
      if (!mountedRef.current || location.pathname !== arrivalPath || Date.now() > deadline) { clearInterval(timer); return }
      if (!video || !(video.currentSrc || video.srcObject) || video.currentTime < start - 10 || video.currentTime > end) return
      clearInterval(timer)
      const shown = arrivalPayloadRef.current
      const known = shown && (!shown.vodId || shown.vodId === found.vodId) ? shown : null
      void observeMomentPlayback(video, { id: 'moment', channel: found.login ?? known?.login ?? login, title: found.title ?? 'Moment',
        vodId: found.vodId, streamId: found.streamId ?? known?.streamId, offsetSeconds: at,
        ...(vodOriginDeltaSeconds === undefined ? {} : { vodOriginDeltaSeconds }), availability: 'unresolved' }, start, end, () => {
        if (mountedRef.current) setArrivalNotice({ key: Date.now(), text: `Added to History · ${formatMomentOffset(at)}` })
      }, keptGameAt(known?.games, at))
    }, 500)
    arrivalWatchRef.current = () => clearInterval(timer)
  }

  const unlockArrival = useCallback(() => {
    setArrival(null)
    setClipPoint(null)
    handleChartPin(null)
  }, [handleChartPin])

  // Scrubbing far from the moment unlocks it too. Seeks before the player
  // first reaches the moment are Twitch applying ?t=, not the viewer.
  useEffect(() => {
    if (!arrival) return
    const video = getPrimaryVideo()
    if (!video) return
    let reached = false
    const seeked = () => {
      const away = Math.abs(video.currentTime - arrival.vodSecond) > ARRIVAL_UNLOCK_SECONDS
      if (!away) reached = true
      else if (reached) unlockArrival()
    }
    seeked()
    video.addEventListener('seeked', seeked)
    return () => video.removeEventListener('seeked', seeked)
  }, [arrival, unlockArrival])

  // The chip and card open below the chart, often past the panel's fold:
  // scroll them into view once, on arrival only. The chip can move to the
  // card that opens once the recap matches its minute, so the reveal reads
  // the ref each time it looks.
  // The chip renders inside the recap, which can still be loading
  // (content/recap.js, LazyStreamRecap) when the minute locks, so the reveal
  // starts when the chip mounts (its callback ref), for up to
  // ARRIVAL_REVEAL_WAIT_MS after the arrival.
  const arrivalChipRef = useRef<HTMLDivElement | null>(null)
  const arrivalReveal = useRef<{ waiting: boolean; stop?: () => void }>({ waiting: false })
  const startArrivalReveal = useCallback(() => {
    const reveal = arrivalReveal.current
    reveal.waiting = false
    reveal.stop = revealCardBelow(() => arrivalChipRef.current)
  }, [])
  const setArrivalChip = useCallback((chip: HTMLDivElement | null) => {
    arrivalChipRef.current = chip
    if (chip && arrivalReveal.current.waiting) startArrivalReveal()
  }, [startArrivalReveal])
  useEffect(() => {
    if (!arrival) return
    const reveal = arrivalReveal.current
    // The chip may already be there (the ref is set before effects run).
    if (arrivalChipRef.current) startArrivalReveal()
    else reveal.waiting = true
    const timeout = window.setTimeout(() => { reveal.waiting = false }, ARRIVAL_REVEAL_WAIT_MS)
    return () => {
      window.clearTimeout(timeout)
      reveal.waiting = false
      reveal.stop?.()
      reveal.stop = undefined
    }
  }, [arrival, startArrivalReveal])
  const arrivalNote = arrival ? (
    <div ref={setArrivalChip} className="pulse-arrival" data-moment-arrival={arrival.source} data-chart-action="true">
      <span>{ARRIVAL_LABEL[arrival.source]}{formatMomentOffset(arrival.at)}</span>
      <button type="button" aria-label="Unlock this moment" title="Unlock" onClick={unlockArrival}>×</button>
    </div>
  ) : null
  // Spikes you were there for, counted on this computer during the stream.
  const spikeNote = useSpikeNote(uiIsLive ? undefined : login, payload?.streamId)
  const sidebarChatOnly = showSidebarTabs && resolvedSidebarTab === 'chat'
  // M4: the islands rise when the panel opens, the Pulse tab comes back, or another stream or replay loads. M5: the wallpaper's depth on scroll.
  useIslandsRise(shellEl, canRenderPayload && payload && mode === 'expanded' && !sidebarChatOnly ? `${payload.login} ${payload.streamId ?? ''} ${payload.vodId ?? ''}` : null)
  useWallpaperDepth(shellEl, wallpaper.canvas)
  const metricsCompact = sidebarSnapped && (panelHostWidth ?? 0) > 0 && (panelHostWidth ?? 0) < SIDEBAR_COMPACT_WIDTH
  // Hide and Mini keep the old shell, leaving, until the new mode is on screen.
  const [leaveTo, setLeaveTo] = useState<OverlayMode | null>(null)
  if (leaveTo && leaveTo === savedMode) setLeaveTo(null)
  useEffect(() => {
    if (!leaveTo) return
    const timer = setTimeout(() => void persistMode(leaveTo).catch(() => setLeaveTo(null)), EXIT_MS)
    return () => clearTimeout(timer)
  }, [leaveTo])
  // On the Chat tab the sidebar body leaves too; mount.tsx hides its host after.
  const [bodyShown, bodyClosing] = useExitPresence(!(sidebarBodyOnly && resolvedSidebarTab === 'chat'))
  // The Settings window and My Moments open from the panel bar: when the panel goes to Chat, hides or
  // leaves for Mini, they close, so neither comes back open.
  const barShown = resolvedPlacement !== 'hidden' && resolvedMode === 'expanded' && !leaveTo
    && !sidebarChatOnly && !(sidebarBodyOnly && resolvedSidebarTab === 'chat')
  useEffect(() => {
    if (!barShown) { settingsRequest.current += 1; setMenuOpen(false); setMomentsOpen(false) }
  }, [barShown])
  // A new channel, or a VOD page still finding its channel, closes My Moments: its view lists one channel's saves.
  useEffect(() => {
    momentsRequest.current += 1
    setMomentsOpen(false)
  }, [login])
  // The popup asked a moment ago; the panel drawn again later doesn't ask again. After the effects above: a panel just drawing must not close what it asked for.
  const settingsAsked = useRef<SettingsAsk>()
  useEffect(() => {
    if (!settingsAsk || settingsAsk === settingsAsked.current || Date.now() - settingsAsk.at > 5_000) return
    settingsAsked.current = settingsAsk
    const { section } = settingsAsk
    if (section === 'supporter') openSupporter()
    else if (section === 'moments' && !momentsFramed) openSettingsPage(section)
    else showSettings(false, section === 'moments')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new ask opens the window
  }, [settingsAsk])
  // W1 hold to move: the live islands' saved order, the 450 ms hold and the bar's Arrange button.
  // Edit mode loads from content/panel-arrange.js on the first hold or press.
  const arrange = usePanelArrange(shellEl, barShown && liveChartShown && !isVodPage && Boolean(displayPayload))
  // The stream's first minute: nothing to show yet, so one card stands in for the empty ones.
  const starting = warming && pulseLiveAccess.state === 'full_live' && !arrange.arranging && !mostReactedHeat?.completedRollupCount
    && Math.max(payload?.currentOffsetSeconds ?? 0, pulseLiveAccess.coverageStartOffsetSeconds ?? 0) < PULSE_STREAM_START_TOLERANCE_SEC
  useEffect(() => {
    if (arrange.arranging) { setMenuOpen(false); setMomentsOpen(false) }
  }, [arrange.arranging])
  // I1: Right now's "x usual" chip, unless Versus usual is on the panel to say it once.
  const usualViewers = useUsualViewers(login, displayPayload?.streamId, Boolean(displayPayload?.isLive) && !isVodPage && !arrange.extras.includes('usual'))
  const [panelLeaves, setPanelLeaves] = useState(0)
  const [bodyWasShown, setBodyWasShown] = useState(bodyShown)
  if (bodyWasShown !== bodyShown) {
    setBodyWasShown(bodyShown)
    if (!bodyShown) setPanelLeaves(count => count + 1)
  }
  const shellExiting = bodyClosing || leaveTo != null
  const shellClass = [
    'pulse-shell',
    `placement-${resolvedPlacement}`,
    `mode-${resolvedMode}`,
    resolvedPlacement === 'hidden' ? 'pulse-hidden' : '',
    sidebarChatOnly ? 'sidebar-chat-only' : '',
    sidebarBodyOnly ? 'pulse-sidebar-panel' : '',
    shellExiting ? 'pulse-exit' : '',
  ].filter(Boolean).join(' ')

  async function persistAutoUpdate(next: boolean): Promise<void> {
    const previous = autoUpdate
    setAutoUpdate(next)
    try {
      const response = await sendBackgroundMessage({ type: 'SET_AUTO_UPDATE', enabled: next })
      if (!('ok' in response) || !response.ok) setAutoUpdate(previous)
    } catch {
      setAutoUpdate(previous)
    }
  }

  async function persistSidebarTab(next: SidebarTab): Promise<void> {
    if (next === 'pulse' && resolvedMode === 'collapsed') {
      await persistMode('expanded')
    }
    setSidebarTabState(next)
    // Apply user tab intent before the storage write resolves so the hidden
    // Pulse host cannot win the next click in native Twitch chat.
    onSidebarTabChange?.(next, 'user')
    await setSidebarTab(next).catch(() => {})
  }

  /** The moments missed are on the full panel: from mini, open it as the mini dock's Expand does. */
  async function openPulseFromAwayNote(): Promise<void> {
    if (resolvedMode === 'mini') await persistMode('expanded')
    await persistSidebarTab('pulse')
  }

  async function persistMode(next: OverlayMode): Promise<void> {
    setModeState(next)
    // A tab orphaned by an extension reload cannot save; the panel still moves.
    await setOverlayMode(next).catch(() => {})
    onOverlayModeChange?.(next)
  }

  /** Hide and Mini: the shell leaves first (at once under reduced motion). */
  function leaveFor(next: OverlayMode): void {
    // Mini folds the floating panel up to where its top was (theme.ts reads the spot).
    const shell = shellRef.current
    if (next === 'mini' && shell) ((shell.getRootNode() as ShadowRoot).host as HTMLElement | undefined)?.style.setProperty('--pulse-fold-top', `${Math.round(shell.getBoundingClientRect().top)}px`)
    if (prefersReducedMotion()) void persistMode(next)
    else setLeaveTo(next)
  }

  async function startTracking(): Promise<void> {
    if (!isPulseRosterEligible(payload)) {
      setNotice({
        kind: 'info',
        text: 'Pulse isn’t charting this channel’s chat.',
      })
      return
    }
    setTrackBusy(true)
    setNotice(null)
    try {
      const response = await sendBackgroundMessage({ type: 'TRACK', login })
      if ('payload' in response) {
        setAwaitingTrack(false)
        onTrackStarted?.()
      }
      if ('error' in response && response.error) {
        setNotice({ kind: 'warn', text: String(response.error) })
      }
    } catch (err) {
      setNotice({ kind: 'warn', text: err instanceof Error ? err.message : 'Could not start tracking.' })
    } finally {
      setTrackBusy(false)
    }
  }

  /** Try now: ask again. On a wait or outage it also starts the 10 s and 30 s clocks over; the paused strip keeps them. */
  function retryLoad(restartClocks: unknown = true): void {
    if (restartClocks) setStallEpoch(epoch => epoch + 1)
    setRetryBusy(true)
    void refreshPulse().finally(() => { if (mountedRef.current) setRetryBusy(false) })
  }

  async function refreshPulse(full = false, token?: BackfillOperationToken | null): Promise<PulsePayload | null> {
    const op = token ?? null
    if (context.kind === 'vod' && context.vodId) {
      if (op && !tokenIsLive(op)) return null
      if (!op) setTrackBusy(true)
      try {
        const { payload: next } = await fetchPulseTransport(false)
        if (op && !tokenIsLive(op)) return null
        return next
      } finally {
        if (!op && mountedRef.current) setTrackBusy(false)
      }
    }

    if (!op) setTrackBusy(true)
    try {
      // Retry (not Full) asks for the channel's current stream, so it can leave an earlier one.
      // A viewer's Retry skips the worker cache and applies what comes back:
      // the cached answer was what failed to refresh (STATE-2).
      const { response, payload: next } = await fetchPulseTransport(full, !full, !op && !full)
      if (op && !tokenIsLive(op)) return null
      if (!full && !op && response) {
        applyPulseResponse(response as PulseUpdateMessage)
      } else if (full && response) {
        const applied = applyPulseResponse(response as PulseUpdateMessage, op)
        if ((!op || tokenIsLive(op)) && hasValidatedFullHistory(applied, currentActivation())) {
          setFullTimeline(true)
        }
      }
      return next
    } finally {
      if (!op && mountedRef.current) setTrackBusy(false)
    }
  }

  function applyBackfillRefreshOutcome(
    before: PulsePayload | null | undefined,
    after: PulsePayload | null | undefined,
  ): void {
    const outcome = evaluateBackfillRefresh(before, after)
    setFullTimeline(true)
    if (outcome === 'full') {
      setMissedRefreshed(true)
      setNotice({ kind: 'ok', text: 'Moments refreshed with earlier stream coverage.' })
      return
    }
    if (outcome === 'partial') {
      setMissedRefreshed(false)
      const missing = after?.coverage?.missingRanges?.[0]
      const label = missing
        ? formatSpan(missing.toOffsetSeconds - missing.fromOffsetSeconds)
        : 'part of the stream'
      setNotice({
        kind: 'info',
        text: `Loaded some earlier chat — still missing about ${label}. Try again after more VOD chat publishes.`,
      })
      return
    }
    setMissedRefreshed(false)
    setNotice({
      kind: 'warn',
      text: 'Backfill finished but Twitch VOD chat still does not include the missing stream start.',
    })
  }

  async function loadMissedMoments(): Promise<void> {
    const token = backfillOpsRef.current.begin(currentActivation())
    if (!payload?.streamId) {
      if (!tokenIsLive(token)) return
      setNotice({ kind: 'warn', text: 'Stream ID missing — track this channel and retry.' })
      return
    }
    const coverage = resolvePulseCoverage(payload)
    if (!coverage) {
      if (!tokenIsLive(token)) return
      setNotice({ kind: 'warn', text: 'No coverage info yet — wait for the first minute of rollups.' })
      return
    }
    const pageHint = payload.vodId ? null : await submitPageVodHint(token)
    if (!tokenIsLive(token)) return
    const activePayload = pageHint && !payload.vodId ? { ...payload, vodId: pageHint } : payload
    if (!canShowVodBackfillCTA(activePayload, pageHint)) {
      setNotice({
        kind: 'info',
        text: 'No Twitch replay is linked yet — live tracking continues. Try again later.',
      })
      return
    }
    await loadMissedMomentsWithPayload(activePayload, pageHint, token)
  }

  async function pollMissedBackfill(
    jobId: string,
    beforePayload: PulsePayload,
    token: BackfillOperationToken,
  ): Promise<void> {
    const maxAttempts = 120
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (!tokenIsLive(token)) return
      try {
        await delay(attempt === 0 ? 2000 : 7000, token.signal)
      } catch (err) {
        if (isAbortError(err) || !tokenIsLive(token)) return
        throw err
      }
      if (!tokenIsLive(token)) return
      const response = await sendBackgroundMessage({ type: 'GET_PULSE_BACKFILL_STATUS', login, jobId })
      if (!tokenIsLive(token)) return
      if (!('type' in response) || response.type !== 'PULSE_BACKFILL_STATUS' || !response.job) {
        continue
      }
      const job = response.job
      setMissedJob(job)
      if (!isPulseBackfillTerminal(job.status)) {
        continue
      }
      if (job.status === 'done' || job.status === 'already_available') {
        const { response: refreshResponse, payload: fresh } = await fetchPulseTransport(true)
        if (!tokenIsLive(token)) return
        if (refreshResponse) applyPulseResponse(refreshResponse as PulseUpdateMessage, token)
        if (!tokenIsLive(token)) return
        applyBackfillRefreshOutcome(beforePayload, fresh ?? payload)
        setCoverageCheckError(null)
        return
      }
      if (job.status === 'waiting_for_vod') {
        setCoverageCheckError(null)
        setNotice({
          kind: 'info',
          text: 'Still waiting for VOD chat — will retry on the next check.',
        })
        return
      }
      setMissedRefreshed(false)
      setNotice({ kind: 'warn', text: job.message || job.error || 'Backfill failed.' })
      return
    }
    if (!tokenIsLive(token)) return
    setNotice({ kind: 'warn', text: 'Backfill is taking longer than expected — try again shortly.' })
  }

  /** The live archive's id for this stream: the page, then Twitch GQL, then stream history. */
  async function discoverPageVodId(op: BackfillOperationToken | null, requireMatch = false): Promise<string | null> {
    if (!payload?.streamId) return null
    const domHint = discoverLiveVodIdFromDom(payload.streamId)
    await pulseDebug('vod.discover.dom', domHint ? 'found archive id in page' : 'no archive id in page html', {
      login,
      streamId: payload.streamId,
      id: domHint,
    }, 'info')
    if (op && !tokenIsLive(op)) return null
    let hint = domHint
    if (!hint) {
      const gqlRes = await sendBackgroundMessage({
        type: 'DISCOVER_LIVE_VOD',
        login,
        streamId: payload.streamId,
      })
      if (op && !tokenIsLive(op)) return null
      const gql =
        'type' in gqlRes && gqlRes.type === 'DISCOVER_LIVE_VOD'
          ? gqlRes.result
          : { vodId: null, streamId: null, source: null, gqlErrors: ['background_unreachable'] as string[] }
      // Reject uncorrelated archives (previous broadcast, sidebar links).
      hint =
        gql.vodId
        && (gql.streamId === payload.streamId || (!requireMatch && !gql.streamId))
          ? gql.vodId
          : null
      await pulseDebug(
        'vod.discover.gql',
        hint ? `found archive id via Twitch GQL (${gql.source})` : 'GQL returned no archive id',
        {
          login,
          id: hint,
          source: gql.source,
          streamId: gql.streamId,
          pulseStreamId: payload.streamId,
          gqlErrors: gql.gqlErrors,
        },
        'info',
      )
    }
    if (op && !tokenIsLive(op)) return null
    if (!hint) {
      // Twitch can publish the current archive in stream history before the
      // channel page exposes archiveVideo in DOM/GQL. Use only the row whose
      // stream id exactly matches this Pulse activation; never use the latest
      // channel VOD as an uncorrelated fallback.
      const historyRes = await sendBackgroundMessage({
        type: 'LIST_PAST_VODS',
        login,
        liveStreamId: payload.streamId,
        isLive: true,
        contextVodId: context.vodId ?? undefined,
      })
      if (op && !tokenIsLive(op)) return null
      if ('type' in historyRes && historyRes.type === 'PAST_VODS') {
        hint = historyRes.items.find(item => item.streamId === payload.streamId && item.videoId)?.videoId ?? null
      }
      await pulseDebug('vod.discover.history', hint ? 'found archive id in stream history' : 'stream history has no matching archive yet', {
        login,
        streamId: payload.streamId,
        id: hint,
        error: 'error' in historyRes ? historyRes.error : undefined,
      }, hint ? 'info' : 'warn')
    }
    if (op && !tokenIsLive(op)) return null
    return hint
  }

  async function submitPageVodHint(token?: BackfillOperationToken | null): Promise<string | null> {
    const op = token ?? backfillOpsRef.current.current()
    if (!payload?.streamId || payload.vodId) return payload?.vodId ?? null
    const hint = await discoverPageVodId(op)
    if (op && !tokenIsLive(op)) return null
    if (!hint || !payload?.streamId) return null
    try {
      const res = await sendBackgroundMessage({
        type: 'HINT_VOD',
        login,
        streamId: payload.streamId,
        vodId: hint,
      })
      if (op && !tokenIsLive(op)) return null
      if ('ok' in res && res.ok) {
        const { response } = await fetchPulseTransport(false)
        if (op && !tokenIsLive(op)) return null
        if (response) applyPulseResponse(response as PulseUpdateMessage, op)
      }
    } catch {
      /* ignore hint failures */
    }
    return hint
  }

  async function refreshVodStatus(): Promise<void> {
    if (!payload?.streamId || missedBusy) return
    const token = backfillOpsRef.current.begin(currentActivation())
    setMissedBusy(true)
    setCoverageCheckError(null)
    try {
      await submitPageVodHint(token)
      if (!tokenIsLive(token)) return
      const healthRes = await sendBackgroundMessage({ type: 'HEALTH' }).catch(() => null)
      if (!tokenIsLive(token)) return
      if (healthRes && 'type' in healthRes && healthRes.type === 'HEALTH') {
        const helix = healthRes.helixEnabled
        const helixMessage =
          helix === true
            ? 'Helix enabled on backend'
            : helix === false
              ? 'Helix disabled on backend'
              : 'Helix unknown — backend analytics needs redeploy'
        await pulseDebug('vod.helix.health', helixMessage, {
          helixEnabled: helix ?? null,
          version: healthRes.version ?? null,
        }, helix === true ? 'info' : 'warn')
      }
      const { response, payload: fresh } = await fetchPulseTransport(false)
      if (!tokenIsLive(token)) return
      if (response) applyPulseResponse(response as PulseUpdateMessage, token)
      if (!tokenIsLive(token)) return
      setCoverageLastCheck(Date.now())
      const next = fresh ?? payload
      const coverage = resolvePulseCoverage(next)
      await pulseDebug('ui.coverage', 'vod check finished', {
        login,
        streamId: next.streamId ?? null,
        vodId: next.vodId ?? null,
        resolvedState: coverage?.state ?? null,
        canBackfill: coverage?.canBackfill ?? null,
      })
      if (!tokenIsLive(token)) return
      if (coverage?.state === 'backfill_running') {
        setNotice({ kind: 'info', text: 'VOD backfill already running…' })
        return
      }
      if (canShowVodBackfillCTA(next)) {
        setCoverageCheckError(null)
        setNotice({
          kind: 'info',
          text: 'Twitch VOD linked — tap Fill from Twitch VOD when you want to load missing chat.',
        })
        return
      }
      if (next.helixEnabled === false) {
        setCoverageCheckError(
          'Backend Helix is off — analytics needs TWITCH_OAUTH_CLIENT_ID/SECRET.',
        )
        return
      }
      if (!next.vodId && healthRes && 'type' in healthRes && healthRes.type === 'HEALTH' && healthRes.helixEnabled == null) {
        setCoverageCheckError(
          'Backend archive capability is unavailable. Live analytics remain active.',
        )
      } else if (!next.vodId) {
        setCoverageCheckError(
          'No validated archive is linked yet. Live analytics remain active; try again later.',
        )
      } else {
        setCoverageCheckError(null)
      }
    } catch (err) {
      if (!tokenIsLive(token) || isAbortError(err)) return
      setCoverageCheckError(coverageErrorMessage(
        err instanceof Error ? err.message : null,
        'Could not check VOD status',
      ))
    } finally {
      if (tokenIsLive(token)) setMissedBusy(false)
    }
  }

  async function loadMissedMomentsWithPayload(
    activePayload: PulsePayload,
    explicitHint?: string | null,
    token: BackfillOperationToken = backfillOpsRef.current.begin(currentActivation()),
  ): Promise<void> {
    const coverage = resolvePulseCoverage(activePayload)
    if (!coverage || !activePayload.streamId) return
    if (!canShowVodBackfillCTA(activePayload, explicitHint)) return
    if (!tokenIsLive(token)) return
    const beforePayload = activePayload
    setMissedBusy(true)
    setMissedRefreshed(false)
    setFullTimeline(true)
    setNotice({ kind: 'info', text: 'Loading VOD chat from Twitch… this can take a few minutes.' })
    try {
      if (!tokenIsLive(token)) return
      const range = coverage.missingRanges?.[0]
      const hintedVodId =
        activePayload.vodId
        ?? (await submitPageVodHint(token))
        ?? undefined
      if (!tokenIsLive(token)) return
      const response = await sendBackgroundMessage({
        type: 'LOAD_MISSED_MOMENTS',
        login,
        streamId: activePayload.streamId,
        vodId: hintedVodId,
        fromOffsetSeconds: range?.fromOffsetSeconds ?? 0,
        toOffsetSeconds: range?.toOffsetSeconds ?? Math.max(0, coverage.coverageStartOffsetSeconds - 60),
      })
      if (!tokenIsLive(token)) return
      if ('error' in response && response.error) {
        setCoverageCheckError(coverageErrorMessage(String(response.error), 'Backfill failed.'))
        return
      }
      if (!('type' in response) || response.type !== 'PULSE_BACKFILL' || !response.job) {
        setCoverageCheckError('Could not start backfill — check backend URL in settings.')
        return
      }
      const job = response.job
      setMissedJob(job)
      if (job.status === 'already_available') {
        const { response: refreshResponse, payload: fresh } = await fetchPulseTransport(true)
        if (!tokenIsLive(token)) return
        if (refreshResponse) applyPulseResponse(refreshResponse as PulseUpdateMessage, token)
        if (!tokenIsLive(token)) return
        applyBackfillRefreshOutcome(beforePayload, fresh ?? activePayload)
        return
      }
      if (job.status === 'waiting_for_vod') {
        setNotice({ kind: 'info', text: job.message || 'VOD chat not ready yet.' })
        return
      }
      if (job.status === 'failed') {
        setCoverageCheckError(coverageErrorMessage(job.error ?? job.message, 'Backfill failed.'))
        return
      }
      await pollMissedBackfill(job.jobId, beforePayload, token)
    } catch (err) {
      if (!tokenIsLive(token) || isAbortError(err)) return
      setCoverageCheckError(coverageErrorMessage(
        err instanceof Error ? err.message : null,
        'Backfill failed.',
      ))
    } finally {
      if (tokenIsLive(token)) {
        setMissedBusy(false)
      }
    }
  }

  useEffect(() => {
    if (!payload) return
    const coverage = resolvePulseCoverage(payload)
    void pulseDebug('ui.coverage', 'pulse payload in overlay', {
      login,
      streamId: payload.streamId ?? null,
      vodId: payload.vodId ?? null,
      tracking: payload.tracking,
      coverageState: coverage?.state ?? null,
      coverageStart: payload.coverageStartOffsetSeconds ?? null,
      helixEnabled: payload.helixEnabled ?? null,
    })
  }, [login, payload?.streamId, payload?.vodId, payload?.tracking, payload?.coverageStartOffsetSeconds, payload?.coverage?.state, payload?.helixEnabled])

  const coverageForPoll = payload ? resolvePulseCoverage(payload) : undefined
  const sawLiveRef = useRef(false)
  useEffect(() => {
    // Reset only when leaving the activation, not when that same stream moves
    // from live to recap; the latter is what authorizes VOD linkage polling.
    sawLiveRef.current = uiIsLive
  }, [activationIdentity])
  useEffect(() => {
    if (uiIsLive) sawLiveRef.current = true
  }, [uiIsLive])

  useEffect(() => {
    if (hostedBackend) return
    if (!payload?.tracking || !uiIsLive) return
    if (coverageCheckError?.includes('at capacity')) return
    if (coverageForPoll?.state !== 'waiting_for_vod' && !coverageForPoll?.canBackfill) return
    if (missedBusy || missedJob?.status === 'fetching_chat') return

    const timer = window.setInterval(() => {
      void refreshVodStatus()
    }, 45_000)

    return () => window.clearInterval(timer)
  }, [
    payload?.tracking,
    payload?.streamId,
    payload?.vodId,
    uiIsLive,
    coverageForPoll?.state,
    coverageForPoll?.canBackfill,
    missedBusy,
    missedJob?.status,
    coverageCheckError,
    hostedBackend,
  ])

  /** Starts a VOD check unless one is already running; says whether it started. */
  function startVodCheck(): boolean {
    if (!payload?.streamId || missedBusy) return false
    void refreshVodStatus()
    return true
  }
  // The ended poll's interval outlives renders, so it calls the latest startVodCheck and sees
  // the current busy flag and payload, not the ones from when the interval began.
  const startVodCheckRef = useRef(startVodCheck)
  startVodCheckRef.current = startVodCheck

  // After live→ended, poll VOD linkage at least 30s apart until linked / terminal / leave.
  // A channel with VODs off never links, so the checks stop after ENDED_VOD_POLL_MAX_CHECKS
  // per stream. A hidden tab or a check still running skips a tick, and a skipped tick doesn't count.
  const endedVodChecksRef = useRef<{ streamId: string; checks: number } | null>(null)
  useEffect(() => {
    if (!sawLiveRef.current) return
    if (uiIsLive) return
    if (!payload?.streamId || payload.vodId) return
    const terminal = new Set(['unavailable', 'deleted', 'private', 'not_found', 'error'])
    const vodStatus = String(payload.coverage?.vodStatus ?? '').trim().toLowerCase()
    if (terminal.has(vodStatus)) return

    if (endedVodChecksRef.current?.streamId !== payload.streamId) {
      endedVodChecksRef.current = { streamId: payload.streamId, checks: 0 }
    }
    const budget = endedVodChecksRef.current
    if (budget.checks >= ENDED_VOD_POLL_MAX_CHECKS) return
    let timer = 0
    const check = () => {
      if (document.hidden || !startVodCheckRef.current()) return
      budget.checks += 1
      if (budget.checks >= ENDED_VOD_POLL_MAX_CHECKS) window.clearInterval(timer)
    }
    timer = window.setInterval(check, 30_000)
    check()
    return () => window.clearInterval(timer)
  }, [
    uiIsLive,
    payload?.streamId,
    payload?.vodId,
    payload?.coverage?.vodStatus,
  ])

  /** Fetches the Settings window once the pointer or focus reaches the gear, so opening it waits on nothing. */
  function preloadSettingsWindow(): void {
    if (SettingsView) return
    void loadSettingsWindow().then(panel => {
      if (panel) setSettingsView(() => panel)
    })
  }

  /**
   * Opens the Settings window once its script is in: the window (and the expand, when
   * asked) open together, with nothing in between.
   */
  function showSettings(expand: boolean, allMoments = false, supporter = false): void {
    const request = ++settingsRequest.current
    const show = (panel: SettingsWindowView) => {
      setSettingsView(() => panel)
      setSettingsAllMoments(allMoments)
      setSettingsSupporter(supporter)
      // One thing over the panel at a time: the Settings window closes My Moments.
      momentsRequest.current += 1
      setMomentsOpen(false)
      setMenuOpen(true)
      if (expand && resolvedMode !== 'expanded') void persistMode('expanded')
    }
    const ready = typeof globalThis.__pulseSettingsWindow === 'function' ? globalThis.__pulseSettingsWindow : null
    if (ready) {
      show(ready)
      return
    }
    void loadSettingsWindow().then(panel => {
      if (request !== settingsRequest.current) return
      if (panel) show(panel)
      else openSettingsPage(supporter ? 'supporter' : allMoments ? 'moments' : 'pulse')
    })
  }

  function openInlineSettings(): void {
    showSettings(true)
  }

  /** The gear opens the Settings window, and closes it when it is open. */
  function toggleSettings(): void {
    if (!menuOpen) return showSettings(false)
    settingsRequest.current += 1
    setMenuOpen(false)
  }

  /** Supporter's door: the window at Supporter, or the StreamPulse page there where it can't be framed. */
  function openSupporter(): void {
    if (supporterFramed) return showSettings(false, false, true)
    openSettingsPage('supporter')
  }

  // Only an explicit click can open a page. A failed hover preload stays quiet.
  function openSettingsPage(section: 'supporter' | 'moments' | 'pulse'): void {
    void sendBackgroundMessage({ type: 'OPEN_SETTINGS_HOST', section }).catch(() => null)
  }

  /** Hover or focus on the bookmark: My Moments' file starts loading. */
  function preloadMyMoments(): void {
    if (MyMoments) return
    void loadMyMoments().then(view => {
      if (view) setMyMoments(() => view)
    })
  }

  /** The bookmark opens this channel's saves once their file is in, closing the Settings window, and closes them when open. */
  function toggleMoments(): void {
    const request = ++momentsRequest.current
    if (momentsOpen) return setMomentsOpen(false)
    const show = (view: MyMomentsPanelView) => {
      setMyMoments(() => view)
      settingsRequest.current += 1
      setMenuOpen(false)
      setMomentsOpen(true)
    }
    const ready = typeof globalThis.__pulseMyMoments === 'function' ? globalThis.__pulseMyMoments : null
    if (ready) return show(ready)
    void loadMyMoments().then(view => {
      if (view && request === momentsRequest.current) show(view)
    })
  }
  /** A channel the panel may list saves for: an unresolved VOD page has only an internal placeholder. */
  const momentsChannel = Boolean(login) && !login.startsWith('__vod__:')
  /** The view is up only with its file in and a channel to list; only then does the panel body step aside. */
  const momentsShown = momentsOpen && momentsChannel && !!MyMoments

  function openAnalytics(offsetSeconds?: number): void {
    openStreamAnalytics({
      apiBaseUrl: backendUrl,
      channelLogin: login,
      streamId: payload?.streamId,
      // Undefined opens the stream itself; 0 is its first minute.
      offsetSeconds,
    })
  }

  async function loadTopClip(requestId: number): Promise<void> {
    setStreamClipsState('loading')
    try {
      const res = await sendBackgroundMessage({
        type: 'GET_CLIP',
        login,
        startedAt: payload?.startedAt,
        endedAt: payload?.endedAt ?? payload?.latestEndedAt,
        streamId: payload?.streamId,
        // Any VOD page, a growing live one too: the worker authorizes a /videos/{id} tab by this id.
        vodId: context.vodId ?? undefined,
        isLive: payload?.isLive,
      })
      if (!mountedRef.current || !shouldApplyTopClipResponse(requestId, topClipRequestRef.current)) return
      if ('type' in res && res.type === 'CLIP') {
        setStreamClips(res.clips ?? [])
        setStreamClipsState(res.error ? 'error' : 'ready')
      } else {
        setStreamClipsState('error')
      }
    } catch {
      if (mountedRef.current && shouldApplyTopClipResponse(requestId, topClipRequestRef.current)) setStreamClipsState('error')
    }
  }

  async function loadStreamFromStart(): Promise<void> {
    setNotice(null)
    void requestFullTimeline()
    // Seeking the current playback surface must not wait for optional archive
    // discovery or backfill work.
    seekToStreamStart()
    if (!payload?.vodId) {
      void submitPageVodHint()
    }
  }

  function seekToStreamStart(): void {
    setNotice(null)
    const vodId = payload?.vodId ?? undefined
    const offset = 0

    if (vodId) {
      const vodUrl = buildTwitchVodUrl(vodId, offset)
      if (context.kind === 'vod' && context.vodId === vodId) {
        // Twitch's player can take currentTime = 0 and then snap a growing VOD
        // back to its end, so aim one second in and confirm it held (VOD-3).
        void seekPlaybackOffsetVerified(getPrimaryVideo(), 1, { isLive: false }).then(result => {
          if (!mountedRef.current) return
          setNotice({
            kind: result.ok ? 'ok' : 'warn',
            text: result.ok
              ? 'Jumped to stream start in the VOD player.'
              : 'Scrub the VOD player to stream start.',
          })
        })
        return
      }
      if (payload?.streamId) {
        void rememberVodAnalyticsBridge({ vodId, login, streamId: payload.streamId })
      }
      window.open(vodUrl, '_blank', 'noopener,noreferrer')
      setNotice({
        kind: 'ok',
        text: 'Opened Twitch VOD at stream start.',
      })
      return
    }

    if (uiIsLive && context.kind === 'channel') {
      const liveCurrentOffset = streamOffsetSecondsForLiveSeek({
        startedAt: payload?.startedAt,
        payloadOffsetSeconds: payload?.currentOffsetSeconds ?? 0,
      })
      const result = seekPlaybackOffset(getPrimaryVideo(), offset, {
        isLive: true,
        liveCurrentOffset: liveCurrentOffset ?? payload?.currentOffsetSeconds ?? 0,
      })
      if (result.ok) {
        setNotice({ kind: 'ok', text: 'Jumped to stream start in the live DVR buffer.' })
        return
      }
      if (result.reason === 'outside_buffer') {
        openAnalytics(offset)
        setNotice({
          kind: 'warn',
          text: 'That moment is outside Twitch’s live DVR window — opened the StreamPulse analytics moment.',
        })
        return
      }
    }

    setNotice({
      kind: 'info',
      text:
        coverageStart > PULSE_STREAM_START_TOLERANCE_SEC
          ? `Chart expanded from stream start — chat data begins at ${formatMomentOffset(coverageStart)}. Backfill still needs a Twitch VOD link.`
          : 'Chart expanded from stream start.',
    })
  }

  useEffect(() => {
    if (!payload?.tracking || !uiIsLive || payload.vodId) return
    const coverage = resolvePulseCoverage(payload)
    if (coverage?.state !== 'waiting_for_vod' && !coverage?.canBackfill) return
    void submitPageVodHint()
  }, [payload?.tracking, payload?.streamId, payload?.vodId, uiIsLive, payload?.coverageStartOffsetSeconds])

  function openStreamStartToLive(): void {
    seekToStreamStart()
  }

  async function requestFullTimeline(): Promise<FullHistoryRequestResult> {
    const activation = currentActivation()
    if (!hasStableFullHistoryActivation(activation)) {
      return { ok: false, reason: 'activation_unavailable' }
    }
    const token = backfillOpsRef.current.begin(activation)
    // begin() just cancelled any VOD check, and a cancelled check never clears
    // its own busy flag. This request doesn't hold the flag, so clear it here.
    setMissedBusy(false)
    try {
      const { response } = await fetchPulseTransport(true)
      if (!tokenIsLive(token)) return { ok: false, reason: 'activation_changed' }
      if (!response || typeof response !== 'object' || !('type' in response)) {
        return { ok: false, reason: 'missing_payload' }
      }
      const next = applyPulseResponse(response as PulseUpdateMessage, token)
      if (!tokenIsLive(token)) return { ok: false, reason: 'activation_changed' }
      if (!next) return { ok: false, reason: 'missing_payload' }
      if (!hasValidatedFullHistory(next, activation)) {
        return { ok: false, reason: 'incomplete_history' }
      }
      // Keep the validated source in this activation even if a tab transition
      // temporarily hides OverlayMain or a recent poll arrives immediately
      // after the Full request. Recent fields remain authoritative through the
      // merge above; fullRollups/peaks remain available to the chart.
      setFullHistoryPayload(next)
      setFullTimeline(true)
      return { ok: true, payload: next }
    } catch (err) {
      if (!tokenIsLive(token) || isAbortError(err)) {
        return { ok: false, reason: 'activation_changed' }
      }
      setNotice({
        kind: 'warn',
        // Viewer copy only: a raw transport message is not an explanation.
        text: coverageErrorMessage(err instanceof Error ? err.message : null, 'Could not load full stream chart.'),
      })
      return { ok: false, reason: 'request_failed' }
    }
  }

  function openAnalyticsForMoment(point: LiveHeatPoint): void {
    openAnalytics(reactionAnalyticalOffset(point))
  }

  /**
   * On the replay of a stream that is still live the server may not have linked the two yet.
   * This page's id, once the Jump that opened it or the archive lookup ties it to this very stream.
   */
  async function pageVodOfStream(requireMatch = false): Promise<string | null> {
    const { vodId } = context
    const streamId = payload?.streamId
    if (!vodId || !streamId) return null
    if ((await readVodAnalyticsBridge(vodId))?.streamId === streamId) return vodId
    if (await discoverPageVodId(null, requireMatch) !== vodId) return null
    // The next Jump here asks nobody.
    void rememberVodAnalyticsBridge({ vodId, login, streamId })
    return vodId
  }

  /** Jumps, then answers with what happened so the card or dock can say it where Jump was pressed (U). */
  async function jumpMoment(point: LiveHeatPoint): Promise<JumpNote | null> {
    if (jumpBusyRef.current) return null
    jumpBusyRef.current = true
    const jumpSurface = surfaceIdentity
    const stale = () => !mountedRef.current || jumpSurfaceRef.current !== jumpSurface
    try {
      // A live channel's payload can arrive before the archive id is linked.
      // Resolve that id at action time so Jump prefers the growing Twitch VOD
      // over the much smaller in-player DVR buffer. The discovery path is
      // stream-bound (DOM/GQL validation plus a backend hint), so it cannot
      // silently open a previous broadcast or a sidebar VOD.
      const jumpVodId = payload?.vodId ?? (
        uiIsLive && context.kind === 'channel' && payload?.streamId
          ? await submitPageVodHint().catch(() => null)
          : context.kind === 'vod' ? await pageVodOfStream().catch(() => null) : null
      )
      if (stale()) return null
      const action = resolveJumpMomentAction({
        context,
        payloadVodId: jumpVodId,
        payloadMode: payload?.mode === 'live_dvr' ? 'live_dvr' : payload?.mode === 'vod' ? 'vod' : undefined,
        // Live, before the server has the gap: Twitch's own uptime, as Catch up's button reads it, so both open the same second.
        vodOriginDeltaSeconds: payload?.vodOriginDeltaSeconds ?? (payload && context.kind === 'channel' ? liveOriginDelta(payload) : undefined),
        effectiveIsLive: uiIsLive,
        payloadIsLive: payload?.isLive,
        liveCurrentOffset: payload?.currentOffsetSeconds,
        offsetSeconds: reactionLeadInOffset(point, 5),
      })
      const at = formatMomentOffset(action.offsetSeconds)
      if (action.kind === 'seek-vod' || action.kind === 'open-vod-tab' || action.kind === 'seek-live-dvr') {
        if (vodJumpChartPinEnabled) {
          // The five-second playback lead-in and the VOD clock never change the selected stream time.
          setChartPinOffset(reactionAnalyticalOffset(point))
        } else {
          setChartPinOffset(null)
          setMostReactedPinOffset(null)
        }
      }

      const remember = (target: number) => {
        if (point.estimated || point.collecting) return
        const window = reactionMomentWindow(point)
        const start = target + window.startSeconds - reactionLeadInOffset(point, 5)
        // Kept at the second its bookmark keeps, so My Moments shows one row for both.
        const watched = jumpHistoryReference(point, { login, vodId: jumpVodId ?? context.vodId, streamId: payload?.streamId,
          payloadVodId: payload?.vodId, payloadVodOriginDeltaSeconds: payload?.vodOriginDeltaSeconds })
        void observeMomentPlayback(getPrimaryVideo(), watched, start, start + window.durationSeconds, undefined, keptGameAt(payload?.games, watched.offsetSeconds ?? 0))
      }
      if (action.kind === 'seek-vod') {
        const result = await seekPlaybackOffsetVerified(getPrimaryVideo(), action.offsetSeconds, { isLive: false })
        if (stale()) return null
        if (result.ok) remember(result.targetSeconds)
        return result.ok
          ? { ok: true, text: `Jumped to ${at} in the VOD` }
          : { ok: false, text: `The VOD didn’t hold ${at}` }
      }

      if (action.kind === 'open-vod-tab') {
        // The new tab's panel locks this moment (board E).
        void rememberMomentArrival({ vodId: action.vodId, offsetSeconds: keptMomentSecond(point), source: 'panel',
          login, streamId: payload?.streamId, title: point.reasonLabel, vodSecond: action.offsetSeconds,
          vodOriginDeltaSeconds: payload?.vodId === action.vodId ? keptVodOriginDelta(payload.vodOriginDeltaSeconds) : undefined })
        if (payload?.streamId) {
          void rememberVodAnalyticsBridge({
            vodId: action.vodId,
            login,
            streamId: payload.streamId,
          })
        }
        window.open(buildTwitchVodUrl(action.vodId, action.offsetSeconds), '_blank', 'noopener,noreferrer')
        return { ok: true, text: `Opened the VOD at ${at} in a new tab` }
      }

      if (action.kind === 'open-analytics') {
        openAnalytics(action.offsetSeconds)
        return null
      }

      if (action.kind === 'vod-unlinked') return { ok: false, text: 'This VOD isn’t matched to the stream yet' }

      if (action.kind === 'seek-live-dvr') {
        const liveCurrentOffset = streamOffsetSecondsForLiveSeek({
          startedAt: payload?.startedAt,
          payloadOffsetSeconds: action.liveCurrentOffset,
        })
        const result = await seekPlaybackOffsetVerified(getPrimaryVideo(), action.offsetSeconds, {
          isLive: true,
          liveCurrentOffset: liveCurrentOffset ?? action.liveCurrentOffset,
        })
        if (stale()) return null
        if (result.ok) {
          remember(result.targetSeconds)
          return { ok: true, text: `Jumped to ${at}` }
        }
        if (result.reason !== 'outside_buffer') return { ok: false, text: `Twitch didn’t hold ${at}` }
      }
      // On a channel a linked VOD always opens its own tab, so this is the no-VOD case.
      return { ok: false, text: 'Past Twitch’s rewind window' }
    } catch {
      return stale() ? null : { ok: false, text: 'Couldn’t jump · Try again' }
    } finally {
      jumpBusyRef.current = false
    }
  }

  if (resolvedPlacement === 'hidden') {
    return null
  }

  if (sidebarBodyOnly && resolvedSidebarTab === 'chat' && away.note) {
    // The mount docks the host where the mini dock sits only while the note
    // shows, so the note takes the kept panel's place there.
    return (
      <section lang={uiLanguage()} className={shellClass} style={styles.miniHost} data-away="" aria-label="StreamPulse note">
        <AwayCardSlot
          note={away.note}
          nowOffset={payload?.currentOffsetSeconds}
          backendUrl={backendUrl}
          jumpLabel={payload?.vodId ?? context.vodId ? 'Jump in VOD' : undefined}
          onJump={point => jumpToOffset(reactionAnalyticalOffset(point))}
          onAnalytics={openAnalyticsForMoment}
          onOpen={() => void openPulseFromAwayNote()}
          onDismiss={() => {
            awayClosedByReader.current = true
            away.dismiss()
          }}
          onHeight={height => onChatNoteChange?.(true, false, height)}
          // Its script would not load: no empty strip over chat.
          onFail={away.dismiss}
        />
      </section>
    )
  }

  // On the Chat tab the expanded panel stays mounted, frozen, so going back to
  // Pulse updates what changed instead of rebuilding the panel.
  if (!bodyShown && (resolvedMode === 'collapsed' || resolvedMode === 'mini')) {
    return null
  }

  // Body host visibility is owned by mount.tsx (hidden entirely on Chat tab).
  // Only the sidebar body fills its host. On a fixed floating shell 100% means
  // the whole viewport, so the placement CSS must size the pill and mini bar.
  if (resolvedMode === 'collapsed') {
    return (
      <section lang={uiLanguage()} className={shellClass} style={sidebarBodyOnly ? styles.collapsedHost : undefined} aria-label="StreamPulse collapsed" {...(shellExiting ? EXITING : null)}>
        <CollapsedPill
          tracking={payload?.tracking ?? false}
          sidebarFill={sidebarBodyOnly}
          onOpen={() => void persistMode('expanded')}
          newCount={newMoments}
        />
      </section>
    )
  }

  if (resolvedMode === 'mini') {
    // The first row the panel's Top moments list would show, ranked as it ranks:
    // on a VOD page the recap's (T), else the live list's.
    const dockTopMoment = !canRenderPayload || !pulseSupported || !payload ? null
      : isVodPage
        ? panelSections?.showRecap && !uiIsLive && (recapUiState === 'ready' || recapUiState === 'partial') ? recapTopPoint(payload) : null
        : pulseLiveAccess.state === 'full_live' && panelSections?.showMostReacted && mostReactedHeat?.visible
          ? sortLiveHeatPoints(mostReactedHeat.points, 'reaction')[0] ?? null
          : null
    return (
      <section lang={uiLanguage()} className={shellClass} style={sidebarBodyOnly ? styles.miniHost : undefined} aria-label="StreamPulse mini overlay" {...(shellExiting ? EXITING : null)}>
        <MiniDockSlot
          login={login}
          payload={payload}
          tracking={pulseLiveAccess.state === 'full_live'}
          trackBusy={trackBusy}
          sidebarFill={sidebarBodyOnly}
          onExpand={() => void persistMode('expanded')}
          onHide={() => leaveFor('collapsed')}
          // Track only where it can start: an own stack, a channel Pulse charts, live page, not yet tracked.
          onTrack={localStackBackend && pulseSupported && !isVodPage && !payload?.tracking ? () => void startTracking() : undefined}
          topMoment={dockTopMoment}
          onJumpTopMoment={point => jumpToOffset(reactionAnalyticalOffset(point))}
          onAnalyticsTopMoment={openAnalyticsForMoment}
          jumpLabel={payload?.vodId ?? context.vodId ? 'Jump in VOD' : undefined}
          newCount={newMoments}
        />
      </section>
    )
  }

  /** Above the live graph and on the player: Catch up, and the card that reacts (content/live-cards.js). */
  const liveCards = (shown: PulsePayload): LiveCardsProps => ({
    login, backendUrl, payload: shown, onReplay: context.kind === 'vod', onJump: jumpMoment,
    vodId: context.kind === 'vod' ? context.vodId : payload?.vodId ?? liveVodId,
    points: mostReactedHeat?.points ?? NO_POINTS,
  })

  return (
    <PanelLeavesContext.Provider value={panelLeaves}>
    <FrozenWhileHidden hidden={!bodyShown}>
    <section
      ref={setShell}
      lang={uiLanguage()}
      className={`${shellClass} pulse-personal-panel`}
      data-wallpaper={wallpaper.key ? (wallpaper.shown ? 'shown' : 'pending') : undefined}
      data-frost={wallpaper.shown ? wallpaper.frost : undefined}
      // Glass islands (theme.ts) only over a Supporter's drawn backdrop; without one the panel is plain black.
      data-glass={wallpaper.shown ? 'wallpaper' : undefined}
      style={{ ...styles.panel, overflow: 'hidden', boxSizing: 'border-box', height: sidebarBodyOnly ? '100%' : undefined, padding: showSidebarTabs || sidebarBodyOnly ? 0 : 12 }}
      aria-label="StreamPulse overlay"
      {...(shellExiting ? EXITING : null)}
    >
      {wallpaper.key ? <canvas ref={wallpaper.ref} className="pulse-wallpaper" aria-hidden="true" /> : <canvas key="field" className="pulse-field" width={12} height={20} aria-hidden="true" />}
      {showSidebarTabs ? (
        <div className="pulse-sidebar-tabs-wrap">
          <PulseSidebarTabs active={resolvedSidebarTab} onChange={tab => void persistSidebarTab(tab)} />
        </div>
      ) : null}

      <div
        ref={keepPressedInPlace}
        className={`pulse-panel-body ${showSidebarTabs ? 'pulse-tab-fade' : ''}`}
        // ★ P2: under My Moments the panel slides aside and takes no focus.
        data-mm-away={momentsShown || undefined}
        {...(momentsShown ? { inert: '' } : null)}
        style={{
          ...(sidebarChatOnly ? styles.panelHidden : undefined),
          padding: showSidebarTabs ? '0 10px 10px' : sidebarBodyOnly ? '10px' : 0,
          flex: '1 1 auto',
          minWidth: 0,
          minHeight: 0,
          height: sidebarBodyOnly ? 'auto' : undefined,
          overflow: 'auto',
          position: sidebarBodyOnly ? 'relative' : undefined,
        }}
      >
      <PanelErrorBoundary>
        <div
          key={sidebarBodyOnly ? 'pulse' : 'pulse-full'}
          className={
            sidebarBodyOnly
              ? 'pulse-workspace pulse-panel-view-enter pulse-panel-view-pulse pulse-panel-view-stack'
              : 'pulse-workspace pulse-panel-view-stack'
          }
          data-arranged={arrange.attr}
          data-island-pair={arrange.pair ? '' : undefined}
        >
        {arrange.css ? <style>{arrange.css}</style> : null}
      <MomentBookmarksProvider
        login={payload && canRenderPayload ? payload.login : ''}
        streamId={payload?.streamId}
        vodId={payload?.vodId ?? undefined}
        vodOriginDeltaSeconds={payload?.vodOriginDeltaSeconds}
        // Lookup only: linking the VOD mid-save would re-key the bookmark row and drop the save.
        // Live, the live archive; an ended stream's recap, its row in stream history.
        resolveVodId={context.kind === 'vod' ? () => pageVodOfStream(true)
          : context.kind !== 'channel' ? undefined
          : uiIsLive ? () => discoverPageVodId(null, true)
            : () => (payload?.streamId ? endedStreamVodId(payload.login, payload.streamId) : Promise.resolve(null))}
        momentOffsets={bookmarkMomentOffsets}
        gameAt={offset => keptGameAt(payload?.games, offset)}
        notice={arrivalNotice}
        covered={momentsOpen || menuOpen}
      >
      <div className="pulse-sky" data-sky={sky}>
      <StreamPulseHeader
        tried={tried}
        hubHref={pulseHubHref(backendUrl)}
        personalTitle={banner.value.title}
        // A member can keep a style for one channel; an unresolved VOD placeholder is not a channel.
        banner={channelBanner(banner.value, banner.channels, login.startsWith('__vod__:') ? undefined : login)}
        afterglow={afterglowSignal(displayPayload)}
        // Live chat is read on a live channel page only, never on a replay.
        chat={uiIsLive && !isVodPage && !login.startsWith('__vod__:') ? login : undefined}
        stream={payload?.streamId}
        celebrate={banner.emotes[login]}
        replayLead={isVodPage ? replayLead(
          vodPulse,
          payload && vodPulse?.streamId && payload.streamId === vodPulse.streamId ? recapStreamDurationSeconds(payload) : undefined,
        ) : undefined}
        // An ended stream's recap on its channel page: the length lives only here, as on a replay.
        recapLead={!isVodPage && !uiIsLive && canRenderPayload && panelSections?.showRecap && payload
          ? streamLead(payload.startedAt, recapStreamDurationSeconds(payload)) : undefined}
        // D1: the channel's name opens its page on streampulse.stream; an unresolved VOD placeholder is not a channel.
        channel={login.startsWith('__vod__:') ? undefined : channelLink(coverageTier?.displayName?.trim() || login, resolveStreamAnalyticsHref({ apiBaseUrl: backendUrl, channelLogin: login }))}
        isLive={uiIsLive}
        surfaceState={panelSurfaceState}
        pulseLiveAccess={pulseLiveAccess.state}
        pulseSupported={pulseSupported}
        trackBusy={trackBusy}
        autoUpdate={autoUpdate}
        sidebarFill={sidebarSnapped}
        hideUtilityActions={sidebarSnapped}
        hostedBackend={hostedBackend}
        onAutoUpdateChange={next => void persistAutoUpdate(next)}
        onTrack={localStackBackend ? () => void startTracking() : undefined}
        onMini={() => leaveFor('mini')}
        onHide={() => leaveFor('collapsed')}
        onSupporter={openSupporter}
        onMember={setMember}
        liveLead={skyLive && displayPayload?.startedAt ? startedLead(displayPayload.startedAt) : undefined}
        // The top of the panel: the emote tube (or the widgets picked in its place) live, the playhead's minute on a replay.
        top={skyLive && displayPayload ? { mode: 'live', payload: displayPayload, backendUrl, editing: arrange.arranging, onEdit: arrange.open, held: arrange.held, spikes: mostReactedHeat?.points, onJump: jumpMoment }
          : isVodPage && canRenderPayload && payload && payload.vodId === context.vodId && (payload.fullRollups ?? payload.rollups).length
            ? { mode: 'replay', payload, backendUrl, editing: false, spikes: mostReactedHeat?.points, onJump: jumpMoment } : undefined}
      />
      </div>

      {/* Once, in the sidebar where the Chat tab is: what Pulse is, and the way back to chat. */}
      {firstRunShown && (sidebarBodyOnly || showSidebarTabs) && !sidebarChatOnly && !nothingToChart ? (
        <p className={`pulse-state-text${firstRunLeaving ? ' pulse-exit' : ''}`} data-pulse-first-run="true" {...(firstRunLeaving ? EXITING : null)}>
          {t('Pulse charts this stream’s chat. Click Chat for Twitch chat.')}{' '}
          <button type="button" className="pulse-link-btn" onClick={() => {
            setFirstRunLine(false)
            void setFirstRunLineDismissed().catch(() => undefined)
          }}>{t('Dismiss')}</button>
        </p>
      ) : null}

      {showHostedOfflineFallback ? (
        <PulseSectionCard title="Channel offline" titleTone="muted" className="pulse-offline-state">
          <p className="pulse-state-text">
            No live Pulse session or recap is available for <strong>{login}</strong> right now. Check back when they go live, or use the Hub below to browse tracked channels.
          </p>
          <div className="pulse-footer-actions">
            <button type="button" className="pulse-secondary-button" onClick={() => void refreshPulse()}>
              Refresh
            </button>
          </div>
        </PulseSectionCard>
      ) : null}

      {awaitingTrack && !isVodPage && localStackBackend && pulseSupported && !payload?.tracking ? (
        <section className="pulse-track-prompt">
          <p className="pulse-state-text">Track <strong>{login}</strong> to chart live chat and 7TV emotes from your StreamPulse stack.</p>
          <div className="pulse-footer-actions">
            <button type="button" className="pulse-primary-button" disabled={trackBusy} onClick={() => void startTracking()}>
              {trackBusy ? 'Starting…' : 'Track this channel'}
            </button>
          </div>
        </section>
      ) : null}

      {error && !payload && !(isVodPage && error !== EXTENSION_RECONNECT_MESSAGE) ? (
        <BackendError
          backendUrl={backendUrl}
          error={error}
          busy={retryBusy}
          poll={livePollStore}
          onRetry={retryLoad}
          onSettings={openInlineSettings}
          onBackToChat={sidebarBodyOnly ? () => onSidebarTabChange?.('chat', 'auto') : undefined}
        />
      ) : null}

      {error && payload && panelSurfaceState !== 'identity_mismatch' ? (
        <PulseRefreshError error={error} at={shownAt} busy={retryBusy} poll={livePollStore} onRetry={() => retryLoad(false)} />
      ) : null}

      {panelSurfaceState === 'identity_mismatch' ? (
        <PulseIdentityMismatchPanel login={login} onRetry={() => void refreshPulse()} />
      ) : null}

      {softStaleRefreshWarning && payload ? (
        <div role="status" className="pulse-soft-stale-banner">
          {t('Live refresh paused briefly — showing last good chart.')}
        </div>
      ) : null}

      {payload && (!pulseSupported || (!isVodPage && hostedBackend && uiIsLive && panelSurfaceState === 'live_untracked')) ? (
        <PulseNotChartedPanel onBackToChat={sidebarBodyOnly ? () => onSidebarTabChange?.('chat', 'auto') : undefined} />
      ) : null}

      {!isVodPage && !hostedBackend && payload && pulseSupported && panelSurfaceState === 'live_untracked' ? (
        <PulseLiveUnavailablePanel
          variant="chat_unavailable"
          login={login}
          coverageStartOffsetSeconds={pulseLiveAccess.coverageStartOffsetSeconds}
          onOpenSettings={() => openInlineSettings()}
        />
      ) : null}

      {!isVodPage && !hostedBackend && payload && pulseSupported && panelSurfaceState === 'live_late' ? (
        <PulseLiveUnavailablePanel
          variant="late_session"
          login={login}
          coverageStartOffsetSeconds={pulseLiveAccess.coverageStartOffsetSeconds}
          onOpenSettings={() => openInlineSettings()}
        />
      ) : null}

      {!isVodPage && canRenderPayload && pulseSupported && pulseLiveAccess.state === 'full_live' ? (
        <>
          {displayPayload && (panelSections?.showLiveStatsBand || panelSections?.showMostReacted || panelSections?.showWarming) ? (
            <>
            <LiveCardsSlot {...liveCards(displayPayload)} />
            <div className="pulse-live-islands">
              {arrange.follows ? <PanelIslands shown={FOLLOWS_ISLAND} payload={displayPayload} backendUrl={backendUrl} onHide={arrange.hideFollows} /> : null}
              {starting ? <StartingCard payload={displayPayload} liveMetadata={coverageTier?.liveMetadata ?? null} /> : panelSections?.showLiveStatsBand ? (
                <LiveStatsBand
                  payload={displayPayload}
                  backendUrl={backendUrl}
                  sidebarFill={sidebarSnapped}
                  compact={metricsCompact && !sidebarSnapped}
                  wideDock={resolvedPlacement === 'bottom'}
                  coverageStartOffsetSeconds={coverageStart}
                  currentOffsetSeconds={payload?.currentOffsetSeconds ?? 0}
                  isLive={uiIsLive}
                  autoUpdate={autoUpdate}
                  fullTimeline={fullTimeline}
                  showLoadFromStart={!hostedBackend && Boolean(payload && shouldShowStreamStartAction({ ...payload, tracking: payload.tracking }))}
                  loadFromStartBusy={missedBusy}
                  onLoadFromStart={() => void loadStreamFromStart()}
                  onJumpToOffset={jumpToOffset}
                  onOpenAnalytics={openAnalytics}
                  onRequestFullTimeline={requestFullTimeline}
                  onChartWindowChange={handleChartWindowChange}
                  onPinOffset={handleChartPin}
                  onChartMinuteSelect={handleChartMinuteSelect}
                  chartMinuteSelection={chartMinuteSelection}
                  onMomentSelect={handleMomentSelect}
                  pinOffsetSeconds={chartPinOffset}
                  previewOffsetSeconds={mostReactedPreviewOffset}
                  selectedMomentOffsetSeconds={mostReactedPinOffset}
                  // A ranked moment, picked in Top Moments or on the chart,
                  // shows in the Top Moments card; the chart keeps minutes.
                  // Top Moments taken off the panel (W1) leaves the card with the chart.
                  cardInList={panelSections?.showMostReacted && !arrange.removed.includes('moments')}
                  hasVodContext={Boolean(payload?.vodId ?? context.vodId)}
                  coverageTier={coverageTier?.coverageTier ?? null}
                  liveMetadata={coverageTier?.liveMetadata ?? null}
                  usualViewers={usualViewers}
                  arrivalNote={arrivalNote}
                />
              ) : null}

              {panelSections?.showMostReacted ? (
                <MostReactedSection
                  payload={displayPayload}
                  backendUrl={backendUrl}
                  sidebarFill={sidebarSnapped}
                  pinnedOffsetSeconds={mostReactedPinOffset}
                  chartMinuteSelection={chartMinuteSelection}
                  onJump={jumpMoment}
                  onAnalytics={openAnalyticsForMoment}
                  onJumpToOffset={jumpToOffset}
                  onAnalyticsAtOffset={openAnalytics}
                  onHighlightOffset={setMostReactedPreviewOffset}
                  onPinOffset={handleMostReactedPin}
                  hasVodContext={Boolean(payload?.vodId ?? context.vodId)}
                />
              ) : panelSections?.showWarming && !starting ? (
                // Warming waits in Top moments' own spot, at its size (board :16411, 2C).
                <WarmingState
                  count={mostReactedHeat?.completedRollupCount ?? 0}
                  offset={payload?.currentOffsetSeconds ?? 0}
                  coverageStart={coverageStart}
                  tracking={payload?.tracking ?? false}
                  coverageTier={coverageTier?.coverageTier}
                />
              ) : null}

              <PanelIslands
                shown={arrange.extras}
                tiles={arrange.tiles}
                payload={displayPayload}
                liveMetadata={coverageTier?.liveMetadata ?? null}
                backendUrl={backendUrl}
                onJump={!arrange.arranging && payload?.vodId && payload.streamId === displayPayload.streamId ? jumpToOffset : undefined}
              />
            </div>
            </>
          ) : null}

          {payload && pulseLiveAccess.state === 'full_live' && !hostedBackend && shouldShowMissedMomentsBanner(payload) ? (
            <CoverageCard
              source={{ ...payload, tracking: payload.tracking }}
              busy={missedBusy}
              refreshed={missedRefreshed}
              job={missedJob}
              lastCheckedAt={coverageLastCheck}
              checkError={coverageCheckError}
              onLoad={() => void loadMissedMoments()}
              onCheckVod={() => void refreshVodStatus()}
              onOpenSettings={openInlineSettings}
              onOpenAnalytics={() => openAnalytics()}
            />
          ) : null}
        </>
      ) : null}

      {isVodPage && !hasRecapPanel && panelSurfaceState !== 'identity_mismatch' ? (
        <VodPulseStatusCard
          vodPulse={vodPulse}
          // A stalled load is reported as an error; never "Loading" beside it.
          loading={vodPulseLoading && !error}
          error={error}
          vodId={context.vodId}
          analyticsHref={resolveStreamAnalyticsHref({
            apiBaseUrl: backendUrl,
            channelLogin: vodPulse?.channelLogin ?? (login.startsWith('__vod__:') ? undefined : login),
            streamId: vodPulse?.streamId,
          }) ?? buildHubAnalyticsUrl(defaultWebAnalyticsBaseUrlForApi(backendUrl))}
          // An orphaned tab can only reload, which the error card above offers.
          busy={retryBusy}
          onRetry={error === EXTENSION_RECONNECT_MESSAGE ? undefined : () => retryLoad(false)}
        />
      ) : null}

      {canRenderPayload && pulseSupported ? (
        <>
          {panelSections?.showRecap && payload ? (
            <LazyStreamRecap
              externalPoint={clipPoint}
              arrivalNote={arrivalNote}
              spikeNote={spikeNote}
              payload={payload}
              backendUrl={backendUrl}
              uiState={recapUiState === 'partial' ? 'ready' : (recapUiState ?? 'ready')}
              isLive={uiIsLive}
              pollError={error ?? null}
              sidebarFill={sidebarSnapped}
              vodPage={isVodPage}
              followVod={isVodPage && payload.vodId === context.vodId}
              onJump={jumpMoment}
              onAnalytics={openAnalyticsForMoment}
              onRequestFullRollups={requestFullTimeline}
              onRetry={() => void refreshPulse()}
            />
          ) : null}

          {notice ? <p className={`pulse-notice pulse-notice-${notice.kind}`}>{notice.text}</p> : null}

          {starting && !streamClips.length ? null : <StreamClipCarousel clips={streamClips} backendUrl={backendUrl} state={streamClipsState} onSelect={selectClip} onRetry={() => void loadTopClip(++topClipRequestRef.current)} />}

          {!isVodPage ? (
          <LazyPastVods
            login={login}
            vodId={context.vodId}
            backendUrl={backendUrl}
            liveStreamId={payload?.streamId}
            isLive={uiIsLive}
            channelOffline={!uiIsLive}
            onOpenFromStart={openStreamStartToLive}
          />
          ) : null}

        </>
      ) : null}

      {awaitingData && !error && !isVodPage ? (
        <>
          {slow ? (
            // Slow at 10 s (board :16411, 1B): a status row on top, Try now on it.
            <div role="status" className="pulse-slow">
              <p><b>{t('Still loading')}</b><span>{t('Taking longer than usual.')}</span></p>
              <button type="button" className="pulse-secondary-btn" aria-busy={retryBusy || undefined} onClick={retryLoad}>
                {t(retryBusy ? 'Trying…' : 'Try now')}
              </button>
            </div>
          ) : null}
          {sidebarBodyOnly && resolvedPlacement === 'sidebar' ? (
            <PulseSidebarSkeleton hostedBackend={hostedBackend} />
          ) : slow ? null : (
            <section className="pulse-state-block">
              <h2 className="pulse-state-title">Loading Pulse</h2>
              <p className="pulse-state-text">
                {hostedBackend
                  ? 'Fetching live analytics from StreamPulse…'
                  : `Waiting for ${backendUrl}…`}
              </p>
            </section>
          )}
        </>
      ) : null}
      <MomentBookmarkToast />
      </MomentBookmarksProvider>
        </div>
      </PanelErrorBoundary>
      </div>
      {!sidebarChatOnly ? (
        <PulseActionBar backendUrl={backendUrl} onOpenSettings={toggleSettings} onSettingsIntent={preloadSettingsWindow} menuOpen={menuOpen && !!SettingsView} onArrange={arrange.open} arranging={arrange.arranging}
          hubInChart={hubInChart && !starting}
          // An unresolved VOD page has only the internal placeholder, which is not a channel: no bookmark.
          onMoments={momentsChannel ? toggleMoments : undefined} onMomentsIntent={preloadMyMoments} momentsOpen={momentsShown}>
          {MyMoments && momentsChannel ? (
            <MyMoments
              open={momentsOpen}
              onClose={closeMoments}
              login={login}
              displayName={coverageTier?.displayName ?? undefined}
              // A VOD page's ask names its VOD, which the worker checks against the tab.
              contextVodId={context.kind === 'vod' && context.vodId && /^\d+$/.test(context.vodId) ? context.vodId : undefined}
              vodId={payload?.vodId ?? undefined}
              vodOriginDeltaSeconds={payload?.vodOriginDeltaSeconds}
              onAllChannels={momentsFramed ? () => showSettings(false, true) : undefined}
            />
          ) : null}
          {arrange.view}
        </PulseActionBar>
      ) : null}
    </section>
    </FrozenWhileHidden>
    {!isVodPage && displayPayload && pulseSupported && pulseLiveAccess.state === 'full_live' ? <PlayerCatchUpSlot {...liveCards(displayPayload)} /> : null}
    {/* The Settings window: a modal dialog straight under Pulse's shadow root, outside the
        panel and its freeze, so the Chat tab, the panel's clip and its blur never touch it. */}
    {SettingsView ? createPortal(
      <SettingsView
        open={menuOpen}
        onClose={closeSettings}
        anchor={shellEl}
        allMoments={settingsAllMoments}
        supporter={settingsSupporter}
        member={member}
        onTryLook={twitchLight ? undefined : setTried}
        // An unresolved VOD page has only the internal placeholder, which is not a channel name.
        channel={login.startsWith('__vod__:') ? undefined : {
          login,
          displayName: coverageTier?.displayName,
          isLive: uiIsLive,
          surface: panelSurfaceState,
        }}
      />,
      portalRoot instanceof Document ? portalRoot.body : portalRoot,
      'pulse-settings-window',
    ) : null}
    </PanelLeavesContext.Provider>
  )
}

const NO_POINTS: readonly LiveHeatPoint[] = []

/**
 * Renders its children, then skips its parent's updates while `hidden`: React
 * keeps the last tree (its state, DOM and effects) and catches up in one render
 * when it is shown again. State inside the tree still updates while hidden, so
 * a Full request's loading state or a count-up still renders; the Full data
 * itself arrives with the catch-up render. mount.tsx hides the host meanwhile.
 * One that starts hidden renders nothing until it is first shown, so it never
 * lays out at 0 px.
 */
const FrozenWhileHidden = memo(
  function FrozenWhileHidden({ hidden, children }: { hidden: boolean; children: ReactNode }) {
    const [shown, setShown] = useState(!hidden)
    if (!hidden && !shown) setShown(true)
    return shown ? <>{children}</> : null
  },
  (_previous, next) => next.hidden,
)

function StreamPulseHeader({
  personalTitle,
  banner,
  afterglow,
  chat,
  stream,
  celebrate,
  replayLead,
  recapLead,
  channel,
  hubHref,
  isLive,
  surfaceState,
  pulseLiveAccess,
  pulseSupported,
  trackBusy,
  autoUpdate,
  sidebarFill = false,
  hideUtilityActions = false,
  hostedBackend = true,
  onAutoUpdateChange,
  onTrack,
  onMini,
  onHide,
  onSupporter,
  onMember,
  liveLead,
  top,
  tried,
}: {
  personalTitle: string
  /** The backdrop style for this channel. It draws behind the header only, and only with Supporter perks. */
  banner: PulseBannerPreference
  /** Afterglow's light, from numbers the panel already shows. */
  afterglow: { perMinute: number; spikeAt?: number }
  /** The live channel whose chat is read on this computer for spikes; unset elsewhere. */
  chat?: string
  /** The live stream, so each spike counts toward its recap once. */
  stream?: string
  /** A Supporter's spike emote for this channel. */
  celebrate?: SpikeEmotePick
  /** Set on a /videos/ replay: the badge reads Replay, never Live or Offline. */
  replayLead?: string
  /** An ended stream's date and length, under its usual badge. */
  recapLead?: string
  /** The channel's name and its streampulse.stream page, first on the line under the title. */
  channel?: { name: string; href: string }
  /** The logo and the panel's name open the Hub. */
  hubHref: string
  isLive: boolean
  surfaceState: PulsePanelSurfaceState
  pulseLiveAccess: import('./resolvePulseLiveAccess.ts').PulseLiveAccessState
  pulseSupported: boolean
  trackBusy: boolean
  autoUpdate: boolean
  sidebarFill?: boolean
  hideUtilityActions?: boolean
  hostedBackend?: boolean
  onAutoUpdateChange: (next: boolean) => void
  onTrack?: () => void
  onMini: () => void
  onHide: () => void
  /** The look being tried in Settings: the title wears its colour. */
  tried?: PanelTryOn | null
  /** Supporter's chip (board supporter-door ★1A); a Supporter, whose crest is already on the title, has none. */
  onSupporter?: () => void
  /** Says whether perks are on, from the check the header already runs. */
  onMember?: (member: boolean) => void
  /** Live: "2h 05m · started 7:00 PM", the nameplate's date line. */
  liveLead?: string
  /** The header's last row (content/top-slot.js); the chat reader and spike come from the header. */
  top?: Omit<TopSlotProps, 'chat' | 'spike'>
}) {
  const headerStyle = sidebarFill ? streamPulseHeaderChromeSidebar : streamPulseHeaderChrome
  const appearance = useSupporterAppearanceDetails()
  const finish = (tried ?? appearance)?.finish ?? null
  const perks = appearance?.perks === true
  // Early access lends the perks, not the membership: Settings keeps calling it Supporter.
  const member = perks && appearance?.early !== true
  useEffect(() => { onMember?.(member) }, [member, onMember])
  const spike = useChatSpike(chat)
  useSpikeTally(chat, stream, spike)
  // Chat's usual speed starts from the panel's last finished minute.
  useEffect(() => { if (chat && afterglow.perMinute) seedChatSpeed(afterglow.perMinute / 60) }, [chat, afterglow.perMinute])
  // Sidebar-filling variants are the same classes with a -full/-sidebar twin.
  const full = sidebarFill ? '-full' : ''
  const trackingPillClass = `pulse-tracking-pill${full}`

  const statusLabel = pulseSurfaceStatusLabel(surfaceState)

  const news = useReleaseNews()
  return (
    <>
    <header
      className="pulse-personal-banner"
      style={headerStyle}
      data-supporter-finish={finish ?? undefined}
      title={finish && member ? 'Pulse Supporter' : undefined}
    >
      {/* Early access keeps the celebration but draws no header light (Aron, 9 Dec). */}
      <PulseBannerBackdrop value={banner} perks={perks} line={member} finish={finish} perMinute={afterglow.perMinute} spikeAt={afterglow.spikeAt} chat={chat} celebrate={celebrate} />
      <div className={sidebarFill ? 'pulse-banner-copy pulse-header-main-sidebar' : 'pulse-banner-copy pulse-header-main'}>
        <StreamPulseTitleBlock
          news={news.chip}
          title={personalTitle || undefined}
          finish={finish}
          tenure={appearance?.tenure}
          early={appearance?.early === true}
          paint={appearance?.paint}
          statusLabel={hostedBackend ? (replayLead != null ? 'Replay' : statusLabel) : 'Local dev API'}
          statusTone={hostedBackend ? (replayLead != null || surfaceState === 'offline_recap' ? 'replay' : isLive && surfaceState !== 'error' && surfaceState !== 'loading' ? 'live' : 'idle') : 'local'}
          lead={replayLead || recapLead || liveLead}
          channel={channel}
          hubHref={hubHref}
        />
      </div>
      <div className={sidebarFill ? 'pulse-header-actions-sidebar' : 'pulse-header-actions'} style={hostedBackend && hideUtilityActions ? { display: 'none' } : undefined}>
        {!pulseSupported && !hostedBackend ? (
          <span className={trackingPillClass}>{NOT_CHARTED_TITLE}</span>
        ) : hostedBackend ? null : pulseLiveAccess === 'full_live' ? (
          <span className={trackingPillClass} aria-label="Tracking this streamer">
            Tracking
          </span>
        ) : onTrack ? (
          <button type="button" className={`pulse-track-streamer${full}`} disabled={trackBusy} onClick={onTrack}>
            {trackBusy ? 'Starting…' : 'Track streamer'}
          </button>
        ) : (
          <span className={trackingPillClass}>{statusLabel}</span>
        )}
        {pulseSupported && !hostedBackend ? (
        <label className={`pulse-auto-update-label${full}`}>
          <span>Auto-updating</span>
          <button
            type="button"
            role="switch"
            aria-checked={autoUpdate}
            className="pulse-auto-update-switch"
            style={{ background: autoUpdate ? '#30b855' : theme.border }}
            onClick={() => onAutoUpdateChange(!autoUpdate)}
          >
            <span className="pulse-auto-update-knob" style={{ left: autoUpdate ? 18 : 2 }} />
          </button>
        </label>
        ) : null}
        <div className={`pulse-header-icons${full}`}>
          {hideUtilityActions ? null : (
            <>

              <button type="button" className={`pulse-header-icon-button${full}`} onClick={onMini} title="Mini mode">Mini</button>
              <button type="button" className={`pulse-header-icon-button${full}`} onClick={onHide} title="Hide overlay">Hide</button>
            </>
          )}
        </div>
      </div>
      {/* Change top holds this spot while the top is edited. Early access keeps the chip: it lends looks, not the membership. */}
      {onSupporter && !member && !top?.editing ? (
        <button type="button" className="pulse-quiet-btn pulse-sup-chip" data-supporter-door="header" aria-label={t('Supporter')} title={t('Supporter')} onClick={onSupporter}>
          <i className="pulse-mark" aria-hidden="true" />{t('Supporter')}
        </button>
      ) : null}
      {top ? <TopSlotHost {...top} chat={chat} spike={spike} /> : null}
    </header>
    {news.card}
    </>
  )
}

/** "2h 05m · started 7:00 PM": a live stream's length and start on the nameplate, as of the last poll. */
export function startedLead(startedAt: string, now = Date.now()): string | undefined {
  const start = Date.parse(startedAt)
  if (!Number.isFinite(start)) return undefined
  const seconds = Math.max(0, Math.floor((now - start) / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${hours ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`} · ${t('started')} ${clockTime(start).replace(' ', '\u00a0')}`
}

/** Answers that retrying cannot change. */
const PERMANENT_VOD_STATES = new Set(['stream_not_collected', 'duration_implausible'])

/** After a stream ends, how many 30 s VOD checks it gets (about 5 visible minutes). */
export const ENDED_VOD_POLL_MAX_CHECKS = 10

/**
 * "Oct 7 · 8h 25m": the replay's own stream, never the live one. No game: the
 * Games played strip is the one place that names games, so the header never
 * names one the recap says it doesn't know. A length over 48 h is not a real
 * stream (see parseExtensionVodPulseResponse) and is left out.
 *
 * `recapSeconds` is the recap's own length for this stream: a stream whose
 * close was recorded hours late (Oct 16 xQc: 19h 43m, a 9h 22m VOD) is cut to
 * where its chat ends, so the header and the recap say the same length.
 */
export function replayLead(vod: ExtensionVodPulseResponse | null, recapSeconds?: number): string {
  return streamLead(vod?.startedAt, recapSeconds != null && recapSeconds > 0 ? recapSeconds : vod?.durationSeconds ?? 0)
}

/** "Nov 17 · 3m": the header's one mention of when a stream ran and for how long. */
export function streamLead(startedAt: string | null | undefined, seconds: number): string {
  const started = Date.parse(startedAt ?? '')
  const hours = Math.floor(seconds / 3600)
  return [
    Number.isFinite(started) ? new Date(started).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '',
    seconds > 0 && seconds <= MAX_VOD_SECONDS ? `${hours ? `${hours}h ` : ''}${Math.floor((seconds % 3600) / 60)}m` : '',
  ].filter(Boolean).join(' · ')
}

/**
 * Every replay state that is not a chart: loading for at most 20 s, then a
 * plain-language reason, Try now and Open in the Hub. Never a dead end. It
 * wears the panel's wait and error card (StateCard, board :16411) but stays a
 * status: a replay still preparing is not an alert.
 */
function VodPulseStatusCard({
  vodPulse,
  loading,
  error,
  vodId,
  analyticsHref,
  busy,
  onRetry,
}: {
  vodPulse: ExtensionVodPulseResponse | null
  loading?: boolean
  error?: string
  vodId?: string | null
  analyticsHref?: string | null
  busy?: boolean
  onRetry?: () => void
}) {
  const state = resolveVodPulseState(vodPulse, error, loading)
  const channel = vodPulse?.channelDisplayName || vodPulse?.channelLogin || t('this channel')
  // A permanent answer gets no Try now: retrying cannot change it.
  const permanent = PERMANENT_VOD_STATES.has(vodPulse?.resolutionState ?? '')
  // Still syncing, or no data yet: a retry this second can't help, so the card
  // says when to look again (the timeout card's way) and Try now stays quiet.
  // Nothing re-checks a replay on its own, so the line never promises that.
  const waiting = state.status === 'syncing' || (state.status === 'missing' && !permanent && vodPulse?.resolutionState !== 'vod_not_found')
  const [title, body] =
    state.status === 'loading'
      ? ['Loading this replay', 'Matching this VOD to the chat we recorded. This usually takes a few seconds; after 20 seconds we stop and tell you why.']
      : state.status === 'syncing'
        ? ['Still preparing this replay', state.reason]
        : state.status === 'missing'
          ? vodPulse?.resolutionState === 'vod_not_found'
            ? ['Twitch doesn’t list this VOD', 'It may be deleted, expired or private.']
            : vodPulse?.resolutionState === 'stream_not_collected'
            ? ['No replay data for this VOD', 'Pulse wasn’t recording this channel’s chat during this stream.']
            : [permanent ? 'No replay data for this VOD' : 'No replay data for this VOD yet', state.reason]
          : state.status === 'error' && state.archiveConflict
            ? ['We couldn’t match this VOD to a recorded stream', t('StreamPulse may not have been following {channel}’s chat when this was streamed, or Twitch hasn’t finished the archive yet.').replace('{channel}', channel)]
            : state.status === 'error'
              ? ['We couldn’t load this replay', state.message]
              : ['Part of this replay has data', 'Open it in the Hub for the whole stream.']
  const text = [body && t(body).replace(/[^.!?…。！？]$/, '$&.'), waiting && t('Try again in a minute.')].filter(Boolean).join(' ')
  const support = [vodId && `vod ${vodId}`, vodPulse?.streamId && `stream ${vodPulse.streamId}`, vodPulse?.resolutionState].filter(Boolean).join(' · ')
  // null: not tried; false: the clipboard refused, so the details are shown to select instead.
  const [copied, setCopied] = useState<boolean | null>(null)

  return (
    <section className="pulse-error-block pulse-vod-state" data-vod-state={state.status} role="status">
      <h3 className="pulse-error-title" data-i={state.status === 'loading' || state.status === 'syncing' ? 'i' : undefined}>{t(title)}</h3>
      <p className="pulse-state-text">{text}</p>
      {state.status === 'loading' ? null : (
        <>
          <div className="pulse-footer-actions">
            {onRetry && !permanent ? <button type="button" className={waiting ? 'pulse-quiet-btn' : 'pulse-secondary-btn'} aria-busy={busy || undefined} onClick={onRetry}>{t(busy ? 'Trying…' : 'Try now')}</button> : null}
            {analyticsHref ? (
              <a href={analyticsHref} target="_blank" rel="noopener noreferrer" className="pulse-quiet-btn">
                {t('Open in the Hub')}<span className="pulse-sr-only"> {t('(opens in a new tab)')}</span><ButtonIcon to="away" />
              </a>
            ) : null}
          </div>
          {state.status === 'error' ? <FeedbackButton area="replay" /> : null}
          {support ? (
            <>
              <button type="button" className="pulse-vod-state-support" onClick={() => void (navigator.clipboard ? navigator.clipboard.writeText(support) : Promise.reject(new Error('no clipboard'))).then(() => setCopied(true), () => setCopied(false))}>
                {t(copied ? 'Support details copied' : copied === false ? 'Couldn’t copy' : 'Copy support details')}
              </button>
              {copied === false ? <code className="pulse-vod-state-code">{support}</code> : null}
            </>
          ) : null}
        </>
      )}
    </section>
  )
}

function StreamClipCarousel({ clips, backendUrl, state, onRetry, onSelect }: { clips: ExtensionClip[]; backendUrl: string; state: 'loading' | 'ready' | 'error'; onRetry: () => void; onSelect: (clip: ExtensionClip) => void }) {
  const rail = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ start: true, end: false })
  const validClips = clips.filter(clip => safeTwitchNavigationUrl(clip.url))
  function updatePosition() {
    const element = rail.current
    if (element) setPosition({ start: element.scrollLeft < 2, end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 2 })
  }
  useEffect(() => {
    const element = rail.current
    if (!element) return
    element.scrollLeft = 0
    updatePosition()
    // A vertical wheel pages the clips a card a notch while the rail can still move that way, and hands
    // the wheel back to the panel at either end. A trackpad swipe and Shift+wheel stay native.
    let pending = 0
    const onWheel = (event: WheelEvent) => {
      if (event.shiftKey || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
      const max = element.scrollWidth - element.clientWidth
      const forward = event.deltaY > 0
      if (max <= 2 || (forward ? element.scrollLeft >= max - 2 : element.scrollLeft <= 2)) {
        pending = 0
        return
      }
      event.preventDefault()
      if (pending !== 0 && (pending > 0) !== forward) pending = 0
      pending += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientWidth : 1)
      if (Math.abs(pending) < 40) return
      pending = 0
      const cards = element.children
      const step = cards.length > 1 ? (cards[1] as HTMLElement).offsetLeft - (cards[0] as HTMLElement).offsetLeft : element.clientWidth * .88
      element.scrollBy({ left: forward ? step : -step, behavior: 'auto' })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    const observer = new ResizeObserver(updatePosition)
    observer.observe(element)
    return () => {
      element.removeEventListener('wheel', onWheel)
      observer.disconnect()
    }
  }, [clips])
  function move(direction: number) {
    const element = rail.current
    if (element) element.scrollBy({ left: direction * element.clientWidth * .88, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  return <section className="pulse-clips-section" aria-label="Top clips from this stream" aria-busy={state === 'loading'}>
    <div className="pulse-clips-header">
      <h3 className="pulse-clips-heading">{t('Top clips')} <span className="pulse-clips-count">{validClips.length || ''}</span></h3>
      <div className="pulse-clips-controls">
        <button type="button" className="pulse-clip-control" aria-label="Refresh stream clips" title="Refresh stream clips" disabled={state === 'loading'} onClick={onRetry}>↻</button>
        {validClips.length > 1 && <>
        <button type="button" className="pulse-clip-control" aria-label="Previous clips" title="Previous clips" disabled={position.start} onClick={() => move(-1)}>←</button>
        <button type="button" className="pulse-clip-control" aria-label="Next clips" title="Next clips" disabled={position.end} onClick={() => move(1)}>→</button>
        </>}
      </div>
    </div>
    {!validClips.length && <p role="status" className="pulse-state-text">{t(state === 'loading' ? 'Loading stream clips...' : state === 'error' ? 'Clips could not be loaded. Try refreshing.' : 'No clips available for this stream yet.')}</p>}
    {state === 'error' ? <FeedbackButton area="clips" /> : null}
    <div ref={rail} className="pulse-clips-rail" role="group" tabIndex={validClips.length ? 0 : -1} aria-label="Stream clips carousel" onScroll={updatePosition}
      onKeyDown={event => { if (event.target === event.currentTarget && ['ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1) } }}>
      {validClips.map(clip => <div key={clip.id}><ClipSpikeCard clip={clip} backendUrl={backendUrl} onSelect={onSelect} /></div>)}
    </div>
  </section>
}

export function ClipSpikeCard({ clip, backendUrl, onSelect }: { clip: ExtensionClip; backendUrl: string; onSelect?: (clip: ExtensionClip) => void }) {
  const duration = formatClipDuration(clip.durationSeconds)
  const views = `${formatNumber(clip.viewCount ?? 0)} view${clip.viewCount === 1 ? '' : 's'}`
  const clipUrl = safeTwitchNavigationUrl(clip.url)
  const thumbnailUrl = safeImageUrl(clip.thumbnailUrl, backendUrl)
  if (!clipUrl) return null
  return (
      <a
        className="pulse-clip-spike-card"
        data-clip-spike-card
        onClick={() => onSelect?.(clip)}
        href={clipUrl}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        aria-label={`${clip.title}, ${views}, opens on Twitch`}
      >
        <div className="pulse-clip-thumb">
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt={clip.title}
              className="pulse-clip-image"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="pulse-clip-image-fallback" />
          )}
          {duration ? <span className="pulse-clip-duration">{duration}</span> : null}
        </div>
        <div className="pulse-clip-body">
          <strong className="pulse-clip-title">{clip.title}</strong>
          <span className="pulse-clip-views">{views}</span>
        </div>
      </a>
  )
}

function SidebarHeaderBar({
  active,
  onChange,
}: {
  active: SidebarTab
  onChange: (tab: SidebarTab) => void
}) {
  const [collapseLabel, setCollapseLabel] = useState('Hide chat panel')
  const [chattersOpen, setChattersOpen] = useState(false)

  useEffect(() => {
    // Twitch's chat buttons, read once a second (G9); not at all in a hidden tab, and at once when it shows again.
    const sync = () => {
      if (document.hidden) return
      setCollapseLabel(readTwitchCollapseLabel())
      setChattersOpen(isTwitchChattersOpen())
    }
    sync()
    const id = window.setInterval(sync, 1000)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  const chattersLabel = chattersOpen && active === 'chat' ? 'Close chatters list' : 'Open chatters list'

  return (
    <div className="pulse-sidebar-header-row">
      <button
        type="button"
        className="pulse-sidebar-header-edge pulse-sidebar-header-edge-wide"
        aria-label={collapseLabel}
        title={collapseLabel}
        onClick={() => {
          clickTwitchCollapseChat()
          window.setTimeout(() => setCollapseLabel(readTwitchCollapseLabel()), 120)
        }}
      >
        <span className="pulse-collapse-icon" aria-hidden="true" />
      </button>
      <PulseSidebarTabs active={active} onChange={onChange} compact />
      <button
        type="button"
        className={`pulse-sidebar-header-edge${chattersOpen ? ' pulse-sidebar-header-edge-active' : ''}`}
        aria-label={chattersLabel}
        aria-pressed={chattersOpen}
        title={chattersLabel}
        onClick={() => {
          // Twitch draws the list in its chat column, so it is only seen on CHAT:
          // from PULSE the button switches tabs and opens the list, never closes it.
          if (active !== 'chat') {
            onChange('chat')
            if (!isTwitchChattersOpen()) toggleTwitchChatters()
          } else {
            toggleTwitchChatters()
          }
          window.setTimeout(() => setChattersOpen(isTwitchChattersOpen()), 120)
        }}
      >
        <span className="pulse-chatters-icon" aria-hidden="true" />
      </button>
    </div>
  )
}

function WarmingState({
  count,
  offset,
  coverageStart = 0,
  tracking = true,
  coverageTier,
}: {
  count: number
  /** The stream's offset now, so the minute being counted fills on its real clock. */
  offset: number
  coverageStart?: number
  tracking?: boolean
  coverageTier?: string
}) {
  const viewerOnly = coverageTierStatusLabel(coverageTier, tracking) === 'Viewer counts only'
  const left = LIVE_HEAT_MIN_COMPLETED_ROLLUPS - count
  // The minute being counted fills with the stream's real minute, then holds
  // full until the minute lands; its start is fixed for that minute.
  const fillDelay = useMemo(() => `-${offset % 60}s`, [count])
  return (
    <PulseSectionCard
      className="pulse-moments-island"
      title={TOP_MOMENTS_TITLE}
      titleAction={(
        <span className="pulse-wm-n" role="status">
          {viewerOnly ? t('Viewer counts only') : left > 0 ? t('{minutes} min to go').replace('{minutes}', String(left)) : null}
        </span>
      )}
    >
      {viewerOnly ? (
        <p className="pulse-wm-tx">Viewer counts may still update, but Pulse isn’t reading this channel’s chat, so there are no moments.</p>
      ) : left < 1 ? (
        // Enough minutes and still nothing stood out: a quiet channel, not a countdown.
        <p className="pulse-wm-tx">{t('No big moments yet.')}</p>
      ) : (
        <div className="pulse-wm">
          <div className="pulse-wm-ticks" style={{ '--d': fillDelay } as CSSProperties} aria-hidden="true">
            {[0, 1, 2, 3, 4].map(i => <i key={i} className={i < count ? 'f' : i === count ? 'c' : undefined} />)}
          </div>
          <p className="pulse-wm-tx">
            {coverageStart > PULSE_STREAM_START_TOLERANCE_SEC ? `Tracking from ${formatMomentOffset(coverageStart)} in. ` : ''}
            Opens after {LIVE_HEAT_MIN_COMPLETED_ROLLUPS} minutes of chat.
          </p>
          <div className="pulse-wm-rows" aria-hidden="true"><i /><i /></div>
        </div>
      )}
    </PulseSectionCard>
  )
}

type PollStore = Pick<LivePollController, 'getSnapshot' | 'subscribe'>
const noPoll = () => () => {}

/**
 * The live poll's own next try, never a second timer: [seconds left, share of
 * the wait left], [0, 0] while it tries, or null when nothing will retry.
 */
function useRetryIn(store?: PollStore): [number, number] | null {
  const snap = useSyncExternalStore(store?.subscribe ?? noPoll, () => store?.getSnapshot())
  const at = snap?.phase === 'retrying' || snap?.phase === 'scheduled' ? snap.nextScheduledAt : null
  const [, tick] = useState(0)
  useEffect(() => {
    if (!at) return
    const id = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [at])
  if (snap?.phase === 'refreshing') return [0, 0]
  if (!at) return null
  const left = Math.max(0, at - Date.now())
  return [Math.ceil(left / 1000), left / (at - (snap!.lastAttemptAt ?? at - left) || 1)]
}

const retryText = ([seconds]: [number, number]) => {
  // The number stays bold wherever a language puts it.
  const [before, after] = t('Trying again in {seconds} s').split('{seconds}')
  return seconds ? <>{before}<b>{seconds}</b>{after}</> : t('Trying now…')
}

/** The header's channel link, only when the channel has a page to open. */
function channelLink(name: string, href: string | null): { name: string; href: string } | undefined {
  return href ? { name, href } : undefined
}

function BackendError({ backendUrl, error, busy, poll, onRetry, onSettings, onBackToChat }: {
  backendUrl: string
  error?: string
  busy: boolean
  poll?: PollStore
  onRetry: () => void
  onSettings: () => void
  /** Shows Chat again for this visit. Absent where there is no Chat tab. */
  onBackToChat?: () => void
}) {
  const retry = useRetryIn(poll)
  // A disconnected tab is not an unreachable backend. Retrying and opening
  // settings both go through the same dead port, so a reload is the only thing
  // worth offering.
  if (error === EXTENSION_RECONNECT_MESSAGE) {
    return (
      <StateCard
        tone="i"
        title={t('StreamPulse updated')}
        text={`${buildChange.note ?? t('Reload this tab to reconnect.')} ${t('Chat keeps working.')}`}
      >
        <ReloadButton />
      </StateCard>
    )
  }
  // A hosted viewer can't fix an outage in Settings, so the second way out is
  // back to chat, as on the Not charted card; the floating panel has no Chat
  // tab, so it keeps Try now alone. An own stack keeps Open settings, since its
  // fix may be the backend URL. The countdown is the live poll's own retry.
  const hosted = isHostedBackendUrl(backendUrl)
  return (
    <StateCard
      title={t('StreamPulse isn’t answering')}
      text={hosted
        ? `${t('Chat and the stream aren’t affected.')} ${t(retry ? 'Pulse comes back on its own.' : 'Try again in a minute.')}`
        : t('No response from {url}.').replace('{url}', backendUrl)}
      after={retry || hosted ? (
        <div className="pulse-retry-in">
          <p>
            <span>{retry ? retryText(retry) : null}</span>
            <FeedbackButton area="panel" />
            {hosted ? (
              <a className="pulse-link-btn" href={STATUS_URL} target="_blank" rel="noopener noreferrer">
                {t('Status')}<span className="pulse-sr-only"> {t('(opens in a new tab)')}</span><ButtonIcon to="away" />
              </a>
            ) : null}
          </p>
          {retry ? <i className="pulse-retry-bar"><i style={{ transform: `scaleX(${retry[1]})` }} /></i> : null}
        </div>
      ) : null}
    >
      <button type="button" className="pulse-secondary-btn" aria-busy={busy || undefined} onClick={onRetry}>{t(busy ? 'Trying…' : 'Try now')}</button>
      {!hosted ? (
        <button type="button" className="pulse-quiet-btn" onClick={onSettings}>{t('Open settings')}<ButtonIcon to="stay" /></button>
      ) : onBackToChat ? (
        <button type="button" className="pulse-quiet-btn" onClick={onBackToChat}>{t('Back to chat')}<ButtonIcon to="stay" /></button>
      ) : null}
    </StateCard>
  )
}

function PulseRefreshError({ error, at, busy, poll, onRetry }: {
  error: string
  /** When the chart on screen last came back clean; 0 when unknown. */
  at: number
  busy: boolean
  poll?: PollStore
  onRetry: () => void
}) {
  const retry = useRetryIn(poll)
  // An orphaned tab keeps its last chart, but Try now goes through a dead port.
  const reconnect = error === EXTENSION_RECONNECT_MESSAGE
  const known = reconnect ? null : formatPulseApiError(error)
  // The site's outage words. A failed refresh doesn't say whether the backend
  // recorded, so the chart is left as it is (Unknown, not "Not recorded").
  return (
    <div className="pulse-refresh-error">
      <p role="status" data-i={known ? undefined : 'p'}>
        {known ?? (at ? t('Live updates paused · showing {time}').replace('{time}', clockTime(at)) : t('Live updates paused'))}
      </p>
      {!reconnect ? <FeedbackButton area="chart" /> : null}
      <div>
        <span>{reconnect ? (buildChange.note ?? t('Reload this tab to reconnect.')) : retry ? retryText(retry) : null}</span>
        {reconnect ? (
          <button type="button" className="pulse-quiet-btn" onClick={reloadPage}>{t('Reload page')}</button>
        ) : (
          <button type="button" className="pulse-quiet-btn" aria-busy={busy || undefined} onClick={onRetry}>{t(busy ? 'Trying…' : 'Try now')}</button>
        )}
      </div>
    </div>
  )
}

function PulseIdentityMismatchPanel({ login, onRetry }: { login: string; onRetry: () => void }) {
  return (
    <PulseSectionCard title="Stream changed" titleTone="muted" className="pulse-identity-mismatch-state">
      <p className="pulse-state-text">
        StreamPulse received data for a different broadcast while refreshing <strong>{login}</strong>. The previous stream was not reused.
      </p>
      <div className="pulse-footer-actions">
        <button type="button" className="pulse-secondary-button" onClick={onRetry}>Refresh current stream</button>
      </div>
    </PulseSectionCard>
  )
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: value >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value)
}

function formatClipDuration(durationSeconds?: number): string | null {
  if (durationSeconds == null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return null
  const total = Math.round(durationSeconds)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return minutes > 0 ? `${minutes}:${String(seconds).padStart(2, '0')}` : `${seconds}s`
}

const styles: Record<string, CSSProperties> = {
  panel: { background: theme.bgCanvas, display: 'flex', flexDirection: 'column', minHeight: 0 },
  panelHidden: { display: 'none' },
  headerTabsShell: { alignItems: 'center', display: 'flex', height: '100%', justifyContent: 'center', width: '100%' },
  miniHost: { display: 'flex', height: '100%', width: '100%' },
  collapsedHost: { display: 'flex', height: '100%', width: '100%' },
}

/** Whether the panel's host carries Twitch's light theme; follows the attribute as Twitch switches. */
function useHostTwitchLight(shell: HTMLElement | null): boolean {
  const [light, setLight] = useState(false)
  useEffect(() => {
    const root = shell?.getRootNode()
    const host = root instanceof ShadowRoot ? root.host : null
    if (!host) return
    const read = () => setLight(host.getAttribute('data-twitch-theme') === 'light')
    read()
    const observer = new MutationObserver(read)
    observer.observe(host, { attributes: true, attributeFilter: ['data-twitch-theme'] })
    return () => observer.disconnect()
  }, [shell])
  return light
}

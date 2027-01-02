import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type SyntheticEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { sessionGamesFold } from './sessionGamesFold.ts'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  mergeRecapMoments,
  momentScoreReasonLabel,
  reactionAnalyticalOffset,
  recapMomentAnalyticalOffset,
  sanitizeReactionMoment,
} from '@streampulse/pulse-core'
import AnalyticsChart, { type AnalyticsViewMode, type SessionChartBarLock } from './analytics/AnalyticsChart.tsx'
import { ChannelUsualPending } from './analytics/StreamWidgets.tsx'
import {
  getAnalyticsLive,
  getAnalyticsStream,
  getAnalyticsStreams,
  getChannelUsual,
  getPulseStreamRecap,
  getReplayHeatmap,
  getStreamGameSegments,
  getStreamMinutesTail,
  getStreamStatus,
  getStreamSummary,
  getSyncStatus,
  startHistoricalSync,
  watchAnalyticsChannel,
  type AnalyticsMinuteRollup,
} from '../api.ts'
import type { AnalyticsStream, AnalyticsStreamDetail, StreamSummaryResponse, SyncStatus } from '../apiTypes.ts'
import type { HeatmapResponse } from '../types/heatmap.ts'
import { useAnalyticsLive, type SessionReadIntervalQuery } from '../hooks/useAnalyticsLive.ts'
import { syncCtaLabel } from '../utils/syncLabel.ts'
import { SESSION_MOMENTS_SHOWN } from '../utils/momentListDisplay.tsx'
import { namesOffset, offsetInStream, parseDeepLinkOffset, rollupAtOffset, rollupOffsetSeconds } from '../utils/momentSelection.ts'
import {
  findNearestHeatmapPoint,
  findNearestRecapMoment,
} from '../utils/selectedMomentMatch.ts'
import {
  classifyStatCards,
  STAT_PLACEHOLDER_MUTED_CLASS,
  type StreamCollectionState,
} from '../utils/statCards.ts'
import {
  isActiveLiveCollectorStream,
  isPlaceholderStreamTitle,
  isSyncPrefetchPlaceholder,
  newerChannelStream,
  resolveChannelActuallyLive,
} from '../utils/analyticsStreamRow.ts'
import { analyticsStreamPathSlug, resolveCanonicalLiveSessionTarget } from '../utils/syncedLiveStream.ts'
import {
  isDateSlugUnresolved,
  recapMatchesStreamIds,
  resolveCanonicalStreamId,
  resolveMatchedStream,
  resolveTargetQueryStreamId,
} from '../utils/streamRouteResolution.ts'
import { buildTwitchVodUrl, resolveAnalyticsVodId, resolveSessionFallbackVodId, resolveVodLinkState } from '../utils/twitchVodUrl.ts'
import { mergeSessionStatusIntoDetail } from '../utils/sessionStatusMerge.ts'
import {
  accumulateMinutesTail,
  awaitingFirstMinute,
  maxRollupOffsetSeconds,
  mergeMinutesTailIntoDetail,
  newestMeasuredMinuteMs,
  nextTailAfterOffset,
  type MinutesTail,
} from '../utils/minutesTailMerge.ts'
import {
  computeRollupChatStats,
  computeRollupViewerStats,
  rollupHasMinuteData,
  rollupsHaveViewerData,
} from './analytics/chartRollupUtils.ts'
import {
  type EmotePlotSelection,
  resolveChartEmoteKeys,
  toggleEmotePlotSelection,
} from '../utils/emotePlotSelection.ts'
import { count, duration, durationFromDetail } from '../utils/consoleFormat.ts'
import { deriveChartGameSegments, gameNameAtOffset } from '../utils/gameSegmentChart.ts'
import { CoverageStartMetaItem, DataQualityButton, formatCoverageLead, resolveCoverageLeadSeconds, StatCard } from './analytics/ConsoleBits.tsx'
import { StreamSidebar } from './analytics/StreamSidebar.tsx'
import { TopEmoteTable } from './analytics/TopEmoteTable.tsx'
import { MomentReviewPanel } from './analytics/MomentReviewPanel.tsx'
import { SessionLifecycleMeta } from './analytics/PastBroadcastBanner.tsx'
import { SessionChannelAvatar } from './analytics/SessionChannelAvatar.tsx'
import { LiveNowTile } from './analytics/LiveNowTile.tsx'
import { RelativeTimeText } from './analytics/RelativeTimeText.tsx'
import { SessionRecapMomentsStrip } from './analytics/SessionRecapMomentsStrip.tsx'
import { MOMENT_RATINGS_MIN, TopRatedMoments } from './analytics/TopRatedMoments.tsx'
import { SessionDataPopover } from './analytics/SessionDataPopover.tsx'
import { sessionSeriesKey } from './analytics/SessionChartToolbar.tsx'
import { SelectedMomentCompactCard } from './analytics/SelectedMomentCompactCard.tsx'
import { hasRecapMomentsAvailable } from '../utils/recapMomentsAvailable.ts'
import { resolveMomentVodJump } from '../utils/selectedMomentDisplay.ts'
import { SyncStatusPanel } from './analytics/SyncStatusPanel.tsx'
import { lookupTwitchChannel } from '../twitchChannelLookup.ts'
import { StreamQualityBanner } from './analytics/StreamQualityBanner.tsx'
import { diagnoseStreamQuality, sessionDataQualityLabel } from '../utils/streamQuality.ts'
import { sessionCanPlay, sessionIsEnded, sessionStreamedLine, sessionVodLine } from '../utils/sessionState.ts'
import { isTerminalSyncPhase, pollSyncUntilDone } from '../utils/syncPolling.ts'
import { buildSessionSignals } from '../signals/buildSessionSignals.ts'
import { SessionSignalTape } from './signals/SessionSignalTape.tsx'
import { AnalyticsConsoleDataSkeleton } from './AnalyticsConsoleDataSkeleton.tsx'
import { SessionInfoToggletip } from './analytics/SessionInfoToggletip.tsx'
import { useSessionColumnFill } from '../hooks/useSessionColumnFill.ts'
import { useOneColumnLayout } from '../hooks/useOneColumnLayout.ts'
import { useGlideFill } from '../hooks/useGlideFill.ts'
import { useConsoleMotion } from '../hooks/useConsoleMotion.ts'
import { minuteDataRecap } from '../utils/minuteDataMoments.ts'
import { SessionMomentsFallbackNotice, SessionMomentsLoading } from './analytics/SessionMomentsStates.tsx'
import { sessionStreamEdges, sessionStripMoments, stripHasReactionCoverage } from '../utils/sessionStripMoments.ts'
import { bestMomentInSpan, momentsInBar, nearestMomentToBar } from '../utils/sessionBarStrip.ts'
import { SESSION_OWNER_SWITCHES } from '../sessionOwnerSwitches.ts'
import {
  momentLinkHref,
  mostUsedEmote,
  newestMinuteMs,
  sessionHeadingDate,
  sessionLengthLabel,
  sessionTimeRange,
  type SessionLayout,
} from '../utils/sessionLayout.ts'
import { CopyMomentLink } from './analytics/CopyMomentLink.tsx'
import { BusiestInRow, SessionTop } from './analytics/SessionTop.tsx'
import { sessionBusiestMinute } from '../utils/sessionBusiestMinute.ts'
// Signal tape styles ship as `@streampulse/analytics-console/session-signal-tape.css`:
// package modules stay CSS-free so plain Node ESM consumers can import them.

type RightPanelTab = 'moments' | 'rated' | 'emotes' | 'status'
const RIGHT_PANEL_TABS: readonly RightPanelTab[] = ['moments', 'emotes', 'status']
/** The session layout v2: Top rated has Status's place; Status's facts open from the header's "Data: Good". */
const RIGHT_PANEL_TABS_V2: readonly RightPanelTab[] = ['moments', 'rated', 'emotes']
const TAB_LABELS: Record<RightPanelTab, string> = { moments: 'Moments', rated: 'Top rated', emotes: 'Emotes', status: 'Status' }

/** d3-v2 session-original: the Moments explainer, behind the (i) beside the tabs. */
const MOMENTS_TIP = 'Biggest chat reactions first.'
const RATED_TIP = `Viewers answer “Real moment?” on each one. A percentage shows from ${MOMENT_RATINGS_MIN} ratings.`

/** (fix, 10-30) VOD-4: the stream list's first, small read; the 100-row read follows it. */
const STREAMS_FIRST_PAGE = 12

/** A first page shorter than its limit is the channel's whole list. A date route reads the 100 rows anyway. */
function firstPageIsWholeList(page: { items?: readonly unknown[] } | null | undefined, dateSlugRoute: boolean): boolean {
  return !dateSlugRoute && Array.isArray(page?.items) && page.items.length < STREAMS_FIRST_PAGE
}

/**
 * A live read's stream has viewer and chat minutes. The hosted live read gives the stream's viewer
 * count but no chat count, so a count it leaves out is judged from the read's own minutes; a count
 * it gives is taken as given.
 */
function liveReadIsMeasured(live: AnalyticsStreamDetail): boolean {
  const stream = live.stream
  if (!stream) return false
  const minutes = (live.rollups ?? []).filter(point => !point.missing)
  const viewers = stream.viewerSamples != null
    ? stream.viewerSamples > 0
    : minutes.some(point => (point.viewerSamples ?? 0) > 0)
  const chat = stream.chatMessages != null
    ? stream.chatMessages > 0
    : minutes.some(point => (point.chatCount ?? 0) > 0)
  return viewers && chat
}

/** (fix, 10-30) CX-2: a live summary is re-read only while its newest measured minute is younger than this. */
const SUMMARY_POLL_STALE_MS = 10 * 60_000

interface HistoryStreamItem {
  streamId?: string
  id?: string
  displayName?: string
  title?: string
  category?: string
  startedAt?: string
  endedAt?: string | null
  avgViewers?: number
  peakViewers?: number
  viewerSamples?: number
  chatMessages?: number
  vodId?: string
  videoId?: string
}

function maxDefinedCount(...values: Array<number | undefined>): number | undefined {
  const defined = values.filter((value): value is number => value !== undefined)
  return defined.length > 0 ? Math.max(...defined) : undefined
}

export interface AnalyticsConsoleProps {
  mode?: 'public' | 'local' | string
  showGameSegments?: boolean
  /** Opt into stream-rail and chart-focus controls. Package consumers remain unchanged by default. */
  enableLayoutControls?: boolean
  /** Stage optional heatmap/sync detail after core session content. */
  layer2LoadMode?: 'eager' | 'staged'
  /** When true, use lg breakpoint for 3-col layout (portal Figma shell already consumes sidebar width). */
  shellNested?: boolean
  /** 2 when the host page already has its own h1 above the console (a reviewed recap's summary). */
  headingLevel?: 1 | 2
  /** Replace the console when a historical session is missing and the host has its own content. */
  missingSessionFallback?: ReactNode
  /** Enable sync / re-sync CTAs (local dev portal; hosted waits for API-008 rate limits). */
  enableSyncActions?: boolean
  buildSessionPath?: (login: string, streamId: string) => string
  buildChannelPath?: (login: string) => string
  /**
   * Where "Suggest a channel" goes on a channel StreamPulse has not recorded.
   * By default the site's /feedback page; a host whose feedback form is not open
   * can point it straight at its public Discord instead (an outside link).
   */
  suggestChannel?: { href: string; label: string }
  /** Host's own line on the "hasn't recorded" panel: the channels it has with nearly that name. */
  renderClosestChannels?: (login: string) => ReactNode
  /** Host-owned actions for an explicitly selected minute on a resolved stream. */
  renderSelectedMomentActions?: (moment: { login: string; streamId: string; offsetSeconds: number; at?: number; chatPerMin?: number; emotesPerMin?: number; category?: string; label?: string }) => ReactNode
  /**
   * The session page's layout. 'v2' is the session review's ★ picks (the portal's VITE_PUBLIC_SESSION_LAYOUT): the
   * date in the heading, one time range, four totals, short stream titles, the top 3 by chat a minute, a Copy link on
   * the picked minute. The default is the page as shipped.
   */
  sessionLayout?: SessionLayout
  /** Reads what this channel's chat usually does on a live stream, for the widgets under its graph. Off: no request. */
  showChannelUsual?: boolean
  /** Told the session's stream once it loads (and null when there is none), so the host can title its page. */
  onSessionStream?: (stream: { streamId?: string; login?: string; startedAt?: string } | null) => void
}

function defaultSessionPath(login: string, streamId: string): string {
  return `/analytics/${encodeURIComponent(login)}/${encodeURIComponent(streamId)}`
}

/** A session URL may name any stream ID; only the returned stream can prove ownership. */
function streamBelongsToChannel(detail: AnalyticsStreamDetail, channelLogin: string): boolean {
  const requested = channelLogin.trim().toLowerCase()
  const owner = detail.stream?.login?.trim().toLowerCase()
  const responseChannel = detail.channel?.trim().toLowerCase()
  return Boolean(requested && owner === requested && (!responseChannel || responseChannel === requested))
}

/**
 * The live frame's own archive id comes without verified archive timing, so the stand-in drops it.
 * List-row and recap archive fallbacks still apply, as on the direct route.
 */
function withoutUnverifiedArchive(detail: AnalyticsStreamDetail): AnalyticsStreamDetail {
  return {
    ...detail,
    vodId: undefined,
    vodAlignSeconds: undefined,
    vodDurationSeconds: undefined,
    stream: detail.stream ? { ...detail.stream, vodId: undefined } : detail.stream,
    availability: detail.availability ? { ...detail.availability, vodId: undefined } : detail.availability,
  }
}

function defaultChannelPath(login: string): string {
  return `/analytics/${encodeURIComponent(login)}`
}

// ★6A (session motion board 14 Dec): Hide streams / Show streams and Focus chart glide. The streams list, the chart,
// Moments and the buttons slide and resize to their new places over 260 ms with the browser's View Transitions
// (sp-session-page.css). Desktop only, as the buttons are; reduced motion, a phone or a browser without View
// Transitions: the columns jump, as before. Each part is named only for the transition, on its first match in this
// console, so no name is ever doubled.
const LAYOUT_GLIDE: ReadonlyArray<readonly [string, string]> = [
  ['.ssp-sl', 'ssp-glide-streams'],
  ['.sc-chart-root', 'ssp-glide-chart'],
  ['.ssr', 'ssp-glide-moments'],
  ['.ssp-acts', 'ssp-glide-actions'],
]
let layoutGlideSeq = 0

function glideLayout(from: Element, change: () => void, motionEnabled: boolean): void {
  const doc = document as Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } }
  const shell = from.closest<HTMLElement>('[data-analytics-console-shell]')
  const desktop = typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1280px)').matches
  if (!motionEnabled || !desktop || !shell || typeof doc.startViewTransition !== 'function') {
    change()
    return
  }
  const name = (on: boolean) => {
    for (const [selector, glide] of LAYOUT_GLIDE) {
      const el = shell.querySelector<HTMLElement>(selector)
      if (!el) continue
      if (on) el.style.setProperty('view-transition-name', glide)
      else el.style.removeProperty('view-transition-name')
    }
  }
  const seq = ++layoutGlideSeq
  const root = document.documentElement
  name(true)
  root.setAttribute('data-ssp-glide', '')
  const glide = doc.startViewTransition(() => {
    flushSync(change)
    name(true)
  })
  void glide.finished.catch(() => undefined).then(() => {
    // a second click inside the glide starts its own: only the last one clears the names
    if (seq !== layoutGlideSeq) return
    name(false)
    root.removeAttribute('data-ssp-glide')
  })
}

// ★7A (session motion board 14 Dec): after a switch to another stream, the page comes in from its grey placeholders
// in reading order: the stats, the chart 60 ms later, then Moments and the streams list at 120 ms, each a 200 ms fade
// with a 4 px rise, and the viewers line draws in from the left over 500 ms with the chart.
const REVEAL_EASE = 'cubic-bezier(.16, 1, .3, 1)'

function revealSession(shell: HTMLElement): void {
  const rise = (el: Element | null, delay: number) => {
    if (!(el instanceof HTMLElement) || typeof el.animate !== 'function') return
    el.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 200, delay, easing: REVEAL_EASE, fill: 'backwards' })
  }
  rise(shell.querySelector('[data-session-stat-row]'), 0)
  rise(shell.querySelector('.sc-chart-root'), 60)
  rise(shell.querySelector('.ssr'), 120)
  rise(shell.querySelector('.ssp-sl'), 120)
  // the chart draws its lanes a frame after its box
  requestAnimationFrame(() => {
    const line = shell.querySelector('svg.spc-svg g.spc-lane-area[data-lane="viewers"], svg.spc-svg g.spc-line-viewers')
    if (!(line instanceof SVGElement) || typeof line.animate !== 'function') return
    line.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 500, delay: 44, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'backwards' })
  })
}

export function AnalyticsConsole({
  mode = 'public',
  showGameSegments = true,
  enableLayoutControls = false,
  layer2LoadMode = 'eager',
  shellNested = false,
  headingLevel = 1,
  missingSessionFallback,
  enableSyncActions = false,
  buildSessionPath = defaultSessionPath,
  buildChannelPath = defaultChannelPath,
  suggestChannel,
  renderClosestChannels,
  renderSelectedMomentActions,
  sessionLayout = 'shipped',
  showChannelUsual = false,
  onSessionStream,
}: AnalyticsConsoleProps = {}) {
  const layoutV2 = sessionLayout === 'v2'
  // One h1 per page: under a reviewed recap's summary the session heading is a level below it.
  const SessionHeading = headingLevel === 2 ? 'h2' : 'h1'
  const navigate = useNavigate()
  const location = useLocation()
  const { login = '', streamId = '' } = useParams<{ login: string; streamId?: string }>()
  const channelLogin = login.trim().toLowerCase()
  const isHistoricalRoute = Boolean(streamId)
  const isLiveRoute = !streamId
  /** Layer 2 (games, recap, heatmap, summary, sync detail) only on explicit session routes. */
  const layer2Enabled = isHistoricalRoute

  const [emotePlotSelection, setEmotePlotSelection] = useState<EmotePlotSelection>('auto')
  const [selectedRollup, setSelectedRollup] = useState<AnalyticsMinuteRollup | null>(null)
  const [selectedAnchorOffsetSeconds, setSelectedAnchorOffsetSeconds] = useState<number | null>(null)
  // G1 (11-13): a moment card's Play; the details player starts at the moment's lead-in (a new token per press)
  const [playRequest, setPlayRequest] = useState<{ offsetSeconds: number; token: number } | null>(null)
  // R1 (11-13): the Moments tab's Try again for a failed or empty recap
  const [recapRetry, setRecapRetry] = useState<'idle' | 'retrying' | 'failed'>('idle')
  const [previewRollup, setPreviewRollup] = useState<AnalyticsMinuteRollup | null>(null)
  const [previewOffsetSeconds, setPreviewOffsetSeconds] = useState<number | null>(null)
  const [viewMode, setViewMode] = useState<AnalyticsViewMode>('overview')
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('moments')
  const [streamsVisible, setStreamsVisible] = useState(true)
  const [chartFocused, setChartFocused] = useState(false)
  const { motionEnabled } = useConsoleMotion()
  const [heatmapEngagedStreamId, setHeatmapEngagedStreamId] = useState<string | null>(null)
  const [syncEngagedStreamId, setSyncEngagedStreamId] = useState<string | null>(null)
  const [stagedIdleStreamId, setStagedIdleStreamId] = useState<string | null>(null)
  const [syncedOnlyFilter, setSyncedOnlyFilter] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [syncNotice, setSyncNotice] = useState<string | null>(null)
  const [liveSyncStatus, setLiveSyncStatus] = useState<SyncStatus | null>(null)
  const [lastRefreshedAt, setLastRefreshedAt] = useState<number | null>(null)
  const appliedDeepLinkKey = useRef<string | null>(null)
  // The link that waits for a minute a stream still going has not reached in this read.
  const waitingDeepLinkKey = useRef<string | null>(null)
  // The time the address picked, until the address stops naming one.
  const linkedOffset = useRef<number | null>(null)
  const momentsPanelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setSelectedRollup(null)
    setSelectedAnchorOffsetSeconds(null)
    setPlayRequest(null)
    setRecapRetry('idle')
    setPreviewRollup(null)
    setPreviewOffsetSeconds(null)
    setLastRefreshedAt(null)
    setEmotePlotSelection('auto')
    setViewMode('overview')
    setSyncing(false)
    setSyncError(null)
    setSyncNotice(null)
    setLiveSyncStatus(null)
    setChartFocused(false)
    setHeatmapEngagedStreamId(null)
    setSyncEngagedStreamId(null)
    setStagedIdleStreamId(null)
  }, [channelLogin, streamId, layer2LoadMode])

  useEffect(() => {
    if (!channelLogin || !isLiveRoute) return
    watchAnalyticsChannel(channelLogin).catch(() => undefined)
  }, [channelLogin, isLiveRoute])

  // Session routes own their explicit target. They must not keep an unrelated
  // channel-live request running in the background.
  const liveQuery = useAnalyticsLive(channelLogin, {
    enabled: Boolean(channelLogin && isLiveRoute),
  })
  const isDateSlugRoute = isHistoricalRoute && /^\d{4}-\d{2}-\d{2}$/.test(streamId)
  // (fix, 10-30) VOD-4: the list loads in two reads. The first 12 rows render
  // at once; the 100-row read (slow on a busy channel) follows with them as its
  // placeholder and then replaces them. Only the 100-row read resolves a date
  // slug, which must see every stream of that day, so a date route starts it
  // straight away. VOD-7: neither read refetches on a tab return (each one cost
  // the full read again); the channel route still polls the 100 rows.
  const queryClient = useQueryClient()
  // A host with a stand-in for a missing session (a reviewed recap above a stream whose data
  // expired) holds the list and games reads until the session read answers with a session or
  // fails other than as missing: an expired stream shows only the stand-in. Numeric routes only;
  // any other slug needs the list to name its stream.
  const sessionReadState = queryClient.getQueryState<AnalyticsStreamDetail | null>(['analytics-console-detail', streamId, channelLogin])
  const sessionReadKnown = sessionReadState?.data != null
    || (sessionReadState?.status === 'error' && (sessionReadState.error as { status?: number } | null)?.status !== 404)
  const holdForSessionRead = missingSessionFallback != null
    && isHistoricalRoute
    && /^\d+$/.test(streamId)
    && !sessionReadKnown
    && liveQuery.data?.stream?.streamId !== streamId
  const streamsFirstPageQuery = useQuery({
    queryKey: ['analytics-console-streams', channelLogin, STREAMS_FIRST_PAGE],
    queryFn: () => getAnalyticsStreams(channelLogin, STREAMS_FIRST_PAGE),
    enabled: Boolean(channelLogin && !holdForSessionRead),
    staleTime: 30_000,
    // A short list has no 100-row read to poll, so the channel route polls these rows instead.
    refetchInterval: query => (isLiveRoute && firstPageIsWholeList(query.state.data, isDateSlugRoute) ? 30_000 : false),
    refetchOnWindowFocus: false,
  })
  // A first page shorter than its limit is the whole list: no 100-row read follows it.
  const firstPageWholeList = firstPageIsWholeList(streamsFirstPageQuery.data, isDateSlugRoute)
  const streamsQuery = useQuery({
    queryKey: ['analytics-console-streams', channelLogin, 100],
    // A bounded recent channel list (limit 100). It powers both the sidebar and
    // the history used for date-slug resolution.
    queryFn: () => getAnalyticsStreams(channelLogin, 100),
    enabled: Boolean(channelLogin && !holdForSessionRead && !firstPageWholeList && (streamsFirstPageQuery.isFetched || isDateSlugRoute)),
    placeholderData: streamsFirstPageQuery.data,
    staleTime: 30_000,
    refetchInterval: isLiveRoute ? 30_000 : false,
    refetchOnWindowFocus: false,
  })
  const streamsFullListLoaded = firstPageWholeList || (Boolean(streamsQuery.data) && !streamsQuery.isPlaceholderData)
  // What the sidebar lists: the first page while it is the whole list (it is the
  // read that polls, so a one-off 100-row read never freezes the list), else the
  // 100 rows once loaded, else the first page (the placeholder, and still after a
  // failed 100-row read).
  const streamsData = firstPageWholeList ? streamsFirstPageQuery.data : (streamsQuery.data ?? streamsFirstPageQuery.data)
  // Refresh and a sync read the list the sidebar shows.
  const refetchStreams = firstPageWholeList ? streamsFirstPageQuery.refetch : streamsQuery.refetch
  // Only the first page is known and more rows may exist; a first page shorter
  // than its limit is the whole list.
  const streamsPartial = !streamsFullListLoaded
    && (streamsFirstPageQuery.data?.items?.length ?? 0) >= STREAMS_FIRST_PAGE

  // historyItems are derived from the same streams response (no second network
  // call). resolveTargetQueryStreamId only reads streamId/id/startedAt.
  const historyItems = useMemo<HistoryStreamItem[] | undefined>(() => {
    const items = streamsData?.items ?? []
    if (items.length === 0) return undefined
    return items.map((item) => ({
      streamId: item.streamId,
      id: item.streamId,
      displayName: item.displayName ?? item.login,
      title: item.title,
      category: item.category,
      startedAt: item.startedAt,
      endedAt: item.endedAt,
      peakViewers: item.peakViewers,
      viewerSamples: item.viewerSamples,
      chatMessages: item.chatMessages,
      vodId: item.vodId,
    }))
  }, [streamsData?.items])
  // A never-loaded query returns to "pending" on every refetch (TanStack v5). Judge the
  // list by whether it has failed, so polls and retries of a failed list keep the
  // failure on screen instead of flashing a loading state.
  // (fix, 10-30) VOD-4: the 100-row read decides: the sidebar fails only with no
  // rows at all, and a date slug waits for (or fails with) the full list.
  const streamsFullListFailed = !streamsFullListLoaded && streamsQuery.errorUpdateCount > 0
  const streamsListFailed = !streamsData && streamsFullListFailed
  const listsLoading = Boolean(channelLogin) && !streamsFullListLoaded && !streamsFullListFailed
  const sidebarListLoading = Boolean(channelLogin) && !streamsData && !streamsListFailed

  const sidebarStreams = useMemo(() => {
    const local = streamsData?.items ?? []
    const historyItemsList = historyItems ?? []
    const mappedHistory: AnalyticsStream[] = historyItemsList
      .map((s) => ({
        streamId: s.streamId ?? s.id ?? '',
        login: channelLogin,
        displayName: s.displayName ?? channelLogin,
        title: s.title,
        category: s.category || 'Live',
        startedAt: s.startedAt || '',
        endedAt: s.endedAt || '',
        currentViewers: 0,
        avgViewers: s.avgViewers,
        peakViewers: s.peakViewers,
        viewerSamples: s.viewerSamples,
        chatMessages: s.chatMessages,
        vodId: s.vodId ?? s.videoId,
      }))
      .filter((s) => s.streamId)

    const historyById = new Map(mappedHistory.map((s) => [s.streamId, s]))
    const merged = local.map((item) => {
      const history = historyById.get(item.streamId)
      if (!history) return item
      return {
        ...item,
        startedAt: history.startedAt || item.startedAt,
        endedAt: history.endedAt || item.endedAt,
        title: history.title || item.title,
        category: history.category || item.category,
        avgViewers: (item.avgViewers ?? 0) > 0 ? item.avgViewers : history.avgViewers,
        peakViewers: (item.peakViewers ?? 0) > 0 ? item.peakViewers : history.peakViewers,
        viewerSamples: maxDefinedCount(item.viewerSamples, history.viewerSamples),
        chatMessages: maxDefinedCount(item.chatMessages, history.chatMessages),
        vodId: item.vodId?.trim() || history.vodId,
      }
    })
    const localIds = new Set(merged.map((s) => s.streamId))
    for (const s of mappedHistory) {
      if (!localIds.has(s.streamId)) merged.push(s)
    }
    return merged
      .filter((s) => !isSyncPrefetchPlaceholder(s))
      .sort((a, b) => {
        const aTime = a.startedAt ? Date.parse(a.startedAt) : 0
        const bTime = b.startedAt ? Date.parse(b.startedAt) : 0
        return bTime - aTime
      })
  }, [streamsData?.items, historyItems, channelLogin])

  const matchedStream = useMemo(() => {
    if (!streamId) return undefined
    // (fix, 10-30) VOD-4: a date names its stream from the full list only; the
    // first 12 rows can hold one of that day's two streams.
    return resolveMatchedStream(streamId, sidebarStreams, streamsFullListLoaded ? sidebarStreams : [])
  }, [streamId, sidebarStreams, streamsFullListLoaded])

  const targetQueryStreamId = useMemo(() => {
    if (isLiveRoute) {
      return liveQuery.data?.stream?.streamId || streamsData?.items?.[0]?.streamId || ''
    }
    const resolved = resolveTargetQueryStreamId(
      streamId,
      matchedStream,
      streamsFullListLoaded ? historyItems : undefined,
      listsLoading,
    )
    return resolved ?? ''
  }, [
    isLiveRoute,
    streamId,
    matchedStream,
    historyItems,
    streamsFullListLoaded,
    listsLoading,
    liveQuery.data?.stream?.streamId,
    streamsData?.items,
  ])

  const sessionResolving = Boolean(
    isHistoricalRoute && listsLoading && /^\d{4}-\d{2}-\d{2}$/.test(streamId),
  )
  // A failed list cannot show that a date has no stream: report a failed load, not "not found".
  const dateAliasListFailed = Boolean(
    isHistoricalRoute && streamsFullListFailed && /^\d{4}-\d{2}-\d{2}$/.test(streamId),
  )
  const unresolvedSessionAlias = Boolean(
    isHistoricalRoute && !dateAliasListFailed && isDateSlugUnresolved(streamId, matchedStream, listsLoading),
  )

  // Only a resolved live payload can prove that a historical route points at
  // the active broadcast. The stream list is ordered by recency, not liveness;
  // treating its first row as live suppresses the historical detail query for
  // ended sessions (and leaves the page stuck on an empty live frame).
  const liveActiveStreamId = liveQuery.data?.stream?.streamId || ''
  const liveFrameMatchesTarget = Boolean(
    isHistoricalRoute
    && targetQueryStreamId
    && liveActiveStreamId
    && targetQueryStreamId === liveActiveStreamId,
  )
  // A date-slug redirect can resolve to the session that the live query already
  // owns. Reuse that payload instead of starting a second historical detail /
  // minutes waterfall for the same stream id, but only while it is confirmed live.
  const currentLiveTarget = liveFrameMatchesTarget && resolveChannelActuallyLive(liveQuery.data)
  // A historical page can still have a fresh live answer after leaving the channel page. Its own
  // "Ended" or "Unknown" verdict describes the open stream only. Never infer live from list order.
  const [, refreshLiveEvidence] = useState(0)
  const liveUpdatedAt = liveQuery.dataUpdatedAt
  useEffect(() => {
    if (!layoutV2 || !isHistoricalRoute || liveFrameMatchesTarget) return
    const remaining = liveUpdatedAt + 30_000 - Date.now()
    if (remaining <= 0) return
    const timer = window.setTimeout(() => refreshLiveEvidence(n => n + 1), remaining + 1)
    return () => window.clearTimeout(timer)
  }, [layoutV2, isHistoricalRoute, liveFrameMatchesTarget, liveUpdatedAt])
  const otherLiveStream = layoutV2 && isHistoricalRoute && !liveFrameMatchesTarget && liveQuery.data
    && liveQuery.dataUpdatedAt > Date.now() - 30_000
    && streamBelongsToChannel(liveQuery.data, channelLogin)
    && resolveChannelActuallyLive(liveQuery.data, sidebarStreams)
    && !sidebarStreams.some(row => row.streamId === liveActiveStreamId && row.lifecycleState === 'confirmed_ended')
  // (fix, 10-30) CX-3: the live tail starts from the session's newest minute, so
  // a live session read before its first minute (it just went live, or its
  // minutes read failed) is read again every 30 s until one exists. Judged on
  // the query's own data, since the status merge drops `liveDvrState`. It stops
  // when the stream ends or a newer one replaces it, after 20 more reads (focus and
  // Refresh data still work) and while the tab is hidden.
  const firstMinutePoll = (query: SessionReadIntervalQuery): number | false =>
    query.state.dataUpdateCount + query.state.errorUpdateCount <= 20
    && awaitingFirstMinute(query.state.data, sidebarStreams)
      ? 30_000
      : false
  // (fix, 10-30) After the channel route redirects here the page reads that live
  // frame, whose query above is enabled only on the channel route: with no other
  // observer it never refreshed, not even on a tab return. Observe it here as a
  // session read opened directly is refreshed: on focus, and every 30 s only
  // while it waits for its first minute. Once a minute exists the live tail
  // below keeps the minutes moving.
  useAnalyticsLive(channelLogin, {
    enabled: Boolean(channelLogin && currentLiveTarget),
    refetchInterval: firstMinutePoll,
  })
  // An ended stream reached from the channel page: the live frame has no per-minute
  // emote names and no verified archive timing, so the session read still runs. The
  // frame (when it belongs to this channel) stands in only if that read fails or
  // finds nothing.
  const liveStandInFrame = liveFrameMatchesTarget && !currentLiveTarget && liveQuery.data
    && streamBelongsToChannel(liveQuery.data, channelLogin)
    ? liveQuery.data
    : undefined
  const liveStandIn = useMemo(
    () => (liveStandInFrame ? withoutUnverifiedArchive(liveStandInFrame) : undefined),
    [liveStandInFrame],
  )

  // The status, summary and recap reads, defined once: the session read starts them as it
  // answers (below), and their queries further down take over the same requests.
  const statusRead = (id: string) => ({
    queryKey: ['analytics-console-status', id, channelLogin],
    queryFn: async () => {
      if (!id) return null
      const status = await getStreamStatus(id)
      // When the status endpoint is unavailable (returns null — e.g. unregistered
      // hosted route or local routes), don't re-fetch a sparse detail: the full
      // detail is already loaded by historicalDetailQuery and statusMerged simply
      // falls back to baseDetail.
      return status ?? null
    },
    staleTime: 30_000,
    retry: 1,
  })
  const summaryRead = (id: string) => ({
    queryKey: ['analytics-console-summary', id, channelLogin],
    queryFn: async ({ queryKey }: { queryKey: readonly unknown[] }) => (await getStreamSummary(id, channelLogin))
      ?? queryClient.getQueryData<StreamSummaryResponse | null>(queryKey)
      ?? null,
    staleTime: 30_000,
  })
  const recapRead = (id: string) => ({
    queryKey: ['analytics-console-recap', id],
    queryFn: () => getPulseStreamRecap(id),
    staleTime: 120_000,
    retry: 1,
  })

  const historicalDetailQuery = useQuery({
    queryKey: ['analytics-console-detail', targetQueryStreamId, channelLogin],
    queryFn: async ({ queryKey }) => {
      if (!targetQueryStreamId) return null
      const previous = queryClient.getQueryData<AnalyticsStreamDetail | null>(queryKey)
      const firstRead = previous === undefined
      // First load is always full timeline; status polls merge via statusQuery below.
      const session = await getAnalyticsStream(targetQueryStreamId, { sparse: false, channel: channelLogin })
      // The API may ignore `channel` for an explicit stream ID. Never render a
      // different creator's title, measurements, or moments under this URL.
      const owned = session && streamBelongsToChannel(session, channelLogin) ? session : null
      // A later read whose minutes failed must not blank the chart on screen: keep the last whole read.
      if (owned?.minutesReadFailed && previous?.rollups?.some(rollupHasMinuteData)) return previous
      // The first answer with a session starts the reads its queries would start once the page
      // has drawn it, so a slow phone is not waiting on that draw. A missing session starts none.
      if (owned && firstRead) {
        void queryClient.prefetchQuery(statusRead(targetQueryStreamId))
        if (layer2Enabled && (owned.rollups?.some(rollupHasMinuteData) || owned.stream?.streamId)) {
          void queryClient.prefetchQuery(summaryRead(targetQueryStreamId))
          void queryClient.prefetchQuery(recapRead(targetQueryStreamId))
        }
      }
      return owned
    },
    enabled: Boolean(
      channelLogin
      && targetQueryStreamId
      && isHistoricalRoute
      && !unresolvedSessionAlias
      && !currentLiveTarget,
    ),
    staleTime: 30_000,
    refetchInterval: firstMinutePoll,
    // A confirmed-ended broadcast cannot change; re-downloading every minute on
    // each tab return is pure cost. Unconfirmed sessions keep the focus refresh.
    refetchOnWindowFocus: query => (query.state.data as AnalyticsStreamDetail | null | undefined)?.stream?.lifecycleState !== 'confirmed_ended',
  })

  const detailQuery = isLiveRoute || currentLiveTarget ? liveQuery : historicalDetailQuery
  // Until the session read first answers, the page loads as it does when opened directly (chart
  // skeleton, meta slot held): showing the frame first would move the page when the read lands.
  const sessionReadFirstAnswerOut = historicalDetailQuery.isPending
    && historicalDetailQuery.errorUpdatedAt === 0
    && historicalDetailQuery.fetchStatus !== 'idle'
  // What the page shows: the read that owns the detail, else the live frame standing in for it
  // when that read failed or found nothing.
  const shownDetail: AnalyticsStreamDetail | undefined = detailQuery.data
    ?? (sessionReadFirstAnswerOut ? undefined : liveStandIn)
  // A date alias can reuse the live query rather than historicalDetailQuery.
  // Apply the same ownership check to that route before any session data renders.
  const detailOwnershipMismatch = Boolean(
    isHistoricalRoute && shownDetail && !streamBelongsToChannel(shownDetail, channelLogin),
  )
  const baseDetail = detailOwnershipMismatch ? undefined : shownDetail
  // (fix, 10-30) GP-3: a stream whose channel list holds a newer stream for the
  // same channel is over, whatever its row says (the backend left 316705728883
  // open with the channel's current viewers). It gets no live polls, live
  // wording or "recording" notes.
  const streamSuperseded = Boolean(newerChannelStream(baseDetail?.stream, sidebarStreams))

  const statusReadEnabled = Boolean(isHistoricalRoute && targetQueryStreamId && baseDetail)
  const statusQuery = useQuery({
    ...statusRead(targetQueryStreamId),
    enabled: statusReadEnabled,
    refetchInterval: (query) => {
      const failureCount = query.state.errorUpdateCount ?? 0
      const backoff = Math.min(120_000, 30_000 * Math.max(1, 2 ** Math.min(failureCount, 2)))
      const data = query.state.data as {
        availability?: { vodState?: string; liveDvrState?: string }
        state?: string
      } | null
      const mergedState = (data?.state ?? baseDetail?.state ?? '').toLowerCase()
      const vod = (data?.availability?.vodState ?? baseDetail?.availability?.vodState ?? '').toLowerCase()
      const liveDvr = (data?.availability?.liveDvrState ?? baseDetail?.availability?.liveDvrState ?? '').toLowerCase()
      if (vod === 'linked' || vod === 'terminal' || vod === 'unavailable') return false
      // (fix, 10-30) GP-3: no live-rate polling for a superseded stream.
      if (!streamSuperseded && (baseDetail?.stream?.lifecycleState
        ? baseDetail.stream.lifecycleState === 'confirmed_live'
        : mergedState === 'live' || liveDvr === 'live')) return backoff
      if (vod === 'pending_live' || vod === 'resolving' || vod === 'request_failed') return backoff
      return false
    },
  })

  const statusMerged = useMemo(() => {
    if (!baseDetail) return undefined
    if (!statusQuery.data) return baseDetail
    return mergeSessionStatusIntoDetail(baseDetail, statusQuery.data as Parameters<typeof mergeSessionStatusIntoDetail>[1])
  }, [baseDetail, statusQuery.data])

  // (fix, 10-30) GP-3: judged against the channel list, so a superseded stream
  // stops the tail and games polls below.
  const sessionIsLive = resolveChannelActuallyLive(statusMerged, sidebarStreams)
  // The first 12 rows can take several seconds, and the live picture waited for
  // them. A live stream whose list has not answered asks for the channel's newest
  // row alone, which is quick and enough to show that no newer stream replaced it.
  const newestStreamQuery = useQuery({
    queryKey: ['analytics-console-newest-stream', channelLogin],
    queryFn: () => getAnalyticsStreams(channelLogin, 1),
    enabled: Boolean(channelLogin && sessionIsLive && sidebarStreams.length === 0),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  })

  // (fix, 10-30) VOD-1: each tail poll asks after the newest minute already
  // merged and folds its rows into the tail read since the session read, so the
  // plot, tiles and table advance. The key names that session read (its read
  // time): a fresh read starts a fresh tail. Every poll used to ask after the
  // session read's edge, re-downloading up to 120 minutes (VOD-6), and the rows
  // reached the chart series only.
  const liveTailReadAt = baseDetail?.updatedAt ?? 0
  const minutesTailQuery = useQuery({
    queryKey: ['analytics-console-minutes-tail', targetQueryStreamId, liveTailReadAt],
    queryFn: async ({ queryKey }) => {
      const previous = queryClient.getQueryData<MinutesTail | null>(queryKey) ?? null
      const afterOffset = nextTailAfterOffset(statusMerged, previous)
      if (!targetQueryStreamId || afterOffset < 0) return previous
      return accumulateMinutesTail(previous, await getStreamMinutesTail(targetQueryStreamId, afterOffset))
    },
    // The session read carries every minute up to its read time, so an empty
    // tail dated at that read waits for the poll instead of re-reading the
    // newest minutes at once (one extra /minutes call on every live open). A
    // read older than the stale time still asks right away.
    initialData: null,
    initialDataUpdatedAt: liveTailReadAt,
    enabled: Boolean(sessionIsLive && targetQueryStreamId && maxRollupOffsetSeconds(statusMerged) >= 0 && statusMerged),
    staleTime: 15_000,
    refetchInterval: sessionIsLive ? 30_000 : false,
  })

  const detail = useMemo(() => {
    if (!statusMerged) return undefined
    return mergeMinutesTailIntoDetail(statusMerged, minutesTailQuery.data ?? undefined)
  }, [statusMerged, minutesTailQuery.data])
  // (fix, 10-30) On a live session "Updated" names the newest merged minute with
  // data, so a stalled feed does not read as fresh: `detail.updatedAt` is the
  // read time, which every poll moves on (and the chart's live edge measures
  // through). A stream that is not live names that minute too: its server row can
  // stay open for hours after the last one, and "Updated 1m ago" read as fresh.
  const newestMeasuredAt = newestMeasuredMinuteMs(detail) ?? undefined
  const sessionUpdatedAt = sessionIsLive ? newestMeasuredAt : newestMeasuredAt ?? (detail?.updatedAt || undefined)

  // The session read is judged like the list: while a failed, never-loaded read is
  // fetched again (a poll, a focus refetch or Refresh data) its error is cleared, so
  // keep its last error and the failure stays on screen until data arrives. The error is
  // keyed to its read, so another session's failure never shows while this one is pending.
  const detailReadKey = isLiveRoute || currentLiveTarget ? `live:${channelLogin}` : `${channelLogin}:${targetQueryStreamId}`
  const lastDetailError = useRef<{ key: string; error: unknown } | null>(null)
  if (detailQuery.error) lastDetailError.current = { key: detailReadKey, error: detailQuery.error }
  const settledDetailError = (detailQuery.data === undefined && detailQuery.errorUpdateCount > 0
    ? detailQuery.error ?? (lastDetailError.current?.key === detailReadKey ? lastDetailError.current.error : null)
    : null) as { kind?: string; status?: number } | null
  // The channel route fails the same way: a failed live read is not an empty channel.
  const sessionLoadFailed = dateAliasListFailed || Boolean(settledDetailError && !detail)
  const retryQuery = dateAliasListFailed ? streamsQuery : detailQuery
  const sessionLoadTimedOut = sessionLoadFailed && !dateAliasListFailed && settledDetailError?.kind === 'timeout'
  const sessionNotFound = !dateAliasListFailed && (unresolvedSessionAlias || detailOwnershipMismatch || Boolean(isHistoricalRoute && !detail && (
    settledDetailError?.status === 404
    || (detailQuery.isSuccess && detailQuery.data === null)
  )))
  const effectiveSessionNotFound = sessionNotFound || sessionLoadFailed
  // Until the first read settles there is nothing to classify; "Needs sync" would claim an empty session.
  const statCardsPending = effectiveSessionNotFound || sessionResolving || (detailQuery.isLoading && !detail)
  // Same muted placeholder as the other five cards when there is no span yet.
  const measuredSpanValue = statCardsPending ? '-' : durationFromDetail(detail)

  // Mirror Copy link for deliberate picks and dismissals only. Loading a deep link, navigating
  // between streams, hovering or refreshing data must never overwrite the address being opened.
  const publishSelection = useCallback((seconds: number | null) => {
    // A pick made while a shared link still waits for its minute ends the wait.
    if (waitingDeepLinkKey.current) appliedDeepLinkKey.current = waitingDeepLinkKey.current
    if (!layoutV2 || !isHistoricalRoute || window.location.pathname !== location.pathname) return
    const href = momentLinkHref(window.location.href, seconds)
    if (href !== window.location.href) window.history.replaceState(window.history.state, '', href)
  }, [isHistoricalRoute, layoutV2, location.pathname])

  const handleSelectRollup = useCallback((rollup: AnalyticsMinuteRollup | null) => {
    const next = selectedRollup?.minuteTs === rollup?.minuteTs ? null : rollup
    publishSelection(next && detail?.stream?.startedAt ? rollupOffsetSeconds(next, detail.stream.startedAt) : null)
    setPlayRequest(null)
    setSelectedRollup(next)
    setSelectedAnchorOffsetSeconds(null)
    setPreviewRollup(null)
    setPreviewOffsetSeconds(null)
  }, [detail?.stream?.startedAt, publishSelection, selectedRollup])

  const handleSelectOffset = useCallback((offsetSeconds: number) => {
    if (!Number.isFinite(offsetSeconds)) return
    const rollups = detail?.momentRollups?.length ? detail.momentRollups : detail?.rollups ?? []
    if (rollups.length === 0) return
    const currentOffset = selectedAnchorOffsetSeconds != null
      ? selectedAnchorOffsetSeconds
      : selectedRollup && detail?.stream?.startedAt
        ? rollupOffsetSeconds(selectedRollup, detail.stream.startedAt)
        : null
    if (currentOffset != null && Math.abs(currentOffset - offsetSeconds) < 1) {
      publishSelection(null)
      setSelectedRollup(null)
      setSelectedAnchorOffsetSeconds(null)
      setPreviewRollup(null)
      setPreviewOffsetSeconds(null)
      return
    }
    const row = rollupAtOffset(rollups, detail?.stream?.startedAt, offsetSeconds)
    if (!row) return
    publishSelection(offsetSeconds)
    setSelectedRollup(row)
    setSelectedAnchorOffsetSeconds(Math.max(0, offsetSeconds))
    setPreviewRollup(null)
    setPreviewOffsetSeconds(null)
  }, [detail?.momentRollups, detail?.rollups, detail?.stream?.startedAt, selectedAnchorOffsetSeconds, selectedRollup, publishSelection])

  const chartDetailReady = Boolean(
    detail?.rollups?.some(rollupHasMinuteData) || detail?.stream?.streamId,
  )
  const stagedHeatmapEnabled =
    layer2LoadMode === 'eager'
    || stagedIdleStreamId === targetQueryStreamId
    || heatmapEngagedStreamId === targetQueryStreamId
  const stagedSyncEnabled =
    layer2LoadMode === 'eager'
    || stagedIdleStreamId === targetQueryStreamId
    || syncEngagedStreamId === targetQueryStreamId

  useEffect(() => {
    if (
      layer2LoadMode !== 'staged'
      || !layer2Enabled
      || !chartDetailReady
      || !targetQueryStreamId
      || stagedIdleStreamId === targetQueryStreamId
    ) {
      return
    }
    const timeout = window.setTimeout(
      () => setStagedIdleStreamId(targetQueryStreamId),
      1500,
    )
    return () => window.clearTimeout(timeout)
  }, [
    chartDetailReady,
    layer2Enabled,
    layer2LoadMode,
    stagedIdleStreamId,
    targetQueryStreamId,
  ])

  const gamesQuery = useQuery({
    queryKey: ['analytics-console-games', targetQueryStreamId],
    queryFn: () => getStreamGameSegments(targetQueryStreamId),
    // Not staged: the moment reel's pictures (the page's largest paint) wait on these segments' box art.
    enabled: Boolean(showGameSegments && targetQueryStreamId && !holdForSessionRead),
    staleTime: 60_000,
    refetchInterval: sessionIsLive ? 75_000 : false,
  })

  const syncQuery = useQuery({
    queryKey: ['analytics-console-sync', targetQueryStreamId],
    queryFn: () => getSyncStatus(targetQueryStreamId),
    enabled: Boolean(
      layer2Enabled
      && targetQueryStreamId
      && chartDetailReady
      && stagedSyncEnabled,
    ),
    staleTime: 30_000,
    // A collection still running is read again every 30 s (the live session's own pace) until it ends (audit HS-03).
    refetchInterval: query => (syncing ? 2000
      : query.state.data && !isTerminalSyncPhase(query.state.data.phase) && !query.state.data.stale ? 30_000 : false),
  })

  // (fix, 10-30) CX-2: the Top emotes table, the "Data:" label and the Status
  // tab read this summary, so a live session reads it again every 30 s (the
  // backend caches it for 45 s); it used to keep its first read. It stops once
  // the newest measured minute is over 10 min old: a page left open in a visible
  // tab is never told the stream ended. A failed read (null) keeps the last good
  // summary, so the table never flips back to the session read's older counts.
  const summaryReadEnabled = Boolean(
    layer2Enabled
    && targetQueryStreamId
    && channelLogin
    && chartDetailReady
  )
  const summaryQuery = useQuery({
    ...summaryRead(targetQueryStreamId),
    enabled: summaryReadEnabled,
    refetchInterval: () => {
      const newestMinuteMs = sessionIsLive ? newestMeasuredMinuteMs(detail) : null
      return newestMinuteMs != null && Date.now() - newestMinuteMs <= SUMMARY_POLL_STALE_MS ? 30_000 : false
    },
  })

  const recapReadEnabled = Boolean(
    layer2Enabled
    && targetQueryStreamId
    && chartDetailReady
  )
  const recapQuery = useQuery({
    ...recapRead(targetQueryStreamId),
    enabled: recapReadEnabled,
  })

  const heatmapQuery = useQuery({
    queryKey: ['analytics-console-heatmap', targetQueryStreamId, channelLogin],
    queryFn: async () => {
      const data = await getReplayHeatmap(targetQueryStreamId, 60, channelLogin)
      return (data ?? null) as HeatmapResponse | null
    },
    enabled: Boolean(
      layer2Enabled
      && targetQueryStreamId
      && channelLogin
      && chartDetailReady
      && stagedHeatmapEnabled,
    ),
    staleTime: 120_000,
    retry: 1,
  })

  const heatmapPoints = heatmapQuery.data?.points
  const detailForRender = useMemo(() => {
    const stagedTopEmotes = summaryQuery.data?.topEmotes
    if (!detail || !stagedTopEmotes?.length) return detail
    return { ...detail, topEmotes: stagedTopEmotes }
  }, [detail, summaryQuery.data?.topEmotes])

  const canonicalStreamId = resolveCanonicalStreamId(detail?.stream?.streamId, targetQueryStreamId)

  // One read per live Twitch stream, after the page's own reads have answered. It leaves this stream out, so
  // it barely changes while the page is open; no answer (a 404, a failure) just means no widgets.
  const usualWanted = Boolean(
    showChannelUsual
    && sessionIsLive
    && layer2Enabled
    && channelLogin
    && canonicalStreamId
    && chartDetailReady
    && detail?.stream?.platform !== 'kick'
  )
  const usualQuery = useQuery({
    queryKey: ['analytics-console-usual', channelLogin, canonicalStreamId],
    queryFn: () => getChannelUsual(channelLogin, canonicalStreamId),
    enabled: usualWanted && summaryQuery.isFetched && recapQuery.isFetched,
    staleTime: 60 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const recapForStream =
    recapQuery.isSuccess
    && recapQuery.data
    && recapMatchesStreamIds(recapQuery.data.streamId, targetQueryStreamId, canonicalStreamId)
      ? recapQuery.data
      : null

  // Hello / goodbye spam at the stream's edges ranks last in every moment list
  // (markers, strip, pins). The closing edge waits until the stream has ended.
  const sessionRollups = detail?.momentRollups ?? detail?.rollups
  const sessionEnded = sessionIsEnded({ live: sessionIsLive, stream: detail?.stream, availability: detail?.availability })
  // A stored end counts only once the stream is over. The hosted detail blanks it, but the channel's list has it.
  const confirmedEndAt = sessionEnded
    ? detail?.stream?.endedAt || streamsData?.items?.find((item) => item.streamId === detail?.stream?.streamId)?.endedAt || null
    : null
  const sessionEdges = useMemo(
    () => sessionStreamEdges({
      rollups: sessionRollups,
      streamStartedAt: detail?.stream?.startedAt,
      // the hosted adapter blanks endedAt, so the end comes from the shared rule (availability's "ended")
      streamEnded: sessionEnded,
    }),
    [detail?.stream?.startedAt, sessionEnded, sessionRollups],
  )

  // One source of truth for chart markers: refined recap windows outrank the
  // coarse heatmap, while the heatmap remains the honest fallback when recap
  // refinement is unavailable. This prevents two competing marker sets from
  // rendering at different timestamps in the portal and extension.
  const reactionMoments = useMemo(
    () =>
      mergeRecapMoments(recapForStream, heatmapPoints ?? [], 40, true, sessionEdges)
        .map((moment) => sanitizeReactionMoment(moment)),
    [heatmapPoints, recapForStream, sessionEdges],
  )

  const isActiveLiveCollector = isActiveLiveCollectorStream(detail?.stream, detail?.state) && !streamSuperseded
  // Deep-linked live sessions must keep advancing — path shape is not authoritative.
  const isLive = sessionIsLive

  useEffect(() => {
    appliedDeepLinkKey.current = null
    waitingDeepLinkKey.current = null
  }, [targetQueryStreamId, location.hash, location.search])

  useEffect(() => {
    const rollups = detail?.momentRollups?.length
      ? detail.momentRollups
      : detail?.rollups ?? []
    if (!rollups.length) return
    const deepLinkKey = `${targetQueryStreamId}:${location.hash}:${location.search}`
    if (appliedDeepLinkKey.current === deepLinkKey) return
    if (!namesOffset(location.hash, location.search)) {
      // Back to the stream's own address: the minute the address had picked goes with it, a minute the visitor picked stays.
      if (linkedOffset.current != null && linkedOffset.current === selectedAnchorOffsetSeconds) {
        setSelectedRollup(null)
        setSelectedAnchorOffsetSeconds(null)
      }
      linkedOffset.current = null
      return
    }
    const offsetSeconds = parseDeepLinkOffset(location.hash, location.search)
    if (offsetSeconds == null || !offsetInStream(rollups, { startedAt: detail?.stream?.startedAt, endedAt: confirmedEndAt }, offsetSeconds)) {
      // Not a time in this stream: no minute is picked, not even one an earlier link left behind.
      if (waitingDeepLinkKey.current !== deepLinkKey) {
        setSelectedRollup(null)
        setSelectedAnchorOffsetSeconds(null)
      }
      // With no stored end the minute may still come (a live stream's newest one): the next read looks again.
      if (offsetSeconds != null && !confirmedEndAt) {
        waitingDeepLinkKey.current = deepLinkKey
        return
      }
    } else {
      setSelectedRollup(rollupAtOffset(rollups, detail?.stream?.startedAt, offsetSeconds))
      setSelectedAnchorOffsetSeconds(offsetSeconds)
      linkedOffset.current = offsetSeconds
    }
    appliedDeepLinkKey.current = deepLinkKey
    waitingDeepLinkKey.current = null
  }, [
    targetQueryStreamId,
    detail?.momentRollups,
    detail?.rollups,
    detail?.stream?.startedAt,
    confirmedEndAt,
    location.hash,
    location.search,
  ])

  // What arrives after a pick can settle it. Data for a minute that had none fills it in, and a stream's end that
  // loads after its minutes takes back a shared time past it. A later pick replaces the selection, so it always wins.
  useEffect(() => {
    if (selectedAnchorOffsetSeconds == null || !sessionRollups?.length) return
    const startedAt = detail?.stream?.startedAt
    if (selectedRollup?.missing) {
      const row = rollupAtOffset(sessionRollups, startedAt, selectedAnchorOffsetSeconds)
      // Only into the pick it belongs to: a new address in the same update has already chosen another minute.
      if (row && !row.missing) setSelectedRollup(current => current === selectedRollup ? row : current)
    }
    if (confirmedEndAt && selectedAnchorOffsetSeconds === parseDeepLinkOffset(location.hash, location.search)
      && !offsetInStream(sessionRollups, { startedAt, endedAt: confirmedEndAt }, selectedAnchorOffsetSeconds)) {
      setSelectedRollup(null)
      setSelectedAnchorOffsetSeconds(null)
    }
  }, [confirmedEndAt, detail?.stream?.startedAt, location.hash, location.search, selectedAnchorOffsetSeconds, selectedRollup, sessionRollups])

  const activeStreamKey = detail?.stream?.streamId || targetQueryStreamId || channelLogin
  const [prevRailStreamKey, setPrevRailStreamKey] = useState(activeStreamKey)
  if (activeStreamKey !== prevRailStreamKey) {
    setPrevRailStreamKey(activeStreamKey)
    setRightPanelTab('moments')
  }

  // Chart focus must never add or remove overlays. The Emote overlays
  // disclosure is the single owner of that selection state.
  const emotePlotViewMode = 'overview' as const

  const toggleSelected = useCallback((key: string) => {
    setEmotePlotSelection((current) =>
      toggleEmotePlotSelection(current, key, detail?.topEmotes ?? [], emotePlotViewMode),
    )
  }, [detail?.topEmotes])

  const clearEmotePlots = useCallback(() => {
    setEmotePlotSelection('none')
  }, [])

  const resetEmotePlots = useCallback(() => {
    setEmotePlotSelection('auto')
  }, [])

  const handleRightPanelTab = useCallback((tab: RightPanelTab) => {
    setRightPanelTab(tab)
    if (layer2LoadMode !== 'staged' || !targetQueryStreamId) return
    if (tab === 'moments') setHeatmapEngagedStreamId(targetQueryStreamId)
    if (tab === 'status') setSyncEngagedStreamId(targetQueryStreamId)
  }, [layer2LoadMode, targetQueryStreamId])

  // v2: Status's facts are the header's "Data" box; the shipped page opens its Status tab.
  const [dataOpen, setDataOpen] = useState(false)
  const handleDataOpen = useCallback((open: boolean) => {
    setDataOpen(open)
    if (open && layer2LoadMode === 'staged' && targetQueryStreamId) setSyncEngagedStreamId(targetQueryStreamId)
  }, [layer2LoadMode, targetQueryStreamId])
  const showSyncProgress = useCallback(() => {
    if (layoutV2) handleDataOpen(true)
    else handleRightPanelTab('status')
  }, [handleDataOpen, handleRightPanelTab, layoutV2])

  const handleViewMode = useCallback((next: AnalyticsViewMode) => {
    setViewMode(next)
  }, [])
  // v2: each number card is the switch for its line, on the state the graph's own buttons drove.
  const cardLine = (series: 'viewers' | 'chat' | 'emotes') => {
    const shown = sessionSeriesKey(viewMode)
    const alone = shown === series
    return { series, alone, drawn: alone || shown === 'all', onToggle: () => handleViewMode(alone ? 'overview' : series) }
  }

  const handleJumpToRecapOffset = useCallback(
    (offsetSeconds: number) => {
      // Prefer full-resolution momentRollups so Selected Moment lands on the same
      // minute Pulse Moments uses (chart rollups may be downsampled above 240 mins).
      const rollups = detail?.momentRollups?.length
        ? detail.momentRollups
        : detail?.rollups ?? []
      if (!rollups.length) return
      const row = rollupAtOffset(rollups, detail?.stream?.startedAt, offsetSeconds)
      if (row) {
        publishSelection(offsetSeconds)
        setSelectedRollup(row)
        setSelectedAnchorOffsetSeconds(offsetSeconds)
      }
    },
    [detail?.momentRollups, detail?.rollups, detail?.stream?.startedAt, publishSelection],
  )

  const handlePlayRecapOffset = useCallback((offsetSeconds: number) => {
    setPlayRequest((current) => ({ offsetSeconds, token: (current?.token ?? 0) + 1 }))
  }, [])

  const handleSelectReactionMoment = useCallback(
    (moment: {
      offsetSeconds: number
      reactionOnsetOffsetSeconds?: number
      reactionApexOffsetSeconds?: number
      seekOffsetSeconds?: number
      precisionSeconds?: number
    }) => {
      handleJumpToRecapOffset(reactionAnalyticalOffset(moment))
    },
    [handleJumpToRecapOffset],
  )

  const handleRefresh = useCallback(async () => {
    if (!channelLogin || refreshing) return
    setRefreshing(true)
    try {
      const refetches: Array<Promise<unknown>> = [
        refetchStreams(),
        detailQuery.refetch(),
      ]
      if (layer2Enabled && targetQueryStreamId) {
        if (showGameSegments) refetches.push(gamesQuery.refetch())
        refetches.push(summaryQuery.refetch())
        refetches.push(recapQuery.refetch())
        if (stagedSyncEnabled) refetches.push(syncQuery.refetch())
        if (stagedHeatmapEnabled) refetches.push(heatmapQuery.refetch())
      }
      await Promise.race([Promise.all(refetches), new Promise((resolve) => setTimeout(resolve, 30_000))])
      setLastRefreshedAt(Date.now())
    } finally {
      setRefreshing(false)
    }
  }, [
    channelLogin,
    refreshing,
    refetchStreams,
    detailQuery,
    gamesQuery,
    syncQuery,
    summaryQuery,
    recapQuery,
    heatmapQuery,
    layer2Enabled,
    stagedHeatmapEnabled,
    stagedSyncEnabled,
    showGameSegments,
    targetQueryStreamId,
  ])

  const refetchChartDuringSync = useCallback(async () => {
    await detailQuery.refetch()
    await refetchStreams()
    if (layer2Enabled) {
      await summaryQuery.refetch()
    }
  }, [detailQuery, refetchStreams, summaryQuery, layer2Enabled])
  // The resume poll below reads the latest refetch through this ref: with the refetch in its deps, every query
  // state change re-ran it and stacked another poll loop on the last (hundreds of status reads a second).
  const refetchChartDuringSyncRef = useRef(refetchChartDuringSync)
  useEffect(() => {
    refetchChartDuringSyncRef.current = refetchChartDuringSync
  }, [refetchChartDuringSync])

  // A request that started on another session must never update this session.
  const syncGeneration = useRef(0)
  useEffect(() => {
    setSyncing(false)
    return () => { syncGeneration.current += 1 }
  }, [targetQueryStreamId, channelLogin, enableSyncActions])

  const handleSync = useCallback(
    async (opts?: { viewersOnly?: boolean; forceChat?: boolean }) => {
      if (!enableSyncActions || !targetQueryStreamId || syncing) return
      const generation = ++syncGeneration.current
      const cancelled = () => generation !== syncGeneration.current
      setSyncing(true)
      setSyncError(null)
      setSyncNotice(null)
      setLiveSyncStatus(null)
      showSyncProgress()
      try {
        const start = (await startHistoricalSync(targetQueryStreamId, channelLogin, {
          viewersOnly: opts?.viewersOnly,
          forceChat: opts?.forceChat,
          vodId: detail?.stream?.vodId,
        })) as { accepted?: boolean; status?: SyncStatus }
        if (cancelled()) return
        if (start.status) setLiveSyncStatus(start.status)
        if (start.accepted === false && start.status && !isTerminalSyncPhase(start.status.phase)) {
          setSyncNotice('Sync already running — showing live progress.')
        }
        const finalStatus = await pollSyncUntilDone(targetQueryStreamId, setLiveSyncStatus, {
          isCancelled: cancelled,
          onProgress: () => {
            void refetchChartDuringSync()
          },
        })
        if (cancelled()) return
        if (!finalStatus) {
          setSyncError('Lost sync status — try again or use Refresh data.')
          return
        }
        if (finalStatus.stale) {
          setSyncNotice('Sync interrupted — click sync to retry.')
          return
        }
        if (finalStatus.phase === 'failed') {
          setSyncError(finalStatus.error || 'Sync failed.')
          return
        }
        setSyncNotice('Sync finished — charts updated.')
        await refetchChartDuringSync()
        if (!cancelled()) await syncQuery.refetch()
      } catch (err: unknown) {
        if (!cancelled()) setSyncError(err instanceof Error ? err.message : 'Sync failed.')
      } finally {
        if (!cancelled()) setSyncing(false)
      }
    },
    [
      enableSyncActions,
      targetQueryStreamId,
      syncing,
      channelLogin,
      detail?.stream?.vodId,
      showSyncProgress,
      refetchChartDuringSync,
      syncQuery,
    ],
  )

  useEffect(() => {
    if (!enableSyncActions || !layer2Enabled || !targetQueryStreamId || !stagedSyncEnabled) return
    const generation = syncGeneration.current
    let disposed = false
    const cancelled = () => disposed || generation !== syncGeneration.current
    void (async () => {
      let status = await getSyncStatus(targetQueryStreamId).catch(() => null)
      if (!status && !cancelled()) {
        // Retry once after a transient failure without restarting on every chart read.
        status = await getSyncStatus(targetQueryStreamId).catch(() => null)
      }
      if (cancelled() || !status || isTerminalSyncPhase(status.phase) || status.stale) return
      setSyncing(true)
      setLiveSyncStatus(status)
      setSyncNotice('Sync in progress — resuming live progress.')
      if (layoutV2) setDataOpen(true)
      else setRightPanelTab('status')
      const finalStatus = await pollSyncUntilDone(targetQueryStreamId, setLiveSyncStatus, {
        onProgress: () => {
          void refetchChartDuringSyncRef.current()
        },
        isCancelled: cancelled,
      })
      if (cancelled()) return
      if (finalStatus && !finalStatus.stale && finalStatus.phase !== 'failed') {
        await refetchChartDuringSyncRef.current()
      }
      if (!cancelled()) setSyncing(false)
    })()
    return () => {
      disposed = true
    }
  }, [
    enableSyncActions,
    layer2Enabled,
    targetQueryStreamId,
    stagedSyncEnabled,
    layoutV2,
  ])

  const stream = detail?.stream
  // An ended stream says when it streamed and for how long ("Streamed Oct 29 · 4h",
  // "Viewers at end") instead of the read time, which reads as live. The hosted
  // data blanks endedAt, so the shared rule reads availability's "ended" too.
  // Refresh data stays: ended data still changes. (`sessionEnded` is that rule, read above.)
  const streamedLine = sessionEnded
    ? sessionStreamedLine(stream?.startedAt, detail?.momentRollups?.length ? detail.momentRollups : detail?.rollups)
    : null
  const fallbackVodId = useMemo(
    () =>
      resolveSessionFallbackVodId({
        sidebarStreams,
        targetQueryStreamId,
        detail,
      }),
    [sidebarStreams, targetQueryStreamId, detail],
  )
  const recapMomentsAvailable = useMemo(
    () => Boolean(layer2Enabled && recapForStream && hasRecapMomentsAvailable(recapForStream)),
    [layer2Enabled, recapForStream],
  )
  const channelIsLive = useMemo(() => resolveChannelActuallyLive(detail, sidebarStreams), [detail, sidebarStreams])
  // A channel StreamPulse has never recorded: the live read settled as
  // not_collected with no stream, and the stored list settled empty. A dashboard
  // of "Needs sync" cards, an empty chart and "Updated 1m ago" would read as a
  // tracked channel with a broken feed, so the page says so plainly instead.
  // Public portal only: the panel links to portal routes.
  // A stream link gets the same panel when its session is missing too (S1, 11-19: a mistyped or old link showed
  // "Session 123 not found", six dash tiles and an empty sidebar). Only when the host has no stand-in for the
  // missing session: a reviewed recap's summary is one, so an expired recap never lands here.
  // A 404 for the stream is an answer, not a failed read.
  const channelNotRecorded = mode === 'public'
    && (!sessionLoadFailed || (sessionNotFound && !dateAliasListFailed))
    && !streamsListFailed
    && Boolean(streamsData)
    && (streamsData?.items ?? []).length === 0
    && !channelIsLive
    && !isActiveLiveCollector
    && (isLiveRoute
      ? liveQuery.isSuccess && liveQuery.data?.state === 'not_collected' && !liveQuery.data?.stream?.streamId
      : sessionNotFound && missingSessionFallback == null)
  // C1 (11-11): the header leads with the channel's name and Twitch picture. Same read
  // and key as the not-recorded panel, so the two share one answer.
  const twitchChannelQuery = useQuery({
    queryKey: ['analytics', 'twitch-channel', channelLogin],
    queryFn: () => lookupTwitchChannel(channelLogin),
    enabled: Boolean(channelLogin),
    staleTime: 5 * 60_000,
    retry: false,
  })
  const twitchChannel = twitchChannelQuery.data?.state === 'found' ? twitchChannelQuery.data : null
  const streamVodId =resolveAnalyticsVodId(detail, recapForStream?.vodId) ?? fallbackVodId
  // (fix, 10-30) PIC-3: "still recording" only for the channel's current live
  // stream: live, and no newer stream in the channel's list, or in its newest
  // row while the list is still out. The bar picture and the moments reel read
  // this one flag, so they say the same line; it used to be `isLive && vodId` on
  // the bar only.
  const listedStreams = sidebarStreams.length > 0 ? sidebarStreams : newestStreamQuery.data?.items ?? []
  const recording = listedStreams.length > 0 && resolveChannelActuallyLive(statusMerged, listedStreams)
  // The pictures' "No preview frames while live." follows the live stream itself, VOD id or not:
  // a live stream with no VOD id yet used to blame missing frames instead.
  const vodRecording = recording
  // The "Watch live" picture beside the name: the login only while
  // recording, and hides once the newest measured minute is old (LiveNowTile.tsx).
  // Its box is held while the stream says live and neither list has answered yet.
  const liveNowHeld = listedStreams.length === 0 && !newestStreamQuery.isFetched && resolveChannelActuallyLive(statusMerged)
  const liveNowLogin = recording || liveNowHeld ? channelLogin : null
  const liveNowMinuteMs = liveNowLogin ? newestMeasuredMinuteMs(detail) : null
  const vodLinkState = useMemo(
    () =>
      resolveVodLinkState({
        detail,
        recapVodId: recapForStream?.vodId,
        fallbackVodId,
        isLiveCollector: isActiveLiveCollector,
        channelIsLive,
      }),
    [detail, recapForStream?.vodId, fallbackVodId, isActiveLiveCollector, channelIsLive],
  )
  const noVodLine = sessionVodLine(vodLinkState)
  // Tiles and totals read every measured minute; `rollups` is the chart's downsampled series.
  const measuredRollups = detail?.momentRollups?.length ? detail.momentRollups : detail?.rollups

  const headerStats = useMemo(() => {
    const rollups = measuredRollups ?? []
    const viewerStats = computeRollupViewerStats(rollups)
    const chatStats = computeRollupChatStats(rollups)
    // F13 (12-12): the tile's peak is the highest minute Pulse has rows for. The stream record's peak (the Streams row)
    // is the highest of every live viewer poll, those rows' own maximum and TwitchTracker's whole-stream peak, so it
    // can be higher (a stream tracked in part). When it shows higher, the tile names its scope and that figure.
    const recordPeak = stream?.peakViewers ?? 0
    const streamPeak = viewerStats && recordPeak > viewerStats.peak && count(recordPeak) !== count(viewerStats.peak)
      ? recordPeak
      : null
    return {
      current: viewerStats?.current ?? stream?.currentViewers,
      avg: viewerStats?.avg ?? stream?.avgViewers,
      peak: viewerStats?.peak ?? stream?.peakViewers,
      streamPeak,
      chat: chatStats.chat > 0 ? chatStats.chat : stream?.chatMessages,
      emotes: chatStats.emotes > 0 ? chatStats.emotes : undefined,
    }
  }, [measuredRollups, stream])

  const statCardClasses = useMemo(
    () =>
      classifyStatCards({
        state: (detail?.state as StreamCollectionState) ?? 'not_collected',
        avgViewers: stream?.avgViewers ?? 0,
        peakViewers: stream?.peakViewers ?? 0,
        rollups: measuredRollups ?? [],
        minutesReadFailed: detail?.minutesReadFailed,
      }),
    [detail?.minutesReadFailed, detail?.state, measuredRollups, stream?.avgViewers, stream?.peakViewers],
  )
  const peakLabel = headerStats.streamPeak != null && !statCardClasses.peak.placeholder ? 'Peak while tracked' : 'Peak viewers'

  const chartEmoteKeys = useMemo(
    () => resolveChartEmoteKeys(emotePlotSelection, detail?.topEmotes ?? [], emotePlotViewMode),
    [emotePlotSelection, detail?.topEmotes],
  )

  const chartEmoteKeysOrdered = useMemo(() => Array.from(chartEmoteKeys), [chartEmoteKeys])

  const chartGames = useMemo(() => {
    if (!showGameSegments || !targetQueryStreamId) return []
    return deriveChartGameSegments(targetQueryStreamId, detail, gamesQuery.data, {
      // Public portal: only render backend game segments, never silent category synthesis.
      allowCategoryFallback: mode !== 'public' && showGameSegments,
    })
  }, [showGameSegments, mode, targetQueryStreamId, detail, gamesQuery.data])

  // Session layout v2 (session review ★): one time range in the header, its games in order, and the four tiles'
  // second lines. Counts only: no score, no "× usual".
  const headerV2 = useMemo(() => {
    if (!layoutV2) return null
    const startedAt = stream?.startedAt
    const startMs = startedAt ? Date.parse(startedAt) : Number.NaN
    // The hosted detail blanks endedAt, but the channel's stream list carries it: an ended stream ends there,
    // not at the newest measured minute's end, which can run a minute past it (goodbye chat after the end).
    const endedMs = confirmedEndAt ? Date.parse(confirmedEndAt) : Number.NaN
    const newest = newestMinuteMs(measuredRollups)
    // No stored end anywhere: the newest measured minute's end.
    const endMs = Number.isFinite(endedMs) && endedMs > startMs ? endedMs : newest != null ? newest + 60_000 : null
    const lengthMs = (sessionEnded || sessionIsLive) && Number.isFinite(startMs) && endMs != null && endMs > startMs ? endMs - startMs : null
    const games: string[] = []
    for (const segment of [...chartGames].sort((a, b) => a.offsetSeconds - b.offsetSeconds)) {
      const name = segment.gameName?.trim()
      if (name && games[games.length - 1] !== name) games.push(name)
    }
    const topEmote = mostUsedEmote(detailForRender?.topEmotes)
    const lead = resolveCoverageLeadSeconds(detail?.coverageStartOffsetSeconds, detail?.availability?.missingRanges,
      measuredRollups?.map(row => rollupOffsetSeconds(row, startedAt)))
    const avg = count(headerStats.avg)
    const current = count(headerStats.current)
    // One short fact, so a tile a fifth of the row wide keeps it on one line: what is missing, else the stream's length.
    const timeSub = lead != null ? `first ${formatCoverageLead(lead)} not tracked`
      // the card already says a stream tracked to its end
      : lengthMs != null && sessionLengthLabel(lengthMs) !== measuredSpanValue ? `of ${sessionLengthLabel(lengthMs)}` : null
    return {
      date: sessionHeadingDate(startedAt),
      range: sessionTimeRange({ startedAt, endMs, ended: sessionEnded }),
      games: games.length > 1 ? games.join(' → ') : games[0] ?? null,
      gameNames: games,
      // The figure at the end is the chart's own first line; here it stands in only for a missing average (2A, 31 Dec).
      peakSub: [
        headerStats.streamPeak != null ? `stream peak ${count(headerStats.streamPeak)}` : null,
        avg !== '-' ? `average ${avg}` : null,
        current !== '-' && avg === '-' && headerStats.streamPeak == null ? `${current} ${sessionEnded ? 'at the end' : sessionIsLive ? 'now' : 'last seen'}` : null,
      ].filter(Boolean).join(' · ') || null,
      // What the total covers: a stream with untracked time doesn't claim all of it.
      chatSub: count(headerStats.chat) === '-' ? null : sessionIsLive ? 'so far' : timeSub ? 'in the time tracked' : 'all stream',
      emoteSub: topEmote ? `most used ${topEmote.name}` : null,
      timeSub,
    }
  }, [layoutV2, stream?.startedAt, confirmedEndAt, measuredRollups, chartGames, detailForRender?.topEmotes,
    detail?.coverageStartOffsetSeconds, detail?.availability?.missingRanges, headerStats.avg, headerStats.current, headerStats.streamPeak, headerStats.chat,
    sessionEnded, sessionIsLive, measuredSpanValue])
  // The host titles its page from the stream's date (session layout v2's SEO step).
  const sessionStreamId = stream?.streamId
  const sessionStreamLogin = stream?.login
  const sessionStreamStartedAt = stream?.startedAt
  useEffect(() => {
    if (!onSessionStream) return
    onSessionStream(sessionStreamStartedAt ? { streamId: sessionStreamId, login: sessionStreamLogin, startedAt: sessionStreamStartedAt } : null)
  }, [onSessionStream, sessionStreamId, sessionStreamLogin, sessionStreamStartedAt])
  // v2: the picked minute's Copy link goes first in the card's header row, before the host's actions.
  const withCopyLink = (hostActions: ReactNode, seconds: number, bar: SessionChartBarLock | null): ReactNode =>
    layoutV2 ? <><CopyMomentLink seconds={seconds} barMinutes={bar?.levelMinutes} />{hostActions}</> : hostActions

  const liveRouteSessionTarget = useMemo(() => {
    if (!isLiveRoute) return undefined
    const fromList = resolveCanonicalLiveSessionTarget(sidebarStreams, {
      liveStreamId: detail?.stream?.streamId || liveQuery.data?.stream?.streamId || liveActiveStreamId,
      channelLive: channelIsLive || isActiveLiveCollector,
      channelLogin,
      startedAt: detail?.stream?.startedAt ?? liveQuery.data?.stream?.startedAt,
    })
    if (fromList || streamsData) return fromList
    // Until the list answers, an ended or unconfirmed live read opens its own stream when that is
    // this channel's measured stream (viewer and chat minutes, not a prefetch stub; the hosted read
    // carries no chat count, so its minutes show the chat): the loaded list
    // opens the same ID. The session URL must name its read without the list (a numeric ID).
    const live = liveQuery.data
    const liveStream = live?.stream
    if (
      !live
      || !liveStream?.streamId
      || !streamBelongsToChannel(live, channelLogin)
      || !liveReadIsMeasured(live)
      || isSyncPrefetchPlaceholder(liveStream)
      || resolveTargetQueryStreamId(liveStream.streamId, undefined, undefined, true) !== liveStream.streamId
    ) return undefined
    return liveStream
  }, [
    isLiveRoute,
    sidebarStreams,
    streamsData,
    detail?.stream?.streamId,
    detail?.stream?.startedAt,
    liveQuery.data,
    liveActiveStreamId,
    channelIsLive,
    isActiveLiveCollector,
    channelLogin,
  ])

  const liveRouteSessionSlug = useMemo(() => {
    if (!liveRouteSessionTarget) return undefined
    return analyticsStreamPathSlug(liveRouteSessionTarget, sidebarStreams)
  }, [liveRouteSessionTarget, sidebarStreams])

  // Does not wait on the stream list: before it answers, a live read that confirms
  // the live stream, or names this channel's measured ended stream, names the target,
  // and that is the same stream ID the loaded list would pick. Without one (a channel
  // not recorded, an unmeasured or another channel's stream), the target waits for the list.
  const shouldRedirectLiveRouteToSession = Boolean(
    isLiveRoute
    && !detailQuery.isLoading
    && liveRouteSessionSlug,
  )

  useEffect(() => {
    if (!shouldRedirectLiveRouteToSession || !channelLogin || !liveRouteSessionSlug) return
    // A time shared on the channel's address goes with it to the stream.
    const time = parseDeepLinkOffset(location.hash, location.search)
    navigate(`${buildSessionPath(channelLogin, liveRouteSessionSlug)}${time == null ? '' : `#t=${time}`}`, { replace: true })
  }, [
    buildSessionPath,
    channelLogin,
    liveRouteSessionSlug,
    location.hash,
    location.search,
    navigate,
    shouldRedirectLiveRouteToSession,
  ])

  const canonicalLiveSessionSlug = useMemo(() => {
    const target = resolveCanonicalLiveSessionTarget(sidebarStreams, {
      liveStreamId: otherLiveStream ? liveActiveStreamId : detail?.stream?.streamId || liveActiveStreamId,
      channelLive: Boolean(otherLiveStream || channelIsLive || isActiveLiveCollector),
      channelLogin,
      startedAt: otherLiveStream ? liveQuery.data?.stream?.startedAt : detail?.stream?.startedAt,
    })
    return target ? analyticsStreamPathSlug(target, sidebarStreams) : undefined
  }, [
    sidebarStreams,
    detail?.stream?.streamId,
    detail?.stream?.startedAt,
    otherLiveStream,
    liveQuery.data?.stream?.startedAt,
    liveActiveStreamId,
    channelIsLive,
    isActiveLiveCollector,
    channelLogin,
  ])

  const activeMinutesUnavailable = Boolean(
    isHistoricalRoute
    && !detailQuery.isLoading
    && matchedStream
    && (detail?.minutesUnavailable || !detail?.rollups?.some(rollupHasMinuteData))
    && ((matchedStream.viewerSamples ?? 0) > 0 || (matchedStream.chatMessages ?? 0) > 0),
  )

  const timelineRollups = useMemo(
    () =>
      (detail?.momentRollups?.length ? detail.momentRollups : detail?.rollups ?? [])
        .slice()
        .sort((left, right) => Date.parse(left.minuteTs) - Date.parse(right.minuteTs)),
    [detail?.momentRollups, detail?.rollups],
  )
  const sessionSignals = useMemo(() => {
    if (!detail || !targetQueryStreamId) return []
    const signals = buildSessionSignals({
      detail,
      recap: recapForStream,
      rollups: timelineRollups,
      startedAt: detail.stream?.startedAt,
      streamId: canonicalStreamId || targetQueryStreamId,
      activeMinutesUnavailable,
    })
    return activeMinutesUnavailable ? signals.filter(signal => signal.kind === 'coverage') : signals
  }, [
    activeMinutesUnavailable,
    canonicalStreamId,
    detail,
    recapForStream,
    targetQueryStreamId,
    timelineRollups,
  ])
  const minuteTsToRollup = useMemo(
    () => new Map(timelineRollups.map(rollup => [rollup.minuteTs, rollup])),
    [timelineRollups],
  )
  const handleSignalMinuteSelect = useCallback((minuteTs: string) => {
    const rollup = minuteTsToRollup.get(minuteTs)
    if (!rollup) return
    if (detail?.stream?.startedAt) publishSelection(rollupOffsetSeconds(rollup, detail.stream.startedAt))
    setSelectedRollup(rollup)
    setSelectedAnchorOffsetSeconds(null)
    setPreviewRollup(null)
    setPreviewOffsetSeconds(null)
  }, [detail?.stream?.startedAt, minuteTsToRollup, publishSelection])
  const showSessionSignalTape = Boolean(
    layer2Enabled
    && shownDetail
    && !sessionResolving
    && !sessionNotFound,
  )

  const activeSyncEvidence = useMemo(() => {
    if (!isHistoricalRoute || !detail) return undefined
    const rollups = detail.rollups ?? []
    return {
      hasViewerMinutes: rollups.some(
        row => !row.missing && ((row.viewerSamples ?? 0) > 0 || (row.viewerAvg ?? 0) > 0),
      ),
      hasChatMinutes: rollups.some(
        row => !row.missing && ((row.chatCount ?? 0) > 0 || (row.totalEmoteCount ?? 0) > 0),
      ),
      // A data share only: availability.coveragePct is the backend's data coverage, chatCoveragePct is chat's alone.
      coveragePct: summaryQuery.data?.metrics?.data_coverage_pct ?? detail.availability?.coveragePct,
      syncHealthState: summaryQuery.data?.metrics?.sync_health_state,
      // The header's "Data: <label>" from the same detail and summary (pick 11A review, 10-30).
      quality: sessionDataQualityLabel(detail, summaryQuery.data?.metrics),
    }
  }, [detail, isHistoricalRoute, summaryQuery.data?.metrics])

  const handlePreviewRecapOffset = useCallback(
    (offsetSeconds: number | null) => {
      if (offsetSeconds == null) {
        setPreviewRollup(null)
        setPreviewOffsetSeconds(null)
        return
      }
      const rollups = detail?.momentRollups?.length
        ? detail.momentRollups
        : detail?.rollups ?? []
      if (!rollups.length) return
      const row = rollupAtOffset(rollups, detail?.stream?.startedAt, offsetSeconds)
      if (row) {
        setPreviewRollup(row)
        setPreviewOffsetSeconds(offsetSeconds)
      }
    },
    [detail?.momentRollups, detail?.rollups, detail?.stream?.startedAt],
  )

  const handlePreviewReactionMoment = useCallback(
    (moment: {
      offsetSeconds: number
      reactionOnsetOffsetSeconds?: number
      reactionApexOffsetSeconds?: number
      seekOffsetSeconds?: number
      precisionSeconds?: number
    } | null) => {
      handlePreviewRecapOffset(moment ? reactionAnalyticalOffset(moment) : null)
    },
    [handlePreviewRecapOffset],
  )

  const selectedOffsetSeconds = useMemo(() => {
    if (selectedAnchorOffsetSeconds != null) return selectedAnchorOffsetSeconds
    if (!selectedRollup || !detail?.stream?.startedAt) return null
    return rollupOffsetSeconds(selectedRollup, detail.stream.startedAt)
  }, [selectedAnchorOffsetSeconds, selectedRollup, detail?.stream?.startedAt])

  // R1 (11-13, SESSION-MOMENTS-4): a recap that failed (or ran past the client's timeout) leaves the Moments tab
  // to rows ranked from minute data, in today's row design, under one plain line with Try again. A recap that
  // loaded with no moments is not a failure: the tab keeps its normal empty state, with no notice (round 2).
  // Round 4: a Try again puts the query back to pending (it has no data), so while it runs the notice, its busy
  // button and the ranked rows stay in place instead of the skeletons; a failed retry keeps focus on the button.
  const recapRetrying = layer2Enabled && recapRetry === 'retrying' && !recapMomentsAvailable
  const recapUnavailable = layer2Enabled && !recapMomentsAvailable && (recapQuery.isError || recapRetrying)
  const minuteRecap = useMemo(
    () => (recapUnavailable
      ? minuteDataRecap({
        streamId: canonicalStreamId || targetQueryStreamId,
        rollups: detail?.momentRollups ?? detail?.rollups ?? [],
        heatmapPoints,
        streamStartedAt: detail?.stream?.startedAt,
        topEmotesCatalog: detailForRender?.topEmotes,
      })
      : null),
    [recapUnavailable, canonicalStreamId, targetQueryStreamId, detail?.momentRollups, detail?.rollups,
      heatmapPoints, detail?.stream?.startedAt, detailForRender?.topEmotes],
  )
  const handleRetryRecap = useCallback(() => {
    setRecapRetry('retrying')
    void recapQuery.refetch().then((result) => {
      // a recap that loads, even an empty one, ends the fallback
      const ok = !result.isError
      setRecapRetry(ok ? 'idle' : 'failed')
      // J1: the notice and its button go away, so focus moves to the list that replaced them
      if (ok) requestAnimationFrame(() => momentsPanelRef.current?.focus({ preventScroll: true }))
    })
  }, [recapQuery])

  const matchedRecapMoment = useMemo(() => {
    const source = recapForStream ?? minuteRecap
    if (selectedOffsetSeconds == null || !source) return null
    const moments = [
      ...(source.topMoments ?? []),
      ...(source.clipCandidates ?? []),
    ]
    return findNearestRecapMoment(moments, selectedOffsetSeconds)
  }, [minuteRecap, recapForStream, selectedOffsetSeconds])

  const matchedHeatmapPoint = useMemo(() => {
    if (selectedOffsetSeconds == null) return null
    return findNearestHeatmapPoint(heatmapPoints, selectedOffsetSeconds)
  }, [heatmapPoints, selectedOffsetSeconds])

  const selectedGameName = useMemo(() => {
    if (selectedOffsetSeconds == null) return null
    return gameNameAtOffset(chartGames, selectedOffsetSeconds)
  }, [chartGames, selectedOffsetSeconds])

  // Same resolver the Moments rail card uses, so the chart's jump and the
  // card's "Watch source" can never disagree about the timestamp.
  const selectedVodJump = useMemo(() => {
    if (!selectedRollup) return null
    return resolveMomentVodJump({
      rollup: selectedRollup,
      startedAt: stream?.startedAt,
      recapMoment: matchedRecapMoment,
      vodLinkState,
      vodAlignSeconds: detail?.vodAlignSeconds,
      vodDurationSeconds: detail?.vodDurationSeconds,
    })
  }, [
    detail?.vodAlignSeconds,
    detail?.vodDurationSeconds,
    matchedRecapMoment,
    selectedRollup,
    stream?.startedAt,
    vodLinkState,
  ])

  const syncLabel = useMemo(() => {
    const rollups = detail?.rollups ?? []
    const hasChat = rollups.some((row) => (row.chatCount ?? 0) > 0 || (row.totalEmoteCount ?? 0) > 0)
    const hasViewers = rollups.some((row) => (row.viewerSamples ?? 0) > 0 || (row.viewerAvg ?? 0) > 0)
    return syncCtaLabel({ syncing, hasChatRollups: hasChat, hasViewerSamples: hasViewers })
  }, [detail?.rollups, syncing])

  const qualityDiagnosis = useMemo(
    () =>
      diagnoseStreamQuality({
        detail,
        summaryMetrics: summaryQuery.data?.metrics,
        analyticsQuality: summaryQuery.data?.analyticsQuality ?? detail?.analyticsQuality,
        isLive: isActiveLiveCollector,
        syncing: syncing || detail?.state === 'syncing',
      }),
    [detail, summaryQuery.data, isActiveLiveCollector, syncing],
  )

  const activeSyncStatus = liveSyncStatus ?? syncQuery.data ?? null

  // d3-v2 session-original column fill (useSessionColumnFill): from 1280 px,
  // with Moments open, the chart grows when the top moment rows run past it.
  // The list shows the top three (Aron 2026-10-15), so it never adds rows.
  const centerColumnRef = useRef<HTMLElement | null>(null)
  const rightColumnRef = useRef<HTMLElement | null>(null)
  // The Moments list's ranking (pin N is row N): also what a chart bar locks (F23).
  const stripMoments = useMemo(() => {
    if (!recapMomentsAvailable || !recapForStream) return []
    return sessionStripMoments({
      recap: recapForStream,
      hasReactionCoverage: stripHasReactionCoverage(recapForStream),
      heatmapPoints,
      streamStartedAt: stream?.startedAt,
      topEmotesCatalog: detailForRender?.topEmotes,
      streamEdges: sessionEdges,
      rollups: sessionRollups,
      order: layoutV2 ? 'chat' : undefined,
    })
  }, [recapMomentsAvailable, recapForStream, heatmapPoints, stream?.startedAt, detailForRender?.topEmotes, sessionEdges, sessionRollups, layoutV2])
  const stripMomentCount = stripMoments.length
  // Choices board (31 Dec) 2A: the stats row opens with the busiest minute. Its button does what a moment card's Play does.
  const busiestMinute = useMemo(
    () => (layoutV2 ? sessionBusiestMinute({ rollups: measuredRollups, startedAt: stream?.startedAt, moments: stripMoments, topEmotesCatalog: detailForRender?.topEmotes }) : null),
    [layoutV2, measuredRollups, stream?.startedAt, stripMoments, detailForRender?.topEmotes],
  )
  const busiestCanPlay = vodLinkState.status === 'linked' && sessionCanPlay({ vodId: streamVodId, vodAlignSeconds: detail?.vodAlignSeconds })
  const watchBusiest = () => {
    if (!busiestMinute) return
    handleJumpToRecapOffset(busiestMinute.offsetSeconds)
    handlePlayRecapOffset(busiestMinute.offsetSeconds)
  }
  // Expand (B2, 2026-10-21) moves the side columns under the chart, so there is no column to fill: off while it is on.
  const [chartExpanded, setChartExpanded] = useState(false)
  const oneColumnLayout = useOneColumnLayout()
  // The page a stream row in the streams column was tapped to open, until a read answers.
  const streamColumnTappedPath = useRef<string | null>(null)
  const columnFill = useSessionColumnFill(
    { center: centerColumnRef, right: rightColumnRef, momentsPanel: momentsPanelRef },
    {
      enabled: !chartFocused && !chartExpanded && !channelNotRecorded && stripMomentCount > 0,
      hold: rightPanelTab !== 'moments',
      totalMoments: stripMomentCount,
      growChart: true,
      padAllowed: SESSION_OWNER_SWITCHES.columnFillPad,
      maxRows: SESSION_MOMENTS_SHOWN,
      revision: `${canonicalStreamId || targetQueryStreamId}:${streamsVisible ? 1 : 0}`,
    },
  )

  // F23: a chart bar locks the best ranked moment it holds; the strip lists the bar's moments with their rank.
  const streamStartMs = stream?.startedAt ? Date.parse(stream.startedAt) : Number.NaN
  const barSecondsSpan = useCallback(
    (span: { startMs: number; endMs: number }) => ({
      startSec: (span.startMs - streamStartMs) / 1000,
      endSec: (span.endMs - streamStartMs) / 1000,
    }),
    [streamStartMs],
  )
  // A one-minute click carries no bar (the chart locks only wider bars), so the nearest moment (A1) is measured
  // from the selected minute itself.
  const selectedMinuteSpan = useMemo(() => {
    if (!selectedRollup) return null
    const startMs = Date.parse(selectedRollup.minuteTs)
    return Number.isFinite(startMs) ? { startMs, endMs: startMs + 60_000 } : null
  }, [selectedRollup])
  const momentOffsetInBar = useCallback(
    (span: { startMs: number; endMs: number }) => {
      if (!Number.isFinite(streamStartMs) || !stripMoments.length) return null
      const best = bestMomentInSpan(stripMoments, barSecondsSpan(span))
      return best ? recapMomentAnalyticalOffset(best) : null
    },
    [barSecondsSpan, streamStartMs, stripMoments],
  )
  // A Moments row or pin selects at the moment's own offset; a table or chart minute doesn't.
  const selectionIsMoment = selectedAnchorOffsetSeconds != null
    && stripMoments.some(moment => recapMomentAnalyticalOffset(moment) === selectedAnchorOffsetSeconds)
  // The chart locks the bar that holds a selected moment. v2 (exact-minute call, 11 Dec): a moment opens its own
  // minute on every width, as on desktop's 1-minute bars, so the card shows that minute; a bar tapped on purpose
  // still locks (AnalyticsChart onBarClick).
  const momentLocksBar = selectionIsMoment && !layoutV2
  // The strip's "N more": the Moments tab with the list open past the collapsed rows.
  const handleShowMoreMoments = useCallback(() => {
    handleRightPanelTab('moments')
    requestAnimationFrame(() => {
      const more = momentsPanelRef.current?.querySelector<HTMLButtonElement>('[data-moment-list-more][aria-expanded="false"]')
      more?.click()
    })
  }, [handleRightPanelTab])

  // "Data: <label>" in the meta line opens the Status tab (inside the Session
  // details fold while the chart is focused) and moves focus to it.
  const handleOpenStatusTab = useCallback(() => {
    const column = rightColumnRef.current
    if (column && column.tagName === 'DETAILS') (column as HTMLDetailsElement).open = true
    handleRightPanelTab('status')
    requestAnimationFrame(() => {
      const tab = document.getElementById('session-tab-status')
      if (!tab) return
      const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      tab.closest('[data-session-details-tabs]')?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
      tab.focus({ preventScroll: true })
    })
  }, [handleRightPanelTab])

  // Layout v2 (F1 ★B, 12-12): the stream's games are the meta line's own last row. While the games read is out
  // that row is held empty, so the list lands without moving the stats under it. An answer already in the cache
  // at the first draw (no games) never holds it. Once a draw has held it, it stays held for this stream even if
  // the answer is empty: letting it go would move everything under it. (Hooks: above the early returns.)
  const gamesRead = Boolean(layoutV2 && showGameSegments && targetQueryStreamId)
  const gamesReadOut = gamesRead && gamesQuery.isPending
  const [gamesRowHeldFor, setGamesRowHeldFor] = useState<string | null>(null)
  useEffect(() => {
    if (gamesReadOut) setGamesRowHeldFor(String(targetQueryStreamId))
  }, [gamesReadOut, targetQueryStreamId])
  const holdGamesRow = gamesRead && (gamesReadOut || gamesRowHeldFor === String(targetQueryStreamId))

  // ★7A: the reveal runs when the grey placeholders of a stream switch give way to the stream's figures. The page's
  // first draw (nothing shown yet) and reduced motion come in at once, as before. (Hooks: above the early returns.)
  const shellRef = useRef<HTMLElement | null>(null)
  const tabListRef = useRef<HTMLDivElement | null>(null)
  useGlideFill(tabListRef, '[aria-selected="true"]', motionEnabled)
  const revealPending = sessionResolving || (detailQuery.isLoading && !detail)
  const revealState = useRef<'idle' | 'shown' | 'switching'>('idle')
  useLayoutEffect(() => {
    if (revealPending) {
      if (revealState.current === 'shown') revealState.current = 'switching'
      return
    }
    const switched = revealState.current === 'switching'
    revealState.current = 'shown'
    const shell = shellRef.current
    if (switched && motionEnabled && shell) revealSession(shell)
  }, [revealPending, motionEnabled])

  if (!channelLogin) {
    return (
      <section className="analytics-console" aria-label="StreamPulse analytics">
        <p className="muted">Missing channel login.</p>
      </section>
    )
  }

  if (sessionNotFound && missingSessionFallback != null) return <>{missingSessionFallback}</>

  // The channel route about to open its session draws the session page's loading state, not the
  // console it is leaving: the session page then draws once.
  const sessionContentReady = !sessionResolving && !effectiveSessionNotFound && !(detailQuery.isLoading && !detail)
    && !shouldRedirectLiveRouteToSession
  // The first session read is out: the chart skeleton stands in, and the meta line keeps its slot hidden
  // (its items arrive with the read and would slide across it).
  const sessionReadPending = sessionResolving || shouldRedirectLiveRouteToSession
    || (!effectiveSessionNotFound && detailQuery.isLoading && !detail)
  // "Watch VOD" joins the meta line once a read names the archive: the session read, the recap, or
  // this stream's row in the channel list (the only one that names it for many ended streams).
  const sessionListRowKnown = sidebarStreams.some(row => String(row.streamId) === String(targetQueryStreamId ?? ''))
  const vodLinkPending = !streamVodId && (
    (recapReadEnabled && recapQuery.isPending) || (!sessionListRowKnown && listsLoading)
  )
  // The status, summary and archive reads can still add to the meta line: it stays visible but keeps
  // the height the phone layouts reserve for it until they settle.
  const sessionMetaSettling = !sessionReadPending && (
    (statusReadEnabled && statusQuery.isPending) || (summaryReadEnabled && summaryQuery.isPending) || vodLinkPending
  )
  // A failed read keeps the channel's name and the header's height. The reason and Try again take the meta line's
  // slot, so nothing under the header moves when the read gives up.
  const sessionReadFailed = sessionLoadFailed && !sessionNotFound && !channelNotRecorded
  // A status heading (never recorded, an unknown date, not found) says so in the h1; every other heading is the
  // channel's name (C1, 11-11).
  const statusHeading = channelNotRecorded
    ? channelLogin
    : unresolvedSessionAlias
    ? `No stream found for ${streamId}`
    : sessionNotFound
    ? `Stream ${streamId} not found`
    : null
  const channelName = stream?.displayName?.trim()
    || twitchChannel?.displayName?.trim()
    || liveQuery.data?.stream?.displayName?.trim()
    || channelLogin
  const headerTitle = statusHeading ?? channelName
  const missingSession = layoutV2 && sessionNotFound && !channelNotRecorded
  // The stream's own title: one grey line under the header, in full on hover and to screen
  // readers. When the detail title is a "Syncing..." placeholder it falls back to the real
  // broadcast title from the live frame / matched sidebar record. A session route takes the
  // live frame's title only from the frame it shows or stands in with.
  const streamTitle = statusHeading == null && !sessionReadFailed
    ? [
        stream?.title,
        isLiveRoute || currentLiveTarget ? liveQuery.data?.stream?.title : liveStandIn?.stream?.title,
        matchedStream?.title,
        streamsData?.items?.[0]?.title,
      ].map(title => title?.trim() ?? '').find(title => !isPlaceholderStreamTitle(title)) ?? null
    : null
  // A finished stream's page opens with the picture of its busiest minute (SessionTop). A live one, a failed read and a
  // stream with no busiest minute keep the numbers row's version.
  const topPictureLeads = layoutV2 && statusHeading == null && !channelNotRecorded && !missingSession && !sessionReadFailed
    && !isLiveRoute && !sessionIsLive && liveNowLogin == null && (statCardsPending || (Boolean(busiestMinute) && Boolean(streamVodId)))
  const streamStatePill = sessionIsLive ? 'live' : sessionEnded ? 'ended' : null
  // Expand folds the existing side columns exactly as Focus chart, without changing the channel headline.
  const focusLayout = !missingSession && (chartFocused || chartExpanded)
  // Z01 (11-13, SESSION-MOMENTS-11): one column (under 1280 px) puts the Moments tabs right after the chart
  const momentsUnderChart = oneColumnLayout && !focusLayout
  // In one column the streams list sits under the chart's reserved height. Rendered while the first read is
  // out, a short answer (no minute data) slid it up to 900 px into view, a layout shift of 0.65 at 390 px.
  // It appears once the read answers (a failed read ends the wait too). The page a row in the list was tapped
  // to open keeps it, so the row just tapped keeps its place and focus.
  const holdStreamColumn = momentsUnderChart && sessionReadPending
    && streamColumnTappedPath.current !== location.pathname
  if (!sessionReadPending) streamColumnTappedPath.current = null
  const consoleGridClassName = focusLayout
    ? 'grid grid-cols-1 gap-4'
    : streamsVisible
      // v2 widens the streams column for its one-line titles (Aron, 10 Dec: "widen the stream titles length")
      ? layoutV2
        ? 'grid grid-cols-1 gap-4 xl:grid-cols-[296px_minmax(0,1fr)_340px] 2xl:grid-cols-[328px_minmax(0,1fr)_380px] xl:items-start'
        : 'grid grid-cols-1 gap-4 xl:grid-cols-[240px_minmax(0,1fr)_340px] 2xl:grid-cols-[260px_minmax(0,1fr)_380px] xl:items-start'
      : 'grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start'
  const centerColumnClassName = focusLayout
    ? 'order-1 min-w-0'
    : 'order-1 min-w-0 xl:order-2'
  const streamColumnClassName = focusLayout
    ? 'order-2 min-w-0 w-full'
    : 'order-3 min-w-0 w-full xl:order-1 xl:w-auto xl:self-stretch'
  const rightColumnClassName = focusLayout
    ? 'order-3 w-full min-w-0 space-y-3'
    : 'order-2 flex w-full min-w-0 flex-col gap-3 xl:order-3 xl:w-auto xl:self-stretch'
  const StreamColumn = focusLayout ? 'details' : 'aside'
  const RightColumn = focusLayout ? 'details' : 'aside'

  // L1: the Moments tab's placeholders stand while the recap answer is out
  // A failed session read never starts the recap request (it waits on the chart detail), so it is not
  // pending: the Moments panel says the read failed instead of loading forever (OP3-DES-011).
  const momentsRecapPending = !sessionLoadFailed && !recapRetrying && (recapQuery.isLoading || (recapQuery.isPending && !detail))
  // d3-v2 session-original: "Watch VOD" sits in the meta line; only a missing VOD still says why under the chart.
  const noVodNote = !streamVodId ? (
    <p className={`text-xs font-semibold ${noVodLine.failed ? 'text-amber-200' : 'text-zinc-400'}`} data-session-vod-line data-vod-status={vodLinkState.status}>
      {noVodLine.text}
    </p>
  ) : null
  const sessionDetailsTabs = (
    <div
      className="flex w-full min-h-0 flex-1 flex-col overflow-hidden rounded border border-white/[0.07] bg-white/[0.025]"
      data-session-details-tabs
    >
      <div className="ssp-tl-w flex shrink-0 border-b border-white/[0.07] bg-white/[0.012]">
        <div ref={tabListRef} role="tablist" aria-label="Stream details" className="ssp-tl flex min-w-0 flex-1 text-xs font-semibold">
          {(layoutV2 ? RIGHT_PANEL_TABS_V2 : RIGHT_PANEL_TABS).map((tab, tabIndex, tabs) => (
            <button
              key={tab}
              id={`session-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={rightPanelTab === tab}
              aria-controls={`session-panel-${tab}`}
              tabIndex={rightPanelTab === tab ? 0 : -1}
              onClick={() => handleRightPanelTab(tab)}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
                event.preventDefault()
                const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (tabIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
                const next = tabs[nextIndex]!
                handleRightPanelTab(next)
                document.getElementById(`session-tab-${next}`)?.focus()
              }}
              className={`ssp-tab min-h-11 flex-1 px-2 py-2 text-center transition border-r border-white/[0.07] last:border-r-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-300 ${
                rightPanelTab === tab ? 'bg-white/[0.028] text-zinc-200' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {TAB_LABELS[tab]}
            </button>
          ))}
        </div>
        {/* The open tab's (i), beside the tabs and outside the tablist: Moments and Top rated have one. */}
        <span className="ssp-tl-i" data-off={rightPanelTab !== 'moments' && rightPanelTab !== 'rated' ? 'true' : undefined}>
          {rightPanelTab === 'rated'
            ? <SessionInfoToggletip key="rated" tip={RATED_TIP} label="About Top rated" />
            : <SessionInfoToggletip key="moments" tip={MOMENTS_TIP} label="About Pulse Moments" />}
        </span>
      </div>
      {/* Every panel stays in the page (inactive ones hidden), so a control
          pointing at a panel always resolves; only the open one renders its content. */}
      <div
        ref={momentsPanelRef}
        id="session-panel-moments"
        role="tabpanel"
        aria-labelledby="session-tab-moments"
        tabIndex={0}
        hidden={rightPanelTab !== 'moments'}
        className={`ssp-tp min-h-0 flex-1 flex-col p-0 ${rightPanelTab === 'moments' ? 'flex' : 'hidden'}`}
      >
        {rightPanelTab === 'moments' ? (
          // While the recap answer is out: the reel's shape in grey (L1), not a stand-in list; scoring one
          // cost ~100 ms of the session's first render on a phone (PR #122 bench).
          recapMomentsAvailable && recapForStream ? (
            <SessionRecapMomentsStrip
              recap={recapForStream}
              streamStartedAt={stream?.startedAt}
              selectedOffsetSeconds={selectedOffsetSeconds}
              onSelectOffset={handleJumpToRecapOffset}
              onReleaseOffset={() => handleSelectRollup(null)}
              onPreviewOffset={handlePreviewRecapOffset}
              layout="rightRail"
              rollups={detail?.momentRollups ?? detail?.rollups ?? []}
              heatmapPoints={heatmapPoints}
              topEmotesCatalog={detailForRender?.topEmotes}
              games={chartGames}
              vodId={streamVodId}
              vodAlignSeconds={detail?.vodAlignSeconds}
              vodDurationSeconds={detail?.vodDurationSeconds}
              reel={SESSION_OWNER_SWITCHES.momentsReel}
              streamEdges={sessionEdges}
              order={layoutV2 ? 'chat' : undefined}
              layoutV2={layoutV2}
              recording={vodRecording}
              onPlayOffset={handlePlayRecapOffset}
            />
          ) : (layer2Enabled && momentsRecapPending) || shouldRedirectLiveRouteToSession ? (
            <SessionMomentsLoading orderLine={layoutV2} />
          ) : recapUnavailable ? (
            <>
              <SessionMomentsFallbackNotice
                ranked={Boolean(minuteRecap)}
                retrying={recapRetry === 'retrying'}
                failedAgain={recapRetry === 'failed'}
                onRetry={handleRetryRecap}
              />
              {minuteRecap ? (
                <SessionRecapMomentsStrip
                  recap={minuteRecap}
                  streamStartedAt={stream?.startedAt}
                  selectedOffsetSeconds={selectedOffsetSeconds}
                  onSelectOffset={handleJumpToRecapOffset}
                  onReleaseOffset={() => handleSelectRollup(null)}
                  onPreviewOffset={handlePreviewRecapOffset}
                  layout="rightRail"
                  rollups={detail?.momentRollups ?? detail?.rollups ?? []}
                  topEmotesCatalog={detailForRender?.topEmotes}
                  games={chartGames}
                  vodId={streamVodId}
                  vodAlignSeconds={detail?.vodAlignSeconds}
                  vodDurationSeconds={detail?.vodDurationSeconds}
                  reel={SESSION_OWNER_SWITCHES.momentsReel}
                  streamEdges={sessionEdges}
                  order={layoutV2 ? 'chat' : undefined}
                  layoutV2={layoutV2}
                  recording={vodRecording}
                  onPlayOffset={handlePlayRecapOffset}
                />
              ) : (
                <MomentReviewPanel
                  rollups={detail?.momentRollups ?? detail?.rollups ?? []}
                  selectedRollup={selectedRollup}
                  previewRollup={previewRollup}
                  onSelectRollup={handleSelectRollup}
                  onPreviewRollup={setPreviewRollup}
                  topEmotesCatalog={detailForRender?.topEmotes}
                  heatmapPoints={heatmapPoints}
                  streamStartedAt={stream?.startedAt}
                  streamEdges={sessionEdges}
                  loadFailed={sessionLoadFailed || Boolean(detail?.minutesReadFailed)}
                  embedded
                />
              )}
            </>
          ) : (
            <MomentReviewPanel
              rollups={detail?.momentRollups ?? detail?.rollups ?? []}
              selectedRollup={selectedRollup}
              previewRollup={previewRollup}
              onSelectRollup={handleSelectRollup}
              onPreviewRollup={setPreviewRollup}
              topEmotesCatalog={detailForRender?.topEmotes}
              heatmapPoints={layer2Enabled ? heatmapPoints : undefined}
              streamStartedAt={stream?.startedAt}
              streamEdges={sessionEdges}
              loadFailed={sessionLoadFailed || Boolean(detail?.minutesReadFailed)}
              embedded
            />
          )
        ) : null}
      </div>
      {layoutV2 ? (
        <div
          id="session-panel-rated"
          role="tabpanel"
          aria-labelledby="session-tab-rated"
          tabIndex={0}
          hidden={rightPanelTab !== 'rated'}
          className={`ssp-tp min-h-0 flex-1 flex-col p-0 ${rightPanelTab === 'rated' ? 'flex' : 'hidden'}`}
        >
          {rightPanelTab !== 'rated' ? null : layer2Enabled && momentsRecapPending ? <SessionMomentsLoading orderLine={layoutV2} /> : recapUnavailable && !recapForStream ? (
            <p className="ssl-rt-0">Ratings couldn’t be loaded.</p>
          ) : (
            <TopRatedMoments
              moments={recapForStream?.topMoments}
              rollups={detail?.momentRollups ?? detail?.rollups ?? []}
              streamStartedAt={stream?.startedAt}
              topEmotesCatalog={detailForRender?.topEmotes}
              selectedOffsetSeconds={selectedOffsetSeconds}
              onSelectOffset={handleJumpToRecapOffset}
              onReleaseOffset={() => handleSelectRollup(null)}
            />
          )}
        </div>
      ) : null}
      <div
        id="session-panel-emotes"
        role="tabpanel"
        aria-labelledby="session-tab-emotes"
        tabIndex={0}
        hidden={rightPanelTab !== 'emotes'}
        className={`ssp-tp min-h-0 flex-1 flex-col p-0 ${rightPanelTab === 'emotes' ? 'flex' : 'hidden'}`}
      >
        {rightPanelTab === 'emotes' ? (
          <TopEmoteTable
            emotes={detailForRender?.topEmotes ?? []}
            selected={chartEmoteKeys}
            plottedKeys={chartEmoteKeysOrdered}
            onSelect={toggleSelected}
            embedded
            layout={sessionLayout}
            shareTotal={headerStats.emotes}
          />
        ) : null}
      </div>
      {layoutV2 ? null : <div
        id="session-panel-status"
        role="tabpanel"
        aria-labelledby="session-tab-status"
        tabIndex={0}
        hidden={rightPanelTab !== 'status'}
        className={`ssp-tp min-h-0 flex-1 flex-col p-0 ${rightPanelTab === 'status' ? 'flex' : 'hidden'}`}
      >
        {rightPanelTab === 'status' && layer2Enabled ? (
          <SyncStatusPanel detail={detail} syncStatus={activeSyncStatus} summaryMetrics={summaryQuery.data?.metrics} live={sessionIsLive} />
        ) : rightPanelTab === 'status' ? (
          <p className="p-4 text-xs font-semibold text-zinc-400">
            Open a stream from the list to see how it was measured.
          </p>
        ) : null}
      </div>}
    </div>
  )

  return (
    <section
      className="analytics-console text-zinc-200"
      aria-label={`Analytics for ${channelLogin}`}
      ref={shellRef}
      data-analytics-console-shell
      // the session layout v2 scopes its rules on parts it shares with the shipped page here (call 42)
      data-session-layout={layoutV2 ? 'v2' : undefined}
      data-session-missing={missingSession || undefined}
      // a failed read: the same floor as a missing session, so the streams list's Try again is not cut off
      data-session-failed={(sessionLoadFailed && !missingSession) || undefined}
      data-chart-focused={chartFocused ? 'true' : 'false'}
      data-streams-visible={streamsVisible ? 'true' : 'false'}
      data-shell-nested={shellNested ? 'true' : 'false'}
    >
      <div className="flex w-full flex-col gap-4">
        <SessionTop
          lead={topPictureLeads}
          pending={statCardsPending}
          minute={busiestMinute}
          vodId={streamVodId}
          vodAlignSeconds={detail?.vodAlignSeconds}
          onWatch={busiestCanPlay ? watchBusiest : undefined}
        >
        <header data-session-header className="ssp-head flex flex-col gap-3 border-b border-white/[0.07] pb-4 lg:flex-row lg:flex-wrap lg:items-start lg:justify-between">
          {/* C1 (11-11): the channel's name is the headline, its picture beside it, and the
              badge row under it (Live or Ended, game, started, updated, Watch VOD). The hub and
              channel links stay the page's breadcrumb; the stream title is one grey line below. */}
          <div className={statusHeading == null ? 'ssp-id min-w-0 flex-1' : 'min-w-0 flex-1'}>
            {statusHeading == null ? (
              <SessionChannelAvatar name={channelName} src={twitchChannel?.avatar} live={sessionIsLive} />
            ) : null}
            {statusHeading == null && liveNowLogin ? <LiveNowTile login={liveNowLogin} lastMinuteMs={liveNowMinuteMs} held={liveNowHeld} /> : null}
            <SessionHeading
              className="ssp-h1 line-clamp-2 text-2xl font-black leading-[1.08] text-white [overflow-wrap:anywhere] lg:text-[32px]"
              title={headerTitle}
              data-channel-name={statusHeading == null || undefined}
            >
              {headerTitle}
              {layoutV2 && statusHeading == null && headerV2?.date ? (
                // the hidden comma keeps the name and the date two words for screen readers ("zackrawrr, Dec 9 stream")
                <span className="ssl-h1-date" data-session-heading-date><span className="sr-only">, </span>{headerV2.date}</span>
              ) : null}
            </SessionHeading>
            {channelNotRecorded || missingSession ? null : (
              <div
                className="ssp-meta-w"
                data-session-meta
                data-session-meta-pending={sessionReadPending || undefined}
                data-session-meta-settling={sessionMetaSettling || sessionReadFailed || undefined}
                data-session-meta-live={isLiveRoute || liveNowLogin != null || undefined}
                data-session-meta-failed={sessionReadFailed || undefined}
              >
                {sessionReadFailed ? (
                  <div className="ssp-fail">
                    <p role="alert">
                      {sessionLoadTimedOut
                        ? <>{isLiveRoute ? 'The latest stream for' : 'Stream'} <span className="tabular-nums">{isLiveRoute ? channelLogin : streamId}</span> took too long to load.</>
                        : <>Couldn’t load {isLiveRoute ? 'the latest stream for' : 'stream'} <span className="tabular-nums">{isLiveRoute ? channelLogin : streamId}</span>.</>}
                    </p>
                    <button
                      type="button"
                      onClick={() => { if (!retryQuery.isFetching) void retryQuery.refetch() }}
                      aria-disabled={retryQuery.isFetching || undefined}
                      aria-busy={retryQuery.isFetching || undefined}
                      data-session-detail-retry
                    >
                      {retryQuery.isFetching ? 'Trying again…' : 'Try again'}
                    </button>
                  </div>
                ) : (
                <div className="ssp-meta">
                  {streamStatePill ? (
                    <span className="mi" data-session-state={streamStatePill}>
                      <span className="ssp-pill">{streamStatePill === 'live' ? 'Live' : 'Ended'}</span>
                    </span>
                  ) : null}
                  {/* v2: the time range is the item (the games have their own row); it keeps the lifecycle sentence */}
                  {layoutV2 && headerV2?.range ? null : stream?.category ? <span className="mi">{stream.category}</span> : null}
                  <SessionLifecycleMeta
                    isLiveRoute={isLiveRoute}
                    isActiveLiveCollector={isActiveLiveCollector}
                    stream={stream}
                    syncing={syncing}
                    streamedLine={streamedLine}
                    rangeLine={layoutV2 ? headerV2?.range ?? null : null}
                    ended={sessionEnded}
                    hasChartData={
                      (detail?.rollups ?? []).some(rollupHasMinuteData)
                      || rollupsHaveViewerData(detail?.rollups ?? [])
                    }
                    hasVodLink={Boolean(streamVodId)}
                    sessionStreamId={targetQueryStreamId}
                    channelLogin={channelLogin}
                    buildSessionPath={buildSessionPath}
                  />
                  {/* v2: an ended stream has no Refresh (one stored read; Refreshed/Updated stay for live ones) */}
                  {layoutV2 && sessionEnded && !lastRefreshedAt ? null : (
                  <span className="mi" data-session-updated>
                    {lastRefreshedAt
                      ? <RelativeTimeText prefix="Refreshed" value={lastRefreshedAt} />
                      : sessionEnded
                        ? null
                        : <RelativeTimeText prefix={sessionIsLive || newestMeasuredAt == null ? 'Updated' : 'Last data'} value={sessionUpdatedAt} />}
                    <button
                      type="button"
                      className="ssp-rf"
                      onClick={() => void handleRefresh()}
                      disabled={refreshing}
                      aria-busy={refreshing || undefined}
                      aria-label="Refresh data"
                      title="Reload the chart and numbers"
                      data-session-refresh
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                        <path d="M21 3v5h-5" />
                        <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
                        <path d="M8 16H3v5" />
                      </svg>
                    </button>
                  </span>
                  )}
                  {sessionContentReady && !layoutV2 ? (
                    <CoverageStartMetaItem
                      offsetSeconds={detail?.coverageStartOffsetSeconds}
                      missingRanges={detail?.availability?.missingRanges}
                      message={detail?.availability?.coverageMessage}
                    />
                  ) : null}
                  {/* while the stream is on, Watch live says where to go; the VOD is still being recorded */}
                  {streamVodId && !(layoutV2 && sessionIsLive) ? (
                    <span className="mi">
                      <a
                        href={buildTwitchVodUrl(streamVodId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-session-watch-vod
                      >
                        Watch VOD
                      </a>
                    </span>
                  ) : null}
                  {layoutV2 ? (
                    <span className="mi">
                      <SessionDataPopover
                        open={dataOpen}
                        onOpenChange={handleDataOpen}
                        detail={detail}
                        summaryMetrics={summaryQuery.data?.metrics}
                        pending={!detail && (detailQuery.isLoading || sessionResolving || sessionLoadFailed)}
                      >
                        <SyncStatusPanel detail={detail} syncStatus={activeSyncStatus} summaryMetrics={summaryQuery.data?.metrics} live={sessionIsLive} />
                      </SessionDataPopover>
                    </span>
                  ) : mode === 'public' ? (
                    <span className="mi">
                      <DataQualityButton
                        detail={detail}
                        summaryMetrics={summaryQuery.data?.metrics}
                        pending={!detail && (detailQuery.isLoading || sessionResolving || sessionLoadFailed)}
                        onOpen={handleOpenStatusTab}
                      />
                    </span>
                  ) : null}
                  {/* F1 ★B: the games, in play order, on their own last row (read in the order they show). Each name
                      keeps its words together; a long list wraps between names, and on a phone keeps to two rows. */}
                  {layoutV2 && headerV2?.range && headerV2.gameNames.length ? (
                    <SessionGamesRow
                      key={String(targetQueryStreamId)}
                      names={headerV2.gameNames}
                      title={headerV2.games ?? undefined}
                      held={holdGamesRow}
                    />
                  ) : holdGamesRow ? (
                    <span
                      className="mi"
                      data-session-games-slot
                      data-session-games-pending={holdGamesRow ? '' : undefined}
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
                )}
              </div>
            )}
          </div>
          {channelNotRecorded || missingSession || !enableLayoutControls ? null : (
            // Three-column layout tools: from 1280 px only (d3-v2 session-original).
            <div data-session-header-actions className="ssp-acts hidden shrink-0 flex-wrap items-center gap-2 xl:flex">
              {layoutV2 && !focusLayout && streamsVisible && sidebarStreams.length > 0 ? (
                <button type="button" className="ssp-act ssl-skip" onClick={event => {
                  const shell = event.currentTarget.closest('[data-analytics-console-shell]')
                  const list = shell?.querySelector('[data-stream-list]')
                  ;(list?.querySelector<HTMLElement>('[data-stream-row-id][aria-current="page"]')
                    ?? list?.querySelector<HTMLElement>('[data-stream-row-id]'))?.focus()
                }}>Skip to streams</button>
              ) : null}
              {layoutV2 && !focusLayout ? (
                <button type="button" className="ssp-act ssl-skip" onClick={() => {
                  handleRightPanelTab('moments')
                  rightColumnRef.current?.querySelector<HTMLElement>('#session-tab-moments')?.focus()
                }}>Skip to moments</button>
              ) : null}
              <button
                type="button"
                aria-expanded={streamsVisible}
                aria-controls="analytics-console-streams"
                onClick={event => glideLayout(event.currentTarget, () => setStreamsVisible(value => !value), motionEnabled)}
                className="ssp-act"
              >
                {streamsVisible ? 'Hide streams' : 'Show streams'}
              </button>
              {/* The label says the state ("Exit chart focus"), so no aria-pressed: with both, a screen reader heard
                  "Exit chart focus, toggle button, pressed". data-on carries the look. */}
              <button
                type="button"
                data-on={chartFocused || undefined}
                onClick={event => glideLayout(event.currentTarget, () => setChartFocused(value => !value), motionEnabled)}
                className="ssp-act ssp-act-focus"
              >
                {chartFocused ? 'Exit chart focus' : 'Focus chart'}
              </button>
            </div>
          )}
          {statusHeading == null ? (
            // Its slot is held while the title is out, so nothing under it moves when it lands.
            <p className="ssp-title lg:basis-full" data-session-title title={streamTitle ?? undefined}>
              {streamTitle}
            </p>
          ) : null}
        </header>
        {channelNotRecorded || missingSession ? null : layoutV2 ? (
        <section className="ssp-stats ssl-stats" data-session-stat-row data-session-stats-v2 data-no-busiest={!statCardsPending && !busiestMinute ? '' : undefined} aria-label="Stream figures">
          {statCardsPending || busiestMinute
            ? <BusiestInRow minute={statCardsPending ? null : busiestMinute} onWatch={busiestCanPlay ? watchBusiest : undefined} />
            : null}
          <StatCard
            label={peakLabel}
            value={statCardsPending ? '-' : statCardClasses.peak.placeholder ?? count(headerStats.peak)}
            tone={statCardClasses.peak.muted ? STAT_PLACEHOLDER_MUTED_CLASS : 'text-cyan-300/90'}
            line={cardLine('viewers')}
            sub={statCardsPending ? null : headerV2?.peakSub}
            subSlot
          />
          <StatCard
            label="Chat messages"
            value={statCardsPending ? '-' : statCardClasses.chat.placeholder ?? count(headerStats.chat)}
            tone={statCardClasses.chat.muted ? STAT_PLACEHOLDER_MUTED_CLASS : 'text-violet-300/90'}
            line={cardLine('chat')}
            sub={statCardsPending || statCardClasses.chat.placeholder ? null : headerV2?.chatSub}
            subSlot
          />
          <StatCard
            label="Emote uses"
            value={statCardsPending ? '-' : statCardClasses.emoteUses.placeholder ?? count(headerStats.emotes)}
            tone={statCardClasses.emoteUses.muted ? STAT_PLACEHOLDER_MUTED_CLASS : 'text-emerald-300/90'}
            line={cardLine('emotes')}
            sub={statCardsPending || statCardClasses.emoteUses.placeholder ? null : headerV2?.emoteSub}
            subSlot
          />
          <StatCard
            label="Time tracked"
            value={measuredSpanValue}
            tone={measuredSpanValue === '-' ? STAT_PLACEHOLDER_MUTED_CLASS : undefined}
            sub={statCardsPending ? null : headerV2?.timeSub}
            subSlot
          />
        </section>
        ) : (
        <section className="ssp-stats grid grid-cols-2 gap-3 lg:grid-cols-6" data-session-stat-row aria-label="Stream figures">
          <StatCard
            label={sessionEnded ? 'Viewers at end' : 'Latest viewers'}
            value={statCardsPending ? '-' : statCardClasses.current.placeholder ?? count(headerStats.current)}
            tone={statCardClasses.current.muted ? STAT_PLACEHOLDER_MUTED_CLASS : 'text-cyan-300/90'}
          />
          <StatCard
            label="Average viewers"
            value={statCardsPending ? '-' : statCardClasses.average.placeholder ?? count(headerStats.avg)}
            tone={statCardClasses.average.muted ? STAT_PLACEHOLDER_MUTED_CLASS : undefined}
          />
          <StatCard
            label="Peak viewers"
            value={statCardsPending ? '-' : statCardClasses.peak.placeholder ?? count(headerStats.peak)}
            tone={statCardClasses.peak.muted ? STAT_PLACEHOLDER_MUTED_CLASS : undefined}
          />
          <StatCard
            label="Chat messages"
            value={statCardsPending ? '-' : statCardClasses.chat.placeholder ?? count(headerStats.chat)}
            tone={statCardClasses.chat.muted ? STAT_PLACEHOLDER_MUTED_CLASS : 'text-violet-300/90'}
          />
          <StatCard
            label="Emote uses"
            value={statCardsPending ? '-' : statCardClasses.emoteUses.placeholder ?? count(headerStats.emotes)}
            tone={statCardClasses.emoteUses.muted ? STAT_PLACEHOLDER_MUTED_CLASS : 'text-emerald-300/90'}
          />
          <StatCard
            label="Time tracked"
            value={measuredSpanValue}
            tone={measuredSpanValue === '-' ? STAT_PLACEHOLDER_MUTED_CLASS : undefined}
          />
        </section>
        )}
        </SessionTop>
        {channelNotRecorded ? <ChannelNotRecordedPanel login={channelLogin} suggest={suggestChannel} closest={renderClosestChannels?.(channelLogin)} /> : <>

        <div className={consoleGridClassName} data-analytics-console-grid>
          <section
            ref={centerColumnRef}
            className={centerColumnClassName}
            data-analytics-center-column
            style={columnFill.padPx ? ({ '--ssp-cpad': `${columnFill.padPx}px` } as CSSProperties) : undefined}
          >
            {sessionReadPending ? (
              <AnalyticsConsoleDataSkeleton minuteTableOutside={momentsUnderChart} seriesOnCards={layoutV2} />
            ) : null}
            {sessionReadFailed ? (
              <p className="ssp-chart-off" data-session-chart-unavailable>The chart shows here once the stream loads.</p>
            ) : null}
            {sessionNotFound ? (
              <div role="alert" className="rounded border border-amber-500/20 bg-amber-500/[0.06] px-4 py-8 text-center text-sm font-semibold text-amber-100/90">
                {unresolvedSessionAlias ? (
                  <>We looked through up to 100 recent streams and found none on <span className="tabular-nums">{streamId}</span>. Older streams may exist.</>
                ) : (
                  <>No stream found for <span className="tabular-nums">{streamId}</span>. Pick another from the streams list.</>
                )}
              </div>
            ) : null}
            {sessionContentReady ? (
            <div
              className="min-w-0 space-y-4"
              data-awaiting-games={isLive && gamesQuery.isLoading && !chartGames.length || undefined}
              data-awaiting-signals={(isLive || (layoutV2 && !sessionEnded)) && showSessionSignalTape
                && !sessionSignals.length && recapQuery.isLoading || undefined}
            >
              <StreamQualityBanner
                diagnosis={qualityDiagnosis}
                syncing={syncing}
                canSync={enableSyncActions}
                onSync={() => void handleSync()}
                onSyncViewers={() => void handleSync({ viewersOnly: true })}
              />
              {syncError ? (
                <p className="text-xs font-semibold text-red-300">{syncError}</p>
              ) : null}
              {syncNotice && !syncError ? (
                <p className="text-xs font-semibold text-violet-200">{syncNotice}</p>
              ) : null}
              {showSessionSignalTape ? (
                <SessionSignalTape
                  key={`${channelLogin}:${canonicalStreamId || targetQueryStreamId}`}
                  signals={sessionSignals}
                  selectedMinuteTs={selectedRollup?.minuteTs ?? null}
                  onSelectMinute={handleSignalMinuteSelect}
                />
              ) : null}
              <ChannelUsualPending.Provider value={usualWanted && usualQuery.isPending}>
              <AnalyticsChart
                channelUsual={usualWanted ? usualQuery.data : null}
                key={`analytics-chart:${channelLogin}:${canonicalStreamId || targetQueryStreamId || (isLiveRoute ? 'live' : 'pending')}`}
                detail={detailForRender}
                sessionLayout={sessionLayout}
                selectedEmotes={chartEmoteKeys}
                onSelectEmote={toggleSelected}
                onClearEmotePlots={clearEmotePlots}
                onResetEmotePlots={resetEmotePlots}
                selectedRollup={selectedRollup}
                previewRollup={previewRollup}
                selectedOffsetSeconds={selectedOffsetSeconds}
                previewOffsetSeconds={previewOffsetSeconds}
                onSelectRollup={handleSelectRollup}
                onSelectOffset={handleSelectOffset}
                onSelectReactionMoment={handleSelectReactionMoment}
                onPreviewReactionMoment={handlePreviewReactionMoment}
                onRefresh={() => void handleRefresh()}
                showRefreshControl={false}
                refreshing={refreshing}
                loading={detailQuery.isLoading && !detail}
                games={chartGames}
                canSync={enableSyncActions}
                syncing={syncing}
                onSync={() => void handleSync()}
                onChatOnlySync={enableSyncActions ? () => void handleSync({ forceChat: true }) : undefined}
                isLive={isLive}
                syncCtaLabel={syncLabel}
                syncViewerStatus={activeSyncStatus?.viewerStatus}
                viewMode={viewMode}
                onViewModeChange={handleViewMode}
                heatmapPoints={heatmapPoints}
                reactionMoments={reactionMoments}
                vodJump={selectedVodJump}
                viewerCaption={{ peak: headerStats.peak ?? null, avg: headerStats.avg ?? null }}
                stripPins={recapMomentsAvailable && recapForStream ? { recap: recapForStream, streamStartedAt: stream?.startedAt, heatmapPoints, topEmotesCatalog: detailForRender?.topEmotes, rollups: detail?.momentRollups ?? detail?.rollups ?? [], streamEdges: sessionEdges, onSelectOffset: handleJumpToRecapOffset, order: layoutV2 ? 'chat' : undefined, minuteTimes: layoutV2 } : null}
                extraPlotPx={columnFill.extraPlotPx}
                // Z01 (round 2): under 1280 px the Moments tabs sit between the plot and the "Minute-by-minute
                // table" line, both outside the chart region, so the region stays the chart and its loading reserve
                minuteTableOutside={momentsUnderChart}
                afterRegion={momentsUnderChart ? <>{noVodNote}<div data-session-moments-under-chart>{sessionDetailsTabs}</div></> : null}
                momentOffsetInBar={momentOffsetInBar}
                selectionIsMoment={momentLocksBar}
                onExpandedChange={setChartExpanded}
                selectedDetail={selectedRollup ? (bar: SessionChartBarLock | null) => <SelectedMomentCompactCard
                  // the host's actions for the selected minute (Save, View saved moments) sit in the card's header row
                  actions={canonicalStreamId && selectedOffsetSeconds != null && Number.isFinite(selectedOffsetSeconds) && selectedOffsetSeconds >= 0
                    ? withCopyLink(renderSelectedMomentActions?.({ login: channelLogin, streamId: canonicalStreamId, offsetSeconds: selectedOffsetSeconds,
                      at: Date.parse(selectedRollup.minuteTs), chatPerMin: selectedRollup.chatCount,
                      emotesPerMin: selectedRollup.totalEmoteCount, category: selectedGameName || undefined,
                      label: matchedHeatmapPoint?.reason && !selectedRollup.missing ? momentScoreReasonLabel(matchedHeatmapPoint.reason) : undefined }),
                      selectedOffsetSeconds, bar) : null}
                  revealPlayer={layoutV2}
                  quietScore={layoutV2}
                  layoutV2={layoutV2}
                  busiestOffsetSeconds={busiestMinute?.offsetSeconds}
                  barSpan={bar}
                  barMoments={(bar ?? (layoutV2 ? selectedMinuteSpan : null)) && Number.isFinite(streamStartMs)
                    ? momentsInBar(stripMoments, barSecondsSpan((bar ?? selectedMinuteSpan)!)) : null}
                  nearestMoment={(bar ?? selectedMinuteSpan) && Number.isFinite(streamStartMs)
                    ? nearestMomentToBar(stripMoments, barSecondsSpan(bar ?? selectedMinuteSpan!)) : null}
                  lockedMomentOffsetSeconds={bar ? selectedOffsetSeconds : null}
                  onLockMoment={handleJumpToRecapOffset}
                  playRequest={playRequest}
                  streamEdges={sessionEdges}
                  onZoomToBar={bar?.zoom}
                  onShowMoreMoments={stripMoments.length ? handleShowMoreMoments : undefined}
                  vodRecording={vodRecording}
                  // a minute with no data has no moment of its own; the nearest one belongs to another minute
                  recapMoment={selectedRollup.missing ? null : matchedRecapMoment}
                  vodAlignSeconds={detail?.vodAlignSeconds}
                  vodDurationSeconds={detail?.vodDurationSeconds}
                  rollup={selectedRollup}
                  rollups={detail?.momentRollups ?? detail?.rollups ?? []}
                  startedAt={stream?.startedAt}
                  vodLinkState={vodLinkState}
                  topEmotesCatalog={detailForRender?.topEmotes}
                  heatmapPoint={matchedHeatmapPoint}
                  gameName={selectedGameName}
                  games={chartGames}
                  vodId={streamVodId}
                  onClear={() => handleSelectRollup(null)}
                /> : null}
              />
              </ChannelUsualPending.Provider>
              {momentsUnderChart ? null : noVodNote}
            </div>
            ) : null}
          </section>

          {(missingSession || focusLayout || streamsVisible) && !holdStreamColumn ? (
            <StreamColumn
              id="analytics-console-streams"
              className={streamColumnClassName}
              data-analytics-stream-column
              onClickCapture={(event) => {
                const link = event.target instanceof Element ? event.target.closest('a[href]') : null
                if (!(link instanceof HTMLAnchorElement) || event.button !== 0
                  || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                streamColumnTappedPath.current = link.pathname
              }}
              {...(focusLayout
                ? {
                    open: streamsVisible,
                    onToggle: (event: SyntheticEvent<HTMLDetailsElement>) => {
                      setStreamsVisible(event.currentTarget.open)
                    },
                  }
                : {})}
            >
              {focusLayout ? (
                <summary className="cursor-pointer rounded border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-xs font-black uppercase text-zinc-300">
                  Streams
                </summary>
              ) : null}
              <div className={focusLayout ? 'mt-3' : 'contents'}>
                {SESSION_OWNER_SWITCHES.streamLimitCaption ? (
                  <p className="mb-2 text-xs text-zinc-400">Up to 100 recent stored streams</p>
                ) : null}
                <StreamSidebar
                  login={channelLogin}
                  streams={sidebarStreams}
                  loading={sidebarListLoading}
                  loadFailed={streamsListFailed}
                  streamsPartial={streamsPartial}
                  retrying={streamsQuery.isFetching}
                  onRetry={() => void streamsQuery.refetch()}
                  activeID={isHistoricalRoute ? streamId : undefined}
                  isLiveView={isLiveRoute}
                  liveState={otherLiveStream ? 'live' : detail?.stream?.lifecycleState === 'unknown' ? 'unknown' : channelIsLive || isActiveLiveCollector ? 'live' : isLiveRoute ? detail?.state : undefined}
                  liveStreamId={layoutV2 && isHistoricalRoute && !liveFrameMatchesTarget && !otherLiveStream ? undefined : liveActiveStreamId}
                  activeLive={sessionEnded ? false : sessionIsLive ? true : undefined}
                  liveSessionPath={
                    canonicalLiveSessionSlug
                      ? buildSessionPath(channelLogin, canonicalLiveSessionSlug)
                      : buildChannelPath(channelLogin)
                  }
                  syncedOnly={SESSION_OWNER_SWITCHES.syncedOnlyFilter && syncedOnlyFilter}
                  onSyncedOnlyChange={SESSION_OWNER_SWITCHES.syncedOnlyFilter ? setSyncedOnlyFilter : undefined}
                  showLiveRow={SESSION_OWNER_SWITCHES.sidebarLiveRow}
                  buildSessionPath={buildSessionPath}
                  buildChannelPath={buildChannelPath}
                  // Minutes that failed to arrive are not minutes this stream never had: the chart says so, with a retry.
                  activeMinutesUnavailable={activeMinutesUnavailable && !detail?.minutesReadFailed}
                  activeSyncEvidence={activeSyncEvidence}
                  layoutV2={layoutV2}
                />
              </div>
            </StreamColumn>
          ) : null}

          {/* One column puts the Moments tabs under the chart, which leaves this column empty: no empty
              grid row (and its gap). The Stream Recap card left it (Aron 2026-11-27, board session-rail-round3). */}
          {missingSession || momentsUnderChart ? null : (
          <RightColumn
            ref={rightColumnRef as never}
            className={rightColumnClassName}
            data-analytics-right-column
          >
            {focusLayout ? (
              <summary className="cursor-pointer rounded border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-xs font-black uppercase text-zinc-300">
                Stream details
              </summary>
            ) : null}
            <div className={focusLayout ? 'mt-3 space-y-3' : 'contents'}>
            {sessionDetailsTabs}
            </div>
          </RightColumn>
          )}
        </div>
        </>}
      </div>
    </section>
  )
}

/**
 * One honest panel for a channel StreamPulse has never recorded, in place of
 * the stat grid, stream list and chart (which would all be empty placeholders).
 */
function ChannelNotRecordedPanel({ login, suggest, closest }: { login: string; suggest?: { href: string; label: string }; closest?: ReactNode }) {
  // SRCH-5 (3A, 11-02): Twitch's answer turns the dead end into a next step. Only a
  // real answer says the account exists; a failed read never says it doesn't.
  const twitch = useQuery({
    queryKey: ['analytics', 'twitch-channel', login],
    queryFn: () => lookupTwitchChannel(login),
    staleTime: 5 * 60_000,
    retry: false,
  })
  const lookup = twitch.data
  const found = lookup && lookup.state === 'found' ? lookup : null
  return (
    // The room under the panel keeps the footer off the first screen, where the stream page's skeleton had it, so
    // neither this panel nor its two late lines (Twitch's answer, the closest names) moves anything in view.
    <div className="min-h-[calc(100svh-10rem)]">
    <section
      data-channel-not-recorded
      aria-labelledby="channel-not-recorded-title"
      className="rounded border border-white/[0.07] bg-white/[0.025] px-5 py-8 sm:px-8 sm:py-10"
    >
      <h2 id="channel-not-recorded-title" className="text-xl font-black leading-tight text-white">
        StreamPulse hasn&rsquo;t recorded <span className="break-words">{login}</span> yet
      </h2>
      <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-zinc-400">
        StreamPulse measures a list of tracked Twitch channels, and this one has no recorded streams, so
        there are no viewers, chat or moments to show.{' '}
        <Link to="/docs#coverage" className="text-teal-300 underline underline-offset-2 hover:text-teal-200">
          How coverage works
        </Link>
      </p>
      <div className="mt-5 min-h-[4.5rem] sm:min-h-8">
      {found ? (
        <p data-twitch-lookup="found" className="flex items-center gap-3 text-sm font-semibold text-zinc-200">
          {found.avatar ? (
            <img src={found.avatar} alt="" width={32} height={32} referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded-full bg-white/10" />
          ) : null}
          <span>
            <span className="font-black text-white">{found.displayName || login}</span> is on Twitch, not tracked yet.
          </span>
        </p>
      ) : twitch.isSuccess ? (
        <p data-twitch-lookup="unknown" className="max-w-2xl text-sm font-semibold leading-6 text-zinc-400">
          We can&rsquo;t check Twitch for <span className="break-words">{login}</span> right now. Check the spelling, or suggest it.
        </p>
      ) : null}
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          to="/analytics"
          className="inline-flex min-h-11 items-center rounded border border-teal-300/40 bg-teal-400/15 px-4 py-2 text-sm font-black text-teal-100 transition hover:bg-teal-400/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
        >
          Search tracked channels
        </Link>
        {suggest ? (
          <a
            href={suggest.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${suggest.label} (opens in a new tab)`}
            className="inline-flex min-h-11 items-center rounded border border-white/15 bg-white/[0.05] px-4 py-2 text-sm font-black text-zinc-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
          >
            {suggest.label}
          </a>
        ) : (
          <Link
            to="/feedback"
            className="inline-flex min-h-11 items-center rounded border border-white/15 bg-white/[0.05] px-4 py-2 text-sm font-black text-zinc-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
          >
            {found ? `Suggest ${login}` : 'Suggest a channel'}
          </Link>
        )}
      </div>
      {closest}
    </section>
    </div>
  )
}

/** The session page's phone width (Tailwind sm), where the games row keeps to two rows. */
const GAMES_PHONE = '(max-width: 767px)'
/** Between two games: a no-break space and an arrow, so an arrow never starts a row. */
const GAME_ARROW = `${String.fromCharCode(160)}→`

/**
 * The games row of the session header (F1 ★B, 12-12). On a phone it keeps to two rows: the games that fit, then
 * "+N more" at the end of the second row, a button that shows the rest in place ("Show fewer" folds them back).
 * Wider screens show every game. It measures before paint, so the folded row never draws long first. `held`: the
 * row held its slot while the games read was out, and on a phone keeps the two rows' height so the list lands
 * without moving what is under it.
 */
function SessionGamesRow({ names, title, held }: { names: readonly string[]; title?: string; held: boolean }) {
  const rowRef = useRef<HTMLSpanElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  // A new width, a phone/wide switch or the fonts landing ask for a new measure.
  const [epoch, setEpoch] = useState(0)
  // How many games show while folded (null: all), for the list and the epoch it was measured at.
  const [fit, setFit] = useState<{ key: string; shown: number | null } | null>(null)
  const key = `${names.join('\n')}#${epoch}`
  // A measure draws every game once, with the button at its widest, before paint.
  const measuring = !open && fit?.key !== key
  const count = open || measuring || fit?.shown == null ? names.length : fit.shown
  const hidden = names.length - count

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!measuring || !row) return
    let shown: number | null = null
    if (typeof window.matchMedia === 'function' && window.matchMedia(GAMES_PHONE).matches) {
      const style = getComputedStyle(row)
      const box = row.getBoundingClientRect()
      shown = sessionGamesFold(
        Array.from(row.querySelectorAll<HTMLElement>('.ssp-game'), (game) => game.getBoundingClientRect()),
        box.right - (parseFloat(style.paddingRight) || 0),
        parseFloat(style.columnGap) || 0,
        moreRef.current?.getBoundingClientRect().width ?? 0,
      )
    }
    setFit({ key, shown })
  }, [measuring, key])

  useEffect(() => {
    const row = rowRef.current
    if (!row) return undefined
    const again = () => setEpoch((value) => value + 1)
    let width = row.getBoundingClientRect().width
    const resize = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
        const next = row.getBoundingClientRect().width
        if (Math.abs(next - width) > 0.5) {
          width = next
          again()
        }
      })
      : null
    resize?.observe(row)
    const phone = typeof window.matchMedia === 'function' ? window.matchMedia(GAMES_PHONE) : null
    // Leaving the phone width closes the list too: wider screens show every game and no button.
    const switched = () => {
      if (!phone?.matches) setOpen(false)
      again()
    }
    phone?.addEventListener?.('change', switched)
    // Any face that lands later (a weight first used after mount included) changes the names' widths.
    document.fonts?.addEventListener?.('loadingdone', again)
    return () => {
      resize?.disconnect()
      phone?.removeEventListener?.('change', switched)
      document.fonts?.removeEventListener?.('loadingdone', again)
    }
  }, [])

  return (
    <span ref={rowRef} className="mi" data-session-games data-games-open={open || names.length === 1 ? '' : undefined} data-session-games-held={held ? '' : undefined} title={title}>
      {names.slice(0, count).map((name, index) => (
        <span key={index} className="ssp-game">
          {name}{index < names.length - 1 ? GAME_ARROW : null}
        </span>
      ))}
      {open || measuring || hidden > 0 ? (
        <button
          ref={moreRef}
          type="button"
          className="ssp-games-more"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          data-session-games-more
        >
          {open ? 'Show fewer' : `+${measuring ? names.length : hidden} more`}
          <span className="sr-only"> games</span>
        </button>
      ) : null}
    </span>
  )
}

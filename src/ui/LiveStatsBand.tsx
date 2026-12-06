import { useContext, useEffect, useId, useMemo, useRef, useState, useCallback } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { PanelLeavesContext } from './panelLeaves.ts'
import {
  deriveLiveStats,
  extensionRollupsForDerivation,
  formatMomentOffset,
  reactionAnalyticalOffset,
  toLiveStatsInputFromExtension,
  trendArrowGlyph,
  type LiveConfidenceState,
  type LiveStats,
  type LiveViewerMetadata,
  type TrendDirection,
} from '@streampulse/pulse-core'
import type { ExtensionEmote, ExtensionPeak, ExtensionRollup, PulsePayload } from '../shared/messages.ts'
import {
  fullHistoryActivationKey,
  hasStableFullHistoryActivation,
  hasValidatedFullHistory,
  makeFullHistoryActivation,
  type FullHistoryRequestResult,
} from '../shared/fullHistoryAuth.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'
import { GamesPlayedStrip } from './GamesPlayedStrip.tsx'
import { recordedEveryMinuteSince } from './ChatRidge.tsx'
import { PulseOverviewChart } from './PulseOverviewChart.tsx'
import type { ChartReadoutMode } from './ChartReadoutBand.tsx'
import { ChartMinuteInspectCard } from './ChartMinuteInspectCard.tsx'
import type { JumpResult } from './jumpMomentAction.ts'
import { SelectedMomentCard } from './SelectedMomentCard.tsx'
import { MomentCardSlot } from './MomentCardSlot.tsx'
import { RollingNumber } from './RollingNumber.tsx'
import { createChartHoverOffsetStore, createChartValueStore, useChartHoverOffset, useChartValuePick, type ChartHoverOffsetStore } from './chartHoverStore.ts'
import { resolvePinnedMomentPoint } from './chartSelectedMoment.ts'
import { usePinnedCardHold } from './pinnedCardExit.ts'
import {
  aggregateChartEmotes,
  buildEmoteOverlaySeries,
  CHART_WINDOW_SECONDS,
  DEFAULT_CHART_TIMELINE_WINDOW,
  pruneUnavailableEmoteSelections,
  selectedEmotesInPlotOrder,
  CHART_WINDOW_OPTIONS,
  chartEmptyMessage,
  chartWindowNeedsFullFetch,
  describeRollupGap,
  emoteAveragesFromRollups,
  emoteSelectionKey,
  findChartIndexByOffset,
  fullRollupsMissingStreamPrefix,
  MAX_PLOTTED_EMOTES,
  PLOT_PICKER_EMOTE_LIMIT,
  prepareChartRollups,
  resolveChartCoverageStartSeconds,
  toggleEmotePlotKeys,
  type ChartTimelineWindow,
} from './chatActivityEmotes.ts'
import { downsampleRollupsForChart } from './extensionChartPoints.ts'
import {
  chartHighlightedGameKey,
  chartVisibleRangeFromRollups,
  extensionGamesForOverviewChart,
  extensionRollupViewerCount,
  isRenderableGameName,
} from './extensionChartAdapter.ts'
import { firstViewerOffsetSeconds, firstActiveRollupOffset, isUnrecordedMinute, minuteEmoteTotal } from './chartRollupUtils.ts'
import { LiveMetricIcon } from './liveMetricIcons.tsx'
import { emoteSyncStatusLabel, emoteSyncStatusTone } from './emoteSync.ts'
import { overlayTextLinkButton } from './momentReasonStyles.ts'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { resolveMostReactedHeat, sortLiveHeatPoints } from './mostReacted.ts'
import { SevenTvEmotePanel } from './SevenTvEmotePanel.tsx'
import { ink, theme, tone } from './theme.ts'
import { resolveCoverageStartHint } from './coverageStartHint.ts'
import { useChartExpansion } from './motion/useChartExpansion.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'
import { EXITING } from './useExitPresence.ts'
import {
  MIN_MEANINGFUL_CHART_DURATION_SECONDS,
  shouldShowChartRail,
} from './ChartPositionRail.tsx'
import { ChartToolbar, ChartViewportControls, ChartZoomPreview } from './ChartViewportControls.tsx'
import { classifyViewerAvailability, newestMinuteOffset, topViewers } from './viewerAvailability.ts'
import { selectVisibleChartMomentPeaks } from './chartMomentMarkers.ts'
import {
  advanceFollowingLiveViewport,
  clampViewportToCoverage,
  clampViewportToMaxSpan,
  isFollowingLive,
  jumpToOffset as jumpChartViewportToOffset,
  MIN_VIEWPORT_SECONDS,
  resolveViewport,
  viewportDurationSeconds,
  zoomViewport,
  type ChartViewport,
} from './chartViewport.ts'

export interface LiveStatsBandProps {
  payload: PulsePayload
  backendUrl: string
  sidebarFill?: boolean
  compact?: boolean
  /** Floating below the video: wide and short, so the plot keeps 160 px and the Now island sits beside it. */
  wideDock?: boolean
  coverageStartOffsetSeconds?: number
  currentOffsetSeconds?: number
  isLive?: boolean
  /** When false, explain that the extension—not the backend—has paused refreshes. */
  autoUpdate?: boolean
  fullTimeline?: boolean
  showLoadFromStart?: boolean
  loadFromStartBusy?: boolean
  onLoadFromStart?: () => void
  onJumpToOffset?: (offsetSeconds: number) => JumpResult
  onOpenAnalytics?: (offsetSeconds: number) => void
  onRequestFullTimeline?: () => Promise<FullHistoryRequestResult>
  onChartWindowChange?: (window: ChartTimelineWindow) => void
  onPinOffset?: (offsetSeconds: number | null) => void
  /** Raw bucket selected on the chart; used when no ranked moment matches it. */
  onChartMinuteSelect?: (rollup: ExtensionRollup | null) => void
  /** Controlled raw bucket snapshot retained when its range is no longer loaded. */
  chartMinuteSelection?: ExtensionRollup | null
  /** Ranked backend moment selected from an opt-in chart marker. */
  onMomentSelect?: (peak: ExtensionPeak) => void
  pinOffsetSeconds?: number | null
  /** Transient ranked-moment preview supplied by the owning Overlay surface. */
  previewOffsetSeconds?: number | null
  /** Ranked-moment origin for the shared chart inspector; null means a raw chart minute. */
  selectedMomentOffsetSeconds?: number | null
  /**
   * Top Moments is shown: its card above the list shows a pinned ranked
   * moment, however it was picked. The chart still marks the minute but opens
   * no card for it; minutes picked on the chart keep their card here.
   */
  cardInList?: boolean
  hasVodContext?: boolean
  coverageTier?: string | null
  liveMetadata?: LiveViewerMetadata | null
  /** Marketing landing — read-only panel with no navigation or chart pinning. */
  demoMode?: boolean
  /** Over the minute card: where the viewer came from, on a replay of a stream still live. */
  arrivalNote?: ReactNode
}

const CONFIDENCE_STYLES: Record<
  LiveConfidenceState,
  { background: string; border: string; color: string }
> = {
  Synced: {
    background: 'rgba(16, 185, 129, 0.15)',
    border: 'rgba(52, 211, 153, 0.3)',
    color: ink('#6ee7b7'),
  },
  Collecting: {
    background: 'rgba(139, 92, 246, 0.15)',
    border: 'rgba(167, 139, 250, 0.3)',
    color: ink('#c4b5fd'),
  },
  'Waiting for first minute': {
    background: 'rgba(245, 158, 11, 0.15)',
    border: 'rgba(251, 191, 36, 0.3)',
    color: ink('#fcd34d'),
  },
  'Stats only': {
    background: tone('rgba(113, 113, 122, 0.15)'),
    border: tone('rgba(161, 161, 170, 0.3)'),
    color: ink('#a78bfa'),
  },
}

const COMPACT_NUMBER = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})
const STANDARD_NUMBER = new Intl.NumberFormat('en-US', {
  notation: 'standard',
  maximumFractionDigits: 1,
})

function formatSignedDelta(delta: number | null): string {
  if (delta === null) return '—'
  if (delta === 0) return '0'
  return delta > 0 ? `+${delta.toLocaleString()}` : `-${Math.abs(delta).toLocaleString()}`
}

function formatNumber(value: number): string {
  return (value >= 10_000 ? COMPACT_NUMBER : STANDARD_NUMBER).format(value)
}

function formatFreshnessAge(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return 'stale'
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)}h ago`
  if (seconds >= 60) return `${Math.floor(seconds / 60)}m ago`
  return `${Math.floor(seconds)}s ago`
}

/**
 * One identity for the component's life that always runs the latest render's
 * `fn`. The wrapper closes over this hook's scope only. A useCallback that
 * changes on polls, next to ones that change on clock ticks, keeps each
 * render's scope alive through the other's, so every poll's rollups pile up.
 */
function useLatestCallback<Args extends unknown[], Result>(fn: (...args: Args) => Result): (...args: Args) => Result {
  const latest = useRef(fn)
  latest.current = fn
  const [stable] = useState(() => (...args: Args) => latest.current(...args))
  return stable
}

function TrendArrow({ trend }: { trend: TrendDirection }) {
  const color = trend === 'up' ? ink('#34d399') : trend === 'down' ? ink('#f87171') : theme.textMuted
  return (
    <span style={{ ...styles.trendArrow, color }} aria-hidden>
      {trendArrowGlyph(trend)}
    </span>
  )
}

/** "8:33 PM" for a minute of a stream that started at `startedAt`; null when the start is unknown. */
function streamClock(startedAt: string | null | undefined, offsetSeconds: number): string | null {
  const start = startedAt ? Date.parse(startedAt) : Number.NaN
  if (!Number.isFinite(start)) return null
  return new Date(start + offsetSeconds * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export interface NowMetric {
  label: string
  kind: 'viewers' | 'chat' | 'emotes'
  /** The live number, as plain text. */
  value: string
  /** The line under it (5 min change, average); hidden while pointing so nothing jumps. */
  meta: ReactNode
  metaStyle?: CSSProperties
  trend?: TrendDirection | null
}

/**
 * The Now island (O1): one line that says "Right now", or "At 8:33 PM" while
 * the chart is pointed at or a minute is picked, over three numbers that follow
 * it. It replaces the separate readout band, so it keeps the band's
 * `data-chart-readout` hooks. Only this subscribes to the chart's hover store,
 * so moving across buckets re-renders it and not the whole panel.
 */
function NowReadout({
  hoverStore,
  rollups,
  chartOffsets,
  bucketed,
  selectedRollup,
  pinOffsetSeconds,
  previewOffsetSeconds,
  previewChartIndex,
  topEmotesForChips,
  viewerVisible,
  backendUrl,
  startedAt,
  isLive,
  metrics,
  metricsClass,
  badge,
  onClearSelection,
}: {
  hoverStore: ChartHoverOffsetStore
  rollups: ExtensionRollup[]
  chartOffsets: readonly number[]
  bucketed: boolean
  selectedRollup: ExtensionRollup | undefined
  pinOffsetSeconds: number | null
  previewOffsetSeconds: number | null
  previewChartIndex: number | null
  topEmotesForChips: ExtensionEmote[]
  viewerVisible: boolean
  backendUrl: string
  startedAt?: string | null
  isLive: boolean
  metrics: NowMetric[]
  metricsClass: string
  badge?: ReactNode
  onClearSelection?: () => void
}) {
  const chartHoverOffsetSeconds = useChartHoverOffset(hoverStore)
  const hoverChartIndex = chartHoverOffsetSeconds == null
    ? null
    : findChartIndexByOffset(chartOffsets, chartHoverOffsetSeconds, { bucketed })

  const readoutRollup = useMemo(() => {
    if (chartHoverOffsetSeconds != null) {
      const hovered = rollups.find(rollup => rollup.offsetSeconds === chartHoverOffsetSeconds)
      if (hovered) return hovered
      if (hoverChartIndex != null && rollups[hoverChartIndex]) {
        return rollups[hoverChartIndex]
      }
    }
    if (selectedRollup) return selectedRollup
    if (previewOffsetSeconds != null && previewChartIndex != null) {
      return rollups[previewChartIndex]
    }
    return undefined
  }, [chartHoverOffsetSeconds, rollups, hoverChartIndex, selectedRollup, previewOffsetSeconds, previewChartIndex])

  const minuteReadoutEmotes = readoutRollup?.topEmotes?.filter(emote => (emote.count ?? 0) > 0) ?? []
  const canShowStreamEmoteFallback = Boolean(
    readoutRollup
    && minuteEmoteTotal(readoutRollup) > 0
    && topEmotesForChips.length > 0,
  )
  const readoutEmotes = (minuteReadoutEmotes.length > 0
    ? minuteReadoutEmotes
    : canShowStreamEmoteFallback
      ? topEmotesForChips
      : []).slice(0, 3)
  const readoutEmoteScope = minuteReadoutEmotes.length > 0 ? 'minute' : 'stream'
  const emoteScopeLabel = readoutEmoteScope === 'minute'
    ? 'Top emotes in this minute'
    : 'Stream top emotes; this minute has no emote breakdown'

  const mode: ChartReadoutMode = readoutRollup && chartHoverOffsetSeconds != null
    && readoutRollup.offsetSeconds !== pinOffsetSeconds
    ? 'preview'
    : pinOffsetSeconds != null
      ? 'selected'
      : readoutRollup
        ? 'preview'
        : 'idle'
  const offset = readoutRollup?.offsetSeconds ?? pinOffsetSeconds
  const pointing = mode !== 'idle' && offset != null
  const label = !pointing
    ? isLive ? 'Right now' : 'Latest minute'
    : `At ${streamClock(startedAt, offset) ?? formatMomentOffset(offset)}`
  // A minute with no record (or one coverage calls missing) is not a quiet
  // minute: its chat and emotes read "—" and the line says "Not recorded".
  const unrecorded = pointing && readoutRollup != null && isUnrecordedMinute(readoutRollup)
  // A locked minute's header is the board's: its time and "Back to now". The
  // minute card under the chart carries its emotes; the feed badge describes
  // the live feed, so it steps aside while the line names another minute.
  const locked = mode === 'selected'
  const pointed = (kind: NowMetric['kind']): string => {
    if (!readoutRollup) return '—'
    if (unrecorded && kind !== 'viewers') return '—'
    const value = kind === 'viewers'
      ? viewerVisible ? extensionRollupViewerCount(readoutRollup) : null
      : kind === 'chat' ? readoutRollup.chatCount : minuteEmoteTotal(readoutRollup)
    return typeof value === 'number' && Number.isFinite(value) ? formatNumber(value) : '—'
  }

  return (
    <div
      className="pulse-now"
      data-chart-readout="true"
      data-chart-readout-state={mode}
      data-now-pointing={pointing ? 'true' : undefined}
      aria-live={mode === 'selected' ? 'polite' : 'off'}
      aria-atomic="true"
    >
      <div className="pulse-now-h">
        <h3 className="pulse-now-l" title={pointing && offset != null ? formatMomentOffset(offset) : undefined}>{label}</h3>
        {pointing && !locked && !unrecorded && readoutEmotes.length > 0 ? (
          <span
            className="pulse-rb-emotes"
            aria-label={emoteScopeLabel}
            data-chart-readout-emotes="true"
            data-chart-readout-emote-scope={readoutEmoteScope}
            title={emoteScopeLabel}
          >
            {readoutEmotes.map((emote, index) => (
              // Keyed by place, so moving across minutes swaps the picture in the same node instead of remounting three images.
              <span
                key={index}
                className="pulse-rb-emote"
                data-chart-readout-emote="true"
                title={`${emote.name}${readoutEmoteScope === 'stream' ? ' · stream total' : ''}`}
              >
                <PulseEmoteImg
                  emote={emote}
                  backendUrl={backendUrl}
                  width={16}
                  height={16}
                  style={styles.nowEmoteImg}
                  showHoverPreview={false}
                  previewFocusable={false}
                  eager
                />
              </span>
            ))}
          </span>
        ) : null}
        {pointing ? null : badge}
        {/* Hidden (visibility: hidden, so out of the Tab order too) and out of the flow, so it never wraps the line; shown, it sits at the line's end.
            In a tight island it reads "Now" so the time stays whole; its name stays "Back to now". */}
        <button
          type="button"
          className="pulse-now-back"
          aria-label="Back to now"
          data-on={mode === 'selected' && onClearSelection ? 'true' : undefined}
          onClick={() => onClearSelection?.()}
        >
          <span className="pulse-now-back-lead">Back to </span><span className="pulse-now-back-tail">now</span>
        </button>
      </div>
      <div className={metricsClass} data-chart-readout-metrics={pointing ? 'true' : undefined}>
        {metrics.map(metric => (
          <div key={metric.kind} className="pulse-metric">
            <span className="pulse-metric-label">{metric.label}</span>
            <span className="pulse-metric-row">
              <LiveMetricIcon kind={metric.kind} />
              <span className="pulse-metric-value"><RollingNumber value={pointing ? pointed(metric.kind) : metric.value} instant={chartHoverOffsetSeconds != null} /></span>
              {!pointing && metric.trend ? <TrendArrow trend={metric.trend} /> : null}
            </span>
            {unrecorded && metric.kind === 'chat' ? (
              // Said once, on the line the 5-minute figures leave free while pointing.
              <span className="pulse-metric-meta pulse-now-nr" data-now-unrecorded="true">Not recorded</span>
            ) : (
              <span className="pulse-metric-meta" style={pointing ? { ...metric.metaStyle, visibility: 'hidden' } : metric.metaStyle}>
                {metric.meta}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * The chart's line switches (Chat / Emotes / Viewers), each key drawn like its
 * mark, the viewer range beside the Viewers key, and the chart's top at the
 * right. A key that is off hides its line; at least one stays on.
 */
function ChartLineSwitches({
  hidden,
  onToggle,
  showViewers,
  viewerRange,
  scaleTop,
  overlayLegend,
}: {
  hidden: ReadonlySet<string>
  onToggle: (key: string) => void
  showViewers: boolean
  viewerRange: string | null
  scaleTop: number | null
  overlayLegend?: ReactNode
}) {
  const keys = (showViewers ? ['chat', 'emotes', 'viewers'] : ['chat', 'emotes']) as Array<'chat' | 'emotes' | 'viewers'>
  const names = { chat: 'Chat', emotes: 'Emotes', viewers: 'Viewers' }
  return (
    <>
    <div className="pulse-lg" data-chart-legend="true">
      <div className="pulse-lg-k" role="group" aria-label="Lines on the chart">
        {keys.map(key => {
          const on = !hidden.has(key)
          const last = on && keys.filter(k => !hidden.has(k)).length === 1
          return (
            <span key={key} className="pulse-lg-item">
              <button
                type="button"
                className="pulse-lgk"
                data-lane={key}
                data-chart-action="true"
                aria-pressed={on}
                aria-disabled={last ? true : undefined}
                title={last ? 'One line stays on' : on ? `Hide ${names[key].toLowerCase()}` : `Show ${names[key].toLowerCase()}`}
                onClick={() => { if (!last) onToggle(key) }}
              >
                <i aria-hidden="true" />
                {names[key]}
              </button>
            </span>
          )
        })}
        {/* Its own item, so a tight row drops the range and keeps the Viewers switch. */}
        {showViewers && viewerRange && !hidden.has('viewers') ? <span className="pulse-lg-r">{viewerRange}</span> : null}
      </div>
      {scaleTop != null && !hidden.has('chat') ? (
        <span className="pulse-lg-top" title="The top of the chat bars, in messages a minute">{formatNumber(scaleTop)} / min</span>
      ) : null}
    </div>
    {/* Plotted emotes get their own row: the switches' row clips, and these must never drop out. */}
    {overlayLegend ? <div className="pulse-ch-overlay-legend">{overlayLegend}</div> : null}
    </>
  )
}

export function LiveStatsBand({
  payload,
  backendUrl,
  sidebarFill = false,
  compact = false,
  wideDock = false,
  coverageStartOffsetSeconds = 0,
  currentOffsetSeconds = 0,
  isLive = false,
  autoUpdate = true,
  fullTimeline = false,
  showLoadFromStart = false,
  loadFromStartBusy = false,
  onLoadFromStart,
  onJumpToOffset,
  onOpenAnalytics,
  onRequestFullTimeline,
  onChartWindowChange,
  onPinOffset,
  onChartMinuteSelect,
  chartMinuteSelection = null,
  onMomentSelect,
  pinOffsetSeconds = null,
  previewOffsetSeconds = null,
  selectedMomentOffsetSeconds = null,
  cardInList = false,
  hasVodContext = false,
  coverageTier = null,
  liveMetadata = null,
  demoMode = false,
  arrivalNote,
}: LiveStatsBandProps) {
  const statsInput = useMemo(
    () => ({
      ...toLiveStatsInputFromExtension(payload),
      liveMetadata,
    }),
    [payload, liveMetadata],
  )
  const stats: LiveStats = useMemo(
    () => deriveLiveStats(statsInput),
    [statsInput],
  )
  const confidenceStyle = CONFIDENCE_STYLES[stats.confidence]
  const activation = useMemo(
    () =>
      makeFullHistoryActivation({
        login: payload.login,
        streamId: payload.streamId,
        vodId: payload.vodId,
        startedAt: payload.startedAt,
      }),
    [payload.login, payload.streamId, payload.vodId, payload.startedAt],
  )
  const activationKey = fullHistoryActivationKey(activation)
  const hasFullRollups = hasValidatedFullHistory(payload, activation)
  const effectiveCurrentOffsetSeconds = Math.max(
    0,
    currentOffsetSeconds,
    payload.currentOffsetSeconds ?? 0,
  )
  const [chartWindow, setChartWindow] = useState<ChartTimelineWindow>(DEFAULT_CHART_TIMELINE_WINDOW)
  const chartWindowRef = useRef(chartWindow)
  chartWindowRef.current = chartWindow
  const [chartViewport, setChartViewport] = useState<ChartViewport>(() => resolveViewport({ durationSeconds: effectiveCurrentOffsetSeconds, zoomSeconds: 'full' }))
  const chartViewportUserChangedRef = useRef(false)
  // A poll moves the live edge: the viewport follows it in the same render, so
  // each poll commits once instead of drawing the chart twice.
  const [chartDurationSeen, setChartDurationSeen] = useState(effectiveCurrentOffsetSeconds)
  if (chartDurationSeen !== effectiveCurrentOffsetSeconds) {
    const previousDurationSeconds = chartDurationSeen
    setChartDurationSeen(effectiveCurrentOffsetSeconds)
    setChartViewport(current => (!chartViewportUserChangedRef.current
      ? resolveViewport({ durationSeconds: effectiveCurrentOffsetSeconds, zoomSeconds: 'full' })
      : advanceFollowingLiveViewport({
        viewport: current,
        previousDurationSeconds,
        durationSeconds: effectiveCurrentOffsetSeconds,
      })))
  }
  const chartWindowAppliedRef = useRef<ChartTimelineWindow | null>(null)
  const [timelineLoading, setTimelineLoading] = useState(false)
  const [fullTimelineFailed, setFullTimelineFailed] = useState(false)
  /** Explicit Full requests are de-duplicated per activation; retries are still user-triggered. */
  const fullTimelineRequestedKeyRef = useRef<string | null>(null)
  const fullTimelineInFlightKeyRef = useRef<string | null>(null)
  const fullTimelineRequestGenerationRef = useRef(0)
  const fullTimelineCategoryKeyRef = useRef(
    `${activationKey}|${payload.category?.trim().toLowerCase() ?? ''}`,
  )
  /** Range changes belong to this stream, not the next activation's startup. */
  const chartWindowUserPickedRef = useRef(false)
  const pendingReturnSpanRef = useRef<number | null>(null)
  const [activationSeen, setActivationSeen] = useState(activation)
  if (fullHistoryActivationKey(activationSeen) !== activationKey) {
    setActivationSeen(activation)
    chartWindowUserPickedRef.current = false
    chartWindowAppliedRef.current = null
    chartWindowRef.current = DEFAULT_CHART_TIMELINE_WINDOW
    setChartWindow(DEFAULT_CHART_TIMELINE_WINDOW)
    fullTimelineRequestedKeyRef.current = null
    fullTimelineInFlightKeyRef.current = null
    fullTimelineRequestGenerationRef.current += 1
    pendingReturnSpanRef.current = null
    // A pending request from the previous surface must not leave the new
    // activation's explicit Full action disabled. Its eventual result is
    // still ignored by the activation guard below.
    setTimelineLoading(false)
    setFullTimelineFailed(false)
  }
  const sparklineBlockRef = useRef<HTMLDivElement | null>(null)
  const onRequestFullTimelineRef = useRef(onRequestFullTimeline)
  onRequestFullTimelineRef.current = onRequestFullTimeline

  useEffect(() => () => {
    fullTimelineRequestGenerationRef.current += 1
  }, [])

  const rollups = useMemo(
    () =>
      prepareChartRollups(payload, {
        chartWindow,
        currentOffsetSeconds: effectiveCurrentOffsetSeconds,
        coverageStartOffsetSeconds,
        activation,
      }),
    [payload, chartWindow, effectiveCurrentOffsetSeconds, coverageStartOffsetSeconds, activation],
  )
  const displayRollups = useMemo(() => downsampleRollupsForChart(rollups), [rollups])
  // Pin/preview indexes must match the chart's source domain (raw prepared rollups).
  const chartOffsets = useMemo(
    () => rollups.map(rollup => rollup.offsetSeconds),
    [rollups],
  )
  // Validated full history flags missing Full buckets and zoomed-range minutes alike.
  const rollupGapNotice = hasFullRollups ? describeRollupGap(rollups, true) : null
  const needsFullRollups =
    chartWindowNeedsFullFetch(chartWindow, payload, effectiveCurrentOffsetSeconds, activation)
    && (!hasFullRollups || fullRollupsMissingStreamPrefix(payload, activation))
  // Full history is optional enrichment. Keep recent points rendered while the
  // activation-scoped request is pending or has failed.
  const chartLoading = timelineLoading && rollups.length === 0
  const [emotePanelExpanded, setEmotePanelExpanded] = useState(false)
  const [selectedEmoteKeys, setSelectedEmoteKeys] = useState<string[]>([])
  // Spike markers are an optional annotation layer; keep the default chart
  // focused on the activity lines and let the user opt in per stream.
  const [showPeakMarkers, setShowPeakMarkers] = useState(false)
  // The panel stays mounted on the Chat tab: Spikes is off again when it comes back.
  const panelLeaves = useContext(PanelLeavesContext)
  useEffect(() => { setShowPeakMarkers(false) }, [panelLeaves])
  const [focusedSeriesKey, setFocusedSeriesKey] = useState<string | null>(null)
  // The legend's line switches: a key that is off hides its line (CSS on data-lines-off).
  const [hiddenLines, setHiddenLines] = useState<ReadonlySet<string>>(NO_HIDDEN_LINES)
  const [chatScaleTop, setChatScaleTop] = useState<number | null>(null)
  const [hoveredGameKey, setHoveredGameKey] = useState<string | null>(null)
  // Transient chart hover offset. The chart reports bucket changes (and null on
  // pointer-out); only the readout band subscribes, and it is never lifted to the host.
  const [chartHoverStore] = useState(createChartHoverOffsetStore)
  const [zoomPreviewStore] = useState(() => createChartValueStore<ChartViewport | null>(null))

  const handleClearChartSelection = useCallback((): void => {
    pendingReturnSpanRef.current = null
    chartHoverStore.set(null)
    onPinOffset?.(null)
    onChartMinuteSelect?.(null)
  }, [chartHoverStore, onChartMinuteSelect, onPinOffset])

  useEffect(() => {
    setHoveredGameKey(null)
  }, [payload.streamId, chartWindow])

  useEffect(() => {
    chartViewportUserChangedRef.current = false
    setChartViewport(resolveViewport({ durationSeconds: effectiveCurrentOffsetSeconds, zoomSeconds: 'full' }))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the stream/VOD activation changes
  }, [activationKey])


  useEffect(() => {
    if (!fullTimeline) return
    // Only force Full when the user has not already chosen another range.
    if (chartWindowUserPickedRef.current) return
    setChartWindow('full')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- activation-scoped unlock uses current activation
  }, [fullTimeline, activationKey])

  const requestFullTimeline = useLatestCallback((retry = false): void => {
    const request = onRequestFullTimelineRef.current
    if (!request || !hasStableFullHistoryActivation(activation)) return
    if (!retry && hasValidatedFullHistory(payload, activation)) return
    if (fullTimelineInFlightKeyRef.current === activationKey) return
    if (!retry && fullTimelineRequestedKeyRef.current === activationKey) return

    if (!retry) fullTimelineRequestedKeyRef.current = activationKey
    fullTimelineInFlightKeyRef.current = activationKey
    const requestGeneration = ++fullTimelineRequestGenerationRef.current
    setTimelineLoading(true)
    setFullTimelineFailed(false)
    void request()
      .then(result => {
        if (fullTimelineRequestGenerationRef.current !== requestGeneration) return
        if (result.ok && hasValidatedFullHistory(result.payload, activation)) {
          setFullTimelineFailed(false)
          // History enriches the data; it must not undo a newer range, pan, or zoom.
          if (chartWindowRef.current !== 'full' || chartViewportUserChangedRef.current) return
          const fullRollups = result.payload.fullRollups ?? []
          const lastFullRollupEnd = fullRollups.length > 0
            ? (fullRollups[fullRollups.length - 1]?.offsetSeconds ?? 0) + 60
            : 0
          const fullDuration = Math.max(
            result.payload.currentOffsetSeconds ?? 0,
            lastFullRollupEnd,
          )
          chartWindowAppliedRef.current = 'full'
          // Full is a live-following viewport, not a fixed-length window. If
          // this stays true, the next poll advances the old full span by the
          // new tail delta and silently drops the stream prefix (00:00:33,
          // 00:00:59, ...). Keep it anchored to coverage start until the user
          // actually zooms or pans.
          chartViewportUserChangedRef.current = false
          setChartViewport(resolveViewport({
            durationSeconds: fullDuration,
            zoomSeconds: 'full',
            coverageStartSeconds: 0,
          }))
          return
        }
        setFullTimelineFailed(true)
      })
      .catch(() => {
        if (fullTimelineRequestGenerationRef.current === requestGeneration) setFullTimelineFailed(true)
      })
      .finally(() => {
        if (fullTimelineRequestGenerationRef.current === requestGeneration) {
          fullTimelineInFlightKeyRef.current = null
          setTimelineLoading(false)
        }
      })
  })

  useEffect(() => {
    if (
      demoMode
      || !needsFullRollups
      || fullTimeline
      || hasFullRollups
    ) return
    requestFullTimeline()
  }, [activation, activationKey, demoMode, fullTimeline, hasFullRollups, needsFullRollups, payload, requestFullTimeline])

  useEffect(() => {
    const category = payload.category?.trim().toLowerCase() ?? ''
    const nextKey = `${activationKey}|${category}`
    const previousKey = fullTimelineCategoryKeyRef.current
    fullTimelineCategoryKeyRef.current = nextKey
    if (
      !isLive
      || !hasFullRollups
      || !category
      || previousKey === nextKey
      || !previousKey.startsWith(`${activationKey}|`)
    ) return
    // Recent polls update the current category but may omit the historical
    // games array. Refresh Full once per category transition so Games Played
    // catches up without turning recurring polling into window=full traffic.
    requestFullTimeline(true)
  }, [activation, activationKey, hasFullRollups, isLive, payload, payload.category, requestFullTimeline])

  useEffect(() => {
    onPinOffset?.(null)
    onChartMinuteSelect?.(null)
    chartHoverStore.set(null)
  }, [chartHoverStore, onChartMinuteSelect, onPinOffset, payload.streamId])

  const pinChartIndex = useMemo(() => {
    if (pinOffsetSeconds == null) return null
    const index = findChartIndexByOffset(chartOffsets, pinOffsetSeconds, {
      bucketed: chartWindow === 'full',
    })
    // A controlled raw-minute selection must never drift to a nearby bucket
    // merely because a narrower range rebuilt the chart at another cadence.
    if (
      index != null
      && chartMinuteSelection?.offsetSeconds === pinOffsetSeconds
      && rollups[index]?.offsetSeconds !== pinOffsetSeconds
    ) return null
    return index
  }, [chartMinuteSelection, pinOffsetSeconds, chartOffsets, chartWindow, rollups])

  const previewChartIndex = useMemo(() => {
    if (previewOffsetSeconds == null) return null
    return findChartIndexByOffset(chartOffsets, previewOffsetSeconds, {
      bucketed: chartWindow === 'full',
    })
  }, [previewOffsetSeconds, chartOffsets, chartWindow])

  const selectedRollup = chartMinuteSelection?.offsetSeconds === pinOffsetSeconds
    ? chartMinuteSelection
    : pinChartIndex != null
      ? rollups[pinChartIndex]
      : undefined

  // Chart hover only. The Top Moments row coupling also reports a preview index
  // (`previewOffsetSeconds`), but that row sits below the chart: opening a card
  // for it would shift the row out from under the pointer. Chart hover is safe
  // because the plot itself does not move.
  const selectedMomentPoint = useMemo(
    () => resolvePinnedMomentPoint({
      pinOffsetSeconds: selectedMomentOffsetSeconds,
      heatPoints: resolveMostReactedHeat(payload).points,
    }),
    [payload, selectedMomentOffsetSeconds],
  )

  // Top Moments shows the card only while it still ranks the moment. Once a
  // poll drops it, the chart takes the card back for the pinned minute.
  const listCard = cardInList && selectedMomentPoint != null

  // Clearing the pin used to unmount the inspector on the same frame, so it
  // vanished and the content below snapped up. Hold the last contents for one
  // exit window and let CSS fade and collapse them.
  const inspectorInput = useMemo(
    () => (pinOffsetSeconds != null && selectedRollup && !listCard
      ? { rollup: selectedRollup, moment: selectedMomentPoint }
      : null),
    [pinOffsetSeconds, selectedRollup, selectedMomentPoint, listCard],
  )
  const inspectorHold = usePinnedCardHold(inspectorInput, prefersReducedMotion())

  // The 7TV panel folds for the card under the chart. A moment shown in Top
  // Moments leaves it alone, so nothing above the picked row moves.
  useEffect(() => {
    if (pinChartIndex != null && !listCard) {
      setEmotePanelExpanded(false)
    }
  }, [pinChartIndex, listCard])

  const topEmotesForChips = useMemo(() => {
    const fromRollups = aggregateChartEmotes(rollups, PLOT_PICKER_EMOTE_LIMIT)
    if (fromRollups.length > 0) return fromRollups
    return (payload.topEmotes?.length ? payload.topEmotes : stats.topEmotes).slice(0, PLOT_PICKER_EMOTE_LIMIT)
  }, [payload.topEmotes, rollups, stats.topEmotes])

  useEffect(() => {
    setSelectedEmoteKeys(current => {
      const next = pruneUnavailableEmoteSelections(current, topEmotesForChips, rollups, {
        loading: chartLoading,
      })
      if (next.length === current.length && next.every((key, index) => key === current[index])) {
        return current
      }
      return next
    })
  }, [topEmotesForChips, rollups, chartLoading])

  const selectedEmotesForOverlay = useMemo(
    () => selectedEmotesInPlotOrder(topEmotesForChips, selectedEmoteKeys),
    [topEmotesForChips, selectedEmoteKeys],
  )
  const emoteOverlays = useMemo(
    () =>
      selectedEmotesForOverlay.length > 0
        ? buildEmoteOverlaySeries(rollups, selectedEmotesForOverlay, rollups)
        : [],
    [displayRollups, rollups, selectedEmotesForOverlay],
  )

  const selectedPlotColors = useMemo(() => {
    const map: Record<string, string> = {}
    selectedEmotesForOverlay.forEach((emote, index) => {
      map[emoteSelectionKey(emote)] = emoteOverlays[index]?.color ?? '#fb7185'
    })
    return map
  }, [selectedEmotesForOverlay, emoteOverlays])

  const toggleSeriesFocus = useCallback((seriesKey: string) => {
    setFocusedSeriesKey(current => (current === seriesKey ? null : seriesKey))
  }, [])

  const emoteSyncTone = emoteSyncStatusTone(payload.emoteSync)
  // The raw minutes chat's avg · 5m reads, not the chart's merged buckets.
  const emoteAvg5m = useMemo(() => emoteAveragesFromRollups(extensionRollupsForDerivation(payload), 5), [payload])
  const emoteSyncLabel = emoteSyncStatusLabel(payload.emoteSync)
  const selectedOffsetSeconds = selectedRollup?.offsetSeconds ?? null

  const chartGames = useMemo(
    () => extensionGamesForOverviewChart(payload.games, payload.category, currentOffsetSeconds),
    [payload.games, payload.category, currentOffsetSeconds],
  )

  const { chartPeakMarkers, chartPeakMarkerTotal } = useMemo(() => {
    const heat = resolveMostReactedHeat(payload)
    const ranked = sortLiveHeatPoints(heat.points, 'reaction')
    const selected: ExtensionPeak[] = ranked.map(point => ({
      offsetSeconds: point.offsetSeconds,
      score: point.score,
      compositeScore: point.compositeScore,
      reactionScore: point.reactionScore,
      viewerMomentumScore: point.viewerMomentumScore,
      reasons: [point.reason],
      reasonLabel: point.reasonLabel,
      dominantSignal: point.reason,
      chatCount: point.chatCount,
      emoteCount: point.emoteCount,
      topEmotes: point.topEmotes.map(emote => ({
        name: emote.name,
        imageUrl: emote.imageUrl,
        count: emote.count,
        provider: emote.provider,
      })),
      reactionOnsetOffsetSeconds: point.reactionOnsetOffsetSeconds,
      reactionApexOffsetSeconds: point.reactionApexOffsetSeconds,
      seekOffsetSeconds: point.seekOffsetSeconds,
      precisionSeconds: point.precisionSeconds,
      refinementStatus: point.refinementStatus,
      refinementConfidence: point.refinementConfidence,
      reactionScoringVersion: point.reactionScoringVersion,
      streamEdge: point.streamEdge,
    }))
    return {
      chartPeakMarkers: selected,
      chartPeakMarkerTotal: ranked.length,
    }
  }, [payload])

  const chartRailRollups = useMemo(
    () => (hasFullRollups ? payload.fullRollups ?? [] : rollups),
    [hasFullRollups, payload.fullRollups, rollups],
  )
  const chartRailDurationSeconds = useMemo(() => {
    // Include the trailing minute span of the last rollup so the final "Now"
    // bucket is never dropped by viewport bucketing (Aug-16 rollupSpan.end).
    const lastRollupEnd =
      chartRailRollups.length > 0
        ? (chartRailRollups[chartRailRollups.length - 1]?.offsetSeconds ?? 0) + 60
        : 0
    // A recent-only payload does not describe the uncovered stream prefix.
    // Its rail must therefore end at the last loaded bucket, not at the
    // stream clock, or the thumb falsely claims full-stream coverage.
    return hasFullRollups
      ? Math.max(currentOffsetSeconds, payload.currentOffsetSeconds ?? 0, lastRollupEnd)
      : lastRollupEnd
  }, [currentOffsetSeconds, hasFullRollups, payload.currentOffsetSeconds, chartRailRollups])
  const chartCoverageStartSeconds = chartWindow === 'full'
    ? 0
    : hasFullRollups
      ? resolveChartCoverageStartSeconds(
        payload,
        coverageStartOffsetSeconds,
        chartRailRollups[0]?.offsetSeconds,
      )
      : Math.max(0, chartRailRollups[0]?.offsetSeconds ?? 0)
  // Keep viewport navigation available as soon as the chart has a usable
  // minute, including short streams. Full-history fallback still uses the
  // recent rollups that are already on screen.
  const chartHasMeaningfulData = rollups.some(rollup => !rollup.missing)
  const chartUsesViewport =
    hasFullRollups
    || chartWindow === 'full'
    || (needsFullRollups && !hasFullRollups)
    || effectiveCurrentOffsetSeconds >= MIN_VIEWPORT_SECONDS
    || chartRailDurationSeconds >= MIN_MEANINGFUL_CHART_DURATION_SECONDS

  const chartViewportForRender = useMemo(
    () => clampViewportToMaxSpan(
      chartViewport,
      chartRailDurationSeconds,
      chartWindow === 'full' ? 'full' : CHART_WINDOW_SECONDS[chartWindow],
      chartCoverageStartSeconds,
    ),
    [chartCoverageStartSeconds, chartRailDurationSeconds, chartViewport, chartWindow],
  )

  const chartPeakMarkerVisibleCount = useMemo(() => {
    return selectVisibleChartMomentPeaks(
      chartPeakMarkers,
      chartViewportForRender.startSeconds,
      chartViewportForRender.endSeconds,
    ).visible.length
  }, [chartPeakMarkers, chartViewportForRender.endSeconds, chartViewportForRender.startSeconds])

  // Repair a stale viewport as soon as rollup coverage changes. The derived
  // value above prevents a blank frame; this effect keeps future interactions
  // and persisted state on the same invariant.
  useEffect(() => {
    setChartViewport(current => {
      const next = clampViewportToCoverage(
        current,
        chartRailDurationSeconds,
        chartCoverageStartSeconds,
      )
      const capped = clampViewportToMaxSpan(
        next,
        chartRailDurationSeconds,
        chartWindow === 'full' ? 'full' : CHART_WINDOW_SECONDS[chartWindow],
        chartCoverageStartSeconds,
      )
      if (
        capped.startSeconds === current.startSeconds
        && capped.endSeconds === current.endSeconds
      ) return current
      return capped
    })
  }, [chartCoverageStartSeconds, chartRailDurationSeconds, chartWindow])

  // The range selector is a viewport preset. Apply it once per selected range
  // so live polling advances a following viewport without resetting a user's
  // pan/drag position on every payload update.
  useEffect(() => {
    if (chartRailDurationSeconds <= 0 || chartWindowAppliedRef.current === chartWindow) return
    chartWindowAppliedRef.current = chartWindow
    chartViewportUserChangedRef.current = chartWindow !== 'full'
    const zoomSeconds = chartWindow === 'full' ? 'full' : CHART_WINDOW_SECONDS[chartWindow]
    setChartViewport(resolveViewport({
      durationSeconds: chartRailDurationSeconds,
      zoomSeconds,
      anchorSeconds: chartRailDurationSeconds,
      followEnd: true,
      coverageStartSeconds: chartCoverageStartSeconds,
    }))
  }, [chartCoverageStartSeconds, chartRailDurationSeconds, chartWindow])

  const handleChartWindowChange = useLatestCallback((window: ChartTimelineWindow): void => {
    chartWindowUserPickedRef.current = true
    const reselected = chartWindowRef.current === window
    chartWindowRef.current = window
    chartWindowAppliedRef.current = reselected && chartRailDurationSeconds > 0 ? window : null
    chartViewportUserChangedRef.current = window !== 'full'
    pendingReturnSpanRef.current = null
    // A new preset needs its own rollups and coverage bounds from the next
    // render. Only a reselected preset can safely reuse the current domain.
    if (reselected) {
      setChartViewport(resolveViewport({
        durationSeconds: chartRailDurationSeconds,
        zoomSeconds: window === 'full' ? 'full' : CHART_WINDOW_SECONDS[window],
        anchorSeconds: chartRailDurationSeconds,
        coverageStartSeconds: chartCoverageStartSeconds,
      }))
    }
    setChartWindow(window)
    onChartWindowChange?.(window)
    if (chartWindowNeedsFullFetch(window, payload, effectiveCurrentOffsetSeconds, activation)) requestFullTimeline()
  })

  const visibleChartRollupCount = chartUsesViewport
    ? rollups.filter(rollup => (
        rollup.offsetSeconds >= chartViewportForRender.startSeconds
        && rollup.offsetSeconds < chartViewportForRender.endSeconds
      )).length
    : rollups.length

  const chartEmpty = chartEmptyMessage({
    rollupCount: rollups.length,
    visibleRollupCount: visibleChartRollupCount,
    chartWindow,
    hasFullRollups,
    confidence: stats.confidence,
    currentOffsetSeconds: effectiveCurrentOffsetSeconds,
    awaitingFullRollups: timelineLoading && needsFullRollups,
  })

  const handleChartViewportChange = useCallback((next: ChartViewport): void => {
    const clamped = clampViewportToMaxSpan(
      next,
      chartRailDurationSeconds,
      chartWindow === 'full' ? 'full' : CHART_WINDOW_SECONDS[chartWindow],
      chartCoverageStartSeconds,
    )
    const availableDuration = Math.max(0, chartRailDurationSeconds - chartCoverageStartSeconds)
    const isFullFollowingViewport = chartWindow === 'full'
      && viewportDurationSeconds(clamped) >= availableDuration - 5
    chartViewportUserChangedRef.current = !isFullFollowingViewport
    setChartViewport(clamped)
  }, [chartCoverageStartSeconds, chartRailDurationSeconds, chartWindow])

  const changeChartZoom = useLatestCallback((direction: 'in' | 'out'): void => {
    if (chartRailDurationSeconds <= 0) return
    const currentDuration = viewportDurationSeconds(chartViewportForRender)
    const availableDuration = Math.max(0, chartRailDurationSeconds - chartCoverageStartSeconds)
    const maxRangeDuration = chartWindow === 'full'
      ? availableDuration
      : Math.min(CHART_WINDOW_SECONDS[chartWindow], availableDuration)
    const nextDuration = direction === 'in'
      ? Math.max(Math.min(MIN_VIEWPORT_SECONDS, availableDuration), currentDuration / 1.5)
      : Math.min(maxRangeDuration, currentDuration * 1.5)
    handleChartViewportChange(
      zoomViewport({
        viewport: chartViewportForRender,
        zoomSeconds: nextDuration,
        durationSeconds: chartRailDurationSeconds,
        coverageStartSeconds: chartCoverageStartSeconds,
      }),
    )
  })

  const resetChartViewport = useCallback((): void => {
    if (chartRailDurationSeconds <= 0) return
    handleChartViewportChange(
      resolveViewport({
        durationSeconds: chartRailDurationSeconds,
        zoomSeconds: chartWindow === 'full' ? 'full' : CHART_WINDOW_SECONDS[chartWindow],
        anchorSeconds: chartRailDurationSeconds,
        followEnd: true,
        coverageStartSeconds: chartCoverageStartSeconds,
      }),
    )
  }, [chartCoverageStartSeconds, chartRailDurationSeconds, chartWindow, handleChartViewportChange])

  // Back at the full range the zoom rail leaves with the reset (O1 has no
  // resting rail), so focus moves to the chart instead of falling to the page.
  const chartSurfaceRef = useRef<HTMLDivElement | null>(null)
  const resetChartViewportKeepingFocus = useCallback((): void => {
    resetChartViewport()
    requestAnimationFrame(() => {
      const surface = chartSurfaceRef.current
      if (!surface) return
      const active = (surface.getRootNode() as Document | ShadowRoot).activeElement
      // The closing rail stays on screen, inert, for its 200 ms fold, so focus
      // left inside it counts as gone too.
      if (active && active !== document.body && active.isConnected && !active.closest('[inert]')) return
      surface.querySelector<SVGElement>('[data-chart-scrubber]')?.focus({ preventScroll: true })
    })
  }, [resetChartViewport])

  const returnToSelected = useCallback((): void => {
    if (pinOffsetSeconds == null || chartRailDurationSeconds <= 0) return
    const span = viewportDurationSeconds(chartViewportForRender)
    if (pinChartIndex == null) {
      pendingReturnSpanRef.current = span
      if (chartWindow !== 'full') {
        chartWindowUserPickedRef.current = true
        chartWindowAppliedRef.current = null
        setChartWindow('full')
        onChartWindowChange?.('full')
      }
      if (!hasFullRollups && onRequestFullTimelineRef.current) {
        requestFullTimeline(fullTimelineFailed)
      }
      return
    }
    pendingReturnSpanRef.current = null
    chartViewportUserChangedRef.current = true
    handleChartViewportChange(jumpChartViewportToOffset(
      chartViewportForRender,
      pinOffsetSeconds,
      chartRailDurationSeconds,
      span,
      chartCoverageStartSeconds,
    ))
  }, [
    chartCoverageStartSeconds,
    chartRailDurationSeconds,
    chartViewportForRender,
    chartWindow,
    fullTimelineFailed,
    handleChartViewportChange,
    hasFullRollups,
    onChartWindowChange,
    pinChartIndex,
    pinOffsetSeconds,
    requestFullTimeline,
  ])

  useEffect(() => {
    // A cleared pin (from any card's ✕, or Escape) drops a pending return to it.
    if (pinOffsetSeconds == null) pendingReturnSpanRef.current = null
    if (
      pendingReturnSpanRef.current == null
      || !hasFullRollups
      || pinChartIndex == null
      || pinOffsetSeconds == null
      || chartRailDurationSeconds <= 0
    ) return
    const span = pendingReturnSpanRef.current
    pendingReturnSpanRef.current = null
    chartViewportUserChangedRef.current = true
    setChartViewport(current => jumpChartViewportToOffset(
      current,
      pinOffsetSeconds,
      chartRailDurationSeconds,
      span,
      chartCoverageStartSeconds,
    ))
  }, [chartCoverageStartSeconds, chartRailDurationSeconds, hasFullRollups, pinChartIndex, pinOffsetSeconds])

  const visibleRange = useMemo(
    () => chartVisibleRangeFromRollups(displayRollups),
    [displayRollups],
  )
  // The games band sits on the chart's own time axis: the drawn viewport when
  // the chart has one, else the range the chart derives from its minutes.
  const gamesVisibleRange = chartUsesViewport
    ? { startOffset: chartViewportForRender.startSeconds, endOffset: chartViewportForRender.endSeconds }
    : visibleRange

  const chartHighlightedGameKeyValue = useMemo(
    () => chartHighlightedGameKey(hoveredGameKey, chartGames, currentOffsetSeconds, gamesVisibleRange),
    [hoveredGameKey, chartGames, currentOffsetSeconds, gamesVisibleRange],
  )

  const handleChartSelect = useCallback((index: number): void => {
    const rollup = rollups[index]
    if (!rollup || rollup.missing) return
    // Bucket selection is independent of legend focus and plotted overlays.
    onPinOffset?.(rollup.offsetSeconds)
    onChartMinuteSelect?.(rollup)
  }, [onChartMinuteSelect, onPinOffset, rollups])

  // A linked VOD can arrive asynchronously for the same stream. Keep that
  // enrichment on the same chart surface; a real stream/route/mode change
  // still resets all ephemeral chart choices.
  const chartIdentity = [
    payload.login,
    payload.streamId ?? (payload.vodId ?? ''),
    payload.startedAt ?? '',
    isLive ? 'live' : 'recap',
    payload.mode ?? '',
  ].join(':')
  const chartRegionId = `pulse-live-chart-${useId().replace(/:/g, '')}`
  // S2 on the 29 Nov fix board: in the sidebar the chart grows with the panel, from 150 px at a
  // 741 px panel to 216 px at about 950 px. The panel's height is set by the Twitch column, not by
  // what it holds, so a taller chart never feeds back into the measurement.
  const fitsPanel = sidebarFill && !wideDock
  const [panelHeight, setPanelHeight] = useState(0)
  useEffect(() => {
    if (!fitsPanel || typeof ResizeObserver === 'undefined') return
    const shell = chartSurfaceRef.current?.closest<HTMLElement>('.pulse-personal-panel')
    if (!shell) return
    // A hidden panel reads 0; keep the last real height.
    const read = () => { if (shell.clientHeight > 0) setPanelHeight(Math.round(shell.clientHeight)) }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(shell)
    return () => observer.disconnect()
  }, [fitsPanel])
  const chartExpansion = useChartExpansion({
    identity: chartIdentity,
    // Floating below the video the panel is wide and short, and keeps its own 160 px.
    heights: {
      collapsed: wideDock ? WIDE_DOCK_CHART_HEIGHT : fitsPanel ? chartHeightForPanel(panelHeight) : LIVE_CHART_HEIGHT,
      expanded: (sidebarFill ? 216 : 184) + 48,
    },
  })
  const activityExpanded = chartExpansion.expanded
  const chartHeight = chartExpansion.height

  useEffect(() => {
    setFocusedSeriesKey(null)
    setSelectedEmoteKeys([])
    setShowPeakMarkers(false)
    setEmotePanelExpanded(false)
    onPinOffset?.(null)
    onChartMinuteSelect?.(null)
    // Reset coupled chart selection state only when the surface identity
    // changes. Same-stream VOD enrichment intentionally keeps this identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartIdentity])

  function resetChartExpansion(): void {
    setFocusedSeriesKey(null)
    chartExpansion.reset()
  }

  const metricsClass = `pulse-metrics${sidebarFill ? ' pulse-metrics-sidebar' : compact ? ' pulse-metrics-compact' : ''}`

  function toggleEmotePanelKey(emote: (typeof topEmotesForChips)[number]): void {
    const key = emoteSelectionKey(emote)
    setSelectedEmoteKeys(current => toggleEmotePlotKeys(current, key, MAX_PLOTTED_EMOTES))
  }

  const emoteMetaLine = (() => {
    if (stats.hasProviderSplit) {
      return stats.emoteProviderRates
        .map(rate => `${rate.provider === 'Other' ? 'Other' : rate.provider} ${formatNumber(rate.perMinute)}`)
        .join(' · ')
    }
    // The same metric as the headline (all emotes), so no "7TV" next to a number ("17TV").
    if (emoteAvg5m.minutes > 0) return `avg ${formatNumber(emoteAvg5m.totalPerMin)} · 5m`
    // "No emotes this minute" claims a measured zero; an unread count is unknown.
    return stats.totalEmotePerMin == null ? 'No emote data' : 'No emotes this minute'
  })()

  const coverageHint = resolveCoverageStartHint({
    coverageStartOffsetSeconds,
    trackedFromStart: payload.coverage?.trackedFromStart,
    canBackfill: payload.coverage?.canBackfill,
    coverageTier,
    tracking: payload.tracking,
    isLive,
  })
  const showCoverageStartHint =
    coverageHint.show && (chartWindow === 'full' || !fullTimeline)
  // Use the prepared chart source for viewer availability as well as drawing.
  // It contains validated full history when available and preserves real
  // recent Helix samples merged into that source when the full response is
  // sparse. Reading payload.fullRollups directly here made the viewer lane
  // disappear immediately after a successful Full request that omitted its
  // newest samples.
  const viewerSourceRollups = rollups
  const viewerSamples = useMemo(
    () => viewerSourceRollups.filter(
      rollup => extensionRollupViewerCount(rollup) !== undefined,
    ),
    [viewerSourceRollups],
  )
  const viewerSamplesAvailable = viewerSamples.length > 0
  const viewerSamplesInRange = viewerSamples.filter(
    rollup => rollup.offsetSeconds >= chartViewportForRender.startSeconds
      && rollup.offsetSeconds < chartViewportForRender.endSeconds,
  )
  // Helix-enabled live payloads can legitimately arrive before their first
  // viewer sample. Reserve the lane only during a short warm-up; a long empty
  // lane is misleading when the provider has stopped producing samples.
  const viewerLaneExpected = isLive && (
    payload.helixEnabled === true
    || payload.viewerStartOffsetSeconds != null
    || payload.peakViewers != null
  )
  const viewerWarming = viewerLaneExpected
    && !viewerSamplesAvailable
    && effectiveCurrentOffsetSeconds <= 3 * 60
  // The prepared rollups are filled out to the clock, so the newest real minute comes from the payload.
  const newestMinute = useMemo(() => newestMinuteOffset(payload), [payload])
  const viewerAvailability = classifyViewerAvailability({
    sampleCount: viewerSamples.length,
    samplesInRange: viewerSamplesInRange.length,
    isLive,
    latestSampleOffsetSeconds: viewerSamples[viewerSamples.length - 1]?.offsetSeconds,
    currentOffsetSeconds: effectiveCurrentOffsetSeconds,
    newestMinuteOffsetSeconds: newestMinute,
  })
  // Always show the viewer lane on live streams so the placeholder is visible
  // when data is warming up or the backend hasn't enabled Helix sampling.
  const showViewerStrip = isLive || viewerAvailability === 'visible' || viewerAvailability === 'paused' || viewerWarming
  // Only real sampled points determine the viewer axis. Headline metadata is
  // intentionally excluded so a stale snapshot cannot reshape the graph.
  const viewerPeak = viewerSamples.reduce((peak, rollup) => Math.max(peak, extensionRollupViewerCount(rollup) ?? 0), 0)
  const viewerStartOffsetSeconds = Math.max(
    0,
    viewerSamples[0]?.offsetSeconds
      ?? payload.viewerStartOffsetSeconds
      ?? firstViewerOffsetSeconds(rollups),
  )
  const viewerEndOffsetSeconds = viewerSamples[viewerSamples.length - 1]?.offsetSeconds ?? null
  const viewerPaused = viewerAvailability === 'paused'
  // The chart itself is the healthy-state proof. Keep the header badge for
  // actionable or degraded states where it tells the user what changed. A
  // viewer delay has one notice, in the status lane below, not here too.
  const showConfidenceBadge = stats.confidence !== 'Synced'
  const viewerTimelineHint = viewerSamplesAvailable && viewerEndOffsetSeconds != null
    ? isLive
      ? `Viewer data from ${formatMomentOffset(viewerStartOffsetSeconds)} · ${!autoUpdate || viewerPaused ? 'latest sample ' + formatMomentOffset(viewerEndOffsetSeconds) : 'sampling now'}`
      : `Viewer data ${formatMomentOffset(viewerStartOffsetSeconds)}–${formatMomentOffset(viewerEndOffsetSeconds)}`
    : null
  const viewerUnavailableDetail = viewerSamplesAvailable && viewerEndOffsetSeconds != null
    ? isLive
      ? `Viewer tracking began at ${formatMomentOffset(viewerStartOffsetSeconds)}. This minute is outside the sampled viewer data.`
      : `Viewer tracking ran from ${formatMomentOffset(viewerStartOffsetSeconds)} to ${formatMomentOffset(viewerEndOffsetSeconds)} for this stream.`
    : 'Viewer count was not sampled for this minute.'
  const viewerStatusText = !autoUpdate && isLive
    ? 'Viewer updates paused'
    : viewerWarming
      ? 'Viewer data warming'
      : viewerAvailability === 'historical'
        ? 'Viewer samples outside this range'
        : viewerAvailability === 'paused'
          ? 'Viewer timeline delayed'
          : viewerAvailability === 'absent' && viewerLaneExpected
        ? 'Viewer data unavailable'
        : null
  // The lane is never green (emote sync speaks only when not ready): amber when
  // viewer samples are behind or missing, or emotes are syncing; muted otherwise.
  const chartStatusStyle = {
    color: (emoteSyncLabel && emoteSyncTone === 'warn') || (viewerStatusText && autoUpdate && !viewerWarming && (viewerPaused || viewerAvailability === 'absent'))
      ? ink('#fcd34d')
      : theme.textMuted,
  }
  const firstActivityOffsetSeconds = useMemo(
    () => firstActiveRollupOffset(rollups),
    [rollups],
  )
  const sparseActivityWarmup =
    chartWindow === 'full'
    && firstActivityOffsetSeconds != null
    && firstActivityOffsetSeconds > coverageStartOffsetSeconds + 10 * 60
  const showPartialRangeStatus = chartWindow !== 'full'
  // Under the chart (G1): Retry once a full-history load failed, Load full history while it is still needed.
  const historyAction = !onRequestFullTimeline
    ? null
    : fullTimelineFailed
      ? 'retry'
      : !showPartialRangeStatus && needsFullRollups ? 'load' : null
  const chartRailVisible =
    chartUsesViewport
    && chartHasMeaningfulData
    && shouldShowChartRail(
      chartViewportForRender,
      chartRailDurationSeconds,
      chartCoverageStartSeconds,
    )
  const atAvailableRange = (view: ChartViewport): boolean =>
    chartRailDurationSeconds <= 0
    || (view.startSeconds <= chartCoverageStartSeconds + 5
      && view.endSeconds >= chartRailDurationSeconds - 5)
  const chartAtAvailableRange = atAvailableRange(chartViewportForRender)
  const clampChartView = (view: ChartViewport): ChartViewport => clampViewportToMaxSpan(
    view,
    chartRailDurationSeconds,
    chartWindow === 'full' ? 'full' : CHART_WINDOW_SECONDS[chartWindow],
    chartCoverageStartSeconds,
  )
  // A wheel zoom eases before the chart redraws once (C, 2 Dec); the row opens for where it is headed
  // at the first tick, not when the wheel stops (Aron, 2 Dec).
  const previewZoomed = useChartValuePick(zoomPreviewStore, view => (view == null ? null : !atAvailableRange(clampChartView(view))))
  // The zoom row slides open and closed over 200 ms (A1) rather than pushing everything below in one frame.
  // Closing, it keeps its last look until the slide ends; under reduced motion it goes at once.
  const railOpen = chartRailVisible && (previewZoomed ?? !chartAtAvailableRange)
  const railLook = useRef<ReactNode>(null)
  const [railHeld, setRailHeld] = useState(railOpen)
  if (railOpen && !railHeld) setRailHeld(true)
  useEffect(() => {
    if (railOpen || !railHeld) return
    const timer = setTimeout(() => setRailHeld(false), prefersReducedMotion() ? 0 : 200)
    return () => clearTimeout(timer)
  }, [railOpen, railHeld])
  const chartMaxRangeDuration = chartWindow === 'full'
    ? Math.max(0, chartRailDurationSeconds - chartCoverageStartSeconds)
    : Math.min(
      CHART_WINDOW_SECONDS[chartWindow],
      Math.max(0, chartRailDurationSeconds - chartCoverageStartSeconds),
    )
  const atRangeLimit = (view: ChartViewport): boolean => chartMaxRangeDuration <= 0
    || viewportDurationSeconds(view) >= chartMaxRangeDuration - 5
  const rangeStatus = (view: ChartViewport): string => {
    const atAvailable = atAvailableRange(view)
    return chartWindow === 'full' && atAvailable
      ? 'Full stream'
      : atAvailable
        ? `Available coverage · ${formatMomentOffset(chartCoverageStartSeconds)}–${formatMomentOffset(chartRailDurationSeconds)}`
        : `Viewing ${formatMomentOffset(view.startSeconds)} – ${formatMomentOffset(view.endSeconds)}`
  }
  const chartStatusText = [
    emoteSyncLabel,
    viewerStatusText,
  ].filter(Boolean).join(' · ')
  // O1 coverage: one line under the chart, a dot and words. The dot is the
  // state: green while this live stream is recorded now, amber when minutes
  // or viewer samples are missing, muted once the stream has ended.
  const coverageClock = (offsetSeconds: number) =>
    streamClock(payload.startedAt, offsetSeconds) ?? formatMomentOffset(offsetSeconds)
  const coverageFromSeconds = Math.floor(Math.max(0, chartCoverageStartSeconds) / 60) * 60
  // "Every minute" only when all the stream's read minutes (not just this
  // window's) run back to back from the "since" time; sparse, late-starting or
  // bucketed history says "Recorded since" and claims no more than that.
  const coverageRecords = hasFullRollups ? [...(payload.fullRollups ?? []), ...payload.rollups] : payload.rollups
  const coverageEveryMinute = rollupGapNotice == null && recordedEveryMinuteSince(coverageRecords, coverageFromSeconds) ? 'every minute ' : ''
  const coveragePrimary = showCoverageStartHint
    ? coverageHint.text
    : isLive
      ? `Recorded ${coverageEveryMinute}since ${coverageClock(coverageFromSeconds)}`
      : `Recorded ${coverageEveryMinute}${coverageClock(coverageFromSeconds)}–${coverageClock(Math.max(coverageFromSeconds, chartRailDurationSeconds))}`
  const viewerLatePiece = viewerSamplesAvailable && viewerEndOffsetSeconds != null
    ? isLive && (!autoUpdate || viewerPaused)
      ? `viewers latest ${coverageClock(viewerEndOffsetSeconds)}`
      : viewerStartOffsetSeconds > coverageFromSeconds + 120
        ? `viewers ${isLive ? 'since ' + coverageClock(viewerStartOffsetSeconds) : coverageClock(viewerStartOffsetSeconds) + '–' + coverageClock(viewerEndOffsetSeconds)}`
        : null
    : null
  const coverageWords = [
    coveragePrimary,
    sparseActivityWarmup && firstActivityOffsetSeconds != null
      ? `activity from ${coverageClock(firstActivityOffsetSeconds)}`
      : null,
    viewerLatePiece,
  ].filter(Boolean).join(' · ')
  const coverageTitle = [
    coverageWords,
    viewerTimelineHint && !viewerLatePiece ? viewerTimelineHint : null,
  ].filter(Boolean).join(' · ')
  const coverageTone = (showCoverageStartHint && coverageHint.tone === 'warn') || rollupGapNotice != null || viewerPaused
    ? 'warn'
    : isLive ? 'live' : 'done'
  // The same figures the top's Viewers and Viewer change show (topViewers).
  const viewerHeadline = topViewers(stats, liveMetadata, viewerPaused)
  const viewerMetricValue = viewerHeadline.count
  const viewerMetricMeta = viewerHeadline.lastKnown != null
    ? `Last known ${formatNumber(viewerHeadline.lastKnown)} · ${formatFreshnessAge(liveMetadata?.freshnessSeconds)}`
    // A count of unknown age has no 5m change; saying only "unavailable" under
    // the count read as if the count itself were missing.
    : stats.viewerState === 'unknown' && stats.currentViewers != null
      ? 'unknown · 5m'
      // While viewer data is delayed a 5m change of 0 means no data, not no change.
      : `${formatSignedDelta(viewerHeadline.delta5m)} · 5m${stats.viewerState === 'unknown' ? ' · unavailable' : ''}`

  const viewerRange = (() => {
    if (!showViewerStrip) return null
    let lo = Infinity
    let hi = -Infinity
    for (const rollup of rollups) {
      const count = extensionRollupViewerCount(rollup)
      if (count == null || !Number.isFinite(count)) continue
      if (count < lo) lo = count
      if (count > hi) hi = count
    }
    if (!Number.isFinite(lo)) return null
    return lo === hi ? formatNumber(hi) : `${formatNumber(lo)}–${formatNumber(hi)}`
  })()
  const toggleLine = (key: string) => setHiddenLines(current => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })
  const nowMetrics: NowMetric[] = [
    {
      label: 'Viewers',
      kind: 'viewers',
      value: viewerMetricValue == null ? '—' : formatNumber(viewerMetricValue),
      meta: viewerMetricMeta,
      metaStyle: { color: stats.viewerState === 'stale' ? ink('#fcd34d') : theme.textMuted },
    },
    {
      label: 'Chat/min',
      kind: 'chat',
      value: stats.chatPerMin1m != null ? formatNumber(stats.chatPerMin1m) : '—',
      meta: `${stats.chatPerMin5m != null ? formatNumber(stats.chatPerMin5m) : '—'} avg · 5m`,
      // An unknown rate has no trend: a flat arrow beside "—" would claim one.
      trend: stats.chatPerMin1m != null ? stats.chatTrend : null,
    },
    {
      label: 'Emotes/min',
      kind: 'emotes',
      value: stats.totalEmotePerMin != null ? formatNumber(stats.totalEmotePerMin) : '—',
      meta: emoteMetaLine,
    },
  ]

  // O1: Live now and the readout band are one Now island; the legend, games,
  // tools and coverage hints fold into the chart island under it.
  return (
    <>
    <PulseSectionCard className="pulse-now-island" style={{ width: '100%' }}>
      <NowReadout
        hoverStore={chartHoverStore}
        rollups={rollups}
        chartOffsets={chartOffsets}
        bucketed={chartWindow === 'full'}
        selectedRollup={selectedRollup}
        pinOffsetSeconds={pinOffsetSeconds}
        previewOffsetSeconds={previewOffsetSeconds}
        previewChartIndex={previewChartIndex}
        topEmotesForChips={topEmotesForChips}
        viewerVisible={showViewerStrip}
        backendUrl={backendUrl}
        startedAt={payload.startedAt}
        isLive={isLive}
        metrics={nowMetrics}
        metricsClass={metricsClass}
        badge={showConfidenceBadge ? (
          <span
            className="pulse-now-badge"
            style={{
              background: confidenceStyle.background,
              border: `1px solid ${confidenceStyle.border}`,
              color: confidenceStyle.color,
            }}
            data-chart-confidence={stats.confidence}
          >
            {stats.confidence}
          </span>
        ) : null}
        onClearSelection={demoMode ? undefined : handleClearChartSelection}
      />
      <div
        className="pulse-now-status"
        style={styles.chartStatusLane}
        data-chart-status-lane="true"
        aria-live="polite"
        title={chartStatusText || undefined}
      >
        {chartStatusText ? (
          <span style={{ ...styles.chartStatusText, ...chartStatusStyle }}>{chartStatusText}</span>
        ) : null}
      </div>
    </PulseSectionCard>
    <PulseSectionCard className="pulse-chart-island" style={{ width: '100%' }}>
      <div
        ref={sparklineBlockRef}
        style={styles.sparklineBlock}
        data-lines-off={hiddenLines.size > 0 ? [...hiddenLines].join(' ') : undefined}
      >
        <ChartToolbar
          rangeValue={chartWindow}
          rangeOptions={CHART_WINDOW_OPTIONS}
          // Full-history enrichment is independent from the visible preset.
          // Keep the selector usable so users can move between every range
          // while an optional background request is still settling.
          rangeDisabled={demoMode}
          onRangeChange={handleChartWindowChange}
          auxiliaryControls={
            <>
              {showPartialRangeStatus ? (
                <button
                  type="button"
                  data-testid="show-full-stream"
                  style={styles.streamStartLink}
                  disabled={demoMode}
                  aria-label="Show full stream"
                  title="Show the entire broadcast on the chart (does not change live poll)"
                  onClick={() => handleChartWindowChange('full')}
                >
                  Full
                </button>
              ) : null}
            </>
          }
          expandControl={
            <span className="pulse-chart-actions">
              <button
                type="button"
                className={`pulse-chart-toggle-btn${showPeakMarkers ? ' pulse-chart-toggle-btn-active' : ''}`}
                data-chart-action="true"
                data-chart-moment-toggle="true"
                disabled={chartPeakMarkers.length === 0}
                aria-pressed={showPeakMarkers}
                aria-label={showPeakMarkers ? 'Hide spike markers' : 'Show spike markers'}
                data-chart-moment-total={chartPeakMarkerTotal}
                title={chartPeakMarkers.length > 0
                  ? `${chartPeakMarkerVisibleCount} of ${chartPeakMarkerTotal} ranked moments in this range`
                  : 'No backend spikes are available yet'}
                onClick={() => setShowPeakMarkers(current => !current)}
              >
                Spikes{chartPeakMarkers.length > 0
                  ? ` · ${chartPeakMarkerVisibleCount}`
                  : ''}
              </button>
              <button
                type="button"
                className={`pulse-chart-expand-btn${activityExpanded ? ' pulse-chart-expand-btn-active' : ''}`}
                data-chart-action="true"
                onClick={() => {
                  if (activityExpanded) resetChartExpansion()
                  else chartExpansion.expand()
                }}
                aria-expanded={activityExpanded}
                aria-controls={chartRegionId}
                aria-label={activityExpanded ? 'Collapse stream activity chart' : 'Expand stream activity chart'}
              >
                {/* Both words share one cell, so the button is as wide either way and the row never shifts. */}
                <span data-off={activityExpanded ? '' : undefined}>Expand</span>
                <span data-off={activityExpanded ? undefined : ''}>Collapse</span>
              </button>
            </span>
          }
        />
        {/* The old Games played tiles (C3), between the range row and the chart's key, where they sat before (Aron, 1 Dec). No games, no strip. */}
        {chartGames.some(game => isRenderableGameName(game.gameName)) ? (
          <GamesPlayedStrip
            games={chartGames}
            activationKey={activationKey}
            durationSeconds={chartRailDurationSeconds}
            highlightedKey={chartHighlightedGameKeyValue}
            onHighlightKey={setHoveredGameKey}
            visibleRange={gamesVisibleRange}
            plotPadLeft={4}
            plotPadRight={12}
            settled={!isLive}
            whole
            // The channel's category standing in for the stream's games claims no time on it, nor do games with no lengths.
            timed={payload.games?.includes(chartGames[0]!) === true && chartGames.some(game => game.durationSeconds > 0)}
          />
        ) : null}
        <ChartLineSwitches
          hidden={hiddenLines}
          onToggle={toggleLine}
          showViewers={showViewerStrip}
          viewerRange={viewerRange}
          scaleTop={chatScaleTop}
          overlayLegend={
              selectedEmotesForOverlay.length > 0 ? (
                <>
                  {selectedEmotesForOverlay.map((emote, index) => {
                    const key = emoteSelectionKey(emote)
                    const plotColor = emoteOverlays[index]?.color ?? '#fb7185'
                    const overlayKey = emoteOverlays[index]?.key ?? key
                    const isFocused = focusedSeriesKey === overlayKey
                    const isDimmed = focusedSeriesKey != null && !isFocused
                    return (
                      <button
                        key={key}
                        type="button"
                        className="pulse-chart-overlay-legend-chip"
                        data-chart-action="true"
                        style={isDimmed ? { opacity: 0.4 } : undefined}
                        aria-label={emote.name}
                        aria-pressed={isFocused}
                        title={isFocused ? 'Show all series' : `Highlight ${emote.name}`}
                        onClick={() => toggleSeriesFocus(overlayKey)}
                      >
                        <i className="pulse-ch-plot-key" style={{ color: plotColor }} aria-hidden="true" />
                        <PulseEmoteImg
                          emote={emote}
                          backendUrl={backendUrl}
                          width={18}
                          height={18}
                          style={styles.overlayLegendEmoteImg}
                          eager
                        />
                      </button>
                    )
                  })}
                </>
              ) : undefined
          }
        />
        <div ref={chartSurfaceRef} style={styles.chartSurface} data-chart-surface="true">
          <div style={styles.chartStack}>
            <PulseOverviewChart
              rollups={rollups}
              games={chartGames}
              backendUrl={backendUrl}
              interactionResetKey={chartIdentity}
              durationSeconds={chartRailDurationSeconds}
              streamStartedAt={payload.startedAt}
              height={chartHeight}
              chartRegionId={chartRegionId}
              activityExpansionProgress={chartExpansion.progress}
              selectedIndex={demoMode ? null : pinChartIndex}
              previewIndex={demoMode ? null : previewChartIndex}
              showViewerStrip={showViewerStrip}
              viewerLaneExpected={viewerLaneExpected}
              viewerLaneCompact={!autoUpdate || viewerAvailability === 'paused'}
              viewerUpdatesPaused={!autoUpdate}
              viewerPeak={viewerPeak}
              viewerSampleStartOffsetSeconds={viewerSamplesAvailable ? viewerStartOffsetSeconds : null}
              viewerSampleEndOffsetSeconds={viewerEndOffsetSeconds}
              viewerSampleWindowComplete={!isLive}
              activityExpanded={activityExpanded}
              normalizeOverlaySeries={selectedEmotesForOverlay.length > 0}
              focusedSeriesKey={demoMode ? null : focusedSeriesKey}
              onFocusedSeriesKeyChange={demoMode ? undefined : setFocusedSeriesKey}
              onSelectIndex={demoMode ? undefined : handleChartSelect}
              onClearSelection={demoMode ? undefined : handleClearChartSelection}
              onHoverOffsetChange={demoMode ? undefined : chartHoverStore.set}
              viewport={chartUsesViewport ? chartViewportForRender : undefined}
              coverageStartSeconds={chartCoverageStartSeconds}
              onViewportChange={chartUsesViewport ? handleChartViewportChange : undefined}
              onWheelZoomTarget={chartUsesViewport ? zoomPreviewStore.set : undefined}
              onJumpToOffset={onJumpToOffset}
              highlightedGameSegmentKey={chartHighlightedGameKeyValue}
              overlayLines={emoteOverlays}
              peakMarkers={chartPeakMarkers}
              showPeakMarkers={showPeakMarkers}
              onSelectMoment={demoMode ? undefined : onMomentSelect}
              emptyMessage={chartEmpty}
              loading={chartLoading}
              isLive={isLive}
              emoteSyncTone={emoteSyncTone}
              onChatScaleChange={setChatScaleTop}
            />
          </div>
          {/* O1 has no resting rail: the zoom rail shows once the chart is zoomed or set to a part of the stream.
              Z1 (29 Nov fix board): it sits directly under the plot, above the games strip. */}
          <div className="pulse-zoom-fold" data-open={railOpen || undefined} {...(railOpen ? null : EXITING)}><div>
          {railOpen ? (railLook.current = (
            <ChartZoomPreview store={zoomPreviewStore} viewport={chartViewportForRender} clamp={clampChartView}>
              {view => (
                <ChartViewportControls
                  viewport={view}
                  durationSeconds={chartRailDurationSeconds}
                  coverageStartSeconds={chartCoverageStartSeconds}
                  rangeLabel={rangeStatus(view)}
                  hasMeaningfulData={chartHasMeaningfulData}
                  disabled={demoMode}
                  zoomOutDisabled={atRangeLimit(view)}
                  resetDisabled={atRangeLimit(view) && isFollowingLive(view, chartRailDurationSeconds)}
                  zoomInDisabled={
                    viewportDurationSeconds(view)
                    <= Math.min(
                      MIN_VIEWPORT_SECONDS,
                      Math.max(0, chartRailDurationSeconds - chartCoverageStartSeconds),
                    )
                  }
                  onViewportChange={handleChartViewportChange}
                  onJumpToOffset={onJumpToOffset}
                  onZoomIn={() => changeChartZoom('in')}
                  onZoomOut={() => changeChartZoom('out')}
                  onReset={resetChartViewportKeepingFocus}
                  selectedOffsetSeconds={pinOffsetSeconds}
                  onReturnToSelected={returnToSelected}
                />
              )}
            </ChartZoomPreview>
          )) : railHeld ? railLook.current : null}
          </div></div>
          {arrivalNote}
          {inspectorHold.point ? (
            <MomentCardSlot
              exiting={inspectorHold.exiting}
              momentKey={inspectorHold.point.rollup.offsetSeconds}
              style={styles.chartInspector}
              data-chart-inspector-owner="activity-chart"
              data-chart-inspector-kind={inspectorHold.point.moment ? 'moment' : 'minute'}
              data-chart-inspector-exiting={inspectorHold.exiting ? 'true' : undefined}
              aria-live="polite"
              // Escape closes the card and hands focus back to the chart, not to nowhere.
              onKeyDown={demoMode ? undefined : event => {
                if (event.key !== 'Escape' || event.defaultPrevented) return
                event.currentTarget.closest('[data-chart-surface]')?.querySelector<SVGElement>('[data-chart-scrubber]')?.focus({ preventScroll: true })
                handleClearChartSelection()
              }}
            >
              {/* The gap above the card grows and collapses with it, so a press below never drifts. */}
              <div style={styles.chartInspectorGap}>
              {inspectorHold.point.moment ? (
                <SelectedMomentCard
                  point={inspectorHold.point.moment}
                  backendUrl={backendUrl}
                  compact
                  jumpLabel={hasVodContext || payload.vodId ? 'Jump in VOD' : undefined}
                  onJump={point => onJumpToOffset?.(reactionAnalyticalOffset(point))}
                  onAnalytics={point => onOpenAnalytics?.(reactionAnalyticalOffset(point))}
                  onClear={handleClearChartSelection}
                  viewerUnavailableDetail={viewerUnavailableDetail}
                  games={payload.games}
                />
              ) : (
                <ChartMinuteInspectCard
                  rollup={inspectorHold.point.rollup}
                  backendUrl={backendUrl}
                  jumpLabel={hasVodContext || payload.vodId ? 'Jump in VOD' : 'Jump in player'}
                  onJump={onJumpToOffset}
                  onAnalytics={onOpenAnalytics}
                  onClose={handleClearChartSelection}
                  viewerUnavailableDetail={viewerUnavailableDetail}
                  games={payload.games}
                />
              )}
              </div>
            </MomentCardSlot>
          ) : null}
        </div>
        {chartHasMeaningfulData || historyAction ? (
          <div
            className="pulse-cov"
            data-chart-coverage-hint={chartHasMeaningfulData ? 'true' : undefined}
            data-tone={coverageTone}
            title={chartHasMeaningfulData ? coverageTitle : undefined}
          >
            {chartHasMeaningfulData ? (
              <>
                <i aria-hidden="true" />
                <span className="pulse-cov-t">{coverageWords}</span>
              </>
            ) : null}
            {/* G1: Load full history and its Retry sit on this line, so the chart's top row never wraps. */}
            {historyAction ? (
              <button
                type="button"
                data-testid="load-full-history"
                style={styles.streamStartLink}
                data-chart-action="true"
                disabled={timelineLoading || demoMode}
                title={historyAction === 'retry' ? 'Retry loading the whole stream' : 'Load the full stream chart (live polling remains recent)'}
                onClick={() => requestFullTimeline(historyAction === 'retry')}
              >
                {timelineLoading ? 'Loading…' : historyAction === 'retry' ? 'Retry full history' : 'Load full history'}
              </button>
            ) : null}
            {showLoadFromStart && onLoadFromStart ? (
              <button
                type="button"
                style={styles.streamStartLink}
                data-chart-action="true"
                disabled={loadFromStartBusy}
                title="Expand the activity chart from stream start and jump the player when a VOD is available."
                onClick={() => {
                  onLoadFromStart()
                }}
              >
                {loadFromStartBusy ? 'Loading…' : 'Load full stream chart'}
              </button>
            ) : null}
          </div>
        ) : null}
        {rollupGapNotice ? <p style={styles.gapNotice}>{rollupGapNotice}</p> : null}
        {topEmotesForChips.length > 0 ? (
          <div data-chart-action="true">
            <SevenTvEmotePanel
              expanded={emotePanelExpanded}
              onToggleExpanded={demoMode ? () => undefined : () => setEmotePanelExpanded(open => !open)}
              backendUrl={backendUrl}
              rollups={rollups}
              topEmotes={topEmotesForChips}
              selectedKeys={selectedEmoteKeys}
              onToggleEmote={toggleEmotePanelKey}
              onClearPlots={() => setSelectedEmoteKeys([])}
              selectedOffsetSeconds={selectedOffsetSeconds}
              sidebarCompact
              selectedPlotColors={selectedPlotColors}
              maxSelected={MAX_PLOTTED_EMOTES}
              rollupsLoading={chartLoading}
            />
          </div>
        ) : null}
      </div>
    </PulseSectionCard>
    </>
  )
}

const NO_HIDDEN_LINES: ReadonlySet<string> = new Set()
/** The live chart's resting height (29 Nov fix board, S2); in the sidebar it grows with the panel. */
const LIVE_CHART_HEIGHT = 150
const LIVE_CHART_MAX_HEIGHT = 216
/** Panel heights where the sidebar chart starts and stops growing. */
const PANEL_H_AT_MIN_CHART = 741
const PANEL_H_AT_MAX_CHART = 950

function chartHeightForPanel(panelHeight: number): number {
  if (!(panelHeight > PANEL_H_AT_MIN_CHART)) return LIVE_CHART_HEIGHT
  const t = Math.min(1, (panelHeight - PANEL_H_AT_MIN_CHART) / (PANEL_H_AT_MAX_CHART - PANEL_H_AT_MIN_CHART))
  return Math.round(LIVE_CHART_HEIGHT + t * (LIVE_CHART_MAX_HEIGHT - LIVE_CHART_HEIGHT))
}
/** The plot's resting height floating below the video, where the Now island sits beside it. */
const WIDE_DOCK_CHART_HEIGHT = 160

const styles: Record<string, CSSProperties> = {
  nowEmoteImg: { display: 'block', height: 16, objectFit: 'contain', width: 16 },
  trendArrow: { fontSize: 11, fontWeight: 900 },
  chartStatusLane: {
    alignItems: 'center',
    color: theme.textMuted,
    display: 'flex',
    fontSize: 11,
    fontWeight: 700,
    lineHeight: '14px',
    minHeight: 14,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  chartStatusText: {
    display: 'block',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  timelineHintWarn: {
    color: ink('#fcd34d'),
  },
  timelineHintSep: { color: theme.textMuted },
  streamStartLink: {
    ...overlayTextLinkButton,
    fontSize: 11,
  },
  chartSurface: {
    minWidth: 0,
    width: '100%',
  },
  chartInspector: {
    minWidth: 0,
    width: '100%',
  },
  chartInspectorGap: { paddingTop: 8 },
  chartLeadIn: {
    display: 'grid',
    gap: 4,
  },
  sparklineBlock: {
    display: 'grid',
    gap: 6,
    minWidth: 0,
    overflow: 'visible',
    width: '100%',
  },
  gapNotice: {
    color: theme.textSecondary,
    fontSize: 11,
    fontWeight: 600,
    lineHeight: 1.35,
    margin: 0,
  },
  overlayLegendEmoteImg: { display: 'block', objectFit: 'contain' },
  chartStack: {
    minWidth: 0,
    position: 'relative',
    width: '100%',
  },
  headerMeta: {
    alignItems: 'center',
    display: 'inline-flex',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'flex-end',
  },
}

import { t } from './uiText.ts'
import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { PanelLeavesContext } from './panelLeaves.ts'
import { deriveLiveStats, formatMomentOffset, reactionAnalyticalOffset, toLiveStatsInputFromExtension, type LiveHeatPoint } from '@streampulse/pulse-core'
import type { ExtensionEmote, ExtensionPeak, ExtensionRollup, PulsePayload, PulseRecapMoment } from '../shared/messages.ts'
import {
  fullHistoryActivationKey,
  hasStableFullHistoryActivation,
  hasValidatedFullHistory,
  makeFullHistoryActivation,
  type FullHistoryRequestResult,
} from '../shared/fullHistoryAuth.ts'
import {
  aggregateChartEmotes,
  buildEmoteOverlaySeries,
  CHART_WINDOW_OPTIONS,
  CHART_WINDOW_SECONDS,
  chartEmptyMessage,
  describeRollupGap,
  DEFAULT_CHART_TIMELINE_WINDOW,
  emoteSelectionKey,
  findChartIndexByOffset,
  fullRollupsMissingStreamPrefix,
  MAX_PLOTTED_EMOTES,
  PLOT_PICKER_EMOTE_LIMIT,
  pruneUnavailableEmoteSelections,
  toggleEmotePlotKeys,
  type ChartTimelineWindow,
} from './chatActivityEmotes.ts'
import { isUnrecordedMinute, minuteEmoteTotal } from './chartRollupUtils.ts'
import { nearestRollupIndex } from './extensionChartPoints.ts'
import { chartHighlightedGameKey, extensionGamesForOverviewChart, extensionRollupViewerCount } from './extensionChartAdapter.ts'
import { GamesPlayedStrip, isRenderableGameName } from './GamesPlayedStrip.tsx'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'
import { PulseOverviewChart } from './PulseOverviewChart.tsx'
import { ChartReadoutBand, type ChartReadoutMode } from './ChartReadoutBand.tsx'
import { createChartHoverOffsetStore, createChartValueStore, useChartHoverOffset, type ChartHoverOffsetStore } from './chartHoverStore.ts'
import { useVodPlayhead, vodPlayheadOffset } from '../hooks/useVodPlayhead.ts'
import { pickRecapRollups } from './recapMomentMetrics.ts'
import { zeroFillRollupsForRecap } from './recapChartPrep.ts'
import { mergeRecapMoments, recapStreamDurationSeconds, rollupToRecapHeatPoint } from './recapChartPeaks.ts'
import { SevenTvEmotePanel } from './SevenTvEmotePanel.tsx'
import { ChartLineSwitches } from './StreamActivityChartHeader.tsx'
import { PULSE_STREAM_START_TOLERANCE_SEC, trackedFromLabel } from './coverageStartHint.ts'
import { useChartExpansion } from './motion/useChartExpansion.ts'
import { shouldShowChartRail } from './ChartPositionRail.tsx'
import { ChartToolbar, ChartViewportControls, ChartZoomPreview } from './ChartViewportControls.tsx'
import { selectVisibleChartMomentPeaks } from './chartMomentMarkers.ts'
import {
  clampViewportToCoverage,
  jumpToOffset as jumpChartViewportToOffset,
  MIN_VIEWPORT_SECONDS,
  resolveViewport,
  viewportDurationSeconds,
  zoomViewport,
  type ChartViewport,
} from './chartViewport.ts'

export interface RecapTimelineChartProps {
  payload: PulsePayload
  backendUrl: string
  peakOffsets: number[]
  catalog: ExtensionEmote[]
  pinOffsetSeconds?: number | null
  previewOffsetSeconds?: number | null
  sidebarFill?: boolean
  onSelectPoint: (point: LiveHeatPoint) => void
  /**
   * A spike marker's moment. Returns true when the recap shows it as a listed
   * moment; otherwise the chart selects the moment's minute.
   */
  onSelectMoment?: (peak: ExtensionPeak) => boolean
  onClearSelection?: () => void
  onRequestFullRollups?: () => Promise<FullHistoryRequestResult>
  /** This tab plays the payload's VOD: the chart marks and reads out the minute playing. */
  followVod?: boolean
  /** Right under the chart, as on live: the card of a minute the list does not rank. */
  belowChart?: ReactNode
}

export function RecapTimelineChart({
  payload,
  backendUrl,
  peakOffsets,
  catalog,
  pinOffsetSeconds = null,
  previewOffsetSeconds = null,
  sidebarFill = false,
  onSelectPoint,
  onSelectMoment,
  onClearSelection,
  onRequestFullRollups,
  followVod = false,
  belowChart,
}: RecapTimelineChartProps) {
  const activation = useMemo(
    () => makeFullHistoryActivation(payload),
    [payload.login, payload.startedAt, payload.streamId, payload.vodId],
  )
  const activationKey = fullHistoryActivationKey(activation)
  const hasFullRollups = hasValidatedFullHistory(payload, activation)
  const [timelineLoading, setTimelineLoading] = useState(false)
  // Only the readout subscribes, so hover re-renders it and not the whole recap.
  const [chartHoverStore] = useState(createChartHoverOffsetStore)
  const [zoomPreviewStore] = useState(() => createChartValueStore<ChartViewport | null>(null))
  const [selectedEmoteKeys, setSelectedEmoteKeys] = useState<string[]>([])
  // Spikes start off on every visit, as on live, including a return from the Chat tab.
  const [showPeakMarkers, setShowPeakMarkers] = useState(false)
  const panelLeaves = useContext(PanelLeavesContext)
  useEffect(() => { setShowPeakMarkers(false) }, [panelLeaves])
  const [chartWindow, setChartWindow] = useState<ChartTimelineWindow>('full')
  const [hoveredGameKey, setHoveredGameKey] = useState<string | null>(null)
  const [emotePanelExpanded, setEmotePanelExpanded] = useState(false)
  const [chatScaleTop, setChatScaleTop] = useState<number | null>(null)
  const [hiddenLines, setHiddenLines] = useState<Set<string>>(() => new Set())
  const [focusedSeriesKey, setFocusedSeriesKey] = useState<string | null>(null)
  const fullTimelineRequestedRef = useRef(false)
  const fullTimelineInFlightRef = useRef(false)
  const pendingReturnSpanRef = useRef<number | null>(null)
  const onRequestFullRollupsRef = useRef(onRequestFullRollups)
  const chartIdentity = `${activationKey}:${payload.startedAt ?? ''}`
  onRequestFullRollupsRef.current = onRequestFullRollups

  const currentOffsetSeconds = useMemo(
    () => recapStreamDurationSeconds(payload),
    [payload],
  )
  // As on live: the games played, or else the stream's category as its one game.
  const chartGames = useMemo(
    () => extensionGamesForOverviewChart(payload.games, payload.category, currentOffsetSeconds),
    [payload.games, payload.category, currentOffsetSeconds],
  )

  const minuteRollups = useMemo(() => {
    const source = pickRecapRollups(payload)
    if (source.length === 0) return []
    if (currentOffsetSeconds <= 60) return source
    const missingBeforeOffset = Math.max(
      payload.coverageStartOffsetSeconds ?? payload.coverage?.coverageStartOffsetSeconds ?? 0,
      source[0]?.offsetSeconds ?? 0,
    )
    return zeroFillRollupsForRecap(
      source,
      0,
      currentOffsetSeconds,
      missingBeforeOffset,
      payload.coverage?.missingRanges ?? [],
    )
  }, [payload, currentOffsetSeconds])

  const chartDurationSeconds = useMemo(() => {
    const lastRollupEnd = minuteRollups.length > 0
      ? (minuteRollups[minuteRollups.length - 1]?.offsetSeconds ?? 0) + 60
      : 0
    return Math.max(currentOffsetSeconds, lastRollupEnd)
  }, [currentOffsetSeconds, minuteRollups])

  const chartOffsets = useMemo(
    () => minuteRollups.map(rollup => rollup.offsetSeconds),
    [minuteRollups],
  )

  const mergedMoments = useMemo(
    () => mergeRecapMoments(payload.recap, payload.peaks, 20, pickRecapRollups(payload), !payload.isLive),
    [payload.peaks, payload.recap, payload.isLive],
  )

  const chartPeakMarkers = useMemo<ExtensionPeak[]>(() => {
    const source = mergedMoments.length > 0
      ? mergedMoments
      : peakOffsets.map((offsetSeconds): PulseRecapMoment => ({ offsetSeconds, score: 0, reasons: ['manual'] }))
    return source.map(moment => ({
        offsetSeconds: moment.offsetSeconds,
        score: moment.score,
        compositeScore: moment.compositeScore,
        reactionScore: moment.reactionScore,
        viewerMomentumScore: moment.viewerMomentumScore,
        reasons: moment.reasons ?? [],
        reasonLabel: moment.reasons?.[0],
        dominantSignal: moment.reasons?.[0] ?? 'composite',
        chatCount: moment.chatCount,
        emoteCount: moment.emoteCount,
        reactionOnsetOffsetSeconds: moment.reactionOnsetOffsetSeconds,
        reactionApexOffsetSeconds: moment.reactionApexOffsetSeconds,
        seekOffsetSeconds: moment.seekOffsetSeconds,
        precisionSeconds: moment.precisionSeconds,
        refinementStatus: moment.refinementStatus,
        refinementConfidence: moment.refinementConfidence,
        reactionScoringVersion: moment.reactionScoringVersion,
        streamEdge: moment.streamEdge,
      }))
  }, [mergedMoments, peakOffsets])

  const stats = deriveLiveStats(toLiveStatsInputFromExtension(payload))
  const rollupGapNotice = hasFullRollups ? describeRollupGap(pickRecapRollups(payload)) : null
  const sourceRollups = pickRecapRollups(payload)
  const firstRollupOffset = sourceRollups[0]?.offsetSeconds ?? 0
  const rollupSinceHint =
    // A start inside the first two minutes counts as the start, as on live.
    firstRollupOffset > PULSE_STREAM_START_TOLERANCE_SEC
      ? trackedFromLabel(firstRollupOffset)
      : (!hasFullRollups || fullRollupsMissingStreamPrefix(payload)) && timelineLoading
        ? 'Loading full stream…'
        : null
  const viewerSamplesAvailable = minuteRollups.some(
    rollup => extensionRollupViewerCount(rollup) !== undefined,
  )
  const viewerCapabilityExpected = payload.helixEnabled === true
    || payload.viewerStartOffsetSeconds != null
    || payload.peakViewers != null
  // Always show the viewer lane on live streams so users see the placeholder
  // when data is warming up or the backend hasn't enabled Helix sampling yet.
  const showViewerStrip = payload.isLive || viewerSamplesAvailable || viewerCapabilityExpected
  useEffect(() => {
    if (!showViewerStrip) setHiddenLines(current =>
      current.has('chat') && current.has('emotes') ? new Set() : current)
  }, [showViewerStrip])

  const chartCoverageStartSeconds = 0
  const [chartViewport, setChartViewport] = useState<ChartViewport>(() => resolveViewport({
    durationSeconds: chartDurationSeconds,
    zoomSeconds: DEFAULT_CHART_TIMELINE_WINDOW,
    coverageStartSeconds: chartCoverageStartSeconds,
  }))
  const chartViewportForRender = useMemo(
    () => clampViewportToCoverage(
      chartViewport,
      chartDurationSeconds,
      chartCoverageStartSeconds,
    ),
    [chartCoverageStartSeconds, chartDurationSeconds, chartViewport],
  )

  const chartPeakMarkerVisibleCount = useMemo(
    () => selectVisibleChartMomentPeaks(
      chartPeakMarkers,
      chartViewportForRender.startSeconds,
      chartViewportForRender.endSeconds,
    ).visible.length,
    [chartPeakMarkers, chartViewportForRender.endSeconds, chartViewportForRender.startSeconds],
  )

  useEffect(() => {
    setChartViewport(current => {
      const next = clampViewportToCoverage(
        current,
        chartDurationSeconds,
        chartCoverageStartSeconds,
      )
      if (next.startSeconds === current.startSeconds && next.endSeconds === current.endSeconds) return current
      return next
    })
  }, [chartCoverageStartSeconds, chartDurationSeconds])

  const visibleChartRollupCount = minuteRollups.filter(rollup => (
    rollup.offsetSeconds >= chartViewportForRender.startSeconds
    && rollup.offsetSeconds < chartViewportForRender.endSeconds
  )).length
  const chartEmpty = chartEmptyMessage({
    rollupCount: minuteRollups.length,
    visibleRollupCount: visibleChartRollupCount,
    chartWindow: 'full',
    hasFullRollups,
    confidence: stats.confidence,
    currentOffsetSeconds,
  })

  const topEmotesForPicker = useMemo(() => {
    const fromRollups = aggregateChartEmotes(minuteRollups, PLOT_PICKER_EMOTE_LIMIT)
    if (fromRollups.length > 0) return fromRollups
    return catalog.filter(emote => (emote.count ?? 0) > 0).slice(0, PLOT_PICKER_EMOTE_LIMIT)
  }, [minuteRollups, catalog])

  const timelineLoadingFlag = timelineLoading || (minuteRollups.length === 0 && Boolean(onRequestFullRollups))

  useEffect(() => {
    setSelectedEmoteKeys(current => {
      const next = pruneUnavailableEmoteSelections(current, topEmotesForPicker, minuteRollups, {
        loading: timelineLoadingFlag,
      })
      if (next.length === current.length && next.every((key, index) => key === current[index])) {
        return current
      }
      return next
    })
  }, [topEmotesForPicker, minuteRollups, timelineLoadingFlag])

  const selectedEmotesForOverlay = useMemo(
    () => topEmotesForPicker.filter(emote => selectedEmoteKeys.includes(emoteSelectionKey(emote))),
    [topEmotesForPicker, selectedEmoteKeys],
  )

  const emoteOverlays = useMemo(
    () =>
      selectedEmotesForOverlay.length > 0
        ? buildEmoteOverlaySeries(minuteRollups, selectedEmotesForOverlay, minuteRollups)
        : [],
    [minuteRollups, selectedEmotesForOverlay],
  )

  const selectedPlotColors = useMemo(() => {
    const map: Record<string, string> = {}
    selectedEmotesForOverlay.forEach((emote, index) => {
      map[emoteSelectionKey(emote)] = emoteOverlays[index]?.color ?? '#fb7185'
    })
    return map
  }, [selectedEmotesForOverlay, emoteOverlays])

  const pinChartIndex = useMemo(() => {
    if (pinOffsetSeconds == null) return null
    return findChartIndexByOffset(chartOffsets, pinOffsetSeconds, { bucketed: true })
  }, [pinOffsetSeconds, chartOffsets])

  const previewChartIndex = useMemo(() => {
    if (previewOffsetSeconds == null) return null
    return findChartIndexByOffset(chartOffsets, previewOffsetSeconds, { bucketed: true })
  }, [previewOffsetSeconds, chartOffsets])

  const pinRollup = pinChartIndex != null ? minuteRollups[pinChartIndex] : undefined
  const previewRollup = previewChartIndex != null ? minuteRollups[previewChartIndex] : undefined

  const playhead = useVodPlayhead(followVod)
  const playheadOffset = playhead ? vodPlayheadOffset(playhead.seconds, payload.vodOriginDeltaSeconds) : null
  const playheadChartIndex = playheadOffset == null ? null : findChartIndexByOffset(chartOffsets, playheadOffset, { bucketed: true })
  const playheadRollup = playheadChartIndex != null ? minuteRollups[playheadChartIndex] : undefined

  const chartInteractionRef = useRef<HTMLDivElement | null>(null)

  const handleClearChartSelection = useCallback((): void => {
    chartHoverStore.set(null)
    onClearSelection?.()
  }, [chartHoverStore, onClearSelection])

  useEffect(() => {
    fullTimelineRequestedRef.current = false
    fullTimelineInFlightRef.current = false
    pendingReturnSpanRef.current = null
  }, [chartIdentity])

  const requestFullTimeline = useCallback((retry = false): void => {
    if (hasFullRollups || fullTimelineInFlightRef.current) return
    if (!retry && fullTimelineRequestedRef.current) return
    if (!hasStableFullHistoryActivation(activation)) return
    const request = onRequestFullRollupsRef.current
    if (!request) return
    fullTimelineRequestedRef.current = true
    fullTimelineInFlightRef.current = true
    setTimelineLoading(true)
    void request().finally(() => {
      fullTimelineInFlightRef.current = false
      setTimelineLoading(false)
    })
  }, [activation, hasFullRollups])

  useEffect(() => {
    requestFullTimeline()
  }, [activationKey, requestFullTimeline])

  useEffect(() => {
    chartHoverStore.set(null)
    setSelectedEmoteKeys([])
    setHiddenLines(new Set())
    setFocusedSeriesKey(null)
    setShowPeakMarkers(false)
    setChartWindow('full')
    setHoveredGameKey(null)
  }, [chartHoverStore, chartIdentity])

  useEffect(() => {
    setChartViewport(resolveViewport({
      durationSeconds: chartDurationSeconds,
      zoomSeconds: 'full',
      coverageStartSeconds: chartCoverageStartSeconds,
    }))
    // Activation changes are the only reason to reset a user's chosen range.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartIdentity])

  useEffect(() => {
    if (pinOffsetSeconds != null) {
      setEmotePanelExpanded(false)
    }
    chartHoverStore.set(null)
  }, [chartHoverStore, pinOffsetSeconds])

  const selectPointAtIndex = useCallback((index: number): void => {
    const rollup = minuteRollups[index]
    if (!rollup) return

    onSelectPoint(rollupToRecapHeatPoint(rollup, payload.startedAt, catalog))
  }, [catalog, minuteRollups, onSelectPoint, payload.startedAt])

  const handleChartSelect = useCallback((index: number): void => {
    selectPointAtIndex(index)
    chartHoverStore.set(null)
  }, [chartHoverStore, selectPointAtIndex])

  const handleChartMomentSelect = useCallback((peak: ExtensionPeak): void => {
    // A listed moment shows in the Top Moments card, as in the live panel.
    // Any other selects its nearest minute, the same path as a bar click.
    if (!onSelectMoment?.(peak)) selectPointAtIndex(nearestRollupIndex(minuteRollups, reactionAnalyticalOffset(peak)))
    chartHoverStore.set(null)
  }, [chartHoverStore, minuteRollups, onSelectMoment, selectPointAtIndex])

  function toggleEmotePlot(emote: ExtensionEmote): void {
    const key = emoteSelectionKey(emote)
    setSelectedEmoteKeys(current => toggleEmotePlotKeys(current, key, MAX_PLOTTED_EMOTES))
  }

  const chartRegionId = `pulse-recap-chart-${useId().replace(/:/g, '')}`
  const chartExpansion = useChartExpansion({
    identity: chartIdentity,
    heights: { collapsed: 216, expanded: 264 },
  })
  const tracesExpanded = chartExpansion.expanded
  const chartHeight = chartExpansion.height
  const hasPlottedEmotes = selectedEmotesForOverlay.length > 0

  const toggleSeriesFocus = useCallback((seriesKey: string) => {
    setFocusedSeriesKey(current => (current === seriesKey ? null : seriesKey))
  }, [])

  const handleChartViewportChange = useCallback((next: ChartViewport): void => {
    setChartViewport(clampViewportToCoverage(
      next,
      chartDurationSeconds,
      chartCoverageStartSeconds,
    ))
  }, [chartCoverageStartSeconds, chartDurationSeconds])

  const changeChartZoom = useCallback((direction: 'in' | 'out'): void => {
    if (chartDurationSeconds <= 0) return
    const availableDuration = Math.max(0, chartDurationSeconds - chartCoverageStartSeconds)
    const currentDuration = viewportDurationSeconds(chartViewportForRender)
    const nextDuration = direction === 'in'
      ? Math.max(Math.min(MIN_VIEWPORT_SECONDS, availableDuration), currentDuration / 1.5)
      : Math.min(availableDuration, currentDuration * 1.5)
    handleChartViewportChange(zoomViewport({
      viewport: chartViewportForRender,
      zoomSeconds: nextDuration,
      durationSeconds: chartDurationSeconds,
      coverageStartSeconds: chartCoverageStartSeconds,
    }))
  }, [
    chartCoverageStartSeconds,
    chartDurationSeconds,
    chartViewportForRender,
    handleChartViewportChange,
  ])

  const resetChartViewport = useCallback((): void => {
    setChartWindow('full')
    handleChartViewportChange(resolveViewport({
      durationSeconds: chartDurationSeconds,
      zoomSeconds: 'full',
      coverageStartSeconds: chartCoverageStartSeconds,
    }))
  }, [chartCoverageStartSeconds, chartDurationSeconds, handleChartViewportChange])

  // A Range preset shows that much of the stream around the minute playing,
  // or else the picked one, or else the stream's end, as on live.
  const changeChartWindow = (window: ChartTimelineWindow): void => {
    setChartWindow(window)
    handleChartViewportChange(resolveViewport({
      durationSeconds: chartDurationSeconds,
      zoomSeconds: window === 'full' ? 'full' : CHART_WINDOW_SECONDS[window],
      anchorSeconds: playheadOffset ?? pinOffsetSeconds ?? chartDurationSeconds,
      coverageStartSeconds: chartCoverageStartSeconds,
    }))
  }
  const gamesVisibleRange = chartWindow === 'full'
    ? null
    : { startOffset: chartViewportForRender.startSeconds, endOffset: chartViewportForRender.endSeconds }
  const highlightedGameKey = chartHighlightedGameKey(hoveredGameKey, chartGames, chartDurationSeconds, gamesVisibleRange)

  const chartRailVisible = shouldShowChartRail(
    chartViewportForRender,
    chartDurationSeconds,
    chartCoverageStartSeconds,
  )
  const atAvailableRange = (view: ChartViewport): boolean => view.startSeconds <= chartCoverageStartSeconds + 5
    && view.endSeconds >= chartDurationSeconds - 5
  const chartAtAvailableRange = atAvailableRange(chartViewportForRender)
  const clampChartView = (view: ChartViewport): ChartViewport => clampViewportToCoverage(view, chartDurationSeconds, chartCoverageStartSeconds)
  const returnToSelected = useCallback((): void => {
    if (pinOffsetSeconds == null || chartDurationSeconds <= 0) return
    if (!hasFullRollups && (!pinRollup || pinRollup.missing)) {
      pendingReturnSpanRef.current = viewportDurationSeconds(chartViewportForRender)
      requestFullTimeline(true)
      return
    }
    pendingReturnSpanRef.current = null
    handleChartViewportChange(jumpChartViewportToOffset(
      chartViewportForRender,
      pinOffsetSeconds,
      chartDurationSeconds,
      viewportDurationSeconds(chartViewportForRender),
      chartCoverageStartSeconds,
    ))
  }, [
    chartCoverageStartSeconds,
    chartDurationSeconds,
    chartViewportForRender,
    hasFullRollups,
    handleChartViewportChange,
    pinRollup,
    pinOffsetSeconds,
    requestFullTimeline,
  ])

  useEffect(() => {
    if (
      pendingReturnSpanRef.current == null
      || chartDurationSeconds <= 0
      || pinOffsetSeconds == null
      || (!hasFullRollups && (!pinRollup || pinRollup.missing))
    ) return
    const span = pendingReturnSpanRef.current
    pendingReturnSpanRef.current = null
    setChartViewport(current => jumpChartViewportToOffset(
      current,
      pinOffsetSeconds,
      chartDurationSeconds,
      span,
      chartCoverageStartSeconds,
    ))
  }, [chartCoverageStartSeconds, chartDurationSeconds, hasFullRollups, pinOffsetSeconds, pinRollup])
  const rangeStatus = (view: ChartViewport): string => {
    const atAvailable = atAvailableRange(view)
    return atAvailable && chartCoverageStartSeconds <= 5
      ? 'Full stream'
      : atAvailable
        ? `Available coverage · from ${formatMomentOffset(chartCoverageStartSeconds)}`
        : `Viewing ${formatMomentOffset(view.startSeconds)} – ${formatMomentOffset(view.endSeconds)}`
  }
  return (
    <div ref={chartInteractionRef} className="pulse-rc" data-lines-off={hiddenLines.size ? [...hiddenLines].join(' ') : undefined}>
      <ChartToolbar
        rangeValue={chartWindow}
        rangeOptions={CHART_WINDOW_OPTIONS}
        onRangeChange={changeChartWindow}
        expandControl={
          <span className="pulse-chart-actions">
            <button
              type="button"
              className={`pulse-chart-toggle-btn${showPeakMarkers ? ' pulse-chart-toggle-btn-active' : ''}`}
              data-chart-action="true"
              data-chart-moment-toggle="true"
              disabled={chartPeakMarkers.length === 0}
              aria-pressed={showPeakMarkers}
              aria-label={t(showPeakMarkers ? 'Hide spike markers' : 'Show spike markers')}
              title={chartPeakMarkers.length > 0
                ? `${chartPeakMarkerVisibleCount} of ${chartPeakMarkers.length} ranked recap moments in this range`
                : 'No backend spikes are available yet'}
              onClick={() => setShowPeakMarkers(on => !on)}
            >
              {t('Spikes')}{chartPeakMarkers.length > 0 ? ` · ${chartPeakMarkerVisibleCount}` : ''}
            </button>
            <button
              type="button"
              className={`pulse-chart-expand-btn${tracesExpanded ? ' pulse-chart-expand-btn-active' : ''}`}
              data-chart-action="true"
              onClick={() => {
                if (tracesExpanded) {
                  setFocusedSeriesKey(null)
                  chartExpansion.reset()
                } else {
                  chartExpansion.expand()
                }
              }}
              aria-expanded={tracesExpanded}
              aria-controls={chartRegionId}
              aria-label={tracesExpanded ? t('Collapse stream activity chart') : t('Expand stream activity chart')}
            >
              {/* Both words share one cell, so the button is as wide either way and the row never shifts. */}
              <span data-off={tracesExpanded ? '' : undefined}>{t('Expand')}</span>
              <span data-off={tracesExpanded ? undefined : ''}>{t('Collapse')}</span>
            </button>
          </span>
        }
      />
      {chartGames.some(game => isRenderableGameName(game.gameName)) ? (
        <GamesPlayedStrip
          games={chartGames}
          activationKey={chartIdentity}
          durationSeconds={chartDurationSeconds}
          highlightedKey={highlightedGameKey}
          onHighlightKey={setHoveredGameKey}
          visibleRange={gamesVisibleRange}
          plotPadLeft={4}
          plotPadRight={12}
          settled
        />
      ) : null}
      <ChartLineSwitches
        hidden={hiddenLines}
        showViewers={showViewerStrip}
        rollups={minuteRollups}
        scaleTop={chatScaleTop}
        onToggle={key => {
          setFocusedSeriesKey(null)
          setHiddenLines(current => {
            const next = new Set(current)
            if (!next.delete(key)) next.add(key)
            return next
          })
        }}
        overlayLegend={
          hasPlottedEmotes ? (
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
      <div className="pulse-rc-surface" data-chart-surface="true">
        <RecapReadout
          hoverStore={chartHoverStore}
          minuteRollups={minuteRollups}
          pinRollup={pinRollup}
          previewRollup={previewRollup}
          playheadRollup={playheadRollup}
          playheadPaused={Boolean(playhead?.paused)}
          pinOffsetSeconds={pinOffsetSeconds}
          streamTopEmotes={topEmotesForPicker}
          viewerVisible={showViewerStrip}
          backendUrl={backendUrl}
          onClearSelection={handleClearChartSelection}
        />
        <div className="pulse-rc-stack">
          <PulseOverviewChart
            rollups={minuteRollups}
            games={chartGames}
            backendUrl={backendUrl}
            interactionResetKey={`${payload.login}:${payload.streamId ?? payload.vodId ?? ''}`}
            durationSeconds={chartDurationSeconds}
            streamStartedAt={payload.startedAt}
            height={chartHeight}
            chartRegionId={chartRegionId}
            activityExpansionProgress={chartExpansion.progress}
            selectedIndex={pinChartIndex}
            previewIndex={previewChartIndex}
            showViewerStrip={showViewerStrip}
            onChatScaleChange={setChatScaleTop}
            viewerLaneExpected={payload.isLive || viewerCapabilityExpected}
            viewerPeak={payload.peakViewers ?? null}
            activityExpanded={tracesExpanded}
            normalizeOverlaySeries={hasPlottedEmotes}
            focusedSeriesKey={focusedSeriesKey}
            onFocusedSeriesKeyChange={setFocusedSeriesKey}
            onSelectIndex={handleChartSelect}
            onSelectMoment={handleChartMomentSelect}
            onClearSelection={handleClearChartSelection}
            onHoverOffsetChange={chartHoverStore.set}
            viewport={chartViewportForRender}
            coverageStartSeconds={chartCoverageStartSeconds}
            onViewportChange={handleChartViewportChange}
            onWheelZoomTarget={zoomPreviewStore.set}
            highlightedGameSegmentKey={highlightedGameKey}
            overlayLines={emoteOverlays}
            peakMarkers={chartPeakMarkers}
            showPeakMarkers={showPeakMarkers}
            playheadOffsetSeconds={playheadRollup?.offsetSeconds ?? null}
            emptyMessage={chartEmpty || 'Loading the full stream…'}
            // Full history is enrichment for recap too: keep any recent/partial
            // rollups drawable while the one-shot request is pending or fails.
            loading={(timelineLoading && minuteRollups.length === 0) || (minuteRollups.length === 0 && Boolean(onRequestFullRollups))}
            isLive={false}
          />
        </div>
        {belowChart}
      </div>
        {chartRailVisible ? (
          <ChartZoomPreview store={zoomPreviewStore} viewport={chartViewportForRender} clamp={clampChartView}>
            {view => (
              <ChartViewportControls
                viewport={view}
                durationSeconds={chartDurationSeconds}
                coverageStartSeconds={chartCoverageStartSeconds}
                rangeLabel={rangeStatus(view)}
                coverageHint={rollupSinceHint}
                selectedOffsetSeconds={pinOffsetSeconds}
                onViewportChange={handleChartViewportChange}
                onReturnToSelected={returnToSelected}
                onZoomIn={() => changeChartZoom('in')}
                onZoomOut={() => changeChartZoom('out')}
                onReset={resetChartViewport}
                zoomOutDisabled={atAvailableRange(view)}
                resetDisabled={atAvailableRange(view)}
                zoomInDisabled={viewportDurationSeconds(view) <= Math.min(MIN_VIEWPORT_SECONDS, Math.max(0, chartDurationSeconds - chartCoverageStartSeconds))}
              />
            )}
          </ChartZoomPreview>
        ) : null}

      {rollupGapNotice ? <p className="pulse-rc-gap">{rollupGapNotice}</p> : null}
      {topEmotesForPicker.length > 0 ? (
        <div data-chart-action="true">
          <SevenTvEmotePanel
            expanded={emotePanelExpanded}
            onToggleExpanded={() => setEmotePanelExpanded(open => !open)}
            backendUrl={backendUrl}
            rollups={minuteRollups}
            topEmotes={topEmotesForPicker}
            selectedKeys={selectedEmoteKeys}
            onToggleEmote={toggleEmotePlot}
            onClearPlots={() => setSelectedEmoteKeys([])}
            selectedOffsetSeconds={pinRollup?.offsetSeconds ?? null}
            sidebarCompact
            selectedPlotColors={selectedPlotColors}
            maxSelected={MAX_PLOTTED_EMOTES}
            rollupsLoading={timelineLoadingFlag}
          />
        </div>
      ) : null}
    </div>
  )
}

/**
 * The Past streams readout. Only this subscribes to the chart's hover store,
 * so moving across minutes re-renders it and not the whole recap chart.
 */
function RecapReadout({
  hoverStore,
  minuteRollups,
  pinRollup,
  previewRollup,
  playheadRollup,
  playheadPaused,
  pinOffsetSeconds,
  streamTopEmotes,
  viewerVisible,
  backendUrl,
  onClearSelection,
}: {
  hoverStore: ChartHoverOffsetStore
  minuteRollups: ExtensionRollup[]
  pinRollup: ExtensionRollup | undefined
  previewRollup: ExtensionRollup | undefined
  playheadRollup: ExtensionRollup | undefined
  playheadPaused: boolean
  pinOffsetSeconds: number | null
  streamTopEmotes: ExtensionEmote[]
  viewerVisible: boolean
  backendUrl: string
  onClearSelection: () => void
}) {
  const chartHoverOffsetSeconds = useChartHoverOffset(hoverStore)
  const hoveredRollup = useMemo(
    () => chartHoverOffsetSeconds == null ? undefined : minuteRollups.find(rollup => rollup.offsetSeconds === chartHoverOffsetSeconds),
    [chartHoverOffsetSeconds, minuteRollups],
  )
  const readoutRollup = hoveredRollup ?? pinRollup ?? previewRollup ?? playheadRollup
  // Before tracking began, or in a gap, chat reads "—": its 0 was never counted.
  const recorded = readoutRollup && !isUnrecordedMinute(readoutRollup) ? readoutRollup : undefined

  const minuteReadoutEmotes = readoutRollup?.topEmotes?.filter(emote => (emote.count ?? 0) > 0) ?? []
  const canShowStreamEmoteFallback = Boolean(
    readoutRollup
    && minuteEmoteTotal(readoutRollup) > 0
    && streamTopEmotes.length > 0,
  )
  const readoutEmotes = minuteReadoutEmotes.length > 0
    ? minuteReadoutEmotes
    : canShowStreamEmoteFallback
      ? streamTopEmotes
      : []
  const readoutEmoteScope = minuteReadoutEmotes.length > 0 ? 'minute' : 'stream'

  // Preview only for a hover that found its minute, so the video's minute never reads as one.
  const mode: ChartReadoutMode = hoveredRollup && hoveredRollup.offsetSeconds !== pinOffsetSeconds
    ? 'preview'
    : pinOffsetSeconds != null
      ? 'selected'
      : previewRollup
        ? 'preview'
        // Nothing hovered or picked: on a playing VOD the band follows the video.
        : readoutRollup
          ? playheadPaused ? 'paused' : 'playing'
          : 'idle'

  return (
    <ChartReadoutBand
      mode={mode}
      offsetSeconds={readoutRollup?.offsetSeconds ?? pinOffsetSeconds}
      viewerValue={readoutRollup ? extensionRollupViewerCount(readoutRollup) : null}
      chatValue={recorded?.chatCount}
      emoteValue={recorded ? minuteEmoteTotal(recorded) : null}
      viewerVisible={viewerVisible}
      topEmotes={readoutEmotes}
      backendUrl={backendUrl}
      emoteScope={readoutEmoteScope}
      onClearSelection={onClearSelection}
    />
  )
}

const styles: Record<string, CSSProperties> = {
  overlayLegendEmoteImg: { display: 'block', objectFit: 'contain' },
}

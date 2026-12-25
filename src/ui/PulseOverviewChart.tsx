import { t } from './uiText.ts'
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { formatMomentClock, formatMomentOffset, reactionAnalyticalOffset } from '@streampulse/pulse-core'
import {
  GameSegmentOverlay,
  gameSegmentKey,
  gameSegmentPlotBounds,
  gameSegmentPlotBoundsByOffsets,
  normalizeGameSegments as normalizeChartGameSegments,
  buildChartHitRegions,
  chartHitRegionAtX,
  buildViewerGeometry,
  ViewerNoDotPath,
  viewerScaleBounds,
  type ChartGameSegment,
  type ViewerTimedValue,
} from '@streampulse/pulse-charts'
import type { ExtensionGameSegment, ExtensionPeak, ExtensionRollup } from '../shared/messages.ts'
import { activityAxisBoundsFromZero, overlaySeriesAxisMax } from './chatActivityEmotes.ts'
import type { EmoteOverlaySeries } from './chatActivityEmotes.ts'
import { recapPinHeads } from './recapPins.ts'
import { LiveMetricIcon } from './liveMetricIcons.tsx'
import { CHART_BAR_ALPHA, CHART_INTERACTION, CHART_LINE, CHART_LINE_FILL, CHART_THEME, hexToRgba } from './chartTheme.ts'
import { areaPath, chartLookCss, useChartLook } from './chartLook.ts'
import {
  barDisplayAxisMax,
  chartBarBucketOpacity,
  chartDurationSeconds,
  extendSeriesToTrailingEdge,
  minuteEmoteTotal,
  overviewBarWidth,
  plotXForIndex,
  rampNullableSeriesFromStreamStart,
  rollupsToChartMinuteRollups,
  seriesMax,
  smoothLinePathInBand,
  smoothSeriesValues,
} from './chartRollupUtils.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'
import { useEasedHeadroom, useNewMinuteSlide, useViewEpoch } from './chartHeadroom.ts'
import { useExitPresence } from './useExitPresence.ts'
import { useLineReshape } from './chartLineReshape.ts'
import { eventPathIncludesNode, onOutsidePointerDown, usePulsePortalRoot } from './pulsePortalContext.ts'
import { EXTENSION_CHART_MAX_POINTS, emoteLaneAxisMax, nearestRollupIndex } from './extensionChartPoints.ts'
import { panDeltaSecondsFromPointer } from './chartPanMath.ts'
import { FOLLOW_LIVE_EPSILON_SECONDS, MIN_VIEWPORT_SECONDS, bucketLanePeaks, bucketRollups, viewportBucketRanges, wheelZoom, zoomViewport, panViewport, type ChartViewport } from './chartViewport.ts'
import {
  chartMomentMarkerKey,
  chartMomentMarkerPresentation,
  chartMomentMarkerY,
  chartSpikeLeadEmote,
  MAX_CHART_MOMENT_MARKERS,
  selectVisibleChartMomentPeaks,
} from './chartMomentMarkers.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'

export interface PulseOverviewChartProps {
  rollups: ExtensionRollup[]
  games?: ExtensionGameSegment[]
  durationSeconds?: number
  streamStartedAt?: string
  height?: number
  chartRegionId?: string
  selectedIndex?: number | null
  previewIndex?: number | null
  activityExpanded?: boolean
  activityExpansionProgress?: number
  showViewerStrip?: boolean
  /** Keep the dedicated lane reserved while a known viewer provider is warming up. */
  viewerLaneExpected?: boolean
  /** Paused samples get a slimmer lane so a long empty viewer gap does not dominate the chart. */
  viewerLaneCompact?: boolean
  /** Extension refresh is disabled; distinguish this from backend absence. */
  viewerUpdatesPaused?: boolean
  /** Stream-level peak keeps the viewers axis honest when the visible window is sparse. */
  viewerPeak?: number | null
  /** First and latest real viewer samples; these annotate the honest sampling window. */
  viewerSampleStartOffsetSeconds?: number | null
  viewerSampleEndOffsetSeconds?: number | null
  /** Completed streams can label the last sample as the end of viewer tracking. */
  viewerSampleWindowComplete?: boolean
  onSelectIndex?: (index: number) => void
  /** Select the backend-ranked moment represented by an opt-in marker. */
  onSelectMoment?: (peak: ExtensionPeak) => void
  onClearSelection?: () => void
  /** Clicks inside this node (e.g. Selected moment card below chart) must not clear the pin. */
  clearSelectionBoundaryRef?: RefObject<HTMLElement | null>
  onHoverOffsetChange?: (offsetSeconds: number | null) => void
  emptyMessage?: string
  loading?: boolean
  isLive?: boolean
  emoteSyncTone?: 'ok' | 'warn' | 'muted'
  /** The chat bars' top, in messages a minute, for a scale shown outside the chart (the live legend); null with no chat. */
  onChatScaleChange?: (top: number | null) => void
  overlayLines?: EmoteOverlaySeries[]
  /** Backend-authored top moments; the owning surface controls visibility. */
  peakMarkers?: readonly ExtensionPeak[]
  showPeakMarkers?: boolean
  /**
   * A replay's top moments, best first, by their peaks' offsets. Every marker
   * then shows, as a pin on the chart's top edge: numbered 1–3 for these, a
   * small dot for the rest (recapPins.ts).
   */
  pinOffsets?: readonly number[]
  normalizeOverlaySeries?: boolean
  reducedMotion?: boolean
  focusedSeriesKey?: string | null
  onFocusedSeriesKeyChange?: (key: string | null) => void
  highlightedGameSegmentKey?: string | null
  viewport?: ChartViewport
  coverageStartSeconds?: number
  onViewportChange?: (viewport: ChartViewport) => void
  /** While a wheel zoom eases, the view it is headed for; null once the chart draws it or the zoom stops. The zoom row follows it at once. */
  onWheelZoomTarget?: (target: ChartViewport | null) => void
  onJumpToOffset?: (offsetSeconds: number) => void
  backendUrl?: string
  /** Reset ephemeral chart interaction when the live stream/channel changes. */
  interactionResetKey?: string
  /** Start of the minute the VOD player is on (the readout's minute): a line marks it while in view. */
  playheadOffsetSeconds?: number | null
}

/**
 * Chart actions live beside the plot, so they must not be mistaken for a
 * passive outside click. Keeping this as an explicit marker avoids treating
 * every button in the surrounding Twitch panel as part of the chart.
 */
export function isChartActionPointerTarget(event: Pick<PointerEvent, 'composedPath' | 'target'>): boolean {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : []
  const candidates = path.length > 0 ? path : [event.target]
  return candidates.some(node => (
    typeof Element !== 'undefined'
    && node instanceof Element
    && (node.getAttribute('data-chart-action') === 'true' || Boolean(node.closest?.('[data-chart-action="true"]')))
  ))
}

const DEFAULT_WIDTH = 320
// The last measured width. A remount (panel reopen, a placement change)
// starts there, so the first render is already the right size.
let lastMeasuredWidth: number | null = null
const DEFAULT_HEIGHT = 160
const PAD_LEFT = 4
const PAD_RIGHT = 12
const PAD_TOP = 14
const PAD_BOTTOM = 12
/** The Viewers lane tag, sized for its 11 px label. */
const VIEWER_TAG_WIDTH = 54
const VIEWER_STRIP_SHARE_COLLAPSED = 0.28
const VIEWER_STRIP_SHARE_EXPANDED = 0.22
const ACTIVITY_CHAT_FRACTION = 0.54
const ACTIVITY_EMOTE_TRACE_FRACTION = 0.12
const ACTIVITY_EMOTE_BARS_FRACTION = 0.34
const SIDEBAR_CHAT_FRACTION = 0.5
const SIDEBAR_EMOTE_TRACE_FRACTION = 0.18
const SIDEBAR_EMOTE_BARS_FRACTION = 0.32
const ACTIVITY_CHAT_FRACTION_EXPANDED = 0.62
const ACTIVITY_EMOTE_BARS_FRACTION_EXPANDED = 0.26
const RESTING_TREND_STROKE = 2.5
/** The viewer line under the chat bars: 1.25 px at 88%, readable on the dark well (29 Nov fix board, C2). */
const VIEWER_LINE_STROKE = 2.25
const VIEWER_LINE_OPACITY = 1
/** A wheel tick eases to its zoom over this long (Z1). Reduced motion stays instant. */
const WHEEL_EASE_MS = 180
/** What a wheel zoom moves by transform while it eases: the marks drawn along the time axis. */
const ZOOM_MARKS = '[data-chart-viewer-line],[data-chart-signal-group],path[data-chart-path-state],[data-chart-no-data],[data-chart-selection-band],[data-chart-playhead],[data-game-highlight],[data-viewer-sample-marker] line'

interface WheelEase {
  frame: number
  target: ChartViewport
  /** Where the ease has got to. */
  emitted: ChartViewport
  /** The view the marks are drawn for while a transform eases them; null hands each frame up instead. */
  drawn: ChartViewport | null
}

const sameView = (a: ChartViewport, b: ChartViewport): boolean =>
  Math.abs(a.startSeconds - b.startSeconds) <= 0.5 && Math.abs(a.endSeconds - b.endSeconds) <= 0.5

/** The offsets at a view's plot edges, its first and last drawn points, as the chart lays them out. */
function drawnSpan(source: ExtensionRollup[], view: ChartViewport): ChartViewport | null {
  const points = bucketRollups(source, viewportBucketRanges(source, view, EXTENSION_CHART_MAX_POINTS))
  const first = points[0]?.offsetSeconds
  const last = points[points.length - 1]?.offsetSeconds
  return first != null && last != null && last - first >= 1 ? { startSeconds: first, endSeconds: last } : null
}

/** Lays the marks drawn across `drawn` out as `view` would draw them: x' = a·x + b along the plot. */
function paintZoom(svg: SVGSVGElement, extra: Element | null, painted: Set<Element>, drawn: ChartViewport, view: ChartViewport, plotWidth: number): void {
  const span = view.endSeconds - view.startSeconds
  const a = (drawn.endSeconds - drawn.startSeconds) / span
  const b = PAD_LEFT - a * PAD_LEFT + (drawn.startSeconds - view.startSeconds) * plotWidth / span
  const matrix = `matrix(${a.toFixed(5)} 0 0 1 ${b.toFixed(2)} 0)`
  svg.setAttribute('data-chart-zooming', '')
  for (const node of [...svg.querySelectorAll(ZOOM_MARKS), ...(extra ? [extra] : [])]) {
    node.setAttribute('transform', matrix)
    painted.add(node)
  }
}

function clearZoom(svg: SVGSVGElement | null, painted: Set<Element>): void {
  for (const node of painted) node.removeAttribute('transform')
  painted.clear()
  if (!svg?.hasAttribute('data-chart-zooming')) return
  // Held one more frame, so the redrawn view lands without a glide (theme.ts).
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (painted.size === 0) svg.removeAttribute('data-chart-zooming')
  }))
}
const CHAT_TREND_STROKE = RESTING_TREND_STROKE
const EMOTE_TREND_STROKE = RESTING_TREND_STROKE
const TRACE_LANE_MIN_HEIGHT = 16
const TRACE_LINE_STROKE = 2.5
const TRACE_LINE_OPACITY = 0.95
const FOCUS_DIM_FACTOR = 0.18
const FOCUS_LANE_BOOST = 0.78
const CHART_MOMENT_MARKER_COLORS = {
  chat: '#a78bfa',
  emotes: '#34d399',
  viewers: '#67e8f9',
} as const
const CHART_SELECTION_PIN_WASH = 'rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.18)'
const CHART_SELECTION_PREVIEW_WASH = 'rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.09)'
const CHART_SELECTION_PREVIEW_MIN_WIDTH = 6
const CHART_SELECTION_PIN_MIN_WIDTH = 8
/** A spike's emote and the panel-coloured tile behind it (a 1 px ring). */
const SPIKE_FACE_SIZE = 18
const SPIKE_FACE_TILE = 20
/** An unpicked emote line stays this long to fade out (`.pulse-chart-trace-leave`). */
const TRACE_LEAVE_MS = 150
// Hover chrome fades in/out with one short ease-out; plotted data geometry is
// always immediate (no line morphing, no delayed data animation).
const MARKER_FADE = 'opacity var(--pulse-motion-interactive) var(--pulse-ease-standard)'
const PLOT_DRAG_THRESHOLD_PX = 5
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

type ActivityZone = 'activity-chat' | 'activity-emote-trace' | 'activity-emote'

function seriesFocusOpacity(
  focusedSeriesKey: string | null | undefined,
  seriesKey: string,
  base: number,
): number {
  if (!focusedSeriesKey) return base
  if (seriesKey === focusedSeriesKey) return Math.min(1, base * 1.05)
  const emoteFamily = seriesKey === 'emotes' || seriesKey.includes(':')
  if (focusedSeriesKey === 'emotes' && emoteFamily) return base
  return base * FOCUS_DIM_FACTOR
}

function rebalanceFractionsForFocus(
  focusedSeriesKey: string | null | undefined,
  activityExpansionProgress: number,
  chatFraction: number,
  traceFraction: number,
  emoteFraction: number,
): { chat: number; trace: number; emote: number } {
  if (!focusedSeriesKey || activityExpansionProgress <= 0) {
    return { chat: chatFraction, trace: traceFraction, emote: emoteFraction }
  }
  const rest = 1 - FOCUS_LANE_BOOST
  const halfRest = rest / 2
  let focused: { chat: number; trace: number; emote: number } | null = null
  switch (focusedSeriesKey) {
    case 'chat':
      focused = { chat: FOCUS_LANE_BOOST, trace: halfRest, emote: halfRest }
      break
    case 'emotes':
      focused = { chat: halfRest, trace: halfRest, emote: FOCUS_LANE_BOOST }
      break
    default:
      if (focusedSeriesKey.includes(':')) {
        focused = { chat: halfRest, trace: FOCUS_LANE_BOOST, emote: halfRest }
        break
      }
      return { chat: chatFraction, trace: traceFraction, emote: emoteFraction }
  }
  return {
    chat: chatFraction + (focused.chat - chatFraction) * activityExpansionProgress,
    trace: traceFraction + (focused.trace - traceFraction) * activityExpansionProgress,
    emote: emoteFraction + (focused.emote - emoteFraction) * activityExpansionProgress,
  }
}

function interpolateNumber(from: number, to: number, progress: number): number {
  return from + (to - from) * progress
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function chartMomentSignal(peak: ExtensionPeak): keyof typeof CHART_MOMENT_MARKER_COLORS {
  const dominant = `${peak.dominantSignal ?? ''} ${(peak.reasons ?? []).join(' ')}`.toLowerCase()
  if (dominant.includes('viewer')) return 'viewers'
  if (dominant.includes('emote')) return 'emotes'
  return 'chat'
}

function interpolatePlotXForOffset(
  offsetSeconds: number,
  rollups: readonly ExtensionRollup[],
  plotWidth: number,
): number {
  if (rollups.length === 0) return PAD_LEFT
  if (rollups.length === 1) return plotXForIndex(0, 1, PAD_LEFT, plotWidth)
  let rightIndex = rollups.findIndex(rollup => rollup.offsetSeconds >= offsetSeconds)
  if (rightIndex < 0) rightIndex = rollups.length - 1
  const leftIndex = Math.max(0, rightIndex - (rollups[rightIndex]?.offsetSeconds === offsetSeconds ? 0 : 1))
  if (leftIndex === rightIndex) return plotXForIndex(rightIndex, rollups.length, PAD_LEFT, plotWidth)
  const left = rollups[leftIndex]!
  const right = rollups[rightIndex]!
  const span = right.offsetSeconds - left.offsetSeconds
  const fraction = span > 0 ? clampNumber((offsetSeconds - left.offsetSeconds) / span, 0, 1) : 0
  const leftX = plotXForIndex(leftIndex, rollups.length, PAD_LEFT, plotWidth)
  const rightX = plotXForIndex(rightIndex, rollups.length, PAD_LEFT, plotWidth)
  return leftX + (rightX - leftX) * fraction
}

function plotBandForActivityZone(
  activityTop: number,
  activityBottom: number,
  activityHeight: number,
  zone: ActivityZone,
  chatFraction: number,
  traceFraction: number,
  emoteFraction: number,
) {
  const chatSplit = activityTop + activityHeight * chatFraction
  const traceSplit = chatSplit + activityHeight * traceFraction
  switch (zone) {
    case 'activity-chat':
      return {
        bandTop: activityTop,
        bandBottom: chatSplit,
        bandHeight: activityHeight * chatFraction,
      }
    case 'activity-emote-trace':
      return {
        bandTop: chatSplit,
        bandBottom: traceSplit,
        bandHeight: activityHeight * traceFraction,
      }
    case 'activity-emote':
      return {
        bandTop: traceSplit,
        bandBottom: activityBottom,
        bandHeight: activityHeight * emoteFraction,
      }
    default:
      return { bandTop: activityTop, bandBottom: activityBottom, bandHeight: activityHeight }
  }
}

function axisTicks(count: number): number[] {
  if (count <= 1) return [0]
  if (count <= 3) return [0, count - 1]
  const mid = Math.floor((count - 1) / 2)
  return [0, mid, count - 1]
}

function selectionColumnRect(
  index: number | null,
  n: number,
  plotWidth: number,
  top: number,
  bottom: number,
  fill: string,
  minWidth: number,
): { x: number; y: number; width: number; height: number; fill: string } | null {
  if (index == null || n <= 0) return null
  const width = Math.min(plotWidth, Math.max(minWidth, overviewBarWidth(plotWidth, n)))
  const center = plotXForIndex(index, n, PAD_LEFT, plotWidth)
  const x = clampNumber(center - width / 2, PAD_LEFT, PAD_LEFT + plotWidth - width)
  return { x, y: top, width, height: Math.max(1, bottom - top), fill }
}

/** A viewer value is observed only when the rollup actually carries it. */
function viewerObservedValue(point: ExtensionRollup): number | null {
  if (point.missing) return null
  const value = point.viewerCount
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  return (point.viewerSamples ?? 0) > 0 ? 0 : null
}

type SignalBar = {
  key: string
  x: number
  y: number
  width: number
  height: number
  hasValue: boolean
}

const SIGNAL_BAR_REST_ALPHA = { emotes: 0.18, chat: 0.08 } as const

type SignalBarHighlight = 'locked' | 'hovered' | 'idle'

/** A bar's opacity for its state. Every resting bar of a lane shares one look. */
function signalBarOpacity(
  state: SignalBarHighlight,
  hasValue: boolean,
  seriesKey: 'chat' | 'emotes',
  focusedSeriesKey: string | null,
): number {
  const base = state === 'locked'
    ? 0.98
    : state === 'hovered'
      ? (hasValue ? 0.84 : 0.5)
      : !hasValue
        ? CHART_BAR_ALPHA.empty
        // Bars show only while some bucket is active (pointer, preview or pin),
        // so a resting bar always takes the dimmed step of a bucket that is not
        // the active one.
        : chartBarBucketOpacity({ index: 0, activeIndex: 1, baseOpacity: SIGNAL_BAR_REST_ALPHA[seriesKey] })
  return seriesFocusOpacity(focusedSeriesKey, seriesKey, base)
}

/**
 * The hover bar draws over its resting bar, which stays in the lane's shape,
 * so it takes the opacity that makes the two read as one hovered bar.
 */
function signalHoverBarOpacity(hasValue: boolean, seriesKey: 'chat' | 'emotes', focusedSeriesKey: string | null): number {
  const hovered = signalBarOpacity('hovered', hasValue, seriesKey, focusedSeriesKey)
  const resting = signalBarOpacity('idle', hasValue, seriesKey, focusedSeriesKey)
  const layer = resting >= 1 ? 0 : (hovered - resting) / (1 - resting)
  return Math.round(Math.min(1, Math.max(0, layer)) * 10_000) / 10_000
}

const barCoord = (value: number): number => Math.round(value * 100) / 100

function signalBarSubpath(bar: SignalBar): string {
  return `M${barCoord(bar.x)} ${barCoord(bar.y)}h${barCoord(bar.width)}v${barCoord(bar.height)}h${barCoord(-bar.width)}z`
}

/**
 * Writes an attribute only when it changes, so a pointer move that stays in
 * its bucket touches nothing and a new bucket touches only what moved.
 */
function setChartAttr(node: Element | null | undefined, name: string, value: string | number | null | undefined): void {
  if (!node) return
  if (value == null) {
    if (node.hasAttribute(name)) node.removeAttribute(name)
    return
  }
  const next = String(value)
  if (node.getAttribute(name) !== next) node.setAttribute(name, next)
}

/**
 * One activity lane: its resting bars as two shapes (with a value, empty), the
 * pinned bar on its own, and one hover bar that the pointer layer moves over
 * the resting bar it lights. Hover never rewrites the shapes.
 */
const SignalBarLane = memo(function SignalBarLane({
  bars,
  seriesKey,
  color,
  pinIndex,
  activeIndex,
  focusedSeriesKey,
  hoverBarRef,
}: {
  bars: SignalBar[]
  seriesKey: 'chat' | 'emotes'
  color: string
  pinIndex: number | null
  activeIndex: number | null
  focusedSeriesKey: string | null
  hoverBarRef: RefObject<SVGRectElement>
}) {
  const shapes = useMemo(() => {
    let value = ''
    let empty = ''
    bars.forEach((bar, index) => {
      if (index === pinIndex) return
      if (bar.hasValue) value += signalBarSubpath(bar)
      else empty += signalBarSubpath(bar)
    })
    return { value, empty }
  }, [bars, pinIndex])
  const pinBar = pinIndex != null ? bars[pinIndex] : undefined
  // React places the hover bar for a committed preview; the pointer layer
  // moves it for the pointer's bucket.
  const hoverIndex = activeIndex != null && activeIndex !== pinIndex && bars[activeIndex] ? activeIndex : null
  const hoverBar = hoverIndex != null ? bars[hoverIndex] : undefined
  return (
    <>
      {shapes.value ? (
        <path
          d={shapes.value}
          data-chart-signal-bar={seriesKey}
          data-chart-bar-set="value"
          fill={color}
          opacity={signalBarOpacity('idle', true, seriesKey, focusedSeriesKey)}
          pointerEvents="none"
        />
      ) : null}
      {shapes.empty ? (
        <path
          d={shapes.empty}
          data-chart-signal-bar={seriesKey}
          data-chart-bar-set="empty"
          fill={color}
          opacity={signalBarOpacity('idle', false, seriesKey, focusedSeriesKey)}
          pointerEvents="none"
        />
      ) : null}
      {pinBar ? (
        <rect
          x={pinBar.x}
          y={pinBar.y}
          width={pinBar.width}
          height={pinBar.height}
          data-chart-signal-bar={seriesKey}
          data-chart-bucket-index={pinIndex ?? undefined}
          data-chart-bar-highlight="locked"
          fill={color}
          opacity={signalBarOpacity('locked', pinBar.hasValue, seriesKey, focusedSeriesKey)}
          pointerEvents="none"
        />
      ) : null}
      <rect
        ref={hoverBarRef}
        x={hoverBar?.x ?? 0}
        y={hoverBar?.y ?? 0}
        width={hoverBar?.width ?? 0}
        height={hoverBar?.height ?? 0}
        display={hoverBar ? undefined : 'none'}
        data-chart-signal-bar={seriesKey}
        data-chart-bar-hover="true"
        data-chart-bucket-index={hoverIndex ?? undefined}
        data-chart-bar-highlight="hovered"
        fill={color}
        opacity={hoverBar ? signalHoverBarOpacity(hoverBar.hasValue, seriesKey, focusedSeriesKey) : 0}
        pointerEvents="none"
      />
    </>
  )
})

function PulseOverviewChartImpl({
  rollups: sourceRollups,
  games = [],
  durationSeconds = 0,
  streamStartedAt,
  height = DEFAULT_HEIGHT,
  chartRegionId,
  selectedIndex = null,
  previewIndex = null,
  activityExpanded = false,
  activityExpansionProgress,
  showViewerStrip: showViewerStripProp = true,
  viewerLaneExpected = false,
  viewerLaneCompact = false,
  viewerUpdatesPaused = false,
  viewerPeak = null,
  viewerSampleStartOffsetSeconds = null,
  viewerSampleEndOffsetSeconds = null,
  viewerSampleWindowComplete = false,
  onSelectIndex,
  onSelectMoment,
  onClearSelection,
  clearSelectionBoundaryRef,
  onHoverOffsetChange,
  emptyMessage,
  loading = false,
  overlayLines = [],
  peakMarkers = [],
  showPeakMarkers = false,
  pinOffsets,
  normalizeOverlaySeries = false,
  reducedMotion = false,
  isLive = false,
  focusedSeriesKey = null,
  highlightedGameSegmentKey = null,
  viewport: externalViewport,
  coverageStartSeconds = 0,
  onViewportChange,
  onWheelZoomTarget,
  interactionResetKey,
  playheadOffsetSeconds,
  backendUrl = '',
  onChatScaleChange,
}: PulseOverviewChartProps) {
  const chartId = useId().replace(/:/g, '')
  const containerRef = useRef<HTMLDivElement | null>(null)
  const portalRoot = usePulsePortalRoot()
  const internalViewport: ChartViewport = externalViewport ?? { startSeconds: 0, endSeconds: Math.max(0, durationSeconds) }
  // Without an external viewport the chart owns sampling: cap the raw timeline so
  // full-range rendering stays bounded while zoom (external viewport) can recover
  // detail from the raw source. Past 120 minutes each drawn point is the most
  // active minute of a bucket; visibleRanges holds each bucket's source span.
  const visibleRanges = useMemo(
    () => viewportBucketRanges(sourceRollups, externalViewport ? internalViewport : null, EXTENSION_CHART_MAX_POINTS),
    [sourceRollups, externalViewport, internalViewport.startSeconds, internalViewport.endSeconds],
  )
  const visibleRollups = useMemo(() => bucketRollups(sourceRollups, visibleRanges), [sourceRollups, visibleRanges])
  const rollups = visibleRollups
  // Selection/preview props arrive as indexes into the FULL source rollup list,
  // while everything below renders against the viewport-filtered list.
  // Map between the two domains by offsetSeconds so pins stay accurate when zoomed.
  const fullIndexByOffset = useMemo(() => {
    const map = new Map<number, number>()
    sourceRollups.forEach((r, i) => {
      if (!map.has(r.offsetSeconds)) map.set(r.offsetSeconds, i)
    })
    return map
  }, [sourceRollups])
  const fullIndexFromVisible = useCallback(
    (vi: number | null): number | null => {
      if (vi == null || vi < 0 || vi >= visibleRollups.length) return null
      return fullIndexByOffset.get(visibleRollups[vi].offsetSeconds) ?? null
    },
    [visibleRollups, fullIndexByOffset],
  )
  const [width, setWidth] = useState(() => lastMeasuredWidth ?? DEFAULT_WIDTH)
  // Until the first measure, the series are not drawn: drawing them at a
  // guessed width and again at the real one doubled the panel's open cost.
  const [widthKnown, setWidthKnown] = useState(
    () => lastMeasuredWidth != null || typeof ResizeObserver === 'undefined',
  )
  const viewerEndLabelRef = useRef<SVGTextElement | null>(null)
  const viewerLabelPlacementRef = useRef<(() => void) | null>(null)
  const [activeMomentMarkerKey, setActiveMomentMarkerKey] = useState<string | null>(null)
  // Pointer previews are committed to lightweight SVG chrome imperatively
  // (Aug-16 hover shell): keeping them out of React prevents every hovered
  // bucket from reconciling the complete chart subtree.
  const hoverIndexRef = useRef<number | null>(null)
  const chartHoverActiveRef = useRef(false)
  const [chartHoverActive, setChartHoverActive] = useState(false)
  // Bar indexes the pointer layer has repainted away from React's values.
  const emoteHoverBarRef = useRef<SVGRectElement | null>(null)
  const chatHoverBarRef = useRef<SVGRectElement | null>(null)
  const previewColumnRef = useRef<SVGRectElement | null>(null)
  const interactionLayerRef = useRef<SVGGElement | null>(null)
  // Settings → Chart: a stylesheet for the look, and two layers drawn here.
  const look = useChartLook()
  const lookCss = useMemo(() => chartLookCss(look), [look])
  const dimRef = useRef<SVGRectElement | null>(null)
  const emoteBarsGroupRef = useRef<SVGGElement | null>(null)
  // E1: each lane's resting and minute lines (and their areas) reshape into each other.
  const emoteRestLineRef = useRef<SVGPathElement | null>(null)
  const emoteDetailLineRef = useRef<SVGPathElement | null>(null)
  const emoteRestAreaRef = useRef<SVGPathElement | null>(null)
  const emoteDetailAreaRef = useRef<SVGPathElement | null>(null)
  const chatRestLineRef = useRef<SVGPathElement | null>(null)
  const chatDetailLineRef = useRef<SVGPathElement | null>(null)
  const chatRestAreaRef = useRef<SVGPathElement | null>(null)
  const chatDetailAreaRef = useRef<SVGPathElement | null>(null)
  const chatBarsGroupRef = useRef<SVGGElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const pendingHoverTargetRef = useRef<{ clientX: number; clientY: number } | null>(null)
  const hoverFrameRef = useRef<number | null>(null)
  const captureBoundsRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null)
  const scrubberRef = useRef<SVGRectElement | null>(null)
  const plotDragRef = useRef<{
    pointerId: number
    startClientX: number
    movedPx: number
    active: boolean
    startViewport: ChartViewport
  } | null>(null)
  const pendingPlotViewportRef = useRef<ChartViewport | null>(null)
  const plotFrameRef = useRef<number | null>(null)
  const suppressNextClickRef = useRef(false)
  const [plotDragging, setPlotDragging] = useState(false)
  const hoverOffsetChangeRef = useRef(onHoverOffsetChange)
  hoverOffsetChangeRef.current = onHoverOffsetChange
  // Latest viewport state for the native non-passive wheel listener below.
  // React registers root wheel listeners as passive, so onWheel preventDefault()
  // is ignored and zoom gestures would scroll the host Twitch page.
  const wheelState = {
    onViewportChange,
    onWheelZoomTarget,
    internalViewport,
    durationSeconds,
    width,
    coverageStartSeconds,
    reducedMotion,
    external: externalViewport != null,
    source: sourceRollups,
    /** Where the drawn marks sit now: the first and last drawn points' offsets. */
    layout: visibleRollups.length > 1 && visibleRollups[visibleRollups.length - 1]!.offsetSeconds - visibleRollups[0]!.offsetSeconds >= 1
      ? { startSeconds: visibleRollups[0]!.offsetSeconds, endSeconds: visibleRollups[visibleRollups.length - 1]!.offsetSeconds }
      : null,
  }
  const wheelStateRef = useRef(wheelState)
  wheelStateRef.current = wheelState
  // The wheel zoom in flight. It eases the drawn marks by transform and hands the
  // view up once, when it lands, so the chart redraws once per zoom, not per frame.
  const wheelEaseRef = useRef<WheelEase | null>(null)
  const zoomMarksRef = useRef(new Set<Element>())
  // These read refs only, so the wheel listener can hold an older copy.
  const paintWheelEase = (view: ChartViewport): void => {
    const svg = svgRef.current
    const state = wheelStateRef.current
    const to = drawnSpan(state.source, view)
    if (svg && state.layout && to) {
      paintZoom(svg, previewColumnRef.current, zoomMarksRef.current, state.layout, to, Math.max(1, state.width - PAD_LEFT - PAD_RIGHT))
    }
  }
  const landWheelEase = (ease: WheelEase): void => {
    if (ease.drawn) paintWheelEase(ease.target)
    if (ease.drawn && sameView(ease.drawn, ease.target)) {
      clearZoom(svgRef.current, zoomMarksRef.current)
      wheelStateRef.current.onWheelZoomTarget?.(null)
      return
    }
    wheelStateRef.current.onViewportChange?.(ease.target)
    // The redraw clears the transform (below); this covers a view the host does not take.
    if (ease.drawn) setTimeout(() => {
      if (wheelEaseRef.current) return
      clearZoom(svgRef.current, zoomMarksRef.current)
      wheelStateRef.current.onWheelZoomTarget?.(null)
    }, 300)
  }
  /** A press mid-zoom lands it first, so a drag starts from where the zoom was headed. */
  const finishWheelEase = (): ChartViewport | null => {
    const ease = wheelEaseRef.current
    if (!ease) return null
    cancelAnimationFrame(ease.frame)
    wheelEaseRef.current = null
    landWheelEase(ease)
    return ease.target
  }

  useIsomorphicLayoutEffect(() => {
    const node = containerRef.current
    if (!node || typeof node.addEventListener !== 'function') return
    const handleWheel = (event: WheelEvent) => {
      const state = wheelStateRef.current
      if (!state.onViewportChange || state.durationSeconds <= 0 || event.ctrlKey) return
      // Cancel and contain BEFORE any zoom math — including at zoom limits — so
      // the gesture never chains into the page scrollport.
      event.preventDefault()
      event.stopPropagation()
      const rect = node.getBoundingClientRect()
      const plotWidth = Math.max(1, state.width - PAD_LEFT - PAD_RIGHT)
      const fraction = clampNumber(
        (event.clientX - rect.left - PAD_LEFT) / plotWidth,
        0,
        1,
      )
      // Mid-ease, the next tick builds on where the zoom is headed, so ticks merge and a fast
      // scroll lands where instant ticks would.
      const easing = wheelEaseRef.current
      const base = easing ? easing.target : state.internalViewport
      const anchorSeconds =
        base.startSeconds +
        fraction * (base.endSeconds - base.startSeconds)
      const target = wheelZoom({
        viewport: base,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        anchorSeconds,
        durationSeconds: state.durationSeconds,
        coverageStartSeconds: state.coverageStartSeconds,
      })
      if (easing) cancelAnimationFrame(easing.frame)
      if (state.reducedMotion || prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
        wheelEaseRef.current = null
        clearZoom(svgRef.current, zoomMarksRef.current)
        if (easing?.drawn) state.onWheelZoomTarget?.(null)
        state.onViewportChange(target)
        return
      }
      const from = easing ? easing.emitted : state.internalViewport
      // Moment markers are drawn faces a transform would stretch: with them shown, each frame redraws.
      const transform = state.external && state.layout != null && !svgRef.current?.querySelector('[data-chart-moment-markers]')
      let drawn = transform ? easing?.drawn ?? state.internalViewport : null
      // Zooming out: draw both ends once, then ease inside them.
      const widen = drawn != null && (target.startSeconds < drawn.startSeconds || target.endSeconds > drawn.endSeconds)
      if (!drawn) clearZoom(svgRef.current, zoomMarksRef.current)
      else if (widen) {
        drawn = { startSeconds: Math.min(from.startSeconds, target.startSeconds), endSeconds: Math.max(from.endSeconds, target.endSeconds) }
      }
      const startedAt = performance.now()
      const ease: WheelEase = { frame: 0, target, emitted: from, drawn }
      const step = (now: number) => {
        if (wheelEaseRef.current !== ease) return
        const progress = clampNumber((now - startedAt) / WHEEL_EASE_MS, 0, 1)
        const eased = 1 - Math.pow(1 - progress, 3)
        const next = progress >= 1 ? target : {
          startSeconds: from.startSeconds + (target.startSeconds - from.startSeconds) * eased,
          endSeconds: from.endSeconds + (target.endSeconds - from.endSeconds) * eased,
        }
        ease.emitted = next
        if (progress >= 1) {
          wheelEaseRef.current = null
          landWheelEase(ease)
          return
        }
        ease.frame = requestAnimationFrame(step)
        if (ease.drawn) paintWheelEase(next)
        else wheelStateRef.current.onViewportChange?.(next)
      }
      wheelEaseRef.current = ease
      // The zoom row shows where the wheel is headed now, while the drawn marks ease there.
      if (drawn) state.onWheelZoomTarget?.(target)
      if (widen && drawn) state.onViewportChange(drawn)
      ease.frame = requestAnimationFrame(step)
    }
    node.addEventListener('wheel', handleWheel, { passive: false })
    return () => node.removeEventListener('wheel', handleWheel)
    // The loading/empty branches and the plotted branch render different
    // container nodes. Rebind after the chart node replaces the placeholder;
    // otherwise the first live-data render loses the non-passive wheel guard.
  }, [loading, widthKnown, visibleRollups.length])

  useIsomorphicLayoutEffect(() => {
    const ease = wheelEaseRef.current
    if (ease?.drawn && sameView(internalViewport, ease.drawn)) {
      // The wider draw landed: lay its marks where the ease has got to, before paint.
      paintWheelEase(ease.emitted)
      return
    }
    if (ease && !sameView(internalViewport, ease.drawn ?? ease.emitted)) {
      cancelAnimationFrame(ease.frame)
      wheelEaseRef.current = null
    }
    if (!wheelEaseRef.current) clearZoom(svgRef.current, zoomMarksRef.current)
    // The view is drawn (or the ease was dropped): the zoom row reads the drawn view again, in this same commit.
    if (!wheelEaseRef.current?.drawn) wheelStateRef.current.onWheelZoomTarget?.(null)
    // paintWheelEase reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [internalViewport.startSeconds, internalViewport.endSeconds])

  useEffect(() => () => {
    const ease = wheelEaseRef.current
    if (ease) cancelAnimationFrame(ease.frame)
    wheelEaseRef.current = null
    if (ease?.drawn) wheelStateRef.current.onWheelZoomTarget?.(null)
  }, [])

  useIsomorphicLayoutEffect(() => {
    const node = containerRef.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const minPlotWidth = PAD_LEFT + PAD_RIGHT + 40
    let lastRounded = -1
    const applyWidth = (raw: number) => {
      const next = Math.round(raw)
      viewerLabelPlacementRef.current?.()
      if (next === lastRounded) return
      lastRounded = next
      captureBoundsRef.current = null
      // Tiny pre-layout widths (e.g. 1px) make plotWidth = width-pads = -15 and SVG rects throw.
      const usable = next >= minPlotWidth ? next : DEFAULT_WIDTH
      if (next >= minPlotWidth) lastMeasuredWidth = next
      setWidth(usable)
      setWidthKnown(true)
    }
    const observer = new ResizeObserver(entries => {
      const next = entries[0]?.contentRect.width
      if (next && next > 0) applyWidth(next)
    })
    observer.observe(node)
    applyWidth(node.getBoundingClientRect().width)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    chartHoverActiveRef.current = false
    setChartHoverActive(false)
    return () => {
      if (hoverFrameRef.current != null) {
        cancelAnimationFrame(hoverFrameRef.current)
        hoverFrameRef.current = null
      }
      pendingHoverTargetRef.current = null
      captureBoundsRef.current = null
      finishPlotInteraction()
      suppressNextClickRef.current = false
      if (hoverIndexRef.current != null) {
        hoverIndexRef.current = null
        paintInspection(null)
        hoverOffsetChangeRef.current?.(null)
      }
    }
    // The reset key is the only dependency by design. A parent callback may be
    // recreated during polling, but that must not clear an active hover.
  }, [interactionResetKey])

  useEffect(() => onOutsidePointerDown(
    portalRoot,
    event => {
      const boundary = clearSelectionBoundaryRef?.current ?? containerRef.current
      // Portaled dropdown menus and chart-owned controls may sit outside the
      // boundary in the composed tree. They preserve the committed selection.
      return !boundary || eventPathIncludesNode(event, boundary) || isChartActionPointerTarget(event)
    },
    event => {
      if (event.defaultPrevented) return
      clearHoverPreview()
      onClearSelection?.()
    },
  ), [clearSelectionBoundaryRef, onClearSelection, onHoverOffsetChange, portalRoot])

  useEffect(() => {
    const cancel = () => {
      finishPlotInteraction()
      handlePointerLeave()
    }
    document.addEventListener('streampulse:deactivate-interactions', cancel)
    return () => document.removeEventListener('streampulse:deactivate-interactions', cancel)
    // The interaction reset key is the lifecycle boundary; hover callbacks are
    // intentionally not dependencies because this listener only cancels refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactionResetKey])

  const timelineDuration = useMemo(
    () => chartDurationSeconds(rollups, durationSeconds),
    [rollups, durationSeconds],
  )

  const chartGames = useMemo((): ChartGameSegment[] => {
    const normalized = normalizeChartGameSegments(
      (games ?? []).map((game, index) => ({
        id: index,
        gameName: game.gameName,
        offsetSeconds: game.offsetSeconds,
        durationSeconds: game.durationSeconds,
      })),
      timelineDuration,
    )
    return normalized
  }, [games, timelineDuration])

  const chartMinuteRollups = useMemo(
    () => rollupsToChartMinuteRollups(rollups, streamStartedAt),
    [rollups, streamStartedAt],
  )

  const viewers = useMemo(
    () => rollups.map(viewerObservedValue),
    [rollups],
  )
  // The parent may reserve this lane when viewer capability is known even
  // before the first sample. Missing values stay blank/unavailable; an
  // explicit zero remains a real sample.
  const showViewerStrip = showViewerStripProp && (
    viewers.some(value => value != null)
    || viewerLaneExpected
    || viewerPeak != null
  )
  // Each lane draws its own busiest minute per bucket; `rollups` keeps the
  // bucket's real minute for the readout, pins, markers and viewer line.
  const chat = useMemo(
    () => bucketLanePeaks(sourceRollups, visibleRanges, point => point.chatCount ?? 0),
    [sourceRollups, visibleRanges],
  )
  const emotes = useMemo(
    () => bucketLanePeaks(sourceRollups, visibleRanges, minuteEmoteTotal),
    [sourceRollups, visibleRanges],
  )
  const emoteMax = useMemo(() => seriesMax(emotes), [emotes])
  // One flood must not flatten the emote lane: scale at p95 and clip above it.
  const emoteClipMax = useMemo(() => emoteLaneAxisMax(emotes), [emotes])

  // The stream-start ramp and the carry to Now see the bucket flags so they
  // never draw over missing buckets; those stay blank under the no-data band.
  const chatDetailValues = useMemo(
    () =>
      rampNullableSeriesFromStreamStart(
        extendSeriesToTrailingEdge(chat, rollups),
        rollups,
      ),
    [chat, rollups],
  )
  const emoteDetailValues = useMemo(
    () =>
      rampNullableSeriesFromStreamStart(
        extendSeriesToTrailingEdge(emotes.map(value => value && Math.min(value, emoteClipMax)), rollups),
        rollups,
      ),
    [emotes, emoteClipMax, rollups],
  )
  // At rest the lines are the real minutes too, so a spike stays a spike and
  // nothing reshapes under the pointer.
  const chatTrendValues = chatDetailValues
  const emoteTrendValues = emoteDetailValues

  const chatMax = useMemo(() => seriesMax(chat), [chat])
  const chatBarMax = useMemo(() => barDisplayAxisMax(chat), [chat])
  const emoteBarMax = useMemo(() => Math.min(barDisplayAxisMax(emotes), emoteClipMax), [emotes, emoteClipMax])
  // N1: live, each lane's top keeps about 10% headroom, changes rarely and
  // eases when it does (chartHeadroom.ts); a view the viewer moves jumps.
  const liveEdge = durationSeconds - internalViewport.endSeconds <= FOLLOW_LIVE_EPSILON_SECONDS
  // Within a minute of the end: at rest, All trails the minute still filling.
  const atLiveEnd = isLive && durationSeconds - internalViewport.endSeconds < 60
  const viewEpoch = useViewEpoch(internalViewport.startSeconds, internalViewport.endSeconds, liveEdge)
  const headroom = useEasedHeadroom([Math.max(chatMax, 1), chatBarMax, emoteClipMax, emoteBarMax], isLive, viewEpoch)
  const [chatTrendAxisMax, chatBarAxisMax, emoteAxisMax, emoteBarAxisMax] = headroom.shown as [number, number, number, number]
  // The legend names where the scale settles, not each step of the ease.
  const chatScaleTop = headroom.target[1]!
  useEffect(() => {
    onChatScaleChange?.(chatMax > 0 ? Math.round(chatScaleTop) : null)
  }, [onChatScaleChange, chatMax, chatScaleTop])
  const viewerAxis = useMemo(
    () => viewerScaleBounds(viewers, viewerPeak ?? 0, true),
    [viewers, viewerPeak],
  )
  const viewerAxisMin = viewerAxis.min
  const viewerAxisMax = viewerAxis.max

  const expansionProgress = Math.min(1, Math.max(0, activityExpansionProgress ?? (activityExpanded ? 1 : 0)))
  const normalizationProgress = activityExpansionProgress == null
    ? normalizeOverlaySeries ? 1 : 0
    : normalizeOverlaySeries ? expansionProgress : 0

  let viewerStripShare = showViewerStrip
    ? interpolateNumber(
      viewerLaneCompact ? 0.17 : VIEWER_STRIP_SHARE_COLLAPSED,
      focusedSeriesKey === 'viewers'
        ? (viewerLaneCompact ? 0.30 : 0.42)
        : (viewerLaneCompact ? 0.16 : VIEWER_STRIP_SHARE_EXPANDED),
      expansionProgress,
    )
    : 0

  const hasOverlayTraces = overlayLines.some(series => series.dashed)

  let chatFraction = !showViewerStrip
    ? SIDEBAR_CHAT_FRACTION
    : interpolateNumber(ACTIVITY_CHAT_FRACTION, ACTIVITY_CHAT_FRACTION_EXPANDED, expansionProgress)
  let traceFraction = !showViewerStrip
    ? SIDEBAR_EMOTE_TRACE_FRACTION
    : ACTIVITY_EMOTE_TRACE_FRACTION
  let emoteFraction = !showViewerStrip
    ? SIDEBAR_EMOTE_BARS_FRACTION
    : interpolateNumber(ACTIVITY_EMOTE_BARS_FRACTION, ACTIVITY_EMOTE_BARS_FRACTION_EXPANDED, expansionProgress)

  if (showViewerStrip && hasOverlayTraces) {
    chatFraction = interpolateNumber(0.50, 0.44, expansionProgress)
    traceFraction = interpolateNumber(0.16, 0.26, expansionProgress)
    emoteFraction = interpolateNumber(0.34, 0.30, expansionProgress)
  }

  const rebalanced = rebalanceFractionsForFocus(
    focusedSeriesKey,
    expansionProgress,
    chatFraction,
    traceFraction,
    emoteFraction,
  )
  chatFraction = rebalanced.chat
  traceFraction = rebalanced.trace
  emoteFraction = rebalanced.emote

  const plotWidth = Math.max(1, width - PAD_LEFT - PAD_RIGHT)
  // Games are vertical dashed dividers only — do not reserve a top game band.
  const plotTop = PAD_TOP + 4
  const plotBottom = height - PAD_BOTTOM
  const plotHeight = Math.max(48, plotBottom - plotTop)
  const viewerBandTop = plotTop
  const viewerBaseBandHeight = plotHeight * viewerStripShare
  const viewerBandBottom = plotTop + (showViewerStrip ? viewerBaseBandHeight : 0)
  // A lane too short to stack the Viewers tag over a marker label puts the label beside the tag.
  const viewerLabelMinX = viewerBaseBandHeight < 38 ? PAD_LEFT + 4 + VIEWER_TAG_WIDTH + 6 : PAD_LEFT + 4
  const activityTop = viewerBandBottom + (showViewerStrip ? 4 : 0)
  const activityBottom = plotBottom
  const chartOffsets = useMemo(
    () => rollups.map(point => point.offsetSeconds),
    [rollups],
  )
  const gameBandTop = PAD_TOP + 1
  const gameDividerExtent = Math.max(48, plotBottom - gameBandTop)

  const highlightedGamePlotBounds = useMemo(() => {
    if (!highlightedGameSegmentKey || chartGames.length === 0) return null
    const segment = chartGames.find(game => gameSegmentKey(game) === highlightedGameSegmentKey)
    if (!segment) return null
    if (chartOffsets.length > 0) {
      return gameSegmentPlotBoundsByOffsets(segment, chartOffsets, PAD_LEFT, plotWidth)
    }
    return gameSegmentPlotBounds(
      segment,
      chartMinuteRollups,
      streamStartedAt,
      PAD_LEFT,
      plotWidth,
    )
  }, [
    highlightedGameSegmentKey,
    chartGames,
    chartOffsets,
    chartMinuteRollups,
    streamStartedAt,
    plotWidth,
  ])

  const activityHeight = Math.max(24, activityBottom - activityTop)
  const crosshairTop = plotTop
  const crosshairBottom = plotBottom

  const chatLane = plotBandForActivityZone(
    activityTop,
    activityBottom,
    activityHeight,
    'activity-chat',
    chatFraction,
    traceFraction,
    emoteFraction,
  )
  const traceLane = plotBandForActivityZone(
    activityTop,
    activityBottom,
    activityHeight,
    'activity-emote-trace',
    chatFraction,
    traceFraction,
    emoteFraction,
  )
  const emoteLane = plotBandForActivityZone(
    activityTop,
    activityBottom,
    activityHeight,
    'activity-emote',
    chatFraction,
    traceFraction,
    emoteFraction,
  )

  const chatLaneTop = chatLane.bandTop
  const chatLaneBottom = chatLane.bandBottom
  const chatLaneHeight = Math.max(8, chatLane.bandHeight)
  const traceLaneTop = traceLane.bandTop
  const traceLaneBottom = traceLane.bandBottom
  const traceLaneHeight = Math.max(TRACE_LANE_MIN_HEIGHT, traceLane.bandHeight)
  const emoteLaneTop = emoteLane.bandTop
  const emoteLaneBottom = emoteLane.bandBottom
  const emoteLaneHeight = Math.max(8, emoteLane.bandHeight)

  // Leading-edge policy: the unsampled prefix stays NULL. Do not ramp or
  // backfill it. Both invent viewer history that Helix never observed, and the
  // ramp additionally overwrites authoritative sampled zeroes that precede the
  // first positive value ([0, 0, 100] would render as [0, 50, 100]). The hover
  // readout ("Viewer tracking began at …") is what explains the gap; a lone
  // first sample renders with the existing horizontal stroke.
  const viewerTimedValues = useMemo<ViewerTimedValue[]>(
    () => rollups.map((point, index) => ({
      minuteTs: chartMinuteRollups[index]?.minuteTs ?? new Date(Math.max(0, point.offsetSeconds) * 1000).toISOString(),
      value: viewers[index] ?? null,
    })),
    [chartMinuteRollups, rollups, viewers],
  )
  const viewerSamplesObserved = viewerTimedValues.some(point => point.value != null)
  // Viewer geometry uses the timestamp domain and explicit null segments. It
  // preserves sparse endpoints and does not imply continuity across a long
  // unobserved interval, while chat/emote lines retain their existing lanes.
  const viewerGeometry = useMemo(() => {
    if (!showViewerStrip || !viewerSamplesObserved) return null
    const axisSpan = Math.max(1, viewerAxisMax - viewerAxisMin)
    return buildViewerGeometry(viewerTimedValues, viewerTimedValues, {
      width,
      padLeft: PAD_LEFT,
      padRight: PAD_RIGHT,
      bandTop: viewerBandTop,
      bandBottom: viewerBandBottom,
      plotCssWidth: plotWidth,
      valueToY: value => viewerBandBottom - ((value - viewerAxisMin) / axisSpan) * (viewerBandBottom - viewerBandTop),
    })
  }, [
    plotWidth,
    showViewerStrip,
    height,
    viewerAxisMax,
    viewerAxisMin,
    viewerBandBottom,
    viewerBandTop,
    viewerSamplesObserved,
    viewerTimedValues,
    width,
  ])
  const viewerAreaPath = viewerGeometry?.idleAreaPathD ?? ''
  const viewerLinePath = viewerGeometry?.idlePathD ?? ''

  const chatLinePath = useMemo(() => {
    if (chatMax <= 0) return ''
    return smoothLinePathInBand(
      chatTrendValues,
      chatTrendAxisMax,
      width,
      height,
      PAD_LEFT,
      PAD_RIGHT,
      chatLaneTop,
      chatLaneBottom,
    )
  }, [chatTrendValues, chatMax, chatTrendAxisMax, width, height, chatLaneTop, chatLaneBottom])

  const chatDetailLinePath = useMemo(() => {
    if (chatMax <= 0) return ''
    return smoothLinePathInBand(
      chatDetailValues,
      chatTrendAxisMax,
      width,
      height,
      PAD_LEFT,
      PAD_RIGHT,
      chatLaneTop,
      chatLaneBottom,
    )
  }, [chatDetailValues, chatMax, chatTrendAxisMax, width, height, chatLaneTop, chatLaneBottom])

  const emoteDetailLinePath = useMemo(() => {
    if (emoteMax <= 0) return ''
    return smoothLinePathInBand(
      emoteDetailValues,
      emoteAxisMax,
      width,
      height,
      PAD_LEFT,
      PAD_RIGHT,
      emoteLaneTop,
      emoteLaneBottom,
    )
  }, [emoteDetailValues, emoteMax, emoteAxisMax, width, height, emoteLaneTop, emoteLaneBottom])
  // Emotes come in short bursts that averaging alone flattens (over a full
  // stream a one-minute spike drops ~7x), so the resting line is the peak line.
  const emoteLinePath = useMemo(() => {
    if (emoteMax <= 0) return ''
    return smoothLinePathInBand(
      emoteTrendValues,
      emoteAxisMax,
      width,
      height,
      PAD_LEFT,
      PAD_RIGHT,
      emoteLaneTop,
      emoteLaneBottom,
    )
  }, [emoteTrendValues, emoteMax, emoteAxisMax, width, height, emoteLaneTop, emoteLaneBottom])

  const n = visibleRollups.length

  // Parent selection/preview props are FULL-domain indexes. A pinned minute
  // renders on the drawn point of the bucket that contains it, not only when
  // it is that bucket's drawn minute.
  const visibleIndexFromFull = useCallback(
    (fullIdx: number | null | undefined): number | null => {
      if (fullIdx == null) return null
      const index = visibleRanges.findIndex(([start, end]) => fullIdx >= start && fullIdx < end)
      return index < 0 ? null : index
    },
    [visibleRanges],
  )

  const visibleMomentMarkers = useMemo(() => {
    if (!showPeakMarkers || peakMarkers.length === 0 || n === 0) return []
    const firstOffset = visibleRollups[0]?.offsetSeconds ?? internalViewport.startSeconds
    const lastOffset = visibleRollups[n - 1]?.offsetSeconds ?? internalViewport.endSeconds
    const selectedPeaks = selectVisibleChartMomentPeaks(peakMarkers, firstOffset, lastOffset, pinOffsets ? Infinity : MAX_CHART_MOMENT_MARKERS)
    const markers = selectedPeaks.visible
      .map((peak, rank) => {
        const offsetSeconds = reactionAnalyticalOffset(peak)
        if (offsetSeconds < firstOffset - 60 || offsetSeconds > lastOffset + 60) return null
        // A pick pins the source bucket that holds the moment (Full) or the
        // nearest minute (zoomed ranges). The marker sits on the drawn point
        // holding that bucket, like the lock, and is the pick only when the
        // pinned bucket is its own, not merely one sharing its drawn point.
        const near = nearestRollupIndex(sourceRollups, offsetSeconds)
        const fullIndex = near > 0 && sourceRollups[near]!.offsetSeconds > offsetSeconds ? near - 1 : near
        const sourceIndex = visibleIndexFromFull(fullIndex) ?? nearestRollupIndex(visibleRollups, offsetSeconds)
        if (sourceIndex < 0) return null
        const signal = chartMomentSignal(peak)
        const band = signal === 'viewers'
          ? { top: viewerBandTop, bottom: viewerBandBottom }
          : signal === 'emotes'
            ? { top: emoteLaneTop, bottom: emoteLaneBottom }
            : { top: chatLaneTop, bottom: chatLaneBottom }
        const value = signal === 'viewers'
          ? viewers[sourceIndex]
          : signal === 'emotes'
            ? emoteTrendValues[sourceIndex]
            : chatTrendValues[sourceIndex]
        const axisMin = signal === 'viewers' ? viewerAxisMin : 0
        const axisMax = signal === 'viewers'
          ? viewerAxisMax
          : signal === 'emotes'
            ? emoteAxisMax
            : chatTrendAxisMax
        return {
          peak,
          rank,
          key: chartMomentMarkerKey(peak.offsetSeconds, peak.score, rank),
          offsetSeconds,
          sourceIndex,
          fullIndex,
          pinned: selectedIndex === fullIndex || selectedIndex === near,
          x: interpolatePlotXForOffset(offsetSeconds, visibleRollups, plotWidth),
          y: chartMomentMarkerY({ value, axisMin, axisMax, band }),
          signal,
          color: CHART_MOMENT_MARKER_COLORS[signal],
          // Every spike shows the busiest emote of its minute, on the line it belongs to.
          face: chartSpikeLeadEmote(peak, sourceRollups[fullIndex]),
          line: (signal === 'viewers' ? viewers : signal === 'emotes' ? emoteTrendValues : chatTrendValues).map(value => (
            value == null ? Infinity : chartMomentMarkerY({ value, axisMin, axisMax, band })
          )),
        }
      })
      .filter((marker): marker is NonNullable<typeof marker> => marker !== null)
    // A spike keeps its key through a live rescore or rank shift, so its mark
    // updates in place (no replayed pop) and keeps its hover or focus. Two
    // spikes on one minute and signal fall back to the score-rank key.
    const keys = new Set<string>()
    const step = n > 1 ? plotWidth / (n - 1) : plotWidth
    const reach = Math.ceil(SPIKE_FACE_TILE / 2 / step)
    const placed: { x: number; y: number }[] = []
    return markers.map(({ line, ...found }) => {
      // The emote clears its line across its own width; where two meet, the
      // stronger spike keeps its place and the other goes one step up.
      const faceX = clampNumber(found.x, SPIKE_FACE_TILE / 2, width - SPIKE_FACE_TILE / 2)
      const lineY = Math.min(found.y, ...line.slice(Math.max(0, found.sourceIndex - reach), found.sourceIndex + reach + 1))
      const top = PAD_TOP + SPIKE_FACE_TILE / 2
      let faceY = Math.max(top, lineY - SPIKE_FACE_TILE / 2 - 1)
      const meets = () => placed.some(at => Math.abs(at.x - faceX) < SPIKE_FACE_SIZE && Math.abs(at.y - faceY) < SPIKE_FACE_SIZE)
      while (meets() && faceY > top) faceY = Math.max(top, faceY - SPIKE_FACE_SIZE)
      placed.push({ x: faceX, y: faceY })
      const marker = { ...found, faceX, faceY }
      const spikeKey = `${marker.signal}:${marker.offsetSeconds}`
      const key = keys.has(spikeKey) ? marker.key : spikeKey
      keys.add(key)
      return key === marker.key ? marker : { ...marker, key }
    })
  }, [
    chatLaneBottom,
    chatLaneTop,
    chatTrendAxisMax,
    chatTrendValues,
    emoteAxisMax,
    emoteLaneBottom,
    emoteLaneTop,
    emoteTrendValues,
    internalViewport.endSeconds,
    internalViewport.startSeconds,
    n,
    peakMarkers,
    pinOffsets,
    plotWidth,
    selectedIndex,
    showPeakMarkers,
    sourceRollups,
    viewerAxisMax,
    viewerAxisMin,
    viewerBandBottom,
    viewerBandTop,
    viewers,
    visibleIndexFromFull,
    visibleRollups,
  ])

  const pinHeads = pinOffsets
    ? recapPinHeads(visibleMomentMarkers, pinOffsets, 8, width - 8)
    : null
  // Dots paint first and pin 1 last, so a numbered pin is never under a dot.
  const paintedMomentMarkers = visibleMomentMarkers.map((marker, index) => ({ marker, pin: pinHeads?.[index] }))
  if (pinHeads) paintedMomentMarkers.sort((a, b) => (b.pin!.n || 9) - (a.pin!.n || 9))
  // Spikes off: the dots leave as they were last drawn rather than vanish.
  const [markersShown, markersClosing] = useExitPresence(showPeakMarkers)
  const lastPaintedMarkers = useRef(paintedMomentMarkers)
  if (!markersClosing) lastPaintedMarkers.current = paintedMomentMarkers
  const shownMomentMarkers = markersShown ? lastPaintedMarkers.current : []

  useEffect(() => {
    if (activeMomentMarkerKey == null) return
    if (!visibleMomentMarkers.some(marker => marker.key === activeMomentMarkerKey)) {
      setActiveMomentMarkerKey(null)
    }
  }, [activeMomentMarkerKey, visibleMomentMarkers])

  const handlePeakMarkerClick = useCallback((marker: { peak: ExtensionPeak; fullIndex: number; pinned: boolean }): void => {
    if (onSelectMoment) {
      onSelectMoment(marker.peak)
      return
    }
    // Selection is sticky. Re-clicking the committed bucket confirms the
    // current inspection instead of silently dismissing it; Close, Escape,
    // or an intentional outside action are the explicit release paths.
    if (!marker.pinned) onSelectIndex?.(marker.fullIndex)
  }, [onSelectIndex, onSelectMoment])

  const pinIndex = visibleIndexFromFull(selectedIndex ?? null)
  const previewVisibleIndex = visibleIndexFromFull(previewIndex ?? null)
  const listPreviewIndex =
    previewVisibleIndex != null && previewVisibleIndex !== pinIndex ? previewVisibleIndex : null

  // React renders committed state only: the pin, else a Top Moments preview.
  // The pointer and keyboard preview is painted on top by paintInspection, so
  // moving across buckets never re-renders the chart.
  const activeIndex = pinIndex ?? listPreviewIndex
  const detailPresentationState: 'idle' | 'preview' | 'locked' = pinIndex != null
    ? 'locked'
    : listPreviewIndex != null || chartHoverActive
      ? 'preview'
      : 'idle'
  const detailActive = detailPresentationState !== 'idle'
  // Preview and lock use one exact geometry. Crossfading the smooth overview
  // and raw detail paths made two same-colour traces visible at once whenever
  // their curves diverged.
  const overviewPresentationOpacity = detailPresentationState === 'idle' ? 1 : 0
  const detailPresentationOpacity = detailPresentationState === 'locked'
    ? 0.95
    : detailPresentationState === 'preview'
      ? 0.86
      : 0
  // Full-stream overview: attenuate resting signal strength so the dense full-range
  // timeline stays calm; zoomed ranges keep full strength.
  const viewportSpan = internalViewport.endSeconds - internalViewport.startSeconds
  const overviewRange =
    externalViewport != null &&
    durationSeconds > 0 &&
    viewportSpan >= Math.max(1, durationSeconds - FOLLOW_LIVE_EPSILON_SECONDS)
  const motionEnabled = !reducedMotion && !prefersReducedMotion()
  const markerFade = motionEnabled ? MARKER_FADE : undefined
  const overviewPathClassName = 'pulse-chart-overview-path'
  const detailPathClassName = 'pulse-chart-detail-path'
  useLineReshape(detailActive, motionEnabled, [
    { rest: emoteRestLineRef, detail: emoteDetailLineRef, restArea: emoteRestAreaRef, detailArea: emoteDetailAreaRef, bottom: emoteLaneBottom },
    { rest: chatRestLineRef, detail: chatDetailLineRef, restArea: chatRestAreaRef, detailArea: chatDetailAreaRef, bottom: chatLaneBottom },
  ])
  const interactionLayerOpacity = activeIndex != null || highlightedGamePlotBounds != null ? 1 : 0
  const svgIds = {
    viewerGradient: `${chartId}-viewer-gradient`,
    plotClip: `${chartId}-plot-clip`,
    activityClip: `${chartId}-activity-clip`,
    viewerClip: `${chartId}-viewer-clip`,
    chatClip: `${chartId}-chat-clip`,
    traceClip: `${chartId}-trace-clip`,
    emoteClip: `${chartId}-emote-clip`,
  }
  // Overlay series values are aligned to the FULL rollup list by the parent; remap
  // them into the visible viewport domain so traces stay on the right minutes.
  const visibleOverlayLines = useMemo(
    () => {
      if (!externalViewport) return overlayLines
      return overlayLines.map(series => ({
        ...series,
        values: visibleRollups.map(r => {
          const fi = fullIndexByOffset.get(r.offsetSeconds)
          return fi == null ? 0 : (series.values[fi] ?? 0)
        }),
      }))
    },
    [overlayLines, externalViewport, visibleRollups, fullIndexByOffset],
  )
  const dashedOverlays = useMemo(
    () => visibleOverlayLines.filter(series => series.dashed),
    [visibleOverlayLines],
  )

  const traceAxis = useMemo(
    () => activityAxisBoundsFromZero(dashedOverlays.map(series => series.values)),
    [dashedOverlays],
  )

  const tracePaths = useMemo(() => {
    return dashedOverlays.map(series => {
      const smoothed = smoothSeriesValues(series.values, 3)
      const smoothValues = rampNullableSeriesFromStreamStart(
        smoothed.map(value => (value > 0 ? value : null)),
        rollups,
      )
      const detailValues = rampNullableSeriesFromStreamStart(
        series.values.map(value => (value > 0 ? value : null)),
        rollups,
      )
      const normalizedAxisMax = overlaySeriesAxisMax(detailValues, true, traceAxis.max)
      const axisMax = interpolateNumber(traceAxis.max, normalizedAxisMax, normalizationProgress)
      const axisMin = interpolateNumber(traceAxis.min, 0, normalizationProgress)
      const path =
        smoothLinePathInBand(
          smoothValues,
          axisMax,
          width,
          height,
          PAD_LEFT,
          PAD_RIGHT,
          traceLaneTop,
          traceLaneBottom,
          axisMin,
        ) || ''
      const detailPath =
        smoothLinePathInBand(
          detailValues,
          axisMax,
          width,
          height,
          PAD_LEFT,
          PAD_RIGHT,
          traceLaneTop,
          traceLaneBottom,
          axisMin,
        ) || ''
      return { ...series, path, detailPath }
    })
  }, [
    dashedOverlays,
    rollups,
    normalizationProgress,
    traceAxis,
    width,
    height,
    traceLaneTop,
    traceLaneBottom,
  ])

  // An unpicked line keeps its last geometry for TRACE_LEAVE_MS so it can fade
  // out; a picked line draws itself in on mount (CSS). Reduced motion drops it
  // at once.
  type TracePath = (typeof tracePaths)[number]
  const [leavingTraces, setLeavingTraces] = useState<TracePath[]>([])
  const shownTracesRef = useRef<TracePath[]>([])
  const traceLeaveTimersRef = useRef<number[]>([])
  useIsomorphicLayoutEffect(() => {
    const previous = shownTracesRef.current
    shownTracesRef.current = tracePaths
    if (!motionEnabled) return
    const keys = new Set(tracePaths.map(series => series.key))
    const gone = previous.filter(series => series.path && !keys.has(series.key))
    if (gone.length === 0) return
    const goneKeys = new Set(gone.map(series => series.key))
    setLeavingTraces(current => [...current.filter(series => !goneKeys.has(series.key)), ...gone])
    traceLeaveTimersRef.current.push(window.setTimeout(() => {
      setLeavingTraces(current => current.filter(series => !goneKeys.has(series.key)))
    }, TRACE_LEAVE_MS))
  }, [tracePaths, motionEnabled])
  useEffect(() => () => {
    for (const timer of traceLeaveTimersRef.current) window.clearTimeout(timer)
  }, [])
  const tracePathKeys = new Set(tracePaths.map(series => series.key))
  const renderedTraces = [
    ...tracePaths.map(series => ({ series, leaving: false })),
    ...(motionEnabled ? leavingTraces : [])
      .filter(series => !tracePathKeys.has(series.key))
      .map(series => ({ series, leaving: true })),
  ]

  useNewMinuteSlide(svgRef, isLive, viewEpoch, { n, first: visibleRollups[0]?.offsetSeconds, last: visibleRollups[n - 1]?.offsetSeconds }, plotWidth)
  // L1: the locked minute's highlight glides to the next minute picked in the
  // same view (theme.ts), and jumps when the view itself moves or a minute lands.
  const pinViewKey = `${n} ${plotWidth} ${visibleRollups[0]?.offsetSeconds}`
  const pinViewRef = useRef(pinViewKey)
  const pinGlide = motionEnabled && pinViewRef.current === pinViewKey
  useLayoutEffect(() => { pinViewRef.current = pinViewKey })
  const pinColumn = selectionColumnRect(
    pinIndex,
    n,
    plotWidth,
    crosshairTop,
    crosshairBottom,
    CHART_SELECTION_PIN_WASH,
    CHART_SELECTION_PIN_MIN_WIDTH,
  )
  const previewColumn = selectionColumnRect(
    listPreviewIndex,
    n,
    plotWidth,
    crosshairTop,
    crosshairBottom,
    CHART_SELECTION_PREVIEW_WASH,
    CHART_SELECTION_PREVIEW_MIN_WIDTH,
  )

  const visibleViewerMarkerX = (offsetSeconds: number | null): number | null => {
    if (offsetSeconds == null || n === 0) return null
    const first = visibleRollups[0]?.offsetSeconds ?? 0
    const last = visibleRollups[n - 1]?.offsetSeconds ?? first
    if (offsetSeconds < first || offsetSeconds > last) return null
    return interpolatePlotXForOffset(offsetSeconds, visibleRollups, plotWidth)
  }
  // A bucket is drawn at its busiest minute, so the edge buckets can miss the playhead's
  // minute: inside the viewport, the line holds at the edge point.
  const playheadX = playheadOffsetSeconds != null && n > 0
    && playheadOffsetSeconds >= internalViewport.startSeconds && playheadOffsetSeconds <= internalViewport.endSeconds
    ? visibleViewerMarkerX(clampNumber(playheadOffsetSeconds, visibleRollups[0]!.offsetSeconds, visibleRollups[n - 1]!.offsetSeconds))
    : null
  const viewerEndMarkerX = viewerSampleWindowComplete
    ? visibleViewerMarkerX(viewerSampleEndOffsetSeconds)
    : null

  useIsomorphicLayoutEffect(() => {
    let disposed = false
    const placeLabels = () => {
      if (disposed) return
      const measure = (node: SVGTextElement | null, marker: number | null) => {
        if (!node || marker == null || typeof node.getBBox !== 'function') return null
        let box: DOMRect
        try { box = node.getBBox() } catch { return null }
        if (!box.width || !box.height) return null
        return { node, marker, width: box.width, height: box.height, bearing: box.x - Number(node.getAttribute('x')), left: 0 }
      }
      const end = measure(viewerEndLabelRef.current, viewerEndMarkerX)
      if (!end) return
      // Clamp the measured glyph bounds, not just the SVG anchor, so the full
      // 11 px label stays inside the lane.
      const left = clampNumber(end.marker - 4 - end.width, viewerLabelMinX + 1, width - PAD_RIGHT - 1 - end.width)
      end.node.setAttribute('x', String(left - end.bearing))
      end.node.setAttribute('y', String(viewerBandBottom - 4))
    }
    viewerLabelPlacementRef.current = placeLabels
    placeLabels()
    void document.fonts?.ready.then(placeLabels)
    return () => { disposed = true; viewerLabelPlacementRef.current = null }
  }, [loading, widthKnown, n, showViewerStrip, viewerEndMarkerX, viewerLabelMinX, viewerBandBottom, width])

  const emoteBars = useMemo(() => {
    if (n === 0) return []
    const barWidth = overviewBarWidth(plotWidth, n)
    return emotes.map((value, index) => {
      const x = plotXForIndex(index, n, PAD_LEFT, plotWidth) - barWidth / 2
      const v = value ?? 0
      const barHeight = v > 0 ? (emoteLaneHeight * v) / emoteBarAxisMax : 1
      const y = emoteLaneBottom - barHeight
      return { key: `emote-${index}`, x, y, width: barWidth, height: Math.max(1, barHeight), hasValue: v > 0 }
    })
  }, [emotes, n, plotWidth, emoteBarAxisMax, emoteLaneBottom, emoteLaneHeight])

  const chatBars = useMemo(() => {
    if (n === 0) return []
    const barWidth = overviewBarWidth(plotWidth, n)
    return chat.map((value, index) => {
      const x = plotXForIndex(index, n, PAD_LEFT, plotWidth) - barWidth / 2
      const v = value ?? 0
      const barHeight = v > 0 ? (chatLaneHeight * v) / chatBarAxisMax : 1
      const y = chatLaneBottom - barHeight
      return { key: `chat-${index}`, x, y, width: barWidth, height: Math.max(1, barHeight), hasValue: v > 0 }
    })
  }, [chat, n, plotWidth, chatBarAxisMax, chatLaneBottom, chatLaneHeight])

  // Live render values for the pointer layer, which paints outside React.
  const chromeStateRef = useRef({
    visibleRollups, n, plotWidth, pinIndex, listPreviewIndex, activeIndex, focusedSeriesKey,
    emoteBars, chatBars, crosshairTop, crosshairBottom, gameHighlighted: highlightedGamePlotBounds != null,
  })
  chromeStateRef.current = {
    visibleRollups, n, plotWidth, pinIndex, listPreviewIndex, activeIndex, focusedSeriesKey,
    emoteBars, chatBars, crosshairTop, crosshairBottom, gameHighlighted: highlightedGamePlotBounds != null,
  }

  // React owns committed chrome (pin, Top Moments preview) and may rewrite it on
  // any render, so repaint the pointer layer after every one. With no pointer
  // bucket this writes back exactly what React rendered, which also repairs
  // anything the reconciler skipped because its prop did not change.
  useLayoutEffect(() => {
    paintInspection(hoverIndexRef.current)
  })

  // Pointer inspection shell (Aug-16 pattern): the pointer's bucket moves the
  // column, one hover bar per lane, the svg data attributes and the lane
  // visibility directly. Nothing here re-renders the chart, and the lanes'
  // resting shapes are never touched; each write happens only on a change.
  function paintInspection(hover: number | null): void {
    const state = chromeStateRef.current
    const active = hover ?? state.activeIndex
    const svg = svgRef.current
    setChartAttr(svg, 'data-chart-hover-index', hover)
    setChartAttr(svg, 'data-chart-preview-index', hover ?? state.listPreviewIndex)
    setChartAttr(svg, 'data-chart-active-index', active)
    setChartAttr(svg, 'data-chart-active-offset', active != null ? state.visibleRollups[active]?.offsetSeconds : null)

    // Lanes show while any bucket is active. A committed pin keeps them up
    // after the pointer leaves; an unpinned chart returns to rest.
    const lanesVisible = active != null ? '1' : '0'
    setChartAttr(interactionLayerRef.current, 'opacity', active != null || state.gameHighlighted ? '1' : '0')
    setChartAttr(emoteBarsGroupRef.current, 'opacity', lanesVisible)
    setChartAttr(chatBarsGroupRef.current, 'opacity', lanesVisible)

    // Bars: the pointer's bucket, else the committed Top Moments preview, lit
    // by the lane's hover bar. The pinned bucket keeps its own locked bar.
    const lit = hover ?? (state.activeIndex !== state.pinIndex ? state.activeIndex : null)
    const lanes = [
      { node: emoteHoverBarRef.current, bars: state.emoteBars, seriesKey: 'emotes' as const },
      { node: chatHoverBarRef.current, bars: state.chatBars, seriesKey: 'chat' as const },
    ]
    for (const lane of lanes) {
      const bar = lit != null && lit !== state.pinIndex ? lane.bars[lit] : undefined
      if (!lane.node) continue
      if (!bar) {
        setChartAttr(lane.node, 'display', 'none')
        setChartAttr(lane.node, 'data-chart-bucket-index', null)
        continue
      }
      setChartAttr(lane.node, 'x', bar.x)
      setChartAttr(lane.node, 'y', bar.y)
      setChartAttr(lane.node, 'width', bar.width)
      setChartAttr(lane.node, 'height', bar.height)
      setChartAttr(lane.node, 'opacity', signalHoverBarOpacity(bar.hasValue, lane.seriesKey, state.focusedSeriesKey))
      setChartAttr(lane.node, 'data-chart-bucket-index', lit)
      setChartAttr(lane.node, 'display', null)
    }

    // Column: the pointer's bucket, else the committed Top Moments preview. The
    // pinned bucket already has its own locked column.
    const columnNode = previewColumnRef.current
    if (columnNode) {
      const columnIndex = hover != null && hover !== state.pinIndex ? hover : state.listPreviewIndex
      const column = selectionColumnRect(
        columnIndex,
        state.n,
        state.plotWidth,
        state.crosshairTop,
        state.crosshairBottom,
        CHART_SELECTION_PREVIEW_WASH,
        CHART_SELECTION_PREVIEW_MIN_WIDTH,
      )
      if (column && columnIndex != null) {
        setChartAttr(columnNode, 'x', column.x)
        setChartAttr(columnNode, 'y', column.y)
        setChartAttr(columnNode, 'width', column.width)
        setChartAttr(columnNode, 'height', column.height)
        setChartAttr(columnNode, 'data-chart-selection-band', 'preview')
        setChartAttr(columnNode, 'data-chart-bucket-index', columnIndex)
        setChartAttr(columnNode, 'display', null)
      } else {
        setChartAttr(columnNode, 'display', 'none')
        setChartAttr(columnNode, 'data-chart-selection-band', null)
        setChartAttr(columnNode, 'data-chart-bucket-index', null)
      }
    }

    // Dim after the pointer (a chart look): everything right of the pointer's minute fades.
    const dimNode = dimRef.current
    if (dimNode) {
      const from = hover != null ? plotXForIndex(hover, state.n, PAD_LEFT, state.plotWidth) : null
      setChartAttr(dimNode, 'display', from == null ? 'none' : null)
      if (from != null) {
        setChartAttr(dimNode, 'x', from)
        setChartAttr(dimNode, 'width', Math.max(0, PAD_LEFT + state.plotWidth - from))
        setChartAttr(dimNode, 'y', state.crosshairTop)
        setChartAttr(dimNode, 'height', Math.max(0, state.crosshairBottom - state.crosshairTop))
      }
    }
  }

  function setChartHoverState(active: boolean): void {
    if (chartHoverActiveRef.current === active) return
    chartHoverActiveRef.current = active
    setChartHoverActive(active)
  }

  function clearHoverPreview(): void {
    if (hoverIndexRef.current == null) return
    hoverIndexRef.current = null
    paintInspection(null)
    onHoverOffsetChange?.(null)
  }

  useEffect(() => {
    const index = hoverIndexRef.current
    if (index == null || visibleRollups[index]?.missing !== true) return
    clearHoverPreview()
  }, [visibleRollups])

  function flushPlotViewport(): void {
    if (plotFrameRef.current != null) {
      cancelAnimationFrame(plotFrameRef.current)
      plotFrameRef.current = null
    }
    const pending = pendingPlotViewportRef.current
    pendingPlotViewportRef.current = null
    if (pending) onViewportChange?.(pending)
  }

  function queuePlotViewport(next: ChartViewport): void {
    pendingPlotViewportRef.current = next
    if (plotFrameRef.current != null) return
    plotFrameRef.current = requestAnimationFrame(() => {
      plotFrameRef.current = null
      const pending = pendingPlotViewportRef.current
      pendingPlotViewportRef.current = null
      if (pending) onViewportChange?.(pending)
    })
  }

  function finishPlotInteraction(pointerId?: number): void {
    const scrubber = scrubberRef.current
    if (pointerId != null) {
      try {
        scrubber?.releasePointerCapture(pointerId)
      } catch {
        // Pointer capture may already have been released.
      }
    }
    plotDragRef.current = null
    pendingPlotViewportRef.current = null
    if (plotFrameRef.current != null) {
      cancelAnimationFrame(plotFrameRef.current)
      plotFrameRef.current = null
    }
    setPlotDragging(false)
  }

  function handlePlotPointerDown(event: ReactPointerEvent<SVGRectElement>): void {
    if (n === 0) return
    event.stopPropagation()
    suppressNextClickRef.current = false
    plotDragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      movedPx: 0,
      active: false,
      startViewport: finishWheelEase() ?? internalViewport,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is best effort; normal hover still works without it.
    }
    handlePointer(event.clientX, event.clientY, event.currentTarget)
  }

  function handlePlotPointerMove(event: ReactPointerEvent<SVGRectElement>): void {
    const state = plotDragRef.current
    if (!state || state.pointerId !== event.pointerId) {
      handlePointer(event.clientX, event.clientY, event.currentTarget)
      return
    }
    const deltaPx = event.clientX - state.startClientX
    state.movedPx = Math.max(state.movedPx, Math.abs(deltaPx))
    const rect = event.currentTarget.getBoundingClientRect()
    const visibleDuration = state.startViewport.endSeconds - state.startViewport.startSeconds
    const availableDuration = Math.max(0, durationSeconds - coverageStartSeconds)
    if (!state.active && state.movedPx > PLOT_DRAG_THRESHOLD_PX && onViewportChange && rect.width > 0) {
      if (visibleDuration < availableDuration - FOLLOW_LIVE_EPSILON_SECONDS) {
        state.active = true
        setPlotDragging(true)
        suppressNextClickRef.current = true
        clearHoverPreview()
      }
    }
    if (!state.active) {
      handlePointer(event.clientX, event.clientY, event.currentTarget)
      return
    }
    event.stopPropagation()
    const deltaSeconds = panDeltaSecondsFromPointer(deltaPx, visibleDuration, rect.width)
    queuePlotViewport(panViewport(
      state.startViewport,
      deltaSeconds,
      durationSeconds,
      true,
      coverageStartSeconds,
    ))
  }

  function handlePlotPointerUp(event: ReactPointerEvent<SVGRectElement>): void {
    const state = plotDragRef.current
    if (!state || state.pointerId !== event.pointerId) return
    if (state.active) {
      event.preventDefault()
      event.stopPropagation()
      flushPlotViewport()
      clearHoverPreview()
    }
    finishPlotInteraction(event.pointerId)
  }

  function handlePlotPointerCancel(event: ReactPointerEvent<SVGRectElement>): void {
    const state = plotDragRef.current
    if (state?.active) clearHoverPreview()
    finishPlotInteraction(event.pointerId)
  }

  function flushHoverIndex(): void {
    hoverFrameRef.current = null
    const pending = pendingHoverTargetRef.current
    pendingHoverTargetRef.current = null
    const bounds = captureBoundsRef.current
    if (!pending || !bounds) return
    const index = indexForPointer(pending.clientX, pending.clientY, bounds)
    if (hoverIndexRef.current === index) return
    hoverIndexRef.current = index
    paintInspection(index)
    const offset =
      index != null ? chromeStateRef.current.visibleRollups[index]?.offsetSeconds ?? null : null
    onHoverOffsetChange?.(offset)
  }

  function handlePointer(clientX: number, clientY: number, target: SVGRectElement): void {
    setChartHoverState(true)
    if (!captureBoundsRef.current) {
      const rect = target.getBoundingClientRect()
      captureBoundsRef.current = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
    }
    pendingHoverTargetRef.current = { clientX, clientY }
    if (hoverFrameRef.current != null) return
    hoverFrameRef.current = requestAnimationFrame(flushHoverIndex)
  }

  function handlePointerLeave(): void {
    setChartHoverState(false)
    pendingHoverTargetRef.current = null
    captureBoundsRef.current = null
    if (hoverFrameRef.current != null) {
      cancelAnimationFrame(hoverFrameRef.current)
      hoverFrameRef.current = null
    }
    clearHoverPreview()
  }

  const viewerPointerHitRegions = useMemo(() => {
    const firstOffset = visibleRollups[0]?.offsetSeconds ?? internalViewport.startSeconds
    const lastOffset = visibleRollups[n - 1]?.offsetSeconds ?? internalViewport.endSeconds
    const span = Math.max(0, lastOffset - firstOffset)
    return buildChartHitRegions(visibleRollups.map((point, index) => ({
      index,
      centerX: span > 0 ? ((point.offsetSeconds - firstOffset) / span) * plotWidth : 0,
      selectable: !point.missing,
    })))
  }, [visibleRollups, n, plotWidth, internalViewport.startSeconds, internalViewport.endSeconds])
  const activityPointerHitRegions = useMemo(() => buildChartHitRegions(
    visibleRollups.map((point, index) => ({
      index,
      centerX: plotXForIndex(index, n, 0, plotWidth),
      selectable: !point.missing,
    })),
  ), [visibleRollups, n, plotWidth])

  /** Resolve only bounded sample regions; timestamp gaps are not selectable. */
  function indexForPointer(
    clientX: number,
    clientY: number,
    bounds: { left: number; top: number; width: number; height: number },
  ): number | null {
    if (n <= 0 || bounds.width <= 0 || bounds.height <= 0) return null
    const fraction = clampNumber((clientX - bounds.left) / bounds.width, 0, 1)
    const plotY = PAD_TOP + ((clientY - bounds.top) / bounds.height) * (height - PAD_TOP - PAD_BOTTOM)
    // Viewer geometry is timestamp-based; activity lanes still use index spacing.
    const regions = showViewerStrip && plotY <= viewerBandBottom
      ? viewerPointerHitRegions
      : activityPointerHitRegions
    return chartHitRegionAtX(regions, fraction * plotWidth)?.index ?? null
  }

  function previewKeyboardIndex(index: number, direction: -1 | 1): void {
    if (n <= 0) return
    let next = Math.min(n - 1, Math.max(0, index))
    while (next >= 0 && next < n && visibleRollups[next].missing) next += direction
    if (next < 0 || next >= n) {
      const current = hoverIndexRef.current
      if (current != null && (!visibleRollups[current] || visibleRollups[current].missing)) {
        clearHoverPreview()
      }
      return
    }
    pendingHoverTargetRef.current = null
    hoverIndexRef.current = next
    paintInspection(next)
    onHoverOffsetChange?.(visibleRollups[next]?.offsetSeconds ?? null)
  }

  function handleClick(event: MouseEvent<SVGRectElement>): void {
    if (n === 0) return
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false
      event.preventDefault()
      event.stopPropagation()
      return
    }
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    captureBoundsRef.current = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
    const index = indexForPointer(event.clientX, event.clientY, captureBoundsRef.current)
    const clickedFullIndex = index == null ? null : (fullIndexFromVisible(index) ?? index)
    if (clickedFullIndex == null) return
    pendingHoverTargetRef.current = null
    if (hoverFrameRef.current != null) {
      cancelAnimationFrame(hoverFrameRef.current)
      hoverFrameRef.current = null
    }
    clearHoverPreview()
    // A Top Moments pick pins any source bucket of the locked point, not only
    // the one it draws, so the locked column releases by drawn point.
    if (index === pinIndex) {
      onClearSelection?.()
      return
    }
    // Repeated bucket clicks only select time; legend controls own series focus.
    onSelectIndex?.(clickedFullIndex)
  }

  const shellStyle = { height, minHeight: height }

  if (loading) {
    return (
      <div ref={containerRef} id={chartRegionId} className="pulse-oc" style={shellStyle}>
        <div className="pulse-oc-empty">Loading timeline…</div>
      </div>
    )
  }

  if (n === 0) {
    return (
      <div ref={containerRef} id={chartRegionId} className="pulse-oc" style={shellStyle}>
        <div className="pulse-oc-empty">{emptyMessage ?? 'No chart data yet'}</div>
      </div>
    )
  }

  if (!widthKnown) {
    // Same root element as the chart below, so the measured node is kept.
    return <div ref={containerRef} id={chartRegionId} className="pulse-oc pulse-sparkline-wrap" style={shellStyle} />
  }

  /** A lane's fill, fading in step with its line: a soft glow under Lines, solid under Areas. */
  const lineArea = (d: string, bottom: number, series: 'chat' | 'emotes', state: 'overview' | 'detail', opacity: number, ref: typeof emoteRestAreaRef) => (look.style === 'areas' || look.style === 'lines') && d ? (
    <path
      ref={ref}
      d={areaPath(d, bottom)}
      data-chart-path-state={state}
      data-chart-area={series}
      fill={look.style === 'lines' ? `url(#${chartId}-glow-${series})` : CHART_LINE[series]}
      fillOpacity={look.style === 'lines' ? 1 : series === 'chat' ? 0.34 : 0.26}
      opacity={seriesFocusOpacity(focusedSeriesKey, series, opacity)}
      pointerEvents="none"
    />
  ) : null

  return (
    <div ref={containerRef} id={chartRegionId} className="pulse-oc pulse-sparkline-wrap" style={shellStyle}>
      {lookCss ? <style>{lookCss}</style> : null}
      <svg
        ref={svgRef}
        data-testid="pulse-overview-chart"
        data-chart-hover-render="imperative"
        data-chart-point-count={n}
        data-chart-point-cap={EXTENSION_CHART_MAX_POINTS}
        data-chart-viewport-start={internalViewport.startSeconds}
        data-chart-viewport-end={internalViewport.endSeconds}
        data-chart-viewer-axis-min={showViewerStrip ? viewerAxisMin : undefined}
        data-chart-viewer-axis-max={showViewerStrip ? viewerAxisMax : undefined}
        data-chart-viewer-lane={showViewerStrip ? 'true' : 'false'}
        data-chart-viewer-strip-share={showViewerStrip ? viewerStripShare.toFixed(2) : undefined}
        data-chart-active-index={activeIndex ?? undefined}
        data-chart-active-offset={
          activeIndex != null ? visibleRollups[activeIndex]?.offsetSeconds ?? undefined : undefined
        }
        data-chart-locked-index={pinIndex ?? undefined}
        data-chart-preview-index={listPreviewIndex ?? undefined}
        viewBox={`0 0 ${width} ${height}`}
        // role="img" hides its children from assistive tech, so it only fits
        // a chart with nothing to focus; the plot and moment markers are controls.
        role={onSelectIndex || onSelectMoment || onViewportChange ? 'group' : 'img'}
        className="pulse-overview-chart"
        aria-label="Chat and emote activity timeline with viewer context. Move or drag across the plot to inspect a moment."
        data-chart-mode={detailPresentationState}
        data-chart-presentation={detailPresentationState}
        data-chart-geometry="single"
        style={{ height }}
      >
        <defs>
          {(['chat', 'emotes'] as const).map(lane => (
            <linearGradient key={lane} id={`${chartId}-glow-${lane}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART_LINE_FILL[lane]} stopOpacity={0.5} />
              <stop offset="100%" stopColor={CHART_LINE_FILL[lane]} stopOpacity={0} />
            </linearGradient>
          ))}
          <linearGradient id={svgIds.viewerGradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART_THEME.viewer.color} stopOpacity={0.4} />
            <stop offset="100%" stopColor={CHART_THEME.viewer.color} stopOpacity={CHART_THEME.viewer.fillBottom} />
          </linearGradient>
          <filter id={`${chartId}-bar-glow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="3" />
          </filter>
          <clipPath id={svgIds.plotClip}>
            <rect x={PAD_LEFT} y={PAD_TOP} width={plotWidth} height={height - PAD_TOP - PAD_BOTTOM} />
          </clipPath>
          <clipPath id={svgIds.activityClip}>
            <rect x={PAD_LEFT} y={activityTop} width={plotWidth} height={activityBottom - activityTop} />
          </clipPath>
          <clipPath id={svgIds.viewerClip}>
            <rect
              x={PAD_LEFT}
              y={viewerBandTop}
              width={plotWidth}
              height={Math.max(1, viewerBandBottom - viewerBandTop)}
            />
          </clipPath>
          <clipPath id={svgIds.chatClip}>
            <rect x={PAD_LEFT} y={chatLaneTop} width={plotWidth} height={chatLaneHeight} />
          </clipPath>
          <clipPath id={svgIds.traceClip}>
            <rect x={PAD_LEFT} y={traceLaneTop} width={plotWidth} height={traceLaneHeight} />
          </clipPath>
          <clipPath id={svgIds.emoteClip}>
            <rect x={PAD_LEFT} y={emoteLaneTop} width={plotWidth} height={emoteLaneHeight} />
          </clipPath>
        </defs>

        <line
          x1={PAD_LEFT}
          x2={width - PAD_RIGHT}
          y1={viewerBandTop}
          y2={viewerBandTop}
          stroke="rgba(255,255,255,0.055)"
          data-chart-guide=""
          strokeWidth="1"
          opacity={showViewerStrip ? 1 : 0}
        />
        <line
          x1={PAD_LEFT}
          x2={width - PAD_RIGHT}
          y1={activityBottom}
          y2={activityBottom}
          stroke="rgba(255,255,255,0.08)"
          data-chart-guide=""
          strokeWidth="1"
          opacity={detailActive ? 1 : 0}
        />

        <line
          x1={PAD_LEFT}
          x2={width - PAD_RIGHT}
          y1={viewerBandBottom + 2}
          y2={viewerBandBottom + 2}
          stroke="rgba(255,255,255,0.10)"
          data-chart-guide=""
          strokeWidth="1"
          opacity={showViewerStrip ? 1 : 0}
        />



        <g clipPath={`url(#${svgIds.plotClip})`}>
          <g
            data-chart-layer="signals"
            opacity={1}
          >
          {showViewerStrip ? (
            <rect
              x={PAD_LEFT}
              y={viewerBandTop}
              width={plotWidth}
              height={viewerBandBottom - viewerBandTop}
              fill="transparent"
              data-chart-guide=""
            />
          ) : null}
          {showViewerStrip && viewerLinePath ? (
            <g clipPath={`url(#${svgIds.viewerClip})`}>
              <g data-chart-viewer-line="true" data-chart-viewer-renderer="shared-no-dot" data-chart-series="viewers">
                <ViewerNoDotPath
                  lineD={viewerLinePath}
                  areaD={viewerAreaPath}
                  gradientId={svgIds.viewerGradient}
                  lineOpacity={seriesFocusOpacity(focusedSeriesKey, 'viewers', VIEWER_LINE_OPACITY)}
                  areaOpacity={seriesFocusOpacity(focusedSeriesKey, 'viewers', 1)}
                  color={CHART_LINE.viewers}
                  strokeWidth={VIEWER_LINE_STROKE}
                  motionEnabled={motionEnabled}
                />
              </g>
            </g>
          ) : null}
        {showViewerStrip ? (
          <g data-chart-viewer-lane-label="true" data-chart-series="viewers" pointerEvents="none">
            <rect
              x={PAD_LEFT + 4}
              y={viewerBandTop + 4}
              width={VIEWER_TAG_WIDTH}
              height={17}
              rx={4}
              fill="rgb(8, 15, 24)"
              stroke={hexToRgba(CHART_THEME.viewer.color, 0.32)}
              strokeWidth="0.75"
            />
            <text
              x={PAD_LEFT + 4 + VIEWER_TAG_WIDTH / 2}
              y={viewerBandTop + 16.5}
              fill={CHART_THEME.viewer.color}
              fontSize="11"
              fontWeight="800"
              textAnchor="middle"
            >
              {t('Viewers')}
            </text>
          </g>
        ) : null}
          {showViewerStrip && viewerEndMarkerX != null ? (
            <g data-viewer-sample-marker="end" pointerEvents="none" aria-hidden="true">
              <line
                x1={viewerEndMarkerX}
                x2={viewerEndMarkerX}
                y1={viewerBandTop}
                y2={viewerBandBottom}
                stroke={CHART_THEME.viewer.color}
                strokeWidth={1.1}
                strokeDasharray="3 2"
                opacity={0.58}
              />
              <text
                ref={viewerEndLabelRef}
                x={Math.max(viewerLabelMinX, viewerEndMarkerX - 4)}
                y={viewerBandBottom - 4}
                fill={CHART_THEME.viewer.color}
                fontSize="11"
                fontWeight="700"
                textAnchor="end"
              >
                Viewer tracking ended
              </text>
            </g>
          ) : null}
          {showViewerStrip && !viewerGeometry ? (
            <g clipPath={`url(#${svgIds.viewerClip})`} opacity={0.35}>
              <line
                x1={PAD_LEFT}
                x2={width - PAD_RIGHT}
                y1={(viewerBandTop + viewerBandBottom) / 2}
                y2={(viewerBandTop + viewerBandBottom) / 2}
                stroke={CHART_THEME.viewer.color}
                strokeWidth="1"
                strokeDasharray="4 6"
                opacity={0.4}
              />
              <text
                x={width / 2}
                y={viewerBandBottom - 4}
                fill={CHART_THEME.viewer.color}
                fontSize="11"
                fontWeight="600"
                textAnchor="middle"
                opacity={0.5}
              >
                {viewerUpdatesPaused
                  ? 'Viewer updates paused'
                  : viewerLaneExpected
                    ? 'waiting for viewer samples…'
                    : 'viewer data unavailable'}
              </text>
            </g>
          ) : null}
          <rect
            x={PAD_LEFT}
            y={activityTop}
            width={plotWidth}
            height={activityBottom - activityTop}
            fill="transparent"
            data-chart-guide=""
          />
          {/* Missing buckets get a dim no-data column so a hole never reads as a
              quiet minute (their bars are 1px at near-zero opacity). A thinned
              point shades by the share of its source buckets that are missing,
              so the band marks the same holes as the gap notice. */}
          {visibleRanges.map(([start, end], index) => {
            const missingShare = sourceRollups.slice(start, end).filter(point => point.missing).length / (end - start)
            return missingShare > 0 ? (
              <rect
                key={index}
                x={plotXForIndex(index - 0.5, n, PAD_LEFT, plotWidth)}
                y={activityTop}
                width={plotWidth / Math.max(1, n - 1)}
                height={activityBottom - activityTop}
                fill={CHART_INTERACTION.gridLine}
                opacity={0.5 * missingShare}
                data-chart-no-data=""
              />
            ) : null
          })}
          {pinColumn ? (
            <rect
              x={pinColumn.x}
              y={pinColumn.y}
              width={pinColumn.width}
              height={pinColumn.height}
              fill={pinColumn.fill}
              rx={2}
              data-chart-selection-band="locked"
              data-glide={pinGlide ? '' : undefined}
              data-chart-bucket-index={pinIndex ?? undefined}
              pointerEvents="none"
            />
          ) : null}
          {/* Always mounted so the pointer layer can move it without a render. */}
          <rect
            ref={previewColumnRef}
            x={previewColumn?.x ?? PAD_LEFT}
            y={previewColumn?.y ?? crosshairTop}
            width={previewColumn?.width ?? 0}
            height={previewColumn?.height ?? 0}
            fill={CHART_SELECTION_PREVIEW_WASH}
            rx={2}
            display={previewColumn ? undefined : 'none'}
            data-chart-selection-band={previewColumn ? 'preview' : undefined}
            data-chart-bucket-index={previewColumn ? listPreviewIndex ?? undefined : undefined}
            pointerEvents="none"
          />
          <line
            x1={PAD_LEFT}
            x2={width - PAD_RIGHT}
            y1={chatLaneBottom + 1}
            y2={chatLaneBottom + 1}
            stroke={CHART_INTERACTION.gridLine}
            data-chart-guide=""
            strokeWidth="1"
            opacity={0.55}
          />
          <line
            x1={PAD_LEFT}
            x2={width - PAD_RIGHT}
            y1={traceLaneBottom + 1}
            y2={traceLaneBottom + 1}
            stroke={CHART_INTERACTION.gridLine}
            data-chart-guide=""
            strokeWidth="1"
            opacity={0.45}
          />

          <g clipPath={`url(#${svgIds.emoteClip})`}>
            <g
              ref={emoteBarsGroupRef}
              data-chart-signal-group="emotes"
              opacity={activeIndex != null ? 1 : 0}
            >
            <SignalBarLane
              bars={emoteBars}
              seriesKey="emotes"
              color={CHART_THEME.emote.color}
              pinIndex={pinIndex}
              activeIndex={activeIndex}
              focusedSeriesKey={focusedSeriesKey}
              hoverBarRef={emoteHoverBarRef}
            />
            </g>
            {lineArea(emoteLinePath, emoteLaneBottom, 'emotes', 'overview', overviewPresentationOpacity, emoteRestAreaRef)}
            {lineArea(emoteDetailLinePath, emoteLaneBottom, 'emotes', 'detail', detailPresentationOpacity, emoteDetailAreaRef)}
            {emoteLinePath ? (
              <path
                ref={emoteRestLineRef}
                className={overviewPathClassName}
                d={emoteLinePath}
                data-chart-path-state="overview"
                data-chart-series="emotes"
                fill="none"
                stroke={CHART_LINE.emotes}
                strokeLinecap="round"
                strokeLinejoin="round"
                 strokeWidth={EMOTE_TREND_STROKE}
                  opacity={seriesFocusOpacity(
                    focusedSeriesKey,
                    'emotes',
                    overviewPresentationOpacity,
                  )}
                pointerEvents="none"
              />
            ) : null}
            {emoteDetailLinePath ? (
              <path
                ref={emoteDetailLineRef}
                className={detailPathClassName}
                d={emoteDetailLinePath}
                data-chart-layer="detail-overlay"
                data-chart-path-state="detail"
                data-chart-series="emotes"
                fill="none"
                stroke={CHART_LINE.emotes}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={EMOTE_TREND_STROKE}
                 opacity={seriesFocusOpacity(focusedSeriesKey, 'emotes', detailPresentationOpacity)}
                pointerEvents="none"
              />
            ) : null}
          </g>

          <g clipPath={`url(#${svgIds.chatClip})`}>
            <g
              ref={chatBarsGroupRef}
              data-chart-signal-group="chat"
              opacity={activeIndex != null ? 1 : 0}
            >
            <SignalBarLane
              bars={chatBars}
              seriesKey="chat"
              color={CHART_THEME.chat.color}
              pinIndex={pinIndex}
              activeIndex={activeIndex}
              focusedSeriesKey={focusedSeriesKey}
              hoverBarRef={chatHoverBarRef}
            />
            </g>
            {lineArea(chatLinePath, chatLaneBottom, 'chat', 'overview', overviewPresentationOpacity, chatRestAreaRef)}
            {lineArea(chatDetailLinePath, chatLaneBottom, 'chat', 'detail', detailPresentationOpacity, chatDetailAreaRef)}
            {chatLinePath ? (
              <path
                ref={chatRestLineRef}
                className={overviewPathClassName}
                d={chatLinePath}
                data-chart-path-state="overview"
                data-chart-series="chat"
                fill="none"
                stroke={CHART_LINE.chat}
                strokeLinecap="round"
                strokeLinejoin="round"
                 strokeWidth={CHAT_TREND_STROKE}
                  opacity={seriesFocusOpacity(
                    focusedSeriesKey,
                    'chat',
                    overviewPresentationOpacity,
                  )}
                pointerEvents="none"
              />
            ) : null}
            {chatDetailLinePath ? (
              <path
                ref={chatDetailLineRef}
                className={detailPathClassName}
                d={chatDetailLinePath}
                data-chart-layer="detail-overlay"
                data-chart-path-state="detail"
                data-chart-series="chat"
                fill="none"
                stroke={CHART_LINE.chat}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={CHAT_TREND_STROKE}
                 opacity={seriesFocusOpacity(focusedSeriesKey, 'chat', detailPresentationOpacity)}
                pointerEvents="none"
              />
            ) : null}
          </g>

          <g clipPath={`url(#${svgIds.traceClip})`}>
            {renderedTraces.map(({ series, leaving }) => {
              if (!series.path) return null
              return (
                <g
                  key={series.key}
                  className={leaving ? 'pulse-chart-trace-leave' : 'pulse-chart-trace-enter'}
                  data-chart-trace-state={leaving ? 'leaving' : undefined}
                >
                  <path
                    className={`sc-emote-plot-line ${overviewPathClassName}`}
                    d={series.path}
                    data-chart-path-state="overview"
                    fill="none"
                    stroke={series.color}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={normalizeOverlaySeries ? 2.25 : TRACE_LINE_STROKE}
                    strokeDasharray={normalizationProgress >= 1 ? undefined : series.dash ?? '4 3'}
                     opacity={seriesFocusOpacity(
                       focusedSeriesKey,
                       series.key,
                       overviewPresentationOpacity * (overviewRange ? 0.25 : 0.58),
                     )}
                   />
                   <path
                     className={detailPathClassName}
                     d={series.detailPath}
                     data-chart-layer="detail-overlay"
                     data-chart-path-state="detail"
                     data-chart-series={series.key}
                     fill="none"
                     stroke={series.color}
                     strokeLinecap="round"
                     strokeLinejoin="round"
                     strokeWidth={normalizeOverlaySeries ? 2.25 : TRACE_LINE_STROKE}
                     strokeDasharray={normalizationProgress >= 1 ? undefined : series.dash ?? '4 3'}
                     opacity={seriesFocusOpacity(
                       focusedSeriesKey,
                       series.key,
                       detailPresentationOpacity * TRACE_LINE_OPACITY,
                     )}
                  />
                </g>
              )
            })}
          </g>
          </g>
        </g>

        {/* Live, each line ends in a dot at the newest minute. */}
        {atLiveEnd && detailPresentationState === 'idle' ? ([['viewers', viewerLinePath], ['chat', chatLinePath], ['emotes', emoteLinePath]] as const).map(([lane, d]) => {
          const end = /(-?[\d.]+)[ ,](-?[\d.]+)\s*$/.exec(d ?? '')
          return end ? (
            <g key={lane} data-chart-series={lane} data-chart-live-end={lane} pointerEvents="none">
              <circle cx={end[1]} cy={end[2]} r="6.5" fill={CHART_LINE[lane]} opacity=".28" />
              <circle cx={end[1]} cy={end[2]} r="3.5" fill={CHART_LINE[lane]} stroke={CHART_THEME.background} strokeWidth="1.5" />
            </g>
          ) : null
        }) : null}

        {look.dim ? (
          <rect ref={dimRef} data-chart-hover-dim="" display="none" opacity={0.55} pointerEvents="none" style={{ fill: 'var(--pulse-chart-bg, #0d0d12)' }} />
        ) : null}

        <g
          ref={interactionLayerRef}
          data-chart-layer="interaction"
          opacity={interactionLayerOpacity}
          pointerEvents="none"
          style={{ transition: markerFade }}
        >
        {/* Paint game dividers above chat/emote bars so they stay visible through the full plot. */}
        {chartGames.length > 0 ? (
          <GameSegmentOverlay
            segments={chartGames}
            rollups={chartMinuteRollups}
            streamStartedAt={streamStartedAt}
            chartOffsets={chartOffsets}
            padLeft={PAD_LEFT}
            plotWidth={plotWidth}
            gameBandTop={gameBandTop}
            gameBandHeight={0}
            dividerExtent={gameDividerExtent}
            highlightedSegmentKey={highlightedGameSegmentKey}
            isLive={isLive}
          />
        ) : null}

        {/* Games-played hover band above series (portal parity) so it is actually visible. */}
        {highlightedGamePlotBounds ? (
          <g
            pointerEvents="none"
            aria-hidden="true"
            data-game-highlight={highlightedGameSegmentKey ?? undefined}
          >
            <rect
              x={highlightedGamePlotBounds.startX}
              y={viewerBandTop}
              width={Math.max(1, highlightedGamePlotBounds.endX - highlightedGamePlotBounds.startX)}
              height={Math.max(1, activityBottom - viewerBandTop)}
              fill="rgba(249, 115, 22, 0.22)"
            />
            <line
              x1={highlightedGamePlotBounds.startX}
              x2={highlightedGamePlotBounds.startX}
              y1={viewerBandTop}
              y2={activityBottom}
              stroke="rgba(249, 115, 22, 0.95)"
              strokeWidth={2.5}
            />
            <line
              x1={highlightedGamePlotBounds.endX}
              x2={highlightedGamePlotBounds.endX}
              y1={viewerBandTop}
              y2={activityBottom}
              stroke="rgba(249, 115, 22, 0.7)"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
          </g>
        ) : null}

        {axisTicks(n).map(tickIndex => {
          const offset = rollups[tickIndex]?.offsetSeconds ?? 0
          const x = plotXForIndex(tickIndex, n, PAD_LEFT, plotWidth)
          const isLast = tickIndex === n - 1
          const endOffset = offset > 0 ? offset : durationSeconds
          const label = isLast && atLiveEnd ? t('Now') : formatMomentOffset(isLast ? endOffset : offset)
          const insetX = isLast ? Math.min(x, width - PAD_RIGHT - 2) : x
          return (
            <text
              key={tickIndex}
              x={insetX}
              // Tick labels have no descenders, so the 11 px row sits 2 px off the bottom and clears the plot.
              y={height - 2}
              fill="rgba(161, 161, 170, 0.95)"
              fontSize="11"
              fontWeight="700"
              textAnchor={tickIndex === 0 ? 'start' : isLast ? 'end' : 'middle'}
            >
              {label}
            </text>
          )
        })}
        </g>

        <rect
          ref={scrubberRef}
          data-chart-scrubber="true"
          tabIndex={onSelectIndex || onViewportChange ? 0 : undefined}
          role="application"
          aria-label="Chart plot. Press Enter to inspect the previewed minute, Escape to release the selection."
          x={PAD_LEFT}
          y={PAD_TOP}
          width={plotWidth}
          height={height - PAD_TOP - PAD_BOTTOM}
          fill="transparent"
          style={{ cursor: plotDragging ? 'grabbing' : 'crosshair', outline: 'none', touchAction: 'none' }}
          onPointerDown={handlePlotPointerDown}
          onPointerMove={event => {
            // Contain pointer gestures (hover scrub, drag intent) inside the chart.
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.stopPropagation()
            }
            handlePlotPointerMove(event)
          }}
          onPointerLeave={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
              handlePointerLeave()
            }
          }}
          onPointerUp={event => {
            // A mouse click keeps no keyboard focus on the plot, so the next key (even Shift) lights no ring.
            if (event.pointerType === 'mouse') event.currentTarget.blur()
            handlePlotPointerUp(event)
            // A drag ending outside the plot must not leave stale hover chrome.
            const rect = event.currentTarget.getBoundingClientRect()
            const inside =
              event.clientX >= rect.left &&
              event.clientX <= rect.right &&
              event.clientY >= rect.top &&
              event.clientY <= rect.bottom
            if (!inside) handlePointerLeave()
          }}
          onPointerCancel={event => {
            handlePlotPointerCancel(event)
            handlePointerLeave()
          }}
          onLostPointerCapture={() => {
            if (plotDragRef.current?.active) clearHoverPreview()
            finishPlotInteraction()
          }}
          onClick={handleClick}
          onKeyDown={event => {
            // Escape clears ephemeral hover first, then the committed lock, then
            // the viewport. Focus stays on the plot so keyboard and screen-reader
            // users keep their place.
            if (event.key === 'Escape') {
              event.preventDefault()
              handlePointerLeave()
              if (pinIndex != null) {
                onClearSelection?.()
              } else if (onViewportChange && durationSeconds > 0) {
                onViewportChange({ startSeconds: coverageStartSeconds, endSeconds: durationSeconds })
              }
              return
            }
            // Enter/Space commit the previewed bucket as a lock.
            if ((event.key === 'Enter' || event.key === ' ') && onSelectIndex) {
              const lockable = hoverIndexRef.current ?? listPreviewIndex
              if (lockable != null) {
                event.preventDefault()
                if (!visibleRollups[lockable] || visibleRollups[lockable].missing) {
                  clearHoverPreview()
                  return
                }
                const fullIndex = fullIndexFromVisible(lockable) ?? lockable
                clearHoverPreview()
                // Already locked on this point: keep the pin's own bucket.
                if (lockable !== pinIndex) onSelectIndex(fullIndex)
              }
              return
            }
            if (onSelectIndex && n > 0) {
              // With nothing pointed at, the left arrow starts from the newest minute.
              const current = hoverIndexRef.current ?? pinIndex ?? listPreviewIndex ?? (event.key === 'ArrowLeft' ? n : 0)
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault()
                const direction = event.key === 'ArrowLeft' ? -1 : 1
                previewKeyboardIndex(current + direction, direction)
                return
              }
              if (event.key === 'Home' || event.key === 'End') {
                event.preventDefault()
                previewKeyboardIndex(event.key === 'Home' ? 0 : n - 1, event.key === 'Home' ? 1 : -1)
                return
              }
            }
            if (!onViewportChange || durationSeconds <= 0) return
            const currentDuration = internalViewport.endSeconds - internalViewport.startSeconds
            if (event.key === '+' || event.key === '=') {
              event.preventDefault()
              onViewportChange(zoomViewport({ viewport: internalViewport, zoomSeconds: Math.max(Math.min(MIN_VIEWPORT_SECONDS, Math.max(0, durationSeconds - coverageStartSeconds)), currentDuration / 1.5), durationSeconds, coverageStartSeconds }))
            } else if (event.key === '-') {
              event.preventDefault()
              onViewportChange(zoomViewport({ viewport: internalViewport, zoomSeconds: Math.min(Math.max(0, durationSeconds - coverageStartSeconds), currentDuration * 1.5), durationSeconds, coverageStartSeconds }))
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault()
              onViewportChange(panViewport(internalViewport, event.key === 'ArrowLeft' ? -60 : 60, durationSeconds, true, coverageStartSeconds))
            }
          }}
        />

        {playheadX != null ? (
          <g data-chart-playhead="true" pointerEvents="none" aria-hidden="true">
            <line className="pulse-chart-playhead" x1={playheadX} x2={playheadX} y1={crosshairTop} y2={crosshairBottom} />
          </g>
        ) : null}

        {/* Paint after the transparent scrubber so opted-in moment dots are
            actual interactive targets instead of being covered by the plot. */}
        {shownMomentMarkers.length > 0 ? (
          <g
            data-chart-moment-markers="true"
            aria-label="Top moment markers"
            className={markersClosing ? 'pulse-exit' : undefined}
            aria-hidden={markersClosing || undefined}
          >
            {shownMomentMarkers.map(({ marker, pin }) => {
              const active = marker.pinned || activeMomentMarkerKey === marker.key
              const presentation = chartMomentMarkerPresentation(active)
              const accessibleClock = formatMomentClock(marker.peak)
              // A pin's head sits on the top edge, a guide down to its minute.
              const head = pin ? { x: pin.x, y: 8 } : marker
              const tint = pin?.n ? '#ff4f8b' : '#a78bfa'
              // The face tile sits just above its spike and stays inside the chart.
              const face = pin ? null : marker.face
              const { faceX, faceY } = marker
              const reason = marker.peak.reasonLabel ?? marker.signal
              const leader = face ? ` · top emote ${face.name}` : ''
              const score = ` · score ${Math.round(marker.peak.score)}`
              return (
                <g
                  key={marker.key}
                  opacity={seriesFocusOpacity(focusedSeriesKey, marker.signal, 1)}
                  pointerEvents="none"
                >
                  {pin || presentation.showGuide ? (
                    <line
                      data-chart-moment-marker-guide="true"
                      data-chart-moment-marker-guide-state={active ? 'active' : 'resting'}
                      x1={marker.x}
                      x2={marker.x}
                      y1={pin ? 15 : crosshairTop}
                      y2={crosshairBottom}
                      stroke={pin ? tint : marker.color}
                      strokeWidth="1"
                      strokeDasharray={pin ? '2 2' : presentation.guideDasharray}
                      opacity={pin && !active ? 0.5 : presentation.guideOpacity}
                      pointerEvents="none"
                    />
                  ) : null}
                <g
                  data-chart-moment-marker="true"
                  data-chart-moment-marker-offset={marker.offsetSeconds}
                  data-chart-moment-marker-precision={marker.peak.precisionSeconds ?? undefined}
                  data-chart-moment-marker-state={active ? 'active' : 'resting'}
                  data-chart-pin={pin?.n || undefined}
                  role={onSelectIndex || onSelectMoment ? 'button' : undefined}
                  tabIndex={onSelectIndex || onSelectMoment ? 0 : undefined}
                  aria-label={`${pin?.n ? `#${pin.n} moment, ` : ''}${accessibleClock} ${reason}${leader}${score}`}
                  pointerEvents={onSelectIndex || onSelectMoment ? 'all' : 'none'}
                  style={{ cursor: onSelectIndex || onSelectMoment ? 'pointer' : 'default' }}
                  onMouseEnter={() => setActiveMomentMarkerKey(marker.key)}
                  onMouseLeave={() => setActiveMomentMarkerKey(current => current === marker.key ? null : current)}
                  onFocus={() => setActiveMomentMarkerKey(marker.key)}
                  onBlur={() => setActiveMomentMarkerKey(current => current === marker.key ? null : current)}
                  onClick={event => {
                    event.stopPropagation()
                    handlePeakMarkerClick(marker)
                  }}
                  onKeyDown={event => {
                    if ((!onSelectIndex && !onSelectMoment) || (event.key !== 'Enter' && event.key !== ' ')) return
                    event.preventDefault()
                    event.stopPropagation()
                    handlePeakMarkerClick(marker)
                  }}
                >
                  <title>{`${accessibleClock} · ${reason}${leader}${score}`}</title>
                  {pin ? (
                    <>
                      {head.x === marker.x ? null : <line x1={head.x} y1="12" x2={marker.x} y2="15" stroke={tint} />}
                      <circle cx={head.x} cy="8" r={pin.n ? 7 : active ? 4.5 : 3.5} fill={tint} stroke={active ? '#fff' : '#18181b'} strokeWidth="1.5" />
                      {pin.n ? <text x={head.x} y="10.8" fill="#fff" fontSize="8" fontWeight="800" textAnchor="middle">{pin.n}</text> : null}
                    </>
                  ) : null}
                  <circle
                    cx={pin ? head.x : faceX}
                    cy={pin ? head.y : faceY}
                    r={pin ? 9 : 12}
                    fill="transparent"
                    pointerEvents="all"
                  />
                  {pin ? null : (
                    <g
                      className="pulse-chart-spike-mark"
                      data-spike-symbol={face ? 'face' : marker.signal}
                      data-spike-emote={face?.name}
                      pointerEvents="none"
                    >
                      <rect
                        x={faceX - SPIKE_FACE_TILE / 2}
                        y={faceY - SPIKE_FACE_TILE / 2}
                        width={SPIKE_FACE_TILE}
                        height={SPIKE_FACE_TILE}
                        rx={6}
                        fill={CHART_THEME.background}
                        stroke={active ? marker.color : 'none'}
                        strokeWidth={1.5}
                      />
                      <foreignObject
                        x={faceX - SPIKE_FACE_SIZE / 2}
                        y={faceY - SPIKE_FACE_SIZE / 2}
                        width={SPIKE_FACE_SIZE}
                        height={SPIKE_FACE_SIZE}
                      >
                        {face ? (
                          <PulseEmoteImg
                            emote={face}
                            backendUrl={backendUrl}
                            width={SPIKE_FACE_SIZE}
                            height={SPIKE_FACE_SIZE}
                            eager
                          />
                        ) : (
                          // No emote in that minute: the line's own icon, as in Right now.
                          <LiveMetricIcon kind={marker.signal} size={SPIKE_FACE_SIZE} />
                        )}
                      </foreignObject>
                    </g>
                  )}
                </g>
              </g>
              )
            })}
          </g>
        ) : null}
      </svg>
    </div>
  )
}

// Memoized (Aug-16 pattern): parent poll renders must not reconcile the whole
// chart subtree; imperative hover already bypasses React for pointer chrome.
export const PulseOverviewChart = memo(PulseOverviewChartImpl)

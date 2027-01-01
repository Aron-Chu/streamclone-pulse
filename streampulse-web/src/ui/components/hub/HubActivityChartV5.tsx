/**
 * The hub activity card (L1, picked 30 Dec) on the shared SpChart core: the
 * heading and range, three numbers that choose the bars, the site and line key,
 * then the graph: Twitch stacked on Kick, one line over them, and the streamers
 * behind the busiest bars standing on them. The navigator sits under it.
 *
 * - Bars sit on the served bucket grid (`activity.bucketMinutes`, clock
 *   aligned); wider bars average whole buckets. No peak caps (F3).
 * - A bar click toggles the shared hub bucket selection (lib/hubBucketSelection);
 *   the card (U7) reads it. A 'latest' selection (Show on chart) pans to it.
 * - The chart bridge and the gesture flag are registered here.
 * - Per frame nothing renders: the chart, the navigator and the lanes follow
 *   the viewport store by direct writes; React commits only on settle.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Activity } from 'lucide-react'
import {
  SpChart,
  barAt,
  buildSpLevels,
  createSpHoverStore,
  createSpViewportStore,
  navOverview,
  spanBar,
  type SpChartHandle,
  type SpHit,
  type SpHoverStore,
  type SpLayer,
  type SpSelSlide,
  type SpSelection,
  type SpViewportStore,
} from '@streampulse/pulse-charts/spchart'
import { spMark } from '@streampulse/pulse-charts/perfMarks'
import type { HubActivityPoint, HubKickActivity, HubProviderCoverageMap, HubUsualPoint } from '../../../lib/publicHub'
import {
  activityBucketMs,
  assessViewerCoverage,
  chartActivityPoints,
  formatActivityWindowLabel,
  hasViewerSample,
  isViewerCoverageQualified,
  isMeasuredActivityPoint,
  maxConnectedGapMs,
  resolveHubActivityChartState,
} from '../../../lib/hubActivitySummary'
import { isAttestedActivityGap } from '../../../lib/hubActivityHonesty'
import { hubCardClock } from '../../../lib/hubBucketCardModel'
import {
  clearHubBucketSelection,
  escapeHubBucketSelection,
  hubBucketSelectionStore,
  selectHubBucket,
  setHubChartBridge,
  setHubGestureActive,
  toggleHubBucket,
} from '../../../lib/hubBucketSelection'
import { HUB_BAR_REST_MS, noteHubBarRest } from '../../../lib/hubLockWarmup'
import { EmptyState, Skeleton } from './primitives'
import { HubRangeMenu, type HubActivityRangeControl } from './HubRangeMenuV5'
import { HubChartNavigator, type HubChartNavigatorPreset } from './HubChartNavigator'
import { HubToggletip } from './d3/HubToggletip'
import { HubActivityKey, HubActivityLine } from './HubActivityKey'
import { HubActivityReadout, type HubReadoutLock } from './HubActivityReadout'
import { hubKickOnGrid } from './hubKickSeries'
import { hubMarkersLayer } from './HubActivityLayers'
import { hubBothSites, hubKickGap, hubLineChoices, hubLineFor, hubStack, type HubBarKey, type HubGap, type HubLineKey, type HubSites } from './hubStack'
import { hubBarsLayer, hubKickHatchLayer, hubLineLayer, hubPeopleLayer, type HubFacePerson } from './HubStackLayers'
import { buildHubActivitySpModel, type HubActivitySpModel } from './hubActivitySpModel'
import '../../charts/sp-chart.css'
import '../../charts/sp-navigator.css'
import './hub-activity-d3.css'

export type { HubActivityRangeOption, HubActivityRangeControl } from './HubRangeMenuV5'

export interface HubActivityMomentMarker {
  key: string
  bucketT: number
  /** Exact event time in ms when known — markers use this, not a neighboring bucket. */
  at?: number
  kind?: string
}

export interface HubActivityChartProps {
  points: HubActivityPoint[]
  windowMinutes: number
  channelCount: number
  /** Live pool size for chart copy (corpus-wide series, pool-sized roster). */
  poolSize?: number
  /** Current live-pool sum shown as a separate KPI; never used to fill history. */
  livePoolViewerSum?: number
  expectedBuckets?: number
  missingBuckets?: number
  coveragePct?: number
  /** Honest empty-state copy when the hub serves an attested gap / no activity. */
  emptyTitle?: string
  emptyDescription?: string
  /** Backend payload contract issue; do not render misleading chart geometry. */
  dataIssue?: string | null
  loading?: boolean
  footnote?: string
  /** The activity window seg (30m / 24h / 7d, plus an active URL-only window). */
  rangeControl?: HubActivityRangeControl
  /** Fresh breakouts mounted between the readout and the plot. */
  annotationLane?: ReactNode
  /** Unix ms of a bucket the page selected; selects it (source 'latest') and pans to it. */
  selectedBucketT?: number | null
  /** A bucket tied to a moment row (Show on chart); selected and panned to like selectedBucketT. */
  accentBucketT?: number | null
  /** Kept for the page's props; bar clicks write the shared hub bucket selection instead. */
  onBucketSelect?: (bucketT: number | null) => void
  /** Hover preview: the hovered bar's start (unix ms), or null. */
  onBucketHover?: (bucketT: number | null) => void
  /** Moment markers: one hairline tick per marker at the top of the plot. */
  momentMarkers?: HubActivityMomentMarker[]
  selectedMomentKey?: string | null
  onSelectMomentKey?: (key: string | null) => void
  /** Kept for the page's props (the d3 card draws provider lanes, not overlays). */
  showProviderOverlay?: boolean
  /** Aggregate provider-completeness assertion from the activity payload. */
  providerTotalsComplete?: boolean
  /** `activity.bucketMinutes` from the API: the finest bar. */
  bucketMinutes?: number | null
  /** `activity.providerCoverage` from the API: lower-bound flags for the lanes. */
  providerCoverage?: HubProviderCoverageMap | null
  /** Opens "How this is measured" (the (i) link). */
  onOpenMeasured?: () => void
  /** The settled bar size, for "How this is measured" (bucket and bar minutes). */
  onBarsChange?: (bars: HubActivityBars) => void
  /** A saved copy is on screen: the readout's rest time reads "Saved" (S1, 10-28). */
  saved?: boolean
  /** More plot layers, drawn after the faces and markers (the live wire's bar ring and arrival, VITE_PUBLIC_HUB_WIRE). Keep the array stable. */
  extraLayers?: readonly SpLayer[]
  /** Kick's counts for the same range, while the server sends them; without them the graph is Twitch only. */
  kickActivity?: HubKickActivity | null
  /** The streamers whose moments stand on the bars. Keep the array stable. */
  people?: readonly HubFacePerson[]
  /** Told of the place under the graph's times, where a picked bar's panel opens. */
  onBarSlot?: (slot: HTMLElement | null) => void
  /** The usual counts for the same hours, when the server sends them. */
  usualPoints?: readonly HubUsualPoint[] | null
}

/** The last bar's delay, its growth, and the figure at the line's end. */
const ENTRY_MS = 1300
const NOBODY: readonly HubFacePerson[] = []

export interface HubActivityBars {
  bucketMinutes: number
  levelMinutes: number
}

/** Phone layout (d3-v2 hub.html @media (max-width:719px)). */
const HUB_CHART_COMPACT_MQ = '(max-width: 719px)'
/** `large`: a plot wider than WIDE_PLOT, so a graph that fills a big screen does not turn into a strip. */
const PLOT_HEIGHT = { large: 440, wide: 340, compact: 270 } as const
const WIDE_PLOT = 1400
/** Room over the tallest bar for a face with its name. */
const FACE_ROOM = { wide: 88, compact: 78 } as const
const TICK_COLUMN = { wide: 68, compact: 44 } as const
/**
 * Narrowest view: two served buckets, prod's hub floor (ChartNavigator's
 * default, held by the wave-1 wheel matrix: "reached the zoom floor" <= 2).
 * The mockup's 60-min minSpan (d3-v2 hub.js) is not adopted: it would be an
 * unflagged behaviour change (plan §1.6), and Aron asked for deep re-bucketing.
 */
const MIN_VISIBLE_BUCKETS = 2
/** Marks the plot rows (SpChart's `.spc-plot`, the ancestor of every plot hit target) for specs and audits. */
const WHEEL_SURFACE_ATTR = 'data-hub-chart-wheel-surface'
/** About 50 bars across the graph (L1's 30-minute bars on a day), so a bar is wide enough to stand a face on. */
const barSlotPx = (plotWidth: number) => Math.max(5, Math.min(22, plotWidth / 60))
/** R5-8 (Aron 2026-10-15): the session page's sliding band marks the selected bar (190 ms; reduced motion jumps). */
const SEL_SLIDE: SpSelSlide = {}

function presetsForBucket(windowMinutes: number, pointCount: number, bucketMinutes: number): HubChartNavigatorPreset[] {
  const durations = windowMinutes <= 30
    ? [{ label: '5m', minutes: 5 }, { label: '15m', minutes: 15 }]
    : windowMinutes <= 24 * 60
      ? [{ label: '1h', minutes: 60 }, { label: '6h', minutes: 360 }, { label: '12h', minutes: 720 }]
      : [{ label: '6h', minutes: 360 }, { label: '1d', minutes: 1440 }, { label: '3d', minutes: 4320 }]
  const seen = new Set<number>()
  return durations.flatMap(({ label, minutes }) => {
    const presetPointCount = Math.max(2, Math.round(minutes / bucketMinutes))
    if (presetPointCount >= pointCount || seen.has(presetPointCount)) return []
    seen.add(presetPointCount)
    return [{ label, pointCount: presetPointCount }]
  })
}

export function hubNavigatorPresets(
  windowMinutes: number,
  pointCount: number,
): HubChartNavigatorPreset[] {
  const bucketMinutes = Math.max(1, activityBucketMs(windowMinutes) / 60_000)
  return presetsForBucket(windowMinutes, pointCount, bucketMinutes)
}

/** A viewer value is measured only when the backend attests a viewer rollup or
 * supplies a positive sample. Zero in an activity bucket is not a measured
 * zero; it is an unavailable sample and must remain visibly distinct. */
export function formatIncompleteCoveragePercent(
  pointCount: number,
  expectedBuckets: number,
): string {
  const expected = Math.max(0, Math.floor(expectedBuckets))
  const measured = Math.max(0, Math.floor(pointCount))
  if (expected === 0) return '0%'
  if (measured >= expected) return '100%'
  const pct = Math.floor(((measured / expected) * 100) * 10) / 10
  return `${pct.toFixed(1)}%`
}

/**
 * Display-only median filter for lower-confidence viewer trends. Hover values
 * and coverage-qualified peaks remain raw. Gaps and coverage-state boundaries
 * are hard stops, so smoothing cannot fabricate continuity.
 */
export function viewerTrendDisplayValues(
  source: HubActivityPoint[],
  windowMinutes: number,
): number[] {
  const maxGap = maxConnectedGapMs(windowMinutes)
  const sampled = source.map((point) => hasViewerSample(point) && !isAttestedActivityGap(point))
  const qualified = source.map(isViewerCoverageQualified)
  return source.map((point, index) => {
    if (!sampled[index]) return point.viewers
    // A gap elsewhere must not enable median filtering of verified peaks.
    if (qualified[index] && assessViewerCoverage(point).quality === 'complete') return point.viewers
    const previous = source[index - 1]
    const next = source[index + 1]
    if (
      !previous || !next || !sampled[index - 1] || !sampled[index + 1]
      || qualified[index - 1] !== qualified[index]
      || qualified[index + 1] !== qualified[index]
      || point.t - previous.t > maxGap
      || next.t - point.t > maxGap
    ) {
      return point.viewers
    }
    const values = [previous.viewers, point.viewers, next.viewers].sort((a, b) => a - b)
    return values[1] ?? point.viewers
  })
}

/* ---------- labels ---------- */

const SHORT_WINDOW_LABELS: Record<number, string> = {
  30: '30 min',
  1440: '24 h',
  10080: '7 days',
}

/** The heading's window: "24 h" (d3-v2 "Activity · last 24 h"), from the served window. */
export function hubActivityWindowShort(minutes: number): string {
  const known = SHORT_WINDOW_LABELS[minutes]
  if (known) return known
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`
  if (minutes % 1440 === 0) return `${minutes / 1440} days`
  if (minutes % 60 === 0) return `${minutes / 60} h`
  return formatActivityWindowLabel(minutes)
}

/** The chart's accessible window: "24 hours" (d3-v2 hub.js ariaLabel). */
export function hubActivityWindowLong(minutes: number): string {
  if (minutes === 1440) return '24 hours'
  if (minutes % 1440 === 0 && minutes > 1440) return `${minutes / 1440} days`
  return formatActivityWindowLabel(minutes)
}

export function hubActivityHeading(minutes: number): string {
  return `Activity · last ${hubActivityWindowShort(minutes)}`
}

export function hubActivityAriaLabel(minutes: number): string {
  return `Activity, last ${hubActivityWindowLong(minutes)}. Arrow keys move the cursor, plus and minus zoom, 0 resets, Enter selects a bucket. With a card open, left and right step; Escape closes.`
}

/** The (i) under "About this chart" (d3-v2 hub.js barText). */
export function hubActivityTip(bucketMinutes: number, step: number): string {
  return `Counts only the channels we track. Each bar covers ${bucketMinutes * Math.max(1, step)} minutes.`
}

/** The navigator's zoomed heading (d3-v2 shared.js spanLabel). */
export function hubSpanLabel(minutes: number): string {
  const m = Math.round(minutes)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h}h ${r}m` : `${h} h`
}

function navigatorTimeLabel(ms: number, windowMinutes: number): string {
  // A full day starts and ends on the same clock time, so 24 h and longer name the date too (screen-reader range only).
  if (windowMinutes < 24 * 60) return hubCardClock(ms)
  const date = new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' })
  return `${date} ${hubCardClock(ms)}`
}

/* ---------- hooks ---------- */

function readCompact(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(HUB_CHART_COMPACT_MQ).matches
}

function useHubChartCompact(): boolean {
  const [compact, setCompact] = useState(readCompact)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(HUB_CHART_COMPACT_MQ)
    const update = () => setCompact(query.matches)
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])
  return compact
}

const noSelection = () => hubBucketSelectionStore.getServerSnapshot()

type SpBarLevel = ReturnType<typeof buildSpLevels>[number]
/** The built level whose slot is `minutes` long (the settled level the chart reported), else the finest. */
function levelAt(levels: readonly SpBarLevel[], minutes: number): SpBarLevel | null {
  return levels.find((level) => Math.round(level.slotMs / 60_000) === Math.round(minutes)) ?? levels[0] ?? null
}

/* ---------- header ---------- */

interface TopProps {
  windowMinutes: number
  rangeControl?: HubActivityRangeControl
  /** The line's switch. */
  line?: ReactNode
  info?: ReactNode
  /** The numbers and the key. They name the box, so its heading is for a screen reader once they are there. */
  children?: ReactNode
}

function HubActivityTop({ windowMinutes, rangeControl, line, info, children }: TopProps) {
  return (
    <div className="hub-act-top hx-chart-summary" data-hub-activity-header="">
      <h2 className={children ? 'hv5-vh' : undefined} aria-label={hubActivityHeading(windowMinutes)}>Activity</h2>
      {children ? <div className="hub-act-read">{children}</div> : null}
      <div className="rh">
        {line}
        {rangeControl ? <HubRangeMenu control={rangeControl} /> : null}
        {info}
      </div>
    </div>
  )
}

/* ---------- navigator host ---------- */

interface NavigatorHostProps {
  model: HubActivitySpModel
  store: SpViewportStore
  windowMinutes: number
  minVisibleCount: number
  wheelSurfaceRef: RefObject<HTMLElement | null>
  wheelAnchor: () => Element | null
}

function HubActivityNavigator({ model, store, windowMinutes, minVisibleCount, wheelSurfaceRef, wheelAnchor }: NavigatorHostProps) {
  const target = useSyncExternalStore(store.subscribeTarget, store.getTarget, store.getTarget)
  const { startMs } = model.data
  const startLabel = navigatorTimeLabel(startMs + target.startIndex * model.bucketMs, windowMinutes)
  const endLabel = navigatorTimeLabel(startMs + (target.endIndex + 1) * model.bucketMs, windowMinutes)
  const visibleMinutes = (target.endIndex - target.startIndex + 1) * model.bucketMinutes
  const presets = useMemo(() => presetsForBucket(windowMinutes, model.count, model.bucketMinutes), [windowMinutes, model.count, model.bucketMinutes])
  const onReset = useCallback(() => store.setTarget({ startIndex: 0, endIndex: store.getCount() - 1 }, { animate: true }), [store])
  const phone = useHubChartCompact()
  const overview = useMemo(() => navOverview(model.data, phone ? 90 : 240), [model.data, phone])
  return (
    <HubChartNavigator
      variant="d3"
      overview={overview}
      viewportSource={store}
      pointCount={model.count}
      startIndex={target.startIndex}
      endIndex={target.endIndex}
      startLabel={startLabel}
      endLabel={endLabel}
      presets={presets}
      wheelSurfaceRef={wheelSurfaceRef}
      wheelAnchor={wheelAnchor}
      // Scroll zoom On: the wheel zooms over the graph at once, as on the session chart (Aron 10-09; again 1 Dec:
      // "you can't zoom in with scroll wheel"). A page scroll sweeping past keeps scrolling; at the full range the wheel down scrolls the page.
      minVisibleCount={minVisibleCount}
      onChange={noop}
      onReset={onReset}
      fullRangeLabel={`Last ${hubActivityWindowLong(windowMinutes)}`}
      zoomedRangeLabel={hubSpanLabel(visibleMinutes)}
      // The header already says how many minutes a bar covers, so the counts are for a screen reader only.
      unitLabel={`${model.bucketMinutes}-minute intervals in view`}
      readoutCount="screen-reader"
      // How to zoom and the wheel's switch stand behind an (i), and the small bar shows once the graph is zoomed (hub-activity-d3.css).
      infoDisclosure
    />
  )
}

function noop() {}

/* ---------- the ready card ---------- */

interface ReadyProps {
  /** The shown sites added up: what the bars, the line and the numbers read. */
  model: HubActivitySpModel
  /** Each site on its own, on the same bars. */
  twitch: HubActivitySpModel
  kick: HubActivitySpModel | null
  sites: HubSites
  onSites: (next: HubSites) => void
  people: readonly HubFacePerson[]
  onBarSlot?: (slot: HTMLElement | null) => void
  usualFor: (bars: HubBarKey) => ArrayLike<number> | null
  windowMinutes: number
  rangeControl?: HubActivityRangeControl
  annotationLane?: ReactNode
  externalBucketT: number | null
  onBucketHover?: (bucketT: number | null) => void
  momentMarkers?: HubActivityMomentMarker[]
  onOpenMeasured?: () => void
  onBarsChange?: (bars: HubActivityBars) => void
  saved?: boolean
  extraLayers?: readonly SpLayer[]
}

/** Where a picked bar's panel opens. The wheel scrolls the page over it, as over any other text. */
function BarSlot({ onSlot }: { onSlot: (slot: HTMLElement | null) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const slot = ref.current!
    const stop = (event: Event) => event.stopPropagation()
    slot.addEventListener('wheel', stop, { passive: true })
    onSlot(slot)
    return () => {
      slot.removeEventListener('wheel', stop)
      onSlot(null)
    }
  }, [onSlot])
  return <div ref={ref} className="hub-bar-slot" />
}

function HubActivityReady({ model, twitch, kick, sites, onSites, people, usualFor, windowMinutes, rangeControl, annotationLane, externalBucketT, onBucketHover, momentMarkers, onOpenMeasured, onBarsChange, saved = false, extraLayers, onBarSlot }: ReadyProps) {
  // Kick alone: the server keeps no viewers or streams for its bars, so the graph shows chat and emotes only and no bar opens.
  const kickOnly = !sites.twitch
  const compact = useHubChartCompact()
  const tickColumn = compact ? TICK_COLUMN.compact : TICK_COLUMN.wide
  const [pickedBars, setPickedBars] = useState<HubBarKey>('chat')
  const [pickedLine, setPickedLine] = useState<HubLineKey>('viewers')
  const hasViewers = model.peakViewers != null
  const bars: HubBarKey = pickedBars === 'viewers' && !hasViewers ? 'chat' : pickedBars
  const usual = useMemo(() => usualFor(bars), [usualFor, bars])
  const lines = useMemo(() => hubLineChoices(bars, { viewers: hasViewers, usual: usual != null }), [bars, hasViewers, usual])
  const line = hubLineFor(pickedLine, lines)
  const stack = useMemo(() => hubStack(model, bars, line, usual), [model, bars, line, usual])
  // Buckets per bar at the settled level (onLevel fires when it changes); a new bucket length keeps it.
  const [levelStep, setLevelStep] = useState(1)
  const levelMinutes = levelStep * model.bucketMinutes
  useEffect(() => {
    onBarsChange?.({ bucketMinutes: model.bucketMinutes, levelMinutes })
  }, [onBarsChange, model.bucketMinutes, levelMinutes])
  const chartRef = useRef<SpChartHandle>(null)
  const stackRef = useRef<HTMLDivElement>(null)
  /** Box-only hook with the exact plot box (PW x H): the wheel anchor and the bridge's bounds. */
  const plotBoxRef = useRef<HTMLDivElement>(null)
  const modelRef = useRef(model)
  modelRef.current = model
  // The chart's bar levels (the served grid, UTC-aligned, as SpChart builds them): the card's ‹ › stepper reads them.
  const levels = useMemo(
    () => buildSpLevels(model.data, 0, Math.max(1, Math.round((model.bucketMinutes * 60_000) / model.data.stepMs))),
    [model.data, model.bucketMinutes],
  )
  const levelsRef = useRef(levels)
  levelsRef.current = levels
  const levelMinutesRef = useRef(levelMinutes)
  levelMinutesRef.current = levelMinutes
  /** The bar before or after the one holding `ms` at the settled level (the mockup's step over chart.groups). */
  const stepFrom = useCallback((ms: number, dir: -1 | 1) => {
    const level = levelAt(levelsRef.current, levelMinutesRef.current)
    if (!level) return null
    const buckets = level.buckets
    let i = -1
    for (let k = 0; k < buckets.length && buckets[k]!.startMs <= ms; k += 1) i = k
    const inside = i >= 0 && ms < buckets[i]!.startMs + level.slotMs
    const next = buckets[dir > 0 ? i + 1 : inside ? i - 1 : i]
    const bar = next ? barAt(modelRef.current.data, level, next.from) : null
    return bar ? { t: bar.startMs, endT: bar.endMs, barMinutes: level.slotMs / 60_000 } : null
  }, [])

  const minVisibleCount = Math.min(MIN_VISIBLE_BUCKETS, model.count)
  const store = useMemo(
    () => createSpViewportStore({ count: model.count, minSpan: minVisibleCount - 1 }),
    // A new grid (window or bucket length) starts a new view; live growth uses setCount below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model.bucketMs, windowMinutes],
  )
  useEffect(() => () => store.destroy(), [store])
  useEffect(() => {
    store.setCount(model.count)
  }, [store, model.count])
  const hover: SpHoverStore = useMemo(createSpHoverStore, [])

  // Plot width: the stack's width minus the value-axis column (as spLayout).
  const [stackWidth, setStackWidth] = useState(0)
  useLayoutEffect(() => {
    const element = stackRef.current
    if (!element) return
    const read = () => setStackWidth(Math.round(element.clientWidth))
    read()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const plotWidth = stackWidth > 0 ? Math.max(40, stackWidth - tickColumn) : 0
  const plotHeight = PLOT_HEIGHT[compact ? 'compact' : plotWidth > WIDE_PLOT ? 'large' : 'wide']

  // The wheel-surface hook goes on the plot rows themselves (SpChart's `.spc-plot`),
  // so it contains the plot's hit targets: `closest('[data-hub-chart-wheel-surface]')`
  // from a wheel or pointer target over the plot finds it (wave-1 wheel matrix),
  // and hover/click on it land on the plot. Only an attribute; React never owns it.
  useLayoutEffect(() => {
    const plotRows = stackRef.current?.querySelector<HTMLElement>('.spc-plot')
    if (plotRows && !plotRows.hasAttribute(WHEEL_SURFACE_ATTR)) plotRows.setAttribute(WHEEL_SURFACE_ATTR, '')
  })

  // The settled view on the stack (specs and the bench compare it with the navigator).
  useLayoutEffect(() => {
    const write = (range: { startIndex: number; endIndex: number }) => {
      const element = stackRef.current
      if (!element) return
      element.setAttribute('data-hub-chart-viewport-start', String(range.startIndex))
      element.setAttribute('data-hub-chart-viewport-end', String(range.endIndex))
    }
    write(store.getTarget())
    return store.subscribeSettle(write)
  }, [store])

  // The gesture flag (idle work waits) and the wheel marks, from the store.
  useEffect(() => {
    const off = store.subscribeGesture((active: boolean) => {
      setHubGestureActive(active)
      spMark(active ? 'sp:wheel-start' : 'sp:wheel-settle')
    })
    return () => {
      off()
      setHubGestureActive(false)
    }
  }, [store])

  // The chart bridge for the card (U7) and Latest moments (U4).
  useEffect(() => {
    /** First and last sample of [startMs, endMs): the view's end is a sample it shows, not the one after it. */
    const samplesIn = (startMs: number, endMs: number) => {
      const { startMs: first, stepMs } = modelRef.current.data
      return [Math.round((startMs - first) / stepMs), Math.round((endMs - first) / stepMs) - 1] as const
    }
    const dispose = setHubChartBridge({
      subscribeFrame(listener) {
        const chart = chartRef.current
        if (chart) return chart.frame().subscribe(() => listener())
        return store.subscribeFrame(() => listener())
      },
      xOfMs(ms) {
        const chart = chartRef.current
        const width = chart?.layout()?.plotWidth ?? 0
        if (!chart || !(width > 0)) return null
        const x = chart.xOfMs(ms)
        return Number.isFinite(x) && x >= 0 && x <= width ? x : null
      },
      plotElement: () => plotBoxRef.current,
      stepBar: stepFrom,
      zoomToMs(startMs, endMs) {
        const [from, to] = samplesIn(startMs, endMs)
        if (to >= from) store.setTarget({ startIndex: Math.max(0, from), endIndex: Math.min(store.getCount() - 1, to) }, { animate: true })
      },
      canZoomToMs(startMs, endMs) {
        const [from, to] = samplesIn(startMs, endMs)
        const target = store.getTarget()
        return target.endIndex - target.startIndex > Math.max(MIN_VISIBLE_BUCKETS - 1, to - from)
      },
      focusPlot() {
        chartRef.current?.plotElement()?.focus({ preventScroll: true })
      },
      panToMs(ms) {
        const current = modelRef.current
        const index = Math.floor((ms - current.data.startMs) / current.bucketMs)
        if (!Number.isFinite(index)) return
        const target = store.getTarget()
        if (index >= target.startIndex && index <= target.endIndex) return
        const span = target.endIndex - target.startIndex
        const start = Math.max(0, Math.min(store.getCount() - 1 - span, Math.round(index - span / 2)))
        store.setTarget({ startIndex: start, endIndex: start + span }, { animate: true })
      },
    })
    return dispose
  }, [store, stepFrom])

  // The selection: bar highlight here, the card (U7) elsewhere, one store.
  const selection = useSyncExternalStore(hubBucketSelectionStore.subscribe, hubBucketSelectionStore.getSnapshot, noSelection).selection
  const selected: SpSelection | null = useMemo(
    () => (selection ? { startMs: selection.t, endMs: selection.endT, kind: 'bar' } : null),
    [selection],
  )
  // R1 (bar-lock board, 11-01): the readout holds the locked bar at rest, at the level it was locked at. A bar the
  // chart has no bar for (a gap picked by Show on chart) still holds the row, with its numbers not measured. A poll
  // that grows or trims the locked bar re-selects it below, and a lock that moves takes a keyboard or touch cursor
  // off its old bar, so the row and the lock always name the same bar.
  // Trimmer: a dragged range holds the row with its own averages
  const [range, setRange] = useState<{ startMs: number; endMs: number } | null>(null)
  const locked: HubReadoutLock | null = useMemo(() => {
    if (range) return { ...range, bar: spanBar(model.data, range.startMs, range.endMs), range: true }
    if (!selection) return null
    const level = levelAt(levels, selection.barMinutes)
    const slot = level?.buckets.find((b) => b.startMs <= selection.t && selection.t < b.startMs + level.slotMs)
    const bar = level && slot ? barAt(model.data, level, slot.from) : null
    return { startMs: selection.t, endMs: selection.endT, bar: bar && bar.startMs === selection.t ? bar : null }
  }, [range, selection, levels, model.data])

  // Show on chart (a page-picked bucket): select it as 'latest'; the pan follows below.
  useEffect(() => {
    if (externalBucketT == null) return
    const current = modelRef.current
    selectHubBucket({ t: externalBucketT, endT: externalBucketT + current.bucketMs, barMinutes: current.bucketMinutes, source: 'latest' })
  }, [externalBucketT])

  // A 'latest' selection pans the chart to it (span kept).
  useEffect(() => {
    // Starts empty so a 'latest' selection made before this effect subscribed still pans.
    let previous: ReturnType<typeof hubBucketSelectionStore.getSnapshot>['selection'] = null
    const follow = () => {
      const next = hubBucketSelectionStore.getSnapshot().selection
      if (next && next !== previous && next.source === 'latest') {
        const current = modelRef.current
        const index = Math.floor((next.t - current.data.startMs) / current.bucketMs)
        const target = store.getTarget()
        if (index < target.startIndex || index > target.endIndex) {
          const span = target.endIndex - target.startIndex
          const start = Math.max(0, Math.min(store.getCount() - 1 - span, Math.round(index - span / 2)))
          store.setTarget({ startIndex: start, endIndex: start + span }, { animate: true })
        }
      }
      previous = next
    }
    follow()
    return hubBucketSelectionStore.subscribe(follow)
  }, [store])

  // Hover preview for the page (only when it asks).
  useEffect(() => {
    if (!onBucketHover) return
    let last: number | null = null
    return hover.subscribe(() => {
      const t = hover.get()?.bar?.startMs ?? null
      if (t === last) return
      last = t
      onBucketHover(t)
    })
  }, [hover, onBucketHover])

  // A bar the pointer or keyboard cursor rests on for 250 ms: the page reads its busiest chats before the click (L1, 11-02).
  useEffect(() => {
    if (kickOnly) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let last: string | null = null
    const off = hover.subscribe(() => {
      const bar = hover.get()?.bar ?? null
      const key = bar ? `${bar.startMs}|${bar.endMs}` : null
      if (key === last) return
      last = key
      clearTimeout(timer)
      if (bar) timer = setTimeout(() => noteHubBarRest({ t: bar.startMs, endT: bar.endMs }), HUB_BAR_REST_MS)
    })
    return () => {
      clearTimeout(timer)
      off()
    }
  }, [hover, kickOnly])

  const onBarClick = useCallback((hit: SpHit) => {
    const bar = hit.bar
    if (!bar) return
    toggleHubBucket({ t: bar.startMs, endT: bar.endMs, barMinutes: hit.levelMinutes, source: hit.source === 'keyboard' ? 'keyboard' : 'bar' })
  }, [])
  const onClearRange = useCallback(() => {
    chartRef.current?.clearRange()
    chartRef.current?.plotElement()?.focus({ preventScroll: true })
  }, [])
  const onEscape = useCallback(() => {
    escapeHubBucketSelection()
  }, [])
  const onLevel = useCallback((minutes: number) => setLevelStep(Math.max(1, Math.round(minutes / modelRef.current.bucketMinutes))), [])

  // The lock follows the bar that holds it at the settled level: a new level re-selects that bar (the mockup's
  // onLevel), and a poll that grows the newest bar or trims the oldest re-selects its new bounds, so the card, the
  // band and the readout always describe a bar the chart draws. A poll's re-select is no page pick: it never pans.
  useEffect(() => {
    const selection = hubBucketSelectionStore.getSnapshot().selection
    const level = levelAt(levels, levelMinutes)
    if (!selection || !level) return
    const minutes = level.slotMs / 60_000
    const sameLevel = Math.round(minutes) === Math.round(selection.barMinutes)
    const hit = level.buckets.find((b) => b.startMs + level.slotMs > selection.t && b.startMs < selection.endT)
    const bar = hit ? barAt(modelRef.current.data, level, hit.from) : null
    if (!bar || (sameLevel && bar.startMs === selection.t && bar.endMs === selection.endT)) return
    const source = sameLevel && selection.source === 'latest' ? 'bar' : selection.source
    selectHubBucket({ ...selection, t: bar.startMs, endT: bar.endMs, barMinutes: minutes, source })
  }, [levels, levelMinutes])

  // A lock that moves (‹ ›, ←/→ while locked, Clear, Esc) takes a keyboard or touch cursor off the bar it was left on,
  // so the readout shows the lock at rest, or Now. Zoom in counts: the lock keeps its start and gets shorter, and a tap's
  // line and time would stay in the middle of the old bar. A pointer keeps its hover: it is still over the plot.
  useEffect(() => hubBucketSelectionStore.subscribe(() => {
    const hit = hover.get()
    if (!hit || hit.source === 'pointer') return
    const selection = hubBucketSelectionStore.getSnapshot().selection
    if (!selection || hit.bar?.startMs !== selection.t || hit.bar.endMs !== selection.endT) hover.set(null)
  }), [hover])

  // With a card open, left and right on the plot step to the next bar (the mockup's card keys); otherwise they move the cursor.
  const onPlotKeyCapture = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const selection = hubBucketSelectionStore.getSnapshot().selection
    if (!selection || event.target !== chartRef.current?.plotElement()) return
    event.preventDefault()
    event.stopPropagation()
    const next = stepFrom(selection.t, event.key === 'ArrowLeft' ? -1 : 1)
    if (next) selectHubBucket({ ...next, source: 'keyboard' })
  }, [stepFrom])

  const heldRange = locked?.bar ? { from: locked.bar.fromIndex, to: locked.bar.toIndex } : null
  const kickGap = useMemo(() => (kick && sites.kick ? hubKickGap(twitch, kick) : { gap: null, since: null }), [kick, sites.kick, twitch])
  // To the missing hours: the view moves there and the first bar that missed the most of it is picked, so the hatch and "not counted" are on screen.
  const onGap = useCallback((gap: HubGap) => {
    const level = levelAt(levelsRef.current, levelMinutesRef.current)
    const missed = (b: { startMs: number }) => Math.min(b.startMs + level!.slotMs, gap.endMs) - Math.max(b.startMs, gap.startMs)
    const bucket = level?.buckets.reduce<(typeof level.buckets)[number] | null>((best, b) => (missed(b) > (best ? missed(best) : 0) ? b : best), null)
    const bar = level && bucket ? barAt(modelRef.current.data, level, bucket.from) : null
    if (level && bar) selectHubBucket({ t: bar.startMs, endT: bar.endMs, barMinutes: level.slotMs / 60_000, source: 'latest' })
  }, [])

  const markerInputs = useMemo(
    () => (momentMarkers ?? []).map((marker) => ({ key: marker.key, ms: marker.at ?? marker.bucketT })).filter((marker) => Number.isFinite(marker.ms)),
    [momentMarkers],
  )
  // The chart's own levels for what the bars show (chat, emotes or viewers, the shown sites added up).
  const barLevels = useMemo(
    () => buildSpLevels(stack.data, 0, Math.max(1, Math.round((model.bucketMinutes * 60_000) / model.data.stepMs))),
    [stack.data, model.bucketMinutes, model.data.stepMs],
  )
  const pickedSpan = useMemo(() => (locked ? { startMs: locked.startMs, endMs: locked.endMs } : null), [locked?.startMs, locked?.endMs]) // eslint-disable-line react-hooks/exhaustive-deps
  // Faces are for chat and emotes bars: a moment is a chat peak, not a viewer peak.
  const shownPeople = kickOnly || bars === 'viewers' ? NOBODY : people
  const layers = useMemo(
    () => [
      hubBarsLayer({ levels: barLevels, kick: sites.kick ? kick : null, sites, bars, picked: pickedSpan, people: shownPeople }),
      sites.twitch && sites.kick && kick && bars !== 'viewers' ? hubKickHatchLayer(levels, kick) : null,
      line !== 'off' && stack.line ? hubLineLayer({ levels: barLevels, real: stack.line, latest: model.latest?.index ?? null, line, coverage: model.data.coverage, hover, picked: pickedSpan }) : null,
      hubPeopleLayer(barLevels, shownPeople, pickedSpan),
      hubMarkersLayer(markerInputs),
      ...(extraLayers ?? []),
    ].filter((layer): layer is SpLayer => layer != null),
    [barLevels, levels, kick, sites, bars, line, stack.line, model.data.coverage, model.latest?.index, hover, pickedSpan, shownPeople, markerInputs, extraLayers],
  )
  const chartSeries = useMemo(() => ({ chat: true, emotes: false, viewers: false, overlay: line !== 'off' }), [line])
  const wheelAnchor = useCallback(() => plotBoxRef.current, [])
  const barOptions = useMemo(() => ({ tolerance: 0.85, minSlotPx: barSlotPx(plotWidth) }), [plotWidth])

  // The entry plays when the graph is first drawn and when its bars or line change, never on a poll, a zoom or a pick.
  const entry = useRef<{ bars: HubBarKey; line: HubLineKey; n: number } | null>(null)
  useLayoutEffect(() => {
    const stackEl = stackRef.current
    const last = entry.current
    if (!stackEl || (last && last.bars === bars && last.line === line)) return
    const n = (last?.n ?? 1) + 1
    stackEl.dataset.enter = `${last && last.bars === bars ? 'line' : 'bars'}${n % 2}`
    entry.current = { bars, line, n }
    setTimeout(() => { if (entry.current?.n === n) delete stackEl.dataset.enter }, ENTRY_MS)
  }, [bars, line])

  // The wheel zooms over the graph only (plot, time axis, navigator): over the header
  // and readout it scrolls the page (Aron 2026-10-15).
  const navigator = (
    <>
      {onBarSlot ? <BarSlot onSlot={onBarSlot} /> : null}
      <HubActivityNavigator
        model={model}
        store={store}
        windowMinutes={windowMinutes}
        minVisibleCount={minVisibleCount}
        wheelSurfaceRef={stackRef}
        wheelAnchor={wheelAnchor}
      />
    </>
  )

  return (
    <>
      <HubActivityTop
        windowMinutes={windowMinutes}
        rangeControl={rangeControl}
        line={<HubActivityLine line={line} lines={lines} onLine={setPickedLine} />}
        info={<span className="hub-act-info"><HubToggletip label="About this chart" tip={hubActivityTip(model.bucketMinutes, levelStep)} onOpenMeasured={onOpenMeasured} /></span>}
      >
        <HubActivityReadout model={model} kick={sites.twitch && sites.kick ? kick : null} hover={hover} bars={bars} onBars={setPickedBars} noViewers={kickOnly} usual={line === 'usual' ? usual : null} saved={saved} locked={locked} onClearRange={onClearRange} />
        <HubActivityKey twitch={twitch} kick={kick} sites={sites} onSites={onSites} bars={bars} line={line} hover={hover} held={heldRange} gap={kickGap.gap} since={kickGap.since} onGap={onGap} />
      </HubActivityTop>
      {annotationLane}
      <div ref={stackRef} className="hx-plot-stack hub-act-stack" data-hub-chart-state="ready" data-hub-bars={bars} data-hub-line={line} data-hub-chart-wheel-zone="" onKeyDownCapture={onPlotKeyCapture}>
        <SpChart
          ref={chartRef}
          data={stack.data}
          viewport={store}
          hover={hover}
          series={chartSeries}
          barOptions={barOptions}
          fixedLevelMinutes={model.bucketMinutes}
          plotHeight={plotHeight}
          ratesHead={FACE_ROOM[compact ? 'compact' : 'wide']}
          dimOutside={false}
          density="hub"
          tickColumnPx={tickColumn}
          alignMs={0}
          ariaLabel={`${kickOnly ? 'Kick. ' : ''}${hubActivityAriaLabel(windowMinutes)}${sites.kick && kick && bars !== 'viewers' ? ` Green line shows Kick ${bars === 'chat' ? 'messages' : 'emotes'} per minute.` : ''}`}
          selected={selected}
          selSlide={SEL_SLIDE}
          layers={layers}
          navigator={navigator}
          onBarClick={kickOnly ? undefined : onBarClick}
          onLevel={onLevel}
          onEscape={onEscape}
          dragPick="always"
          onRangeStart={clearHubBucketSelection}
          onRange={setRange}
        />
        {/* Box-only hooks: the exact plot box (bridge bounds, wheel anchor) and the time-axis row. */}
        <div
          ref={plotBoxRef}
          className="hub-act-hook"
          data-hub-plot-box=""
          aria-hidden="true"
          style={{ top: 0, width: plotWidth, height: plotHeight }}
        />
        <div className="hub-act-hook hx-axis" aria-hidden="true" style={{ top: plotHeight, width: plotWidth, height: 22 }} />
      </div>
    </>
  )
}

/* ---------- states ---------- */

function StateBox({ state, className, children }: { state: string; className?: string; children: ReactNode }) {
  return (
    <div className={`hx-chart-state hub-act-state${className ? ` ${className}` : ''}`} data-hub-chart-state={state} role="status" aria-live="polite">
      {children}
    </div>
  )
}

export function HubActivityChart({
  points,
  windowMinutes,
  livePoolViewerSum,
  emptyTitle,
  emptyDescription,
  dataIssue,
  loading,
  rangeControl,
  annotationLane,
  selectedBucketT,
  accentBucketT,
  onBucketHover,
  momentMarkers,
  bucketMinutes,
  providerCoverage,
  onOpenMeasured,
  onBarsChange,
  saved,
  extraLayers,
  kickActivity,
  people = NOBODY,
  onBarSlot,
  usualPoints,
}: HubActivityChartProps) {
  // A new window drops the selection (it belongs to the old grid); so does leaving the page.
  const windowRef = useRef(windowMinutes)
  useEffect(() => {
    if (windowRef.current === windowMinutes) return
    windowRef.current = windowMinutes
    clearHubBucketSelection()
  }, [windowMinutes])
  useEffect(() => () => clearHubBucketSelection(), [])

  const chartState = useMemo(
    () => (points.length < 2 ? 'unmeasured' : resolveHubActivityChartState(chartActivityPoints(points, windowMinutes, undefined, livePoolViewerSum))),
    [points, windowMinutes, livePoolViewerSum],
  )
  const model = useMemo(
    () => (chartState === 'ready' ? buildHubActivitySpModel(points, windowMinutes, { bucketMinutes, providerCoverage }) : null),
    [chartState, points, windowMinutes, bucketMinutes, providerCoverage],
  )
  // Kick on the same bars as the graph; none when the server sends none, or counts it on other bars.
  const kickPoints = useMemo(() => (model && kickActivity ? hubKickOnGrid(points, kickActivity, model.bucketMinutes) : null), [model, kickActivity, points])
  const kick = useMemo(
    () => (kickPoints && model ? buildHubActivitySpModel(kickPoints, windowMinutes, { bucketMinutes: model.bucketMinutes }) : null),
    [kickPoints, model, windowMinutes],
  )
  const [picked, setPicked] = useState<HubSites>({ twitch: true, kick: true })
  const sites = useMemo<HubSites>(() => (kick ? picked : { twitch: true, kick: false }), [kick, picked])
  const kickOnly = !sites.twitch
  const shown = useMemo(() => {
    if (!model || !kick || !kickPoints || !sites.kick) return model
    if (!sites.twitch) return kick
    return buildHubActivitySpModel(hubBothSites(points, kickPoints), windowMinutes, { bucketMinutes: model.bucketMinutes, providerCoverage })
  }, [model, kick, kickPoints, sites, points, windowMinutes, providerCoverage])
  const onSites = useCallback((next: HubSites) => {
    // a locked bar's card lists Twitch streams
    if (!next.twitch) clearHubBucketSelection()
    setPicked(next)
  }, [])
  // Usual is on offer only when every site in the bars has it: a part of the bar must not be compared with the whole.
  const kickUsual = kickActivity?.usual
  const usualFor = useCallback((bars: HubBarKey): ArrayLike<number> | null => {
    if (!model) return null
    const from = [sites.twitch ? usualPoints ?? null : undefined, sites.kick && bars !== 'viewers' ? kickUsual ?? null : undefined].filter((list) => list !== undefined)
    if (!from.length || from.some((list) => !list?.length)) return null
    const maps = from.map((list) => ({ kick: list === kickUsual, at: new Map(list!.map((point) => [point.t, point])) }))
    const values = Float64Array.from({ length: model.count }, (_, i) => {
      let sum = 0
      // a bar Kick was not counted on is Twitch's alone, and so is its usual
      for (const map of maps) if (!map.kick || !sites.twitch || kick?.data.coverage[i] !== 2) sum += map.at.get(model.data.startMs + i * model.bucketMs)?.[bars] ?? Number.NaN
      return bars === 'viewers' ? sum : sum / model.bucketMinutes
    })
    return values.some((value) => value > 0) ? values : null
  }, [usualPoints, kickUsual, model, kick, sites])
  const header = <HubActivityTop windowMinutes={windowMinutes} rangeControl={rangeControl} />

  if (loading) {
    return (
      <>
        {header}
        {annotationLane}
        <StateBox state="loading" className="hx-chart-state--loading hub-act-state--loading">
          Loading measured activity…
        </StateBox>
        <div className="hub-act-skeleton" aria-hidden="true" style={{ display: 'flex', alignItems: 'flex-end', gap: 5, height: 220, marginTop: '0.7rem' }}>
          {Array.from({ length: 24 }).map((_, i) => (
            <Skeleton key={i} width={10} height={`${30 + ((i * 37) % 60)}%`} radius="3px" style={{ flex: 1 }} />
          ))}
        </div>
      </>
    )
  }

  if (points.length < 2) {
    return (
      <>
        {header}
        {annotationLane}
        <StateBox state="unmeasured">
          <EmptyState icon={<Activity aria-hidden="true" />}>
            {emptyTitle ? (
              <>
                <strong>{emptyTitle}</strong>
                {emptyDescription ? <> — {emptyDescription}</> : null}
              </>
            ) : (
              'Waiting for live activity — the chart draws once channels start sending chat and emotes.'
            )}
          </EmptyState>
        </StateBox>
      </>
    )
  }

  if (dataIssue) {
    return (
      <>
        {header}
        {annotationLane}
        <StateBox state="unavailable">
          <EmptyState icon={<Activity aria-hidden="true" />}>
            <strong>This chart can’t be shown right now</strong> — its times don’t match the range you picked. It comes back when they do.
          </EmptyState>
        </StateBox>
      </>
    )
  }

  if (chartState !== 'ready' || !model || !shown) {
    const state = chartState === 'ready' ? 'unmeasured' : chartState
    const title = state === 'unmeasured' ? emptyTitle ?? 'No measured activity in this window' : 'Measured activity is quiet'
    const description = state === 'unmeasured'
      ? emptyDescription ?? 'No viewers, chat or emotes were recorded in this window.'
      : 'We counted this window, and viewers, chat and emotes were all zero.'
    return (
      <>
        {header}
        {annotationLane}
        <StateBox state={state}>
          <EmptyState icon={<Activity aria-hidden="true" />}>
            <strong>{title}</strong> — {description}
          </EmptyState>
        </StateBox>
      </>
    )
  }

  return (
    <HubActivityReady
      model={shown}
      twitch={model}
      kick={kick}
      sites={sites}
      onSites={onSites}
      people={people}
      onBarSlot={onBarSlot}
      usualFor={usualFor}
      windowMinutes={windowMinutes}
      rangeControl={rangeControl}
      annotationLane={annotationLane}
      externalBucketT={kickOnly ? null : selectedBucketT ?? accentBucketT ?? null}
      onBucketHover={onBucketHover}
      momentMarkers={kickOnly ? undefined : momentMarkers}
      onOpenMeasured={onOpenMeasured}
      onBarsChange={onBarsChange}
      saved={saved}
      extraLayers={kickOnly ? undefined : extraLayers}
    />
  )
}

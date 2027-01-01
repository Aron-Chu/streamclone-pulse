import { SPARKLINE_MAX_POINTS, formatMomentOffset } from '@streampulse/pulse-core'
import { CHART_THEME, emoteChartColor, emoteChartDash } from './chartTheme.ts'
import type { ExtensionEmote, ExtensionRollup, PulseCoverage, PulsePayload } from '../shared/messages.ts'
import {
  fullHistoryActivationKey,
  hasValidatedFullHistory,
  type FullHistoryActivation,
} from '../shared/fullHistoryAuth.ts'
import { chartBucketRanges } from './extensionChartPoints.ts'

export const MAX_PAST_STREAM_ROWS = 3
export const CHAT_INSPECTOR_EMOTE_LIMIT = 8
export const MAX_PLOTTED_EMOTES = 6
/** Emotes listed in Plot on chart picker; plotting remains capped at MAX_PLOTTED_EMOTES. */
export const PLOT_PICKER_EMOTE_LIMIT = 24

export function toggleEmotePlotKeys(
  keys: string[],
  emoteKey: string,
  max = MAX_PLOTTED_EMOTES,
): string[] {
  if (keys.includes(emoteKey)) {
    return keys.filter(key => key !== emoteKey)
  }
  if (keys.length >= max) return keys
  return [...keys, emoteKey]
}

/** Activity of an emote series inside the active chart window. */
export type EmoteWindowActivity = 'loading' | 'none' | 'active'

/**
 * Plottable only when at least one non-missing minute in `rollups` has a non-zero
 * count for this emote. Distinguishes loading (no usable minutes yet) from confirmed none.
 */
export function emoteActivityInRollups(
  rollups: ExtensionRollup[],
  emote: ExtensionEmote,
  options?: { loading?: boolean },
): EmoteWindowActivity {
  if (options?.loading) return 'loading'
  if (rollups.length === 0) return 'loading'
  const hasUsableMinute = rollups.some(rollup => !rollup.missing)
  if (!hasUsableMinute) return 'loading'

  const index = getEmoteCountIndex(rollups)
  const series = index.get(emoteSelectionKey(emote))
  if (series?.some(value => value > 0)) return 'active'
  for (const rollup of rollups) {
    if (rollup.missing) continue
    if (emoteCountAtRollup(rollup, emote) > 0) return 'active'
  }
  return 'none'
}

/** Drop selections whose series is unavailable in the current chart window. */
export function pruneUnavailableEmoteSelections(
  keys: string[],
  catalog: ExtensionEmote[],
  rollups: ExtensionRollup[],
  options?: { loading?: boolean },
): string[] {
  if (keys.length === 0) return keys
  if (options?.loading || rollups.length === 0) return keys
  const hasUsableMinute = rollups.some(rollup => !rollup.missing)
  if (!hasUsableMinute) return keys

  return keys.filter(key => {
    const emote = catalog.find(item => emoteSelectionKey(item) === key)
    if (!emote) return false
    return emoteActivityInRollups(rollups, emote) === 'active'
  })
}

export function overlaySeriesAxisMax(
  values: Array<number | null>,
  normalizePerSeries: boolean,
  sharedMax: number,
): number {
  if (!normalizePerSeries) return sharedMax
  const numeric = values.filter((value): value is number => value != null && value > 0)
  return Math.max(maxSeriesValue(numeric), 1)
}

export const EMOTE_OVERLAY_PALETTE = CHART_THEME.perEmotePalette

export function emoteOverlayColor(index: number): string {
  return emoteChartColor(index)
}

export interface ActivityAxis {
  min: number
  max: number
}

export function activityAxisBounds(seriesValues: number[][]): ActivityAxis {
  const visible: number[] = []
  for (const values of seriesValues) {
    for (const value of values) {
      if (value > 0) visible.push(value)
    }
  }
  if (visible.length === 0) return { min: 0, max: 1 }
  const visibleMin = Math.min(...visible)
  const visibleMax = Math.max(...visible)
  const span = Math.max(0, visibleMax - visibleMin)
  const pad = span > 0 ? span * 0.05 : Math.max(1, visibleMax * 0.08)
  const fitMin = span > 0 ? Math.max(0, Math.floor(visibleMin - pad)) : 0
  const fitMax = Math.max(fitMin + 1, Math.ceil(visibleMax + pad))
  return { min: fitMin, max: fitMax }
}

/** Shared trace lane scale anchored at zero (sidebar / thin lanes). */
export function activityAxisBoundsFromZero(seriesValues: number[][]): ActivityAxis {
  const axis = activityAxisBounds(seriesValues)
  return { min: 0, max: axis.max }
}

export function maxSeriesValue(values: number[]): number {
  return values.reduce((max, value) => Math.max(max, value), 0)
}

export const FULL_TIMELINE_MAX_POINTS = 480

export type RollupWindow = 'recent' | 'full'
export type ChartTimelineWindow = '15m' | '30m' | '60m' | '2h' | '4h' | 'full'

/**
 * Fresh extension charts open on the complete stream. A saved user range is
 * restored only after settings hydration; it must not change the fresh-load
 * default shared by live, VOD, and offline recap surfaces.
 */
export const DEFAULT_CHART_TIMELINE_WINDOW = 'full' as const satisfies ChartTimelineWindow

export const CHART_TIMELINE_WINDOWS: readonly ChartTimelineWindow[] = ['15m', '30m', '60m', '2h', '4h', 'full']

export const CHART_WINDOW_OPTIONS: ReadonlyArray<{ value: ChartTimelineWindow; label: string }> = [
  { value: '15m', label: '15 min' },
  { value: '30m', label: '30 min' },
  { value: '60m', label: '1 hour' },
  { value: '2h', label: '2 hours' },
  { value: '4h', label: '4 hours' },
  { value: 'full', label: 'Full stream' },
]

export const CHART_WINDOW_SECONDS: Record<Exclude<ChartTimelineWindow, 'full'>, number> = {
  '15m': 15 * 60,
  '30m': 30 * 60,
  '60m': 60 * 60,
  '2h': 2 * 60 * 60,
  '4h': 4 * 60 * 60,
}

function filterChartRollups(rollups: ExtensionRollup[] | undefined): ExtensionRollup[] {
  return (rollups ?? []).filter(rollup => !rollup.missing)
}

export function chartWindowNeedsFullFetch(
  window: ChartTimelineWindow,
  payload?: PulsePayload,
  currentOffsetSeconds = 0,
  activation?: FullHistoryActivation,
): boolean {
  if (window !== '2h' && window !== '4h' && window !== 'full') return false
  if (payload && hasValidatedFullHistory(payload, activation)) {
    return false
  }

  if (!payload || currentOffsetSeconds <= 0) {
    return window === 'full'
  }

  const recent = filterChartRollups(payload.rollups)
  if (recent.length === 0) return true

  const windowSeconds =
    window === 'full' ? currentOffsetSeconds : CHART_WINDOW_SECONDS[window]
  const needFrom = Math.max(0, currentOffsetSeconds - windowSeconds)
  const earliestRecent = recent[0]?.offsetSeconds ?? currentOffsetSeconds
  return earliestRecent > needFrom + 90
}

/**
 * Default BFF polls tail-trim fullRollups to FULL_TIMELINE_MAX_POINTS (480) minutes.
 * Long streams look "complete" but drop the opening ~ (duration - 480) minutes.
 */
export function fullRollupsMissingStreamPrefix(
  payload: PulsePayload | null | undefined,
  activation?: FullHistoryActivation,
): boolean {
  if (!payload?.fullRollups?.length || !hasValidatedFullHistory(payload, activation)) return true
  const full = payload.fullRollups
  const current = Math.max(0, payload.currentOffsetSeconds ?? 0)
  if (current <= FULL_TIMELINE_MAX_POINTS * 60) return false

  const first = full[0]?.offsetSeconds ?? 0
  const coverageStart = resolvePayloadCoverageStartOffset(payload)
  if (first <= coverageStart + FULL_CHART_STREAM_START_TOLERANCE_SEC) return false

  const expectedTailStart = Math.max(0, current - FULL_TIMELINE_MAX_POINTS * 60)
  const toleranceSec = 20 * 60
  return first >= expectedTailStart - toleranceSec
}

export function chartTimelineWindowLabel(window: ChartTimelineWindow): string {
  if (window === '15m') return '15 min'
  if (window === '30m') return '30 min'
  if (window === '60m') return '60 min'
  if (window === '2h') return '2 hours'
  if (window === '4h') return '4 hours'
  return 'Full'
}

export function chartTimelineWindowHeader(window: ChartTimelineWindow, hasFullRollups: boolean): string {
  if (window === 'full' && hasFullRollups) return 'Chat activity (full stream)'
  if (window === 'full') return 'Chat activity · waiting for the first minute'
  return `Chat activity (${chartTimelineWindowLabel(window)})`
}

function chartWindowSeconds(window: ChartTimelineWindow): number {
  if (window === '15m') return 15 * 60
  if (window === '30m') return 30 * 60
  if (window === '60m') return 60 * 60
  if (window === '2h') return 2 * 60 * 60
  if (window === '4h') return 4 * 60 * 60
  return Number.POSITIVE_INFINITY
}

function rollupSource(payload: PulsePayload, window: RollupWindow): ExtensionRollup[] {
  if (window === 'full' && (payload.fullRollups?.length ?? 0) > 0) {
    return payload.fullRollups ?? []
  }
  if (payload.rollups.length > 0) return payload.rollups
  return payload.fullRollups ?? []
}

export function chatSeriesFromRollups(rollups: ExtensionRollup[]): number[] {
  return rollups.map(rollup => Math.max(0, rollup.chatCount ?? 0))
}

/** The fields the emote average reads; raw backend minutes and chart minutes both carry them. */
type EmoteAverageMinute = Partial<Pick<
  ExtensionRollup,
  'missing' | 'unrecorded' | 'finalized' | 'viewerSamples' | 'chatCount' | 'totalEmoteCount' | 'sevenTvEmoteCount'
>>

/**
 * Average emote uses over the last N finished minutes: the same minutes the
 * chat average uses, so a quiet minute counts as 0 instead of being skipped.
 * A minute that left its emote count out is unknown and is left out.
 * Pass raw minutes (extensionRollupsForDerivation), never the chart's merged
 * buckets: on a long Full stream one bucket holds several minutes.
 * One decimal, like the chat average.
 */
export function emoteAveragesFromRollups(
  rollups: readonly EmoteAverageMinute[],
  windowMinutes = 5,
): { totalPerMin: number; sevenTvPerMin: number; minutes: number } {
  const completed = rollups.filter(r => {
    if (r.missing || r.unrecorded) return false
    if (typeof r.finalized === 'boolean') return r.finalized
    return (r.viewerSamples ?? 0) > 0 || (r.chatCount ?? 0) > 0 || (r.totalEmoteCount ?? 0) > 0 || (r.sevenTvEmoteCount ?? 0) > 0
  })
  const slice = completed.slice(-windowMinutes).filter(r =>
    Number.isFinite(r.totalEmoteCount ?? r.sevenTvEmoteCount),
  )
  if (slice.length === 0) {
    return { totalPerMin: 0, sevenTvPerMin: 0, minutes: 0 }
  }
  let total = 0
  let sevenTv = 0
  for (const rollup of slice) {
    total += Math.max(0, rollup.totalEmoteCount ?? rollup.sevenTvEmoteCount ?? 0)
    sevenTv += Math.max(0, rollup.sevenTvEmoteCount ?? 0)
  }
  const minutes = slice.length
  return {
    totalPerMin: Math.round((total / minutes) * 10) / 10,
    sevenTvPerMin: Math.round((sevenTv / minutes) * 10) / 10,
    minutes,
  }
}

/** Sum of 7TV emote uses across chart rollups (stream window). */
export function streamSevenTvTotal(rollups: ExtensionRollup[]): number {
  return rollups.reduce((sum, rollup) => sum + Math.max(0, rollup.sevenTvEmoteCount ?? 0), 0)
}

export function rollupSeries(payload: PulsePayload, window: RollupWindow = 'recent'): ExtensionRollup[] {
  const source = rollupSource(payload, window)
  const filtered = source.filter(rollup => {
    if (rollup.missing) return false
    if (window === 'full') return true
    // A finalized quiet bucket is real timeline coverage. Keep it so the
    // recent chart can render an honest flat segment instead of skipping the
    // minute and making the stream look stalled.
    if (rollup.finalized === true) return true
    return (
      (rollup.chatCount ?? 0) > 0
      || (rollup.totalEmoteCount ?? 0) > 0
      || (rollup.sevenTvEmoteCount ?? 0) > 0
      || (rollup.topEmotes?.length ?? 0) > 0
    )
  })
  // Full history stays whole. densifyRollupsForTimeline already caps the Full
  // chart at FULL_TIMELINE_MAX_POINTS buckets; trimming the source here dropped
  // every minute before the last 8h of a long stream.
  return window === 'full' ? filtered : filtered.slice(-SPARKLINE_MAX_POINTS)
}

/** Chart rollups: prefer full-stream payload whenever the backend sends it. */
export function chartRollupSeries(
  payload: PulsePayload,
  activation?: FullHistoryActivation,
): ExtensionRollup[] {
  return rollupSeries(payload, hasFullTimelineRollups(payload, activation) ? 'full' : 'recent')
}

/** Zero-fill / bucket sparse full-stream rollups so the chart spans stream start → now. */
function mergeTopEmotesAcrossMinutes(emoteLists: ExtensionEmote[][]): ExtensionEmote[] | undefined {
  if (emoteLists.length === 0) return undefined
  const totals = new Map<string, ExtensionEmote>()
  for (const emotes of emoteLists) {
    for (const emote of emotes) {
      const key = emoteSelectionKey(emote)
      const existing = totals.get(key)
      if (existing) {
        totals.set(key, { ...existing, count: existing.count + Math.max(0, emote.count ?? 0) })
      } else {
        totals.set(key, { ...emote, count: Math.max(0, emote.count ?? 0) })
      }
    }
  }
  if (totals.size === 0) return undefined
  return [...totals.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, CHAT_INSPECTOR_EMOTE_LIMIT)
}

/** Matches backend coverageStartToleranceSec and resolvePulseLiveAccess. */
export const FULL_CHART_STREAM_START_TOLERANCE_SEC = 120

export function resolveFullChartDensifyFromOffset(
  _payload: PulsePayload,
  _raw: ExtensionRollup[],
  _coverageStartOffsetSeconds?: number,
): number {
  return 0
}

export function resolvePayloadCoverageStartOffset(
  payload: Pick<PulsePayload, 'coverageStartOffsetSeconds' | 'coverage'>,
  override?: number,
): number {
  return Math.max(
    0,
    override
      ?? payload.coverageStartOffsetSeconds
      ?? payload.coverage?.coverageStartOffsetSeconds
      ?? 0,
  )
}

/**
 * Resolve the chart/rail domain start from the coverage contract.
 *
 * A stream can be tracked from 00:00 while chat/emote rollups do not become
 * non-empty until much later. The first non-empty rollup is therefore an
 * activity hint, never a coverage boundary. Keeping this distinction in one
 * helper prevents the chart and its position rail from disagreeing about the
 * beginning of a fully covered stream.
 */
export function resolveChartCoverageStartSeconds(
  payload: Pick<PulsePayload, 'coverageStartOffsetSeconds' | 'coverage'>,
  override?: number,
  firstRollupOffsetSeconds?: number,
): number {
  const coverage = payload.coverage
  if (coverage?.trackedFromStart || coverage?.hasFullStreamCoverage) return 0

  const explicitStart = resolvePayloadCoverageStartOffset(payload, override)
  if (hasMissingPrefixFromStreamStart(coverage)) {
    return explicitStart > 0
      ? explicitStart
      : Math.max(0, firstRollupOffsetSeconds ?? 0)
  }

  // Legacy payloads without a coverage contract can still provide an
  // explicit start. Do not infer a missing prefix from the first quiet bucket.
  return explicitStart
}

/** True when backend reports a missing prefix from 00:00 (joined mid-stream), not a quiet opening. */
export function hasMissingPrefixFromStreamStart(coverage?: PulseCoverage | null): boolean {
  if (!coverage) return false
  if (coverage.hasFullStreamCoverage || coverage.trackedFromStart) return false
  const coverageStart = Math.max(0, coverage.coverageStartOffsetSeconds ?? 0)
  if (coverageStart <= FULL_CHART_STREAM_START_TOLERANCE_SEC) return false
  const ranges = coverage.missingRanges ?? []
  if (
    ranges.some(
      range =>
        range.fromOffsetSeconds <= FULL_CHART_STREAM_START_TOLERANCE_SEC
        && range.toOffsetSeconds >= coverageStart - 60,
    )
  ) {
    return true
  }
  if (coverage.state === 'missing_ranges_detected') {
    return true
  }
  // Late join without explicit missingRanges: a large coverage start implies 00:00 was not tracked.
  return coverageStart >= 15 * 60
}

export function densifyRollupsForTimeline(
  rollups: ExtensionRollup[],
  options: {
    fromOffset: number
    toOffset: number
    maxPoints: number
    missingRanges?: PulseCoverage['missingRanges']
    missingBeforeOffset?: number
  },
): ExtensionRollup[] {
  const { fromOffset, toOffset, maxPoints, missingRanges = [], missingBeforeOffset = 0 } = options
  if (rollups.length === 0 || toOffset <= fromOffset || maxPoints < 2) {
    return rollups
  }

  const orderedRollups = [...rollups]
    .filter(rollup => rollup.offsetSeconds >= fromOffset && rollup.offsetSeconds <= toOffset)
    .sort((left, right) => left.offsetSeconds - right.offsetSeconds)
  if (orderedRollups.length === 0) return rollups

  const byOffset = new Map<number, ExtensionRollup>()
  for (const rollup of orderedRollups) byOffset.set(rollup.offsetSeconds, rollup)

  // Hosted rollups are minute buckets relative to stream activation, not
  // necessarily wall-clock multiples of 60. xQc, for example, is normally
  // 00:00, 00:01:21, 00:02:21, ... with one initial 00:00 bucket. Exact
  // lookups against a :00 grid silently converted every later real bucket to
  // zero. Use the dominant phase for synthetic timeline positions while
  // retaining every real offset (including a one-off opening bucket).
  const minutePhase = (() => {
    const counts = new Map<number, number>()
    for (const rollup of orderedRollups) {
      const phase = ((Math.trunc(rollup.offsetSeconds) % 60) + 60) % 60
      counts.set(phase, (counts.get(phase) ?? 0) + 1)
    }
    let bestPhase = 0
    let bestCount = -1
    for (const [phase, count] of counts) {
      if (count > bestCount) {
        bestPhase = phase
        bestCount = count
      }
    }
    return bestPhase
  })()

  const phaseAlignedStart = fromOffset + (
    (minutePhase - ((Math.trunc(fromOffset) % 60) + 60) % 60 + 60) % 60
  )

  const isMissingOffset = (offsetSeconds: number): boolean => offsetSeconds < missingBeforeOffset
    || missingRanges.some(range => (
      offsetSeconds >= range.fromOffsetSeconds && offsetSeconds < range.toOffsetSeconds
    ))

  // A filled-in minute had no record: coverage may call it missing, and
  // otherwise it is still not a measured zero (`unrecorded`).
  const syntheticRollup = (offsetSeconds: number): ExtensionRollup => {
    const missing = isMissingOffset(offsetSeconds)
    return { offsetSeconds, chatCount: 0, sevenTvEmoteCount: 0, missing, ...(missing ? {} : { unrecorded: true }) }
  }

  const step = 60
  const totalMinutes = Math.floor((toOffset - fromOffset) / step) + 1
  if (totalMinutes <= maxPoints) {
    const offsets = new Set<number>(orderedRollups.map(rollup => rollup.offsetSeconds))
    for (let off = phaseAlignedStart; off <= toOffset; off += step) offsets.add(off)
    return [...offsets]
      .sort((left, right) => left - right)
      .map(offset => byOffset.get(offset) ?? syntheticRollup(offset))
  }

  const bucketMinutes = totalMinutes / maxPoints
  const out: ExtensionRollup[] = []
  // Buckets are contiguous and orderedRollups is sorted, so one cursor walks
  // every minute once (a per-bucket filter was O(buckets x minutes)).
  let cursor = 0
  for (let i = 0; i < maxPoints; i += 1) {
    const bucketStart = fromOffset + Math.floor(i * bucketMinutes) * step
    const bucketEnd = fromOffset + Math.floor((i + 1) * bucketMinutes) * step
    let chatSum = 0
    let sevenTvSum = 0
    let totalEmoteSum = 0
    let viewerSum = 0
    let viewerSamples = 0
    let missingMinutes = 0
    let bucketRollupCount = 0
    const bucketTopEmotes: ExtensionEmote[][] = []
    for (; cursor < orderedRollups.length; cursor += 1) {
      const rollup = orderedRollups[cursor]!
      // The last bucket also takes the closing minute (<= toOffset).
      if (i < maxPoints - 1 && rollup.offsetSeconds >= bucketEnd) break
      bucketRollupCount += 1
      chatSum += rollup.chatCount ?? 0
      sevenTvSum += rollup.sevenTvEmoteCount ?? 0
      totalEmoteSum += rollup.totalEmoteCount ?? rollup.sevenTvEmoteCount ?? 0
      const viewerCount = typeof rollup.viewerCount === 'number'
        && Number.isFinite(rollup.viewerCount)
        && rollup.viewerCount >= 0
        ? rollup.viewerCount
        : (rollup.viewerSamples ?? 0) > 0
          ? 0
          : undefined
      if (viewerCount !== undefined) {
        // viewerCount is already the minute's mean, so weight it by its samples
        // (adding it once against a 2-sample divisor halved the bucket).
        const samples = Math.max(1, rollup.viewerSamples ?? 0)
        viewerSum += viewerCount * samples
        viewerSamples += samples
      }
      if (rollup.topEmotes?.length) bucketTopEmotes.push(rollup.topEmotes)
    }
    for (let off = bucketStart; off < bucketEnd; off += step) {
      if (isMissingOffset(off)) missingMinutes += 1
    }
    const minutesInBucket = Math.max(1, Math.floor((bucketEnd - bucketStart) / step))
    const provenMinutesInBucket = Math.max(0, minutesInBucket - missingMinutes)
    if (provenMinutesInBucket === 0 || bucketRollupCount === 0) {
      out.push({
        offsetSeconds: bucketStart,
        chatCount: 0,
        sevenTvEmoteCount: 0,
        missing: true,
      })
      continue
    }
    out.push({
      offsetSeconds: bucketStart,
      chatCount: Math.round(chatSum / provenMinutesInBucket),
      sevenTvEmoteCount: Math.round(sevenTvSum / provenMinutesInBucket),
      totalEmoteCount: totalEmoteSum > 0 ? Math.round(totalEmoteSum / provenMinutesInBucket) : undefined,
      viewerCount: viewerSamples > 0 ? Math.round(viewerSum / viewerSamples) : undefined,
      viewerSamples: viewerSamples > 0 ? viewerSamples : undefined,
      topEmotes: mergeTopEmotesAcrossMinutes(bucketTopEmotes),
    })
  }
  return out
}

type PrepareChartRollupsCache = {
  payload: PulsePayload
  chartWindow: ChartTimelineWindow
  currentOffsetSeconds: number
  coverageStartOffsetSeconds: number | undefined
  activationKey: string
  result: ExtensionRollup[]
}

let prepareChartRollupsCache: PrepareChartRollupsCache | null = null

/** Overlay the recurring recent poll onto a retained Full-history snapshot. */
export function mergeRecentRollupTail(
  fullRollups: ExtensionRollup[],
  recentRollups: ExtensionRollup[],
): ExtensionRollup[] {
  if (recentRollups.length === 0) return fullRollups
  const merged = [...fullRollups]
  for (const recent of recentRollups) {
    if (recent.missing || !Number.isFinite(recent.offsetSeconds)) continue
    let index = merged.findIndex(rollup => rollup.offsetSeconds === recent.offsetSeconds)
    if (index < 0) {
      index = merged.findIndex(rollup => Math.abs(rollup.offsetSeconds - recent.offsetSeconds) <= 45)
    }
    if (index < 0) {
      merged.push(recent)
      continue
    }
    const offsetSeconds = merged[index]!.offsetSeconds
    merged[index] = { ...merged[index], ...recent, offsetSeconds, missing: false }
  }
  return merged.sort((left, right) => left.offsetSeconds - right.offsetSeconds)
}

/**
 * Polls carry the last hour only, so a panel left open for longer would have a
 * hole between the Full history it loaded and that hour. Each new minute brings
 * the whole hour in, which also settles minutes kept while still counting.
 */
export function keepPolledMinutes(fullHistory: PulsePayload, poll: PulsePayload): PulsePayload {
  const full = fullHistory.fullRollups
  if (!full?.length || fullHistory.streamId !== poll.streamId || fullHistory.vodId !== poll.vodId) return fullHistory
  const last = full[full.length - 1]!.offsetSeconds
  if (!poll.rollups.some(rollup => !rollup.missing && rollup.offsetSeconds > last + 45)) return fullHistory
  return { ...fullHistory, fullRollups: mergeRecentRollupTail(full, poll.rollups) }
}

export function prepareChartRollups(
  payload: PulsePayload,
  options: {
    chartWindow: ChartTimelineWindow
    currentOffsetSeconds: number
    /** Coverage remains missing before this offset, but Full still spans from 00:00. */
    coverageStartOffsetSeconds?: number
    /** Full data is usable only for the current stream/VOD activation. */
    activation?: FullHistoryActivation
  },
): ExtensionRollup[] {
  const activationKey = options.activation ? fullHistoryActivationKey(options.activation) : ''
  const cache = prepareChartRollupsCache
  if (
    cache
    && cache.payload === payload
    && cache.chartWindow === options.chartWindow
    && cache.currentOffsetSeconds === options.currentOffsetSeconds
    && cache.coverageStartOffsetSeconds === options.coverageStartOffsetSeconds
    && cache.activationKey === activationKey
  ) {
    return cache.result
  }

  const hasFull = hasFullTimelineRollups(payload, options.activation)
  // A Full request is optional enrichment. Keep the recent tail on screen while
  // it is loading, fails, or is rejected as belonging to another activation.
  const useFullSource = hasFull
  const raw = useFullSource
    ? mergeRecentRollupTail(rollupSeries(payload, 'full'), payload.rollups)
    : rollupSeries(payload, 'recent')
  let result: ExtensionRollup[]
  const lastOffset = raw.length > 0 ? raw[raw.length - 1]!.offsetSeconds : 0
  const toOffset = Math.max(options.currentOffsetSeconds, lastOffset)
  if (options.chartWindow === 'full' && !hasFull) {
    result = densifyRollupsForTimeline(raw, {
      fromOffset: 0,
      toOffset,
      maxPoints: SPARKLINE_MAX_POINTS,
      missingRanges: payload.coverage?.missingRanges,
      missingBeforeOffset: raw[0]?.offsetSeconds ?? toOffset,
    })
  } else if (!hasFull) {
    const fromOffset = Math.max(0, toOffset - chartWindowSeconds(options.chartWindow))
    const windowed = raw.filter(
      rollup => rollup.offsetSeconds >= fromOffset && rollup.offsetSeconds <= toOffset,
    )
    // Keep latest rollups visible when the window filter is empty but tracking has data.
    const source = windowed.length > 0 ? windowed : raw
    result = source.slice(-chartMaxPoints(payload, options.chartWindow))
  } else if (toOffset <= 60) {
    result = raw
  } else {
    // Validated full history keeps the complete source domain for every range;
    // the chart viewport implements the 15m/30m/60m/2h/4h presets. Zoomed
    // ranges get an uncapped one-minute grid, so a tracking hole is a run of
    // missing minutes (blank lines, no-data band, gap notice, as in Full)
    // rather than index-spaced points that join straight across it.
    const coverageStart = resolvePayloadCoverageStartOffset(payload, options.coverageStartOffsetSeconds)
    result = densifyRollupsForTimeline(raw, {
      fromOffset: resolveFullChartDensifyFromOffset(payload, raw, options.coverageStartOffsetSeconds),
      toOffset,
      maxPoints: options.chartWindow === 'full' ? FULL_TIMELINE_MAX_POINTS : Infinity,
      missingRanges: payload.coverage?.missingRanges,
      missingBeforeOffset: hasMissingPrefixFromStreamStart(payload.coverage)
        || (!payload.coverage && coverageStart > FULL_CHART_STREAM_START_TOLERANCE_SEC)
        ? coverageStart
        : 0,
    })
  }

  prepareChartRollupsCache = {
    payload,
    chartWindow: options.chartWindow,
    currentOffsetSeconds: options.currentOffsetSeconds,
    coverageStartOffsetSeconds: options.coverageStartOffsetSeconds,
    activationKey,
    result,
  }
  return result
}

export function chartAlignFromStart(_payload: PulsePayload, _window: ChartTimelineWindow = '60m'): boolean {
  return true
}

export function findRollupIndexByOffset(
  offsets: readonly number[],
  targetOffsetSeconds: number,
  toleranceSeconds = 90,
): number | null {
  if (offsets.length === 0 || !Number.isFinite(targetOffsetSeconds)) return null
  let bestIndex = 0
  let bestDistance = Number.POSITIVE_INFINITY
  for (let i = 0; i < offsets.length; i += 1) {
    const offset = offsets[i]
    if (offset == null) continue
    const distance = Math.abs(offset - targetOffsetSeconds)
    if (distance < bestDistance) {
      bestDistance = distance
      bestIndex = i
    }
  }
  return bestDistance <= toleranceSeconds ? bestIndex : null
}

/** Map backend peak offsets to visible chart bar indices (deduped, score order preserved). */
export function mapPeakOffsetsToChartIndices(
  peakOffsets: readonly number[],
  chartOffsets: readonly number[],
  toleranceSeconds = 90,
): number[] {
  const seen = new Set<number>()
  const indices: number[] = []
  for (const offset of peakOffsets) {
    const index = findRollupIndexByOffset(chartOffsets, offset, toleranceSeconds)
    if (index != null && !seen.has(index)) {
      seen.add(index)
      indices.push(index)
    }
  }
  return indices
}

function estimateBucketWidthSeconds(chartOffsets: readonly number[]): number {
  if (chartOffsets.length < 2) return 60
  return Math.max(60, chartOffsets[1]! - chartOffsets[0]!)
}

/** Map a stream offset to a densified chart bucket index. */
export function findBucketIndexForOffset(
  chartOffsets: readonly number[],
  targetOffsetSeconds: number,
): number | null {
  if (chartOffsets.length === 0 || !Number.isFinite(targetOffsetSeconds)) return null
  const bucketWidth = estimateBucketWidthSeconds(chartOffsets)
  for (let i = 0; i < chartOffsets.length; i += 1) {
    const start = chartOffsets[i]!
    const next = chartOffsets[i + 1]
    const end = next ?? start + bucketWidth
    if (targetOffsetSeconds >= start && targetOffsetSeconds < end) return i
  }
  // One bucket of slack after the end covers a live chart that lags its newest
  // peak. Anything later is not on this chart: pinning it to the last bucket
  // showed that minute's numbers under another moment's time.
  const last = chartOffsets.length - 1
  const lastStart = chartOffsets[last]!
  return targetOffsetSeconds >= lastStart && targetOffsetSeconds < lastStart + 2 * bucketWidth ? last : null
}

/** Bucket-aware peak mapping for full-stream densified charts. */
export function mapPeakOffsetsToBucketedChartIndices(
  peakOffsets: readonly number[],
  chartOffsets: readonly number[],
  chatSeries?: readonly number[],
): number[] {
  const seen = new Set<number>()
  const indices: number[] = []
  for (const offset of peakOffsets) {
    const index = findBucketIndexForOffset(chartOffsets, offset)
    if (index == null || seen.has(index)) continue
    if (chatSeries && index < chatSeries.length && (chatSeries[index] ?? 0) <= 0) continue
    seen.add(index)
    indices.push(index)
  }
  return indices
}

export function findChartIndexByOffset(
  chartOffsets: readonly number[],
  targetOffsetSeconds: number,
  options?: { bucketed?: boolean; toleranceSeconds?: number },
): number | null {
  if (options?.bucketed) {
    return findBucketIndexForOffset(chartOffsets, targetOffsetSeconds)
  }
  return findRollupIndexByOffset(chartOffsets, targetOffsetSeconds, options?.toleranceSeconds ?? 90)
}

export function chartMaxPoints(
  payload: PulsePayload,
  window: ChartTimelineWindow = '30m',
  activation?: FullHistoryActivation,
): number {
  if (window === '15m') return 15
  if (window === '30m') return 30
  if (window === '60m') return SPARKLINE_MAX_POINTS
  if (window === '2h') return 120
  if (window === '4h') return 240
  return hasFullTimelineRollups(payload, activation) ? FULL_TIMELINE_MAX_POINTS : SPARKLINE_MAX_POINTS
}

export function chartEmptyMessage(options: {
  rollupCount: number
  /** Visible count after viewport filtering; defaults to the source count. */
  visibleRollupCount?: number
  chartWindow: ChartTimelineWindow
  hasFullRollups: boolean
  confidence: string
  currentOffsetSeconds: number
  awaitingFullRollups?: boolean
}): string {
  const {
    rollupCount,
    visibleRollupCount = rollupCount,
    chartWindow,
    hasFullRollups,
    confidence,
    currentOffsetSeconds,
    awaitingFullRollups = false,
  } = options
  const fullTimelineRequested = chartWindow === 'full'
  if (awaitingFullRollups) {
    return 'Loading the full stream from StreamPulse…'
  }
  if (visibleRollupCount >= 1) return ''
  if (rollupCount >= 1) {
    return 'Chart data is available outside this view. Reset or move the chart window to the covered range.'
  }
  if (confidence === 'Waiting for first minute') {
    return 'Collecting the first minute of chat. The graph appears here on its own.'
  }
  if (fullTimelineRequested && !hasFullRollups && currentOffsetSeconds > 120) {
    return 'No chat data for this stream yet. Tracking may have started late or paused.'
  }
  return 'No chat activity in the recent window yet.'
}

/**
 * Largest real hole between covered minutes — surfaces when chat coverage
 * dropped mid-stream. A hole is a run of `missing` rollups (missingRanges and
 * empty Full buckets are flagged by densify) or, for raw minute rollups only,
 * minutes more than 120s apart. Pass `bucketed` for prepared chart rollups:
 * Full buckets are 4-5 minutes apart on streams over ~16h, which is spacing,
 * not missing data. A missing opening is the coverage-start hint's job.
 */
export function describeRollupGap(rollups: ExtensionRollup[], bucketed = false): string | null {
  let from = 0
  let to = 0
  let coveredEnd: number | null = null
  let holeStart: number | null = null
  for (const { offsetSeconds, missing } of rollups) {
    if (missing) {
      if (coveredEnd != null) holeStart ??= offsetSeconds
      continue
    }
    const start = holeStart ?? (bucketed ? offsetSeconds : coveredEnd ?? offsetSeconds)
    if (offsetSeconds - start > to - from) {
      from = start
      to = offsetSeconds
    }
    coveredEnd = offsetSeconds + 60
    holeStart = null
  }
  if (to - from <= 60) return null
  return `Missing chat data from ${formatMomentOffset(from)} to ${formatMomentOffset(to)}`
}

export function plottedCoverageLabel(rollups: ExtensionRollup[]): string {
  const proven = rollups.filter(rollup => !rollup.missing)
  if (proven.length === 0) return 'Waiting for tracked rollups'
  const first = proven[0]!.offsetSeconds
  const last = proven[proven.length - 1]!.offsetSeconds + 60
  return `Plotted ${formatMomentOffset(first)}–${formatMomentOffset(last)}`
}

export function hasFullTimelineRollups(
  payload: PulsePayload | null | undefined,
  activation?: FullHistoryActivation,
): boolean {
  return hasValidatedFullHistory(payload, activation)
}

export function isSevenTvProvider(provider?: string): boolean {
  const value = provider?.trim().toLowerCase() ?? ''
  return value === '7tv' || value === 'seventv'
}

export function emoteSelectionKey(emote: Pick<ExtensionEmote, 'id' | 'name' | 'provider'>): string {
  const provider = isSevenTvProvider(emote.provider) ? 'seventv' : (emote.provider ?? 'seventv')
  const id = emote.id?.trim() || emote.name
  return `${provider}:${id}:${emote.name}`
}

/** Per-emote count series indexed by rollup minute — avoids rescanning topEmotes per trace. */
export type EmoteCountIndex = Map<string, number[]>

const emoteCountIndexCache = new WeakMap<ExtensionRollup[], EmoteCountIndex>()

export function buildEmoteCountIndex(rollups: ExtensionRollup[]): EmoteCountIndex {
  const index: EmoteCountIndex = new Map()
  const n = rollups.length
  for (let i = 0; i < n; i += 1) {
    const top = rollups[i]?.topEmotes
    if (!top?.length) continue
    for (const emote of top) {
      const key = emoteSelectionKey(emote)
      let series = index.get(key)
      if (!series) {
        series = new Array(n).fill(0)
        index.set(key, series)
      }
      series[i] = Math.max(0, emote.count ?? 0)
    }
  }
  return index
}

export function getEmoteCountIndex(rollups: ExtensionRollup[]): EmoteCountIndex {
  const cached = emoteCountIndexCache.get(rollups)
  if (cached) return cached
  const built = buildEmoteCountIndex(rollups)
  emoteCountIndexCache.set(rollups, built)
  return built
}

export function sevenTvEmotesFromRollup(rollup: ExtensionRollup): ExtensionEmote[] {
  return (rollup.topEmotes ?? []).filter(emote => isSevenTvProvider(emote.provider))
}

export function emoteCountAtRollup(rollup: ExtensionRollup, emote: ExtensionEmote): number {
  const targetKey = emoteSelectionKey(emote)
  for (const top of rollup.topEmotes ?? []) {
    if (emoteSelectionKey(top) === targetKey) {
      return Math.max(0, top.count ?? 0)
    }
  }
  return 0
}

export function buildSelectedEmoteSeries(rollups: ExtensionRollup[], emote: ExtensionEmote): number[] {
  const index = getEmoteCountIndex(rollups)
  const series = index.get(emoteSelectionKey(emote))
  if (series) return series.slice()
  return rollups.map(() => 0)
}

/** Sum emote counts per downsample bucket so trace lines stay smooth on long streams. */
export function buildBucketedEmoteSeries(
  fullRollups: ExtensionRollup[],
  displayRollups: ExtensionRollup[],
  emote: ExtensionEmote,
  countIndex?: EmoteCountIndex,
): number[] {
  if (fullRollups.length === 0) return []
  if (fullRollups.length === displayRollups.length) {
    if (countIndex) {
      const series = countIndex.get(emoteSelectionKey(emote))
      return series ? series.slice() : fullRollups.map(() => 0)
    }
    return buildSelectedEmoteSeries(fullRollups, emote)
  }
  const ranges = chartBucketRanges(fullRollups, displayRollups.length)
  if (ranges.length !== displayRollups.length) {
    return buildSelectedEmoteSeries(displayRollups, emote)
  }
  const index = countIndex ?? getEmoteCountIndex(fullRollups)
  const series = index.get(emoteSelectionKey(emote))
  if (!series) return displayRollups.map(() => 0)
  return ranges.map(({ start, end }) => {
    let sum = 0
    for (let i = start; i < end; i += 1) {
      sum += series[i] ?? 0
    }
    return sum
  })
}

export function aggregateChartEmotes(
  rollups: ExtensionRollup[],
  limit = CHAT_INSPECTOR_EMOTE_LIMIT,
): ExtensionEmote[] {
  const totals = new Map<string, ExtensionEmote>()
  for (const rollup of rollups) {
    for (const emote of rollup.topEmotes ?? []) {
      const key = emoteSelectionKey(emote)
      const existing = totals.get(key)
      if (existing) {
        totals.set(key, { ...existing, count: existing.count + Math.max(0, emote.count ?? 0) })
      } else {
        totals.set(key, { ...emote, count: Math.max(0, emote.count ?? 0) })
      }
    }
  }
  return [...totals.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit)
}

/** @deprecated use aggregateChartEmotes */
export const aggregateSevenTvEmotes = aggregateChartEmotes

export function sparklineIndexFromClick(
  clientX: number,
  canvasRect: DOMRect,
  pointCount: number,
  maxPoints: number = SPARKLINE_MAX_POINTS,
  alignFromStart = false,
): number {
  if (pointCount <= 0) return 0
  const width = Math.max(1, canvasRect.width)
  const x = Math.min(Math.max(0, clientX - canvasRect.left), width)
  const effectiveMax = alignFromStart ? pointCount : maxPoints
  const step = width / Math.max(1, effectiveMax - 1)
  const offset = alignFromStart ? 0 : maxPoints - pointCount
  const raw = Math.round(x / step) - offset
  return Math.min(pointCount - 1, Math.max(0, raw))
}

export interface EmoteOverlaySeries {
  key: string
  label: string
  color: string
  values: number[]
  primary?: boolean
  dashed?: boolean
  dash?: string
}

export function buildBaselineEmoteOverlays(rollups: ExtensionRollup[]): EmoteOverlaySeries[] {
  const total = rollups.map(rollup =>
    Math.max(0, rollup.totalEmoteCount ?? rollup.sevenTvEmoteCount ?? 0),
  )
  const sevenTv = rollups.map(rollup => Math.max(0, rollup.sevenTvEmoteCount ?? 0))
  const out: EmoteOverlaySeries[] = []
  if (total.some(value => value > 0)) {
    out.push({
      key: 'emotes-total',
      label: 'Emotes',
      color: CHART_THEME.emote.color,
      values: total,
    })
  }
  if (sevenTv.some(value => value > 0)) {
    out.push({
      key: 'emotes-7tv',
      label: '7TV',
      color: '#6ee7b7',
      values: sevenTv,
      dashed: true,
    })
  }
  return out
}

type ProviderOverlayKey = 'twitch' | 'bttv' | 'ffz'

function normalizeProviderOverlayKey(provider?: string): ProviderOverlayKey | null {
  const value = provider?.trim().toLowerCase() ?? ''
  if (value === 'twitch') return 'twitch'
  if (value === 'bttv' || value === 'betterttv') return 'bttv'
  if (value === 'ffz' || value === 'frankerfacez') return 'ffz'
  return null
}

const PROVIDER_OVERLAY_META: Record<
  ProviderOverlayKey,
  { key: string; label: string; color: string }
> = {
  twitch: { key: 'emotes-twitch', label: 'Twitch', color: '#a78bfa' },
  bttv: { key: 'emotes-bttv', label: 'BTTV', color: '#60a5fa' },
  ffz: { key: 'emotes-ffz', label: 'FFZ', color: '#f472b6' },
}

/** Best-effort Twitch/BTTV/FFZ lines from rollup topEmotes provider tags (not dedicated rollup fields). */
export function buildProviderEmoteOverlays(rollups: ExtensionRollup[]): EmoteOverlaySeries[] {
  const series: Record<ProviderOverlayKey, number[]> = {
    twitch: rollups.map(() => 0),
    bttv: rollups.map(() => 0),
    ffz: rollups.map(() => 0),
  }
  rollups.forEach((rollup, index) => {
    for (const emote of rollup.topEmotes ?? []) {
      const key = normalizeProviderOverlayKey(emote.provider)
      if (!key) continue
      series[key][index] = (series[key][index] ?? 0) + Math.max(0, emote.count ?? 0)
    }
  })
  const out: EmoteOverlaySeries[] = []
  for (const key of ['twitch', 'bttv', 'ffz'] as ProviderOverlayKey[]) {
    const values = series[key]
    if (!values.some(value => value > 0)) continue
    const meta = PROVIDER_OVERLAY_META[key]
    out.push({
      key: meta.key,
      label: meta.label,
      color: meta.color,
      values,
      dashed: true,
    })
  }
  return out
}

export function buildEmoteOverlaySeries(
  displayRollups: ExtensionRollup[],
  emotes: ExtensionEmote[],
  fullRollups?: ExtensionRollup[],
): EmoteOverlaySeries[] {
  const source = fullRollups ?? displayRollups
  const countIndex = getEmoteCountIndex(source)
  return emotes.map((emote, index) => ({
    key: emoteSelectionKey(emote),
    label: emote.name,
    color: emoteOverlayColor(index),
    values: buildBucketedEmoteSeries(source, displayRollups, emote, countIndex),
    primary: index === 0,
    dashed: true,
    dash: emoteChartDash(index),
  }))
}

/** Plot selected emotes in the order the user picked them, not chip order. */
export function selectedEmotesInPlotOrder(
  emotes: ExtensionEmote[],
  selectedKeys: string[],
): ExtensionEmote[] {
  const emotesByKey = new Map(emotes.map(emote => [emoteSelectionKey(emote), emote]))
  return selectedKeys.flatMap(key => {
    const emote = emotesByKey.get(key)
    return emote ? [emote] : []
  })
}

export function mergeEmoteOverlaySeries(series: EmoteOverlaySeries[]): EmoteOverlaySeries[] {
  const seen = new Set<string>()
  const out: EmoteOverlaySeries[] = []
  for (const item of series) {
    if (seen.has(item.key)) continue
    seen.add(item.key)
    out.push(item)
  }
  return out
}

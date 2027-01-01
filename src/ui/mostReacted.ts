import {
  compareStreamEdgeLast,
  deriveLiveHeat,
  displayMomentReasonLabel,
  extensionPayloadStreamEdges,
  extensionSupportsPeaks,
  isEmoteSpikeReason,
  isViewerSpikeReason,
  LIVE_HEAT_MIN_COMPLETED_ROLLUPS,
  peaksToLiveHeatPoints,
  reactionAnalyticalOffset,
  toLiveHeatInputFromExtension,
  withStreamEdges,
  LIVE_HEAT_SUBTITLE,
  type LiveHeatEmote,
  type LiveHeatPoint,
  type LiveHeatResult,
} from '@streampulse/pulse-core'
import type { ExtensionEmote, ExtensionPeak, ExtensionRollup, PulsePayload } from '../shared/messages.ts'

export function peakReasonLabel(peak: ExtensionPeak): string {
  return displayMomentReasonLabel(peak.reasons?.[0] ?? '', peak.reasonLabel)
}

export function peakChatCount(peak: ExtensionPeak): number {
  return peak.chatCount ?? 0
}

export function peakEmoteCount(peak: ExtensionPeak): number {
  return peak.emoteCount ?? 0
}

export function peakEmoteKey(emote: ExtensionEmote, index: number): string {
  return emote.id ?? `${emote.name}-${emote.provider ?? 'unknown'}-${index}`
}

// Built once: formatCount runs for every emote chip on every render.
const STANDARD_COUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const COMPACT_COUNT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

export function formatCount(value: number): string {
  return (value >= 10_000 ? COMPACT_COUNT : STANDARD_COUNT).format(value)
}

export function selectedMomentKey(
  streamId: string | undefined,
  point: LiveHeatPoint,
): string {
  return liveHeatPointKey(streamId, point)
}

/**
 * Stable identity for a reaction moment. Counts and scores are deliberately
 * excluded so a live poll can update the card without losing the user's pin.
 * Refined onset/apex data is included so two moments in one coarse bucket do
 * not collapse into one selection.
 */
export function liveHeatPointKey(
  streamId: string | undefined,
  point: LiveHeatPoint,
): string {
  return [
    streamId ?? 'unknown',
    point.minuteTs,
    point.offsetSeconds,
    reactionAnalyticalOffset(point),
    point.reactionApexOffsetSeconds ?? '',
    point.precisionSeconds ?? '',
    point.refinementStatus ?? '',
    point.reason,
  ].join(':')
}

function pointAnalyticalOffset(point: LiveHeatPoint): number {
  return reactionAnalyticalOffset(point)
}

function pointHasSecondLevelPrecision(point: LiveHeatPoint): boolean {
  return Number.isFinite(point.precisionSeconds)
    && (point.precisionSeconds ?? 60) > 0
    && (point.precisionSeconds ?? 60) < 60
}

const MOMENT_OFFSET_MATCH_SECONDS = 90

export function heatPointMatchesOffset(
  point: LiveHeatPoint,
  offsetSeconds: number,
  toleranceSeconds = MOMENT_OFFSET_MATCH_SECONDS,
): boolean {
  if (!Number.isFinite(offsetSeconds)) return false
  return Math.abs(point.offsetSeconds - offsetSeconds) <= toleranceSeconds
}

export function findHeatPointAtOffset(
  points: LiveHeatPoint[],
  offsetSeconds: number,
  toleranceSeconds = MOMENT_OFFSET_MATCH_SECONDS,
): LiveHeatPoint | null {
  if (!Number.isFinite(offsetSeconds) || points.length === 0) return null
  let best: LiveHeatPoint | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const point of points) {
    const distance = Math.abs(point.offsetSeconds - offsetSeconds)
    if (distance <= toleranceSeconds && distance < bestDistance) {
      bestDistance = distance
      best = point
    }
  }
  return best
}

/** Exact list/inspector matching; fuzzy matching is reserved for chart pins. */
export function findExactHeatPointAtOffset(
  points: LiveHeatPoint[],
  offsetSeconds: number,
): LiveHeatPoint | null {
  if (!Number.isFinite(offsetSeconds) || points.length === 0) return null
  const target = Math.round(offsetSeconds)
  return points.find(point => pointHasSecondLevelPrecision(point) && pointAnalyticalOffset(point) === target)
    ?? points.find(point => pointAnalyticalOffset(point) === target)
    ?? points.find(point => point.offsetSeconds === target)
    ?? null
}

export function heatPointMatchesExactOffset(
  point: LiveHeatPoint,
  offsetSeconds: number,
): boolean {
  if (!Number.isFinite(offsetSeconds)) return false
  const target = Math.round(offsetSeconds)
  return pointAnalyticalOffset(point) === target || point.offsetSeconds === target
}

function completedRollupCount(payload: PulsePayload): number {
  const input = toLiveHeatInputFromExtension(payload)
  return input.rollups.filter(
    r =>
      !r.missing
      && ((r.chatCount ?? 0) > 0 || (r.totalEmoteCount ?? 0) > 0 || (r.viewerSamples ?? 0) > 0),
  ).length
}

function rollupEmoteTotal(rollup: ExtensionRollup): number {
  const total = rollup.totalEmoteCount ?? 0
  if (total > 0) return total
  return rollup.sevenTvEmoteCount ?? 0
}

function findRollupNearOffset(
  rollups: ExtensionRollup[],
  offsetSeconds: number,
  toleranceSeconds = 90,
): ExtensionRollup | undefined {
  if (!Number.isFinite(offsetSeconds) || rollups.length === 0) return undefined
  let best: ExtensionRollup | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  for (const rollup of rollups) {
    const distance = Math.abs(rollup.offsetSeconds - offsetSeconds)
    if (distance < bestDistance) {
      bestDistance = distance
      best = rollup
    }
  }
  return bestDistance <= toleranceSeconds ? best : undefined
}

/**
 * Keep the peak's ranked faces first, then fill its empty places from the
 * same minute. Counts from overlapping reports are never added together.
 */
export function momentReactions<T extends { name: string; count: number }>(...sources: (readonly T[] | undefined)[]): T[] {
  const faces: T[] = []
  for (const list of sources) {
    for (const emote of list ?? []) {
      const name = emote.name?.trim()
      if (!name || !(emote.count > 0) || faces.some(face => face.name.trim() === name)) continue
      faces.push(emote)
      if (faces.length === 6) return faces
    }
  }
  return faces
}

function enrichHeatPointFromRollups(
  point: LiveHeatPoint,
  rollups: ExtensionRollup[],
): LiveHeatPoint {
  const rollup = findRollupNearOffset(rollups, point.offsetSeconds)
  if (!rollup) return point

  const chatCount =
    point.chatCount > 0 ? point.chatCount : Math.max(0, rollup.chatCount ?? 0)
  const emoteCount =
    point.emoteCount > 0 ? point.emoteCount : rollupEmoteTotal(rollup)
  // A nearby viewer sample is useful, but an adjacent minute's emotes aren't this reaction.
  const bucket = Math.floor(point.offsetSeconds / 60)
  const sameMinute = (row: ExtensionRollup) => !row.missing && Math.floor(row.offsetSeconds / 60) === bucket
  const minute = sameMinute(rollup) && rollup.topEmotes?.length
    ? rollup
    : rollups.find(row => sameMinute(row) && row.topEmotes?.length)
  const topEmotes = momentReactions<LiveHeatEmote>(point.topEmotes,
    minute?.topEmotes?.map((emote, index) => ({ ...emote, key: peakEmoteKey(emote, index) })))
  const viewerSampled = point.viewerSampled === true || (rollup.viewerSamples ?? 0) > 0
  const viewerCount =
    (point.viewerCount ?? 0) > 0
      ? point.viewerCount
      : viewerSampled
        ? Math.max(0, rollup.viewerCount ?? 0)
        : undefined

  return { ...point, chatCount, emoteCount, topEmotes, viewerCount, viewerSampled }
}

/** Most Reacted is chat/emote spikes only — never viewer spikes, even when rollups add counts. */
function isMostReactedMoment(point: LiveHeatPoint): boolean {
  if (isViewerSpikeReason(point.reason) || isViewerSpikeReason(point.reasonLabel ?? '')) {
    return false
  }
  return point.chatCount > 0 || point.emoteCount > 0
}

export const MOST_REACTED_VISIBLE_COUNT = 5

function finalizeMostReactedPoints(points: LiveHeatPoint[], rollups: ExtensionRollup[]): LiveHeatPoint[] {
  return points
    .map(point => enrichHeatPointFromRollups(point, rollups))
    .filter(isMostReactedMoment)
}

function isRefinedPoint(point: LiveHeatPoint): boolean {
  return point.refinementStatus === 'refined'
    && Number.isFinite(point.precisionSeconds)
    && (point.precisionSeconds ?? 60) > 0
    && (point.precisionSeconds ?? 60) < 60
}

/**
 * A live backend can briefly classify every completed minute as a peak while
 * its baseline is still cold. Keep the strongest local candidates and avoid
 * rendering adjacent coarse buckets as separate moments. Refined moments are
 * allowed tighter spacing because they carry actual onset precision.
 */
function dedupeLiveMomentPoints(
  points: LiveHeatPoint[],
  completedRollupCount: number,
): LiveHeatPoint[] {
  const ranked = [...points].sort(
    (a, b) => compareStreamEdgeLast(a, b)
      || authoritativeReactionScore(b) - authoritativeReactionScore(a)
      || b.score - a.score
      || a.offsetSeconds - b.offsetSeconds,
  )
  if (completedRollupCount < LIVE_HEAT_MIN_COMPLETED_ROLLUPS) {
    // Preserve one exceptional early candidate, but do not present every
    // cold-start bucket as a confirmed top moment.
    return ranked.slice(0, 1).sort((a, b) => a.offsetSeconds - b.offsetSeconds)
  }
  const accepted: LiveHeatPoint[] = []
  for (const candidate of ranked) {
    const candidateRefined = isRefinedPoint(candidate)
    const tooClose = accepted.some(existing => {
      const refinedPair = candidateRefined && isRefinedPoint(existing)
      const spacing = refinedPair ? 12 : 90
      return Math.abs(pointAnalyticalOffset(existing) - pointAnalyticalOffset(candidate)) < spacing
    })
    if (!tooClose) accepted.push(candidate)
  }
  return accepted.sort((a, b) => a.offsetSeconds - b.offsetSeconds)
}

const heatByPayload = new WeakMap<PulsePayload, LiveHeatResult>()

/**
 * Prefer backend peaks; fall back to deriveLiveHeat only when peaks field is absent.
 *
 * Cached per payload object. The overlay and its sections each ask for the same
 * payload's heat on every render, and a poll replaces the payload rather than
 * mutating it, so a new object is the only invalidation needed.
 */
export function resolveMostReactedHeat(payload: PulsePayload): LiveHeatResult {
  let heat = heatByPayload.get(payload)
  if (!heat) {
    heat = computeMostReactedHeat(payload)
    heatByPayload.set(payload, heat)
  }
  return heat
}

function computeMostReactedHeat(payload: PulsePayload): LiveHeatResult {
  // Recent minutes first, then the full history, so a moment past the last
  // hour still finds its minute's viewers (EXT-MOMENTS-8).
  const rollups = [...payload.rollups, ...(payload.fullRollups ?? [])] as ExtensionRollup[]

  if (extensionSupportsPeaks(payload)) {
    if ((payload.peaks?.length ?? 0) === 0) {
      return {
        visible: false,
        completedRollupCount: completedRollupCount(payload),
        points: [],
        collectingPoint: null,
        subtitle: LIVE_HEAT_SUBTITLE,
      }
    }
    const finalizedPoints = withStreamEdges(
      finalizeMostReactedPoints(
        peaksToLiveHeatPoints(payload.peaks ?? [], payload.startedAt, payload.topEmotes, 6),
        rollups,
      ),
      extensionPayloadStreamEdges(payload),
    )
    const points = payload.isLive
      ? dedupeLiveMomentPoints(finalizedPoints, completedRollupCount(payload))
      : finalizedPoints
    return {
      visible: points.length > 0,
      completedRollupCount: completedRollupCount(payload),
      points,
      collectingPoint: null,
      subtitle: LIVE_HEAT_SUBTITLE,
    }
  }
  const derived = deriveLiveHeat(toLiveHeatInputFromExtension(payload))
  const finalized = withStreamEdges(finalizeMostReactedPoints(derived.points, rollups), extensionPayloadStreamEdges(payload))
  // Neighbouring minutes of one reaction take one place here too, as with server peaks.
  const kept = new Set(payload.isLive ? dedupeLiveMomentPoints(finalized, derived.completedRollupCount) : finalized)
  const points = finalized.filter(point => kept.has(point))
  return {
    ...derived,
    visible: points.length > 0,
    points,
  }
}

export function resolveSelectedMomentKey(
  streamId: string | undefined,
  points: LiveHeatPoint[],
  priorKey: string | null,
): string | null {
  if (points.length === 0 || !priorKey) return null
  if (points.some(point => selectedMomentKey(streamId, point) === priorKey)) {
    return priorKey
  }
  return null
}

export type MomentSortMode = 'reaction' | 'chat' | 'emotes'

/** Top moments' Sort, on live and in a recap. The short words keep its title line to one line. */
export const MOMENT_SORT_OPTIONS: ReadonlyArray<{ value: MomentSortMode; label: string; short: string }> = [
  { value: 'reaction', label: 'Strongest reaction', short: 'Strongest' },
  { value: 'chat', label: 'Chat activity', short: 'Chat' },
  { value: 'emotes', label: 'Emote activity', short: 'Emotes' },
]

export const TOP_MOMENTS_TITLE = 'Top moments'

function isChatSpikeReason(reason: string, reasonLabel?: string): boolean {
  const normalized = reason.trim().toLowerCase()
  if (normalized === 'chat_spike') return true
  const label = (reasonLabel ?? '').trim().toLowerCase()
  return label.includes('chat') && label.includes('spike')
}

/** An average minute of the stream so far, over the minutes that were read. */
export interface UsualMinute {
  chat: number
  emotes: number
  minutes: number
}

/**
 * Null until enough minutes were read to call any pace usual, and while they
 * leave out more than a tenth of the time since recording started: the last
 * hour on its own says nothing about a stream that was busier before it.
 */
export function usualMinute(
  payload: Pick<PulsePayload, 'rollups' | 'fullRollups' | 'coverageStartOffsetSeconds' | 'coverage'>,
): UsualMinute | null {
  // A live poll carries the last hour; it wins over the older whole-stream copy.
  const byMinute = new Map<number, ExtensionRollup>()
  for (const rollup of [...payload.fullRollups ?? [], ...payload.rollups]) byMinute.set(Math.round(rollup.offsetSeconds / 60), rollup)
  const recordedFrom = (payload.coverageStartOffsetSeconds ?? payload.coverage?.coverageStartOffsetSeconds ?? 0) / 60
  const since = Math.max(...byMinute.keys()) + 1 - recordedFrom
  if (byMinute.size < since * 0.9) return null
  let chat = 0
  let emotes = 0
  let minutes = 0
  for (const rollup of byMinute.values()) {
    const rollupChat = rollup.chatCount ?? 0
    const rollupEmotes = rollupEmoteTotal(rollup)
    // An unread minute is not a quiet one, so it never lowers the average.
    if (rollup.missing || rollup.unrecorded || !(rollupChat > 0 || rollupEmotes > 0 || (rollup.viewerSamples ?? 0) > 0)) continue
    chat += rollupChat
    emotes += rollupEmotes
    minutes += 1
  }
  return minutes < LIVE_HEAT_MIN_COMPLETED_ROLLUPS ? null : { chat: chat / minutes, emotes: emotes / minutes, minutes }
}

/** The figure a moment was picked for. Null for a viewer or hand-picked one, or when that figure wasn't read. */
function momentSignal(point: LiveHeatPoint): { kind: 'chat' | 'emotes'; count: number } | null {
  if (point.missing || point.collecting) return null
  if (isEmoteSpikeReason(point.reason) || isEmoteSpikeReason(point.reasonLabel ?? '')) {
    return point.emoteCountUnknown ? null : { kind: 'emotes', count: point.emoteCount }
  }
  if (isChatSpikeReason(point.reason, point.reasonLabel)) {
    return point.chatCountUnknown ? null : { kind: 'chat', count: point.chatCount }
  }
  return null
}

export interface TimesUsual {
  kind: 'chat' | 'emotes'
  /** "6.8×", and "12×" from ten up. */
  text: string
}

/**
 * How far a moment ran above the stream's usual minute. Null when it can't be
 * said: it isn't above usual, or it is further above than one minute can be
 * above an average it is part of, so that average missed most minutes.
 */
export function momentTimesUsual(point: LiveHeatPoint, usual: UsualMinute | null): TimesUsual | null {
  const signal = momentSignal(point)
  const base = signal && usual ? usual[signal.kind] : 0
  if (!signal || !usual || !(base > 0)) return null
  const times = signal.count / base
  if (times < 1.05 || times > usual.minutes) return null
  return { kind: signal.kind, text: `${times < 9.95 ? times.toFixed(1) : Math.round(times)}×` }
}

/**
 * True when none of the listed moments is a real jump: in a very quiet chat a
 * few messages count as a spike. Below 5 a minute is always quiet, and below 10
 * is unless it is three times the usual pace. Chat itself must be quiet too,
 * whatever the moment was picked for.
 */
export function isQuietSoFar(points: LiveHeatPoint[], usual: UsualMinute | null): boolean {
  if (!usual || points.length === 0) return false
  const few = (count: number, pace: number): boolean => count < 5 || (count < 10 && count < pace * 3)
  return points.every(point => {
    const signal = momentSignal(point)
    return signal != null && !point.chatCountUnknown && few(signal.count, usual[signal.kind]) && few(point.chatCount, usual.chat)
  })
}

/** Rank by the spike's dominant signal — chat spikes by chat, emote spikes by emotes. */
export function reactionRankValue(point: LiveHeatPoint): number {
  if (isChatSpikeReason(point.reason, point.reasonLabel)) {
    return point.chatCount
  }
  if (isEmoteSpikeReason(point.reason) || isEmoteSpikeReason(point.reasonLabel ?? '')) {
    return point.emoteCount
  }
  return point.chatCount + point.emoteCount
}

/** Authoritative score for the Strongest reaction sort, with honest fallback. */
export function authoritativeReactionScore(point: LiveHeatPoint): number {
  if (Number.isFinite(point.reactionScore)) return point.reactionScore ?? 0
  if (Number.isFinite(point.compositeScore)) return point.compositeScore ?? 0
  return Number.isFinite(point.score) ? point.score : reactionRankValue(point)
}

export function sortLiveHeatPoints(points: LiveHeatPoint[], mode: MomentSortMode): LiveHeatPoint[] {
  const copy = [...points]
  if (mode === 'chat') {
    copy.sort(
      (a, b) =>
        b.chatCount - a.chatCount
        || reactionRankValue(b) - reactionRankValue(a)
        || a.offsetSeconds - b.offsetSeconds,
    )
  } else if (mode === 'emotes') {
    copy.sort(
      (a, b) =>
        b.emoteCount - a.emoteCount
        || reactionRankValue(b) - reactionRankValue(a)
        || a.offsetSeconds - b.offsetSeconds,
    )
  } else {
    // A tie goes to the earlier moment, as in the API's own order. The backend
    // re-scores past minutes as a live stream grows, so a leader can dip into
    // a tie for one poll; breaking it by volume swapped the #1 moment back and forth.
    // Hello / goodbye spam at the stream's edges ranks after every other moment.
    copy.sort(
      (a, b) =>
        compareStreamEdgeLast(a, b)
        || authoritativeReactionScore(b) - authoritativeReactionScore(a)
        || a.offsetSeconds - b.offsetSeconds
        || reactionRankValue(b) - reactionRankValue(a)
        || b.score - a.score,
    )
  }
  return copy
}

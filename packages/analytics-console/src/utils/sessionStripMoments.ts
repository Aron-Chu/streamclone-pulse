/**
 * The Pulse Moments strip's moment list, shared with the session chart pins.
 *
 * `stripHasReactionCoverage` and `sessionStripMoments` are exactly the strip's
 * hasReactionCoverage memo and its merge plus enrich (SessionRecapMomentsStrip
 * at 4cdf70aa), so pin N and strip row N are the same moment. The strip calls
 * them with identical arguments; pins take the first five.
 *
 * `stripMomentEmotes` is the strip row's emote resolution (the measured minute
 * when it exists, the recap snapshot otherwise). The pin hover store lets a pin
 * light its strip row without the two sharing a parent.
 */
import { useSyncExternalStore } from 'react'
import {
  compareStreamEdgeLast,
  recapMomentAnalyticalOffset,
  mergeRecapMoments,
  OPENING_STREAM_EDGE,
  streamEdgesFor,
  type StreamEdges,
} from '@streampulse/pulse-core'
import type {
  AnalyticsMinuteRollup,
  AnalyticsTopEmote,
  PulseRecapMoment,
  PulseStreamRecap,
} from '../apiTypes.ts'
import type { ReplayHeatmapPoint } from '../types/heatmap.ts'
import { resolveMomentEmotesForOffset } from './recapEmoteEnrich.ts'
import { minuteEmotesWithSnapshot, momentMinuteChat, momentRowNamesNotCaptured, momentSnapshotFor, resolveMomentRowRollup } from './momentRowDisplay.ts'
import {
  enrichRecapMomentsFromHeatmap,
  MOMENTS_INITIAL_VISIBLE,
  MOMENTS_MAX_VISIBLE,
} from './momentListDisplay.tsx'

/** Pins on the chart: the strip's first five moments. */
export const SESSION_PIN_COUNT = 5

/** The strip's hasReactionCoverage memo. */
export function stripHasReactionCoverage(recap: PulseStreamRecap): boolean {
  const moments = [
    ...(recap.topMoments ?? []),
    ...(recap.clipCandidates ?? []),
  ]
  return (
    moments.some(
      (moment) => (moment.chatCount ?? 0) > 0 || (moment.emoteCount ?? 0) > 0,
    ) || (recap.totalMessages ?? 0) > 0
  )
}

/**
 * The session's stream edges: hello / goodbye spam there ranks after every
 * other moment. The closing edge counts back from the last minute with chat or
 * emotes, as the backend's does, and only applies once the stream has ended.
 * Worked out once per session and handed to the strip, its pins and the chart
 * markers, so they rank alike.
 */
export function sessionStreamEdges(args: {
  rollups?: AnalyticsMinuteRollup[]
  streamStartedAt?: string
  streamEnded: boolean
}): StreamEdges {
  const startMs = args.streamStartedAt ? Date.parse(args.streamStartedAt) : NaN
  if (!args.streamEnded || !Number.isFinite(startMs)) return OPENING_STREAM_EDGE
  let last = -1
  for (const rollup of args.rollups ?? []) {
    if (rollup.missing) continue
    const emotes = (rollup.totalEmoteCount ?? 0) > 0 ? (rollup.totalEmoteCount ?? 0) : (rollup.seventvEmoteCount ?? 0)
    if ((rollup.chatCount ?? 0) <= 0 && emotes <= 0) continue
    const at = Date.parse(rollup.minuteTs)
    if (Number.isFinite(at)) last = Math.max(last, Math.floor((at - startMs) / 1000))
  }
  return streamEdgesFor(last, true)
}

/**
 * How the strip ranks its moments. 'rank' is the shipped order. 'chat' (the session layout v2, session review
 * 10 Dec: "top 3 by chat a minute") puts the busiest measured chat minute first: a count, never a score. Stream
 * edge moments stay last in both, and a moment with no count follows every counted one in its old order.
 */
export type StripMomentOrder = 'rank' | 'chat'

type ChatSource = { rollups?: AnalyticsMinuteRollup[]; streamStartedAt?: string }

export function stripMomentChat(moment: PulseRecapMoment, source: ChatSource): number | null {
  const chat = moment.chatCount
  return typeof chat === 'number' && Number.isFinite(chat) && chat > 0
    ? Math.round(chat)
    : momentMinuteChat({ offsetSeconds: recapMomentAnalyticalOffset(moment), rollups: source.rollups, streamStartedAt: source.streamStartedAt })
}

/** The 'chat' order: edges last, then chat a minute from the busiest, then the strip's own order. */
export function orderStripMomentsByChat(moments: readonly PulseRecapMoment[], source: ChatSource = {}): PulseRecapMoment[] {
  return moments
    .map((moment, index) => ({ moment, index, chat: stripMomentChat(moment, source) }))
    .sort((a, b) =>
      compareStreamEdgeLast(a.moment, b.moment)
      || (a.chat == null ? 1 : 0) - (b.chat == null ? 1 : 0)
      || (b.chat ?? 0) - (a.chat ?? 0)
      || a.index - b.index)
    .map(item => item.moment)
}

/** The strip's merged and enriched moment list, in strip rank order. */
export function sessionStripMoments(args: {
  recap: PulseStreamRecap
  hasReactionCoverage: boolean
  heatmapPoints?: ReplayHeatmapPoint[]
  streamStartedAt?: string
  topEmotesCatalog?: AnalyticsTopEmote[]
  /** sessionStreamEdges; the opening edge alone when omitted. */
  streamEdges?: StreamEdges
  /** 'rank' (shipped) when omitted. */
  rollups?: AnalyticsMinuteRollup[]
  order?: StripMomentOrder
}): PulseRecapMoment[] {
  const edges = args.streamEdges ?? OPENING_STREAM_EDGE
  const merged = mergeRecapMoments(
    args.recap,
    undefined,
    MOMENTS_MAX_VISIBLE,
    args.hasReactionCoverage,
    edges,
  )
  const enriched = enrichRecapMomentsFromHeatmap(
    merged,
    args.heatmapPoints,
    args.streamStartedAt,
    args.topEmotesCatalog,
    MOMENTS_MAX_VISIBLE,
    MOMENTS_INITIAL_VISIBLE,
    edges,
  )
  return args.order === 'chat' ? orderStripMomentsByChat(enriched, args) : enriched
}

export interface StripMomentEmote {
  name: string
  count: number
  provider?: string
  id?: string
  imageUrl?: string
  key?: string
}

/**
 * The strip row's emotes: the measured minute when it exists, else the recap
 * snapshot. When the measured minute names under a quarter of its emote uses
 * (momentRowNamesNotCaptured) and the recap snapshot names some, the snapshot's
 * names show instead (`fromRecap`), so the row has names rather than "names not
 * in this update". A snapshot that counted this same minute only adds the names
 * the minute left out (minuteEmotesWithSnapshot).
 */
export function stripMomentEmotes(args: {
  moment: PulseRecapMoment
  rollups?: AnalyticsMinuteRollup[]
  streamStartedAt?: string
  topEmotesCatalog?: AnalyticsTopEmote[]
}): { exact: boolean; fromRecap: boolean; emotes: StripMomentEmote[] } {
  const { moment, rollups, streamStartedAt, topEmotesCatalog } = args
  const exactRollup = resolveMomentRowRollup({ moment, rollups, streamStartedAt })
  const snapshot = (): StripMomentEmote[] =>
    resolveMomentEmotesForOffset({
      moment,
      rollups: [],
      streamStartedAt,
      topEmotesCatalog,
      limit: 3,
    }).map((emote) => ({
      name: emote.code,
      count: emote.count,
      provider: emote.provider,
      id: emote.id,
      imageUrl: emote.imageUrl,
    }))
  if (exactRollup) {
    const stored = momentSnapshotFor(moment, exactRollup, topEmotesCatalog)
    if (!stored.length && momentRowNamesNotCaptured(exactRollup)) {
      const recap = snapshot()
      if (recap.length > 0) return { exact: true, fromRecap: true, emotes: recap }
    }
    return {
      exact: true,
      fromRecap: false,
      emotes: minuteEmotesWithSnapshot({
        rollup: exactRollup,
        snapshot: stored,
        topEmotesCatalog,
      }).map(
        (emote) => ({
          name: emote.name,
          count: emote.count,
          provider: emote.provider,
          imageUrl: emote.image_url,
          key: emote.key,
        }),
      ),
    }
  }
  return { exact: false, fromRecap: false, emotes: snapshot() }
}

// ---- pin hover: the analytical offset of the pin under the pointer ----

let pinHover: number | null = null
const pinHoverListeners = new Set<() => void>()

export function setStripPinHover(offsetSeconds: number | null): void {
  if (pinHover === offsetSeconds) return
  pinHover = offsetSeconds
  pinHoverListeners.forEach((listener) => listener())
}

export function getStripPinHover(): number | null {
  return pinHover
}

export function subscribeStripPinHover(listener: () => void): () => void {
  pinHoverListeners.add(listener)
  return () => {
    pinHoverListeners.delete(listener)
  }
}

export function useStripPinHover(): number | null {
  return useSyncExternalStore(subscribeStripPinHover, getStripPinHover, getStripPinHover)
}

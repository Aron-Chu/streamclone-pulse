import {
  momentScoreReasonLabel,
  type LiveHeatPoint,
  type LiveHeatReason,
} from '@streampulse/pulse-core'
import type { ExtensionEmote, ExtensionPeak, ExtensionRollup, PulseRecapMoment } from '../shared/messages.ts'
import { momentReactions } from './mostReacted.ts'
import { resolveRecapEmotes } from './recapEmotes.ts'

export function rollupEmoteCount(rollup: ExtensionRollup | null | undefined): number {
  if (!rollup) return 0
  if (rollup.totalEmoteCount != null && rollup.totalEmoteCount > 0) {
    return rollup.totalEmoteCount
  }
  return Math.max(0, rollup.sevenTvEmoteCount ?? 0)
}

export function pickRecapRollups(payload: {
  fullRollups?: ExtensionRollup[]
  rollups: ExtensionRollup[]
}): ExtensionRollup[] {
  if ((payload.fullRollups?.length ?? 0) > 0) return payload.fullRollups!
  return payload.rollups
}

export function rollupAtOffset(
  rollups: ExtensionRollup[],
  offsetSeconds: number,
): ExtensionRollup | null {
  if (rollups.length === 0 || !Number.isFinite(offsetSeconds)) return null
  const exact = rollups.find(rollup => rollup.offsetSeconds === offsetSeconds)
  if (exact && !exact.missing) return exact

  const bucketStart = Math.floor(offsetSeconds / 60) * 60
  const bucketRollup = rollups.find(
    rollup => !rollup.missing && rollup.offsetSeconds === bucketStart,
  )
  if (bucketRollup) return bucketRollup

  let nearest: ExtensionRollup | null = null
  let bestDistance = Infinity
  for (const rollup of rollups) {
    if (rollup.missing) continue
    const distance = Math.abs(rollup.offsetSeconds - offsetSeconds)
    if (distance < 60 && distance < bestDistance) {
      bestDistance = distance
      nearest = rollup
    }
  }
  return nearest
}

export function viewerDeltaAtOffset(
  rollups: ExtensionRollup[],
  offsetSeconds: number,
): number | undefined {
  const current = rollupAtOffset(rollups, offsetSeconds)
  const currentViewers = current?.viewerCount ?? 0
  if (currentViewers <= 0) return undefined

  let priorViewers = 0
  let bestPriorOffset = Number.NEGATIVE_INFINITY
  for (const rollup of rollups) {
    if (rollup.missing) continue
    const viewers = rollup.viewerCount ?? 0
    if (viewers <= 0) continue
    const deltaOffset = offsetSeconds - rollup.offsetSeconds
    if (deltaOffset <= 0 || deltaOffset > 120) continue
    if (rollup.offsetSeconds > bestPriorOffset) {
      bestPriorOffset = rollup.offsetSeconds
      priorViewers = viewers
    }
  }
  if (!Number.isFinite(bestPriorOffset)) return undefined
  return currentViewers - priorViewers
}

export function peakAtOffset(
  peaks: ExtensionPeak[] | undefined,
  offsetSeconds: number,
): ExtensionPeak | null {
  if (!peaks?.length || !Number.isFinite(offsetSeconds)) return null
  const exact = peaks.find(peak => peak.offsetSeconds === offsetSeconds)
  if (exact) return exact

  const bucketStart = Math.floor(offsetSeconds / 60) * 60
  const bucketPeak = peaks.find(
    peak => Math.floor(peak.offsetSeconds / 60) * 60 === bucketStart,
  )
  if (bucketPeak) return bucketPeak

  let nearest: ExtensionPeak | null = null
  let bestDistance = Infinity
  for (const peak of peaks) {
    const distance = Math.abs(peak.offsetSeconds - offsetSeconds)
    if (distance < 60 && distance < bestDistance) {
      bestDistance = distance
      nearest = peak
    }
  }
  return nearest
}

export interface RecapMomentMetrics {
  chatCount: number
  emoteCount: number
  viewerCount: number
}

export function resolveRecapMomentMetrics(
  moment: PulseRecapMoment,
  rollups: ExtensionRollup[],
  peaks?: ExtensionPeak[],
): RecapMomentMetrics {
  const rollup = rollupAtOffset(rollups, moment.offsetSeconds)
  const peak = peakAtOffset(peaks, moment.offsetSeconds)

  // When a valid, non-missing rollup exists for this minute bucket, the rollup
  // is the canonical source of truth for the chart, inspector card, and moment row.
  if (rollup && !rollup.missing) {
    return {
      chatCount: rollup.chatCount ?? moment.chatCount ?? peak?.chatCount ?? 0,
      emoteCount: rollupEmoteCount(rollup) || (moment.emoteCount ?? peak?.emoteCount ?? 0),
      viewerCount: rollup.viewerCount ?? moment.viewerCount ?? 0,
    }
  }

  // Fallback when rollup is missing or unmeasured for this interval:
  // preserve missing-data semantics from moment or peak.
  return {
    chatCount: moment.chatCount ?? peak?.chatCount ?? 0,
    emoteCount: moment.emoteCount ?? peak?.emoteCount ?? 0,
    viewerCount: moment.viewerCount ?? 0,
  }
}

function recapReasonToLiveHeatReason(reason: string | undefined, label?: string): LiveHeatReason {
  const normalized = (reason ?? '').trim().toLowerCase()
  const allowed: LiveHeatReason[] = [
    'chat_spike',
    'emote_spike',
    'seventv_spike',
    'twitch_emote_spike',
    'ffz_spike',
    'viewer_spike',
    'manual',
  ]
  if (allowed.includes(normalized as LiveHeatReason)) {
    return normalized as LiveHeatReason
  }
  // A VOD moment's reason is free text ('emote burst'); its label names the
  // reason, so the dock and recap rows say 'Chat spike', not 'Moment'.
  return allowed.find(code => momentScoreReasonLabel(code) === label) ?? 'manual'
}

export function recapMomentToLiveHeatPoint(
  moment: PulseRecapMoment,
  catalog: ExtensionEmote[],
  startedAt?: string,
  rollups: ExtensionRollup[] = [],
  peaks?: ExtensionPeak[],
): LiveHeatPoint {
  const reasonCode = moment.reasons?.[0] ?? 'manual'
  const peak = peakAtOffset(peaks, moment.offsetSeconds)
  const rollup = rollupAtOffset(rollups, moment.offsetSeconds)
  // Some replays send only the leading face on the moment, but more on
  // its peak and minute. Never borrow a neighbouring minute's reactions.
  const sameMinute = (offset: number) => Math.floor(offset / 60) === Math.floor(moment.offsetSeconds / 60)
  const resolvedEmotes = momentReactions(
    resolveRecapEmotes(moment.topEmotes ?? [], catalog),
    peak && sameMinute(peak.offsetSeconds) ? peak.topEmotes : undefined,
    rollup && sameMinute(rollup.offsetSeconds) ? rollup.topEmotes : undefined,
  )
  const metrics = resolveRecapMomentMetrics(moment, rollups, peaks)
  const viewerDelta = viewerDeltaAtOffset(rollups, moment.offsetSeconds)
  const minuteTs = startedAt
    ? new Date(Date.parse(startedAt) + moment.offsetSeconds * 1000).toISOString()
    : ''
  return {
    minuteTs: Number.isFinite(Date.parse(minuteTs)) ? minuteTs : '',
    offsetSeconds: Math.max(0, moment.offsetSeconds),
    score: Math.round(moment.score),
    reactionScore: moment.reactionScore ?? peak?.reactionScore,
    compositeScore: moment.compositeScore ?? peak?.compositeScore,
    viewerMomentumScore: moment.viewerMomentumScore ?? peak?.viewerMomentumScore,
    reactionOnsetOffsetSeconds:
      moment.reactionOnsetOffsetSeconds ?? peak?.reactionOnsetOffsetSeconds,
    reactionApexOffsetSeconds:
      moment.reactionApexOffsetSeconds ?? peak?.reactionApexOffsetSeconds,
    seekOffsetSeconds: moment.seekOffsetSeconds ?? peak?.seekOffsetSeconds,
    precisionSeconds: moment.precisionSeconds ?? peak?.precisionSeconds,
    refinementStatus: moment.refinementStatus ?? peak?.refinementStatus,
    refinementConfidence: moment.refinementConfidence ?? peak?.refinementConfidence,
    reactionScoringVersion: moment.reactionScoringVersion ?? peak?.reactionScoringVersion,
    estimated: false,
    reason: recapReasonToLiveHeatReason(reasonCode, peak?.reasonLabel),
    reasonLabel: momentScoreReasonLabel(reasonCode),
    chatCount: metrics.chatCount,
    emoteCount: metrics.emoteCount,
    topEmotes: resolvedEmotes.map((emote, index) => ({
      key: emote.id ?? `${emote.name}-${emote.provider ?? 'unknown'}-${index}`,
      name: emote.name,
      id: emote.id,
      provider: emote.provider,
      imageUrl: emote.imageUrl,
      count: emote.count,
      zeroWidth: emote.zeroWidth,
      animated: emote.animated,
    })),
    collecting: false,
    streamEdge: moment.streamEdge,
    viewerCount: metrics.viewerCount,
    viewerDelta,
  }
}

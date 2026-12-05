import { formatLiftRatio, formatLiftWords } from '@streampulse/pulse-core'
import type { LiveWireMetricComparison, LiveWireMomentComparison } from './liveWire'

export type MomentReactionSignal = 'chat' | 'emotes'

/** Preserve the detector's stated signal; never infer a quality score from rates. */
export function momentReactionSignal(kind?: string): MomentReactionSignal | undefined {
  const value = kind?.trim().toLowerCase() ?? ''
  if (value.includes('emote') || value.includes('seventv') || ['7tv', 'twitch', 'bttv', 'ffz'].includes(value)) return 'emotes'
  if (value.includes('chat')) return 'chat'
  return undefined
}

/** Signal order for a headline: the detector's stated signal first, never the larger number. */
function comparisonCandidates(comparison?: LiveWireMomentComparison, signal?: MomentReactionSignal): Array<[string, LiveWireMetricComparison | undefined]> {
  return signal === 'emotes'
    ? [['Emotes', comparison?.emotes], ['Chat', comparison?.chat]]
    : [['Chat', comparison?.chat], ['Emotes', comparison?.emotes]]
}

/** pulse-core's strength figure (Z06, 11-13): 6.2×, 10×, 12×. */
const multiplierText = (multiplier: number) => `${formatLiftRatio(multiplier)}×`

export interface MomentComparisonBadge {
  /** The signal this ratio belongs to, so a row never leaves it to be guessed. */
  label: string
  /** The same signal in pulse-core's words ('chat' | 'emotes'). */
  series: MomentReactionSignal
  /** The figure a row shows as "6.2× more emotes" (formatLiftWords); null for a stated new-activity baseline. */
  words: string | null
  /** Room-for-one-cell form, e.g. `14×`. Meaningless without `label`/`long`. */
  short: string
  /** The same claim in full, for the title/label a badge alone cannot carry. */
  long: string
  /** Under the earlier average — a dip, which must not be styled as a spike. */
  belowBaseline: boolean
  /** The × `words` shows, rounded as it shows (6.2, 12), for ordering by it (the river's Biggest): two cards that read the same tie. Absent for a new-activity baseline. */
  lift?: number
}

/**
 * The compact form of the same headline, for a dense row.
 *
 * Only a supplied multiplier (or a stated new-activity baseline) compresses
 * honestly; percentage and absolute-delta fallbacks do not, so they return null
 * and the row shows its measured rates alone rather than an ambiguous chip.
 *
 * A row is titled by what rose ("Emote spike"), so a signal that fell under its
 * earlier average is never its chip: "Emote spike · Emotes 0.1× earlier avg"
 * contradicts itself. The chip moves on to the signal that rose (chat), and a
 * row where nothing rose shows no chip.
 */
export function momentComparisonBadge(comparison?: LiveWireMomentComparison, signal?: MomentReactionSignal): MomentComparisonBadge | null {
  for (const [label, metric] of comparisonCandidates(comparison, signal)) {
    if (!metric || metric.currentPerMin == null || !Number.isFinite(metric.currentPerMin) || metric.currentPerMin < 0) continue
    const series: MomentReactionSignal = label === 'Emotes' ? 'emotes' : 'chat'
    if (metric.state === 'new_activity') return { label, series, words: null, short: 'new', long: `${label} is new from a zero earlier baseline`, belowBaseline: false }
    if (metric.state !== 'ready') continue
    if (metric.multiplier != null && Number.isFinite(metric.multiplier) && metric.multiplier >= 0) {
      // Under the earlier average: not the reason this row exists.
      if (metric.multiplier < 1) continue
      const words = formatLiftWords(metric.multiplier, series)
      return { label, series, words, short: multiplierText(metric.multiplier), long: `${words} than this stream's earlier average`,
        belowBaseline: false, lift: Number(formatLiftRatio(metric.multiplier)) }
    }
    return null
  }
  return null
}

/**
 * The archive's (v2) badge: the server's own multipliers, as sent. The page never
 * divides a peak by an average itself (F8): a moment the server sent no multiplier
 * for shows no badge, and a ratio under 1 is not why the moment exists.
 */
export function momentUsualBadge(usual?: { chatMultiplier?: number; emoteMultiplier?: number }, signal?: MomentReactionSignal): MomentComparisonBadge | null {
  const chat = ['Chat', 'chat', usual?.chatMultiplier] as const
  const emotes = ['Emotes', 'emotes', usual?.emoteMultiplier] as const
  for (const [label, series, multiplier] of signal === 'emotes' ? [emotes, chat] : [chat, emotes]) {
    if (multiplier == null || !Number.isFinite(multiplier) || multiplier < 1) continue
    const words = formatLiftWords(multiplier, series)
    return { label, series, words, short: multiplierText(multiplier), long: `${words} than this stream's earlier average`, belowBaseline: false, lift: Number(formatLiftRatio(multiplier)) }
  }
  return null
}

/** One headline policy for discovery and review. Fallback always names its actual metric. */
export function momentComparisonSummary(comparison?: LiveWireMomentComparison, signal?: MomentReactionSignal): string | null {
  for (const [label, metric] of comparisonCandidates(comparison, signal)) {
    if (!metric || metric.currentPerMin == null || !Number.isFinite(metric.currentPerMin) || metric.currentPerMin < 0) continue
    if (metric.state === 'new_activity') return `${label} is new from a zero earlier baseline`
    if (metric.state !== 'ready') continue
    if (metric.multiplier != null && Number.isFinite(metric.multiplier) && metric.multiplier >= 0) {
      return `${label} ${multiplierText(metric.multiplier)} this stream's earlier average`
    }
    if (metric.changePct != null && Number.isFinite(metric.changePct)) {
      return `${label} ${metric.changePct > 0 ? '+' : ''}${Math.round(metric.changePct)}% versus earlier`
    }
    if (metric.absoluteDeltaPerMin != null && Number.isFinite(metric.absoluteDeltaPerMin)) {
      return `${label} ${metric.absoluteDeltaPerMin > 0 ? '+' : ''}${Math.round(metric.absoluteDeltaPerMin).toLocaleString('en-US')}/min versus earlier`
    }
  }
  return null
}

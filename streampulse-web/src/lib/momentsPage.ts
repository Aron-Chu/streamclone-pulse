import { STREAM_OPENING_EDGE_SECONDS, formatLiftRatio } from '@streampulse/pulse-core'
import { fromHubMoment, type DiscoveryMoment } from './discoveryMoments'
import { isExactCategoryBoxArt } from './momentCategoryArtwork'
import { loadedCategories } from '../ui/components/moments/MomentCategoryBrowser'

/**
 * The Moments page's Latest list, from the hub's moments (11-02 deep audit,
 * 4A). Latest leaves out a stream's first 5 minutes (the hello spike, as the
 * hub's rail does since 10-27) and a minute that rose under 1.2× the stream's
 * earlier average on both chat and emotes ("0.41× Emote spike"). A row with
 * no comparison stays: there is nothing to judge it by.
 */
export const MOMENTS_START_SECONDS = STREAM_OPENING_EDGE_SECONDS
export const MOMENTS_MIN_X = 1.2

/**
 * Latest's own filters and an open Latest moment: a URL with any of these is Latest's, not the river's.
 * History's old links drop them on their way to the river, so a filtered History bookmark stays there.
 */
export const LATEST_PARAMS = ['occurred', 'category', 'game', 'q', 'from', 'to', 'sort', 'login', 'stream', 'offset', 'moment', 'story'] as const

/** A link to one moment (the Hub's Top moments, older links): these alone open its sheet over the river, not Latest. */
export const MOMENT_LINK_PARAMS = ['login', 'stream', 'offset', 'moment'] as const

/** The moment a link names (?login=…&stream=…&offset=…, &moment=… optional), or null when it names none or another view is asked for. */
export function linkedMoment(params: URLSearchParams): DiscoveryMoment | null {
  if (params.has('view') || !params.has('login') || !params.has('stream') || !params.has('offset')) return null
  const offsetSeconds = Number(params.get('offset'))
  if (!Number.isInteger(offsetSeconds)) return null
  return fromHubMoment({ login: params.get('login') || '', streamId: params.get('stream') || '', offsetSeconds,
    publicMomentId: params.get('moment') || undefined, label: 'Selected reaction' })
}

/** The strongest ready × (chat or emotes), or null when the hub sent no comparison to judge by. */
function bestLift(moment: Pick<DiscoveryMoment, 'comparison'>): number | null {
  let best: number | null = null
  for (const metric of [moment.comparison?.chat, moment.comparison?.emotes]) {
    if (!metric) continue
    // New from a zero average: it rose, however small the numbers.
    if (metric.state === 'new_activity') return Infinity
    if (metric.state === 'ready' && metric.multiplier != null && Number.isFinite(metric.multiplier)) best = Math.max(best ?? 0, metric.multiplier)
  }
  return best
}

/**
 * How strongly a moment rose, to pick the one a stream's card leads with: its best
 * ready ×, a rise from a zero average above any ×, and -1 with nothing to judge by.
 */
export function momentStrength(moment: Pick<DiscoveryMoment, 'comparison'>): number {
  return bestLift(moment) ?? -1
}

/** Whether Latest lists this moment (see the top of this file). */
export function shownOnMomentsPage(moment: Pick<DiscoveryMoment, 'offsetSeconds' | 'comparison'>): boolean {
  if (!(moment.offsetSeconds >= MOMENTS_START_SECONDS)) return false
  const lift = bestLift(moment)
  return lift == null || lift >= MOMENTS_MIN_X
}

/**
 * The open moment's × line in the C1 card's words (10-22): "3.7× more emotes
 * than this stream's earlier average". The detector's own signal first, then
 * the other one that rose; nothing when neither rose.
 */
export function momentLiftLine(moment: Pick<DiscoveryMoment, 'comparison' | 'reactionSignal'>): { x: string; what: string } | null {
  const order = moment.reactionSignal === 'emotes'
    ? [['emotes', moment.comparison?.emotes], ['chat', moment.comparison?.chat]] as const
    : [['chat', moment.comparison?.chat], ['emotes', moment.comparison?.emotes]] as const
  for (const [what, metric] of order) {
    // "1.0× more" would claim a rise that rounds away; such a minute keeps the plain summary.
    if (metric?.state !== 'ready' || metric.multiplier == null || !Number.isFinite(metric.multiplier) || metric.multiplier < 1.05) continue
    // pulse-core's strength figure (Z06, 11-13)
    return { x: `${formatLiftRatio(metric.multiplier)}×`, what }
  }
  return null
}

/** A game on the covers row: its name (the page's `category` filter), a Twitch cover when one is exact, and its moments. */
export interface MomentsGame {
  name: string
  categoryId?: string
  art: string | null
  /** The streams playing it, where the shared cover lookup (the hub's GameArt) reads a cover the feed did not send. */
  streamIds: string[]
  moments: number
}

/** A cover 285 × 380, so a card about 112 px wide stays sharp at 2×. */
function coverArt(url: string | undefined, id: string | undefined): string | null {
  if (!url) return null
  const sized = url.replace(/-\d+x\d+\.(jpe?g|png|webp)$/i, '-285x380.$1')
  // a supplied cover must stay Twitch's own box art for its id; the name-only fallbacks have no id to check
  return !id || isExactCategoryBoxArt(sized, id) ? sized : null
}

/** The games in a list, most moments first, then by name (M1, 10-22: the games on top). */
export function momentsGames(moments: ReadonlyArray<Pick<DiscoveryMoment, 'category' | 'categoryId' | 'boxArtUrl' | 'categoryMetadataRejected'> & { streamId?: string }>): MomentsGame[] {
  const streams = new Map<string, Set<string>>()
  for (const moment of moments) {
    if (moment.category && moment.streamId) streams.set(moment.category, (streams.get(moment.category) ?? new Set()).add(moment.streamId))
  }
  return loadedCategories(moments)
    .map(c => ({ name: c.name, categoryId: c.categoryId, art: coverArt(c.boxArtUrl, c.categoryId), streamIds: [...streams.get(c.name) ?? []], moments: c.count }))
    .sort((a, b) => b.moments - a.moments || a.name.localeCompare(b.name))
}

/** A game's name from its Twitch id (the hub's "?game=" links), from the moments held; null when none has it. */
export function momentsGameName(id: string, moments: ReadonlyArray<Pick<DiscoveryMoment, 'category' | 'categoryId'>>): string | null {
  return moments.find(m => m.categoryId === id && m.category)?.category ?? null
}

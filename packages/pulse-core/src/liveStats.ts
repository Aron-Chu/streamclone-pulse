// Live stats derivation for the Analytics Live Stats Band (Requirement 18).
//
// Pure, dependency-free helpers that turn an AnalyticsStreamDetail-shaped
// payload (the response of GET /v1/analytics/channels/{login}/live) into the
// compact set of numbers the Live_Stats_Band renders every 15 seconds:
// current viewers + 5-minute delta, chat/min (1-minute and 5-minute average
// with a trend arrow), emotes/min split by provider, the top emotes, a data
// confidence state, and a 60-point sparkline series.

/** Refresh cadence for the Live_Stats_Band (Req 18.1). */
export const LIVE_REFRESH_MS = 15000

/** Request timeout after which the band keeps last values + stale indicator (Req 18.5). */
export const LIVE_REQUEST_TIMEOUT_MS = 5000

/** Number animation duration window in ms (Req 18.2). */
export const NUMBER_ANIM_MIN_MS = 200
export const NUMBER_ANIM_MAX_MS = 300

/** Maximum sparkline points at 1-point-per-minute resolution (Req 18.3). */
export const SPARKLINE_MAX_POINTS = 60

/** Maximum number of top emote images displayed per update cycle (Req 18.1). */
export const MAX_TOP_EMOTES = 3

/**
 * Window (in minutes) used to compute the viewer delta and the 5-minute chat
 * average. The "5-minute delta" compares the current viewers to the value five
 * completed minutes earlier (Req 18.1).
 */
export const DELTA_WINDOW_MINUTES = 5

/**
 * Relative tolerance for the chat trend arrow. The 1-minute rate is "stable"
 * when it is within 10% of the 5-minute average, otherwise up/down (Req 18.1).
 */
export const TREND_STABLE_RATIO = 0.1

/**
 * Minimum number of completed chat-bearing rollup minutes before the band is
 * confident enough to report "Synced" for a stream that is no longer live.
 */
export const SYNCED_ROLLUP_THRESHOLD = 5

/** A live metadata snapshot older than this is still useful, but not current. */
export const LIVE_METADATA_STALE_AFTER_SECONDS = 90

export type TrendDirection = 'up' | 'down' | 'stable'

export type ViewerDataState = 'fresh' | 'stale' | 'unknown'

/** Minimal live viewer metadata shape shared by extension and portal adapters. */
export interface LiveViewerMetadata {
  available?: boolean
  isLive?: boolean | null
  viewerCount?: number | null
  snapshotTime?: string | null
  freshnessSeconds?: number | null
}

/**
 * Data confidence states surfaced by the band (Req 18.1). They communicate how
 * much to trust the displayed numbers, not how exciting the stream is.
 */
export type LiveConfidenceState =
  | 'Waiting for first minute'
  | 'Collecting'
  | 'Stats only'
  | 'Synced'

/** Collection state of the stream detail response. Mirrors AnalyticsStreamDetail.state. */
export type StreamCollectionState = 'live' | 'historical' | 'not_collected' | 'syncing'

/** Minimal rollup shape needed for live stats. Mirrors AnalyticsMinuteRollup. */
export interface LiveStatsRollup {
  minuteTs?: string
  /** Explicit backend finalization state; absent preserves the legacy heuristic. */
  finalized?: boolean
  viewerAvg?: number
  viewerMax?: number
  viewerLatest?: number
  viewerSamples?: number
  chatCount?: number
  totalEmoteCount?: number
  seventvEmoteCount?: number
  emotes?: Record<string, number>
  missing?: boolean
}

/** Minimal top-emote shape. Mirrors AnalyticsTopEmote. */
export interface LiveTopEmote {
  key?: string
  name: string
  id?: string
  provider?: string
  imageUrl?: string
  count: number
}

export interface LiveStatsInput {
  state: StreamCollectionState
  rollups: LiveStatsRollup[]
  topEmotes?: LiveTopEmote[]
  liveMetadata?: LiveViewerMetadata | null
  /** Stream-level average viewers (TwitchTracker / Helix), 0 when unknown. */
  avgViewers?: number
  /** Stream-level peak viewers (TwitchTracker / Helix), 0 when unknown. */
  peakViewers?: number
}

/** Per-provider emote rate for the current (most recent completed) minute. */
export interface EmoteProviderRate {
  provider: string
  perMinute: number
}

export interface LiveStats {
  currentViewers: number | null
  /** Provenance/freshness of the current viewer value. */
  viewerState: ViewerDataState
  viewerSource: 'liveMetadata' | 'rollup' | 'unknown'
  /** True when currentViewers is a carried last-known sample, not the latest minute. */
  viewersStale: boolean
  /** Signed change in viewers over the last DELTA_WINDOW_MINUTES, or null if unknown. */
  viewerDelta5m: number | null
  /**
   * Chat messages in the most recent completed minute, or null when no minute
   * is complete or its chat count was left out (unknown, shown as "—").
   */
  chatPerMin1m: number | null
  /**
   * Average chat messages/minute over the last DELTA_WINDOW_MINUTES completed
   * minutes whose chat count is known, or null when none is.
   */
  chatPerMin5m: number | null
  /** Stable while either chat figure is unknown. */
  chatTrend: TrendDirection
  /** Emotes/min split by provider for the most recent completed minute (Req 18.1). */
  emoteProviderRates: EmoteProviderRate[]
  /** Whether at least one provider reported emote activity this minute. */
  hasProviderSplit: boolean
  /** Total emotes/min for the most recent completed minute, or null when unknown. */
  totalEmotePerMin: number | null
  /** Up to MAX_TOP_EMOTES top emotes with images. */
  topEmotes: LiveTopEmote[]
  confidence: LiveConfidenceState
  /** Count of non-missing rollup minutes available. */
  completedRollupCount: number
  /** Up to SPARKLINE_MAX_POINTS chat-per-minute values, oldest first (Req 18.3). */
  sparkline: number[]
}

/** A rollup that actually carries data (not a synthetic gap-fill row). */
function isCompletedRollup(r: LiveStatsRollup): boolean {
  if (r.missing) return false
  if (typeof r.finalized === 'boolean') return r.finalized
  return (
    (r.viewerSamples ?? 0) > 0 ||
    (r.chatCount ?? 0) > 0 ||
    (r.totalEmoteCount ?? 0) > 0
  )
}

/** How long after a minute starts its 0 can still mean "not counted yet". */
const COUNT_SETTLES_MS = 3 * 60_000

/**
 * Leaves out a live stream's newest minute while its chat isn't counted yet. The server
 * sends the row with its viewers first and the chat about 15 seconds later (seen 30 Dec
 * 2026), so a busy chat read 0 once a minute. A silent minute still reads 0: the next
 * row, or the time above, settles it.
 */
function withoutUncountedMinute(completed: LiveStatsRollup[], nowMs: number): LiveStatsRollup[] {
  const last = completed[completed.length - 1]
  const before = completed[completed.length - 2]
  if (!last || !before || last.finalized === true) return completed
  if (last.chatCount !== 0 || (last.totalEmoteCount ?? 0) > 0 || !((before.chatCount ?? 0) > 0)) return completed
  const start = last.minuteTs ? Date.parse(last.minuteTs) : Number.NaN
  return start <= nowMs && nowMs < start + COUNT_SETTLES_MS ? completed.slice(0, -1) : completed
}

/** A count the backend sent (clamped at 0), or null when it left the count out. */
function measuredCount(value: number | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, value)
}

function viewerOf(r: LiveStatsRollup): number | null {
  if (r.missing || (r.viewerSamples != null && r.viewerSamples <= 0)) return null
  const latest = r.viewerLatest
  if (typeof latest === 'number' && Number.isFinite(latest) && latest > 0) return latest
  const average = r.viewerAvg
  if (typeof average === 'number' && Number.isFinite(average) && average > 0) return average
  // An explicit sampled zero is a measured value. An omitted viewer field is
  // not, and must remain unknown rather than becoming a displayed 0.
  if (r.viewerSamples != null && r.viewerSamples > 0) {
    if (typeof latest === 'number' && Number.isFinite(latest) && latest >= 0) return latest
    if (typeof average === 'number' && Number.isFinite(average) && average >= 0) return average
  }
  return null
}

function liveMetadataViewerValue(metadata: LiveViewerMetadata | null | undefined): number | null {
  if (!metadata || metadata.available === false || metadata.isLive === false) return null
  const value = metadata.viewerCount
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  return Math.round(value)
}

/** Resolve the explicit freshness state carried by live metadata. */
export function resolveViewerDataState(
  metadata: LiveViewerMetadata | null | undefined,
  nowMs = Date.now(),
): ViewerDataState {
  if (liveMetadataViewerValue(metadata) == null) return 'unknown'
  const freshnessSeconds = metadata?.freshnessSeconds
  if (typeof freshnessSeconds === 'number' && Number.isFinite(freshnessSeconds) && freshnessSeconds >= 0) {
    return freshnessSeconds <= LIVE_METADATA_STALE_AFTER_SECONDS ? 'fresh' : 'stale'
  }
  const snapshotMs = metadata?.snapshotTime ? Date.parse(metadata.snapshotTime) : Number.NaN
  if (Number.isFinite(snapshotMs) && Number.isFinite(nowMs)) {
    const ageSeconds = Math.max(0, (nowMs - snapshotMs) / 1000)
    return ageSeconds <= LIVE_METADATA_STALE_AFTER_SECONDS ? 'fresh' : 'stale'
  }
  return 'unknown'
}

/**
 * Decide the trend arrow for the 1-minute chat rate relative to the 5-minute
 * average (Req 18.1). The rate is "stable" when within TREND_STABLE_RATIO of
 * the average. When the average is zero, any positive 1-minute rate trends up.
 */
export function computeTrend(
  oneMinRate: number,
  fiveMinAvg: number,
  ratio: number = TREND_STABLE_RATIO,
): TrendDirection {
  const one = Number.isFinite(oneMinRate) ? oneMinRate : 0
  const five = Number.isFinite(fiveMinAvg) ? fiveMinAvg : 0

  if (five <= 0) {
    return one > 0 ? 'up' : 'stable'
  }

  const tolerance = Math.abs(five) * ratio
  const diff = one - five
  if (Math.abs(diff) <= tolerance) return 'stable'
  return diff > 0 ? 'up' : 'down'
}

/**
 * Split the most recent completed minute's emote count by provider (Req 18.1).
 * The live rollup distinguishes 7TV from the remaining (Twitch/FFZ/native)
 * counts, so we surface "7TV" and "Other" lanes when each has activity.
 */
export function splitEmoteProviderRates(rollup: LiveStatsRollup | undefined): EmoteProviderRate[] {
  if (!rollup) return []
  const total = Math.max(0, Math.round(rollup.totalEmoteCount ?? 0))
  const seventv = Math.max(0, Math.round(rollup.seventvEmoteCount ?? 0))
  const other = Math.max(0, total - seventv)

  const rates: EmoteProviderRate[] = []
  if (seventv > 0) rates.push({ provider: '7TV', perMinute: seventv })
  if (other > 0) rates.push({ provider: 'Other', perMinute: other })
  return rates
}

/**
 * Determine the data-confidence state for the band (Req 18.1).
 */
export function liveConfidenceState(input: LiveStatsInput): LiveConfidenceState {
  const rollups = input.rollups ?? []
  const completed = rollups.filter(isCompletedRollup)
  const chatBearing = completed.filter(r => (r.chatCount ?? 0) > 0).length
  const hasTrackerAverages = (input.avgViewers ?? 0) > 0 || (input.peakViewers ?? 0) > 0
  const isLive = input.state === 'live' || input.state === 'syncing'
  const hasLiveViewerMetadata = isLive && liveMetadataViewerValue(input.liveMetadata) != null

  if (completed.length === 0) {
    if (hasTrackerAverages || hasLiveViewerMetadata) return 'Stats only'
    if (isLive) return 'Waiting for first minute'
    return 'Waiting for first minute'
  }

  if (chatBearing >= SYNCED_ROLLUP_THRESHOLD) return 'Synced'

  if (isLive) return hasLiveViewerMetadata && chatBearing === 0 ? 'Stats only' : 'Collecting'

  if (chatBearing > 0) return 'Synced'
  if (hasTrackerAverages) return 'Stats only'
  return 'Collecting'
}

/**
 * Build the sparkline series (chat messages per minute) for up to the most
 * recent SPARKLINE_MAX_POINTS completed minutes, oldest first (Req 18.3).
 */
export function buildSparkline(
  rollups: LiveStatsRollup[],
  maxPoints: number = SPARKLINE_MAX_POINTS,
): number[] {
  const completed = (rollups ?? []).filter(isCompletedRollup)
  const limit = Math.max(0, Math.floor(maxPoints))
  const recent = limit > 0 ? completed.slice(-limit) : []
  return recent.map(r => Math.max(0, Math.round(r.chatCount ?? 0)))
}

/**
 * Derive the full set of live stats from a stream detail payload (Req 18.1,
 * 18.3). Pure and deterministic: identical input yields identical output.
 */
/** Last known non-zero viewers in completed minutes (Helix trailing gaps often omit samples). */
function lastKnownViewers(completed: LiveStatsRollup[]): number | null {
  for (let i = completed.length - 1; i >= 0; i -= 1) {
    const value = viewerOf(completed[i]!)
    if (value != null) return value
  }
  return null
}

export function deriveLiveStats(input: LiveStatsInput, nowMs = Date.now()): LiveStats {
  const rollups = input.rollups ?? []
  const completed = rollups.filter(isCompletedRollup)
  const last = completed[completed.length - 1]

  // Prefer last minute when it has viewers; otherwise carry forward during Helix gaps
  // so the band does not flash 0 / huge negative 5m deltas while chat still flows.
  const lastViewers = last ? viewerOf(last) : null
  const carriedViewers = lastViewers != null ? lastViewers : lastKnownViewers(completed)
  // Coverage metadata is a live snapshot. Never let stale live coverage
  // become the current viewer count on an offline channel or VOD surface.
  const isLive = input.state === 'live' || input.state === 'syncing'
  const metadataViewers = isLive ? liveMetadataViewerValue(input.liveMetadata) : null
  const metadataState = metadataViewers != null ? resolveViewerDataState(input.liveMetadata) : 'unknown'
  const currentViewers = metadataViewers ?? carriedViewers
  const viewerSource = metadataViewers != null ? 'liveMetadata' : currentViewers != null ? 'rollup' : 'unknown'
  const viewerState: ViewerDataState = metadataViewers != null
    ? metadataState
    : currentViewers == null
      ? 'unknown'
      : lastViewers == null
        ? 'stale'
        : 'fresh'
  const viewersStale = viewerState === 'stale'

  let viewerDelta5m: number | null = null
  if (currentViewers != null && viewerState === 'fresh' && completed.length > DELTA_WINDOW_MINUTES) {
    const prior = completed[completed.length - 1 - DELTA_WINDOW_MINUTES]
    if (prior) {
      const rawPrior = viewerOf(prior)
      const priorViewers =
        rawPrior != null
          ? rawPrior
          : lastKnownViewers(completed.slice(0, completed.length - DELTA_WINDOW_MINUTES))
      if (priorViewers != null) viewerDelta5m = currentViewers - priorViewers
    }
  }

  // Guardrail policy, "Quiet, not recorded, unknown": a left-out count is
  // unknown (null, shown as "—"), never a measured 0.
  const settled = isLive ? withoutUncountedMinute(completed, nowMs) : completed
  const lastSettled = settled[settled.length - 1]
  const lastChat = lastSettled ? measuredCount(lastSettled.chatCount) : null
  const chatPerMin1m = lastChat != null ? Math.round(lastChat) : null

  const knownChat = settled
    .slice(-DELTA_WINDOW_MINUTES)
    .map(r => measuredCount(r.chatCount))
    .filter((count): count is number => count != null)
  const chatPerMin5m =
    knownChat.length > 0
      ? knownChat.reduce((sum, count) => sum + count, 0) / knownChat.length
      : null

  const chatTrend =
    chatPerMin1m != null && chatPerMin5m != null ? computeTrend(chatPerMin1m, chatPerMin5m) : 'stable'

  const emoteProviderRates = splitEmoteProviderRates(lastSettled)
  const lastEmotes = lastSettled ? measuredCount(lastSettled.totalEmoteCount) : null
  const totalEmotePerMin = lastEmotes != null ? Math.round(lastEmotes) : null

  const topEmotes = (input.topEmotes ?? [])
    .filter(e => (e.count ?? 0) >= 0)
    .slice(0, MAX_TOP_EMOTES)

  return {
    currentViewers,
    viewerState,
    viewerSource,
    viewersStale,
    viewerDelta5m,
    chatPerMin1m,
    chatPerMin5m: chatPerMin5m != null ? Math.round(chatPerMin5m * 10) / 10 : null,
    chatTrend,
    emoteProviderRates,
    // A split needs two sources: one alone would repeat the headline ("Other 13" under 13).
    hasProviderSplit: emoteProviderRates.length > 1,
    totalEmotePerMin,
    topEmotes,
    confidence: liveConfidenceState(input),
    completedRollupCount: completed.length,
    sparkline: buildSparkline(rollups),
  }
}

/** Glyph for a trend arrow direction, for compact rendering. */
export function trendArrowGlyph(trend: TrendDirection): string {
  switch (trend) {
    case 'up':
      return '▲'
    case 'down':
      return '▼'
    default:
      return '▬'
  }
}

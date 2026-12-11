import { DEFAULT_PRODUCTION_BACKEND_URL } from './auth'
import { hubDataAsOf } from './hubDataAge'
import { measurementTimeIso, measurementTimeMs } from '@streampulse/pulse-core'
import { apiClient, getBackendUrl, isApiError, type ApiError } from './apiClient'
import { hubReadTimeoutMs, publicHubPath, takePrimedPublicHub } from './hubEarlyFetch'
import type { HubApiWindow } from './hubWindows'
import { absolutizeEmoteAssetUrl } from './emoteAssetUrl'
import { resolveBackendSource } from './backendSource'
import {
  normalizeHubChannelScreenerFields,
  normalizeHubChannelScreenerV1,
  type HubChannelScreenerFields,
  type HubChannelScreenerV1,
} from './channelScreenerContract'
import {
  normalizeHubEmoteMarket,
  type HubEmoteMarket,
} from './emoteMarketContract'
import {
  normalizeHubPublicClips,
  type HubPublicClip,
} from './publicClipsContract'
import {
  normalizeLiveWireMomentComparison,
  type LiveWireMomentComparison,
} from './liveWire'
import { verifiedArchiveArtwork, type ArchiveArtwork } from './archiveArtwork'

/**
 * Mirrors PublicHubResponse from streampulse-backend/internal/analytics/hub_overview.go.
 * The /v1/public/hub endpoint is unauthenticated and hosted-safe: it only ever
 * returns aggregate corpus counts and bounded per-minute activity, never raw
 * rollups, emote maps, or principals.
 */

export interface HubCorpus {
  streamsTracked: number
  momentsDetected: number
  chatMessagesProcessed: number
  emotesIndexed: number
  vodsAnalyzed: number
}

export interface HubCoverage {
  liveChannels: number
  trackingMax: number
  backfillActive: number
  backfillMax: number
  syncActive: number
  emotesIndexed: number
  databaseOk: boolean
  state: 'operational' | 'degraded' | 'critical' | string
}

/** Aggregate Top-500 roster metadata-tracker state counts (no per-channel rows). */
export interface HubRosterSummary {
  live: number
  collectorTracking: number
  expectedCollectorRows: number
  liveCollectorDeficitRows: number
  metadataOnly: number
  metadataStale: number
  admissionFeatureDisabled: number
  admissionDisabled: number
  capacityBlocked: number
  warming: number
  /** IRC-connected configured-roster rows aged past warming without chat. */
  connectedQuiet?: number
  collecting: number
  viewerOnly: number
  zeroChatAfterAge: number
  /** Configured-roster rows with confirmed chat/emote rollup signal. */
  configuredRosterConfirmed?: number
  /** IRC-active configured-roster rows still unresolved after canonical lookup. */
  configuredRosterUnresolved?: number
}

/**
 * Single semantic owner for configured-roster display totals.
 * Conservation: confirmed + unresolved == live (when live > 0 and payload is consistent).
 * Warming / connected-quiet are diagnostic subcategories — never folded into unresolved.
 */
export interface ConfiguredRosterDisplay {
  live: number
  confirmed: number
  unresolved: number
  warming: number
  connectedQuiet: number
  /** True when counts are finite, non-negative, and conserve against live. */
  consistent: boolean
  /** Present when the payload is impossible or overflows; UI should degrade visibly. */
  inconsistencyReason?: string
}

function sanitizeRosterCount(value: unknown): { count: number; invalid: boolean } {
  if (value == null || value === '') return { count: 0, invalid: false }
  const n = Number(value)
  if (!Number.isFinite(n)) return { count: 0, invalid: true }
  if (n < 0) return { count: 0, invalid: true }
  return { count: Math.floor(n), invalid: false }
}

/**
 * Resolve display totals for configured-roster confirmed/unresolved.
 * Does not invent healthy totals when the backend is inconsistent — keeps
 * server-owned unresolved (never warming+quiet) and marks `consistent=false`.
 * Legacy payloads without configuredRoster* fields skip conservation errors.
 */
export function resolveConfiguredRosterDisplay(
  roster: Pick<
    HubRosterSummary,
    | 'live'
    | 'collecting'
    | 'warming'
    | 'connectedQuiet'
    | 'configuredRosterConfirmed'
    | 'configuredRosterUnresolved'
  >,
): ConfiguredRosterDisplay {
  const liveParsed = sanitizeRosterCount(roster.live)
  const warmingParsed = sanitizeRosterCount(roster.warming)
  const quietParsed = sanitizeRosterCount(roster.connectedQuiet ?? 0)
  const hasExplicitConfirmed = roster.configuredRosterConfirmed != null
  const hasExplicitUnresolved = roster.configuredRosterUnresolved != null
  const confirmedSource = hasExplicitConfirmed
    ? roster.configuredRosterConfirmed
    : roster.collecting
  const confirmedParsed = sanitizeRosterCount(confirmedSource)

  let unresolvedParsed: { count: number; invalid: boolean }
  if (hasExplicitUnresolved) {
    unresolvedParsed = sanitizeRosterCount(roster.configuredRosterUnresolved)
  } else if (hasExplicitConfirmed && liveParsed.count > 0 && !confirmedParsed.invalid) {
    unresolvedParsed = {
      count: Math.max(0, liveParsed.count - confirmedParsed.count),
      invalid: false,
    }
  } else {
    unresolvedParsed = { count: 0, invalid: false }
  }

  const live = liveParsed.count
  const confirmed = confirmedParsed.count
  const unresolved = unresolvedParsed.count
  const warming = warmingParsed.count
  const connectedQuiet = quietParsed.count

  const invalidBits = [
    liveParsed.invalid ? 'live' : '',
    confirmedParsed.invalid ? 'confirmed' : '',
    unresolvedParsed.invalid ? 'unresolved' : '',
    warmingParsed.invalid ? 'warming' : '',
    quietParsed.invalid ? 'connectedQuiet' : '',
  ].filter(Boolean)

  let consistent = invalidBits.length === 0
  let inconsistencyReason: string | undefined
  const conservationApplicable = hasExplicitConfirmed || hasExplicitUnresolved

  if (invalidBits.length > 0) {
    inconsistencyReason = `Invalid roster counts: ${invalidBits.join(', ')}`
  } else if (conservationApplicable && live > 0 && confirmed + unresolved !== live) {
    consistent = false
    inconsistencyReason = `confirmed (${confirmed}) + unresolved (${unresolved}) != live (${live})`
  } else if (
    conservationApplicable &&
    live > 0 &&
    (warming > unresolved || connectedQuiet > unresolved)
  ) {
    // Subcategories may overlap each other but must not exceed the unresolved bucket.
    consistent = false
    inconsistencyReason = `warming/connectedQuiet overflow unresolved (${unresolved})`
  }

  return {
    live,
    confirmed,
    unresolved,
    warming,
    connectedQuiet,
    consistent,
    inconsistencyReason,
  }
}

/** Aggregate backfill job counts for a corpus tier (hosted-safe). */
export interface HubTierCounts {
  queued: number
  running: number
  done: number
  skipped: number
  failed: number
  total: number
  eligible: number
  oldestQueuedSeconds?: number
}

/**
 * Ingest-core observability block from streampulse-backend hub_ingest.go.
 * activeCollectors alone is not proof chat rollups are writing — pair with
 * chatActive5m / roster.configuredRosterConfirmed.
 */
export interface HubIngest {
  tieringEnabled: boolean
  coreEnabled: boolean
  dualReadMode: boolean
  shadowMode: boolean
  desiredCollectors: number
  activeCollectors: number
  boundCollectors?: number
  /** Bound-stream proxy until ROOMSTATE join-ack is exposed. */
  joinAcknowledged?: number
  awaitingJoin?: number
  connectedQuiet?: number
  chatActive5m?: number
  chatActive15m?: number
  reconnecting?: number
  unexpectedParts?: number
  admitLagSeconds: number
  joinRate1m: number
  partRate1m: number
  state: 'operational' | 'admit_lag' | 'saturated' | 'legacy' | string
}

/**
 * Hosted-safe corpus pipeline: Top-N roster tracker + Silver/Gold tier counts.
 * Aggregate counts — never per-channel rows, logins, stream IDs, or job errors.
 */
export interface HubCorpusPipeline {
  /** False when this is only the defensive empty shape, not a backend projection. */
  available?: boolean
  generatedAt: string
  state: 'healthy' | 'degraded' | 'critical' | string
  topN: number
  liveAdmissionEnabled: boolean
  liveAdmissionTopN: number
  maxActiveIrcChannels: number
  collectorActive: number
  collectorMax: number
  metadataSampledAgoSeconds?: number
  roster: HubRosterSummary
  silver: HubTierCounts
  gold: HubTierCounts
}

export interface HubBucketEmote {
  name: string
  provider?: string
  imageUrl?: string
  count: number
}

/**
 * Coverage metadata for the viewer sum in one activity bucket.
 *
 * The backend emits the flat `viewerContributors`,
 * `viewerExpectedContributors`, and `viewerCoverage` fields on activity
 * points.  The nested shape is accepted as an additive compatibility shape so
 * the portal can consume an intermediary deployment without treating missing
 * metadata as a complete global total.
 */
export type HubViewerCoverageState = 'complete' | 'partial' | 'unknown' | string

export interface HubViewerCoverage {
  contributors?: number
  sampledContributors?: number
  expectedContributors?: number
  coveragePct?: number
  state?: HubViewerCoverageState
  complete?: boolean
}

/** Provider coverage is intentionally separate from the provider count. A
 * provider row can be a measured zero, an absent row, or a lower-bound value
 * from an older payload. */
export interface HubProviderCoverage {
  measured?: boolean
  measuredBuckets?: number
  expectedBuckets?: number
  state?: 'complete' | 'partial' | 'unknown' | 'unavailable' | string
  complete?: boolean
  lowerBound?: boolean
}

export type HubProviderCoverageMap = Record<string, HubProviderCoverage | boolean | string>

/** How a non-measured hub activity bucket was accounted for. */
export type HubActivityGapKind = 'attested' | 'unmeasured' | string

export interface HubActivityPoint {
  t: number
  chat: number
  /** All-provider emote count for the minute (7TV + Twitch + FFZ + BTTV). */
  emotes?: number
  seventv: number
  twitch?: number
  bttv?: number
  ffz?: number
  /** Exact count for provider IDs that are not 7TV/Twitch/BTTV/FFZ. */
  other?: number
  viewers: number
  /** Client compatibility marker: corpus viewers cannot join a roster snapshot timeline. */
  viewerSourceMismatch?: boolean
  /** Number of distinct channels contributing the viewer sum in this bucket. */
  viewerContributors?: number
  /** Number of channels successfully sampled in this bucket, including offline channels. */
  viewerSampledContributors?: number
  /** Historical eligible/live denominator for the viewer sum, when known. */
  viewerExpectedContributors?: number
  /** Backend classification: complete, partial, or unknown. */
  viewerCoverage?: HubViewerCoverageState
  /** Optional percentage supplied by newer backends. */
  viewerCoveragePct?: number
  /** Explicit complete flag accepted for additive contract versions. */
  viewerComplete?: boolean
  /** Nested additive form accepted during contract rollout. */
  viewerCoverageDetail?: HubViewerCoverage
  /** Per-provider measured/partial state for this bucket. */
  providerCoverage?: HubProviderCoverageMap
  /** Exact provider-counter provenance for this bucket. */
  providerCountsComplete?: boolean
  /** True when one or more legacy top-N emote maps only provide a lower bound. */
  providerCountsLowerBound?: boolean
  /**
   * Three-valued chat measurement contract:
   * true = measured (including a legitimate zero), false = known gap,
   * undefined = legacy payload with unknown measurement provenance.
   */
  hasChatRollup?: boolean
  hasViewerRollup?: boolean
  /**
   * Gap provenance when the bucket is not measured data:
   * - `attested` = backend registered known-gap (never invent zeros as measured)
   * - `unmeasured` = client chart-grid placeholder (not measured; not attested)
   */
  gapKind?: HubActivityGapKind
  /** False when the bucket period has not ended yet (open/in-progress). */
  bucketComplete?: boolean
  /** Highest-count emotes for the bucket (top 10 for inspector; chart tooltip slices to 3). */
  topEmotes?: HubBucketEmote[]
  /**
   * The bucket's top emotes include chat refilled from VODs after an outage, so
   * those counts are lower bounds (only channels that left a VOD count). The
   * chat and provider totals stay live-only.
   */
  refilled?: boolean
}

export interface HubActivity {
  points: HubActivityPoint[]
  /** Requested activity window (minutes). Preserved even when served data is shorter. */
  windowMinutes: number
  /** Actual bucket cadence in minutes for the returned points. */
  bucketMinutes?: number
  /** Explicit backend request window. Falls back to windowMinutes for legacy payloads. */
  requestedWindowMinutes?: number
  /** Explicit backend served window. Falls back to availableWindowMinutes for legacy payloads. */
  servedWindowMinutes?: number
  channelCount: number
  peakViewersAt?: number
  livePoolViewerSum?: number
  /**
   * Honesty contract: a complete range is explicitly
   * `source=historical_projection,state=healthy`; fallback is
   * `source=live_pool_fallback,reason=historical_projection_unavailable`.
   * availableWindowMinutes is the actual served span when it differs from the
   * request. Do not treat windowMinutes alone as proof of complete history.
   *
   * Known-gap registry (when present):
   * - measuredWindowMinutes = actual data buckets only
   * - accountedWindowMinutes = measured + attested registered gaps
   * - registeredGapCount = attested gaps inside the served window
   * Never treat measured == full request as true when registered gaps exist.
   */
  state?: 'healthy' | 'ok' | 'degraded' | 'empty' | string
  source?: 'historical_projection' | 'live_pool_fallback' | string
  projectionGeneration?: string
  reason?: 'historical_projection_unavailable' | string
  availableWindowMinutes?: number
  measuredWindowMinutes?: number
  accountedWindowMinutes?: number
  registeredGapCount?: number
  /** Optional aggregate provider lane coverage for the requested window. */
  providerCoverage?: HubProviderCoverageMap
  /** False/omitted means provider lanes are not a complete decomposition of
   * the authoritative all-provider `point.emotes` total. */
  providerTotalsComplete?: boolean
}

export interface HubEmoteIntel {
  scope?: 'tracked_live_pool'
  windowMinutes?: number
  asOf?: string
  biggestPeakUnit?: 'emote_uses_per_channel_minute'
  emotesPerMin: number
  topEmoteSharePct: number
  uniqueEmotes: number
  biggestPeakPerMin: number
  seventvSharePct: number
  providerShares: HubProviderShare[]
}

export interface HubProviderShare {
  provider: string
  count: number
  sharePct: number
}

export interface HubEmote {
  /** Provider-qualified emote identity. Display names are not stable identifiers. */
  id?: string
  name: string
  provider?: string
  imageUrl?: string
  count: number
  sharePct: number
  zeroWidth?: boolean
  animated?: boolean
}

export interface HubMover {
  login: string
  displayName?: string
  category?: string
  profileImageUrl?: string
  viewers: number
  /** All-provider emote velocity (Twitch + 7TV + FFZ + BTTV) for the recent window. */
  emotesPerMin?: number
  /** 7TV subset retained for provider-mix context and legacy fallback. */
  seventvPerMin: number
  chatPerMin: number
  trendPct: number
  trendSignal?: boolean
}

export type HubCoverageState =
  | 'synced'
  | 'collecting'
  | 'warming'
  | 'chat_only'
  | 'viewer_only'
  | 'partial'
  | 'stats_only'
  | string

export interface HubLiveChannel {
  login: string
  displayName?: string
  title?: string
  category?: string
  profileImageUrl?: string
  streamId?: string
  startedAt?: string
  viewers: number
  chatPerMin: number
  /** All-provider emote velocity (Twitch + 7TV + FFZ + BTTV) for the recent window. */
  emotesPerMin?: number
  /** 7TV subset retained for provider-mix context and legacy fallback. */
  seventvPerMin: number
  coverageState: HubCoverageState
  trendPct: number
  trendSignal?: boolean
  streamingTogether?: boolean
  hostLogin?: string
  togetherWith?: string[]
  /** Backend-owned screener fields — never invent from client poll history. */
  screener?: HubChannelScreenerFields
  /**
   * Backend screener v1 (`screener.version === 1`), additive beside the legacy
   * fields. Read "× usual" only through the gates in channelScreenerContract.ts.
   */
  screenerV1?: HubChannelScreenerV1
  /** Set on Kick rows only (the wire's "kick"); absent is Twitch. `login` is then the Kick channel's slug. */
  platform?: 'kick'
  /** Kick only: some of the window's messages may be missing (a webhook gap), so its counts may be low (board pick 3A). */
  partlyCounted?: boolean
}

export type HubMomentKind =
  | 'live_attach'
  | 'chat_spike'
  | 'emote_spike'
  | 'backfill_queued'
  | 'backfill_done'
  | string

export interface HubMoment {
  kind: HubMomentKind
  login?: string
  displayName?: string
  streamId?: string
  label: string
  detail?: string
  magnitude?: number
  at: number
  topEmotes?: HubEmote[]
}

export interface HubFeaturedMoment {
  offsetSeconds: number
  score: number
  label: string
  kind?: string
  source?: string
  chatPerMin?: number
  emotesPerMin?: number
  viewers?: number
  viewerDelta?: string
  topEmoteCode?: string
  topEmotes?: HubEmote[]
  confidence?: number
  vodState?: string
}

/** Network-wide live IRC peak row for Pulse Moments Live (multi-channel). */
export interface HubLivePulseMoment extends HubFeaturedMoment {
  /** Stable public detector-event identity used by Newsroom story references. */
  publicMomentId?: string
  /** Opaque server-issued reference for eligible ReplayForge handoff. */
  handoffRef?: string
  login?: string
  displayName?: string
  profileImageUrl?: string
  streamId?: string
  vodId?: string
  /** Wall-clock peak time (unix ms). */
  at?: number
  category?: string
  /** Exact backend category segment identity and allowlisted display artwork. */
  categoryId?: string
  boxArtUrl?: string
  /** Frontend-only fail-closed signal; prevents legacy name artwork after rejected explicit metadata. */
  categoryMetadataRejected?: true
  streamStartedAt?: number
  activityTag?: string
  /** The backend's stream-edge flag ('opening' | 'closing'), once a release sends one here; it wins over the site's rule (E1). */
  streamEdge?: string
  /** Same-stream history strictly before this event; absent until qualified. */
  comparison?: LiveWireMomentComparison
  /** Verified archive display metadata. Never grants replay or media access. */
  archiveArtwork?: ArchiveArtwork
}

export interface HubFeaturedChartPoint {
  offsetSeconds: number
  chatNorm: number
  viewersNorm: number
  emotesNorm: number
  heat: number
}

export interface HubFeaturedEmoteBurst {
  code: string
  provider?: string
  imageUrl?: string
  count: number
  deltaPct?: number
  peakOffset?: string
  peakOffsetSeconds?: number
  sharePct?: number
}

export interface HubFeaturedCoverageRow {
  label: string
  value: string
  ok: boolean
}

export interface HubFeaturedSession {
  state: 'empty' | 'ready' | string
  reason?: string
  login?: string
  displayName?: string
  streamId?: string
  category?: string
  startedAt?: string
  vodId?: string
  viewers?: number
  chatPerMin?: number
  seventvPerMin?: number
  peakCount?: number
  dataCoveragePct?: number
  topMoments?: HubFeaturedMoment[]
  chartPoints?: HubFeaturedChartPoint[]
  topEmoteBursts?: HubFeaturedEmoteBurst[]
  coverageTruth?: HubFeaturedCoverageRow[]
}

export type PublicHubInput = Omit<Partial<PublicHub>, 'corpusPipeline'> & {
  corpusPipeline?: HubCorpusPipelineInput
}

export interface PublicHub {
  generatedAt: string
  /** Additive backend build/version provenance when the hub endpoint supplies it. */
  backendVersion?: string
  poolSize: number
  corpus: HubCorpus
  coverage: HubCoverage
  corpusPipeline: HubCorpusPipeline
  /** Present when analytics runs ingest-core; omit/legacy when unset. */
  ingest?: HubIngest
  activity: HubActivity
  emoteIntel: HubEmoteIntel
  topEmotes: HubEmote[]
  topMovers: HubMover[]
  /** Twitch rows only: Kick rows are moved to `kickLiveChannels` (splitLivePlatforms). */
  liveChannels: HubLiveChannel[]
  /** Kick's live rows, set only when there is at least one; only Busiest now draws them for now. */
  kickLiveChannels?: HubLiveChannel[]
  /** Kick channels tracked, set only beside Kick rows. */
  kickPoolSize?: number
  moments: HubMoment[]
  liveActivity?: HubLiveActivity
  livePulseMoments: HubLivePulseMoment[]
  /** Network moments cover detected peaks in currently live sessions, independent of the chart range. */
  livePulseMomentsScope?: 'current_live_session_peaks'
  livePulseMomentsStatus?: 'ready' | 'fallback' | 'no_peaks' | string
  livePulseMomentsReason?: string
  featuredSession: HubFeaturedSession
  /** Optional Emote Market breadth/rotation — gated until backend ships fields. */
  emoteMarket?: HubEmoteMarket | null
  /** Optional public published clips — never beta candidate queue. */
  publicClips?: HubPublicClip[]
}

interface PublicStatsSnapshot {
  streamsTracked?: number
  momentsDetected?: number
  chatMessagesProcessed?: number
  emotesIndexed?: number
  vodsAnalyzed?: number
  updatedAt?: string
}

interface PublicStatusSnapshot {
  status?: string
  api?: string
  version?: string
  backendVersion?: string
  degraded?: boolean
  updatedAt?: string
  components?: {
    api?: string
    coverage?: string
    corpus?: string
  }
}

export type PublicHubActivityWindow = HubApiWindow

export type PublicHubLoadSource = 'full' | 'stats-fallback' | 'cache'

/** Sanitized corpus peaks for one activity-chart bucket. */
export interface PublicHubMomentsResponse {
  bucketT: number
  bucketStart: string
  bucketEnd: string
  hubGeneratedAt: string
  source: string
  status: 'ready' | 'empty' | string
  reason?: string
  activityWindowMinutes: number
  moments: HubLivePulseMoment[]
}

export interface HubLifecycleEvent {
  id: string
  kind: 'went_live' | 'went_offline'
  channel: { id: string; login: string; displayName?: string; avatarUrl?: string }
  streamId: string
  occurredAt: string
  detectedAt: string
  lastSeenLiveAt?: string | null
  timestampPrecision: 'twitch_started_at' | 'observed_after_confirmation'
  category?: string
}

export interface HubLiveActivity {
  status: 'ready' | 'stale' | 'unavailable'
  asOf: string
  events: HubLifecycleEvent[]
}

export function normalizeHubLiveActivity(input: HubLiveActivity | undefined): HubLiveActivity | undefined {
  if (!input) return undefined
  const asOf = Date.parse(input.asOf)
  const events = new Map<string, HubLifecycleEvent>()
  for (const event of Array.isArray(input.events) ? input.events : []) {
    const at = Date.parse(event.occurredAt)
    const detected = Date.parse(event.detectedAt)
    if (!event.id || !event.streamId || !event.channel?.login || !Number.isFinite(at) || !Number.isFinite(asOf) || !Number.isFinite(detected) || detected < at || detected > asOf || at > asOf || at < asOf - 3_600_000) continue
    if (event.kind === 'went_live' ? event.timestampPrecision !== 'twitch_started_at' : event.kind !== 'went_offline' || event.timestampPrecision !== 'observed_after_confirmation' || !event.lastSeenLiveAt || !Number.isFinite(Date.parse(event.lastSeenLiveAt)) || Date.parse(event.lastSeenLiveAt) > at) continue
    events.set(event.id, event)
  }
  return { status: input.status === 'ready' || input.status === 'stale' ? input.status : 'unavailable', asOf: input.asOf, events: [...events.values()].sort((a,b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id)).slice(0,20) }
}

export interface FetchPublicHubResult {
  data: PublicHub
  loadSource: PublicHubLoadSource
  hubEndpointOk: boolean
  dataAsOf?: number | null
  cache?: 'HIT' | 'MISS' | 'BYPASS'
  status: number
}

export type PublicHubProjection = 'moments' | 'tickers'

// The hub path lives in hubEarlyFetch.ts so the entry chunk can prime it.
export { publicHubPath }

function publicHubMomentsPath(
  bucketT: number,
  activityWindow: PublicHubActivityWindow,
  limit = 10,
): string {
  const params = new URLSearchParams({
    bucketT: String(bucketT),
    activityWindow,
    limit: String(limit),
  })
  return `/v1/public/hub/moments?${params.toString()}`
}

export function normalizePublicHubMoments(
  input: Partial<PublicHubMomentsResponse> | null | undefined,
): PublicHubMomentsResponse {
  const moments = (input?.moments ?? []).map((moment) => {
    const categoryId = normalizeCategoryId(moment.categoryId)
    const boxArtUrl = normalizeCategoryBoxArt(moment.boxArtUrl, categoryId)
    const categoryMetadataRejected = moment.categoryMetadataRejected === true
      || rejectedCategoryMetadata(moment.categoryId, moment.boxArtUrl, categoryId, boxArtUrl)
    return {
      ...moment,
      categoryId,
      boxArtUrl,
      categoryMetadataRejected: categoryMetadataRejected || undefined,
      archiveArtwork: normalizeHubArchiveArtwork(moment.archiveArtwork, moment.vodId),
      profileImageUrl: sanitizeHubProfileImageUrl(moment.profileImageUrl),
      topEmotes: (moment.topEmotes ?? []).map((emote) => ({
        ...emote,
        imageUrl: absolutizeEmoteAssetUrl(emote.imageUrl),
      })),
    }
  })
  return {
    bucketT: input?.bucketT ?? 0,
    bucketStart: input?.bucketStart ?? '',
    bucketEnd: input?.bucketEnd ?? '',
    hubGeneratedAt: input?.hubGeneratedAt ?? '',
    source: input?.source ?? 'corpus_historical',
    status: input?.status ?? 'unavailable',
    reason: input?.reason,
    activityWindowMinutes: input?.activityWindowMinutes ?? 0,
    moments,
  }
}

/** Fetch bounded corpus peaks for a chart bucket click. */
export async function fetchHistoricalHubMoments(
  bucketT: number,
  activityWindow: PublicHubActivityWindow,
  signal?: AbortSignal,
  limit = 10,
): Promise<PublicHubMomentsResponse> {
  const response = await apiClient<PublicHubMomentsResponse>(
    publicHubMomentsPath(bucketT, activityWindow, limit),
    { signal },
  )
  return normalizePublicHubMoments(response.data)
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/** Required fields in the public hub wire contract. Optional lanes remain additive. */
export function hasPublicHubResponseShape(raw: unknown): raw is PublicHubInput {
  if (!isRecord(raw) || !measurementTimeIso(raw.generatedAt) || !isNonNegativeNumber(raw.poolSize)) return false
  if (!isRecord(raw.corpus) || ![
    raw.corpus.streamsTracked,
    raw.corpus.momentsDetected,
    raw.corpus.chatMessagesProcessed,
    raw.corpus.emotesIndexed,
    raw.corpus.vodsAnalyzed,
  ].every(isNonNegativeNumber)) return false
  if (!isRecord(raw.coverage) || typeof raw.coverage.databaseOk !== 'boolean' ||
    typeof raw.coverage.state !== 'string' || !raw.coverage.state.trim()) return false
  if (!isRecord(raw.activity) || !Array.isArray(raw.activity.points) ||
    !isNonNegativeNumber(raw.activity.channelCount) ||
    typeof raw.activity.windowMinutes !== 'number' ||
    !Number.isFinite(raw.activity.windowMinutes) || raw.activity.windowMinutes <= 0) return false
  return Array.isArray(raw.liveChannels) && Array.isArray(raw.moments) &&
    Array.isArray(raw.topEmotes) && Array.isArray(raw.topMovers)
}

/** Primary hub fetch only — no Top-500 readiness fan-out. */
export async function fetchPublicHubBase(
  signal?: AbortSignal,
  activityWindow?: PublicHubActivityWindow,
  projection?: PublicHubProjection,
  // The 24h body is ~1.2 MB decoded; a slow network needs longer than the 8 s
  // default. A 30-minute body is small and keeps the default, so a stalled API
  // reaches its error or stats fallback sooner. The moments read has no
  // fallback and gets the long deadline too.
  timeoutMs: number | undefined = hubReadTimeoutMs(activityWindow, projection),
): Promise<FetchPublicHubResult> {
  try {
    const path = publicHubPath(activityWindow, projection)
    // Adopt the request main.tsx primed for this exact path (plan §2.6).
    const primed = takePrimedPublicHub<PublicHub>(path, signal)
    const primary = await (primed ?? apiClient<PublicHub>(path, { signal, timeoutMs, slowOrigin: true }))
    if (!hasPublicHubResponseShape(primary.data)) {
      throw { kind: 'server', message: 'Public hub returned an incomplete response', status: primary.status, code: 'invalid_hub_response' } satisfies ApiError
    }
    return {
      data: normalizePublicHub(primary.data),
      dataAsOf: hubDataAsOf(primary.data as PublicHub & { snapshot?: { ageSeconds?: unknown } }, primary),
      loadSource: 'full',
      hubEndpointOk: true,
      cache: primary.cache,
      status: primary.status,
    }
  } catch (error) {
    // Preserve typed API errors (esp. 429 + Retry-After) for the poll hook.
    if (isApiError(error)) throw error
    return {
      data: normalizePublicHub(null),
      loadSource: 'full',
      hubEndpointOk: false,
      status: 0,
    }
  }
}

/**
 * Stats/status fallback only — never re-fetches `/v1/public/hub`.
 * Use after `fetchPublicHubBase` reports the hub endpoint unhealthy.
 */
export async function fetchPublicHubStatsFallback(
  signal?: AbortSignal,
): Promise<FetchPublicHubResult> {
  const [stats, status] = await Promise.all([
    fetchOptionalFromBackendCandidates<PublicStatsSnapshot>('/v1/public/stats', signal),
    fetchOptionalFromBackendCandidates<PublicStatusSnapshot>('/v1/public/status', signal),
  ])

  if (stats || status) {
    return {
      data: normalizePublicHub({
        generatedAt: stats?.updatedAt ?? status?.updatedAt ?? '',
        backendVersion: status?.backendVersion ?? status?.version,
        corpus: stats
          ? {
              streamsTracked: stats.streamsTracked ?? 0,
              momentsDetected: stats.momentsDetected ?? 0,
              chatMessagesProcessed: stats.chatMessagesProcessed ?? 0,
              emotesIndexed: stats.emotesIndexed ?? 0,
              vodsAnalyzed: stats.vodsAnalyzed ?? 0,
            }
          : undefined,
        coverage: {
          liveChannels: 0,
          trackingMax: 0,
          backfillActive: 0,
          backfillMax: 0,
          syncActive: 0,
          emotesIndexed: stats?.emotesIndexed ?? 0,
          // Overall public status may be degraded for coverage/corpus while the
          // API/DB host is still up — never map that to databaseOk=false.
          databaseOk:
            status?.components?.api != null
              ? status.components.api === 'up'
              : status?.api != null
                ? status.api === 'up'
                : false,
          state:
            status?.components?.coverage ??
            (status?.degraded ? 'degraded' : (status?.status ?? 'unknown')),
        },
      }),
      loadSource: 'stats-fallback',
      hubEndpointOk: false,
      status: 200,
    }
  }

  throw new Error(
    resolveBackendSource() === 'local'
      ? 'Local /v1/public/hub unavailable — rebuild analytics and restart local-proxy, or switch to hosted API.'
      : 'Public hub unavailable',
  )
}

export async function fetchPublicHub(signal?: AbortSignal, activityWindow?: PublicHubActivityWindow): Promise<FetchPublicHubResult> {
  const baseResult = await fetchPublicHubBase(signal, activityWindow)
  if (baseResult.hubEndpointOk) {
    return baseResult
  }
  return fetchPublicHubStatsFallback(signal)
}

function backendCandidates(): string[] {
  const primary = normalizeUrl(getBackendUrl())
  if (resolveBackendSource(primary) === 'local') {
    return [primary]
  }
  const candidates = [primary, DEFAULT_PRODUCTION_BACKEND_URL]
    .map((value) => normalizeUrl(value))
    .filter(Boolean)
  return Array.from(new Set(candidates))
}

function apiPath(base: string, path: string): string {
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

async function fetchOptionalFromBackendCandidates<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  for (const base of backendCandidates()) {
    try {
      const result = await apiClient<T>(apiPath(base, path), { signal, timeoutMs: 5_000 })
      return result.data
    } catch {
      // Best-effort fallback path; the primary public hub error remains authoritative.
    }
  }
  return null
}

function coverageStateWithPipeline(
  current: HubCoverage['state'] | undefined,
  pipelineState: HubCorpusPipeline['state'] | undefined,
): HubCoverage['state'] {
  const base = current ?? 'operational'
  if (pipelineState === 'critical') return 'critical'
  if (pipelineState === 'degraded' && base === 'operational') return 'degraded'
  return base
}

/**
 * Resolve a backend-relative asset path (e.g. "/emotes/<id>/1x.webp" or a
 * "/v1/..." avatar proxy) to an absolute URL against the configured backend.
 * The hub is served from the portal origin (5173 in dev, streampulse.stream in
 * prod) but emote/avatar assets live on the backend (8081 / api.streampulse.stream),
 * so relative paths would otherwise 404 against the portal and fall back to text.
 */
function absoluteAssetUrl(url: string | undefined): string | undefined {
  return absolutizeEmoteAssetUrl(url)
}

/**
 * Profile images come from an unauthenticated payload, so never bind the raw
 * value to an <img>. Keep the first-party Twitch CDN shape and the optional
 * same-backend avatar proxy, while dropping arbitrary origins and URL
 * components that can carry credentials, tracking parameters, or fragments.
 */
export function sanitizeHubProfileImageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return undefined
  const trimmed = value.trim()
  try {
    const backend = new URL(getBackendUrl())
    const url = new URL(trimmed, backend)
    if (url.username || url.password || url.search || url.hash) return undefined
    if (
      url.protocol === 'https:' &&
      url.origin === 'https://static-cdn.jtvnw.net' &&
      url.pathname.startsWith('/jtv_user_pictures/')
    ) {
      return url.href
    }
    if (url.origin === backend.origin && url.pathname.startsWith('/v1/')) {
      return url.href
    }
    return undefined
  } catch {
    return undefined
  }
}

function absolutizeEmotes(emotes: HubEmote[] | undefined): HubEmote[] {
  if (!emotes) return []
  return emotes.map((emote) => ({ ...emote, imageUrl: absoluteAssetUrl(emote.imageUrl) }))
}

/**
 * One wrong-typed text field in one row must not take the page down (string
 * methods and React children both throw on objects). Rows without a text login
 * have no identity to link or rank and are dropped; other text is cleared.
 */
function hasTextLogin(row: unknown): boolean {
  return isRecord(row) && typeof row.login === 'string'
}

function clearWrongTypedText<T extends object>(row: T, keys: readonly (keyof T & string)[]): T {
  const next = { ...row }
  for (const key of keys) {
    if (next[key] !== undefined && typeof next[key] !== 'string') next[key] = undefined as T[typeof key]
  }
  return next
}

function absolutizeMovers(movers: HubMover[] | undefined): HubMover[] {
  if (!movers) return []
  return movers.filter(hasTextLogin).map((mover) => ({
    ...clearWrongTypedText(mover, ['displayName', 'category']),
    profileImageUrl: sanitizeHubProfileImageUrl(mover.profileImageUrl),
  }))
}

/**
 * A live row's platform on the wire: absent or "twitch" is Twitch, "kick" is
 * Kick (STR-107 board, picks 8 Dec), and any other value is a platform this
 * portal does not show, so the row is dropped rather than drawn as Twitch.
 */
function livePlatform(channel: unknown): 'twitch' | 'kick' | null {
  const platform = (channel as { platform?: unknown }).platform
  if (platform == null || platform === 'twitch') return 'twitch'
  return platform === 'kick' ? 'kick' : null
}

function absolutizeLiveChannels(channels: HubLiveChannel[] | undefined): HubLiveChannel[] {
  if (!Array.isArray(channels)) return []
  return channels.filter(hasTextLogin).flatMap((input) => {
    const platform = livePlatform(input)
    if (!platform) return []
    // Only a Kick row keeps a platform; a Twitch row comes out as it always has.
    const { platform: _platform, partlyCounted, ...channel } = input as HubLiveChannel & { platform?: unknown; partlyCounted?: unknown }
    const screener = normalizeHubChannelScreenerFields(channel.screener)
    // The wire carries v1 under `screener`; an already-normalized row (cache
    // hydrate) carries it under `screenerV1`. Both go through the same checks.
    const screenerV1 = normalizeHubChannelScreenerV1(channel.screener) ??
      normalizeHubChannelScreenerV1((channel as { screenerV1?: unknown }).screenerV1)
    return [{
      ...clearWrongTypedText(channel, ['displayName', 'title', 'category', 'streamId', 'hostLogin']),
      startedAt: measurementTimeIso(channel.startedAt),
      profileImageUrl: sanitizeHubProfileImageUrl(channel.profileImageUrl),
      screener: screener ?? undefined,
      ...(screenerV1 ? { screenerV1 } : {}),
      ...(platform === 'kick' ? { platform } : {}),
      ...(platform === 'kick' && partlyCounted === true ? { partlyCounted: true } : {}),
    }]
  })
}

/**
 * The wire sends one `liveChannels` list; Kick rows leave it for
 * `kickLiveChannels`, so every list that reads `liveChannels` stays Twitch only
 * and only Busiest now draws Kick. A saved copy carries `kickLiveChannels`
 * already. With no Kick row neither Kick key is set.
 */
function splitLivePlatforms(raw: PublicHubInput | null | undefined): Pick<PublicHub, 'liveChannels' | 'kickLiveChannels' | 'kickPoolSize'> {
  const rows = absolutizeLiveChannels(raw?.liveChannels)
  const kick = [...rows, ...absolutizeLiveChannels(raw?.kickLiveChannels)].filter((c) => c.platform === 'kick')
  const pool = raw?.kickPoolSize
  return {
    liveChannels: kick.length ? rows.filter((c) => c.platform !== 'kick') : rows,
    ...(kick.length ? { kickLiveChannels: kick } : {}),
    ...(kick.length && isNonNegativeNumber(pool) && pool > 0 ? { kickPoolSize: pool } : {}),
  }
}

function absolutizeMoments(moments: HubMoment[] | undefined): HubMoment[] {
  if (!moments) return []
  return moments.map((moment) => ({
    ...clearWrongTypedText(moment, ['login', 'displayName', 'streamId', 'detail']),
    label: typeof moment.label === 'string' ? moment.label : '',
    topEmotes: absolutizeEmotes(moment.topEmotes),
  }))
}

/**
 * Defensive normaliser: the endpoint is additive and may evolve, so coerce
 * arrays/objects to safe defaults before the UI consumes them.
 */
export function normalizePublicHub(raw: PublicHubInput | null | undefined): PublicHub {
  const corpusPipeline = normalizeCorpusPipeline(raw?.corpusPipeline, raw?.generatedAt)
  const hasAuthoritativeRosterLive = raw?.corpusPipeline?.roster?.live != null
  const activityPoints = normalizeHistoricalViewerPopulation(raw?.activity)
  const rejectedPeak = activityPoints.some(p => p.viewerSourceMismatch && p.t === measurementTimeMs(raw?.activity?.peakViewersAt))
  const compatiblePeak = rejectedPeak
    ? activityPoints.filter(p => p.hasViewerRollup)
      .reduce<HubActivityPoint | undefined>((peak, p) => !peak || p.viewers > peak.viewers ? p : peak, undefined)
    : undefined
  return {
    generatedAt: measurementTimeIso(raw?.generatedAt) ?? '',
    backendVersion:
      typeof raw?.backendVersion === 'string'
        ? raw.backendVersion
        : typeof (raw as { version?: unknown } | undefined)?.version === 'string'
          ? (raw as { version: string }).version
          : undefined,
    poolSize: raw?.poolSize ?? 0,
    corpus: {
      streamsTracked: raw?.corpus?.streamsTracked ?? 0,
      momentsDetected: raw?.corpus?.momentsDetected ?? 0,
      chatMessagesProcessed: raw?.corpus?.chatMessagesProcessed ?? 0,
      emotesIndexed: raw?.corpus?.emotesIndexed ?? 0,
      vodsAnalyzed: raw?.corpus?.vodsAnalyzed ?? 0,
    },
    coverage: {
      // Older hub payloads used coverage.liveChannels for pool capacity. Once
      // roster.live is present it is the authoritative count of channels that
      // are actually live; do not present the tracked pool size as liveness.
      liveChannels: hasAuthoritativeRosterLive
        ? corpusPipeline.roster.live
        : (raw?.coverage?.liveChannels ?? 0),
      trackingMax: raw?.coverage?.trackingMax ?? 0,
      backfillActive: raw?.coverage?.backfillActive ?? 0,
      backfillMax: raw?.coverage?.backfillMax ?? 0,
      syncActive: raw?.coverage?.syncActive ?? 0,
      emotesIndexed: raw?.coverage?.emotesIndexed ?? 0,
      databaseOk: raw?.coverage?.databaseOk ?? false,
      state: coverageStateWithPipeline(raw?.coverage?.state ?? 'unknown', corpusPipeline.state),
    },
    corpusPipeline,
    ingest: normalizeIngest(raw?.ingest),
    activity: {
      points: activityPoints,
      windowMinutes: raw?.activity?.windowMinutes ?? 7 * 24 * 60,
      bucketMinutes: normalizePositiveInt(raw?.activity?.bucketMinutes),
      requestedWindowMinutes:
        normalizePositiveInt(raw?.activity?.requestedWindowMinutes) ??
        normalizePositiveInt(raw?.activity?.windowMinutes),
      servedWindowMinutes:
        normalizePositiveInt(raw?.activity?.servedWindowMinutes) ??
        normalizePositiveInt(raw?.activity?.availableWindowMinutes),
      channelCount: raw?.activity?.channelCount ?? 0,
      peakViewersAt: rejectedPeak ? compatiblePeak?.t : measurementTimeMs(raw?.activity?.peakViewersAt) ?? undefined,
      livePoolViewerSum: raw?.activity?.livePoolViewerSum,
      state: raw?.activity?.state,
      source: raw?.activity?.source,
      projectionGeneration: raw?.activity?.projectionGeneration,
      reason: raw?.activity?.reason,
      availableWindowMinutes: normalizePositiveInt(raw?.activity?.availableWindowMinutes),
      measuredWindowMinutes: normalizePositiveInt(raw?.activity?.measuredWindowMinutes),
      accountedWindowMinutes: normalizePositiveInt(raw?.activity?.accountedWindowMinutes),
      registeredGapCount: normalizeNonNegativeInt(raw?.activity?.registeredGapCount),
      providerCoverage: normalizeProviderCoverageMap(raw?.activity?.providerCoverage),
      providerTotalsComplete:
        typeof raw?.activity?.providerTotalsComplete === 'boolean'
          ? raw.activity.providerTotalsComplete
          : undefined,
    },
    emoteIntel: {
      scope: raw?.emoteIntel?.scope === 'tracked_live_pool' ? 'tracked_live_pool' : undefined,
      windowMinutes: normalizePositiveInt(raw?.emoteIntel?.windowMinutes),
      asOf: measurementTimeIso(raw?.emoteIntel?.asOf),
      biggestPeakUnit: raw?.emoteIntel?.biggestPeakUnit === 'emote_uses_per_channel_minute'
        ? 'emote_uses_per_channel_minute' : undefined,
      emotesPerMin: raw?.emoteIntel?.emotesPerMin ?? 0,
      topEmoteSharePct: raw?.emoteIntel?.topEmoteSharePct ?? 0,
      uniqueEmotes: raw?.emoteIntel?.uniqueEmotes ?? 0,
      biggestPeakPerMin: raw?.emoteIntel?.biggestPeakPerMin ?? 0,
      seventvSharePct: raw?.emoteIntel?.seventvSharePct ?? 0,
      providerShares: raw?.emoteIntel?.providerShares ?? [],
    },
    topEmotes: absolutizeEmotes(raw?.topEmotes),
    topMovers: absolutizeMovers(raw?.topMovers),
    ...splitLivePlatforms(raw),
    moments: absolutizeMoments(raw?.moments),
    liveActivity: normalizeHubLiveActivity(raw?.liveActivity),
    livePulseMoments: normalizeLivePulseMoments(raw?.livePulseMoments),
    livePulseMomentsScope: raw?.livePulseMomentsScope === 'current_live_session_peaks' ? raw.livePulseMomentsScope : undefined,
    livePulseMomentsStatus: raw?.livePulseMomentsStatus,
    livePulseMomentsReason: raw?.livePulseMomentsReason,
    featuredSession: normalizeFeaturedSession(raw?.featuredSession),
    emoteMarket: normalizeHubEmoteMarket(raw?.emoteMarket),
    publicClips: normalizeHubPublicClips(raw?.publicClips),
  }
}

function normalizeIngest(raw: Partial<HubIngest> | undefined): HubIngest | undefined {
  if (!raw) return undefined
  const active = raw.activeCollectors ?? 0
  const chat5m = raw.chatActive5m ?? 0
  return {
    tieringEnabled: Boolean(raw.tieringEnabled),
    coreEnabled: Boolean(raw.coreEnabled),
    dualReadMode: Boolean(raw.dualReadMode),
    shadowMode: Boolean(raw.shadowMode),
    desiredCollectors: raw.desiredCollectors ?? 0,
    activeCollectors: active,
    boundCollectors: raw.boundCollectors ?? 0,
    joinAcknowledged: raw.joinAcknowledged ?? raw.boundCollectors ?? active,
    awaitingJoin: raw.awaitingJoin ?? Math.max(0, (raw.desiredCollectors ?? 0) - active),
    connectedQuiet: raw.connectedQuiet ?? Math.max(0, active - chat5m),
    chatActive5m: chat5m,
    chatActive15m: raw.chatActive15m ?? 0,
    reconnecting: raw.reconnecting ?? 0,
    unexpectedParts: raw.unexpectedParts ?? 0,
    admitLagSeconds: raw.admitLagSeconds ?? 0,
    joinRate1m: raw.joinRate1m ?? 0,
    partRate1m: raw.partRate1m ?? 0,
    state: raw.state ?? 'legacy',
  }
}

function normalizeLivePulseMoments(raw: HubLivePulseMoment[] | undefined): HubLivePulseMoment[] {
  if (!raw?.length) return []
  // login is optional here, but a present non-text login is a broken identity.
  return raw.filter((moment) => isRecord(moment) && (moment.login === undefined || hasTextLogin(moment))).map((moment) => {
    const categoryId = normalizeCategoryId(moment.categoryId)
    const boxArtUrl = normalizeCategoryBoxArt(moment.boxArtUrl, categoryId)
    const categoryMetadataRejected = moment.categoryMetadataRejected === true
      || rejectedCategoryMetadata(moment.categoryId, moment.boxArtUrl, categoryId, boxArtUrl)
    return {
      ...clearWrongTypedText(moment, ['displayName', 'category', 'streamId', 'kind', 'source', 'activityTag', 'topEmoteCode']),
      label: typeof moment.label === 'string' ? moment.label : '',
      categoryId,
      boxArtUrl,
      categoryMetadataRejected: categoryMetadataRejected || undefined,
      archiveArtwork: normalizeHubArchiveArtwork(moment.archiveArtwork, moment.vodId),
      profileImageUrl: sanitizeHubProfileImageUrl(moment.profileImageUrl),
      topEmotes: absolutizeEmotes(moment.topEmotes),
      comparison: normalizeLiveWireMomentComparison(moment.comparison) ?? undefined,
    }
  })
}

function normalizeCategoryId(value: unknown): string | undefined {
  return typeof value === 'string' && /^\d{1,20}$/.test(value) ? value : undefined
}

function normalizeCategoryBoxArt(value: unknown, categoryId: string | undefined): string | undefined {
  if (typeof value !== 'string' || !categoryId || value.length > 2048) return undefined
  try {
    const url = new URL(value)
    if (url.origin !== 'https://static-cdn.jtvnw.net' || url.username || url.password || url.search || url.hash) return undefined
    if (!new RegExp(`^/ttv-boxart/${categoryId}(?:_IGDB)?-\\d+x\\d+\\.(?:jpe?g|png|webp)$`, 'i').test(url.pathname)) return undefined
    if (/\/404|livechannel/i.test(url.pathname)) return undefined
    return url.href
  } catch { return undefined }
}

function rejectedCategoryMetadata(rawId: unknown, rawUrl: unknown, id: string | undefined, url: string | undefined): boolean {
  const suppliedId = rawId !== undefined && rawId !== null && rawId !== ''
  const suppliedUrl = rawUrl !== undefined && rawUrl !== null && rawUrl !== ''
  return (suppliedId && !id) || (suppliedUrl && !url)
}

function normalizeHubArchiveArtwork(value: unknown, expectedVodId?: string): ArchiveArtwork | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const vodId = (value as Record<string, unknown>).vodId
  if (typeof vodId !== 'string' || !/^\d{6,20}$/.test(vodId)) return undefined
  if (typeof expectedVodId === 'string' && expectedVodId !== '' && expectedVodId !== vodId) return undefined
  return verifiedArchiveArtwork(value, vodId)
}

function normalizeFeaturedSession(raw: Partial<HubFeaturedSession> | undefined): HubFeaturedSession {
  if (!raw) return { state: 'empty', reason: 'no_qualifying_session' }
  return {
    state: raw.state ?? 'empty',
    reason: raw.reason,
    login: raw.login,
    displayName: raw.displayName,
    streamId: raw.streamId,
    category: raw.category,
    startedAt: measurementTimeIso(raw.startedAt),
    vodId: raw.vodId,
    viewers: raw.viewers,
    chatPerMin: raw.chatPerMin,
    seventvPerMin: raw.seventvPerMin,
    peakCount: raw.peakCount,
    dataCoveragePct: raw.dataCoveragePct,
    topMoments: (raw.topMoments ?? []).map((moment) => ({
      ...moment,
      topEmotes: absolutizeEmotes(moment.topEmotes),
    })),
    chartPoints: raw.chartPoints ?? [],
    topEmoteBursts: (raw.topEmoteBursts ?? []).map((burst) => ({
      ...burst,
      imageUrl: absoluteAssetUrl(burst.imageUrl),
      peakOffsetSeconds: burst.peakOffsetSeconds,
    })),
    coverageTruth: raw.coverageTruth ?? [],
  }
}

function normalizePositiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : undefined
}

function normalizeNonNegativeInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined
}

function normalizeHistoricalViewerPopulation(activity: Partial<HubActivity> | undefined): HubActivityPoint[] {
  const points = normalizeActivityPoints(activity?.points)
  // This generation overlays deduplicated roster snapshots on corpus scalars.
  // Older servers retain corpus viewers in missing snapshot buckets. Only this
  // explicit mixed-source signature is rejected; size alone proves nothing.
  const snapshotTimeline = activity?.source === 'historical_projection'
    && activity.projectionGeneration === 'hub_activity_scalar'
    && points.some(p => p.hasViewerRollup === true
      && (p.viewerCoverage === 'complete' || p.viewerCoverage === 'partial')
      && p.viewerExpectedContributors != null && p.viewerExpectedContributors > 0
      && p.viewerContributors != null && p.viewerContributors <= p.viewerExpectedContributors)
  if (!snapshotTimeline) return points
  return points.map(p => {
    const corpusOnly = p.hasViewerRollup === true
      && (p.viewerCoverage == null || p.viewerCoverage === 'unknown')
      && p.viewerContributors == null && p.viewerSampledContributors == null
      && p.viewerExpectedContributors == null && p.viewerCoveragePct == null
      && p.viewerComplete == null && p.viewerCoverageDetail == null
    return corpusOnly ? { ...p, viewers: 0, hasViewerRollup: false, viewerCoverage: 'unknown', viewerSourceMismatch: true } : p
  })
}

function normalizeActivityPoints(points: HubActivityPoint[] | undefined): HubActivityPoint[] {
  if (!points) return []
  return points.filter(point => measurementTimeMs(point.t) != null).map((point) => {
    const providerFallback = Math.max(point.seventv ?? 0, point.twitch ?? 0, point.bttv ?? 0, point.ffz ?? 0)
    const emotes =
      typeof point.emotes === 'number' && Number.isFinite(point.emotes)
        ? Math.max(0, point.emotes)
        : providerFallback
    const viewerCoverageDetail = normalizeViewerCoverageDetail(point.viewerCoverageDetail)
    const providerCoverage = normalizeProviderCoverageMap(point.providerCoverage)
    return {
      ...point,
      // Preserve an explicit all-provider total, including zero. Provider
      // columns are only a defensive fallback for legacy rows that omit it.
      emotes,
      // Do not coerce omitted provider fields to zero. An omitted field means
      // that provider was not measured for this bucket, while an explicit
      // zero is a legitimate measured value in newer payloads. The chart uses
      // `providerCoverage`/field presence to keep those states distinct.
      twitch: normalizeActivityMetric(point.twitch),
      bttv: normalizeActivityMetric(point.bttv),
      ffz: normalizeActivityMetric(point.ffz),
      other: normalizeActivityMetric(point.other),
      viewerContributors: normalizeNonNegativeInt(point.viewerContributors),
      viewerSampledContributors: normalizeNonNegativeInt(point.viewerSampledContributors),
      viewerExpectedContributors: normalizeNonNegativeInt(point.viewerExpectedContributors),
      viewerCoverage:
        typeof point.viewerCoverage === 'string' && point.viewerCoverage.trim().length > 0
          ? point.viewerCoverage.trim().toLowerCase()
          : undefined,
      viewerCoveragePct: normalizeCoveragePercent(point.viewerCoveragePct),
      viewerComplete: typeof point.viewerComplete === 'boolean' ? point.viewerComplete : undefined,
      viewerCoverageDetail,
      providerCoverage,
      providerCountsComplete:
        typeof point.providerCountsComplete === 'boolean' ? point.providerCountsComplete : undefined,
      providerCountsLowerBound:
        typeof point.providerCountsLowerBound === 'boolean' ? point.providerCountsLowerBound : undefined,
      hasChatRollup: point.hasChatRollup,
      hasViewerRollup: point.hasViewerRollup,
      gapKind:
        typeof point.gapKind === 'string' && point.gapKind.trim().length > 0
          ? point.gapKind.trim()
          : undefined,
      bucketComplete: point.bucketComplete,
      refilled: point.refilled === true ? true : undefined,
      topEmotes: Array.isArray(point.topEmotes)
        ? point.topEmotes
            .filter((e) => e && typeof e.name === 'string' && e.name.length > 0)
            .slice(0, 10)
            .map((e) => ({
              name: e.name,
              provider: e.provider,
              imageUrl: absolutizeEmoteAssetUrl(e.imageUrl),
              count: Number(e.count) || 0,
            }))
        : undefined,
    }
  })
}

function normalizeActivityMetric(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

function normalizeCoveragePercent(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined
  return Math.min(100, value)
}

function normalizeViewerCoverageDetail(value: unknown): HubViewerCoverage | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const raw = value as Partial<HubViewerCoverage>
  const out: HubViewerCoverage = {
    contributors: normalizeNonNegativeInt(raw.contributors),
    sampledContributors: normalizeNonNegativeInt(raw.sampledContributors),
    expectedContributors: normalizeNonNegativeInt(raw.expectedContributors),
    coveragePct: normalizeCoveragePercent(raw.coveragePct),
    state:
      typeof raw.state === 'string' && raw.state.trim().length > 0
        ? raw.state.trim().toLowerCase()
        : undefined,
    complete: typeof raw.complete === 'boolean' ? raw.complete : undefined,
  }
  return Object.values(out).some((entry) => entry !== undefined) ? out : undefined
}

function normalizeProviderCoverageMap(value: unknown): HubProviderCoverageMap | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const out: HubProviderCoverageMap = {}
  for (const [key, rawValue] of Object.entries(value as Record<string, unknown>)) {
    const normalizedKey = key.trim().toLowerCase()
    if (!normalizedKey) continue
    if (typeof rawValue === 'boolean') {
      out[normalizedKey] = rawValue
      continue
    }
    if (typeof rawValue === 'string') {
      out[normalizedKey] = rawValue.trim().toLowerCase()
      continue
    }
    if (!rawValue || typeof rawValue !== 'object' || Array.isArray(rawValue)) continue
    const raw = rawValue as Partial<HubProviderCoverage>
    const coverage: HubProviderCoverage = {
      measured: typeof raw.measured === 'boolean' ? raw.measured : undefined,
      measuredBuckets: normalizeNonNegativeInt(raw.measuredBuckets),
      expectedBuckets: normalizeNonNegativeInt(raw.expectedBuckets),
      state:
        typeof raw.state === 'string' && raw.state.trim().length > 0
          ? raw.state.trim().toLowerCase()
          : undefined,
      complete: typeof raw.complete === 'boolean' ? raw.complete : undefined,
      lowerBound: typeof raw.lowerBound === 'boolean' ? raw.lowerBound : undefined,
    }
    if (Object.values(coverage).some((entry) => entry !== undefined)) out[normalizedKey] = coverage
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function emptyTierCounts(): HubTierCounts {
  return { queued: 0, running: 0, skipped: 0, done: 0, failed: 0, total: 0, eligible: 0 }
}

/** Test/fixture default for Silver/Gold tier counts on hub pipeline mocks. */
export const EMPTY_HUB_TIER_COUNTS: HubTierCounts = emptyTierCounts()

function normalizeTierCounts(raw: Partial<HubTierCounts> | undefined): HubTierCounts {
  return {
    queued: raw?.queued ?? 0,
    running: raw?.running ?? 0,
    done: raw?.done ?? 0,
    skipped: raw?.skipped ?? 0,
    failed: raw?.failed ?? 0,
    total: raw?.total ?? 0,
    eligible: raw?.eligible ?? 0,
    oldestQueuedSeconds: raw?.oldestQueuedSeconds,
  }
}

export type HubCorpusPipelineInput = Partial<
  Omit<HubCorpusPipeline, 'roster' | 'silver' | 'gold'>
> & {
  roster?: Partial<HubRosterSummary>
  silver?: Partial<HubTierCounts>
  gold?: Partial<HubTierCounts>
}

/** Build a normalized corpus pipeline block for tests and story fixtures. */
export function hubCorpusPipelineFixture(
  partial: HubCorpusPipelineInput = {},
): HubCorpusPipeline {
  return normalizeCorpusPipeline(partial, partial.generatedAt)
}

function normalizeCorpusPipeline(
  raw: HubCorpusPipelineInput | Partial<HubCorpusPipeline> | null | undefined,
  generatedAt: string | undefined,
): HubCorpusPipeline {
  return {
    available: raw != null,
    generatedAt: measurementTimeIso(raw?.generatedAt) ?? measurementTimeIso(generatedAt) ?? '',
    state: raw?.state ?? 'unknown',
    topN: raw?.topN ?? 500,
    liveAdmissionEnabled: raw?.liveAdmissionEnabled ?? false,
    liveAdmissionTopN: raw?.liveAdmissionTopN ?? raw?.topN ?? 500,
    maxActiveIrcChannels: raw?.maxActiveIrcChannels ?? raw?.collectorMax ?? 0,
    collectorActive: raw?.collectorActive ?? 0,
    collectorMax: raw?.collectorMax ?? 0,
    metadataSampledAgoSeconds: raw?.metadataSampledAgoSeconds,
    roster: {
      live: raw?.roster?.live ?? 0,
      collectorTracking: raw?.roster?.collectorTracking ?? 0,
      expectedCollectorRows: raw?.roster?.expectedCollectorRows ?? 0,
      liveCollectorDeficitRows: raw?.roster?.liveCollectorDeficitRows ?? 0,
      metadataOnly: raw?.roster?.metadataOnly ?? 0,
      metadataStale: raw?.roster?.metadataStale ?? 0,
      admissionFeatureDisabled: raw?.roster?.admissionFeatureDisabled ?? raw?.roster?.admissionDisabled ?? 0,
      admissionDisabled: raw?.roster?.admissionDisabled ?? 0,
      capacityBlocked: raw?.roster?.capacityBlocked ?? 0,
      warming: raw?.roster?.warming ?? 0,
      connectedQuiet: raw?.roster?.connectedQuiet ?? 0,
      collecting: raw?.roster?.collecting ?? 0,
      viewerOnly: raw?.roster?.viewerOnly ?? 0,
      zeroChatAfterAge: raw?.roster?.zeroChatAfterAge ?? 0,
      configuredRosterConfirmed: raw?.roster?.configuredRosterConfirmed,
      configuredRosterUnresolved: raw?.roster?.configuredRosterUnresolved,
    },
    silver: normalizeTierCounts(raw?.silver ?? emptyTierCounts()),
    gold: normalizeTierCounts(raw?.gold ?? emptyTierCounts()),
  }
}

export type HubValidationSeverity = 'warn' | 'error'

export interface HubValidationIssue {
  code: string
  message: string
  severity: HubValidationSeverity
}

/** Client-side sanity checks — surfaces contract drift without mutating payload. */
export function validatePublicHubInvariants(hub: PublicHub): HubValidationIssue[] {
  const issues: HubValidationIssue[] = []

  if (hub.corpusPipeline.roster.live > hub.liveChannels.length + 2) {
    issues.push({
      code: 'live_roster_vs_hub_rows',
      severity: 'warn',
      message: `Top-N roster reports ${hub.corpusPipeline.roster.live} live but hub returns ${hub.liveChannels.length} channel rows (bounded payload).`,
    })
  }

  if (hub.corpusPipeline.roster.collectorTracking > hub.corpusPipeline.roster.live) {
    issues.push({
      code: 'collector_tracking_gt_live',
      severity: 'error',
      message: 'collectorTracking exceeds roster live count.',
    })
  }

  if (hub.corpusPipeline.roster.liveCollectorDeficitRows > hub.corpusPipeline.roster.expectedCollectorRows) {
    issues.push({
      code: 'deficit_gt_expected',
      severity: 'error',
      message: 'liveCollectorDeficitRows exceeds expectedCollectorRows.',
    })
  }

  for (let i = 1; i < hub.activity.points.length; i += 1) {
    const prev = hub.activity.points[i - 1]?.t ?? 0
    const next = hub.activity.points[i]?.t ?? 0
    if (next <= prev) {
      issues.push({
        code: 'activity_points_unsorted',
        severity: 'error',
        message: `Activity points not strictly increasing at index ${i}.`,
      })
      break
    }
  }

  hub.activity.points.forEach((point, index) => {
    const emotes = point.emotes ?? 0
    const seventv = point.seventv ?? 0
    if (emotes > 0 && emotes < seventv) {
      issues.push({
        code: 'emotes_lt_seventv',
        severity: 'warn',
        message: `Activity point ${index}: emotes (${emotes}) below seventv (${seventv}).`,
      })
    }
    if (point.chat < 0 || emotes < 0 || (point.viewers ?? 0) < 0) {
      issues.push({
        code: 'negative_activity_metric',
        severity: 'error',
        message: `Activity point ${index} has negative metrics.`,
      })
    }
  })

  if (hub.activity.channelCount > 0 && hub.poolSize > 0 && hub.activity.channelCount > hub.poolSize * 2) {
    issues.push({
      code: 'activity_channel_count_high',
      severity: 'warn',
      message: `activity.channelCount (${hub.activity.channelCount}) looks high vs poolSize (${hub.poolSize}).`,
    })
  }

  if (
    hub.activity.windowMinutes > 30 &&
    hub.liveChannels.length >= 2 &&
    hub.activity.points.length > 0
  ) {
    const livePoolViewers = hub.liveChannels.reduce((sum, ch) => sum + (ch.viewers ?? 0), 0)
    const peakActivityViewers = hub.activity.points.reduce(
      (max, point) => Math.max(max, point.viewers ?? 0),
      0,
    )
    if (livePoolViewers > 0 && peakActivityViewers > 0 && peakActivityViewers < livePoolViewers * 0.75) {
      issues.push({
        code: 'activity_viewers_below_live_pool',
        severity: 'warn',
        message: `Long-window activity peak viewers (${peakActivityViewers}) is below the live pool sum (${livePoolViewers}); chart may be single-channel not global.`,
      })
    }
  }

  const activeCollectors = hub.ingest?.activeCollectors ?? 0
  const collecting = hub.corpusPipeline.roster.collecting
  if (activeCollectors > 0 && collecting === 0) {
    issues.push({
      code: 'irc_collectors_without_chat_rollups',
      severity: 'error',
      message: `ingest.activeCollectors=${activeCollectors} but roster.collecting=0 — IRC joined without live chat rollups (check BindStream / ingest flush).`,
    })
  }

  const chatNz = hub.activity.points.filter((p) => (p.chat ?? 0) > 0).length
  if (activeCollectors > 0 && hub.activity.points.length >= 2 && chatNz === 0) {
    issues.push({
      code: 'irc_active_but_activity_chat_empty',
      severity: 'warn',
      message: 'IRC collectors are active but activity.points have no chat>0 buckets (viewer-only / drought).',
    })
  }

  const rosterDisplay = resolveConfiguredRosterDisplay(hub.corpusPipeline.roster)
  if (!rosterDisplay.consistent) {
    issues.push({
      code: 'configured_roster_conservation',
      severity: 'error',
      message:
        rosterDisplay.inconsistencyReason ??
        'configuredRosterConfirmed + configuredRosterUnresolved must equal roster.live',
    })
  }

  return issues
}

import {
  configureAnalyticsApi,
  configureEmoteAssetBase,
  minuteRollupEndOffsetSeconds,
  type AnalyticsApi,
  type AnalyticsStreamOptions,
  type PulseBookmarkQuery,
  type SetupWelcome,
  type StartHistoricalSyncOptions,
} from '@streampulse/analytics-console'
import type {
  AnalyticsMinuteRollup,
  AnalyticsStreamDetail,
  AnalyticsStreamsResponse,
  AnalyticsTopEmote,
  GameSegment,
  PulseRecapEmote,
  PulseRecapMoment,
  PulseStreamRecap,
  SyncStatus,
} from '@streampulse/analytics-console'
import type { ChannelUsual } from '@streampulse/analytics-console/apiTypes'
import { apiClient, getBackendUrl } from './apiClient'
import { lookupTwitchProfile } from './channelLookup'
import { SLOW_READ_TIMEOUT_MS } from './portalTimeouts'
import { verifiedArchiveMapping } from './verifiedArchiveMapping'
import { resolveBackendSource } from './backendSource'
import { absolutizeEmoteAssetUrl } from './emoteAssetUrl'
import { downsampleTimeline, PORTAL_MINUTES_TIMEOUT_MS, rollupChartActivityScore } from './timelineDownsample'
import { measurementTimeIso, measurementTimeMs } from '@streampulse/pulse-core'

/**
 * Portal analytics adapter — reshapes hosted `/v1/portal/analytics/*` for
 * `@streampulse/analytics-console`.
 *
 * - **Chart minutes:** `downsampleTimeline()` to ~240 points on hosted API (prod).
 *   Local `:8081` is opt-in only (`npm run dev:local`); channel emote catalog fetch is skipped on local.
 * - **Top emotes:** `mergePortalTopEmotes()` — stream summary totals win over
 *   per-minute bucket catalog counts; channel emote identity (`/channels/{login}/emotes`)
 *   fills imageUrl/id gaps for recap-only or low-usage emotes.
 * - **VOD links:** client resolves `detail.vodId ?? stream.vodId ?? recap.vodId`
 *   for Selected Moment “Open on Twitch”.
 * - **streamId identity:** request path may use alias/canonical id A; mapped
 *   `AnalyticsStreamDetail.stream.streamId` and recap `streamId` are whatever the
 *   portal JSON returns (including remapped B). Never rewrite response ids to the
 *   request id.
 */

export class PortalChannelEmotesError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PortalChannelEmotesError'
  }
}

interface PortalStreamRecord {
  streamId: string
  platform?: 'twitch' | 'kick'
  vodAlignSeconds?: number
  vodDurationSeconds?: number
  login: string
  displayName?: string
  title?: string
  category?: string
  gamesSummary?: string
  startedAt: string
  endedAt?: string | null
  lifecycleState?: 'unknown' | 'confirmed_ended' | 'confirmed_live'
  lifecycleObservedAt?: string
  lifecycleDetectedAt?: string
  measuredStartAt?: string
  measuredEndAt?: string
  measuredSpanSeconds?: number
  currentViewers?: number
  peakViewers?: number
  viewerSamples?: number
  chatMessages?: number
  vodId?: string
}

/**
 * Fresh measurement of an open session, used only when the backend omits the
 * lifecycle contract (hosted API v0.2.69 and backend master emit no
 * lifecycleState / lifecycleObservedAt / lifecycleDetectedAt).
 *
 * A minute row that carries viewer samples or chat and
 * ended within the contract's 120 s freshness bound, on a session the backend
 * still reports open (`state: live`, `availability.liveDvrState: live`, no end),
 * is direct evidence that the broadcast is live now. Anything older or weaker
 * stays unknown: a row left open by a stalled worker never reads as live.
 */
export interface PortalMeasuredLiveEvidence {
  /** Backend `availability.liveDvrState`; when present it must be `live`. */
  liveDvrState?: string
  /** Start (ms) of the newest minute row with a viewer sample or chat. */
  latestMeasuredMinuteMs?: number | null
}

/** Freshness bound shared with the explicit `confirmed_live` contract. */
export const PORTAL_LIVE_OBSERVATION_MAX_AGE_MS = 120_000

/** Start (ms) of the newest minute that carries a real observation. */
export function portalLatestMeasuredMinuteMs(
  startedAt: string | undefined,
  minutes: readonly PortalMinutePoint[] | null | undefined,
): number | null {
  const startMs = measurementTimeMs(startedAt)
  if (startMs == null || !minutes?.length) return null
  let latest: number | null = null
  for (const minute of minutes) {
    if (!minute || minute.missing === true || !Number.isFinite(minute.offsetSeconds) || minute.offsetSeconds < 0) continue
    const observed = (minute.viewerSamples ?? 0) > 0
      || (minute.viewerLatest ?? 0) > 0
      || (!minute.chatMissing && (minute.chatCount ?? 0) > 0)
    if (!observed) continue
    const minuteMs = startMs + minute.offsetSeconds * 1000
    if (latest == null || minuteMs > latest) latest = minuteMs
  }
  return latest
}

/**
 * When the newest observed minute proves the session is live now, the time it
 * was last observed (the end of that minute, capped at now); otherwise null.
 */
export function portalMeasuredLiveObservedMs(
  stream: PortalStreamRecord | undefined,
  legacyState: string | undefined,
  evidence: PortalMeasuredLiveEvidence | undefined,
  now = Date.now(),
): number | null {
  if (!stream || !evidence || stream.lifecycleState) return null
  if (legacyState !== 'live' || stream.endedAt) return null
  if (evidence.liveDvrState != null && evidence.liveDvrState !== 'live') return null
  const minuteMs = evidence.latestMeasuredMinuteMs
  const start = measurementTimeMs(stream.startedAt)
  if (minuteMs == null || !Number.isFinite(minuteMs) || start == null || minuteMs < start) return null
  const observed = Math.min(now, minuteMs + 60_000)
  if (minuteMs > now || now - observed > PORTAL_LIVE_OBSERVATION_MAX_AGE_MS) return null
  return observed
}

export function portalLifecycleDetailState(
  stream: PortalStreamRecord | undefined,
  legacyState: AnalyticsStreamDetail['state'],
  measured?: PortalMeasuredLiveEvidence,
): AnalyticsStreamDetail['state'] {
  if (!stream) return legacyState === 'live' || legacyState === 'historical' ? 'unknown' : legacyState
  const start = measurementTimeMs(stream.startedAt)
  const observed = measurementTimeMs(stream.lifecycleObservedAt)
  const detected = measurementTimeMs(stream.lifecycleDetectedAt)
  const now = Date.now()
  if (stream.lifecycleState === 'confirmed_live') {
    return start != null && observed != null && observed >= start && observed <= now && now - observed <= PORTAL_LIVE_OBSERVATION_MAX_AGE_MS ? 'live' : 'unknown'
  }
  if (stream.lifecycleState === 'confirmed_ended') {
    return start != null && observed != null && detected != null
      && observed >= start && detected >= observed && detected <= now
      ? 'historical' : 'unknown'
  }
  // Without the contract, only a fresh observed minute on an open session can
  // show live (see portalMeasuredLiveObservedMs). A legacy EndedAt can be the
  // time a worker noticed an old row, not the end of the broadcast, so nothing
  // here ends a session.
  if (portalMeasuredLiveObservedMs(stream, legacyState, measured, now) != null) return 'live'
  return 'unknown'
}

function portalLifecycleFields(
  stream: PortalStreamRecord,
  measured?: { legacyState?: string } & PortalMeasuredLiveEvidence,
) {
  const measuredObservedMs = measured
    ? portalMeasuredLiveObservedMs(stream, measured.legacyState, measured)
    : null
  const contractState = portalLifecycleDetailState(stream, 'unknown')
  return {
    startedAt: measurementTimeIso(stream.startedAt) ?? '',
    // Mutable legacy ends must not reach downstream chart/VOD/sidebar code as
    // authoritative boundaries. Offline evidence is an interval, not EndedAt.
    endedAt: undefined,
    lifecycleState: contractState === 'live' || measuredObservedMs != null ? 'confirmed_live' as const
      : contractState === 'historical' ? 'confirmed_ended' as const : 'unknown' as const,
    lifecycleObservedAt: measuredObservedMs != null
      ? new Date(measuredObservedMs).toISOString()
      : measurementTimeIso(stream.lifecycleObservedAt),
    lifecycleDetectedAt: measurementTimeIso(stream.lifecycleDetectedAt),
    measuredStartAt: measurementTimeIso(stream.measuredStartAt),
    measuredEndAt: measurementTimeIso(stream.measuredEndAt),
    measuredSpanSeconds: Number.isFinite(stream.measuredSpanSeconds) && stream.measuredSpanSeconds! >= 0
      ? stream.measuredSpanSeconds
      : undefined,
  }
}

/** The console trims and renders these; one wrong-typed value must not crash the page. */
function portalStreamText(stream: Pick<PortalStreamRecord, 'displayName' | 'title' | 'category'>) {
  return {
    displayName: typeof stream.displayName === 'string' ? stream.displayName : undefined,
    title: typeof stream.title === 'string' ? stream.title : undefined,
    category: typeof stream.category === 'string' ? stream.category : undefined,
  }
}

interface PortalSignalObservation {
  state: string
  observedAt: string
  coveragePct?: number
  source?: string
  value?: number
}

interface PortalSignalWatermark {
  state: string
  observedThrough: string
  coveragePct?: number
  source?: string
}

interface PortalPeakObservation {
  state: string
  observedAt: string
  confirmed?: boolean
  detector?: string
  value: number
}

type PortalSignalObservations = Record<string, PortalSignalObservation>
type PortalSignalWatermarks = Record<string, PortalSignalWatermark>

interface PortalCoverageGapRange {
  fromOffsetSeconds: number
  toOffsetSeconds: number
}

interface PortalSessionAvailability {
  version?: string
  chartUsable?: boolean
  chartState?: string
  coveragePct?: number
  missingRanges?: PortalCoverageGapRange[]
  coverageMessage?: string
  liveDvrState?: string
  vodState?: string
  vodId?: string
  vodMessage?: string
  backfillState?: string
  corpusState?: string
  corpusMessage?: string
}

interface PortalChatCoverageSummary {
  chatSpanMinutes: number
  streamSpanMinutes: number
  coveragePct: number
  partial: boolean
  vodDurationSec?: number
}

interface PortalStreamDetail {
  channel: string
  state: string
  stream?: PortalStreamRecord
  sources?: Array<{ source: string; state: string; label?: string }>
  updatedAt: number
  vodId?: string
  vodAlignSeconds?: number
  vodDurationSeconds?: number
  vodTiming?: { state?: string }
  syncPhase?: string
  chatCoveragePct?: number
  chatCoverage?: PortalChatCoverageSummary
  analyticsQuality?: string
  dataSourceBadges?: Array<{ source: string; state: string; label?: string }>
  viewerSource?: string
  signalWatermarks?: PortalSignalWatermarks
  availability?: PortalSessionAvailability
}

interface PortalMinutePoint {
  offsetSeconds: number
  viewerAvg?: number
  viewerMax?: number
  viewerLatest?: number
  viewerSamples?: number
  chatCount?: number
  chatMissing?: boolean
  totalEmoteCount?: number
  seventvEmoteCount?: number
  missing?: boolean
  topEmotes?: Array<{ name: string; provider?: string; imageUrl?: string; count: number }>
  signalObservations?: PortalSignalObservations
}

interface PortalStreamMinutesResponse {
  streamId: string
  channel: string
  startedAt: string
  coverageStartOffsetSeconds?: number
  minutes: PortalMinutePoint[]
  updatedAt: number
  signalWatermarks?: PortalSignalWatermarks
}

export interface PortalStreamSummary {
  channel: string
  stream?: PortalStreamRecord
  metrics?: PortalStreamSummaryMetrics
  topEmotes?: AnalyticsTopEmote[]
  updatedAt: number
  analyticsQuality?: string
}

export interface PortalStreamSummaryMetrics {
  chat_per_min: number
  emotes_per_min: number
  seventv_per_min: number
  provider_share_pct?: number
  reaction_score_0_100?: number
  viewer_momentum_5m?: number
  data_coverage_pct?: number
  sync_health_state?: string
  minutesWithData?: number
  viewerSampleCount?: number
}

export interface PortalRecapMoment {
  offsetSeconds: number
  score: number
  reasons?: string[]
  chatCount?: number
  emoteCount?: number
  viewerCount?: number
  topEmotes?: Array<{ code: string; count: number; provider?: string }>
  peakObservation?: PortalPeakObservation
}

export interface PortalStreamRecapResponse {
  streamId: string
  login: string
  vodId?: string
  durationSeconds?: number
  totalMessages?: number
  peakChatPerMin?: number
  topMoments?: PortalRecapMoment[]
  topEmotes?: Array<{ code: string; count: number; provider?: string; id?: string; imageUrl?: string }>
  biggestChatSpike?: { offsetSeconds: number; chatPerMin: number }
  funniestEmoteBurst?: { offsetSeconds: number; code?: string; count: number; provider?: string }
  clipCandidates?: PortalRecapMoment[]
  emoteEnrichmentStatus?: 'complete' | 'partial' | 'missing' | string
}

interface PortalSyncStatus {
  phase: string
  message?: string
  updatedAt?: string
  stale?: boolean
}

interface PortalChannelLiveResponse {
  channel: string
  state: string
  stream?: PortalStreamRecord
  rollups?: PortalMinutePoint[]
  topEmotes?: AnalyticsTopEmote[]
  sources?: Array<{ source: string; state: string; label?: string }>
  updatedAt: number
  vodId?: string
  syncPhase?: string
  coverageStartOffsetSeconds?: number
  viewerSource?: string
  signalWatermarks?: PortalSignalWatermarks
  analyticsQuality?: string
  chatCoveragePct?: number
  chatCoverage?: PortalChatCoverageSummary
  availability?: PortalSessionAvailability
}

interface PortalChannelEmoteRow {
  provider: string
  providerEmoteId?: string
  name: string
  imageUrl?: string
  useCount?: number
}

export function usesLocalAnalyticsBackend(): boolean {
  return resolveBackendSource(getBackendUrl()) === 'local'
}

/** Bookmarks are not available on public no-login /analytics. */
function bookmarkUnavailableResponse() {
  return {
    items: [] as unknown[],
    supported: false as const,
    reason: 'private_beta' as const,
  }
}

function usesLocalAnalyticsRoutes(): boolean {
  return usesLocalAnalyticsBackend()
}

const PLACEHOLDER_CATEGORIES = /^(live|syncing\.{3}|syncingΓÇª)$/i

/** Synthesize one chart segment from stream category + rollup span when games API is empty. */
export function deriveClientGameSegments(
  streamId: string,
  detail: Pick<AnalyticsStreamDetail, 'stream' | 'rollups' | 'momentRollups'> | null | undefined,
): GameSegment[] {
  const category = detail?.stream?.category?.trim() ?? ''
  if (!category || PLACEHOLDER_CATEGORIES.test(category)) return []
  const timeline = detail?.momentRollups?.length ? detail.momentRollups : detail?.rollups ?? []
  const durationSeconds = minuteRollupEndOffsetSeconds(timeline, detail?.stream?.startedAt)
  if (durationSeconds <= 0) return []
  return [
    {
      id: 0,
      streamId,
      gameName: category,
      boxArtUrl: '',
      offsetSeconds: 0,
      durationSeconds,
      createdAt: new Date(0).toISOString(),
    },
  ]
}

function gamesEndpoint(streamId: string): string {
  if (usesLocalAnalyticsRoutes()) {
    return analyticsPath(`/streams/${encodeURIComponent(streamId)}/games`)
  }
  return portalPath(`/streams/${encodeURIComponent(streamId)}/games`)
}

function portalPath(path: string): string {
  return `/v1/portal/analytics${path.startsWith('/') ? path : `/${path}`}`
}

function analyticsPath(path: string): string {
  return `/v1/analytics${path.startsWith('/') ? path : `/${path}`}`
}

function portalEmoteLookupKey(emote: { name: string; provider?: string }): string {
  const name = emote.name.trim().toLowerCase()
  if (!name) return ''
  return `${(emote.provider ?? 'unknown').toLowerCase()}:${name}`
}

/** Re-key minute emote buckets to match stream-level topEmote keys (provider:id:name). */
export function alignRollupEmoteKeys(
  rollups: AnalyticsMinuteRollup[],
  topEmotes: AnalyticsTopEmote[],
): AnalyticsMinuteRollup[] {
  if (!topEmotes.length) return rollups
  const keyByLookup = new Map<string, string>()
  for (const emote of topEmotes) {
    const np = portalEmoteLookupKey(emote)
    if (np && emote.key) keyByLookup.set(np, emote.key)
  }
  let anyChanged = false
  const alignedRollups = rollups.map((rollup) => {
    if (!rollup.emotes || Object.keys(rollup.emotes).length === 0) return rollup
    const aligned: Record<string, number> = {}
    let rollupChanged = false
    for (const [rollupKey, count] of Object.entries(rollup.emotes)) {
      if (count <= 0) continue
      const parts = rollupKey.split(':')
      const provider = (parts[0] ?? 'unknown').toLowerCase()
      const name = (parts.length >= 3 ? parts.slice(2).join(':') : rollupKey).trim().toLowerCase()
      const targetKey = keyByLookup.get(`${provider}:${name}`) ?? rollupKey
      aligned[targetKey] = (aligned[targetKey] ?? 0) + count
      if (targetKey !== rollupKey) rollupChanged = true
    }
    if (!rollupChanged) return rollup
    anyChanged = true
    return { ...rollup, emotes: aligned }
  })
  return anyChanged ? alignedRollups : rollups
}

function portalBucketEmoteKey(emote: { name: string; provider?: string }): string {
  const provider = (emote.provider ?? 'other').toLowerCase()
  const name = emote.name.trim()
  if (!name) return ''
  return `${provider}:${name}:${name}`
}

/** Stream-level top emotes from `/summary` win counts; minute + channel catalogs fill imageUrl gaps. */
export function mergePortalTopEmotes(
  catalog: AnalyticsTopEmote[],
  summaryEmotes: AnalyticsTopEmote[] | null | undefined,
  channelEmotes?: AnalyticsTopEmote[] | null,
): AnalyticsTopEmote[] {
  const merged = new Map<string, AnalyticsTopEmote>()

  for (const emote of catalog) {
    const np = portalEmoteLookupKey(emote)
    if (!np) continue
    merged.set(np, {
      ...emote,
      imageUrl: absolutizeEmoteAssetUrl(emote.imageUrl),
    })
  }

  for (const emote of summaryEmotes ?? []) {
    const np = portalEmoteLookupKey(emote)
    if (!np) continue
    const minuteMatch = merged.get(np)
    const imageUrl = absolutizeEmoteAssetUrl(emote.imageUrl ?? minuteMatch?.imageUrl)
    merged.set(np, {
      ...(minuteMatch ?? emote),
      ...emote,
      key: emote.key || minuteMatch?.key || np,
      imageUrl,
    })
  }

  for (const emote of channelEmotes ?? []) {
    const np = portalEmoteLookupKey(emote)
    if (!np) continue
    const existing = merged.get(np)
    const imageUrl = absolutizeEmoteAssetUrl(
      existing?.imageUrl ?? emote.imageUrl,
    )
    const id = existing?.id?.trim() || emote.id?.trim() || undefined
    if (existing) {
      merged.set(np, {
        ...existing,
        id: id ?? existing.id,
        imageUrl: imageUrl || existing.imageUrl,
        key: existing.key || emote.key,
      })
    } else {
      merged.set(np, {
        ...emote,
        key: emote.key || `${np}:${emote.name}`,
        imageUrl,
        count: emote.count ?? 0,
      })
    }
  }

  return Array.from(merged.values()).sort((a, b) => b.count - a.count)
}

function portalChannelEmotesToCatalog(emotes: PortalChannelEmoteRow[]): AnalyticsTopEmote[] {
  const out: AnalyticsTopEmote[] = []
  for (const emote of emotes) {
    const name = emote.name.trim()
    if (!name) continue
    const provider = (emote.provider ?? 'unknown').toLowerCase()
    const id = emote.providerEmoteId?.trim() || undefined
    out.push({
      key: id ? `${provider}:${id}:${name}` : portalBucketEmoteKey({ name, provider }),
      name,
      id,
      provider,
      imageUrl: absolutizeEmoteAssetUrl(emote.imageUrl),
      count: emote.useCount ?? 0,
    })
  }
  return out
}

/** Session-scoped: full timeline enrich once; live tails must not re-hit 30d catalog. */
const portalChannelEmotesCatalogInflight = new Map<string, Promise<AnalyticsTopEmote[]>>()

async function fetchPortalChannelEmotesCatalog(login: string): Promise<AnalyticsTopEmote[]> {
  const channel = login.trim()
  if (!channel) return []
  const key = channel.toLowerCase()
  const existing = portalChannelEmotesCatalogInflight.get(key)
  if (existing) return existing
  const pending = (async () => {
    try {
      const { data } = await apiClient<{ topEmotes?: PortalChannelEmoteRow[] }>(
        portalPath(`/channels/${encodeURIComponent(channel)}/emotes?range=30d`),
      )
      return portalChannelEmotesToCatalog(data.topEmotes ?? [])
    } catch {
      // Allow a later retry after a hard failure.
      portalChannelEmotesCatalogInflight.delete(key)
      return []
    }
  })()
  portalChannelEmotesCatalogInflight.set(key, pending)
  return pending
}

function absolutizeRecapEmote(emote: PulseRecapEmote): PulseRecapEmote {
  return {
    ...emote,
    imageUrl: absolutizeEmoteAssetUrl(emote.imageUrl),
  }
}

function isValidTimestamp(value: unknown): value is string {
  return typeof value === 'string' && measurementTimeMs(value) != null
}

function isValidProvenanceNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function validSignalObservations(
  observations: PortalSignalObservations | undefined,
): PortalSignalObservations | undefined {
  if (!observations || typeof observations !== 'object') return undefined
  const valid = Object.fromEntries(
    Object.entries(observations).filter(([, observation]) =>
      typeof observation.state === 'string'
      && observation.state.length > 0
      && isValidTimestamp(observation.observedAt)
      && (observation.coveragePct == null || (
        isValidProvenanceNumber(observation.coveragePct)
        && observation.coveragePct >= 0
        && observation.coveragePct <= 100
      ))
      && (observation.source == null || typeof observation.source === 'string')
      && (observation.value == null || isValidProvenanceNumber(observation.value)),
    ),
  )
  return Object.keys(valid).length > 0 ? valid : undefined
}

function validSignalWatermarks(
  watermarks: PortalSignalWatermarks | undefined,
): PortalSignalWatermarks | undefined {
  if (!watermarks || typeof watermarks !== 'object') return undefined
  const valid = Object.fromEntries(
    Object.entries(watermarks).filter(([, watermark]) =>
      typeof watermark.state === 'string'
      && watermark.state.length > 0
      && isValidTimestamp(watermark.observedThrough)
      && (watermark.coveragePct == null || (
        isValidProvenanceNumber(watermark.coveragePct)
        && watermark.coveragePct >= 0
        && watermark.coveragePct <= 100
      ))
      && (watermark.source == null || typeof watermark.source === 'string'),
    ),
  )
  return Object.keys(valid).length > 0 ? valid : undefined
}

function validPeakObservation(
  peakObservation: PortalPeakObservation | undefined,
): PortalPeakObservation | undefined {
  if (
    !peakObservation
    || typeof peakObservation.state !== 'string'
    || !peakObservation.state
    || !isValidTimestamp(peakObservation.observedAt)
    || !isValidProvenanceNumber(peakObservation.value)
    || (peakObservation.confirmed != null && typeof peakObservation.confirmed !== 'boolean')
    || (peakObservation.detector != null && typeof peakObservation.detector !== 'string')
  ) {
    return undefined
  }
  return peakObservation
}

function absolutizeRecapMoment(moment: PortalRecapMoment): PulseRecapMoment {
  const { peakObservation, ...rest } = moment
  const normalized = {
    ...rest,
    topEmotes: moment.topEmotes?.map(absolutizeRecapEmote),
    ...(validPeakObservation(peakObservation)
      ? { peakObservation }
      : {}),
  }
  return normalized as PulseRecapMoment
}

function normalizePulseStreamRecap(recap: PortalStreamRecapResponse): PulseStreamRecap {
  return {
    ...recap,
    topEmotes: recap.topEmotes?.map(absolutizeRecapEmote),
    topMoments: recap.topMoments?.map(absolutizeRecapMoment),
    clipCandidates: recap.clipCandidates?.map(absolutizeRecapMoment),
  }
}

/**
 * Per-minute bucket emotes are sanitized server-side (name + provider + a
 * pre-resolved public CDN `imageUrl`, no raw provider id ΓÇö see BucketEmote in
 * portal_analytics_api.go). The synthetic key below only needs to be stable
 * and unique per name+provider; the image renders straight from `imageUrl`
 * via `resolveEmoteImageUrl`'s imageUrl-first precedence, so no real provider
 * id is required for the emote thumbnail to load correctly on the portal.
 */
/** @internal exported for unit tests — rebuilds chart rollups from portal /minutes. */
export function portalMinutesToRollups(
  startedAt: string,
  minutes: PortalMinutePoint[],
): { rollups: AnalyticsMinuteRollup[]; catalog: AnalyticsTopEmote[] } {
  const startMs = measurementTimeMs(startedAt)
  if (startMs == null) return { rollups: [], catalog: [] }
  const catalogByKey = new Map<string, AnalyticsTopEmote>()
  // Defensive guard: a corrupted payload can repeat the same minute offset
  // (up to thousands of copies stamped offset 0). A bare 1:1 map would stack
  // them all at the same x, faking a huge spike at minute 0. Keep the LAST row
  // per offset (matches backend consolidate-by-minute last-wins semantics).
  const byOffset = new Map<number, PortalMinutePoint>()
  for (const minute of minutes) {
    byOffset.set(Math.max(0, minute.offsetSeconds), minute)
  }
  const rollups = [...byOffset.values()].map((minute) => {
    const minuteMs = startMs + Math.max(0, minute.offsetSeconds) * 1000
    const seventv = minute.seventvEmoteCount ?? 0
    // Older live responses omit chatCount for a quiet minute.
    const chat = minute.missing || minute.chatMissing ? undefined : (minute.chatCount ?? 0)
    const viewerLatest = minute.viewerLatest ?? minute.viewerMax ?? minute.viewerAvg ?? 0
    const emotes: Record<string, number> = {}
    // Prefer authoritative totalEmoteCount from portal minutes when present.
    // Fallback: seventv + non-7TV top emotes only (legacy API without total field).
    let nonSeventvTop = 0
    for (const emote of minute.topEmotes ?? []) {
      const key = portalBucketEmoteKey(emote)
      if (!key) continue
      emotes[key] = emote.count
      if ((emote.provider ?? '').toLowerCase() !== 'seventv') {
        nonSeventvTop += emote.count
      }
      const existing = catalogByKey.get(key)
      catalogByKey.set(key, {
        key,
        name: emote.name.trim(),
        provider: emote.provider,
        imageUrl: absolutizeEmoteAssetUrl(emote.imageUrl),
        count: (existing?.count ?? 0) + emote.count,
      })
    }
    const totalEmoteCount =
      minute.totalEmoteCount != null && minute.totalEmoteCount > 0
        ? minute.totalEmoteCount
        : seventv + nonSeventvTop
    return {
      minuteTs: new Date(minuteMs).toISOString(),
      viewerAvg: minute.viewerAvg ?? 0,
      viewerMax: minute.viewerMax ?? 0,
      viewerLatest,
      ...(isValidProvenanceNumber(minute.viewerSamples) && minute.viewerSamples >= 0
        ? { viewerSamples: minute.viewerSamples }
        : {}),
      chatCount: chat,
      totalEmoteCount,
      seventvEmoteCount: seventv,
      emotes,
      missing: minute.missing,
      ...(validSignalObservations(minute.signalObservations)
        ? { signalObservations: minute.signalObservations }
        : {}),
    }
  })
  return { rollups, catalog: Array.from(catalogByKey.values()) }
}

/**
 * A stream's /minutes read that never rejects: a failure resolves as `failed`,
 * so a read the bundle drops is neither an unhandled rejection nor a log line.
 */
function startPortalMinutesRead(streamId: string) {
  const controller = new AbortController()
  const read = apiClient<PortalStreamMinutesResponse>(portalPath(`/streams/${encodeURIComponent(streamId)}/minutes`), {
    timeoutMs: PORTAL_MINUTES_TIMEOUT_MS,
    signal: controller.signal,
  }).then(
    (res) => ({ res, failed: false }),
    () => ({ res: null, failed: true }),
  )
  return { read, cancel: () => controller.abort() }
}

async function fetchPortalStreamBundle(
  streamId: string,
  includeMinutes: boolean,
  channelLogin?: string,
  opts?: { enrichChannelEmotes?: boolean; includeSummary?: boolean },
) {
  const enrichEmotes = opts?.enrichChannelEmotes === true
  const includeSummary = opts?.includeSummary !== false && includeMinutes
  // The minute read starts with the detail read, not after it, so a slow API
  // costs the chart one wait instead of two. A bundle that returns without it
  // (a failed detail or the live fallback below) cancels it unread.
  const earlyMinutes = includeMinutes ? startPortalMinutesRead(streamId) : null
  let detail: PortalStreamDetail
  try {
    ({ data: detail } = await apiClient<PortalStreamDetail>(
      portalPath(`/streams/${encodeURIComponent(streamId)}`),
      { timeoutMs: SLOW_READ_TIMEOUT_MS },
    ))
  } catch (error) {
    earlyMinutes?.cancel()
    throw error
  }

  // Resolve identity before using the minute bundle. A stale alias on a
  // current-session detail must not make the user wait for (or render) the
  // previous session's timeline.
  if (
    channelLogin?.trim()
    && detail.stream?.streamId?.trim()
    && detail.stream.streamId.trim() !== streamId.trim()
  ) {
    const liveFallback = await recoverHostedLiveStreamAfterCanonicalRemap(
      streamId,
      detail.stream.streamId,
      channelLogin,
      [],
    )
    if (liveFallback) {
      earlyMinutes?.cancel()
      return {
        detail,
        minutes: null,
        summary: null,
        channelEmotes: [],
        minutesFetchFailed: false,
        includeMinutes,
        liveFallback,
      }
    }
  }

  let minutesFetchFailed = false
  const minutesPromise = earlyMinutes
    ? earlyMinutes.read.then((outcome) => {
        if (!outcome.failed) return outcome.res
        minutesFetchFailed = true
        if (import.meta.env.DEV) {
          console.warn(`[streamcloneAnalytics] portal minutes unavailable for stream ${streamId}`)
        }
        return null
      })
    : Promise.resolve(null)
  const summaryPromise = includeSummary
    ? fetchPortalStreamSummary(streamId)
    : Promise.resolve(null)

  const [minutesRes, summaryRes] = await Promise.all([minutesPromise, summaryPromise])

  // summaryRes is PortalStreamSummary | null (already unwrapped)
  const summaryData = summaryRes

  let channelEmotes: AnalyticsTopEmote[] = []
  // Lightweight sparse/status polls must not pull the 30-day channel catalog.
  if (enrichEmotes && !usesLocalAnalyticsRoutes()) {
    const login =
      channelLogin?.trim()
      || detail.stream?.login?.trim()
      || detail.channel?.trim()
      || ''
    if (login) {
      channelEmotes = await fetchPortalChannelEmotesCatalog(login)
    }
  }

  return {
    detail,
    minutes: minutesRes?.data ?? null,
    summary: summaryData,
    channelEmotes,
    minutesFetchFailed,
    includeMinutes,
    liveFallback: undefined,
  }
}

function mergePortalSourceRows(
  sources?: Array<{ source: string; state: string; label?: string }>,
  badges?: Array<{ source: string; state: string; label?: string }>,
): Array<{ source: string; state: string; label?: string }> {
  const bySource = new Map<string, { source: string; state: string; label?: string }>()
  for (const row of sources ?? []) {
    bySource.set(row.source, row)
  }
  for (const badge of badges ?? []) {
    const existing = bySource.get(badge.source)
    if (!existing || (badge.label?.trim() && !existing.label?.trim())) {
      bySource.set(badge.source, badge)
    }
  }
  return Array.from(bySource.values())
}

function portalLiveResponseToAnalytics(
  data: PortalChannelLiveResponse,
  channelEmotes?: AnalyticsTopEmote[],
): AnalyticsStreamDetail {
  const stream = data.stream
  const minutesResult =
    stream?.startedAt && data.rollups?.length
      ? portalMinutesToRollups(stream.startedAt, data.rollups)
      : null
  const topEmotes = mergePortalTopEmotes(
    minutesResult?.catalog ?? data.topEmotes ?? [],
    data.topEmotes,
    channelEmotes,
  )
  const rollups = alignRollupEmoteKeys(minutesResult?.rollups ?? [], topEmotes)
  const chartRollups = rollups.length > 240
    ? downsampleTimeline(rollups, undefined, rollupChartActivityScore)
    : rollups
  const measured = {
    legacyState: data.state,
    liveDvrState: data.availability?.liveDvrState,
    latestMeasuredMinuteMs: portalLatestMeasuredMinuteMs(stream?.startedAt, data.rollups),
  }
  return {
    channel: data.channel,
    state: portalLifecycleDetailState(stream, data.state, measured),
    stream: stream
      ? {
          streamId: stream.streamId,
          login: stream.login,
          ...portalStreamText(stream),
          currentViewers: stream.currentViewers,
          peakViewers: stream.peakViewers,
          viewerSamples: stream.viewerSamples,
          chatMessages: stream.chatMessages,
          vodId: stream.vodId ?? data.vodId,
          ...portalLifecycleFields(stream, measured),
        }
      : undefined,
    rollups: chartRollups,
    momentRollups: rollups.length > 0 ? rollups : undefined,
    topEmotes,
    sources: (data.sources ?? []).map((source) => ({
      source: source.source,
      state: source.state,
      label: source.label,
    })),
    updatedAt: measurementTimeMs(data.updatedAt) ?? 0,
    vodId: data.vodId ?? stream?.vodId,
    syncPhase: data.syncPhase,
    viewerSource: data.viewerSource,
    coverageStartOffsetSeconds: data.coverageStartOffsetSeconds,
    analyticsQuality: data.analyticsQuality,
    chatCoveragePct: data.chatCoveragePct ?? data.availability?.coveragePct,
    chatCoverage: data.chatCoverage
      ? {
          chatSpanMinutes: data.chatCoverage.chatSpanMinutes,
          streamSpanMinutes: data.chatCoverage.streamSpanMinutes,
          coveragePct: data.chatCoverage.coveragePct,
          partial: data.chatCoverage.partial,
          vodDurationSec: data.chatCoverage.vodDurationSec,
        }
      : undefined,
    availability: data.availability
      ? {
          version: data.availability.version,
          chartUsable: data.availability.chartUsable,
          chartState: data.availability.chartState,
          coveragePct: data.availability.coveragePct ?? data.chatCoveragePct,
          missingRanges: data.availability.missingRanges,
          coverageMessage: data.availability.coverageMessage,
          liveDvrState: data.availability.liveDvrState,
          vodState: data.availability.vodState,
          vodId: data.availability.vodId ?? data.vodId ?? stream?.vodId,
          vodMessage: data.availability.vodMessage,
          backfillState: data.availability.backfillState,
          corpusState: data.availability.corpusState,
          corpusMessage: data.availability.corpusMessage,
        }
      : undefined,
    ...(validSignalWatermarks(data.signalWatermarks)
      ? { signalWatermarks: data.signalWatermarks }
      : {}),
  } as AnalyticsStreamDetail
}
function portalDetailToAnalytics(
  detail: PortalStreamDetail,
  minutes: PortalStreamMinutesResponse | null,
  summary: PortalStreamSummary | null,
  opts?: { includeMinutes?: boolean; minutesFetchFailed?: boolean; channelEmotes?: AnalyticsTopEmote[] },
): AnalyticsStreamDetail {
  const stream = detail.stream
  const archive = verifiedArchiveMapping(detail)
  const minutesResult =
    minutes && stream?.startedAt ? portalMinutesToRollups(stream.startedAt, minutes.minutes ?? []) : null
  const rawMinuteCount = minutes?.minutes?.length ?? minutesResult?.rollups.length ?? 0
  const momentRollups = minutesResult?.rollups ?? []
  const mergedTopEmotes = mergePortalTopEmotes(
    minutesResult?.catalog ?? [],
    summary?.topEmotes,
    opts?.channelEmotes,
  )
  const alignedMomentRollups = alignRollupEmoteKeys(momentRollups, mergedTopEmotes)
  const rollups = minutesResult
    ? downsampleTimeline(alignedMomentRollups, undefined, rollupChartActivityScore)
    : []
  const minutesUnavailable = Boolean(
    opts?.includeMinutes
    && (opts.minutesFetchFailed || !minutes || rawMinuteCount === 0),
  )
  const measured = {
    legacyState: detail.state,
    liveDvrState: detail.availability?.liveDvrState,
    latestMeasuredMinuteMs: portalLatestMeasuredMinuteMs(stream?.startedAt, minutes?.minutes),
  }
  return {
    channel: detail.channel,
    state: portalLifecycleDetailState(stream, detail.state, measured),
    stream: stream
      ? {
          streamId: stream.streamId,
          login: stream.login,
          ...portalStreamText(stream),
          currentViewers: stream.currentViewers,
          peakViewers: stream.peakViewers,
          viewerSamples: stream.viewerSamples,
          chatMessages: stream.chatMessages,
          vodId: archive?.vodId,
          ...portalLifecycleFields(stream, measured),
        }
      : undefined,
    rollups,
    momentRollups: alignedMomentRollups.length > 0 ? alignedMomentRollups : undefined,
    topEmotes: mergedTopEmotes,
    sources: mergePortalSourceRows(detail.sources, detail.dataSourceBadges).map((source) => ({
      source: source.source,
      state: source.state,
      label: source.label,
    })),
    updatedAt: measurementTimeMs(detail.updatedAt) ?? 0,
    vodId: archive?.vodId,
    vodAlignSeconds: archive?.alignment,
    vodDurationSeconds: archive?.duration,
    syncPhase: detail.syncPhase,
    chatCoveragePct: detail.chatCoveragePct,
    chatCoverage: detail.chatCoverage
      ? {
          chatSpanMinutes: detail.chatCoverage.chatSpanMinutes,
          streamSpanMinutes: detail.chatCoverage.streamSpanMinutes,
          coveragePct: detail.chatCoverage.coveragePct,
          partial: detail.chatCoverage.partial,
          vodDurationSec: detail.chatCoverage.vodDurationSec,
        }
      : undefined,
    timelineMinutes: rawMinuteCount > 0 ? rawMinuteCount : rollups.length,
    analyticsQuality: summary?.analyticsQuality ?? detail.analyticsQuality,
    viewerSource: detail.viewerSource,
    coverageStartOffsetSeconds: minutes?.coverageStartOffsetSeconds,
    minutesUnavailable,
    ...(opts?.includeMinutes && opts.minutesFetchFailed ? { minutesReadFailed: true } : {}),
    availability: detail.availability
      ? {
          version: detail.availability.version,
          chartUsable: detail.availability.chartUsable,
          chartState: detail.availability.chartState,
          coveragePct: detail.availability.coveragePct ?? detail.chatCoveragePct,
          missingRanges: detail.availability.missingRanges,
          coverageMessage: detail.availability.coverageMessage,
          liveDvrState: detail.availability.liveDvrState,
          vodState: detail.availability.vodState,
          vodId: archive?.vodId,
          vodMessage: detail.availability.vodMessage,
          backfillState: detail.availability.backfillState,
          corpusState: detail.availability.corpusState,
          corpusMessage: detail.availability.corpusMessage,
        }
      : undefined,
    ...(validSignalWatermarks(detail.signalWatermarks ?? minutes?.signalWatermarks)
      ? { signalWatermarks: detail.signalWatermarks ?? minutes?.signalWatermarks }
      : {}),
  } as AnalyticsStreamDetail
}

async function recoverHostedLiveStreamAfterCanonicalRemap(
  requestedStreamId: string,
  detailStreamId: string | undefined,
  channelLogin: string | undefined,
  channelEmotes: AnalyticsTopEmote[],
): Promise<AnalyticsStreamDetail | undefined> {
  const channel = channelLogin?.trim()
  const requested = requestedStreamId.trim()
  if (!channel || !requested || !detailStreamId || detailStreamId.trim() === requested) {
    return undefined
  }

  try {
    const { data } = await apiClient<PortalChannelLiveResponse>(
      portalPath(`/channels/${encodeURIComponent(channel)}/live`),
    )
    if (data.stream?.streamId?.trim() !== requested) return undefined
    return portalLiveResponseToAnalytics(data, channelEmotes)
  } catch {
    return undefined
  }
}

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

/** The usual reply, or null when any number in it could not be right: a wrong baseline is worse than none. */
export function parseChannelUsual(value: unknown, login: string): ChannelUsual | null {
  if (!value || typeof value !== 'object') return null
  const usual = value as Partial<ChannelUsual>
  if (usual.state !== 'ready' || typeof usual.channel !== 'string' || usual.channel.toLowerCase() !== login.toLowerCase()) return null
  if (!positive(usual.windowDays) || !positive(usual.streams) || !positive(usual.chatPerMinute)) return null
  if (!Number.isInteger(usual.slotMinutes) || !positive(usual.slotMinutes) || !Array.isArray(usual.slots)) return null
  // A slot may be a measured 0: every one of those streams was read there and nobody typed.
  if (!usual.slots.every(slot => slot && positive(slot.streams) && (slot.chatPerMinute === 0 || positive(slot.chatPerMinute)))) return null
  return usual as ChannelUsual
}

export const portalAnalyticsApi: AnalyticsApi = {
  async ensureChannelEmotes(login: string, twitchId: string, providers?: string[]) {
    return apiClient(portalPath(`/channels/${encodeURIComponent(login)}/emotes`), {
      // Channel emote intel is public aggregate data on hosted.
    }).then((res) => res.data)
  },

  async getAnalyticsStream(streamId: string, opts?: AnalyticsStreamOptions) {
    if (!streamId) return null
    if (usesLocalAnalyticsRoutes()) {
      const params = new URLSearchParams({ sparse: opts?.sparse === false ? 'false' : 'true' })
      if (opts?.channel) params.set('channel', opts.channel)
      const { data } = await apiClient<AnalyticsStreamDetail>(
        analyticsPath(`/streams/${encodeURIComponent(streamId)}?${params.toString()}`),
      )
      return data
    }
    const includeMinutes = opts?.sparse !== true
    const bundle = await fetchPortalStreamBundle(streamId, includeMinutes, opts?.channel, {
      // Detail + minutes are the first paint contract. Summary, recap, games,
      // and channel emote enrichment are independent staged queries in the
      // analytics console and must not delay the chart.
      enrichChannelEmotes: false,
      includeSummary: false,
    })
    if (bundle.liveFallback) return bundle.liveFallback
    const detail = portalDetailToAnalytics(bundle.detail, bundle.minutes, bundle.summary, {
      includeMinutes,
      minutesFetchFailed: bundle.minutesFetchFailed,
      channelEmotes: bundle.channelEmotes,
    })
    return detail
  },

  async getStreamStatus(streamId: string) {
    if (!streamId) return null
    if (usesLocalAnalyticsRoutes()) return null
    try {
      const { data } = await apiClient<{
        channel?: string
        state?: string
        syncPhase?: string
        streamId?: string
        vodId?: string
        vodAlignSeconds?: number
        vodDurationSeconds?: number
        vodTiming?: { state?: string }
        analyticsQuality?: string
        dataCoveragePct?: number
        chatCoveragePct?: number
        updatedAt?: number
        availability?: PortalSessionAvailability
        stream?: AnalyticsStreamDetail['stream']
      }>(portalPath(`/streams/${encodeURIComponent(streamId)}/status`))
        if (data.streamId !== streamId) return null
        const sourceUpdated = Object.prototype.hasOwnProperty.call(data, 'vodId')
          || Object.prototype.hasOwnProperty.call(data, 'vodTiming')
        const archive = verifiedArchiveMapping(data)
        // Legacy status uses EndedAt for lifecycle. Do not overwrite the full
        // detail's authoritative lifecycle with that inference.
        const availability = data.availability ? { ...data.availability } : undefined
        if (availability) {
          delete availability.liveDvrState
          if (!sourceUpdated) {
            // A status cache miss is not a failed source recheck.
            delete availability.vodId
            delete availability.vodState
            delete availability.vodMessage
          } else {
            availability.vodId = archive?.vodId ?? ''
          }
          if (sourceUpdated && !archive && availability.vodState === 'linked') {
            availability.vodState = 'request_failed'
            availability.vodMessage = 'Archive identity or timing could not be verified. Recheck the source.'
          }
        }
        return { ...data, state: data.state === 'live' || data.state === 'historical' ? undefined : data.state,
          ...(data.stream ? { stream: { ...data.stream, ...portalStreamText(data.stream) } } : {}),
          ...(sourceUpdated ? { vodId: archive?.vodId ?? '', vodAlignSeconds: archive?.alignment,
            vodDurationSeconds: archive?.duration } : {}), availability }
    } catch {
      // The hosted deploy does not register /streams/{id}/status (go 404). Treat an
      // unavailable status endpoint as "no status" rather than a hard query failure,
      // so the status poll doesn't error+retry on every channel load.
      return null
    }
  },

  async getStreamMinutesTail(streamId: string, afterOffset: number) {
    if (!streamId || !Number.isFinite(afterOffset) || afterOffset < 0) return null
    if (usesLocalAnalyticsRoutes()) return null
    const params = new URLSearchParams({ afterOffset: String(Math.floor(afterOffset)) })
    const { data } = await apiClient<PortalStreamMinutesResponse>(
      portalPath(`/streams/${encodeURIComponent(streamId)}/minutes?${params.toString()}`),
      { timeoutMs: PORTAL_MINUTES_TIMEOUT_MS },
    )
    if (!data?.minutes?.length || !data.startedAt) {
      return { channel: data?.channel ?? '', state: 'unknown', rollups: [], topEmotes: [], sources: [], updatedAt: measurementTimeMs(data?.updatedAt) ?? 0 }
    }
    const converted = portalMinutesToRollups(data.startedAt, data.minutes)
    return {
      channel: data.channel,
      state: 'live',
      rollups: converted.rollups,
      topEmotes: converted.catalog,
      sources: [],
      updatedAt: measurementTimeMs(data.updatedAt) ?? 0,
    } as AnalyticsStreamDetail
  },

  async getAnalyticsStreams(login: string, limit = 20): Promise<AnalyticsStreamsResponse> {
    const path = usesLocalAnalyticsRoutes()
      ? analyticsPath(`/channels/${encodeURIComponent(login)}/streams?limit=${Math.max(1, limit)}`)
      : portalPath(`/channels/${encodeURIComponent(login)}/streams?limit=${Math.max(1, limit)}`)
    // The session page asks for 100 rows; a busy channel takes ~6 s in prod.
    const { data } = await apiClient<AnalyticsStreamsResponse>(path, { timeoutMs: SLOW_READ_TIMEOUT_MS })
    return { ...data, items: usesLocalAnalyticsRoutes() ? data.items : (data.items ?? []).map(item => ({ ...item, ...portalLifecycleFields(item), ...portalStreamText(item) })), updatedAt: measurementTimeMs(data.updatedAt) ?? 0 }
  },

  // A failed read rejects: an empty channel is a 200 `not_collected` answer, so
  // an error must reach the console as an error, not as "No recent data".
  async getAnalyticsLive(login: string): Promise<AnalyticsStreamDetail> {
    if (usesLocalAnalyticsRoutes()) {
      // Sparse live status — full minute timelines are loaded via session detail, not polled.
      const params = new URLSearchParams({ sparse: 'true' })
      const { data } = await apiClient<AnalyticsStreamDetail>(
        analyticsPath(`/channels/${encodeURIComponent(login)}/live?${params.toString()}`),
      )
      return data
    }
    // The hosted live frame carries the latest session's minute timeline: the
    // channel page's session detail, so it gets the same longer deadline.
    const { data } = await apiClient<PortalChannelLiveResponse>(
      portalPath(`/channels/${encodeURIComponent(login)}/live`),
      { timeoutMs: SLOW_READ_TIMEOUT_MS },
    )
    // Keep the live frame a single request. The channel emote catalog is
    // enrichment, not required to render the current stream/chart.
    return portalLiveResponseToAnalytics(data)
  },

  async getStreamSummary(streamId: string, channel?: string) {
    if (!streamId.trim()) return null
    if (usesLocalAnalyticsRoutes()) {
      try {
        const params = new URLSearchParams()
        if (channel) params.set('channel', channel)
        const suffix = params.toString() ? `?${params.toString()}` : ''
        const { data } = await apiClient<{
          metrics?: PortalStreamSummaryMetrics
          updatedAt?: number
        }>(analyticsPath(`/streams/${encodeURIComponent(streamId)}/summary${suffix}`))
        const metrics = data.metrics
        let analyticsQuality: string | undefined
        if (metrics?.sync_health_state === 'synced' && (metrics.data_coverage_pct ?? 0) >= 80) {
          analyticsQuality = 'full_pulse'
        } else if ((metrics?.minutesWithData ?? 0) > 0) {
          analyticsQuality = 'partial_pulse'
        } else if (metrics?.sync_health_state === 'syncing') {
          analyticsQuality = 'syncing'
        } else {
          analyticsQuality = 'limited'
        }
        return { metrics, analyticsQuality, updatedAt: measurementTimeMs(data.updatedAt) ?? undefined }
      } catch {
        return null
      }
    }
    return fetchPortalStreamSummary(streamId)
  },

  async getPulseBookmarks(_params?: PulseBookmarkQuery) {
    return bookmarkUnavailableResponse()
  },

  async getPulseStreamRecap(streamId: string): Promise<PulseStreamRecap | null> {
    try {
      const { data } = await apiClient<PortalStreamRecapResponse>(
        portalPath(`/streams/${encodeURIComponent(streamId)}/recap`),
      )
      return normalizePulseStreamRecap(data)
    } catch (error) {
      // Only "no recap" reads as null: a 404, or a cancelled request. Anything else (server, unreachable, timeout,
      // rate_limited, other 4xx) rethrows, so the session says "Recap unavailable" with Try again instead of
      // looking like an empty recap (SESSION-MOMENTS-4, round 3).
      const apiError = typeof error === 'object' && error !== null ? error as { kind?: unknown; status?: unknown } : null
      if (apiError?.status === 404 || apiError?.kind === 'aborted') return null
      throw error
    }
  },

  async getTimeseriesStatus() {
    return apiClient(analyticsPath('/timeseries/status')).then((res) => res.data)
  },

  async createPulseBookmark() {
    throw new Error('Saved moments are a private beta feature — public analytics is read-only.')
  },

  async deletePulseBookmark() {
    throw new Error('Saved moments are a private beta feature — public analytics is read-only.')
  },

  /**
   * Soft-beta portal does not hold operator credentials. Prefetch-tracker is
   * operator-only (Access JWT / archive token) — do not POST with a beta key
   * and silently map 401/403 to "skipped".
   */
  async prefetchAnalyticsTracker(_streamId: string, _channel: string) {
    return { status: 'skipped' as const, reason: 'operator_only' as const }
  },

  async getChannel(login: string) {
    return apiClient(analyticsPath(`/channels/${encodeURIComponent(login)}`)).then((res) => res.data)
  },

  async getChannelStreamHistory(login: string, period?: string) {
    if (usesLocalAnalyticsRoutes()) {
      const suffix = period ? `?period=${encodeURIComponent(period)}` : ''
      return apiClient(analyticsPath(`/channels/${encodeURIComponent(login)}/streams/ranked${suffix}`)).then(
        (res) => res.data,
      )
    }
    // The hosted endpoint has no cursor: "all" is still a bounded recent sample.
    const limit = period === 'all' ? 100 : 50
    const { data } = await apiClient<{
      channel: string
      items: PortalStreamRecord[]
      updatedAt: number
    }>(portalPath(`/channels/${encodeURIComponent(login)}/streams?limit=${limit}`))
    return {
      channel: data.channel,
      items: (data.items ?? []).map((item) => ({
        streamId: item.streamId,
        id: item.streamId,
        ...portalStreamText(item),
        displayName: portalStreamText(item).displayName ?? item.login,
        peakViewers: item.peakViewers,
        viewerSamples: item.viewerSamples,
        chatMessages: item.chatMessages,
        vodId: item.vodId,
        ...portalLifecycleFields(item),
      })),
      updatedAt: measurementTimeMs(data.updatedAt) ?? 0,
    }
  },

  async watchAnalyticsChannel(login: string) {
    // Public navigation is read-only. Collection admission is an explicit,
    // authorized backend workflow and must never be triggered by viewing a page.
    void login
    return { ok: false, reason: 'explicit_authorization_required' as const }
  },

  async getSyncStatus(streamId: string): Promise<SyncStatus | null> {
    try {
      if (usesLocalAnalyticsRoutes()) {
        const { data } = await apiClient<SyncStatus & { phase?: string }>(
          analyticsPath(`/streams/${encodeURIComponent(streamId)}/sync/status`),
        )
        if (data.phase === 'idle' || measurementTimeMs(data.updatedAt) == null) return null
        return { ...data, streamId, updatedAt: measurementTimeIso(data.updatedAt)! }
      }
      const { data } = await apiClient<PortalSyncStatus>(
        portalPath(`/streams/${encodeURIComponent(streamId)}/sync/status`),
      )
      // Missing source time means the status cannot be placed on a trustworthy
      // timeline; do not manufacture a client-side "updated now" value.
      if (data.phase === 'idle' || measurementTimeMs(data.updatedAt) == null) return null
      return {
        streamId,
        phase: data.phase,
        message: data.message,
        updatedAt: measurementTimeIso(data.updatedAt)!,
        stale: data.stale,
      }
    } catch {
      return null
    }
  },

  async startHistoricalSync(streamId: string, login?: string, options?: StartHistoricalSyncOptions) {
    if (!usesLocalAnalyticsRoutes()) {
      throw new Error('Operator sync is not available on the public StreamPulse portal.')
    }
    const params = new URLSearchParams()
    if (login) params.set('channel', login)
    if (options?.viewersOnly) params.set('viewers_only', 'true')
    if (options?.forceChat) params.set('force_chat', 'true')
    if (options?.vodId) params.set('vod_id', options.vodId)
    const suffix = params.toString() ? `?${params.toString()}` : ''
    return apiClient(analyticsPath(`/streams/${encodeURIComponent(streamId)}/sync${suffix}`), {
      method: 'POST',
      gated: true,
    }).then((res) => res.data)
  },

  async getChannelUsual(login: string, excludeStreamId: string): Promise<ChannelUsual | null> {
    try {
      const { data } = await apiClient<unknown>(
        portalPath(`/channels/${encodeURIComponent(login)}/usual?exclude=${encodeURIComponent(excludeStreamId)}`),
      )
      return parseChannelUsual(data, login)
    } catch {
      return null
    }
  },

  async getStreamGameSegments(streamId: string): Promise<GameSegment[]> {
    try {
      const { data } = await apiClient<GameSegment[]>(gamesEndpoint(streamId))
      if (Array.isArray(data)) return data
    } catch {
      /* backend is source of truth; do not synthesize a misleading single-game span */
    }
    return []
  },

  async getReplayHeatmap(streamId: string, window = 60, channel?: string) {
    const params = new URLSearchParams({ window: String(window) })
    if (channel) params.set('channel', channel)
    try {
      return await apiClient(
        portalPath(`/streams/${encodeURIComponent(streamId)}/replay-heatmap?${params.toString()}`),
      ).then((res) => res.data)
    } catch {
      return null
    }
  },

  async getReplayHeatmapDetail(streamId: string, window = 60, channel?: string) {
    const params = new URLSearchParams({ window: String(window), detail: 'true' })
    if (channel) params.set('channel', channel)
    try {
      return await apiClient(
        portalPath(`/streams/${encodeURIComponent(streamId)}/replay-heatmap?${params.toString()}`),
      ).then((res) => res.data)
    } catch {
      return null
    }
  },

  // The tile under a VOD second (backend internal/analytics/vod_storyboard.go). A 404 names its reason
  // ({ reason: 'no_storyboard' | 'offset_out_of_range' }) and a 403 means the VOD is still recording;
  // both go back as data so AC/utils/vodFrames.ts can tell them apart. Anything else is null.
  async getVodStoryboardThumb(vodId: string, offsetSec: number) {
    if (!/^\d{6,20}$/.test(vodId) || !Number.isFinite(offsetSec) || offsetSec < 0) return null
    const params = new URLSearchParams({ offsetSec: String(Math.floor(offsetSec)) })
    try {
      const { data } = await apiClient(`/v1/analytics/vods/${encodeURIComponent(vodId)}/storyboard-thumb?${params.toString()}`)
      return data ?? null
    } catch (error) {
      const failure = error && typeof error === 'object' ? error as { status?: unknown; body?: unknown } : {}
      if (failure.status === 403) return { statusCode: 403 }
      const reason = failure.body && typeof failure.body === 'object' ? (failure.body as { reason?: unknown }).reason : undefined
      if (failure.status === 404 && typeof reason === 'string') return { reason }
      return null
    }
  },

  async getTwitchDayClips(login: string, startedAt: string, endedAt: string) {
    if (!login.trim() || !startedAt || !endedAt) return { items: [] }
    const params = new URLSearchParams({ startedAt, endedAt })
    try {
      const { data } = await apiClient<{ items?: Array<{ id: string; url: string; title: string; thumbnailUrl?: string; durationSeconds?: number; viewCount?: number; creatorName?: string }> }>(
        `/v1/channels/${encodeURIComponent(login)}/clips?${params.toString()}`,
      )
      return { items: data?.items ?? [] }
    } catch {
      return { items: [] }
    }
  },

  async getSetupWelcome(): Promise<SetupWelcome> {
    return {
      profile: 'portal',
      services: {},
      incomplete: false,
      showWelcome: false,
    }
  },
  async lookupTwitchChannel(login: string) {
    const answer = await lookupTwitchProfile(login)
    return answer.state === 'found' ? { state: 'found' as const, ...answer.profile } : { state: 'unknown' as const }
  },
}

let configured = false

/** Deduplicate overlapping reads; successful caching belongs to the query layer. */
const portalStreamSummaryInflight = new Map<string, Promise<PortalStreamSummary | null>>()

export async function fetchPortalStreamSummary(streamId: string): Promise<PortalStreamSummary | null> {
  if (!streamId.trim()) return null
  const normalizedId = streamId.trim()
  const key = JSON.stringify([getBackendUrl(), normalizedId])
  const existing = portalStreamSummaryInflight.get(key)
  if (existing) return existing
  const pending = (async () => {
    try {
      const { data } = await apiClient<PortalStreamSummary>(portalPath(`/streams/${encodeURIComponent(normalizedId)}/summary`))
      if (!data.topEmotes?.length) return data
      return {
        ...data,
        topEmotes: data.topEmotes.map((emote) => ({
          ...emote,
          imageUrl: absolutizeEmoteAssetUrl(emote.imageUrl),
        })),
      }
    } catch {
      return null
    }
  })()
  portalStreamSummaryInflight.set(key, pending)
  try {
    return await pending
  } finally {
    if (portalStreamSummaryInflight.get(key) === pending) portalStreamSummaryInflight.delete(key)
  }
}

export async function fetchPortalStreamRecap(streamId: string): Promise<PortalStreamRecapResponse | null> {
  if (!streamId.trim()) return null
  try {
    const { data } = await apiClient<PortalStreamRecapResponse>(portalPath(`/streams/${encodeURIComponent(streamId)}/recap`))
    return data
  } catch {
    return null
  }
}

export { formatStreamOffset } from './formatStreamOffset'

export function setupStreamcloneAnalyticsApi(): void {
  if (configured) return
  configureAnalyticsApi(portalAnalyticsApi)
  configureEmoteAssetBase(() => getBackendUrl())
  configured = true
}

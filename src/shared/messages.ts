import type { SupporterPaintStyle, SupporterTenure } from './supporterPaint.ts'
import type { SupporterAccountAction, SupporterAccountState, SupporterEntitlement, SupporterBillingState, SupporterRestoreState, SupporterDevicesState } from './supporterAccount.ts'

export type MessageType =
  | 'SUPPORTER_ACCOUNT'
  | 'TWITCH_SIGN_IN'
  | 'SUPPORTER_ENTITLEMENT'
  | 'SUPPORTER_COSMETICS'
  | 'SUPPORTER_APPEARANCE'
  | 'SUPPORTER_FINISH_INTENT'
  | 'SUPPORTER_CARD_SCRIPT'
  | 'SUPPORTER_CHAT_BADGE'
  | 'SUPPORTER_TWITCH_LINK'
  | 'CHAT_BADGES'
  | 'MOMENT_FRAMES_SCRIPT'
  | 'MOMENT_PICTURE'
  | 'CATCH_ME_UP_SCRIPT'
  | 'QUICK_SETTINGS_SCRIPT'
  | 'SUPPORTER_BILLING'
  | 'SUPPORTER_RESTORE'
  | 'SUPPORTER_DEVICES'
  | 'TRACK'
  | 'UNTRACK'
  | 'GET_PULSE'
  | 'GET_COVERAGE'
  | 'GET_ALWAYS_TRACKED'
  | 'GET_CLIP'
  | 'HEALTH'
  | 'HUB_SNAPSHOT'
  | 'MOMENT_MINUTE'
  | 'GET_UPDATE_CHECK_CAPABILITY'
  | 'CHECK_FOR_UPDATE'
  | 'OPEN_SETTINGS_HOST'
  | 'OPEN_COMMUNITY_LINK'
  | 'LIST_BOOKMARKS'
  | 'MY_MOMENTS'
  | 'MOMENT_CAPTURE'
  | 'SAVE_BOOKMARK'
  | 'DELETE_BOOKMARK'
  | 'REMOVE_BOOKMARK'
  | 'LIST_WATCHLIST'
  | 'ADD_WATCHLIST'
  | 'REMOVE_WATCHLIST'
  | 'SYNC_WATCHLIST'
  | 'SET_AUTO_UPDATE'
  | 'LIST_PAST_VODS'
  | 'FETCH_EMOTE_IMAGE'
  | 'HINT_VOD'
  | 'DISCOVER_LIVE_VOD'
  | 'GET_PULSE_VOD'
  | 'PULSE_UPDATE'
  | 'VOD_PULSE_UPDATE'
  | 'REPORT_EXTENSION_DIAGNOSTIC'
  | 'EMIT_EXTENSION_ANALYTICS'
  | 'PREPARE_ANALYTICS_CONSENT_GRANT'
  | 'SET_ANALYTICS_CONSENT'
  | 'ENROLL_DEVICE'
  | 'GET_DEVICE_AUTH_STATUS'
  | 'ROTATE_DEVICE'
  | 'REVOKE_DEVICE'

export interface TrackMessage {
  type: 'TRACK'
  login: string
}

export interface UntrackMessage {
  type: 'UNTRACK'
  login: string
}

export interface GetCoverageMessage {
  type: 'GET_COVERAGE'
  login: string
}

export interface GetAlwaysTrackedMessage {
  type: 'GET_ALWAYS_TRACKED'
  login: string
}

export interface GetPulseMessage {
  type: 'GET_PULSE'
  login: string
  /** When true, POST /watch and start polling. Default false — use TRACK for that. */
  watch?: boolean
  window?: 'recent' | 'full'
  /** Reject cached pulse when the viewer moved to a different live stream. */
  streamId?: string
  /** A Retry the viewer pressed: skip the cache and fetch once. */
  fresh?: boolean
}

export interface GetClipMessage {
  type: 'GET_CLIP'
  login: string
  startedAt?: string
  endedAt?: string
  streamId?: string
  vodId?: string
  isLive?: boolean
}

export interface ExtensionClip {
  videoId?: string
  vodOffsetSeconds?: number
  id: string
  title: string
  url: string
  thumbnailUrl?: string
  viewCount?: number
  durationSeconds?: number
  createdAt?: string
}

export interface ListWatchlistMessage {
  type: 'LIST_WATCHLIST'
}

export interface AddWatchlistMessage {
  type: 'ADD_WATCHLIST'
  login: string
}

export interface RemoveWatchlistMessage {
  type: 'REMOVE_WATCHLIST'
  login: string
}

export interface SyncWatchlistMessage {
  type: 'SYNC_WATCHLIST'
}

export interface SetAutoUpdateMessage {
  type: 'SET_AUTO_UPDATE'
  enabled: boolean
}

export interface ListPastVodsMessage {
  type: 'LIST_PAST_VODS'
  login: string
  liveStreamId?: string
  isLive?: boolean
  /** Sender-page identity only (a growing live VOD page); never a backend filter. */
  contextVodId?: string
}

export interface FetchEmoteImageMessage {
  type: 'FETCH_EMOTE_IMAGE'
  url: string
}

export type PastVodAnalyticsStatus =
  | 'current-live'
  | 'synced'
  | 'stats-only'
  | 'sync-interrupted'
  | 'unknown'

export interface PastVodRow {
  streamId: string
  videoId?: string
  title: string
  category?: string
  thumbnailUrl?: string
  startedAt?: string
  durationMinutes?: number
  avgViewers?: number
  peakViewers?: number
  analyticsStatus: PastVodAnalyticsStatus
}

export interface HealthMessage {
  type: 'HEALTH'
  force?: boolean
}

export interface GetUpdateCheckCapabilityMessage {
  type: 'GET_UPDATE_CHECK_CAPABILITY'
}

export interface CheckForUpdateMessage {
  type: 'CHECK_FOR_UPDATE'
}

export type SettingsHostSection = 'moments' | 'pulse' | 'supporter' | 'privacy' | 'updates' | 'help' | 'developer'
/**
 * A section, or a place inside one: `pulse-background` opens Pulse with
 * Background & motion expanded; `moments-history`, My Moments on History.
 */
export type SettingsHostTarget = SettingsHostSection | 'pulse-background' | 'moments-history'

/** Open the packaged extension-origin settings host from a Twitch surface. */
export interface OpenSettingsHostMessage {
  type: 'OPEN_SETTINGS_HOST'
  section?: SettingsHostTarget
}

/**
 * Open a fixed community page (the website's /discord or /feedback) from a
 * Twitch surface. The worker owns the URL, so the content script carries no page links.
 */
export interface OpenCommunityLinkMessage {
  type: 'OPEN_COMMUNITY_LINK'
  link: 'discord' | 'feedback'
}

export interface EnrollDeviceMessage {
  type: 'ENROLL_DEVICE'
  betaKey: string
}

export interface GetDeviceAuthStatusMessage {
  type: 'GET_DEVICE_AUTH_STATUS'
}

export interface RotateDeviceMessage {
  type: 'ROTATE_DEVICE'
}

export interface RevokeDeviceMessage {
  type: 'REVOKE_DEVICE'
}

export interface ReportExtensionDiagnosticMessage {
  type: 'REPORT_EXTENSION_DIAGNOSTIC'
  /** Client may omit trusted fields; service worker overwrites from build/sender. */
  schema_version?: number
  release?: string
  manifest_version?: number
  target?: 'development' | 'cws' | 'edge' | 'firefox'
  surface?: 'content' | 'background' | 'popup' | 'options'
  feature:
    | 'overlay'
    | 'coverage'
    | 'backfill'
    | 'watchlist'
    | 'options'
    | 'service_worker'
    | 'playback'
    | 'unknown'
  event: 'uncaught_error' | 'unhandled_rejection' | 'render_error' | 'api_error'
  error: 'type_error' | 'network_error' | 'timeout' | 'abort' | 'unknown'
  frames?: Array<{ bundle?: string; line?: number; column?: number }>
}

export interface EmitExtensionAnalyticsMessage {
  type: 'EMIT_EXTENSION_ANALYTICS'
  name: 'pulse_load_completed' | 'extension_error_shown'
}

export interface SetAnalyticsConsentMessage {
  type: 'SET_ANALYTICS_CONSENT'
  granted: boolean
  grantTicket?: string
}

export interface ListBookmarksMessage {
  type: 'LIST_BOOKMARKS'
  /** Sender-page identity only; never a backend bookmark filter. */
  contextVodId?: string
  login?: string
  streamId?: string
  vodId?: string
  limit?: number
  cursor?: string
}

export interface SaveBookmarkMessage {
  type: 'SAVE_BOOKMARK'
  bookmark: CreatePulseBookmarkInput
  /** The panel's Undo of a remove: the removed bookmark's id, whose note on this device comes back. */
  restoreOf?: string
  /**
   * The panel payload's VOD origin delta, sent only when `bookmark.vodId` is
   * that payload's VOD. Kept on this device beside the save, never posted.
   */
  vodOriginDeltaSeconds?: number
}

export interface DeleteBookmarkMessage {
  type: 'DELETE_BOOKMARK'
  id: string
}

/**
 * The Twitch panel's remove. Scoped like a save: the worker removes the
 * bookmark only when it is one of that channel's (and stream's or VOD's).
 */
export interface RemoveBookmarkMessage {
  type: 'REMOVE_BOOKMARK'
  id: string
  login: string
  streamId?: string
  vodId?: string
  /** Sender-page identity only, as on LIST_BOOKMARKS. */
  contextVodId?: string
}

export type BackgroundRequest =
  | import('./myMoments.ts').MyMomentsRequest
  | { type: 'SUPPORTER_ACCOUNT'; action: SupporterAccountAction }
  | import('./twitchSignIn.ts').TwitchSignInRequest
  /** `portal_confirm`: a click-started Twitch check, then the portal (Twitch sign-in builds only). */
  | { type: 'SUPPORTER_BILLING'; action: 'status' | 'check' | 'connect' | 'checkout' | 'resume' | 'portal' | 'portal_confirm' }
  | { type: 'SUPPORTER_RESTORE'; action: 'status' | 'start' | 'check' | 'cancel'; email?: string }
  | { type: 'SUPPORTER_DEVICES'; action: 'list'; cursor?: string }
  | { type: 'SUPPORTER_DEVICES'; action: 'revoke'; deviceId: string }
  | { type: 'SUPPORTER_ENTITLEMENT' }
  | { type: 'SUPPORTER_COSMETICS'; enabled: boolean; finish: 'glass' | 'etched' | 'halo' }
  | { type: 'SUPPORTER_APPEARANCE' }
  /** Omit `finish` to read; null clears the pre-purchase choice. `look` rides with a finish only. */
  | { type: 'SUPPORTER_FINISH_INTENT'; finish?: 'glass' | 'etched' | 'halo' | null; look?: import('./supporterLook.ts').SupporterLookExtras }
  /** Injects the quick-settings Supporter card's stage script into the sender's own Twitch tab. */
  | { type: 'SUPPORTER_CARD_SCRIPT' }
  /** Explicit opt-in/out controls are restricted to extension pages. */
  | { type: 'SUPPORTER_CHAT_BADGE'; action: 'status' | 'on' | 'off' }
  | { type: 'SUPPORTER_CHAT_BADGE'; action: 'style'; wave: SupporterPaintStyle['wave'] }
  /** Link Twitch to this membership's account, or unlink it. Extension pages only. */
  | { type: 'SUPPORTER_TWITCH_LINK'; action: 'link' | 'unlink' }
  /** A chat tab asks only for the public list and its own cached version. */
  | { type: 'CHAT_BADGES'; have?: string }
  | { type: 'MOMENT_FRAMES_SCRIPT' }
  /** The frames script asks which pictures the worker wants from its tab, or sends one. */
  | import('./momentPictureMessages.ts').MomentPictureRequest
  /** Injects the stream recap's Catch me up script into the sender's own Twitch tab. */
  | { type: 'CATCH_ME_UP_SCRIPT' }
  /** Injects the panel's Quick settings script into the sender's own Twitch tab. */
  | { type: 'QUICK_SETTINGS_SCRIPT' }
  | TrackMessage
  | UntrackMessage
  | GetPulseMessage
  | GetCoverageMessage
  | GetAlwaysTrackedMessage
  | GetClipMessage
  | HealthMessage
  | { type: 'HUB_SNAPSHOT' }
  /** A saved moment's minute for My Moments' Preview, from the public minutes API. */
  | { type: 'MOMENT_MINUTE'; streamId: string; offsetSeconds: number }
  | GetUpdateCheckCapabilityMessage
  | CheckForUpdateMessage
  | OpenSettingsHostMessage
  | OpenCommunityLinkMessage
  | EnrollDeviceMessage
  | GetDeviceAuthStatusMessage
  | RotateDeviceMessage
  | RevokeDeviceMessage
  | ReportExtensionDiagnosticMessage
  | EmitExtensionAnalyticsMessage
  | { type: 'PREPARE_ANALYTICS_CONSENT_GRANT' }
  | SetAnalyticsConsentMessage
  | ListBookmarksMessage
  | SaveBookmarkMessage
  | DeleteBookmarkMessage
  | RemoveBookmarkMessage
  | ListWatchlistMessage
  | AddWatchlistMessage
  | RemoveWatchlistMessage
  | SyncWatchlistMessage
  | SetAutoUpdateMessage
  | ListPastVodsMessage
  | FetchEmoteImageMessage
  | HintVodMessage
  | DiscoverLiveVodMessage
  | GetPulseVodMessage
  | GetPulseDebugLogMessage
  | AppendPulseDebugMessage
  | ClearPulseDebugLogMessage
  | LoadMissedMomentsMessage
  | GetPulseBackfillStatusMessage

export interface ExtensionEmote {
  id?: string
  providerEmoteId?: string
  name: string
  imageUrl?: string
  count: number
  provider?: string
  zeroWidth?: boolean
  animated?: boolean
}

export type EmoteSyncState = 'ready' | 'syncing' | 'stale' | 'unavailable' | 'aggregate_only'

export interface EmoteSyncSnapshot {
  state: EmoteSyncState
  provider?: string
  lastSyncedAt?: string
  eventApiActive?: boolean
  source?: string
  message?: string
}

export interface ExtensionRollup {
  offsetSeconds: number
  /** Explicit backend bucket finalization; absent for legacy payloads. */
  finalized?: boolean
  chatCount: number
  sevenTvEmoteCount: number
  totalEmoteCount?: number
  viewerCount?: number
  /** Number of Helix observations contributing to this minute. A positive
   * value is authoritative even when viewerCount is omitted for a sampled 0. */
  viewerSamples?: number
  keywordCount?: number
  topEmotes?: ExtensionEmote[]
  missing?: boolean
}

export interface ExtensionPeak {
  offsetSeconds: number
  score: number
  compositeScore?: number
  reactionScore?: number
  viewerMomentumScore?: number
  reasons: string[]
  reasonLabel?: string
  dominantSignal: string
  chatCount?: number
  emoteCount?: number
  topEmotes?: ExtensionEmote[]
  reactionOnsetOffsetSeconds?: number
  reactionApexOffsetSeconds?: number
  seekOffsetSeconds?: number
  precisionSeconds?: number
  refinementStatus?: string
  refinementConfidence?: number
  reactionScoringVersion?: string
  /** Backend scoring v2: "opening" / "closing" for hello / goodbye spam, ranked last. */
  streamEdge?: string
}

export interface ExtensionLanes {
  composite: number[]
  chat: number[]
  seventv: number[]
  viewers?: number[]
  keywords?: number[]
}

export interface ExtensionHealthResponse {
  ok: boolean
  version: string
  time: number
  hostedMode?: boolean
  helixEnabled?: boolean
  identityComplete?: boolean
  viewerSampling?: {
    enabled: boolean
    owner?: string
    intervalSeconds?: number
    lastAttemptAt?: number
    lastSampleAt?: number
    lastSampleAgeSeconds?: number
    streamsWritten: number
    lastResult?: string
    consecutiveFailures: number
  }
  capabilities?: {
    deviceAuth?: boolean
    protectedTracking?: boolean
  }
}

export interface ExtensionMeResponse {
  principalId: string
  principalKind: string
  deviceId?: string
  watchlistCount: number
  caps: {
    maxActiveChannels: number
    maxChannelsPerPrincipal: number
    maxDevicesPerPrincipal: number
    deviceEnrollmentRatePerHour: number
    watchRatePerMin: number
    backfillRatePerHour: number
  }
}

export type DeviceAuthState = 'connected' | 'not_connected' | 'unauthorized' | 'cap' | 'retry' | 'failure'

export interface DeviceAuthStatus {
  connected: boolean
  state?: DeviceAuthState
  principalId?: string
  deviceId?: string
  expiresAt?: string
  watchlistCount?: number
  error?: string
}

export type ProtectSyncState = 'pending' | 'protected' | 'unauthorized' | 'cap' | 'retry' | 'failure'
export type ProtectSyncOperation = 'add' | 'remove'

export interface ProtectChannelSyncStatus {
  state: ProtectSyncState
  operation?: ProtectSyncOperation
  status?: number
  message?: string
  updatedAt?: number
}

export interface WatchlistSyncStatus {
  overall: ProtectSyncState | 'idle'
  channels: Record<string, ProtectChannelSyncStatus>
  /** Last server-confirmed protected logins; absence is never treated as a delete. */
  serverConfirmed: string[]
  /** Explicit local removals waiting for a successful server DELETE. */
  tombstones: string[]
  /** Pre-upgrade saved logins preserved locally until explicitly chosen in the extension. */
  legacyUnconfirmed?: string[]
}

export interface PulseBookmark {
  id: string
  login: string
  streamId?: string
  vodId?: string
  offsetSeconds: number
  label: string
  notes: string
  score?: number
  source: 'web' | 'extension'
  createdAt: string
  updatedAt: string
}

/** A bounded private page. Callers must preserve nextCursor; this is not the full Library. */
export interface PulseBookmarkPage {
  items: PulseBookmark[]
  nextCursor?: string
}

export interface CreatePulseBookmarkInput {
  login?: string
  streamId?: string
  vodId?: string
  offsetSeconds: number
  label?: string
  notes?: string
  score?: number
  source: 'extension'
}

export interface PulseRecapEmote {
  code: string
  count: number
  provider?: string
  id?: string
  providerEmoteId?: string
  imageUrl?: string
}

export interface ExtensionGameSegment {
  gameName: string
  categoryId?: string
  boxArtUrl?: string
  offsetSeconds: number
  durationSeconds: number
}

export interface PulseRecapMoment {
  offsetSeconds: number
  score: number
  compositeScore?: number
  reactionScore?: number
  viewerMomentumScore?: number
  reasons: string[]
  chatCount?: number
  emoteCount?: number
  viewerCount?: number
  topEmotes?: PulseRecapEmote[]
  reactionOnsetOffsetSeconds?: number
  reactionApexOffsetSeconds?: number
  seekOffsetSeconds?: number
  precisionSeconds?: number
  refinementStatus?: string
  refinementConfidence?: number
  reactionScoringVersion?: string
  /** Backend scoring v2: "opening" / "closing" for hello / goodbye spam, ranked last. */
  streamEdge?: string
}

export interface PulseStreamRecap {
  streamId: string
  login: string
  vodId?: string
  durationSeconds: number
  totalMessages: number
  peakChatPerMin: number
  topMoments: PulseRecapMoment[]
  topEmotes: PulseRecapEmote[]
  biggestChatSpike?: {
    offsetSeconds: number
    chatPerMin: number
  }
  funniestEmoteBurst?: {
    offsetSeconds: number
    code?: string
    count: number
  }
  clipCandidates: PulseRecapMoment[]
  /** Backend emote catalog enrichment state for recap rows. */
  emoteEnrichmentStatus?: 'complete' | 'partial' | 'missing' | string
}

export interface GetPulseDebugLogMessage {
  type: 'GET_PULSE_DEBUG_LOG'
}

export interface AppendPulseDebugMessage {
  type: 'APPEND_PULSE_DEBUG'
  entry: import('./pulseDebug.ts').PulseDebugEntry
}

export interface ClearPulseDebugLogMessage {
  type: 'CLEAR_PULSE_DEBUG_LOG'
}

export interface HintVodMessage {
  type: 'HINT_VOD'
  login: string
  streamId: string
  vodId: string
}

export interface GetPulseVodMessage {
  type: 'GET_PULSE_VOD'
  vodId: string
  /** Optional exact provider stream assertion for recurring growing-VOD polls. */
  streamId?: string
  window?: 'recent' | 'full'
  /** The VOD's channel when the page already knows it; used to tell the live archive apart. */
  login?: string
}

export interface DiscoverLiveVodMessage {
  type: 'DISCOVER_LIVE_VOD'
  login: string
  /** Exact Twitch stream/broadcast id — required to accept archive list / DOM hints. */
  streamId?: string
}

export interface LoadMissedMomentsMessage {
  type: 'LOAD_MISSED_MOMENTS'
  login: string
  streamId: string
  vodId?: string
  fromOffsetSeconds?: number
  toOffsetSeconds?: number
}

export interface GetPulseBackfillStatusMessage {
  type: 'GET_PULSE_BACKFILL_STATUS'
  jobId: string
  login: string
}

export type PulseCoverageState =
  | 'full_stream_tracked'
  | 'partial_tracking'
  | 'missing_ranges_detected'
  | 'waiting_for_vod'
  | 'vod_unavailable'
  | 'backfill_running'
  | 'backfill_failed'

export interface PulseCoverageRange {
  fromOffsetSeconds: number
  toOffsetSeconds: number
}

export interface PulseCoverage {
  state: PulseCoverageState
  coverageStartOffsetSeconds: number
  coverageEndOffsetSeconds: number
  hasFullStreamCoverage: boolean
  /** True when IRC rollups begin within backend stream-start tolerance. */
  trackedFromStart?: boolean
  hasGaps: boolean
  missingRanges?: PulseCoverageRange[]
  canBackfill: boolean
  backfillReason?: string
  /** Backend VOD availability hint for backfill gating. */
  vodStatus?: string
  /** Whether the user may trigger a manual VOD retry from the extension. */
  manualRetryAllowed?: boolean
  /** Primary chat rollup source (irc, vod, etc.). */
  chatSource?: string
  chatSourceDetail?: string
  /** Stable copy id for UI — prefer with message over client derivation. */
  copyKey?: string
  message: string
}

export interface PulseBackfillJob {
  jobId: string
  streamId: string
  login: string
  status: string
  message: string
  progress?: {
    segmentsDone?: number
    segmentsTotal?: number
    percent?: number
  }
  range: PulseCoverageRange
  error?: string
  createdAt?: string
  updatedAt?: string
}

export interface PulsePayload {
  login: string
  isLive: boolean
  tracking: boolean
  mode?: string
  provisional?: boolean
  resolutionState?: string
  retryable?: boolean
  streamId?: string
  vodId?: string | null
  /** Seconds between the tracked stream origin and the VOD origin. */
  vodOriginDeltaSeconds?: number
  startedAt?: string
  endedAt?: string
  /** Legacy alias when backend sends latest stream end without endedAt. */
  latestEndedAt?: string
  title?: string
  category?: string
  peakViewers?: number
  peakEmotePerMin?: number
  durationSeconds?: number
  currentOffsetSeconds: number
  coverageStartOffsetSeconds?: number
  viewerStartOffsetSeconds?: number
  coverage?: PulseCoverage
  topEmotes?: ExtensionEmote[]
  rollups: ExtensionRollup[]
  fullRollups?: ExtensionRollup[]
  lanes: ExtensionLanes
  peaks?: ExtensionPeak[]
  recap: PulseStreamRecap | null
  games?: ExtensionGameSegment[]
  emoteSync?: EmoteSyncSnapshot
  helixEnabled?: boolean
  /** Hosted extension gate — false when login is outside the Pulse roster / cap tier. */
  rosterEligible?: boolean
  /** @deprecated Read rosterEligible; kept for one release of dual-emit from hosted BFF. */
  top500Eligible?: boolean
}

export interface ExtensionHostedCapStatus {
  activeLimit: number
  activeCount: number | null
  activeAvailable: boolean
  backfillLimit?: number | null
  backfillActive?: number | null
}

export interface ExtensionCoverageTierResponse {
  login: string
  channelId?: string | null
  displayName?: string | null
  coverageTier: string
  hostedCap: ExtensionHostedCapStatus
  liveMetadata?: {
    available?: boolean
    source?: string
    isLive?: boolean | null
    streamId?: string | null
    title?: string | null
    category?: string | null
    startedAt?: string | null
    viewerCount?: number | null
    language?: string | null
    tags?: string[]
    snapshotTime?: string | null
    freshnessSeconds?: number | null
  }
  reasonCodes?: string[]
}

export interface PulseUpdateMessage {
  type: 'PULSE_UPDATE'
  login: string
  payload: PulsePayload | null
  /** Broadcast metadata used for stream-scoped content acceptance. */
  streamId?: string
  error?: string
  coverageTier?: ExtensionCoverageTierResponse | null
  /** Non-fatal: stale revalidation failed; keep showing cached chart. */
  softStaleRefresh?: boolean
}

export interface VodPulseUpdateMessage {
  type: 'VOD_PULSE_UPDATE'
  vodId: string
  vodPulse: import('../types/vodPulseTypes.ts').ExtensionVodPulseResponse | null
  error?: string
}

export type BackgroundResponse =
  | PulseUpdateMessage
  | VodPulseUpdateMessage
    | { type: 'CLIP'; clip: ExtensionClip | null; clips?: ExtensionClip[]; error?: string }
  | {
      type: 'HEALTH'
      ok: boolean
      version?: string
      hostedMode?: boolean
      helixEnabled?: boolean
      identityComplete?: boolean
      viewerSampling?: ExtensionHealthResponse['viewerSampling']
      checkedAt?: number
      cached?: boolean
      error?: string
    }
  | {
      type: 'UPDATE_CHECK_CAPABILITY'
      supported: boolean
      managedBy: 'browser' | 'development'
    }
  | {
      type: 'UPDATE_CHECK'
      status: 'current' | 'update_available' | 'throttled' | 'unsupported' | 'error'
      version?: string
      error?: string
    }
  | { type: 'OPEN_SETTINGS_HOST'; ok: boolean; error?: 'settings_host_open_failed' }
  | { type: 'OPEN_COMMUNITY_LINK'; ok: boolean }
  | { type: 'HUB_SNAPSHOT'; snapshot: import('./hubSnapshot.ts').HubSnapshot | null; error?: string }
  | { type: 'MOMENT_MINUTE'; context: import('../ui/library/MomentPreview.tsx').MomentContext | null; error?: string }
  | { type: 'MY_MOMENTS_RECENT'; recent: import('./myMoments.ts').MyMomentsRecent }
  | import('./myMoments.ts').MyMomentsFirstSignIn
  | { type: 'SUPPORTER_ACCOUNT'; account: SupporterAccountState }
  | import('./twitchSignIn.ts').TwitchSignInResponse
  | { type: 'SUPPORTER_BILLING'; billing: SupporterBillingState }
  | { type: 'SUPPORTER_RESTORE'; restore: SupporterRestoreState }
  | { type: 'SUPPORTER_DEVICES'; devices: SupporterDevicesState }
  | { type: 'SUPPORTER_ENTITLEMENT'; entitlement: SupporterEntitlement }
  | { type: 'SUPPORTER_COSMETICS'; ok: boolean }
  /**
   * `perks`: Supporter perks such as emote rain are on, with or without an equipped finish.
   * `unverified`: the account read failed or is waiting on renewal; keep the last verified state until it expires.
   */
  | { type: 'SUPPORTER_APPEARANCE'; finish: 'glass' | 'etched' | 'halo' | null; validForMs: number; tenure?: SupporterTenure; paint?: SupporterPaintStyle; perks?: true; unverified?: true }
  | { type: 'SUPPORTER_FINISH_INTENT'; finish: 'glass' | 'etched' | 'halo' | null; setAt?: number; look?: import('./supporterLook.ts').SupporterLookExtras }
  | { type: 'SUPPORTER_CARD_SCRIPT'; ok: boolean }
  | import('./chatBadges.ts').ChatBadgesReply
  | { type: 'SUPPORTER_CHAT_BADGE'; ok: boolean; listReceived: boolean; keysPinned?: boolean; own?: 'on' | 'off'; login?: string; error?: import('./chatBadges.ts').ChatBadgeActionError }
  | { type: 'SUPPORTER_TWITCH_LINK'; ok: boolean; login?: string; error?: import('./chatBadges.ts').TwitchLinkError }
  | { type: 'MOMENT_FRAMES_SCRIPT'; ok: boolean }
  | { type: 'MOMENT_PICTURE'; wants?: import('./momentFramesContract.ts').MomentPictureWant[]; ok?: boolean; vod?: import('./vodPictures.ts').VodPictures | null; frame?: import('../background/vodFrameInject.ts').VodFrame | { error: string } | null }
  | { type: 'CATCH_ME_UP_SCRIPT'; ok: boolean }
  | { type: 'QUICK_SETTINGS_SCRIPT'; ok: boolean }
  | { type: 'DEVICE_AUTH'; status: DeviceAuthStatus }
  | { type: 'PULSE_DEBUG_LOG'; entries: import('./pulseDebug.ts').PulseDebugEntry[] }
  /** `device`: saved without an account; these rows never leave this browser. */
  | ({ type: 'BOOKMARKS'; device?: true; error?: string } & PulseBookmarkPage)
  | { type: 'BOOKMARK'; item: PulseBookmark; device?: true; reviewRequest?: true; error?: string }
  | { type: 'DELETE_BOOKMARK'; ok: boolean; error?: string }
  | { type: 'REMOVE_BOOKMARK'; ok: boolean; device?: true; error?: string }
  | { type: 'WATCHLIST'; channels: string[]; sync?: WatchlistSyncStatus; error?: string }
  | { type: 'SYNC_WATCHLIST'; channels: string[]; sync?: WatchlistSyncStatus; error?: string }
  | { type: 'PAST_VODS'; items: PastVodRow[]; error?: string }
  | { type: 'EMOTE_IMAGE'; mimeType?: string; buffer?: ArrayBuffer; error?: string }
  | { type: 'PULSE_BACKFILL'; job: PulseBackfillJob | null; error?: string }
  | { type: 'PULSE_BACKFILL_STATUS'; job: PulseBackfillJob | null; error?: string }
  | { type: 'ALWAYS_TRACKED'; channels: string[]; error?: string }
  | { type: 'DISCOVER_LIVE_VOD'; result: import('./twitchVodGql.ts').GqlVodDiscoveryResult; error?: string }
  | { ok: boolean; error?: string }

import { normalizeLogin } from './login.ts'
import { SUPPORTER_PAINT_KEY, normalizeSupporterPaintStyle, type SupporterPaintStyle } from './supporterPaint.ts'
import { SUPPORTER_LOOKS_KEY, lookExtras, lookStorage, normalizeSupporterLooks, type SupporterLook, type SupporterLookExtras } from './supporterLook.ts'
import type {
  ProtectChannelSyncStatus,
  ProtectSyncOperation,
  ProtectSyncState,
} from './messages.ts'

const BACKEND_URL_KEY = 'backendUrl'
const LOCAL_BACKEND_OPT_IN_KEY = 'localBackendOptIn'
export const POLL_INTERVAL_MS_KEY = 'pollIntervalMs'
const OVERLAY_MODE_KEY = 'overlayMode'
const OVERLAY_PLACEMENT_KEY = 'overlayPlacement'
const SIDEBAR_TAB_KEY = 'sidebarTab'
/** Set when the reader dismisses the panel's one-time line about what Pulse is. */
export const FIRST_RUN_LINE_DISMISSED_KEY = 'firstRunLineDismissed'
const CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY = 'chatClosedPulseDockEnabled'
/** @deprecated Migrated to CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY */
const LEGACY_SIDEBAR_PULSE_TAB_ENABLED_KEY = 'sidebarPulseTabEnabled'
const AUTO_TRACK_POLICY_KEY = 'autoTrackPolicy'
export const AUTO_UPDATE_ENABLED_KEY = 'autoUpdateEnabled'
const THEME_PREFERENCE_KEY = 'themePreference'
const DENSITY_PREFERENCE_KEY = 'densityPreference'
const VOD_JUMP_CHART_PIN_KEY = 'vodJumpChartPinEnabled'
const RECAP_SPIKE_MARKERS_KEY = 'recapSpikeMarkers'
/** Read by content/moment-frames.js too, which drops its frames when this turns off. */
export const MOMENT_PICTURES_KEY = 'momentPicturesEnabled'
export { THEME_PREFERENCE_KEY, CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY, DENSITY_PREFERENCE_KEY, VOD_JUMP_CHART_PIN_KEY }
const DEFAULT_CHART_WINDOW_KEY = 'defaultChartWindow'
/** Historical v1 flag (legacy sticky → Full). */
const DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V1_KEY = 'defaultChartWindowMigratedToFullV1'
/** Historical v2 flag: every pre-v2 chart preference → 60m. */
const DEFAULT_CHART_WINDOW_MIGRATED_TO_RECENT_V2_KEY = 'defaultChartWindowMigratedToRecentV2'
/** One-time v3 flag: restore Full stream as the product default. */
const DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V3_KEY = 'defaultChartWindowMigratedToFullV3'
const KEEP_LOCAL_CACHE_KEY = 'keepLocalCache'
export const PROTECT_SYNC_STATE_KEY = 'protectSyncState'

export const DEVICE_CREDENTIAL_REVISION_KEY = 'pulseDeviceCredentialRevision'
export const DEFAULT_BACKEND_URL = 'https://api.streampulse.stream'
export const DEFAULT_POLL_INTERVAL_MS = 30_000
export const DEFAULT_AUTO_UPDATE_ENABLED = true
export const POLL_INTERVAL_OPTIONS_MS = [15_000, 30_000, 60_000] as const

export type OverlayMode = 'collapsed' | 'mini' | 'expanded'
export type OverlayPlacement = 'bottom' | 'right' | 'sidebar' | 'hidden'
export type SidebarTab = 'chat' | 'pulse'
export type AutoTrackPolicy = 'off' | 'followed' | 'ask'
export type ThemePreference = 'aurora' | 'volt' | 'azure' | 'emerald'
export type DensityPreference = 'comfortable' | 'compact'
export type DefaultChartWindow = '15m' | '30m' | '60m' | '2h' | '4h' | 'full'
export interface OverlayDisplayPreferences {
  placement: OverlayPlacement
  mode: OverlayMode
}

export const DEFAULT_OVERLAY_MODE: OverlayMode = 'expanded'
export const DEFAULT_OVERLAY_PLACEMENT: OverlayPlacement = 'sidebar'
export const DEFAULT_CHAT_CLOSED_PULSE_DOCK_ENABLED = false
export const DEFAULT_SIDEBAR_TAB: SidebarTab = 'pulse'
export const DEFAULT_AUTO_TRACK_POLICY: AutoTrackPolicy = 'off'
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'aurora'
export const DEFAULT_DENSITY_PREFERENCE: DensityPreference = 'comfortable'
export const DEFAULT_VOD_JUMP_CHART_PIN_ENABLED = true
export const DEFAULT_MOMENT_PICTURES_ENABLED = true
export const DEFAULT_DEFAULT_CHART_WINDOW: DefaultChartWindow = 'full'
export const DEFAULT_KEEP_LOCAL_CACHE = true

// Development-only hosts and ports. Store builds compile them to empty strings
// (every use below returns first in a store build), so none ships in a store
// bundle; the package gate fails a store build that still spells one.
const DEV_BUILD = !(typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__)
const LOCALHOST = DEV_BUILD ? 'localhost' : ''
const LOOPBACK_IPV4 = DEV_BUILD ? '127.0.0.1' : ''
const LOCAL_BACKEND_PORT = DEV_BUILD ? '8081' : ''
const LEGACY_BACKEND_PORT = DEV_BUILD ? '8090' : ''
const LOCAL_WORKER_HOST = DEV_BUILD ? 'laptopworker' : ''

/** True when the URL targets the local StreamPulse backend compose (not hosted IRC/API). */
export function isLocalStackBackendUrl(url: string): boolean {
  if (typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__) {
    return false
  }
  const normalized = url.trim().replace(/\/+$/, '').toLowerCase()
  if (!normalized) return false
  return (
    normalized.includes(`${LOCALHOST}:${LOCAL_BACKEND_PORT}`)
    || normalized.includes(`${LOOPBACK_IPV4}:${LOCAL_BACKEND_PORT}`)
    || normalized.includes(`${LOCAL_WORKER_HOST}:${LOCAL_BACKEND_PORT}`)
    || (normalized.includes(LOCAL_WORKER_HOST) && !normalized.includes(`:${LEGACY_BACKEND_PORT}`))
  )
}

/** Legacy Streamclone Caddy :8090 — watch-only after boundary split; auto-reset to hosted. */
export function isLegacyStreamcloneBackendUrl(url: string): boolean {
  if (typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__) {
    return false
  }
  const normalized = url.trim().replace(/\/+$/, '').toLowerCase()
  return normalized.includes(`${LOCALHOST}:${LEGACY_BACKEND_PORT}`)
    || normalized.includes(`${LOOPBACK_IPV4}:${LEGACY_BACKEND_PORT}`)
}

/** True when the extension should use hosted Pulse Live gating (no extension-initiated IRC watch). */
export function isHostedBackendUrl(url: string): boolean {
  if (typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__) {
    return true
  }
  const normalized = url.trim().replace(/\/+$/, '').toLowerCase()
  if (!normalized) return true
  return !isLocalStackBackendUrl(normalized)
}

export function clampPollIntervalMs(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_POLL_INTERVAL_MS
  const clamped = Math.min(300_000, Math.max(10_000, ms))
  const step = 5_000
  return Math.round(clamped / step) * step
}

/** False after extension reload/disable while a Twitch page still holds an old content script. */
export function isExtensionContextAlive(): boolean {
  try {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id)
  } catch {
    return false
  }
}

function isBenignStorageError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '')
  return /Access to storage is not allowed|Extension context invalidated|storage is not allowed from this context/i.test(
    message,
  )
}

async function syncStorageGet(
  keys?: string | string[] | Record<string, unknown> | null,
): Promise<Record<string, unknown>> {
  if (!isExtensionContextAlive()) return {}
  try {
    return (await chrome.storage.sync.get(keys ?? null)) as Record<string, unknown>
  } catch (err) {
    if (isBenignStorageError(err)) return {}
    throw err
  }
}

async function syncStorageSet(items: Record<string, unknown>): Promise<void> {
  if (!isExtensionContextAlive()) return
  try {
    await chrome.storage.sync.set(items)
  } catch (err) {
    if (isBenignStorageError(err)) return
    throw err
  }
}

async function sessionStorageGet(
  keys?: string | string[] | Record<string, unknown> | null,
): Promise<Record<string, unknown>> {
  if (!isExtensionContextAlive()) return {}
  try {
    return (await chrome.storage.session.get(keys ?? null)) as Record<string, unknown>
  } catch (err) {
    if (isBenignStorageError(err)) return {}
    throw err
  }
}

const SESSION_CACHE_MAX_KEYS = 24
const SESSION_CACHE_TARGET_BYTES = 6 * 1024 * 1024
let sessionCacheWriteQueue: Promise<void> = Promise.resolve()

function isSessionCacheKey(key: string): boolean {
  return key.startsWith('pulse:') || key.startsWith('coverage:')
}

function isStorageQuotaError(err: unknown): boolean {
  return /quota.*(?:bytes|exceed)|(?:bytes|exceed).*quota/i.test(err instanceof Error ? err.message : String(err))
}

async function sessionStorageSet(items: Record<string, unknown>): Promise<void> {
  // Only derived analytics use this writer. Serialize eviction with concurrent
  // polls, and never clear credentials, navigation bridges, or saved moments.
  const write = sessionCacheWriteQueue.then(async () => {
    if (!isExtensionContextAlive()) return
    try {
      const stored = await sessionStorageGet(null)
      const now = Date.now()
      const timestamp = (key: string): number => {
        const value = stored[key] as { fetchedAt?: number } | null
        return Number.isFinite(value?.fetchedAt) ? value!.fetchedAt! : 0
      }
      const existing = Object.keys(stored).filter(isSessionCacheKey)
      const expired = existing.filter(key => now - timestamp(key) > (
        key.startsWith('pulse:') ? PULSE_CACHE_TTL_MS : COVERAGE_CACHE_TTL_MS
      ) || timestamp(key) > now)
      const survivors = existing.filter(key => !expired.includes(key) && !(key in items))
        .sort((a, b) => timestamp(a) - timestamp(b))
      const overflow = Math.max(0, survivors.length + Object.keys(items).length - SESSION_CACHE_MAX_KEYS)
      const remove = [...expired, ...survivors.splice(0, overflow)]
      if (remove.length) await sessionStorageRemove(remove)
      try {
        await chrome.storage.session.set(items)
      } catch (err) {
        if (!isStorageQuotaError(err)) throw err
        // Chrome accounts for allocated memory, not JSON size. Reclaim only
        // disposable cache and retry once; an oversized response stays uncached.
        const keys = Object.keys(await sessionStorageGet(null)).filter(isSessionCacheKey)
        if (keys.length) await sessionStorageRemove(keys)
        try { await chrome.storage.session.set(items) } catch (retryError) {
          if (!isStorageQuotaError(retryError)) throw retryError
          return
        }
      }
      if (chrome.storage.session.getBytesInUse) {
        const oldestFirst = [...survivors, ...Object.keys(items)]
        while (oldestFirst.length && await chrome.storage.session.getBytesInUse(null) > SESSION_CACHE_TARGET_BYTES) {
          await sessionStorageRemove(oldestFirst.splice(0, Math.max(1, Math.ceil(oldestFirst.length / 2))))
        }
      }
    } catch (err) {
      if (!isBenignStorageError(err)) throw err
    }
  })
  sessionCacheWriteQueue = write.catch(() => undefined)
  await write
}

async function sessionStorageRemove(keys: string | string[]): Promise<void> {
  if (!isExtensionContextAlive()) return
  try {
    await chrome.storage.session.remove(keys)
  } catch (err) {
    if (isBenignStorageError(err)) return
    throw err
  }
}

async function localStorageGet(
  keys?: string | string[] | Record<string, unknown> | null,
): Promise<Record<string, unknown>> {
  if (!isExtensionContextAlive()) return {}
  try {
    return (await chrome.storage.local.get(keys ?? null)) as Record<string, unknown>
  } catch (err) {
    if (isBenignStorageError(err)) return {}
    throw err
  }
}

async function localStorageSet(items: Record<string, unknown>): Promise<void> {
  if (!isExtensionContextAlive()) return
  try {
    await chrome.storage.local.set(items)
  } catch (err) {
    if (isBenignStorageError(err)) return
    throw err
  }
}

async function localStorageRemove(keys: string | string[]): Promise<void> {
  if (!isExtensionContextAlive()) return
  try {
    await chrome.storage.local.remove(keys)
  } catch (err) {
    if (isBenignStorageError(err)) return
    throw err
  }
}

async function syncStorageRemove(keys: string | string[]): Promise<void> {
  if (!isExtensionContextAlive()) return
  try {
    await chrome.storage.sync.remove(keys)
  } catch (err) {
    if (isBenignStorageError(err)) return
    throw err
  }
}

/** Local BFF hosts requested only when the user opts into localhost development. */
export const LOCAL_BACKEND_OPTIONAL_HOSTS =
  typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__
    ? ([] as const)
    : ([
        `http://${LOCALHOST}:${LOCAL_BACKEND_PORT}/*`,
        `http://${LOOPBACK_IPV4}:${LOCAL_BACKEND_PORT}/*`,
      ] as const)

/**
 * Ensure optional host access for the local StreamPulse BFF when the user opts in.
 * Production CWS builds keep localhost out of required host_permissions.
 */
export async function ensureLocalBackendHostPermission(url: string): Promise<boolean> {
  if (typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__) {
    return true
  }
  if (!isLocalStackBackendUrl(url)) return true
  if (!isExtensionContextAlive()) return false
  if (typeof chrome.permissions?.request !== 'function') return true
  try {
    const origins = [...LOCAL_BACKEND_OPTIONAL_HOSTS]
    const already = await chrome.permissions.contains({ origins })
    if (already) return true
    return await chrome.permissions.request({ origins })
  } catch {
    return false
  }
}

export async function getBackendUrl(): Promise<string> {
  if (typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__) {
    return DEFAULT_BACKEND_URL
  }
  const stored = await syncStorageGet([BACKEND_URL_KEY, LOCAL_BACKEND_OPT_IN_KEY])
  const raw = String(stored[BACKEND_URL_KEY] ?? DEFAULT_BACKEND_URL).trim()
  const url = raw.replace(/\/+$/, '')

  if (isLegacyStreamcloneBackendUrl(url)) {
    await syncStorageSet({
      [BACKEND_URL_KEY]: DEFAULT_BACKEND_URL,
      [LOCAL_BACKEND_OPT_IN_KEY]: false,
    })
    return DEFAULT_BACKEND_URL
  }

  if (isLocalStackBackendUrl(url) && !stored[LOCAL_BACKEND_OPT_IN_KEY]) {
    await syncStorageSet({
      [BACKEND_URL_KEY]: DEFAULT_BACKEND_URL,
      [LOCAL_BACKEND_OPT_IN_KEY]: false,
    })
    return DEFAULT_BACKEND_URL
  }

  return url || DEFAULT_BACKEND_URL
}

export async function setBackendUrl(url: string): Promise<void> {
  if (typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__) {
    await syncStorageSet({
      [BACKEND_URL_KEY]: DEFAULT_BACKEND_URL,
      [LOCAL_BACKEND_OPT_IN_KEY]: false,
    })
    return
  }
  const trimmed = url.trim().replace(/\/+$/, '')
  const localOptIn = isLocalStackBackendUrl(trimmed)
  if (localOptIn) {
    const granted = await ensureLocalBackendHostPermission(trimmed)
    if (!granted) {
      throw new Error(
        `Local backend requires optional host permission for ${LOCALHOST}:${LOCAL_BACKEND_PORT} / ${LOOPBACK_IPV4}:${LOCAL_BACKEND_PORT}`,
      )
    }
  }
  await syncStorageSet({
    [BACKEND_URL_KEY]: trimmed,
    [LOCAL_BACKEND_OPT_IN_KEY]: localOptIn,
  })
}

/**
 * Area-wide restriction for callers that have moved all content-script
 * settings reads behind the worker. The current overlay still reads this
 * area. The worker keeps device and account credentials in private IndexedDB.
 */
export async function restrictCredentialStorageAccess(): Promise<void> {
  try {
    const local = chrome.storage.local as typeof chrome.storage.local & {
      setAccessLevel?: (accessLevel: { accessLevel: 'TRUSTED_CONTEXTS' | 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }) => Promise<void>
    }
    if (typeof local.setAccessLevel === 'function') {
      await local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    }
  } catch {
    // Older Chrome or denied: SW/options remain the intended credential readers.
  }
}

export interface ProtectSyncStorageState {
  /** Device principal that produced serverConfirmed; omitted for local BFF mode. */
  principalId?: string
  serverConfirmed: string[]
  tombstones: string[]
  channels: Record<string, ProtectChannelSyncStatus>
}

const PROTECT_SYNC_STATES = new Set<ProtectSyncState>([
  'pending',
  'protected',
  'unauthorized',
  'cap',
  'retry',
  'failure',
])
const PROTECT_SYNC_OPERATIONS = new Set<ProtectSyncOperation>(['add', 'remove'])

function normalizeProtectLoginList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(
    value
      .map(item => typeof item === 'string' ? normalizeLogin(item) : null)
      .filter((item): item is string => Boolean(item)),
  )].sort()
}

export function normalizeProtectSyncStorageState(value: unknown): ProtectSyncStorageState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { serverConfirmed: [], tombstones: [], channels: {} }
  }
  const record = value as Record<string, unknown>
  const rawChannels = record.channels
  const channels: Record<string, ProtectChannelSyncStatus> = {}
  if (rawChannels && typeof rawChannels === 'object' && !Array.isArray(rawChannels)) {
    for (const [rawLogin, rawStatus] of Object.entries(rawChannels as Record<string, unknown>)) {
      const login = normalizeLogin(rawLogin)
      if (!login || !rawStatus || typeof rawStatus !== 'object' || Array.isArray(rawStatus)) continue
      const status = rawStatus as Record<string, unknown>
      if (!PROTECT_SYNC_STATES.has(status.state as ProtectSyncState)) continue
      const operation = PROTECT_SYNC_OPERATIONS.has(status.operation as ProtectSyncOperation)
        ? status.operation as ProtectSyncOperation
        : undefined
      const httpStatus = typeof status.status === 'number' && Number.isInteger(status.status) && status.status > 0
        ? status.status
        : undefined
      const message = typeof status.message === 'string' && status.message.length <= 200
        ? status.message
        : undefined
      const updatedAt = typeof status.updatedAt === 'number' && Number.isFinite(status.updatedAt)
        ? status.updatedAt
        : undefined
      channels[login] = {
        state: status.state as ProtectSyncState,
        operation,
        status: httpStatus,
        message,
        updatedAt,
      }
    }
  }
  const principalId = typeof record.principalId === 'string' && record.principalId.trim()
    ? record.principalId.trim()
    : undefined
  return {
    ...(principalId ? { principalId } : {}),
    serverConfirmed: normalizeProtectLoginList(record.serverConfirmed),
    tombstones: normalizeProtectLoginList(record.tombstones),
    channels,
  }
}

export async function getProtectSyncState(): Promise<ProtectSyncStorageState> {
  const stored = await localStorageGet(PROTECT_SYNC_STATE_KEY)
  return normalizeProtectSyncStorageState(stored[PROTECT_SYNC_STATE_KEY])
}

export async function setProtectSyncState(state: ProtectSyncStorageState): Promise<void> {
  await localStorageSet({ [PROTECT_SYNC_STATE_KEY]: normalizeProtectSyncStorageState(state) })
}

export async function getPollIntervalMs(): Promise<number> {
  if (typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__) {
    return DEFAULT_POLL_INTERVAL_MS
  }
  const stored = await syncStorageGet(POLL_INTERVAL_MS_KEY)
  const value = Number(stored[POLL_INTERVAL_MS_KEY])
  return Number.isFinite(value) && value >= 15_000 ? value : DEFAULT_POLL_INTERVAL_MS
}

export async function setPollIntervalMs(ms: number): Promise<void> {
  if (typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__) return
  const safe = clampPollIntervalMs(ms)
  await syncStorageSet({ [POLL_INTERVAL_MS_KEY]: safe })
}

export async function getOverlayMode(): Promise<OverlayMode> {
  return (await getOverlayDisplayPreferences()).mode
}

export async function setOverlayMode(mode: OverlayMode): Promise<void> {
  await syncStorageSet({ [OVERLAY_MODE_KEY]: normalizeOverlayMode(mode) })
}

export async function getOverlayPlacement(): Promise<OverlayPlacement> {
  return (await getOverlayDisplayPreferences()).placement
}

export async function getOverlayDisplayPreferences(): Promise<OverlayDisplayPreferences> {
  const stored = await syncStorageGet([OVERLAY_PLACEMENT_KEY, OVERLAY_MODE_KEY])
  const placement = normalizeOverlayPlacement(stored[OVERLAY_PLACEMENT_KEY])
  const mode = normalizeOverlayMode(stored[OVERLAY_MODE_KEY])
  if (placement !== 'hidden') return { placement, mode }

  const latest = await syncStorageGet([OVERLAY_PLACEMENT_KEY, OVERLAY_MODE_KEY])
  const latestPlacement = normalizeOverlayPlacement(latest[OVERLAY_PLACEMENT_KEY])
  const latestMode = normalizeOverlayMode(latest[OVERLAY_MODE_KEY])
  if (latestPlacement !== 'hidden') {
    return { placement: latestPlacement, mode: latestMode }
  }

  const migrated = {
    placement: DEFAULT_OVERLAY_PLACEMENT,
    mode: 'collapsed' as const,
  }
  await syncStorageSet({
    [OVERLAY_PLACEMENT_KEY]: migrated.placement,
    [OVERLAY_MODE_KEY]: migrated.mode,
  })
  return migrated
}

export async function setOverlayPlacement(placement: OverlayPlacement): Promise<void> {
  await syncStorageSet({ [OVERLAY_PLACEMENT_KEY]: normalizeOverlayPlacement(placement) })
}

export async function getSidebarTab(): Promise<SidebarTab> {
  const stored = await syncStorageGet(SIDEBAR_TAB_KEY)
  return normalizeSidebarTab(stored[SIDEBAR_TAB_KEY])
}

export async function setSidebarTab(tab: SidebarTab): Promise<void> {
  await syncStorageSet({ [SIDEBAR_TAB_KEY]: normalizeSidebarTab(tab) })
}

export async function getFirstRunLineDismissed(): Promise<boolean> {
  const stored = await syncStorageGet(FIRST_RUN_LINE_DISMISSED_KEY)
  return stored[FIRST_RUN_LINE_DISMISSED_KEY] === true
}

export async function setFirstRunLineDismissed(): Promise<void> {
  await syncStorageSet({ [FIRST_RUN_LINE_DISMISSED_KEY]: true })
}

export function resolveChatClosedPulseDockEnabled(stored: boolean | undefined): boolean {
  if (stored !== undefined) return Boolean(stored)
  return DEFAULT_CHAT_CLOSED_PULSE_DOCK_ENABLED
}

export async function getChatClosedPulseDockEnabled(): Promise<boolean> {
  const stored = await syncStorageGet([
    CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY,
    LEGACY_SIDEBAR_PULSE_TAB_ENABLED_KEY,
  ])
  const raw = stored[CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY]
  if (raw !== undefined) {
    return resolveChatClosedPulseDockEnabled(Boolean(raw))
  }
  const legacy = stored[LEGACY_SIDEBAR_PULSE_TAB_ENABLED_KEY]
  if (legacy !== undefined) {
    const migrated = resolveChatClosedPulseDockEnabled(Boolean(legacy))
    await syncStorageSet({ [CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY]: migrated })
    return migrated
  }
  return DEFAULT_CHAT_CLOSED_PULSE_DOCK_ENABLED
}

export async function setChatClosedPulseDockEnabled(enabled: boolean): Promise<void> {
  await syncStorageSet({ [CHAT_CLOSED_PULSE_DOCK_ENABLED_KEY]: enabled })
}

const PULSE_DOCK_PREFERENCE_KEY = 'pulseDockPreference'

export type PulseDockPreference = {
  show7TVSignalLabels: boolean
}

export const DEFAULT_PULSE_DOCK_PREFERENCE: PulseDockPreference = {
  show7TVSignalLabels: true,
}

function normalizePulseDockPreference(raw: unknown): PulseDockPreference {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PULSE_DOCK_PREFERENCE }
  const record = raw as Record<string, unknown>
  return {
    show7TVSignalLabels:
      record.show7TVSignalLabels === undefined
        ? DEFAULT_PULSE_DOCK_PREFERENCE.show7TVSignalLabels
        : Boolean(record.show7TVSignalLabels),
  }
}

export async function getPulseDockPreference(): Promise<PulseDockPreference> {
  const stored = await syncStorageGet(PULSE_DOCK_PREFERENCE_KEY)
  return normalizePulseDockPreference(stored[PULSE_DOCK_PREFERENCE_KEY])
}

export async function setPulseDockPreference(
  patch: Partial<PulseDockPreference>,
): Promise<void> {
  const current = await getPulseDockPreference()
  await syncStorageSet({
    [PULSE_DOCK_PREFERENCE_KEY]: normalizePulseDockPreference({ ...current, ...patch }),
  })
}

export async function getAutoTrackPolicy(): Promise<AutoTrackPolicy> {
  const stored = await syncStorageGet(AUTO_TRACK_POLICY_KEY)
  return normalizeAutoTrackPolicy(stored[AUTO_TRACK_POLICY_KEY])
}

export async function setAutoTrackPolicy(policy: AutoTrackPolicy): Promise<void> {
  await syncStorageSet({ [AUTO_TRACK_POLICY_KEY]: normalizeAutoTrackPolicy(policy) })
}

export async function getAutoUpdateEnabled(): Promise<boolean> {
  const stored = await syncStorageGet(AUTO_UPDATE_ENABLED_KEY)
  if (stored[AUTO_UPDATE_ENABLED_KEY] === undefined) return true
  return Boolean(stored[AUTO_UPDATE_ENABLED_KEY])
}

export async function setAutoUpdateEnabled(enabled: boolean): Promise<void> {
  await syncStorageSet({ [AUTO_UPDATE_ENABLED_KEY]: enabled })
}

export async function getThemePreference(): Promise<ThemePreference> {
  const stored = await syncStorageGet(THEME_PREFERENCE_KEY)
  return normalizeThemePreference(stored[THEME_PREFERENCE_KEY])
}

export async function setThemePreference(pref: ThemePreference): Promise<void> {
  await syncStorageSet({ [THEME_PREFERENCE_KEY]: normalizeThemePreference(pref) })
}

export const PULSE_BANNER_KEY = 'pulseBanner'
export type PulseBannerPreference = { mode: 'off' | 'still' | 'rain'; intensity: number; title: string }
export const DEFAULT_PULSE_BANNER: PulseBannerPreference = { mode: 'off', intensity: 35, title: '' }

export function normalizePulseBanner(value: unknown): PulseBannerPreference {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return {
    mode: raw.mode === 'off' || raw.mode === 'still' || raw.mode === 'rain' ? raw.mode : DEFAULT_PULSE_BANNER.mode,
    intensity: typeof raw.intensity === 'number' && Number.isFinite(raw.intensity)
      ? Math.min(70, Math.max(10, Math.round(raw.intensity))) : DEFAULT_PULSE_BANNER.intensity,
    title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 40) : '',
  }
}

export async function getSupporterPaintStyle(): Promise<SupporterPaintStyle> {
  const stored = await syncStorageGet(SUPPORTER_PAINT_KEY)
  return normalizeSupporterPaintStyle(stored[SUPPORTER_PAINT_KEY])
}

export async function setSupporterPaintStyle(value: SupporterPaintStyle): Promise<void> {
  await syncStorageSet({ [SUPPORTER_PAINT_KEY]: normalizeSupporterPaintStyle(value) })
}

/** A Supporter's saved looks (at most four), synced with their other settings. */
export async function getSupporterLooks(): Promise<SupporterLook[]> {
  const stored = await syncStorageGet(SUPPORTER_LOOKS_KEY)
  return normalizeSupporterLooks(stored[SUPPORTER_LOOKS_KEY])
}

export async function setSupporterLooks(looks: SupporterLook[]): Promise<void> {
  await syncStorageSet({ [SUPPORTER_LOOKS_KEY]: normalizeSupporterLooks(looks) })
}

export async function getPulseBanner(): Promise<PulseBannerPreference> {
  const stored = await syncStorageGet(PULSE_BANNER_KEY)
  return normalizePulseBanner(stored[PULSE_BANNER_KEY])
}

export async function setPulseBanner(value: PulseBannerPreference): Promise<void> {
  await syncStorageSet({ [PULSE_BANNER_KEY]: normalizePulseBanner(value) })
}

/**
 * Equip a look's motion and backdrop in one write, so both save or neither
 * does. It starts from what is stored at that moment: a panel title renamed
 * meanwhile is kept, and so are wave and sheen when the motion is unchanged.
 */
/** This profile's motion and backdrop as stored now. */
export async function getSupporterLookExtras(): Promise<SupporterLookExtras> {
  const [paint, banner] = await Promise.all([getSupporterPaintStyle(), getPulseBanner()])
  return lookExtras(paint, banner)
}

export async function setSupporterLookExtras(extras: SupporterLookExtras): Promise<void> {
  const [paint, banner] = await Promise.all([getSupporterPaintStyle(), getPulseBanner()])
  const next = lookStorage(extras, paint, banner)
  await syncStorageSet({ [SUPPORTER_PAINT_KEY]: normalizeSupporterPaintStyle(next.paint), [PULSE_BANNER_KEY]: normalizePulseBanner(next.banner) })
}

export async function getDensityPreference(): Promise<DensityPreference> {
  const stored = await syncStorageGet(DENSITY_PREFERENCE_KEY)
  return normalizeDensityPreference(stored[DENSITY_PREFERENCE_KEY])
}

export async function setDensityPreference(pref: DensityPreference): Promise<void> {
  await syncStorageSet({ [DENSITY_PREFERENCE_KEY]: normalizeDensityPreference(pref) })
}

export async function getVodJumpChartPinEnabled(): Promise<boolean> {
  const stored = await syncStorageGet(VOD_JUMP_CHART_PIN_KEY)
  const value = stored[VOD_JUMP_CHART_PIN_KEY]
  return value === undefined ? DEFAULT_VOD_JUMP_CHART_PIN_ENABLED : Boolean(value)
}

export async function setVodJumpChartPinEnabled(enabled: boolean): Promise<void> {
  await syncStorageSet({ [VOD_JUMP_CHART_PIN_KEY]: Boolean(enabled) })
}

/**
 * The recap chart's Spikes toggle as the viewer last left it, kept for every
 * recap after. Null until they first press it.
 */
export async function getRecapSpikeMarkersChoice(): Promise<boolean | null> {
  const stored = await syncStorageGet(RECAP_SPIKE_MARKERS_KEY)
  const value = stored[RECAP_SPIKE_MARKERS_KEY]
  return typeof value === 'boolean' ? value : null
}

export async function setRecapSpikeMarkersChoice(on: boolean): Promise<void> {
  await syncStorageSet({ [RECAP_SPIKE_MARKERS_KEY]: on })
}

/**
 * Moment pictures: small frames of what a Twitch tab played, kept in that
 * tab's memory, and one per saved or watched moment kept on this device
 * (src/shared/momentPictureStore.ts). Never uploaded.
 */
export async function getMomentPicturesEnabled(): Promise<boolean> {
  const stored = await syncStorageGet(MOMENT_PICTURES_KEY)
  const value = stored[MOMENT_PICTURES_KEY]
  return value === undefined ? DEFAULT_MOMENT_PICTURES_ENABLED : Boolean(value)
}

export async function setMomentPicturesEnabled(enabled: boolean): Promise<void> {
  await syncStorageSet({ [MOMENT_PICTURES_KEY]: Boolean(enabled) })
}

/**
 * @deprecated Prefer migrateDefaultChartWindowToFullV3Once.
 * Historical v1 migration kept for tests that inspect the old flag.
 */
export async function migrateDefaultChartWindowToFullOnce(): Promise<void> {
  try {
    const stored = await syncStorageGet([
      DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V1_KEY,
      DEFAULT_CHART_WINDOW_KEY,
    ])
    if (stored[DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V1_KEY]) return
    await syncStorageSet({
      [DEFAULT_CHART_WINDOW_KEY]: 'full',
      [DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V1_KEY]: true,
    })
  } catch {
    /* ignore storage errors in restricted contexts */
  }
}

/**
 * Initialize the current default without replacing an existing range choice.
 * Older migrations did not record whether a value was chosen by the user,
 * so preserve every valid stored range rather than guessing its provenance.
 */
export async function migrateDefaultChartWindowToFullV3Once(): Promise<void> {
  try {
    const stored = await syncStorageGet([
      DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V3_KEY,
      DEFAULT_CHART_WINDOW_MIGRATED_TO_RECENT_V2_KEY,
      DEFAULT_CHART_WINDOW_KEY,
    ])
    if (stored[DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V3_KEY] === true) return
    await syncStorageSet({
      [DEFAULT_CHART_WINDOW_KEY]: normalizeDefaultChartWindow(stored[DEFAULT_CHART_WINDOW_KEY]),
      [DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V3_KEY]: true,
      [DEFAULT_CHART_WINDOW_MIGRATED_TO_RECENT_V2_KEY]: true,
      [DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V1_KEY]: true,
    })
  } catch {
    /* ignore storage errors in restricted contexts */
  }
}

/** @deprecated Use migrateDefaultChartWindowToFullV3Once. */
export async function migrateDefaultChartWindowToRecentV2Once(): Promise<void> {
  return migrateDefaultChartWindowToFullV3Once()
}

export async function getDefaultChartWindow(): Promise<DefaultChartWindow> {
  const stored = await syncStorageGet(DEFAULT_CHART_WINDOW_KEY)
  return normalizeDefaultChartWindow(stored[DEFAULT_CHART_WINDOW_KEY])
}

export async function setDefaultChartWindow(window: DefaultChartWindow): Promise<void> {
  await syncStorageSet({
    [DEFAULT_CHART_WINDOW_KEY]: normalizeDefaultChartWindow(window),
    [DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V1_KEY]: true,
    [DEFAULT_CHART_WINDOW_MIGRATED_TO_RECENT_V2_KEY]: true,
    [DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V3_KEY]: true,
  })
}

/** Exported for tests. */
export const CHART_WINDOW_MIGRATION_KEYS = {
  v1: DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V1_KEY,
  v2: DEFAULT_CHART_WINDOW_MIGRATED_TO_RECENT_V2_KEY,
  v3: DEFAULT_CHART_WINDOW_MIGRATED_TO_FULL_V3_KEY,
  value: DEFAULT_CHART_WINDOW_KEY,
} as const

export async function getKeepLocalCache(): Promise<boolean> {
  const stored = await syncStorageGet(KEEP_LOCAL_CACHE_KEY)
  if (stored[KEEP_LOCAL_CACHE_KEY] === undefined) return DEFAULT_KEEP_LOCAL_CACHE
  return Boolean(stored[KEEP_LOCAL_CACHE_KEY])
}

export async function setKeepLocalCache(keep: boolean): Promise<void> {
  await syncStorageSet({ [KEEP_LOCAL_CACHE_KEY]: keep })
  if (!keep) await clearSessionPulseCache()
}

export async function countSessionPulseEntries(): Promise<number> {
  const stored = await sessionStorageGet(null)
  return Object.keys(stored).filter(key => key.startsWith('pulse:')).length
}

export async function clearSessionPulseCache(): Promise<void> {
  const stored = await sessionStorageGet(null)
  const keys = Object.keys(stored).filter(
    key => key.startsWith('pulse:') || key.startsWith('coverage:'),
  )
  if (keys.length === 0) return
  await sessionStorageRemove(keys)
}

const DEBUG_LOGGING_KEY = 'debugLoggingEnabled'

export async function getDebugLoggingEnabled(): Promise<boolean> {
  const stored = await syncStorageGet(DEBUG_LOGGING_KEY)
  return Boolean(stored[DEBUG_LOGGING_KEY])
}

export async function setDebugLoggingEnabled(enabled: boolean): Promise<void> {
  await syncStorageSet({ [DEBUG_LOGGING_KEY]: enabled })
}

export const PULSE_CACHE_TTL_MS = 45_000
export const COVERAGE_CACHE_TTL_MS = 60_000

export type PulseCacheWindow = 'recent' | 'full'

export async function getSessionPulse(
  login: string,
  window: PulseCacheWindow = 'recent',
  expectedStreamId?: string | null,
): Promise<PulseCacheEntry | null> {
  const expected = String(expectedStreamId ?? '').trim()
  const genericKey = pulseSessionKey(login, window)
  const identityKey = expected ? pulseSessionKey(login, window, expected) : null
  const stored = await sessionStorageGet(identityKey ? [identityKey, genericKey] : genericKey)
  const entry = (identityKey ? stored[identityKey] ?? stored[genericKey] : stored[genericKey]) as PulseCacheEntry | undefined
  if (!entry) return null
  if (entry.window !== window || !Number.isFinite(entry.fetchedAt)) {
    await sessionStorageRemove(identityKey ?? genericKey)
    return null
  }
  if (Date.now() - entry.fetchedAt > PULSE_CACHE_TTL_MS) {
    await sessionStorageRemove(identityKey ?? genericKey)
    return null
  }
  if (expected && entry.streamId !== expected) {
    return null
  }
  return entry
}

export async function setSessionPulse(login: string, entry: PulseCacheEntry): Promise<void> {
  const items: Record<string, PulseCacheEntry> = {
    [pulseSessionKey(login, entry.window)]: entry,
  }
  const streamId = String(entry.streamId ?? '').trim()
  if (streamId) {
    items[pulseSessionKey(login, entry.window, streamId)] = entry
  }
  await sessionStorageSet(items)
}

/** Respects the "Remember recently opened channels" setting before writing session cache. */
export async function cacheSessionPulseIfEnabled(login: string, entry: PulseCacheEntry): Promise<void> {
  if (!(await getKeepLocalCache())) return
  await setSessionPulse(login, entry)
}

export interface PulseCacheEntry {
  payload: import('./messages.ts').PulsePayload
  fetchedAt: number
  window: PulseCacheWindow
  streamId: string
}

export interface CoverageCacheEntry {
  coverageTier: import('./messages.ts').ExtensionCoverageTierResponse
  fetchedAt: number
}

export async function getSessionCoverage(login: string): Promise<CoverageCacheEntry | null> {
  const key = coverageSessionKey(login)
  const stored = await sessionStorageGet(key)
  const entry = stored[key] as CoverageCacheEntry | undefined
  if (!entry) return null
  if (!Number.isFinite(entry.fetchedAt) || Date.now() - entry.fetchedAt > COVERAGE_CACHE_TTL_MS) {
    await sessionStorageRemove(key)
    return null
  }
  return entry
}

export async function setSessionCoverage(login: string, entry: CoverageCacheEntry): Promise<void> {
  if (!(await getKeepLocalCache())) return
  await sessionStorageSet({ [coverageSessionKey(login)]: entry })
}

function pulseSessionKey(login: string, window: PulseCacheWindow, streamId?: string): string {
  const suffix = String(streamId ?? '').trim()
  return suffix
    ? `pulse:${login.toLowerCase()}:${window}:${encodeURIComponent(suffix)}`
    : `pulse:${login.toLowerCase()}:${window}`
}

function coverageSessionKey(login: string): string {
  return `coverage:${login.toLowerCase()}`
}

function normalizeOverlayMode(value: unknown): OverlayMode {
  return value === 'collapsed' || value === 'mini' || value === 'expanded'
    ? value
    : DEFAULT_OVERLAY_MODE
}

export function normalizeOverlayPlacement(value: unknown): OverlayPlacement {
  return value === 'bottom' || value === 'right' || value === 'sidebar' || value === 'hidden'
    ? value
    : DEFAULT_OVERLAY_PLACEMENT
}

export function normalizeSidebarTab(value: unknown): SidebarTab {
  return value === 'chat' || value === 'pulse' ? value : DEFAULT_SIDEBAR_TAB
}

function normalizeAutoTrackPolicy(value: unknown): AutoTrackPolicy {
  return value === 'off' || value === 'followed' || value === 'ask'
    ? value
    : DEFAULT_AUTO_TRACK_POLICY
}

function normalizeThemePreference(value: unknown): ThemePreference {
  if (value === 'aurora' || value === 'volt' || value === 'azure' || value === 'emerald') return value
  if (value === 'volcano') return 'volt'
  if (value === 'ocean') return 'azure'
  return DEFAULT_THEME_PREFERENCE
}

export function normalizeDensityPreference(value: unknown): DensityPreference {
  return value === 'compact' || value === 'comfortable' ? value : DEFAULT_DENSITY_PREFERENCE
}

type StorageChanges = Record<string, { newValue?: unknown }>

/** The accent a sync storage change carries, or undefined when it did not change. */
export function themeFromStorageChange(changes: StorageChanges): ThemePreference | undefined {
  const change = changes[THEME_PREFERENCE_KEY]
  return change ? normalizeThemePreference(change.newValue) : undefined
}

/** The density a sync storage change carries, or undefined when it did not change. */
export function densityFromStorageChange(changes: StorageChanges): DensityPreference | undefined {
  const change = changes[DENSITY_PREFERENCE_KEY]
  return change ? normalizeDensityPreference(change.newValue) : undefined
}

function normalizeDefaultChartWindow(value: unknown): DefaultChartWindow {
  return value === '15m'
    || value === '30m'
    || value === '60m'
    || value === '2h'
    || value === '4h'
    || value === 'full'
    ? value
    : DEFAULT_DEFAULT_CHART_WINDOW
}

import type { WallpaperPaint } from './wallpaperContract.ts'
import { ACROSS_TABS, TOP_SMALL, TOP_WIDE, type AcrossTab, type PanelTop, type TopWidget } from './topSlotContract.ts'
import { normalizeLogin } from './login.ts'
import { safeImageUrl } from './safeUrl.ts'
import { SUPPORTER_PAINT_KEY, normalizeSupporterPaintStyle, type SupporterPaintStyle } from './supporterPaint.ts'
import { SUPPORTER_EARLY_FINISH_KEY, earlyLookOf, storedEarlyFinish, type EarlyFinish, type EarlyLook } from './supporterEarlyAccess.ts'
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

/** True when the URL targets the local StreamPulse backend compose. */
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

/** True when the extension should use hosted Pulse Live gating. */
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
  // A tab left open across an extension reload has no storage: say the write
  // failed rather than letting a caller show "Saved" for nothing.
  if (!isExtensionContextAlive()) throw new Error('Extension context invalidated')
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

function cacheStamp(value: unknown) {
  const at = (value as { fetchedAt?: number } | null)?.fetchedAt
  const ref = (value as { ref?: unknown } | null)?.ref
  return { at: Number.isFinite(at) ? at! : 0, ref: typeof ref === 'string' ? ref : undefined }
}

// Each cache key's fetchedAt as this context last wrote or read it. A cache
// write lists the keys and reads back only ones it hasn't seen, instead of
// every cached payload (a long stream's are hundreds of KB each).
const sessionCacheStamps = new Map<string, ReturnType<typeof cacheStamp>>()

async function sessionCacheTimestamps(): Promise<typeof sessionCacheStamps> {
  const keys = typeof chrome.storage.session.getKeys === 'function'
    ? (await chrome.storage.session.getKeys()).filter(isSessionCacheKey)
    : null
  // Without getKeys (Firefox before 143), read everything as before.
  const unknown = keys ? keys.filter(key => !sessionCacheStamps.has(key)) : null
  const stored = unknown?.length === 0 ? {} : await sessionStorageGet(unknown)
  if (keys) {
    const live = new Set(keys)
    for (const key of sessionCacheStamps.keys()) if (!live.has(key)) sessionCacheStamps.delete(key)
  } else {
    sessionCacheStamps.clear()
  }
  noteSessionCacheWrite(stored)
  return sessionCacheStamps
}

function noteSessionCacheWrite(items: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(items)) {
    if (isSessionCacheKey(key)) sessionCacheStamps.set(key, cacheStamp(value))
  }
}

async function sessionStorageSet(items: Record<string, unknown>): Promise<void> {
  // Only derived analytics use this writer. Serialize eviction with concurrent
  // polls, and never clear credentials, navigation bridges, or saved moments.
  const write = sessionCacheWriteQueue.then(async () => {
    if (!isExtensionContextAlive()) return
    try {
      const stamps = await sessionCacheTimestamps()
      const now = Date.now()
      const stamp = (key: string) => key in items ? cacheStamp(items[key]) : stamps.get(key)
      const timestamp = (key: string): number => stamp(key)?.at ?? 0
      const existing = [...stamps.keys()]
      // Legacy copies and unrelated writes can share a timestamp. Only a
      // channel entry that actually points to this stream is free of charge.
      const pointerOf = (key: string): string | undefined => {
        if (!key.startsWith('pulse:')) return undefined
        const channel = key.slice(0, key.lastIndexOf(':'))
        return stamp(channel)?.ref === key ? channel : undefined
      }
      const pointers = new Set([...existing, ...Object.keys(items)].map(pointerOf).filter(key => key !== undefined))
      const withPointers = (keys: string[]): string[] => keys.flatMap(key => {
        const pointer = pointerOf(key)
        return pointer ? [key, pointer] : [key]
      })
      const expired = existing.filter(key => now - timestamp(key) > (
        key.startsWith('pulse:') ? PULSE_CACHE_TTL_MS : COVERAGE_CACHE_TTL_MS
      ) || timestamp(key) > now)
      const survivors = existing.filter(key => !expired.includes(key) && !(key in items) && !pointers.has(key))
        .sort((a, b) => timestamp(a) - timestamp(b))
      const incoming = Object.keys(items).filter(key => !pointers.has(key))
      const overflow = Math.max(0, survivors.length + incoming.length - SESSION_CACHE_MAX_KEYS)
      const remove = [...expired, ...withPointers(survivors.splice(0, overflow))]
      if (remove.length) await sessionStorageRemove(remove)
      try {
        await chrome.storage.session.set(items)
      } catch (err) {
        if (!isStorageQuotaError(err)) throw err
        // Chrome accounts for allocated memory, not JSON size. Reclaim only
        // disposable cache and retry once; an oversized response stays uncached.
        const keys = [...(await sessionCacheTimestamps()).keys()]
        if (keys.length) await sessionStorageRemove(keys)
        try { await chrome.storage.session.set(items) } catch (retryError) {
          if (!isStorageQuotaError(retryError)) throw retryError
          return
        }
      }
      noteSessionCacheWrite(items)
      if (chrome.storage.session.getBytesInUse) {
        const oldestFirst = [...survivors, ...incoming]
        while (oldestFirst.length && await chrome.storage.session.getBytesInUse(null) > SESSION_CACHE_TARGET_BYTES) {
          await sessionStorageRemove(withPointers(oldestFirst.splice(0, Math.max(1, Math.ceil(oldestFirst.length / 2)))))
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
  // A key whose removal fails is listed again, and read back, on the next write.
  for (const key of Array.isArray(keys) ? keys : [keys]) sessionCacheStamps.delete(key)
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
/**
 * The header backdrop's style. Afterglow (a line of light that answers chat)
 * is the default Supporter look; Still holds that line still. Emote rain's
 * drawn faces and Drift's marks are gone (H1, 8 Dec): a stored 'rain' or
 * 'drift' reads as Afterglow, and spike celebrations still rain the chat's
 * real emote.
 */
export type PulseBannerMode = 'off' | 'still' | 'afterglow'
export const PULSE_BANNER_MODES: readonly PulseBannerMode[] = ['off', 'still', 'afterglow']
export type PulseBannerPreference = { mode: PulseBannerMode; intensity: number; title: string }
export const DEFAULT_PULSE_BANNER: PulseBannerPreference = { mode: 'afterglow', intensity: 35, title: '' }

export const isPulseBannerMode = (value: unknown): value is PulseBannerMode => PULSE_BANNER_MODES.includes(value as PulseBannerMode)
/** A stored style as this build draws it: the retired Emote rain and Drift read as Afterglow. */
export const pulseBannerModeOf = (value: unknown): PulseBannerMode | undefined => value === 'rain' || value === 'drift' ? 'afterglow' : isPulseBannerMode(value) ? value : undefined

export function normalizePulseBanner(value: unknown): PulseBannerPreference {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return {
    mode: pulseBannerModeOf(raw.mode) ?? DEFAULT_PULSE_BANNER.mode,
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

/**
 * The paint equipped during early access: this profile's own, never sent to
 * the server. `equipped` is false until a look is first equipped (Default
 * paint is stored as 'none', so it counts).
 */
export async function getSupporterEarlyLook(): Promise<EarlyLook> {
  const stored = await syncStorageGet(SUPPORTER_EARLY_FINISH_KEY)
  return earlyLookOf(stored)
}

export async function setSupporterEarlyFinish(value: EarlyFinish): Promise<void> {
  await syncStorageSet({ [SUPPORTER_EARLY_FINISH_KEY]: storedEarlyFinish(value) })
}

/** A Supporter's saved looks (at most four), synced with their other settings; each keeps its wallpaper (call 7 ★B, 11 Dec). */
export async function getSupporterLooks(): Promise<SupporterLook[]> {
  const stored = await syncStorageGet(SUPPORTER_LOOKS_KEY)
  return normalizeSupporterLooks(stored[SUPPORTER_LOOKS_KEY], normalizePulseWallpaper)
}

export async function setSupporterLooks(looks: SupporterLook[]): Promise<void> {
  await syncStorageSet({ [SUPPORTER_LOOKS_KEY]: normalizeSupporterLooks(looks, normalizePulseWallpaper) })
}

export async function getPulseBanner(): Promise<PulseBannerPreference> {
  const stored = await syncStorageGet(PULSE_BANNER_KEY)
  return normalizePulseBanner(stored[PULSE_BANNER_KEY])
}

export async function setPulseBanner(value: PulseBannerPreference): Promise<void> {
  await syncStorageSet({ [PULSE_BANNER_KEY]: normalizePulseBanner(value) })
}

/**
 * A Supporter's panel wallpaper: which one (null is off), its seed, and the
 * card shade (`scrim`, percent, 40-95). Synced. The key is not
 * checked against the list of wallpapers here, so twitch.js never carries
 * that list; an unknown key draws nothing.
 */
export const PULSE_WALLPAPER_KEY = 'pulseWallpaper'
/**
 * `frost`: how the panel's glass islands shade over the wallpaper. Adapts (the
 * default, left out when stored) adds just enough dark per island for its grey
 * text; Steady keeps one shade for the whole wallpaper. `scrim` is the card
 * shade, a floor under the frost: the islands are never lighter than it. At
 * the default 40 it does nothing on its own (Adapts starts near 42%, Steady at
 * 64-74%); stored values from 70 to 95 stay valid.
 */
export type PulseWallpaperFrost = 'adapt' | 'steady'
/**
 * `still`: a Moving wallpaper shown as its still frame (left out when it moves with chat).
 * `winter`: the Winter mood, for a wallpaper that has one (Emote City); left out for Night. Only ever picked, never set by the date.
 */
export type PulseWallpaperPreference = { key: string | null; seed: number; scrim: number; frost?: PulseWallpaperFrost; still?: true; winter?: true }
export const DEFAULT_PULSE_WALLPAPER: PulseWallpaperPreference = { key: null, seed: 1, scrim: 40 }

export function normalizePulseWallpaper(value: unknown): PulseWallpaperPreference {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const num = (v: unknown, lo: number, hi: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback
  return {
    key: typeof raw.key === 'string' && /^[a-z]{2,16}$/.test(raw.key) ? raw.key : null,
    seed: num(raw.seed, 1, 97, DEFAULT_PULSE_WALLPAPER.seed),
    scrim: num(raw.scrim, 40, 95, DEFAULT_PULSE_WALLPAPER.scrim),
    ...(raw.frost === 'steady' ? { frost: 'steady' as const } : null),
    ...(raw.still === true ? { still: true as const } : null),
    ...(raw.winter === true ? { winter: true as const } : null),
  }
}

export async function getPulseWallpaper(): Promise<PulseWallpaperPreference> {
  const stored = await syncStorageGet(PULSE_WALLPAPER_KEY)
  return normalizePulseWallpaper(stored[PULSE_WALLPAPER_KEY])
}

export async function setPulseWallpaper(value: PulseWallpaperPreference): Promise<void> {
  await syncStorageSet({ [PULSE_WALLPAPER_KEY]: normalizePulseWallpaper(value) })
}

/**
 * A wallpaper being tried on this computer's Twitch panel from Settings (Try on
 * my panel), with the paint it is drawn in. Local only, never synced or sent.
 * Settings removes it on Stop or when it closes; `until` ends one left behind.
 * `owner` marks which Settings page wrote it, so one page never ends another's.
 */
export const PULSE_WALLPAPER_TRIAL_KEY = 'pulseWallpaperTrial'
export const PULSE_WALLPAPER_TRIAL_MS = 60 * 60 * 1000
// A clock set back a little between the write and the read keeps a fresh trial.
const TRIAL_CLOCK_SLACK_MS = 5_000
export type PulseWallpaperTrial = PulseWallpaperPreference & { key: string; paint: WallpaperPaint; until: number }
const TRIAL_PAINTS: readonly string[] = ['none', 'glass', 'etched', 'halo']

export function normalizePulseWallpaperTrial(value: unknown, now = Date.now()): PulseWallpaperTrial | null {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const { key, seed, scrim, frost } = normalizePulseWallpaper(raw)
  const until = typeof raw.until === 'number' ? raw.until : 0
  if (!key || !(until > now) || until > now + PULSE_WALLPAPER_TRIAL_MS + TRIAL_CLOCK_SLACK_MS) return null
  return { key, seed, scrim, ...(frost ? { frost } : null), paint: TRIAL_PAINTS.includes(raw.paint as string) ? raw.paint as WallpaperPaint : 'none', until }
}

export async function getPulseWallpaperTrial(): Promise<PulseWallpaperTrial | null> {
  const stored = await localStorageGet(PULSE_WALLPAPER_TRIAL_KEY)
  return normalizePulseWallpaperTrial(stored[PULSE_WALLPAPER_TRIAL_KEY])
}

export async function setPulseWallpaperTrial(value: Omit<PulseWallpaperTrial, 'until'>, owner?: string): Promise<void> {
  await localStorageSet({ [PULSE_WALLPAPER_TRIAL_KEY]: { ...value, until: Date.now() + PULSE_WALLPAPER_TRIAL_MS, ...(owner ? { owner } : {}) } })
}

/** The Settings page whose trial is on now, or null when none is. */
export async function pulseWallpaperTrialOwner(): Promise<string | null> {
  const raw = (await localStorageGet(PULSE_WALLPAPER_TRIAL_KEY))[PULSE_WALLPAPER_TRIAL_KEY] as { owner?: unknown } | undefined
  return normalizePulseWallpaperTrial(raw) && typeof raw?.owner === 'string' ? raw.owner : null
}

/** Ends the trial. Given an owner, only when that page's trial is the one on. */
export async function clearPulseWallpaperTrial(owner?: string): Promise<void> {
  if (owner !== undefined && await pulseWallpaperTrialOwner() !== owner) return
  await localStorageRemove(PULSE_WALLPAPER_TRIAL_KEY)
}

/* ---------- Last stream's emotes (backgrounds board, 30 Nov) ---------- */

/**
 * The top emotes of the last live stream watched with the panel open, for the
 * Emotes wallpapers in Settings: each emote's name, picture address (trusted
 * emote CDNs only) and use count, the channel, and when. This browser only,
 * never synced or sent. The panel overwrites it each stream, at most about
 * once a minute; Forget in Settings deletes it; uninstalling removes it.
 */
export const PULSE_LAST_STREAM_EMOTES_KEY = 'pulseLastStreamEmotes'
export const PULSE_LAST_STREAM_EMOTES_MAX = 8
export type PulseStreamEmote = { name: string; url: string; n: number }
export type PulseLastStreamEmotes = { channel: string; at: number; emotes: PulseStreamEmote[] }

export function normalizePulseLastStreamEmotes(value: unknown): PulseLastStreamEmotes | null {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const channel = typeof raw.channel === 'string' ? normalizeLogin(raw.channel) : ''
  const at = typeof raw.at === 'number' && Number.isFinite(raw.at) && raw.at > 0 ? raw.at : 0
  const emotes: PulseStreamEmote[] = []
  for (const item of Array.isArray(raw.emotes) ? raw.emotes : []) {
    const e = item && typeof item === 'object' ? item as Record<string, unknown> : {}
    const url = typeof e.url === 'string' ? safeImageUrl(e.url) : undefined
    const name = typeof e.name === 'string' ? e.name.trim().slice(0, 64) : ''
    if (!url || !name || emotes.length >= PULSE_LAST_STREAM_EMOTES_MAX) continue
    emotes.push({ name, url, n: typeof e.n === 'number' && e.n > 0 ? Math.round(e.n) : 1 })
  }
  return channel && at && emotes.length ? { channel, at, emotes } : null
}

export async function getPulseLastStreamEmotes(): Promise<PulseLastStreamEmotes | null> {
  const stored = await localStorageGet(PULSE_LAST_STREAM_EMOTES_KEY)
  return normalizePulseLastStreamEmotes(stored[PULSE_LAST_STREAM_EMOTES_KEY])
}

/** The panel writes what it built from trusted emote addresses; Settings checks it again on reading (normalize above), so the Twitch content script stays small. */
export async function setPulseLastStreamEmotes(value: PulseLastStreamEmotes): Promise<void> {
  await localStorageSet({ [PULSE_LAST_STREAM_EMOTES_KEY]: value })
}

export async function forgetPulseLastStreamEmotes(): Promise<void> {
  await localStorageRemove(PULSE_LAST_STREAM_EMOTES_KEY)
}

/* ---------- end of last stream's emotes ---------- */

/** Whether picking a wallpaper in Settings also picks its best paint. On unless turned off; this browser only. */
export const PULSE_WALLPAPER_PAINT_FOLLOWS_KEY = 'pulseWallpaperPaintFollows'

export async function getPulseWallpaperPaintFollows(): Promise<boolean> {
  const stored = await localStorageGet(PULSE_WALLPAPER_PAINT_FOLLOWS_KEY)
  return stored[PULSE_WALLPAPER_PAINT_FOLLOWS_KEY] !== false
}

export async function setPulseWallpaperPaintFollows(value: boolean): Promise<void> {
  await localStorageSet({ [PULSE_WALLPAPER_PAINT_FOLLOWS_KEY]: value })
}

/**
 * A member's style kept for one channel ("this channel only"), by Twitch
 * login. Only the backdrop style is kept per channel; paint and title follow
 * the person everywhere. Synced, and capped so it never crowds sync storage.
 */
export const PULSE_BANNER_CHANNELS_KEY = 'pulseBannerChannels'
export const MAX_PULSE_BANNER_CHANNELS = 40
export type PulseBannerChannels = Record<string, PulseBannerMode>

export function normalizePulseBannerChannels(value: unknown): PulseBannerChannels {
  const out: PulseBannerChannels = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [login, stored] of Object.entries(value as Record<string, unknown>)) {
    if (Object.keys(out).length === MAX_PULSE_BANNER_CHANNELS) break
    const mode = pulseBannerModeOf(stored)
    if (/^[a-z0-9_]{1,25}$/.test(login) && mode) out[login] = mode
  }
  return out
}

export async function getPulseBannerChannels(): Promise<PulseBannerChannels> {
  const stored = await syncStorageGet(PULSE_BANNER_CHANNELS_KEY)
  return normalizePulseBannerChannels(stored[PULSE_BANNER_CHANNELS_KEY])
}

/** Keep `mode` for `login`, or forget that channel's style with null. The newest channel is kept when the cap is reached. */
export async function setPulseBannerChannel(login: string, mode: PulseBannerMode | null): Promise<PulseBannerChannels> {
  const current = await getPulseBannerChannels()
  delete current[login]
  const next = normalizePulseBannerChannels(mode ? { [login]: mode, ...current } : current)
  await syncStorageSet({ [PULSE_BANNER_CHANNELS_KEY]: next })
  return next
}

/**
 * A Supporter's spike emote per channel: when that emote leads a chat spike
 * there, the header plays the celebration. Synced, capped like the
 * per-channel style, and only an emote's name is kept.
 */
export const PULSE_SPIKE_EMOTES_KEY = 'pulseSpikeEmotes'
export type SpikeCelebration = 'rain' | 'burst' | 'glow'
export interface SpikeEmotePick { emote: string; kind: SpikeCelebration }
export type PulseSpikeEmotes = Record<string, SpikeEmotePick>

export function normalizePulseSpikeEmotes(value: unknown): PulseSpikeEmotes {
  const out: PulseSpikeEmotes = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [login, pick] of Object.entries(value as Record<string, unknown>)) {
    if (Object.keys(out).length === MAX_PULSE_BANNER_CHANNELS) break
    const { emote, kind } = (pick ?? {}) as Record<string, unknown>
    if (/^[a-z0-9_]{1,25}$/.test(login) && typeof emote === 'string' && emote.trim() && emote.length <= 40 && (kind === 'rain' || kind === 'burst' || kind === 'glow')) out[login] = { emote: emote.trim(), kind }
  }
  return out
}

export async function getPulseSpikeEmotes(): Promise<PulseSpikeEmotes> {
  const stored = await syncStorageGet(PULSE_SPIKE_EMOTES_KEY)
  return normalizePulseSpikeEmotes(stored[PULSE_SPIKE_EMOTES_KEY])
}

/** Keep `pick` for `login`, or forget it with null. The newest channel is kept when the cap is reached. */
export async function setPulseSpikeEmote(login: string, pick: SpikeEmotePick | null): Promise<PulseSpikeEmotes> {
  const current = await getPulseSpikeEmotes()
  delete current[login]
  const next = normalizePulseSpikeEmotes(pick ? { [login]: pick, ...current } : current)
  await syncStorageSet({ [PULSE_SPIKE_EMOTES_KEY]: next })
  return next
}

/**
 * The chat spikes this person was there for, per channel, for its latest
 * stream only. Kept on this computer and never sent: the recap reads it back
 * as "You were there for 4 spikes, 2 led by KEKW." `last` is the newest
 * spike's start, so a header drawn twice counts a spike once.
 */
export const SPIKE_TALLY_KEY = 'pulseSpikeTally'
export interface SpikeTally { stream: string; spikes: number; led: Record<string, number>; last: number }

function normalizeSpikeTallies(value: unknown): Record<string, SpikeTally> {
  const out: Record<string, SpikeTally> = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [login, tally] of Object.entries(value as Record<string, unknown>)) {
    const { stream, spikes, led, last } = (tally ?? {}) as Record<string, unknown>
    if (!/^[a-z0-9_]{1,25}$/.test(login) || typeof stream !== 'string' || typeof spikes !== 'number' || typeof last !== 'number' || !led || typeof led !== 'object') continue
    out[login] = { stream, spikes, led: Object.fromEntries(Object.entries(led).filter(([, n]) => typeof n === 'number').slice(0, 20)) as Record<string, number>, last }
  }
  return out
}

export async function getSpikeTally(login: string): Promise<SpikeTally | undefined> {
  const stored = await localStorageGet(SPIKE_TALLY_KEY)
  return normalizeSpikeTallies(stored[SPIKE_TALLY_KEY])[login]
}

/** A private window shares storage.local with the normal one: what is watched there is never saved (as the emote save and My Moments do). */
const privateWindow = (): boolean => !!globalThis.chrome?.extension?.inIncognitoContext

/** Count one spike on `login`'s stream `stream`; a new stream starts the count again. Keeps the 30 newest channels. Never in a private window. */
export async function addSpikeTally(login: string, stream: string, at: number, leader?: string): Promise<void> {
  if (privateWindow()) return
  const stored = await localStorageGet(SPIKE_TALLY_KEY)
  const all = normalizeSpikeTallies(stored[SPIKE_TALLY_KEY])
  const kept = all[login]?.stream === stream ? all[login] : { stream, spikes: 0, led: {}, last: 0 }
  if (kept.last >= at) return
  const led = leader ? { ...kept.led, [leader]: (kept.led[leader] ?? 0) + 1 } : kept.led
  all[login] = { stream, spikes: kept.spikes + 1, led, last: at }
  const newest = Object.entries(all).sort(([, a], [, b]) => b.last - a.last).slice(0, 30)
  await localStorageSet({ [SPIKE_TALLY_KEY]: Object.fromEntries(newest) })
}

/**
 * The live panel's movable islands, top first as the panel draws them by
 * default. Following (`follows`) draws only in a build that can connect Twitch.
 * The last five are the Add sheet's extras (★I2-I6, from
 * content/islands.js): they start off the panel until the viewer adds one.
 */
export const PANEL_ISLANDS = ['follows', 'now', 'chart', 'moments', 'clips', 'streams', 'usual', 'range', 'last', 'rising', 'calendar'] as const
export type PanelIsland = (typeof PANEL_ISLANDS)[number]
export const OPTIONAL_ISLANDS: readonly PanelIsland[] = PANEL_ISLANDS.slice(6)
/**
 * How the viewer arranged the live panel's islands (W1 hold to move): every
 * island in its order, and the ones they removed. Kept on this computer only.
 * Stream activity (`chart`) is never removed: moments from every island open on it.
 */
export type PanelLayout = { order: PanelIsland[]; removed: PanelIsland[] }
export const PANEL_LAYOUT_KEY = 'panelLayout'

/**
 * Unknown and repeated islands drop out; ones an older layout lacks join at the
 * end, in the default order, and an extra it lacks starts off the panel. Right now joins
 * just above Stream activity, and Following above the two.
 */
export function normalizePanelLayout(value: unknown): PanelLayout {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const known = (list: unknown): PanelIsland[] => (Array.isArray(list) ? [...new Set<unknown>(list)] : [])
    .filter((id): id is PanelIsland => (PANEL_ISLANDS as readonly unknown[]).includes(id))
  const order = known(raw.order)
  // Right now belongs straight above Stream activity: floating below the video they share a row.
  if (!order.includes('now') && order.includes('chart')) order.splice(order.indexOf('chart'), 0, 'now')
  if (!order.includes('follows')) {
    const chart = Math.max(0, order.indexOf('chart'))
    order.splice(order[chart - 1] === 'now' ? chart - 1 : chart, 0, 'follows')
  }
  return {
    order: [...new Set([...order, ...PANEL_ISLANDS])],
    removed: [...new Set([...known(raw.removed), ...OPTIONAL_ISLANDS.filter(id => !order.includes(id))])].filter(id => id !== 'chart'),
  }
}

export async function getPanelLayout(): Promise<PanelLayout> {
  return normalizePanelLayout((await localStorageGet(PANEL_LAYOUT_KEY))[PANEL_LAYOUT_KEY])
}

export async function setPanelLayout(layout: PanelLayout): Promise<void> {
  await localStorageSet({ [PANEL_LAYOUT_KEY]: normalizePanelLayout(layout) })
}

// ---- The top of the panel (C1 pick in place), kept on this computer like the layout above ----

export type { PanelTop, TopWidget }
export const PANEL_TOP_KEY = 'panelTop'

/** Chat right now on the left, Top emote now on the right, until a pick is saved (Aron, 2 Dec). */
export const DEFAULT_TOP: readonly TopWidget[] = ['chatnow', 'topnow']

/**
 * ★T1 (8 Dec): a saved widget that was folded into another moves to it, with the
 * folded one's view open. A Map, so a saved id can never match an object key.
 */
const FOLDED_TOP = new Map<unknown, [TopWidget, { sofar?: true; across?: AcrossTab }]>([
  ['sofar', ['top', { sofar: true }]],
  ['game', ['games', {}]],
  ['streamers', ['across', { across: 'following' }]],
  ['also', ['across', { across: 'game' }]],
])
/** Cut in ★T1: a saved pick holding one of these shows the default pair instead. Chant is now a line, not a widget. */
const CUT_TOP = new Set<unknown>(['line', 'viewers', 'vchange', 'pace', 'emin', 'spikes', 'clock', 'chant'])

/** The default top, moving, unless a valid pick was saved. Ids this build doesn't know are dropped. */
export function normalizePanelTop(value: unknown): PanelTop {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const saved: unknown[] = Array.isArray(raw.pick) ? raw.pick : []
  let sofar = raw.sofar === true
  let across = (ACROSS_TABS as readonly unknown[]).includes(raw.across) ? (raw.across as AcrossTab) : undefined
  const list = (saved.some(id => CUT_TOP.has(id)) ? [] : saved)
    .map(id => {
      const folded = FOLDED_TOP.get(id)
      if (!folded) return id
      sofar ||= folded[1].sofar === true
      across ??= folded[1].across
      return folded[0]
    })
    .filter(id => ([...TOP_WIDE, ...TOP_SMALL] as readonly unknown[]).includes(id))
  const wide = (TOP_WIDE as readonly unknown[]).includes(list[0]) ? [list[0] as TopWidget] : []
  const small = [...new Set(list)].filter((id): id is TopWidget => (TOP_SMALL as readonly unknown[]).includes(id)).slice(0, 2)
  return { pick: wide.length ? wide : small.length ? small : [...DEFAULT_TOP], still: raw.still === true, sofar, across: across ?? 'following' }
}

export async function getPanelTop(): Promise<PanelTop> {
  return normalizePanelTop((await localStorageGet(PANEL_TOP_KEY))[PANEL_TOP_KEY])
}

export async function setPanelTop(top: PanelTop): Promise<void> {
  await localStorageSet({ [PANEL_TOP_KEY]: normalizePanelTop(top) })
}

// ---- end of the top of the panel ----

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

/** Channels with cached Pulse data. One channel keeps a key per window, and one per stream too (setSessionPulse). */
export async function countSessionPulseEntries(): Promise<number> {
  const stored = await sessionStorageGet(null)
  return new Set(Object.keys(stored).filter(key => key.startsWith('pulse:')).map(key => key.split(':')[1])).size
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
  const entry = (identityKey ? stored[identityKey] ?? stored[genericKey] : stored[genericKey]) as PulseCacheEntry | PulseCacheRef | undefined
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
  if (!('ref' in entry)) return entry
  // The channel's key points at its stream's copy. When that copy was evicted
  // (or was the identity key, already found missing), the pointer goes too.
  const target = entry.ref === identityKey ? undefined
    : (await sessionStorageGet(entry.ref))[entry.ref] as PulseCacheEntry | undefined
  if (target) return target
  await sessionStorageRemove(genericKey)
  return null
}

export async function setSessionPulse(login: string, entry: PulseCacheEntry): Promise<void> {
  const channelKey = pulseSessionKey(login, entry.window)
  const streamId = String(entry.streamId ?? '').trim()
  if (!streamId) {
    await sessionStorageSet({ [channelKey]: entry })
    return
  }
  // One copy of the payload, under the stream's key; the channel's key points at it.
  const streamKey = pulseSessionKey(login, entry.window, streamId)
  const ref: PulseCacheRef = { ref: streamKey, fetchedAt: entry.fetchedAt, window: entry.window, streamId: entry.streamId }
  await sessionStorageSet({ [streamKey]: entry, [channelKey]: ref })
}

/** The channel's cache key when its payload sits under the stream's key. */
interface PulseCacheRef {
  ref: string
  fetchedAt: number
  window: PulseCacheWindow
  streamId: string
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

const NEW_MOMENTS_KEY = 'pulseNewMoments'
const NEW_MOMENTS_MAX_CHANNELS = 50

/**
 * Where a live channel's "new" count starts: its broadcast, the stream position
 * Pulse was last open at (null after a missed poll), and when that was set.
 */
export interface NewMomentsMark {
  streamId: string
  lastSeenOffsetSeconds: number | null
  lastOpenedAtMs: number
}

async function newMomentsMarks(): Promise<Record<string, NewMomentsMark>> {
  const marks = (await localStorageGet(NEW_MOMENTS_KEY))[NEW_MOMENTS_KEY]
  return marks && typeof marks === 'object' ? marks as Record<string, NewMomentsMark> : {}
}

export async function getNewMomentsMark(login: string): Promise<NewMomentsMark | null> {
  const mark = (await newMomentsMarks())[login]
  return typeof mark?.streamId === 'string' ? mark : null
}

/** Saves a channel's mark, keeping the 50 channels set most recently. Never in a private window. */
export async function setNewMomentsMark(login: string, mark: NewMomentsMark): Promise<void> {
  if (privateWindow()) return
  const marks = { ...(await newMomentsMarks()), [login]: mark }
  const kept = Object.keys(marks)
    .sort((a, b) => (marks[b].lastOpenedAtMs || 0) - (marks[a].lastOpenedAtMs || 0))
    .slice(0, NEW_MOMENTS_MAX_CHANNELS)
  await localStorageSet({ [NEW_MOMENTS_KEY]: Object.fromEntries(kept.map(key => [key, marks[key]])) })
}

/** Settings → Chart (src/ui/chartLook.ts draws it). Custom colours are stored as drawn, after the contrast guard. */
export const CHART_LOOK_KEY = 'chartLook'
export type ChartColours = 'today' | 'cash' | 'signal' | 'colorblind' | 'mono' | 'custom'
export type ChartStyle = 'lines' | 'areas' | 'bars' | 'both'
export type ChartWeight = 'thin' | 'regular' | 'bold'
/** Three lines together, or one at a time with a tab for each (content/one-line.js). */
export type ChartView = 'three' | 'one'
export interface ChartLook {
  graph: ChartView
  /** The line the single graph shows. */
  lane: 'chat' | 'emotes' | 'viewers'
  colours: ChartColours
  /** Chat, emotes, viewers. */
  custom: [string, string, string]
  style: ChartStyle
  weight: ChartWeight
  dim: boolean
  gameLine: boolean
  grid: boolean
}
/** Today's chart. Custom starts from today's colours. */
export const DEFAULT_CHART_LOOK: ChartLook = {
  graph: 'three',
  lane: 'chat',
  colours: 'today',
  custom: ['#c4b5fd', '#34d399', '#22d3ee'],
  style: 'lines',
  weight: 'regular',
  dim: false,
  gameLine: true,
  grid: true,
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? value as T : fallback
}

/** Anything stored becomes a look the chart can draw; a colour must be #rrggbb, since it goes into a stylesheet. */
export function normalizeChartLook(value: unknown): ChartLook {
  const stored = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof ChartLook, unknown>>
  const base = DEFAULT_CHART_LOOK
  const custom = Array.isArray(stored.custom) ? stored.custom : []
  const flag = (key: 'dim' | 'gameLine' | 'grid') => typeof stored[key] === 'boolean' ? stored[key] as boolean : base[key]
  return {
    graph: oneOf(stored.graph, ['three', 'one'], base.graph),
    lane: oneOf(stored.lane, ['chat', 'emotes', 'viewers'], base.lane),
    colours: oneOf(stored.colours, ['today', 'cash', 'signal', 'colorblind', 'mono', 'custom'], base.colours),
    custom: base.custom.map((colour, index) => {
      const next = custom[index]
      return typeof next === 'string' && /^#[0-9a-f]{6}$/i.test(next) ? next.toLowerCase() : colour
    }) as ChartLook['custom'],
    style: oneOf(stored.style, ['lines', 'areas', 'bars', 'both'], base.style),
    weight: oneOf(stored.weight, ['thin', 'regular', 'bold'], base.weight),
    dim: flag('dim'),
    gameLine: flag('gameLine'),
    grid: flag('grid'),
  }
}

export async function getChartLook(): Promise<ChartLook> {
  return normalizeChartLook((await syncStorageGet(CHART_LOOK_KEY))[CHART_LOOK_KEY])
}

export async function setChartLook(look: ChartLook): Promise<void> {
  await syncStorageSet({ [CHART_LOOK_KEY]: normalizeChartLook(look) })
}

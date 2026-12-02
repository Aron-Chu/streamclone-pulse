import { readPrivateRecord, writePrivateRecord } from './privateExtensionStorage.ts'
import { normalizeLogin } from '../shared/login.ts'
import {
  normalizeProtectSyncStorageState,
  setProtectSyncState,
  type ProtectSyncStorageState,
} from '../shared/storage.ts'
import { getWatchlist, normalizeWatchlist, setWatchlist } from '../shared/watchlist.ts'

export const TRUSTED_WATCHLIST_INTENT_KEY = 'trustedWatchlistIntent:v1'

export interface TrustedWatchlistIntentRecord {
  version: 1
  channels: string[]
  /**
   * Channels migrated once from pre-upgrade chrome.storage.sync that have neither
   * been confirmed by the backend nor explicitly chosen via an extension page.
   * Kept in `channels` so users can still see them, but never auto-POSTed.
   */
  unconfirmedLegacy: string[]
  syncState: ProtectSyncStorageState
}

function emptySyncState(): ProtectSyncStorageState {
  return { serverConfirmed: [], tombstones: [], channels: {} }
}

function cloneSyncState(state: ProtectSyncStorageState): ProtectSyncStorageState {
  const channels: ProtectSyncStorageState['channels'] = {}
  for (const [login, status] of Object.entries(state.channels)) {
    channels[login] = { ...status }
  }
  return {
    ...(state.principalId ? { principalId: state.principalId } : {}),
    serverConfirmed: [...state.serverConfirmed],
    tombstones: [...state.tombstones],
    channels,
  }
}

function cloneRecord(record: TrustedWatchlistIntentRecord): TrustedWatchlistIntentRecord {
  return {
    version: 1,
    channels: [...record.channels],
    unconfirmedLegacy: [...record.unconfirmedLegacy],
    syncState: cloneSyncState(record.syncState),
  }
}

export function normalizeTrustedWatchlistIntentRecord(value: unknown): TrustedWatchlistIntentRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { version: 1, channels: [], unconfirmedLegacy: [], syncState: emptySyncState() }
  }
  const raw = value as Record<string, unknown>
  if (raw.version !== 1) {
    return { version: 1, channels: [], unconfirmedLegacy: [], syncState: emptySyncState() }
  }
  const channels = normalizeWatchlist(raw.channels)
  const syncState = normalizeProtectSyncStorageState(raw.syncState)
  const channelSet = new Set(channels)
  const unconfirmedLegacy = normalizeWatchlist(raw.unconfirmedLegacy).filter(login => channelSet.has(login))
  // A channel currently intended to be protected cannot simultaneously carry a removal tombstone.
  syncState.tombstones = syncState.tombstones.filter(login => !channelSet.has(login))
  return { version: 1, channels, unconfirmedLegacy, syncState }
}

export function resetTrustedProtectPrincipalIfChanged(
  record: TrustedWatchlistIntentRecord,
  principalId: string | undefined,
): void {
  const state = record.syncState
  if (state.principalId === principalId) return
  state.principalId = principalId
  state.serverConfirmed = []
  const unconfirmed = new Set(record.unconfirmedLegacy)
  for (const login of record.channels) {
    if (unconfirmed.has(login)) {
      delete state.channels[login]
      continue
    }
    state.channels[login] = {
      state: 'pending',
      operation: 'add',
      updatedAt: Date.now(),
    }
  }
}

// Serialize all private intent reads, one-time legacy migration, and updates so
// overlapping startup syncs and options-page mutations cannot race or clobber intent.
let pending: Promise<unknown> = Promise.resolve()
let reportedStorageError = false

function withWatchlistStore<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation)
  pending = result.then(
    () => { reportedStorageError = false },
    () => {
      if (!reportedStorageError) console.warn('watchlist_intent_storage_unavailable')
      reportedStorageError = true
    },
  )
  return result
}

async function readOrMigrateRecord(): Promise<TrustedWatchlistIntentRecord> {
  const stored = await readPrivateRecord(TRUSTED_WATCHLIST_INTENT_KEY)
  if (stored !== undefined) {
    return normalizeTrustedWatchlistIntentRecord(stored)
  }
  // One-time migration for existing users upgrading from storage.sync-only watchlists.
  // Never import tombstones from untrusted storage.local; once this private record is
  // persisted, later content-script writes to storage.sync/local are never re-imported.
  // Preserve every migrated channel in `channels` so users can still see it, but mark
  // all migrated entries in `unconfirmedLegacy` so legacy-only channels are never
  // auto-added to the backend without either server confirmation or an explicit choice.
  // Do not swallow a storage.sync read failure here: sealing an empty record on a
  // transient read error would drop an existing user's saved list permanently.
  const legacyChannels = normalizeWatchlist(await getWatchlist())
  const migrated: TrustedWatchlistIntentRecord = {
    version: 1,
    channels: legacyChannels,
    unconfirmedLegacy: [...legacyChannels],
    syncState: emptySyncState(),
  }
  await writePrivateRecord(TRUSTED_WATCHLIST_INTENT_KEY, migrated)
  return cloneRecord(migrated)
}

async function mirrorProtectSyncStateBestEffort(syncState: ProtectSyncStorageState): Promise<void> {
  await setProtectSyncState(syncState).catch(() => undefined)
}

async function mirrorWatchlistChannelsBestEffort(channels: string[]): Promise<void> {
  await setWatchlist(channels).catch(() => undefined)
}

/**
 * Loads the worker-owned watchlist intent and sync state from extension-origin
 * IndexedDB, running one-time legacy migration from chrome.storage.sync if needed.
 * Returns null (fail-closed) when private storage is unavailable.
 */
export async function loadTrustedWatchlist(): Promise<TrustedWatchlistIntentRecord | null> {
  try {
    return await withWatchlistStore(readOrMigrateRecord)
  } catch {
    return null
  }
}

/**
 * Atomically updates the worker-owned watchlist intent record in extension-origin
 * IndexedDB and mirrors protectSyncState (and optionally channels) best-effort.
 */
export async function updateTrustedWatchlist<T>(
  mutator: (record: TrustedWatchlistIntentRecord) => T,
  options?: { mirrorChannels?: boolean },
): Promise<{ record: TrustedWatchlistIntentRecord; value: T }> {
  return withWatchlistStore(async () => {
    const record = await readOrMigrateRecord()
    const value = mutator(record)
    const normalized = normalizeTrustedWatchlistIntentRecord(record)
    await writePrivateRecord(TRUSTED_WATCHLIST_INTENT_KEY, normalized)
    await mirrorProtectSyncStateBestEffort(normalized.syncState)
    if (options?.mirrorChannels) {
      await mirrorWatchlistChannelsBestEffort(normalized.channels)
    }
    return { record: cloneRecord(normalized), value }
  })
}

export async function recordTrustedWatchlistAdd(
  login: string,
  principalId?: string,
  hasPrincipal = false,
): Promise<{
  login: string
  record: TrustedWatchlistIntentRecord
  needsBackendAdd: boolean
  wasUnconfirmedLegacy: boolean
}> {
  const normalized = normalizeLogin(login)
  if (!normalized) {
    throw new Error('invalid_channel')
  }
  const { record, value } = await updateTrustedWatchlist(draft => {
    if (hasPrincipal) {
      resetTrustedProtectPrincipalIfChanged(draft, principalId)
    }
    const hadChannel = draft.channels.includes(normalized)
    const wasUnconfirmedLegacy = draft.unconfirmedLegacy.includes(normalized)
    if (!hadChannel) {
      draft.channels = normalizeWatchlist([...draft.channels, normalized])
    }
    draft.unconfirmedLegacy = draft.unconfirmedLegacy.filter(item => item !== normalized)
    draft.syncState.tombstones = draft.syncState.tombstones.filter(item => item !== normalized)
    const alreadyProtected = hadChannel
      && draft.syncState.serverConfirmed.includes(normalized)
      && draft.syncState.channels[normalized]?.state === 'protected'
    const needsBackendAdd = !alreadyProtected
    if (needsBackendAdd) {
      draft.syncState.channels[normalized] = {
        state: 'pending',
        operation: 'add',
        updatedAt: Date.now(),
      }
    }
    return { needsBackendAdd, wasUnconfirmedLegacy }
  }, { mirrorChannels: true })
  return {
    login: normalized,
    record,
    needsBackendAdd: value.needsBackendAdd,
    wasUnconfirmedLegacy: value.wasUnconfirmedLegacy,
  }
}

export async function recordTrustedWatchlistRemove(
  login: string,
  principalId?: string,
  hasPrincipal = false,
): Promise<{
  login: string | null
  record: TrustedWatchlistIntentRecord
  needsBackendRemove: boolean
}> {
  const normalized = normalizeLogin(login)
  if (!normalized) {
    const existing = await updateTrustedWatchlist(() => undefined)
    return { login: null, record: existing.record, needsBackendRemove: false }
  }
  const { record, value } = await updateTrustedWatchlist(draft => {
    if (hasPrincipal) {
      resetTrustedProtectPrincipalIfChanged(draft, principalId)
    }
    const hadChannel = draft.channels.includes(normalized)
    const wasConfirmed = draft.syncState.serverConfirmed.includes(normalized)
    const wasTombstoned = draft.syncState.tombstones.includes(normalized)
    const hadStatus = Boolean(draft.syncState.channels[normalized])
    draft.channels = draft.channels.filter(item => item !== normalized)
    draft.unconfirmedLegacy = draft.unconfirmedLegacy.filter(item => item !== normalized)
    const needsBackendRemove = hadChannel || wasConfirmed || wasTombstoned || hadStatus
    if (needsBackendRemove) {
      if (!draft.syncState.tombstones.includes(normalized)) {
        draft.syncState.tombstones = [...draft.syncState.tombstones, normalized].sort()
      }
      draft.syncState.channels[normalized] = {
        state: 'pending',
        operation: 'remove',
        updatedAt: Date.now(),
      }
    }
    return { needsBackendRemove }
  }, { mirrorChannels: true })
  return { login: normalized, record, needsBackendRemove: value.needsBackendRemove }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPrivateRecord, writePrivateRecord } from '../src/background/privateExtensionStorage.ts'

vi.mock('../src/background/privateExtensionStorage.ts', () => ({
  readPrivateRecord: vi.fn(),
  writePrivateRecord: vi.fn(),
}))

let syncStore: Record<string, unknown>
let localStore: Record<string, unknown>
let privateRecords: Map<string, unknown>
let syncGet: ReturnType<typeof vi.fn>
let syncSet: ReturnType<typeof vi.fn>
let localSet: ReturnType<typeof vi.fn>

const loadModule = () => import('../src/background/watchlistIntent.ts')

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  syncStore = { watchlist: ['ExistingChan'] }
  localStore = {
    protectSyncState: {
      serverConfirmed: [],
      tombstones: ['existingchan'],
      channels: {},
    },
  }
  privateRecords = new Map()
  vi.mocked(readPrivateRecord).mockImplementation(async key => privateRecords.get(key))
  vi.mocked(writePrivateRecord).mockImplementation(async (key, value) => { privateRecords.set(key, value) })
  syncGet = vi.fn(async (key: string) => ({ [key]: syncStore[key] }))
  syncSet = vi.fn(async (items: Record<string, unknown>) => { Object.assign(syncStore, items) })
  localSet = vi.fn(async (items: Record<string, unknown>) => { Object.assign(localStore, items) })
  vi.stubGlobal('chrome', {
    // Without a runtime id the shared storage helpers treat the extension context as gone
    // and skip chrome.storage.local writes entirely.
    runtime: { id: 'test-extension' },
    storage: {
      sync: { get: syncGet, set: syncSet },
      local: {
        get: vi.fn(async (key: string) => ({ [key]: localStore[key] })),
        set: localSet,
        remove: vi.fn(async (key: string) => { delete localStore[key] }),
      },
    },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('trusted watchlist intent storage', () => {
  it('migrates an existing saved watchlist once as unconfirmedLegacy, ignores untrusted local tombstones, and ignores later storage.sync tampering', async () => {
    const mod = await loadModule()
    const migrated = await mod.loadTrustedWatchlist()
    expect(migrated).toEqual({
      version: 1,
      channels: ['existingchan'],
      unconfirmedLegacy: ['existingchan'],
      syncState: { serverConfirmed: [], tombstones: [], channels: {} },
    })
    expect(syncGet).toHaveBeenCalledTimes(1)

    // Untrusted script mutates storage.sync and storage.local after migration.
    syncStore.watchlist = ['injectedchan']
    localStore.protectSyncState = { serverConfirmed: [], tombstones: ['existingchan'], channels: {} }

    vi.resetModules()
    const afterRestart = await (await loadModule()).loadTrustedWatchlist()
    expect(afterRestart).toEqual({
      version: 1,
      channels: ['existingchan'],
      unconfirmedLegacy: ['existingchan'],
      syncState: { serverConfirmed: [], tombstones: [], channels: {} },
    })
    // Never re-reads storage.sync once sealed in private IndexedDB.
    expect(syncGet).toHaveBeenCalledTimes(1)
  })

  it('promotes a preserved legacy-only channel out of unconfirmedLegacy when explicitly chosen', async () => {
    syncStore = { watchlist: ['confirmedchan', 'legacyonly'] }
    const mod = await loadModule()
    const loaded = await mod.loadTrustedWatchlist()
    expect(loaded?.channels).toEqual(['confirmedchan', 'legacyonly'])
    expect(loaded?.unconfirmedLegacy).toEqual(['confirmedchan', 'legacyonly'])

    const promoted = await mod.recordTrustedWatchlistAdd('legacyonly')
    expect(promoted.needsBackendAdd).toBe(true)
    expect(promoted.record.channels).toEqual(['confirmedchan', 'legacyonly'])
    expect(promoted.record.unconfirmedLegacy).toEqual(['confirmedchan'])
    expect(promoted.record.syncState.channels.legacyonly).toMatchObject({ state: 'pending', operation: 'add' })
  })

  it('does not seal an empty list if storage.sync fails transiently during first migration', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    syncGet.mockRejectedValueOnce(new Error('sync storage temporarily unavailable'))

    const mod = await loadModule()
    expect(await mod.loadTrustedWatchlist()).toBeNull()
    expect(privateRecords.size).toBe(0)

    const recovered = await mod.loadTrustedWatchlist()
    expect(recovered?.channels).toEqual(['existingchan'])
  })

  it('fails closed when private IndexedDB storage is unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(readPrivateRecord).mockRejectedValue(new Error('account_storage_unavailable'))

    const mod = await loadModule()
    expect(await mod.loadTrustedWatchlist()).toBeNull()
    expect(await mod.loadTrustedWatchlist()).toBeNull()
    expect(syncGet).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('watchlist_intent_storage_unavailable')
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('records legitimate add and remove intent in private storage even if storage mirrors fail', async () => {
    syncSet.mockRejectedValueOnce(new Error('sync quota'))
    localSet.mockRejectedValueOnce(new Error('local error'))

    const mod = await loadModule()
    const added = await mod.recordTrustedWatchlistAdd('GoodChan')
    expect(syncSet).toHaveBeenCalled()
    expect(localSet).toHaveBeenCalled()
    expect(added.needsBackendAdd).toBe(true)
    expect(added.record.channels).toEqual(['existingchan', 'goodchan'])
    expect(added.record.syncState.channels.goodchan).toMatchObject({ state: 'pending', operation: 'add' })

    const removed = await mod.recordTrustedWatchlistRemove('existingchan')
    expect(removed.needsBackendRemove).toBe(true)
    expect(removed.record.channels).toEqual(['goodchan'])
    expect(removed.record.syncState.tombstones).toEqual(['existingchan'])
    expect(removed.record.syncState.channels.existingchan).toMatchObject({ state: 'pending', operation: 'remove' })

    vi.resetModules()
    const reloaded = await (await loadModule()).loadTrustedWatchlist()
    expect(reloaded?.channels).toEqual(['goodchan'])
    expect(reloaded?.syncState.tombstones).toEqual(['existingchan'])
  })
})

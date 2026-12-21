import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PulseCacheEntry } from '../src/shared/storage'

type Storage = typeof import('../src/shared/storage')

describe('analytics session cache writes', () => {
  let stored: Record<string, unknown>
  let get: ReturnType<typeof vi.fn>
  let storage: Storage
  const entry = (streamId = 'stream1', fetchedAt = Date.now()): PulseCacheEntry => ({
    payload: { login: 'xqc', rollups: [] } as unknown as PulseCacheEntry['payload'],
    fetchedAt, window: 'full', streamId,
  })

  beforeEach(async () => {
    stored = { auth: 'preserve' }
    get = vi.fn(async (keys: string | string[] | null) => keys == null ? { ...stored }
      : Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => key in stored).map(key => [key, stored[key]])))
    vi.stubGlobal('chrome', {
      runtime: { id: 'test-extension' },
      storage: { sync: { get: vi.fn(async () => ({})) }, session: {
        get,
        getKeys: vi.fn(async () => Object.keys(stored)),
        set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(stored, items) }),
        remove: vi.fn(async (keys: string | string[]) => {
          for (const key of Array.isArray(keys) ? keys : [keys]) delete stored[key]
        }),
        getBytesInUse: vi.fn(async () => 1024),
      } },
    })
    vi.resetModules()
    storage = await import('../src/shared/storage')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('counts legacy payload copies even when their timestamps match, without getKeys', async () => {
    Reflect.deleteProperty(chrome.storage.session, 'getKeys')
    const at = Date.now() - 100
    for (let i = 0; i < 12; i++) {
      stored[`pulse:c${i}:full`] = entry('s', at)
      stored[`pulse:c${i}:full:s`] = entry('s', at)
    }
    await storage.setSessionPulse('fresh', entry())
    expect(Object.values(stored).filter(v => v && typeof v === 'object' && 'payload' in v)).toHaveLength(24)
    expect(await storage.getSessionPulse('fresh', 'full')).not.toBeNull()
  })

  it('counts a channel payload written at the same instant as a stream copy', async () => {
    const at = Date.now()
    for (let i = 0; i < 13; i++) {
      await storage.setSessionPulse(`c${i}`, entry('s', at))
      await storage.setSessionPulse(`c${i}`, entry('', at))
    }
    expect(Object.values(stored).filter(v => v && typeof v === 'object' && 'payload' in v)).toHaveLength(24)
  })

  it('reads back no cached payload on a poll when it wrote every cache key itself', async () => {
    await storage.setSessionPulse('xqc', entry())
    get.mockClear()
    for (let i = 0; i < 5; i++) await storage.setSessionPulse('xqc', entry())
    expect(get).not.toHaveBeenCalled()
  })

  it('reads back only cache keys written elsewhere, and still evicts them', async () => {
    await storage.setSessionPulse('xqc', entry())
    stored['coverage:old'] = { fetchedAt: Date.now() - 61_000 }
    get.mockClear()
    await storage.setSessionPulse('xqc', entry())
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith(['coverage:old'])
    expect(stored['coverage:old']).toBeUndefined()
    expect(stored.auth).toBe('preserve')
  })

  it('forgets keys removed elsewhere, so they never count against the 24-key cap', async () => {
    for (let i = 0; i < 12; i++) await storage.setSessionPulse(`channel${i}`, entry(`s${i}`))
    expect(Object.keys(stored).filter(key => key.startsWith('pulse:'))).toHaveLength(24)
    // The settings page clears the cache from its own context.
    for (const key of Object.keys(stored)) if (key.startsWith('pulse:')) delete stored[key]
    await storage.setSessionPulse('fresh', entry('f1'))
    await storage.setSessionPulse('fresh2', entry('f2'))
    expect(Object.keys(stored).filter(key => key.startsWith('pulse:')).sort())
      .toEqual(['pulse:fresh2:full', 'pulse:fresh2:full:f2', 'pulse:fresh:full', 'pulse:fresh:full:f1'])
  })

  it('still evicts the oldest of its own keys at the cap, with its channel pointer', async () => {
    const start = Date.now()
    for (let i = 0; i < 25; i++) await storage.setSessionPulse(`channel${i}`, entry(`s${i}`, start - 1000 + i))
    // 24 payloads, each with its channel's pointer; the pointers don't count toward the cap.
    expect(Object.keys(stored).filter(key => key.startsWith('pulse:'))).toHaveLength(48)
    expect(stored['pulse:channel0:full']).toBeUndefined()
    expect(stored['pulse:channel0:full:s0']).toBeUndefined()
    expect(stored['pulse:channel24:full']).toBeDefined()
  })

  it('never evicts a payload and keeps its pointer: every cached channel still reads back', async () => {
    const start = Date.now()
    for (let i = 0; i < 12; i++) await storage.setSessionPulse(`channel${i}`, entry(`s${i}`, start - 1000 + i))
    await storage.setSessionCoverage('other', { coverageTier: {}, fetchedAt: start } as Parameters<Storage['setSessionCoverage']>[1])
    for (let i = 0; i < 12; i++) expect(await storage.getSessionPulse(`channel${i}`, 'full')).not.toBeNull()
    expect(stored['coverage:other']).toBeDefined()
  })

  it('counts a payload with no stream id against the cap as before', async () => {
    const start = Date.now()
    for (let i = 0; i < 25; i++) await storage.setSessionPulse(`channel${i}`, entry('', start - 1000 + i))
    expect(Object.keys(stored).filter(key => key.startsWith('pulse:'))).toHaveLength(24)
    expect(stored['pulse:channel0:full']).toBeUndefined()
  })
})

describe('analytics session cache keeps one copy of a payload', () => {
  let stored: Record<string, unknown>
  let storage: Storage
  const entry = (streamId = 'stream1'): PulseCacheEntry => ({
    payload: { login: 'xqc', rollups: [{ minute: 1 }] } as unknown as PulseCacheEntry['payload'],
    fetchedAt: Date.now(), window: 'recent', streamId,
  })

  beforeEach(async () => {
    stored = {}
    vi.stubGlobal('chrome', {
      runtime: { id: 'test-extension' },
      storage: { session: {
        get: vi.fn(async (keys: string | string[] | null) => keys == null ? { ...stored }
          : Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => key in stored).map(key => [key, stored[key]]))),
        getKeys: vi.fn(async () => Object.keys(stored)),
        set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(stored, items) }),
        remove: vi.fn(async (keys: string | string[]) => {
          for (const key of Array.isArray(keys) ? keys : [keys]) delete stored[key]
        }),
        getBytesInUse: vi.fn(async () => 1024),
      } },
    })
    vi.resetModules()
    storage = await import('../src/shared/storage')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('stores the payload once, under the stream key', async () => {
    await storage.setSessionPulse('xqc', entry())
    const payloads = Object.values(stored).filter(value => (value as { payload?: unknown }).payload)
    expect(payloads).toHaveLength(1)
    expect(stored['pulse:xqc:recent:stream1']).toMatchObject({ streamId: 'stream1' })
    expect(stored['pulse:xqc:recent']).toEqual({ ref: 'pulse:xqc:recent:stream1', fetchedAt: expect.any(Number), window: 'recent', streamId: 'stream1' })
  })

  it('answers channel and stream reads with the same entry', async () => {
    const written = entry()
    await storage.setSessionPulse('xqc', written)
    expect(await storage.getSessionPulse('xqc', 'recent')).toEqual(written)
    expect(await storage.getSessionPulse('xqc', 'recent', 'stream1')).toEqual(written)
    expect(await storage.getSessionPulse('xqc', 'recent', 'other')).toBeNull()
  })

  it('drops a channel pointer whose stream copy was evicted', async () => {
    await storage.setSessionPulse('xqc', entry())
    delete stored['pulse:xqc:recent:stream1']
    expect(await storage.getSessionPulse('xqc', 'recent')).toBeNull()
    expect(stored['pulse:xqc:recent']).toBeUndefined()
    expect(await storage.getSessionPulse('xqc', 'recent', 'stream1')).toBeNull()
  })

  it('still keeps a payload with no stream id under the channel key', async () => {
    const written = { ...entry(), streamId: '' }
    await storage.setSessionPulse('xqc', written)
    expect(stored['pulse:xqc:recent']).toEqual(written)
    expect(await storage.getSessionPulse('xqc', 'recent')).toEqual(written)
  })
})

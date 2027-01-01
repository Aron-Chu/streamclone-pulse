import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { personalTransaction, recordWatched, emptyPersonalData, type PersonalData } from '../src/background/myMomentsStore.ts'
import type { LibraryMoment } from '../src/ui/library/model.ts'
import { memoryIndexedDb } from './helpers/memoryIndexedDb.ts'

/** A watch past its chosen window leaves this browser's storage, not only the page. */
const SCOPE = 'https://api.streampulse.stream|local'
const DAY = 86_400_000
const NOW = Date.parse('2026-12-26T12:00:00Z')
let db: ReturnType<typeof memoryIndexedDb>
const stored = () => db.stored.get(SCOPE) as PersonalData
const reference = (offsetSeconds: number): LibraryMoment => ({ id: `xqc:123456:${offsetSeconds}`, channel: 'xqc', title: 'Comeback', vodId: '1234567890', streamId: '123456', offsetSeconds, availability: 'available', note: '' })
const watch = (offsetSeconds: number, at: number, days: 7 | 30 | 90 = 7): LibraryMoment => ({ ...reference(offsetSeconds), jumpedAt: at, historyExpiresAt: at + days * DAY })
const seed = (history: LibraryMoment[], extra: Partial<PersonalData> = {}) => db.stored.set(SCOPE, { ...emptyPersonalData(), epoch: 5, preferences: { captureHistory: true, retentionDays: 7 }, history, ...extra })

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); db = memoryIndexedDb(); vi.stubGlobal('indexedDB', db.indexedDB) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('expired watches leave storage', () => {
  it('the first read after expiry removes the old watch and keeps everything else', async () => {
    const bookmarks = [{ id: 'local:1', login: 'xqc', offsetSeconds: 1234, label: 'kept', notes: '', source: 'extension' as const, streamId: '123456', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }]
    seed([watch(1234, NOW - 8 * DAY), watch(1800, NOW - DAY)], { bookmarks, notes: { 'local:1': 'my note' } } as Partial<PersonalData>)
    const before = stored()
    expect((await personalTransaction(SCOPE)).history.map(m => m.offsetSeconds)).toEqual([1800])
    expect(stored()).toEqual({ ...before, history: [before.history[1]] })
  })

  it.each([7, 30, 90] as const)('keeps a %i-day watch until its exact last millisecond', async days => {
    seed([watch(100, NOW - days * DAY, days), watch(200, NOW - DAY, days)])
    vi.setSystemTime(NOW - 1)
    expect((await personalTransaction(SCOPE)).history).toHaveLength(2)
    expect(stored().history).toHaveLength(2)
    vi.setSystemTime(NOW)
    await personalTransaction(SCOPE)
    expect(stored().history.map(m => m.offsetSeconds)).toEqual([200])
  })

  it('writes nothing while no watch has expired', async () => {
    seed([watch(100, NOW - DAY)])
    await personalTransaction(SCOPE)
    await personalTransaction('https://api.streampulse.stream|account:none')
    expect(db.puts).toEqual([])
    // The same count sees a write once there is one to make.
    vi.setSystemTime(NOW + 7 * DAY)
    await personalTransaction(SCOPE)
    expect(db.puts).toEqual([SCOPE])
  })

  it('a watch and a settings change made between the read and the removal both stay', async () => {
    seed([watch(100, NOW - 8 * DAY), watch(200, NOW - DAY)])
    let first = true
    db.control.beforeWrite = async () => {
      if (!first) return
      first = false
      const now = stored()
      db.stored.set(SCOPE, { ...now, preferences: { captureHistory: true, retentionDays: 30 }, history: [...now.history, watch(300, NOW)] })
    }
    const read = await personalTransaction(SCOPE)
    expect(stored().history.map(m => m.offsetSeconds)).toEqual([200, 300])
    expect(stored().preferences.retentionDays).toBe(30)
    expect(read.history.map(m => m.offsetSeconds)).toEqual([200, 300])
  })

  it('a concurrent save is not undone by the removal', async () => {
    seed([watch(100, NOW - 8 * DAY), watch(200, NOW - DAY)])
    await Promise.all([personalTransaction(SCOPE), personalTransaction(SCOPE, data => recordWatched(data, reference(300), 5, NOW)), personalTransaction(SCOPE)])
    expect(stored().history.map(m => m.offsetSeconds)).toEqual([200, 300])
  })

  it('when storage refuses the write, the watch is still not shown and the next read removes it', async () => {
    seed([watch(100, NOW - 8 * DAY), watch(200, NOW - DAY)])
    db.control.failWrites = true
    expect((await personalTransaction(SCOPE)).history.map(m => m.offsetSeconds)).toEqual([200])
    expect(stored().history).toHaveLength(2)
    // A change the viewer asked for still says it failed.
    await expect(personalTransaction(SCOPE, data => ({ ...data, notes: { a: 'b' } }))).rejects.toThrow('QuotaExceededError')
    db.control.failWrites = false
    await personalTransaction(SCOPE)
    expect(stored().history.map(m => m.offsetSeconds)).toEqual([200])
  })

  it('storage over its allowance still loses an expired watch, and still refuses more', async () => {
    seed([watch(100, NOW - 8 * DAY), watch(200, NOW - DAY)], { notes: { big: 'x'.repeat(2 * 1048576) } } as Partial<PersonalData>)
    expect((await personalTransaction(SCOPE)).history.map(m => m.offsetSeconds)).toEqual([200])
    expect(stored().history.map(m => m.offsetSeconds)).toEqual([200])
    await expect(personalTransaction(SCOPE, data => ({ ...data, notes: { ...data.notes, a: 'b' } }))).rejects.toThrow('allowance reached')
  })

  it('keeps the newest 1,000 watches in storage as well as in the list', async () => {
    seed(Array.from({ length: 1000 }, (_, index) => watch(index, NOW - DAY + index)))
    await personalTransaction(SCOPE, data => recordWatched(data, reference(5000), 5, NOW))
    expect(stored().history).toHaveLength(1000)
    expect(stored().history[0].offsetSeconds).toBe(1)
    expect(stored().history.at(-1)!.offsetSeconds).toBe(5000)
    // The oldest left a week before its time was up: the cap is the earlier limit.
    expect(stored().history.some(m => m.offsetSeconds === 0)).toBe(false)
  })

  const queue = (keys: string[], enabled = true) => ({ accountSync: { enabled, available: true, revision: 2, pending: keys } }) as Partial<PersonalData>
  const key = (offsetSeconds: number) => `xqc:123456:${offsetSeconds}`
  it.each([
    ['its watch expired', [watch(100, NOW - 8 * DAY), watch(200, NOW - DAY)], [key(100), key(200)], true, [key(200)]],
    ['an older version had already removed its watch', [watch(200, NOW - DAY)], [key(100), key(200)], true, [key(200)]],
    ['sync is off', [watch(200, NOW - DAY)], [key(200)], false, []],
  ] as const)('a queued name goes from storage once %s, with no network', async (_when, history, pending, enabled, left) => {
    seed([...history], queue([...pending], enabled))
    await personalTransaction(SCOPE)
    expect(stored().accountSync?.pending).toEqual(left)
    expect(JSON.stringify(stored())).not.toContain(key(100))
  })

  it('the cap takes the queued name of the watch it removes, also for watches of the same instant', async () => {
    seed(Array.from({ length: 1000 }, (_, index) => watch(index, NOW - DAY)), queue(Array.from({ length: 1000 }, (_, index) => key(index))))
    await personalTransaction(SCOPE, data => recordWatched(data, reference(5000), 5, NOW))
    await personalTransaction(SCOPE)
    expect(stored().history.map(m => m.offsetSeconds)).toEqual([...Array.from({ length: 999 }, (_, index) => index + 1), 5000])
    expect(stored().accountSync?.pending).toEqual(stored().history.map(m => key(m.offsetSeconds!)))
  })

  it('watching the same second again replaces the entry, its time and its place in the queue', async () => {
    seed([watch(100, NOW - 6 * DAY), watch(200, NOW - DAY)], queue([key(100), key(200)]))
    await personalTransaction(SCOPE, data => recordWatched(data, reference(100), 5, NOW))
    expect(stored().history.map(m => [m.offsetSeconds, m.jumpedAt])).toEqual([[200, NOW - DAY], [100, NOW]])
    expect(stored().accountSync?.pending).toEqual([key(200), key(100)])
    vi.setSystemTime(NOW + 2 * DAY)
    await personalTransaction(SCOPE)
    expect(stored().history.map(m => m.offsetSeconds)).toEqual([200, 100])
  })
})

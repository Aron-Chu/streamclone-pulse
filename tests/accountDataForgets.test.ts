import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SupporterAccountCoordinator } from '../src/background/supporterAccount.ts'
import { emptyPersonalData, type PersonalData } from '../src/background/myMomentsStore.ts'

/**
 * Signing out deletes this browser's copy of the account's watched history,
 * notes and pictures, even when the worker stops half way or storage is busy:
 * what is owed is written down before the sign-in is cleared, and nothing the
 * same account sees after signing in again was watched before. A restarted
 * worker is a fresh copy of every module on the same storage.
 */
const root = 'https://api.streampulse.stream'
const accountId = '22222222-2222-4222-8222-222222222222'
const scope = `${root}|account:${accountId}`
const KEY = 'account-data-forgets-v1'
const f = vi.hoisted(() => ({ coordinator: null as unknown as SupporterAccountCoordinator, forget: undefined as undefined | ((id: string) => void),
  data: new Map<string, PersonalData>(), records: new Map<string, unknown>(), pictures: new Map<string, { key: string; scope: string; identity: string }>(),
  history: vi.fn(), deleting: undefined as undefined | (() => void), picturesBroken: false }))
vi.mock('../src/background/privateExtensionStorage.ts', () => ({
  readPrivateRecord: async (key: string) => f.records.get(key),
  writePrivateRecord: async (key: string, value: unknown) => { if (value == null) f.records.delete(key); else f.records.set(key, value) },
}))
vi.mock('../src/background/supporterAccountRuntime.ts', () => ({ bindAccountDataForget: (forget: (id: string) => void) => { f.forget = forget }, supporterAccount: {
  run: (action: 'status') => f.coordinator.run(action), localAccountId: () => f.coordinator.localAccountId(), isInstallationIdentity: async () => false } }))
vi.mock('../src/background/api.ts', () => ({ fetchPulseBookmarks: async () => ({ items: [] }), createPulseBookmark: vi.fn(), deletePulseBookmark: vi.fn(), accountHistoryRequest: f.history }))
vi.mock('../src/shared/storage.ts', async original => ({ ...await original<object>(), getBackendUrl: async () => root }))
vi.mock('../src/background/myMomentsStore.ts', async original => ({ ...await original<object>(),
  personalTransaction: async (key: string, update?: (value: PersonalData) => PersonalData) => {
    const value = f.data.get(key) ?? emptyPersonalData()
    if (!update) return value
    const next = update(value); f.data.set(key, next); return next
  },
  deletePersonal: async (key: string) => { f.deleting?.(); f.data.delete(key) } }))
vi.mock('../src/shared/momentPictureStore.ts', async original => {
  const real = await original<typeof import('../src/shared/momentPictureStore.ts')>()
  return { ...real, momentPictures: new real.MomentPictureStore({
    all: async () => { if (f.picturesBroken) throw new Error('Local storage unavailable'); return [...f.pictures.values()] as never },
    get: async key => f.pictures.get(key) as never,
    put: async picture => { f.pictures.set(picture.key, picture) },
    remove: async keys => { for (const key of keys) f.pictures.delete(key) },
  }) }
})
let stored: unknown
let request: ReturnType<typeof vi.fn>
const credentials = () => ({ kind: 'linked', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), accountId, deviceId: '11111111-1111-4111-8111-111111111111',
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(), refreshExpiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString() })
const watched = (offsetSeconds: number) => ({ id: `xqc:123456:${offsetSeconds}`, channel: 'xqc', title: 'Chat spike', vodId: null, streamId: '123456', offsetSeconds,
  availability: 'unresolved' as const, note: '', jumpedAt: Date.now(), historyExpiresAt: Date.now() + 86_400_000 })
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setTimeout(resolve, 0)) }

/** Starts the worker: fresh modules, the same storage. A `silent` one stops before it deletes anything. */
async function start(options: { silent?: boolean } = {}) {
  vi.resetModules()
  const forgets = await import('../src/background/accountDataForgets.ts')
  const moments = await import('../src/background/myMoments.ts')
  f.coordinator = new SupporterAccountCoordinator({ read: async () => stored, write: async value => { stored = value }, request: request as never,
    accountForgetOwed: forgets.oweAccountForget, accountForgotten: id => { if (!options.silent) f.forget?.(id) } })
  const load = async () => (await moments.handleMyMoments({ type: 'MY_MOMENTS', action: 'load' }, {}) as { snapshot: { scope: string; moments: { offsetSeconds: number | null }[]; historySync: object } }).snapshot
  return { ...moments, load }
}
const signIn = () => { stored = credentials() }
const picture = (at: number, id = accountId) => { const s = `${root}|account:${id}`; const key = `${s}\nxqc:123456:${at}`; f.pictures.set(key, { key, scope: s, identity: `xqc:123456:${at}` }) }

beforeEach(() => {
  signIn()
  f.data.clear(); f.records.clear(); f.pictures.clear(); f.history.mockReset(); f.deleting = undefined; f.picturesBroken = false
  request = vi.fn(async () => ({ status: 204, body: null }))
  f.history.mockResolvedValue({ status: 200, body: { syncEnabled: false, retentionDays: 30 } })
  f.data.set(scope, { ...emptyPersonalData(), epoch: 7, history: [watched(120)], notes: { n: 'private note' } })
  f.data.set(`${root}|local`, { ...emptyPersonalData(), notes: { d: 'device note' } })
  picture(120)
  vi.stubGlobal('chrome', {})
})
afterEach(() => vi.unstubAllGlobals())

it('writes down what is owed before the sign-in is cleared, holding the account id and nothing watched', async () => {
  await start({ silent: true })
  const at: unknown[] = []
  const write = vi.fn(async (value: unknown) => { at.push(structuredClone(f.records.get(KEY))); stored = value })
  const { oweAccountForget } = await import('../src/background/accountDataForgets.ts')
  await new SupporterAccountCoordinator({ read: async () => stored, write, request: request as never, accountForgetOwed: oweAccountForget }).run('disconnect')
  expect(at.length).toBeGreaterThan(0)
  expect(at.every(owed => JSON.stringify(owed) === JSON.stringify({ [accountId]: 'copy' }))).toBe(true)
})

it('a normal sign-out leaves nothing, not even the note', async () => {
  await start()
  await f.coordinator.run('disconnect')
  await settle()
  expect(f.data.has(scope)).toBe(false)
  expect(f.pictures.size).toBe(0)
  expect(f.records.has(KEY)).toBe(false)
  expect(f.data.get(`${root}|local`)?.notes).toEqual({ d: 'device note' })
})

it('a worker that stops before the deletion: signing in again shows nothing old', async () => {
  await start({ silent: true })
  await f.coordinator.run('disconnect')
  expect(f.data.get(scope)?.history).toHaveLength(1)
  signIn()
  const { load } = await start()
  const view = await load()
  expect(view.scope).toBe(scope)
  expect(view.moments).toEqual([])
  expect(f.data.get(scope)?.notes).toEqual({})
  expect(f.pictures.size).toBe(0)
  expect(f.records.has(KEY)).toBe(false)
})

it('a worker that stops before the deletion finishes it at its next start, signed out', async () => {
  await start({ silent: true })
  await f.coordinator.run('disconnect')
  const { pruneCurrentHistory } = await start()
  await pruneCurrentHistory()
  expect(f.data.has(scope)).toBe(false)
  expect(f.pictures.size).toBe(0)
  expect(f.records.has(KEY)).toBe(false)
})

it('busy storage: the copy is never shown, and goes once storage answers', async () => {
  const worker = await start()
  f.deleting = () => { throw new Error('Local storage unavailable') }
  await f.coordinator.run('disconnect')
  await settle()
  expect(f.records.get(KEY)).toEqual({ [accountId]: 'copy' })
  signIn()
  await expect(worker.load()).rejects.toThrow('Local storage unavailable')
  f.deleting = undefined
  expect((await worker.load()).moments).toEqual([])
  expect(f.records.has(KEY)).toBe(false)
})

it('what is watched after signing in again is kept, whatever is still owed for the pictures', async () => {
  const worker = await start()
  f.picturesBroken = true
  await f.coordinator.run('disconnect')
  await settle()
  expect(f.data.has(scope)).toBe(false)
  expect(f.records.get(KEY)).toEqual({ [accountId]: 'pictures' })
  signIn()
  await worker.load()
  f.data.set(scope, { ...emptyPersonalData(), epoch: 9, history: [watched(300)] })
  for (let i = 0; i < 2; i++) {
    expect((await worker.load()).moments.map(m => m.offsetSeconds)).toEqual([300])
    await worker.pruneCurrentHistory()
  }
  // Storage works again: the old picture belongs to nothing kept, so it goes; the new one stays.
  f.picturesBroken = false
  picture(300)
  await worker.load()
  expect([...f.pictures.values()].map(p => p.identity)).toEqual(['xqc:123456:300'])
})

it('pictures that could not be deleted go at a later worker start, still signed out', async () => {
  await start()
  f.picturesBroken = true
  await f.coordinator.run('disconnect')
  await settle()
  f.picturesBroken = false
  const { pruneCurrentHistory } = await start()
  await pruneCurrentHistory()
  expect(f.pictures.size).toBe(0)
  expect(f.records.has(KEY)).toBe(false)
})

it('an off the account never confirmed outlives the sign-out, without anything watched, and is finished on return', async () => {
  f.data.set(scope, { ...f.data.get(scope)!, accountSync: { enabled: true, available: true, revision: 1, pending: ['xqc:123456:120'], syncedAt: Date.now(), checkedAt: Date.now() } })
  let accountOn = true
  f.history.mockRejectedValue(new Error('offline'))
  const worker = await start()
  await worker.handleMyMoments({ type: 'MY_MOMENTS', action: 'mutate', scope, command: { kind: 'history-sync', enabled: false } } as never, {})
  await f.coordinator.run('disconnect')
  await settle()
  const left = f.data.get(scope)!
  expect(left).toMatchObject({ history: [], notes: {}, bookmarks: [], accountSync: { enabled: false, pending: [] } })
  expect(JSON.stringify(left)).not.toMatch(/xqc|private note/)
  f.data.set(scope, { ...left, accountSync: { ...left.accountSync!, offRetryAt: 0 } })
  f.history.mockReset()
  f.history.mockImplementation(async (_path: string, body: { syncEnabled?: boolean }) => { if (body.syncEnabled !== undefined) accountOn = body.syncEnabled; return { status: 200, body: { syncEnabled: accountOn, retentionDays: 30 } } })
  signIn()
  expect((await worker.load()).historySync).toEqual({ state: 'off' })
  expect(accountOn).toBe(false)
  expect(f.history.mock.calls.map(call => call[1])).toEqual([{ syncEnabled: false }])
})

describe('an off the account never confirmed, when the browser starts again', () => {
  const owed = (offRetryAt: number) => f.data.set(scope, { ...f.data.get(scope)!, accountSync: { enabled: false, available: true, revision: 2, pending: [], checkedAt: 0, offRetryAt } })
  const asked = () => f.history.mock.calls.map(([path, body]) => [path, body])

  it('is finished without anyone opening My Moments, and sends only the choice', async () => {
    owed(0)
    const { pruneCurrentHistory, finishUnconfirmedOff } = await start()
    await pruneCurrentHistory(); await finishUnconfirmedOff()
    expect(asked()).toEqual([['/v1/account/history/settings', { syncEnabled: false }]])
    expect(f.data.get(scope)?.accountSync).not.toHaveProperty('offRetryAt')
    expect(f.data.get(scope)?.history).toHaveLength(1)
  })
  it('still offline: stays owed, and the next start waits its turn', async () => {
    owed(0); f.history.mockRejectedValue(new Error('offline'))
    await (await start()).finishUnconfirmedOff()
    expect(f.data.get(scope)?.accountSync?.offRetryAt).toBeGreaterThan(Date.now())
    await (await start()).finishUnconfirmedOff()
    expect(asked()).toHaveLength(1)
  })
  it('waits as long as the server said', async () => {
    owed(Date.now() + 900_000)
    await (await start()).finishUnconfirmedOff()
    expect(asked()).toEqual([])
  })
  it('asks nothing with nothing owed, signed out, or with another account linked', async () => {
    await (await start()).finishUnconfirmedOff()
    owed(0); stored = undefined
    await (await start()).finishUnconfirmedOff()
    stored = { ...credentials(), accountId: '33333333-3333-4333-8333-333333333333' }
    await (await start()).finishUnconfirmedOff()
    expect(asked()).toEqual([])
    expect(request).not.toHaveBeenCalled()
    expect(f.data.get(scope)?.accountSync?.offRetryAt).toBe(0)
  })
  it('the worker does it at every start', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('src/background/service-worker.ts', 'utf8')).toContain('void pruneCurrentHistory().catch(() => undefined).then(finishUnconfirmedOff)')
  })
})

it('a rejected sign-in (401) owes nothing: the copy returns with the account', async () => {
  const worker = await start()
  await f.coordinator.withCredential(async () => ({ status: 401 }), accountId).catch(() => undefined)
  await settle()
  expect(f.records.has(KEY)).toBe(false)
  signIn()
  expect((await worker.load()).moments).toHaveLength(1)
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { historySyncCheckDue, historySyncView, holdHistoryUploads, syncHistoryNow, syncKey } from '../src/background/historySync.ts'
import { handleMyMoments } from '../src/background/myMoments.ts'
import { emptyPersonalData, type PersonalData } from '../src/background/myMomentsStore.ts'
import { SupporterAccountCoordinator } from '../src/background/supporterAccount.ts'
import type { LibraryMoment } from '../src/ui/library/model.ts'
import { privateRecords } from './helpers/privateRecords.ts'

/**
 * A watch leaves only on a yes the account gave in the last 15 seconds, and
 * turning sync off always reaches the account. Everything but the network and
 * storage is the real code: the request path, the credential queue, the sync.
 */
const root = 'https://api.streampulse.stream'
const accountId = '22222222-2222-4222-8222-222222222222'
const SCOPE = `${root}|account:${accountId}`
const START = Date.parse('2026-12-27T12:00:00Z')
const f = vi.hoisted(() => ({ coordinator: null as unknown as SupporterAccountCoordinator, data: new Map<string, PersonalData>(),
  read: undefined as undefined | (() => Promise<void>) }))
vi.mock('../src/background/privateExtensionStorage.ts', () => import('./helpers/privateRecords.ts'))
vi.mock('../src/background/supporterAccountRuntime.ts', () => ({ ACCOUNT_BACKEND_URL: 'https://api.streampulse.stream', bindAccountDataForget: () => undefined, supporterAccount: {
  get identityGeneration() { return f.coordinator.identityGeneration },
  run: (action: 'status') => f.coordinator.run(action),
  localAccountId: () => f.coordinator.localAccountId(),
  isInstallationIdentity: () => f.coordinator.isInstallationIdentity(),
  withCredential: (operation: (token: string) => Promise<{ status: number }>, id?: string) => f.coordinator.withCredential(operation, id),
} }))
vi.mock('../src/shared/storage.ts', async original => ({ ...await original<object>(), getBackendUrl: async () => 'https://api.streampulse.stream' }))
vi.mock('../src/background/myMomentsStore.ts', async original => ({ ...await original<object>(),
  personalTransaction: async (scope: string, update?: (value: PersonalData) => PersonalData) => {
    if (!update) { await f.read?.(); return f.data.get(scope) ?? emptyPersonalData() }
    const next = update(f.data.get(scope) ?? emptyPersonalData()); f.data.set(scope, next); return next
  },
  deletePersonal: async (scope: string) => { f.data.delete(scope) },
}))

type Sent = { path: string; body: Record<string, unknown>; at: number }
/** The account's side: settings, sync, and the settings route's shared allowance. */
let account: { on: boolean; sent: Sent[]; reply?: (sent: Sent) => Response | Promise<Response> | undefined }
let stored: unknown
const settingsReply = () => Response.json({ syncEnabled: account.on, retentionDays: 30 })
const sentTo = (path: string) => account.sent.filter(s => s.path.endsWith(path))
const uploads = () => sentTo('/sync').filter(s => (s.body.entries as unknown[]).length)
const off = () => sentTo('/settings').filter(s => 'syncEnabled' in s.body)
const watch = (offsetSeconds: number, at = START - 60_000): LibraryMoment => ({ id: `xqc:123456:${offsetSeconds}`, channel: 'xqc', title: 'Chat spike',
  vodId: '1234567890', streamId: '123456', offsetSeconds, availability: 'available', note: '', jumpedAt: at, historyExpiresAt: at + 30 * 86_400_000 })
const syncing = (history: LibraryMoment[]): PersonalData => ({ ...emptyPersonalData(), epoch: 5, preferences: { captureHistory: true, retentionDays: 30 }, history,
  accountSync: { enabled: true, available: true, revision: 1, pending: history.map(syncKey), cursor: 'h1.1', syncedAt: START, checkedAt: START } })
const sync = () => f.data.get(SCOPE)?.accountSync
const later = (ms: number) => vi.setSystemTime(Date.now() + ms)
type Reply = { snapshot: { historySync: { state: string; deleting?: boolean } } }
const turn = (enabled: boolean) => handleMyMoments({ type: 'MY_MOMENTS', action: 'mutate', scope: SCOPE, command: { kind: 'history-sync', enabled } } as never, {}) as Promise<Reply>
const open = () => handleMyMoments({ type: 'MY_MOMENTS', action: 'load' }, {}) as Promise<Reply>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: START })
  f.data.clear(); f.read = undefined; privateRecords.clear()
  account = { on: true, sent: [] }
  stored = { kind: 'linked', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), accountId, deviceId: '11111111-1111-4111-8111-111111111111',
    expiresAt: new Date(START + 86_400_000).toISOString(), refreshExpiresAt: new Date(START + 30 * 86_400_000).toISOString() }
  f.coordinator = new SupporterAccountCoordinator({ read: async () => stored, write: async value => { stored = value }, request: async () => ({ status: 204, body: null }) })
  vi.stubGlobal('chrome', {})
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const { pathname } = new URL(url)
    if (!pathname.startsWith('/v1/account/history/')) return Response.json({ items: [] })
    const sent = { path: pathname, body: JSON.parse(String(init.body)) as Record<string, unknown>, at: Date.now() }
    account.sent.push(sent)
    const special = await account.reply?.(sent)
    if (special) return special
    if (pathname.endsWith('/settings')) {
      if (typeof sent.body.syncEnabled === 'boolean') account.on = sent.body.syncEnabled
      return settingsReply()
    }
    if (!account.on) return Response.json({ error: 'history_sync_off' }, { status: 409 })
    return Response.json({ settings: { syncEnabled: true, retentionDays: 30 }, cursor: 'h1.2', reset: false, entries: [] })
  }))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('how long the account’s yes stands', () => {
  // 15 seconds, written out: the limit is a promise, not whatever the constant says.
  for (const [age, goes] of [[14_999, true], [15_000, true], [15_001, false], [17_000, false], [30_000, false], [-1, false]] as const) {
    const outcome = goes ? 'sends the watch' : 'sends nothing, keeps the watch and asks again before the next try'
    const check = async (run: () => Promise<void>) => {
      f.data.set(SCOPE, syncing([watch(10)]))
      await run()
      expect(uploads()).toHaveLength(goes ? 1 : 0)
      expect(sync()).toMatchObject(goes ? { enabled: true, pending: [], failed: false } : { enabled: true, pending: ['xqc:123456:10'], failed: true })
      if (goes) return
      account.reply = undefined; f.read = undefined; account.sent.length = 0
      await syncHistoryNow(SCOPE, accountId)
      expect(account.sent.map(s => s.path.split('/').at(-1))).toEqual(['settings', 'sync'])
      expect(account.sent[0].body).toEqual({})
      expect(uploads()).toHaveLength(1)
      expect(sync()).toMatchObject({ pending: [], failed: false })
    }
    it(`a yes that took ${age} ms to arrive ${outcome}`, () => check(async () => {
      account.reply = sent => { if (sent.path.endsWith('/settings')) { later(age); return settingsReply() } }
      await syncHistoryNow(SCOPE, accountId)
    }))
    it(`a yes held up ${age} ms by this browser’s own storage, just before sending, ${outcome}`, () => check(async () => {
      let reads = 0
      // The last read before the request leaves: after the queued rows were chosen.
      f.read = async () => { if (sentTo('/settings').length && ++reads === 2) later(age) }
      await syncHistoryNow(SCOPE, accountId)
      expect(reads).toBeGreaterThanOrEqual(2)
    }))
  }

  it.each([[15_000, 1], [15_001, 0], [17_000, 0]])('a yes held up %i ms by a sign-in renewal sends %i uploads', async (age, sent) => {
    // The sign-in expires after the account's yes, so the upload waits for a new one.
    let renewals = 0
    const { kind: _kind, ...linkedReply } = stored as Record<string, unknown>
    f.coordinator = new SupporterAccountCoordinator({ read: async () => stored, write: async value => { stored = value }, request: async () => {
      renewals++
      later(age - 1_000)
      return { status: 200, body: { ...linkedReply, state: 'approved', token: 'c'.repeat(64), refreshToken: 'd'.repeat(64),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString() } }
    } })
    f.data.set(SCOPE, syncing([watch(10)]))
    account.reply = reply => {
      if (!reply.path.endsWith('/settings')) return
      stored = { ...stored as object, expiresAt: new Date(START).toISOString() }
      later(1_000)
      return settingsReply()
    }
    await syncHistoryNow(SCOPE, accountId)
    expect(renewals).toBe(1)
    expect(uploads()).toHaveLength(sent)
    expect(sync()?.pending).toEqual(sent ? [] : ['xqc:123456:10'])
  })

  it('the body that leaves holds only watches inside the retention the yes came with', async () => {
    const DAY = 86_400_000
    // This browser still keeps 30 days; the account was changed to 7 elsewhere.
    f.data.set(SCOPE, syncing([watch(1, START - 8 * DAY), watch(2, START - 7 * DAY), watch(3, START - 7 * DAY + 1), watch(4, START - DAY)]))
    account.reply = sent => sent.path.endsWith('/settings') ? Response.json({ syncEnabled: true, retentionDays: 7 })
      : Response.json({ settings: { syncEnabled: true, retentionDays: 7 }, cursor: 'h1.2', reset: false, entries: [] })
    await syncHistoryNow(SCOPE, accountId)
    expect(account.sent.map(s => s.body)).toEqual([{}, { cursor: 'h1.1', entries: [3, 4].map(offsetSeconds => ({ login: 'xqc', streamId: '123456', vodId: '1234567890',
      offsetSeconds, title: 'Chat spike', jumpedAt: new Date(offsetSeconds === 3 ? START - 7 * DAY + 1 : START - DAY).toISOString() })) }])
    // And the two that were too old are gone here too, with their queued names.
    expect(f.data.get(SCOPE)?.history.map(m => m.offsetSeconds)).toEqual([3, 4])
    expect(sync()?.pending).toEqual([])
  })

  it('a no is a no however fresh, and nothing watched is in the question', async () => {
    account.on = false
    f.data.set(SCOPE, syncing([watch(10)]))
    await syncHistoryNow(SCOPE, accountId)
    expect(account.sent.map(s => s.body)).toEqual([{}])
    expect(sync()).toMatchObject({ enabled: false, pending: [] })
    expect(f.data.get(SCOPE)?.history).toHaveLength(1)
  })

  it('signing out while the last check waits sends nothing', async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    let reads = 0
    let leaving: Promise<unknown> | undefined
    f.read = async () => { if (sentTo('/settings').length && ++reads === 2) { leaving = f.coordinator.run('disconnect'); await new Promise(resolve => setImmediate(resolve)) } }
    await syncHistoryNow(SCOPE, accountId)
    expect(leaving).toBeDefined()
    await leaving
    expect(uploads()).toEqual([])
  })
})

describe('turning sync off', () => {
  it('stops an upload already waiting, from the click and not from its turn in the queue', async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    // Another My Moments request is under way, so the click has to wait behind it.
    let finish!: () => void
    let held = false
    f.read = () => held ? Promise.resolve() : new Promise<void>(resolve => { held = true; finish = resolve })
    const earlier = open()
    await vi.waitFor(() => expect(held).toBe(true))
    const click = turn(false)
    await syncHistoryNow(SCOPE, accountId)
    expect(sentTo('/settings').length).toBeGreaterThan(0)
    expect(sync()?.enabled).toBe(true)
    expect(uploads()).toEqual([])
    finish()
    await Promise.all([earlier, click])
    expect(uploads()).toEqual([])
    expect(off().map(s => s.body)).toEqual([{ syncEnabled: false }])
    expect(account.on).toBe(false)
  })

  it('holds one account only, and lets go once', async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    const other = holdHistoryUploads(`${root}|account:other`)
    const first = holdHistoryUploads(SCOPE), second = holdHistoryUploads(SCOPE)
    first()
    await syncHistoryNow(SCOPE, accountId)
    expect(uploads()).toEqual([])
    second()
    await syncHistoryNow(SCOPE, accountId)
    expect(uploads()).toHaveLength(1)
    other()
  })

  it('goes straight to the account: automatic checks may have used up the reads', async () => {
    f.data.set(SCOPE, syncing([]))
    let allowance = 1
    // One request left in the window, as after 29 automatic checks.
    account.reply = sent => sent.path.endsWith('/settings') && allowance-- <= 0
      ? Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '900' } }) : undefined
    expect((await turn(false)).snapshot.historySync).toEqual({ state: 'off' })
    expect(sentTo('/settings').map(s => s.body)).toEqual([{ syncEnabled: false }])
    expect(account.on).toBe(false)
  })

  it('refused by the limit: off here at once, says so, waits as told, then finishes', async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    const refuse = (sent: Sent) => sent.path.endsWith('/settings') ? Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '900' } }) : undefined
    account.reply = refuse
    expect((await turn(false)).snapshot.historySync).toEqual({ state: 'off', deleting: true })
    expect(sync()).toMatchObject({ enabled: false, pending: [] })
    expect(f.data.get(SCOPE)?.history).toHaveLength(1)
    account.reply = undefined
    later(899_000)
    expect((await open()).snapshot.historySync).toEqual({ state: 'off', deleting: true })
    expect(off()).toHaveLength(1)
    expect(historySyncCheckDue(f.data.get(SCOPE)!)).toBe(false)
    later(1_000)
    expect(historySyncCheckDue(f.data.get(SCOPE)!)).toBe(true)
    expect((await open()).snapshot.historySync).toEqual({ state: 'off' })
    expect(off()).toHaveLength(2)
    expect(account.on).toBe(false)
    expect(sync()).not.toHaveProperty('offRetryAt')
  })

  for (const [name, reply] of [
    ['offline', () => { throw new TypeError('Failed to fetch') }],
    ['a server error', () => Response.json({}, { status: 503 })],
    ['an answer that still says on', () => Response.json({ syncEnabled: true, retentionDays: 30 })],
  ] as const) it(`${name}: stays off here and is never switched back on by the account`, async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    account.reply = sent => sent.path.endsWith('/settings') ? reply() : undefined
    expect((await turn(false)).snapshot.historySync).toEqual({ state: 'off', deleting: true })
    expect(account.on).toBe(true)
    // Opened again at once, and again after the wait while the account still cannot be told.
    for (const wait of [0, 61_000]) {
      later(wait)
      expect((await open()).snapshot.historySync).toEqual({ state: 'off', deleting: true })
      await syncHistoryNow(SCOPE, accountId)
    }
    expect(uploads()).toEqual([])
    account.reply = undefined
    later(3_600_000)
    expect((await open()).snapshot.historySync).toEqual({ state: 'off' })
    expect(account.on).toBe(false)
  })

  it('clicked three times: each click stops uploads, and one deletion is still owed at most', async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    await Promise.all([turn(false), turn(false), turn(false)])
    expect(account.on).toBe(false)
    expect(uploads()).toEqual([])
    expect(sync()).toMatchObject({ enabled: false, pending: [] })
    expect(sync()).not.toHaveProperty('offRetryAt')
  })

  it('an off still owed is delivered even if another browser turned sync on meanwhile', async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    account.reply = () => { throw new TypeError('Failed to fetch') }
    await turn(false)
    // The other browser's on reaches the account first. The off asked for here
    // was never carried out, so it still is; the other browser can turn it on again.
    account.reply = undefined
    account.on = true
    later(61_000)
    expect((await open()).snapshot.historySync).toEqual({ state: 'off' })
    expect(account.on).toBe(false)
    // Delivered once: a later on elsewhere is no longer undone from here.
    account.on = true
    later(3_600_000)
    await open()
    expect(off()).toHaveLength(2)
    expect(account.on).toBe(true)
  })

  it('turned on again here, an unfinished off is forgotten', async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    account.reply = () => Response.json({}, { status: 503 })
    await turn(false)
    account.reply = undefined
    expect((await turn(true)).snapshot.historySync.state).toBe('on')
    expect(sync()).not.toHaveProperty('offRetryAt')
    later(3_600_000)
    await open()
    expect(account.on).toBe(true)
  })

  it('the page is told only while the account’s copy may still exist', () => {
    const data = (offRetryAt?: number): PersonalData => ({ ...emptyPersonalData(), accountSync: { enabled: false, available: true, revision: 2, pending: [], ...(offRetryAt === undefined ? {} : { offRetryAt }) } })
    expect(historySyncView(true, data())).toEqual({ state: 'off' })
    expect(historySyncView(true, data(START))).toEqual({ state: 'off', deleting: true })
    expect(historySyncView(false, data(START))).toEqual({ state: 'signed_out' })
  })
})

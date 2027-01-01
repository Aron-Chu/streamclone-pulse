import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleMyMoments } from '../src/background/myMoments.ts'
import { syncHistoryNow, syncKey } from '../src/background/historySync.ts'
import { emptyPersonalData, type PersonalData } from '../src/background/myMomentsStore.ts'
import type { LibraryMoment } from '../src/ui/library/model.ts'

/**
 * A watch leaves this browser only after the account says, in a request that
 * carries none, that history sync is still on. Another browser may have turned
 * it off meanwhile, and a refusal after the upload is too late.
 */
type Request = { path: string; body: Record<string, unknown>; accountId: string }
const f = vi.hoisted(() => ({ account: 'one', data: new Map<string, PersonalData>(), history: vi.fn() }))
vi.mock('../src/background/supporterAccountRuntime.ts', () => ({ bindAccountDataForget: () => undefined,
  supporterAccount: { isInstallationIdentity: async () => false, run: async () => f.account ? { state: 'linked', accountId: f.account } : { state: 'signed_out' } } }))
vi.mock('../src/background/privateExtensionStorage.ts', () => import('./helpers/privateRecords.ts'))
vi.mock('../src/background/api.ts', () => ({ fetchPulseBookmarks: async () => ({ items: [] }), createPulseBookmark: vi.fn(), deletePulseBookmark: vi.fn(), accountHistoryRequest: f.history }))
vi.mock('../src/background/myMomentsStore.ts', async original => ({ ...await original<object>(), personalTransaction: async (scope: string, update?: (value: PersonalData) => PersonalData) => {
  const value = f.data.get(scope) ?? emptyPersonalData()
  if (!update) return value
  const next = update(value); f.data.set(scope, next); return next
} }))

const SETTINGS = '/v1/account/history/settings', SYNC = '/v1/account/history/sync'
const scopeOf = (id: string) => `https://api.streampulse.stream|account:${id}`
const SCOPE = scopeOf('one')
const watch = (offsetSeconds: number, at = Date.now() - 60_000): LibraryMoment => ({ id: `xqc:123456:${offsetSeconds}`, channel: 'xqc', title: `at ${offsetSeconds}`,
  vodId: '1234567890', streamId: '123456', offsetSeconds, availability: 'available', note: '', jumpedAt: at, historyExpiresAt: at + 30 * 86_400_000 })
const syncing = (history: LibraryMoment[]): PersonalData => ({ ...emptyPersonalData(), epoch: 5, preferences: { captureHistory: true, retentionDays: 30 }, history,
  accountSync: { enabled: true, available: true, revision: 1, pending: history.map(syncKey), cursor: 'h1.1', syncedAt: Date.now() } })

/** The account's side. `settings` can be held back to interleave what happens elsewhere. */
function account() {
  const s = { on: true, status: 200, requests: [] as Request[], hold: undefined as undefined | Promise<void>, rows: [] as Array<Record<string, unknown>> }
  f.history.mockImplementation(async (path: string, body: Record<string, unknown>, accountId: string, beforeSend?: () => Promise<boolean>) => {
    // As the real request path does: a refused last check sends nothing.
    if (beforeSend && !await beforeSend()) throw new Error('account_history_changed')
    s.requests.push({ path, body, accountId })
    if (path === SETTINGS) {
      if (typeof body.syncEnabled === 'boolean') s.on = body.syncEnabled
      const reply = { status: s.status, body: { syncEnabled: s.on, retentionDays: 30 } }
      if (s.hold) await s.hold
      return reply
    }
    if (!s.on) return { status: 409, body: { error: 'history_sync_off', settings: { syncEnabled: false, retentionDays: 30 } } }
    const entries = body.entries as Array<Record<string, unknown>>
    s.rows.push(...entries)
    return { status: 200, body: { settings: { syncEnabled: true, retentionDays: 30 }, cursor: 'h1.2', reset: false,
      entries: entries.map(e => ({ ...e, key: `${e.login}:${e.streamId}:${e.offsetSeconds}`, expiresAt: new Date(Date.parse(String(e.jumpedAt)) + 30 * 86_400_000).toISOString() })) } }
  })
  return { ...s, state: s, uploads: () => s.requests.filter(r => r.path === SYNC && (r.body.entries as unknown[]).length > 0) }
}
const record = async (offsetSeconds: number) => {
  const sender = { tab: { url: 'https://www.twitch.tv/videos/1234567890' } as chrome.tabs.Tab }
  const { epoch } = await handleMyMoments({ type: 'MOMENT_CAPTURE', action: 'status' }, sender) as { epoch: number }
  return handleMyMoments({ type: 'MOMENT_CAPTURE', action: 'record', epoch, watchedSeconds: 10,
    reference: { id: 'x', channel: 'xqc', title: 'live', vodId: '1234567890', streamId: '123456', offsetSeconds, availability: 'available' } }, sender)
}
const kept = (scope = SCOPE) => f.data.get(scope)?.history.map(m => m.offsetSeconds)

describe('a watch waits for the account’s current choice', () => {
  beforeEach(() => { f.account = 'one'; f.data.clear(); f.history.mockReset(); vi.stubGlobal('chrome', {}) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('sync turned off on another browser: the next watch here is never sent, and stays here', async () => {
    const server = account()
    f.data.set(SCOPE, syncing([]))
    server.state.on = false
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    expect(await record(77)).toEqual({ ok: true })
    await vi.runAllTimersAsync()
    expect(server.state.requests).toEqual([{ path: SETTINGS, body: {}, accountId: 'one' }])
    expect(server.uploads()).toEqual([])
    expect(kept()).toEqual([77])
    expect(f.data.get(SCOPE)?.accountSync).toMatchObject({ enabled: false, pending: [] })
    // And no later watch asks to send either.
    await record(90)
    await vi.runAllTimersAsync()
    expect(server.uploads()).toEqual([])
    expect(kept()).toEqual([77, 90])
  })

  it('while sync is on, sends each watch once, with nothing but the watch', async () => {
    const server = account()
    f.data.set(SCOPE, syncing([]))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await record(77)
    await vi.runAllTimersAsync()
    expect(server.state.requests.map(r => r.path)).toEqual([SETTINGS, SYNC])
    expect(Object.keys(server.uploads()[0].body).sort()).toEqual(['cursor', 'entries'])
    expect(server.state.rows.map(r => r.offsetSeconds)).toEqual([77])
    await syncHistoryNow(SCOPE, 'one')
    expect(server.state.rows).toHaveLength(1)
  })

  it('turned off here while the account is being asked: a late yes sends nothing', async () => {
    const server = account()
    f.data.set(SCOPE, syncing([watch(10)]))
    let answer!: () => void
    server.state.hold = new Promise(resolve => { answer = resolve })
    const run = syncHistoryNow(SCOPE, 'one')
    await vi.waitFor(() => expect(server.state.requests).toHaveLength(1))
    const now = f.data.get(SCOPE)!
    f.data.set(SCOPE, { ...now, accountSync: { ...now.accountSync!, enabled: false, revision: 2, pending: [] } })
    answer(); await run
    expect(server.uploads()).toEqual([])
    expect(kept()).toEqual([10])
    expect(f.data.get(SCOPE)?.accountSync).toMatchObject({ enabled: false, revision: 2 })
  })

  it('turned off here after the account answered but before the push leaves: nothing is sent', async () => {
    const server = account()
    f.data.set(SCOPE, syncing([watch(10)]))
    const send = f.history.getMockImplementation()!
    f.history.mockImplementation(async (path: string, body: object, id: string, beforeSend?: () => Promise<boolean>) => {
      if (path === SYNC) { const now = f.data.get(SCOPE)!; f.data.set(SCOPE, { ...now, accountSync: { ...now.accountSync!, enabled: false, revision: 2, pending: [] } }) }
      return send(path, body, id, beforeSend)
    })
    await syncHistoryNow(SCOPE, 'one')
    expect(server.state.requests.map(r => r.path)).toEqual([SETTINGS])
  })

  it('an old “off” that arrives after sync was turned on again here is ignored', async () => {
    const server = account()
    f.data.set(SCOPE, syncing([watch(10)]))
    server.state.on = false
    let answer!: () => void
    server.state.hold = new Promise(resolve => { answer = resolve })
    const run = syncHistoryNow(SCOPE, 'one')
    await vi.waitFor(() => expect(server.state.requests).toHaveLength(1))
    // Off, then deliberately on again: a new revision that queues what is held here.
    server.state.on = true
    const now = f.data.get(SCOPE)!
    f.data.set(SCOPE, { ...now, accountSync: { ...now.accountSync!, revision: 3 } })
    answer(); server.state.hold = undefined; await run
    await syncHistoryNow(SCOPE, 'one')
    expect(f.data.get(SCOPE)?.accountSync).toMatchObject({ enabled: true, revision: 3, pending: [] })
    expect(server.state.rows.map(r => r.offsetSeconds)).toEqual([10])
  })

  for (const [name, fail] of [
    ['offline', () => f.history.mockRejectedValue(new Error('network'))],
    ['a server error', () => f.history.mockResolvedValue({ status: 503, body: null })],
    ['a rate limit', () => f.history.mockResolvedValue({ status: 429, body: { error: 'rate_limited' } })],
    ['an answer it cannot read', () => f.history.mockResolvedValue({ status: 200, body: { syncEnabled: 'yes' } })],
  ] as const) it(`${name}: the watch stays queued here, and goes once the account says yes`, async () => {
    f.data.set(SCOPE, syncing([watch(10)]))
    fail()
    await syncHistoryNow(SCOPE, 'one')
    expect(f.history.mock.calls.map(call => call[0])).toEqual([SETTINGS])
    expect(f.data.get(SCOPE)?.accountSync).toMatchObject({ enabled: true, failed: true, pending: ['xqc:123456:10'] })
    expect(kept()).toEqual([10])
    f.history.mockReset()
    const server = account()
    await syncHistoryNow(SCOPE, 'one')
    expect(server.state.rows.map(r => r.offsetSeconds)).toEqual([10])
  })

  it('an answer that took too long (the laptop slept) does not allow the push', async () => {
    const server = account()
    f.data.set(SCOPE, syncing([watch(10)]))
    vi.useFakeTimers({ toFake: ['Date'] })
    let answer!: () => void
    server.state.hold = new Promise(resolve => { answer = resolve })
    const run = syncHistoryNow(SCOPE, 'one')
    for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve))
    vi.setSystemTime(Date.now() + 3_600_000)
    answer(); await run
    expect(server.uploads()).toEqual([])
    expect(f.data.get(SCOPE)?.accountSync).toMatchObject({ enabled: true, pending: ['xqc:123456:10'] })
  })

  it('asks again before every batch, so a withdrawal part way stops the rest', async () => {
    const server = account()
    f.data.set(SCOPE, syncing(Array.from({ length: 80 }, (_, i) => watch(i, Date.now() - (100 - i) * 1000))))
    const send = f.history.getMockImplementation()!
    f.history.mockImplementation(async (path: string, ...rest: unknown[]) => {
      const reply = await send(path, ...rest)
      if (path === SYNC) server.state.on = false
      return reply
    })
    await syncHistoryNow(SCOPE, 'one')
    expect(server.state.requests.map(r => r.path)).toEqual([SETTINGS, SYNC, SETTINGS])
    expect(server.state.rows).toHaveLength(50)
    expect(f.data.get(SCOPE)?.history).toHaveLength(80)
  })

  it('a deliberate turn on again sends what this browser still holds', async () => {
    const server = account()
    server.state.on = false
    f.data.set(SCOPE, syncing([watch(10)]))
    await syncHistoryNow(SCOPE, 'one')
    expect(server.uploads()).toEqual([])
    await handleMyMoments({ type: 'MY_MOMENTS', action: 'mutate', scope: SCOPE, command: { kind: 'history-sync', enabled: true } } as never, {})
    expect(server.state.rows.map(r => r.offsetSeconds)).toEqual([10])
  })

  it('a watch kept under one account is never asked about or sent as another', async () => {
    const server = account()
    f.data.set(SCOPE, syncing([watch(10)]))
    f.data.set(scopeOf('two'), syncing([]))
    f.account = 'two'
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await record(77)
    await vi.runAllTimersAsync()
    expect(server.state.requests.every(r => r.accountId === 'two')).toBe(true)
    expect(server.state.rows.map(r => r.offsetSeconds)).toEqual([77])
    expect(kept()).toEqual([10])
  })
})

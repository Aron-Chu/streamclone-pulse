import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Supporter is sold with Twitch sign-in only. These run the worker's real
 * Supporter wiring (account transport, private storage ports, Stripe tab
 * opener) against a fetch spy and an in-memory private store, so a request to
 * an account-creating route or a saved installation key cannot hide behind a
 * mocked coordinator port.
 */
vi.mock('../src/shared/storage.ts', () => ({
  DEFAULT_BACKEND_URL: 'https://api.streampulse.stream',
  getBackendUrl: async () => 'https://api.streampulse.stream',
  getSupporterLookExtras: async () => ({}),
  setSupporterLookExtras: async () => {},
}))

const API = 'https://api.streampulse.stream'
const ACCOUNT_RECORD = API
const INSTALLATION_KEY = 'supporter-installation-key'
const JOURNEY = 'supporter-pay-first'
const accountId = '22222222-2222-4222-8222-222222222222'
const attemptId = '33333333-3333-4333-8333-333333333333'
const CHECKOUT_URL = 'https://checkout.stripe.com/c/pay/cs_test_local'
const PORTAL_URL = 'https://billing.stripe.com/p/session/test_local'
const linked = (extra: Record<string, unknown>) => ({ kind: 'linked', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), accountId, deviceId: '11111111-1111-4111-8111-111111111111', expiresAt: new Date(Date.now() + 86_400_000).toISOString(), refreshExpiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(), ...extra })
const membership = (extra: Record<string, unknown>) => ({ schemaVersion: 1, accountId, environment: 'live', revision: 1, status: 'none', serverTime: new Date().toISOString(), accessFrom: new Date(Date.now() - 1000).toISOString(), accessUntil: new Date(Date.now() + 3_600_000).toISOString(), cacheUntil: new Date(Date.now() + 60_000).toISOString(), features: {}, checkoutEnabled: true, ...extra })

/** Any route that could create, enroll, restore or link an account. */
const ACCOUNT_CREATING = /^\/v1\/account\/(installations|restores|device-links|auth\/)/
let accountCreating: string[] = []
beforeEach(() => { accountCreating = [] })
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.resetModules()
  // Checked after every test: a refused request inside the worker is caught
  // there, so the spy records it rather than throwing.
  expect(accountCreating, 'account-creating requests').toEqual([])
})

/** The extension-origin private store, in memory, recording every write. */
function privateStore(seed: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(seed))
  const writes: string[] = []
  const database = {
    close() {},
    transaction() {
      const transaction = {
        oncomplete: null as null | (() => void), onerror: null, onabort: null,
        objectStore: () => {
          const done = <T>(result: T) => { queueMicrotask(() => transaction.oncomplete?.()); return { result } }
          return {
            get: (key: string) => done(data.get(key)),
            put: (value: unknown, key: string) => { writes.push(key); data.set(key, structuredClone(value)); return done(key) },
            delete: (key: string) => { writes.push(key); data.delete(key); return done(undefined) },
          }
        },
      }
      return transaction
    },
  }
  vi.stubGlobal('indexedDB', { open() { const request = { result: database, onsuccess: null as null | (() => void), onupgradeneeded: null }; queueMicrotask(() => request.onsuccess?.()); return request } })
  return { data, writes }
}

/** A route may throw to stand for a lost response. */
type Route = (init: RequestInit) => { status: number; json?: unknown; headers?: Record<string, string> }
function network(routes: Record<string, Route> = {}) {
  const fetch = vi.fn(async (input: string, init: RequestInit = {}) => {
    const path = new URL(input).pathname
    if (ACCOUNT_CREATING.test(path)) accountCreating.push(`${init.method ?? 'GET'} ${path}`)
    const reply = routes[path]?.(init) ?? { status: 404 }
    return new Response(reply.json === undefined ? '' : JSON.stringify(reply.json), { status: reply.status, headers: reply.headers })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

async function worker(stage: 'off' | 'public', store: Record<string, unknown> = {}, routes?: Record<string, Route>) {
  vi.stubGlobal('__EXTENSION_STORE_BUILD__', true)
  vi.stubGlobal('__TWITCH_SIGNIN_STAGE__', stage)
  const tabs = { create: vi.fn(async (_options: { url: string }) => ({})) }
  const keepAlive = vi.fn(async () => ({}))
  vi.stubGlobal('chrome', { storage: { local: { set: vi.fn(async () => {}) } }, tabs, runtime: { getPlatformInfo: keepAlive } })
  const disk = privateStore(store)
  const fetch = network(routes)
  const runtime = await import('../src/background/supporterAccountRuntime.ts')
  const { TWITCH_SIGNIN_ENABLED } = await import('../src/shared/twitchSignIn.ts')
  expect(TWITCH_SIGNIN_ENABLED).toBe(stage !== 'off')
  return { runtime, disk, fetch, tabs, keepAlive }
}
/** A stopped and restarted worker: fresh modules over the same private store. */
async function restarted(stage: 'off' | 'public', before: Awaited<ReturnType<typeof worker>>, routes?: Record<string, Route>) {
  vi.resetModules()
  return worker(stage, Object.fromEntries(before.disk.data), routes)
}
const calls = (fetch: ReturnType<typeof network>) => fetch.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${new URL(url).pathname}`)

describe('store build without Twitch sign-in: Supporter is not sold and no account is created', () => {
  it('answers Become a Supporter with the closed state and sends, saves and opens nothing', async () => {
    const w = await worker('off')
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'closed' })
    // A second click is the same: nothing was started that it could continue.
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'closed' })
    expect(w.fetch).not.toHaveBeenCalled()
    expect(w.tabs.create).not.toHaveBeenCalled()
    expect(w.disk.writes).not.toContain(INSTALLATION_KEY)
    expect(w.disk.writes).not.toContain(ACCOUNT_RECORD)
    // The only private write is the empty checkout journey record.
    expect(new Set(w.disk.writes)).toEqual(new Set([JOURNEY]))
    expect(w.disk.data.get(JOURNEY)).toEqual({})
    expect(await w.runtime.supporterAccount.run('status')).toEqual({ state: 'signed_out' })
  })

  it.each([
    ['portal', 'unavailable'], ['portal_confirm', 'unavailable'],
    ['resume', 'idle'], ['status', 'idle'], ['check', 'idle'],
  ] as const)('answers %s as %s without creating an account', async (action, state) => {
    const w = await worker('off')
    expect(await w.runtime.supporterPayFirst.billing(action)).toEqual({ state })
    expect(w.fetch).not.toHaveBeenCalled()
    expect(w.tabs.create).not.toHaveBeenCalled()
    expect(w.disk.writes).not.toContain(INSTALLATION_KEY)
    expect(w.disk.writes).not.toContain(ACCOUNT_RECORD)
  })

  it('answers every restore message as not available, touching neither storage nor the network', async () => {
    const w = await worker('off')
    expect(await w.runtime.supporterPayFirst.restore()).toEqual({ state: 'fallback' })
    expect(w.fetch).not.toHaveBeenCalled()
    expect(w.disk.writes).toEqual([])
  })

  it('drops a restore wait an older version saved, without polling it', async () => {
    const restore = { accountId, restoreId: '44444444-4444-4444-8444-444444444444', secret: 'c'.repeat(64), key: 'd'.repeat(64), comparisonCode: 'A3B4C5', expiresAt: new Date(Date.now() + 600_000).toISOString(), nextPoll: 0, interval: 5000 }
    const w = await worker('off', { [ACCOUNT_RECORD]: linked({ installation: true }), [JOURNEY]: { restore, restoreResult: 'expired', restoreRetryUntil: Date.now() + 60_000 } })
    expect(await w.runtime.supporterPayFirst.hasPending()).toBe(false)
    expect(await w.runtime.supporterPayFirst.billing('status')).toEqual({ state: 'idle' })
    expect(w.disk.data.get(JOURNEY)).toEqual({})
    expect(w.fetch).not.toHaveBeenCalled()
  })

  it('still opens the portal for an installation account this browser already holds, and never starts Checkout for it', async () => {
    const key = { key: 'c'.repeat(64), state: 'claimed', accountId }
    const w = await worker('off', { [ACCOUNT_RECORD]: linked({ installation: true }), [INSTALLATION_KEY]: key }, {
      '/v1/billing/supporter': () => ({ status: 200, json: membership({ status: 'active', accountKind: 'installation', installationAccountsEnabled: false }) }),
      '/v1/billing/portal': () => ({ status: 200, json: { url: PORTAL_URL } }),
    })
    expect(await w.runtime.supporterPayFirst.billing('portal')).toEqual({ state: 'idle' })
    expect(w.tabs.create).toHaveBeenCalledExactlyOnceWith({ url: PORTAL_URL })
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'closed' })
    expect(w.fetch.mock.calls.map(([url, init]) => `${init?.method} ${new URL(url).pathname}`)).toEqual(['GET /v1/billing/supporter', 'POST /v1/billing/portal'])
    expect(w.fetch.mock.calls[1][1]?.headers).toMatchObject({ Authorization: `Bearer ${'a'.repeat(64)}` })
    expect(w.disk.writes).not.toContain(INSTALLATION_KEY)
    expect(w.disk.data.get(INSTALLATION_KEY)).toEqual(key)
  })
})

describe('store build with Twitch sign-in: the signed-in path still sells', () => {
  it('opens Stripe Checkout for the signed-in Twitch account', async () => {
    const posts: unknown[] = []
    const w = await worker('public', { [ACCOUNT_RECORD]: linked({ twitch: true }) }, {
      '/v1/billing/supporter': () => ({ status: 200, json: membership({ accountKind: 'twitch' }) }),
      '/v1/billing/checkout': init => { posts.push(JSON.parse(String(init.body))); return { status: 201, json: { attemptId, url: CHECKOUT_URL, expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() } } },
    })
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'waiting', attemptId })
    expect(w.tabs.create).toHaveBeenCalledExactlyOnceWith({ url: CHECKOUT_URL })
    expect(w.fetch.mock.calls.map(([url, init]) => `${init?.method} ${new URL(url).pathname}`)).toEqual(['GET /v1/billing/supporter', 'POST /v1/billing/checkout'])
    expect(w.fetch.mock.calls[1][1]?.headers).toMatchObject({ Authorization: `Bearer ${'a'.repeat(64)}` })
    expect(posts).toEqual([{}])
    expect(w.disk.writes).not.toContain(INSTALLATION_KEY)
  })

  it('asks a signed-out viewer to sign in with Twitch and creates nothing', async () => {
    const w = await worker('public')
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'sign_in_required' })
    expect(w.fetch).not.toHaveBeenCalled()
    expect(w.tabs.create).not.toHaveBeenCalled()
    expect(w.disk.writes).not.toContain(INSTALLATION_KEY)
    expect(w.disk.writes).not.toContain(ACCOUNT_RECORD)
  })

  it('refuses an installation the server does not label, without leaving a payment to confirm', async () => {
    const w = await worker('public', { [ACCOUNT_RECORD]: linked({ installation: true }) }, {
      '/v1/billing/supporter': () => ({ status: 200, json: membership({}) }),
      '/v1/billing/checkout': () => checkoutCreated(),
    })
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'closed' })
    expect(calls(w.fetch)).toEqual(['GET /v1/billing/supporter'])
    expect(w.tabs.create).not.toHaveBeenCalled()
    expect(journeyOf(w.disk)?.billing).toBeUndefined()
    expect(await w.runtime.supporterPayFirst.hasPending()).toBe(false)
    expect(await w.runtime.supporterPayFirst.billing('status')).toEqual({ state: 'idle' })
  })
})

async function accountHash(id: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`supporter-payment-account-v1:${id}`))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}
const attempt = (extra: Record<string, unknown> = {}) => ({ accountId, attemptId, phase: 'confirming', until: Date.now() + 600_000, watchUntil: Date.now() + 600_000, nextPoll: Date.now() + 5000, ...extra })
const checkoutCreated = (expiresInMs = 30 * 60_000) => ({ status: 201, json: { attemptId, url: CHECKOUT_URL, expiresAt: new Date(Date.now() + expiresInMs).toISOString() } })
const journeyOf = (disk: { data: Map<string, unknown> }) => disk.data.get(JOURNEY) as { billing?: Record<string, unknown>; unresolvedAccounts?: unknown[] } | undefined

/**
 * Checkout records an older version may have left. Each of these used to
 * reach POST /v1/billing/checkout (and Stripe) before the closed answer.
 */
const LEFTOVERS = {
  'a never-opened attempt': { action: 'checkout', journey: async () => ({ billing: attempt({ notOpened: true }) }) },
  'an attempt with no provider URL': { action: 'check', journey: async () => ({ billing: attempt() }) },
  'an earlier unresolved payment': { action: 'check', journey: async () => ({ unresolvedAccounts: [{ hash: await accountHash(accountId), until: Date.now() + 600_000 }] }) },
} as const
type Leftover = keyof typeof LEFTOVERS

describe('a leftover checkout record never starts Checkout without Twitch sign-in', () => {
  const identities = [['off', { installation: true }], ['public', { installation: true }], ['off', { twitch: true }]] as const
  const routes: Record<string, Route> = {
    '/v1/billing/supporter': () => ({ status: 200, json: membership({}) }),
    [`/v1/billing/checkout/${attemptId}`]: () => ({ status: 200, json: { attemptId, state: 'pending' } }),
    '/v1/billing/checkout': () => checkoutCreated(),
  }

  it.each(identities)('stage %s, account %o: Become a Supporter on a never-opened attempt answers closed and sends nothing', async (stage, identity) => {
    const w = await worker(stage, { [ACCOUNT_RECORD]: linked(identity), [JOURNEY]: await LEFTOVERS['a never-opened attempt'].journey() }, routes)
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'closed' })
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'closed' })
    expect(w.fetch).not.toHaveBeenCalled()
    expect(w.tabs.create).not.toHaveBeenCalled()
    // Kept, so a status read can still settle it with the server.
    expect(journeyOf(w.disk)?.billing).toMatchObject({ attemptId, notOpened: true })
  })

  it.each(identities)('stage %s, account %o: Check on an attempt with no provider URL only reads that attempt', async (stage, identity) => {
    const w = await worker(stage, { [ACCOUNT_RECORD]: linked(identity), [JOURNEY]: await LEFTOVERS['an attempt with no provider URL'].journey() }, routes)
    expect(await w.runtime.supporterPayFirst.billing('check')).toEqual({ state: 'confirming', attemptId })
    expect(calls(w.fetch)).toEqual([`GET /v1/billing/checkout/${attemptId}`, 'GET /v1/billing/supporter'])
    expect(w.tabs.create).not.toHaveBeenCalled()
  })

  it.each(identities)('stage %s, account %o: Check on an earlier unresolved payment keeps waiting and creates no attempt', async (stage, identity) => {
    const w = await worker(stage, { [ACCOUNT_RECORD]: linked(identity), [JOURNEY]: await LEFTOVERS['an earlier unresolved payment'].journey() }, routes)
    expect(await w.runtime.supporterPayFirst.billing('check')).toEqual({ state: 'still_confirming' })
    expect(calls(w.fetch)).toEqual(['GET /v1/billing/supporter'])
    expect(journeyOf(w.disk)?.billing).toBeUndefined()
    expect(journeyOf(w.disk)?.unresolvedAccounts).toHaveLength(1)
    expect(await w.runtime.supporterPayFirst.hasPending()).toBe(false)
  })

  it.each(identities)('stage %s, account %o: Resume never reopens a stored Checkout URL, so a leftover session cannot be paid', async (stage, identity) => {
    const w = await worker(stage, { [ACCOUNT_RECORD]: linked(identity), [JOURNEY]: { billing: attempt({ phase: 'waiting', url: CHECKOUT_URL }) } }, routes)
    expect(await w.runtime.supporterPayFirst.billing('resume')).toEqual({ state: 'waiting', attemptId })
    expect(w.tabs.create).not.toHaveBeenCalled()
    expect(w.fetch).not.toHaveBeenCalled()
    // Kept, so a status read can still settle it with the server.
    expect(journeyOf(w.disk)?.billing).toMatchObject({ attemptId, phase: 'waiting' })
  })

  it('a Twitch-signed-in account still reopens its unexpired Checkout on Resume', async () => {
    const w = await worker('public', { [ACCOUNT_RECORD]: linked({ twitch: true }), [JOURNEY]: { billing: attempt({ phase: 'waiting', url: CHECKOUT_URL }) } }, routes)
    expect(await w.runtime.supporterPayFirst.billing('resume')).toEqual({ state: 'waiting', attemptId })
    expect(w.tabs.create).toHaveBeenCalledExactlyOnceWith({ url: CHECKOUT_URL })
    expect(calls(w.fetch).filter(call => call.startsWith('POST '))).toEqual([])
  })

  it.each(Object.keys(LEFTOVERS) as Leftover[])('a Twitch-signed-in account still recovers %s with one Checkout request', async name => {
    const { action, journey } = LEFTOVERS[name]
    const w = await worker('public', { [ACCOUNT_RECORD]: linked({ twitch: true }), [JOURNEY]: await journey() }, {
      ...routes, '/v1/billing/supporter': () => ({ status: 200, json: membership({ accountKind: 'twitch' }) }),
    })
    expect(await w.runtime.supporterPayFirst.billing(action)).toEqual({ state: 'waiting', attemptId })
    expect(calls(w.fetch).filter(call => call === 'POST /v1/billing/checkout')).toHaveLength(1)
    // Only the click navigates; an explicit check recovers the URL for Resume.
    expect(w.tabs.create.mock.calls).toEqual(action === 'checkout' ? [[{ url: CHECKOUT_URL }]] : [])
  })
})

describe('worker start drops what the retired pay-first flows left', () => {
  const restoreLeftovers = () => ({
    restore: { accountId, restoreId: '44444444-4444-4444-8444-444444444444', secret: 'e'.repeat(64), comparisonCode: 'A3B4C5', expiresAt: new Date(Date.now() + 600_000).toISOString(), nextPoll: 0, interval: 5000 },
    restoreStart: { accountId, key: 'f'.repeat(64), until: Date.now() + 600_000, nextRetry: 0 },
    restoreResult: 'expired', restoreRetryUntil: Date.now() + 60_000,
  })

  it('strips Restore with email secrets from the checkout record and keeps a live attempt', async () => {
    const billing = attempt({ phase: 'waiting', url: CHECKOUT_URL, checkoutReceived: true })
    const w = await worker('off', { [ACCOUNT_RECORD]: linked({ installation: true }), [JOURNEY]: { billing, ...restoreLeftovers() } })
    await w.runtime.retireSupporterLeftovers()
    expect(w.disk.data.get(JOURNEY)).toEqual({ billing })
    expect(JSON.stringify([...w.disk.data.values()])).not.toMatch(/e{64}|f{64}/)
    expect(w.disk.writes).toEqual([JOURNEY])
    expect(w.fetch).not.toHaveBeenCalled()
  })

  it('clears an installation key the server never confirmed', async () => {
    const w = await worker('off', { [INSTALLATION_KEY]: { key: 'c'.repeat(64), state: 'pending' }, [JOURNEY]: {} })
    await w.runtime.retireSupporterLeftovers()
    expect(w.disk.data.has(INSTALLATION_KEY)).toBe(false)
    expect(w.disk.writes).toEqual([INSTALLATION_KEY])
    expect(w.fetch).not.toHaveBeenCalled()
  })

  it('keeps a claimed installation key, and writes nothing when nothing is left over', async () => {
    const key = { key: 'c'.repeat(64), state: 'claimed', accountId }
    const journey = { billing: attempt({ phase: 'waiting', url: CHECKOUT_URL, checkoutReceived: true }) }
    const w = await worker('off', { [ACCOUNT_RECORD]: linked({}), [INSTALLATION_KEY]: key, [JOURNEY]: journey })
    await w.runtime.retireSupporterLeftovers()
    expect(w.disk.writes).toEqual([])
    expect(w.disk.data.get(INSTALLATION_KEY)).toEqual(key)
    expect(w.disk.data.get(JOURNEY)).toEqual(journey)
    expect(await w.runtime.supporterAccount.isInstallationIdentity()).toBe(true)
    expect(w.fetch).not.toHaveBeenCalled()
  })
})

/**
 * The signed-in Checkout journeys the mocked e2e suite covered through the
 * retired installation account (it cannot sign in with Twitch), run here in
 * the real worker wiring with a Twitch-signed-in account record.
 */
describe('Twitch-signed-in Checkout in the real worker', () => {
  const signedIn = () => ({ [ACCOUNT_RECORD]: linked({ twitch: true }) })
  const twitchMembership = (extra: Record<string, unknown> = {}) => membership({ accountKind: 'twitch', ...extra })
  const later = (ms: number) => vi.setSystemTime(Date.now() + ms)
  const turn = () => new Promise(resolve => setImmediate(resolve))
  async function until(done: () => boolean, label: string): Promise<void> {
    for (let i = 0; i < 2000 && !done(); i++) await turn()
    expect(done(), label).toBe(true)
  }
  /** Lets a watch tick that schedules nothing run to its end. */
  async function settled(): Promise<void> { for (let i = 0; i < 200; i++) await turn() }
  /** The worker's watch timers, run by hand. */
  function watchTimers(): Array<() => void> {
    const timers: Array<() => void> = []
    vi.stubGlobal('setTimeout', vi.fn((callback: () => void, ms?: number) => { timers.push(ms === 5000 ? callback : () => { throw new Error(`unexpected ${ms} ms timer`) }); return timers.length }))
    return timers
  }
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }) })

  it('confirms a payment with settings closed, applies the chosen finish once, then stops watching', async () => {
    let paid = false
    const cosmetics: unknown[] = []
    const w = await worker('public', { ...signedIn(), 'supporter-finish-intent': { finish: 'halo', setAt: Date.now() - 60_000, accountId } }, {
      '/v1/billing/supporter': () => ({ status: 200, json: paid ? twitchMembership({ status: 'active', features: { 'supporter.banner.v1': true, 'supporter.finish.v1': true } }) : twitchMembership() }),
      '/v1/billing/checkout': () => checkoutCreated(),
      [`/v1/billing/checkout/${attemptId}`]: () => ({ status: 200, json: { attemptId, state: paid ? 'paid' : 'created' } }),
      '/v1/billing/cosmetics': init => { cosmetics.push(JSON.parse(String(init.body))); return { status: 200, json: {} } },
    })
    const timers = watchTimers()
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'waiting', attemptId })
    // Settings closes; the worker's message handler starts the watch.
    expect(await w.runtime.supporterPayFirst.hasPending()).toBe(true)
    w.runtime.watchPendingLink()
    expect(timers).toHaveLength(1)
    later(5000); timers[0]()
    await until(() => timers.length === 2, 'the unpaid attempt keeps the watch going')
    expect(w.keepAlive).toHaveBeenCalledTimes(1)
    expect(cosmetics).toEqual([])
    paid = true
    later(5000); timers[1]()
    await until(() => cosmetics.length === 1 && !journeyOf(w.disk)?.billing, 'the payment is confirmed without settings')
    await settled()
    expect(timers).toHaveLength(2)
    expect(w.keepAlive).toHaveBeenCalledTimes(1)
    expect(cosmetics).toEqual([{ enabled: true, finish: 'halo' }])
    expect(w.disk.data.has('supporter-finish-intent')).toBe(false)
    expect(calls(w.fetch).filter(call => call === `GET /v1/billing/checkout/${attemptId}`)).toHaveLength(2)
    expect(w.tabs.create).toHaveBeenCalledExactlyOnceWith({ url: CHECKOUT_URL })
    expect(await w.runtime.supporterPayFirst.billing('status')).toEqual({ state: 'idle' })
  })

  it('picks the watch back up after a worker restart and stops at the server expiry, keeping the attempt', async () => {
    const routes: Record<string, Route> = {
      '/v1/billing/supporter': () => ({ status: 200, json: twitchMembership() }),
      '/v1/billing/checkout': () => checkoutCreated(12_000),
      [`/v1/billing/checkout/${attemptId}`]: () => ({ status: 200, json: { attemptId, state: 'created' } }),
    }
    const first = await worker('public', signedIn(), routes)
    expect(await first.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'waiting', attemptId })
    const w = await restarted('public', first, routes)
    const timers = watchTimers()
    await w.runtime.resumePendingLink()
    expect(timers).toHaveLength(1)
    const reads = () => calls(w.fetch).filter(call => call === `GET /v1/billing/checkout/${attemptId}`).length
    later(5000); timers[0]()
    await until(() => timers.length === 2, 'watching before the expiry')
    later(5000); timers[1]()
    await until(() => timers.length === 3, 'watching before the expiry')
    // Fifteen seconds in: past the server's twelve-second expiry.
    later(5000); timers[2]()
    await until(() => reads() === 3, 'one last read')
    await settled()
    expect(timers).toHaveLength(3)
    expect(reads()).toBe(3)
    expect(await w.runtime.supporterPayFirst.hasPending()).toBe(false)
    expect(await w.runtime.supporterPayFirst.billing('status')).toEqual({ state: 'still_confirming', attemptId })
    expect(journeyOf(w.disk)?.billing).toMatchObject({ attemptId, url: CHECKOUT_URL })
    expect(calls(w.fetch).filter(call => call.startsWith('POST'))).toEqual([])
    expect(w.tabs.create).not.toHaveBeenCalled()
  })

  it('a 429 says try later, holds across a worker restart for Checkout and the portal, then lets Checkout start', async () => {
    let refused = true
    const routes: Record<string, Route> = {
      '/v1/billing/supporter': () => ({ status: 200, json: twitchMembership() }),
      '/v1/billing/checkout': () => refused ? { status: 429, json: { error: 'try_later' }, headers: { 'Retry-After': '540' } } : checkoutCreated(),
    }
    const first = await worker('public', signedIn(), routes)
    const retryAt = Date.now() + 540_000
    expect(await first.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'try_later', retryAt })
    expect(first.tabs.create).not.toHaveBeenCalled()
    const w = await restarted('public', first, routes)
    later(60_000)
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'try_later', retryAt })
    expect(await w.runtime.supporterPayFirst.billing('portal')).toEqual({ state: 'try_later', retryAt })
    expect(w.fetch).not.toHaveBeenCalled()
    refused = false
    vi.setSystemTime(retryAt + 1000)
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'waiting', attemptId })
    expect(calls(w.fetch)).toEqual(['GET /v1/billing/supporter', 'POST /v1/billing/checkout'])
    expect(w.tabs.create).toHaveBeenCalledExactlyOnceWith({ url: CHECKOUT_URL })
  })

  it('a refused Checkout says it never opened (nothing was charged) and a later click starts again', async () => {
    let refuse = true
    const w = await worker('public', signedIn(), {
      '/v1/billing/supporter': () => ({ status: 200, json: twitchMembership() }),
      '/v1/billing/checkout': () => refuse ? { status: 503, json: { error: 'billing_unavailable', attemptId } } : checkoutCreated(),
      [`/v1/billing/checkout/${attemptId}`]: () => ({ status: 200, json: { attemptId, state: 'failed' } }),
    })
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'checkout_not_opened' })
    expect(w.tabs.create).not.toHaveBeenCalled()
    expect(await w.runtime.supporterPayFirst.billing('status')).toEqual({ state: 'checkout_not_opened' })
    expect(await w.runtime.supporterPayFirst.hasPending()).toBe(false)
    refuse = false
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'waiting', attemptId })
    expect(w.tabs.create).toHaveBeenCalledExactlyOnceWith({ url: CHECKOUT_URL })
    expect(calls(w.fetch)).toEqual(['GET /v1/billing/supporter', 'POST /v1/billing/checkout', `GET /v1/billing/checkout/${attemptId}`, 'GET /v1/billing/supporter', 'POST /v1/billing/checkout'])
  })

  it('recovers a lost Checkout reply on an explicit check without navigating, and Resume opens it once', async () => {
    let lost = true
    const w = await worker('public', signedIn(), {
      '/v1/billing/supporter': () => ({ status: 200, json: twitchMembership() }),
      '/v1/billing/checkout': () => { if (lost) { lost = false; throw new TypeError('Failed to fetch') } return checkoutCreated() },
    })
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'confirming' })
    expect(await w.runtime.supporterPayFirst.billing('check')).toEqual({ state: 'waiting', attemptId })
    expect(w.tabs.create).not.toHaveBeenCalled()
    expect(await w.runtime.supporterPayFirst.billing('resume')).toEqual({ state: 'waiting', attemptId })
    expect(w.tabs.create).toHaveBeenCalledExactlyOnceWith({ url: CHECKOUT_URL })
    const posts = w.fetch.mock.calls.filter(([url, init]) => init?.method === 'POST' && new URL(url).pathname === '/v1/billing/checkout')
    expect(posts).toHaveLength(2)
    for (const [, init] of posts) expect(init?.headers).toMatchObject({ Authorization: `Bearer ${'a'.repeat(64)}` })
  })

  it('waits through a slow Stripe session for Checkout and the portal, while other account reads keep the short budget', async () => {
    const budgets = new WeakMap<AbortSignal, number>()
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => { const signal = new AbortController().signal; budgets.set(signal, ms); return signal })
    // Stripe takes 13 s to create each session: past a 12 s budget, inside a 40 s one.
    const slow = (reply: () => ReturnType<Route>): Route => init => {
      if ((budgets.get(init.signal!) ?? 0) <= 13_000) throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      return reply()
    }
    const w = await worker('public', signedIn(), {
      '/v1/billing/supporter': () => ({ status: 200, json: twitchMembership() }),
      '/v1/billing/checkout': slow(() => checkoutCreated()),
      '/v1/billing/portal': slow(() => ({ status: 200, json: { url: PORTAL_URL } })),
    })
    expect(await w.runtime.supporterPayFirst.billing('checkout')).toEqual({ state: 'waiting', attemptId })
    expect(await w.runtime.supporterPayFirst.billing('portal')).toEqual({ state: 'idle' })
    expect(w.tabs.create.mock.calls).toEqual([[{ url: CHECKOUT_URL }], [{ url: PORTAL_URL }]])
    expect(w.fetch.mock.calls.map(([url, init]) => `${new URL(url).pathname} ${budgets.get(init!.signal!)}`)).toEqual([
      '/v1/billing/supporter 12000', '/v1/billing/checkout 40000', '/v1/billing/supporter 12000', '/v1/billing/portal 40000',
    ])
  })
})

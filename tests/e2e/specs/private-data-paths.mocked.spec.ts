import { test, expect } from '../helpers/testFixtures.ts'
import { closeExtensionContext, launchExtensionContext, relaunchExtensionContext, seedExtensionStorage, type LaunchedExtension } from '../helpers/extensionContext.ts'
import { installMockApi } from '../helpers/mockApi.ts'
import { installTwitchFixtures, openTwitchChannel } from '../helpers/mockTwitch.ts'
import { audit, auditRequests, shapeOf, watchCredentialModes, type RequestRule, type SeenRequest } from '../helpers/requestAudit.ts'

/**
 * What leaves the browser in each consent state, checked on the packaged
 * extension in a disposable profile. Every credential and record is synthetic.
 */
const API = 'https://api.streampulse.stream'
const ACCOUNT_ID = '22222222-2222-4222-8222-222222222222'
const BEARER = 'a'.repeat(64)
const PROTECT = `spdev_${'e'.repeat(64)}`
const STORE_BUILD = (process.env.EXTENSION_TARGET ?? 'development') !== 'development'
const COOKIE = 'streampulse_fixture_session'
/** The badge list is one public file, the same for everyone. Only development builds hold the key it needs. */
const BADGES: RequestRule = { method: 'GET', origin: API, path: /^\/v1\/billing\/badges$/ }
const LOGIN = /^[a-z0-9_]{3,25}$/, ID = /^\d{1,20}$/, WORD = /^[a-z0-9_-]{1,24}$/i, BOOL = /^(true|false|0|1)$/, TIME = /^[0-9TZ:.%+-]{4,40}$/
/** Every request a signed-out reader's extension may make, with the fields each may carry. */
const PUBLIC_READS: readonly RequestRule[] = [
  { method: 'GET', origin: API, path: /^\/v1\/extension\/health$/ },
  { method: 'GET', origin: API, path: /^\/v1\/extension\/pulse\/channels\/fixturechan(\/coverage)?$/, query: { window: WORD, limit: ID } },
  { method: 'GET', origin: API, path: /^\/v1\/extension\/pulse\/streams\/\d+$/, query: { allowLiveBridge: BOOL, login: LOGIN, window: WORD } },
  { method: 'GET', origin: API, path: /^\/v1\/analytics\/channels\/fixturechan\/streams$/, query: { limit: ID } },
  { method: 'GET', origin: API, path: /^\/v1\/analytics\/moments\/picture$/, query: { login: LOGIN, stream: WORD, t: ID, vod: ID } },
  { method: 'GET', origin: API, path: /^\/v1\/channels\/fixturechan\/streams\/history$/, query: { period: WORD } },
  { method: 'GET', origin: API, path: /^\/v1\/channels\/fixturechan\/clips$/, query: { startedAt: TIME, endedAt: TIME, cursor: /^.{0,200}$/ } },
  { method: 'GET', origin: API, path: /^\/v1\/portal\/analytics\/streams\/\d+\/minutes$/, query: { afterOffset: ID } },
  { method: 'GET', origin: 'https://www.twitch.tv', path: /^\/fixturechan$/ },
  { method: 'POST', origin: 'https://gql.twitch.tv', path: /^\/gql$/, body: ['query', 'variables'], headers: ['client-id'] },
  { method: 'GET', origin: 'https://static-cdn.jtvnw.net', path: /^\/emoticons\/v2\/[^/]+\/default\/(dark|light)\/\d\.\d$/ },
]
const rules = () => STORE_BUILD ? PUBLIC_READS : [...PUBLIC_READS, BADGES]
const isBadgeRead = (request: SeenRequest) => request.origin === API && request.path === '/v1/billing/badges'
const PRIVATE_PATH = /^\/v1\/(account|billing|pulse\/bookmarks|extension\/(auth|me|feedback|diagnostics|analytics))/
const MOMENT = { id: 'moment', channel: 'fixturechan', title: 'Clutch round', streamId: '123456789', vodId: '2806037629', offsetSeconds: 100, availability: 'unresolved' }

type Call = { method: string; path: string; auth: 'none' | 'account' | 'protect' | 'other'; cookie: boolean; body: Record<string, unknown> | null }
type Account = { syncEnabled: boolean; offElsewhere: boolean; revoked: boolean }

/** Records every API request, credentials reduced to their kind, and plays the account's side. `unreachable`: this browser cannot reach it. */
async function recordApi(extension: LaunchedExtension, calls: Call[], account: Account, unreachable = { now: false }) {
  await extension.context.route(`${API}/**`, async route => {
    const request = route.request()
    const headers = await request.allHeaders()
    const authorization = headers.authorization
    const path = new URL(request.url()).pathname
    const body = request.postData() ? request.postDataJSON() as Record<string, unknown> : null
    calls.push({ method: request.method(), path, cookie: 'cookie' in headers, body,
      auth: !authorization ? 'none' : authorization === `Bearer ${BEARER}` ? 'account' : authorization === `Bearer ${PROTECT}` ? 'protect' : 'other' })
    if (unreachable.now) return route.abort('internetdisconnected')
    if (path === '/v1/account/device-links') return route.fulfill({ status: 201, json: { pollingSecret: 'd'.repeat(64), code: 'ABCDE-12345', expiresAt: new Date(Date.now() + 600_000).toISOString() } })
    if (path === '/v1/account/device-links/poll') return route.fulfill({ status: 200, json: { state: 'approved', accountId: ACCOUNT_ID, deviceId: '11111111-1111-4111-8111-111111111111',
      token: BEARER, refreshToken: 'b'.repeat(64), expiresAt: new Date(Date.now() + 20 * 86_400_000).toISOString(), refreshExpiresAt: new Date(Date.now() + 80 * 86_400_000).toISOString() } })
    if (path === '/v1/account/devices/disconnect') return route.fulfill({ status: 204 })
    if (account.revoked && authorization === `Bearer ${BEARER}`) return route.fulfill({ status: 401, json: { error: 'invalid_authorization' } })
    if (path === '/v1/pulse/bookmarks') return route.fulfill({ status: 200, json: { items: [] } })
    if (path === '/v1/account/history/settings') {
      if (typeof body?.syncEnabled === 'boolean') account.syncEnabled = body.syncEnabled
      return route.fulfill({ status: 200, json: { syncEnabled: account.syncEnabled, retentionDays: 30 } })
    }
    if (path === '/v1/account/history/sync') {
      const settings = { syncEnabled: account.syncEnabled && !account.offElsewhere, retentionDays: 30 }
      if (!settings.syncEnabled) return route.fulfill({ status: 409, json: { error: 'history_sync_off', settings } })
      return route.fulfill({ status: 200, json: { settings, entries: [], cursor: `h1.${Date.now() * 1000}`, reset: false } })
    }
    return route.fallback()
  })
}

async function openOptions(extension: LaunchedExtension) {
  await extension.page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
}
const send = (extension: LaunchedExtension, message: unknown) =>
  extension.page.evaluate(value => chrome.runtime.sendMessage(value), message)
const load = (extension: LaunchedExtension) => send(extension, { type: 'MY_MOMENTS', action: 'load' })
async function mutate(extension: LaunchedExtension, command: unknown) {
  const { snapshot } = await load(extension)
  return send(extension, { type: 'MY_MOMENTS', action: 'mutate', scope: snapshot.scope, command })
}
async function link(extension: LaunchedExtension) {
  expect((await send(extension, { type: 'SUPPORTER_ACCOUNT', action: 'start' })).account.state).toBe('pending')
  await expect.poll(async () => (await send(extension, { type: 'SUPPORTER_ACCOUNT', action: 'poll' })).account.state, { timeout: 15_000, intervals: [1000] }).toBe('linked')
}
/** A session cookie a signed-in website visit could leave for the API's host. */
const plantCookie = (extension: LaunchedExtension) => extension.context.addCookies([
  { name: COOKIE, value: 'synthetic', domain: 'api.streampulse.stream', path: '/', secure: true, httpOnly: true, sameSite: 'None' }])
const attachShapes = (info: Parameters<typeof attach>[0], name: string, requests: readonly SeenRequest[]) =>
  info.attach(name, { contentType: 'application/json', body: JSON.stringify(requests.map(shapeOf), null, 2) })
/** A confirmed 10-second watch, as the panel reports it from the Twitch tab. */
const recordJump = (extension: LaunchedExtension, offsetSeconds: number) => extension.serviceWorker.evaluate(async reference => {
  const tab = (await chrome.tabs.query({ url: 'https://www.twitch.tv/*' }))[0]
  const [response] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, world: 'ISOLATED', args: [reference], func: async ref => {
    const status = await chrome.runtime.sendMessage({ type: 'MOMENT_CAPTURE', action: 'status' })
    return { enabled: status.enabled, ...await chrome.runtime.sendMessage({ type: 'MOMENT_CAPTURE', action: 'record', epoch: status.epoch, watchedSeconds: 10, reference: ref }) }
  } })
  return response.result
}, { ...MOMENT, offsetSeconds })
const sendFromTwitch = (extension: LaunchedExtension, message: Record<string, unknown>) => extension.serviceWorker.evaluate(async value => {
  const tab = (await chrome.tabs.query({ url: 'https://www.twitch.tv/*' }))[0]
  const [response] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, world: 'ISOLATED', args: [value],
    func: request => chrome.runtime.sendMessage(request) })
  return response.result
}, message)
/** Every value the extension keeps, by store, to show where a credential is and is not. */
const holds = (extension: LaunchedExtension, needle: string) => extension.serviceWorker.evaluate(async text => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('pulse-account-private-v1', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('account')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(new Error('open failed'))
  })
  const records = await new Promise<unknown>((resolve, reject) => {
    const request = db.transaction('account').objectStore('account').getAll()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('read failed'))
  }).finally(() => db.close())
  const has = (value: unknown) => JSON.stringify(value).includes(text)
  return { private: has(records), local: has(await chrome.storage.local.get(null)), sync: has(await chrome.storage.sync.get(null)), session: has(await chrome.storage.session.get(null)) }
}, needle)

const attach = (info: { attach: (name: string, options: { body: string; contentType: string }) => Promise<void> }, name: string, calls: Call[]) =>
  info.attach(name, { contentType: 'application/json', body: JSON.stringify(calls.map(call => ({ ...call, body: call.body && Object.fromEntries(Object.entries(call.body).map(([key, value]) =>
    [key, /token|secret/i.test(key) ? '[redacted]' : value])) })), null, 2) })

test('a fresh signed-out install reads public activity and sends nothing private', async ({ extension, prepare }, info) => {
  await prepare()
  await plantCookie(extension)
  const traffic = auditRequests(extension.context)
  const modes = await watchCredentialModes(extension.serviceWorker)
  const calls: Call[] = []
  await recordApi(extension, calls, { syncEnabled: false, offElsewhere: false, revoked: false })
  const twitch = await extension.context.newPage()
  await openTwitchChannel(twitch)
  await expect.poll(() => calls.some(call => call.path === '/v1/extension/pulse/channels/fixturechan')).toBe(true)
  await openOptions(extension)

  // History starts off: a watched jump is not kept. An explicit save is, on this device.
  const refused = await recordJump(extension, 100)
  expect(refused).toMatchObject({ enabled: false, ok: false })
  const saved = await mutate(extension, { kind: 'save', reference: MOMENT })
  expect(saved.snapshot.moments).toHaveLength(1)
  // The hosted API refuses a VOD hint from a signed-out browser, so none is sent.
  const hint = await sendFromTwitch(extension, { type: 'HINT_VOD', login: 'fixturechan', streamId: '123456789', vodId: '2806037629' })
  expect(hint).toEqual({ ok: false, error: 'vod_hint 401' })

  const seen = await traffic.settled()
  await attachShapes(info, 'signed-out-requests', seen)
  // Destination, route, query fields, body and every header, against the list above.
  expect(audit(seen, rules())).toEqual([])
  expect(seen.filter(isBadgeRead).length > 0).toBe(!STORE_BUILD)
  // The browser held a cookie for the API's host the whole time, and no worker read asked for it.
  expect((await extension.context.cookies(API)).map(cookie => cookie.name)).toEqual([COOKIE])
  const asked = await modes()
  expect(asked.length).toBeGreaterThan(0)
  expect(new Set(asked)).toEqual(new Set([`omit ${API}`]))
})

test('the request check itself notices a cookie, a credential, a query field, a body and a wrong destination', async ({ extension, prepare }) => {
  await prepare()
  await plantCookie(extension)
  await recordApi(extension, [], { syncEnabled: false, offElsewhere: false, revoked: false })
  await extension.context.route('https://elsewhere.example/**', route => route.fulfill({ status: 200, json: {} }))
  /** What the check says about one request the extension's own worker makes. */
  const verdict = async (url: string, init: RequestInit = {}) => {
    const traffic = auditRequests(extension.context)
    await extension.serviceWorker.evaluate(async ([to, options]) => { await fetch(to, options).catch(() => {}) }, [url, init] as const)
    const seen = (await traffic.settled()).filter(request => `${request.origin}${request.path}` === url.split('?')[0] && request.method !== 'OPTIONS')
    traffic.stop()
    expect(seen).toHaveLength(1)
    return audit(seen, [...PUBLIC_READS, BADGES]).flatMap(entry => entry.problems)
  }
  const badges = `${API}/v1/billing/badges`
  expect(await verdict(badges, { credentials: 'omit' })).toEqual([])
  expect(await verdict(badges, { credentials: 'include' })).toEqual(['credential header cookie'])
  expect(await verdict(badges, { credentials: 'omit', headers: { Authorization: `Bearer ${BEARER}` } })).toEqual(['credential header authorization'])
  expect(await verdict(badges, { credentials: 'omit', headers: { 'X-Device-Token': PROTECT } })).toEqual(['credential header x-device-token'])
  expect(await verdict(`${badges}?viewer=synthetic`, { credentials: 'omit' })).toEqual(['query field viewer'])
  // One name twice: the odd value is seen in either place, and a repeat is a fault even when both look right.
  const clips = `${API}/v1/analytics/channels/fixturechan/streams`
  expect(await verdict(`${clips}?limit=20`, { credentials: 'omit' })).toEqual([])
  expect(await verdict(`${clips}?limit=synthetic-note&limit=20`, { credentials: 'omit' })).toEqual(['query value of limit', 'query field limit repeated'])
  expect(await verdict(`${clips}?limit=20&limit=synthetic-note`, { credentials: 'omit' })).toEqual(['query value of limit', 'query field limit repeated'])
  expect(await verdict(`${clips}?limit=20&limit=20`, { credentials: 'omit' })).toEqual(['query field limit repeated'])
  expect(await verdict(`${API}/v1/extension/health`, { credentials: 'omit', method: 'POST', body: '{"watched":1}' })).toEqual(['destination not allowed'])
  expect(await verdict('https://elsewhere.example/v1/billing/badges', { credentials: 'omit' })).toEqual(['destination not allowed'])
  expect(audit([{ method: 'GET', origin: API, path: '/v1/billing/badges', query: [], headers: {}, body: '{"watched":1}' }], [BADGES])[0]?.problems).toEqual(['unexpected body'])
  // The store build has no key for the list, so there the same plain read is a fault.
  expect(audit([{ method: 'GET', origin: API, path: '/v1/billing/badges', query: [], headers: {}, body: null }], PUBLIC_READS)[0]?.problems).toEqual(['destination not allowed'])
})

test('sync, restart, a withdrawal elsewhere and sign-out each stop the uploads they should', async ({}, info) => {
  test.setTimeout(90_000)
  // Its own profile: the shared fixture cannot follow a restart.
  let extension = await launchExtensionContext()
  try {
    await installFixtures(extension)
    await seedExtensionStorage(extension.serviceWorker)
    const account: Account = { syncEnabled: false, offElsewhere: false, revoked: false }
    let calls: Call[] = []
    await recordApi(extension, calls, account)
    await openOptions(extension)
    await link(extension)
    let twitch = await extension.context.newPage()
    await openTwitchChannel(twitch)

    // Sync declined: history kept here, nothing about it sent.
    await mutate(extension, { kind: 'preferences', value: { captureHistory: true, retentionDays: 30 } })
    expect(await recordJump(extension, 100)).toMatchObject({ enabled: true, ok: true })
    await load(extension)
    expect(calls.filter(call => call.path === '/v1/account/history/sync')).toEqual([])
    expect(calls.filter(call => call.path === '/v1/account/history/settings').every(call => !Object.keys(call.body ?? {}).length)).toBe(true)
    await attach(info, 'sync-declined-requests', calls)

    // Sync on: the jump goes to the account with the fields the page names, and no others.
    await mutate(extension, { kind: 'history-sync', enabled: true })
    await load(extension)
    const uploads = () => calls.filter(call => call.path === '/v1/account/history/sync').flatMap(call => call.body!.entries as Array<Record<string, unknown>>)
    await expect.poll(() => uploads().length).toBeGreaterThan(0)
    expect(uploads()[0]).toEqual({ login: 'fixturechan', streamId: '123456789', vodId: '2806037629', offsetSeconds: 100, title: 'Clutch round', jumpedAt: expect.any(String) })
    // Nobody opens the library: the panel's own schedule sends the next watch.
    expect(await recordJump(extension, 160)).toMatchObject({ ok: true })
    await expect.poll(() => uploads().filter(entry => entry.offsetSeconds === 160).length, { timeout: 15_000 }).toBe(1)
    await attach(info, 'sync-on-requests', calls)

    // A browser restart keeps the link and the choice.
    extension = await relaunchExtensionContext(extension)
    await installFixtures(extension)
    calls = []
    await recordApi(extension, calls, account)
    await openOptions(extension)
    expect((await send(extension, { type: 'SUPPORTER_ACCOUNT', action: 'status' })).account).toMatchObject({ state: 'linked', accountId: ACCOUNT_ID })
    await load(extension)
    await expect.poll(() => calls.some(call => call.path === '/v1/account/history/sync' && call.auth === 'account')).toBe(true)

    // Turned off on another browser, and this one has not heard. The next watch
    // makes it ask, with nothing about the watch in the question, and stays here.
    twitch = await extension.context.newPage()
    await openTwitchChannel(twitch)
    account.offElsewhere = true
    account.syncEnabled = false
    const before = calls.length
    const since = (path: string) => calls.slice(before).filter(call => call.path === path)
    expect(await recordJump(extension, 200)).toMatchObject({ ok: true })
    await expect.poll(() => since('/v1/account/history/settings').length, { timeout: 15_000 }).toBeGreaterThan(0)
    expect(since('/v1/account/history/settings').every(call => !Object.keys(call.body ?? {}).length)).toBe(true)
    await new Promise(resolve => setTimeout(resolve, 2_500))
    expect(since('/v1/account/history/sync')).toEqual([])
    // Opening the library keeps the watch on this device and still sends nothing.
    const kept = await load(extension)
    expect(kept.snapshot.moments.filter((moment: { jumpedAt?: number }) => moment.jumpedAt !== undefined)).toHaveLength(3)
    expect(await recordJump(extension, 260)).toMatchObject({ ok: true })
    await load(extension)
    await new Promise(resolve => setTimeout(resolve, 2_500))
    expect(since('/v1/account/history/sync')).toEqual([])
    await attach(info, 'restart-and-withdrawal-requests', calls)

    // Sign out: the server is told, the credential goes, and nothing sent later carries one.
    await send(extension, { type: 'SUPPORTER_ACCOUNT', action: 'disconnect' })
    expect(calls.filter(call => call.path === '/v1/account/devices/disconnect')).toHaveLength(1)
    expect(await holds(extension, BEARER)).toEqual({ private: false, local: false, sync: false, session: false })
    calls.length = 0
    await sendFromTwitch(extension, { type: 'GET_PULSE', login: 'fixturechan', fresh: true })
    await expect.poll(() => calls.some(call => call.path.startsWith('/v1/extension/pulse/channels/'))).toBe(true)
    const after = await load(extension)
    expect(after.snapshot.scope).toBe(`${API}|local`)
    await attach(info, 'signed-out-again-requests', calls)
    expect(calls.filter(call => call.auth !== 'none' || PRIVATE_PATH.test(call.path))).toEqual([])
  } finally { await closeExtensionContext(extension) }
})

test('two browsers: an off made offline is finished when the worker starts again, and the other browser stops at its next watch', async ({}, info) => {
  test.setTimeout(120_000)
  const account: Account = { syncEnabled: false, offElsewhere: false, revoked: false }
  const first = { calls: [] as Call[], unreachable: { now: false }, extension: await launchExtensionContext() }
  const second = { calls: [] as Call[], unreachable: { now: false }, extension: await launchExtensionContext() }
  const uploads = (browser: typeof first) => browser.calls.filter(call => call.path === '/v1/account/history/sync')
    .flatMap(call => (call.body?.entries ?? []) as Array<Record<string, unknown>>).map(entry => entry.offsetSeconds)
  const offs = (browser: typeof first) => browser.calls.filter(call => call.path === '/v1/account/history/settings' && call.body?.syncEnabled === false)
  const personal = (browser: typeof first, change?: 'wait is over') => browser.extension.serviceWorker.evaluate(async change => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('pulse-my-moments-v1', 1)
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(new Error('open failed'))
    })
    try {
      return await new Promise<{ history: number; sync?: Record<string, unknown> }>((resolve, reject) => {
        const tx = db.transaction('personal', 'readwrite'), store = tx.objectStore('personal')
        const cursor = store.openCursor()
        let found: { history: number; sync?: Record<string, unknown> } = { history: 0 }
        cursor.onsuccess = () => {
          const at = cursor.result
          if (!at) return
          if (String(at.key).includes('|account:')) {
            const value = at.value as { history: unknown[]; accountSync?: Record<string, unknown> }
            if (change && value.accountSync?.offRetryAt !== undefined) { value.accountSync.offRetryAt = 0; at.update(value) }
            found = { history: value.history.length, sync: value.accountSync }
          }
          at.continue()
        }
        tx.oncomplete = () => resolve(found)
        tx.onerror = tx.onabort = () => reject(new Error('read failed'))
      })
    } finally { db.close() }
  }, change)
  try {
    for (const browser of [first, second]) {
      await installFixtures(browser.extension)
      await seedExtensionStorage(browser.extension.serviceWorker)
      await recordApi(browser.extension, browser.calls, account, browser.unreachable)
      await openOptions(browser.extension)
      await link(browser.extension)
      await openTwitchChannel(await browser.extension.context.newPage())
      // On before the second browser signs in: a browser asks at most every few minutes whether its account syncs.
      if (browser === first) await mutate(first.extension, { kind: 'history-sync', enabled: true })
    }
    expect(await recordJump(first.extension, 100)).toMatchObject({ enabled: true, ok: true })
    // The second browser learns the account syncs, and keeps its own watches from then on.
    await load(second.extension)
    expect(await recordJump(second.extension, 110)).toMatchObject({ enabled: true, ok: true })
    await load(second.extension)
    await expect.poll(() => uploads(second)).toContain(110)

    // Off, with StreamPulse out of reach: nothing more leaves this browser, and it says the copy may still exist.
    first.unreachable.now = true
    const { snapshot } = await mutate(first.extension, { kind: 'history-sync', enabled: false })
    expect(snapshot.historySync).toEqual({ state: 'off', deleting: true })
    expect(account.syncEnabled).toBe(true)
    first.calls.length = 0
    expect(await recordJump(first.extension, 120)).toMatchObject({ ok: true })
    await new Promise(resolve => setTimeout(resolve, 2_500))
    expect(uploads(first)).toEqual([])
    expect((await personal(first)).history).toBeGreaterThan(0)

    // The account was never told, so the other browser still syncs.
    expect(await recordJump(second.extension, 130)).toMatchObject({ ok: true })
    await load(second.extension)
    await expect.poll(() => uploads(second)).toContain(130)

    // Back online and past the wait. The worker starts again; nobody opens My Moments.
    await first.extension.page.goto('about:blank')
    await personal(first, 'wait is over')
    first.unreachable.now = false
    first.calls.length = 0
    const cdp = await first.extension.context.newCDPSession(first.extension.page)
    const versions = new Map<string, { versionId: string; scriptURL: string; runningStatus: string }>()
    cdp.on('ServiceWorker.workerVersionUpdated', event => { for (const version of event.versions) versions.set(version.versionId, version) })
    await cdp.send('ServiceWorker.enable')
    const worker = () => [...versions.values()].find(version => version.scriptURL.startsWith(`chrome-extension://${first.extension.extensionId}/`))
    await expect.poll(() => worker()?.runningStatus).toBe('running')
    await cdp.send('ServiceWorker.stopWorker', { versionId: worker()!.versionId })
    await expect.poll(() => worker()?.runningStatus).toBe('stopped')
    await cdp.send('ServiceWorker.startWorker', { scopeURL: `chrome-extension://${first.extension.extensionId}/` })
    await expect.poll(() => offs(first).length, { timeout: 20_000 }).toBe(1)
    expect(offs(first)[0]).toMatchObject({ method: 'POST', auth: 'account', cookie: false, body: { syncEnabled: false } })
    expect(uploads(first)).toEqual([])
    expect(account.syncEnabled).toBe(false)

    // The other browser asks before its next watch leaves, hears no, and keeps the watch.
    second.calls.length = 0
    expect(await recordJump(second.extension, 140)).toMatchObject({ ok: true })
    await load(second.extension)
    await new Promise(resolve => setTimeout(resolve, 2_500))
    expect(uploads(second)).toEqual([])
    const kept = await load(second.extension)
    expect(kept.snapshot.historySync).toEqual({ state: 'off' })
    expect(kept.snapshot.moments.some((moment: { offsetSeconds: number }) => moment.offsetSeconds === 140)).toBe(true)
    await attach(info, 'first-browser-after-restart', first.calls)
    await attach(info, 'second-browser-after-off', second.calls)
  } finally { await closeExtensionContext(first.extension); await closeExtensionContext(second.extension) }
})

test('a device the account revoked forgets its credential and stops asking', async ({ extension, prepare }, info) => {
  await prepare()
  const account: Account = { syncEnabled: false, offElsewhere: false, revoked: false }
  const calls: Call[] = []
  await recordApi(extension, calls, account)
  await openOptions(extension)
  await link(extension)
  expect(await holds(extension, BEARER)).toEqual({ private: true, local: false, sync: false, session: false })
  account.revoked = true
  await load(extension)
  expect(await holds(extension, BEARER)).toEqual({ private: false, local: false, sync: false, session: false })
  calls.length = 0
  await load(extension)
  await attach(info, 'revoked-requests', calls)
  expect(calls.filter(call => call.auth !== 'none')).toEqual([])
})

test('a Protect credential stays in private storage and goes only to routes that check it', async ({ extension, prepare }, info) => {
  await prepare()
  // The first boot writes an empty record; the credential replaces it once that is done.
  await extension.serviceWorker.evaluate(async token => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('pulse-account-private-v1', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('account')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(new Error('open failed'))
    })
    const key = 'deviceCredential:https://api.streampulse.stream'
    const read = () => new Promise<unknown>(resolve => {
      const request = db.transaction('account').objectStore('account').get(key)
      request.onsuccess = () => resolve(request.result)
    })
    for (let tries = 0; await read() !== false && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 100))
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('account', 'readwrite')
      tx.objectStore('account').put({ token, principalId: 'c'.repeat(64), deviceId: `dev_${'b'.repeat(32)}`, expiresAt: new Date(Date.now() + 86_400_000).toISOString(), principalKind: 'device' }, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(new Error('seed failed'))
    })
    db.close()
  }, PROTECT)
  const calls: Call[] = []
  await recordApi(extension, calls, { syncEnabled: false, offElsewhere: false, revoked: false })
  const twitch = await extension.context.newPage()
  await openTwitchChannel(twitch)
  await expect.poll(() => calls.find(call => call.path === '/v1/extension/pulse/channels/fixturechan')?.auth).toBe('protect')
  expect(await holds(extension, PROTECT)).toEqual({ private: true, local: false, sync: false, session: false })
  await openOptions(extension)
  await send(extension, { type: 'HEALTH' })
  await sendFromTwitch(extension, { type: 'LIST_PAST_VODS', login: 'fixturechan' })
  await sendFromTwitch(extension, { type: 'GET_CLIP', login: 'fixturechan', startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T01:00:00Z' })
  await attach(info, 'protect-requests', calls)
  for (const path of ['/v1/extension/health', '/v1/analytics/channels/fixturechan/streams', '/v1/channels/fixturechan/streams/history', '/v1/channels/fixturechan/clips']) {
    const reads = calls.filter(call => call.path === path)
    expect(reads.length, path).toBeGreaterThan(0)
    expect(new Set(reads.map(call => call.auth)), path).toEqual(new Set(['none']))
  }
})

async function installFixtures(extension: LaunchedExtension) {
  await installMockApi(extension.context, 'live-ready')
  await installTwitchFixtures(extension.context, { kind: 'live', login: 'fixturechan', vodId: '2806037629' })
}

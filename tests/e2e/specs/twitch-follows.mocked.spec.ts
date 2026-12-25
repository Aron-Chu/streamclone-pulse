import type { BrowserContext, Request, Worker } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/**
 * Widget-ideas ★T1 with ★U1: Your streamers with the viewer's Twitch follows,
 * at 340 px, now Across Twitch's Following tab (panel-simplified ★T1); its
 * "N live" button opens the card. Twitch is mocked whole: the sign-in window is a stand-in the test
 * puts in the worker, and validate, revoke and Helix answer from routes here.
 * Nothing reaches the real Twitch.
 *
 * The client ID is the build's (PULSE_TWITCH_FOLLOWS_CLIENT_ID, never checked
 * in). Run the connected tests against a build made with a made-up one and the
 * same value in PULSE_FOLLOWS_E2E_CLIENT_ID; without it, only the "not in this
 * build" test runs, against the plain build.
 */
const CLIENT_ID = process.env.PULSE_FOLLOWS_E2E_CLIENT_ID?.trim() ?? ''
const TOKEN = 'e2efollowstoken0123456789abcdef'
const HUB = {
  generatedAt: new Date().toISOString(),
  poolSize: 2,
  liveChannels: [
    { login: 'fixturechan', displayName: 'FixtureChan', category: 'Just Chatting', viewers: 41_200, chatPerMin: 300, coverageState: 'synced' },
    { login: 'tarik', displayName: 'tarik', category: 'VALORANT', viewers: 18_000, coverageState: 'stats_only' },
  ],
}
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const stream = (login: string, name: string, game: string, viewers: number, minutes: number) =>
  ({ user_login: login, user_name: name, game_name: game, viewer_count: viewers, started_at: ago(minutes), type: 'live' })
const FOLLOWED = [
  stream('smallfollow', 'SmallFollow', 'Art', 900, 30),
  stream('bigfollow', 'BigFollow', 'Grand Theft Auto V', 52_000, 125),
  stream('hideme', 'HideMe', 'Chess', 3_000, 60),
]

type Twitch = { asked: string[]; revoked: string[]; unknown: string[]; validate: 200 | 401; helix: 200 | 401 }

/** Every request to Twitch's API and sign-in hosts, answered here; anything else there is a 404 and is noted. */
async function mockTwitch(context: BrowserContext): Promise<Twitch> {
  const twitch: Twitch = { asked: [], revoked: [], unknown: [], validate: 200, helix: 200 }
  const bearer = (request: Request, scheme: string) => request.headers().authorization === `${scheme} ${TOKEN}`
  await context.route('https://id.twitch.tv/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    twitch.asked.push(`${request.method()} ${url.host}${url.pathname}`)
    if (url.pathname === '/oauth2/validate' && bearer(request, 'OAuth')) {
      return twitch.validate === 401
        ? route.fulfill({ status: 401, json: { status: 401, message: 'invalid access token' } })
        : route.fulfill({ json: { client_id: CLIENT_ID, login: 'viewerone', user_id: '4242', scopes: ['user:read:follows'], expires_in: 5_000_000 } })
    }
    if (url.pathname === '/oauth2/revoke' && request.method() === 'POST') {
      twitch.revoked.push(request.postData() ?? '')
      return route.fulfill({ status: 200, body: '' })
    }
    twitch.unknown.push(request.url())
    return route.fulfill({ status: 404, json: {} })
  })
  await context.route('https://api.twitch.tv/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    twitch.asked.push(`${request.method()} ${url.host}${url.pathname}`)
    if (!bearer(request, 'Bearer') || request.headers()['client-id'] !== CLIENT_ID || request.method() !== 'GET') {
      twitch.unknown.push(`${request.method()} ${request.url()}`)
      return route.fulfill({ status: 400, json: {} })
    }
    if (twitch.helix === 401) return route.fulfill({ status: 401, json: { status: 401, message: 'Invalid OAuth token' } })
    if (url.pathname === '/helix/streams/followed' && url.searchParams.get('user_id') === '4242') return route.fulfill({ json: { data: FOLLOWED, pagination: {} } })
    if (url.pathname === '/helix/channels/followed' && url.searchParams.get('user_id') === '4242') return route.fulfill({ json: { total: 40, data: [], pagination: {} } })
    if (url.pathname === '/helix/streams' && url.searchParams.getAll('user_login').join() === 'tarik,awaychan') {
      return route.fulfill({ json: { data: [stream('tarik', 'tarik', 'VALORANT', 18_000, 200)], pagination: {} } })
    }
    if (url.pathname === '/helix/users') return route.fulfill({ json: { data: [] } })
    twitch.unknown.push(request.url())
    return route.fulfill({ status: 404, json: {} })
  })
  return twitch
}

/** Twitch's sign-in window, stood in for in the worker: it answers with `state` as given, or another. */
async function standInSignIn(worker: Worker, answer: 'same-state' | 'other-state'): Promise<void> {
  await worker.evaluate(({ token, answer }) => {
    const fake = async ({ url }: { url: string }) => {
      const asked = new URL(url)
      ;(globalThis as { __followsAsked?: string }).__followsAsked = url
      const state = answer === 'same-state' ? asked.searchParams.get('state') : 'another-sign-in'
      return `${asked.searchParams.get('redirect_uri')}#access_token=${token}&scope=user%3Aread%3Afollows&state=${state}&token_type=bearer`
    }
    for (const ns of [(globalThis as { browser?: { identity?: object } }).browser, chrome] as Array<{ identity?: object } | undefined>) {
      if (ns?.identity) Object.defineProperty(ns.identity, 'launchWebAuthFlow', { value: fake, configurable: true, writable: true })
    }
  }, { token: TOKEN, answer })
}

/** The worker's private record (IndexedDB), where the token is kept; `put` writes one first. */
const privateFollows = (worker: Worker, put?: object) => worker.evaluate(put => new Promise<unknown>((resolve, reject) => {
  const open = indexedDB.open('pulse-account-private-v1', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('account')
  open.onerror = () => reject(open.error)
  open.onsuccess = () => {
    const work = open.result.transaction('account', 'readwrite')
    const store = work.objectStore('account')
    if (put) store.put(put, 'twitchFollows:v1')
    const read = store.get('twitchFollows:v1')
    work.oncomplete = () => { open.result.close(); resolve(read.result) }
    work.onerror = () => reject(work.error)
  }
}), put)

const everyStore = (worker: Worker) => worker.evaluate(async () => ({
  local: await chrome.storage.local.get(null),
  sync: await chrome.storage.sync.get(null),
  session: await chrome.storage.session.get(null),
}))

async function openStreamers(extension: { page: import('@playwright/test').Page }) {
  const page = extension.page
  await page.setViewportSize({ width: 1440, height: 1200 })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
    col.style.width = '340px'; col.style.minWidth = '340px'; col.style.flex = 'none'
  })
  return page.locator(`#${PULSE_ROOT_ID}`)
}

test.describe('Your streamers with Twitch follows', () => {
  test.beforeEach(async ({ extension, prepare }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await extension.context.route('https://api.streampulse.stream/v1/public/hub', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(HUB) }))
    await extension.serviceWorker.evaluate(() => Promise.all([
      chrome.storage.sync.set({ yourStreamers: ['tarik', 'awaychan'] }),
      chrome.storage.local.set({ panelTop: { pick: ['streamers'], still: false } }),
    ]))
  })

  test('a build with no Twitch app offers no Connect and asks Twitch nothing', async ({ extension }) => {
    test.skip(!!CLIENT_ID, 'this build has a Twitch app')
    test.setTimeout(90_000)
    const twitch = await mockTwitch(extension.context)
    const root = await openStreamers(extension)
    const face = root.locator('.pulse-ac')
    const opener = face.locator('.pulse-ac-r-btn')
    await expect(opener).toHaveText('1 live', { timeout: 15_000 })
    await opener.click()
    const card = root.getByRole('group', { name: 'Your streamers' })
    await expect(card.locator('.pulse-st-h')).toHaveText('Your streamers· 1 of 2 live')
    await expect(card).not.toContainText('Connect Twitch')
    await expect(card).not.toContainText('Use my Twitch follows')
    await expect(root.locator('.pulse-st-q')).toHaveCount(0)
    expect(twitch.asked).toEqual([])
  })

  test('Connect, then the follows busiest first, Hide, Show hidden, and Disconnect', async ({ extension, api }) => {
    test.skip(!CLIENT_ID, 'needs a build made with a made-up PULSE_TWITCH_FOLLOWS_CLIENT_ID and the same value in PULSE_FOLLOWS_E2E_CLIENT_ID')
    test.setTimeout(120_000)
    const twitch = await mockTwitch(extension.context)
    const worker = extension.serviceWorker
    const root = await openStreamers(extension)
    const face = root.locator('.pulse-ac')
    const opener = face.locator('.pulse-ac-r-btn')
    // Not connected: today's widget, with the Connect line in its card.
    await expect(opener).toHaveText('1 live', { timeout: 15_000 })
    await opener.click()
    const card = root.getByRole('group', { name: 'Your streamers' })
    await expect(card.locator('.pulse-st-h')).toHaveText('Your streamers· 1 of 2 live')
    await expect(card.locator('.pulse-st-con')).toHaveText('Use my Twitch followsEvery live channel you follow, not just the top 250.Connect Twitch')
    await expect(card.locator('.pulse-st-note')).toHaveText('Connect Twitch opens Twitch\'s own sign-in window. You sign in there, never inside StreamPulse.')
    expect(twitch.asked).toEqual([])

    // Another sign-in's answer (state mismatch): never kept, and the token in it is cancelled at Twitch.
    await standInSignIn(worker, 'other-state')
    await card.getByRole('button', { name: 'Connect Twitch' }).click()
    await expect(card.locator('.pulse-st-con')).toContainText('Twitch didn\'t connect. Try again.')
    await expect.poll(() => twitch.revoked.length).toBe(1)
    expect(new URLSearchParams(twitch.revoked[0]).get('token')).toBe(TOKEN)
    expect(Object.keys((await everyStore(worker)).local).filter(key => key.startsWith('twitchFollows'))).toEqual([])

    // The sign-in Twitch asked for: exactly user:read:follows, the token in the address's fragment.
    await standInSignIn(worker, 'same-state')
    await card.getByRole('button', { name: 'Connect Twitch' }).click()
    // The widget asks only while it is on screen; the click may have scrolled the panel to reach the button.
    await face.scrollIntoViewIfNeeded()
    await expect(card.locator('.pulse-st-h')).toHaveText('Your streamers· 4 live', { timeout: 15_000 })
    const asked = new URL(await worker.evaluate(() => (globalThis as { __followsAsked?: string }).__followsAsked ?? ''))
    expect(`${asked.origin}${asked.pathname}`).toBe('https://id.twitch.tv/oauth2/authorize')
    expect(Object.fromEntries([...asked.searchParams].filter(([key]) => key !== 'state' && key !== 'redirect_uri')))
      .toEqual({ client_id: CLIENT_ID, response_type: 'token', scope: 'user:read:follows', force_verify: 'true' })
    expect(asked.searchParams.get('state')).toMatch(/^[0-9a-f-]{36}$/)

    // One list, busiest first; the names added carry "added"; how long each has been live.
    const rows = card.locator('.pulse-st-row')
    await expect(rows.locator('.pulse-st-nm')).toHaveText(['BigFollow', 'tarik', 'HideMe', 'SmallFollow'])
    await expect(rows.nth(1).locator('.pulse-st-q')).toHaveText('added')
    await expect(card.locator('.pulse-st-q')).toHaveCount(1)
    await expect(rows.nth(0).locator('.pulse-st-sub')).toHaveText('Grand Theft Auto V · 2h 05m')
    await expect(card.locator('.pulse-st-fl')).toHaveText('37 follows not live · Twitch connectedDisconnect')
    await expect(opener).toHaveText('4 live')
    await expect(face.locator('.pulse-ac-row .pulse-ac-nm')).toHaveText(['BigFollow', 'tarik', 'HideMe'])

    // Hide drops a follow from this widget only; Twitch is never told.
    await rows.nth(2).hover()
    await rows.nth(2).getByRole('button', { name: 'Hide HideMe from Your streamers. You stay following on Twitch' }).click()
    await expect(rows.locator('.pulse-st-nm')).toHaveText(['BigFollow', 'tarik', 'SmallFollow'])
    await expect(card.locator('.pulse-st-fl')).toHaveText('37 follows not live · 1 hiddenShow hiddenDisconnect')
    await card.getByRole('button', { name: 'Show hidden' }).click()
    await expect(rows.locator('.pulse-st-nm')).toHaveText(['BigFollow', 'tarik', 'HideMe', 'SmallFollow'])
    await expect(rows.nth(2)).toHaveAttribute('data-hidden', '')
    expect((await everyStore(worker)).local.yourStreamersHidden).toEqual(['hideme'])
    expect(twitch.asked.filter(line => !line.startsWith('GET '))).toEqual(['POST id.twitch.tv/oauth2/revoke'])

    // The token stays in this browser's local storage, and goes to Twitch alone.
    const stores = await everyStore(worker)
    expect(await privateFollows(worker)).toMatchObject({ v: 1, token: TOKEN, userId: '4242', login: 'viewerone' })
    expect(stores.local.twitchFollowsState).toBe('on')
    expect(JSON.stringify(stores.local)).not.toContain(TOKEN)
    expect(JSON.stringify(stores.sync)).not.toContain(TOKEN)
    expect(JSON.stringify(stores.session)).not.toContain(TOKEN)
    for (const request of api.requests()) {
      expect(request.url()).not.toContain(TOKEN)
      expect(JSON.stringify(await request.allHeaders())).not.toContain(TOKEN)
      expect(request.postData() ?? '').not.toContain(TOKEN)
    }
    // No page script can read it either: the content scripts see only the flag.
    expect(await extension.page.evaluate(() => JSON.stringify(localStorage) + document.cookie)).not.toContain(TOKEN)

    // Disconnect cancels the token at Twitch and deletes it here; the widget is today's again.
    await card.getByRole('button', { name: 'Disconnect' }).click()
    await expect.poll(() => twitch.revoked.length).toBe(2)
    expect(Object.fromEntries(new URLSearchParams(twitch.revoked[1]))).toEqual({ client_id: CLIENT_ID, token: TOKEN })
    await expect.poll(async () => Object.keys((await everyStore(worker)).local).filter(key => key.startsWith('twitchFollows'))).toEqual([])
    await expect(card.locator('.pulse-st-h')).toHaveText('Your streamers· 1 of 2 live', { timeout: 15_000 })
    await expect(card.getByRole('button', { name: 'Connect Twitch' })).toBeVisible()
    expect(twitch.unknown).toEqual([])
  })

  test('Twitch ended it: a 401 at start shows Reconnect and falls back to the names added', async ({ extension }) => {
    test.skip(!CLIENT_ID, 'needs a build made with a made-up PULSE_TWITCH_FOLLOWS_CLIENT_ID and the same value in PULSE_FOLLOWS_E2E_CLIENT_ID')
    test.setTimeout(90_000)
    const twitch = await mockTwitch(extension.context)
    twitch.validate = 401
    const worker = extension.serviceWorker
    // Connected before this worker started; the token is checked first.
    await privateFollows(worker, { v: 1, token: TOKEN, userId: '4242', login: 'viewerone', checkedAt: Date.now() })
    await worker.evaluate(() => chrome.storage.local.set({ twitchFollowsState: 'on' }))
    const root = await openStreamers(extension)
    const face = root.locator('.pulse-ac')
    await expect(face.getByRole('button', { name: 'Reconnect' })).toBeVisible({ timeout: 15_000 })
    await expect(face.locator('.pulse-ac-e')).toHaveText('Twitch ended the connection · Reconnect')
    await expect(face.locator('.pulse-ac-row .pulse-ac-nm')).toHaveText(['tarik'])
    const stores = await everyStore(worker)
    expect(stores.local.twitchFollowsState).toBe('ended')
    expect(JSON.stringify(stores.local)).not.toContain(TOKEN)
    await face.locator('.pulse-ac-r-btn').click()
    const card = root.getByRole('group', { name: 'Your streamers' })
    await expect(card.locator('.pulse-st-con')).toHaveText('Twitch ended the connectionShowing the names you added until you reconnect.Reconnect')
    await expect(card.locator('.pulse-st-row .pulse-st-nm')).toHaveText(['tarik'])
    expect(twitch.asked).toEqual(['GET id.twitch.tv/oauth2/validate'])
    expect(twitch.unknown).toEqual([])
  })
})

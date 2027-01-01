import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test'
import {
  EXTENSION_DIST_DIR,
  EXTENSION_MANIFEST_PATH,
  extensionIdFromWorker,
  loadsExtensionViaCdp,
  loadUnpackedExtensionViaCdp,
  waitForExtensionServiceWorker,
} from '../helpers/extensionContext.ts'

const API = 'https://api.streampulse.stream'
const DEVICE_TOKEN = `spdev_${'a'.repeat(64)}`
const DEVICE_RECORD = {
  token: DEVICE_TOKEN,
  principalId: 'b'.repeat(64),
  deviceId: `dev_${'c'.repeat(32)}`,
  expiresAt: '2099-01-01T00:00:00.000Z',
  principalKind: 'device',
}

interface WatchlistCall {
  method: string
  path: string
  authorization: string | null
  body: unknown
  status: number
}

interface LocalBackendFixture {
  watchlistFull: boolean
  serverWatchlist: string[]
  calls: WatchlistCall[]
  blockedUnexpectedApi: string[]
}

async function launchDisposableBrowser(userDataDir: string, fixture: LocalBackendFixture): Promise<{
  context: BrowserContext
  serviceWorker: Worker
  extensionId: string
}> {
  if (!fs.existsSync(EXTENSION_MANIFEST_PATH)) {
    throw new Error('Extension dist/ missing — run `npm run build` before extension e2e.')
  }
  const headless = process.env.PULSE_EXTENSION_HEADLESS === '1'
  const browserChannel = process.env.PULSE_EXTENSION_BROWSER_CHANNEL?.trim() || undefined
  const browserExecutablePath = process.env.PULSE_EXTENSION_BROWSER_EXECUTABLE_PATH?.trim() || undefined
  const loadViaCdp = loadsExtensionViaCdp(browserChannel, browserExecutablePath)

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: browserExecutablePath ? undefined : browserChannel,
    executablePath: browserExecutablePath,
    headless,
    ignoreDefaultArgs: loadViaCdp ? ['--disable-extensions'] : undefined,
    args: [
      ...(loadViaCdp
        ? ['--enable-unsafe-extension-debugging']
        : [`--disable-extensions-except=${EXTENSION_DIST_DIR}`, `--load-extension=${EXTENSION_DIST_DIR}`]),
      '--disable-blink-features=AutomationControlled',
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
    viewport: { width: 1440, height: 900 },
  })

  const healthPayload = JSON.parse(
    fs.readFileSync(new URL('../fixtures/api/health-ok.json', import.meta.url), 'utf8'),
  ) as Record<string, unknown>

  await context.route(/^https?:\/\//, async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== API) {
      await route.abort('blockedbyclient')
      return
    }
    const method = req.method().toUpperCase()
    const auth = req.headers().authorization ?? null
    const body = req.postData() ? req.postDataJSON() : null

    if (url.pathname === '/v1/extension/health' && method === 'GET') {
      await route.fulfill({ status: 200, json: healthPayload })
      return
    }

    if (url.pathname === '/v1/public/hub' && method === 'GET') {
      await route.fulfill({ status: 200, json: { ok: true, channels: [] } })
      return
    }

    if (url.pathname === '/v1/pulse/watchlist' && method === 'GET') {
      const okAuth = auth === `Bearer ${DEVICE_TOKEN}`
      const status = okAuth ? 200 : 401
      fixture.calls.push({ method, path: url.pathname, authorization: auth, body, status })
      await route.fulfill({
        status,
        json: okAuth
          ? { items: fixture.serverWatchlist.map(login => ({ login, alwaysTrack: true })) }
          : { error: 'unauthorized' },
      })
      return
    }

    if (url.pathname === '/v1/pulse/watchlist' && method === 'POST') {
      const okAuth = auth === `Bearer ${DEVICE_TOKEN}`
      if (!okAuth) {
        fixture.calls.push({ method, path: url.pathname, authorization: auth, body, status: 401 })
        await route.fulfill({ status: 401, json: { error: 'unauthorized' } })
        return
      }
      if (fixture.watchlistFull) {
        fixture.calls.push({ method, path: url.pathname, authorization: auth, body, status: 409 })
        await route.fulfill({ status: 409, json: { error: 'cap_reached' } })
        return
      }
      const login = typeof (body as { login?: unknown } | null)?.login === 'string'
        ? (body as { login: string }).login.trim().toLowerCase()
        : ''
      if (login && !fixture.serverWatchlist.includes(login)) {
        fixture.serverWatchlist = [...fixture.serverWatchlist, login].sort()
      }
      fixture.calls.push({ method, path: url.pathname, authorization: auth, body, status: 200 })
      await route.fulfill({ status: 200, json: { ok: true } })
      return
    }

    if (url.pathname.startsWith('/v1/pulse/watchlist/') && method === 'DELETE') {
      fixture.calls.push({ method, path: url.pathname, authorization: auth, body, status: 200 })
      await route.fulfill({ status: 200, json: { ok: true } })
      return
    }

    if (url.pathname.startsWith('/v1/account/') || url.pathname.startsWith('/v1/billing/')) {
      await route.fulfill({ status: 404, json: { error: 'not_found' } })
      return
    }

    fixture.blockedUnexpectedApi.push(`${method} ${url.pathname}`)
    await route.abort('blockedbyclient')
  })

  let serviceWorker: Worker
  try {
    if (loadViaCdp) await loadUnpackedExtensionViaCdp(context)
    serviceWorker = await waitForExtensionServiceWorker(context)
  } catch (error) {
    // The caller never gets this context, so close it here; a running Chromium keeps its
    // profile locked and the teardown's profile removal would fail instead of this error.
    await context.close().catch(() => {})
    throw error
  }
  const extensionId = extensionIdFromWorker(serviceWorker)
  return { context, serviceWorker, extensionId }
}

async function openSettingsFromPopup(context: BrowserContext, extensionId: string): Promise<{ popup: Page; settings: Page }> {
  const popup = context.pages()[0] ?? await context.newPage()
  await popup.setViewportSize({ width: 380, height: 600 })
  await popup.goto(`chrome-extension://${extensionId}/popup/index.html`)
  const openedSettings = context.waitForEvent('page')
  await popup.getByRole('button', { name: 'Open settings', exact: true }).click()
  const settings = await openedSettings
  await settings.setViewportSize({ width: 1280, height: 900 })
  await expect(settings).toHaveURL(`chrome-extension://${extensionId}/options/index.html#pulse`)
  await expect(settings.locator('#settings-content')).toBeVisible()
  return { popup, settings }
}

/**
 * A fresh worker writes both records this test seeds while it boots: it seals an empty device
 * credential, then its onInstalled sync (with no credential) stores the watchlist record and
 * mirrors protectSyncState. A seed written in between is overwritten, and the sync under test
 * then never asks the server. Wait for both writes; after them the worker writes neither again
 * until it is asked to.
 */
async function waitForFirstBootWrites(serviceWorker: Worker): Promise<void> {
  await expect.poll(() => serviceWorker.evaluate(async credentialKey => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('pulse-account-private-v1', 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('account')) {
          req.result.createObjectStore('account')
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    try {
      const device = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction('account', 'readonly')
        const request = tx.objectStore('account').get(credentialKey)
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      })
      const { protectSyncState } = await chrome.storage.local.get('protectSyncState')
      return { credentialSealed: device === false, syncStateMirrored: protectSyncState !== undefined }
    } finally {
      db.close()
    }
  }, `deviceCredential:${API}`), { message: 'the worker did not finish its first-boot writes', timeout: 15_000 })
    .toEqual({ credentialSealed: true, syncStateMirrored: true })
}

test('legacy-only watchlist channel handles 409 cap, persists Try again across browser restart without auto-adding, and syncs on click', async () => {
  test.setTimeout(90_000)
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-watchlist-409-e2e-'))
  const fixture: LocalBackendFixture = {
    watchlistFull: true,
    serverWatchlist: ['confirmedchan'],
    calls: [],
    blockedUnexpectedApi: [],
  }

  let activeContext: BrowserContext | null = null
  try {
    // Session 1: seed pre-upgrade state (one server-confirmed channel + one extra legacy-only channel),
    // open Settings from the popup, click "Confirm & sync", and receive HTTP 409.
    const boot1 = await launchDisposableBrowser(userDataDir, fixture)
    activeContext = boot1.context
    await waitForFirstBootWrites(boot1.serviceWorker)

    await boot1.serviceWorker.evaluate(async ({ api, device }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('pulse-account-private-v1', 1)
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('account')) {
            req.result.createObjectStore('account')
          }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      try {
        const tx = db.transaction('account', 'readwrite')
        const store = tx.objectStore('account')
        store.put(device, `deviceCredential:${api}`)
        store.delete('trustedWatchlistIntent:v1')
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve()
          tx.onabort = () => reject(tx.error)
        })
      } finally {
        db.close()
      }
      await chrome.storage.sync.set({ watchlist: ['confirmedchan', 'legacyonlychan'] })
      await chrome.storage.local.remove('protectSyncState')
    }, { api: API, device: DEVICE_RECORD })

    // Reconcile the pre-upgrade list (as onInstalled/onStartup does): confirms confirmedchan,
    // keeps legacyonlychan preserved without auto-POSTing.
    const { settings: settings1 } = await openSettingsFromPopup(boot1.context, boot1.extensionId)
    const initialSync = await settings1.evaluate(() => chrome.runtime.sendMessage({ type: 'SYNC_WATCHLIST' }))
    expect(initialSync.type).toBe('SYNC_WATCHLIST')
    expect(initialSync.channels).toEqual(['confirmedchan', 'legacyonlychan'])
    expect(initialSync.sync.legacyUnconfirmed).toEqual(['legacyonlychan'])
    expect(fixture.calls.filter(c => c.method === 'POST')).toHaveLength(0)

    await settings1.reload()
    const reviewCard1 = settings1.locator('[data-legacy-watchlist-review="true"]')
    await expect(reviewCard1).toBeVisible()
    const row1 = settings1.locator('[data-legacy-watchlist-channel="legacyonlychan"]')
    await expect(row1).toBeVisible()
    await expect(settings1.locator('[data-legacy-watchlist-channel="confirmedchan"]')).toHaveCount(0)

    await row1.getByRole('button', { name: 'Confirm & sync', exact: true }).click()

    await expect(row1).toContainText('Watchlist is full. Free a slot, then try again.')
    await expect(row1.getByRole('button', { name: 'Try again', exact: true })).toBeVisible()
    expect(fixture.calls.filter(c => c.method === 'POST')).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: '/v1/pulse/watchlist',
        authorization: `Bearer ${DEVICE_TOKEN}`,
        body: { login: 'legacyonlychan', alwaysTrack: true },
        status: 409,
      }),
    ])
    expect(fixture.serverWatchlist).toEqual(['confirmedchan'])

    // Reopening Settings in the same browser session preserves the limit message and Try again button.
    await settings1.close()
    const { settings: settings1Reopened } = await openSettingsFromPopup(boot1.context, boot1.extensionId)
    const row1Reopened = settings1Reopened.locator('[data-legacy-watchlist-channel="legacyonlychan"]')
    await expect(row1Reopened).toContainText('Watchlist is full. Free a slot, then try again.')
    await expect(row1Reopened.getByRole('button', { name: 'Try again', exact: true })).toBeVisible()

    // Session 2: restart the browser and free a slot in the local backend fixture.
    await boot1.context.close()
    activeContext = null

    fixture.watchlistFull = false
    const postsBeforeRestart1 = fixture.calls.filter(c => c.method === 'POST').length

    const boot2 = await launchDisposableBrowser(userDataDir, fixture)
    activeContext = boot2.context
    const { settings: settings2 } = await openSettingsFromPopup(boot2.context, boot2.extensionId)

    // Explicitly check sync as well as startup: neither may auto-add the capped channel.
    const syncAfterRestart1 = await settings2.evaluate(() => chrome.runtime.sendMessage({ type: 'SYNC_WATCHLIST' }))
    expect(syncAfterRestart1.sync.legacyUnconfirmed).toEqual(['legacyonlychan'])
    expect(syncAfterRestart1.sync.channels.legacyonlychan).toMatchObject({ state: 'cap', status: 409 })
    expect(fixture.calls.filter(c => c.method === 'POST')).toHaveLength(postsBeforeRestart1)
    expect(fixture.serverWatchlist).toEqual(['confirmedchan'])

    const row2 = settings2.locator('[data-legacy-watchlist-channel="legacyonlychan"]')
    await expect(row2).toContainText('Watchlist is full. Free a slot, then try again.')
    const tryAgainBtn = row2.getByRole('button', { name: 'Try again', exact: true })
    await expect(tryAgainBtn).toBeVisible()

    // Click "Try again": verify exactly one new authenticated POST, success message, and row removal.
    await tryAgainBtn.click()
    await expect(row2).toHaveCount(0)
    await expect(settings2.locator('[data-legacy-watchlist-review="true"]')).toContainText('Confirmed and synced legacyonlychan')

    const postsAfterTryAgain = fixture.calls.filter(c => c.method === 'POST')
    expect(postsAfterTryAgain).toHaveLength(postsBeforeRestart1 + 1)
    expect(postsAfterTryAgain.at(-1)).toMatchObject({
      method: 'POST',
      path: '/v1/pulse/watchlist',
      authorization: `Bearer ${DEVICE_TOKEN}`,
      body: { login: 'legacyonlychan', alwaysTrack: true },
      status: 200,
    })
    expect(fixture.serverWatchlist).toEqual(['confirmedchan', 'legacyonlychan'])

    // Session 3: restart the browser again and verify legacyonlychan stays protected with no review card.
    await boot2.context.close()
    activeContext = null

    const postsBeforeRestart2 = fixture.calls.filter(c => c.method === 'POST').length
    const boot3 = await launchDisposableBrowser(userDataDir, fixture)
    activeContext = boot3.context
    const { settings: settings3 } = await openSettingsFromPopup(boot3.context, boot3.extensionId)

    const finalList = await settings3.evaluate(() => chrome.runtime.sendMessage({ type: 'LIST_WATCHLIST' }))
    expect(finalList.type).toBe('WATCHLIST')
    expect(finalList.channels).toEqual(['confirmedchan', 'legacyonlychan'])
    expect(finalList.sync.channels.legacyonlychan.state).toBe('protected')
    expect(finalList.sync.serverConfirmed).toEqual(['confirmedchan', 'legacyonlychan'])
    expect(finalList.sync.legacyUnconfirmed).toBeUndefined()
    await expect(settings3.locator('[data-legacy-watchlist-review="true"]')).toHaveCount(0)
    expect(fixture.calls.filter(c => c.method === 'POST')).toHaveLength(postsBeforeRestart2)
    expect(fixture.calls.filter(c => c.method === 'DELETE')).toHaveLength(0)
    expect(fixture.blockedUnexpectedApi).toEqual([])
  } finally {
    if (activeContext) await activeContext.close().catch(() => undefined)
    fs.rmSync(userDataDir, { recursive: true, force: true })
  }
})

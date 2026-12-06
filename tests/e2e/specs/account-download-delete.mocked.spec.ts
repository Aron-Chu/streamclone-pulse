import fs from 'node:fs'
import { test, expect } from '../helpers/testFixtures.ts'
import type { Worker } from '@playwright/test'

/**
 * Packaged proof of Download and Delete on the Account card
 * (GET /v1/account/export, POST /v1/account/delete with the device bearer).
 *
 * Two build switches decide what runs, each test only against its build:
 *   - PULSE_EXTENSION_ACCOUNT_SELF_SERVICE off (the default, every build until
 *     the backend routes are live): the website link stays, and the worker
 *     drops the messages without a request.
 *   - on, with PULSE_EXTENSION_TWITCH_SIGNIN=tester or public: Download saves
 *     the account's file; Delete asks for the typed phrase, keeps the account
 *     on a refusal, then deletes and signs this extension out.
 * The Twitch window after `recent_auth_required` is covered by unit tests
 * (tests/twitchSignIn.test.ts, tests/accountYourData.test.tsx).
 */
const STAGE = process.env.PULSE_EXTENSION_TWITCH_SIGNIN === 'tester' || process.env.PULSE_EXTENSION_TWITCH_SIGNIN === 'public'
  ? process.env.PULSE_EXTENSION_TWITCH_SIGNIN : 'off'
const SELF_SERVICE = process.env.PULSE_EXTENSION_ACCOUNT_SELF_SERVICE === 'on'
const API = 'https://api.streampulse.stream'
const EXPORT = `${API}/v1/account/export`
const DELETE = `${API}/v1/account/delete`
const LINKED_DEVICE = {
  token: 'a'.repeat(64),
  refreshToken: 'b'.repeat(64),
  accountId: '11111111-1111-4111-8111-111111111111',
  deviceId: '22222222-2222-4222-8222-222222222222',
  expiresAt: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  refreshExpiresAt: new Date(Date.now() + 80 * 86_400_000).toISOString(),
}
const DOC = {
  schemaVersion: 1, exportedAt: new Date().toISOString(),
  account: { id: LINKED_DEVICE.accountId, createdAt: new Date().toISOString() },
  devices: [], devicesTruncated: false,
  bookmarks: [{ id: 'b1', login: 'testchannel', offsetSeconds: 120, label: 'clutch <round>', notes: '', source: 'extension', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }],
  bookmarksTruncated: false, history: [], billing: null,
}

async function seed(serviceWorker: Worker) {
  await serviceWorker.evaluate(async record => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('pulse-account-private-v1', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('account')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(new Error('open failed'))
    })
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('account', 'readwrite')
      tx.objectStore('account').put({ kind: 'linked', ...record }, 'https://api.streampulse.stream')
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(new Error('seed failed'))
    })
    db.close()
  }, LINKED_DEVICE)
}

async function hasCredential(serviceWorker: Worker): Promise<boolean> {
  return serviceWorker.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('pulse-account-private-v1', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(new Error('open failed'))
    })
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const request = db.transaction('account').objectStore('account').get('https://api.streampulse.stream')
        request.onsuccess = () => resolve(Boolean(request.result?.token || request.result?.refreshToken))
        request.onerror = () => reject(new Error('read failed'))
      })
    } finally { db.close() }
  })
}

const supporterBody = {
  schemaVersion: 1, accountId: LINKED_DEVICE.accountId, accountKind: 'twitch', environment: 'live', revision: 4, status: 'none', checkoutEnabled: false,
  serverTime: new Date().toISOString(), cacheUntil: new Date(Date.now() + 900_000).toISOString(), supportPeriods: 0,
  features: { 'supporter.banner.v1': false, 'supporter.finish.v1': false, 'supporter.recognition.v1': false, 'supporter.chat_badge.v1': false },
}

test.describe('packaged Download and Delete', () => {
  test('without the switch: the website link stays, and the worker drops the messages without a request', async ({ extension, prepare }) => {
    test.skip(SELF_SERVICE, 'describes the default build')
    await prepare({ scenario: 'live-ready' })
    await seed(extension.serviceWorker)
    const requests: string[] = []
    await extension.context.route(`${API}/v1/account/{export,delete}`, route => { requests.push(route.request().url()); return route.fulfill({ status: 500, json: {} }) })
    await extension.context.route(`${API}/v1/billing/supporter`, route => route.fulfill({ json: supporterBody }))
    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Delete account…', exact: true })).toHaveCount(0)
    for (const message of [
      { type: 'TWITCH_SIGN_IN', action: 'export_account' },
      { type: 'TWITCH_SIGN_IN', action: 'delete_account', confirm: 'delete my account' },
      { type: 'TWITCH_SIGN_IN', action: 'delete_account_check' },
    ]) expect(await page.evaluate(m => chrome.runtime.sendMessage(m), message)).toEqual({ error: 'invalid_message' })
    expect(requests).toEqual([])
    expect(await hasCredential(extension.serviceWorker)).toBe(true)
  })

  test('with the switch: Download saves the file; Delete asks, keeps the account on a refusal, then deletes and signs out', async ({ extension, prepare }) => {
    test.skip(!SELF_SERVICE || STAGE === 'off', 'needs PULSE_EXTENSION_ACCOUNT_SELF_SERVICE=on with PULSE_EXTENSION_TWITCH_SIGNIN=tester or public')
    await prepare({ scenario: 'live-ready' })
    await seed(extension.serviceWorker)
    const exports: Array<{ method: string; authorization?: string; cookie?: string }> = []
    const deletes: Array<{ authorization?: string; body: unknown }> = []
    const twitch: string[] = []
    const deleteAnswers = [
      () => ({ status: 409, json: { error: 'subscription_active' } }),
      () => ({ status: 200, json: { status: 'deleted' } }),
    ]
    let deleted = false
    await extension.context.route(EXPORT, route => {
      const headers = route.request().headers()
      exports.push({ method: route.request().method(), authorization: headers.authorization, cookie: headers.cookie })
      return route.fulfill({ json: DOC, headers: { 'Content-Disposition': 'attachment; filename="streampulse-account.json"' } })
    })
    await extension.context.route(DELETE, route => {
      deletes.push({ authorization: route.request().headers().authorization, body: route.request().postDataJSON() })
      const answer = (deleteAnswers.length > 1 ? deleteAnswers.shift()! : deleteAnswers[0]!)()
      if (answer.status === 200) deleted = true
      return route.fulfill(answer)
    })
    await extension.context.route(`${API}/v1/account/auth/twitch/**`, route => { twitch.push(route.request().url()); return route.fulfill({ status: 500, json: {} }) })
    await extension.context.route(`${API}/v1/billing/supporter`, route => !deleted && route.request().headers().authorization
      ? route.fulfill({ json: supporterBody })
      : route.fulfill({ status: 401, json: { error: 'sign_in_required' } }))

    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    const row = page.locator('[data-row="your-data"]')
    await expect(row.getByRole('button', { name: 'Download', exact: true })).toBeVisible()
    await expect(row.locator('a')).toHaveCount(0)
    await row.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('your-data-row.png'), fullPage: true })

    // Download: one GET with the bearer, no cookie; the file is this account's document.
    const download = page.waitForEvent('download')
    await row.getByRole('button', { name: 'Download', exact: true }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/^streampulse-account-\d{4}-\d{2}-\d{2}\.json$/)
    expect(JSON.parse(fs.readFileSync((await file.path())!, 'utf8'))).toEqual(DOC)
    const notice = page.locator('[data-account-notice]')
    await expect(notice).toHaveText(`Your data is downloading as ${file.suggestedFilename()}.`)
    expect(exports).toEqual([{ method: 'GET', authorization: `Bearer ${LINKED_DEVICE.token}`, cookie: undefined }])

    // Delete: nothing is sent until the phrase is typed and confirmed.
    await row.getByRole('button', { name: 'Delete account…', exact: true }).click()
    const panel = page.locator('[data-your-data="delete"]')
    await expect(panel).toContainText('Delete your StreamPulse account?')
    const phrase = panel.getByRole('textbox')
    await expect(phrase).toBeFocused()
    const confirm = panel.getByRole('button', { name: 'Delete account', exact: true })
    await expect(confirm).toHaveAttribute('aria-disabled', 'true')
    await confirm.click({ force: true })
    expect(deletes).toEqual([])
    await phrase.fill('delete my account')
    await expect(confirm).not.toHaveAttribute('aria-disabled', 'true')
    await page.screenshot({ path: test.info().outputPath('delete-panel.png'), fullPage: true })
    // A narrow window: the row and the panel wrap without spilling sideways.
    await page.setViewportSize({ width: 420, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
    await panel.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('delete-panel-narrow.png'), fullPage: true })
    await page.setViewportSize({ width: 1440, height: 900 })

    await confirm.click()
    await expect(notice).toHaveText('This server can’t cancel your Supporter membership yet, so nothing was deleted.')
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
    expect(await hasCredential(extension.serviceWorker)).toBe(true)

    await row.getByRole('button', { name: 'Delete account…', exact: true }).click()
    await panel.getByRole('textbox').fill('delete my account')
    await panel.getByRole('button', { name: 'Delete account', exact: true }).click()
    await expect(notice).toHaveText('Account deleted. This browser is signed out, and everything still works here.')
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Continue with Twitch', exact: true })).toBeVisible()
    await expect(row).toHaveCount(0)
    await page.screenshot({ path: test.info().outputPath('deleted.png'), fullPage: true })

    expect(deletes).toEqual([
      { authorization: `Bearer ${LINKED_DEVICE.token}`, body: { confirm: 'delete my account' } },
      { authorization: `Bearer ${LINKED_DEVICE.token}`, body: { confirm: 'delete my account' } },
    ])
    expect(twitch).toEqual([])
    expect(await hasCredential(extension.serviceWorker)).toBe(false)
    const status = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'TWITCH_SIGN_IN', action: 'status' }))
    expect(status).toMatchObject({ account: { state: 'signed_out' }, status: { silentEligible: false, profile: null } })
    // A Twitch content script can't reach these actions (sender scope); a page can't send a token or URL (exact shapes).
    expect(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'TWITCH_SIGN_IN', action: 'export_account', url: 'https://example.com/' }))).toEqual({ error: 'invalid_message' })
  })

  test('with the switch: a lost answer is checked with HEAD only, says when it cannot tell, and a refused sign-in only looks deleted', async ({ extension, prepare }) => {
    test.skip(!SELF_SERVICE || STAGE === 'off', 'needs PULSE_EXTENSION_ACCOUNT_SELF_SERVICE=on with PULSE_EXTENSION_TWITCH_SIGNIN=tester or public')
    await prepare({ scenario: 'live-ready' })
    await seed(extension.serviceWorker)
    const checks: Array<{ method: string; authorization?: string }> = []
    // The account answers at first (inside the minute the server may still be deleting), then refuses.
    const checkAnswers = [204, 401]
    let gone = false
    await extension.context.route(EXPORT, route => {
      checks.push({ method: route.request().method(), authorization: route.request().headers().authorization })
      const status = checkAnswers.length > 1 ? checkAnswers.shift()! : checkAnswers[0]!
      if (status === 401) gone = true
      return status === 204 ? route.fulfill({ status: 204, body: '' }) : route.fulfill({ status: 401, json: { error: 'sign_in_required' } })
    })
    await extension.context.route(DELETE, route => route.abort('connectionreset'))
    await extension.context.route(`${API}/v1/billing/supporter`, route => !gone && route.request().headers().authorization
      ? route.fulfill({ json: supporterBody })
      : route.fulfill({ status: 401, json: { error: 'sign_in_required' } }))

    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    const row = page.locator('[data-row="your-data"]')
    await row.getByRole('button', { name: 'Delete account…', exact: true }).click()
    const panel = page.locator('[data-your-data="delete"]')
    await panel.getByRole('textbox').fill('delete my account')
    await panel.getByRole('button', { name: 'Delete account', exact: true }).click()
    const notice = page.locator('[data-account-notice]')
    await expect(notice).toHaveText('We couldn’t tell if the delete finished.')
    // The send time is kept for the browser session, so a worker restart still waits.
    const mark = await extension.serviceWorker.evaluate(async () => (await chrome.storage.session.get('pulseAccountDeleteSentAt')).pulseAccountDeleteSentAt as { sentAt?: unknown } | undefined)
    expect(typeof mark?.sentAt).toBe('number')
    await page.locator('[data-your-data="unknown"]').getByRole('button', { name: 'Check again', exact: true }).click()
    await expect(notice).toHaveText('Your account looks deleted: it no longer accepts this browser’s sign-in, so this browser is signed out. If you sign in on the website and your account’s saves are still there, it wasn’t deleted.')
    await expect(page.getByRole('button', { name: 'Continue with Twitch', exact: true })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('deleted-inferred.png'), fullPage: true })
    // Two checks, both HEAD with the bearer: no export was read, so no download was spent.
    expect(checks).toEqual([
      { method: 'HEAD', authorization: `Bearer ${LINKED_DEVICE.token}` },
      { method: 'HEAD', authorization: `Bearer ${LINKED_DEVICE.token}` },
    ])
    expect(await hasCredential(extension.serviceWorker)).toBe(false)
  })

  test('with the switch: an export just under the 48 MiB cap still reaches the page through Chrome messaging and saves', async ({ extension, prepare }) => {
    test.skip(!SELF_SERVICE || STAGE === 'off', 'needs PULSE_EXTENSION_ACCOUNT_SELF_SERVICE=on with PULSE_EXTENSION_TWITCH_SIGNIN=tester or public')
    test.setTimeout(180_000)
    await prepare({ scenario: 'live-ready' })
    await seed(extension.serviceWorker)
    // Plain ASCII, so the message the worker sends is as large as the wire body
    // (the server's escaped worst case is about 40 MiB on the wire, and smaller as a message).
    const now = new Date().toISOString()
    const bookmarks = Array.from({ length: 5000 }, (_, i) => ({
      id: `b${i}`, login: 'testchannel', offsetSeconds: i, label: 'l'.repeat(160), notes: 'n'.repeat(9400), source: 'extension', createdAt: now, updatedAt: now,
    }))
    const body = JSON.stringify({ ...DOC, bookmarks })
    expect(body.length).toBeGreaterThan(44 * 1024 * 1024)
    expect(body.length).toBeLessThan(48 * 1024 * 1024)
    await extension.context.route(EXPORT, route => route.fulfill({ status: 200, contentType: 'application/json', body }))
    await extension.context.route(`${API}/v1/billing/supporter`, route => route.fulfill({ json: supporterBody }))

    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    const row = page.locator('[data-row="your-data"]')
    const download = page.waitForEvent('download', { timeout: 120_000 })
    await row.getByRole('button', { name: 'Download', exact: true }).click()
    const file = await download
    const saved = JSON.parse(fs.readFileSync((await file.path())!, 'utf8')) as typeof DOC & { bookmarks: typeof bookmarks }
    expect(saved.account.id).toBe(LINKED_DEVICE.accountId)
    expect(saved.bookmarks).toHaveLength(5000)
    expect(saved.bookmarks[4999]).toEqual(bookmarks[4999])
    await expect(page.locator('[data-account-notice]')).toHaveText(`Your data is downloading as ${file.suggestedFilename()}.`, { timeout: 30_000 })
  })
})

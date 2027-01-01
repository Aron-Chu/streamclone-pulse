import { test, expect } from '../helpers/testFixtures.ts'
import type { Worker } from '@playwright/test'
import { closeExtensionContext, relaunchExtensionContext, seedExtensionStorage } from '../helpers/extensionContext.ts'

/**
 * Packaged proof of two account rules for My Moments:
 *   - saves made without an account join the signed-in account only after an
 *     explicit "Add to account" confirm, and leave the device only after the
 *     account confirms each one (notes never leave the device);
 *   - A confirmed Sign out removes this browser's copy of the account's history and
 *     notes, while saves made without an account stay.
 */
const API = 'https://api.streampulse.stream'
const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111'
const LINKED = {
  token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), accountId: ACCOUNT_ID, deviceId: '22222222-2222-4222-8222-222222222222',
  expiresAt: new Date(Date.now() + 20 * 86_400_000).toISOString(), refreshExpiresAt: new Date(Date.now() + 80 * 86_400_000).toISOString(),
}
const LOCAL_SCOPE = `${API}|local`
const ACCOUNT_SCOPE = `${API}|account:${ACCOUNT_ID}`

async function idb(worker: Worker, name: string, store: string, op: 'put' | 'get', key: string, value?: unknown): Promise<unknown> {
  return worker.evaluate(async ({ name, store, op, key, value }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(name, 1)
      open.onupgradeneeded = () => open.result.createObjectStore(store)
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(new Error('open failed'))
    })
    try {
      return await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(store, op === 'put' ? 'readwrite' : 'readonly')
        const request = op === 'put' ? tx.objectStore(store).put(value, key) : tx.objectStore(store).get(key)
        tx.oncomplete = () => resolve(op === 'get' ? (request as IDBRequest).result ?? null : null)
        tx.onerror = tx.onabort = () => reject(new Error('transaction failed'))
      })
    } finally { db.close() }
  }, { name, store, op, key, value })
}

const at = new Date(Date.now() - 3_600_000).toISOString()
const deviceSave = (id: string, offsetSeconds: number, label: string) => ({ id, login: 'fixturechan', streamId: '123456789', vodId: '2806037629', offsetSeconds,
  label, notes: '', source: 'extension', createdAt: at, updatedAt: at })
const personal = (extra: object) => ({ preferences: { captureHistory: true, retentionDays: 30 }, epoch: 0, history: [], notes: {}, bookmarks: [], ...extra })

test('reading My Moments and restarting both durably prune only expired history', async ({ extension }) => {
  await seedExtensionStorage(extension.serviceWorker)
  const key = 'pulse-my-moments-v1' // gitleaks:allow (storage name)
  const read = (worker: Worker, scope = LOCAL_SCOPE) => idb(worker, key, 'personal', 'get', scope)
  const write = (scope: string, data: object) => idb(extension.serviceWorker, key, 'personal', 'put', scope, data)
  const watch = (seconds: number, days: number) => ({
    id: `fixturechan:123456789:${seconds}`, channel: 'fixturechan', streamId: '123456789', vodId: '2806037629', offsetSeconds: seconds,
    title: 'A visit', availability: 'available', note: '', jumpedAt: Date.now() - days * 86_400_000, historyExpiresAt: Date.now() + (7 - days) * 86_400_000,
  })
  const old = watch(22, 8)
  const current = watch(35, 1)
  const kept = personal({ preferences: { captureHistory: true, retentionDays: 7 }, epoch: 3, history: [current],
    bookmarks: [deviceSave('local:keep', 22, 'Saved')], notes: { 'local:keep': 'My note' } })
  const initial = { ...kept, history: [old, current] }
  const unrelated = personal({ notes: { other: 'Another account' } })
  const { page, serviceWorker } = extension
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  await write(ACCOUNT_SCOPE, unrelated)
  await write(LOCAL_SCOPE, initial)
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'load' }))
  expect(await read(serviceWorker)).toEqual(kept)
  expect(await read(serviceWorker, ACCOUNT_SCOPE)).toEqual(unrelated)
  // Leave the extension page without closing the tab: on Linux, closing the last one quits the browser.
  await page.goto('about:blank')
  await write(LOCAL_SCOPE, initial)
  expect(await read(serviceWorker)).toEqual(initial)
  const fresh = await relaunchExtensionContext(extension)
  try {
    // No extension UI or preference mutation after restart.
    await expect.poll(() => read(fresh.serviceWorker)).toEqual(kept)
    expect(await read(fresh.serviceWorker, ACCOUNT_SCOPE)).toEqual(unrelated)
  } finally { await closeExtensionContext(fresh) }
})

test('expiry rolls back on a failed write, then commits without losing a concurrent bookmark', async ({ extension }) => {
  const { page, serviceWorker } = extension
  await seedExtensionStorage(serviceWorker)
  // A static page has an extension origin but no library of its own running.
  await page.goto(`chrome-extension://${extension.extensionId}/manifest.json`)
  const key = 'pulse-my-moments-v1' // gitleaks:allow (storage name)
  const read = () => idb(serviceWorker, key, 'personal', 'get', LOCAL_SCOPE)
  const old = { id: 'fixturechan:123456789:22', channel: 'fixturechan', streamId: '123456789', vodId: '2806037629',
    offsetSeconds: 22, title: 'Visit', availability: 'available', note: '', jumpedAt: Date.now() - 31 * 86_400_000, historyExpiresAt: Date.now() - 86_400_000 }
  const original = personal({ history: [old], epoch: 2, bookmarks: [deviceSave('local:keep', 22, 'Keep')], notes: { 'local:keep': 'Keep my note' } })
  // Refuse every write that would remove the visit, from before it is stored:
  // the worker's own start-up sweep can reach it first.
  await serviceWorker.evaluate(scope => {
    const real = IDBObjectStore.prototype.put
    Object.assign(globalThis, { allowPersonalWrites: () => { IDBObjectStore.prototype.put = real } })
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof real>) {
      if (this.name === 'personal' && args[1] === scope && !args[0].history.length) {
        throw new DOMException('Test transaction interrupted', 'AbortError')
      }
      return real.apply(this, args)
    }
  }, LOCAL_SCOPE)
  await idb(serviceWorker, key, 'personal', 'put', LOCAL_SCOPE, original)
  const failed = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'load' }))
  // The expired visit is hidden even though its removal could not be written;
  // the saves come back whole and the next read tries the removal again.
  expect(failed.snapshot.moments).toHaveLength(1)
  expect(failed.snapshot.moments[0]).toMatchObject({ id: 'local:keep', offsetSeconds: 22, note: 'Keep my note' })
  expect(failed.snapshot.moments[0].jumpedAt).toBeUndefined()
  expect(await read()).toEqual(original)
  await serviceWorker.evaluate(() => (globalThis as unknown as { allowPersonalWrites: () => void }).allowPersonalWrites())
  await page.evaluate(async scope => {
    await Promise.all([
      chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'load' }),
      chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'mutate', scope, command: { kind: 'save',
        reference: { id: 'fresh', channel: 'fixturechan', title: 'Second', vodId: '2806037629', offsetSeconds: 145, availability: 'available' } } }),
    ])
  }, LOCAL_SCOPE)
  expect(await read()).toMatchObject({ history: [], notes: original.notes, bookmarks: [
    { id: 'local:keep', offsetSeconds: 22 }, { offsetSeconds: 145 },
  ] })
})

test.describe('packaged My Moments with an account', () => {
  test('adds saves made on this device to the account after a confirm, then Sign out removes the account copy only', async ({ extension, prepare }) => {
    await prepare({ scenario: 'live-ready' })
    const worker = extension.serviceWorker
    await idb(worker, 'pulse-account-private-v1', 'account', 'put', API, { kind: 'linked', ...LINKED })
    await idb(worker, 'pulse-my-moments-v1', 'personal', 'put', LOCAL_SCOPE, personal({
      bookmarks: [deviceSave('local:a', 100, 'Already in account'), deviceSave('local:b', 200, 'Only on device')],
      notes: { 'local:b': 'device-only note' },
    }))
    const jumped = Date.now() - 60_000
    await idb(worker, 'pulse-my-moments-v1', 'personal', 'put', ACCOUNT_SCOPE, personal({
      history: [{ id: 'fixturechan:123456789:300', channel: 'fixturechan', title: 'Watched while signed in', vodId: '2806037629', streamId: '123456789',
        offsetSeconds: 300, availability: 'available', note: '', jumpedAt: jumped, historyExpiresAt: jumped + 86_400_000 }],
    }))

    const inAccount = { id: 'acct-100', login: 'fixturechan', streamId: '123456789', vodId: '2806037629', offsetSeconds: 100, label: 'Already in account',
      notes: '', source: 'extension', createdAt: at, updatedAt: at }
    let items = [inAccount]
    const posts: unknown[] = []
    await extension.context.route(`${API}/v1/pulse/bookmarks**`, async route => {
      expect(route.request().headers().authorization).toBe(`Bearer ${LINKED.token}`)
      if (route.request().method() === 'POST') {
        const input = route.request().postDataJSON()
        posts.push(input)
        const saved = { ...inAccount, ...input, id: 'acct-200', notes: '' }
        items = [...items, saved]
        await route.fulfill({ status: 201, json: saved })
        return
      }
      await route.fulfill({ json: { items } })
    })
    const disconnects: unknown[] = []
    await extension.context.route(`${API}/v1/account/devices/disconnect`, async route => { disconnects.push(route.request().postDataJSON()); await route.fulfill({ status: 204, body: '' }) })

    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
    await expect(page.getByRole('heading', { name: 'My Moments', exact: true })).toBeVisible()
    const deviceSection = page.locator('.pl-device-saves')
    await expect(deviceSection).toContainText('2 bookmarks saved without an account are kept on this device')
    await deviceSection.getByRole('button', { name: 'Add all to account', exact: true }).click()
    const dialog = page.locator('dialog[open]')
    await expect(dialog).toContainText('Add 2 bookmarks to your account?')
    await expect(dialog).toContainText('Notes stay on this device.')
    expect(posts).toEqual([])
    await page.screenshot({ path: test.info().outputPath('add-to-account-confirm.png'), fullPage: true })
    await dialog.getByRole('button', { name: 'Add to account', exact: true }).click()
    await expect(page.getByText('Added to your account.', { exact: true })).toBeVisible()
    await expect(deviceSection).toHaveCount(0)
    // Only the save the account lacked was posted, without its note.
    expect(posts).toEqual([{ login: 'fixturechan', streamId: '123456789', vodId: '2806037629', offsetSeconds: 200, label: 'Only on device', source: 'extension' }])
    expect(await idb(worker, 'pulse-my-moments-v1', 'personal', 'get', LOCAL_SCOPE)).toMatchObject({ bookmarks: [], notes: {} })
    expect(await idb(worker, 'pulse-my-moments-v1', 'personal', 'get', ACCOUNT_SCOPE)).toMatchObject({ notes: { 'acct-200': 'device-only note' } })
    await page.screenshot({ path: test.info().outputPath('add-to-account-done.png'), fullPage: true })

    // Sign out: the account copy (history and notes) goes; the |local record stays.
    await idb(worker, 'pulse-my-moments-v1', 'personal', 'put', LOCAL_SCOPE, personal({ bookmarks: [deviceSave('local:c', 400, 'Saved later')] }))
    const out = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_ACCOUNT', action: 'disconnect' }))
    expect(out.account).toEqual({ state: 'signed_out' })
    expect(disconnects).toEqual([{ token: LINKED.token }])
    await expect.poll(() => idb(worker, 'pulse-my-moments-v1', 'personal', 'get', ACCOUNT_SCOPE)).toBeNull()
    expect(await idb(worker, 'pulse-my-moments-v1', 'personal', 'get', LOCAL_SCOPE)).toMatchObject({ bookmarks: [{ id: 'local:c' }] })
  })
})

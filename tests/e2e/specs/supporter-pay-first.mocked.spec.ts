import { test, expect } from '../helpers/testFixtures.ts'

const ACCOUNT = '11111111-1111-4111-8111-1111111a1b2c'
const credential = (accountId = ACCOUNT, token = 'a'.repeat(64)) => ({ accountId, token, refreshToken: 'b'.repeat(64), deviceId: '22222222-2222-4222-8222-222222222222', expiresAt: new Date(Date.now() + 20 * 86_400_000).toISOString(), refreshExpiresAt: new Date(Date.now() + 80 * 86_400_000).toISOString() })
function snapshot(status: 'none' | 'pending' | 'active', cosmetics = { enabled: false, finish: 'glass' }, accountId = ACCOUNT) {
  const paid = status === 'active'
  return { schemaVersion: 1, accountId, environment: 'live', revision: paid ? 2 : 1, status, checkoutEnabled: true, installationAccountsEnabled: true, accountKind: 'installation', restoreEligible: status === 'none', serverTime: new Date().toISOString(), accessFrom: new Date(Date.now() - 60_000).toISOString(), accessUntil: new Date(Date.now() + 30 * 86_400_000).toISOString(), cacheUntil: new Date(Date.now() + 60_000).toISOString(), supportPeriods: paid ? 1 : 0, features: { 'supporter.banner.v1': paid, 'supporter.finish.v1': paid, 'supporter.recognition.v1': paid }, cosmetics }
}

test('owned device list has an explicit peer-revocation confirmation', async ({ extension, prepare }) => {
  await prepare()
  const peer = '55555555-5555-4555-8555-555555555555'
  const revocations: unknown[] = []
  // An installation account an earlier version connected. None can be created now.
  await extension.serviceWorker.evaluate(async ({ account, origin }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('pulse-account-private-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = reject })
    try { await new Promise<void>((resolve, reject) => { const tx = db.transaction('account', 'readwrite'); tx.objectStore('account').put({ kind: 'linked', ...account, installation: true }, origin); tx.oncomplete = () => resolve(); tx.onerror = reject }) } finally { db.close() }
  }, { account: credential(), origin: 'https://api.streampulse.stream' })
  await extension.context.route('https://api.streampulse.stream/v1/billing/supporter', route => route.fulfill({ json: snapshot('active') }))
  await extension.context.route('https://api.streampulse.stream/v1/account/installations/devices', route => route.fulfill({ json: { currentDeviceId: credential().deviceId, devices: [{ id: credential().deviceId, label: 'Chrome extension', createdAt: new Date().toISOString(), expiresAt: credential().expiresAt }, { id: peer, label: 'Chrome extension', createdAt: new Date().toISOString(), expiresAt: credential().expiresAt }] } }))
  await extension.context.route('https://api.streampulse.stream/v1/account/installations/devices/revoke', route => { revocations.push(route.request().postDataJSON()); return route.fulfill({ status: 204 }) })
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  await expect(page.locator('[data-journey-state="active"]')).toBeVisible()
  await page.getByText('Connected extensions', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Revoke connection', exact: true })).toHaveCount(1)
  await page.getByRole('button', { name: 'Revoke connection', exact: true }).click()
  expect(revocations).toEqual([])
  await page.getByRole('button', { name: 'Confirm revoke', exact: true }).click()
  await expect.poll(() => revocations).toEqual([{ deviceId: peer }])
})

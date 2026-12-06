import { test, expect } from '../helpers/testFixtures.ts'

const ACCOUNT = '11111111-1111-4111-8111-1111111a1b2c'
const ATTEMPT = '33333333-3333-4333-8333-333333333333'
const API = 'https://api.streampulse.stream'
const credentials = () => ({ accountId: ACCOUNT, deviceId: '22222222-2222-4222-8222-222222222222', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), refreshExpiresAt: new Date(Date.now() + 80 * 86_400_000).toISOString() })
const membership = (status: string) => ({ schemaVersion: 1, accountId: ACCOUNT, environment: 'live', revision: 2, status, accountKind: 'installation', checkoutEnabled: true, installationAccountsEnabled: true, restoreEligible: false, serverTime: new Date().toISOString(), cacheUntil: new Date(Date.now() + 60_000).toISOString(), features: status === 'active' ? { 'supporter.banner.v1': true, 'supporter.finish.v1': true } : {}, accessFrom: new Date(Date.now() - 60_000).toISOString(), accessUntil: new Date(Date.now() + 86_400_000).toISOString(), supportPeriods: 2, cosmetics: { enabled: false, finish: 'glass' } })

for (const explicit of [false, true]) test(`a weeks-old completed checkout clears on ${explicit ? 'Check payment status' : 'automatic read'}`, async ({ extension, prepare }) => {
  await prepare()
  let reads = 0, creates = 0
  await extension.context.route(`${API}/v1/billing/supporter`, route => route.fulfill({ json: membership('expired') }))
  await extension.context.route(`${API}/v1/billing/checkout`, route => { creates++; return route.fulfill({ status: 500, json: {} }) })
  await extension.context.route(`${API}/v1/billing/checkout/${ATTEMPT}`, route => { reads++; return route.fulfill({ json: { attemptId: ATTEMPT, state: 'active', expiresAt: new Date(Date.now() - 17 * 86_400_000).toISOString() } }) })
  await extension.serviceWorker.evaluate(async ({ account, attemptId, explicit, origin }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('pulse-account-private-v1', 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('account', 'readwrite'), store = tx.objectStore('account')
        store.put({ kind: 'linked', ...account, installation: true }, origin)
        store.put({ billing: { accountId: account.accountId, attemptId, phase: 'confirming', url: 'https://checkout.stripe.com/c/pay/historical', until: Date.now() - 17 * 86_400_000, watchUntil: Date.now() - 18 * 86_400_000, nextPoll: Date.now() + (explicit ? 600_000 : -60_000) } }, 'supporter-pay-first')
        tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error)
      })
    } finally { db.close() }
  }, { account: credentials(), attemptId: ATTEMPT, explicit, origin: API })
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  // Only a member's card has a name line (offer A); the journey itself says where the payment stands.
  const journey = page.locator('.pulse-journey')
  if (explicit) {
    await expect(journey).toHaveAttribute('data-journey-state', /^(payment-pending|still-confirming)$/)
    await page.getByRole('button', { name: 'Check payment status', exact: true }).click()
  }
  await expect(journey).toHaveAttribute('data-journey-state', 'expired')
  await expect(journey.locator('.pulse-journey-title')).toContainText('Supporter ended')
  // An installation account is never on sale (Supporter needs Twitch sign-in): no buy button, and the
  // ended card keeps its withdraw link for someone who paid.
  await expect(page.getByRole('button', { name: /^(Become a Supporter|Rejoin)$/ })).toHaveCount(0)
  await expect(journey.getByRole('link', { name: 'Withdraw from contract here' })).toBeVisible()
  await expect(page.getByText('Still confirming your payment', { exact: true })).toHaveCount(0)
  expect(reads).toBe(1)
  expect(creates).toBe(0)
})

test('the current crest, equipped name, selected control and header backdrop marks remain accessible', async ({ extension, prepare }) => {
  await prepare()
  await extension.context.route(`${API}/v1/billing/supporter`, route => route.fulfill({ json: membership('active') }))
  // Nothing creates an installation account any more (Supporter needs Twitch sign-in), so the member's
  // existing connection is seeded in the worker's private store, as an older version left it.
  await extension.serviceWorker.evaluate(async ({ account, origin }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('pulse-account-private-v1', 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('account', 'readwrite')
        tx.objectStore('account').put({ kind: 'linked', ...account, installation: true }, origin)
        tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error)
      })
    } finally { db.close() }
  }, { account: credentials(), origin: API })
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  await expect(page.locator('.pulse-supporter-card-who')).toContainText('Supporter for')
  await expect(page.getByText('Preview Supporter looks', { exact: true })).toHaveCount(0)
  // Paint is in Look & paint, Style in Header style (S1).
  const studio = page.locator('.pulse-supporter-studio')
  await studio.getByRole('tab', { name: 'Look & paint', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Default · Equipped', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Default active', exact: true })).toHaveCount(0)
  // The card's header is always Afterglow (one canvas line). In the try-on, Emote rain's faces fall through
  // the header as they do on the panel, and the header clips them, so none paints over the controls below.
  await studio.getByRole('tab', { name: 'Header style', exact: true }).click()
  const style = page.getByRole('group', { name: 'Style', exact: true })
  await style.getByRole('radio', { name: 'Emote rain style', exact: true }).check()
  const header = page.locator('.pulse-supporter-preview .pulse-supporter-mini-head')
  await expect(header.locator('.pulse-banner-art[data-mode="rain"] svg').first()).toBeAttached()
  await expect(header).toHaveCSS('overflow', 'hidden')

  // The Style row is tiles (S1): the chosen style wears the violet ring, the others none.
  const off = style.getByRole('radio', { name: 'Style off', exact: true })
  await off.check()
  await expect(off).toBeChecked()
  const ring = (radio: import('@playwright/test').Locator) => radio.locator('xpath=ancestor::label[1]').evaluate(element => getComputedStyle(element).boxShadow)
  await expect.poll(() => ring(off)).toMatch(/0px 0px 0px 2px/)
  expect(await ring(style.getByRole('radio', { name: 'Emote rain style', exact: true }))).toBe('none')
})

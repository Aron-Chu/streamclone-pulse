import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, NOT_ON_SALE_LINE, OFFER_LINE, USE_BUTTON } from '../helpers/earlyAccess.ts'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { CDPSession } from '@playwright/test'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { backToSupporter, startTesterLink } from '../helpers/testerLink.ts'

const twitchEnabled = ['tester', 'public'].includes(process.env.PULSE_EXTENSION_TWITCH_SIGNIN ?? '')

/**
 * Packaged proof of the Supporter surface, plus captures of each state.
 *
 * These fixtures name no account kind: a connected invited tester keeps website billing, and nothing is on
 * sale (only a Twitch account ever is). The kept pay-first worker path has
 * separate packaged specs, with bearer billing and no ambient browser session.
 */
const CAPTURE_DIR = join('test-results', 'supporter-offer')

interface DomNode {
  nodeId: number
  nodeName: string
  attributes?: string[]
  children?: DomNode[]
  shadowRoots?: DomNode[]
}

function attribute(node: DomNode, name: string): string | undefined {
  const index = node.attributes?.indexOf(name) ?? -1
  return index < 0 ? undefined : node.attributes?.[index + 1]
}

function findNode(node: DomNode, predicate: (value: DomNode) => boolean): DomNode | undefined {
  if (predicate(node)) return node
  for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) {
    const found = findNode(child, predicate)
    if (found) return found
  }
}

// Store builds keep their shadow root closed. Inspect without changing that boundary.
async function expectBannerFinish(cdp: CDPSession, finish: string | null): Promise<void> {
  await expect.poll(async () => {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    const host = findNode(root, node => attribute(node, 'id') === 'streamclone-pulse-root')
    const banner = host && findNode(host, node =>
      node.nodeName === 'HEADER' && (attribute(node, 'class') ?? '').split(/\s+/).includes('pulse-personal-banner'))
    if (!banner) return { visible: false, finish: null }
    try {
      const { model } = await cdp.send('DOM.getBoxModel', { nodeId: banner.nodeId })
      return { visible: model.width > 0 && model.height > 0, finish: attribute(banner, 'data-supporter-finish') ?? null }
    } catch {
      return { visible: false, finish: null }
    }
  }).toEqual({ visible: true, finish })
}

const LINKED_DEVICE = {
  token: 'a'.repeat(64),
  refreshToken: 'b'.repeat(64),
  accountId: '11111111-1111-4111-8111-111111111111',
  deviceId: '22222222-2222-4222-8222-222222222222',
  expiresAt: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  refreshExpiresAt: new Date(Date.now() + 80 * 86_400_000).toISOString(),
}

/**
 * Seed a linked account into the worker's private IndexedDB, then read it back.
 * Verifying the round trip matters: a silently failed seed would leave the
 * worker unlinked and every assertion below would pass for the wrong reason.
 */
async function linkDevice(extension: { serviceWorker: import('@playwright/test').Worker }) {
  const stored = await extension.serviceWorker.evaluate(async record => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('pulse-account-private-v1', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('account')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(new Error('open failed'))
    })
    const key = 'https://api.streampulse.stream'
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('account', 'readwrite')
      tx.objectStore('account').put({ kind: 'linked', ...record }, key)
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(new Error('seed failed'))
    })
    const readBack = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('account', 'readonly')
      const request = tx.objectStore('account').get(key)
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = tx.onabort = () => reject(new Error('read failed'))
    })
    db.close()
    return (readBack as { kind?: string } | undefined)?.kind ?? 'missing'
  }, LINKED_DEVICE)
  expect(stored, 'linked credential was not seeded into the worker').toBe('linked')
}

// The backend reports Checkout per account; these fixtures default to open.
function supporterBody(status: string, supportPeriods: number, checkoutEnabled = true) {
  return {
    schemaVersion: 1,
    accountId: LINKED_DEVICE.accountId,
    environment: 'live',
    revision: 4,
    status,
    checkoutEnabled,
    serverTime: new Date().toISOString(),
    accessFrom: new Date(Date.now() - 86_400_000).toISOString(),
    accessUntil: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    cacheUntil: new Date(Date.now() + 900_000).toISOString(),
    supportPeriods,
    features: {
      'supporter.banner.v1': status === 'active' || status === 'grace',
      'supporter.finish.v1': status === 'active' || status === 'grace',
      'supporter.recognition.v1': supportPeriods > 0,
      'supporter.chat_badge.v1': false,
    },
  }
}

test.describe('packaged supporter offer', () => {
  test('equips all finishes, persists, resets and removes expired access', async ({ extension, prepare }) => {
    mkdirSync(CAPTURE_DIR, { recursive: true })
    await prepare({ scenario: 'live-ready' })
    await linkDevice(extension)
    let cosmetics = { enabled: false, finish: 'glass' }
    let status = 'active'
    await extension.context.route('https://api.streampulse.stream/v1/billing/supporter', route => route.fulfill({ json: { ...supporterBody(status, 2), cosmetics } }))
    await extension.context.route('https://api.streampulse.stream/v1/billing/cosmetics', route => {
      expect(route.request().headers().authorization).toBe(`Bearer ${LINKED_DEVICE.token}`)
      cosmetics = route.request().postDataJSON()
      return route.fulfill({ json: cosmetics })
    })
    const settings = extension.page
    await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    // The title colour is picked by hand in Fine-tune: Violet is glass, Gold etched, Rose halo and Plain none.
    const twitch = await extension.context.newPage()
    const cdp = await extension.context.newCDPSession(twitch)
    const use = settings.getByRole('button', { name: USE_BUTTON, exact: true })
    const onNow = settings.getByRole('button', { name: 'On Twitch now', exact: true })
    const fineTune = () => settings.getByRole('button', { name: /^Fine-tune/ }).click()
    const colour = (value: string) => settings.locator('label', { has: settings.locator(`input[name="supporter-title-colour"][value="${value}"]`) })
    await fineTune()
    for (const finish of ['glass', 'etched', 'halo'] as const) {
      await colour(finish).click()
      await use.click()
      await expect(onNow).toBeVisible()
      await openTwitchChannel(twitch)
      await expectBannerFinish(cdp, finish)
      await twitch.screenshot({ path: join(CAPTURE_DIR, `accent-${finish}.png`), animations: 'disabled' })
    }
    await settings.reload()
    await expect(onNow).toBeVisible()
    await expect(settings.locator('.pulse-supporter-studio')).toHaveAttribute('data-preview-finish', 'halo')
    await fineTune()
    await colour('none').click()
    await use.click()
    await expect(onNow).toBeVisible()
    await twitch.reload()
    await expectBannerFinish(cdp, null)
    await colour('halo').click()
    await use.click()
    await expect(onNow).toBeVisible()
    status = 'expired'
    await settings.reload()
    // Expired access has nothing to put on Twitch, and the preview wears the start look.
    await expect(settings.locator('.pulse-supporter-studio')).toHaveAttribute('data-supporter-perks', 'locked')
    await expect(settings.locator('[data-supporter-use]')).toHaveCount(0)
    await expect(settings.locator('.pulse-supporter-studio')).not.toContainText('Default active')
    await twitch.reload()
    await expectBannerFinish(cdp, null)
    expect(cosmetics).toEqual({ enabled: true, finish: 'halo' })
    await cdp.detach()
    await twitch.close()
  })

  for (const [status, periods] of [['none', 0], ['active', 3], ['grace', 2], ['expired', 1], ['pending', 0], ['review', 1]] as const) {
    test(`renders the ${status} state and captures it`, async ({ extension, prepare }) => {
      mkdirSync(CAPTURE_DIR, { recursive: true })
      await prepare({ scenario: 'live-ready' })
      await linkDevice(extension)

      let sawBearer = ''
      await extension.context.route('https://api.streampulse.stream/v1/billing/supporter', route => {
        sawBearer = route.request().headers().authorization ?? ''
        route.fulfill({ json: supporterBody(status, periods), status: 200 })
      })

      const page = extension.page
      await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
      const card = page.locator('[data-settings-section="supporter"], .pulse-supporter-settings').first()
      await expect(card).toBeVisible()

      // The worker must authenticate with the installation bearer, not a cookie.
      await expect.poll(() => sawBearer).toContain('Bearer ')
      expect(sawBearer).not.toContain('pulse_account=')

      const action = page.locator('a[data-supporter-action="billing"]')
      // Nothing is on sale here, so the card carries no price and no purchase:
      // a member's billing door, an ended membership's receipts, or nothing.
      // Stripe doors carry a hidden ↗ that the visible text includes.
      const label = { none: null, active: 'Billing and receipts on Stripe ↗', grace: 'Fix payment ↗', pending: 'View payment status', review: 'Review membership ↗', expired: 'Billing and receipts on Stripe ↗' }[status]
      const journey = page.locator('.pulse-journey')
      if (label === null) {
        await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
        // A (1 Dec): the banner is always there; with nothing on sale it says so once, and no member card.
        // This account's server has checkout open, which ends early access, so the paid gate shows.
        await expect(page.locator('[data-supporter-card="offer"] .pulse-supporter-stage-status')).toHaveText(NOT_ON_SALE_LINE)
        await expect(page.locator('[data-supporter-card="member"]')).toHaveCount(0)
        await expect(action).toHaveCount(0)
      } else {
        await expect(action).toHaveText(label)
        // A linked account goes straight to its own billing page, never the public offer.
        await expect(action).toHaveAttribute('href', 'https://streampulse.stream/account/billing')
      }
      if (status === 'active') await expect(journey).toHaveAttribute('data-offer-state', 'member')
      // A failed payment needs an action: grace is its own offer state, with one filled button.
      if (status === 'grace') await expect(journey).toHaveAttribute('data-offer-state', 'grace')
      await expect(page.locator('[data-offer-price]')).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^(Become a Supporter|Rejoin|Continue to checkout)$/ })).toHaveCount(0)
      // Anyone who has paid gets the withdrawal link on the card; a new visitor never does.
      await expect(page.getByRole('link', { name: 'Withdraw from contract here', exact: true })).toHaveCount(status === 'none' ? 0 : 1)
      await expect(page.locator('[data-billing-help]')).toHaveCount(0)
      // With Twitch sign-in in the build, the account is a page of its own.
      if (twitchEnabled) await page.getByRole('tab', { name: 'Account', exact: true }).click()
      await expect(page.getByText('··', { exact: false }).first()).toBeVisible()
      const accountHelp = page.getByText('Account help', { exact: true })
      const accountHelpBox = page.locator('.pulse-supporter-help')
      await expect(accountHelpBox).toHaveJSProperty('open', false)
      await accountHelp.click()
      for (const policy of ['/privacy', '/terms#supporter', '/refunds']) {
        await expect(page.locator(`a[href="https://streampulse.stream${policy}"]`).first()).toBeVisible()
      }
      await accountHelp.click()
      await expect(accountHelpBox).toHaveJSProperty('open', false)
      if (twitchEnabled) await page.getByRole('tab', { name: 'Supporter', exact: true }).click()
      await expect(card).toBeVisible()

      // The purchase page offers only what ships: no unbuilt chat crest concept.
      await expect(page.getByText('Concept · not built', { exact: true })).toHaveCount(0)
      await expect(page.getByText('Only if you opt in, once it’s built', { exact: true })).toHaveCount(0)

      await page.screenshot({
        path: join(CAPTURE_DIR, `supporter-${status}.png`),
        animations: 'disabled',
        fullPage: true,
      })
    })
  }

  test('an unreachable billing service degrades honestly', async ({ extension, prepare }) => {
    mkdirSync(CAPTURE_DIR, { recursive: true })
    await prepare({ scenario: 'live-ready' })
    await linkDevice(extension)
    await extension.context.route('https://api.streampulse.stream/v1/billing/supporter', route =>
      route.fulfill({ status: 503, json: { error: 'billing_unavailable' } }))

    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    // Nothing can be bought here (no Twitch account, no Twitch sign-in in this
    // build), so an outage reads as not on sale: the banner says so, nothing to retry.
    const journey = page.locator('.pulse-journey')
    await expect(journey).toHaveAttribute('data-journey-state', 'membership-unknown')
    await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
    // A (1 Dec): the banner is always there. While membership can't be read the looks are paused, so it
    // promises no try; no member card. Early access lends the looks through it (Aron, 9 Dec: a failed read
    // paused every look), unless the last answer was a membership.
    await expect(page.locator('[data-supporter-card="offer"] .pulse-supporter-stage-status')).toHaveText(OFFER_LINE)
    await expect(page.locator('[data-supporter-card="member"]')).toHaveCount(0)
    if (EARLY_ACCESS) await expect(page.locator('[data-supporter-use]')).toBeEnabled()
    else await expect(page.locator('[data-supporter-use]')).toBeDisabled()
    // Never claim membership when the server could not answer.
    await expect(page.locator('[data-supporter-card="member"]')).toHaveCount(0)
    // An unknown status is not an offer (UI-1): no purchase or billing link, and no re-read button.
    await expect(page.locator('a[data-supporter-action="billing"]')).toHaveCount(0)
    await expect(page.getByText('Become a Supporter')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Check again', exact: true })).toHaveCount(0)
    await page.screenshot({
      path: join(CAPTURE_DIR, 'supporter-unavailable.png'),
      animations: 'disabled',
      fullPage: true,
    })
  })

  test('a billing service that is not deployed offers no purchase link', async ({ extension, prepare }) => {
    await prepare({ scenario: 'live-ready' })
    await linkDevice(extension)
    await extension.context.route('https://api.streampulse.stream/v1/billing/supporter', route =>
      route.fulfill({ status: 404, json: { error: 'not_found' } }))

    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    // Not deployed reads as not on sale where nothing can be bought.
    const journey = page.locator('.pulse-journey')
    await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
    // A (1 Dec): the banner is always there; with nothing on sale it says so once, and no member card.
    await expect(page.locator('[data-supporter-card="offer"] .pulse-supporter-stage-status')).toHaveText(OFFER_LINE)
    await expect(page.locator('[data-supporter-card="member"]')).toHaveCount(0)
    await expect(page.locator('a[data-supporter-action="billing"]')).toHaveCount(0)
    await expect(page.getByText('Become a Supporter')).toHaveCount(0)
    await expect(page.locator('[data-offer-price]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Check again', exact: true })).toHaveCount(0)
  })

  test('a signed-out install shows no sale and never initiates billing', async ({ extension, prepare }) => {
    await prepare({ scenario: 'live-ready' })
    const requests: string[] = []
    for (const path of ['account/installations', 'account/restores', 'account/device-links', 'billing/checkout', 'billing/portal', 'account/auth/twitch/start-device']) {
      await extension.context.route(`https://api.streampulse.stream/v1/${path}`, route => {
        const body = path === 'account/auth/twitch/start-device' ? route.request().postDataJSON() : null
        requests.push(body ? [path, body.purpose, body.mode].join(':') : path)
        return route.fulfill({ status: 500, json: {} })
      })
    }
    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    await expect(page.locator('[data-journey-state="signed-out"]')).toBeAttached()
    // A build without Twitch sign-in has nothing on sale: no price, and no button in the journey.
    const journey = page.locator('.pulse-journey')
    await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
    // A (1 Dec): the banner is always there; with nothing on sale it says so once, and no member card.
    await expect(page.locator('[data-supporter-card="offer"] .pulse-supporter-stage-status')).toHaveText(OFFER_LINE)
    await expect(page.locator('[data-supporter-card="member"]')).toHaveCount(0)
    await expect(journey.locator('.pulse-journey-primary')).toHaveCount(0)
    await expect(page.locator('[data-offer-price]')).toHaveCount(0)
    await expect(page.locator('a[data-supporter-action="billing"]')).toHaveCount(0)
    // Pay-first is gone: no purchase without an account, no restore by email.
    await expect(page.getByText('No account or sign-up', { exact: false })).toHaveCount(0)
    for (const gone of ['Become a Supporter', 'Restore with Stripe email', 'Connect this extension', 'Restore my Supporter', 'Use a StreamPulse website account']) {
      await expect(page.getByRole('button', { name: gone, exact: true })).toHaveCount(0)
    }
    // The sign-in is on the Account page, not beside the offer.
    await expect(page.getByRole('button', { name: 'Continue with Twitch', exact: true })).toHaveCount(0)
    if (twitchEnabled) {
      await page.getByRole('tab', { name: 'Account', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Continue with Twitch', exact: true })).toHaveCount(1)
    }
    // Invited testers start the device link under Developer; the offer never shows it.
    await expect(page.locator('details[data-tester-bridge]')).toHaveCount(0)
    await expect(page.getByText('Invited tester?', { exact: false })).toHaveCount(0)
    // A fresh Twitch-enabled install may try silent sign-in once. No checkout, portal or interactive login.
    expect(requests).toEqual(twitchEnabled && requests.length ? ['account/auth/twitch/start-device:signin:silent'] : [])
  })

  test('a remotely revoked device clears the connection and offers reconnection', async ({ extension, prepare }) => {
    await prepare({ scenario: 'live-ready' })
    await linkDevice(extension)
    let revoked = false
    let entitlementRequests = 0
    await extension.context.route('https://api.streampulse.stream/v1/billing/supporter', route => {
      entitlementRequests++
      expect(route.request().headers().authorization).toBe(`Bearer ${LINKED_DEVICE.token}`)
      return revoked
        ? route.fulfill({ status: 401, json: { error: 'unauthorized' } })
        : route.fulfill({ json: supporterBody('active', 3) })
    })
    await extension.context.route('https://api.streampulse.stream/v1/account/device-links', route => route.fulfill({
      status: 201,
      json: { pollingSecret: 'c'.repeat(64), code: 'ABCDE-12345', expiresAt: new Date(Date.now() + 600_000).toISOString(), intervalSeconds: 5 },
    }))
    // Opening the website must never reach the real site from a fixture run.
    await extension.context.route('https://streampulse.stream/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>portal fixture</title>' }))
    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    await expect(page.locator('[data-journey-state="active"]')).toBeVisible()
    await expect(page.locator('[data-supporter-card="member"]')).toBeVisible()
    if (twitchEnabled) await page.getByRole('tab', { name: 'Account', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()

    revoked = true
    const requestsBeforeRevocation = entitlementRequests
    // Returning to settings re-reads by itself; no refresh button is needed.
    await page.waitForTimeout(5_200)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.getByText(twitchEnabled ? 'You were signed out on this browser' : 'was disconnected from your StreamPulse account', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0)
    if (twitchEnabled) await page.getByRole('tab', { name: 'Supporter', exact: true }).click()
    await expect(page.locator('.pulse-journey')).toBeAttached()
    await expect(page.locator('[data-journey-state="active"]')).toHaveCount(0)
    await expect(page.locator('[data-supporter-card="member"]')).toHaveCount(0)
    expect(entitlementRequests).toBeGreaterThan(requestsBeforeRevocation)

    const hasCredential = await extension.serviceWorker.evaluate(async () => {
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
    expect(hasCredential).toBe(false)
    const status = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_ACCOUNT', action: 'status' }))
    expect(status).toEqual({ type: 'SUPPORTER_ACCOUNT', account: { state: 'relink_required' } })

    if (twitchEnabled) {
      // Supporter points to Account, where the sign-in is.
      await expect(page.getByText('Sign in again under Account.', { exact: false })).toBeVisible()
      await page.getByRole('tab', { name: 'Account', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Continue with Twitch', exact: true })).toBeEnabled()
      await expect(page.getByRole('button', { name: 'Become a Supporter', exact: true })).toHaveCount(0)
      return
    }
    const tester = await startTesterLink(page)
    await expect(tester).toContainText('If it asks for a code, it is ABCDE-12345.')
    await backToSupporter(page)
    await expect(page.getByText('ABCDE-12345', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Reopen streampulse.stream', exact: true }))
      .toHaveAttribute('href', 'https://streampulse.stream/account/link-device#code=ABCDE12345')
  })

  test('an older backend that names no account kind gets no purchase and no bearer writes in a build without Twitch sign-in', async ({ extension, prepare }) => {
    await prepare({ scenario: 'live-ready' })
    await linkDevice(extension)
    const blocked: string[] = []
    for (const path of ['checkout', 'portal']) {
      await extension.context.route(`https://api.streampulse.stream/v1/billing/${path}`, route => {
        blocked.push(path)
        route.fulfill({ status: 500, json: {} })
      })
    }
    await extension.context.route('https://api.streampulse.stream/v1/billing/supporter', route =>
      route.fulfill({ json: supporterBody('none', 0), status: 200 }))

    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    // Not a Twitch account, and no Twitch sign-in in this build: nothing is on sale.
    await expect(page.locator('.pulse-journey')).toHaveAttribute('data-offer-state', 'not-on-sale')
    await expect(page.locator('a[data-supporter-action="billing"]')).toHaveCount(0)
    // No mutation endpoint may be called from here.
    expect(blocked).toEqual([])
  })
})

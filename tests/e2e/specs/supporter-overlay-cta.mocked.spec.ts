import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, OFFER_LINE } from '../helpers/earlyAccess.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The overlay's way into Supporter, packaged.
 *
 * The content script cannot read entitlement — SUPPORTER_ENTITLEMENT is scoped
 * to extension pages — so the Settings window shows Supporter up front (first tab,
 * a button to the page) but never asserts a status or a price: its page button opens the extension's own settings page, and it never asserts
 * a status or carries a purchase link. These tests hold that boundary and capture
 * what it looks like in the real rail.
 */
const CAPTURE_DIR = join('test-results', 'supporter-overlay')

test('an open Supporter preview survives the first chart response', async ({ extension, prepare }) => {
  const { page, context } = extension
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  let reads = 0
  await context.route(/\/v1\/extension\/pulse\/channels\/fixturechan(?:\?|$)/, async route => {
    reads++
    await pending
    await route.fallback()
  })
  try {
    await openTwitchChannel(page)
    await waitForPulseRoot(page)
    await expect.poll(() => reads).toBeGreaterThan(0)
    await expect(page.locator('.pulse-dock-ranges')).toHaveCount(0)
    await page.locator('[data-supporter-door="header"]').click({ timeout: 5000 })
    const dialog = page.getByRole('dialog', { name: 'StreamPulse settings' })
    await expect(dialog).toBeVisible()
    const studio = dialog.frameLocator('iframe.pulse-sw-frame').locator('.pulse-supporter-studio')
    await expect(studio).toBeVisible({ timeout: 5000 })
    const frame = page.frames().find(f => f.url().includes('/window-frame/supporter.html'))!
    expect(frame).toBeDefined()
    release()
    await expect(page.locator('.pulse-dock-ranges')).toBeAttached({ timeout: 8000 })
    // Let React flush effects scheduled by the chart commit before checking the dialog.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect(dialog).toBeVisible({ timeout: 2000 })
    await expect(studio).toBeVisible()
    expect(frame.isDetached()).toBe(false)
    await dialog.getByRole('button', { name: 'Close settings' }).click()
    await expect(dialog).toHaveCount(0)
    await expect.poll(() => frame.isDetached()).toBe(true)
  } finally {
    release()
  }
})

test('the overlay shows Supporter without a price or purchase link, and its page button opens the extension’s own page', async ({ extension, prepare }) => {
  mkdirSync(CAPTURE_DIR, { recursive: true })
  await prepare({ storage: { overlayPlacement: 'sidebar', overlayMode: 'expanded', sidebarTab: 'pulse' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)

  const page = extension.page
  await page.getByRole('button', { name: 'Open settings', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'StreamPulse settings' })).toBeVisible()

  // Supporter is up front (owner's pick): the first tab, and a button to the StreamPulse page.
  const win = page.getByRole('dialog', { name: 'StreamPulse settings' })
  await expect(win.getByRole('tab').first()).toHaveText('Supporter')
  const link = win.locator('[data-settings-host-cta="supporter"]')
  await expect(link).toBeVisible()
  // Still no price, no purchase link, no buy button in the window.
  const windowText = await win.innerText()
  for (const forbidden of ['4.99', 'Become a Supporter', 'Subscribe']) expect(windowText).not.toContain(forbidden)

  await page.screenshot({
    animations: 'disabled',
    path: join(CAPTURE_DIR, 'overlay-supporter-cta.png'),
  })

  // Clicking opens the packaged options page at the Supporter section. A new
  // extension page is the honest destination: it is the only surface that can
  // read entitlement.
  const opened = page.context().waitForEvent('page')
  await link.click()
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  expect(new URL(settings.url()).protocol).toBe('chrome-extension:')
  expect(settings.url()).toContain('#supporter')
  // The Supporter section, where entitlement is known.
  await settings.goto(settings.url().replace(/#.*$/, '#supporter'))
  expect(settings.url()).toContain('#supporter')
  await expect(settings.locator('[data-settings-section="supporter"], .pulse-supporter-settings').first()).toBeVisible()
  // A fresh install in a build without Twitch sign-in reads not on sale: no price, no button.
  const journey = settings.locator('.pulse-journey')
  await expect(journey).toHaveAttribute('data-journey-state', 'signed-out')
  await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
  // The journey stays hidden for its state.
  // A (1 Dec): the banner is always there; with nothing on sale it says so once, and no member card.
  await expect(settings.locator('[data-supporter-card="offer"] .pulse-supporter-stage-status')).toHaveText(OFFER_LINE)
  await expect(settings.locator('[data-supporter-card="member"]')).toHaveCount(0)
  await expect(journey.getByRole('button', { name: 'Try the looks', exact: true })).toHaveCount(0)
  await expect(journey.getByRole('button', { name: 'Become a Supporter', exact: true })).toHaveCount(0)
  await expect(journey.locator('.pulse-journey-primary')).toHaveCount(0)
  await expect(journey).not.toContainText('US$4.99')
  const studio = settings.locator('.pulse-supporter-studio')
  // A (1 Dec): the banner said Supporter isn't on sale; the lock note only says a look is tried here.
  // During early access nothing is locked, and Equip look saves in this profile.
  if (EARLY_ACCESS) await expect(studio.locator('.pulse-supporter-lock-note')).toHaveCount(0)
  else await expect(studio.locator('.pulse-supporter-lock-note')).toHaveText('Supporter looks. Click any to try it here.')
  await expect(studio.locator('.pulse-account-link-actions')).toHaveCount(EARLY_ACCESS ? 1 : 0)
  await expect(studio.locator('.pulse-supporter-look-set > legend, .pulse-supporter-look-row > legend')).toHaveText(['Your looks', 'Motion', 'Islands'])
  // Looks is one page (wallpaper rehaul, 11 Dec): no tabs, and the Wallpaper part is open on arrival.
  // The one tab list is the wallpaper grid's family filter (Browsing ★A, 22 Dec), inside Wallpaper.
  await expect(studio.locator('[role="tab"]:not(.pulse-wallpaper-tab)')).toHaveCount(0)
  await expect(studio.getByRole('group', { name: 'Wallpaper', exact: true })).toBeVisible()
  await settings.screenshot({
    animations: 'disabled',
    fullPage: true,
    path: join(CAPTURE_DIR, 'overlay-supporter-destination.png'),
  })
})

test('the overlay never states a price or links out for purchase', async ({ extension, prepare }) => {
  await prepare({ storage: { overlayPlacement: 'sidebar', overlayMode: 'expanded', sidebarTab: 'pulse' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)

  const page = extension.page
  await page.getByRole('button', { name: 'Open settings', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'StreamPulse settings' })).toBeVisible()

  const panel = page.getByRole('dialog', { name: 'StreamPulse settings' })
  // The status page link appears only while StreamPulse can't be reached; nothing else links out.
  await panel.getByRole('tab', { name: 'Supporter' }).click()
  await expect(panel.getByRole('tab', { name: 'Supporter' })).toHaveAttribute('aria-selected', 'true')
  const markup = (await panel.innerHTML()).replaceAll('href="https://streampulse.stream/status"', '')
  // A reader who already pays must not be shown a sales pitch, and a reader who
  // does not must not be shown a price with no status beside it.
  for (const forbidden of ['4.99', 'Become a Supporter', 'Subscribe', 'streampulse.stream']) {
    expect(markup, `overlay panel must not contain ${forbidden}`).not.toContain(forbidden)
  }
  await expect(panel.locator('a[href]:not([href="https://streampulse.stream/status"])')).toHaveCount(0)
})

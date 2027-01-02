import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, EARLY_SKIP, OFFER_LINE, TRIAL_LINE, TRYING_LINE, USE_BUTTON } from '../helpers/earlyAccess.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'
import { backToSupporter, startTesterLink } from '../helpers/testerLink.ts'

const WIDE_EMOTE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="106" height="32" viewBox="0 0 106 32"><rect width="106" height="32" rx="6" fill="#9146ff"/></svg>'

/** Fine-tune's parts, in order, and a control in one of them, clicked the way a person does: on the label, not its 1px radio. */
const openFineTune = (page: Page) => page.getByRole('button', { name: /^Fine-tune/ }).click()
const picture = (page: Page, key: string) => page.locator('label.pulse-wallpaper-pic', { has: page.locator(`input[value="wallpaper-${key}"]`) })

test('packaged supporter settings stay local, accessible and responsive', async ({ extension, prepare }, info) => {
  await prepare()
  const page = extension.page
  // Serve every 7TV emote locally at the widest real shape (wide emotes run about 3.1-3.3:1), so the
  // overflow checks below see loaded images on every run instead of depending on live CDN timing.
  await extension.context.route('https://cdn.7tv.app/emote/**', route => route.fulfill({ contentType: 'image/svg+xml', body: WIDE_EMOTE_SVG }))
  const before = await extension.serviceWorker.evaluate(() => chrome.storage.sync.get(null))
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  await expect(page.getByRole('heading', { name: 'Make Pulse yours' })).toBeVisible()
  const signIn = ['tester', 'public'].includes(process.env.PULSE_EXTENSION_TWITCH_SIGNIN ?? '')
  await expect(page.getByRole('tab', { name: 'Supporter', exact: true })).toHaveAttribute('aria-selected', 'true')

  // One offer, one preview and one button (Supporter board, 27 Dec).
  const offer = page.locator('.pulse-supporter-card')
  await expect(offer).toHaveCount(1)
  await expect(offer).toHaveAttribute('data-supporter-card', 'offer')
  await expect(offer.locator('.pulse-supporter-stage-title')).toHaveText('Make Pulse yours')
  await expect(offer.locator('.pulse-supporter-stage-lead')).toHaveText(`Every number stays free. Supporter changes how it looks. ${OFFER_LINE}`)
  await expect(offer.locator('.pulse-supporter-stage-status')).toHaveText(OFFER_LINE)
  // The offer draws no picture of its own: the page's one preview sits beside the pictures.
  await expect(offer.locator('canvas, [data-supporter-preview]')).toHaveCount(0)
  await expect(page.locator('[data-supporter-preview]')).toHaveCount(1)
  const studio = page.locator('.pulse-supporter-studio')
  const aside = page.getByRole('complementary', { name: 'Live preview' })
  await expect(aside.locator('.pulse-wallpaper-preview')).toHaveAttribute('data-supporter-wallpaper', 'swirl')
  await expect(aside.locator('canvas.pulse-wallpaper-preview-art')).toHaveAttribute('data-drawn', 'true')
  const [offerBox, studioBox] = [(await offer.boundingBox())!, (await studio.boundingBox())!]
  expect(studioBox.y).toBeGreaterThanOrEqual(offerBox.y + offerBox.height - 1)
  await expect(studio.locator('[role="tab"]:not(.pulse-wallpaper-tab)')).toHaveCount(0)
  // What Supporter adds: three things, the first the number of wallpapers in the grid.
  await expect(page.getByRole('list', { name: 'What Supporter adds' }).locator('li > b')).toHaveText(['24 wallpapers', 'Matching title', 'Crest and name in chat'])
  await expect(studio.locator('.pulse-wallpaper-pic')).toHaveCount(25)
  // The sign-in and Account help are on Account, which this build has only with Twitch sign-in.
  await expect(page.locator('.pulse-supporter-help')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Continue with Twitch' })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Account', exact: true })).toHaveCount(signIn ? 1 : 0)
  // Privacy is linked once, in the page's footer.
  await expect(page.locator('.pulse-supporter-settings .pulse-supporter-policies')).toHaveCount(0)
  // The offer's own heading is the page's. The account has a page of its own.
  await expect(page.locator('.pulse-supporter-settings').getByRole('heading')).toHaveText(['Make Pulse yours'])
  // The preview: the panel's title and three made-up numbers, in the start look.
  const preview = aside.locator('[data-supporter-preview]')
  // During early access the start look is a draft of your own until it is used, so the preview reads trying.
  await expect(preview).toHaveAttribute('data-supporter-preview', EARLY_ACCESS ? 'trying' : 'sample')
  await expect(preview.locator('.pulse-supporter-sample-metrics dd')).toHaveText(['29.9K', '198', '185'])
  // No line of light on it (Aron, 9 Dec).
  await expect(preview.locator('.pulse-banner-art')).toHaveCount(0)
  await expect(preview.locator('.pulse-paint').first()).toHaveAttribute('data-finish', 'glass')
  expect(await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseBanner'))).toEqual({})
  // The journey stays in the page, hidden, for its state.
  const journey = page.locator('.pulse-journey')
  await expect(journey).toHaveAttribute('data-journey-state', 'signed-out')
  await expect(journey).toBeHidden()
  // One filled button, which says what it starts, and no price tag or checkout.
  await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
  await expect(page.locator('.pulse-supporter-settings :is(.pulse-primary-btn, .pulse-journey-primary)')).toHaveText([USE_BUTTON])
  await expect(studio.getByText(TRIAL_LINE, { exact: true })).toHaveCount(EARLY_ACCESS ? 0 : 1)
  await expect(page.locator('[data-offer-price], [data-offer-terms]')).toHaveCount(0)
  await expect(page.getByText('US$3.99', { exact: false })).toHaveCount(EARLY_ACCESS ? 0 : 1)
  await expect(page.getByRole('button', { name: /Become a Supporter|Connect this extension|Restore my Supporter|Use a StreamPulse website account/ })).toHaveCount(0)
  await expect(page.getByText('Concept · not built')).toHaveCount(0)
  // No saved looks and no made-up ones: Gold leaf, Signal and Bloom went on 27 Dec.
  await expect(studio.locator('[data-supporter-tiles="looks"], input[name="supporter-look"], [data-chip]')).toHaveCount(0)
  await expect(studio.getByText(/Gold leaf|Signal|Bloom/)).toHaveCount(0)
  await expect(studio.locator('[data-supporter-finish-intent]')).toHaveCount(0)
  // The finer controls are behind one row, closed on arrival.
  await expect(studio.locator('.pulse-supporter-look')).toHaveCount(0)
  await openFineTune(page)
  await expect(studio.locator('.pulse-supporter-look fieldset > legend')).toHaveText([/^Picture/, /^Motion/, /^Cards/, /^Title colour/])
  await expect(studio).toHaveAttribute('data-preview-finish', 'glass')
  await expect(page.locator('input[name="supporter-style"], .pulse-supporter-backdrop')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Wave' })).toHaveCount(0)

  await page.screenshot({ path: info.outputPath('supporter-settings.png'), fullPage: true, animations: 'disabled' })

  // A picture, its title colour and motion stay local while closed (proved after reload). Ringed planet brings the Gold title.
  await picture(page, 'planet').click()
  await expect(page.locator('input[value="wallpaper-planet"]')).toBeChecked()
  await expect(aside.locator('.pulse-wallpaper-preview')).toHaveAttribute('data-supporter-wallpaper', 'planet')
  await expect(preview.locator('.pulse-paint').first()).toHaveAttribute('data-finish', 'etched')
  // The motion segments sit over a 1px radio, so click the segment like a person does.
  await page.getByRole('group', { name: 'Motion' }).locator('label', { hasText: 'Still' }).click()
  await expect(page.getByRole('group', { name: 'Motion' }).getByRole('radio', { name: 'Still motion', exact: true })).toBeChecked()
  await expect(preview.locator('.pulse-supporter-sample-head .pulse-paint')).toHaveAttribute('data-wave', 'smooth')
  await expect(preview.locator('.pulse-supporter-sample-head .pulse-paint')).toHaveAttribute('data-sheen', 'none')
  await expect(preview.locator('.pulse-banner-art')).toHaveCount(0)
  await expect(page.getByText(/signature emote/i)).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('supporter-settings-planet.png'), fullPage: true, animations: 'disabled' })
  for (const width of [320, 360, 390, 480, 768]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    // No Looks choice may spill its label past its own border, even where the page does not scroll.
    expect(await page.locator('.pulse-supporter-look :is(label, button), .pulse-supporter-use button').evaluateAll(choices => choices.filter(choice => choice.scrollWidth > choice.clientWidth + 1).map(choice => choice.textContent))).toEqual([])
    await page.screenshot({ path: info.outputPath(`supporter-settings-${width}.png`), fullPage: true, animations: 'disabled' })
  }
  await page.reload()
  // Nothing tried was kept: the start look (Swirling stars, Violet, Calm) is back.
  await expect(aside.locator('.pulse-wallpaper-preview')).toHaveAttribute('data-supporter-wallpaper', 'swirl')
  await expect(studio).toHaveAttribute('data-preview-finish', 'glass')
  await openFineTune(page)
  await expect(page.locator('input[name="supporter-motion"][value="motion-shimmer"]')).toBeChecked()
  expect(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_FINISH_INTENT' }))).toEqual({ type: 'SUPPORTER_FINISH_INTENT', finish: null })
  const after = await extension.serviceWorker.evaluate(() => chrome.storage.sync.get(null))
  expect(after).toEqual(before)
  // An earlier explicit choice can only be inspected or removed until free looks are on (and nothing is closed
  // during early access).
  if (!EARLY_ACCESS) {
    const savedEarlier = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo' }))
    expect(savedEarlier).toMatchObject({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo', setAt: expect.any(Number) })
    const expires = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(savedEarlier.setAt + 7 * 86_400_000)
    await page.reload()
    const earlier = page.locator('[data-supporter-finish-intent="halo"]')
    await expect(earlier).toHaveText(`Saved earlier: a rose title, until ${expires}. Remove`)
    await earlier.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(earlier).toHaveCount(0)
    expect(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_FINISH_INTENT' }))).toEqual({ type: 'SUPPORTER_FINISH_INTENT', finish: null })
  }
  await page.getByRole('tab', { name: 'Privacy & data', exact: true }).click()
  await expect(page).toHaveURL(/#privacy$/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Make Pulse yours' })).toBeVisible()
})

test('the pictures and Fine-tune work from the keyboard and show where focus is', async ({ extension, prepare }) => {
  await prepare()
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  // Each choice's radio is a 1px transparent input: its label's outline is the only focus indicator.
  const tile = (radio: Locator) => radio.locator('xpath=ancestor::label[1]')
  const you = page.locator('[data-supporter-preview]')
  const pictures = page.getByRole('group', { name: 'All wallpapers', exact: true })
  const reach = async (target: Locator) => {
    for (let stop = 0; stop < 40 && !(await target.evaluate(input => input === document.activeElement)); stop++) await page.keyboard.press('Tab')
    await expect(target).toBeFocused()
  }
  const swirl = pictures.locator('input[value="wallpaper-swirl"]')
  await expect(swirl).toBeChecked()
  await expect(tile(swirl).locator('.pulse-wallpaper-pic-art')).toBeVisible()

  // Tab from the family tabs lands on the picture being tried; an arrow key moves the choice, and the preview follows.
  await page.getByRole('tab', { name: 'All', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(swirl).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(swirl).not.toBeChecked()
  const next = pictures.locator('input:checked')
  await expect(next).toBeFocused()
  const key = (await next.getAttribute('value'))!.replace('wallpaper-', '')
  await expect(page.locator('.pulse-wallpaper-preview')).toHaveAttribute('data-supporter-wallpaper', key)

  // Tab reaches the one button, then Fine-tune, which opens with Enter and keeps focus.
  const use = page.locator('[data-supporter-use]')
  await reach(use)
  await expect(use).not.toHaveCSS('outline-style', 'none')
  const fine = page.getByRole('button', { name: /^Fine-tune/ })
  await reach(fine)
  await expect(fine).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Enter')
  await expect(fine).toHaveAttribute('aria-expanded', 'true')
  await expect(fine).toBeFocused()

  // The checked Motion pill; an arrow key moves it and the preview follows.
  const motion = page.getByRole('group', { name: 'Motion' })
  const calm = motion.getByRole('radio', { name: 'Calm motion', exact: true })
  const still = motion.getByRole('radio', { name: 'Still motion', exact: true })
  await expect(calm).toBeChecked()
  await reach(calm)
  await expect(tile(calm)).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('ArrowLeft')
  await expect(still).toBeChecked()
  await expect(still).toBeFocused()
  await expect(tile(still)).toHaveCSS('outline-style', 'solid')
  await expect(tile(calm)).toHaveCSS('outline-style', 'none')
  await expect(you.locator('.pulse-supporter-sample-head .pulse-paint')).toHaveAttribute('data-sheen', 'none')

  // Title colour last: its checked choice follows the picture, and an arrow key picks one by hand.
  const colour = page.locator('input[name="supporter-title-colour"]:checked')
  await expect(colour).toHaveValue('follow')
  await reach(page.locator('input[name="supporter-title-colour"][value="follow"]'))
  await page.keyboard.press('ArrowRight')
  await expect(colour).toHaveValue('glass')
  await expect(tile(colour)).toHaveCSS('outline-style', 'solid')
  await expect(you.locator('.pulse-paint').first()).toHaveAttribute('data-finish', 'glass')
})

test('someone who can only look tries a picture here and nothing reaches Twitch', async ({ extension, prepare }, info) => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  await prepare()
  // A payment under review: neither a member nor someone free looks are for, even with them turned on before.
  await extension.serviceWorker.evaluate(() => chrome.storage.local.set({ supporterLooksTrialStartedAt: Date.now() - 20 * 86_400_000 }))
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('review', 0))
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const studio = page.locator('.pulse-supporter-studio')
  await expect(studio).toHaveAttribute('data-supporter-perks', 'locked')
  const line = studio.locator('.pulse-supporter-use-line').filter({ hasText: TRYING_LINE })
  await expect(line).toBeVisible()
  await expect(line).toHaveAttribute('role', 'status')
  await expect(page.locator('[data-supporter-use]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(Try on my panel|Stop trying|Revert|Save look)$/ })).toHaveCount(0)
  await picture(page, 'aurora').click()
  await expect(page.locator('.pulse-wallpaper-preview')).toHaveAttribute('data-supporter-wallpaper', 'aurora')
  // Nothing was written for the panel to read.
  expect(await extension.serviceWorker.evaluate(() => chrome.storage.local.get('pulseWallpaperTrial'))).toEqual({})
  expect(await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseWallpaper'))).toEqual({})

  // At phone width the preview is over the pictures, which go two a row, and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 })
  const aside = (await page.locator('.pulse-wallpaper-aside').boundingBox())!
  const first = (await studio.locator('.pulse-wallpaper-pic').first().boundingBox())!
  expect(first.y).toBeGreaterThanOrEqual(aside.y + aside.height - 1)
  const tops = await studio.locator('.pulse-wallpaper-pic').evaluateAll(tiles => tiles.slice(0, 3).map(tile => Math.round(tile.getBoundingClientRect().top)))
  expect(tops[0]).toBe(tops[1])
  expect(tops[2]).toBeGreaterThan(tops[0])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: info.outputPath('look-only-phone.png') })
})

/** Record what the page asks the browser to open, then open it as usual. */
async function recordOpenedTabs(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const original = chrome.tabs.create.bind(chrome.tabs)
    const opened: string[] = []
    ;(window as unknown as { __openedTabs: string[] }).__openedTabs = opened
    chrome.tabs.create = ((properties: chrome.tabs.CreateProperties) => { opened.push(String(properties.url)); return original(properties) }) as typeof chrome.tabs.create
  })
  return () => page.evaluate(() => (window as unknown as { __openedTabs: string[] }).__openedTabs)
}

test('account settings connect through the packaged worker and disconnect', async ({ extension, prepare }) => {
  await prepare()
  await extension.context.route('https://api.streampulse.stream/v1/account/device-links', route => route.fulfill({ json: { pollingSecret: 'c'.repeat(64), code: 'ABCDE-12345', expiresAt: new Date(Date.now() + 600000).toISOString() }, status: 201 }))
  await extension.context.route('https://api.streampulse.stream/v1/account/device-links/poll', route => route.fulfill({ json: {
    state: 'approved', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), accountId: '11111111-1111-1111-1111-111111111111', deviceId: '22222222-2222-2222-2222-222222222222', expiresAt: new Date(Date.now() + 86400000).toISOString(), refreshExpiresAt: new Date(Date.now() + 172800000).toISOString(),
  } }))
  await extension.context.route('https://api.streampulse.stream/v1/account/devices/disconnect', route => route.fulfill({ status: 204 }))
  // Opening the website must never reach the real site from a fixture run.
  await extension.context.route('https://streampulse.stream/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>portal fixture</title>' }))
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const openedTabs = await recordOpenedTabs(page)
  const opened = extension.context.waitForEvent('page')
  // Invited testers only: the device link lives under Developer, never on the offer.
  const tester = await startTesterLink(page)
  await opened
  // The worker's code reaches the website in the fragment only; no second click is needed.
  expect(await openedTabs()).toEqual(['https://streampulse.stream/account/link-device#code=ABCDE12345'])
  await expect(tester).toContainText('If it asks for a code, it is ABCDE-12345.')
  await backToSupporter(page)
  await expect(page.getByText('ABCDE-12345', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Reopen streampulse.stream' })).toHaveAttribute('href', 'https://streampulse.stream/account/link-device#code=ABCDE12345')
  expect(await page.locator('body').innerText()).not.toContain('c'.repeat(64))
  // The connection is on Account; a build without that page shows it under Supporter.
  await page.evaluate(() => { location.hash = '#account' })
  await expect(page.locator('[data-row="account"]')).toContainText('Connected to this extension', { timeout: 12000 })
  await expect(page.getByText('An invited tester’s StreamPulse account.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm sign out', exact: true }).click()
  await expect(page.locator('[data-row="account"]')).toHaveCount(0)
  await backToSupporter(page)
  await expect(page.locator('[data-journey-state="signed-out"]')).toBeAttached()
  // Signed out again, it is the same not-on-sale page as a fresh install: its one button, and no buy button.
  await expect(page.locator('.pulse-journey')).toHaveAttribute('data-offer-state', 'not-on-sale')
  await expect(page.getByRole('button', { name: USE_BUTTON, exact: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Become a Supporter', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Connect this extension', exact: true })).toHaveCount(0)
})

test('unmounted account backend produces a clear unavailable state', async ({ extension, prepare }) => {
  await prepare()
  await extension.context.route('https://api.streampulse.stream/v1/account/device-links', route => route.fulfill({ status: 404 }))
  await extension.page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const tester = await startTesterLink(extension.page)
  await expect(tester).toContainText('Account linking is not available on this server yet.')
  await expect(extension.page.getByRole('link', { name: /streampulse\.stream/ })).toHaveCount(0)
  // UI-11: linking that is not deployed is explained, not offered again.
  await expect(tester.getByRole('button', { name: 'Connect tester account', exact: true })).toHaveCount(0)
})

test('a Supporter’s Use on Twitch keeps keyboard focus through its save', async ({ extension, prepare }) => {
  await prepare()
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  await openFineTune(page)
  const backdrop = page.getByRole('checkbox', { name: 'Header light', exact: true })
  await expect(backdrop).toBeChecked()
  const status = page.locator('.pulse-supporter-studio .pulse-supporter-save-status')
  await expect(status).toHaveText('')
  // Hold each write long enough for Chromium to run its focus fixup, as a slow sync write would.
  await page.evaluate(() => {
    const original = chrome.storage.sync.set.bind(chrome.storage.sync)
    chrome.storage.sync.set = ((items: Record<string, unknown>) => new Promise(resolve => setTimeout(resolve, 400)).then(() => original(items))) as typeof chrome.storage.sync.set
  })
  const focused = () => page.evaluate(() => document.activeElement?.tagName === 'BUTTON' ? document.activeElement.textContent : document.activeElement?.tagName)
  const equip = page.getByRole('button', { name: /^(Use on Twitch|Saving\.\.\.|On Twitch now)$/ })
  // Afterglow is the default, so the backdrop starts on.
  for (const mode of ['off', 'afterglow'] as const) {
    await backdrop.setChecked(mode !== 'off')
    await equip.focus()
    await page.keyboard.press('Space')
    // While it saves: the button stays reachable, focus stays put, and the old result is cleared.
    await expect(equip).toHaveAttribute('aria-busy', 'true')
    await expect(status).toHaveText('')
    // Read at once, not retried: the button itself is never disabled, only the rows above it pause.
    expect(await equip.evaluate(button => (button as HTMLButtonElement).disabled)).toBe(false)
    expect(await focused()).toBe('Saving...')
    await expect(status).toHaveText('Your look is on your Twitch panel.')
    // The same button stays, says the look is on, and keeps focus.
    await expect(equip).toHaveText('On Twitch now')
    await expect(equip).toHaveAttribute('aria-disabled', 'true')
    await expect(equip).toBeFocused()
    await expect(backdrop).toBeChecked({ checked: mode !== 'off' })
    expect(await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseBanner'))).toMatchObject({ pulseBanner: { mode } })
  }
})

test('the Stripe billing door keeps keyboard focus while it opens and reports a failure beside it', async ({ extension, prepare }) => {
  await prepare()
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => ({ ...supporterBody('active', 2), accountKind: 'installation', installationAccountsEnabled: true, restoreEligible: false }))
  let portals = 0
  await extension.context.route('https://api.streampulse.stream/v1/billing/portal', async route => {
    portals++
    // Long enough for Chromium's focus fixup to run, as a slow portal request would.
    await new Promise(resolve => setTimeout(resolve, 1_000))
    await route.fulfill({ status: 503, json: { error: 'unavailable' } })
  })
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  // Stripe is the membership card's one door; no account row repeats it.
  await expect(page.locator('[data-row="billing"]')).toHaveCount(0)
  // The ↗ is hidden from the accessible name.
  const manage = page.locator('.pulse-journey').getByRole('button', { name: 'Billing and receipts on Stripe', exact: true })
  const status = page.locator('.pulse-journey-status')
  await expect(status).not.toContainText('Could not open subscription management')
  await manage.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => portals).toBe(1)
  // ARIA communicates the busy guard while the native button retains focus.
  expect(await manage.evaluate(button => (button as HTMLButtonElement).disabled)).toBe(false)
  await expect(manage).toHaveAttribute('aria-disabled', 'true')
  expect(await manage.evaluate(button => button === document.activeElement)).toBe(true)
  await expect(manage).toHaveAttribute('aria-busy', 'true')
  // A second press while it opens asks nothing more.
  await page.keyboard.press('Enter')
  await expect(status).toContainText('Could not open subscription management')
  await expect(manage).not.toHaveAttribute('aria-busy', 'true')
  await expect(manage).toBeFocused()
  expect(portals).toBe(1)
  // Reported beside the button, not in the Account card further down.
  await expect(page.locator('[data-account-notice]').filter({ hasText: 'Could not open subscription management' })).toHaveCount(0)
})

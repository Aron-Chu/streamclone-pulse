import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, EARLY_SKIP, LOOKS_BUTTON, OFFER_LINE } from '../helpers/earlyAccess.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'
import { backToSupporter, startTesterLink } from '../helpers/testerLink.ts'

const WIDE_EMOTE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="106" height="32" viewBox="0 0 106 32"><rect width="106" height="32" rx="6" fill="#9146ff"/></svg>'

/**
 * Your looks (one page since the wallpaper rehaul, 11 Dec): the four look tiles (a Save look button, when one shows, is not a tile) sit four across, or in two even
 * columns at 480 px or narrower, none left alone on a line. The Paint row went on 10 Dec (★P1): a paint is picked through its look.
 */
async function expectLooksInPairs(page: Page, narrow: boolean) {
  const looks = await page.getByRole('group', { name: 'Your looks', exact: true }).locator('.pulse-supporter-look-tiles > :not(.pulse-supporter-save-look)').evaluateAll(tiles => tiles.map(tile => Math.round(tile.getBoundingClientRect().left)))
  expect(looks.length, 'Looks').toBe(4)
  if (narrow) expect(new Set(looks).size, 'Looks').toBe(2)
  else expect([2, 4], 'Looks').toContain(new Set(looks).size)
}

/** A look tile, clicked the way a person does: on the tile, not its 1px radio. */
const lookTile = (page: Page, name: string) => page.locator('label.pulse-supporter-look-tile', { has: page.locator(`input[value="look-${name}"]`) })

test('packaged supporter settings stay local, accessible and responsive', async ({ extension, prepare }, info) => {
  await prepare()
  const page = extension.page
  // Serve every 7TV emote locally at the widest real shape (wide emotes run about 3.1-3.3:1), so the
  // overflow checks below see loaded images on every run instead of depending on live CDN timing.
  await extension.context.route('https://cdn.7tv.app/emote/**', route => route.fulfill({ contentType: 'image/svg+xml', body: WIDE_EMOTE_SVG }))
  const before = await extension.serviceWorker.evaluate(() => chrome.storage.sync.get(null))
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  await expect(page.getByRole('heading', { name: 'Account & Supporter' })).toBeVisible()
  const signIn = ['tester', 'public'].includes(process.env.PULSE_EXTENSION_TWITCH_SIGNIN ?? '')
  await expect(page.getByRole('tab', { name: signIn ? 'Account & sign-in' : 'Account & Supporter' })).toHaveAttribute('aria-selected', 'true')

  // A (1 Dec): nothing is on sale while signed out, so the banner is the sample: "Make Pulse yours",
  // one explicit trial offer and a separate preview that never starts the clock.
  await expect(page.locator('.pulse-settings-workspace-heading p')).toHaveText('Supporter looks and your StreamPulse account.')
  const banner = page.locator('.pulse-supporter-card')
  await expect(banner).toHaveCount(1)
  await expect(banner).toHaveAttribute('data-supporter-card', 'offer')
  await expect(banner.locator('.pulse-supporter-stage-label')).toHaveText('Supporter')
  await expect(banner.locator('.pulse-supporter-stage-title')).toHaveText('Make Pulse yours')
  await expect(banner.locator('.pulse-supporter-stage-status')).toHaveText(OFFER_LINE)
  // It wears Swirling stars, drawn behind it.
  await expect(banner).toHaveAttribute('data-supporter-wallpaper', 'swirl')
  await expect(banner.locator('.pulse-supporter-stage-art canvas.pulse-supporter-stage-wallpaper')).toHaveAttribute('data-drawn', 'true')
  // One column: no sample beside the page. The wallpaper's live preview sits beside the pictures alone (Sample ★A, 22 Dec).
  await expect(page.locator('.pulse-supporter-settings').locator('aside:not(.pulse-wallpaper-aside), .pulse-settings-preview')).toHaveCount(0)
  await expect(banner.locator('[data-supporter-preview]')).toHaveCount(1)
  await expect(page.locator('.pulse-wallpaper-aside [data-supporter-preview]')).toHaveCount(1)
  // Looks is one page under the banner (wallpaper rehaul, 11 Dec): no tabs and no disclosure to find it behind.
  const studio = page.locator('.pulse-supporter-studio')
  const [bannerBox, studioBox] = [(await banner.boundingBox())!, (await studio.boundingBox())!]
  expect(Math.abs(studioBox.width - bannerBox.width)).toBeLessThanOrEqual(1)
  expect(studioBox.y).toBeGreaterThanOrEqual(bannerBox.y + bannerBox.height - 1)
  await expect(studio.locator('[role="tab"]:not(.pulse-wallpaper-tab)')).toHaveCount(0)
  await expect(studio.locator('.pulse-supporter-library-count')).toHaveText(/^24 wallpapers in 6 families$/)
  const footline = page.locator('[data-supporter-footline]')
  await expect(page.locator('.pulse-supporter-help')).toHaveCount(signIn ? 1 : 0)
  if (signIn) {
    await expect(footline).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Continue with Twitch' })).toBeVisible()
  } else {
    await expect(footline).toHaveText('Privacy')
    await expect(footline.getByRole('link')).toHaveText(['Privacy'])
  }
  // The wallpaper's live preview names itself (Sample ★A, 22 Dec).
  const headings = ['Account & Supporter', 'Make Pulse yours', 'Looks', 'Live preview']
  if (signIn) headings.push('Account')
  await expect(page.locator('.pulse-supporter-settings').getByRole('heading')).toHaveText(headings)
  await expect(page.locator('.pulse-supporter-studio').getByRole('group', { name: 'Wallpaper', exact: true })).toBeVisible()
  // The small panel in the banner: made-up numbers, tagged Sample once, in the banner's look (Glass, Afterglow).
  const preview = banner.locator('[data-supporter-sample] [data-supporter-preview]')
  // During early access the starter look is a draft of your own until Equip look, so the preview reads trying.
  await expect(preview).toHaveAttribute('data-supporter-preview', EARLY_ACCESS ? 'trying' : 'sample')
  await expect(banner.getByText('Sample', { exact: true })).toHaveCount(1)
  await expect(preview.locator('.pulse-supporter-sample-spike')).toHaveCount(0)
  await expect(preview.locator('.pulse-supporter-sample-metrics dd')).toHaveText(['29.9K', '198', '185'])
  // Signal wears Aurora since looks hold their wallpaper (call 7 ★B), so over Swirling stars the paint is named.
  await expect(banner.locator('.pulse-supporter-stage-now')).toHaveText('Showing Swirling stars · Glass')
  // No line of light on the sample (Aron, 9 Dec), so no Replay under it.
  await expect(preview.locator('.pulse-banner-art')).toHaveCount(0)
  await expect(preview.locator('.pulse-paint').first()).toHaveAttribute('data-finish', 'glass')
  await expect(preview.getByText(/only you|Sample look/i)).toHaveCount(0)
  await expect(preview.locator('[data-supporter-perk-names], [data-supporter-crest-stage]')).toHaveCount(0)
  await expect(banner.locator('[data-afterglow-replay]')).toHaveCount(0)
  expect(await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseBanner'))).toEqual({})
  // The journey stays in the page, hidden, for its state.
  const journey = page.locator('.pulse-journey')
  await expect(journey).toHaveAttribute('data-journey-state', 'signed-out')
  await expect(journey).toBeHidden()
  // One filled trial button, a separate preview action, no price or checkout.
  await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
  await expect(page.locator('.pulse-supporter-settings :is(.pulse-primary-btn, .pulse-journey-primary)')).toHaveText([EARLY_ACCESS ? LOOKS_BUTTON : 'Start 14-day trial'])
  await expect(banner.getByRole('button', { name: LOOKS_BUTTON, exact: true })).toBeVisible()
  await expect(page.locator('[data-offer-price], [data-offer-terms]')).toHaveCount(0)
  await expect(page.getByText('US$4.99', { exact: false })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Become a Supporter|Connect this extension|Restore my Supporter|Use a StreamPulse website account/ })).toHaveCount(0)
  await expect(page.getByText(EARLY_ACCESS ? 'free during early access' : 'No card or automatic renewal.', { exact: false })).toHaveCount(1)
  await expect(page.getByText('Concept · not built')).toHaveCount(0)
  // The lock note leaves the sales line to the banner. During early access nothing is locked: Equip look saves in
  // this profile. The start (Swirling stars, Glass) is no tile, since each starter brings its own wallpaper (call 7 ★B),
  // so none reads Previewing; the default look in use is no tile either, so none reads Equipped.
  if (EARLY_ACCESS) await expect(studio.locator('.pulse-supporter-lock-note')).toHaveCount(0)
  else await expect(studio.locator('.pulse-supporter-lock-note')).toHaveText('Supporter looks. Click any to try it here.')
  await expect(studio.locator('.pulse-account-link-actions')).toHaveCount(EARLY_ACCESS ? 1 : 0)
  await expect(studio.locator('[data-chip]')).toHaveCount(0)
  // The default look in use is named under the tiles instead; a locked visitor wears none.
  await expect(studio.locator('[data-supporter-equipped-look]')).toHaveCount(EARLY_ACCESS ? 1 : 0)
  await expect(studio.locator('[data-supporter-finish-intent]')).toHaveCount(0)
  await expect(studio.locator('.pulse-supporter-look-set > legend, .pulse-supporter-look-row > legend')).toHaveText(['Your looks', 'Motion', 'Islands'])
  await expect(page.locator('input[name="supporter-finish"]')).toHaveCount(0)
  await expectLooksInPairs(page, false)
  await expect(page.locator('input[name="supporter-look"]:checked')).toHaveCount(0)
  await expect(studio.locator('[data-preview-finish]')).toHaveAttribute('data-preview-finish', 'glass')
  await expect(page.locator('input[name="supporter-style"], .pulse-supporter-backdrop')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Wave' })).toHaveCount(0)
  // The looks button takes you to Looks, its first look tile focused (none is checked yet).
  await banner.getByRole('button', { name: LOOKS_BUTTON, exact: true }).click()
  await expect(page.locator('input[name="supporter-look"][value="look-Gold leaf"]')).toBeFocused()

  await page.screenshot({ path: info.outputPath('supporter-settings.png'), fullPage: true, animations: 'disabled' })

  // Paint, motion and the backdrop stay local while closed (proved after reload). Bloom brings the Halo paint and Terrazzo (Memphis retired 22 Dec).
  await lookTile(page, 'Bloom').click()
  await expect(page.locator('input[name="supporter-look"][value="look-Bloom"]')).toBeChecked()
  await expect(banner).toHaveAttribute('data-supporter-wallpaper', 'terrazzo')
  await expect(preview.locator('.pulse-paint').first()).toHaveAttribute('data-finish', 'halo')
  await expect(preview.getByText('Trying', { exact: true })).toHaveCount(0)
  // The motion segments sit over a 1px radio, so click the segment like a person does.
  await page.getByRole('group', { name: 'Motion' }).locator('label', { hasText: 'Still' }).click()
  await expect(page.getByRole('group', { name: 'Motion' }).getByRole('radio', { name: 'Still motion', exact: true })).toBeChecked()
  await expect(preview.locator('.pulse-supporter-sample-head .pulse-paint')).toHaveAttribute('data-wave', 'smooth')
  await expect(preview.locator('.pulse-supporter-sample-head .pulse-paint')).toHaveAttribute('data-sheen', 'none')
  await expect(preview.locator('.pulse-banner-art')).toHaveCount(0)
  await expect(page.getByText(/signature emote/i)).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('supporter-settings-halo.png'), fullPage: true, animations: 'disabled' })
  for (const width of [320, 360, 390, 480, 768]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    // No Looks choice may spill its label past its own border, even where the page does not scroll.
    expect(await page.locator('.pulse-supporter-look-row :is(label, button)').evaluateAll(choices => choices.filter(choice => choice.scrollWidth > choice.clientWidth + 1).map(choice => choice.textContent))).toEqual([])
    await expectLooksInPairs(page, width <= 480)
    await page.screenshot({ path: info.outputPath(`supporter-settings-${width}.png`), fullPage: true, animations: 'disabled' })
  }
  await page.reload()
  // Nothing tried was kept: the banner's look (Swirling stars, Glass, Calm, Afterglow) is back, and it is no tile.
  await expect(page.locator('input[name="supporter-look"]:checked')).toHaveCount(0)
  await expect(banner).toHaveAttribute('data-supporter-wallpaper', 'swirl')
  await expect(studio.locator('[data-preview-finish]')).toHaveAttribute('data-preview-finish', 'glass')
  await expect(page.locator('input[name="supporter-motion"][value="motion-shimmer"]')).toBeChecked()
  expect(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_FINISH_INTENT' }))).toEqual({ type: 'SUPPORTER_FINISH_INTENT', finish: null })
  const after = await extension.serviceWorker.evaluate(() => chrome.storage.sync.get(null))
  expect(after).toEqual(before)
  // An earlier explicit choice can only be inspected or removed while closed (and nothing is closed during early access).
  if (!EARLY_ACCESS) {
  const savedEarlier = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo' }))
  expect(savedEarlier).toMatchObject({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo', setAt: expect.any(Number) })
  const expires = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(savedEarlier.setAt + 7 * 86_400_000)
  await page.reload()
  const earlier = page.locator('[data-supporter-finish-intent="halo"]')
  await expect(earlier).toHaveText(`Saved earlier: Halo, until ${expires}. Remove`)
  await expect(studio.locator('.pulse-account-link-actions')).toHaveCount(0)
  await earlier.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(earlier).toHaveCount(0)
  expect(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_FINISH_INTENT' }))).toEqual({ type: 'SUPPORTER_FINISH_INTENT', finish: null })
  }
  await page.getByRole('tab', { name: 'Privacy & data', exact: true }).click()
  await expect(page).toHaveURL(/#privacy$/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Account & Supporter' })).toBeVisible()
})

test('Your look tiles work from the keyboard and show where focus is', async ({ extension, prepare }) => {
  await prepare()
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  // Each tile's radio is a 1px transparent input: the tile's outline is the only focus indicator.
  const tile = (radio: Locator) => radio.locator('xpath=ancestor::label[1]')
  const you = page.locator('[data-supporter-sample] [data-supporter-preview]')
  const looks = page.getByRole('group', { name: 'Your looks', exact: true })
  const motion = page.getByRole('group', { name: 'Motion' })
  // The try-on starts on the banner's look (A, 1 Dec): Swirling stars, Glass paint and Calm motion. Each starter brings
  // its own wallpaper (call 7 ★B), so no tile is checked yet.
  // During early access a tile's name also says Previewing or Equipped, as for a member.
  const goldLeaf = looks.getByRole('radio', { name: /^Gold leaf\b/ })
  const signal = looks.getByRole('radio', { name: /^Signal\b/ })
  const calm = motion.getByRole('radio', { name: 'Calm motion', exact: true })
  await expect(looks.locator('input:checked')).toHaveCount(0)
  await expect(calm).toBeChecked()
  await expect(tile(goldLeaf)).toHaveCSS('outline-style', 'none')

  // The banner's looks button, pressed from the keyboard, lands on the first look tile.
  await page.locator('.pulse-supporter-card').getByRole('button', { name: LOOKS_BUTTON, exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(goldLeaf).toBeFocused()
  await expect(tile(goldLeaf)).toHaveCSS('outline-style', 'solid')
  // An arrow key moves the choice to the next tile, the outline follows it, and the preview shows its paint.
  await page.keyboard.press('ArrowRight')
  await expect(signal).toBeChecked()
  await expect(signal).toBeFocused()
  await expect(tile(signal)).toHaveCSS('outline-style', 'solid')
  await expect(tile(goldLeaf)).toHaveCSS('outline-style', 'none')
  await expect(you.locator('.pulse-paint').first()).toHaveAttribute('data-finish', 'glass')
  await page.keyboard.press('ArrowRight')
  const bloom = looks.getByRole('radio', { name: /^Bloom\b/ })
  await expect(bloom).toBeChecked()
  await expect(bloom).toBeFocused()
  await expect(tile(bloom)).toHaveCSS('outline-style', 'solid')
  await expect(tile(signal)).toHaveCSS('outline-style', 'none')
  await expect(you.locator('.pulse-paint').first()).toHaveAttribute('data-finish', 'halo')
  await expect(you.getByText('Trying', { exact: true })).toHaveCount(0)

  // Tab, past the Wallpaper part, reaches the checked Motion pill (Bloom's Still); an arrow key moves it and the preview follows.
  const still = motion.getByRole('radio', { name: 'Still motion', exact: true })
  for (let stop = 0; stop < 30 && !(await still.evaluate(input => input === document.activeElement)); stop++) await page.keyboard.press('Tab')
  await expect(still).toBeChecked()
  await expect(still).toBeFocused()
  await expect(tile(still)).toHaveCSS('outline-style', 'solid')
  await expect(you.locator('.pulse-supporter-sample-head .pulse-paint')).toHaveAttribute('data-sheen', 'none')
  await page.keyboard.press('ArrowRight')
  await expect(calm).toBeChecked()
  await expect(calm).toBeFocused()
  await expect(tile(calm)).toHaveCSS('outline-style', 'solid')
  await expect(tile(still)).toHaveCSS('outline-style', 'none')
  await expect(you.locator('.pulse-supporter-sample-head .pulse-paint')).toHaveAttribute('data-sheen', 'sweep')
})

test('the Trying line sits under the banner while a non-Supporter tries a look, and Reset puts it all back', async ({ extension, prepare }, info) => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  await prepare()
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const bar = page.locator('.pulse-supporter-trying')
  const studio = page.locator('.pulse-supporter-studio')
  await expect(studio).toBeVisible()
  // Nothing tried yet: no line, and no Try on my panel anywhere (A1: trying never reaches the Twitch panel).
  await expect(bar).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(Try on my panel|Stop trying)$/ })).toHaveCount(0)
  // Pressing a picture tries it (Browsing ★A, 22 Dec).
  await studio.locator('label', { has: page.locator('input[value="wallpaper-aurora"]') }).click()
  await expect(studio.locator('input[value="wallpaper-aurora"]')).toBeChecked()
  await expect(bar).toBeVisible()
  await expect(bar).toHaveAttribute('role', 'status')
  await expect(bar.locator('.pulse-supporter-trying-text b')).toHaveText('Trying Aurora')
  await expect(bar.locator('.pulse-supporter-trying-text span')).toHaveText("Only here. Your Twitch panel doesn't change.")
  // Between the banner and the library (A, 1 Dec); Reset is its one button and it is not filled.
  expect(await bar.evaluate(element => element.previousElementSibling?.classList.contains('pulse-supporter-card'))).toBe(true)
  expect(await bar.evaluate(element => element.nextElementSibling?.classList.contains('pulse-supporter-studio'))).toBe(true)
  await expect(bar.getByRole('button')).toHaveText(['Reset'])
  await expect(bar.locator('.pulse-primary-btn')).toHaveCount(0)
  // Nothing was written for the panel to read.
  expect(await extension.serviceWorker.evaluate(() => chrome.storage.local.get('pulseWallpaperTrial'))).toEqual({})
  // No motion at rest.
  expect(await bar.evaluate(element => getComputedStyle(element).animationName)).toBe('none')
  await expect(bar.locator('.pulse-paint')).toHaveCount(0)
  await bar.screenshot({ path: info.outputPath('trying-line.png') })

  await bar.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(bar).toHaveCount(0)
  await expect(studio.locator('input[value="look-Gold leaf"]')).toBeFocused()
  // Back to the banner's Swirling stars.
  await expect(page.locator('.pulse-supporter-card')).toHaveAttribute('data-supporter-wallpaper', 'swirl')
  // A look in its own wallpaper is named by itself.
  await lookTile(page, 'Bloom').click()
  await expect(bar.locator('.pulse-supporter-trying-text b')).toHaveText('Trying Bloom')
  await bar.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(bar).toHaveCount(0)

  // At phone width the banner stacks (words and Try the looks first, then the small panel) and the pictures go two a row.
  await page.setViewportSize({ width: 390, height: 844 })
  await studio.locator('label', { has: page.locator('input[value="wallpaper-aurora"]') }).click()
  await expect(bar).toBeVisible()
  const cta = (await page.locator('.pulse-supporter-card').getByRole('button', { name: 'Try the looks', exact: true }).boundingBox())!
  const small = (await page.locator('.pulse-supporter-card .pulse-supporter-stage-panel').boundingBox())!
  expect(small.y).toBeGreaterThanOrEqual(cta.y + cta.height)
  const tops = await studio.locator('.pulse-wallpaper-pic').evaluateAll(tiles => tiles.slice(0, 3).map(tile => Math.round(tile.getBoundingClientRect().top)))
  expect(tops[0]).toBe(tops[1])
  expect(tops[2]).toBeGreaterThan(tops[0])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await bar.screenshot({ path: info.outputPath('trying-line-phone.png') })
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
  await expect(page.locator('[data-row="account"]')).toContainText('Connected to this extension', { timeout: 12000 })
  await expect(page.getByText('An invited tester’s StreamPulse account.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm sign out', exact: true }).click()
  await expect(page.locator('[data-journey-state="signed-out"]')).toBeAttached()
  // Signed out again, it is the same not-on-sale page as a fresh install: the banner and its one button
  // (Try the looks, or Pick your look during early access), no buy button.
  await expect(page.locator('.pulse-journey')).toHaveAttribute('data-offer-state', 'not-on-sale')
  await expect(page.getByRole('button', { name: LOOKS_BUTTON, exact: true })).toHaveCount(1)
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

test('a Supporter’s Equip look keeps keyboard focus through its save', async ({ extension, prepare }) => {
  await prepare()
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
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
  const equip = page.getByRole('button', { name: /^(Equip look|Saving\.\.\.)$/ })
  // Afterglow is the default, so the backdrop starts on.
  for (const mode of ['off', 'afterglow'] as const) {
    await backdrop.setChecked(mode !== 'off')
    await equip.focus()
    await page.keyboard.press('Space')
    // While it saves: Equip look stays reachable, focus stays put, and the old result is cleared.
    await expect(equip).toHaveAttribute('aria-busy', 'true')
    await expect(status).toHaveText('')
    // Read at once, not retried: the button itself is never disabled, only the rows above it pause.
    expect(await equip.evaluate(button => (button as HTMLButtonElement).disabled)).toBe(false)
    expect(await focused()).toBe('Saving...')
    await expect(status).toHaveText(/^Equipped: /)
    // The buttons leave once the look is worn: focus moves to the look tile now worn (or the first look tile), not the page.
    await expect(equip).toHaveCount(0)
    expect(await page.evaluate(() => {
      const studio = document.querySelector('.pulse-supporter-studio')
      return document.activeElement === (studio?.querySelector('input[name="supporter-look"]:checked') ?? studio?.querySelector('input[name="supporter-look"]'))
    })).toBe(true)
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
  const account = page.locator('section').filter({ has: page.getByRole('heading', { level: 3, name: 'Account', exact: true }) })
  // Stripe is the membership card's one door; the Account card has no billing row.
  await expect(account.locator('[data-row="billing"]')).toHaveCount(0)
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
  await expect(account.locator('[data-account-notice]')).not.toContainText('Could not open subscription management')
})

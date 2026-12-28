import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, EARLY_ACCESS_LINE, EARLY_SKIP } from '../helpers/earlyAccess.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { linkDevice, serveMembership, supporterBody, type MembershipStatus } from '../helpers/supporterMembership.ts'

test('a Supporter banner: preferences persist, the backdrop pauses, and narrow layout stays contained', async ({ extension, prepare }, info) => {
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  // Start with the backdrop off, so turning it on below is what this proves.
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ pulseBanner: { mode: 'off', intensity: 35, title: '' } }))
  // The backdrop is a Supporter perk.
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  await extension.context.route('https://api.streampulse.stream/v1/channels/*/clips?*', async route => {
    const start = new URL(route.request().url()).searchParams.get('startedAt')!
    await route.fulfill({ json: { items: [1, 2, 3].map(i => ({ id: `clip-${i}`, title: `Stream clip ${i}`, url: `https://clips.twitch.tv/Fixture${i}`, createdAt: start, viewCount: i * 10 })) } })
  })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  // The Settings window carries no look strip: the backdrop is chosen on the StreamPulse page.
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  await expect(root.getByRole('dialog', { name: 'StreamPulse settings' })).toBeVisible()
  await expect(root.locator('.pulse-quick-look, .pulse-quick-chip')).toHaveCount(0)
  // The panel title (free) lives under Pulse in all settings; the backdrop is part of Your look.
  const settings = await extension.context.newPage()
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#pulse-background`)
  // It lands on On Twitch with the Panel title field in view and focused (F1: a row in Look, no disclosure).
  expect(settings.url()).toContain('#pulse-background')
  await expect(settings.getByLabel('Panel title')).toBeInViewport()
  await expect(settings.getByLabel('Panel title')).toBeFocused()
  await expect(settings.locator('[data-panel-title-row]').getByRole('button', { name: /^(Still|Rain)$/ })).toHaveCount(0)
  await settings.getByLabel('Panel title').fill('Aron\'s Pulse')
  // The title saves on Enter (or when the field loses focus); there is no Save button.
  await settings.getByLabel('Panel title').press('Enter')
  await expect(settings.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  // The backdrop is turned on in Fine-tune and saved with Use on Twitch.
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  await settings.getByRole('button', { name: /^Fine-tune/ }).click()
  await settings.getByRole('checkbox', { name: 'Header light', exact: true }).check()
  await settings.getByRole('button', { name: 'Use on Twitch', exact: true }).click()
  await expect(settings.locator('.pulse-supporter-save-status')).toHaveText('Your look is on your Twitch panel.')
  expect((await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseBanner'))).pulseBanner).toMatchObject({ mode: 'afterglow', title: 'Aron\'s Pulse' })
  await settings.close()
  // The window closes from its own Close button.
  await root.getByRole('button', { name: 'Close settings', exact: true }).click()
  await expect(root.locator('dialog#pulse-sw[open]')).toHaveCount(0)
  await expect(root.getByRole('heading', { name: 'Aron\'s Pulse', exact: true })).toBeVisible()
  const carousel = root.getByLabel('Stream clips carousel', { exact: true })
  await expect(carousel.getByRole('link')).toHaveCount(3)
  await expect(carousel.getByRole('link').first()).toContainText('Stream clip 3')
  await root.getByRole('button', { name: 'Next clips', exact: true }).click()
  await expect.poll(() => carousel.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
  await expect(root.getByRole('button', { name: /Pause rain|Resume rain/ })).toHaveCount(0)
  // Turning it on wears Afterglow, the default look, behind the header.
  const backdrop = root.locator('header.pulse-personal-banner > .pulse-banner-art')
  await expect(backdrop).toHaveAttribute('data-mode', 'afterglow')
  // It runs only while the header is on screen; the clips step above scrolled the panel past it.
  await root.locator('header.pulse-personal-banner').scrollIntoViewIfNeeded()
  await expect(backdrop).toHaveAttribute('data-running', 'true')
  // One original line drawn on a canvas, and no image of any kind requested.
  await expect(backdrop.locator('canvas.pulse-afterglow')).toHaveCount(1)
  await expect(backdrop.locator('img')).toHaveCount(0)
  // It stays inside the header's box.
  const art = (await backdrop.boundingBox())!
  const header = (await root.locator('header.pulse-personal-banner').boundingBox())!
  expect(art.height).toBeGreaterThan(0)
  expect(art.y).toBeGreaterThanOrEqual(header.y - 1)
  expect(art.y + art.height).toBeLessThanOrEqual(header.y + header.height + 1)
  // The glass islands pick made the title card an island with its own hairline border (theme.ts), not a borderless band.
  await expect(root.locator('header.pulse-personal-banner')).toHaveCSS('border-top-style', 'solid')
  await expect(root.locator('header.pulse-personal-banner')).toHaveCSS('border-top-left-radius', '16px')
  // With reduced motion the line holds still; it does not disappear.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(backdrop.locator('canvas.pulse-afterglow')).toHaveCount(1)
  await page.reload()
  await expect(root.getByRole('heading', { name: 'Aron\'s Pulse', exact: true })).toBeVisible()
  for (const width of [1440, 1000]) {
    await page.setViewportSize({ width, height: 900 })
    const banner = root.locator('header.pulse-personal-banner')
    await expect(banner).toBeVisible()
    expect(await banner.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`banner-${width}.png`), animations: 'disabled' })
  }
})

test('the backdrop is a Supporter perk: a saved backdrop draws nothing without one, stays saved, and returns in grace', async ({ extension, prepare }, info) => {
  // Checkout is closed here, so early access lends the backdrop to a lapsed Supporter too.
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  // Saved earlier, for instance while this profile was a Supporter.
  const saved = { mode: 'afterglow', intensity: 45, title: 'Lapsed Pulse' }
  await extension.serviceWorker.evaluate(value => chrome.storage.sync.set({ pulseBanner: value }), saved)
  let status: MembershipStatus = 'expired'
  await linkDevice(extension.serviceWorker)
  // The same paid period stays fixed across fresh reads. A newly generated end
  // time would signal a membership change on every read and keep re-checking.
  const period = supporterBody(status, 3)
  await serveMembership(extension.context, () => ({ ...supporterBody(status, 3), accessFrom: period.accessFrom, accessUntil: period.accessUntil, checkoutEnabled: false }))

  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  const backdrop = root.locator('header.pulse-personal-banner > .pulse-banner-art')
  await expect(root.getByRole('heading', { name: 'Lapsed Pulse', exact: true })).toBeVisible()
  await expect(backdrop).toHaveAttribute('data-mode', 'off')
  await expect(backdrop.locator('img, svg')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('backdrop-locked-overlay.png'), animations: 'disabled' })

  // The Settings window shows Supporter up front (its page button is by design) but carries no ad stage.
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  await expect(root.getByRole('dialog', { name: 'StreamPulse settings' })).toBeVisible()
  await expect(root.locator('.pulse-supporter-stage, .pulse-quick-look')).toHaveCount(0)

  // Full settings: the Your look studio, where the backdrop is tried but not saved.
  const settings = await extension.context.newPage()
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  await expect(settings).toHaveURL(/#supporter$/)
  // A (1 Dec): an ended Supporter's banner tells their own state, so nothing on the page talks of a sale,
  // and nothing calls a look a Supporter perk or says it moved from free.
  await expect(settings.locator('[data-supporter-perk="backdrop"]')).toHaveCount(0)
  const studio = settings.locator('.pulse-supporter-studio')
  await expect(settings.locator('[data-supporter-card="offer"]')).toContainText('Supporter ended')
  expect(await settings.locator('.pulse-supporter-settings').innerText()).not.toContain('on sale')
  await expect(studio).not.toContainText(/Supporter perk|moved from free/)
  // A non-member's studio is open on the page: the looks are tried, never saved.
  await studio.getByRole('button', { name: /^Fine-tune/ }).click()
  await expect(studio.getByRole('checkbox', { name: 'Header light', exact: true })).toHaveCount(0)
  await studio.locator('label:has(input[name="supporter-title-colour"][value="halo"])').click()
  await expect(studio).toHaveAttribute('data-preview-finish', 'halo')
  // Trying it saves nothing: the stored choice is exactly as it was.
  expect(await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseBanner'))).toEqual({ pulseBanner: saved })
  // The title stays free under Pulse, and saving it leaves the Supporter choice as it was.
  await settings.goto(settings.url().replace(/#supporter$/, '#pulse-background'))
  // #pulse-background brings the Panel title field into view.
  await expect(settings.getByLabel('Panel title')).toBeInViewport()
  await settings.getByLabel('Panel title').fill('Renamed Pulse')
  // The title saves on Enter (or when the field loses focus); there is no Save button.
  await settings.getByLabel('Panel title').press('Enter')
  await expect(settings.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  expect(await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseBanner'))).toEqual({ pulseBanner: { ...saved, title: 'Renamed Pulse' } })
  await settings.screenshot({ path: info.outputPath('backdrop-locked-settings.png'), fullPage: true, animations: 'disabled' })
  await settings.close()

  // A payment retry window still counts: grace brings the saved backdrop back.
  // Twitch tabs share the worker's read, and one without perks is re-checked at
  // the server's cacheUntil; a settings read is always fresh and refreshes it.
  status = 'grace'
  const fresh = await extension.context.newPage()
  await fresh.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  expect(await fresh.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_ENTITLEMENT' }))).toMatchObject({ entitlement: { state: 'ready', status: 'grace' } })
  await fresh.close()
  await page.reload()
  await waitForPulseRoot(page)
  await expect(root.getByRole('heading', { name: 'Renamed Pulse', exact: true })).toBeVisible()
  await expect(backdrop).toHaveAttribute('data-mode', 'afterglow')
  await expect(backdrop).toHaveAttribute('data-running', 'true')
  await expect(backdrop.locator('canvas')).toHaveCount(1)
  await expect(backdrop.locator('img, svg')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('backdrop-grace-overlay.png'), animations: 'disabled' })
})


for (const state of ['checking', 'failed'] as const) {
  test(`the backdrop keeps the offer line absent while Supporter is ${state}`, async ({ extension, prepare }) => {
    await prepare()
    await linkDevice(extension.serviceWorker)
    let reads = 0
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    await extension.context.route('https://api.streampulse.stream/v1/billing/supporter', async route => {
      reads++
      if (state === 'checking') await gate
      await route.fulfill({ status: 503, json: { error: 'temporarily_unavailable' } })
    })
    const settings = extension.page
    try {
      await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#pulse-background`)
      await expect.poll(() => reads).toBeGreaterThan(0)
      // The free title stays editable whatever the membership read says.
      await expect(settings.locator('[data-panel-title-row]').getByLabel('Panel title')).toBeEnabled()
      // The backdrop lives in Your look, which pauses until the membership is known.
      await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
      if (state === 'failed' && EARLY_ACCESS) {
        // Aron, 9 Dec: a failed read paused every look. Early access now lends them through it, and there's
        // no header light to style ("just remove it, it looks bad").
        const studio = settings.locator('.pulse-supporter-studio')
        await expect(settings.locator('.pulse-supporter-stage-status').first()).toHaveText(EARLY_ACCESS_LINE)
        await expect(studio.locator('input[name="supporter-wallpaper"]').first()).toBeEnabled()
        await expect(studio.locator('fieldset:disabled')).toHaveCount(0)
        await expect(studio.getByRole('group', { name: 'Header style', exact: true })).toHaveCount(0)
        await expect(settings.getByText(/not on sale/i)).toHaveCount(0)
        return
      }
      const pending = settings.locator('[data-supporter-perks="pending"]')
      await expect(pending).toBeVisible()
      await pending.getByRole('button', { name: /^Fine-tune/ }).click()
      await expect(pending.locator('input[name="supporter-wallpaper"]').first()).toBeDisabled()
      for (const part of ['Motion', 'Title colour']) await expect(pending.locator('fieldset', { has: settings.locator('legend', { hasText: part }) })).toHaveJSProperty('disabled', true)
      await expect(pending.locator('[data-supporter-use]')).toBeDisabled()
      await expect(settings.getByRole('checkbox', { name: 'Header light', exact: true })).toHaveCount(0)
      if (state === 'failed') {
        const response = await settings.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_ENTITLEMENT' }))
        expect(response).toMatchObject({ type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'unavailable' } })
        await expect(settings.locator('.pulse-supporter-studio').getByText('Supporter status unavailable', { exact: true })).toBeVisible()
      }
      const studio = settings.locator('.pulse-supporter-studio')
      await expect(studio.locator('[data-supporter-perk="backdrop"]')).toHaveCount(0)
      await expect(studio.getByText(/on sale/i)).toHaveCount(0)
      await expect(studio.getByRole('link', { name: 'See Supporter →', exact: true })).toHaveCount(0)
    } finally { release() }
  })
}

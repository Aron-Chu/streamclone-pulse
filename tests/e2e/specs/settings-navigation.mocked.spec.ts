import { test, expect } from '../helpers/testFixtures.ts'

for (const scenario of ['live-ready', 'api-500'] as const) {
  test(`popup navigation stays available with ${scenario}`, async ({ extension, prepare }, info) => {
    await prepare({ scenario })
    await extension.context.route('https://streampulse.stream/**', route => route.fulfill({
      contentType: 'text/html',
      body: '<title>Mock portal destination</title>',
    }))
    const popup = extension.page
    await popup.setViewportSize({ width: 380, height: 600 })
    const popupUrl = `chrome-extension://${extension.extensionId}/popup/index.html`
    await popup.goto(popupUrl)
    // D2: the Hub tile is a real new-tab link to the website.
    const hub = popup.getByRole('link', { name: /Open the Hub/ })
    await expect(hub).toBeInViewport()
    const openedHub = extension.context.waitForEvent('page')
    await hub.click()
    const analytics = await openedHub
    await expect(analytics).toHaveURL('https://streampulse.stream/analytics')
    expect(await analytics.evaluate(() => window.opener === null)).toBe(true)
    await analytics.close()

    // D1: no Discord row in the popup; it sits on the panel bar and in All settings.
    await popup.bringToFront()
    await expect(popup.getByRole('link', { name: /Discord/ })).toHaveCount(0)
    await expect(popup.getByRole('button', { name: /Discord/ })).toHaveCount(0)

    for (const [name, section] of [['Open settings', 'pulse'], ['My Moments', 'moments']]) {
      await popup.bringToFront()
      const openedSettings = extension.context.waitForEvent('page')
      await popup.getByRole('button', { name, exact: true }).click()
      const settings = await openedSettings
      await expect(settings).toHaveURL(`chrome-extension://${extension.extensionId}/options/index.html#${section}`)
      await expect(settings.locator('.pulse-host')).toHaveAttribute('data-host-active-section', section)
      await expect(settings.locator('#settings-content')).toBeVisible()
      await expect(settings.locator('main')).toHaveCount(1)
      await settings.close()
    }
    await popup.bringToFront()
    await popup.screenshot({ path: info.outputPath(`popup-${scenario}.png`), animations: 'disabled' })
  })
}

test('section navigation remains consistent at every width, with no Supporter ad while sales are closed', async ({ extension, prepare }, info) => {
  await prepare()
  await extension.context.route('https://streampulse.stream/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<title>Mock portal destination</title>',
  }))
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#pulse`)
  // The Supporter row shows only while sales are open to a Twitch account; this build has no Twitch sign-in.
  const banner = page.locator('[data-settings-host-banner="supporter"], .pulse-settings-supporter-row')
  // The page is the Settings window: its sections are tabs, the page's own (Account & Supporter, My Moments) among them.
  const tabs = page.getByRole('tablist', { name: 'Settings sections' })
  // No Help & Feedback section (removed 2026-10-11); the history checks below end on Privacy, then Updates.
  const sections = [
    ['My Moments', 'moments'],
    ['Panel', 'pulse'],
    ['Chart', 'chart'],
    ['While you watch', 'watch'],
    ['Chat', 'chat'],
    ['Account & Supporter', 'supporter'],
    ['Privacy & data', 'privacy'],
    ['Updates & help', 'updates'],
  ]

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.locator('#settings-content')).toBeVisible()
    await expect(banner).toHaveCount(0)
    const supporterTab = tabs.getByRole('tab', { name: 'Account & Supporter', exact: true })
    await supporterTab.focus()
    await supporterTab.press('Enter')
    await expect(page).toHaveURL(/#supporter$/)
    await expect(page.getByRole('heading', { name: 'Account & Supporter', exact: true })).toBeVisible()
    await expect(banner).toHaveCount(0)
    for (const [name, section] of sections) {
      const tab = tabs.getByRole('tab', { name, exact: true })
      await tab.click()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      await expect(page).toHaveURL(new RegExp(`#${section}$`))
      await expect(page.locator('.pulse-host')).toHaveAttribute('data-host-active-section', section)
      await expect(page.locator('#settings-content')).toBeVisible()
      await expect(page.locator('main')).toHaveCount(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      // No tab name is cut off at this width.
      for (const each of await tabs.getByRole('tab').all()) {
        expect(await each.evaluate(element => element.scrollWidth <= element.clientWidth), `${width}px`).toBe(true)
      }
      await expect(banner).toHaveCount(0)
    }
    await page.screenshot({ path: info.outputPath(`settings-navigation-${width}.png`), fullPage: true, animations: 'disabled' })
  }
  await page.goBack()
  await expect(page).toHaveURL(/#privacy$/)
  await expect(page.locator('.pulse-host')).toHaveAttribute('data-host-active-section', 'privacy')
  await page.goForward()
  await expect(page.locator('.pulse-host')).toHaveAttribute('data-host-active-section', 'updates')

  // Updates has no Help link any more, and an old #help link lands on Updates & Changelog.
  await expect(page.getByRole('link', { name: 'Get help or send feedback →', exact: true })).toHaveCount(0)
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#help`)
  await expect(page).toHaveURL(/#updates$/)
  await expect(page.locator('.pulse-host')).toHaveAttribute('data-host-active-section', 'updates')
  await expect(page.locator('[data-settings-section="help"]')).toHaveCount(0)

  // Keep navigation in the fixture, including the one external destination.
  await extension.context.route('https://github.com/Aron-Chu/streamclone-pulse', route => route.fulfill({
    contentType: 'text/html',
    body: '<title>Mock repository</title>',
  }))
  await tabs.getByRole('tab', { name: 'Updates & help', exact: true }).click()
  await page.locator('[data-sw-row="github"]').locator('..').screenshot({ path: info.outputPath('community-links.png'), animations: 'disabled' })
  for (const [name, url] of [
    ['Help (opens in a new tab)', 'https://streampulse.stream/help'],
    ['Discord (opens in a new tab)', 'https://streampulse.stream/discord'],
    ['GitHub (opens in a new tab)', 'https://github.com/Aron-Chu/streamclone-pulse'],
    ['Service status (opens in a new tab)', 'https://streampulse.stream/status'],
  ]) {
    const opened = extension.context.waitForEvent('page')
    await page.locator('.pulse-host').getByRole('link', { name, exact: true }).click()
    const destination = await opened
    await expect(destination).toHaveURL(url)
    if (name.startsWith('GitHub')) expect(await destination.evaluate(() => document.referrer)).toBe('')
    expect(await destination.evaluate(() => window.opener === null)).toBe(true)
    await destination.close()
  }

  const footer = page.locator('.pulse-host-footer')
  for (const [name, path] of [['Support', '/support'], ['Privacy', '/privacy'], ['Terms', '/terms']]) {
    const link = footer.getByRole('link', { name, exact: true })
    await expect(link).toHaveAttribute('href', `https://streampulse.stream${path}`)
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  }
})

test('chat effects tutorial: a colour and a motion update Type this and the sample line', async ({ extension, prepare }) => {
  await prepare()
  const page = extension.page
  // The lesson sits in Chat, under Chat effects, as it does in the window over Twitch.
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#chat`)
  const demo = page.locator('[data-chat-effects-demo]')
  // The lesson is folded under one line until Show me how.
  await expect(demo).toBeHidden()
  await page.locator('[data-chat-effects-tutorial-slot] > summary').click()
  await expect(demo).toBeVisible()
  const field = demo.getByLabel('Type this', { exact: true })
  await expect(field).toHaveValue('gold:wave: GG')
  await demo.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'cyan', exact: true }).click()
  await demo.getByRole('group', { name: 'Motion' }).getByRole('button', { name: 'bounce', exact: true }).click()
  await expect(field).toHaveValue('cyan:bounce: GG')
  // The sample is drawn by the chat's own effect code: cyan, bouncing once.
  const line = demo.locator('[data-chat-effects-sample] .pulse-fx-line')
  await expect(line).toHaveAttribute('data-sp-fx-c', 'cyan')
  await expect(line).toHaveAttribute('data-sp-fx-m', 'bounce')
  await expect(line).toHaveAttribute('data-sp-fx-p', 'a')
  await expect(line.locator('.sp-fx')).toHaveText('GG')
  expect(await line.locator('.sp-fx').evaluate(element => getComputedStyle(element).color)).toBe('rgb(34, 211, 238)')
  const moves = await page.evaluate(() => document.getAnimations()
    .filter(animation => ((animation as CSSAnimation).animationName ?? '').startsWith('sp-fx-'))
    .map(animation => ({ name: (animation as CSSAnimation).animationName, iterations: animation.effect?.getTiming().iterations })))
  expect(moves.map(move => move.name)).toContain('sp-fx-bounce-a')
  expect(moves.every(move => move.iterations === 1)).toBe(true)
  await expect(demo.locator('.pulse-fx-plain-line')).toHaveText('sample_viewer: cyan:bounce: GG')
})

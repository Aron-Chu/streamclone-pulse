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
  // The page is the Settings window: its sections are tabs, the page's own (Supporter, My Moments) among them.
  const tabs = page.getByRole('tablist', { name: 'Settings sections' })
  // No Help & Feedback section (removed 2026-10-11); the history checks below end on Privacy, then Updates.
  const sections = [
    ['My Moments', 'moments'],
    ['Panel', 'pulse'],
    ['Chart', 'chart'],
    ['While you watch', 'watch'],
    ['Chat', 'chat'],
    ['Supporter', 'supporter'],
    ['Privacy & data', 'privacy'],
    ['Updates & help', 'updates'],
  ]

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.locator('#settings-content')).toBeVisible()
    await expect(banner).toHaveCount(0)
    const supporterTab = tabs.getByRole('tab', { name: 'Supporter', exact: true })
    await supporterTab.focus()
    await supporterTab.press('Enter')
    await expect(page).toHaveURL(/#supporter$/)
    await expect(page.getByRole('heading', { name: 'Make Pulse yours', exact: true })).toBeVisible()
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

test('Chat: every colour, motion and frame is drawn with the real effect, and a pick changes your line and the words to type', async ({ extension, prepare }, info) => {
  test.setTimeout(90_000)
  await prepare()
  const page = extension.page
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#chat`)
  const chat = page.locator('[data-chat-page]')
  const field = chat.getByLabel('Prefix', { exact: true })
  const mine = chat.locator('.pulse-cp-line').last()
  await expect(field).toHaveValue('gold:wave:sign: ')
  const panel = page.locator('#pulse-cp-pick')
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled' })

  // Frame is open first: twenty frames, each a real one, and None.
  await expect(page.getByRole('tab', { name: /^Frame/ })).toHaveAttribute('aria-selected', 'true')
  await expect(panel.locator('.pulse-cp-tile')).toHaveCount(20)
  await expect(panel.locator('.pulse-cp-tile [data-sp-fx-a]')).toHaveCount(20)
  await shot('chat-frame-1440')
  // The card with the lines has the column beside the options to itself, level with the first of them.
  const [lines, options, first] = await page.evaluate(() => ['.pulse-cp-stick', '.pulse-cp-make', '[data-sw-row="chatEffects"]'].map(s => { const box = document.querySelector(s)!.getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top } }))
  expect(lines!.left - options!.right).toBeCloseTo(16, 0)
  expect(Math.abs(lines!.top - first!.top)).toBeLessThan(24)

  await page.getByRole('tab', { name: /^Colour/ }).click()
  await expect(panel.locator('.pulse-cp-tile')).toHaveCount(8)
  await panel.locator('.pulse-cp-tile[data-v="cyan"]').click()
  await shot('chat-colour-1440')
  await page.getByRole('tab', { name: /^Motion/ }).click()
  await expect(panel.locator('.pulse-cp-tile')).toHaveCount(9)
  await panel.locator('.pulse-cp-tile[data-v="bounce"]').click()
  await expect(field).toHaveValue('cyan:bounce:sign: ')
  // Your line is drawn by chat's own effect code: cyan, bouncing once.
  await expect(mine).toHaveAttribute('data-sp-fx-c', 'cyan')
  await expect(mine).toHaveAttribute('data-sp-fx-m', 'bounce')
  await expect(mine.locator('.sp-fx')).toHaveText('GG')
  expect(await mine.locator('.sp-fx').evaluate(element => getComputedStyle(element).color)).toBe('rgb(34, 211, 238)')
  const moves = await page.evaluate(() => document.getAnimations()
    .filter(animation => ((animation as CSSAnimation).animationName ?? '').startsWith('sp-fx-'))
    .map(animation => ({ name: (animation as CSSAnimation).animationName, iterations: animation.effect?.getTiming().iterations })))
  expect(moves.map(move => move.name).some(name => /^sp-fx-bounce-[ab]$/.test(name))).toBe(true)
  // The line picked before this one may still be waving, which it does twice. Nothing loops.
  expect(moves.filter(move => !(Number(move.iterations) <= 2))).toEqual([])
  expect(moves.filter(move => move.name.includes('bounce') && move.iterations !== 1)).toEqual([])
  await shot('chat-motion-1440')

  // None empties one part; the arrow keys choose within the group.
  await panel.getByRole('radio', { name: 'None', exact: true }).click()
  await expect(field).toHaveValue('cyan:sign: ')
  await page.keyboard.press('ArrowRight')
  await expect(field).toHaveValue(/^cyan:[a-z]+:sign: $/)

  // Beside the options the sample chat stays in view down the page and covers none of them. At phone width it
  // sits above them and scrolls away, and nothing spills sideways.
  await page.getByRole('tab', { name: /^Frame/ }).click()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await panel.locator('.pulse-cp-tile').last().scrollIntoViewIfNeeded()
    if (width === 1440) await expect(chat.locator('.pulse-cp-chat')).toBeInViewport({ ratio: 1 })
    else await expect(chat.locator('.pulse-cp-chat')).not.toBeInViewport()
    expect(await page.evaluate(() => {
      const last = [...document.querySelectorAll('#pulse-cp-pick .pulse-cp-tile')].at(-1)!
      const box = last.getBoundingClientRect()
      return { spill: document.documentElement.scrollWidth - document.documentElement.clientWidth, clear: last.contains(document.elementFromPoint(box.left + box.width / 2, box.top + 6)) }
    })).toEqual({ spill: 0, clear: true })
    await shot(`chat-scrolled-${width}`)
  }
  await page.locator('[data-chat-page]').evaluate(el => { for (let up = el.parentElement; up; up = up.parentElement) up.scrollTop = 0; scrollTo(0, 0) })
  await shot('chat-frame-390')

  // Off shows what people without StreamPulse see: the words as typed.
  await page.locator('[data-sw-row="chatEffects"]').getByRole('checkbox').click()
  await expect(mine).toContainText('cyan:')
  await expect(mine.locator('.sp-fx')).toHaveCount(0)
})

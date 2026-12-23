import { test, expect } from './helpers/portalMockedTest'

// The homepage reads the public hub; answer it here so no test reaches the live API.
test.beforeEach(async ({ page }) => {
  await page.route('**/v1/**', route => route.fulfill({ status: 503, body: '{}' }))
})

for (const width of [390, 1440]) {
  test(`restored homepage at ${width}px retains visible demos and static access`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    // The still background (chat ridge, and the chat columns on wide screens) mounts after load;
    // the emote rain is never mounted under reduced motion.
    await expect(page.locator('.sl-herobg')).toHaveCount(1)
    // landing.css hides the chat backdrop at 960px and below, so it is not mounted there.
    await expect(page.locator('.sl-chatbg')).toHaveCount(width >= 961 ? 1 : 0)
    await expect(page.locator('.sl-fx')).toHaveCount(0)
    await expect(page.locator('.sl-optional-demo')).toHaveCount(0)
    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#landing-main')).toBeFocused()
    await page.locator('#demo').scrollIntoViewIfNeeded()
    // The demo beside Twitch chat holds one still step, with the stream's picture, under reduced motion.
    await expect(page.locator('.es-demo .es')).toBeVisible()
    await expect(page.locator('.es-demo .es')).toHaveAttribute('data-beat', '3')
    await expect(page.locator('.es-poster').first()).toBeVisible()
    // The trim preview waits for a deliberate play request.
    const tools = page.getByRole('region', {name: 'Also in the works'})
    await expect(tools.getByRole('button', {name: 'Play selection'})).toBeVisible()
    await expect(page.locator('.lsg')).toHaveCount(0)
    await expect(page.locator('.sl-fx')).toHaveCount(0)
    // The bar stays at the top from 720 px; on phones it scrolls away with the page (site-header.css).
    const headerTop = await page.locator('.site-header').evaluate(element => element.getBoundingClientRect().top)
    if (width >= 720) expect(Math.abs(headerTop)).toBeLessThanOrEqual(1)
    else expect(headerTop).toBeLessThan(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: testInfo.outputPath(`home-${width}.png`) })
    if (width === 390) {
      await page.getByRole('button', { name: 'Menu', exact: true }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused()
    }
  })
}

test('the animated homepage shows the rain, the chat backdrop and the demo beside Twitch chat', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await expect(page.locator('.sl-fx')).toBeVisible()
  await expect(page.locator('.sl-chatbg')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('home-animated.png') })
  await page.locator('#demo').scrollIntoViewIfNeeded()
  const stage = page.locator('.es-demo .es')
  await expect(stage).toBeVisible()
  // It starts on its own once most of it shows: from the chat flood to Pulse marking the spike.
  await expect(stage).toHaveAttribute('data-beat', '1', { timeout: 10_000 })
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('the prerendered homepage stays readable with JavaScript disabled', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#demo')).toContainText('JavaScript is available')
    // The whole background mounts after load; none of it is in the prerendered HTML.
    await expect(page.locator('.sl-herobg, .sl-chatbg, .sl-fx')).toHaveCount(0)
    await expect(page.locator('#roadmap, #analysis, .lsg')).toHaveCount(0)
    // the Fastest chats band is gone (debloat board 11-24): the demo follows the hero
    await expect(page.locator('.sl-cn')).toHaveCount(0)
  })
})

// P1 (11-02): a phone leads with Open the Hub, filled, with no install button and a line saying the extension is for
// desktop; a desktop keeps the install button first. Both offer direct store links.
test('the homepage hero leads with Open the Hub on a phone and keeps the install button on a desktop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const actions = page.locator('.sl-hero__actions')
  const hub = actions.getByRole('link', { name: 'Open the Hub' })
  const install = actions.locator('[data-cta="chrome-install-hero"]')
  const desk = page.locator('p.sl-hero__desk')
  await expect(hub).toBeVisible()
  await expect(install).toBeHidden()
  await expect(desk).toBeVisible()
  await expect(desk).toHaveText('Desktop extension for Chrome, Edge and Firefox')
  const filled = (el: Element) => getComputedStyle(el).backgroundColor
  expect(await hub.evaluate(filled)).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/)
  expect((await hub.boundingBox())!.height).toBeGreaterThanOrEqual(40)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(install).toBeVisible()
  await expect(desk).toBeVisible()
  for (const name of ['Chrome', 'Edge', 'Firefox']) {
    await expect(desk.getByRole('link', { name: 'Add StreamPulse to ' + name })).toBeVisible()
  }
  await expect(hub).toBeVisible()
})

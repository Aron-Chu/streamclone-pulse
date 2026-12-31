import { test, expect } from './helpers/portalMockedTest'
import { switchOn } from './helpers/momentWatchMock'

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
    // The demo video shows its picture and waits for Play under reduced motion.
    await expect(page.locator('.sl-film__video')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Play video' })).toBeVisible()
    // The trim preview waits for a deliberate play request.
    const tools = page.getByRole('region', {name: 'Also in the works'})
    await expect(tools.getByRole('button', {name: 'Play selection'})).toBeVisible()
    await expect(page.locator('.lsg')).toHaveCount(0)
    await expect(page.locator('.sl-fx')).toHaveCount(0)
    // The bar stays at the top at every width; without the session layout it scrolls away on phones (site-header.css).
    const headerTop = await page.locator('.site-header').evaluate(element => element.getBoundingClientRect().top)
    if (width >= 720 || switchOn('VITE_PUBLIC_SESSION_LAYOUT')) expect(Math.abs(headerTop)).toBeLessThanOrEqual(1)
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
  await page.locator('#demo .sl-container > div:nth-child(2)').scrollIntoViewIfNeeded()
  // It starts on its own once enough of it shows.
  await expect(page.getByRole('button', { name: 'Pause video' })).toBeVisible({ timeout: 10_000 })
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

// A slow connection shows the prerendered page before its scripts arrive. What a viewer types then must still be there,
// with the cursor in the same field, once the page takes over.
for (const early of [
  { page: 'the homepage search', path: '/', field: 'main input', text: 'harb' },
  { page: 'the VOD link builder', path: '/guides/twitch-vod-timestamps', field: 'main input', text: 'https://www.twitch.tv/videos/2806037629' },
]) {
  test(`text typed into ${early.page} before its scripts arrive stays, with focus`, async ({ page }) => {
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route(url => url.pathname.endsWith('.js'), async route => { await held; await route.fallback() })
    await page.goto(early.path, { waitUntil: 'commit' })
    const field = page.locator(early.field).first()
    await field.click()
    await page.keyboard.type(early.text)
    await expect(field).toHaveValue(early.text)
    release()
    // The app has taken the page over, in place, while the text was in it.
    await expect(page.locator('#root')).not.toHaveAttribute('data-prerendered', { timeout: 15_000 })
    await page.waitForLoadState('networkidle')
    await expect(field).toHaveValue(early.text)
    await expect(field).toBeFocused()
  })
}

// The same start, by keyboard: whoever has pressed Tab is still on that link afterwards, and Tab goes on from there.
for (const early of [
  { path: '/', tabs: 1 },
  { path: '/privacy', tabs: 1 },
  { path: '/privacy', tabs: 4 },
  { path: '/guides/twitch-vod-timestamps', tabs: 3 },
  { path: '/analytics/caseoh_', tabs: 3 },
]) {
  test(`${early.tabs} Tab on ${early.path} before its scripts arrive keeps the reader's place`, async ({ page }) => {
    // The recap's moment pictures are frames from the replay. They load late, sometimes before this test ends.
    await page.route(/^https:\/\/[a-z0-9]+\.cloudfront\.net\/.*\/storyboards\//, route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }))
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route(url => url.pathname.endsWith('.js'), async route => { await held; await route.fallback() })
    await page.goto(early.path, { waitUntil: 'commit' })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    for (let press = 0; press < early.tabs; press += 1) await page.keyboard.press('Tab')
    const here = () => page.evaluate(() => {
      const link = document.activeElement as HTMLElement
      return [link.tagName, link.getAttribute('href'), link.textContent?.trim(), link.matches(':focus-visible')].join('|')
    })
    const before = await here()
    expect(before).toMatch(/^A\|.*\|true$/)
    release()
    await expect(page.locator('#root')).not.toHaveAttribute('data-prerendered')
    await expect.poll(here).toBe(before)
    await page.keyboard.press('Tab')
    await expect.poll(() => page.evaluate(() => document.activeElement !== document.body)).toBe(true)
    expect(await here()).not.toBe(before)
  })
}

// If startup replaces the served page before its first frame is out, the browser forgets the heading was drawn and
// counts it at a later paint, although the reader has been looking at it all along. So the app keeps the page's own
// heading, or waits for that frame.
for (const path of ['/', '/analytics/caseoh_', '/guides/twitch-vod-timestamps']) {
  test(`the served page at ${path} stays, or is on screen before the app replaces it`, async ({ page }) => {
    await page.route(/^https:\/\/[a-z0-9]+\.cloudfront\.net\/.*\/storyboards\//, route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }))
    await page.addInitScript(() => {
      new MutationObserver((changes, watch) => {
        const root = changes[0]!.target as HTMLElement
        if (root.id !== 'root' || root.hasAttribute('data-prerendered')) return
        watch.disconnect()
        document.documentElement.dataset.shownFirst = String(performance.getEntriesByName('first-contentful-paint').length)
        root.querySelector('h1')!.dataset.served = ''
      }).observe(document, { subtree: true, attributeFilter: ['data-prerendered'] })
    })
    await page.goto(path)
    await expect(page.locator('html')).toHaveAttribute('data-shown-first')
    await page.waitForLoadState('networkidle')
    const kept = await page.locator('h1[data-served]').count()
    expect(kept || Number(await page.locator('html').getAttribute('data-shown-first'))).toBe(1)
  })
}

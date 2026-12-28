import { expect, test } from './helpers/portalMockedTest'
import { writeFile } from 'node:fs/promises'
import { installHubUxMock } from './helpers/hubUxMock'
import { openV5Hub } from './helpers/openV5Hub'
import { buildMinutes, installPortalAcceptanceHarness, loadXqcGames, openAnalyticsSession } from './helpers/portalAcceptanceHarness'
import { switchOn } from './helpers/momentWatchMock'

const wireOn = switchOn('VITE_PUBLIC_HUB_WIRE')
// Session layout v2 (session review ★3): four totals in place of six.
const TILES = switchOn('VITE_PUBLIC_SESSION_LAYOUT') ? 4 : 6

test.use({ hasTouch: true })

for (const width of [320, 390]) {
  test(`the ${width}px phone menu receives taps and follows the visual tab order`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 })
    await installHubUxMock(page)
    await page.goto('/analytics')
    await page.evaluate(() => document.fonts.ready)
    const bar = page.locator('.site-header')
    const search = bar.getByRole('button', { name: 'Search streamers or games' })
    await expect(bar.getByRole('button', { name: 'Menu', exact: true })).toBeVisible()
    const discord = bar.locator('.site-header__discord')
    const hasDiscord = await discord.count() > 0
    if (process.env.PORTAL_EXPECT_DISCORD !== undefined) expect(hasDiscord).toBe(process.env.PORTAL_EXPECT_DISCORD === '1')
    testInfo.annotations.push({ type: 'real-build-Discord', description: hasDiscord ? 'configured' : 'unconfigured' })
    const trigger = bar.getByRole('button', { name: 'Menu', exact: true })
    await expect(search).toBeVisible()
    const controls = [search, ...(hasDiscord ? [discord] : []), trigger]
    const boxes = await Promise.all(controls.map(control => control.boundingBox()))
    for (const box of boxes) {
      if (!box) throw new Error('missing analytics control')
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(Math.abs(box.y - boxes[0]!.y)).toBeLessThanOrEqual(1)
    }
    expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(56)
    await bar.locator('.site-header__brand').focus()
    for (const control of controls) { await page.keyboard.press('Tab'); await expect(control).toBeFocused() }
    await trigger.tap()
    // Menu opens a drawer from the right (site-header.css). It slides in over 200 ms: hit-test its links once
    // it has settled.
    const menu = page.getByRole('dialog', { name: 'StreamPulse' })
    await expect(menu).toBeVisible()
    await page.locator('.site-menu').evaluate(node => Promise.allSettled(node.getAnimations({ subtree: true }).map(animation => animation.finished)))
    const hits = await menu.locator('a:visible').evaluateAll(links => links.map(link => {
      const b = link.getBoundingClientRect()
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
      return { name: link.textContent, inViewport: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, receivesTap: !!hit && link.contains(hit) }
    }))
    expect(hits.length).toBeGreaterThanOrEqual(7)
    for (const hit of hits) expect(hit, hit.name ?? 'menu link').toMatchObject({ inViewport: true, receivesTap: true })
    await writeFile(testInfo.outputPath('menu-hit-targets.json'), JSON.stringify({ width, realDiscordConfigured: hasDiscord, controls: boxes, links: hits }, null, 2))
    await page.screenshot({ path: testInfo.outputPath(`menu-${width}-discord-${hasDiscord}.png`) })
    await menu.getByRole('link', { name: 'Hub', exact: true }).tap()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await trigger.tap()
    await menu.getByRole('link', { name: 'Help', exact: true }).focus()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  })

  test(`the phone search stays in reach as the page scrolls at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 })
    await installHubUxMock(page)
    await page.goto('/analytics')
    const bar = page.locator('.site-header')
    const search = bar.getByRole('button', { name: 'Search streamers or games' })
    await expect(search).toBeVisible()
    await page.mouse.move(2, 700)
    await page.mouse.wheel(0, 650)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300)
    await expect(search).toHaveAttribute('data-docked', '')
    const barBox = (await bar.boundingBox())!
    // The bar stays at the top. Without the session layout it scrolls away and leaves the search button pinned.
    const barStays = switchOn('VITE_PUBLIC_SESSION_LAYOUT')
    if (barStays) expect(Math.abs(barBox.y)).toBeLessThanOrEqual(1)
    else expect(barBox.y + barBox.height).toBeLessThan(0)
    // The pinned button drops in over 320 ms (site-header-dock-drop). Mid-drop it carries a fractional translate, and
    // Playwright's boundingBox() maps the box through that transform in 32-bit floats, so the 44 px button reads
    // 43.999998 at 320 px. The CSS height is exactly 44: measure the tap target once it has settled.
    await search.evaluate(button => Promise.allSettled(button.getAnimations().map(animation => animation.finished)))
    const box = await search.boundingBox()
    if (!box) throw new Error('no reachable search action')
    expect(box.y).toBeGreaterThanOrEqual(0)
    // In the bar, never loose over the page.
    expect(box.y + box.height).toBeLessThanOrEqual(barStays ? barBox.y + barBox.height : 844)
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    const overlaps = await search.evaluate(button => {
      const target = button.getBoundingClientRect()
      return [...document.querySelectorAll<HTMLElement>('button, a, input')].filter(node => {
        if (node === button || button.contains(node)) return false
        const bounds = node.getBoundingClientRect()
        if (!bounds.width || !bounds.height || bounds.bottom <= 0 || bounds.right <= 0 || bounds.top >= innerHeight || bounds.left >= innerWidth) return false
        let parent: Element | null = node
        while (parent && getComputedStyle(parent).position !== 'fixed') parent = parent.parentElement
        return Boolean(parent) && bounds.left < target.right && bounds.right > target.left && bounds.top < target.bottom && bounds.bottom > target.top
      }).map(node => node.getAttribute('aria-label') || node.textContent)
    })
    expect(overlaps, 'the search action must not cover another fixed control').toEqual([])
    expect(await search.evaluate(button => { const b = button.getBoundingClientRect(); return button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) })).toBe(true)
    await writeFile(testInfo.outputPath('reachable-search-target.json'), JSON.stringify({ width, bar: await bar.boundingBox(), search: box, realTapTarget: true }, null, 2))
    await page.screenshot({ path: testInfo.outputPath(`bar-search-${width}.png`) })
    await search.tap()
    const heroInput = page.locator('.hv5-mast .hv5-field input')
    await expect(heroInput).toBeFocused()
    await expect(heroInput).toBeInViewport()
    await heroInput.fill('xqc')
    await expect(heroInput).toHaveValue('xqc')
    await page.screenshot({ path: testInfo.outputPath(`reachable-search-${width}.png`) })
  })
}

test('at 1440px Busiest now takes the whole row, with no Top today beside it (2B, 11-22)', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openV5Hub(page)
  const busy = page.locator('.hv5-busiest')
  // With the live wire on (call 49) the graph shares its row with the folded wire's tab (12 px gap, 44 px tab):
  // the stage, graph and tab together, is what spans the row.
  const chart = page.locator(wireOn ? '[data-hub-wire-stage]' : '.hv5-activity')
  await expect(busy).toBeVisible()
  await expect(page.locator('.hv5-f3-peek')).toHaveCount(0)
  const row = (await busy.boundingBox())!, below = (await chart.boundingBox())!
  expect(Math.abs(row.x - below.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(row.width - below.width)).toBeLessThanOrEqual(1)
  // whole tiles only: the pager says what shows
  await expect(busy.locator('.hv5-bzc-pos')).toHaveText(/^1–6 of \d+$/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('busiest-across.png') })
})

test('the narrow multi-game header shows the whole fixture title and every KPI', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const harness = await installPortalAcceptanceHarness(page)
  const games = loadXqcGames()
  const lastStart = Number(games[games.length - 1].offsetSeconds)
  const minutes = buildMinutes({ count: 2, withEmotes: false })
  minutes.minutes = [0, 60, 15437, 21617, 32237, lastStart, lastStart + 60].map((offsetSeconds, i) => ({
    offsetSeconds, viewerAvg: 10_000 + i, viewerMax: 10_100 + i, viewerLatest: 10_050 + i,
    viewerSamples: 2, chatCount: 30 + i, totalEmoteCount: 10, seventvEmoteCount: 4, topEmotes: [],
  }))
  harness.setMinutesPayload(minutes)
  harness.setGamesPayload(games)
  await openAnalyticsSession(page)
  await expect(page.getByLabel('Games played').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('[data-session-title]')).toHaveText('Deterministic portal acceptance fixture')
  const visibleText = await page.locator('[data-session-title], [data-session-stat-row] .sc-stat-card__label, [data-session-stat-row] .sc-stat-card__value').evaluateAll(nodes => nodes.map(node => {
    const bounds = node.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(node)
    const text = range.getBoundingClientRect()
    return { text: node.textContent, positive: bounds.width > 0 && bounds.height > 0,
      inViewport: bounds.left >= 0 && bounds.right <= innerWidth,
      textFits: text.left >= bounds.left - 0.5 && text.right <= bounds.right + 0.5 && text.top >= bounds.top - 0.5 && text.bottom <= bounds.bottom + 0.5 }
  }))
  expect(visibleText).toHaveLength(1 + TILES * 2) // one title, then each tile's label and value
  for (const text of visibleText) expect(text, text.text ?? 'header text').toMatchObject({ positive: true, inViewport: true, textFits: true })
  const cards = await page.locator('[data-session-stat-row] .sc-stat-card').evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect()
    return { left: box.left, right: box.right, fits: box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth }
  }))
  expect(cards).toHaveLength(TILES)
  expect(cards.every(card => card.fits)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('complete-narrow-multi-game-header.png') })
})

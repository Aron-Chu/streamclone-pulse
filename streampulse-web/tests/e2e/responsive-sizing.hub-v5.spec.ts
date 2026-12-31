import { test, expect } from '@playwright/test'
import { installHubUxMock } from './helpers/hubUxMock'

test('public and analytics route shells reflow across desktop and zoom-sized viewports', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await installHubUxMock(page)
  const measurements: unknown[] = []
  for (const width of [1440, 1024, 768, 560, 375]) {
    await page.setViewportSize({ width, height: width === 768 ? 450 : 900 })
    for (const route of ['/help', '/privacy', '/terms', '/refunds', '/guides/twitch-vod-timestamps', '/status', '/supporter', '/account/sign-in', '/analytics/moments', '/analytics/xqc']) {
      await page.goto(route)
      await expect(page.locator('h1').first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const dimensions = await page.evaluate(() => ({
        width: innerWidth, document: document.documentElement.scrollWidth,
        heading: document.querySelector('h1')?.textContent,
      }))
      measurements.push({ route, ...dimensions })
      expect(dimensions.document, `${route} at ${width}px`).toBeLessThanOrEqual(width + 1)
    }
  }
  await testInfo.attach('responsive-route-audit.json', { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' })
})

test('landing heading does not grow when crossing the mobile breakpoint', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 562, height: 700 })
  await page.goto('/')
  const heading = page.locator('.sl-stage h1')
  await expect(heading).toBeVisible()
  const before = await heading.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  await page.setViewportSize({ width: 560, height: 700 })
  const after = await heading.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  expect(after).toBeLessThanOrEqual(before)
})

test('the landing demo keeps the video shape as the window changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  // The demo mounts only once its section scrolls into view (DeferredDemo in Landing.tsx); until then its place is
  // the video's own shape.
  const placeholder = page.locator('#demo .sl-demo-placeholder')
  await expect(placeholder).toBeAttached()
  const held = await placeholder.evaluate(el => el.getBoundingClientRect().height)
  await placeholder.scrollIntoViewIfNeeded()
  const film = page.locator('.sl-film__video')
  await expect(film).toBeVisible()
  const size = () => film.evaluate(el => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height }))
  const wide = await size()
  expect(Math.abs(held - wide.height)).toBeLessThanOrEqual(2)
  expect(wide.width).toBeLessThanOrEqual(1120)
  // A short window keeps the shape: the page scrolls, the video does not squash.
  await page.setViewportSize({ width: 1440, height: 450 })
  expect(await size()).toEqual(wide)
  await page.setViewportSize({ width: 390, height: 844 })
  const phone = await size()
  expect(Math.abs(phone.height - phone.width * 9 / 16)).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
})

test('analytics uses one readable number per series and the design plot height', async ({ page }) => {
  await installHubUxMock(page)
  for (const width of [1440, 1024, 768, 375]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/analytics')
    const plot = page.locator('.figma-global-activity__hub-chart svg[data-bench-plot]')
    await expect(plot).toBeVisible()
    const chips = page.locator('.figma-global-activity__hub-chart [data-hub-readout] button[data-k]')
    await expect(chips.locator('.hn-n')).toHaveText(['Chat a minute', 'Emotes a minute', 'Watching'])
    for (const chip of await chips.all()) {
      expect(await chip.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().height >= 24)).toBe(true)
    }
    // L1 (30 Dec): a 320 px plot from 720 px up, 270 px on a phone.
    expect(Math.round((await plot.boundingBox())!.height)).toBe(width < 720 ? 270 : 320)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  }
})

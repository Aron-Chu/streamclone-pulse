import { expect, test, type Page } from '@playwright/test'
import { installHubUxMock } from './helpers/hubUxMock'
import { switchOn } from './helpers/momentWatchMock'

// The hub activity chart on the shared SpChart core (d3 design): hover only
// drives the Now/hover readout, a bar click selects that bar on the plot (the
// shared hub bucket selection, read by the bucket card when it lands), a second
// click or Esc releases it, and nothing in the card moves.
const PLOT = '.figma-global-activity__hub-chart svg[data-bench-plot]'
const READOUT = '.figma-global-activity__hub-chart [data-hub-readout]'

async function plotArea(page: Page) {
  const plot = page.locator(PLOT)
  await plot.scrollIntoViewIfNeeded()
  // The page's section-reveal entrance (a 12 px translate on an ancestor) runs after the scroll; measure at rest.
  let last = NaN
  await expect.poll(async () => {
    const y = (await plot.boundingBox())!.y
    const still = Math.abs(y - last) < 0.01
    last = y
    if (!still) await page.waitForTimeout(250)
    return still
  }).toBe(true)
  const box = (await plot.boundingBox())!
  const width = await page.locator('.figma-global-activity__hub-chart [data-hub-plot-box]').evaluate(el => el.getBoundingClientRect().width)
  return { plot, box, width, at: (fx: number, fy = .55) => ({ x: box.x + width * fx, y: box.y + box.height * fy }) }
}

for (const width of [390, 768, 1080, 1150, 1262, 1440, 1920]) {
  test(`hover stays stable and a click selects a bar without moving the chart at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await installHubUxMock(page)
    const requests: string[] = []
    page.on('request', request => { if (request.url().includes('/hub/moments?')) requests.push(request.url()) })
    await page.goto('/analytics')
    await expect(page.locator(PLOT)).toBeVisible()
    const { plot, box, at } = await plotArea(page)
    const readout = page.locator(READOUT)
    const readoutBefore = (await readout.boundingBox())!
    await page.mouse.move(at(.5).x, at(.5).y)
    await expect(readout).toHaveAttribute('data-hub-readout-mode', 'hover')
    const after = (await plot.boundingBox())!
    expect(after.width).toBeCloseTo(box.width, 0)
    expect(after.height).toBeCloseTo(box.height, 0)
    expect(requests).toHaveLength(0)
    await expect(plot).not.toHaveAttribute('data-selection', /.*/)
    // The bar card opens under the chart and may scroll it into view, so compare page positions.
    const pageTop = () => plot.evaluate(el => el.getBoundingClientRect().top + scrollY)
    const topBefore = await pageTop()
    await page.mouse.click(at(.5).x, at(.5).y)
    await expect(plot).toHaveAttribute('data-selection', '')
    const selected = (await plot.boundingBox())!
    expect(await pageTop()).toBeCloseTo(topBefore, 0)
    expect(selected.height).toBeCloseTo(box.height, 0)
    expect((await readout.boundingBox())!.height).toBeCloseTo(readoutBefore.height, 0)
    // Hovering elsewhere previews that bar in the readout and keeps the selection.
    const { at: atNow } = await plotArea(page)
    await page.mouse.move(atNow(.2).x, atNow(.2).y)
    await expect(readout).toHaveAttribute('data-hub-readout-mode', 'hover')
    await expect(plot).toHaveAttribute('data-selection', '')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await plot.focus()
    await page.keyboard.press('Escape')
    await expect(plot).not.toHaveAttribute('data-selection', /.*/)
  })
}

for (const width of [1440, 1535, 1536, 1920]) {
  // under the chart below 1536 px (B1, 11-11), beside Top moments today from 1200 px (H1, 11-19); from 1536 px the
  // sticky column on the right (L1, 11-16), under Top moments today and beside the chart (A, 11-28)
  const column = width >= 1536
  test(`Picking up now sits ${column ? 'in the right column' : 'under the chart'}, keeping the canvas width at ${width}px`, async ({ page }) => {
    test.skip(switchOn('VITE_PUBLIC_HUB_WIRE'), 'the live wire holds this list; analytics-hub-v5-wire.hub-v5.spec.ts covers its place')
    await page.setViewportSize({ width, height: 1000 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await installHubUxMock(page)
    await page.goto('/analytics')
    const { plot, at } = await plotArea(page)
    await page.mouse.click(at(.5).x, at(.5).y)
    await expect(plot).toHaveAttribute('data-selection', '')
    const canvas = (await plot.boundingBox())!
    expect(canvas.width).toBeGreaterThanOrEqual(720)
    const activity = (await page.locator('#activity').boundingBox())!
    const latest = page.locator('#latest')
    const rail = (await latest.boundingBox())!
    await expect(latest).toHaveCSS('position', column ? 'sticky' : 'static')
    if (column) {
      // beside the chart: the sticky column overlaps its rows wherever the page is scrolled
      expect(rail.x).toBeGreaterThanOrEqual(activity.x + activity.width - 1)
      expect(rail.y).toBeLessThan(activity.y + activity.height)
      expect(rail.y + rail.height).toBeGreaterThan(activity.y)
    } else {
      const top = (await page.locator('#top-moments').boundingBox())!
      expect(rail.y).toBeGreaterThanOrEqual(activity.y + activity.height - 1)
      expect(Math.abs(rail.y - top.y)).toBeLessThanOrEqual(1)
      expect(Math.abs(top.x - activity.x)).toBeLessThanOrEqual(1)
      expect(rail.x).toBeGreaterThan(top.x + top.width)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

for (const zoom of [.8, 1, 1.25, 1.5, 2]) {
  test(`chart zoom stays local and keeps the selected bar at ${zoom * 100}% scaling`, async ({ page }) => {
    await page.setViewportSize({ width: 1370, height: 986 })
    await installHubUxMock(page)
    await page.goto('/analytics')
    await page.evaluate(scale => { document.documentElement.style.zoom = String(scale) }, zoom)
    const plot = page.locator(PLOT)
    await plot.scrollIntoViewIfNeeded()
    // Select from the keyboard cursor: under a root CSS zoom the core maps pointer x
    // without the zoom (ART/core-requests/u06-1.json), so a click can miss the plot.
    await plot.focus()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect(plot).toHaveAttribute('data-selection', '')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const navigator = page.getByRole('group', { name: 'Chart navigator', exact: true })
    const controls = navigator.getByRole('group', { name: 'Chart view controls' })
    const initial = await navigator.getAttribute('data-hub-chart-navigator-window')
    // Read both edges in one frame. The section can still be sliding into view.
    const gap = await controls.evaluate((element, selector) => {
      const chart = document.querySelector(selector)!
      return element.getBoundingClientRect().top - chart.getBoundingClientRect().bottom
    }, PLOT)
    expect(gap).toBeGreaterThanOrEqual(-1)
    await expect(page.getByRole('button', { name: 'Zoom graph', exact: true })).toHaveCount(0)
    await controls.getByRole('button', { name: 'Zoom in', exact: true }).click()
    await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', initial!)
    await expect(navigator.getByRole('status')).toContainText(/\b\d+ of 240 6-minute intervals/)
    await expect(navigator.getByRole('status')).not.toContainText('240 of 240')
    const reset = controls.getByRole('button', { name: 'Reset zoom', exact: true })
    await reset.click()
    await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', initial!)
    await expect(navigator.getByRole('status')).toContainText('240 of 240 6-minute intervals')
    // the whole day shows again, so there is nothing to reset
    await expect(reset).toHaveCount(0)
    await expect(plot).toHaveAttribute('data-selection', '')
    await controls.getByRole('button', { name: 'Zoom in', exact: true }).click()
    await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', initial!)
    await expect(plot).toHaveAttribute('data-selection', '')
    await navigator.locator('.hx-chart-navigator__track').dblclick()
    await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', initial!)
  })
}

test('explicit zoom reset keeps the selected bar and the Full label', async ({ page }) => {
  await page.setViewportSize({ width: 1262, height: 1000 })
  await installHubUxMock(page)
  await page.goto('/analytics')
  const { plot, at } = await plotArea(page)
  await page.mouse.click(at(.5).x, at(.5).y)
  await expect(plot).toHaveAttribute('data-selection', '')
  const navigator = page.locator('[data-hub-chart-navigator]')
  const label = navigator.locator('.hx-chart-navigator__readout strong')
  await expect(label).toHaveText('Last 24 hours')
  const fullWindow = await navigator.getAttribute('data-hub-chart-navigator-window')
  await navigator.getByRole('button', { name: 'Zoom in' }).click()
  await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', fullWindow!)
  await expect(label).not.toHaveText('Last 24 hours')
  await navigator.getByRole('button', { name: 'Reset zoom' }).click()
  await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', fullWindow!)
  await expect(label).toHaveText('Last 24 hours')
  await expect(plot).toHaveAttribute('data-selection', '')
})

test('horizontal trackpad motion pans a zoomed chart while vertical scrolling remains available', async ({ page }) => {
  // This checks page scrolling beside the pan, so Scroll zoom is off here (it
  // is on by default since 2026-10-09; the wheel matrix covers that mode).
  await page.addInitScript(() => {
    try { window.localStorage.setItem('sp.chart.scrollZoom.v1', 'off') } catch { /* storage blocked */ }
  })
  await installHubUxMock(page)
  await page.goto('/analytics')
  const plot = page.locator(PLOT)
  const navigator = page.locator('[data-hub-chart-navigator]')
  await expect(plot).toBeVisible()
  const span = (value: string | null) => { const [start, end] = value!.split(':').map(Number); return end! - start! }
  await navigator.getByRole('button', { name: 'Zoom in' }).click()
  await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', '0:239')
  const zoomedWindow = await navigator.getAttribute('data-hub-chart-navigator-window')
  await plot.hover()
  await page.mouse.wheel(400, 0)
  await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', zoomedWindow!)
  // The pan keeps the span; let its easing finish before the vertical wheel.
  await expect.poll(async () => span(await navigator.getAttribute('data-hub-chart-navigator-window'))).toBe(span(zoomedWindow))
  let pannedWindow = await navigator.getAttribute('data-hub-chart-navigator-window')
  await expect.poll(async () => {
    const now = await navigator.getAttribute('data-hub-chart-navigator-window')
    const same = now === pannedWindow
    pannedWindow = now
    return same
  }).toBe(true)

  const scrollBefore = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 400)
  await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', pannedWindow!)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scrollBefore)
})

test('reduced motion: the hover readout and the bar selection appear without animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await installHubUxMock(page)
  await page.goto('/analytics')
  const { plot, at } = await plotArea(page)
  await page.mouse.move(at(.5).x, at(.5).y)
  await expect(page.locator(READOUT)).toHaveAttribute('data-hub-readout-mode', 'hover')
  await page.mouse.click(at(.5).x, at(.5).y)
  await expect(plot).toHaveAttribute('data-selection', '')
  await expect(plot.locator('.hub-bar.on')).toHaveCount(1)
  // The panel under the bar is there at once: no entrance, no rising rows, no growing share bars.
  const panel = page.locator('[data-hub-bar-card]')
  await expect(panel).toHaveAttribute('data-hub-bar-chats', 'rows')
  expect(await panel.evaluate(el => [el, ...el.querySelectorAll('*')].filter(node => getComputedStyle(node).animationName !== 'none').map(node => node.className))).toEqual([])
  expect(await page.locator(READOUT).evaluate(el => getComputedStyle(el).animationName)).toBe('none')
})

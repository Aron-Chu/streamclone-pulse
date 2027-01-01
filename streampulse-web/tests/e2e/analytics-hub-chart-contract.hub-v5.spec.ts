import { test, expect, type Locator, type Page } from '@playwright/test'
import { installHubUxMock } from './helpers/hubUxMock'

// The hub activity graph on the shared SpChart core (L1, picked 30 Dec): one
// plot of bars on whole served buckets, one line over them, no peak caps or
// ticks (F3), the three numbers above it that read the bar under the pointer,
// and the time axis on the plot's edges. The small zoom bar shows once it is zoomed.

const CARD = '.figma-global-activity__hub-chart'
const PLOT = `${CARD} svg[data-bench-plot]`
const READOUT = `${CARD} [data-hub-readout]`

async function openHub(page: Page, path = '/analytics') {
  await page.goto(path)
  await expect(page.locator(PLOT)).toBeVisible()
}

/** Where the plot, its rows, the bars and the line over them sit (page px). */
async function chartGeometry(card: Locator) {
  return card.evaluate((root) => {
    const plot = root.querySelector('svg[data-bench-plot]')!.getBoundingClientRect()
    const surface = root.querySelector('[data-hub-plot-box]')!.getBoundingClientRect()
    const rows = ['[data-bench-axis]']
      .map((selector) => {
        const rect = root.querySelector(selector)!.getBoundingClientRect()
        return { selector, left: rect.left, right: rect.right }
      })
    const bars = Array.from(root.querySelectorAll('.spc-bar')).map((node) => node.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0)
    const line = Array.from(root.querySelectorAll('.spc-line-overlay path')).map((node) => node.getBoundingClientRect()).filter((rect) => rect.height > 0 || rect.width > 0)
    return {
      plot: { top: plot.top, height: plot.height, left: plot.left, right: plot.right },
      surface: { left: surface.left, right: surface.right, width: surface.width },
      rows,
      barCount: bars.length,
      barsBottom: bars.length ? Math.max(...bars.map((rect) => rect.bottom)) : null,
      barsTop: bars.length ? Math.min(...bars.map((rect) => rect.top)) : null,
      lineTop: line.length ? Math.min(...line.map((rect) => rect.top)) : null,
      lineBottom: line.length ? Math.max(...line.map((rect) => rect.bottom)) : null,
      peakMarks: root.querySelectorAll('svg[data-bench-plot] [class*="peak"], svg[data-bench-plot] [class*="cap"]').length,
    }
  })
}

type ChartGeometry = Awaited<ReturnType<typeof chartGeometry>>

/** The axis shares the plot's edges; the bars and the line share one plot. */
function expectChartLayout(geometry: ChartGeometry) {
  for (const row of geometry.rows) {
    expect(Math.abs(row.left - geometry.surface.left), row.selector).toBeLessThanOrEqual(1)
    expect(Math.abs(row.right - geometry.surface.right), row.selector).toBeLessThanOrEqual(1)
  }
  expect(geometry.peakMarks).toBe(0)
  expect(geometry.lineTop).not.toBeNull()
  for (const edge of [geometry.lineTop, geometry.lineBottom, geometry.barsTop, geometry.barsBottom]) {
    if (edge == null) continue
    expect(edge).toBeGreaterThanOrEqual(geometry.plot.top - 1)
    expect(edge).toBeLessThanOrEqual(geometry.plot.top + geometry.plot.height + 1)
  }
}

test('the graph draws chat bars with one line over them, and the numbers rest at the newest bar', async ({ page }) => {
  await installHubUxMock(page)
  await openHub(page)
  const card = page.locator(CARD)
  await expect(card.locator('.spc-bar')).not.toHaveCount(0)
  await expect(card.locator('.spc-line-overlay path')).not.toHaveCount(0)
  await expect(card.locator('button[data-line="viewers"]')).toHaveAttribute('aria-pressed', 'true')
  // One plot, one line: no viewer panel under it and no second line.
  await expect(card.locator('.spc-line-emotes, .spc-line-viewers')).toHaveCount(0)
  expectChartLayout(await chartGeometry(card))
  await expect(page.locator(READOUT)).toHaveCount(1)
  await expect(page.locator(READOUT)).toHaveAttribute('data-hub-readout-mode', 'now')
  // Old layers are gone: no SVG tooltips, moment markers or bucket cues on the plot.
  await expect(card.locator('.hx-chart-tip-slot .tip, .hx-moment-marker, .hx-bucket-cue__node')).toHaveCount(0)
})

test('the numbers read the bar under the pointer and return to the newest one', async ({ page }) => {
  await installHubUxMock(page)
  await openHub(page)
  const plot = page.locator(PLOT)
  const readout = page.locator(READOUT)
  await plot.scrollIntoViewIfNeeded()
  const box = (await plot.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5)
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'hover')
  await expect(readout.locator('[data-k="chat"] .hn-s')).toHaveText(/^\d.*[AP]M$/)
  // Watching keeps saying how many channels it adds up, over a bar too.
  await expect(readout.locator('[data-k="viewers"] .hn-s')).toHaveText(/^in (about )?\d+ channels$/)
  await page.mouse.move(4, 4)
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'now')
})

test('the plot is 340 px on desktop, 440 px where it is very wide and 270 px on a phone, with its axis on the plot edges', async ({ page }) => {
  await installHubUxMock(page)
  for (const viewport of [{ width: 2560, height: 1440 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await openHub(page)
    const geometry = await chartGeometry(page.locator(CARD))
    expect(Math.round(geometry.plot.height)).toBe(viewport.width < 720 ? 270 : viewport.width < 2000 ? 340 : 440)
    // The value-axis column is 68 px (44 px on a phone) to the right of the plot area.
    expect(Math.round(geometry.plot.right - geometry.surface.right)).toBe(viewport.width < 720 ? 44 : 68)
    expectChartLayout(geometry)
  }
})

test('7d diurnal fixture draws bars on the served 10-minute floor, and the numbers name the day', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-13T12:00:00Z'))
  await installHubUxMock(page, { diurnal7d: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openHub(page, '/analytics?window=7d')
  await expect(page.locator(`${CARD} [data-hub-activity-header] h2`)).toHaveAccessibleName('Activity · last 7 days')
  const minutes = Number(await page.locator(PLOT).getAttribute('data-activity-bucket-minutes'))
  expect(minutes % 10).toBe(0)
  await expect(page.locator(`${CARD} .hx-chart-navigator__bucket-count`)).toHaveText(/^, (\d+) of \1 10-minute intervals in view$/)
  expectChartLayout(await chartGeometry(page.locator(CARD)))
  // Over several days a clock time alone could be any of them.
  const plot = page.locator(PLOT)
  await plot.scrollIntoViewIfNeeded()
  await plot.hover()
  await expect(page.locator(`${READOUT} [data-k="chat"] .hn-s`)).toHaveText(/^[A-Z][a-z]{2} \d{1,2}, \d.*[AP]M$/)
})

for (const window of ['30m', '24h', '7d', '1m', '3m', '1y']) {
  test(`all-range layout: ${window} at desktop and mobile widths, and reading a bar moves nothing`, async ({ page }) => {
    await installHubUxMock(page, { matchActivityWindow: true })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const width of [1440, 500, 390]) {
      await page.setViewportSize({ width, height: 900 })
      const response = page.waitForResponse((res) => new URL(res.url()).searchParams.get('activityWindow') === window && res.ok())
      await openHub(page, `/analytics?window=${window}`)
      const payload = await (await response).json()
      const expectedMinutes = { '30m': 30, '24h': 1440, '7d': 10080, '1m': 43200, '3m': 129600, '1y': 525600 }[window]
      expect(payload.activity.servedWindowMinutes).toBe(expectedMinutes)
      const heading = { '30m': '30 min', '24h': '24 h', '7d': '7 days', '1m': '30 days', '3m': '90 days', '1y': '365 days' }[window]
      await expect(page.locator(`${CARD} [data-hub-activity-header] h2`)).toHaveAccessibleName(`Activity · last ${heading}`)
      const seg = page.locator(`${CARD} [data-hub-window-seg] button`)
      await expect(seg).toHaveCount(['1m', '3m', '1y'].includes(window) ? 4 : 3)
      await expect(seg.and(page.locator('[aria-pressed="true"]'))).toHaveCount(1)
      // Bars use the served bucket (or a whole multiple of it once they merge).
      const plot = page.locator(PLOT)
      const minutes = Number(await plot.getAttribute('data-activity-bucket-minutes'))
      expect(minutes % payload.activity.bucketMinutes).toBe(0)
      const geometry = await chartGeometry(page.locator(CARD))
      expect(Math.round(geometry.plot.height)).toBe(width < 720 ? 270 : 340)
      expectChartLayout(geometry)

      await plot.scrollIntoViewIfNeeded()
      const beforeHover = (await plot.boundingBox())!
      const readout = page.locator(READOUT)
      const readoutBefore = (await readout.boundingBox())!
      for (const fraction of [0.1, 0.55, 0.9]) {
        await page.mouse.move(beforeHover.x + geometry.surface.width * fraction, beforeHover.y + beforeHover.height * 0.5)
        await expect(readout).toHaveAttribute('data-hub-readout-mode', 'hover')
        const plotBox = (await plot.boundingBox())!
        const readoutBox = (await readout.boundingBox())!
        expect(readoutBox.y + readoutBox.height).toBeLessThanOrEqual(plotBox.y)
        expect(Math.abs(plotBox.y - beforeHover.y)).toBeLessThan(1)
        expect(Math.abs(plotBox.height - beforeHover.height)).toBeLessThan(1)
        expect(Math.abs(readoutBox.height - readoutBefore.height)).toBeLessThan(1)
        // 4 px: a number's press area reaches that far under its words
        expect(await readout.evaluate((el) => el.scrollHeight <= el.clientHeight + 5 && el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      }
      await page.mouse.move(0, 0)
      await expect(readout).toHaveAttribute('data-hub-readout-mode', 'now')
      if (window === '24h') {
        await page.mouse.click(beforeHover.x + geometry.surface.width * 0.55, beforeHover.y + beforeHover.height * 0.55)
        await expect(plot).toHaveAttribute('data-selection', '')
        await plot.focus()
        await page.keyboard.press('Escape')
        await expect(plot).not.toHaveAttribute('data-selection', /.*/)
      }
    }
  })
}

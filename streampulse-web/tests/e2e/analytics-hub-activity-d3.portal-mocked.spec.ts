import { expect, test, type Page } from './helpers/portalMockedTest'
import { armHubWheel } from './helpers/chartWheelSurfaces'
import { installHubUxMock } from './helpers/hubUxMock'

// The hub activity card on the shared SpChart core (plan §2.1-§2.3, unit U6):
// header row (heading, window seg, (i)), the three numbers that switch the bars,
// the line picker, the plot, the time axis and the d3 navigator (L1, 30 Dec).
// A-common (plan §3) at the three review viewports: the wheel zooms over the
// graph with the page still, and over the header and readout the page
// keeps it (A4, owner 2026-10-15), nothing above the picked bar's panel moves
// when a bar is picked, swapped or released (A2), Esc and a second click release it (A3), no in-page
// scrollbars (A5) and no sideways page scroll (A6).

const CARD = '.hub-act[data-bench-chart-card]'
const PLOT = `${CARD} svg[data-bench-plot]`
const NAVIGATOR = `${CARD} [data-hub-chart-navigator]`

const VIEWPORTS = [
  { label: '2048x1018@1.25', viewport: { width: 2048, height: 1018 }, deviceScaleFactor: 1.25 },
  { label: '1707x848@1.5', viewport: { width: 1707, height: 848 }, deviceScaleFactor: 1.5 },
  { label: '390x844@3', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 },
] as const

const MUST_NOT_SHIP = [
  "This window isn't in the mockup's data",
  'Back to 24 h',
  "aren't in this mockup's data",
  'Mockup -',
  'Proposal mockup',
  'Proposal notes',
  'Round 2 proposal',
]

async function openHub(page: Page, path = '/analytics') {
  await page.goto(path)
  await expect(page.locator(PLOT)).toBeVisible()
  await expect(page.locator(`${CARD} [data-hub-readout]`)).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

/**
 * Scrolls the card just under the page's sticky bars, so the whole card is on
 * screen, then waits for the page's own section-reveal entrance (a 12 px
 * translate on an ancestor, not part of the card) to finish.
 */
async function bringCardIntoView(page: Page) {
  await page.evaluate((selector) => {
    const card = document.querySelector(selector)!
    const stickyBottom = Math.max(0, ...Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((element) => {
      const style = getComputedStyle(element)
      if (style.position !== 'sticky' && style.position !== 'fixed') return false
      const rect = element.getBoundingClientRect()
      return rect.height > 0 && rect.top <= 1 && rect.width > window.innerWidth / 2 && !card.contains(element)
    }).map((element) => element.getBoundingClientRect().bottom))
    window.scrollTo({ top: Math.max(0, card.getBoundingClientRect().top + window.scrollY - stickyBottom - 8), behavior: 'instant' })
  }, CARD)
  await settle(page)
  // With the live wire off, a phone's top bar scrolls away and its search button stays pinned at the top right:
  // bring the card out from under it.
  const moved = await page.evaluate((selector) => {
    const button = document.querySelector('.hv5-dock-btn[data-docked]')
    if (!button || getComputedStyle(button).position !== 'fixed') return false
    const under = button.getBoundingClientRect().bottom + 8 - document.querySelector(selector)!.getBoundingClientRect().top
    if (under <= 0) return false
    window.scrollBy({ top: -under, behavior: 'instant' })
    return true
  }, CARD)
  if (moved) await settle(page)
}

/**
 * Waits until the card's page position holds still: no entrance transform on
 * any ancestor and the same page y over 400 ms (the reveal can start a frame
 * after the scroll).
 */
async function settle(page: Page) {
  const read = () => page.evaluate((selector) => {
    let node: Element | null = document.querySelector(selector)
    while (node) {
      const transform = getComputedStyle(node).transform
      if (transform !== 'none' && transform !== 'matrix(1, 0, 0, 1, 0, 0)') return null
      node = node.parentElement
    }
    return document.querySelector(selector)!.getBoundingClientRect().top + window.scrollY
  }, CARD)
  await expect.poll(async () => {
    const first = await read()
    await page.waitForTimeout(400)
    const second = await read()
    return first != null && first === second
  }).toBe(true)
}

async function cardBoxes(page: Page) {
  return page.evaluate((selector) => {
    const card = document.querySelector(selector)!
    const parts = {
      card,
      header: card.querySelector('[data-hub-activity-header]'),
      readout: card.querySelector('[data-hub-readout]'),
      plot: card.querySelector('svg[data-bench-plot]'),
      axis: card.querySelector('[data-bench-axis]'),
      navigator: card.querySelector('[data-hub-chart-navigator]'),
    }
    return Object.fromEntries(Object.entries(parts).map(([name, element]) => {
      const rect = element!.getBoundingClientRect()
      return [name, { x: rect.x, y: rect.y + window.scrollY, w: rect.width, h: rect.height }]
    }))
  }, CARD)
}

function expectSameBoxes(before: Record<string, unknown>, after: Record<string, unknown>, names = Object.keys(before)) {
  for (const name of names) {
    const box = before[name]
    const a = box as { x: number; y: number; w: number; h: number }
    const b = after[name] as typeof a
    for (const key of ['x', 'y', 'w', 'h'] as const) expect(Math.abs(a[key] - b[key]), `${name}.${key}`).toBeLessThanOrEqual(0.5)
  }
}

async function clickBar(page: Page, fraction: number) {
  const box = (await page.locator(PLOT).boundingBox())!
  const plotWidth = await page.locator(`${CARD} [data-hub-plot-box]`).evaluate((el) => el.getBoundingClientRect().width)
  await page.mouse.click(box.x + plotWidth * fraction, box.y + box.height * 0.55)
}

async function navigatorWindow(page: Page) {
  return page.locator(NAVIGATOR).getAttribute('data-hub-chart-navigator-window')
}

/** The sweep rows inside the graph (plot, time axis, navigator); the others are the page's (owner, 2026-10-15). */
const GRAPH_ROWS = new Set(['plot', 'axis', 'track', 'controls'])

/** The 31 sweep points (page coordinates in the viewport) over the card's rows, edge to edge. */
async function sweepPoints(page: Page) {
  return page.evaluate((selector) => {
    const card = document.querySelector(selector)!
    const cardRect = card.getBoundingClientRect()
    const rows: Array<[string, string, number]> = [
      ['header', '[data-hub-activity-header]', 5],
      ['readout', '[data-hub-readout]', 5],
      ['plot', 'svg[data-bench-plot]', 6],
      ['axis', '[data-bench-axis]', 5],
      // the zoom row edge to edge: on a phone its small bar shows only once zoomed
      ['track', '[data-hub-chart-navigator]', 5],
      ['controls', '.hx-chart-navigator__zoom-buttons', 5],
    ]
    const points: Array<{ row: string; x: number; y: number; inside: boolean }> = []
    for (const [row, rowSelector, count] of rows) {
      const rect = card.querySelector(rowSelector)!.getBoundingClientRect()
      const y = rect.top + rect.height / 2
      for (let index = 0; index < count; index += 1) {
        const x = cardRect.left + 4 + ((cardRect.width - 8) * index) / (count - 1)
        const hit = document.elementFromPoint(x, y)
        points.push({ row, x, y, inside: !!hit && card.contains(hit) && !hit.closest('[data-chart-wheel-exempt]') })
      }
    }
    return points
  }, CARD)
}

for (const { label, viewport, deviceScaleFactor } of VIEWPORTS) {
  test.describe(`hub activity card at ${label}`, () => {
    test.use({ viewport, deviceScaleFactor })

    test('A4: a wheel notch over the graph zooms with the page still; over the header and readout the page keeps it', async ({ page }) => {
      await installHubUxMock(page)
      await openHub(page)
      await bringCardIntoView(page)
      const full = await navigatorWindow(page)
      expect(full).toBe('0:239')
      const points = await sweepPoints(page)
      expect(points).toHaveLength(31)
      expect(points.filter((point) => !point.inside).map((point) => point.row)).toEqual([])
      let zoomed = 0
      for (const point of points.filter((point) => GRAPH_ROWS.has(point.row))) {
        await page.mouse.move(point.x, point.y)
        // S1 (11-19): over the graph a plain wheel zooms after a click on it
        await armHubWheel(page)
        const scrollY = await page.evaluate(() => window.scrollY)
        await page.mouse.wheel(0, -100)
        await expect.poll(() => navigatorWindow(page), { message: `${point.row} at ${Math.round(point.x)}` }).not.toBe(full)
        expect(await page.evaluate(() => window.scrollY), `${point.row} scrollY`).toBe(scrollY)
        zoomed += 1
        await page.locator(`${NAVIGATOR} button[aria-label="Reset zoom"]`).evaluate((button: HTMLButtonElement) => button.click())
        await expect.poll(() => navigatorWindow(page)).toBe(full)
      }
      expect(zoomed).toBe(21)
      // Over the rest of the card no listener takes the wheel: it reaches the page as is.
      await page.evaluate(() => {
        const store = window as unknown as { wheelPrevented?: boolean[] }
        store.wheelPrevented = []
        window.addEventListener('wheel', (event) => void store.wheelPrevented!.push(event.defaultPrevented))
      })
      const scrollY = await page.evaluate(() => window.scrollY)
      for (const point of points.filter((point) => !GRAPH_ROWS.has(point.row))) {
        // Back to where the sweep was measured, so the point is still over its row, and let the
        // scroll-through guard forget the last page scroll: a notch here must not reach the graph
        // that the page scroll moves under the pointer.
        await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), scrollY)
        await page.waitForTimeout(450)
        await page.mouse.move(point.x, point.y)
        await page.mouse.wheel(0, -100)
        if (scrollY > 0) await expect.poll(() => page.evaluate(() => window.scrollY), { message: `${point.row} at ${Math.round(point.x)} scrolls the page` }).toBeLessThan(scrollY)
        expect(await navigatorWindow(page), `${point.row} at ${Math.round(point.x)}`).toBe(full)
      }
      expect(await page.evaluate(() => (window as unknown as { wheelPrevented: boolean[] }).wheelPrevented)).toEqual(Array(10).fill(false))
    })

    test('A2/A3: a picked bar opens its panel under the graph and moves nothing above it; Esc and a second click close it', async ({ page }) => {
      await installHubUxMock(page)
      // A bar is several reads; each lands later than the last, so its chats always arrive in parts here.
      let reads = 0
      await page.route('**/hub/moments?**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 60 * (reads++ % 3)))
        await route.fallback()
      })
      await openHub(page)
      await bringCardIntoView(page)
      const plot = page.locator(PLOT)
      const rest = await cardBoxes(page)
      // Hover and focus never select anything.
      const box = (await plot.boundingBox())!
      await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5)
      await expect(page.locator(`${CARD} [data-hub-readout]`)).toHaveAttribute('data-hub-readout-mode', 'hover')
      await plot.focus()
      await expect(plot).not.toHaveAttribute('data-selection', /.*/)
      expectSameBoxes(rest, await cardBoxes(page))
      // Open, swap, close with a second click. The panel opens under the times: only what is below it moves.
      const above = ['header', 'readout', 'plot', 'axis']
      const panel = page.locator(`${CARD} [data-hub-bar-card]`)
      await clickBar(page, 0.3)
      await expect(plot).toHaveAttribute('data-selection', '')
      await expect(panel).toHaveAttribute('data-hub-bar-chats', 'rows')
      const filling = await cardBoxes(page)
      await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0)
      const open = await cardBoxes(page)
      // The first chats can land while the rest of the bar is read. Beside the hero, nothing below the list moves for it.
      if (viewport.width >= 860) expectSameBoxes(filling, open)
      expectSameBoxes(rest, open, above)
      expect(open.navigator!.y).toBeGreaterThan(rest.navigator!.y)
      await clickBar(page, 0.7)
      await expect(plot).toHaveAttribute('data-selection', '')
      await expect(panel).toHaveAttribute('data-hub-bar-chats', 'rows')
      if (viewport.width >= 860) expectSameBoxes(open, await cardBoxes(page))
      await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0)
      expectSameBoxes(open, await cardBoxes(page))
      await clickBar(page, 0.7)
      await expect(plot).not.toHaveAttribute('data-selection', /.*/)
      await expect(panel).toHaveCount(0)
      expectSameBoxes(rest, await cardBoxes(page))
      // Esc closes it and focus stays on the plot.
      await clickBar(page, 0.5)
      await expect(plot).toHaveAttribute('data-selection', '')
      await plot.focus()
      await page.keyboard.press('Escape')
      await expect(plot).not.toHaveAttribute('data-selection', /.*/)
      await expect(plot).toBeFocused()
      await expect(panel).toHaveCount(0)
      expectSameBoxes(rest, await cardBoxes(page))
    })

    test('A5/A9: no in-page scrollbars in the card, no mockup copy, Inter everywhere', async ({ page }) => {
      await installHubUxMock(page)
      await openHub(page)
      const scrollbars = await page.locator(CARD).evaluate((card) => Array.from(card.querySelectorAll<HTMLElement>('*')).flatMap((element) => {
        const style = getComputedStyle(element)
        if (!/(auto|scroll)/.test(`${style.overflowX} ${style.overflowY}`)) return []
        const borderX = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth)
        const borderY = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)
        const x = element.offsetWidth - element.clientWidth - borderX
        const y = element.offsetHeight - element.clientHeight - borderY
        return x > 0.5 || y > 0.5 ? [`${element.className} ${x}x${y}`] : []
      }))
      expect(scrollbars).toEqual([])
      const text = await page.locator(CARD).innerText()
      for (const phrase of MUST_NOT_SHIP) expect(text).not.toContain(phrase)
      const families = await page.locator(CARD).evaluate((card) => Array.from(new Set(Array.from(card.querySelectorAll<HTMLElement>('h2, button, span, text')).filter((node) => node.getClientRects().length > 0).map((node) => getComputedStyle(node).fontFamily.split(',')[0]!.replace(/["']/g, '').trim()))))
      expect(families).toEqual(['Inter'])
    })
  })
}

test('A6: no sideways page scroll at 390-2048 px', async ({ page }) => {
  await installHubUxMock(page)
  for (const width of [390, 720, 860, 999, 1440, 1707, 2048]) {
    await page.setViewportSize({ width, height: 900 })
    await openHub(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBeLessThanOrEqual(width)
  }
})

test('header row: heading follows the window, the seg has 30m / 24h / 7d, and a URL-only window is a fourth pressed button', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHubUxMock(page, { matchActivityWindow: true })
  await openHub(page)
  const seg = page.locator(`${CARD} [data-hub-window-seg]`)
  const heading = page.locator(`${CARD} [data-hub-activity-header] h2`)
  await expect(heading).toHaveAccessibleName('Activity · last 24 h')
  await expect(seg.getByRole('button')).toHaveText(['30m', '24h', '7d'])
  await expect(seg.getByRole('button', { name: '24h' })).toHaveAttribute('aria-pressed', 'true')

  const weekResponse = page.waitForResponse((response) => new URL(response.url()).searchParams.get('activityWindow') === '7d' && response.ok())
  await seg.getByRole('button', { name: '7d' }).click()
  const week = await (await weekResponse).json()
  await expect(heading).toHaveAccessibleName('Activity · last 7 days')
  await expect(seg.getByRole('button', { name: '7d' })).toHaveAttribute('aria-pressed', 'true')
  // Bars sit on whole served buckets (never a hard-coded 6). Over a week one bar holds several of them, so it stays
  // wide enough to read.
  const served = week.activity.bucketMinutes
  await expect.poll(async () => Number(await page.locator(PLOT).getAttribute('data-activity-bucket-minutes')) % served).toBe(0)
  const drawn = await page.locator(PLOT).getAttribute('data-activity-bucket-minutes')
  expect(Number(drawn)).toBeGreaterThanOrEqual(served)

  await openHub(page, '/analytics?window=3m')
  await expect(heading).toHaveAccessibleName('Activity · last 90 days')
  await expect(seg.getByRole('button')).toHaveText(['30m', '24h', '7d', '3mo'])
  const urlOnly = seg.getByRole('button', { name: '3mo' })
  await expect(urlOnly).toHaveAttribute('aria-pressed', 'true')
  await expect(urlOnly).toHaveAttribute('data-hub-window-url-only', '')
})

test('each number puts its own bars on the graph, one at a time, and the line over them is picked apart', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHubUxMock(page)
  await openHub(page)
  const numbers = page.locator(`${CARD} [data-hub-readout] button[data-k]`)
  await expect(numbers.locator('.hn-n')).toHaveText(['Chat a minute', 'Emotes a minute', 'Watching'])
  const bars = page.locator(`${CARD} .hub-bar`)
  const heights = () => page.locator(`${CARD} .spc-bar`).evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().height)).join())
  const count = await bars.count()
  expect(count).toBeGreaterThan(0)
  const seen = [await heights()]
  for (const i of [1, 2]) {
    await numbers.nth(i).click()
    await expect(numbers.nth(i)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator(`${CARD} [data-hub-readout] button[aria-pressed="true"]`)).toHaveCount(1)
    await expect(bars).toHaveCount(count)
    await expect.poll(heights).not.toBe(seen.at(-1))
    seen.push(await heights())
  }
  await numbers.nth(0).click()
  await expect(numbers.nth(0)).toHaveAttribute('aria-pressed', 'true')

  const picker = page.getByRole('group', { name: 'Line over the bars' })
  const line = page.locator(`${CARD} .spc-line-overlay path`)
  await expect(picker.getByRole('button', { name: 'Watching' })).toHaveAttribute('aria-pressed', 'true')
  const watching = await line.first().getAttribute('d')
  await picker.getByRole('button', { name: 'Emotes' }).click()
  await expect(line.first()).not.toHaveAttribute('d', watching!)
  await picker.getByRole('button', { name: 'Off' }).click()
  await expect(line).toHaveCount(0)
  await expect(bars).toHaveCount(count)
})

test('the numbers show the newest bar at rest, the bar under the pointer, and a picked bar until Esc, and never move', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHubUxMock(page)
  await openHub(page)
  await bringCardIntoView(page)
  const readout = page.locator(`${CARD} [data-hub-readout]`)
  const time = readout.locator('[data-k="chat"] .hn-s')
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'now')
  await expect(time).toHaveText(/an hour ago$/)
  const place = async () => (await cardBoxes(page)).readout
  const rest = await place()
  const box = (await page.locator(PLOT).boundingBox())!
  for (const fraction of [0.1, 0.5, 0.9]) {
    await page.mouse.move(box.x + box.width * fraction, box.y + box.height * 0.5)
    await expect(readout).toHaveAttribute('data-hub-readout-mode', 'hover')
    await expect(time).toHaveText(/^\d.*[AP]M$/)
    expect(await place()).toEqual(rest)
  }
  // No box covers the bars, and the other bars keep their colour while one is read.
  await expect(page.locator(`${CARD} .spc-tip, ${CARD} .tip`)).toHaveCount(0)
  // A picked bar holds the numbers at rest, in the same place (R1, bar-lock board 11-01); Esc goes back to the newest.
  await clickBar(page, 0.5)
  await page.mouse.move(2, 2)
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'lock')
  await expect(time).toHaveText(/^\d.*[AP]M$/)
  expect(await place()).toEqual(rest)
  await page.keyboard.press('Escape')
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'now')
  await expect(time).toHaveText(/an hour ago$/)
})

test('plot, axis and navigator: bars from the base with one line over them, no peak caps, rows on the plot edges', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHubUxMock(page)
  await openHub(page)
  const geometry = await page.locator(CARD).evaluate((card) => {
    const plot = card.querySelector('svg[data-bench-plot]')!.getBoundingClientRect()
    const surface = card.querySelector('[data-hub-plot-box]')!.getBoundingClientRect()
    const bars = Array.from(card.querySelectorAll('.spc-bar')).map((bar) => bar.getBoundingClientRect())
    const line = card.querySelector('.spc-line-overlay')!.getBoundingClientRect()
    // the time labels keep to the bars; the zoom row runs on under the scale at the right
    const rows = [['[data-bench-axis]', surface], ['[data-hub-chart-navigator]', plot]].map(([selector, edge]) => {
      const rect = card.querySelector(selector as string)!.getBoundingClientRect(), to = edge as DOMRect
      return { selector: selector as string, left: rect.left - to.left, right: rect.right - to.right }
    })
    return {
      plot: { top: plot.top, height: plot.height, left: plot.left },
      barsBottom: Math.max(...bars.map((bar) => bar.bottom)),
      barCount: bars.length,
      line: { top: line.top, bottom: line.bottom },
      rows,
      peakMarks: card.querySelectorAll('svg[data-bench-plot] [class*="peak"], svg[data-bench-plot] [class*="cap"]').length,
    }
  })
  expect(Math.round(geometry.plot.height)).toBe(340)
  expect(geometry.barCount).toBeGreaterThan(0)
  expect(geometry.peakMarks).toBe(0)
  // One plot: the line runs over the bars, inside it.
  expect(geometry.line.top).toBeGreaterThanOrEqual(geometry.plot.top - 1)
  expect(geometry.line.top).toBeLessThan(geometry.barsBottom)
  expect(geometry.line.bottom).toBeLessThanOrEqual(geometry.barsBottom + 1)
  for (const row of geometry.rows) {
    expect(Math.abs(row.left), row.selector).toBeLessThanOrEqual(1)
    expect(Math.abs(row.right), row.selector).toBeLessThanOrEqual(1)
  }
  await expect(page.locator(`${NAVIGATOR}`)).toHaveAttribute('data-chart-navigator-variant', 'd3')
  // A bar aims for about 22 px, so a day draws as half hours: always whole served buckets.
  const drawnMinutes = Number(await page.locator(PLOT).getAttribute('data-activity-bucket-minutes'))
  expect(drawnMinutes % 6).toBe(0)
  expect(drawnMinutes).toBe(30)
  await expect(page.locator(`${NAVIGATOR} .hx-chart-navigator__bucket-count`)).toHaveText(', 240 of 240 6-minute intervals in view')
  await expect(page.locator(`${NAVIGATOR} .hx-chart-navigator__readout strong`)).toHaveText('Last 24 hours')
})

test('at phone width the plot is 270 px and bars merge on the served floor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installHubUxMock(page)
  await openHub(page)
  const plot = page.locator(PLOT)
  expect(Math.round((await plot.boundingBox())!.height)).toBe(270)
  const minutes = Number(await plot.getAttribute('data-activity-bucket-minutes'))
  expect(minutes % 6).toBe(0)
  expect(minutes).toBeGreaterThan(6)
  await expect(page.locator(`${NAVIGATOR} .hx-chart-navigator__bucket-count`)).toHaveText(`, 240 of 240 6-minute intervals in view`)
})

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { installHubUxMock, type HubUxMockOptions } from './helpers/hubUxMock'
import { switchOn } from './helpers/momentWatchMock'
import { appPage } from './helpers/appPage'

// The live wire (VITE_PUBLIC_HUB_WIRE) holds the moments and Picking up lists beside the graph.
const wireOn = switchOn('VITE_PUBLIC_HUB_WIRE')

const proofDirectory = process.env.PORTAL_UX_PROOF_DIR

async function saveProof(target: Locator, name: string) {
  if (!proofDirectory) return
  await mkdir(proofDirectory, { recursive: true })
  await target.screenshot({ path: join(proofDirectory, `${name}.png`), animations: 'disabled' })
}

async function assertNoPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}

async function moveInto(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded()
  const rect = (await target.boundingBox())!
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
}

const HUB_PLOT = '.figma-global-activity__hub-chart svg[data-bench-plot]'

/** How to zoom, and the Scroll zoom switch, sit behind the navigator's (i). */
async function openZoomInfo(navigator: Locator) {
  const info = navigator.locator('[data-chart-navigator-info]')
  if (await info.getAttribute('aria-expanded') !== 'true') await info.click()
}

// The small bar shows once the chart is zoomed, so on it the wheel zooms further.
for (const surface of ['plot', 'navigator track'] as const) {
  test(`Scroll zoom is on by default and remembered, and wheel zooms the ${surface} without refetching or losing selection`, async ({ page }) => {
    await page.setViewportSize({ width: 986, height: 676 })
    const dataRequests: string[] = []
    page.on('request', request => {
      if (/\/v1\/public\/hub(?:\/moments)?\?/.test(request.url())) dataRequests.push(request.url())
    })
    await installHubUxMock(page)
    await page.goto('/analytics')
    const plot = page.locator(HUB_PLOT)
    const navigator = page.getByRole('group', { name: 'Chart navigator', exact: true })
    const scrollZoom = navigator.locator('.hx-chart-navigator__scroll-toggle')
    const reset = navigator.getByRole('button', { name: 'Reset zoom', exact: true })
    const target = surface === 'plot' ? plot : navigator.locator('.hx-chart-navigator__track')
    await expect(navigator.getByRole('status')).toContainText('240 of 240 6-minute intervals')
    // Owner ask (2026-10-09): a plain wheel over the chart zooms by default.
    await expect(scrollZoom).toHaveAttribute('aria-pressed', 'true')
    await expect(scrollZoom).toHaveAttribute('title', 'Remembered in this browser')
    await expect(scrollZoom).toBeHidden()
    await openZoomInfo(navigator)
    await expect(scrollZoom).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(scrollZoom).toBeHidden()
    await expect(navigator.locator('.hx-chart-navigator__track')).toBeHidden()
    await expect(reset).toHaveCount(0)
    const initial = (await navigator.getAttribute('data-hub-chart-navigator-window'))!

    // A bar click selects that bar on the plot (the shared hub bucket selection).
    await plot.scrollIntoViewIfNeeded()
    const rect = (await plot.boundingBox())!
    await plot.click({ position: { x: rect.width * .5, y: rect.height * .55 } })
    await expect(plot).toHaveAttribute('data-selection', '')
    // The page's own first reads (the hub, the usual line, each site's bars) can still be going out.
    await page.waitForLoadState('networkidle')
    const requestsBefore = dataRequests.length
    const zoomIn = async () => {
      if (surface === 'navigator track') await navigator.getByRole('button', { name: 'Zoom in', exact: true }).click()
      const from = (await navigator.getAttribute('data-hub-chart-navigator-window'))!
      await moveInto(page, target)
      const y = await page.evaluate(() => window.scrollY)
      await page.mouse.wheel(0, -100)
      await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', from)
      return y
    }
    const zoomScrollY = await zoomIn()
    await expect(navigator.getByRole('slider', { name: 'Chart view start' })).toBeVisible()
    await expect(navigator.getByRole('slider', { name: 'Chart view end' })).toBeVisible()
    expect(await page.evaluate(() => window.scrollY)).toBe(zoomScrollY)
    await expect(plot).toHaveAttribute('data-selection', '')
    expect(dataRequests.length).toBe(requestsBefore)

    // Reset restores the full range and keeps the selection and the choice.
    await reset.click()
    await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', initial)
    await expect(scrollZoom).toHaveAttribute('aria-pressed', 'true')
    await expect(reset).toHaveCount(0)
    await expect(plot).toHaveAttribute('data-selection', '')

    await zoomIn()
    await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', initial)
    if (surface === 'plot') {
      // Escape on the plot releases the selected bar and leaves the zoom alone (the d3 design: the page owns Esc).
      await plot.focus()
      await page.keyboard.press('Escape')
      await expect(plot).not.toHaveAttribute('data-selection', /.*/)
      await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', initial)
      await reset.click()
    } else {
      // Escape on a navigator slider restores the full range and keeps the selection.
      await navigator.getByRole('slider', { name: 'Chart view start' }).focus()
      await page.keyboard.press('Escape')
      await expect(plot).toHaveAttribute('data-selection', '')
    }
    await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', initial)
    await expect(scrollZoom).toHaveAttribute('aria-pressed', 'true')
    expect(dataRequests.length).toBe(requestsBefore)

    // Off is remembered across a reload; then a plain wheel scrolls the page.
    await openZoomInfo(navigator)
    await scrollZoom.click()
    await expect(scrollZoom).toHaveAttribute('aria-pressed', 'false')
    await page.reload()
    await expect(navigator.getByRole('status')).toContainText('240 of 240 6-minute intervals')
    await expect(scrollZoom).toHaveAttribute('aria-pressed', 'false')
    await moveInto(page, plot)
    const beforePageScroll = await page.evaluate(() => window.scrollY)
    await page.mouse.wheel(0, 150)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(beforePageScroll)
    await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', initial)
    await assertNoPageOverflow(page)
    await saveProof(navigator, `chart-controls-${surface.replace(' ', '-')}-986`)
  })
}

// Hub keepers (Aron 1 Dec, "you can't zoom in with scroll wheel"): a plain wheel zooms the hub chart at once, like
// the stream chart, so Ctrl+wheel and Meta+wheel stay the browser's own zoom everywhere, over the chart too.
test('Ctrl+wheel and Meta+wheel stay the browser zoom, on and off the hub chart', async ({ page }) => {
  await installHubUxMock(page)
  await page.goto('/analytics')
  const navigator = page.getByRole('group', { name: 'Chart navigator', exact: true })
  await expect(navigator.getByRole('status')).toContainText('240 of 240 6-minute intervals')
  await expect(navigator.locator('.hx-chart-navigator__scroll-toggle')).toHaveAttribute('aria-pressed', 'true')
  const initial = (await navigator.getAttribute('data-hub-chart-navigator-window'))!
  // A cancellable DOM event shows who owns it without changing the browser's own zoom or the next test's viewport.
  const consumed = (selector: string, key: 'ctrlKey' | 'metaKey') => page.locator(selector).first().evaluate((element, modifier) => {
    const rect = element.getBoundingClientRect()
    const event = new WheelEvent('wheel', {
      bubbles: true, cancelable: true, deltaY: -100, [modifier]: true,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
    })
    element.dispatchEvent(event)
    return event.defaultPrevented
  }, key)
  expect(await consumed(HUB_PLOT, 'metaKey')).toBe(false)
  await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', initial)
  expect(await consumed('#busiest', 'ctrlKey')).toBe(false)
  await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', initial)
  expect(await consumed(HUB_PLOT, 'ctrlKey')).toBe(false)
  await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', initial)
  // and over the small bar, which shows once the chart is zoomed
  await navigator.getByRole('button', { name: 'Zoom in', exact: true }).click()
  await expect(navigator.locator('.hx-chart-navigator__track')).toBeVisible()
  const zoomed = (await navigator.getAttribute('data-hub-chart-navigator-window'))!
  for (const key of ['metaKey', 'ctrlKey'] as const) {
    expect(await consumed('.hx-chart-navigator__track', key)).toBe(false)
    await expect(navigator).toHaveAttribute('data-hub-chart-navigator-window', zoomed)
  }
})

test('on a phone the hub merges its chat bars so each stays readable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installHubUxMock(page)
  await page.goto('/analytics')
  const navigator = page.getByRole('group', { name: 'Chart navigator', exact: true })
  await expect(navigator.getByRole('status')).toContainText('240 of 240 6-minute intervals')
  // Bars merge in whole multiples of the served 6-minute bucket (never a hard-coded size).
  const plot = page.locator(HUB_PLOT)
  const minutes = Number(await plot.getAttribute('data-activity-bucket-minutes'))
  expect(minutes % 6).toBe(0)
  const span = minutes / 6
  expect(span).toBeGreaterThan(1)
  const bars = plot.locator('.spc-bar')
  expect(await bars.count()).toBeLessThanOrEqual(Math.ceil(240 / span) + 1)
  expect(await bars.count()).toBeGreaterThan(20)
  const widths = await bars.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width))
  expect(widths.filter(width => width < 3).length, 'merged bars stay readable').toBeLessThanOrEqual(2)
  await assertNoPageOverflow(page)
})

// Top moments today lists, from the hub, a moment from 20 minutes into its stream that rose
// 1.5x or more over that stream's own average. The mock's moments are 2 and 4 minutes in with
// no comparison, so the Top moments checks serve the first one an hour in, compared.
const TOP_MOMENT: HubUxMockOptions = { withComparisons: true, momentOffsets: [3600, 3600] }

/** Every row, and its numbers, stays inside the Channels box. */
async function expectChannelsFit(page: Page) {
  const rows = page.locator('#channels li[data-login]')
  await expect(rows.first()).toBeVisible()
  expect(await rows.evaluateAll(items => items.flatMap(item => {
    const right = item.closest('#channels')!.getBoundingClientRect().right
    return [item, ...item.querySelectorAll('.hp-ch-q')].every(el => el.getBoundingClientRect().right <= right + 1) ? [] : [item.textContent?.trim()]
  }))).toEqual([])
}

const responsiveCases = [
  { width: 390, height: 800, zoom: 1 },
  { width: 768, height: 676, zoom: 1 },
  { width: 986, height: 676, zoom: 1 },
  { width: 986, height: 676, zoom: 1.25 },
  { width: 1440, height: 676, zoom: 1 },
  { width: 1440, height: 676, zoom: 1.5 },
]

for (const { width, height, zoom } of responsiveCases) {
  const size = `${width}x${height}-zoom${zoom}`
  test(`Top moments today, Picking up now and the Channels list fit at ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await installHubUxMock(page, TOP_MOMENT)
    await page.goto('/analytics')
    await page.evaluate(value => { document.documentElement.style.zoom = String(value) }, zoom)
    if (wireOn) {
      // The live wire holds both lists: every row's words stay inside it, beside or under the graph.
      const wire = page.locator('#wire')
      const wireRows = wire.locator('[data-wire-id] > a')
      await expect(wireRows.first()).toBeVisible()
      await expect(page.locator('#top-moments, #latest')).toHaveCount(0)
      expect(await wireRows.evaluateAll(items => items.flatMap(item => {
        const panel = item.closest('#wire')!.getBoundingClientRect()
        const row = item.getBoundingClientRect()
        const words = [...item.querySelectorAll('*')].every(word => word.getBoundingClientRect().right <= row.right + 1)
        return row.left >= panel.left - 1 && row.right <= panel.right + 1 && words ? [] : [item.textContent?.trim()]
      }))).toEqual([])
      await expectChannelsFit(page)
      await assertNoPageOverflow(page)
      return
    }
    const big = page.locator('#top-moments')
    const card = big.locator('.hv5-tm-list > .hv5-tm-it').first()
    await expect(card).toBeVisible()
    expect(await card.evaluate(el => {
      const bounds = el.getBoundingClientRect()
      const stage = el.closest('#top-moments')!.getBoundingClientRect()
      const time = el.querySelector('.hv5-tm-t')!.getBoundingClientRect()
      return bounds.right <= stage.right + 1 && time.right <= bounds.right + 1 && time.left >= bounds.left - 1
    })).toBe(true)
    const latest = page.locator('#latest')
    await expect(latest.getByRole('heading', { name: 'Picking up now' })).toBeVisible()
    expect(await latest.locator('.hv5-fd').evaluateAll(rows => rows.flatMap(row => {
      const bounds = row.getBoundingClientRect()
      const value = row.querySelector('.hv5-fd-tx')!.getBoundingClientRect()
      return value.right <= bounds.right + 1 && value.left >= bounds.left - 1 ? [] : [row.textContent?.trim()]
    }))).toEqual([])
    const channels = page.locator('#channels')
    await expectChannelsFit(page)
    await assertNoPageOverflow(page)
    await saveProof(big, `hub-v5-top-moments-${size}`)
    await saveProof(latest, `hub-v5-picking-up-${size}`)
    await saveProof(channels, `hub-v5-channels-${size}`)
  })

  test(`Homepage demo beside Twitch chat fits its column at ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await installHubUxMock(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/#demo')
    await page.evaluate(value => { document.documentElement.style.zoom = String(value) }, zoom)
    const stage = page.locator('.sl-film__video')
    // The #demo landing stays aligned for about a second and only a reader's own input ends it,
    // so a scripted scroll alone gets pulled back. Press a key as a reader would, then scroll.
    await expect(async () => {
      await page.keyboard.press('Shift')
      await page.locator('#demo').scrollIntoViewIfNeeded()
      await expect(stage).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 15_000 })
    // Under reduced motion it holds its picture until Play is pressed.
    await expect(page.getByRole('button', { name: 'Play video' })).toBeVisible()
    expect(await stage.evaluate(element => {
      const column = element.closest('.sl-container')!
      const style = getComputedStyle(column)
      const outer = column.getBoundingClientRect()
      const left = outer.left + parseFloat(style.paddingLeft)
      const right = outer.right - parseFloat(style.paddingRight)
      const box = element.getBoundingClientRect()
      return box.left >= left - 1 && box.right <= right + 1 && Math.abs((box.left + box.right) / 2 - (left + right) / 2) < 2
    })).toBe(true)
    expect(await stage.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await assertNoPageOverflow(page)
    await saveProof(stage, `homepage-demo-${size}`)
    if (proofDirectory) {
      await mkdir(proofDirectory, { recursive: true })
      await page.getByRole('heading', { name: 'See it beside Twitch chat' }).scrollIntoViewIfNeeded()
      await page.screenshot({ path: join(proofDirectory, `homepage-demo-viewport-${size}.png`), animations: 'disabled' })
    }
  })
}

test('Homepage demo plays on its own and keeps its shape through a resize', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHubUxMock(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await appPage(page)
  await page.locator('#demo').scrollIntoViewIfNeeded()
  const stage = page.locator('.sl-film__video')
  await expect(stage).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause video' })).toBeVisible({ timeout: 10_000 })
  await page.setViewportSize({ width: 860, height: 676 })
  await expect.poll(() => stage.evaluate(element => {
    const box = element.getBoundingClientRect()
    return box.width < 860 && Math.abs(box.height - box.width * 9 / 16) <= 1
  })).toBe(true)
  await assertNoPageOverflow(page)
  await saveProof(stage, 'homepage-demo-after-resize-860')
})

for (const width of [360, 390, 768, 1024, 1440]) {
  test(`the hub header keeps 44px tap targets and no sideways scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await installHubUxMock(page)
    await page.goto('/analytics')
    const bar = page.locator('.site-header')
    await expect(bar).toBeVisible()
    // Below 720px the page links move into Menu and Add to Chrome hides; from 720px there is no Menu.
    // Only what is shown is measured: links, install, Discord, the search button, Menu.
    const phone = width < 720
    const trigger = bar.getByRole('button', { name: 'Menu', exact: true })
    if (phone) await expect(trigger).toBeVisible()
    else await expect(trigger).toBeHidden()
    const shown = await bar.locator('.site-header__links a:visible, .site-header__install:visible, .site-header__discord:visible, .hv5-dock-btn:visible').all()
    // From 720px the page links (three, and Emotes when its page is on) sit on the bar; below it they are hidden, not squeezed.
    if (phone) await expect(bar.locator('.site-header__links')).toBeHidden()
    else await expect(bar.locator('.site-header__links a:visible')).toHaveCount(switchOn('VITE_PUBLIC_EMOTES_PAGE') ? 4 : 3)
    const expectTapTarget = async (target: Locator, name: string) => {
      const box = await target.boundingBox()
      expect(box, name).not.toBeNull()
      expect(box!.height, name).toBeGreaterThanOrEqual(44)
      expect(box!.width, name).toBeGreaterThanOrEqual(44)
      expect(box!.x, name).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width, name).toBeLessThanOrEqual(width + 1)
    }
    for (const target of [...shown, ...(phone ? [trigger] : [])]) {
      await expectTapTarget(target, (await target.getAttribute('aria-label')) || (await target.textContent())?.trim() || 'header control')
    }
    await assertNoPageOverflow(page)
    if (!phone) return
    // Menu, on phones: a drawer with the three pages, then the site information.
    await trigger.click()
    const menu = page.getByRole('dialog', { name: 'StreamPulse' })
    await expect(menu).toBeVisible()
    await page.locator('.site-menu').evaluate(node => Promise.allSettled(node.getAnimations({ subtree: true }).map(animation => animation.finished)))
    const menuLinks = await menu.locator('a:visible').all()
    expect(menuLinks.length).toBeGreaterThanOrEqual(7)
    for (const link of menuLinks) await expectTapTarget(link, `menu: ${(await link.textContent())?.trim()}`)
    await expect(menu.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Help', exact: true })).toHaveCount(1)
    await assertNoPageOverflow(page)
  })
}

test('Top moments and Channels render while a legacy successful history reply awaits minute repair', async ({ page }) => {
  let releaseRepair!: () => void
  const gate = new Promise<void>(resolve => { releaseRepair = resolve })
  await installHubUxMock(page, { ...TOP_MOMENT, legacySuccessfulCoarseFallback: true, recentHubGate: gate })
  // a live card loads Twitch's live picture and then says "picture: stream now" (11-22); keep Twitch out of this test
  // so the cards' words change only if the repair changes them
  await page.route(/^https:\/\/static-cdn\.jtvnw\.net\/previews-ttv\//, (route) => route.abort())
  const repairRequested = page.waitForRequest(request => /\/v1\/public\/hub\?/.test(request.url()) && new URL(request.url()).searchParams.get('activityWindow') === '30m')
  await page.goto('/analytics')
  await repairRequested
  try {
    const chart = page.locator('.figma-global-activity__hub-chart')
    await expect(chart.getByText('Loading measured activity…', { exact: true })).toBeVisible()
    await expect(chart.locator('.spc-bar')).toHaveCount(0)
    const rows = page.locator(wireOn ? '#wire [data-wire-id]' : '#top-moments .hv5-tm-list > .hv5-tm-it')
    await expect(rows.first()).toBeVisible()
    const momentsBefore = await rows.allTextContents()
    const count = page.locator('#channels [data-hv5-channel-count]')
    await expect(count).toHaveText('Showing 14 live')
    await expect(page.locator('#channels li[data-login]')).toHaveCount(14)
    releaseRepair()
    await expect(chart.getByText('Loading measured activity…', { exact: true })).toHaveCount(0)
    await expect(chart.locator('.spc-bar')).toHaveCount(30)
    expect(await rows.allTextContents()).toEqual(momentsBefore)
    await expect(count).toHaveText('Showing 14 live')
  } finally {
    releaseRepair()
  }
})

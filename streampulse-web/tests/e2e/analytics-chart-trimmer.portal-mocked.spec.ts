import { expect, test, type Locator, type Page } from './helpers/portalMockedTest'
import { installHubUxMock } from './helpers/hubUxMock'
import { buildMinutes, installPortalAcceptanceHarness, openAnalyticsSession } from './helpers/portalAcceptanceHarness'

// The Trimmer: a drag across the graph picks a span, two grips move it, Escape drops it.
const PLOT = 'svg[data-bench-plot]'

async function drag(page: Page, plot: Locator, from: number, to: number) {
  const box = (await plot.boundingBox())!
  const y = box.y + box.height * 0.4
  await page.mouse.move(box.x + box.width * from, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * to, y, { steps: 8 })
  await page.mouse.up()
}

/** Width of the area around a grip that presses it. */
const targetWidth = (grip: Locator) =>
  grip.evaluate(el => {
    const r = el.getBoundingClientRect(), y = r.top + r.height * 0.4
    let hits = 0
    for (let x = Math.floor(r.left) - 40; x < r.right + 40; x += 1) if (document.elementFromPoint(x + 0.5, y) === el) hits += 1
    return hits
  })

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`hub ${width}: drag, grips by keyboard, Escape`, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await installHubUxMock(page)
    await page.goto('/analytics')
    const card = page.locator('.hub-act[data-bench-chart-card]'), plot = card.locator(PLOT)
    await expect(plot).toBeVisible()
    await plot.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.waitForTimeout(500)
    await drag(page, plot, 0.3, 0.55)
    const start = card.getByRole('slider', { name: 'Picked time, start' }), end = card.getByRole('slider', { name: 'Picked time, end' })
    await expect(start).toBeVisible()
    expect(await targetWidth(start)).toBeGreaterThanOrEqual(24)
    expect(await targetWidth(end)).toBeGreaterThanOrEqual(24)
    const was = await end.getAttribute('aria-valuetext')
    await end.focus()
    await page.keyboard.press('ArrowRight')
    await expect(end).not.toHaveAttribute('aria-valuetext', was!)
    await expect(end).toBeFocused()
    await info.attach('picked', { body: await card.screenshot({ path: info.outputPath('picked.png') }), contentType: 'image/png' })
    // the small bar and its grips come with the first zoom
    await card.getByRole('button', { name: 'Zoom in' }).click()
    await card.getByRole('slider', { name: 'Chart view start' }).focus()
    await card.screenshot({ path: info.outputPath('nav-focus.png') })
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await card.screenshot({ path: info.outputPath('forced.png') })
    await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' })
    await page.keyboard.press('Escape')
    await expect(start).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}

test('stream page: a drag picks at full view and pans when zoomed in', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const harness = await installPortalAcceptanceHarness(page)
  harness.setMinutesPayload(buildMinutes({ count: 240, withEmotes: true }))
  await openAnalyticsSession(page)
  const part = page.locator('[data-session-chart-part]'), plot = part.locator(PLOT), nav = part.locator('[data-hub-chart-navigator]')
  await expect(nav).toHaveAttribute('data-hub-chart-navigator-window', '0:239', { timeout: 30_000 })
  // The taller trimmer belongs to layout v2. Without it the page keeps the 30px it always had.
  const v2 = await page.locator("[data-analytics-console-shell][data-session-layout='v2']").count()
  expect((await nav.locator('.hx-chart-navigator__track-shell').boundingBox())!.height).toBe(v2 ? 44 : 30)
  for (const name of ['Chart view start', 'Chart view end']) {
    const grip = nav.getByRole('slider', { name })
    await grip.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    expect(await targetWidth(grip)).toBeGreaterThanOrEqual(24)
  }
  const settle = async () => {
    await page.waitForTimeout(50)
    await page.clock.runFor(1000)
  }
  await plot.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await settle()
  await drag(page, plot, 0.3, 0.55)
  await settle()
  await expect(part.locator('.spc-grip')).toHaveCount(2)
  // off the plot: over it, the readout names the bar under the pointer
  await page.mouse.move(2, 2)
  await settle()
  await expect(page.locator('[data-session-readout]')).toContainText('Pinned bar')
  await expect(page.locator('[data-session-readout-clear]')).toBeVisible()
  await part.screenshot({ path: info.outputPath('picked.png') })
  await page.keyboard.press('Escape')
  await expect(part.locator('.spc-grip')).toHaveCount(0)

  await nav.getByRole('button', { name: 'Zoom in' }).click()
  await settle()
  const zoomed = await nav.getAttribute('data-hub-chart-navigator-window')
  expect(zoomed).not.toBe('0:239')
  await drag(page, plot, 0.4, 0.6)
  await settle()
  await expect(nav).not.toHaveAttribute('data-hub-chart-navigator-window', zoomed!)
  await expect(part.locator('.spc-grip')).toHaveCount(0)
})

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`hub 7 days ${width}: a range over several days names both days, and it fits`, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await installHubUxMock(page, { diurnal7d: true })
    await page.goto('/analytics')
    const card = page.locator('.hub-act[data-bench-chart-card]'), plot = card.locator(PLOT)
    const landed = page.waitForResponse(r => r.url().includes('activityWindow=7d'))
    await card.locator('[data-hub-window-seg]').getByRole('button', { name: '7d' }).click()
    await landed
    await expect(card.locator('h2')).toHaveAccessibleName('Activity · last 7 days')
    // the chart leaves the page until the 7-day data lands, and a scroll or drag made in that gap is lost
    await expect(card.locator('[data-hub-chart-navigator]')).toContainText('1008 of 1008')
    await expect(plot).toBeVisible()
    await plot.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.waitForTimeout(500)
    await drag(page, plot, 0.2, 0.7)
    const day = /[A-Z][a-z]{2} \d+, \d+(?::\d\d)?\s[AP]M/
    for (const name of ['Picked time, start', 'Picked time, end']) {
      await expect(card.getByRole('slider', { name })).toHaveAttribute('aria-valuetext', day)
    }
    await expect(card.locator('[data-chart-pick-status]')).toHaveText(new RegExp(`^Picked ${day.source} to ${day.source}, \\d+d`))
    await page.mouse.move(2, 2)
    await expect(card.locator('[data-hub-readout] [data-k=chat] .hn-s')).toHaveText(/^[A-Z][a-z]{2} \d+ to [A-Z][a-z]{2} \d+$/)
    await info.attach('picked', { body: await card.screenshot({ path: info.outputPath('picked-7d.png') }), contentType: 'image/png' })
    // both ends of the readout, its Clear and the frame's labels keep clear of each other and of the card's edge
    const boxes = await card.evaluate(el => {
      const text = (sel: string) => {
        const node = el.querySelector(sel)!, r = document.createRange()
        r.selectNodeContents(node)
        const b = r.getBoundingClientRect()
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }
      }
      const edge = el.getBoundingClientRect()
      return {
        edge: { left: edge.left, right: edge.right },
        row: ['[data-hub-readout-clear]', '[data-k=chat] .hn-s', '[data-k=emotes] .hn-s', '[data-k=viewers] .hn-s'].map(s => text(`[data-hub-readout] ${s}`))
          // the dates stand once, under the big number: a small one hides its own
          .filter(b => b.right > b.left),
        labels: [...el.querySelectorAll<HTMLElement>('.spc-trim .spc-tl')].filter(x => x.style.visibility !== 'hidden').map(x => {
          const b = x.firstElementChild!.getBoundingClientRect()
          return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }
        }),
      }
    })
    for (const group of [boxes.row, boxes.labels]) {
      group.forEach((a, i) => {
        expect(a.left).toBeGreaterThanOrEqual(boxes.edge.left)
        expect(a.right).toBeLessThanOrEqual(boxes.edge.right)
        for (const b of group.slice(i + 1)) {
          expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 2 || b.bottom <= a.top + 2, JSON.stringify([a, b])).toBe(true)
        }
      })
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('hub: a swipe up from a grip scrolls the page, a drag across moves the grip, a cancelled one ends, Clear drops the pick', async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await installHubUxMock(page)
    await page.goto('/analytics')
    const card = page.locator('.hub-act[data-bench-chart-card]'), plot = card.locator(PLOT)
    await expect(plot).toBeVisible()
    await plot.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.waitForTimeout(500)
    const box = (await plot.boundingBox())!
    // the first tap reads the bar, the second picks it
    for (let i = 0; i < 2; i += 1) await page.touchscreen.tap(box.x + box.width * 0.4, box.y + box.height * 0.3)
    const end = card.getByRole('slider', { name: 'Picked time, end' }), trim = card.locator('[data-chart-trim]')
    await expect(end).toBeVisible()
    await page.waitForTimeout(400)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] })
    const at = async () => {
      const b = (await end.boundingBox())!
      return [b.x + b.width / 2 + 4, b.y + b.height * 0.5] as const
    }
    const value = () => end.getAttribute('aria-valuenow')
    const scrolled = () => page.evaluate(() => window.scrollY)

    const was = await value(), top = await scrolled()
    let [x, y] = await at()
    await touch('touchStart', x, y)
    for (let i = 1; i <= 10; i += 1) await touch('touchMove', x, y - i * 12)
    await touch('touchEnd')
    await expect.poll(scrolled).toBeGreaterThan(top + 60)
    expect(await value()).toBe(was)
    await expect(trim).not.toHaveAttribute('data-drag', '')

    await page.waitForTimeout(500)
    const still = await scrolled()
    ;[x, y] = await at()
    await touch('touchStart', x, y)
    for (let i = 1; i <= 8; i += 1) await touch('touchMove', x + i * 10, y)
    await expect(trim).toHaveAttribute('data-drag', '')
    await touch('touchEnd')
    await expect(trim).not.toHaveAttribute('data-drag', '')
    const wide = Number(await value())
    expect(wide).toBeGreaterThan(Number(was))
    expect(await scrolled()).toBe(still)

    ;[x, y] = await at()
    await touch('touchStart', x, y)
    for (let i = 1; i <= 4; i += 1) await touch('touchMove', x - i * 8, y)
    await expect(trim).toHaveAttribute('data-drag', '')
    await touch('touchCancel')
    await expect(trim).not.toHaveAttribute('data-drag', '')
    const kept = await value()
    // the next touch starts clean (on the header's edge, beside its home link)
    await page.touchscreen.tap(5, 5)
    expect(await value()).toBe(kept)

    await card.screenshot({ path: info.outputPath('touch.png') })
    await card.locator('[data-hub-readout-clear]').tap()
    await expect(card.locator('.spc-grip')).toHaveCount(0)
  })
})

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`hub, motion ${reducedMotion}: ${reducedMotion === 'reduce' ? 'a picked bar jumps to the next' : 'a picked bar slides to the next'}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ reducedMotion })
    await installHubUxMock(page)
    await page.goto('/analytics')
    const card = page.locator('.hub-act[data-bench-chart-card]'), plot = card.locator(PLOT)
    await expect(plot).toBeVisible()
    await plot.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.waitForTimeout(800)
    const box = (await plot.boundingBox())!, y = box.y + box.height * 0.3
    await page.mouse.click(box.x + box.width * 0.3, y)
    await expect(card.locator('.spc-grip')).toHaveCount(2)
    await page.waitForTimeout(1200)
    await card.evaluate(el => {
      const seen: number[] = ((window as unknown as { seen: number[] }).seen = [])
      const read = () => {
        const x = Math.round(el.querySelector('.spc-frame')?.getBoundingClientRect().left ?? -1)
        if (seen.at(-1) !== x) seen.push(x)
        requestAnimationFrame(read)
      }
      read()
    })
    await page.mouse.click(box.x + box.width * 0.6, y)
    await page.waitForTimeout(1200)
    const places = await page.evaluate(() => (window as unknown as { seen: number[] }).seen.length)
    if (reducedMotion === 'reduce') {
      expect(places).toBe(2)
      expect(await card.evaluate(el => el.getAnimations({ subtree: true }).filter(a => (a.effect as KeyframeEffect).target?.closest('.spc, .hx-chart-navigator')).length)).toBe(0)
    } else expect(places).toBeGreaterThan(3)
  })
}

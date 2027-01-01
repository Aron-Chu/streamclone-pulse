import { expect, test, type Page } from './helpers/portalMockedTest'
import { switchOn } from './helpers/momentWatchMock'
import {
  assertNoUnexpected,
  buildMinutes,
  installPortalAcceptanceHarness,
  openAnalyticsSession,
  PORTAL_LOGIN,
  PORTAL_STREAM_ID,
  type PortalHarness,
} from './helpers/portalAcceptanceHarness'

// The three widgets under a live stream's graph, in a build with VITE_PUBLIC_CHANNEL_USUAL on. To run those,
// build and run with VITE_PUBLIC_CHANNEL_USUAL=on exported. Made-up numbers throughout.
const on = switchOn('VITE_PUBLIC_CHANNEL_USUAL')
const SHOTS = process.env.CHANNEL_USUAL_SHOTS
const USUAL = /\/channels\/xqc\/usual/
const MINUTES = 205
const widgets = (page: Page) => page.getByRole('region', { name: 'This stream against usual' })

const usual = {
  channel: PORTAL_LOGIN, state: 'ready', windowDays: 30, streams: 14, chatPerMinute: 60, slotMinutes: 10,
  slots: Array.from({ length: 24 }, (_, i) => ({ chatPerMinute: 48 + Math.min(i, 8) * 3, streams: 14 })),
}

/** A live stream of 3:25 with waves of chat, and no chat read from 1:00 to 1:30. */
async function openLive(page: Page, reply?: Parameters<PortalHarness['usual']['setFallback']>[0], hold?: Promise<void>) {
  const harness = await installPortalAcceptanceHarness(page)
  if (hold) await page.route(USUAL, async route => { await hold; await route.fallback() })
  const payload = buildMinutes({ count: MINUTES })
  const names = ['KEKW', 'Clap', 'Sadge', 'NODDERS', 'Pog', 'OMEGALUL', 'Clap']
  payload.minutes = payload.minutes
    .map((minute, m) => ({
      ...minute,
      chatCount: Math.round(62 + 26 * Math.sin(m / 13) + (m % 47 === 20 ? 130 : 0) + (m > 196 ? 45 : 0)),
      topEmotes: (minute.topEmotes as { name: string; count: number }[]).map(e => (e.name === names[Math.floor(m / 30)] ? { ...e, count: 200 } : e)),
    }))
    .filter((_, m) => m < 60 || m >= 90)
  harness.setMinutesPayload(payload)
  if (reply) harness.usual.setFallback(reply)
  await openAnalyticsSession(page)
  await expect(page.locator('[data-bench-plot]')).toBeVisible()
  return harness
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  const box = page.locator('.swg').or(page.locator('[data-bench-plot]')).last()
  await box.evaluate(el => el.scrollIntoView({ block: 'end' }))
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

test.describe('switched on', () => {
  test.skip(!on, 'needs a build with VITE_PUBLIC_CHANNEL_USUAL on')

  for (const width of [1440, 390, 320]) {
    test(`shows all three at ${width} px, from one read`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      const harness = await openLive(page, { kind: 'json', body: usual })
      const region = widgets(page)
      await expect(region).toBeVisible()
      await expect(region.locator('figcaption')).toHaveText(['Louder than usual', 'Busiest minute, each half hour', 'Ahead of usual'])
      await expect(region).toContainText('Usual is from 14 of this channel’s earlier streams, past 30 days.')
      await expect(region).toContainText('Minutes with no chat read are left out.')
      await expect(region.getByRole('button', { name: '1:00, no chat read' })).toBeDisabled()
      const boxes = await region.getByRole('button').evaluateAll(nodes => nodes.map(n => { const b = n.getBoundingClientRect(); return Math.min(b.width, b.height) }))
      expect(boxes).toHaveLength(7)
      expect(Math.min(...boxes)).toBeGreaterThanOrEqual(24)
      expect(await region.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      await shot(page, `on-${width}`)
      await harness.advancePoll(60_000)
      expect(harness.counter.matching(USUAL).map(url => new URL(url).search)).toEqual([`?exclude=${PORTAL_STREAM_ID}`])
      await assertNoUnexpected(harness)
    })
  }

  test('zooms the graph to a half hour from the keyboard, and compares any minute', async ({ page }) => {
    await openLive(page, { kind: 'json', body: usual })
    // Zoom out can act only once the graph is zoomed in.
    const zoomOut = page.getByRole('button', { name: 'Zoom out' }).first()
    await expect(zoomOut).toHaveAttribute('aria-disabled', 'true')
    await widgets(page).getByRole('button', { name: /^2:00, busiest minute/ }).press('Enter')
    await expect(zoomOut).not.toHaveAttribute('aria-disabled', 'true')
    const slider = widgets(page).getByRole('slider')
    const height = () => widgets(page).evaluate(el => el.getBoundingClientRect().height)
    const before = await height()
    await slider.press('PageDown')
    await expect(slider).toHaveAttribute('aria-valuetext', /usual at 2:5\d\. This stream/)
    expect(await height()).toBe(before) // the longer sentence moves nothing
    await shot(page, 'on-1440-keyboard')
  })

  test('holds the space of the widgets while the read is out', async ({ page }) => {
    let release!: () => void
    const harness = await openLive(page, { kind: 'json', body: usual }, new Promise(done => { release = done }))
    const height = () => page.locator('.swg').evaluate(el => el.getBoundingClientRect().height)
    await expect(page.locator('.swg-wait')).toHaveCount(1)
    const held = await height()
    release()
    await expect(widgets(page)).toBeVisible()
    expect(Math.abs(await height() - held)).toBeLessThanOrEqual(1)
    await assertNoUnexpected(harness)
  })

  for (const [why, reply] of [
    ['a 404', { kind: 'json', status: 404, body: { error: 'not_found' } }],
    ['too few streams', { kind: 'json', body: { channel: PORTAL_LOGIN, state: 'not_enough', windowDays: 30, streams: 1 } }],
  ] as const) {
    for (const width of [1440, 390]) {
      test(`shows none after ${why} at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        const harness = await openLive(page, { ...reply })
        await expect.poll(() => harness.counter.count(USUAL)).toBe(1)
        await expect(page.locator('.swg')).toHaveCount(0)
        await harness.advancePoll(60_000)
        expect(harness.counter.count(USUAL)).toBe(1)
        await expect(page.getByRole('alert')).toHaveCount(0)
        await shot(page, `absent-${why === 'a 404' ? '404' : 'not-enough'}-${width}`)
        await assertNoUnexpected(harness)
      })
    }
  }
})

test('switched off, it never asks and shows none', async ({ page }) => {
  test.skip(on, 'the build has VITE_PUBLIC_CHANNEL_USUAL on')
  const harness = await openLive(page, { kind: 'json', body: usual })
  await harness.advancePoll(60_000)
  expect(harness.counter.count(USUAL)).toBe(0)
  await expect(page.locator('.swg')).toHaveCount(0)
  await assertNoUnexpected(harness)
})

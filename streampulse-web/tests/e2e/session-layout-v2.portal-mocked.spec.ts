import { expect, test, type Page } from './helpers/portalMockedTest'
import {
  assertNoUnexpected,
  buildRecap,
  buildStreamRecord,
  installPortalAcceptanceHarness,
  openAnalyticsSession,
  PORTAL_LOGIN,
  PORTAL_STARTED_AT,
} from './helpers/portalAcceptanceHarness'

test.skip(!['on', '1'].includes(process.env.VITE_PUBLIC_SESSION_LAYOUT ?? ''), 'Session layout v2 only')
test.use({ contextOptions: { reducedMotion: 'reduce' } })

async function openWithHistory(page: Page) {
  const harness = await installPortalAcceptanceHarness(page)
  const older = Array.from({ length: 26 }, (_, index) => {
    const at = Date.parse(PORTAL_STARTED_AT) - (index + 1) * 86_400_000
    return buildStreamRecord({
      streamId: String(1000 + index),
      title: `Other broadcast ${index}`,
      startedAt: new Date(at).toISOString(),
      endedAt: new Date(at + 3_600_000).toISOString(),
    })
  })
  await page.route(/\/channels\/xqc\/streams(?:\?|$)/, route => route.fulfill({
    json: { channel: PORTAL_LOGIN, items: [buildStreamRecord(), ...older] },
  }))
  await openAnalyticsSession(page)
  await expect(page.locator('[data-session-layout="v2"] [data-stream-row-compact]')).toHaveCount(27)
  return harness
}

test('a long Streams panel scrolls inside the page without extending it past the footer', async ({ page }) => {
  const harness = await openWithHistory(page)
  const height = () => page.evaluate(() => document.documentElement.scrollHeight)
  const before = await height()
  await page.locator('[data-stream-list-expand]').click()
  const list = page.locator('.ssl-xp-sc')
  await expect(page.locator('[data-stream-list-collapse]')).toBeFocused()
  await list.evaluate(el => { el.scrollTop = 800 })
  expect(await list.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  expect(await height()).toBeLessThanOrEqual(before + 1)
  await assertNoUnexpected(harness)
})

test('keyboard focus avoids the covered chart, survives Escape and follows a stacked layout', async ({ page }) => {
  const harness = await openWithHistory(page)
  const expand = page.locator('[data-stream-list-expand]')
  const collapse = page.locator('[data-stream-list-collapse]')
  const chart = page.locator('[data-analytics-center-column]')
  await expand.press('Enter')
  await expect(collapse).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(chart.locator(':focus')).toHaveCount(0)
  await expect(chart).toHaveJSProperty('inert', true)
  await collapse.press('Escape')
  await expect(expand).toBeFocused()
  await expect(chart).toHaveJSProperty('inert', false)
  await expand.press('Enter')
  await expect(collapse).toBeFocused()
  await page.setViewportSize({ width: 1279, height: 900 })
  await expect(collapse).toHaveCount(0)
  const current = page.locator('[data-stream-row-compact][aria-current="page"]')
  await expect(current).toBeFocused()
  await expect(current).toBeInViewport()
  await expect(chart).toHaveJSProperty('inert', false)
  await assertNoUnexpected(harness)
})

test.describe('phone moment picks', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('each pick replaces the timestamp and unpinning removes it, including on reload', async ({ page }) => {
    const harness = await installPortalAcceptanceHarness(page)
    harness.setRecapPayload(buildRecap({
      topMoments: [240, 600].map((offsetSeconds, i) => ({
        offsetSeconds, chatCount: 120 - i * 10, score: 90 - i * 10, emoteCount: 60, viewerCount: 500,
      })),
    }))
    await openAnalyticsSession(page)
    const before = await page.evaluate(() => history.length)
    const first = page.locator('[data-moment-row][data-moment-offset="240"]').first()
    const second = page.locator('[data-moment-row][data-moment-offset="600"]').first()
    await first.tap()
    await expect(page).toHaveURL(/#t=240$/)
    await expect(page.locator('[data-selected-bar]')).toHaveAttribute('data-selected-bar', '240-300')
    await second.tap()
    await expect(page).toHaveURL(/#t=600$/)
    await expect(page.locator('[data-selected-bar]')).toHaveAttribute('data-selected-bar', '600-660')
    await page.getByRole('button', { name: 'Unpin minute' }).tap()
    await expect(second).toBeFocused()
    await expect(page).not.toHaveURL(/#t=/)
    expect(await page.evaluate(() => history.length)).toBe(before)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(first).toBeVisible()
    await expect(page.locator('[data-selected-bar]')).toHaveCount(0)
    await assertNoUnexpected(harness)
  })
})

test('shortcuts before the chart lead to Streams and Moments without traversing every row', async ({ page }) => {
  const harness = await openWithHistory(page)
  const streams = page.getByRole('button', { name: 'Skip to streams' })
  await streams.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-stream-list-expand]')).toBeFocused()
  await streams.focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Skip to moments' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'Moments' })).toBeFocused()
  await assertNoUnexpected(harness)
})

test('the game sequence keeps one row of space before live status arrives', async ({ page }) => {
  const harness = await installPortalAcceptanceHarness(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAnalyticsSession(page)
  const games = page.locator('[data-session-games]')
  await expect(games).toBeVisible()
  const sizes = await games.evaluate(node => {
    const header = node.closest('[data-session-header]')!
    const state = header.querySelector('[data-session-state]')
    const height = () => header.getBoundingClientRect().height
    const before = height()
    const value = state?.getAttribute('data-session-state')
    state?.removeAttribute('data-session-state')
    const pending = height()
    if (state && value) state.setAttribute('data-session-state', value)
    return { before, pending }
  })
  expect(sizes.pending).toBe(sizes.before)
  await assertNoUnexpected(harness)
})

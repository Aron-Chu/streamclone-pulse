import { expect, test, type Page } from './helpers/portalMockedTest'
import {
  assertNoUnexpected,
  buildStreamRecord,
  installPortalAcceptanceHarness,
  openAnalyticsSession,
  PORTAL_LOGIN,
  PORTAL_STARTED_AT,
} from './helpers/portalAcceptanceHarness'

test.skip(!['on', '1'].includes(process.env.VITE_PUBLIC_SESSION_LAYOUT ?? ''), 'Session layout v2 only')
test.use({ reducedMotion: 'reduce' })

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

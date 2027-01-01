import { test, expect } from '@playwright/test'
import { switchOn } from './helpers/momentWatchMock'
import { installPortalAcceptanceHarness, openAnalyticsSession } from './helpers/portalAcceptanceHarness'

for (const width of [390, 768, 1440, 1920]) test(`session controls stay consistent and contained at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await installPortalAcceptanceHarness(page)
  await openAnalyticsSession(page)
  // d3 toolbar (plan §1.6): the series seg's All replaces the old Overview button.
  // The session layout v2 has no such seg: the number cards above the graph pick one line, and Show all ends it.
  const sessionV2 = switchOn('VITE_PUBLIC_SESSION_LAYOUT')
  const overview = sessionV2
    ? page.getByRole('button', { name: /^Chat messages/ })
    : page.locator('[data-chart-focus-bar]').getByRole('button', { name: 'All', exact: true })
  const showAll = page.getByRole('button', { name: 'Chat only Show all', exact: true })
  if (sessionV2) {
    await expect(overview).toHaveAttribute('aria-pressed', 'false')
    await expect(showAll).toHaveCount(0)
    await overview.press('Enter')
    await expect(showAll).toBeVisible()
  }
  await expect(overview).toBeVisible()
  await expect(overview).toHaveAttribute('aria-pressed', 'true')
  expect(await overview.evaluate(el => getComputedStyle(el).textTransform)).toBe('none')
  expect(await overview.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgb(255, 255, 255)')
  await overview.focus()
  expect(await overview.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  if (sessionV2) {
    await showAll.press('Enter')
    await expect(showAll).toHaveCount(0)
    await expect(overview).toHaveAttribute('aria-pressed', 'false')
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await page.locator('.sc-analytics-console .animate-pulse').evaluateAll(elements => elements.every(el => getComputedStyle(el).animationName === 'none'))).toBe(true)
})

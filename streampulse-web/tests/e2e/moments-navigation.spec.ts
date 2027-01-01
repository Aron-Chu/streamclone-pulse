import { test, expect } from '@playwright/test'
import { installHubUxMock } from './helpers/hubUxMock'
import { answerTwitchLivePictures } from './helpers/twitchLivePictures'
import { installNewsroomMock } from './helpers/newsroomMock'

// Twitch's live pictures answer as offline here, so no card depends on a real channel being live.
test.beforeEach(async ({ page }) => { await answerTwitchLivePictures(page) })

/**
 * A time followed by a named zone: "3:30 AM UTC", "8:30 PM MST", "5:30 AM GMT+2". The row's
 * text runs straight into the offset ("MST0:01:00 into broadcast", or "MSTabout 0:01:00" when
 * only the minute is known, K1 11-13), so no word boundary.
 */
const OCCURRENCE_ZONE = /\d (AM|PM) (UTC|GMT[+-]\d{1,2}(:\d{2})?|[A-Z]{2,5})(?=about |[^A-Za-z]|$)/

test('Latest filters by game cover, with no Category menu, and keeps a working Saved shortlist', async ({ page }) => {
  await page.route('**/v1/**', route => route.fulfill({ json: {} }))
  await installHubUxMock(page)
  await page.goto('/analytics/moments?view=recent')
  await expect(page.getByRole('button', { name: 'Sessions', exact: true })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Occurrence window' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Browse categories' })).toHaveCount(0)
  // The game covers replaced the Category menu: one cover picks a game, All games clears it.
  await expect(page.getByRole('combobox', { name: 'Category', exact: true })).toHaveCount(0)
  const covers = page.getByRole('list', { name: 'Games, busiest first' })
  const all = covers.getByRole('button', { name: /^All games\. / })
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  const before = await page.locator('.moments-result').count()
  const game = covers.locator('button[data-game]').first()
  const name = (await game.getAttribute('data-game'))!
  await game.click()
  await expect(game).toHaveAttribute('aria-pressed', 'true')
  await expect(all).toHaveAttribute('aria-pressed', 'false')
  await expect(page).toHaveURL(new RegExp(`[?&]category=${encodeURIComponent(name).replace(/%20/g, '(%20|\\+)')}(&|$)`))
  await expect(page.locator('.moments-result').first()).toBeVisible()
  expect(await page.locator('.moments-result').count()).toBeLessThanOrEqual(before)
  await all.click()
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  await expect(page).not.toHaveURL(/[?&]category=/)
  await expect(page.locator('.moments-result')).toHaveCount(before)
  await page.locator('.moments-result').first().locator('.msc-picture').click()
  const selected = page.getByRole('region', { name: /^Selected moment: / })
  await expect(selected).toBeVisible()
  // In line, the card above the detail carries the occurrence time: its age, and the time itself on hover.
  const openRow = page.locator('.moments-result').first()
  await expect(openRow.locator('time')).toHaveAttribute('dateTime', /Z$/)
  await expect(openRow.locator('time')).toHaveAttribute('title', OCCURRENCE_ZONE)
  await expect(page.getByRole('button', { name: /Back to results/ })).toHaveCount(0)
  await selected.getByRole('button', { name: 'Close', exact: true }).click()
  await page.locator('.moments-result').first().getByRole('button', { name: /^Save / }).click()
  await expect(page.getByRole('region', { name: /^Selected moment: / })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Saved (1)', exact: true }).click()
  await expect(page.locator('.moments-result')).toHaveCount(1)
  await expect(page.getByRole('heading', { name: 'Saved moments', exact: true })).toBeVisible()
  await expect(page.locator('.moments-result').getByRole('link', { name: /View stream timeline/ })).toHaveAttribute('href', /returnTo=.*view%3Dsaved/)
})

test('tab switches retain each view’s filters and keep the tab row steady', async ({ page }) => {
  await page.route('**/v1/**', route => route.fulfill({ json: {} }))
  await installHubUxMock(page)
  await page.goto('/analytics/moments?view=recent&q=xqc&category=Minecraft&sort=oldest')
  await expect(page.locator('.moments-result')).toHaveCount(1)
  await page.locator('.moments-result').getByRole('button', { name: /^Save / }).click()
  // Reaching Save may scroll a tall card into view; the tab row is measured from the top.
  await page.evaluate(() => window.scrollTo(0, 0))
  const tabs = page.getByRole('navigation', { name: 'Moment views' })
  const initialTop = await tabs.evaluate(element => element.getBoundingClientRect().top)

  await page.getByRole('tab', { name: 'Saved (1)', exact: true }).click()
  await expect(page.locator('.moments-result')).toHaveCount(1)
  await expect(page).toHaveURL(/view=saved&q=xqc&category=Minecraft&sort=oldest/)
  await expect(page.getByRole('searchbox', { name: 'Find loaded moments' })).toHaveValue('xqc')
  await expect(page.getByRole('combobox', { name: 'Sort loaded results' })).toHaveText('Oldest first')
  expect(Math.abs(await tabs.evaluate(element => element.getBoundingClientRect().top) - initialTop)).toBeLessThan(1)

  // History is not a tab while ranked is not deployed; Latest keeps its own filters.
  await page.getByRole('tab', { name: 'Latest', exact: true }).click()
  await expect(page).toHaveURL(/view=recent&q=xqc&category=Minecraft&sort=oldest/)
  await page.getByRole('tab', { name: 'Saved (1)', exact: true }).click()
  await expect(page).toHaveURL(/view=saved&q=xqc&category=Minecraft&sort=oldest/)
})

test('Moment view tabs support roving keyboard focus and expose the selected panel', async ({ page }) => {
  await page.route('**/v1/**', route => route.fulfill({ json: {} }))
  await installHubUxMock(page)
  // History is the Day river now (28 Nov), with no tabs; Latest keeps its two.
  await page.goto('/analytics/moments?view=recent')
  const tabs = page.getByRole('tablist', { name: 'Moment views' })
  await expect(tabs.getByRole('tab')).toHaveCount(2)
  await expect(page.getByRole('contentinfo')).toBeVisible()
  const latest = tabs.getByRole('tab', { name: 'Latest' })
  await expect(latest).toHaveAttribute('aria-selected', 'true')
  await expect(latest).toHaveAttribute('tabindex', '0')
  const saved = tabs.getByRole('tab', { name: /^Saved/ })
  await expect(saved).toHaveAttribute('tabindex', '-1')
  await latest.focus()
  await latest.press('ArrowRight')
  await expect(saved).toBeFocused()
  await expect(saved).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/view=saved/)
  await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'moments-view-tab-saved')
  await saved.press('Home')
  await expect(latest).toBeFocused()
  await expect(latest).toHaveAttribute('aria-selected', 'true')
  await latest.press('End')
  await expect(saved).toBeFocused()
  await saved.press('ArrowRight')
  await expect(latest).toBeFocused()
})

test('Latest and Saved hide undeployed ranked views without an availability read; bookmarks keep their panel', async ({ page }, testInfo) => {
  await page.route('**/v1/**', route => route.fulfill({ json: {} }))
  await installHubUxMock(page)
  const availabilityReads: string[] = []
  await page.route(/\/v1\/public\/discovery\/ranked\/availability(?:\?.*)?$/, route => {
    availabilityReads.push(route.request().url())
    return route.fulfill({ status: 404, contentType: 'text/plain', body: '404 page not found\n' })
  })
  await page.goto('/analytics/moments?view=recent')
  const tabs = page.getByRole('tablist', { name: 'Moment views' }).getByRole('tab')
  await expect(page.locator('.moments-result').first()).toBeVisible()
  // Latest + Saved make no discovery read.
  expect(availabilityReads).toHaveLength(0)
  await expect(tabs).toHaveText(['Latest', /^Saved/])
  await expect(page.getByRole('link', { name: 'History', exact: true })).toHaveCount(0)
  await expect(page.locator('.moments-result').first().getByRole('link', { name: /^All .+ broadcasts$/ })).toHaveAttribute('href', /^\/analytics\/[a-z0-9_]+$/)
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath(`moments-two-tabs-${width}.png`) })
  }
  // Past the two seconds the removed availability check used to wait: neither view reads it.
  await tabs.filter({ hasText: /^Saved/ }).click()
  await page.waitForTimeout(2_500)
  expect(availabilityReads).toHaveLength(0)
  await expect(tabs).toHaveText(['Latest', /^Saved/])
  await page.goto('/analytics/moments?view=explore')
  await expect(page.getByText(/not deployed on this server/).first()).toBeVisible()
  await expect(tabs).toHaveText(['Explore', 'Latest', /^Saved/])
  await page.screenshot({ path: testInfo.outputPath('moments-bookmarked-explore.png') })
  await page.getByRole('link', { name: 'Browse Latest moments' }).first().click()
  await expect(tabs).toHaveText(['Latest', /^Saved/])
  // A History bookmark opens the Day river, which says the archive isn't here and offers Latest.
  await page.goto('/analytics/moments?view=history')
  await expect(page.locator('.mr-rr [role="status"]')).toHaveText('The big moments from past days aren’t here yet. These streams are ready to read.')
  await expect(tabs).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('moments-bookmarked-history.png') })
  await page.getByRole('navigation', { name: 'More activity' }).getByRole('link', { name: 'Latest moments' }).click()
  await expect(tabs).toHaveText(['Latest', /^Saved/])
})

test('saving a Moment keeps the control under the pointer', async ({ page }) => {
  await installHubUxMock(page)
  await page.goto('/analytics/moments?view=recent')
  const row = page.locator('.moments-result').first()
  const save = row.getByRole('button', { name: /^Save / })
  // A card is taller than the row was, so its Save can sit near the fold: bring it on
  // screen (once the card has settled) before taking where the pointer is.
  await save.scrollIntoViewIfNeeded()
  const before = await save.boundingBox()
  expect(before).not.toBeNull()
  const originalCenter = { x: before!.x + before!.width / 2, y: before!.y + before!.height / 2 }
  await save.click()
  const saved = row.getByRole('button', { name: /^Remove saved / })
  await expect(saved).toHaveAttribute('aria-pressed', 'true')
  const after = await saved.boundingBox()
  expect(Math.abs(after!.x - before!.x)).toBeLessThan(12)
  await page.mouse.click(originalCenter.x, originalCenter.y)
  await expect(row.getByRole('button', { name: /^Save / })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('region', { name: /^Selected moment: / })).toHaveCount(0)
})

test('legacy session links resolve the authoritative broadcast and keep exact offsets', async ({ page }) => {
  await page.route('**/v1/**', route => route.fulfill({ json: {} }))
  await installNewsroomMock(page)
  await page.goto('/analytics/moments?view=sessions&story=story-xqc&login=xqc&stream=s1&offset=120')
  await expect(page).toHaveURL(/\/analytics\/xqc\/s1\?returnTo=.*#t=120$/)
  await expect(page.getByRole('navigation', { name: 'Stream navigation' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Stream navigation' }).getByRole('link', { name: 'Latest moments' }))
    .toHaveAttribute('href', '/analytics/moments')
  await page.goto('/analytics/moments?view=sessions&story=missing')
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible()
  await expect(page).toHaveURL(/story=missing$/)
})

test('a History failure keeps the creator scope and offers Latest', async ({ page }) => {
  await page.route('**/v1/**', route => route.fulfill({ status: 503, json: { error: 'discovery_unavailable' } }))
  await page.goto('/analytics/moments?view=history&scope=creator&creator=forsen&year=2026')
  await expect(page.locator('.mr-notice b')).toHaveText('Past days aren’t here right now.')
  await expect(page).toHaveURL(/[?&]scope=creator/)
  await expect(page).toHaveURL(/[?&]creator=forsen/)
  await expect(page.locator('[data-mark]:not([data-mark="live"])')).toHaveCount(0)
  const notice = page.locator('.mr-notice')
  await expect(notice).toContainText('To see an older stream, search its streamer')
  await expect(page.getByRole('navigation', { name: 'More activity' }).getByRole('link', { name: 'Latest moments' })).toHaveAttribute('href', '/analytics/moments?view=recent')
})

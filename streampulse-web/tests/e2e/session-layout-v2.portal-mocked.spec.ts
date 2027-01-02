import { expect, test, type Page } from './helpers/portalMockedTest'
import {
  assertNoUnexpected,
  buildDetail,
  buildMinutes,
  buildRecap,
  buildStatus,
  buildStreamRecord,
  installPortalAcceptanceHarness,
  openAnalyticsSession,
  PORTAL_LOGIN,
  PORTAL_STARTED_AT,
  PORTAL_VOD_ID,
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
  await expect(page.locator('[data-session-layout="v2"] [data-stream-row-id]')).toHaveCount(27)
  return harness
}

test('the Streams list keeps its full rows: date, whole title and peak, the open stream filled with no line under it', async ({ page }) => {
  const harness = await openWithHistory(page)
  const rows = page.locator('[data-stream-row-id]')
  await expect(rows.nth(1).locator('.ssl-row-d')).toHaveText(/\S/)
  await expect(rows.nth(1).locator('[data-stream-row-title]')).toContainText('Other broadcast 0')
  await expect(rows.nth(1).locator('.ssl-row-pk')).toContainText('peak')
  const current = page.locator('[data-stream-row-id][aria-current="page"]')
  await expect(current).toHaveCount(1)
  const look = await current.evaluate(node => {
    const cs = getComputedStyle(node)
    const line = getComputedStyle(node, '::after')
    return { left: cs.borderLeftWidth, bottom: cs.borderBottomWidth, line: line.content, fill: getComputedStyle(node, '::before').backgroundColor }
  })
  expect(look.left).toBe('0px')
  expect(look.bottom).toBe('0px')
  expect(look.line).toBe('none')
  expect(look.fill).not.toBe('rgba(0, 0, 0, 0)')
  await assertNoUnexpected(harness)
})

test('a long Streams list scrolls inside its panel and the keyboard brings a far row into view', async ({ page }) => {
  const harness = await openWithHistory(page)
  const list = page.locator('[data-stream-list] .ssp-sl-sc')
  const height = () => page.evaluate(() => document.documentElement.scrollHeight)
  const before = await height()
  expect(await list.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)
  const last = page.locator('[data-stream-row-id]').last()
  await last.focus()
  await expect(last).toBeInViewport()
  expect(await list.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  expect(await height()).toBeLessThanOrEqual(before + 1)
  await assertNoUnexpected(harness)
})

/** The harness installs a fake clock: let React commit, then run frames and timers. */
async function settle(page: Page) {
  await page.waitForTimeout(50)
  const clock = page.clock as { runFor?: (ms: number) => Promise<void> }
  if (typeof clock.runFor === 'function') await clock.runFor(600)
}

test('the number cards are the chart’s switches: one press shows one line, Show all brings them back', async ({ page }) => {
  const harness = await installPortalAcceptanceHarness(page)
  harness.setMinutesPayload(buildMinutes({ count: 60, withEmotes: true }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAnalyticsSession(page)
  await expect(page.locator('[data-session-series-seg], [data-session-expand]')).toHaveCount(0)
  const chat = page.getByRole('button', { name: /^Chat messages/ })
  const all = page.locator('[data-session-show-all]')
  await expect(chat).toHaveAttribute('aria-pressed', 'false')
  await expect(all).toHaveCount(0)
  await chat.press('Enter')
  await expect(chat).toHaveAttribute('aria-pressed', 'true')
  await expect(all).toContainText('Show all')
  await expect(page.locator('[data-session-range-seg] button')).toHaveText(['15m', 'Full']) // an hour-long stream offers no window as long as itself
  await all.click()
  await expect(chat).toHaveAttribute('aria-pressed', 'false')
  await expect(all).toHaveCount(0)
  // Focus chart does what Expand did: the side columns leave, and come back.
  await page.getByRole('button', { name: 'Focus chart' }).click()
  await settle(page)
  await expect(page.locator('aside[data-analytics-stream-column]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Exit chart focus' }).click()
  await settle(page)
  await expect(page.locator('aside[data-analytics-stream-column]')).toHaveCount(1)
  await assertNoUnexpected(harness)
})

test('a click pins the very minute the readout names, and the card says the same time', async ({ page }) => {
  const harness = await installPortalAcceptanceHarness(page)
  harness.setMinutesPayload(buildMinutes({ count: 60, withEmotes: true }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAnalyticsSession(page)
  await settle(page)
  const plot = page.locator('[data-bench-plot]')
  await plot.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await settle(page)
  for (const fraction of [0.13, 0.5, 0.87]) {
    const box = (await plot.boundingBox())!
    const at = { x: box.x + box.width * fraction, y: box.y + box.height * 0.4 }
    await page.mouse.move(at.x, at.y)
    await settle(page)
    const clock = ((await page.locator('[data-session-readout]').textContent()) ?? '').match(/\d+:\d\d:\d\d/)?.[0]
    expect(clock).toBeTruthy()
    await page.mouse.click(at.x, at.y)
    await settle(page)
    const [h, m, s] = clock!.split(':').map(Number)
    const start = h! * 3600 + m! * 60 + s!
    const card = page.locator('[data-selected-moment-card]')
    await expect(card).toHaveAttribute('data-selected-bar', `${start}-${start + 60}`)
    await expect(card.getByRole('region', { name: `Selected minute: ${clock}` })).toBeVisible()
    await page.keyboard.press('Escape')
    await settle(page)
    await expect(card).toHaveCount(0)
  }
  await assertNoUnexpected(harness)
})

test('scrolled past the graph, the thin timeline stays at the top; back at the graph it goes', async ({ page }) => {
  const harness = await installPortalAcceptanceHarness(page)
  harness.setMinutesPayload(buildMinutes({ count: 60, withEmotes: true }))
  // Short, so this hour-long stream's page can scroll its graph away, and in one jump from above it.
  await page.setViewportSize({ width: 1440, height: 440 })
  await openAnalyticsSession(page)
  const pin = page.locator('[data-pinned-timeline]')
  await expect(pin).toHaveCount(0) // drawn the first time the graph scrolls away
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
  await expect(pin).toHaveAttribute('data-pinned-timeline', 'on')
  await expect(pin).toBeInViewport()
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await expect(pin).toHaveAttribute('data-pinned-timeline', 'off')
  await assertNoUnexpected(harness)
})

for (const height of [360, 440]) {
  test(`a long stream at 1440x${height}: End and the wheel both bring the thin timeline`, async ({ page }) => {
    const harness = await installPortalAcceptanceHarness(page)
    harness.setMinutesPayload(buildMinutes({ count: 60, withEmotes: true }))
    await page.setViewportSize({ width: 1440, height })
    await openAnalyticsSession(page)
    const pin = page.locator('[data-pinned-timeline]')
    await page.locator('[data-session-chart-stack] [data-bench-plot]').waitFor()
    const plotBottom = () => page.locator('[data-session-chart-stack] .spc-plot').evaluate(el => el.getBoundingClientRect().bottom)
    await page.keyboard.press('End')
    await expect(pin).toHaveAttribute('data-pinned-timeline', 'on')
    expect(await plotBottom()).toBeLessThanOrEqual(56)
    // Chromium drops a Home that lands on the last frame of End's own smooth scroll, so press it again if it did.
    await expect(async () => {
      await page.keyboard.press('Home')
      await expect(pin).toHaveAttribute('data-pinned-timeline', 'off', { timeout: 1_000 })
    }).toPass()
    await page.mouse.move(5, height - 5) // the page's edge, so the wheel scrolls and does not zoom the graph
    for (let turn = 0; turn < 12; turn += 1) await page.mouse.wheel(0, 400)
    await expect(pin).toHaveAttribute('data-pinned-timeline', 'on')
    await assertNoUnexpected(harness)
  })
}

test('a shared link with an impossible time picks no minute, after a reload and Back too', async ({ page }) => {
  const harness = await installPortalAcceptanceHarness(page)
  harness.setMinutesPayload(buildMinutes({ count: 60, withEmotes: true }))
  await openAnalyticsSession(page)
  const card = page.locator('[data-selected-moment-card]')
  const path = new URL(page.url()).pathname
  for (const bad of ['#t=-1', '#t=1e3', '#t=999999999999999999999999', '?offset=99999999']) {
    await page.goto(path + '#t=600')
    await expect(page.locator('[data-selected-bar]')).toHaveAttribute('data-selected-bar', '600-660')
    await page.goto(path + bad)
    await expect(page.locator('[data-bench-plot]')).toBeVisible()
    await expect(card).toHaveCount(0)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.locator('[data-bench-plot]')).toBeVisible()
    await expect(card).toHaveCount(0)
    expect(page.url().endsWith(bad)).toBe(true)
    await page.goBack()
    await expect(page.locator('[data-selected-bar]')).toHaveAttribute('data-selected-bar', '600-660')
  }
  await assertNoUnexpected(harness)
})

test('Top rated is a tab of its own, between Moments and Emotes', async ({ page }) => {
  const harness = await installPortalAcceptanceHarness(page)
  await openAnalyticsSession(page)
  await expect(page.getByRole('tab')).toHaveText(['Moments', 'Top rated', 'Emotes'])
  await page.getByRole('tab', { name: 'Top rated' }).click()
  await expect(page.getByRole('tab', { name: 'Top rated' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('[data-top-rated], [data-top-rated-empty]')).toHaveCount(1)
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
  await expect(page.locator('[data-stream-row-id][aria-current="page"]')).toBeFocused()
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

test('the busiest minute comes first in the numbers, and Watch it plays that minute (2A, 31 Dec)', async ({ page }) => {
  const harness = await installPortalAcceptanceHarness(page)
  // An ended stream whose replay is found and timed: a moment card offers Play here too.
  const replay = {
    state: 'ended',
    vodId: PORTAL_VOD_ID,
    vodAlignSeconds: 0,
    vodDurationSeconds: 7_200,
    vodTiming: { state: 'verified' },
    availability: { liveDvrState: 'ended', vodState: 'linked', vodId: PORTAL_VOD_ID, chartState: 'usable', chartUsable: true },
    stream: buildStreamRecord({ endedAt: '2026-07-26T04:00:00.000Z', vodId: PORTAL_VOD_ID }),
  }
  harness.detail.setFallback({ kind: 'json', body: buildDetail(replay) })
  harness.status.setFallback({ kind: 'json', body: buildStatus(replay) })
  await openAnalyticsSession(page)
  const row = page.locator('[data-session-stat-row]')
  const busiest = row.locator('> :first-child')
  await expect(busiest).toHaveAttribute('data-busiest-minute', /^\d+$/)
  await expect(busiest.locator('.ssl-busy-v')).toHaveText(/^(\d+h )?\d+m in$/)
  await expect(busiest.locator('.ssl-busy-s')).toHaveText(/^[\d,]+ chat/)
  await expect(page.locator('iframe[src*="player.twitch.tv"]')).toHaveCount(0)
  await busiest.getByRole('button', { name: /^Watch it: the busiest minute, / }).click()
  await settle(page)
  await expect(page.locator('iframe[src*="player.twitch.tv"]')).toHaveCount(1)
  // The only outside request is Twitch's player, at the minute the figure names.
  expect(harness.unexpected).toEqual([expect.stringMatching(new RegExp(`^https://player\\.twitch\\.tv/\\?video=v${PORTAL_VOD_ID}&time=23m0s&`))])
})

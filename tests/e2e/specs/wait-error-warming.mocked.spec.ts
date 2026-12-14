import { readFileSync } from 'node:fs'
import type { BrowserContext, Locator, Page, Route } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { assertNoUncaughtErrors, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/**
 * The panel's wait, error and Warming states (board :16411, ★1B Keeps trying,
 * ★2C In place): Still loading at 10 s, the outage card with the live poll's
 * own countdown, the paused strip over a chart, and Warming holding Top
 * moments' space at minutes 0, 3 and 5.
 */

const root = (page: Page) => page.locator('#streamclone-pulse-root')
const PULSE_CHANNEL = /\/v1\/extension\/pulse\/channels\/[^/?]+(?:\?|$)/

/** Answers the channel's pulse request with `body`; later routes win over the mock API's. */
async function routePulse(context: BrowserContext, answer: (route: Route) => Promise<void>): Promise<void> {
  await context.route(url => url.hostname === 'api.streampulse.stream' && PULSE_CHANNEL.test(url.pathname + url.search), answer)
}

const partial = JSON.parse(readFileSync(new URL('../fixtures/api/pulse-live-partial.json', import.meta.url), 'utf8'))

/**
 * The warming fixture with `minutes` completed minutes, ending at its current
 * offset. It joined late (tracking from 0:04:00, a two-line note); `fromStart`
 * tracks from the stream's start instead (a one-line note).
 */
function minutesPayload(minutes: number, peaks: unknown[] = [], fromStart = false): unknown {
  const now = partial.currentOffsetSeconds as number
  const rollups = Array.from({ length: minutes }, (_, i) => ({
    offsetSeconds: now - (minutes - 1 - i) * 60,
    chatCount: 12 + i * 9,
    totalEmoteCount: 3 + i * 2,
    sevenTvEmoteCount: 1,
    viewerCount: 80 + i * 4,
    topEmotes: [],
  }))
  if (!fromStart) return { ...partial, rollups, peaks }
  return {
    ...partial,
    rollups,
    peaks,
    coverageStartOffsetSeconds: 0,
    coverage: { ...partial.coverage, coverageStartOffsetSeconds: 0, trackedFromStart: true },
  }
}

const peak = (offsetSeconds: number, chatCount: number) => ({
  offsetSeconds,
  score: 60 + chatCount / 4,
  reasons: ['chat_spike'],
  reasonLabel: 'Peak chat',
  dominantSignal: 'chat',
  chatCount,
  emoteCount: Math.round(chatCount / 3),
  topEmotes: [],
})

/** Keeps a picture of a state for the board comparison (:16411). */
async function shot(target: Locator, name: string): Promise<void> {
  await target.screenshot({ path: test.info().outputPath(`${name}.png`), animations: 'disabled' })
}

/** Drops the worker's 45 s pulse cache, so the next open asks the API again. */
async function dropPulseCache(worker: { evaluate: (fn: () => Promise<void>) => Promise<void> }): Promise<void> {
  await worker.evaluate(() => chrome.storage.session.clear())
}

/** The Top moments island's box, and its header row's height. */
async function momentsBox(page: Page): Promise<{ height: number; title: number }> {
  const island = root(page).locator('.pulse-moments-island')
  await expect(island).toBeVisible()
  return island.evaluate(el => {
    const head = el.querySelector('.pulse-section-title-row')
    return {
      height: Math.round(el.getBoundingClientRect().height * 10) / 10,
      title: Math.round((head?.getBoundingClientRect().height ?? 0) * 10) / 10,
    }
  })
}

test.describe('wait, error and Warming states', () => {
  test('a slow load shows Still loading at 10 s with Try now, then the outage card at 30 s', async ({
    extension,
    prepare,
  }) => {
    test.setTimeout(90_000)
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    // Nothing comes back: the request hangs until the test ends.
    await routePulse(extension.context, () => new Promise<void>(() => {}))
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    const shown = Date.now()

    const slow = root(extension.page).locator('.pulse-slow')
    await expect(slow).toBeVisible({ timeout: 15_000 })
    expect(Date.now() - shown).toBeGreaterThan(7_000)
    await expect(slow).toHaveAttribute('role', 'status')
    await expect(slow).toContainText('Still loading')
    await expect(slow).toContainText('Taking longer than usual.')
    const tryNow = slow.getByRole('button', { name: 'Try now', exact: true })
    await expect(tryNow).toHaveClass(/pulse-secondary-btn/)
    // The "Loading Pulse" card gives way to the row; inside chat the skeleton stays under it.
    await expect(root(extension.page).locator('.pulse-state-block')).toHaveCount(0)
    await expect(root(extension.page).locator('.pulse-skel-status')).toBeHidden()
    await shot(root(extension.page).locator('.pulse-panel-body, .pulse-shell').first(), 'slow-10s')

    // Try now answers at once and restarts the 10 s and 30 s clocks.
    await tryNow.click()
    await expect(slow.getByRole('button', { name: 'Trying…' })).toHaveAttribute('aria-busy', 'true')

    const card = root(extension.page).locator('.pulse-error-block')
    await expect(card).toBeVisible({ timeout: 45_000 })
    await expect(card.getByRole('alert')).toContainText('StreamPulse isn’t answering')
    await expect(card).toContainText('Chat and the stream aren’t affected.')
    const title = card.locator('.pulse-error-title')
    await expect(title).toHaveCSS('font-size', '15px')
    await expect(title).not.toHaveCSS('color', 'rgb(248, 113, 113)')
  })

  test('an outage card counts down to the live poll’s own next try, with Status and Try now', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'api-500', twitchKind: 'live', storage: { sidebarTab: 'pulse' } })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const card = root(extension.page).locator('.pulse-error-block')
    await expect(card.getByRole('alert')).toContainText('StreamPulse isn’t answering')
    const countdown = card.locator('.pulse-retry-in')
    await expect(countdown).toContainText(/Trying again in \d+ s/, { timeout: 15_000 })
    // The live poll's own backoff, never a second timer: 30, 60 or 120 s (±15%)
    // after one, two or three failures, so never the board's 20 s.
    const first = Number((await countdown.locator('b').textContent()) ?? 0)
    test.info().annotations.push({ type: 'first-countdown', description: String(first) })
    expect([[1, 35], [36, 69], [70, 138]].some(([lo, hi]) => first >= lo && first <= hi)).toBe(true)
    await expect.poll(async () => Number((await countdown.locator('b').textContent()) ?? 0), { timeout: 5_000 })
      .toBeLessThan(first)
    // The countdown sits outside the alert, so it isn't read out every second.
    await expect(card.getByRole('alert').locator('.pulse-retry-in')).toHaveCount(0)
    await expect(countdown.locator('.pulse-retry-bar > i')).toHaveCount(1)
    const status = countdown.getByRole('link', { name: /Status/ })
    await expect(status).toHaveAttribute('href', /\/status$/)
    await expect(status).toHaveAttribute('target', '_blank')

    await expect(card.getByRole('button', { name: 'Try now', exact: true })).toHaveClass(/pulse-secondary-btn/)
    await expect(card.getByRole('button', { name: 'Back to chat', exact: true })).toHaveClass(/pulse-quiet-btn/)
    await shot(card, 'outage-card')
    assertNoUncaughtErrors(evidence)
  })

  test('a refresh that fails over a chart pauses live updates and keeps the chart', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'helix-off', twitchKind: 'live' })
    // The Full-window refresh answers with a body the worker rejects.
    await extension.context.route(
      'https://api.streampulse.stream/v1/extension/pulse/streams/**',
      route => route.fulfill({ json: {} }),
    )
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const strip = root(extension.page).locator('.pulse-refresh-error')
    await expect(strip).toBeVisible()
    const line = strip.locator('p[role="status"]')
    await expect(line).toContainText(/^Live updates paused · showing \d{1,2}:\d{2}/)
    await expect(line).toHaveAttribute('data-i', 'p')
    await expect(strip.getByRole('button', { name: /Try now|Trying…/ })).toHaveClass(/pulse-quiet-btn/)
    // Unknown, not "Not recorded": the chart on screen stays as it was.
    await expect(root(extension.page).locator('svg').first()).toBeVisible()
    await expect(root(extension.page)).not.toContainText('Not recorded since')
    await shot(strip, 'refresh-paused')
    assertNoUncaughtErrors(evidence)
  })

  test('Warming holds Top moments’ space at minutes 0, 3 and 5, with no jump', async ({
    extension,
    prepare,
  }) => {
    test.setTimeout(120_000)
    await prepare({ scenario: 'live-partial', twitchKind: 'live' })
    const boxes: Record<string, { height: number; title: number }> = {}
    let body: unknown = minutesPayload(0)
    await routePulse(extension.context, route => route.fulfill({ json: body }))

    // Minute 0 tracks from the start (a one-line note), minute 3 joined late (two lines).
    for (const [minute, left] of [[0, 5], [3, 2]] as const) {
      body = minutesPayload(minute, [], minute === 0)
      await dropPulseCache(extension.serviceWorker)
      await openTwitchChannel(extension.page)
      await waitForPulseRoot(extension.page)
      const island = root(extension.page).locator('.pulse-moments-island')
      await expect(island.locator('.pulse-wm-n')).toHaveText(`${left} min to go`)
      await expect(island.locator('.pulse-wm-n')).toHaveAttribute('role', 'status')
      await expect(island).toContainText('Top moments')
      await expect(island.locator('.pulse-wm-tx')).toHaveText(
        minute === 0 ? 'Opens after 5 minutes of chat.' : 'Tracking from 0:04:00 in. Opens after 5 minutes of chat.',
      )
      await expect(island.locator('.pulse-wm-ticks > .f')).toHaveCount(minute)
      await expect(island.locator('.pulse-wm-ticks > .c')).toHaveCount(1)
      await expect(island.locator('.pulse-wm-rows > i')).toHaveCount(2)
      boxes[minute] = await momentsBox(extension.page)
      await shot(island, `warming-${minute}`)
    }

    // Minute 5: three moments land in the same space.
    body = minutesPayload(5, [peak(360, 60), peak(480, 140), peak(600, 90)])
    await dropPulseCache(extension.serviceWorker)
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    const island = root(extension.page).locator('.pulse-moments-island')
    await expect(island.locator('.pulse-wm-n')).toHaveCount(0)
    await expect(island.locator('.pulse-mr')).toHaveCount(3)
    boxes[5] = await momentsBox(extension.page)
    await shot(island, 'warming-5')

    test.info().annotations.push({ type: 'boxes', description: JSON.stringify(boxes) })
    expect(boxes[0].title).toBeGreaterThan(0)
    expect(Math.abs(boxes[3].height - boxes[0].height)).toBeLessThanOrEqual(1)
    // Minute 5 adds the sort menu and My Moments to the header. Where they don't fit beside the
    // title (a narrow panel, or CI's wider font without Inter) they move below it by design, so
    // the space Warming holds is compared under the header.
    const below = (box: { height: number; title: number }) => box.height - box.title
    expect(Math.abs(below(boxes[5]) - below(boxes[3]))).toBeLessThanOrEqual(1)
  })
})

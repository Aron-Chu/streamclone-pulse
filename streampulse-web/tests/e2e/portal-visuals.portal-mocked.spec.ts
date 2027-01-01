import { expect, test, type Locator } from './helpers/portalMockedTest'
import { laneBarCount } from './helpers/laneBars'
import {
  assertEmotePlotLines,
  assertNoUnexpected,
  buildDetail,
  buildEmotes30d,
  buildMinutes,
  buildStatus,
  buildStreamRecord,
  buildSummary,
  installPortalAcceptanceHarness,
  loadXqcGames,
  openAnalyticsSession,
  openEmotesRail,
  plotSessionEmotes,
  PORTAL_VOD_ID,
  PORTAL_STARTED_AT,
  SIX_SESSION_EMOTE_KEYS,
} from './helpers/portalAcceptanceHarness'
import { switchOn } from './helpers/momentWatchMock'

const ENDED_AT = '2026-07-26T04:00:00.000Z'
const ENDED_VOD_DURATION_SECONDS = Math.floor(
  (Date.parse(ENDED_AT) - Date.parse(PORTAL_STARTED_AT)) / 1_000,
)

async function assertNonBlankScreenshot(page: import('@playwright/test').Page, name: string) {
  // Semantic checks may scroll scenario content into view on narrow screens.
  // Keep the original viewport snapshot anchored to the page top; the
  // scenario-region snapshots below cover content farther down the page.
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  const shot = await page.screenshot({ fullPage: false })
  expect(shot.byteLength).toBeGreaterThan(5_000)
  await expect(page).toHaveScreenshot(name, {
    maxDiffPixelRatio: 0.04,
    animations: 'disabled',
  })
}

/**
 * The chart header (readout and games strip) plus the timeline toolbar and the
 * top of the plot. At 1440px the full-viewport shot stops above the plot, so
 * controls drifting back over the plot would stay under the 4% tolerance
 * there; in this crop they fill the frame. The zoom controls live in the
 * shared navigator under the plot.
 */
async function assertChartTopScreenshot(page: import('@playwright/test').Page, name: string) {
  const row = page.locator('[data-chart-header-block]')
  const stack = page.locator('[data-session-chart-stack]')
  await expect(row).toBeVisible()
  await expect(page.locator('[data-chart-viewport-controls]')).toHaveCount(0)
  // Centre the header: below the sticky site header, with room for the crop.
  await row.evaluate(element => element.scrollIntoView({ block: 'center' }))
  await page.mouse.move(0, 0)
  const rowBox = await row.boundingBox()
  const stackBox = await stack.boundingBox()
  if (!rowBox || !stackBox) throw new Error('chart header or plot is not laid out')
  // The header must sit wholly above the plot before the crop is worth comparing.
  expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(stackBox.y + 1)
  const left = Math.max(0, Math.min(rowBox.x, stackBox.x) - 8)
  const right = Math.max(rowBox.x + rowBox.width, stackBox.x + stackBox.width) + 8
  await expect(page).toHaveScreenshot(name, {
    clip: { x: left, y: rowBox.y, width: right - left, height: stackBox.y + 240 - rowBox.y },
    maxDiffPixelRatio: 0.04,
    animations: 'disabled',
  })
}

async function assertScenarioRegionScreenshot(region: Locator, name: string) {
  await expect(region).toBeVisible()
  await expect(region).toHaveScreenshot(name, {
    maxDiffPixelRatio: 0.04,
    animations: 'disabled',
  })
}

test.describe('portal responsive visuals (mocked)', () => {
  // The committed pictures are the shipped layout, as CI builds it. Layout v2 is checked by session-layout-v2.
  test.skip(switchOn('VITE_PUBLIC_SESSION_LAYOUT'), 'the committed pictures are of the layout with the switch off')
  for (const viewport of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'narrow', width: 390, height: 844 },
  ] as const) {
    test.describe(viewport.name, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height } })

      test(`G: live snapshot (${viewport.name})`, async ({ page }) => {
        const harness = await installPortalAcceptanceHarness(page)
        harness.setMinutesPayload(buildMinutes({ count: 24, withEmotes: true }))
        await openAnalyticsSession(page)
        const chart = page.getByRole('region', { name: 'Session activity chart' })
        await expect(chart.locator('svg[aria-label="Analytics timeline chart"]')).toBeVisible({ timeout: 25_000 })
        // The chat lane: one bar per measured minute.
        await expect.poll(() => laneBarCount(chart.locator('g[data-lane="chat"] path.spc-barline'))).toBe(24)
        await assertNonBlankScreenshot(page, `portal-live-${viewport.name}.png`)
        if (viewport.name === 'narrow') {
          await assertScenarioRegionScreenshot(
            page.locator('[data-analytics-center-column]'),
            'portal-live-narrow-center.png',
          )
        } else {
          await assertChartTopScreenshot(page, 'portal-live-desktop-chart-top.png')
        }
        await assertNoUnexpected(harness)
      })

      test(`G: ended/resolving snapshot (${viewport.name})`, async ({ page }) => {
        const harness = await installPortalAcceptanceHarness(page)
        harness.setMinutesPayload(buildMinutes({ count: 24 }))
        harness.detail.setFallback({
          kind: 'json',
          body: buildDetail({
            state: 'ended',
            availability: { liveDvrState: 'ended', vodState: 'resolving', chartState: 'usable', chartUsable: true },
            stream: buildStreamRecord({ endedAt: ENDED_AT, currentViewers: 0 }),
          }),
        })
        harness.status.setFallback({
          kind: 'json',
          body: buildStatus({
            state: 'ended',
            vodId: '',
            vodTiming: { state: 'unavailable' },
            availability: { liveDvrState: 'ended', vodState: 'resolving', chartState: 'usable' },
          }),
        })
        await openAnalyticsSession(page)
        await expect(page.locator('[data-session-vod-line]')).toHaveText('No VOD linked yet.', { timeout: 20_000 })
        await assertNonBlankScreenshot(page, `portal-resolving-${viewport.name}.png`)
        if (viewport.name === 'narrow') {
          await assertScenarioRegionScreenshot(
            page.locator('[data-analytics-center-column]'),
            'portal-resolving-narrow-center.png',
          )
        }
        await assertNoUnexpected(harness)
      })

      test(`G: linked VOD snapshot (${viewport.name})`, async ({ page }) => {
        const harness = await installPortalAcceptanceHarness(page)
        harness.setMinutesPayload(buildMinutes({ count: 24 }))
        harness.detail.setFallback({
          kind: 'json',
          body: buildDetail({
            state: 'ended',
            vodId: PORTAL_VOD_ID,
            vodAlignSeconds: 0,
            vodDurationSeconds: ENDED_VOD_DURATION_SECONDS,
            vodTiming: { state: 'verified' },
            availability: {
              liveDvrState: 'ended',
              vodState: 'linked',
              vodId: PORTAL_VOD_ID,
              chartState: 'usable',
              chartUsable: true,
            },
            stream: buildStreamRecord({
              endedAt: ENDED_AT,
              vodId: PORTAL_VOD_ID,
              currentViewers: 0,
            }),
          }),
        })
        harness.status.setFallback({
          kind: 'json',
          body: buildStatus({
            state: 'ended',
            vodId: PORTAL_VOD_ID,
            vodAlignSeconds: 0,
            vodDurationSeconds: ENDED_VOD_DURATION_SECONDS,
            vodTiming: { state: 'verified' },
            availability: {
              liveDvrState: 'ended',
              vodState: 'linked',
              vodId: PORTAL_VOD_ID,
              chartState: 'usable',
            },
          }),
        })
        await openAnalyticsSession(page)
        // The meta line's "Watch VOD" opens the linked archive.
        const watchVod = page.locator('[data-session-watch-vod]')
        await expect(watchVod).toBeVisible({ timeout: 20_000 })
        await expect(watchVod).toHaveAttribute('href', `https://www.twitch.tv/videos/${PORTAL_VOD_ID}`)
        await assertNonBlankScreenshot(page, `portal-linked-vod-${viewport.name}.png`)
        if (viewport.name === 'narrow') {
          await assertScenarioRegionScreenshot(
            page.locator('[data-analytics-center-column]'),
            'portal-linked-vod-narrow-center.png',
          )
        }
        await assertNoUnexpected(harness)
      })

      test(`G: request failure snapshot (${viewport.name})`, async ({ page }) => {
        const harness = await installPortalAcceptanceHarness(page)
        harness.setMinutesPayload(buildMinutes({ count: 20 }))
        harness.detail.setFallback({
          kind: 'json',
          body: buildDetail({
            state: 'ended',
            vodId: '',
            vodTiming: { state: 'unavailable' },
            availability: {
              liveDvrState: 'ended',
              vodState: 'request_failed',
              vodMessage: 'Helix timeout',
              chartState: 'usable',
              chartUsable: true,
            },
          }),
        })
        harness.status.setFallback({
          kind: 'json',
          body: buildStatus({
            state: 'ended',
            vodId: '',
            vodTiming: { state: 'unavailable' },
            availability: {
              liveDvrState: 'ended',
              vodState: 'request_failed',
              vodMessage: 'Helix timeout',
              chartState: 'usable',
            },
          }),
        })
        await openAnalyticsSession(page)
        await expect(page.getByText(/VOD lookup failed/i).first()).toBeVisible({ timeout: 20_000 })
        await assertNonBlankScreenshot(page, `portal-request-failed-${viewport.name}.png`)
        if (viewport.name === 'narrow') {
          await assertScenarioRegionScreenshot(
            page.locator('[data-analytics-center-column]'),
            'portal-request-failed-narrow-center.png',
          )
        }
        await assertNoUnexpected(harness)
      })

      test(`G: multi-game timeline snapshot (${viewport.name})`, async ({ page }) => {
        const harness = await installPortalAcceptanceHarness(page)
        const games = loadXqcGames()
        const lastStart = Number(games[games.length - 1].offsetSeconds)
        const sampleOffsets = [0, 60, 15437, 21617, 32237, lastStart, lastStart + 60]
        const minutes = buildMinutes({ count: 2, withEmotes: false })
        minutes.minutes = sampleOffsets.map((offsetSeconds, i) => ({
          offsetSeconds,
          viewerAvg: 10_000 + i,
          viewerMax: 10_100 + i,
          viewerLatest: 10_050 + i,
          viewerSamples: 2,
          chatCount: 30 + i,
          totalEmoteCount: 10,
          seventvEmoteCount: 4,
          topEmotes: [],
        }))
        harness.setMinutesPayload(minutes)
        harness.setGamesPayload(games)
        await openAnalyticsSession(page)
        await expect(page.getByLabel('Games played').first()).toBeVisible({ timeout: 25_000 })
        await assertNonBlankScreenshot(page, `portal-games-${viewport.name}.png`)
        if (viewport.name === 'narrow') {
          await assertScenarioRegionScreenshot(
            page.locator('[data-analytics-center-column]'),
            'portal-games-narrow-center.png',
          )
        }
        await assertNoUnexpected(harness)
      })

      test(`G: six-emote selection snapshot (${viewport.name})`, async ({ page }) => {
        const harness = await installPortalAcceptanceHarness(page)
        harness.setMinutesPayload(buildMinutes({ count: 30, withEmotes: true }))
        harness.setSummaryPayload(buildSummary())
        harness.setEmotes30dPayload(buildEmotes30d())
        harness.detail.setFallback({
          kind: 'json',
          body: buildDetail({
            state: 'ended',
            vodId: '',
            vodTiming: { state: 'unavailable' },
            availability: { liveDvrState: 'ended', vodState: 'unavailable', chartState: 'usable', chartUsable: true },
          }),
        })
        harness.status.setFallback({
          kind: 'json',
          body: buildStatus({
            state: 'ended',
            vodId: '',
            vodTiming: { state: 'unavailable' },
            availability: { liveDvrState: 'ended', vodState: 'unavailable', chartState: 'usable' },
          }),
        })
        await openAnalyticsSession(page)
        await openEmotesRail(page)
        await plotSessionEmotes(page, SIX_SESSION_EMOTE_KEYS)
        await assertEmotePlotLines(page, 6)
        // Park the pointer off the page: the last click would otherwise leave a
        // control mid-hover wherever the scrolled screenshot puts it.
        await page.mouse.move(-1, -1)
        await assertNonBlankScreenshot(page, `portal-six-emotes-${viewport.name}.png`)
        if (viewport.name === 'narrow') {
          await assertScenarioRegionScreenshot(
            page.locator('[data-analytics-center-column]'),
            'portal-six-emotes-narrow-center.png',
          )
          await assertScenarioRegionScreenshot(
            page.locator('[data-session-details-tabs]'),
            'portal-six-emotes-narrow-details.png',
          )
        }
        await assertNoUnexpected(harness)
      })

      test(`G: unavailable emote series snapshot (${viewport.name})`, async ({ page }) => {
        const harness = await installPortalAcceptanceHarness(page)
        harness.setMinutesPayload(buildMinutes({ count: 12, withEmotes: false }))
        harness.setSummaryPayload(buildSummary({ topEmotes: [] }))
        harness.setEmotes30dPayload(buildEmotes30d({ topEmotes: [] }))
        harness.detail.setFallback({
          kind: 'json',
          body: buildDetail({
            state: 'ended',
            vodId: '',
            vodTiming: { state: 'unavailable' },
            availability: { liveDvrState: 'ended', vodState: 'unavailable', chartState: 'usable', chartUsable: true },
          }),
        })
        harness.status.setFallback({
          kind: 'json',
          body: buildStatus({
            state: 'ended',
            vodId: '',
            vodTiming: { state: 'unavailable' },
            availability: { liveDvrState: 'ended', vodState: 'unavailable', chartState: 'usable' },
          }),
        })
        await openAnalyticsSession(page)
        await openEmotesRail(page)
        await expect(page.getByText('No emotes counted')).toBeVisible({ timeout: 20_000 })
        await expect(page.getByText(/Collected chat has not matched known emotes/i)).toBeVisible()
        await assertNonBlankScreenshot(page, `portal-emotes-unavailable-${viewport.name}.png`)
        if (viewport.name === 'narrow') {
          await assertScenarioRegionScreenshot(
            page.locator('[data-session-details-tabs]'),
            'portal-emotes-unavailable-narrow-details.png',
          )
        }
        await assertNoUnexpected(harness)
      })
    })
  }
})

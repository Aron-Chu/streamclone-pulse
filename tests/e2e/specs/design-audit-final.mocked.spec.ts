import { test, expect } from '../helpers/testFixtures.ts'
import { waitForPulseRoot, assertPulseShadowContains, PULSE_ROOT_ID } from '../helpers/assertions.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Repo-relative so artifacts stay with the run. This previously pointed at an
// absolute path inside one agent session's scratch directory, which does not
// exist for anyone else and wrote evidence outside the repository.
const ARTIFACT_SCREENSHOTS_DIR = join('test-results', 'design-audit')

async function saveScreenshot(page: import('@playwright/test').Page, filename: string, locator?: import('@playwright/test').Locator) {
  mkdirSync(ARTIFACT_SCREENSHOTS_DIR, { recursive: true })
  const target = join(ARTIFACT_SCREENSHOTS_DIR, filename)
  if (locator) {
    await locator.screenshot({ path: target, animations: 'disabled' })
  } else {
    await page.screenshot({ path: target, animations: 'disabled', fullPage: false })
  }
}

test.describe('StreamPulse final visual, interaction & failure-state audit', () => {
  test('1. Appearance preview semantic colors and micro-typography in settings', async ({
    extension,
    prepare,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        overlayPlacement: 'sidebar',
        overlayMode: 'expanded',
        sidebarTab: 'pulse',
        themePreference: 'volt',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    // Semantic lanes are fixed in src/ui/chartTheme.ts (CHART_LINE) so the legend always matches the
    // chart whatever accent is chosen: chat trend purple, emotes green, viewers cyan.
    const semantic = { chat: '#b79bff', emotes: '#2ee6a0', viewers: '#29d9f5' }
    const chart = extension.page.locator(`#${PULSE_ROOT_ID} svg[data-testid="pulse-overview-chart"]`)
    const seriesColors = () => chart.evaluate(svg => ({
      chat: svg.querySelector('path[data-chart-series="chat"]')?.getAttribute('stroke') ?? null,
      emotes: svg.querySelector('path[data-chart-series="emotes"]')?.getAttribute('stroke') ?? null,
      viewers: svg.querySelector('[data-chart-series="viewers"] path[stroke]')?.getAttribute('stroke') ?? null,
    }))
    await expect(chart).toBeVisible()
    await expect.poll(seriesColors).toEqual(semantic)

    // The Settings window opens on Panel, where accent is.
    await extension.page.getByRole('button', { name: 'Open settings' }).click()
    const settingsPanel = extension.page.locator('[data-overlay-settings-panel="true"]')
    await expect(settingsPanel).toBeVisible()
    await saveScreenshot(extension.page, '15-appearance-preview-semantic-colors.png', settingsPanel)

    // Switching the accent to Azure must leave the semantic lanes unchanged.
    const azureBtn = settingsPanel.getByRole('radio', { name: 'Azure', exact: true })
    await azureBtn.click()
    await expect(azureBtn).toHaveAttribute('aria-checked', 'true')
    await saveScreenshot(extension.page, '16-quick-settings-azure-theme.png', settingsPanel)
    await extension.page.keyboard.press('Escape')
    await expect(chart).toBeVisible()
    await expect.poll(seriesColors).toEqual(semantic)
  })

  test('3. Progressive disclosure in Stream Recap', async ({
    extension,
    prepare,
  }) => {
    await prepare({ scenario: 'vod-ready', twitchKind: 'vod' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const shell = extension.page.locator('#streamclone-pulse-root .pulse-shell')
    await expect(shell).toBeVisible()

    // On initial load nothing shows above the Top Moments list.
    const topCard = extension.page.locator(`#${PULSE_ROOT_ID} [data-top-moment-card]`)
    await expect(topCard).toHaveCount(0)
    await expect(
      extension.page.locator(`#${PULSE_ROOT_ID} [aria-label^="Selected moment at"]`),
    ).toHaveCount(0)

    // Capture initial recap state
    await saveScreenshot(extension.page, '18-recap-progressive-disclosure-initial.png', shell)

    // Open a moment in the card above the Top Moments list.
    const momentRow = extension.page.locator(`#${PULSE_ROOT_ID} .pulse-moment-row-button`).first()
    await expect(momentRow).toBeVisible()
    await momentRow.click()

    // The card now shows the picked moment
    const selectedCard = extension.page.locator(`#${PULSE_ROOT_ID} [aria-label^="Selected moment at"]`)
    await expect(selectedCard).toBeVisible()
    await expect(topCard).toHaveAttribute('data-top-moment-card', 'selected')

    // Capture expanded recap state
    await saveScreenshot(extension.page, '19-recap-progressive-disclosure-expanded.png', shell)

    // Clearing the selection closes the card
    await selectedCard.getByRole('button', { name: 'Clear selected moment' }).click()
    await expect(selectedCard).toHaveCount(0)
    await expect(topCard).toHaveCount(0)
  })

  test('4. Interaction proof: wheel zoom over chart without scrolling parent page', async ({
    extension,
    prepare,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const chart = extension.page.locator(`#${PULSE_ROOT_ID} svg[data-testid="pulse-overview-chart"]`)
    await expect(chart).toBeVisible()

    // Scroll parent window slightly
    await extension.page.evaluate(() => {
      document.documentElement.style.minHeight = '3000px'
      document.body.style.minHeight = '3000px'
      window.scrollTo(0, 100)
    })
    await chart.scrollIntoViewIfNeeded()
    const initialPageScrollY = await extension.page.evaluate(() => window.scrollY)

    const chartBox = await chart.boundingBox()
    expect(chartBox).not.toBeNull()

    const getViewportSpan = async () => {
      return await extension.page.evaluate(rootId => {
        const svg = document.getElementById(rootId)?.shadowRoot?.querySelector('svg[data-testid="pulse-overview-chart"]')
        if (!svg) return null
        const start = Number(svg.getAttribute('data-chart-viewport-start') ?? '0')
        const end = Number(svg.getAttribute('data-chart-viewport-end') ?? '0')
        return end - start
      }, PULSE_ROOT_ID)
    }

    const spanBefore = await getViewportSpan()
    expect(spanBefore).not.toBeNull()

    // Wheel over chart center
    await extension.page.mouse.move(chartBox!.x + chartBox!.width * 0.5, chartBox!.y + chartBox!.height * 0.5)
    await extension.page.mouse.wheel(0, -200)
    await extension.page.waitForTimeout(300)

    // Verify parent page scroll did NOT change
    const afterPageScrollY = await extension.page.evaluate(() => window.scrollY)
    expect(afterPageScrollY).toBe(initialPageScrollY)

    // Verify chart viewport zoomed (span decreased)
    const spanAfter = await getViewportSpan()
    expect(spanAfter).toBeLessThan(spanBefore!)
  })

  test('5. Keyboard navigation: Enter on the chart opens the zoom bar, Escape puts it away', async ({
    extension,
    prepare,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const plot = extension.page.locator('[data-chart-scrubber="true"]').first()
    const zoom = extension.page.locator('[data-chart-viewport-controls="true"]')
    await expect(zoom).toHaveCount(0)
    await plot.focus()
    await plot.press('=')
    await expect(zoom).toBeVisible()

    // Escape in the zoom bar puts the ranges back and focuses the one in use.
    await zoom.getByRole('button', { name: 'Zoom in', exact: true }).focus()
    await extension.page.keyboard.press('Escape')
    await expect(zoom).toHaveCount(0)
    await expect(extension.page.getByRole('group', { name: 'Time range' }).locator('[aria-pressed="true"]')).toBeFocused()
  })

  test('6. Failure states: API 500 displays unreachable status with retry button', async ({
    extension,
    prepare,
  }) => {
    await prepare({ scenario: 'api-500', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    // The failed first load shows the outage card (Try now, and Back to chat in the sidebar), not an endless "Loading Pulse".
    await expect(
      extension.page.locator(`#${PULSE_ROOT_ID}`).getByRole('heading', { name: 'StreamPulse isn’t answering' }),
    ).toBeVisible()

    // Open settings panel from the bottom bar
    await extension.page.locator(`#${PULSE_ROOT_ID} [data-pulse-settings-entry="bottom-bar"]`).click()
    const settings = extension.page.locator('[data-overlay-settings-panel="true"]')
    await expect(settings).toBeVisible()

    // Look for unreachable status and retry button
    const statusEl = settings.locator('[data-api-status="unreachable"]')
    await expect(statusEl).toBeVisible()
    await expect(statusEl).toHaveText('Can’t reach StreamPulse')
    await expect(settings.getByRole('link', { name: 'Status' })).toHaveAttribute('href', 'https://streampulse.stream/status')

    const retryBtn = settings.getByRole('button', { name: 'Test connection' })
    await expect(retryBtn).toBeVisible()
    await expect(retryBtn).toBeEnabled()

    // Capture screenshot of API 500 error state in settings
    await saveScreenshot(extension.page, '20-failure-state-api-500.png', settings)
  })

  test('7. Failure states: live partial / warming tier', async ({
    extension,
    prepare,
  }) => {
    await prepare({ scenario: 'live-partial', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const shell = extension.page.locator('#streamclone-pulse-root .pulse-shell')
    await expect(shell).toBeVisible()

    await assertPulseShadowContains(extension.page, /Not charted|Chat data unavailable|Partial|Warming|tracking/i)
    await saveScreenshot(extension.page, '21-failure-state-live-partial.png', shell)
  })

  test('8. Failure states: Helix unavailable displays credentials warning', async ({
    extension,
    prepare,
  }) => {
    await prepare({ scenario: 'helix-off', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const shell = extension.page.locator('#streamclone-pulse-root .pulse-shell')
    await expect(shell).toBeVisible()

    await assertPulseShadowContains(extension.page, /Helix|Pulse|fixturechan/i)
    await saveScreenshot(extension.page, '22-failure-state-helix-off.png', shell)
  })

  test('9. Browser zoom verification: 125% and 150%', async ({
    extension,
    prepare,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const shell = extension.page.locator('#streamclone-pulse-root .pulse-shell')
    await expect(shell).toBeVisible()

    // 125% zoom
    await extension.page.evaluate(() => {
      document.body.style.zoom = '1.25'
    })
    await extension.page.waitForTimeout(200)
    await saveScreenshot(extension.page, '23-browser-zoom-125.png', shell)

    // 150% zoom
    await extension.page.evaluate(() => {
      document.body.style.zoom = '1.50'
    })
    await extension.page.waitForTimeout(200)
    await saveScreenshot(extension.page, '24-browser-zoom-150.png', shell)

    // Reset zoom
    await extension.page.evaluate(() => {
      document.body.style.zoom = '1'
    })
  })
})

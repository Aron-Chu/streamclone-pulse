import { readFileSync } from 'node:fs'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, assertNoUncaughtErrors, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

const ranges = [
  ['Last 15 minutes', 900],
  ['Last 30 minutes', 1800],
  ['Last hour', 3600],
  ['Last 2 hours', 7200],
  ['Last 4 hours', 14400],
  ['Full stream', Infinity],
] as const

// 44,820 s (12h27m) is the long-stream case from the Codex audit (#70).
for (const duration of [120, 21600, 44820]) {
  test(`Full startup and all range zoom controls on a ${duration}-second stream`, async ({
    extension, prepare, evidence,
  }, info) => {
    await prepare({
      storage: { defaultChartWindow: '60m', defaultChartWindowMigratedToFullV3: true },
    })
    const fixture = JSON.parse(readFileSync(
      new URL('../fixtures/api/pulse-live-ready.json', import.meta.url), 'utf8',
    ))
    const rollups = Array.from({ length: duration / 60 }, (_, index) => ({
      offsetSeconds: index * 60,
      chatCount: 30 + index % 11,
      totalEmoteCount: 10 + index % 4,
      sevenTvEmoteCount: 4,
      viewerCount: 800 + index,
      topEmotes: [],
    }))
    const payload = {
      ...fixture,
      startedAt: new Date(Date.now() - duration * 1000).toISOString(),
      currentOffsetSeconds: duration,
      coverageStartOffsetSeconds: 0,
      rollups: rollups.slice(-60),
      fullRollups: rollups,
      peaks: [],
      games: [],
      coverage: {
        ...fixture.coverage,
        coverageStartOffsetSeconds: 0,
        coverageEndOffsetSeconds: duration,
      },
    }
    await extension.context.route(
      'https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*',
      async route => {
        if (new URL(route.request().url()).pathname.endsWith('/fixturechan')) {
          await route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) })
        } else {
          await route.fallback()
        }
      },
    )
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    const root = extension.page.locator(`#${PULSE_ROOT_ID}`)
    const chart = root.locator('svg[data-testid="pulse-overview-chart"]')
    const range = (name: string) => root.getByRole('group', { name: 'Time range' }).getByRole('button', { name, exact: true })
    const zoomIn = root.getByRole('button', { name: 'Zoom in', exact: true })
    const zoomOut = root.getByRole('button', { name: 'Zoom out', exact: true })
    const reset = root.getByRole('button', { name: 'Reset', exact: true })
    // One row under the chart: the ranges, or the zoom bar once the chart is zoomed.
    // The first zoom comes from the keyboard, as a reader would reach it.
    const scrubber = root.locator('[data-chart-scrubber="true"]')
    const zoomFromKeyboard = async () => {
      await scrubber.focus()
      await scrubber.press('=')
    }
    const viewport = async () => chart.evaluate(element => ({
      start: Number(element.getAttribute('data-chart-viewport-start')),
      end: Number(element.getAttribute('data-chart-viewport-end')),
    }))
    const span = async () => {
      const current = await viewport()
      return current.end - current.start
    }
    await expect(chart).toBeVisible()
    await expect(range('Full stream')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(span).toBeCloseTo(duration, -1)

    for (const [label, limit] of ranges) {
      // A range as long as the stream would show the same chart as Full stream, so it is not offered.
      if (limit !== Infinity && limit >= duration) {
        await expect(range(label)).toHaveCount(0)
        continue
      }
      await range(label).click()
      await expect(range(label)).toHaveAttribute('aria-pressed', 'true')
      const maximum = Math.min(limit, duration)
      await expect.poll(span).toBeCloseTo(maximum, -1)
      // At a range's full extent there is nothing to zoom out of: the row shows the ranges.
      await expect(zoomOut).toHaveCount(0)
      if (duration > 300) {
        await zoomFromKeyboard()
        await expect.poll(span).toBeLessThan(maximum)
        const zoomed = await viewport()
        expect(zoomed.start).toBeGreaterThanOrEqual(0)
        expect(zoomed.end).toBeLessThanOrEqual(duration + 10)
        await expect(zoomOut).toBeEnabled()
        await zoomOut.click()
        await expect.poll(span).toBeCloseTo(maximum, -1)
        // Back at the range limit there is nothing further to zoom out of: the
        // button is disabled, or gone once the view is exactly the range.
        await expect.poll(async () => await zoomOut.count() === 0 || await zoomOut.isDisabled()).toBe(true)
        await zoomFromKeyboard()
        await expect(reset).toBeEnabled()
        await reset.click()
        await expect.poll(span).toBeCloseTo(maximum, -1)
        // The pressed button goes with the zoom bar, so focus moves to the range in use.
        await expect(range(label)).toBeFocused()
      }
    }
    await expect.poll(() => extension.serviceWorker.evaluate(async () => (
      await chrome.storage.sync.get('defaultChartWindow')
    ).defaultChartWindow)).toBe('60m')

    if (duration > 300) {
      await range('Last 15 minutes').click()
      await zoomFromKeyboard()
      await expect(zoomIn).toBeVisible()
      for (let step = 0; step < 6 && await zoomIn.isEnabled(); step++) {
        const previousSpan = await span()
        await zoomIn.click()
        await expect.poll(span).toBeLessThan(previousSpan)
      }
      await expect(zoomIn).toBeDisabled()
      const thumb = root.locator('[data-chart-rail-thumb]')
      await thumb.scrollIntoViewIfNeeded()
      await thumb.hover()
      const startHandle = await root.locator('[data-chart-rail-handle="start"]').boundingBox()
      const endHandle = await root.locator('[data-chart-rail-handle="end"]').boundingBox()
      expect(startHandle).not.toBeNull()
      expect(endHandle).not.toBeNull()
      // The thumb stays proportional at the deepest zoom (railGeometry); its resize
      // handles move outside it, so they never overlap and the thumb stays the pan target.
      expect(endHandle!.x - startHandle!.x - startHandle!.width).toBeGreaterThanOrEqual(0)

      const before = await viewport()
      const box = (await thumb.boundingBox())!
      await extension.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await extension.page.mouse.down()
      await extension.page.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2, { steps: 8 })
      await extension.page.mouse.up()
      await expect.poll(async () => (await viewport()).start).toBeLessThan(before.start)
      await expect.poll(span).toBeCloseTo(before.end - before.start, 1)
    }

    if (duration > 300) {
      await reset.click()
      await range('Last hour').click()
      await expect(range('Last hour')).toHaveAttribute('aria-pressed', 'true')
    }
    await extension.page.reload()
    await waitForPulseRoot(extension.page)
    await expect(range('Full stream')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(span).toBeCloseTo(duration, -1)
    await extension.page.screenshot({ path: info.outputPath(`full-startup-${duration}.png`) })
    assertNoUncaughtErrors(evidence)
  })
}

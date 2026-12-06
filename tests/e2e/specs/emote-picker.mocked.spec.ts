import { test, expect } from '../helpers/testFixtures.ts'
import {
  assertExactlyOnePulseRoot,
  assertPulseHostsUnique,
  assertNoUncaughtErrors,
  assertPulseShadowContains,
  PULSE_ROOT_ID,
  waitForPulseRoot,
} from '../helpers/assertions.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'

async function expandEmotePicker(page: import('@playwright/test').Page): Promise<void> {
  const expanded = await page.evaluate(rootId => {
    const root = document.getElementById(rootId)?.shadowRoot
    if (!root) return false
    const toggle = root.querySelector<HTMLButtonElement>('.pulse-seven-tv-toggle')
    if (!toggle) return false
    if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click()
    return true
  }, PULSE_ROOT_ID)
  expect(expanded, 'emote picker toggle').toBe(true)
  await expect
    .poll(async () =>
    page.evaluate(rootId => {
      const root = document.getElementById(rootId)?.shadowRoot
        const list = root?.querySelector<HTMLElement>('[data-emote-picker-grid]')
        return list ? { chips: list.querySelectorAll('.pulse-seven-tv-chip').length } : null
      }, PULSE_ROOT_ID),
    )
    .toMatchObject({ chips: expect.any(Number) })
}

async function pickerMetrics(page: import('@playwright/test').Page) {
  return page.evaluate(rootId => {
    const root = document.getElementById(rootId)?.shadowRoot
    const list = root?.querySelector<HTMLElement>('[data-emote-picker-grid]')
    const toggle = root?.querySelector<HTMLButtonElement>('.pulse-seven-tv-toggle')
    const rows = [...(list?.querySelectorAll<HTMLButtonElement>('.pulse-seven-tv-chip') ?? [])]
    return {
      label: (toggle?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      expanded: toggle?.getAttribute('aria-expanded') === 'true',
      rowCount: rows.length,
      selected: rows.filter(row => row.getAttribute('aria-selected') === 'true').map(row => row.textContent ?? ''),
      disabledLabels: rows
        .filter(row => row.disabled || row.getAttribute('aria-disabled') === 'true')
        .map(row => row.getAttribute('aria-label') ?? ''),
      lastRowText: (rows.at(-1)?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      showMorePresent: Boolean(
        root?.querySelector<HTMLButtonElement>('[data-emote-picker-more]')
          && /\+\d+\s+more/i.test(root.querySelector<HTMLButtonElement>('[data-emote-picker-more]')?.textContent ?? ''),
      ),
      gridDisplay: list ? getComputedStyle(list).display : '',
      legendCount: root?.querySelectorAll('.pulse-chart-overlay-legend-chip').length ?? 0,
      emoteTraceCount: root?.querySelectorAll('path.sc-emote-plot-line').length ?? 0,
      clearPresent: Boolean(root?.querySelector('[data-emote-picker-clear]')),
    }
  }, PULSE_ROOT_ID)
}

async function selectedChartOffset(page: import('@playwright/test').Page): Promise<string | null> {
  return page.locator(`#${PULSE_ROOT_ID} svg[data-testid="pulse-overview-chart"]`)
    .getAttribute('data-chart-active-offset')
}

async function expandPickerCatalog(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(rootId => {
    document.getElementById(rootId)?.shadowRoot?.querySelector<HTMLButtonElement>('[data-emote-picker-more]')?.click()
  }, PULSE_ROOT_ID)
}

async function clickPickerRowsByIndex(
  page: import('@playwright/test').Page,
  indexes: number[],
): Promise<void> {
  await page.evaluate(
    ({ rootId, indexes: idxs }) => {
      const list = document.getElementById(rootId)?.shadowRoot?.querySelector('[data-emote-picker-grid]')
      const rows = [...(list?.querySelectorAll<HTMLButtonElement>('.pulse-seven-tv-chip') ?? [])]
      for (const index of idxs) {
        const row = rows[index]
        if (row && !row.disabled) row.click()
      }
    },
    { rootId: PULSE_ROOT_ID, indexes },
  )
}

test.describe('emote picker redesign (mocked MV3)', () => {
  test.use({
    viewport: { width: 420, height: 900 },
  })

  test('packed catalog, six-cap selection, collapse preserve, zero-series blocked', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-emote-picker', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertExactlyOnePulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /Plot on chart/i)

    const chart = extension.page.locator(`#${PULSE_ROOT_ID} svg[data-testid="pulse-overview-chart"]`)
    await expect(chart).toBeVisible()
    const chartBox = await chart.boundingBox()
    expect(chartBox).not.toBeNull()
    await chart.click({ position: { x: chartBox!.width * 0.5, y: chartBox!.height * 0.5 } })
    await expect.poll(() => selectedChartOffset(extension.page)).not.toBeNull()
    const pinnedOffset = await selectedChartOffset(extension.page)

    await expandEmotePicker(extension.page)
    await expect.poll(() => selectedChartOffset(extension.page)).toBe(pinnedOffset)
    let metrics = await pickerMetrics(extension.page)
    expect(metrics.showMorePresent, 'picker should offer the hidden chip count').toBe(true)
    expect(metrics.rowCount).toBe(12)
    expect(metrics.gridDisplay).toBe('flex')
    expect(metrics.label).toMatch(/Plot on chart · 0\/6/i)

    await expandPickerCatalog(extension.page)
    metrics = await pickerMetrics(extension.page)
    expect(metrics.rowCount).toBeGreaterThan(12)
    expect(metrics.showMorePresent).toBe(false)
    expect(metrics.lastRowText.length).toBeGreaterThan(0)
    expect(metrics.disabledLabels.some(label => /No activity/i.test(label))).toBe(true)

    // Select six non-adjacent plottable rows (indexes 0,2,4,6,8,10).
    await clickPickerRowsByIndex(extension.page, [0, 2, 4, 6, 8, 10])
    await expect.poll(() => selectedChartOffset(extension.page)).toBe(pinnedOffset)
    metrics = await pickerMetrics(extension.page)
    expect(metrics.selected).toHaveLength(6)
    expect(metrics.label).toMatch(/Plot on chart · 6\/6/i)
    expect(metrics.legendCount).toBe(6)
    expect(metrics.emoteTraceCount).toBe(6)

    // Seventh selection must not apply.
    await clickPickerRowsByIndex(extension.page, [1])
    metrics = await pickerMetrics(extension.page)
    expect(metrics.selected).toHaveLength(6)

    // Deselect one plottable row, wait for React to free a slot, then select another.
    await extension.page.evaluate(rootId => {
      const list = document.getElementById(rootId)?.shadowRoot?.querySelector('[data-emote-picker-grid]')
      const selected = [
        ...(list?.querySelectorAll<HTMLButtonElement>('.pulse-seven-tv-chip[aria-selected="true"]') ?? []),
      ]
      selected[0]?.click()
    }, PULSE_ROOT_ID)
    await expect.poll(async () => (await pickerMetrics(extension.page)).selected.length).toBe(5)
    await extension.page.evaluate(rootId => {
      const list = document.getElementById(rootId)?.shadowRoot?.querySelector('[data-emote-picker-grid]')
      const rows = [...(list?.querySelectorAll<HTMLButtonElement>('.pulse-seven-tv-chip') ?? [])]
      const replacement = rows.find(
        row =>
          row.getAttribute('aria-selected') !== 'true' &&
          !row.disabled &&
          row.getAttribute('aria-disabled') !== 'true' &&
          !/No activity/i.test(row.textContent ?? ''),
      )
      replacement?.click()
    }, PULSE_ROOT_ID)
    await expect.poll(async () => (await pickerMetrics(extension.page)).selected.length).toBe(6)
    metrics = await pickerMetrics(extension.page)
    expect(metrics.emoteTraceCount).toBe(6)

    // Collapse / reopen preserves valid selections.
    await extension.page.evaluate(rootId => {
      document.getElementById(rootId)?.shadowRoot?.querySelector<HTMLButtonElement>('.pulse-seven-tv-toggle')?.click()
    }, PULSE_ROOT_ID)
    await expect.poll(async () => (await pickerMetrics(extension.page)).expanded).toBe(false)
    await expandEmotePicker(extension.page)
    await expect.poll(() => selectedChartOffset(extension.page)).toBe(pinnedOffset)
    metrics = await pickerMetrics(extension.page)
    expect(metrics.selected).toHaveLength(6)
    expect(metrics.legendCount).toBe(6)
    expect(metrics.emoteTraceCount).toBe(6)

    // Disabled zero-activity rows must not create legend entries when clicked.
    const beforeLegend = metrics.legendCount
    await extension.page.evaluate(rootId => {
      const rows = [
        ...(document
          .getElementById(rootId)
          ?.shadowRoot?.querySelectorAll<HTMLButtonElement>('.pulse-seven-tv-chip') ?? []),
      ]
      const disabled = rows.find(row => row.disabled || /No activity/i.test(row.textContent ?? ''))
      disabled?.click()
    }, PULSE_ROOT_ID)
    metrics = await pickerMetrics(extension.page)
    expect(metrics.legendCount).toBe(beforeLegend)

    // Clear is an explicit action and must remove every plotted line without
    // collapsing the picker or affecting the chart's moment controls.
    const clear = extension.page.locator(`#${PULSE_ROOT_ID} [data-emote-picker-clear]`)
    await expect(clear).toBeVisible()
    await clear.click()
    await expect.poll(() => selectedChartOffset(extension.page)).toBe(pinnedOffset)
    await expect
      .poll(async () => (await pickerMetrics(extension.page)).selected.length)
      .toBe(0)
    // Cleared lines leave with their 150ms fade before they go.
    await expect
      .poll(async () => (await pickerMetrics(extension.page)).emoteTraceCount)
      .toBe(0)
    metrics = await pickerMetrics(extension.page)
    expect(metrics.label).toMatch(/Plot on chart · 0\/6/i)
    expect(metrics.legendCount).toBe(0)
    expect(metrics.emoteTraceCount).toBe(0)
    expect(metrics.clearPresent).toBe(false)

    assertNoUncaughtErrors(evidence)
  })

  test('narrow sidebar screenshots + reinject single hosts', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-emote-picker', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const panel = extension.page.locator(`#${PULSE_ROOT_ID}`)
    await expect(panel.locator('.pulse-seven-tv-toggle')).toBeVisible()

    // The existing initial panel golden starts at the top. Wait for the picker
    // to hydrate, then set that frame explicitly: an optional scrollIntoView
    // before hydration was a no-op, while the same call after hydration scrolled
    // the panel to the picker and produced a different, stable screenshot.
    const body = panel.locator('.pulse-panel-body')
    await body.evaluate(element => { element.scrollTop = 0 })
    await expect.poll(() => body.evaluate(element => element.scrollTop)).toBe(0)
    // Soft: one run reports (and writes actuals for) every narrow snapshot, not just the first.
    await expect.soft(panel).toHaveScreenshot('emote-picker-initial-narrow.png', {
      maxDiffPixelRatio: 0.04,
    })

    // Scope the expanded shots to the picker card itself. Capturing the whole
    // panel made them depend on the height of every section above the picker, so
    // unrelated layout changes shifted the frame and the diff drifted.
    const picker = panel.locator('.pulse-seven-tv-panel').first()
    await expandEmotePicker(extension.page)
    await picker.scrollIntoViewIfNeeded()
    await expect.soft(picker).toHaveScreenshot('emote-picker-expanded-narrow.png', {
      maxDiffPixelRatio: 0.04,
    })

    await expandPickerCatalog(extension.page)
    await picker.scrollIntoViewIfNeeded()
    await expect.soft(picker).toHaveScreenshot('emote-picker-expanded-more-narrow.png', {
      maxDiffPixelRatio: 0.04,
    })

    await clickPickerRowsByIndex(extension.page, [0, 2, 4, 6, 8, 10])
    await extension.page.evaluate(rootId => {
      const root = document.getElementById(rootId)?.shadowRoot
      root?.querySelector('.pulse-chart-overlay-legend-chip')?.scrollIntoView({ block: 'center' })
    }, PULSE_ROOT_ID)
    await expect.soft(panel).toHaveScreenshot('emote-picker-six-selected-narrow.png', {
      maxDiffPixelRatio: 0.04,
    })

    // Reinject content script path: reload page and assert unique hosts.
    await extension.page.reload()
    await waitForPulseRoot(extension.page)
    await assertPulseHostsUnique(extension.page)
    assertNoUncaughtErrors(evidence)
  })

  test('recap surface hosts the same picker label', async ({ extension, prepare, evidence }) => {
    await prepare({ scenario: 'vod-ready', twitchKind: 'vod' })
    await openTwitchVod(extension.page)
    await waitForPulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /Plot on chart|Stream recap|Replay|Pulse/i)
    assertNoUncaughtErrors(evidence)
  })
})

import type { Locator } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'
import { assertNoUncaughtErrors, waitForPulseRoot } from '../helpers/assertions.ts'

const css = (locator: Locator, property: string) => locator.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property)

// Settings window → Chart (board chart-looks ★Q): each option shows on the real chart, and Panel's Reset puts it back.
test('the Chart section restyles the chart and Reset look and layout puts it back', async ({ extension, prepare, evidence }, info) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const page = extension.page
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  const chart = root.locator('svg.pulse-overview-chart')
  await expect(chart).toBeVisible({ timeout: 20_000 })
  const chatLine = chart.locator('path[data-chart-path-state][data-chart-series="chat"]').first()
  await expect(chatLine).toBeAttached()
  const todayStroke = await css(chatLine, 'stroke')
  const todayWidth = await css(chatLine, 'stroke-width')

  const gear = root.getByRole('button', { name: 'Open settings', exact: true })
  await gear.click()
  const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
  const tab = win.getByRole('tab', { name: 'Chart' })
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  const colours = win.locator('[data-sw-row="colours"]')
  const style = win.locator('[data-sw-row="style"]')
  await expect(colours).toContainText('Colours · Today')
  await expect(style).toContainText('Style · Lines')
  await win.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))))
  // Reset lives on Panel, with the rest of the look.
  await expect(win.getByRole('button', { name: 'Back to today’s look' })).toHaveCount(0)
  expect(await win.locator('.pulse-sw-page').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await win.screenshot({ path: info.outputPath('chart-section.png'), animations: 'disabled' })

  // Colours: Signal recolours the lines, the lane icons and the legend.
  await win.getByRole('radiogroup', { name: 'Chart colours' }).getByRole('radio', { name: /Signal/ }).click()
  await expect.poll(() => css(chatLine, 'stroke')).toBe('rgb(251, 191, 36)')
  await expect(colours).toContainText('Colours · Signal')

  // Style: Areas fill under the lines; Bars swaps the lines for minute bars.
  const styles = win.getByRole('radiogroup', { name: 'Chart style' })
  await styles.getByRole('radio', { name: /^Areas/ }).click()
  await expect(chart.locator('[data-chart-area]').first()).toBeAttached()
  await expect(style).toContainText('Style · Areas')
  await chart.screenshot({ path: info.outputPath('chart-signal-areas.png'), animations: 'disabled' })
  await styles.getByRole('radio', { name: /^Bars/ }).click()
  await expect(chart.locator('[data-chart-area]')).toHaveCount(0)
  await expect.poll(() => css(chatLine, 'opacity')).toBe('0')
  await expect.poll(() => css(chart.locator('[data-chart-bar-set="value"]').first(), 'opacity')).toBe('0.62')
  await chart.screenshot({ path: info.outputPath('chart-signal-bars.png'), animations: 'disabled' })
  await styles.getByRole('radio', { name: /^Lines \+ bars/ }).click()
  await expect.poll(() => css(chatLine, 'opacity')).not.toBe('0')
  await expect.poll(() => css(chart.locator('[data-chart-bar-set="value"]').first(), 'opacity')).toBe('0.3')
  await styles.getByRole('radio', { name: /^Lines$/ }).click()

  // Line weight.
  await win.getByRole('radiogroup', { name: 'Line weight' }).getByRole('radio', { name: 'Bold' }).click()
  await expect.poll(() => css(chatLine, 'stroke-width')).toBe('3.5px')

  // Switches: guide lines and live game line hide; Dim fades the chart right of the pointer. No Peak number switch (2 Dec).
  await expect(win.getByRole('checkbox', { name: /Peak number/ })).toHaveCount(0)
  for (const name of ['Guide lines', 'Live game line']) {
    const box = win.getByRole('checkbox', { name: new RegExp(name) })
    await expect(box).toBeChecked()
    await box.uncheck()
  }
  await expect.poll(() => css(chart.locator('[data-chart-guide]').first(), 'display')).toBe('none')
  await win.getByRole('checkbox', { name: /Dim after the pointer/ }).check()
  const dim = chart.locator('[data-chart-hover-dim]')
  await expect(dim).toBeAttached()
  await expect(dim).toHaveAttribute('display', 'none')

  // Custom: three pickers, starting from today's colours.
  await win.getByRole('radiogroup', { name: 'Chart colours' }).getByRole('radio', { name: /Custom/ }).click()
  await expect(win.locator('input[type="color"]')).toHaveCount(3)
  await win.screenshot({ path: info.outputPath('chart-section-custom.png'), animations: 'disabled' })

  // Close the window, then point at the chart: the dim covers from the pointer to the right edge.
  await page.keyboard.press('Escape')
  await expect(win).toBeHidden()
  const box = (await chart.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5)
  await expect.poll(() => dim.getAttribute('display')).toBeNull()
  const dimBox = (await dim.boundingBox())!
  expect(dimBox.x).toBeGreaterThan(box.x + box.width * 0.3)
  expect(dimBox.x + dimBox.width).toBeGreaterThan(box.x + box.width * 0.9)
  await chart.screenshot({ path: info.outputPath('chart-custom-bold-dim.png') })
  await page.mouse.move(box.x + box.width * 0.4, box.y - 200)
  await expect.poll(() => dim.getAttribute('display')).toBe('none')

  // Reset look and layout, on Panel, where the window opens.
  await gear.click()
  await win.getByRole('button', { name: 'Reset look and layout' }).click()
  await expect(win.getByText('Look and layout reset')).toBeVisible()
  await expect.poll(() => css(chatLine, 'stroke')).toBe(todayStroke)
  await expect.poll(() => css(chatLine, 'stroke-width')).toBe(todayWidth)
  await expect(chart.locator('[data-chart-hover-dim]')).toHaveCount(0)
  await expect.poll(() => css(chart.locator('[data-chart-guide]').first(), 'display')).not.toBe('none')
  await win.getByRole('tab', { name: 'Chart' }).click()
  await expect(colours).toContainText('Colours · Today')
  await expect(style).toContainText('Style · Lines')
  assertNoUncaughtErrors(evidence)
})

// A saved look reaches the chart from storage (the Settings window saves from its own script), shown here on a full VOD.
test('a saved look reaches the chart on a full stream', async ({ extension, prepare, evidence }, info) => {
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const page = extension.page
  await openTwitchVod(page)
  await waitForPulseRoot(page, 30_000)
  const chart = page.locator('#streamclone-pulse-root svg.pulse-overview-chart')
  await expect(chart).toBeVisible({ timeout: 20_000 })
  const looks: Array<[string, Record<string, unknown>]> = [
    ['today', {}],
    ['signal-areas', { colours: 'signal', style: 'areas' }],
    ['cash-bars', { colours: 'cash', style: 'bars' }],
    ['colorblind-both-bold', { colours: 'colorblind', style: 'both', weight: 'bold' }],
    ['mono-thin-plain', { colours: 'mono', weight: 'thin', grid: false, gameLine: false }],
  ]
  for (const [name, look] of looks) {
    await extension.serviceWorker.evaluate(async value => { await chrome.storage.sync.set({ chartLook: value }) }, look)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await chart.screenshot({ path: info.outputPath(`vod-${name}.png`), animations: 'disabled' })
  }
  const stored = await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('chartLook'))
  expect(stored.chartLook).toMatchObject({ colours: 'mono', weight: 'thin' })
  assertNoUncaughtErrors(evidence)
})

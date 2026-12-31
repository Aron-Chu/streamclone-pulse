import fs from 'node:fs'
import path from 'node:path'
import type { Route } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { assertNoUncaughtErrors, waitForPulseRoot } from '../helpers/assertions.ts'

/**
 * The panel's single graph (content/one-line.js, Aron's pick of 24 Dec) in the
 * real panel: the three lines are what opens, and Settings, Chart, Graph turns
 * on one number and one line with three tabs, remembered until turned off. Every
 * answer is mocked; nothing asks StreamPulse's live site.
 */
const fixture = JSON.parse(fs.readFileSync(path.resolve('tests/e2e/fixtures/api/pulse-live-ready.json'), 'utf8'))
const PNG = fs.readFileSync(path.resolve('public/icons/icon48.png'))
const SPIKES = [38, 74, 101, 129]
const emote = { ...fixture.peaks[0].topEmotes[1] }
const minutes = Array.from({ length: 150 }, (_, i) => {
  const near = Math.max(...SPIKES.map((at, k) => (420 + k * 90) * Math.exp(-(((i - at) / 1.2) ** 2))))
  const chat = Math.round(150 + 40 * Math.sin(i / 9) + 22 * Math.sin(i * 2.3) + near)
  return { offsetSeconds: i * 60, chatCount: chat, totalEmoteCount: Math.round(chat * 0.46), sevenTvEmoteCount: Math.round(chat * 0.3), viewerCount: Math.round(9000 + 1800 * Math.sin(i / 34) + 90 * Math.sin(i * 1.7)), topEmotes: SPIKES.includes(i) ? [{ ...emote, count: 80 }] : [{ ...emote, name: 'catJAM', count: 9 }] }
})
const body = {
  ...fixture,
  currentOffsetSeconds: 8940,
  coverageStartOffsetSeconds: 0,
  coverage: { ...fixture.coverage, coverageStartOffsetSeconds: 0, coverageEndOffsetSeconds: 8940 },
  rollups: minutes.slice(-60),
  fullRollups: minutes,
  peaks: SPIKES.map((at, k) => ({ ...fixture.peaks[0], offsetSeconds: at * 60, score: 80 + k, chatCount: minutes[at]!.chatCount, topEmotes: [{ ...emote, count: 80 }] })),
}

test('Settings turns on One line: one number, three tabs, scrub, pick a minute, and back to three lines', async ({ extension, prepare, evidence }, info) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const serve = async (route: Route) => {
    const url = new URL(route.request().url())
    if (!url.pathname.endsWith('/fixturechan') && !url.pathname.startsWith('/v1/extension/pulse/streams/')) return route.fallback()
    await route.fulfill({ json: url.searchParams.get('window') === 'full' ? body : { ...body, fullRollups: undefined } })
  }
  await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', serve)
  await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/streams/**', serve)
  await extension.context.route('https://static-cdn.jtvnw.net/**', route => route.fulfill({ contentType: 'image/png', body: PNG }))
  const page = extension.page
  await page.setViewportSize({ width: 1440, height: 1100 })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  const card = root.locator('.pulse-chart-island')
  // The whole panel, so the card's own edges show.
  const shot = async (name: string) => {
    const box = (await card.boundingBox())!
    await page.screenshot({ path: info.outputPath(`${name}.png`), clip: { x: box.x - 6, y: box.y - 6, width: box.width + 12, height: Math.min(box.height + 12, 760) } })
  }
  // The three lines open first, viewers drawn and reshaped like the other two.
  const three = card.locator('svg.pulse-overview-chart')
  await expect(three).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(900)
  await shot('three')
  await expect(root.locator('.pulse-now-island')).toBeVisible()
  await expect(card.getByRole('combobox', { name: 'Chart time range' })).toBeVisible()
  const at = (await three.boundingBox())!
  /** Settings, Chart, Graph; closes again. */
  const graph = async (name: 'One line' | 'Three lines') => {
    await root.getByRole('button', { name: 'Open settings', exact: true }).click()
    const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
    await win.getByRole('tab', { name: 'Chart' }).click()
    await win.getByRole('radiogroup', { name: 'Graph' }).getByRole('radio', { name }).click()
    await win.getByRole('button', { name: /^Close/ }).click()
    await expect(win).toHaveCount(0)
  }

  await graph('One line')
  const one = card.locator('[data-one-line]')
  await expect(one).toBeVisible()
  await expect(three).toHaveCount(0)
  // Its big number is Right now, so that card steps aside.
  await expect(root.locator('.pulse-now-island')).toHaveCount(0)
  await expect(one.locator('.ol-label')).toHaveText('Messages a minute')
  await page.mouse.move(at.x, at.y - 300)
  await page.waitForTimeout(700)
  await shot('one-chat')
  // Edge to edge inside the card, and nothing wider than it.
  const [plot, section] = await Promise.all([one.locator('.ol-plot').boundingBox(), card.boundingBox()])
  expect({ left: Math.round(plot!.x - section!.x), right: Math.round(section!.x + section!.width - plot!.x - plot!.width) }).toEqual({ left: 0, right: 0 })
  await expect(one.locator('.ol-face').first()).toBeVisible()

  // Pointing reads that minute; the rest of the line goes grey.
  const slider = one.getByRole('slider')
  await slider.hover({ position: { x: plot!.width * SPIKES[1]! / 149, y: 80 } })
  await expect(one.locator('.ol-sub')).toHaveText('1:14 into the stream')
  await expect(one.locator('.ol-held')).toBeVisible()
  await page.waitForTimeout(300)
  await shot('one-scrub')
  // A click keeps the minute and opens its card.
  await slider.click({ position: { x: plot!.width * SPIKES[1]! / 149, y: 80 } })
  await expect(card.locator('[data-chart-inspector-owner]')).toBeVisible()
  await page.mouse.move(at.x, at.y - 300)
  await expect(one.locator('.ol-sub')).toHaveText('1:14 into the stream')
  await page.waitForTimeout(400)
  await shot('one-picked')
  await slider.focus()
  await page.keyboard.press('Escape')
  await expect(card.locator('[data-chart-inspector-owner]')).toHaveCount(0)

  // Tabs, ranges and the other looks.
  await one.getByRole('button', { name: 'Viewers' }).click()
  await expect(one.locator('.ol-label')).toHaveText('Watching now')
  await page.waitForTimeout(700)
  await shot('one-viewers')
  await one.getByRole('button', { name: 'Emotes' }).click()
  await one.getByRole('button', { name: '30 min' }).click()
  await expect(one.getByRole('button', { name: '30 min' })).toHaveAttribute('aria-pressed', 'true')
  // Thirty minutes of rows and the one spike inside them, not the whole stream.
  await expect(slider).toHaveAttribute('aria-valuemax', '29')
  await page.waitForTimeout(700)
  await expect(one.locator('.ol-face')).toHaveCount(1)
  await one.locator('.ol-best').click()
  await expect(one.locator('.ol-sub')).toHaveText('2:09 into the stream')
  await expect(card.locator('[data-chart-inspector-owner]')).toContainText('2:09:00')
  await one.locator('.ol-best').click()
  await shot('one-emotes-30')
  await one.getByRole('button', { name: 'Whole stream' }).click()
  await one.getByRole('button', { name: 'Chat', exact: true }).click()
  await extension.serviceWorker.evaluate(async () => {
    const stored = await chrome.storage.sync.get()
    const key = Object.keys(stored).find(name => stored[name]?.graph === 'one')!
    await chrome.storage.sync.set({ [key]: { ...stored[key], style: 'bars' } })
  })
  await page.waitForTimeout(800)
  await shot('one-bars')

  // Remembered after a reload; Three lines brings the old chart and Right now back.
  await page.reload()
  await waitForPulseRoot(page)
  await expect(one).toBeVisible({ timeout: 20_000 })
  await graph('Three lines')
  await expect(three).toBeVisible()
  await expect(root.locator('.pulse-now-island')).toBeVisible()
  assertNoUncaughtErrors(evidence)
})

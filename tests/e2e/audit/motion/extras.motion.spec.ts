import fs from 'node:fs'
import path from 'node:path'
import { test, OUT } from './fixture.ts'
import { openTwitchChannel, openTwitchVod } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'
import { act, installRecorder, RESULTS, saveResults, strip } from './rec.ts'

const SIDEBAR = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } as const
const hub = JSON.parse(fs.readFileSync(path.resolve('tests/e2e/fixtures/api/hub-popup.json'), 'utf8'))

test('mount flash: buttons colour right after the panel is revealed', async ({ extension, prepare }) => {
  const page = extension.page
  await extension.context.addInitScript(() => {
    const w = window as any
    w.__flash = []
    let revealedAt = 0
    const loop = () => {
      const host = document.getElementById('streamclone-pulse-root')
      const root = host?.shadowRoot
      if (host && root) {
        const visible = getComputedStyle(host).visibility !== 'hidden'
        const gear = root.querySelector('.pulse-bar-gear, .pulse-analytics-hub-cta, .pulse-chart-expand-btn') as HTMLElement | null
        if (visible && gear) {
          if (!revealedAt) revealedAt = performance.now()
          w.__flash.push({ t: Math.round(performance.now() - revealedAt), bg: getComputedStyle(gear).backgroundColor, cls: gear.className })
        }
      }
      if (!revealedAt || performance.now() - revealedAt < 400) requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  })
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: SIDEBAR })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await page.waitForTimeout(1500)
  const flash = await page.evaluate(() => (window as any).__flash)
  fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true })
  fs.writeFileSync(path.join(OUT, 'raw', 'mount-flash.json'), JSON.stringify(flash, null, 1))
})

test('emote line draw and leave (emote picker scenario)', async ({ extension, prepare }) => {
  const page = extension.page
  await installRecorder(extension.context)
  await prepare({ scenario: 'live-emote-picker', twitchKind: 'live', storage: SIDEBAR })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await page.waitForTimeout(2000)
  const root = page.locator('#streamclone-pulse-root')
  await root.locator('.pulse-seven-tv-toggle').click()
  await page.waitForTimeout(500)
  const chips = root.locator('.pulse-seven-tv-chip:not(.pulse-seven-tv-chip-disabled)')
  const n = await chips.count()
  RESULTS.push({ label: 'emote picker enabled chips', animations: [], added: [], removed: [], note: String(n) })
  if (n > 0) {
    await act(page, 'pick emote line (draw in)', async () => { await chips.first().click() }, { settleMs: 600 })
    await strip(page, extension.context, 'emote-line-draw', { x: 1100, y: 100, width: 340, height: 700 }, async () => { await chips.nth(Math.min(1, n - 1)).click() }, 6)
    await act(page, 'unpick emote line (fade out)', async () => { await chips.first().click() }, { settleMs: 600 })
  }
  saveResults('emote-lines')
})

test('toast and notes: Save, Saved (VOD)', async ({ extension, prepare }) => {
  const page = extension.page
  await installRecorder(extension.context)
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: SIDEBAR })
  await extension.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://www.twitch.tv' }).catch(() => undefined)
  await openTwitchVod(page)
  await waitForPulseRoot(page)
  await page.waitForTimeout(2500)
  const root = page.locator('#streamclone-pulse-root')
  await root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)').first().click()
  await page.waitForTimeout(900)
  RESULTS.push({ label: 'vod card buttons', animations: [], added: [], removed: [], note: JSON.stringify(await root.locator('[data-top-moment-card] button, .pulse-moment-selection-card button').allTextContents()) })
  await act(page, 'moment card: Save', async () => { await root.getByRole('button', { name: /^Save/ }).first().click() }, { settleMs: 1200 })
  await act(page, 'moment card: wait out the toast', async () => { await page.waitForTimeout(5000) }, { settleMs: 200 })
  saveResults('toasts')
})

test('reduced motion: anything still animating or transitioning', async ({ extension, prepare }) => {
  const page = extension.page
  await installRecorder(extension.context)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare({ scenario: 'live-emote-picker', twitchKind: 'live', storage: SIDEBAR })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await page.waitForTimeout(2500)
  const root = page.locator('#streamclone-pulse-root')
  const box = (await root.locator('svg[data-testid="pulse-overview-chart"]').boundingBox())!
  await act(page, 'RM panel: hover, click minute, release, expand, spikes', async () => {
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
    await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    await root.locator('.pulse-chart-expand-btn').click(); await root.locator('.pulse-chart-toggle-btn').click()
    await root.locator('.pulse-seven-tv-toggle').click(); await page.waitForTimeout(300)
    await root.locator('.pulse-seven-tv-chip:not(.pulse-seven-tv-chip-disabled)').first().click().catch(() => undefined)
    await page.waitForTimeout(300)
    await root.locator('.pulse-themed-select-trigger').first().click()
    await page.waitForTimeout(300); await page.keyboard.press('Escape')
    await root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)').first().click()
    await page.waitForTimeout(500)
  }, { settleMs: 700 })
  await act(page, 'RM panel: Settings window open and back', async () => {
    // The gear opens the Settings window over Twitch; Esc closes it (its backdrop covers the gear).
    const gear = root.getByRole('button', { name: 'Open settings', exact: true })
    await gear.click(); await page.waitForTimeout(400)
    await page.keyboard.press('Escape')
  }, { settleMs: 600 })
  const opt = await extension.context.newPage()
  await opt.emulateMedia({ reducedMotion: 'reduce' })
  await opt.goto(`chrome-extension://${extension.extensionId}/options/index.html#pulse`)
  await opt.waitForTimeout(1200)
  await act(opt, 'RM settings: nav sections + toggle', async () => {
    for (const n of ['My Moments', 'On Twitch', 'Privacy & data']) { await opt.locator('nav a').filter({ hasText: n }).first().click(); await opt.waitForTimeout(300) }
    await opt.locator('nav a').filter({ hasText: 'On Twitch' }).first().click(); await opt.waitForTimeout(300)
    await opt.locator('input[type=checkbox]').first().click({ force: true })
  }, { settleMs: 600 })
  await opt.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  await opt.waitForTimeout(1200)
  await act(opt, 'RM My Moments: tabs', async () => {
    for (const t of ['History', 'Storage & privacy', 'Saved']) { await opt.getByRole('tab', { name: t }).click(); await opt.waitForTimeout(300) }
  }, { settleMs: 600 })
  const pop = await extension.context.newPage()
  await pop.emulateMedia({ reducedMotion: 'reduce' })
  await extension.context.route(/\/v1\/public\/hub(\?.*)?$/, route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(hub) }))
  await pop.setViewportSize({ width: 320, height: 600 })
  await pop.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
  await pop.waitForTimeout(1500)
  await act(pop, 'RM popup: after mount', async () => { await pop.locator('.pp-chan-row').first().hover() }, { settleMs: 400 })
  // Anything still running with a real duration
  RESULTS.push({ label: 'RM popup: running animations', animations: [], added: [], removed: [], note: JSON.stringify(await pop.evaluate(() => document.getAnimations().map(a => ({ n: (a as any).animationName ?? (a as any).transitionProperty, d: a.effect?.getTiming().duration, i: a.effect?.getTiming().iterations })).slice(0, 12))) })
  saveResults('reduced-motion')
})

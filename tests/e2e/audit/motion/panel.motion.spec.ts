import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { test, OUT } from './fixture.ts'
import { openTwitchChannel } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'
import { act, installRecorder, readRec, RESULTS, saveResults, strip } from './rec.ts'

const SIDEBAR = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } as const

/** Computed transition / animation of every distinct control class, read from the shadow root. */
async function survey(page: Page): Promise<unknown> {
  return page.evaluate(() => {
    const root = document.getElementById('streamclone-pulse-root')!.shadowRoot!
    const seen = new Map<string, any>()
    for (const el of root.querySelectorAll('button, [role=tab], a, input, select, [role=switch], [role=option], summary, section, aside, [class*=card], [class*=toast], [class*=notice]')) {
      const cls = (typeof (el as any).className === 'string' ? (el as any).className : '').trim().split(/\s+/).slice(0, 3).join('.')
      const key = `${el.tagName.toLowerCase()}.${cls}`
      if (seen.has(key)) continue
      const cs = getComputedStyle(el)
      seen.set(key, {
        el: key,
        transition: cs.transitionDuration === '0s' ? 'none' : `${cs.transitionProperty} ${cs.transitionDuration} ${cs.transitionTimingFunction}`,
        animation: cs.animationName === 'none' ? 'none' : `${cs.animationName} ${cs.animationDuration} ${cs.animationTimingFunction}`,
      })
    }
    return [...seen.values()]
  })
}

test('live panel motion inventory', async ({ extension, prepare, api }) => {
  const page = extension.page
  await installRecorder(extension.context)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { ...SIDEBAR, pollIntervalMs: 15_000 } })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await page.waitForTimeout(2500)
  const root = page.locator('#streamclone-pulse-root')

  // 0. mount
  const mount = await readRec(page, 'panel mount (page load, sidebar, expanded)')
  RESULTS.push(mount)

  fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true })
  fs.writeFileSync(path.join(OUT, 'raw', 'survey-live-panel.json'), JSON.stringify(await survey(page), null, 1))

  const chart = root.locator('svg[data-testid="pulse-overview-chart"]')
  const box = (await chart.boundingBox())!
  const panelClip = { x: 1100, y: 0, width: 340, height: 900 }
  const L = ['.pulse-oc', '.pulse-panel-body', '.pulse-rb']

  // 1. chart hover: move across the plot
  await act(page, 'chart hover: crosshair + readout moving across minutes', async () => {
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5)
    for (let i = 0; i < 12; i += 1) { await page.mouse.move(box.x + box.width * (0.3 + i * 0.04), box.y + box.height * 0.5); await page.waitForTimeout(30) }
  }, { layout: L, settleMs: 400 })
  await act(page, 'chart hover: leave', async () => { await page.mouse.move(box.x - 100, box.y + 20) }, { layout: L, settleMs: 400 })

  // 2. wheel zoom + pan
  await act(page, 'chart wheel zoom in (ctrl+wheel or wheel over plot)', async () => {
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5)
    for (let i = 0; i < 4; i += 1) { await page.mouse.wheel(0, -240); await page.waitForTimeout(40) }
  }, { layout: L, settleMs: 600 })
  await act(page, 'chart drag-pan after zoom', async () => {
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5)
    await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5, { steps: 8 }); await page.mouse.up()
  }, { layout: L, settleMs: 500 })
  await act(page, 'chart wheel zoom out', async () => {
    for (let i = 0; i < 6; i += 1) { await page.mouse.wheel(0, 240); await page.waitForTimeout(40) }
  }, { layout: L, settleMs: 600 })

  // 3. click a minute -> lock + minute card
  await act(page, 'chart click: lock a minute (selected-minute card opens)', async () => {
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
  }, { layout: ['.pulse-moment-slot', '.pulse-oc', '.pulse-panel-body'], settleMs: 700 })
  await strip(page, extension.context, 'minute-card-open', panelClip, async () => {
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.5)
  }, 6)
  await act(page, 'chart click: switch to another minute while one is locked', async () => {
    await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.5)
  }, { layout: ['.pulse-moment-slot', '.pulse-oc'], settleMs: 600 })
  await act(page, 'Escape: release the locked minute (card closes)', async () => { await page.keyboard.press('Escape') }, { layout: ['.pulse-moment-slot', '.pulse-oc'], settleMs: 600 })

  // 4. Expand
  const expand = root.locator('.pulse-chart-expand-btn')
  await strip(page, extension.context, 'chart-expand', panelClip, async () => { await expand.click() }, 7)
  await act(page, 'chart Expand -> Collapse (button label toggles)', async () => { await expand.click() }, { layout: L, settleMs: 500 })
  await act(page, 'chart Expand', async () => { await expand.click() }, { layout: L, settleMs: 500 })
  await act(page, 'chart Collapse', async () => { await expand.click() }, { layout: L, settleMs: 500 })

  // 5. Spikes
  const spikes = root.locator('.pulse-chart-toggle-btn')
  await act(page, 'Spikes toggle on', async () => { await spikes.click() }, { layout: L, settleMs: 500 })
  await act(page, 'Spikes toggle off', async () => { await spikes.click() }, { layout: L, settleMs: 500 })

  // 6. Plot on chart + pick emote lines
  const plot = root.locator('.pulse-seven-tv-toggle')
  await act(page, 'Plot on chart: open the emote chips', async () => { await plot.click() }, { layout: ['.pulse-panel-body', '.pulse-oc'], settleMs: 500 })
  const chips = root.locator('.pulse-seven-tv-chip:not(.pulse-seven-tv-chip-disabled)')
  const chipCount = await chips.count()
  if (chipCount > 0) {
    await strip(page, extension.context, 'emote-line-draw', panelClip, async () => { await chips.first().click() }, 6)
    await act(page, 'pick a second emote line', async () => { if (chipCount > 1) await chips.nth(1).click() }, { layout: L, settleMs: 500 })
    await act(page, 'unpick an emote line (fade-out)', async () => { await chips.first().click() }, { layout: L, settleMs: 500 })
  } else {
    RESULTS.push({ label: 'pick emote line', animations: [], added: [], removed: [], note: 'no enabled chip in fixture' })
  }
  await act(page, 'Plot on chart: close the emote chips', async () => { await plot.click() }, { layout: ['.pulse-panel-body', '.pulse-oc'], settleMs: 500 })

  // 7. Legend chips
  await act(page, 'line switch: Chat off', async () => { await root.locator('.pulse-lgk[data-lane="chat"]').click() }, { layout: L, settleMs: 500 })
  await act(page, 'line switch: Chat on', async () => { await root.locator('.pulse-lgk[data-lane="chat"]').click() }, { layout: L, settleMs: 500 })

  // 8. Range dropdown + Sort dropdown
  const range = root.locator('.pulse-themed-select-trigger').first()
  await act(page, 'Range dropdown: open', async () => { await range.click() }, { settleMs: 500 })
  await act(page, 'Range dropdown: pick an option', async () => { await root.locator('.pulse-themed-select-option').nth(1).click() }, { layout: L, settleMs: 900 })
  await act(page, 'Range dropdown: open again then Escape', async () => { await range.click(); await page.keyboard.press('Escape') }, { settleMs: 500 })
  const sort = root.locator('.pulse-themed-select-trigger', { hasText: 'Strongest' })
  await act(page, 'Sort dropdown: open', async () => { await sort.click() }, { settleMs: 500 })
  await act(page, 'Sort dropdown: pick (Top Moments re-order)', async () => { await root.locator('.pulse-themed-select-option').nth(1).click() }, { layout: [':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)'], settleMs: 700 })

  // 9. Top moment row: open card, swap, close
  const rows = root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)')
  await act(page, 'Top Moments row click: card opens', async () => { await rows.first().click() }, { layout: ['.pulse-moment-slot', '.pulse-panel-body'], settleMs: 800 })
  await strip(page, extension.context, 'moment-card-close', panelClip, async () => { await rows.first().click() }, 6)

  // 10. Games card
  await act(page, 'Games played card click', async () => { await root.locator('.pulse-games-card').first().click() }, { layout: L, settleMs: 600 })
  await act(page, 'Games played card click again (release)', async () => { await root.locator('.pulse-games-card').first().click() }, { layout: L, settleMs: 600 })

  // 11. Gear -> the Settings window (modal, over Twitch) -> Esc closes it; the gear is behind its backdrop
  const gear = root.getByRole('button', { name: 'Open settings', exact: true })
  await strip(page, extension.context, 'settings-window-open', panelClip, async () => { await gear.click() }, 6)
  await act(page, 'Settings window: close with Esc', async () => { await page.keyboard.press('Escape') }, { settleMs: 600 })
  await act(page, 'Settings window: open (event log)', async () => { await gear.click() }, { settleMs: 600 })
  await act(page, 'Settings window: toggle a checkbox', async () => { await root.locator('[data-overlay-settings-panel] input[type=checkbox]').first().click() }, { settleMs: 500 })
  await act(page, 'Settings window: close (2)', async () => { await root.getByRole('button', { name: 'Close settings' }).click() }, { settleMs: 600 })

  // 12. Sidebar tabs
  await act(page, 'Sidebar tab: Pulse -> Chat', async () => { await page.getByRole('tab', { name: 'Chat' }).first().click() }, { layout: ['.pulse-panel-body'], settleMs: 600 })
  await strip(page, extension.context, 'tab-chat-to-pulse', panelClip, async () => { await page.getByRole('tab', { name: 'Pulse' }).first().click() }, 5)

  saveResults('panel-interactions')

  // 13. live ticks: new payloads each poll (numbers, a new minute, a new peak)
  let call = 0
  await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', async route => {
    if (new URL(route.request().url()).pathname.endsWith('/fixturechan')) {
      const base = JSON.parse(fs.readFileSync(path.resolve('tests/e2e/fixtures/api/pulse-live-ready.json'), 'utf8'))
      call += 1
      const last = base.rollups[base.rollups.length - 1]
      const next = { ...last, offsetSeconds: last.offsetSeconds + 60 * call, chatCount: last.chatCount + 40 * call, totalEmoteCount: last.totalEmoteCount + 15 * call, viewerCount: last.viewerCount + 130 * call }
      base.rollups = [...base.rollups, next]
      base.currentOffsetSeconds += 60 * call
      if (call >= 2) base.peaks = [{ ...base.peaks[0], offsetSeconds: next.offsetSeconds, score: 97, chatCount: next.chatCount }, ...base.peaks]
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(base) })
    } else await route.fallback()
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForPulseRoot(page)
  await page.waitForTimeout(2500)
  const metrics = root.locator('.pulse-metric-value')
  const before = await metrics.allTextContents()
  const seen: string[][] = [before]
  for (let i = 0; i < 3; i += 1) {
    await act(page, `live poll ${i + 1}: numbers tick, new minute, maybe new moment`, async () => {
      await page.waitForTimeout(16_000)
    }, { layout: ['.pulse-panel-body', '.pulse-oc', ':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)'], settleMs: 300, layoutMs: 16_500 })
    seen.push(await metrics.allTextContents())
  }
  RESULTS.push({ label: 'live metric text across polls', animations: [], added: [], removed: [], note: JSON.stringify(seen) })
  saveResults('panel-live-ticks')
})

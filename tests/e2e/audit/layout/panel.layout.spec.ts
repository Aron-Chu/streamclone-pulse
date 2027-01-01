import type { Locator, Page } from '@playwright/test'
import { test, expect, settle, outPath, logProbe } from './fixture.ts'
import { probeLayout, summarize } from './probe.ts'
import { openTwitchChannel, openTwitchVod } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'

const PANEL = '#streamclone-pulse-root'
const SIDEBAR = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded', defaultChartWindowMigratedToRecentV2: true } as const

async function setChatWidth(page: Page, width: number) {
  await page.evaluate(width => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
    col.style.width = `${width}px`; col.style.minWidth = `${width}px`; col.style.flex = 'none'
    const layout = document.querySelector<HTMLElement>('[data-test-selector="chat-room-component-layout"]')
    if (layout) layout.style.minWidth = '0'
  }, width)
  await settle(page, 500)
}

async function setTwitchTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate(theme => {
    const root = document.documentElement
    root.classList.remove('tw-root--theme-dark', 'tw-root--theme-light')
    root.classList.add(`tw-root--theme-${theme}`)
    let paint = document.getElementById('sp-test-twitch-paint')
    if (!paint) { paint = document.createElement('style'); paint.id = 'sp-test-twitch-paint'; document.head.append(paint) }
    paint.textContent = `html, body, body * { background-color: ${theme === 'light' ? '#ffffff' : '#0e0e10'} !important; }`
  }, theme)
  await expect(page.locator(PANEL)).toHaveAttribute('data-twitch-theme', theme)
  await settle(page, 400)
}

/** The panel's scroller grown to its full content so one shot shows everything. */
async function shootWholePanel(page: Page, name: string) {
  const shell = page.locator(PANEL).locator('.pulse-shell').first()
  const box = await shell.boundingBox()
  await page.mouse.move(0, 0)
  await page.screenshot({ path: outPath(name), clip: { x: Math.max(0, box!.x - 2), y: box!.y, width: box!.width + 4, height: Math.min(box!.height, 4000) } })
}

async function shoot(locator: Locator, name: string) {
  await locator.page().mouse.move(0, 0)
  await locator.screenshot({ path: outPath(name) }).catch(e => logProbe(`shot-failed-${name}`, String(e)))
}

async function probe(page: Page, label: string) {
  const r = await probeLayout(page, { hostSelector: PANEL, boundSelector: '.pulse-shell' })
  logProbe(label, summarize(r))
}

for (const mode of ['live', 'vod'] as const) {
  test(`panel ${mode}: widths × themes, with moment and minute cards`, async ({ extension, prepare }) => {
    await prepare({ scenario: mode === 'live' ? 'live-ready' : 'vod-ready', twitchKind: mode, storage: SIDEBAR })
    const page = extension.page
    await page.setViewportSize({ width: 1440, height: 2600 })
    if (mode === 'live') await openTwitchChannel(page); else await openTwitchVod(page)
    await waitForPulseRoot(page)
    const root = page.locator(PANEL)
    await expect(root.getByText(/^Top moments$/i).first()).toBeAttached({ timeout: 30_000 })
    await settle(page, 1500)
    for (const theme of ['dark', 'light'] as const) {
      await setTwitchTheme(page, theme)
      for (const width of [340, 300, 260, 218]) {
        await setChatWidth(page, width)
        const tag = `${mode}-${theme}-${width}`
        await shootWholePanel(page, `panel-${tag}.png`)
        await probe(page, `panel-${tag}`)
        // Moment card from the first Top moments row.
        const row = root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)').first()
        if (await row.count()) {
          await row.scrollIntoViewIfNeeded()
          await row.click()
          const card = root.locator('[data-top-moment-card="selected"]')
          await expect(card).toHaveCount(1)
          await settle(page, 600)
          await shoot(card, `panel-${tag}-moment-card.png`)
          await probe(page, `panel-${tag}-moment-card`)
          await page.keyboard.press('Escape')
          await settle(page, 400)
        }
        // Selected-minute card from a chart click.
        const chart = root.locator('svg[data-testid="pulse-overview-chart"]').first()
        if (await chart.count()) {
          await chart.scrollIntoViewIfNeeded()
          const b = (await chart.boundingBox())!
          await page.mouse.click(b.x + b.width * 0.55, b.y + b.height * 0.5)
          const minute = root.locator('[data-chart-inspector-owner="activity-chart"]:not(.pulse-moment-slot-exit)')
          if (await minute.count().then(c => c > 0).catch(() => false) || await minute.waitFor({ timeout: 4000 }).then(() => true).catch(() => false)) {
            await settle(page, 600)
            await shoot(minute.first(), `panel-${tag}-minute-card.png`)
            const band = root.locator('[data-chart-readout="true"]').first()
            if (await band.count()) await shoot(band, `panel-${tag}-readout.png`)
            await probe(page, `panel-${tag}-minute-card`)
            await page.keyboard.press('Escape')
            await settle(page, 400)
          } else logProbe(`panel-${tag}-minute-card`, 'no minute card opened')
        }
        await root.locator('.pulse-panel-body').first().evaluate(el => { el.scrollTop = 0 }).catch(() => undefined)
      }
    }
  })
}

import type { Page } from '@playwright/test'
import { test, expect, settle, outPath, logProbe } from './fixture.ts'
import { probeLayout, summarize } from './probe.ts'
import { seedMyMoments, SIX } from './seed.ts'
import { openTwitchChannel } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'

const PANEL = '#streamclone-pulse-root'
const SIDEBAR = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded', defaultChartWindowMigratedToRecentV2: true } as const
const SVG = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="${fill}"/></svg>`

/** Local stand-ins for avatars, emotes and box art so layouts carry real-sized images. */
async function routeMedia(page: Page) {
  const ctx = page.context()
  await ctx.route('https://static-cdn.jtvnw.net/**', r => r.fulfill({ contentType: 'image/svg+xml', body: SVG('#9147ff') }))
  await ctx.route('https://cdn.7tv.app/**', r => r.fulfill({ contentType: 'image/svg+xml', body: SVG('#ffcc4d') }))
  await ctx.route('https://cdn.betterttv.net/**', r => r.fulfill({ contentType: 'image/svg+xml', body: SVG('#5dadec') }))
  await ctx.route('https://cdn.frankerfacez.com/**', r => r.fulfill({ contentType: 'image/svg+xml', body: SVG('#64d3a0') }))
}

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

test('the Settings window at chat widths, dark and light', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: SIDEBAR })
  const page = extension.page
  await routeMedia(page)
  await page.setViewportSize({ width: 1440, height: 2600 })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator(PANEL)
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  const qs = root.locator('[data-overlay-settings-panel]')
  await expect(qs.getByRole('heading', { name: 'StreamPulse settings' })).toBeVisible()
  for (const theme of ['dark', 'light'] as const) {
    await setTwitchTheme(page, theme)
    for (const width of [340, 260, 218]) {
      await setChatWidth(page, width)
      const shell = root.locator('.pulse-shell').first()
      const box = (await shell.boundingBox())!
      await page.mouse.move(0, 0)
      await page.screenshot({ path: outPath(`qs-${theme}-${width}.png`), clip: { x: Math.max(0, box.x - 2), y: box.y, width: box.width + 4, height: Math.min(box.height, 2500) } })
      logProbe(`qs-${theme}-${width}`, summarize(await probeLayout(page, { hostSelector: PANEL, boundSelector: '.pulse-shell' })))
    }
  }
})

test('panel bottom bar and Top moments header, light and dark, media stand-ins', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: SIDEBAR })
  const page = extension.page
  await routeMedia(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator(PANEL)
  await expect(root.getByText(/^Top moments$/i).first()).toBeAttached({ timeout: 30_000 })
  for (const theme of ['dark', 'light'] as const) {
    await setTwitchTheme(page, theme)
    for (const width of [340, 300, 218]) {
      await setChatWidth(page, width)
      const bar = root.locator('.pulse-shell').first()
      const b = (await bar.boundingBox())!
      await page.mouse.move(0, 0)
      await page.screenshot({ path: outPath(`bar-${theme}-${width}.png`), clip: { x: b.x - 2, y: b.y + b.height - 90, width: b.width + 4, height: 90 } })
      const head = root.locator('.pulse-section-title-row:has(.pulse-tm-controls)').first()
      if (await head.count()) {
        await head.scrollIntoViewIfNeeded()
        const h = (await head.boundingBox())!
        await page.screenshot({ path: outPath(`tm-head-${theme}-${width}.png`), clip: { x: b.x - 2, y: h.y - 30, width: b.width + 4, height: h.height + 110 } })
        logProbe(`tm-head-${theme}-${width}`, await head.evaluate(el => {
          const shell = el.closest('.pulse-shell')!.getBoundingClientRect()
          const link = el.querySelector('.pulse-my-moments-link')?.getBoundingClientRect()
          return { headRight: Math.round(el.getBoundingClientRect().right), shellRight: Math.round(shell.right), linkLeft: link && Math.round(link.left), linkRight: link && Math.round(link.right), scrollW: el.scrollWidth, clientW: el.clientWidth }
        }))
      }
      // Range toolbar: how far it is from fitting on one line.
      logProbe(`toolbar-${theme}-${width}`, await root.locator('.pulse-vp-toolbar').first().evaluate(el => {
        const r = (s: string) => el.querySelector(s)?.getBoundingClientRect().width ?? 0
        const cs = getComputedStyle(el)
        return { inner: el.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), range: r('.pulse-vp-range'), expand: r('.pulse-vp-expand'), gap: cs.columnGap, lines: new Set([...el.children].map(k => Math.round(k.getBoundingClientRect().top))).size }
      }).catch(e => String(e)))
      await root.locator('.pulse-panel-body').first().evaluate(el => { el.scrollTop = 0 }).catch(() => undefined)
    }
  }
})

test('toolbar popup: away, jump back in and live channel, dark and light', async ({ extension, prepare }) => {
  await prepare()
  const page = extension.page
  await routeMedia(page)
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
  await settle(page, 1500)
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await settle(page, 400)
    await page.screenshot({ path: outPath(`popup-away-${scheme}.png`), fullPage: true })
    logProbe(`popup-away-${scheme}`, summarize(await probeLayout(page, { boundSelector: 'main' })))
  }
  await seedMyMoments(page, SIX)
  await page.reload()
  await settle(page, 1500)
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await settle(page, 400)
    await page.screenshot({ path: outPath(`popup-jump-${scheme}.png`), fullPage: true })
    logProbe(`popup-jump-${scheme}`, summarize(await probeLayout(page, { boundSelector: 'main' })))
  }
  // On a live channel: point the popup's tab query at a Twitch tab.
  const live = await extension.context.newPage()
  await live.setViewportSize({ width: 320, height: 700 })
  await live.addInitScript(() => {
    chrome.tabs.query = (async () => [{ id: 4242, url: 'https://www.twitch.tv/fixturechan', active: true }]) as unknown as typeof chrome.tabs.query
    chrome.scripting.executeScript = (async () => [{ result: 'https://static-cdn.jtvnw.net/jtv_user_pictures/x.png' }]) as unknown as typeof chrome.scripting.executeScript
  })
  await live.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
  await settle(live, 2000)
  for (const scheme of ['dark', 'light'] as const) {
    await live.emulateMedia({ colorScheme: scheme })
    await settle(live, 400)
    await live.screenshot({ path: outPath(`popup-live-${scheme}.png`), fullPage: true })
    logProbe(`popup-live-${scheme}`, summarize(await probeLayout(live, { boundSelector: 'main' })))
  }
  await live.close()
})

for (const section of ['pulse', 'supporter', 'privacy', 'updates'] as const) {
  test(`full settings #${section} across widths`, async ({ extension, prepare }) => {
    await prepare()
    const page = extension.page
    await routeMedia(page)
    for (const width of [1280, 900, 820, 390]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#${section}`)
      await page.reload()
      await settle(page, 1200)
      await page.mouse.move(0, 0)
      await page.screenshot({ path: outPath(`settings-${section}-${width}.png`), fullPage: true })
      logProbe(`settings-${section}-${width}`, summarize(await probeLayout(page, { scopeSelector: '.pulse-host' })))
    }
  })
}

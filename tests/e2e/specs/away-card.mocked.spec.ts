import fs from 'node:fs'
import path from 'node:path'
import type { Page, Route } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, PULSE_TABS_ID } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/**
 * The Chat tab's While you were away card (away card board ★E1 + ★R1, 11 Dec),
 * at 340 px: after 7 minutes away, the card comes from content/away-card.js
 * over the oldest chat lines. It opens into the moments missed, oldest first with the biggest marked,
 * each the emote's picture, and its strip grows with the list. Every answer is
 * mocked; nothing asks StreamPulse's live site.
 */

const read = (name: string) => JSON.parse(fs.readFileSync(path.resolve(`tests/e2e/fixtures/api/${name}`), 'utf8'))
/** A 1×1 violet PNG for every emote picture. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/**
 * Runs code in the extension's own (isolated) world on `page`, where the content
 * scripts live: the page's world has its own `document` wrapper and `Date`.
 */
async function contentWorld(page: Page): Promise<(expression: string) => Promise<unknown>> {
  const cdp = await page.context().newCDPSession(page)
  const contexts: Array<{ id: number; name: string; auxData?: { type?: string; frameId?: string } }> = []
  cdp.on('Runtime.executionContextCreated', event => { contexts.push(event.context) })
  await cdp.send('Runtime.enable')
  const { frameTree } = await cdp.send('Page.getFrameTree')
  const world = contexts.find(c => c.auxData?.frameId === frameTree.frame.id && c.auxData?.type === 'isolated' && c.name.startsWith('StreamPulse'))
  if (!world) throw new Error(`no StreamPulse world among ${JSON.stringify(contexts.map(c => [c.name, c.auxData?.type]))}`)
  return async expression => {
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression, contextId: world.id, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
}

test('While you were away, on the Chat tab: opens into its moments as pictures, the strip grows with them, Esc and × close', async ({ extension, prepare }, info) => {
  test.setTimeout(120_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'chat', overlayMode: 'expanded', pollIntervalMs: 15_000, autoUpdateEnabled: true } })
  await extension.serviceWorker.evaluate(async () => chrome.storage.sync.set({ panelGlass: true }))
  const fixture = read('pulse-live-ready.json')
  const last = fixture.fullRollups.at(-1)
  const peak = fixture.peaks[0]
  const emote = (name: string) => ({ ...peak.topEmotes[0], name })
  // Before: the fixture, 1:00:00 in, its full minutes as the recent window too (Top moments lists
  // more than one only after 5 finished recent minutes). After 7 minutes away: 420 s on, with two
  // moments in between, the later one bigger.
  const before = { ...fixture, rollups: fixture.fullRollups }
  const minutes = Array.from({ length: 7 }, (_, i) => ({ ...last, offsetSeconds: 3660 + i * 60 }))
  const back = {
    ...before,
    currentOffsetSeconds: 4020,
    coverage: { ...fixture.coverage, coverageEndOffsetSeconds: 4020 },
    rollups: [...fixture.fullRollups, ...minutes],
    fullRollups: [...fixture.fullRollups, ...minutes],
    peaks: [
      ...fixture.peaks,
      { ...peak, offsetSeconds: 3720, score: 80, chatCount: 120, topEmotes: [emote('catJAM')] },
      { ...peak, offsetSeconds: 3900, score: 95, chatCount: 312, topEmotes: [emote('OMEGALUL')] },
    ],
  }
  let body: Record<string, unknown> = before
  let polls = 0
  // The channel and its by-stream poll, from `body`; only a full-window request carries fullRollups.
  const serve = async (route: Route) => {
    const url = new URL(route.request().url())
    if (!url.pathname.endsWith('/fixturechan') && !url.pathname.startsWith('/v1/extension/pulse/streams/')) return route.fallback()
    polls += 1
    await route.fulfill({ json: url.searchParams.get('window') === 'full' ? body : { ...body, fullRollups: undefined } })
  }
  await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', serve)
  await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/streams/**', serve)
  await extension.context.route('https://static-cdn.jtvnw.net/**', route => route.fulfill({ contentType: 'image/png', body: PNG }))

  const page = extension.page
  await page.setViewportSize({ width: 1440, height: 1200 })
  await openTwitchChannel(page)
  // On the Chat tab the panel's host stays hidden until the card shows: wait for Pulse's tabs.
  await expect(page.locator(`#${PULSE_TABS_ID}`)).toBeVisible({ timeout: 20_000 })
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
    col.style.width = '340px'; col.style.minWidth = '340px'; col.style.flex = 'none'
  })
  const host = page.locator(`#${PULSE_ROOT_ID}`)
  const card = host.locator('.pulse-awaycard')
  const head = card.locator('.pulse-mini-dock-main')
  const rows = card.locator('.pulse-awaycard-row')

  // Hidden and back, as the content scripts see it (the top bar's away line does the same).
  const world = await contentWorld(page)
  await expect.poll(() => world('typeof globalThis.__pulseAwayCard'), { timeout: 15_000 }).toBe('undefined')
  await world(`(() => {
    const s = globalThis.__e2eAway = { hidden: false, shift: 0 }
    const real = Date.now.bind(Date)
    Date.now = () => real() + s.shift
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => s.hidden })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (s.hidden ? 'hidden' : 'visible') })
  })()`)
  const tab = (hidden: boolean, minutes = 0) => world(`(() => {
    const s = globalThis.__e2eAway
    s.shift = ${minutes * 60_000}
    s.hidden = ${hidden}
    document.dispatchEvent(new Event('visibilitychange'))
  })()`)
  // The first poll has landed: the panel knows where the stream is.
  await expect.poll(() => polls, { timeout: 15_000 }).toBeGreaterThan(0)
  await page.waitForTimeout(2000)
  await tab(true)
  body = back
  await tab(false, 7)

  // The card, from its own script, after the poll on coming back (at most one 15 s cadence).
  await expect(card).toHaveCount(1, { timeout: 40_000 })
  expect(await world('typeof globalThis.__pulseAwayCard')).toBe('function')
  await expect(card.locator('.pulse-mini-moment-label')).toHaveText('While you were away · 7 min')
  await expect(head.locator('.pulse-mini-moment-detail')).toHaveText(/^(about )?\d+m ago · 2 moments$/)
  await expect(head).toHaveAttribute('aria-expanded', 'false')
  // The biggest one's emote as a picture, loaded; no emote names on screen.
  await expect(card.locator('.pulse-awaycard-face img')).toHaveAttribute('alt', 'OMEGALUL')
  await expect.poll(() => card.locator('.pulse-awaycard-face img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  expect(await head.textContent()).not.toMatch(/OMEGALUL|catJAM/)
  // Floating glass, a step lighter than Twitch's chat, with no outline; solid where the system turns transparency off.
  await expect(card).toHaveCSS('background-color', /^rgba?\(40, 40, 43/)
  await expect(card).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  await expect(card.locator('xpath=..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const inset = () => card.evaluate(el =>
    Math.round(el.getBoundingClientRect().top - (el.getRootNode() as ShadowRoot).host.getBoundingClientRect().top))
  // It slides in first.
  await expect.poll(inset).toBe(10)
  // Closed, the strip is the dock's 72 px.
  const strip = () => host.evaluate(el => Math.round(el.getBoundingClientRect().height))
  expect(await strip()).toBe(72)
  await page.screenshot({ path: info.outputPath('away-card-closed.png'), clip: (await host.boundingBox())! })

  // Opens into the two, oldest first, each a picture, when, and chat/min, the biggest marked; the head stops repeating a row's time.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await head.click()
  await expect(head).toHaveAttribute('aria-expanded', 'true')
  await expect(rows).toHaveCount(2)
  await expect(rows.locator('img')).toHaveCount(2)
  expect(await rows.locator('img').evaluateAll(imgs => imgs.map(img => img.getAttribute('alt')))).toEqual(['catJAM', 'OMEGALUL'])
  await expect(head.locator('.pulse-mini-moment-detail')).toHaveText('2 moments')
  await expect(rows).toHaveText([/^\d+m ago · 120 chat\/min$/, /^\d+m ago · 312 chat\/min · biggest$/])
  await expect(card.locator('.pulse-awaycard-more')).toHaveText('See them in Pulse ›')
  // The strip grows to the card: its last line is inside it, never cut.
  await expect.poll(strip).toBeGreaterThan(150)
  const cut = await card.evaluate(el => {
    const hostBox = (el.getRootNode() as ShadowRoot).host.getBoundingClientRect()
    const more = el.querySelector('.pulse-awaycard-more')!.getBoundingClientRect()
    const clipped = [...el.querySelectorAll<HTMLElement>('.pulse-mini-moment-label, .pulse-mini-moment-detail')]
      .filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.textContent)
    return { below: Math.round(more.bottom - hostBox.bottom), clipped }
  })
  expect(cut.below).toBeLessThanOrEqual(0)
  expect(cut.clipped).toEqual([])
  await page.screenshot({ path: info.outputPath('away-card-open.png'), clip: (await host.boundingBox())! })

  // A row plays its moment with the panel's Jump; what that did shows under it.
  await rows.nth(1).click()
  await expect(card.locator('.pulse-awaycard-rows > li').nth(1).locator('.pulse-mini-note')).not.toHaveText('', { timeout: 10_000 })

  // Esc closes the list, focus back on the card, and the strip goes back to 72 px.
  await rows.nth(0).focus()
  await page.keyboard.press('Escape')
  await expect(head).toHaveAttribute('aria-expanded', 'false')
  await expect(head).toBeFocused()
  await expect.poll(strip).toBe(72)

  // × closes the card.
  await card.getByRole('button', { name: 'Dismiss' }).click()
  await expect(card).toHaveCount(0)
})

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { recordTabDestinations } from '../helpers/tabDestinations.ts'
import { test, expect } from '../helpers/testFixtures.ts'

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/api')
const AVATAR_URL = 'https://static-cdn.jtvnw.net/jtv_user_pictures/fixturechan-profile_image-70x70.png'
const EMOTE_URL = 'https://cdn.7tv.app/emote/01FIXTUREKEKW/1x.webp'

const AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 70 70"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7a59"/><stop offset="1" stop-color="#9147ff"/></linearGradient></defs><rect width="70" height="70" fill="url(#g)"/><circle cx="35" cy="28" r="12" fill="#fff" opacity=".9"/><path d="M14 64c3-14 12-20 21-20s18 6 21 20z" fill="#fff" opacity=".9"/></svg>`
const EMOTE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><circle cx="14" cy="14" r="13" fill="#ffcc4d"/><path d="M7 11l4 2M21 11l-4 2" stroke="#664500" stroke-width="2" stroke-linecap="round"/><path d="M7 16c2 6 12 6 14 0z" fill="#664500"/><path d="M5 9c1-2 3-2 4-1M23 9c-1-2-3-2-4-1" stroke="#5dadec" stroke-width="2" stroke-linecap="round"/></svg>`

const PREVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 36"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1c5a6d"/><stop offset="1" stop-color="#d59a4a"/></linearGradient></defs><rect width="64" height="36" fill="url(#g)"/></svg>`

function readFixture(name: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(fixturesDir, name), 'utf8')) as Record<string, unknown>
}

/** A live payload with half an hour of minutes, a clear spike and a 7TV top emote. */
function richLivePayload(): Record<string, unknown> {
  const base = readFixture('pulse-live-ready.json')
  const current = 3 * 3600
  const rollups = Array.from({ length: 30 }, (_, index) => {
    const minute = current / 60 - 29 + index
    const wave = 620 + Math.round(180 * Math.sin(index / 3.1) + 90 * Math.sin(index / 1.3))
    const spike = index === 19 ? 1_480 : index === 20 ? 1_120 : 0
    return {
      offsetSeconds: minute * 60,
      chatCount: Math.max(wave, spike) + (index === 29 ? 520 : 0),
      sevenTvEmoteCount: 40,
      totalEmoteCount: 90,
      viewerCount: 41_200 + index * 30,
      viewerSamples: 1,
      topEmotes: [],
    }
  })
  return {
    ...base,
    startedAt: new Date(Date.now() - current * 1000).toISOString(),
    currentOffsetSeconds: current,
    rollups,
    fullRollups: rollups,
    topEmotes: [{ name: 'KEKW', count: 312, imageUrl: EMOTE_URL, provider: '7tv' }],
    peaks: [{ offsetSeconds: current - 10 * 60, seekOffsetSeconds: current - 10 * 60 - 20, score: 92, reasons: ['chat_spike'], reasonLabel: 'Chat spike', dominantSignal: 'chat' }],
  }
}

/** `preview` answers Twitch's live pictures: one by default, 'gone' as Twitch does with none (its stand-in picture). */
async function routeMedia(page: Page, preview: 'picture' | 'gone' = 'picture'): Promise<void> {
  await page.context().route('https://static-cdn.jtvnw.net/previews-ttv/**', route => preview === 'picture'
    ? route.fulfill({ contentType: 'image/svg+xml', body: PREVIEW_SVG })
    : route.fulfill({ status: 302, headers: { location: 'https://static-cdn.jtvnw.net/ttv-static/404_preview-640x360.jpg' } }))
  await page.context().route('https://static-cdn.jtvnw.net/ttv-static/**', route => route.fulfill({ contentType: 'image/svg+xml', body: PREVIEW_SVG }))
  await page.context().route('https://static-cdn.jtvnw.net/jtv_user_pictures/**', route => route.fulfill({ contentType: 'image/svg+xml', body: AVATAR_SVG }))
  await page.context().route('https://static-cdn.jtvnw.net/emoticons/**', route => route.fulfill({ contentType: 'image/svg+xml', body: EMOTE_SVG }))
  await page.context().route('https://cdn.7tv.app/emote/**', route => route.fulfill({ contentType: 'image/svg+xml', body: EMOTE_SVG }))
}

/**
 * Opened as a tab, the popup's own page is the active tab. Point its tab query
 * at a Twitch tab instead, and answer the avatar read the way Twitch would.
 */
async function pretendActiveTab(page: Page, tab: { id: number; url: string; incognito?: boolean }): Promise<void> {
  await page.addInitScript(({ tab, avatar }) => {
    chrome.tabs.query = (async () => [{ ...tab, active: true }]) as unknown as typeof chrome.tabs.query
    chrome.scripting.executeScript = (async () => [{ result: avatar }]) as unknown as typeof chrome.scripting.executeScript
  }, { tab, avatar: AVATAR_URL })
}

/** One route for the channel pulse whose answer each test step can swap. */
async function routePulse(page: Page, coverage?: Record<string, unknown>): Promise<(body: Record<string, unknown> | null) => void> {
  let current: Record<string, unknown> | null = null
  await page.context().route(/\/v1\/extension\/pulse\/channels\/[^/?]+(\?.*)?$/, route => current
    ? route.fulfill({ contentType: 'application/json', body: JSON.stringify(current) })
    : route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"fixture"}' }))
  if (coverage) {
    await page.context().route(/\/v1\/extension\/pulse\/channels\/[^/]+\/coverage(\?.*)?$/, route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(coverage) }))
  }
  return body => { current = body }
}

/** The public hub the popup reads away from a stream; null answers 503. */
async function routeHub(page: Page, body: Record<string, unknown> | null): Promise<void> {
  await page.context().route(/\/v1\/public\/hub(\?.*)?$/, route => body
    ? route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    : route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"fixture"}' }))
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter(animation => animation.effect?.getTiming().iterations !== Infinity).map(animation => animation.finished)))
}

test.describe('toolbar popup', () => {
  test('away from Twitch it shows the busiest chats on Pulse and opens one with Pulse ready', async ({ extension, prepare }, info) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await routeMedia(page)
    // One BTTV emote: BTTV serves no still picture, so the still row shows its name only.
    const hubBody = readFixture('hub-popup.json') as { topEmotes: Array<Record<string, unknown>> }
    hubBody.topEmotes[5] = { ...hubBody.topEmotes[5], name: 'plink', provider: 'bttv', imageUrl: 'https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/2x.webp', animated: true }
    await routeHub(page, hubBody)
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)

    const live = page.locator('section.pp-live')
    await expect(page.getByRole('heading', { name: 'Live on Pulse now', level: 1 })).toHaveCount(1)
    await expect(page.locator('.pp-live-count')).toHaveText('998 live')
    // Busiest chat first, as the picture; the next three are rows. A stats-only channel has no chat rate and never shows.
    const rows = page.locator('[data-popup-action="open-stream"]')
    await expect(rows).toHaveCount(4)
    await expect(page.locator('.pp-hero [data-popup-action="open-stream"]')).toHaveCount(1)
    await expect(rows.nth(0)).toHaveAccessibleName('Watch NovaRunner with Pulse. 2,596 watching, 466 chat messages a minute.')
    await expect(rows.nth(1)).toContainText('PixelPilot')
    await expect(rows.nth(2)).toContainText('MapleMoth')
    // Every one has its live picture.
    await expect(page.locator('.pp-hero img.pp-pic')).toBeVisible()
    await expect(live.locator('.pp-thumb img.pp-pic')).toHaveCount(3)
    await expect(live.locator('.pp-sr')).toContainText('LOL, 4,937 uses')
    // MO8: the emotes stand still; only the live dot rings, once, on open.
    expect(await page.locator('.pp-live-count').evaluate(element => {
      const ring = getComputedStyle(element, '::before').animationName === 'none' ? getComputedStyle(element, '::after') : getComputedStyle(element, '::before')
      return { name: ring.animationName, count: ring.animationIterationCount }
    })).toEqual({ name: 'pp-ring', count: '1' })
    // Six emotes, each its still picture; one with no still picture (BTTV) shows its name.
    await expect(live.locator('.pp-emotes li')).toHaveCount(6)
    await expect(live.locator('img.pp-emotes-pic').first()).toHaveAttribute('src', 'https://cdn.7tv.app/emote/01FZ975PV8000B4AWRZNMVNEXN/2x_static.webp')
    await expect(live.locator('.pp-emotes li').filter({ hasText: 'plink' }).locator('img')).toHaveCount(0)
    expect(await live.locator('img.pp-emotes-pic').evaluateAll(images => images.map(image => image.getAttribute('src')).filter(src => !/_static\.webp$|\/static\//.test(src ?? '')))).toEqual([])
    // The rows open Twitch, so the list needs no separate Open Twitch link.
    await expect(page.getByRole('link', { name: 'Open Twitch', exact: true })).toHaveCount(0)
    // D2: every stream row is a real new-tab link to that channel, with no tracking tags.
    await expect(rows.nth(0)).toHaveAttribute('href', 'https://www.twitch.tv/novarunner')
    await expect(rows.nth(0)).toHaveAttribute('target', '_blank')
    await expect(rows.nth(0)).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(page.locator('.pp-hero-art')).toHaveCount(0)
    // Inside Chrome's 800 x 600 popup limit, so nothing scrolls.
    expect(await page.evaluate(() => document.querySelector('main')!.getBoundingClientRect().height)).toBeLessThanOrEqual(600)
    await expect(page.getByRole('button', { name: 'My Moments', exact: true })).toHaveAccessibleDescription('Saves & history')
    const hub = page.getByRole('link', { name: 'Open the Hub', exact: true })
    await expect(hub).toHaveAccessibleDescription(/Stream history/)
    await expect(hub).toHaveAttribute('href', 'https://streampulse.stream/analytics')
    await expect(hub).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(page.getByRole('button', { name: 'Open settings', exact: true })).toBeVisible()
    // D1: Discord lives on the panel bar and in All settings, not in the popup.
    await expect(page.getByRole('link', { name: /Discord/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Discord/ })).toHaveCount(0)
    expect(await page.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(href => /utm_|[?&]ref=/.test(href ?? '')))).toEqual([])
    // Nothing about the connection while all is well.
    await expect(page.getByRole('status')).toHaveCount(0)
    await expect(page.getByText('Connected')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => [...document.images].every(image => image.complete && image.naturalWidth > 0))).toBe(true)

    await expect(live).toHaveCSS('animation-name', 'pp-rise')
    await settle(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await hub.focus()
    await expect(hub).toHaveCSS('outline-style', 'solid')
    await hub.blur()
    for (const scheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      // Colour transitions finish before the capture.
      await settle(page)
      await page.screenshot({ path: info.outputPath(`popup-elsewhere-${scheme}.png`) })
    }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(live).toHaveCSS('animation-name', 'none')
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' })

    // A row opens that stream with the Pulse panel showing.
    await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ sidebarTab: 'chat', overlayMode: 'mini' }))
    const destinations = await recordTabDestinations(extension.serviceWorker)
    await rows.nth(0).click()
    await destinations.expectOnly('https://www.twitch.tv/novarunner')
    await expect.poll(() => extension.serviceWorker.evaluate(() => chrome.storage.sync.get(['sidebarTab', 'overlayMode'])))
      .toEqual({ sidebarTab: 'pulse', overlayMode: 'expanded' })
  })

  test('with no live picture the streamer’s photo fills in', async ({ extension, prepare }, info) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await routeMedia(page, 'gone')
    await routeHub(page, readFixture('hub-popup.json'))
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await expect(page.locator('[data-popup-action="open-stream"]')).toHaveCount(4)
    await expect(page.locator('.pp-hero .pp-backdrop')).toBeVisible()
    await expect(page.locator('section.pp-live .pp-thumb .pp-face').first()).toBeVisible()
    // Twitch's grey "no preview" picture never shows.
    await page.waitForLoadState('networkidle')
    await expect(page.locator('img.pp-pic')).toHaveCount(0)
    await settle(page)
    await page.screenshot({ path: info.outputPath('popup-no-picture.png') })
  })

  test('says when StreamPulse can’t be reached, and Retry clears it', async ({ extension, prepare }) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await routeMedia(page)
    // The worker's answers, set by hand: down with older numbers, down on a channel, then well again.
    await page.addInitScript(() => {
      const state = { ok: false, asOf: Date.now() - 12 * 60_000 as number | undefined }
      Object.assign(window, { popupState: state })
      const send = chrome.runtime.sendMessage.bind(chrome.runtime) as (message: unknown) => Promise<unknown>
      chrome.runtime.sendMessage = (async (message: { type?: string }) => {
        if (message.type === 'HEALTH') return { type: 'HEALTH', ok: state.ok }
        const reply = await send(message) as { type?: string; snapshot?: object }
        return message.type === 'HUB_SNAPSHOT' && reply.snapshot ? { ...reply, snapshot: { ...reply.snapshot, asOf: state.asOf } } : reply
      }) as unknown as typeof chrome.runtime.sendMessage
    })
    await routeHub(page, readFixture('hub-popup.json'))
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    // Older numbers say so once, above them, and are not called live.
    await expect(page.getByRole('status')).toHaveText('As of 12 min ago. Can’t reach StreamPulse.')
    await expect(page.locator('.pp-live-count')).toHaveText('998 were live')
    await page.evaluate(() => Object.assign((window as unknown as { popupState: object }).popupState, { ok: true, asOf: undefined }))
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(page.getByRole('status')).toHaveCount(0)
    await expect(page.locator('.pp-live-count')).toHaveText('998 live')

    // Away from the hub numbers (here a replay) the line sits above the bar.
    await pretendActiveTab(page, { id: 4242, url: 'https://www.twitch.tv/videos/2806037629' })
    await page.reload()
    await expect(page.getByRole('status')).toHaveText('Can’t reach StreamPulse.')
    await page.evaluate(() => Object.assign((window as unknown as { popupState: object }).popupState, { ok: true }))
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(page.getByRole('status')).toHaveCount(0)
  })

  test('without the hub it falls back to plain copy, never art or invented data', async ({ extension, prepare }, info) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await routeHub(page, null)
    await extension.serviceWorker.evaluate(() => chrome.storage.session.clear())
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await expect(page.getByRole('heading', { name: 'Pulse lives beside Twitch chat' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open Twitch', exact: true })).toHaveAttribute('href', 'https://www.twitch.tv')
    await expect(page.locator('.pp-live, .pp-hero-art')).toHaveCount(0)
    await settle(page)
    await page.screenshot({ path: info.outputPath('popup-hub-down.png') })
  })

  test('jump back in offers this device\'s saves above the live list', async ({ extension, prepare }, info) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 700 })
    await routeMedia(page)
    await routeHub(page, readFixture('hub-popup.json'))
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await expect(page.locator('section.pp-live')).toBeVisible()
    await expect(page.getByText('Jump back in')).toHaveCount(0)
    // Save a moment without an account, the way the panel's Save does.
    await page.evaluate(async () => {
      const loaded = await chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'load' })
      await chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'mutate', scope: loaded.snapshot.scope, command: { kind: 'save', reference: { id: 'fixture', channel: 'fixturechan', title: 'Chat spike', vodId: '2806037629', offsetSeconds: 3600, availability: 'available' } } })
    })
    await page.reload()
    const jump = page.locator('section.pp-jumps')
    // H3: the latest save is a row of its own, and plays its replay.
    const latest = jump.locator('[data-popup-action="replay-save"]')
    await expect(latest).toContainText('fixturechan · Chat spike')
    await expect(latest).toContainText('Last saved · 1 save on this device')
    // It takes the place of one busy row, so the popup stays inside Chrome's 600 px.
    await expect(page.locator('section.pp-live h2').first()).toHaveText('Jump back in')
    await expect(page.locator('section.pp-live .pp-chan-row')).toHaveCount(2)
    expect(await page.evaluate(() => document.querySelector('main')!.getBoundingClientRect().height)).toBeLessThanOrEqual(600)
    await settle(page)
    await page.screenshot({ path: info.outputPath('popup-jump-back-in.png') })
    const destinations = await recordTabDestinations(extension.serviceWorker)
    await latest.click()
    await destinations.expectOnly('https://www.twitch.tv/videos/2806037629?t=3600s')
  })

  test('in a private window it leaves out jump back in and never asks for My Moments', async ({ extension, prepare }) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 700 })
    await routeMedia(page)
    await routeHub(page, readFixture('hub-popup.json'))
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    // The regular profile holds a device save that its own popup would offer.
    await page.evaluate(async () => {
      const loaded = await chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'load' })
      await chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'mutate', scope: loaded.snapshot.scope, command: { kind: 'save', reference: { id: 'fixture', channel: 'fixturechan', title: 'Chat spike', vodId: '2806037629', offsetSeconds: 3600, availability: 'available' } } })
    })
    // Allowed in Incognito, the popup opens over a private window's tab. Its
    // messages carry no tab, so only the popup can tell the window is private.
    await pretendActiveTab(page, { id: 4242, url: 'https://example.com/', incognito: true })
    await page.addInitScript(() => {
      const sent: string[] = []
      ;(globalThis as { __popupSent?: string[] }).__popupSent = sent
      const send = chrome.runtime.sendMessage.bind(chrome.runtime) as (...args: unknown[]) => unknown
      chrome.runtime.sendMessage = ((message: { type?: string; action?: string }, ...rest: unknown[]) => {
        sent.push([message?.type, message?.action].filter(Boolean).join(':'))
        return send(message, ...rest)
      }) as unknown as typeof chrome.runtime.sendMessage
    })
    await page.reload()
    await expect(page.locator('section.pp-live')).toBeVisible()
    await expect(page.getByText('Jump back in')).toHaveCount(0)
    await expect(page.getByText(/on this device/)).toHaveCount(0)
    const sent = await page.evaluate(() => (globalThis as { __popupSent?: string[] }).__popupSent ?? [])
    expect(sent).toContain('HUB_SNAPSHOT')
    expect(sent.filter(type => type.startsWith('MY_MOMENTS'))).toEqual([])
  })

  test('on a live channel it shows that stream: avatar, live chat, viewers, top emote and the panel’s top moment', async ({ extension, prepare }, info) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await routeMedia(page)
    const setPulse = await routePulse(page, { ...readFixture('coverage-active.json'), displayName: 'FixtureChan' })
    setPulse(richLivePayload())
    await pretendActiveTab(page, { id: 4242, url: 'https://www.twitch.tv/FixtureChan' })
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)

    const top = page.locator('header.pp-hero')
    const card = page.locator('section.pp-pad')
    await expect(top.getByRole('heading', { name: 'FixtureChan', level: 1 })).toBeVisible()
    await expect(top.locator('.pp-badge')).toHaveText('Live')
    await expect(top.locator('.pp-meta')).toHaveText(/^Just Chatting · 3h 0m$/)
    await expect(top.locator('img.pp-face')).toHaveAttribute('src', AVATAR_URL)
    await expect(top.locator('img.pp-pic')).toBeVisible()
    await expect(card.locator('.pp-rate')).toHaveText(/^[\d,]+ \/min$/)
    await expect(card.getByRole('img', { name: /^Chat, last \d+ min\. Latest minute: [\d,]+ messages\.$/ })).toBeVisible()
    await expect(card.locator('.pp-spark-line')).toHaveAttribute('d', /^M[\d. L]+$/)
    const facts = card.locator('.pp-fact')
    await expect(facts).toHaveCount(3)
    await expect(facts.nth(0)).toHaveText('Watching42.1K')
    await expect(facts.nth(1)).toHaveText('Top emoteKEKW, 312 uses')
    // MO8: the popup rests, so the top emote shows its still picture.
    await expect(card.locator('img.pp-emote')).toHaveAttribute('src', 'https://cdn.7tv.app/emote/01FIXTUREKEKW/2x_static.webp')
    // The panel's #1: time into the stream, minute-only so 'about' (M, K1); why is on hover and read out.
    await expect(card.locator('.pp-moment time')).toHaveText('about 2:50:00')
    await expect(card.locator('.pp-moment')).toHaveAttribute('title', 'Chat spike')
    await expect(card.locator('.pp-moment')).toHaveText('Top momentabout 2:50:00, Chat spike')
    await expect(card.getByRole('button', { name: 'Open Pulse panel' })).toBeVisible()
    await expect(card.locator('[data-popup-action="open-analytics"]')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => [...document.images].every(image => image.complete && image.naturalWidth > 0))).toBe(true)

    await settle(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const scheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      // Colour transitions finish before the capture.
      await settle(page)
      await page.screenshot({ path: info.outputPath(`popup-live-${scheme}.png`) })
    }
  })

  test('a top moment that is only the start of the stream says so (E1)', async ({ extension, prepare }) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await routeMedia(page)
    const setPulse = await routePulse(page, { ...readFixture('coverage-active.json'), displayName: 'FixtureChan' })
    // The only ranked moment is a hello spike, so the popup tags it Stream start.
    setPulse({ ...richLivePayload(), peaks: [{ offsetSeconds: 60, score: 99, reasons: ['emote_spike'], reasonLabel: 'Emote spike', dominantSignal: 'seventv', emoteCount: 300 }] })
    await pretendActiveTab(page, { id: 4242, url: 'https://www.twitch.tv/FixtureChan' })
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    const moment = page.locator('.pp-moment')
    await expect(moment.locator('time')).toHaveText('about 0:01:00')
    await expect(moment).toHaveAttribute('title', 'Emote spike · Stream start')
    await expect(moment.locator('.pp-sr')).toHaveText(', Emote spike, Stream start')
    // The time is never cut, whatever the font.
    expect(await moment.locator('dd').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

  test('opening the Pulse panel targets the Twitch tab and stores the expanded Pulse view', async ({ extension, prepare }) => {
    await prepare()
    const twitch = await extension.context.newPage()
    await twitch.goto('https://www.twitch.tv/fixturechan', { waitUntil: 'domcontentloaded' })
    const tabId = await extension.serviceWorker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://www.twitch.tv/fixturechan' })
      return tab?.id ?? -1
    })
    expect(tabId).toBeGreaterThan(0)
    await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ sidebarTab: 'chat', overlayMode: 'mini' }))

    const page = await extension.context.newPage()
    await pretendActiveTab(page, { id: tabId, url: 'https://www.twitch.tv/fixturechan' })
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await page.getByRole('button', { name: 'Open Pulse panel' }).click()
    await expect.poll(() => extension.serviceWorker.evaluate(() => chrome.storage.sync.get(['sidebarTab', 'overlayMode'])))
      .toEqual({ sidebarTab: 'pulse', overlayMode: 'expanded' })
  })

  test('the gear, My Moments and Supporter ask the panel for its Settings window, and use the StreamPulse page where there is none', async ({ extension, prepare }) => {
    await prepare()
    const ask = async (url: string, shown: boolean, name: string) => {
      const page = await extension.context.newPage()
      await page.addInitScript(({ url, shown }) => {
        const sent: unknown[] = []
        Object.assign(window, { sent, close: () => { sent.push('closed') } })
        chrome.tabs.query = (async () => [{ id: 4242, url, active: true }]) as unknown as typeof chrome.tabs.query
        chrome.scripting.executeScript = (async () => [{ result: shown }]) as unknown as typeof chrome.scripting.executeScript
        chrome.tabs.sendMessage = (async (_tab: number, message: unknown) => { sent.push(message); return true }) as unknown as typeof chrome.tabs.sendMessage
        chrome.tabs.update = (async () => ({})) as unknown as typeof chrome.tabs.update
        const send = chrome.runtime.sendMessage.bind(chrome.runtime) as (message: unknown) => Promise<unknown>
        chrome.runtime.sendMessage = (async (message: { type?: string }) => {
          if (message.type !== 'OPEN_SETTINGS_HOST') return send(message)
          sent.push(message)
          return { type: 'OPEN_SETTINGS_HOST', ok: true }
        }) as unknown as typeof chrome.runtime.sendMessage
      }, { url, shown })
      await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
      await page.getByRole('button', { name }).click()
      const sent = () => page.evaluate(() => (window as unknown as { sent: unknown[] }).sent)
      await expect.poll(async () => (await sent()).length).toBeGreaterThan(url.includes('twitch.tv/') ? 1 : 0)
      const all = await sent()
      await page.close()
      return all
    }
    for (const [name, section] of [['Open settings', 'pulse'], [/^My Moments/, 'moments'], [/^Supporter/, 'supporter']] as const) {
      for (const url of ['https://www.twitch.tv/fixturechan', 'https://www.twitch.tv/videos/2806037629']) {
        expect(await ask(url, true, name as string)).toEqual([{ type: 'OPEN_PULSE_SIDEBAR', settings: section }, 'closed'])
      }
      expect(await ask('https://www.twitch.tv/fixturechan', false, name as string)).toContainEqual({ type: 'OPEN_SETTINGS_HOST', section })
      expect(await ask('https://example.com/', true, name as string)).toEqual([{ type: 'OPEN_SETTINGS_HOST', section }])
    }
  })

  test('on an offline channel the primary button opens its Analytics in one click', async ({ extension, prepare }, info) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await routeMedia(page)
    await page.addInitScript(({ avatar }) => {
      chrome.tabs.query = (async () => [{ id: 4242, url: 'https://www.twitch.tv/fixturechan', active: true }]) as unknown as typeof chrome.tabs.query
      chrome.scripting.executeScript = (async () => [{ result: avatar }]) as unknown as typeof chrome.scripting.executeScript
      chrome.tabs.sendMessage = (async () => undefined) as unknown as typeof chrome.tabs.sendMessage
      const created: string[] = []
      ;(window as unknown as { created: string[] }).created = created
      chrome.tabs.create = (async (props: { url?: string }) => { created.push(props.url ?? ''); return {} }) as unknown as typeof chrome.tabs.create
    }, { avatar: AVATAR_URL })
    const setPulse = await routePulse(page)
    setPulse({ ...readFixture('pulse-offline.json'), endedAt: new Date(Date.now() - 26 * 3_600_000).toISOString() })
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await expect(page.locator('.pp-badge')).toHaveText('Offline')

    // No panel step first: the primary button is the channel's Analytics.
    await expect(page.getByRole('button', { name: 'Open Pulse panel' })).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: 'this page has none' })).toHaveCount(0)
    const analytics = page.getByRole('link', { name: /^fixturechan in the Hub/ })
    await expect(analytics).toContainText('(opens in a new tab)')
    await settle(page)
    await page.screenshot({ path: info.outputPath('popup-offline-analytics.png') })
    // D2: a real new-tab link, so hover shows the address and middle click works.
    await expect(analytics).toHaveAttribute('href', /\/analytics\/fixturechan$/)
    await expect(analytics).toHaveAttribute('target', '_blank')
  })

  test('on a live channel page with no Pulse panel to show it stays open and offers the channel in the Hub', async ({ extension, prepare }) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await routeMedia(page)
    await page.addInitScript(({ avatar }) => {
      chrome.tabs.query = (async () => [{ id: 4242, url: 'https://www.twitch.tv/fixturechan', active: true }]) as unknown as typeof chrome.tabs.query
      chrome.scripting.executeScript = (async (injection: { args?: unknown[] }) => [{ result: injection.args?.[0] === 'streamclone-pulse-root' ? false : avatar }]) as unknown as typeof chrome.scripting.executeScript
      chrome.tabs.sendMessage = (async () => undefined) as unknown as typeof chrome.tabs.sendMessage
      const created: string[] = []
      ;(window as unknown as { created: string[] }).created = created
      chrome.tabs.create = (async (props: { url?: string }) => { created.push(props.url ?? ''); return {} }) as unknown as typeof chrome.tabs.create
    }, { avatar: AVATAR_URL })
    const setPulse = await routePulse(page)
    setPulse(richLivePayload())
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await expect(page.locator('.pp-badge')).toHaveText('Live')

    await page.getByRole('button', { name: 'Open Pulse panel' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'The Pulse panel opens beside Twitch chat, and this page has none.' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open Pulse panel' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /^fixturechan in the Hub/ })).toHaveAttribute('href', /\/analytics\/fixturechan$/)
  })

  test('says plainly when a channel is offline, uncharted or unreachable', async ({ extension, prepare }, info) => {
    await prepare()
    const page = extension.page
    await page.setViewportSize({ width: 320, height: 600 })
    await routeMedia(page)
    await pretendActiveTab(page, { id: 4242, url: 'https://www.twitch.tv/fixturechan' })

    const setPulse = await routePulse(page)
    const yesterdayNoon = new Date()
    yesterdayNoon.setDate(yesterdayNoon.getDate() - 1)
    yesterdayNoon.setHours(12, 0, 0, 0)
    setPulse({ ...readFixture('pulse-offline.json'), endedAt: yesterdayNoon.toISOString() })
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await expect(page.locator('.pp-badge')).toHaveText('Offline')
    // A 'Last live' label, then the Hub's words (Z08): 'Yesterday' and the clock time.
    await expect(page.locator('.pp-meta .pp-k')).toHaveText('Last live')
    await expect(page.locator('.pp-meta')).toContainText(/Last live Yesterday 12:00\sPM/)
    await settle(page)
    await page.screenshot({ path: info.outputPath('popup-offline.png') })

    setPulse({ ...richLivePayload(), rosterEligible: false })
    await extension.serviceWorker.evaluate(() => chrome.storage.session.clear())
    await page.reload()
    // Why there is no chart, and no button into a panel with nothing in it.
    await expect(page.locator('.pp-note')).toHaveText('Not chartedStreamPulse only charts Twitch’s busiest channels.')
    await expect(page.locator('[data-popup-action="open-pulse"]')).toHaveCount(0)
    await expect(page.locator('[data-popup-action="open-hub"]')).toBeVisible()

    // Offline and not charted: still no primary button, not even Analytics.
    setPulse({ ...readFixture('pulse-offline.json'), rosterEligible: false })
    await extension.serviceWorker.evaluate(() => chrome.storage.session.clear())
    await page.reload()
    await expect(page.locator('.pp-badge')).toHaveText('Offline')
    await expect(page.locator('.pp-note')).toContainText('Not charted')
    await expect(page.locator('[data-popup-action="open-pulse"], [data-popup-action="open-analytics"]')).toHaveCount(0)

    setPulse(null)
    await extension.serviceWorker.evaluate(() => chrome.storage.session.clear())
    await page.reload()
    await expect(page.getByText('Couldn’t load chat activity')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
    await settle(page)
    await page.screenshot({ path: info.outputPath('popup-error.png') })
  })

  test('on a Twitch product page it offers live streams to pick instead of a dead button', async ({ extension, prepare }) => {
    await prepare()
    const page = extension.page
    await routeMedia(page)
    await routeHub(page, readFixture('hub-popup.json'))
    await pretendActiveTab(page, { id: 4242, url: 'https://www.twitch.tv/directory/following' })
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await expect(page.getByRole('heading', { name: 'Pick a stream' })).toBeVisible()
    await expect(page.locator('[data-popup-action="open-stream"]')).toHaveCount(4)
    // Already on Twitch: no "Open Twitch" and no Pulse-panel button.
    await expect(page.locator('[data-popup-action="open-pulse"]')).toHaveCount(0)
  })

  for (const path of ['fixturechan', 'videos/2806037629']) {
    test('keeps the popup open if the Twitch tab stops responding on ' + path, async ({ extension, prepare }) => {
      await prepare()
      const page = extension.page
      await routeMedia(page)
      const setPulse = await routePulse(page)
      setPulse(richLivePayload())
      await pretendActiveTab(page, { id: 4242, url: 'https://www.twitch.tv/' + path })
      await page.addInitScript(() => {
        chrome.tabs.sendMessage = (async () => { throw new Error('No receiving end') }) as unknown as typeof chrome.tabs.sendMessage
        window.close = () => { document.body.dataset.closed = 'true' }
      })
      await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
      await page.getByRole('button', { name: 'Open Pulse panel' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Refresh the Twitch tab' })).toBeVisible({ timeout: 3000 })
      await expect(page.locator('body')).not.toHaveAttribute('data-closed')
      await expect(page.getByRole('button', { name: 'Open Pulse panel' })).toBeEnabled()
    })
  }

  test('on a replay it offers the Pulse panel for that VOD', async ({ extension, prepare }) => {
    await prepare()
    const page = extension.page
    await pretendActiveTab(page, { id: 4242, url: 'https://www.twitch.tv/videos/2806037629' })
    await page.goto(`chrome-extension://${extension.extensionId}/popup/index.html`)
    await expect(page.getByRole('heading', { name: 'Watching a replay' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open Pulse panel' })).toBeVisible()
  })
})

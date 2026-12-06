import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'

// Original fixture emotes, served from a known emote CDN address.
const emoteUrl = (name: string) => `https://cdn.7tv.app/emote/${name}/1x.webp`
const EMOTE_URL = emoteUrl('pulseHype')
const serveEmotes = (context: import('@playwright/test').BrowserContext) => context.route('https://cdn.7tv.app/**', route => route.fulfill({
  body: readFileSync(resolve(import.meta.dirname, `../fixtures/store-emotes/${new URL(route.request().url()).pathname.split('/')[2]}.svg`)),
  contentType: 'image/svg+xml',
}))

/** Gives the fixture page the chat list Twitch draws, and a way to say lines into it. */
async function startChat(page: Page) {
  await page.evaluate(() => {
    const area = document.querySelector('[data-test-selector="chat-scrollable-area"]')!
    const list = document.createElement('div')
    list.dataset.testSelector = 'chat-scrollable-area__message-container'
    area.append(list)
  })
}
async function say(page: Page, count: number, emote?: string) {
  await page.evaluate(({ count, emote, src }) => {
    const list = document.querySelector('[data-test-selector="chat-scrollable-area__message-container"]')!
    for (let i = 0; i < count; i++) {
      const line = document.createElement('div')
      line.className = 'chat-line__message'
      line.innerHTML = `<span>viewer${i}</span>: ${emote ? `<img class="chat-line__message--emote" alt="${emote}" src="${src}">` : 'hello'}`
      list.append(line)
    }
  }, { count, emote, src: emote ? emoteUrl(emote) : '' })
}
/** One second of chat. */
async function second(page: Page, count: number, emote?: string) {
  await say(page, count, emote)
  await page.waitForTimeout(1000)
}

test('a chat spike shows who led it to everyone, and a Supporter\'s emote celebrates', async ({ extension, prepare }, info) => {
  test.setTimeout(90_000)
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  // The spike line is the emote tube's label. Since 2 Dec the default top is Chat right now + Top emote now, so the tube is picked here.
  await extension.serviceWorker.evaluate(() => chrome.storage.local.set({ panelTop: { pick: ['tube'], still: false } }))
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({
    pulseBanner: { mode: 'still', intensity: 35, title: '' },
    pulseSpikeEmotes: { fixturechan: { emote: 'pulseHype', kind: 'rain' } },
  }))
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  await serveEmotes(extension.context)
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  const header = root.locator('header.pulse-personal-banner')
  await expect(header.locator('.pulse-banner-art')).toHaveAttribute('data-mode', 'still')
  await startChat(page)
  // Ten calm seconds give chat its usual speed, whatever the panel's last minute said, with other emotes said now and then.
  for (let i = 0; i < 11; i++) await second(page, 1, ['ggClap', 'wowPop', 'pulseLove', undefined][i % 4])
  await expect(header).not.toContainText('Spike')
  // Chat jumps to eight times usual, led by one emote.
  await second(page, 8, 'pulseHype')
  await say(page, 8, 'pulseHype')
  await expect(header).toContainText('Spike · led by pulseHype', { timeout: 3000 })
  const fx = header.locator('.pulse-spike-fx[data-kind="rain"]')
  await expect(fx).toHaveCount(1)
  await expect(fx.locator('img')).toHaveCount(16)
  await expect(fx.locator('img').first()).toHaveAttribute('src', EMOTE_URL)
  // It plays at full strength, whatever the backdrop's intensity.
  await expect(fx).toHaveCSS('opacity', '1')
  await page.waitForTimeout(1000)
  await header.screenshot({ path: info.outputPath('spike-rain-supporter.png') })
  // It plays once: still in the header, the falling emotes have ended.
  await page.waitForTimeout(2200)
  await header.screenshot({ path: info.outputPath('spike-rain-after.png') })
  // The spike ends when chat calms.
  for (let i = 0; i < 4; i++) await second(page, 1)
  await expect(header).not.toContainText('Spike', { timeout: 3000 })
  await expect(header.locator('.pulse-spike-fx')).toHaveCount(0)

})

test('without Supporter, a chat spike still shows who led it, and nothing celebrates', async ({ extension, prepare }, info) => {
  test.setTimeout(60_000)
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  // The spike line is the emote tube's label. Since 2 Dec the default top is Chat right now + Top emote now, so the tube is picked here.
  await extension.serviceWorker.evaluate(() => chrome.storage.local.set({ panelTop: { pick: ['tube'], still: false } }))
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ pulseSpikeEmotes: { fixturechan: { emote: 'pulseHype', kind: 'rain' } } }))
  await serveEmotes(extension.context)
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const header = page.locator('#streamclone-pulse-root header.pulse-personal-banner')
  await startChat(page)
  for (let i = 0; i < 11; i++) await second(page, 1)
  await second(page, 8, 'pulseHype')
  await say(page, 8, 'pulseHype')
  await expect(header).toContainText('Spike · led by pulseHype', { timeout: 3000 })
  await expect(header.locator('.pulse-spike-fx, .pulse-banner-art img')).toHaveCount(0)
  await header.screenshot({ path: info.outputPath('spike-free.png') })
})

import { test as base, expect } from '@playwright/test'
import { closeExtensionContext, launchExtensionContext, seedExtensionStorage, type LaunchedExtension } from '../helpers/extensionContext.ts'
import { installMockApi } from '../helpers/mockApi.ts'
import { CHAT_URL, evidencePath, registeredChatScripts, serveChatPage, setViewerSetting } from '../helpers/chatBadges.ts'
import { chatLine, type ChatFixtureStyle } from '../../fixtures/chat-badges/chatMarkup.ts'

/**
 * Chat effects, packaged: the worker registers the separate
 * content/chat-effects.js chunk for Twitch while "Show chat effects" is on (the
 * default), and a message that starts with a colour or a motion
 * (`gold:wave: hi`) shows the rest in that colour, moving once. Turning the
 * setting off removes every effect and the registration.
 *
 * Run headless with the chromium channel (PULSE_EXTENSION_HEADLESS=1,
 * PULSE_EXTENSION_BROWSER_CHANNEL=chromium). Nothing reaches Twitch or the
 * hosted API.
 */
const STYLES: ChatFixtureStyle[] = ['native', 'bttv', 'ffz', '7tv']

function lines(style: ChatFixtureStyle): string {
  return [
    chatLine(style, { login: 'viewer_one', text: 'gold:wave: GG that was insane' }),
    chatLine(style, { login: 'viewer_two', text: 'just chatting here' }),
    chatLine(style, { login: 'viewer_three', text: 'red: alert' }),
  ].join('')
}

type Fixtures = { extension: LaunchedExtension; style: { current: ChatFixtureStyle } }

const test = base.extend<Fixtures>({
  extension: async ({}, use) => {
    const launched = await launchExtensionContext({ viewport: { width: 760, height: 640 } })
    await use(launched)
    await closeExtensionContext(launched)
  },
  style: [async ({ extension }, use) => {
    const style = { current: 'native' as ChatFixtureStyle }
    const api = await installMockApi(extension.context, 'live-ready')
    await serveChatPage(extension.context, () => style.current, () => ({ width: 340, theme: 'dark', lines: lines(style.current) }))
    await seedExtensionStorage(extension.serviceWorker)
    await use(style)
    await api.dispose()
  }, { auto: true }],
})

async function effects(page: import('@playwright/test').Page) {
  return page.evaluate(() => ({
    style: document.getElementById('streampulse-chat-effects') !== null,
    copies: Array.from(document.querySelectorAll('.sp-fx'), copy => copy.textContent),
    colours: Array.from(document.querySelectorAll('[data-sp-fx-c]'), line => line.getAttribute('data-sp-fx-c')),
    moving: document.querySelectorAll('[data-sp-fx-m]').length,
    letters: document.querySelectorAll('.sp-fx-l').length,
  }))
}

test.describe('Chat effects', () => {
  for (const chat of STYLES) {
    test(`${chat}: a prefixed message takes its colour and motion; others are left as typed`, async ({ extension, style }, testInfo) => {
      style.current = chat
      const page = extension.page
      await page.goto(CHAT_URL, { waitUntil: 'load' })
      await expect.poll(async () => (await effects(page)).copies, { timeout: 20_000 }).toEqual(['GG that was insane', 'alert'])
      const seen = await effects(page)
      expect(seen).toMatchObject({ style: true, colours: ['gold', 'red'], moving: 1, letters: 15 })
      // Twitch's own text is still there, as typed, for screen readers and copying.
      expect(await page.locator('[data-sp-fx-src]').first().textContent()).toBe('gold:wave: GG that was insane')
      expect(await registeredChatScripts(extension.serviceWorker)).toContain('pulse-chat-effects')
      await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, `chat-effects-${chat}-dark-340.png`) })
    })
  }

  test('a new message plays as it arrives; turning the setting off removes everything, on brings it back', async ({ extension }) => {
    const page = extension.page
    await page.goto(CHAT_URL, { waitUntil: 'load' })
    await expect.poll(async () => (await effects(page)).copies.length, { timeout: 20_000 }).toBe(2)
    await page.evaluate(html => {
      document.querySelector('[role="log"]')!.insertAdjacentHTML('beforeend', html)
    }, chatLine('native', { login: 'viewer_four', text: 'cyan:bounce: new one' }))
    await expect.poll(() => page.evaluate(() => document.querySelector('[data-sp-fx-c="cyan"]')?.getAttribute('data-sp-fx-p') ?? null)).toBe('a')
    const fxAnimations = () => page.evaluate(() => document.getAnimations().map(animation => (animation as CSSAnimation).animationName ?? '').filter(name => name.startsWith('sp-fx-')))
    // The new line's letters really animate (bounce), a bounded number of times.
    expect(await fxAnimations()).toContain('sp-fx-bounce-a')
    // Lines already on screen when the script started stay still.
    expect(await page.evaluate(() => document.querySelector('[data-sp-fx-c="gold"]')?.getAttribute('data-sp-fx-p'))).toBe('s')
    // Reduced motion: colour only; pointing at a line plays nothing.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.locator('[data-sp-fx-c="gold"] .sp-fx-l').first().hover()
    expect(await page.evaluate(() => document.querySelector('[data-sp-fx-c="gold"]')?.getAttribute('data-sp-fx-p'))).toBe('a')
    expect(await fxAnimations()).toEqual([])
    await page.emulateMedia({ reducedMotion: 'no-preference' })

    await setViewerSetting(extension.serviceWorker, { chatEffectsEnabled: false })
    await expect.poll(async () => effects(page)).toMatchObject({ style: false, copies: [], colours: [], moving: 0 })
    expect(await page.locator('[data-sp-fx-src], [data-sp-fx-i]').count()).toBe(0)
    await expect.poll(() => registeredChatScripts(extension.serviceWorker)).not.toContain('pulse-chat-effects')

    await setViewerSetting(extension.serviceWorker, { chatEffectsEnabled: true })
    await expect.poll(async () => (await effects(page)).colours, { timeout: 20_000 }).toEqual(['gold', 'red', 'cyan'])
  })
})

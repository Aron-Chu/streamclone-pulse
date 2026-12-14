import { test as base, expect } from '@playwright/test'
import { closeExtensionContext, launchExtensionContext, seedExtensionStorage, type LaunchedExtension } from '../helpers/extensionContext.ts'
import { installMockApi } from '../helpers/mockApi.ts'
import { linkDevice, LINKED_DEVICE, supporterBody } from '../helpers/supporterMembership.ts'
import {
  BADGE_LIST_URL,
  CHAT_URL,
  decorations,
  evidencePath,
  registeredChatScripts,
  serveBadgeList,
  serveChatPage,
  setViewerSetting,
  type BadgeListServer,
} from '../helpers/chatBadges.ts'
import { FIXTURE_LIST, FIXTURE_PEOPLE, chatLine, type ChatFixtureStyle } from '../../fixtures/chat-badges/chatMarkup.ts'
import type { Entry } from '../../helpers/chatBadgeSigner.ts'
import { CHAT_BADGE_CONSENT_VERSION } from '../../../src/shared/chatBadges.ts'

/**
 * Seen in chat, packaged: the worker downloads and verifies the signed
 * Supporter list, registers the separate content/chat-badges.js chunk for
 * Twitch, and the chunk adds crests and paint to chat lines in each chat
 * style (Twitch native, BTTV, FFZ, 7TV) at the ~340 px chat column.
 *
 * Run headless with the chromium channel (PULSE_EXTENSION_HEADLESS=1,
 * PULSE_EXTENSION_BROWSER_CHANNEL=chromium). PULSE_CHAT_BADGES_EVIDENCE_DIR
 * names a folder for the screenshots.
 *
 * The opt-in journey needs a PULSE_EXTENSION_TWITCH_SIGNIN=tester build (the
 * Twitch window is replaced by a stub in the worker; nothing reaches Twitch).
 */
const STAGE = process.env.PULSE_EXTENSION_TWITCH_SIGNIN === 'tester' || process.env.PULSE_EXTENSION_TWITCH_SIGNIN === 'public' ? 'on' : 'off'
const API = 'https://api.streampulse.stream'
const STYLES: ChatFixtureStyle[] = ['native', 'bttv', 'ffz', '7tv']
const LISTED = new Set(FIXTURE_LIST.map(entry => entry[1]))

type Fixtures = { extension: LaunchedExtension; list: BadgeListServer; style: { current: ChatFixtureStyle; theme: 'dark' | 'light'; lines?: string } }

const test = base.extend<Fixtures>({
  extension: async ({}, use) => {
    const launched = await launchExtensionContext({ viewport: { width: 760, height: 640 } })
    await use(launched)
    await closeExtensionContext(launched)
  },
  style: async ({}, use) => { await use({ current: 'native', theme: 'dark' }) },
  // Auto: every test gets the mocked API and Twitch, so nothing reaches the real ones.
  list: [async ({ extension, style }, use) => {
    const api = await installMockApi(extension.context, 'live-ready')
    // Registered after the catch-all API mock, so these win.
    const list = await serveBadgeList(extension.context, FIXTURE_LIST as Entry[])
    await serveChatPage(extension.context, () => style.current, () => ({ width: 340, theme: style.theme, lines: style.lines }))
    await seedExtensionStorage(extension.serviceWorker)
    await use(list)
    await api.dispose()
  }, { auto: true }],
})

async function openChat(extension: LaunchedExtension) {
  const page = extension.page
  await page.goto(CHAT_URL, { waitUntil: 'load' })
  return page
}

async function expectDecorated(page: import('@playwright/test').Page, count: number) {
  await expect.poll(async () => (await decorations(page)).crests, { timeout: 20_000 }).toBe(count)
}

test.describe('Seen in chat: crests in each chat style', () => {
  for (const chat of STYLES) {
    test(`${chat}: listed Supporters get a crest and paint, nobody else; new lines are decorated as they arrive`, async ({ extension, list, style }, testInfo) => {
      style.current = chat
      const page = await openChat(extension)
      await expectDecorated(page, FIXTURE_LIST.length)
      const seen = await decorations(page)
      expect(seen.style).toBe(true)
      for (const line of seen.byLine) {
        const person = FIXTURE_PEOPLE.find(candidate => (candidate.display ?? candidate.login) === line.name)!
        if (LISTED.has(person.login)) {
          const entry = FIXTURE_LIST.find(candidate => candidate[1] === person.login)!
          expect(line.crest, person.login).toBe(String(entry[2]))
          // paint 0 = no finish equipped: crest only.
          expect(line.paint, person.login).toBe(entry[3] === 0 ? null : String(entry[3]))
        } else {
          expect(line, person.login).toMatchObject({ crest: null, paint: null })
        }
      }
      expect(seen.byLine[0].label).toBe('StreamPulse Supporter, 12 months')
      // The list request carries nothing about the viewer or the page.
      expect(list.requests.length).toBeGreaterThanOrEqual(1)
      for (const request of list.requests) {
        expect(new URL(request.url()).search).toBe('')
        const headers = request.headers()
        expect(headers.authorization).toBeUndefined()
        expect(headers.cookie).toBeUndefined()
        expect(headers.referer).toBeUndefined()
        expect(request.method()).toBe('GET')
      }
      expect(await registeredChatScripts(extension.serviceWorker)).toContain('pulse-chat-badges')
      await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, `chat-badges-${chat}-dark-340.png`) })

      // Live chat: 40 more lines, a quarter from listed Supporters.
      const more = Array.from({ length: 40 }, (_, i) => chatLine(chat, i % 4 === 0
        ? { login: 'crest_glass', display: 'Crest_Glass', id: '10000001', text: `line ${i}` }
        : { login: `viewer_${i}`, display: `Viewer_${i}`, id: String(20000000 + i), text: `line ${i}` })).join('')
      await page.evaluate(html => {
        const container = document.querySelector('.seventv-chat-list') ?? document.querySelector('[data-test-selector="chat-scrollable-area__message-container"]')!
        const holder = document.createElement('div')
        holder.innerHTML = html
        for (const node of [...holder.children]) container.append(node)
      }, more)
      await expectDecorated(page, FIXTURE_LIST.length + 10)
    })
  }

  test('light theme: darker paint stops, same placement', async ({ extension, style }, testInfo) => {
    style.theme = 'light'
    const page = await openChat(extension)
    await expectDecorated(page, FIXTURE_LIST.length)
    const fill = await page.evaluate(() => getComputedStyle(document.querySelector('[data-sp-paint="1"]')!).getPropertyValue('--sp-a').trim())
    expect(fill).toBe('#0e7490')
    await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, 'chat-badges-native-light-340.png') })
  })
})

test.describe('Seen in chat: viewer setting, kill switch and motion', () => {
  test('turning crests off removes every crest, the stylesheet and the registration, and stops downloads; on brings them back', async ({ extension, list }) => {
    const page = await openChat(extension)
    await expectDecorated(page, FIXTURE_LIST.length)
    await setViewerSetting(extension.serviceWorker, { chatSupporterCrestsEnabled: false })
    await expect.poll(async () => decorations(page)).toMatchObject({ style: false, crests: 0, painted: 0 })
    await expect.poll(() => registeredChatScripts(extension.serviceWorker)).not.toContain('pulse-chat-badges')
    expect(await page.evaluate(() => document.querySelectorAll('[data-sp-wave], .sp-cb-crest').length)).toBe(0)
    const before = list.requests.length
    await page.reload({ waitUntil: 'load' })
    await page.waitForTimeout(1_500)
    expect(list.requests.length).toBe(before)
    expect((await decorations(page)).crests).toBe(0)

    await setViewerSetting(extension.serviceWorker, { chatSupporterCrestsEnabled: true })
    await expectDecorated(page, FIXTURE_LIST.length)
  })

  test('404 from the list (feature off on the server) injects nothing', async ({ extension, list }) => {
    list.set({ status: 404 })
    const page = await openChat(extension)
    await expect.poll(() => list.requests.length).toBeGreaterThanOrEqual(1)
    await page.waitForTimeout(1_500)
    expect(await decorations(page)).toMatchObject({ style: false, crests: 0, painted: 0 })
    expect(await registeredChatScripts(extension.serviceWorker)).not.toContain('pulse-chat-badges')
  })

  test('a list signed with an unpinned key is refused: nothing injected', async ({ extension, list }) => {
    void list
    const { signList, makeDoc } = await import('../../helpers/chatBadgeSigner.ts')
    await extension.context.route(`${BADGE_LIST_URL}*`, route => route.fulfill({
      status: 200,
      body: signList(makeDoc(FIXTURE_LIST as Entry[], { env: 'sandbox' }), { seed: Buffer.alloc(32, 9) }),
    }))
    const page = await openChat(extension)
    await page.waitForTimeout(2_000)
    expect(await decorations(page)).toMatchObject({ style: false, crests: 0 })
    expect(await registeredChatScripts(extension.serviceWorker)).not.toContain('pulse-chat-badges')
  })

  test('still by default; Animate paints adds only the slow Aurora drift; reduced motion stops it', async ({ extension }) => {
    const page = await openChat(extension)
    await expectDecorated(page, FIXTURE_LIST.length)
    const running = () => page.evaluate(() => document.getAnimations().map(animation => (animation as CSSAnimation).animationName ?? ''))
    expect(await running()).toEqual([])
    await setViewerSetting(extension.serviceWorker, { chatSupporterPaintMotion: true })
    // crest_halo wears the Aurora wave: the only painted name that may move.
    await expect.poll(running).toEqual(['sp-cb-drift'])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(running).toEqual([])
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(running).toEqual(['sp-cb-drift'])
    await setViewerSetting(extension.serviceWorker, { chatSupporterPaintMotion: false })
    await expect.poll(running).toEqual([])
  })

  test('the viewer settings appear in Chat once a list has arrived', async ({ extension }) => {
    const page = await openChat(extension)
    await expectDecorated(page, FIXTURE_LIST.length)
    // The Settings window's Chat section, on the StreamPulse page.
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#chat`)
    const crests = page.getByRole('checkbox', { name: 'Show Supporter crests in chat' })
    await expect(crests).toBeChecked()
    const motion = page.getByRole('checkbox', { name: 'Animate paints in chat' })
    await expect(motion).not.toBeChecked()
    // Paints only move where crests show, so the switch sits indented under crests, like Dock.
    await expect(page.locator('[data-settings-chat-crests] .pulse-settings-dependent').getByRole('checkbox', { name: 'Animate paints in chat' })).toHaveCount(1)
    await expect(page.locator('[data-settings-chat-crests] .pulse-settings-dependent').getByRole('checkbox', { name: 'Show Supporter crests in chat' })).toHaveCount(0)
    // Nobody on this list has a name effect, so that control never shows.
    await expect(page.getByRole('radiogroup', { name: 'Supporter name effects' })).toHaveCount(0)
  })
})

test.describe('Seen in chat: Supporter name effects', () => {
  // Flare, Orrery, Gold dust and Neon trail, one per listed Supporter.
  const EFFECTS = (FIXTURE_LIST as Entry[]).map((entry, index): Entry => [...entry.slice(0, 5) as [string, string, number, number, number], index + 1])
  const say = (page: import('@playwright/test').Page, person: (typeof FIXTURE_PEOPLE)[number], text: string) => page.evaluate(html => {
    const container = document.querySelector('[data-test-selector="chat-scrollable-area__message-container"]')!
    const holder = document.createElement('div')
    holder.innerHTML = html
    for (const node of [...holder.children]) container.append(node)
  }, chatLine('native', { ...person, text }))
  const newest = '[data-test-selector="chat-scrollable-area__message-container"] > :last-child [data-sp-ne]'
  const playing = (page: import('@playwright/test').Page) => page.evaluate(() => document.getAnimations().map(animation => (animation as CSSAnimation).animationName ?? '').filter(name => name.startsWith('sp-ne')))

  test('a line arriving live plays once, behind the letters; history, Off and reduced motion play nothing; pointing replays', async ({ extension, list }, testInfo) => {
    list.set({ status: 200, entries: EFFECTS })
    const page = await openChat(extension)
    await expectDecorated(page, FIXTURE_LIST.length)
    await expect(page.locator('[data-sp-ne]')).toHaveCount(4)
    // Lines already on screen are history: nothing plays, no stylesheet is added.
    expect(await page.locator('.sp-ne').count()).toBe(0)
    expect(await page.locator('#streampulse-chat-name-effects').count()).toBe(0)

    const trail = FIXTURE_PEOPLE.find(person => person.login === 'crest_new')!
    await say(page, trail, 'live line')
    await expect(page.locator(`${newest} svg.sp-ne-tr`)).toHaveCount(1)
    const stack = await page.locator(newest).evaluate(name => {
      const layer = name.querySelector('.sp-ne')!
      return {
        name: getComputedStyle(name).position,
        host: getComputedStyle(name.parentElement!).isolation,
        layer: getComputedStyle(layer).zIndex,
        clicks: getComputedStyle(layer).pointerEvents,
        text: name.textContent,
      }
    })
    expect(stack).toEqual({ name: 'relative', host: 'isolate', layer: '-1', clicks: 'none', text: 'Crest_New' })
    await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, 'name-effects-trail-340.png') })
    // N3: once the browser hands over the boxes, Full's trail goes all the way round its line.
    await expect(page.locator(`${newest} svg.sp-ne-rt`)).toHaveCount(1)
    const round = await page.locator(newest).evaluate(name => {
      const layer = name.querySelector('.sp-ne')!.getBoundingClientRect()
      const line = name.closest('.chat-line__message')!.getBoundingClientRect()
      const path = name.querySelector('.sp-ne-rt path')!
      return {
        off: [layer.left - line.left, layer.top - line.top, layer.width - line.width, layer.height - line.height].map(v => Math.round(Math.abs(v))),
        animation: getComputedStyle(path).animationName,
        corners: (path.getAttribute('d')!.match(/ q/g) ?? []).length,
      }
    })
    expect(round).toEqual({ off: [0, 0, 0, 0], animation: 'sp-ne-round', corners: 4 })
    await page.waitForTimeout(700)
    await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, 'name-effects-trail-round-340.png') })
    // Gone after its 2 s, with nothing left behind.
    await expect(page.locator('.sp-ne, [data-sp-ne-go], [data-sp-ne-h]')).toHaveCount(0, { timeout: 3_000 })

    const flare = FIXTURE_PEOPLE.find(person => person.login === 'crest_glass')!
    await say(page, flare, 'flare line')
    await expect.poll(() => playing(page)).toContain('sp-ne-flame')
    await page.waitForTimeout(400)
    await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, 'name-effects-flare-340.png') })
    await expect(page.locator('.sp-ne')).toHaveCount(0, { timeout: 3_000 })

    // Pointing at the name plays it again once it has rested.
    await page.waitForTimeout(900)
    await page.locator(newest).hover()
    await expect(page.locator(`${newest} .sp-ne-fl`).first()).toBeAttached()
    await expect(page.locator('.sp-ne')).toHaveCount(0, { timeout: 3_000 })

    await setViewerSetting(extension.serviceWorker, { chatSupporterNameEffects: 'off' })
    await page.waitForTimeout(300)
    await say(page, trail, 'off line')
    await page.waitForTimeout(300)
    expect(await page.locator('.sp-ne').count()).toBe(0)

    await setViewerSetting(extension.serviceWorker, { chatSupporterNameEffects: 'full' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(300)
    await say(page, trail, 'reduced line')
    await page.waitForTimeout(300)
    expect(await page.locator('.sp-ne').count()).toBe(0)
  })

  test('Calm plays the line or the sheen only; the setting shows once someone has an effect', async ({ extension, list }) => {
    list.set({ status: 200, entries: EFFECTS })
    const page = await openChat(extension)
    await expectDecorated(page, FIXTURE_LIST.length)
    await setViewerSetting(extension.serviceWorker, { chatSupporterNameEffects: 'calm' })
    await page.waitForTimeout(300)
    const gold = FIXTURE_PEOPLE.find(person => person.login === 'crest_halo')!
    await say(page, gold, 'gold line')
    await expect.poll(() => playing(page)).toEqual(['sp-ne-sheen'])
    expect(await page.locator('.sp-ne').count()).toBe(0)
    await expect(page.locator('[data-sp-ne-s]')).toHaveCount(0, { timeout: 3_000 })
    const orrery = FIXTURE_PEOPLE.find(person => person.login === 'crest_etched')!
    await say(page, orrery, 'orrery line')
    await page.waitForTimeout(300)
    expect(await playing(page)).toEqual([])

    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#chat`)
    const group = page.getByRole('radiogroup', { name: 'Supporter name effects' })
    await expect(group.getByRole('radio', { name: 'Calm' })).toHaveAttribute('aria-checked', 'true')
    await group.getByRole('radio', { name: 'Off' }).click()
    await expect.poll(() => extension.serviceWorker.evaluate(async () => (await chrome.storage.sync.get('chatSupporterNameEffects')).chatSupporterNameEffects)).toBe('off')
    // Effects only play where crests show: crests off locks the picker.
    await page.getByRole('checkbox', { name: 'Show Supporter crests in chat' }).click()
    await expect(group.getByRole('radio', { name: 'Full' })).toBeDisabled()
  })

  // Press on a paint, Tide on a drifting paint and on a name's own colour, Marquee.
  const MORE: Record<string, number> = { crest_glass: 5, crest_halo: 6, crest_new: 6, crest_etched: 7 }
  const MORE_EFFECTS = (FIXTURE_LIST as Entry[]).map((entry): Entry => [...entry.slice(0, 5) as [string, string, number, number, number], MORE[entry[1]]])
  for (const theme of ['dark', 'light'] as const) {
    test(`${theme}: Press, Tide and Marquee play once without changing the name's text`, async ({ extension, list, style }, testInfo) => {
      style.theme = theme
      list.set({ status: 200, entries: MORE_EFFECTS })
      const page = await openChat(extension)
      await expectDecorated(page, FIXTURE_LIST.length)
      const person = (login: string) => FIXTURE_PEOPLE.find(candidate => candidate.login === login)!
      const shot = (name: string) => page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, `name-effects-${name}-${theme}-340.png`) })
      const settled = () => expect(page.locator('.sp-ne, [data-sp-ne-go], [data-sp-ne-h], [data-sp-ne-s]')).toHaveCount(0, { timeout: 3_000 })

      await say(page, person('crest_glass'), 'press line')
      await expect.poll(() => playing(page)).toContain('sp-ne-press')
      expect(await page.locator(`${newest} .sp-ne-pr`).evaluateAll(inks => inks.map(ink => ink.getAttribute('data-t')))).toEqual(['Crest_Glass', 'Crest_Glass', 'Crest_Glass'])
      expect(await page.locator(newest).textContent()).toBe('Crest_Glass')
      await page.waitForTimeout(150)
      await shot('press')
      await settled()

      for (const [login, name] of [['crest_new', 'tide'], ['crest_halo', 'tide-paint']] as const) {
        await say(page, person(login), `${name} line`)
        await expect.poll(() => playing(page)).toContain('sp-ne-tide')
        await expect(page.locator(`${newest}[data-sp-ne-s="w"]`)).toHaveCount(1)
        expect(await page.locator('.sp-ne').count()).toBe(0)
        await page.waitForTimeout(450)
        await shot(name)
        await settled()
      }

      await say(page, person('crest_etched'), 'marquee line')
      await expect.poll(() => playing(page)).toContain('sp-ne-mqr')
      expect(await page.locator(`${newest} .sp-ne-mq`).count()).toBe(4)
      expect(await page.locator(newest).textContent()).toBe('crest_etched')
      await page.waitForTimeout(250)
      await shot('marquee-top')
      await page.waitForTimeout(500)
      await shot('marquee-bottom')
      await settled()
    })
  }
})

test.describe('Seen in chat: list changes in long chats', () => {
  // FFZ's scrollback and 7TV's line limit can keep far more than Twitch's 150
  // lines. A new list (hourly, or your own on/off) must not leave the visible,
  // newest lines bare for a frame, and must not remove and re-add crests that stay.
  for (const chat of ['7tv', 'ffz'] as const) {
    test(`${chat}, 600 lines: no newest line is bare at the next frame after a list change`, async ({ extension }) => {
      const { build } = await import('esbuild')
      const bundle = await build({
        stdin: {
          contents: "export { ChatBadgeDecorator } from './src/content/chatBadgeDom.ts'\nexport { chatLine, chatContainer, FIXTURE_LIST } from './tests/fixtures/chat-badges/chatMarkup.ts'",
          resolveDir: process.cwd(), loader: 'ts',
        },
        bundle: true, format: 'iife', globalName: 'CB', write: false, platform: 'browser',
      })
      const page = await extension.context.newPage()
      await page.setContent('<!doctype html><html class="tw-root--theme-dark"><head></head><body><div class="chat-column" style="height:600px;overflow:auto"></div></body></html>')
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      const result = await page.evaluate(async chat => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const CB = (window as unknown as { CB: any }).CB
        const list: Array<[string, string, number, number, number]> = CB.FIXTURE_LIST
        let html = ''
        for (let i = 0; i < 600; i++) {
          const login = i % 2 === 0 ? list[i % list.length][1] : `viewer${i}`
          html += CB.chatLine(chat, { login, display: login, id: i % 2 === 0 ? list[i % list.length][0] : String(20000000 + i), text: `m${i}` })
        }
        const column = document.querySelector('.chat-column')!
        // Test setup only: the decorator itself never writes HTML strings.
        column.innerHTML = CB.chatContainer(chat, html)
        column.scrollTop = 1e9
        const decorator = new CB.ChatBadgeDecorator(document)
        decorator.setList(list)
        decorator.start()
        const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(null)))
        await frame(); await new Promise(resolve => setTimeout(resolve, 50))
        const container = chat === '7tv' ? document.querySelector('.seventv-chat-list')! : document.querySelector('[data-test-selector="chat-scrollable-area__message-container"]')!
        const hits = [...container.children].filter((_, i) => i % 2 === 0)
        const newest = hits.slice(-20)
        const crestsBefore = newest.map(line => line.querySelector('.sp-cb-crest'))
        const bare: number[] = []
        for (let k = 0; k < 10; k++) {
          // Alternate a re-issued list (same people) and one where a tier changes.
          const next = list.map(([id, login, tier, paint, wave]) => [id, login, k % 2 ? (tier + 1) % 5 : tier, paint, wave])
          bare.push(await new Promise<number>(resolve => setTimeout(() => {
            decorator.setList(next)
            requestAnimationFrame(() => resolve(newest.filter(line => !line.querySelector('.sp-cb-crest')).length))
          }, 0)))
          await frame()
        }
        const sameNodes = newest.every((line, i) => line.querySelector('.sp-cb-crest') === crestsBefore[i])
        await new Promise(resolve => setTimeout(resolve, 50))
        const bareEnd = hits.filter(line => !line.querySelector('.sp-cb-crest')).length
        decorator.stop()
        return { bare, sameNodes, bareEnd, hits: hits.length }
      }, chat)
      expect(result.hits).toBe(300)
      expect(result.bare).toEqual(Array(10).fill(0))
      expect(result.sameNodes).toBe(true)
      expect(result.bareEnd).toBe(0)
      await page.close()
    })
  }
})

test.describe('Seen in chat: your own entry', () => {
  const OWN: Entry = ['10000099', 'my_login', 2, 3, 1]

  test('consent panel → Twitch check → on: your crest shows at once; Turn off: gone at once', async ({ extension, list, style }, testInfo) => {
    test.skip(STAGE === 'off', 'needs a PULSE_EXTENSION_TWITCH_SIGNIN=tester build (the Twitch check)')
    style.lines = [...FIXTURE_PEOPLE, { login: 'my_login', display: 'My_Login', id: OWN[0], text: 'that one is me' }].map(person => chatLine('native', person)).join('')
    let state: 'off' | 'on' = 'off'
    const posts: Array<{ path: string; body: unknown; authorization?: string }> = []
    await linkDevice(extension.serviceWorker)
    await extension.context.route(`${API}/v1/billing/supporter`, route => route.fulfill({
      json: { ...supporterBody('active', 7, { enabled: true, finish: 'halo' }), accountKind: 'twitch', chatBadge: state === 'on' ? { available: true, state: 'on', login: 'my_login', wave: 'ripple', consentVersion: CHAT_BADGE_CONSENT_VERSION } : { available: true, state: 'off' } },
    }))
    const flowId = 'f'.repeat(32)
    await extension.context.route(`${API}/v1/account/auth/twitch/start-device`, route => {
      posts.push({ path: 'start-device', body: route.request().postDataJSON(), authorization: route.request().headers().authorization })
      const redirect = `https://${extension.extensionId}.chromiumapp.org/`
      return route.fulfill({ status: 201, json: { flowId, flowSecret: 'e'.repeat(64), authorizeUrl: `https://id.twitch.tv/oauth2/authorize?response_type=id_token&client_id=x&state=${flowId}&nonce=n&redirect_uri=${encodeURIComponent(redirect)}` } })
    })
    await extension.context.route(`${API}/v1/account/auth/twitch/badge`, route => {
      posts.push({ path: 'badge', body: route.request().postDataJSON(), authorization: route.request().headers().authorization })
      state = 'on'
      return route.fulfill({ json: { status: 'badge_on', stepUpExpiresAt: new Date(Date.now() + 600_000).toISOString(), chatBadge: { available: true, state: 'on', login: 'my_login', wave: 'ripple', consentVersion: CHAT_BADGE_CONSENT_VERSION }, own: OWN } })
    })
    await extension.context.route(`${API}/v1/billing/badge`, route => {
      posts.push({ path: 'billing/badge', body: route.request().postDataJSON(), authorization: route.request().headers().authorization })
      state = 'off'
      return route.fulfill({ json: { status: 'off' } })
    })
    // The Twitch window, stubbed in the worker: it answers with the flow's own state.
    await extension.serviceWorker.evaluate(() => {
      chrome.identity.launchWebAuthFlow = (async (details: { url: string }) => {
        const url = new URL(details.url)
        return `${url.searchParams.get('redirect_uri')}#state=${url.searchParams.get('state')}&id_token=aaa.bbb.ccc`
      }) as typeof chrome.identity.launchWebAuthFlow
    })

    const chat = await openChat(extension)
    await expectDecorated(chat, FIXTURE_LIST.length)
    const ownCrest = () => chat.evaluate(() => document.querySelector('[data-a-user="my_login"] .sp-cb-crest') !== null)
    expect(await ownCrest()).toBe(false)

    const options = await extension.context.newPage()
    await options.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    const card = options.locator('.pulse-chat-badge')
    await expect(card).toHaveAttribute('data-chat-badge-state', 'off')
    // Seen in chat is one folded row (S1): its line says it is off, and the chevron opens the card as it was.
    const fold = options.locator('.pulse-chat-badge-fold-title button')
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await expect(fold).toContainText('What other StreamPulse viewers see next to your name · all off')
    await fold.click()
    await expect(fold).toHaveAttribute('aria-expanded', 'true')
    await card.getByRole('button', { name: 'Review and turn on' }).click()
    const consent = card.locator(`[data-chat-badge-consent="${CHAT_BADGE_CONSENT_VERSION}"]`)
    await expect(consent).toContainText('Anyone can download this list.')
    expect(posts).toEqual([])
    await options.screenshot({ path: evidencePath(testInfo, 'chat-badges-consent.png'), fullPage: true })
    await consent.getByRole('button', { name: 'Continue with Twitch and turn on' }).click()
    await expect(card).toHaveAttribute('data-chat-badge-state', 'on')
    await expect(card).toContainText('next to @my_login in chat')
    expect(posts.map(post => post.path)).toEqual(['start-device', 'badge'])
    expect(posts[0].body).toMatchObject({ purpose: 'badge', mode: 'interactive' })
    expect(posts[1].body).toMatchObject({ flowId, idToken: 'aaa.bbb.ccc', badge: { consentVersion: CHAT_BADGE_CONSENT_VERSION } })
    expect(posts.every(post => post.authorization === `Bearer ${LINKED_DEVICE.token}`)).toBe(true)
    // Your own extension shows your crest at once, before any list refresh.
    await expect.poll(ownCrest).toBe(true)
    await options.screenshot({ path: evidencePath(testInfo, 'chat-badges-on.png'), fullPage: true })

    await card.getByRole('button', { name: 'Turn off' }).click()
    await expect(card).toHaveAttribute('data-chat-badge-state', /^(off|turned-off)$/)
    await expect(card.getByRole('button', { name: 'Review and turn on' })).toBeVisible()
    expect(posts.at(-1)).toMatchObject({ path: 'billing/badge', body: { enabled: false } })
    await expect.poll(ownCrest).toBe(false)
    expect(list.requests.length).toBe(1)
  })
})

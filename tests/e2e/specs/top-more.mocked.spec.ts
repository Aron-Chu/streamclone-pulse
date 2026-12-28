import fs from 'node:fs'
import path from 'node:path'
import type { Page, Worker } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'
import type { TopWidget } from '../../../src/shared/topSlotContract.ts'

/**
 * Widget-ideas ★N1-★N4 and Neon motion #3 after ★T1, at 340 px: Across
 * Twitch's This game tab (Also in this game before ★T1, in content/streamers.js),
 * the lines above the top from content/top-more.js (While you were away, Next
 * moment in replay), the chant that takes over the emote tile for as long as chat
 * says it (Supporter board, 27 Dec), and a new pick's face fading in once.
 * Every answer is mocked; nothing asks StreamPulse's live site.
 */

const read = (name: string) => JSON.parse(fs.readFileSync(path.resolve(`tests/e2e/fixtures/api/${name}`), 'utf8'))

async function setTop(worker: Worker, pick: TopWidget[]): Promise<void> {
  await worker.evaluate((pick: TopWidget[]) => chrome.storage.local.set({ panelTop: { pick, still: false } }), pick)
}

async function openLive(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1200 })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
    col.style.width = '340px'; col.style.minWidth = '340px'; col.style.flex = 'none'
  })
  return page.locator(`#${PULSE_ROOT_ID}`)
}

/**
 * Runs code in the extension's own (isolated) world on `page`, where the content
 * scripts live: the page's world has its own `document` wrapper and `Date`.
 */
async function contentWorld(page: Page): Promise<(expression: string) => Promise<unknown>> {
  const cdp = await page.context().newCDPSession(page)
  const contexts: Array<{ id: number; origin: string; name: string; auxData?: { type?: string; frameId?: string } }> = []
  cdp.on('Runtime.executionContextCreated', event => { contexts.push(event.context) })
  await cdp.send('Runtime.enable')
  const { frameTree } = await cdp.send('Page.getFrameTree')
  const world = contexts.find(c => c.auxData?.frameId === frameTree.frame.id && c.auxData?.type === 'isolated' && c.name.startsWith('StreamPulse'))
  if (!world) throw new Error(`no StreamPulse world among ${JSON.stringify(contexts.map(c => [c.name, c.origin, c.auxData?.type]))}`)
  return async expression => {
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression, contextId: world.id, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
}

test('Across Twitch, This game: the busiest three playing it, from the top 250 only', async ({ extension, prepare }) => {
  test.setTimeout(90_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live' })
  // The fixture plays Just Chatting now; its own channel is left out, and another game too.
  const channel = (login: string, displayName: string, category: string, viewers: number) => ({ login, displayName, category, viewers, coverageState: 'stats_only' })
  const hub = {
    generatedAt: new Date().toISOString(),
    poolSize: 7,
    liveChannels: [
      channel('fixturechan', 'FixtureChan', 'Just Chatting', 41_200),
      channel('echo', 'Echo', 'Just Chatting', 500),
      channel('alpha', 'Alpha', 'Just Chatting', 30_000),
      channel('other', 'Other', 'VALORANT', 90_000),
      channel('charlie', 'Charlie', 'Just Chatting', 9_000),
      channel('bravo', 'Bravo', 'Just Chatting', 12_000),
      channel('delta', 'Delta', 'just chatting', 2_000),
    ],
  }
  await extension.context.route('https://api.streampulse.stream/v1/public/hub', route => route.fulfill({ json: hub }))
  // The pre-★T1 pick: it folds into Across Twitch on its This game tab.
  await setTop(extension.serviceWorker, ['also'])
  const root = await openLive(extension.page)

  const face = root.locator('.pulse-top-box .pulse-ac')
  await expect(face.getByRole('tab', { name: 'This game' })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 })
  await expect(face.locator('.pulse-ac-r')).toHaveText('5 live', { timeout: 15_000 })
  await expect(face.locator('.pulse-ac-row .pulse-ac-nm')).toHaveText(['Alpha', 'Bravo', 'Charlie'])
  await expect(face.locator('.pulse-ac-row .pulse-ac-v')).toHaveText(['30Kviewers', '12Kviewers', '9,000viewers'])
  // Each name opens its channel; the link is checked, never followed.
  await expect(face.getByRole('link', { name: 'Alpha (new tab)' })).toHaveAttribute('href', 'https://www.twitch.tv/alpha')
  // Nothing on it is cut at 340 px.
  expect(await face.evaluate(el => [...el.querySelectorAll<HTMLElement>('.pulse-ac-nm, .pulse-ac-v, .pulse-ac-tab')].filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.textContent))).toEqual([])
})

test("Chat's chanting: nothing when quiet, a chant over the emote tile with its count, a long chant cut but never its count, and chat hidden", async ({ extension, prepare }) => {
  test.setTimeout(90_000)
  // Its own reading of chat: chat effects off changes nothing.
  await prepare({ scenario: 'live-ready', twitchKind: 'live' })
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ chatEffectsEnabled: false }))
  // The pre-★T1 Chant now pick was cut: the default top shows, and the line sits above it.
  await setTop(extension.serviceWorker, ['chant', 'viewers'])
  const page = extension.page
  const root = await openLive(page)
  const line = root.locator('.pulse-chant')
  await page.evaluate(() => {
    const area = document.querySelector('[data-test-selector="chat-scrollable-area"]')!
    const list = document.createElement('div')
    list.dataset.testSelector = 'chat-scrollable-area__message-container'
    area.append(list)
    let i = 0
    ;(window as { __say?: (lines: string[]) => void }).__say = lines => {
      for (const text of lines) {
        const line = document.createElement('div')
        line.className = 'chat-line__message'
        line.innerHTML = `<span class="chat-author__display-name">viewer${i++}</span>: <span data-a-target="chat-line-message-body"></span>`
        line.querySelector('[data-a-target="chat-line-message-body"]')!.textContent = text
        list.append(line)
      }
    }
    // Chat keeps talking, with nothing said three times in a row.
    ;(window as { __talk?: number }).__talk = window.setInterval(() => (window as { __say?: (lines: string[]) => void }).__say!(['gg', 'lol', 'gg', 'hi']), 400)
  })
  const say = (lines: string[]) => page.evaluate(lines => (window as { __say?: (lines: string[]) => void }).__say!(lines), lines)
  await expect(root.locator('.pulse-top-two')).toHaveCount(1, { timeout: 15_000 })
  await expect(line).toHaveCount(0)
  // The chat reader finds a new message list on its next second; lines before that are never read.
  await page.waitForTimeout(2500)

  await say(['W', 'w', 'W', 'W', 'W'])
  await expect(line.locator('.pulse-sr-only')).toHaveText('Chat is chanting W ')
  await expect(line.locator('.pulse-chant-say')).toHaveText('W')
  await expect(line.locator('b')).toHaveText('×5')
  // It covers the emote tile, so nothing on the panel moves.
  const tile = line.locator('xpath=..')
  const [over, under] = [(await line.boundingBox())!, (await tile.boundingBox())!]
  expect(Math.abs(over.width - under.width)).toBeLessThanOrEqual(2)
  expect(Math.abs(over.height - under.height)).toBeLessThanOrEqual(2)

  const long = 'THIS IS THE LONGEST CHANT CHAT HAS EVER SEEN OMEGALUL'
  await say([long, long, long, long])
  const words = line.locator('.pulse-chant-say')
  const count = line.locator('b')
  await expect(words).toHaveText(long)
  await expect(line).toHaveAttribute('title', long)
  await expect(count).toHaveText('×4')
  // The words are cut with an ellipsis; the count never is.
  expect(await words.evaluate(el => [getComputedStyle(el).textOverflow, el.scrollWidth > el.clientWidth])).toEqual(['ellipsis', true])
  expect(await count.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)

  // Over a widget with buttons, it gives way to the keyboard and to the pointer, so no button is hidden in use.
  await setTop(extension.serviceWorker, ['top'])
  const sofar = root.locator('.pulse-top-box').getByRole('button', { name: 'So far' })
  await expect(sofar).toHaveCount(1)
  await say(['W', 'W', 'W', 'W', 'W'])
  await expect(line).toBeVisible()
  await page.keyboard.press('Shift')
  await sofar.focus()
  await expect(line).toBeHidden()
  await sofar.blur()
  await expect(line).toBeVisible()
  await say(['W', 'W', 'W', 'W', 'W'])
  await root.locator('.pulse-top-box').hover()
  await sofar.click()
  await expect(sofar).toHaveAttribute('aria-pressed', 'true')

  // Chat taken away (hidden or popped out): said after 3 s.
  await page.evaluate(() => {
    clearInterval((window as { __talk?: number }).__talk)
    document.querySelector('[data-test-selector="chat-scrollable-area__message-container"]')!.remove()
  })
  await expect(line).toHaveCount(0, { timeout: 10_000 })
})

test('While you were away: a line after 5 minutes away, Show and ×, and nothing when switched off', async ({ extension, prepare }) => {
  test.setTimeout(120_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live' })
  // Just under an hour into the stream, the fixture's one spike (at 1:00:00) comes while the tab is away,
  // and the panel's figures reach past the return.
  const body = read('pulse-live-ready.json')
  body.startedAt = new Date(Date.now() - 3500_000).toISOString()
  body.currentOffsetSeconds = 5000
  body.coverage.coverageEndOffsetSeconds = 5000
  await extension.context.route(/\/v1\/extension\/pulse\/channels\/[^/?]+(\?.*)?$/, route => route.fulfill({ json: body }))
  await setTop(extension.serviceWorker, ['chatnow', 'peakv'])
  const page = extension.page
  const root = await openLive(page)
  await expect(root.locator('.pulse-top-two')).toHaveCount(1, { timeout: 15_000 })

  // Hidden and back, as the content scripts see it: their document says hidden, and on the return their clock
  // reads that many minutes on (each absence starts from the real time again).
  const world = await contentWorld(page)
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
  const away = root.locator('.pulse-away')

  // top-more.js comes with the live panel: Chat's chanting watches chat from the start.
  await expect.poll(() => world('typeof globalThis.__pulseTopMore?.Away')).toBe('function')
  await tab(true)
  // Back after 2 minutes: nothing.
  await tab(false, 2)
  await page.waitForTimeout(1500)
  await expect(away).toHaveCount(0)

  // Back after 7 minutes: how many spikes, and Show for the biggest.
  await tab(true)
  await tab(false, 7)
  await expect(away).toHaveText('1 spikewhile you were awayShow×')
  await expect(away).toHaveAttribute('role', 'status')
  await away.getByRole('button', { name: 'Show' }).click()
  await expect(away).toHaveCount(0)

  // Again, dismissed with ×.
  await tab(true)
  await tab(false, 7)
  await expect(away).toHaveText('1 spikewhile you were awayShow×')
  await away.getByRole('button', { name: 'Dismiss' }).click()
  await expect(away).toHaveCount(0)

  // Switched off in Settings: nothing.
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ awayLineEnabled: false }))
  await tab(true)
  await tab(false, 7)
  await page.waitForTimeout(1500)
  await expect(away).toHaveCount(0)
})

test('Next moment, in replay: the target time, Jump seeks the VOD, and none ahead hides it', async ({ extension, prepare }) => {
  test.setTimeout(90_000)
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const MINUTES = 360
  const BURSTS: Record<number, number> = { 95: 640, 210: 1049, 300: 410 }
  const points = Array.from({ length: MINUTES }, (_, i) => ({
    offsetSeconds: i * 60,
    chatPerMin: 250 + Math.round(150 * Math.sin(i / 9)) + (i % 7) * 10,
    emotesPerMin: BURSTS[i] ?? 8 + ((i * 7) % 29),
    viewers: 15_000 + Math.round(800 * Math.sin(i / 40)),
    score: 40,
  }))
  const vod = {
    mode: 'vod', vodId: '2806037629', streamId: 'stream-fixture-prev', channelLogin: 'fixturechan', channelDisplayName: 'fixturechan',
    title: 'Fixture long VOD', startedAt: '2026-07-10T12:00:00.000Z', durationSeconds: MINUTES * 60, coverageStatus: 'ready',
    coverageMessage: 'Replay Pulse ready', fullAnalyticsUrl: 'https://streampulse.stream/analytics', timeline: { bucketSeconds: 60, points },
    topMoments: [{ offsetSeconds: 210 * 60, label: 'Emote burst', reason: 'emote burst', score: 95, chatPerMin: 400, emotesPerMin: 1049 }],
    topEmotes: [{ name: 'Kappa', count: 100, imageUrl: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/1.0', provider: 'twitch' }],
    games: [{ gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: MINUTES * 60 }],
  }
  await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/vods/**', route => route.fulfill({ json: vod }))
  const page = await extension.context.newPage()
  await openTwitchVod(page)
  await waitForPulseRoot(page)
  const root = page.locator(`#${PULSE_ROOT_ID}`)
  const next = root.locator('.pulse-next')
  // The fixture player opens paused at 2:00.
  await expect(next).toHaveText(/^Next moment \d+:\d{2}(:\d{2})?Jump$/, { timeout: 20_000 })
  const before = await page.evaluate(() => document.querySelector('video')!.currentTime)
  const clock = (await next.locator('b').innerText()).trim()
  const target = clock.split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0)
  expect(target).toBeGreaterThan(before + 60)
  const jump = next.getByRole('button', { name: /^Jump to the / })
  await expect(jump).toHaveAccessibleName(new RegExp(' at ' + clock + '$'))
  await jump.click()
  await expect.poll(() => page.evaluate(() => document.querySelector('video')!.currentTime)).toBe(target)

  // Past the last moment: the line goes away.
  await page.evaluate(() => {
    const video = document.querySelector('video')!
    video.currentTime = 21_000
    video.dispatchEvent(new Event('seeked'))
    video.dispatchEvent(new Event('timeupdate'))
  })
  await expect(next).toHaveCount(0)
})

test('Neon motion #3: a new pick fades its face in once; new figures never do; reduced motion, no fade', async ({ extension, prepare, api }) => {
  test.setTimeout(120_000)
  // The panel asks for new figures every 10 s.
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { pollIntervalMs: 10_000 } })
  const reads = () => api.requests().filter(r => new URL(r.url()).pathname === '/v1/extension/pulse/channels/fixturechan').length
  const worker = extension.serviceWorker
  await setTop(worker, ['chatnow', 'peakv'])
  const page = extension.page
  const root = await openLive(page)
  // The old top lingers for its 140 ms fade-out as .pulse-top-leaving; follow the current one.
  const face = root.locator('.pulse-top-now .pulse-top-face')
  await expect(face).toHaveCount(1, { timeout: 15_000 })
  const motion = () => face.evaluate(el => {
    const style = getComputedStyle(el)
    return { name: style.animationName, ms: parseFloat(style.animationDuration) * (style.animationDuration.endsWith('ms') ? 1 : 1000) }
  })
  const mark = () => face.evaluate(el => { (el as HTMLElement & { __kept?: boolean }).__kept = true })
  const kept = () => face.evaluate(el => !!(el as HTMLElement & { __kept?: boolean }).__kept)

  await mark()
  await setTop(worker, ['chatnow', 'saves'])
  await expect.poll(kept).toBe(false)
  const fade = await motion()
  expect(fade.name).toBe('pulse-tube-in')
  expect(fade.ms).toBeGreaterThan(0)
  expect(fade.ms).toBeLessThanOrEqual(240)

  // New figures, the same pick: the face stays, so nothing fades again.
  await mark()
  const seen = reads()
  await expect.poll(reads, { timeout: 45_000 }).toBeGreaterThan(seen)
  await page.waitForTimeout(500)
  expect(await kept()).toBe(true)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await setTop(worker, ['peakv'])
  await expect.poll(kept).toBe(false)
  const still = await motion()
  // The panel's reduced-motion rule leaves every animation 0.01 ms long: nothing fades.
  expect(still.name === 'none' || still.ms < 1).toBe(true)
})

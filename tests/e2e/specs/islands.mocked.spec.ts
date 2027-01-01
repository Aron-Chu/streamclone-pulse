import fs from 'node:fs'
import path from 'node:path'
import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, assertNoUncaughtErrors, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { loadTwitchInter } from '../helpers/twitchInter.ts'

/**
 * The Add sheet's extras with real figures, at the panel's 340 px (round 2,
 * 11 Dec, ★1A and ★2A): Versus usual's two bars against the middle of 9 past
 * streams, Chat range's histogram, and Rising emotes' rows with a spark and
 * the gain, which glide to their new place when a poll re-orders them.
 */

/** Where to keep a shot of each island (islands-*.png); unset, they're attached to the report. */
const SHOTS = process.env.PULSE_ISLANDS_SHOTS
const API = 'https://api.streampulse.stream'
const read = (name: string) => JSON.parse(fs.readFileSync(path.resolve(`tests/e2e/fixtures/api/${name}`), 'utf8'))
const emoteUrl = (name: string) => `https://cdn.7tv.app/emote/${name}/2x.webp`
const picture = (url: string) => fs.readFileSync(path.resolve(`tests/e2e/fixtures/store-emotes/${new URL(url).pathname.split('/')[2]}.svg`))

/** 192 minutes on air; the busiest minute, 620 messages, starts at 2:06:00. */
const MINUTES = 192
const BUSIEST = 126
/** The last five minutes' chat: 64 a minute, against a usual of 92. */
const LAST_FIVE = [58, 70, 66, 72, 54]

function chatAt(i: number): number {
  if (i === BUSIEST) return 620
  if (i >= MINUTES - 5) return LAST_FIVE[i - (MINUTES - 5)]
  return Math.max(12, Math.round(110 + 60 * Math.sin(i * 0.37) + 35 * Math.sin(i * 1.3) + (i % 23 === 0 ? 160 : 0)))
}

/**
 * Each of the last ten minutes' top emotes, oldest first (0 = not in that minute's list). pulseHype climbs,
 * ggClap climbs a little, lolWave is new to the lists, oofDrop cools and pulseLove holds level.
 */
const TOP: Record<string, number[]> = {
  pulseHype: [6, 8, 9, 10, 12, 18, 22, 25, 30, 32],
  ggClap: [10, 9, 11, 10, 9, 12, 14, 15, 16, 18],
  lolWave: [0, 0, 0, 0, 0, 4, 6, 8, 10, 12],
  oofDrop: [20, 18, 16, 15, 14, 10, 8, 6, 5, 4],
  pulseLove: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
}

function topEmotesAt(i: number, top: Record<string, number[]>) {
  const back = MINUTES - 1 - i
  if (back > 9) return [{ name: 'pulseLove', count: 5, imageUrl: emoteUrl('pulseLove'), provider: '7tv' }]
  return Object.entries(top)
    .filter(([, counts]) => counts[9 - back] > 0)
    .map(([name, counts]) => ({ name, count: counts[9 - back], imageUrl: emoteUrl(name), provider: '7tv' }))
}

/** The live stream, 192 minutes in; `top` sets its last ten minutes' emotes. */
function payload(top = TOP) {
  const f = read('pulse-live-ready.json')
  const minutes = Array.from({ length: MINUTES }, (_, i) => ({
    offsetSeconds: i * 60,
    finalized: true,
    chatCount: chatAt(i),
    totalEmoteCount: Math.round(chatAt(i) / 2),
    sevenTvEmoteCount: Math.round(chatAt(i) / 4),
    viewerCount: 17_000 + (i % 7) * 9,
    viewerSamples: 1,
    topEmotes: topEmotesAt(i, top),
  }))
  f.fullRollups = minutes
  f.rollups = minutes.slice(-60)
  f.currentOffsetSeconds = MINUTES * 60 + 20
  f.startedAt = new Date(Date.now() - f.currentOffsetSeconds * 1000).toISOString()
  f.coverage = { ...f.coverage, coverageEndOffsetSeconds: MINUTES * 60 }
  f.lanes = {
    composite: minutes.map(m => Math.min(1, m.chatCount / 620)),
    chat: minutes.map(m => Math.min(1, m.chatCount / 620)),
    seventv: minutes.map(m => Math.min(1, m.sevenTvEmoteCount / 155)),
    viewers: minutes.map(m => m.viewerCount),
  }
  f.peaks = [{ ...f.peaks[0], offsetSeconds: BUSIEST * 60, chatCount: 620 }]
  return f
}

/**
 * Nine past streams of four hours each. Their middle viewers is 12.3K and their middle chat 92 a minute;
 * one big stream (26.1K) pulls the average to 13.7K, which the middle leaves out.
 */
const PAST = [9_800, 10_900, 11_500, 12_000, 12_300, 12_900, 13_300, 14_100, 26_100].map((avgViewers, i) => {
  const start = Date.UTC(2026, 10, 10 + i * 3, 19)
  return {
    streamId: `past-${i}`,
    title: `Past stream ${i}`,
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(start + 240 * 60_000).toISOString(),
    avgViewers,
    viewerSamples: 240,
    chatMessages: [70, 80, 85, 90, 92, 95, 100, 110, 180][i] * 240,
  }
})

async function serve(page: Page, current: () => unknown): Promise<() => number> {
  const context = page.context()
  let served = 0
  const coverage = read('coverage-active.json')
  coverage.liveMetadata = { ...coverage.liveMetadata, viewerCount: 17_054, freshnessSeconds: 20 }
  await context.route('https://cdn.7tv.app/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: picture(route.request().url()) }))
  await context.route(/\/v1\/analytics\/channels\/[^/?]+\/streams(\?.*)?$/, route => route.fulfill({ json: { items: PAST } }))
  await context.route(/\/v1\/extension\/pulse\/channels\/[^/?]+\/coverage(\?.*)?$/, route => route.fulfill({ json: coverage }))
  await context.route(/\/v1\/extension\/pulse\/channels\/[^/?]+(\?.*)?$/, route => {
    served += 1
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(current()) })
  })
  return () => served
}

async function openIslands(page: Page): Promise<Locator> {
  await page.setViewportSize({ width: 1440, height: 1400 })
  await openTwitchChannel(page)
  await loadTwitchInter(page)
  await waitForPulseRoot(page)
  const root = page.locator(`#${PULSE_ROOT_ID}`)
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
    col.style.width = '340px'; col.style.minWidth = '340px'; col.style.flex = 'none'
  })
  await expect(root.locator('.pulse-rising-island .xbody')).toBeVisible()
  return root
}

async function shoot(island: Locator, name: string, info: { attach: (name: string, options: { body: Buffer; contentType: string }) => Promise<void> }, animations: 'disabled' | 'allow' = 'disabled'): Promise<void> {
  await island.scrollIntoViewIfNeeded()
  const body = await island.screenshot(SHOTS ? { path: `${SHOTS}/${name}`, animations } : { animations })
  await info.attach(name, { body, contentType: 'image/png' })
}

test.describe('the extras with real figures (round 2)', () => {
  test.beforeEach(async ({ prepare, extension }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded', pollIntervalMs: 15_000, autoUpdateEnabled: true } })
    await extension.serviceWorker.evaluate(() => chrome.storage.local.set({ panelLayout: { order: ['now', 'chart', 'usual', 'range', 'rising', 'moments', 'clips', 'streams'], removed: [] } }))
  })

  test('past streams that fail to load are asked for again, and fill in without reopening the panel', async ({ extension }) => {
    const page = extension.page
    await serve(page, () => payload())
    let refused = 0
    // Every read fails until the panel is seen waiting, however long it took to open.
    let busy = true
    await page.context().route(/\/v1\/(analytics\/)?channels\/[^/?]+\/streams(\/history)?(\?.*)?$/, route => {
      if (busy) { refused += 1; return route.fulfill({ status: 503, json: { error: 'busy' } }) }
      return route.fallback()
    })
    const root = await openIslands(page)
    const usual = root.locator('.pulse-usual-island')
    await expect(usual).toContainText('Loading past streams…')
    await expect.poll(() => refused).toBeGreaterThan(0)
    await expect(usual).toContainText('Loading past streams…')
    busy = false
    await expect(usual).toContainText('9 past streams', { timeout: 25_000 })
    await expect(root).not.toContainText("Past streams didn't load")
  })

  test('zero saves still opens My Moments and charging uses a single header in a narrow panel', async ({ extension }, info) => {
    const page = extension.page
    await extension.serviceWorker.evaluate(() => chrome.storage.local.set({
      panelTop: { pick: ['saves'] },
      panelLayout: { order: ['now', 'chart', 'last', 'usual', 'range', 'rising'], removed: [] },
    }))
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'getBattery', {
        value: async () => Object.assign(new EventTarget(), { charging: true, level: 0.65, dischargingTime: Infinity }),
      })
    })
    await serve(page, () => ({ ...payload(), vodId: '1234567890' }))
    const root = await openIslands(page)
    await page.evaluate(() => {
      const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
      col.style.width = col.style.minWidth = '255px'
      // Match panel-arrange's narrow fixture. The mock Twitch chat otherwise insists on 300 px.
      const chat = document.querySelector<HTMLElement>('[data-test-selector="chat-room-component-layout"]')
      if (chat) chat.style.minWidth = '0'
    })
    await expect.poll(() => root.locator('.pulse-action-bar').evaluate(el => el.clientWidth)).toBeLessThanOrEqual(255)
    const last = root.locator('.pulse-last-island')
    await expect(last).toContainText('plugged in')
    await expect(last.locator('.xbody')).toHaveCount(0)
    await shoot(last, 'islands-charging.png', info)
    const usual = root.locator('.pulse-usual-island')
    await expect(usual).toContainText('Chat/min')
    await shoot(usual, 'islands-usual-narrow.png', info)
    const range = root.locator('.pulse-range-island')
    await shoot(range, 'islands-replay-narrow.png', info)
    for (const card of [last, usual, range]) {
      expect(await card.evaluate(el => {
        const bounds = el.getBoundingClientRect()
        return el.scrollWidth <= el.clientWidth && bounds.width <= 255 && bounds.right <= window.innerWidth
      })).toBe(true)
    }
    const saves = root.locator('.pulse-top-box').filter({ hasText: '0' })
    const open = saves.getByRole('button', { name: 'Open My Moments' })
    await expect(open).toBeVisible()
    await shoot(saves, 'islands-saves.png', info)
    const opened = page.context().waitForEvent('page')
    await open.click()
    const settings = await opened
    await expect(settings).toHaveURL(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
    await settings.close()
  })

  test('Chat range opens the peak from the keyboard with the chart lead-in and VOD correction', async ({ extension }, info) => {
    const page = extension.page
    await serve(page, () => ({ ...payload(), vodId: '1234567890', vodOriginDeltaSeconds: 10 }))
    await page.context().route('https://www.twitch.tv/videos/**', route => route.fulfill({ contentType: 'text/html', body: '<title>Replay</title>' }))
    const root = await openIslands(page)
    const range = root.locator('.pulse-range-island')
    const replay = range.getByRole('button', { name: /Replay peak/ })
    await expect(replay).toContainText('620 at 2:06:00')
    await shoot(range, 'islands-replay.png', info)
    await replay.focus()
    const opened = page.context().waitForEvent('page')
    await replay.press('Enter')
    const vod = await opened
    // Peak at 2:06:00 minus five seconds of lead-in and ten seconds of VOD offset.
    await expect(vod).toHaveURL('https://www.twitch.tv/videos/1234567890?t=2h5m45s')
    await vod.close()
  })

  test('Versus usual and Chat range lead with the figures; Rising emotes shows each emote\'s ten minutes and its gain', async ({ extension, evidence }, info) => {
    test.setTimeout(90_000)
    const page = extension.page
    await serve(page, () => payload())
    const root = await openIslands(page)
    const usual = root.locator('.pulse-usual-island')
    const range = root.locator('.pulse-range-island')
    const rising = root.locator('.pulse-rising-island')
    await expect(usual).toContainText(/usual \d/, { timeout: 15_000 })
    await page.waitForTimeout(600)
    await shoot(usual, 'islands-usual.png', info)
    await shoot(range, 'islands-range.png', info)
    await shoot(rising, 'islands-rising.png', info)

    // ★2A: real figures, now and usual, the usual being the middle of the past streams, not their average (13.7K).
    await expect(usual).toContainText('middle of 9 past streams')
    const bars = usual.locator('.xvb')
    await expect(bars).toHaveCount(2)
    await expect(bars.nth(0)).toHaveText('Viewers 17,054 · usual 12.3K1.4× usual')
    await expect(bars.nth(1)).toHaveText('Chat/min 64 · usual 9270% of usual')
    // The white tick is the usual, halfway along: a full bar is twice the usual.
    for (const bar of [bars.nth(0), bars.nth(1)]) {
      const [tick, track] = await Promise.all([bar.locator('.xtr b').boundingBox(), bar.locator('.xtr').boundingBox()])
      expect(Math.abs(tick!.x + tick!.width / 2 - (track!.x + track!.width / 2))).toBeLessThan(1.5)
    }
    expect(await usual.locator('[role="img"]').getAttribute('aria-label')).toBe('Viewers 17,054, usual 12.3K, 1.4× usual. Chat 64 a minute, usual 92, 70% of usual.')
    // Right now's chip stays away while Versus usual says it.
    await expect(root.locator('.pulse-usual')).toHaveCount(0)

    // ★2A: a histogram of this stream's minutes, this minute marked, the busiest named.
    await expect(range.locator('.xmeta')).toHaveText('this stream, 192 min')
    await expect(range.locator('.xrh')).toHaveText(/^Quieter than \d in 10 minutes so far$/)
    await expect(range).toContainText('Busiest · 620 at 2:06:00')
    await expect(range.getByRole('button')).toHaveCount(0)
    await expect(range.locator('svg .xnw text')).toHaveText('Last full min · 54')
    await expect(range.locator('svg rect.on')).toHaveCount(1)
    await expect(range).toContainText('Each bar: how many minutes of this stream had that much chat.')

    // ★1A: each row is the picture, the name, a spark of ten minutes ending at this one, and the gain.
    const rows = rising.locator('li')
    await expect(rows.locator('.xn b')).toHaveText(['pulseHype', 'ggClap', 'lolWave'])
    await expect(rows.locator('.xg')).toHaveText(['+82', '+26', '+15'])
    await expect(rows.nth(2).locator('.xnew')).toHaveText('new')
    await expect(rows.locator('.xnew')).toHaveCount(1)
    for (let i = 0; i < 3; i++) {
      await expect(rows.nth(i).locator('img')).toBeVisible()
      expect(await rows.nth(i).locator('svg path').getAttribute('d')).toMatch(/^M(?:[\d.]+ [\d.]+L?){10}$/)
      await expect(rows.nth(i).locator('svg circle')).toHaveCount(1)
    }
    // Nothing lights on the first draw.
    await expect(rising.locator('li.xfr')).toHaveCount(0)
    assertNoUncaughtErrors(evidence)
  })

  test('Rising emotes fills in on the next poll with nine minutes of history and one fresh minute', async ({ extension, evidence }) => {
    test.setTimeout(90_000)
    const ready = payload()
    const history = ready.fullRollups.slice(-10, -1)
    let current = { ...ready, currentOffsetSeconds: ready.currentOffsetSeconds - 60, fullRollups: history, rollups: history.slice(-1) }
    const served = await serve(extension.page, () => current)
    const root = await openIslands(extension.page)
    const rising = root.locator('.pulse-rising-island')
    await expect(rising).toContainText('9 of 10 consecutive minutes recorded')
    const before = served()
    current = { ...ready, fullRollups: history, rollups: ready.rollups.slice(-1) }
    await expect.poll(served, { timeout: 25_000, intervals: [500] }).toBeGreaterThan(before)
    await expect(rising.locator('.xg')).toHaveText(['+82', '+26', '+15'], { timeout: 10_000 })
    assertNoUncaughtErrors(evidence)
  })

  for (const reduce of [false, true]) {
    test(`a poll that re-orders Rising emotes ${reduce ? 'moves nothing under reduced motion' : 'glides the rows and lights the new one once'}`, async ({ extension, evidence }, info) => {
      test.setTimeout(120_000)
      const page = extension.page
      if (reduce) await page.emulateMedia({ reducedMotion: 'reduce' })
      let current = payload()
      const served = await serve(page, () => current)
      const root = await openIslands(page)
      const rising = root.locator('.pulse-rising-island')
      const rows = rising.locator('li')
      await expect(rows.locator('.xn b')).toHaveText(['pulseHype', 'ggClap', 'lolWave'])
      // Watch the rows' own animations from here on. The panel's script runs in its own world, so read them off the
      // DOM each time the list changes: React's layout effect has started them by then.
      await rising.evaluate(card => {
        const seen: string[] = []
        ;(window as unknown as { __risingSeen: string[] }).__risingSeen = seen
        const list = card.querySelector('ul')!
        new MutationObserver(() => {
          for (const li of list.querySelectorAll('li')) {
            for (const animation of li.getAnimations()) seen.push(`${li.dataset.k ?? li.tagName}:${JSON.stringify((animation.effect as KeyframeEffect).getKeyframes())}`)
          }
        }).observe(list, { childList: true })
      })
      // The next minute: lolWave and ggClap trade places, pulseLove jumps in and oofDrop stays out.
      const next: Record<string, number[]> = {
        pulseHype: [8, 9, 10, 12, 18, 22, 25, 30, 32, 33],
        ggClap: [9, 11, 10, 9, 12, 14, 15, 16, 18, 15],
        lolWave: [0, 0, 0, 0, 4, 6, 8, 10, 12, 22],
        oofDrop: [18, 16, 15, 14, 10, 8, 6, 5, 4, 4],
        pulseLove: [5, 5, 5, 5, 5, 5, 5, 5, 24, 30],
      }
      const before = served()
      current = { ...payload(next), currentOffsetSeconds: MINUTES * 60 + 80 }
      await expect.poll(served, { timeout: 25_000, intervals: [500] }).toBeGreaterThan(before)
      await expect(rows.locator('.xn b')).toHaveText(['pulseHype', 'pulseLove', 'lolWave', 'ggClap'], { timeout: 10_000 })
      const seen = await page.evaluate(() => (window as unknown as { __risingSeen: string[] }).__risingSeen)
      if (reduce) {
        // No glide and no slide.
        expect(seen.filter(entry => entry.includes('translate'))).toEqual([])
      } else {
        // The rows that moved glide; the new one slides in and lights once.
        expect(seen.some(entry => entry.startsWith('pulseLove:') && entry.includes('translateY(10px)'))).toBe(true)
        expect(seen.some(entry => /^(lolWave|ggClap):.*translateY\(-?\d/.test(entry))).toBe(true)
        await expect(rising.locator('li.xfr')).toHaveCount(1)
        await expect(rising.locator('li.xfr .xn b')).toHaveText('pulseLove')
        // The light is up (it fades out over 3 s), the glide done.
        await page.waitForTimeout(500)
        await shoot(rising, 'islands-rising-after-poll.png', info, 'allow')
        // The minute after, pulseLove drops off: it fades where it stood, then goes.
        const again = served()
        current = { ...payload(), currentOffsetSeconds: MINUTES * 60 + 140 }
        await expect.poll(served, { timeout: 25_000, intervals: [500] }).toBeGreaterThan(again)
        await expect(rows.locator('.xn b')).toHaveText(['pulseHype', 'ggClap', 'lolWave'], { timeout: 10_000 })
        await expect(rows).toHaveCount(3)
        const faded = await page.evaluate(() => (window as unknown as { __risingSeen: string[] }).__risingSeen)
        expect(faded.some(entry => entry.startsWith('LI:') && entry.includes('"opacity":"0"'))).toBe(true)
      }
      assertNoUncaughtErrors(evidence)
    })
  }
})

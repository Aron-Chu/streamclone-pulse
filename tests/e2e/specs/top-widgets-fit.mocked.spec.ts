import fs from 'node:fs'
import path from 'node:path'
import type { Locator, Page, Worker } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { loadTwitchInter } from '../helpers/twitchInter.ts'
import { TOP_SMALL, TOP_WIDE, type TopWidget } from '../../../src/shared/topSlotContract.ts'

/**
 * ★G1 guard: at 340 px, every widget on the top, and each small one in the
 * left half and the right half, shows all of its words, with long but real
 * data. So do the gallery's tiles. Only the Chat line may shorten its words.
 * Words are measured in Inter, the font Twitch gives the panel.
 */

/** Where to keep a shot of each top (top-fit-*.png); unset, none are kept. */
const SHOTS = process.env.PULSE_TOP_FIT_SHOTS
/** The fixture's own emote pictures, one for each name. */
const PICTURES: Record<string, string> = { pulseHype: 'pulseHype', widepeepoSad: 'lolWave', OMEGALUL: 'wowPop', catJAM: 'ggClap' }
const picture = (url: string) => fs.readFileSync(path.resolve(`tests/e2e/fixtures/store-emotes/${PICTURES[new URL(url).pathname.split('/')[2]] ?? 'pulseLove'}.svg`))
const emoteUrl = (name: string) => `https://cdn.7tv.app/emote/${name}/2x.webp`
/** Ten hours on air, so the clocks and ages are long ones. */
const SHIFT = 36_000

type Variant = { id: string; emote: string; viewers: { viewerCount: number; freshnessSeconds?: number }; chat: boolean; noPeak?: boolean }
const VARIANTS: Variant[] = [
  { id: 'fresh, 9-letter emote, chat showing', emote: 'pulseHype', viewers: { viewerCount: 15_800, freshnessSeconds: 80 }, chat: true },
  { id: 'stale, 12-letter emote, chat showing', emote: 'widepeepoSad', viewers: { viewerCount: 15_800, freshnessSeconds: 600 }, chat: true },
  { id: 'live count with no age, 9-letter emote, chat hidden', emote: 'pulseHype', viewers: { viewerCount: 15_800 }, chat: false, noPeak: true },
  { id: 'live count with no age, 12-letter emote, chat hidden', emote: 'widepeepoSad', viewers: { viewerCount: 15_800 }, chat: false, noPeak: true },
]

const read = (name: string) => JSON.parse(fs.readFileSync(path.resolve(`tests/e2e/fixtures/api/${name}`), 'utf8'))
const emotes = (lead: string, counts: number[]) => [lead, 'OMEGALUL', 'catJAM']
  .map((name, i) => ({ name, count: counts[i], imageUrl: emoteUrl(name), provider: '7tv' }))

/** The stock live stream, ten hours in, with five-digit viewers, Grand Theft Auto V, and `lead` leading chat; `noPeak`: no server peak yet. */
function payload(lead: string, noPeak = false) {
  const f = read('pulse-live-ready.json')
  const minute = (r: Record<string, number>) => ({ ...r, offsetSeconds: r.offsetSeconds + SHIFT, viewerCount: r.viewerCount * 13, topEmotes: emotes(lead, [1240, 860, 412]) })
  f.rollups = f.rollups.map(minute)
  f.fullRollups = f.fullRollups?.map(minute)
  f.peaks = f.peaks.map((p: Record<string, number>) => ({ ...p, offsetSeconds: p.offsetSeconds + SHIFT, topEmotes: emotes(lead, [1240, 860, 412]) }))
  f.currentOffsetSeconds += SHIFT
  f.coverage.coverageEndOffsetSeconds += SHIFT
  f.startedAt = new Date(Date.now() - (f.currentOffsetSeconds + 90) * 1000).toISOString()
  // Early on the server has no peak yet: Peak viewers takes the highest recorded minute.
  f.peakViewers = noPeak ? undefined : 16_250
  f.lanes.viewers = f.lanes.viewers.map((n: number) => n * 13)
  f.topEmotes = emotes(lead, [48_213, 31_877, 20_554])
  f.category = 'Grand Theft Auto V'
  f.games = [
    { gameName: 'Just Chatting', categoryId: '509658', offsetSeconds: 0, durationSeconds: 3510 + SHIFT },
    { gameName: 'Grand Theft Auto V', categoryId: '32982', offsetSeconds: 3510 + SHIFT, durationSeconds: 90 },
  ]
  return f
}

/** Text cut or shortened inside `scope`: what overflows its box, and any "…" drawn. */
function cuts(scope: Locator, chatLine: boolean): Promise<string[]> {
  return scope.evaluate((el, chatLine) => {
    const found: string[] = []
    for (const node of [el, ...el.querySelectorAll('*')] as HTMLElement[]) {
      if (node instanceof SVGElement || node.matches('canvas, img')) continue
      const style = getComputedStyle(node)
      if (style.display === 'inline' || style.display === 'contents' || style.display === 'none' || !node.clientWidth) continue
      if (node.scrollWidth <= node.clientWidth + 1) continue
      // The Chat line's words are meant to shorten.
      if (chatLine && style.textOverflow === 'ellipsis') continue
      found.push(`"${node.textContent}" (${node.className}: ${node.scrollWidth} > ${node.clientWidth})`)
    }
    if (!chatLine && el.textContent?.includes('…')) found.push(`"${el.textContent}" shows an ellipsis`)
    return found
  }, chatLine)
}

async function setTop(page: Page, worker: Worker, pick: TopWidget[]): Promise<void> {
  await worker.evaluate((pick: TopWidget[]) => chrome.storage.local.set({ panelTop: { pick, still: false } }), pick)
  await page.waitForTimeout(350)
}

for (const variant of VARIANTS) {
  test(`at 340 px nothing on the top or in its gallery is cut: ${variant.id}`, async ({ extension, prepare }) => {
    test.setTimeout(150_000)
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    const body = payload(variant.emote, variant.noPeak)
    const coverage = { ...read('coverage-active.json') }
    coverage.liveMetadata = { ...coverage.liveMetadata, ...variant.viewers }
    await extension.context.route('https://cdn.7tv.app/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: picture(route.request().url()) }))
    await extension.context.route(/\/v1\/extension\/pulse\/channels\/[^/?]+(\?.*)?$/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }))
    await extension.context.route(/\/v1\/extension\/pulse\/channels\/[^/?]+\/coverage(\?.*)?$/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(coverage) }))
    const page = extension.page
    await page.setViewportSize({ width: 1440, height: 1200 })
    await openTwitchChannel(page)
    await loadTwitchInter(page)
    await waitForPulseRoot(page)
    const root = page.locator(`#${PULSE_ROOT_ID}`)
    await expect(root.locator('.pulse-chart-island')).toBeVisible()
    await page.evaluate(() => {
      const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
      col.style.width = '340px'; col.style.minWidth = '340px'; col.style.flex = 'none'
    })
    if (variant.chat) {
      // Chat keeps talking, led by the variant's emote.
      await page.evaluate(({ lead, src }) => {
        const area = document.querySelector('[data-test-selector="chat-scrollable-area"]')!
        const list = document.createElement('div')
        list.dataset.testSelector = 'chat-scrollable-area__message-container'
        area.append(list)
        let i = 0
        setInterval(() => {
          for (let n = 0; n < 6; n++) {
            const line = document.createElement('div')
            line.className = 'chat-line__message'
            line.innerHTML = `<span>viewer${i++}</span>: ${n % 3 ? 'gg' : `<img class="chat-line__message--emote" alt="${lead}" src="${src}">`}`
            list.append(line)
          }
        }, 400)
      }, { lead: variant.emote, src: emoteUrl(variant.emote) })
    }
    const settle = async (pick: TopWidget[]): Promise<void> => {
      if (!pick.some(id => id === 'chatnow' || id === 'topnow')) return
      // Chat hidden shows after 3 s without chat; chat showing, after its first second.
      if (!variant.chat) await page.waitForTimeout(3500)
      else if (pick.includes('topnow')) await expect(root.locator('.pulse-top-box')).toContainText('in 30 s', { timeout: 8000 })
      else await expect(root.locator('.pulse-top-box')).toContainText('/min now', { timeout: 8000 })
    }
    const box = root.locator('.pulse-top-box')
    const failures: string[] = []
    const picks: TopWidget[][] = [
      ...TOP_WIDE.map(id => [id]),
      // Each small one in the left half, and the one before it in the right.
      ...TOP_SMALL.map((id, i) => [id, TOP_SMALL[(i + 1) % TOP_SMALL.length]]),
    ]
    for (const pick of picks) {
      await setTop(page, extension.serviceWorker, pick)
      await expect(box.locator(pick.length > 1 ? '.pulse-top-two' : pick[0] === 'tube' ? '.pulse-tube-track' : '.pulse-top-face')).toHaveCount(1)
      await settle(pick)
      if (pick.length > 1) {
        const halves = box.locator('.pulse-top-half')
        for (const [i, id] of pick.entries()) {
          for (const cut of await cuts(halves.nth(i), false)) failures.push(`${id}, ${i ? 'right' : 'left'} half: ${cut}`)
        }
      } else {
        for (const cut of await cuts(box, pick[0] === 'line')) failures.push(`${pick[0]}: ${cut}`)
      }
      if (SHOTS) await root.locator('.pulse-top').screenshot({ path: `${SHOTS}/top-fit-${variant.emote}-${variant.chat ? 'chat' : 'hidden'}-${variant.viewers.freshnessSeconds ?? 'noage'}-${pick.join('+')}.png` })
    }

    // The gallery's tiles, both sizes.
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await root.getByRole('button', { name: 'Change top' }).click()
    const gallery = root.getByRole('group', { name: 'Widgets for the top' })
    await expect(gallery).toBeVisible()
    if (!variant.chat) await page.waitForTimeout(3500)
    for (const size of ['Wide', 'Small']) {
      await gallery.getByRole('radio', { name: size }).click()
      const tiles = gallery.locator('.pulse-top-tile')
      for (const tile of await tiles.all()) {
        const name = await tile.locator('.pulse-top-gn b').textContent()
        for (const cut of await cuts(tile, name === 'Chat line')) failures.push(`${name} tile: ${cut}`)
      }
    }
    await root.getByRole('button', { name: 'Done' }).click()
    expect(failures).toEqual([])
  })
}

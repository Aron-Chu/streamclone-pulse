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
 * data. So do the gallery's tiles, in Add to panel. Nothing shortens its words;
 * only Top emote now's name may be left out, and only whole (★3B). Across Twitch
 * is measured on its This game tab, the one with the longest names. Words are
 * measured in Inter, the font Twitch gives the panel.
 */

/** Where to keep a shot of each top (top-fit-*.png); unset, none are kept. */
const SHOTS = process.env.PULSE_TOP_FIT_SHOTS
/** The fixture's own emote pictures, one for each name. */
const PICTURES: Record<string, string> = { pulseHype: 'pulseHype', widepeepoSad: 'lolWave', OMEGALUL: 'wowPop', catJAM: 'ggClap' }
const picture = (url: string) => fs.readFileSync(path.resolve(`tests/e2e/fixtures/store-emotes/${PICTURES[new URL(url).pathname.split('/')[2]] ?? 'pulseLove'}.svg`))
const emoteUrl = (name: string) => `https://cdn.7tv.app/emote/${name}/2x.webp`
/** Ten hours on air, so the clocks and ages are long ones. */
const SHIFT = 36_000

/** `hub`: the Hub's top 250 answers, with three-digit Grand Theft Auto V channels; without it Across Twitch's This game can't check. */
type Variant = { id: string; emote: string; viewers: { viewerCount: number; freshnessSeconds?: number }; chat: boolean; noPeak?: boolean; hub?: boolean }
const VARIANTS: Variant[] = [
  { id: 'fresh, 9-letter emote, chat showing', emote: 'pulseHype', viewers: { viewerCount: 15_800, freshnessSeconds: 80 }, chat: true, hub: true },
  { id: 'stale, 12-letter emote, chat showing', emote: 'widepeepoSad', viewers: { viewerCount: 15_800, freshnessSeconds: 600 }, chat: true, hub: true },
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

/**
 * Text cut or shortened inside `scope`: what overflows its box, and any "…" drawn. Words in a `.pulse-top-fit`
 * may leave (★3B), but only whole: each shows in full or wraps out of sight. With `nameMayShorten` (Top emote
 * now) the count must show. Hidden text for screen readers (.pulse-sr-only) isn't drawn, so it isn't measured.
 */
function cuts(scope: Locator, nameMayShorten = false): Promise<string[]> {
  return scope.evaluate((el, nameMayShorten) => {
    const found: string[] = []
    for (const node of [el, ...el.querySelectorAll('*')] as HTMLElement[]) {
      if (node instanceof SVGElement || node.matches('canvas, img, .pulse-sr-only')) continue
      if (node.matches('.pulse-top-fit')) {
        const box = node.getBoundingClientRect()
        const inside = (r: DOMRect) => r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5
        for (const word of node.children) {
          const r = word.getBoundingClientRect()
          if (!inside(r) && r.top < box.bottom - 0.5) found.push(`"${word.textContent}" is cut, not whole or left out`)
        }
        const count = node.querySelector<HTMLElement>('.pulse-top-swap')
        if (nameMayShorten && count && !inside(count.getBoundingClientRect())) found.push(`"${count.textContent}" (the count) is cut or out of sight`)
        continue
      }
      if (node.closest('.pulse-top-fit')) continue
      const style = getComputedStyle(node)
      if (style.display === 'inline' || style.display === 'contents' || style.display === 'none' || !node.clientWidth) continue
      if (node.scrollWidth <= node.clientWidth + 1) continue
      found.push(`"${node.textContent}" (${node.className}: ${node.scrollWidth} > ${node.clientWidth})`)
    }
    if (el.textContent?.includes('…')) found.push(`"${el.textContent}" shows an ellipsis`)
    if (nameMayShorten && !el.querySelector('.pulse-top-swap')?.textContent) found.push(`"${el.textContent}" lost its count`)
    return found
  }, nameMayShorten)
}

/** ★S1: shows `widest` as Chat speed's figure for one measure, and lists what it pushes out of `scope`. "· 30 s" may leave whole (★3B). */
function widestCuts(scope: Locator, widest: string): Promise<string[]> {
  return scope.evaluate((el, widest) => {
    const figure = el.querySelector('.pulse-top-big')!.firstChild!
    const was = figure.nodeValue
    figure.nodeValue = widest
    const found: string[] = []
    for (const node of [el, ...el.querySelectorAll('*')] as HTMLElement[]) {
      if (node instanceof SVGElement || node.matches('canvas, img, .pulse-sr-only') || !node.clientWidth) continue
      if (getComputedStyle(node).display === 'inline') continue
      if (node.closest('.pulse-top-fit')) {
        const box = node.closest('.pulse-top-fit')!.getBoundingClientRect()
        const r = node.getBoundingClientRect()
        if (node.matches('.pulse-top-fit > *') && r.top < box.bottom - 0.5 && r.right > box.right + 0.5) found.push(`"${node.textContent}" is cut, not whole or left out`)
        continue
      }
      if (node.scrollWidth > node.clientWidth + 1) found.push(`"${node.textContent}" (${node.className}: ${node.scrollWidth} > ${node.clientWidth})`)
    }
    figure.nodeValue = was
    return found
  }, widest)
}

async function setTop(page: Page, worker: Worker, pick: TopWidget[]): Promise<void> {
  await worker.evaluate((pick: TopWidget[]) => chrome.storage.local.set({ panelTop: { pick, still: false, across: 'game' } }), pick)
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
    if (variant.hub) {
      // 111 channels in the game, so Across Twitch says "111 live".
      const gta = Array.from({ length: 111 }, (_, i) => ({ login: `gtarp${i}`, displayName: `GTARoleplayer${i}`, category: 'Grand Theft Auto V', viewers: 40_000 - i * 300, coverageState: 'stats_only' }))
      await extension.context.route('https://api.streampulse.stream/v1/public/hub', route => route.fulfill({ json: { generatedAt: new Date().toISOString(), poolSize: gta.length, liveChannels: gta } }))
    }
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
      // Across Twitch's This game waits for the top 250's answer, or for none.
      if (pick.includes('across')) await expect(root.locator('.pulse-top-box')).toContainText(variant.hub ? '111 live' : 'Can\'t check', { timeout: 15_000 })
      if (!pick.some(id => id === 'chatnow' || id === 'topnow')) return
      // Chat hidden shows after 3 s without chat; chat showing, after its first second.
      if (!variant.chat) await page.waitForTimeout(3500)
      else if (pick.includes('topnow')) await expect(root.locator('.pulse-top-box .pulse-top-swap')).toHaveText(/^×[\d,.K]+$/, { timeout: 8000 })
      else await expect(root.locator('.pulse-top-box')).toContainText('/min · 30 s', { timeout: 8000 })
    }
    const box = root.locator('.pulse-top-box')
    const failures: string[] = []
    const picks: TopWidget[][] = [
      ...TOP_WIDE.map(id => [id]),
      // Each small one in the left half, and the one before it in the right.
      ...TOP_SMALL.map((id, i) => [id, TOP_SMALL[(i + 1) % TOP_SMALL.length]]),
      // ★W1: each small one alone fills the row.
      ...TOP_SMALL.map(id => [id]),
    ]
    for (const pick of picks) {
      await setTop(page, extension.serviceWorker, pick)
      // During the cross-fade both the old and current top are mounted.
      // Require the outgoing top to leave before measuring the new one.
      await expect(box).toHaveCount(1)
      await expect(box.locator(pick.length > 1 ? '.pulse-top-two' : pick[0] === 'tube' ? '.pulse-tube-track' : pick[0] === 'across' ? '.pulse-ac' : '.pulse-top-face')).toHaveCount(1)
      await settle(pick)
      if (variant.chat && pick.join() === 'chatnow,topnow') {
        // Aron's order (11 Dec): the number and "/min", then the trace, then "· 30 s". At 340 px a 3-digit rate keeps the whole trace.
        const trace = box.locator('.pulse-top-half').first().locator('.pulse-top-trace')
        await expect.poll(() => trace.evaluate(el => [...el.children].filter(bar => bar.getBoundingClientRect().height > 0).length), { timeout: 20_000 }).toBeGreaterThanOrEqual(3)
        expect(await box.locator('.pulse-top-half').first().locator('.pulse-top-big').textContent()).toMatch(/^\d{3}$/)
        expect(await trace.evaluate(el => el.clientWidth)).toBe(29)
      }
      if (pick.length > 1) {
        const halves = box.locator('.pulse-top-half')
        for (const [i, id] of pick.entries()) {
          for (const cut of await cuts(halves.nth(i), id === 'topnow')) failures.push(`${id}, ${i ? 'right' : 'left'} half: ${cut}`)
        }
      } else {
        for (const cut of await cuts(box, pick[0] === 'topnow')) failures.push(`${pick[0]}: ${cut}`)
      }
      // ★S1: the widest figures chat speed writes still fit beside "/min · 30 s"; its trace gives way first (★3B).
      if (variant.chat && pick.includes('chatnow')) {
        const scope = pick.length > 1 ? box.locator('.pulse-top-half').nth(pick.indexOf('chatnow')) : box
        for (const widest of ['12.4K', '9,999']) {
          for (const cut of await widestCuts(scope, widest)) failures.push(`chatnow at ${widest} (${pick.join(' + ')}): ${cut}`)
        }
      }
      if (SHOTS) await root.locator('.pulse-top').screenshot({ path: `${SHOTS}/top-fit-${variant.emote}-${variant.chat ? 'chat' : 'hidden'}-${variant.viewers.freshnessSeconds ?? 'noage'}-${pick.join('+')}.png` })
    }

    // The gallery's tiles, both sizes, at the top strip of Add to panel (★1B).
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await root.getByRole('button', { name: 'Change top' }).click()
    const sheet = root.getByRole('dialog', { name: 'Add to panel' })
    const gallery = sheet.getByRole('group', { name: 'Top strip' })
    await expect(gallery).toBeVisible()
    if (!variant.chat) await page.waitForTimeout(3500)
    for (const size of ['Wide', 'Small']) {
      await gallery.getByRole('radio', { name: size }).click()
      const tiles = gallery.locator('.pulse-top-tile')
      for (const tile of await tiles.all()) {
        const name = await tile.locator('.pulse-top-gn b').textContent()
        for (const cut of await cuts(tile)) failures.push(`${name} tile: ${cut}`)
      }
    }
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toHaveCount(0)
    await root.getByRole('button', { name: 'Done' }).click()
    expect(failures).toEqual([])
  })
}

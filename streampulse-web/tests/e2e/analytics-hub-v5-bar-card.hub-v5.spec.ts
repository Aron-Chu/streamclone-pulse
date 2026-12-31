import { expect, test, type Page, type Route } from '@playwright/test'
import { installHubUxMock, type HubUxMockOptions, type HubUxMockServed } from './helpers/hubUxMock'

// The panel under a picked bar (L1, picked 30 Dec): a click on a bar opens it
// right under the graph, with a notch at the bar. Its header has the time, copy
// link, ‹ ›, Zoom in and Close; below are the bar's busiest chat, the next five
// with a share bar each, everyone else, and the bar's top emotes. The numbers
// over the graph hold the picked bar at rest. Every answer here is mocked.
const PLOT = '.figma-global-activity__hub-chart svg[data-bench-plot]'
const CARD = '[data-hub-bar-card]'
const READOUT = '[data-hub-readout]'
const MOMENTS = /\/v1\/public\/hub\/moments(\?.*)?$/

async function plotArea(page: Page) {
  const plot = page.locator(PLOT)
  await plot.scrollIntoViewIfNeeded()
  // The page's section-reveal entrance (a 12 px translate on an ancestor) runs after the scroll; measure at rest.
  let last = NaN
  await expect.poll(async () => {
    const y = (await plot.boundingBox())!.y
    const still = Math.abs(y - last) < 0.01
    last = y
    if (!still) await page.waitForTimeout(250)
    return still
  }).toBe(true)
  const box = (await plot.boundingBox())!
  const width = await page.locator('.figma-global-activity__hub-chart [data-hub-plot-box]').evaluate(el => el.getBoundingClientRect().width)
  return { plot, box, at: (fx: number, fy = .55) => ({ x: box.x + width * fx, y: box.y + box.height * fy }) }
}

type Read = { url: string; at: number }

async function openHub(page: Page, width: number, { reduced = true, mock = {}, routes, path = '/analytics' }: {
  reduced?: boolean
  mock?: HubUxMockOptions
  /** Routes added after the mock's, so they answer first. */
  routes?: () => Promise<unknown>
  path?: string
} = {}): Promise<{ reads: Read[]; served: HubUxMockServed }> {
  await page.setViewportSize({ width, height: 1000 })
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' })
  const served = await installHubUxMock(page, mock)
  await routes?.()
  const reads: Read[] = []
  page.on('request', request => { if (MOMENTS.test(request.url())) reads.push({ url: request.url(), at: Date.now() }) })
  await page.goto(path)
  await expect(page.locator(PLOT)).toBeVisible()
  return { reads, served }
}

/** Answers hub/moments before the mock does; `answer` returns false to pass the read on to the mock. */
const answerMoments = (page: Page, answer: (route: Route) => Promise<boolean>) =>
  page.route(MOMENTS, async route => {
    if (!(await answer(route))) await route.fallback()
  })

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
/** Six chats of falling size for one bar, with the long names and games a real answer has. */
const SIX = [
  ['kaicenat', 'KaiCenat', 'Grand Theft Auto V', 4820], ['a_very_long_streamer_name', 'a_very_long_streamer_name', 'The Legend of Zelda: Tears of the Kingdom', 2210],
  ['xqc', 'xQc', 'Just Chatting', 1904], ['jynxzi', 'Jynxzi', "Tom Clancy's Rainbow Six Siege X", 870], ['caseoh_', 'caseoh_', 'Just Chatting', 412], ['shroud', 'shroud', 'Escape from Tarkov', 64],
] as const
const sixChats = (page: Page) => answerMoments(page, async route => {
  const at = Date.now() - 12 * 60 * 60_000
  await route.fulfill({
    json: {
      status: 'ready',
      moments: SIX.map(([login, displayName, category, chatPerMin]) => ({
        login, displayName, category, streamId: `hist-${login}`, offsetSeconds: 600, score: 80, label: 'Chat peak', source: 'corpus',
        confidence: 90, vodState: 'vod_ready', chatPerMin, at, topEmotes: [{ name: 'KEKW', provider: '7tv', count: 45, sharePct: 18 }],
      })),
    },
  })
  return true
})
const barMinutes = async (page: Page) => Number((await page.locator(`${CARD} .hbk-day`).textContent())!.match(/(\d+)-min bar/)![1])
const titleText = async (page: Page) => (await page.locator(`${CARD} .hbk-t`).textContent())!.replace(/^Picked bar, /, '')

/** Locks the newest bar from the keyboard: the plot cursor, Enter, then right until the lock stops moving. */
async function lockNewest(page: Page) {
  const plot = page.locator(PLOT)
  // The arrows start from the bar under a resting mouse, so a keyboard walk moves the mouse off the plot first.
  await page.mouse.move(0, 0)
  await plot.focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(page.locator(CARD)).toHaveAttribute('data-hub-bar-card', 'open')
  for (let i = 0; i < 8; i += 1) {
    const before = await titleText(page)
    await page.keyboard.press('ArrowRight')
    // A step lands within a frame; no change in a while means this is the newest bar.
    const moved = await expect.poll(() => titleText(page), { timeout: 1_000 }).not.toBe(before).then(() => true, () => false)
    if (!moved) return
  }
  throw new Error('the lock never reached the newest bar')
}

test('a bar click opens its panel: the busiest chat, the way into its minute, and the numbers hold the bar', async ({ page }) => {
  const { reads } = await openHub(page, 1440, { reduced: false })
  const { plot, at } = await plotArea(page)
  await expect(page.locator(CARD)).toHaveCount(0)
  await page.mouse.click(at(.5).x, at(.5).y)
  await expect(plot).toHaveAttribute('data-selection', '')
  const lock = page.getByRole('region', { name: /^Picked bar, / })
  await expect(lock).toHaveAttribute('data-hub-bar-card', 'open')
  await expect(lock).toBeInViewport()
  await expect(lock.locator('.hbk-day')).toHaveText(/^[A-Z][a-z]{2} \d{1,2}, \d+-min bar$/)
  await expect(lock.locator('.hbk-act button')).toHaveCount(5)
  await expect(lock.getByRole('button', { name: 'Close' })).toBeVisible()
  await expect(lock.getByRole('heading', { name: 'Busiest chats in this bar' })).toHaveCount(1)
  const hero = lock.locator('.hbk-hero')
  await expect(hero.locator('.hbk-name b')).toHaveText('xQc')
  await expect(hero.locator('.hbk-game')).toHaveText('No category')
  await expect(hero.locator('.hbk-lead')).toContainText('220 a minute')
  await expect(hero.getByRole('link', { name: /^Open xQc at \d{1,2}:\d{2}\s[AP]M in Moments$/ })).toHaveAttribute('href', '/analytics/moments?login=xqc&stream=hist-1&offset=600')
  // The mock's buckets count emotes but send no names: the panel says so instead of inventing a list (pick 12A, 10-30).
  await expect(lock.locator('.hbk-emo .hbk-sub')).toHaveText('Top emotes: names not in this update')
  // One hub/moments read per server bucket in the bar, at most five, on the window's grid.
  const buckets = Math.min(5, Math.ceil((await barMinutes(page)) / 6))
  await expect.poll(() => reads.length).toBe(buckets)
  for (const read of reads) expect(new URL(read.url).searchParams.get('activityWindow')).toBe('24h')
  // Under the plot, never over it, with its notch under the one bar that stays lit.
  await expect(plot.locator('.hub-bar.on')).toHaveCount(1)
  const now = await plotArea(page)
  const panel = (await lock.boundingBox())!
  expect(panel.y).toBeGreaterThanOrEqual(now.box.y + now.box.height - 1)
  await expect(lock).toHaveAttribute('data-notch', '')
  const bar = (await plot.locator('.hub-bar.on .spc-bar').first().boundingBox())!
  const notch = await lock.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--hbk-x')))
  expect(Math.abs(panel.x + notch - (bar.x + bar.width / 2))).toBeLessThanOrEqual(2)
  expect(await noSideScroll(page)).toBe(true)

  // R1: the numbers hold the picked bar at rest; hover still previews other bars.
  const readout = page.locator(READOUT)
  const under = readout.locator('[data-k="chat"] .hn-s')
  await page.mouse.move(0, 0)
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'lock')
  await expect(under).toHaveText(await titleText(page))
  await page.mouse.move(now.at(.25).x, now.at(.25).y)
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'hover')
  await expect(under).not.toHaveText(await titleText(page))
  await page.mouse.move(0, 0)
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'lock')
})

test('‹ › and the plot arrows step bars; Zoom in zooms the chart and keeps the bar picked', async ({ page }) => {
  await openHub(page, 1262)
  const { plot, at } = await plotArea(page)
  await page.mouse.click(at(.5).x, at(.5).y)
  const lock = page.locator(CARD)
  const title = lock.locator('.hbk-t')
  await expect(title).toHaveText(/\d/)
  const first = await title.textContent()
  await lock.getByRole('button', { name: 'Next bar' }).click()
  await expect(title).not.toHaveText(first!)
  const second = await title.textContent()
  await expect(page.locator(`${READOUT} [data-k="chat"] .hn-s`)).toHaveText(await titleText(page))
  await lock.getByRole('button', { name: 'Previous bar' }).click()
  await expect(title).toHaveText(first!)
  await plot.focus()
  await page.keyboard.press('ArrowRight')
  await expect(title).toHaveText(second!)
  await page.keyboard.press('ArrowLeft')
  await expect(title).toHaveText(first!)
  await expect(plot).toHaveAttribute('data-selection', '')
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'rows')

  const navigator = page.locator('[data-hub-chart-navigator]')
  const full = await navigator.getAttribute('data-hub-chart-navigator-window')
  await lock.locator('.hbk-h').getByRole('button', { name: 'Zoom in' }).click()
  await expect(navigator).not.toHaveAttribute('data-hub-chart-navigator-window', full!)
  await expect(navigator.getByRole('status')).not.toContainText('240 of 240')
  await expect(plot).toHaveAttribute('data-selection', '')
  await expect(lock).toHaveAttribute('data-hub-bar-card', 'open')
  await page.mouse.move(0, 0)
  await expect(page.locator(READOUT)).toHaveAttribute('data-hub-readout-mode', 'lock')
})

test('Close and Esc close the panel, give focus back to the plot, and the numbers go back to Now', async ({ page }) => {
  await openHub(page, 1080)
  const { plot, at } = await plotArea(page)
  const lock = page.locator(CARD)
  const readout = page.locator(READOUT)

  await page.mouse.click(at(.5).x, at(.5).y)
  await expect(lock).toHaveAttribute('data-hub-bar-card', 'open')
  await lock.getByRole('button', { name: 'Close' }).click()
  await expect(lock).toHaveCount(0)
  await expect(plot).not.toHaveAttribute('data-selection', /.*/)
  await expect(plot).toBeFocused()
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'now')

  // Locking may have scrolled the lock into view: measure the plot again.
  const again = await plotArea(page)
  await page.mouse.click(again.at(.4).x, again.at(.4).y)
  await expect(lock).toHaveAttribute('data-hub-bar-card', 'open')
  await lock.getByRole('button', { name: 'Next bar' }).focus()
  await page.keyboard.press('Escape')
  await expect(lock).toHaveCount(0)
  await expect(plot).not.toHaveAttribute('data-selection', /.*/)
  await expect(plot).toBeFocused()
  await page.mouse.move(0, 0)
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'now')
})

test('a listed chat says when it is one of the hub’s top moments, and opens that minute in Moments', async ({ page }) => {
  // The hub's own moment is xQc's: here a bigger chat leads the bar, so xQc is a row under it.
  await openHub(page, 1440, { routes: () => sixChats(page) })
  await plotArea(page)
  // The mock's xQc hub moment is in the second-to-last 6-min bucket: pick the newest bar, then step back.
  await lockNewest(page)
  const lock = page.locator(CARD)
  const row = lock.getByRole('link', { name: /^xQc, Just Chatting, 1,904 chat a minute at .+, one of the hub’s top moments\. Opens that minute in Moments\.$/ })
  for (let i = 0; i < 4; i += 1) {
    await expect(lock).toHaveAttribute('data-hub-bar-chats', 'rows')
    if (await row.count()) break
    const before = await titleText(page)
    await lock.getByRole('button', { name: 'Previous bar' }).click()
    await expect.poll(() => titleText(page)).not.toBe(before)
  }
  await expect(row).toHaveAttribute('href', '/analytics/moments?login=xqc&stream=hist-xqc&offset=600')
  await row.click()
  await expect(page).toHaveURL(/\/analytics\/moments\?login=xqc&stream=hist-xqc&offset=600$/)
})

test('the panel holds quiet places while it reads, then says what it listed', async ({ page }) => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await openHub(page, 1440, { routes: () => answerMoments(page, async () => { await gate; return false }) })
  const { at } = await plotArea(page)
  await page.mouse.click(at(.5).x, at(.5).y)
  const lock = page.locator(CARD)
  const live = page.locator('[data-hub-bar-card-live]')
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'loading')
  await expect(lock.locator('.hbk-ph')).toHaveCount(5)
  await expect(lock.locator('.hbk-hero--wait')).toHaveCount(1)
  await expect(lock.locator('.hbk-chats')).toHaveAttribute('aria-busy', 'true')
  await expect(lock.locator('.hbk-emo')).toBeVisible()
  await expect(live).toHaveText(/ locked\. Loading the streams for this bar\.$/)
  const held = await lock.evaluate(el => el.getBoundingClientRect().height)
  release()
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'rows')
  await expect(lock.locator('.hbk-ph')).toHaveCount(0)
  await expect(lock.locator('.hbk-hero--wait')).toHaveCount(0)
  // The quiet places are as tall as what they stand for, so nothing below moves when the chats come in.
  const listed = await lock.evaluate(el => el.getBoundingClientRect().height)
  expect(Math.abs(listed - held)).toBeLessThanOrEqual(1)
  await expect(lock.locator('.hbk-chats')).not.toHaveAttribute('aria-busy', /.*/)
  await expect(live).toHaveText('1 busiest chat listed.')
})

test('an empty answer says no streams were listed; on the newest bar they aren’t in yet', async ({ page }) => {
  await openHub(page, 1440, {
    routes: () => answerMoments(page, async route => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'ready', moments: [] }) })
      return true
    }),
  })
  const { at } = await plotArea(page)
  await page.mouse.click(at(.5).x, at(.5).y)
  const lock = page.locator(CARD)
  await expect(lock.locator('.hbk-none')).toHaveText('No streams were listed for this bar.')
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'note')
  await expect(lock.locator('.hbk-rows')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(lock).toHaveCount(0)
  await lockNewest(page)
  await expect(lock.locator('.hbk-none')).toHaveText('The streams for this bar aren’t in yet.')
  await expect(page.locator('[data-hub-bar-card-live]')).toHaveText(/ locked\. The streams for this bar aren’t in yet\.$/)
})

test('a failed read offers Retry, which waits out Retry-After before it reads again', async ({ page }) => {
  let failing = true
  const { reads } = await openHub(page, 1440, {
    routes: () => answerMoments(page, async route => {
      if (!failing) return false
      await route.fulfill({
        status: 429,
        headers: { 'Retry-After': '2', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After' },
        contentType: 'application/json',
        body: JSON.stringify({ error: 'rate_limited' }),
      })
      return true
    }),
  })
  const { at } = await plotArea(page)
  await page.mouse.click(at(.5).x, at(.5).y)
  const lock = page.locator(CARD)
  await expect(lock.locator('.hbk-none')).toHaveText('Couldn’t load the streams for this bar.Retry')
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'note')
  // The top emotes come from the hub's own reply, so they stay.
  await expect(lock.locator('.hbk-emo')).toBeVisible()
  const failed = reads.length
  expect(failed).toBeGreaterThan(0)
  failing = false
  await lock.getByRole('button', { name: 'Retry' }).click()
  // Retry leaves with the note, and focus stays in the lock on the list's heading.
  await expect(lock.locator('.hbk-chats h3')).toBeFocused()
  await expect(lock.locator('.hbk-ph')).toHaveCount(5)
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'rows', { timeout: 10_000 })
  expect(reads.length).toBeGreaterThan(failed)
  // Two seconds after the refused read, never sooner.
  expect(reads[failed]!.at - reads[failed - 1]!.at).toBeGreaterThanOrEqual(1_900)
})

test('a picked bar a later reply leaves unmeasured shows the hatch, never zeros; ‹ › still step', async ({ page }) => {
  await page.clock.install()
  const { served } = await openHub(page, 1440)
  const { at } = await plotArea(page)
  // The middle of 240 buckets is about 120 buckets ago.
  await page.mouse.click(at(.5).x, at(.5).y)
  const lock = page.locator(CARD)
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'rows')
  const title = await titleText(page)
  served.markUnmeasured(Array.from({ length: 61 }, (_, i) => 90 + i))
  // The 24h hub polls every 45 s (±15 %): run the page clock past the next poll.
  await page.clock.fastForward(60_000)
  await expect(lock).toHaveAttribute('data-gap', '')
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'gap')
  await expect(lock.locator('.hbk-hatch')).toBeVisible()
  await expect(lock.locator('.hbk-none')).toHaveText('No chat or emote counts for this bar.')
  await expect(lock.locator('.hbk-chats, .hbk-emo')).toHaveCount(0)
  expect(await titleText(page)).toBe(title)
  const readout = page.locator(READOUT)
  await page.mouse.move(0, 0)
  await expect(readout).toHaveAttribute('data-hub-readout-mode', 'lock')
  await expect(readout.locator('[data-k="chat"] .hn-v')).toHaveText('—')
  await expect(readout.locator('[data-k="viewers"] .hn-s')).toHaveText('Not measured')
  // ‹ › step on to the measured bar past the gap.
  await lock.getByRole('button', { name: 'Next bar' }).click()
  await expect(lock).not.toHaveAttribute('data-gap', /.*/)
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'rows')
})

// A bar wider than five server buckets ("Zoom in to list streams") needs a plot under about 205 px at 241 samples
// (5-px slots, 0.85 tolerance), so no page width reaches it; the view tests cover it. A long window does.
test('a window longer than 7 days asks for 7 days or less and reads nothing', async ({ page }) => {
  const { reads } = await openHub(page, 390, { mock: { matchActivityWindow: true }, path: '/analytics?window=1m' })
  const { at } = await plotArea(page)
  await page.mouse.click(at(.5).x, at(.5).y)
  const lock = page.locator(CARD)
  await expect(lock).toHaveAttribute('data-hub-bar-card', 'open')
  await expect(lock.locator('.hbk-none')).toHaveText('Set the time window to 7 days or less to see streams.')
  await expect(lock).toHaveAttribute('data-hub-bar-chats', 'note')
  await expect(lock.locator('.hbk-none button')).toHaveCount(0)
  // The emotes still show; nothing was read.
  await expect(lock.locator('.hbk-emo')).toBeVisible()
  const before = await titleText(page)
  await lock.getByRole('button', { name: 'Next bar' }).click()
  await expect.poll(() => titleText(page)).not.toBe(before)
  await expect(lock.locator('.hbk-none')).toHaveText('Set the time window to 7 days or less to see streams.')
  // A read would start within a frame of the step.
  await page.waitForTimeout(300)
  expect(reads).toHaveLength(0)
})

for (const width of [390, 768, 1080, 1440, 1920]) {
  test(`the panel fits its column and follows its container layout at ${width}px`, async ({ page }) => {
    await openHub(page, width, { mock: { bucketEmoteDetail: true }, routes: () => sixChats(page) })
    const { plot, at } = await plotArea(page)
    await page.mouse.click(at(.5).x, at(.5).y)
    await expect(plot).toHaveAttribute('data-selection', '')
    const lock = page.locator(CARD)
    await expect(lock).toHaveAttribute('data-hub-bar-card', 'open')
    await expect(lock).toHaveAttribute('data-hub-bar-chats', /^(rows|note)$/)
    // A bar too wide to list zooms first, so every width lays out its rows.
    const zoomNote = lock.locator('.hbk-none').getByRole('button', { name: 'Zoom in' })
    if (await zoomNote.count()) await zoomNote.click()
    await expect(lock).toHaveAttribute('data-hub-bar-chats', 'rows', { timeout: 10_000 })
    await expect(lock.locator('.hbk-r')).toHaveCount(5)
    await expect(lock.locator('.hbk-e')).toHaveCount(3)
    const layout = await lock.evaluate(el => {
      const box = (sel: string) => el.querySelector(sel)!.getBoundingClientRect()
      const tracks = (sel: string) => {
        const style = getComputedStyle(el.querySelector(sel)!)
        return style.display === 'grid' ? style.gridTemplateColumns.split(' ').length : 1
      }
      const shown = [...el.querySelectorAll<HTMLElement>('*')].filter(node =>
        !node.closest('.hv5-vh') && node.getClientRects().length > 0 && [...node.childNodes].some(c => c.nodeType === 3 && c.textContent!.trim()))
      const card = el.getBoundingClientRect()
      return {
        host: el.closest('.hv5-bk')!.getBoundingClientRect().width,
        left: card.left,
        right: card.right,
        grid: tracks('.hbk-g'),
        rows: tracks('.hbk-rows'),
        prov: el.querySelector('.hbk-prov') != null,
        rowFit: [...el.querySelectorAll<HTMLElement>('.hbk-r')].map(row => ({
          over: row.scrollWidth - row.clientWidth,
          name: (name => name.scrollWidth <= name.clientWidth + 1 || name.clientWidth >= 64)(row.querySelector<HTMLElement>('.hbk-n')!),
          share: row.querySelector('.hbk-share i')!.getBoundingClientRect().width / row.querySelector('.hbk-share')!.getBoundingClientRect().width,
        })),
        time: box('.hbk-t'),
        act: box('.hbk-act'),
        buttons: [...el.querySelectorAll<HTMLElement>('.hbk-act button, .hbk-open')].map(b => b.getBoundingClientRect()).map(b => Math.min(b.width, b.height)),
        hero: box('.hbk-hero'),
        list: box('.hbk-rows'),
        smallest: Math.min(...shown.map(node => parseFloat(getComputedStyle(node).fontSize))),
      }
    })
    expect(layout.left).toBeGreaterThanOrEqual(0)
    expect(layout.right).toBeLessThanOrEqual(width)
    expect(await noSideScroll(page)).toBe(true)
    // Nothing under 12 px, and the provider split always shows.
    expect(layout.smallest).toBeGreaterThanOrEqual(12)
    expect(layout.prov).toBe(true)
    // Every row fits and its name shows whole, or at least 64 px of it; the share bars are the row's chat against the busiest one's.
    for (const row of layout.rowFit) {
      expect(row.over).toBeLessThanOrEqual(0)
      expect(row.name).toBe(true)
    }
    layout.rowFit.forEach((row, i) => expect(row.share).toBeCloseTo(Math.max(.01, SIX[i + 1]![3] / SIX[0]![3]), 1))
    if (layout.host >= 860) {
      // The busiest chat on the left, the rest beside it in two columns.
      expect(layout.grid).toBe(2)
      expect(layout.rows).toBe(2)
      expect(layout.list.left).toBeGreaterThanOrEqual(layout.hero.right - 1)
    } else {
      expect(layout.grid).toBe(1)
      expect(layout.list.top).toBeGreaterThanOrEqual(layout.hero.bottom - 1)
      expect(layout.rows).toBe(layout.host >= 560 ? 2 : 1)
    }
    if (layout.host < 560) {
      // Phone: the controls take their own line, 40 px to a side.
      expect(layout.act.top).toBeGreaterThanOrEqual(layout.time.bottom - 1)
      for (const side of layout.buttons) expect(side).toBeGreaterThanOrEqual(40)
    } else for (const side of layout.buttons) expect(side).toBeGreaterThanOrEqual(24)
  })
}

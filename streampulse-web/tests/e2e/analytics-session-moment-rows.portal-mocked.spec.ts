import { expect, test, type Locator, type Page } from './helpers/portalMockedTest'
import {
  PORTAL_STARTED_AT,
  PORTAL_VOD_ID,
  buildDetail,
  buildMinutes,
  buildRecap,
  buildStatus,
  buildStreamRecord,
  installPortalAcceptanceHarness,
  openAnalyticsSession,
} from './helpers/portalAcceptanceHarness'

// U11 (plan §1.8, "U11 Moment rows"): the session page's Moments list is the
// d3-v2 session-original row list (moment-rows.js), not prod's old #N cards.
// Rows: rank, offset, reason pill, reaction score, game + emote line, rate and
// a ±8 min spark, no backdrop: the game's small cover is the row's only picture
// (F6: never a live frame; candidate 10-30, PIC-2: the blurred box art went).
// Since 2026-10-16 the top three are the highlight reel (recap-r1 C1, MomentReel.tsx):
// #1 a large card, #2 and #3 side by side, each the moment's VOD preview frame or, with no
// frame, a compact card with the game's box art as a sharp cover (Just Chatting / IRL: the
// moment's top emote). Since round 3 (Aron 2026-11-27, board session-rail-round3 `#ab` 1) a ribbon of the
// stream's chat a minute sits above them, the cards lead with chat a minute (the score is in the title and the
// label only), and every moment in stream order (MomentOrderList.tsx) sits under the cards, with no button
// (Aron 2026-11-28: "Show all N in order" went). Row mode keeps the d3-v2 rows.
const LIST = '[data-moment-list]'
const ROW = '[data-moment-row]'
const REEL = '[data-moment-reel]'
const CARD = '[data-moment-card]'
const LIST_ROW = `${ROW}:not([data-moment-card]):not([data-moment-order-row])`
const ORDER_ROW = '[data-moment-order-row]'
const MORE = '[data-moment-list-more]'
const CLEAR = 'button[aria-label="Clear selected moment"]'
const MINUTES = 60
const OFFSETS = [240, 600, 900, 1200, 1500, 1800, 2100, 2400]
// The 240 s moment is the best scored, but it is in the stream's first 5 minutes, a hello spike:
// it ranks after every real moment, so the reel starts at 0:10:00 and 0:04:00 is the last row.

function recap(extra: Record<string, unknown> = {}) {
  return buildRecap({
    ...extra,
    durationSeconds: MINUTES * 60,
    topMoments: OFFSETS.map((offsetSeconds, index) => ({
      offsetSeconds,
      score: 92 - index * 3,
      reasons: [index % 2 === 0 ? 'emote_spike' : 'chat_spike'],
      chatCount: 120,
      emoteCount: 60,
      viewerCount: 11_000,
      peakObservation: {
        state: 'measured',
        observedAt: new Date(Date.parse(PORTAL_STARTED_AT) + offsetSeconds * 1000).toISOString(),
        confirmed: true,
        detector: 'fixture:confirmed_peak',
        value: 92 - index * 3,
        source: 'fixture',
        coveragePct: 100,
      },
    })),
  })
}

// The harness installs a fake clock: let React commit, then run frames and timers.
async function settle(page: Page, ms = 600) {
  await page.waitForTimeout(50)
  const clock = page.clock as { runFor?: (ms: number) => Promise<void> }
  if (typeof clock.runFor === 'function') await clock.runFor(ms)
}

// 120 s verified alignment (as the bar-strip spec): moment 1 at 600 s asks the tile under VOD 750 s.
const VERIFIED_VOD = {
  vodId: PORTAL_VOD_ID,
  vodAlignSeconds: 120,
  vodDurationSeconds: MINUTES * 60,
  vodTiming: { state: 'verified' },
  availability: { liveDvrState: 'ended', vodState: 'linked', vodId: PORTAL_VOD_ID, chartState: 'usable', chartUsable: true },
}
const TILE_SEC = 249
const SHEET_HOST = 'https://d2vi6trrdongqn.cloudfront.net'
const SHEET_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

/** The storyboard-thumb route in its post-F6 shape (5×10 tiles of 220×124, one every 249 s); sheets are a 1 px PNG. */
async function stubStoryboard(page: Page) {
  const asked: number[] = []
  await page.route(/\/v1\/analytics\/vods\/\d+\/storyboard-thumb\?/, async (route) => {
    const offsetSec = Number(new URL(route.request().url()).searchParams.get('offsetSec'))
    asked.push(offsetSec)
    if (!(offsetSec >= 0 && offsetSec < MINUTES * 60)) {
      await route.fulfill({ status: 404, json: { reason: 'offset_out_of_range' } })
      return
    }
    const index = Math.floor(offsetSec / TILE_SEC)
    const within = index % 50
    await route.fulfill({
      json: {
        sheetUrl: `${SHEET_HOST}/fixture_xqc/storyboards/${PORTAL_VOD_ID}-high-${Math.floor(index / 50)}.jpg`,
        sheetWidth: 1100,
        sheetHeight: 1240,
        cropX: (within % 5) * 220,
        cropY: Math.floor(within / 5) * 124,
        cropW: 220,
        cropH: 124,
        frameIndex: index,
        intervalMilliseconds: TILE_SEC * 1000,
      },
    })
  })
  await page.route(`${SHEET_HOST}/**`, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: SHEET_PNG }))
  return asked
}

// beforeOpen runs after the harness: a route added then wins over the harness's catch-all.
async function open(page: Page, recapExtra: Record<string, unknown> = {}, opts: { verifiedVod?: boolean; beforeOpen?: () => Promise<unknown> } = {}) {
  const harness = await installPortalAcceptanceHarness(page)
  harness.setMinutesPayload(buildMinutes({ count: MINUTES, withEmotes: true }))
  harness.setRecapPayload(recap(recapExtra))
  if (opts.verifiedVod) {
    harness.detail.setFallback({
      kind: 'json',
      body: buildDetail({
        state: 'ended',
        ...VERIFIED_VOD,
        stream: buildStreamRecord({ endedAt: '2026-07-26T04:00:00.000Z', vodId: PORTAL_VOD_ID }),
      }),
    })
    harness.status.setFallback({ kind: 'json', body: buildStatus({ state: 'ended', ...VERIFIED_VOD }) })
  }
  await opts.beforeOpen?.()
  await openAnalyticsSession(page)
  await expect(page.locator(ROW).first()).toBeVisible({ timeout: 30_000 })
  await settle(page)
  return harness
}

// a card (or a row-mode row); the in-order list's rows carry the same rank, so they are left out
const row = (page: Page, rank: number) => page.locator(`${ROW}:not(${ORDER_ROW})[data-moment-rank="${rank}"]`)
const toOrderList = async (page: Page) => {
  await page.locator('[data-moment-order]').scrollIntoViewIfNeeded()
  await settle(page)
}
const pressed = (page: Page) => page.locator(`${ROW}:not(${ORDER_ROW})`).evaluateAll(rows => rows.map(r => r.getAttribute('aria-pressed')))
const box = (loc: Locator) => loc.evaluate(el => {
  const r = el.getBoundingClientRect()
  return { w: r.width, h: r.height }
})

test.describe('session Moments rows (d3-v2) at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 }, contextOptions: { reducedMotion: 'reduce' } })

  test("the top three are the highlight reel: rank, time, reason, chat a minute, no prod #N cards", async ({ page }) => {
    await open(page)
    const region = page.getByRole('region', { name: 'Pulse moments recap' })
    await expect(region).toHaveCount(1)
    await expect(region).not.toContainText('#1')
    await expect(region).not.toContainText('Select a moment to review its minute')
    await expect(region).not.toContainText('usual')

    // The top 3 show as the reel (Aron 2026-10-15); every moment follows in order under them.
    await expect(page.locator(REEL)).toHaveCount(1)
    const cards = await page.locator(CARD).evaluateAll(els => els.map(el => [el.getAttribute('data-moment-card'), el.getAttribute('data-moment-rank')]))
    expect(cards).toEqual([['hero', '1'], ['small', '2'], ['small', '3']])
    await expect(page.locator(LIST_ROW)).toHaveCount(0)

    const first = row(page, 1)
    await expect(first.locator('.ssr-off')).toHaveText('0:10:00')
    await expect(first.locator('.ssr-why')).toHaveText('Chat spike')
    // Small cards 2 and 3 drop the reason line (picked session-rail board, 27 Nov).
    await expect(row(page, 2).locator('.ssr-why')).toHaveCount(0)
    // Round 3: chat a minute leads; the backend's score is in the title and the label only (F8).
    await expect(first.locator('[data-moment-count="chat"]')).toHaveText('120 chat a minute')
    await expect(first).toHaveAttribute('title', 'Reaction score 89 in this stream')
    await expect(row(page, 3)).toHaveAttribute('title', 'Reaction score 83 in this stream')
    await expect(first).not.toContainText('score')
    await expect(first).toHaveAccessibleName(/^Moment 1, about 0:10:00, .*120 chat a minute, reaction score 89/)
    await expect(page.locator(`${CARD} .ssr-rt, ${CARD} svg.ssr-msp`)).toHaveCount(0)
    // The ribbon: three numbered pins over the stream's chat, ticks for the other five.
    await expect(page.locator('[data-moment-ribbon] [data-ribbon-pin]')).toHaveCount(3)
    await expect(page.locator('[data-moment-ribbon] .ssr-rib-tk')).toHaveCount(5)

    // 8 px radius and weight 400 (the console's button reset would make them 6 px and 600);
    // #1 is the big one, #2 and #3 share the other column at 1440. No frame means no picture layer
    // (board moment-pictures ★ B puts a frame behind the card): never an empty picture box.
    const style = await first.evaluate(el => {
      const cs = getComputedStyle(el)
      return { radius: cs.borderTopLeftRadius, weight: cs.fontWeight }
    })
    expect(style).toEqual({ radius: '8px', weight: '400' })
    const hero = await box(first)
    const small = await box(row(page, 2))
    expect(await page.locator(CARD).evaluateAll(els => els.map(el => el.classList.contains('pb'))))
      .toEqual([false, false, false])
    expect(await page.locator(`${CARD} .ssr-rc-pic`).evaluateAll(els => els.map(el => getComputedStyle(el).display)))
      .toEqual(['none', 'none', 'none'])
    // Z02 (11-13, SESSION-MOMENTS-9): a small card now carries one emote line, so at 160 px wide it is taller
    // than 9/16 of its width; it is still a compact row (no picture box), no taller than the big card.
    expect(small.h).toBeLessThanOrEqual(hero.h)
    expect(hero.w).toBeGreaterThan(small.w * 1.5)

    // No reduced-motion glow, and no frame without a verified VOD: the picture is box art (F6).
    await expect(page.locator('[data-moment-row-pop]')).toHaveCount(0)
    await expect(page.locator('[data-moment-card-frame]')).toHaveCount(0)
    expect(await page.locator(CARD).evaluateAll(els => els.map(el => el.getAttribute('data-moment-frame')))).toEqual(['fallback', 'fallback', 'fallback'])
    const srcs = await page.locator(`${CARD} img.ssr-rc-cover`).evaluateAll(els => els.map(el => el.getAttribute('src') ?? ''))
    for (const src of srcs) expect(src.startsWith('https://static-cdn.jtvnw.net/ttv-boxart/')).toBe(true)
    // The fixture stream is live with no VOD yet: the reel says why there are no frames, plainly,
    // never "for this stream" (F6 is our lookup) and never the box-art line over emote cards.
    await expect(page.locator('[data-moment-reel-note]')).toHaveText('No preview frames while live.')
  })

  test('the list under the cards holds every moment in the order it happened, the top three filled', async ({ page }) => {
    await open(page)
    await toOrderList(page)
    const ranks = await page.locator(ORDER_ROW).evaluateAll(els => els.map(el => el.getAttribute('data-moment-rank')))
    // 0:04:00, the hello spike, ranks last but happened first
    expect(ranks).toEqual(['8', '1', '2', '3', '4', '5', '6', '7'])
    const first = page.locator(`${ORDER_ROW}[data-moment-rank="8"]`)
    await expect(first.locator('.ssr-ord-t')).toHaveText('0:04:00')
    await expect(first.locator('[data-moment-count]')).toHaveText('120 chat a minute')
    await expect(page.locator(`${ORDER_ROW}.t3`)).toHaveCount(3)
    await expect(page.locator('[data-moment-order] .ssr-ord-h')).toContainText('All 8 in the order they happened')
    // the list's rows keep the console's 8 px radius and regular weight, and a 44 px target
    const style = await first.evaluate(el => {
      const cs = getComputedStyle(el)
      return { radius: cs.borderTopLeftRadius, weight: cs.fontWeight, h: el.getBoundingClientRect().height }
    })
    expect(style.radius).toBe('8px')
    expect(style.weight).toBe('400')
    expect(style.h).toBeGreaterThanOrEqual(44)
    // F8: no rate or ±8 min spark in the list either
    await expect(page.locator(`${ORDER_ROW} .ssr-rt, ${ORDER_ROW} svg.ssr-msp`)).toHaveCount(0)
  })

  test('no button: the list is always there, and in the grid it scrolls inside the tab', async ({ page }) => {
    await open(page)
    await expect(page.locator(MORE)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Show all|Show less/ })).toHaveCount(0)
    await expect(page.locator('[data-moment-order]')).toBeVisible()
    await expect(page.locator(ROW)).toHaveCount(3 + OFFSETS.length)
    // the Moments column stops at the chart column's height; the list scrolls, its scrollbar hidden
    const sizes = await page.evaluate(() => {
      const bottom = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().bottom
      const list = document.querySelector<HTMLElement>('.ssr--rail .ssr-list')!
      return {
        right: bottom('[data-analytics-right-column]'),
        center: bottom('[data-analytics-center-column]'),
        scrolls: list.scrollHeight > list.clientHeight,
        overflow: getComputedStyle(list).overflowY,
        bar: getComputedStyle(list).scrollbarWidth,
      }
    })
    expect(sizes.right).toBeLessThanOrEqual(sizes.center + 1)
    expect(sizes.overflow).toBe('auto')
    expect(sizes.bar).toBe('none')
    // Tab reaches a row below the fold, and the list scrolls it into view
    const last = page.locator(`${ORDER_ROW}[data-moment-rank="7"]`)
    await last.focus()
    await settle(page)
    await expect(last).toBeInViewport()
  })

  test('a row click locks the moment on the chart; clearing the chart drops the ring', async ({ page }) => {
    await open(page)
    expect((await pressed(page)).every(v => v === 'false')).toBe(true)
    await row(page, 2).click()
    await settle(page)
    const after = await pressed(page)
    expect(after[1]).toBe('true')
    expect(after.filter(v => v === 'true')).toHaveLength(1)
    await expect(row(page, 2)).toHaveClass(/\blk\b/)
    // Strip mode pins the moment on the chart (the readout's Clear appears).
    await expect(page.locator(CLEAR)).toBeVisible()
    await page.locator(CLEAR).click()
    await settle(page)
    expect((await pressed(page)).every(v => v === 'false')).toBe(true)
    // A second click on the locked row releases it.
    await row(page, 3).click()
    await settle(page)
    await expect(row(page, 3)).toHaveAttribute('aria-pressed', 'true')
    await row(page, 3).click()
    await settle(page)
    expect((await pressed(page)).every(v => v === 'false')).toBe(true)
    await expect(page.locator(CLEAR)).toHaveCount(0)
  })

  test('keyboard focus shows the ring and Enter locks', async ({ page }) => {
    await open(page)
    await row(page, 1).focus()
    const outline = await row(page, 1).evaluate(el => getComputedStyle(el).outlineStyle)
    expect(outline).not.toBe('none')
    await page.keyboard.press('Enter')
    await settle(page)
    await expect(row(page, 1)).toHaveAttribute('aria-pressed', 'true')
  })
})

// These need the page to pass the stream's games (and VOD) to the list: the
// game line, the covers and preview frames come from them.
test.describe('session Moments rows: game art', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a Just Chatting card shows its top emote large in the cover\'s place; rows keep only the small cover', async ({ page }) => {
    await open(page)
    const first = row(page, 1)
    await expect(first.locator('.ssr-rc-gm'), 'the page passes games= to SessionRecapMomentsStrip').toHaveText('Just Chatting')
    // Just Chatting / IRL has no gameplay to picture: the moment's top emote, not the category's box art
    await expect(first).toHaveClass(/\bhas-emote\b/)
    await expect(first.locator('img.ssr-rc-cover')).toHaveCount(0)
    const art = first.locator('img.ssr-rc-emote')
    await expect(art).toHaveCount(1)
    await expect(art).toHaveAttribute('loading', 'lazy')
    await expect(art).toHaveAttribute('data-moment-card-emote', /\S/)
    // No blur and no zoom: the emote sits whole inside the card.
    expect(await art.evaluate(el => getComputedStyle(el).filter)).toBe('none')
    const card = (await first.boundingBox())!
    const cover = (await art.boundingBox())!
    expect(cover.x).toBeGreaterThanOrEqual(card.x)
    expect(cover.y).toBeGreaterThanOrEqual(card.y)
    expect(cover.x + cover.width).toBeLessThanOrEqual(card.x + card.width)
    expect(cover.y + cover.height).toBeLessThanOrEqual(card.y + card.height)
    await expect(first.locator('.ssr-rc-pic img')).toHaveCount(0)

    await toOrderList(page)
    // the in-order list names each game once, as a chapter with its small cover
    const chapter = page.locator('[data-moment-order-chapter]').first()
    await expect(chapter.locator('.ssr-ord-gm')).toHaveText('Just Chatting')
    await expect(chapter.locator('img')).toHaveAttribute('src', /^https:\/\/static-cdn\.jtvnw\.net\/ttv-boxart\/.+-30x40\.jpg$/)
    // The fixture stream is live, but its newest minute (22:27 UTC on 07-25) is about 13.5 h before the
    // harness's fake clock (SYSTEM_TIME_ISO, 12:00 UTC on 07-26), never the host's date: a stalled feed gets
    // no Live now tile (candidate, 10-30, PIC-4; the fresh case is in LiveNowTile.test.tsx).
    await expect(page.locator('[data-live-now]')).toHaveCount(0)
  })

  test('the play button shows only when the stream has a VOD', async ({ page }) => {
    await open(page)
    // The fixture stream has no VOD yet: no play affordance on any card or row.
    await expect(page.locator('[data-moment-row-play]')).toHaveCount(0)
  })

  test('a VOD without a verified alignment gets no play button: Play could land on the wrong minute', async ({ page }) => {
    await open(page, { vodId: PORTAL_VOD_ID })
    await expect(page.locator('[data-moment-row-play]')).toHaveCount(0)
  })

  test('with an aligned VOD every card gets the round play button; pressing it locks the moment', async ({ page }) => {
    await open(page, {}, { verifiedVod: true, beforeOpen: () => stubStoryboard(page) })
    const shown = await page.locator(CARD).count()
    await expect(page.locator(`${ROW} [data-moment-row-play]`)).toHaveCount(shown)
    expect((await box(row(page, 1).locator('[data-moment-row-play]'))).w).toBe(32)
    expect((await box(row(page, 2).locator('[data-moment-row-play]'))).w).toBe(26)
    await row(page, 2).locator('[data-moment-row-play]').click()
    await settle(page)
    await expect(row(page, 2)).toHaveAttribute('aria-pressed', 'true')
    await toOrderList(page)
    // the in-order list's rows lock their moment; Play stays on the cards and the readout
    await expect(page.locator(`${ROW} [data-moment-row-play]`)).toHaveCount(3)
  })

  test('with a verified VOD each card is its preview frame; moving across the big one steps through tiles', async ({ page }) => {
    let asked: number[] = []
    await open(page, {}, { verifiedVod: true, beforeOpen: async () => { asked = await stubStoryboard(page) } })
    const first = row(page, 1)
    await expect(first).toHaveAttribute('data-moment-frame', 'frame')
    // An ended stream gets no Live now tile (candidate, 10-30, PIC-4).
    await expect(page.locator('[data-live-now]')).toHaveCount(0)
    await expect(row(page, 2)).toHaveAttribute('data-moment-frame', 'frame')
    await expect(row(page, 3)).toHaveAttribute('data-moment-frame', 'frame')
    // The tile under the middle of each moment's minute, on the VOD's clock (stream + 120 s).
    for (const offset of [750, 1050, 1350]) expect(asked).toContain(offset)
    const frame = first.locator('[data-moment-card-frame]')
    expect(await frame.evaluate(el => getComputedStyle(el).backgroundImage)).toContain(`${SHEET_HOST}/fixture_xqc/storyboards/${PORTAL_VOD_ID}-high-0.jpg`)
    // Board moment-pictures ★ B: each frame fills its card behind the text, no cover in the corner, and the tile's
    // 16:9 box covers the card without stretching (a crop of the sheet), centred.
    expect(await page.locator(CARD).evaluateAll(els => els.map(el => el.classList.contains('pb')))).toEqual([true, true, true])
    await expect(page.locator(`${CARD} img.ssr-rc-cover`)).toHaveCount(0)
    for (const n of [1, 2, 3]) {
      const card = await row(page, n).boundingBox()
      const fr = await row(page, n).locator('[data-moment-card-frame]').boundingBox()
      if (!card || !fr) throw new Error('no layout box')
      expect(fr.width).toBeGreaterThanOrEqual(card.width - 3)
      expect(fr.height).toBeGreaterThanOrEqual(card.height - 3)
      expect(Math.abs(fr.width / fr.height - 16 / 9)).toBeLessThan(0.02)
      expect(Math.abs((fr.x + fr.width / 2) - (card.x + card.width / 2))).toBeLessThan(2)
    }
    // Tile 3 (747-996 s): the chip shows its start on the stream's clock.
    await expect(first.locator('.ssr-rc-at')).toHaveText('about 0:10:27')
    await expect(page.locator('[data-moment-reel-note]')).toHaveText(
      "Pictures are Twitch's VOD preview frames, one every 4 min 9 s. Move across one to step through them.",
    )

    // Hover prefetches the tiles either side; the right edge is three tiles on (VOD 1497 s, tile 6).
    // The ribbon sits above the reel since round 3: bring the card on screen, and move across its picture.
    await first.scrollIntoViewIfNeeded()
    const b = await first.locator('.ssr-rc-pic').boundingBox()
    if (!b) throw new Error('no layout box')
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await settle(page)
    for (const offset of [999, 501, 1248, 1497]) expect(asked).toContain(offset)
    await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2)
    await settle(page)
    await expect(first).toHaveClass(/\bscrubbing\b/)
    await expect(first.locator('.ssr-rc-at')).toHaveText('about 0:22:54')
    await page.mouse.move(2, 2)
    await settle(page)
    await expect(first).not.toHaveClass(/\bscrubbing\b/)
    await expect(first.locator('.ssr-rc-at')).toHaveText('about 0:10:27')

    // #2 has no free corner (its play button top right, the words below): over it, the tile's time (tile 4,
    // 996-1245 s on the VOD) shows inside the time pill in place of the moment's own, which comes back on leaving.
    const second = row(page, 2)
    const pill = second.locator('.ssr-rc-tp')
    const own = pill.locator('.ssr-at')
    const at = pill.locator('.ssr-rc-at')
    await expect(at).toHaveText('about 0:14:36')
    await expect(at).toHaveCSS('opacity', '0')
    await expect(own).toHaveCSS('opacity', '1')
    const sb = await second.locator('.ssr-rc-pic').boundingBox()
    if (!sb) throw new Error('no layout box')
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2)
    await settle(page)
    await expect(at).toHaveCSS('opacity', '1')
    await expect(own).toHaveCSS('opacity', '0')
    const [pillBox, atBox] = [await pill.boundingBox(), await at.boundingBox()]
    if (!pillBox || !atBox) throw new Error('no layout box')
    expect(atBox.x).toBeGreaterThanOrEqual(pillBox.x - 1)
    expect(atBox.x + atBox.width).toBeLessThanOrEqual(pillBox.x + pillBox.width + 1)
    expect(Math.abs(atBox.y - pillBox.y)).toBeLessThan(1)
    await page.mouse.move(2, 2)
    await settle(page)
    await expect(own).toHaveCSS('opacity', '1')
    await expect(at).toHaveCSS('opacity', '0')
  })
})

test.describe('session Moments rows at 390', () => {
  test.use({ viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: 'reduce' } })

  test('the hero and normal rows wrap three full emote names without hiding tokens', async ({ page }, testInfo) => {
    const names = ['CommunityCelebration', 'UnbelievableReaction', 'ThirdEmoteName']
    const harness = await installPortalAcceptanceHarness(page)
    const minutes = buildMinutes({ count: MINUTES, withEmotes: false })
    minutes.minutes = minutes.minutes.map(minute => ({
      ...minute,
      totalEmoteCount: 297,
      topEmotes: names.map((name, i) => ({ name, provider: '7tv', imageUrl: `https://cdn.7tv.app/emote/proof${i}/1x.webp`, count: 100 - i })),
    }))
    harness.setMinutesPayload(minutes)
    harness.setRecapPayload(recap())
    await openAnalyticsSession(page)
    const hero = row(page, 1)
    await expect(hero).toBeVisible()
    await settle(page)
    await expect(hero.locator('.ssr-tok-c')).toHaveText(names)
    const geometry = await hero.evaluate(card => {
      const box = card.getBoundingClientRect()
      return [...card.querySelectorAll<HTMLElement>('.ssr-tok-c')].map(name => {
        const bounds = name.getBoundingClientRect()
        return { visible: bounds.width > 0 && bounds.height > 0, clipped: name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + 1, inside: bounds.left >= box.left && bounds.right <= box.right && bounds.top >= box.top && bounds.bottom <= box.bottom }
      })
    })
    expect(geometry).toEqual(names.map(() => ({ visible: true, clipped: false, inside: true })))
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await hero.screenshot({ path: testInfo.outputPath('three-full-emote-names.png') })
    await toOrderList(page)
    // the in-order list shows each moment's top emote, its name whole (it wraps, never cut)
    const normal = page.locator(`${ORDER_ROW}[data-moment-rank="4"]`)
    await expect(normal.locator('.ssr-tok-c')).toHaveText([names[0]!])
    const name = normal.locator('.ssr-tok-c')
    await expect(name).toBeVisible()
    expect(await name.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await normal.screenshot({ path: testInfo.outputPath('order-row-full-emote-name.png') })
  })

  test('the reel and the rows fit the phone width: #2 and #3 side by side, no sideways scroll', async ({ page }) => {
    await open(page)
    const list = page.locator(LIST)
    await list.scrollIntoViewIfNeeded()
    const first = row(page, 1)
    await expect(first.locator('.ssr-off')).toHaveText('0:10:00')
    const [hero, two, three] = await Promise.all([1, 2, 3].map(rank => row(page, rank).boundingBox()))
    if (!hero || !two || !three) throw new Error('no layout box')
    expect(Math.abs(two.y - three.y)).toBeLessThan(1)
    expect(two.y).toBeGreaterThan(hero.y + hero.height - 1)
    expect(Math.abs(two.width - three.width)).toBeLessThan(1)
    expect(await list.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)

    await toOrderList(page)
    const fourth = page.locator(`${ORDER_ROW}[data-moment-rank="4"]`)
    const visibleTokens = await fourth.locator('.ssr-tok').evaluateAll(els => els.filter(el => getComputedStyle(el).display !== 'none').length)
    expect(visibleTokens).toBe(1)
    expect((await box(fourth)).h).toBeGreaterThanOrEqual(44)
    expect(await list.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(pageOverflow).toBeLessThanOrEqual(0)
  })
})

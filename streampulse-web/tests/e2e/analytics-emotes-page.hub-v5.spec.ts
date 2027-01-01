import { expect, test, type Page } from '@playwright/test'
import { installHubUxMock } from './helpers/hubUxMock'
import { switchOn } from './helpers/momentWatchMock'

// The Emotes page, /analytics/emotes, in a build with VITE_PUBLIC_EMOTES_PAGE on: the hub's emote map with
// more room, Trending and Providers beside it, and a locked emote opening in that side column. The shared mock gives every
// 6-minute interval the same three emotes, so nothing rises or cools; this spec serves the same reply with
// the last hour changed: KEKW at three times its pace, OMEGALUL at a sixth of it, DinoDance as before.
// Every name is the mock's.

const pageOn = switchOn('VITE_PUBLIC_EMOTES_PAGE')

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}

const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!

// After a resize the map re-measures a frame later, so each layout check retries until the boxes agree.
const SETTLED = { timeout: 10_000 }

async function openEmotes(page: Page) {
  // on the context, so every page mock wins: an API read nothing here answers gets a 404, never the live API
  await page.context().route(/^https:\/\/api\.streampulse\.stream\//, route => route.fulfill({ status: 404, json: {} }))
  await installHubUxMock(page, { bucketEmoteDetail: true })
  const first = page.waitForResponse(response => /\/v1\/public\/hub\?/.test(response.url()))
  await page.goto('/analytics/emotes')
  const payload = await (await first).json()
  const closed = (payload.activity.points as Array<{ t: number; bucketComplete?: boolean; topEmotes?: unknown[] }>)
    .filter((point) => point.bucketComplete !== false && Array.isArray(point.topEmotes) && point.topEmotes.length > 0)
  const end = closed[closed.length - 1]!.t + 6 * 60_000
  for (const point of closed) {
    if (point.t < end - 60 * 60_000) continue
    point.topEmotes = [
      { name: 'KEKW', provider: '7tv', count: 90 },
      { name: 'OMEGALUL', provider: 'bttv', count: 3 },
      { name: 'DinoDance', provider: 'twitch', count: 12 },
    ]
  }
  await page.route(/\/v1\/public\/hub(\?.*)?$/, route => route.fulfill({ json: payload }))
  await page.reload()
  await expect(page.locator('[data-emotes-page] #emotes .hv5-em-t').first()).toBeVisible()
  return payload
}

test.describe('Emotes page', () => {
  // To run these, build and run with VITE_PUBLIC_EMOTES_PAGE=1 exported.
  test.skip(!pageOn, 'needs a build with VITE_PUBLIC_EMOTES_PAGE on')

  test('the map and Trending sit side by side under the page’s own heading, and the bar marks Emotes', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    const payload = await openEmotes(page)
    await expect(page).toHaveTitle('Most Used Twitch Emotes Right Now, Counted From Chat — StreamPulse')
    await expect(page.getByRole('heading', { level: 1, name: 'Most used Twitch emotes' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.locator('.hv5-emp-scope')).toHaveText('Twitch, 7TV, BTTV and FFZ · coverage varies by channel')
    // the hub's own blocks stay on the Hub
    await expect(page.locator('.hv5-mast, #busiest, #activity, #top-moments, #latest, #games, #channels')).toHaveCount(0)

    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link')).toHaveText(['Hub', 'Emotes', 'Moments', 'Help'])
    await expect(nav.getByRole('link', { name: 'Emotes' })).toHaveAttribute('aria-current', 'page')
    await expect(nav.getByRole('link', { name: 'Hub' })).not.toHaveAttribute('aria-current', /.+/)

    const trending = page.locator('#trending')
    await expect(trending.getByRole('heading', { level: 2, name: 'Trending' })).toBeVisible()
    await expect(trending.locator('.hv5-meta')).toHaveText('Last hour compared with each emote’s 24 h average')
    const rising = trending.getByRole('list', { name: 'Rising' })
    const cooling = trending.getByRole('list', { name: 'Cooling' })
    await expect(rising.getByRole('button')).toHaveCount(1)
    // the provider reads as the map's own list reads it (the mock's reply spells it "7tv")
    await expect(rising.getByRole('button', { name: /^KEKW, 7TV, .+ of counted uses, [\d,]+ more uses this hour than its own 24 h pace predicts, \d+% above its 24 h pace\. Shows it on the map\.$/ })).toBeVisible()
    // the row's figure is its extra uses, the percent under it
    await expect(rising.locator('.hv5-tr-fig .hv5-tr-pc')).toHaveAttribute('data-dir', 'up')
    await expect(rising.locator('.hv5-tr-fig .hv5-tr-pc')).toHaveText(/^\+[\d,]+$/)
    await expect(cooling.getByRole('button')).toHaveCount(1)
    await expect(cooling.getByRole('button', { name: /^OMEGALUL, BTTV, .+ of counted uses, [\d,]+ fewer uses this hour than its own 24 h pace predicts, \d+% below its 24 h pace\. Shows it on the map\.$/ })).toBeVisible()
    await expect(cooling.locator('.hv5-tr-fig .hv5-tr-pc')).toHaveText(/^−[\d,]+$/)
    // DinoDance kept its pace: in neither list
    await expect(trending.getByRole('button', { name: /DinoDance/ })).toHaveCount(0)

    // from 1200 px the map takes two thirds of the row, the side column the rest
    await expect(async () => {
      const [map, side, head] = await Promise.all(['#emotes', '.hv5-emp-side', '.hv5-emp-head'].map((selector) => box(page, selector)))
      expect(side.x).toBeGreaterThanOrEqual(map.x + map.width + 23)
      expect(Math.abs(side.y - map.y)).toBeLessThanOrEqual(1)
      expect(map.width / side.width).toBeGreaterThan(1.9)
      expect(map.width / side.width).toBeLessThan(2.1)
      expect(map.y).toBeGreaterThanOrEqual(head.y + head.height)
    }).toPass(SETTLED)
    await noSideScroll(page)
  })

  test('a tile keeps its emote in the page address and the Moments link until cleared', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 390, height: 844 })
    await openEmotes(page)
    const tile = page.locator('#emotes .hv5-em-t[aria-label*="OMEGALUL"]')
    await tile.press('Enter')
    const panel = page.locator('.hv5-lock')
    await expect(page).toHaveURL(/\/analytics\/emotes\?emote=OMEGALUL$/)
    await expect(panel.getByRole('link', { name: 'Open in Moments →' })).toHaveAttribute('href', '/analytics/moments?emote=OMEGALUL')
    await panel.getByRole('button', { name: 'Clear' }).press('Enter')
    await expect(page).toHaveURL(/\/analytics\/emotes$/)
    await expect(tile).toBeFocused()
  })

  test('a Trending row selects its emote: the lock opens in the side column, and Trending is back when it is cleared', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await openEmotes(page)
    const trending = page.locator('#trending')
    await trending.getByRole('button', { name: /^KEKW/ }).click()

    // the map's own find and select, as from the Hub's search
    const found = page.locator('#emotes .hv5-em-ly:not([data-out]) > .hv5-em-t[data-found]')
    await expect(found).toHaveCount(1)
    await expect(found).toHaveAttribute('aria-pressed', 'true')
    await expect(found).toHaveAttribute('aria-label', /KEKW/)
    await expect(page.locator('#emotes').getByRole('searchbox', { name: 'Find emote on the map' })).toHaveValue('KEKW')

    const lock = page.locator('.hv5-emp-side .hv5-lock')
    await expect(lock.locator('.hv5-el-ti')).toContainText('KEKW')
    await expect(trending).toBeHidden()
    await expect(async () => {
      const [map, locked] = await Promise.all(['#emotes', '.hv5-emp-side .hv5-lock'].map((selector) => box(page, selector)))
      expect(locked.x).toBeGreaterThanOrEqual(map.x + map.width + 23)
    }).toPass(SETTLED)
    // the lock fits its column: nothing scrolls sideways in it or on the page
    expect(await lock.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await noSideScroll(page)

    await lock.getByRole('button', { name: 'Clear' }).click()
    await expect(lock).toBeHidden()
    await expect(trending).toBeVisible()
    await expect(trending.getByRole('button', { name: /^KEKW/ })).toBeVisible()
  })

  test('by keyboard: Enter on a Trending row moves focus into the lock, and Escape brings it back to that row', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await openEmotes(page)
    const row = page.locator('#trending').getByRole('button', { name: /^KEKW/ })
    const ringed = page.locator('#emotes .hv5-em-ly:not([data-out]) > .hv5-em-t[data-ring]')
    await row.focus()
    // a focused row hints its tile, as a pointed-at one does
    await expect(ringed).toHaveCount(1)
    await expect(ringed).toHaveAttribute('aria-label', /KEKW/)
    await page.keyboard.press('Enter')
    const lock = page.locator('.hv5-emp-side .hv5-lock')
    await expect(lock.locator('.hv5-el-ti')).toContainText('KEKW')
    // Trending is hidden while the lock is open, so focus is in the lock, on its Clear, never lost to the page
    await expect(lock.getByRole('button', { name: 'Clear' })).toBeFocused()
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false)
    await page.keyboard.press('Escape')
    await expect(lock).toBeHidden()
    await expect(row).toBeVisible()
    await expect(row).toBeFocused()
  })

  test('pointing at a Trending row rings its tile on the map and dims the rest, until the pointer leaves', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await openEmotes(page)
    const tiles = page.locator('#emotes .hv5-em-ly:not([data-out]) > .hv5-em-t')
    await expect(tiles).toHaveCount(3)
    await expect(tiles.and(page.locator('[data-ring], [data-dim]'))).toHaveCount(0)
    await page.locator('#trending').getByRole('button', { name: /^OMEGALUL/ }).hover()
    await expect(tiles.and(page.locator('[data-ring]'))).toHaveCount(1)
    await expect(tiles.and(page.locator('[data-ring]'))).toHaveAttribute('aria-label', /OMEGALUL/)
    await expect(tiles.and(page.locator('[data-dim]'))).toHaveCount(2)
    await page.locator('.hv5-emp-head h1').hover()
    await expect(tiles.and(page.locator('[data-ring], [data-dim]'))).toHaveCount(0)
    // each row carries its emote's day as a small line before its chip
    await expect(page.locator('#trending .hv5-tr-r .hv5-tr-sp svg path')).toHaveCount(2)
  })

  test('the Providers card under Trending sets the map’s provider switch, and pressing it again shows them all', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await openEmotes(page)
    const card = page.locator('.hv5-emp-side .hv5-epv')
    await expect(card.getByRole('heading', { level: 2, name: 'Providers' })).toBeVisible()
    await expect(async () => {
      const [trend, prov] = await Promise.all(['#trending', '.hv5-emp-side .hv5-epv'].map((selector) => box(page, selector)))
      expect(prov.y).toBeGreaterThanOrEqual(trend.y + trend.height)
      expect(Math.abs(prov.x - trend.x)).toBeLessThanOrEqual(1)
    }).toPass(SETTLED)
    // the mock has no FFZ emote, so that row stays off (its "7tv" spelling counts under Other, a plain row)
    await expect(card.locator('button[data-field="ffz"]')).toHaveAttribute('aria-disabled', 'true')
    const bttv = card.locator('button[data-field="bttv"]')
    await bttv.click()
    const sw = page.locator('#emotes .hv5-emp-prov')
    await expect(sw.locator('button[data-field="bttv"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(bttv).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#emotes .hv5-em-meta')).toHaveText(/^1 BTTV emote reached a top 10 · bigger means more uses · /)
    await bttv.click()
    await expect(sw.getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(bttv).toHaveAttribute('aria-pressed', 'false')
    await noSideScroll(page)
  })

  test('on a phone the side column sits under the map, the lock too, and the page never scrolls sideways', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 390, height: 844 })
    await openEmotes(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Most used Twitch emotes' })).toBeVisible()
    await expect(async () => {
      const [map, side] = await Promise.all(['#emotes', '.hv5-emp-side'].map((selector) => box(page, selector)))
      expect(side.y).toBeGreaterThanOrEqual(map.y + map.height - 1)
      expect(Math.abs(side.x - map.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(side.width - map.width)).toBeLessThanOrEqual(1)
    }).toPass(SETTLED)
    await noSideScroll(page)
    await page.locator('#trending').getByRole('button', { name: /^OMEGALUL/ }).click()
    await expect(page.locator('.hv5-emp-side .hv5-lock .hv5-el-ti')).toContainText('OMEGALUL')
    await expect(page.locator('#trending')).toBeHidden()
    // it scrolls to the opened emote, not the map, and its Clear takes focus on screen; the tile is ringed above
    const clear = page.locator('.hv5-emp-side .hv5-lock').getByRole('button', { name: 'Clear' })
    await expect(clear).toBeFocused()
    await expect(clear).toBeInViewport()
    await expect(page.locator('#emotes .hv5-em-ly:not([data-out]) > .hv5-em-t[aria-pressed="true"]')).toHaveAttribute('aria-label', /OMEGALUL/)
    await noSideScroll(page)
  })

  test('while the day plays, a small hour bar is pinned to the map, so the map can be watched with its hour', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await openEmotes(page)
    const pin = page.locator('#emotes .hv5-em-map .hv5-day-pin')
    await expect(pin).toHaveCount(0)
    await page.locator('#day').getByRole('button', { name: 'Play the day' }).click()
    await expect(pin).toHaveCount(1)
    await expect(pin.locator('.hv5-day-pin-t')).toHaveText(/\d/)
    // up at the map, with the strip off screen (just under the fold, whatever the map's height), the bar is on screen over the map
    await page.locator('#day').evaluate((n) => window.scrollBy(0, n.getBoundingClientRect().top - window.innerHeight + 1))
    await expect(page.locator('#day .hv5-day-play')).not.toBeInViewport()
    await expect(pin).toBeInViewport()
    // it goes with Play: on Stop, or when the day has played out
    const toggle = page.locator('#day .hv5-day-play')
    if ((await toggle.textContent()) === 'Stop') await toggle.click()
    await expect(pin).toHaveCount(0)
    await noSideScroll(page)
  })
})

test.describe('without the Emotes page', () => {
  // CI's build: VITE_PUBLIC_EMOTES_PAGE unset.
  test.skip(pageOn, 'the build has VITE_PUBLIC_EMOTES_PAGE on')

  test('/analytics/emotes opens the Hub, and the bar has no Emotes link', async ({ page }) => {
    await page.context().route(/^https:\/\/api\.streampulse\.stream\//, route => route.fulfill({ status: 404, json: {} }))
    await installHubUxMock(page)
    await page.goto('/analytics/emotes')
    await expect(page).toHaveURL(/\/analytics$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Live chat stats for Twitch and Kick' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(['Hub', 'Moments', 'Help'])
  })
})

import { expect, test, type Page } from '@playwright/test'
import { installHubUxMock } from './helpers/hubUxMock'

// The front page's streamer list (front accuracy board N1, 1 Dec): the names the Hub confirms live get a red dot and, at the
// end of the line, the viewer count, like Twitch's sidebar (not on phone). No cards, no headings, no row moves.
// Made-up Hub rows; every API read is answered here.

const LISTED = ['zackrawrr', 'auronplay', 'caedrel', 'caseoh_', 'cinna', 'hasanabi', 'ibai', 'ishowspeed', 'jasontheween',
  'jynxzi', 'kaicenat', 'lacy', 'marlon', 'ohnepixel', 'pokimane', 'rubius', 'stableronaldo', 'theburntpeanut', 'xqc']
const row = (login: string, category: string, viewers: number) => ({ login, displayName: login, category, viewers, chatPerMin: 90, emotesPerMin: 30, seventvPerMin: 10, coverageState: 'synced', trendPct: 4 })

async function openHome(page: Page, hubFails = false) {
  // on the context, so every page mock wins: an API read nothing here answers gets a 404, never the live API
  await page.context().route(/^https:\/\/api\.streampulse\.stream\//, (route) => route.fulfill({ status: 404, json: {} }))
  if (hubFails) {
    await page.route(/\/v1\/public\/hub(\?.*)?$/, (route) => route.fulfill({ status: 503, json: {} }))
    await page.goto('/')
    return
  }
  await installHubUxMock(page)
  const first = page.waitForResponse((response) => /\/v1\/public\/hub\?/.test(response.url()))
  await page.goto('/')
  const payload = await (await first).json()
  // three more listed names live beside the mock's xQc, and one channel that is not in the list
  payload.liveChannels = [row('kaicenat', 'Just Chatting', 64_000), row('caedrel', 'League of Legends', 21_400), row('lacy', 'Fortnite', 6_200), row('fakechan01', 'Just Chatting', 90_000), ...payload.liveChannels]
  await page.route(/\/v1\/public\/hub(\?.*)?$/, (route) => route.fulfill({ json: payload }))
  await page.reload()
}

const section = (page: Page) => page.locator('#streamer-chat-stats')
const listHrefs = (page: Page) => section(page).locator('.streamer-chat-stats__list a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
const rowBoxes = (page: Page) => section(page).locator('.streamer-chat-stats__list a').evaluateAll((links) => links.map((a) => {
  const r = a.getBoundingClientRect()
  return [Math.round(r.left), Math.round(r.width), Math.round(r.height)]
}))
const showing = async (page: Page) => {
  // the page can swap its sections once while the Hub lands, so scroll until the list holds still
  await expect(async () => { await section(page).scrollIntoViewIfNeeded({ timeout: 2000 }) }).toPass()
}

for (const [width, reduced] of [[1440, false], [1440, true], [390, false], [390, true]] as const) {
  test(`live marks at ${width}px${reduced ? ', reduced motion' : ''}: confirmed-live only, the listed names in place`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHome(page)
    await showing(page)
    await expect(section(page).locator('.streamer-chat-stats__list .streamer-chat-stats__ldot')).toHaveCount(4)
    expect(await listHrefs(page)).toEqual(LISTED.map((login) => `/analytics/${login}`))
    // no Live now cards or headings: one list, one heading
    await expect(section(page).locator('ul')).toHaveCount(1)
    await expect(section(page).getByRole('heading')).toHaveText(['Twitch chat stats by streamer'])
    await expect(section(page)).not.toContainText('fakechan01')
    await expect(section(page)).not.toContainText(/\d+\s*(of|\/)\s*\d+|offline|not live|Just Chatting/i)
    await expect(section(page).getByRole('link', { name: /^KaiCenat\s*, live now, 64K watching$/ })).toBeVisible()
    const counts = section(page).locator('.streamer-chat-stats__cnt')
    await expect(counts).toHaveCount(4)
    if (width >= 720) {
      // the number at the end of the line, before the arrow, on the name's line
      await expect(counts).toHaveText(['21K', '64K', '6.2K', '12K'])
      for (const login of ['caedrel', 'kaicenat', 'lacy', 'xqc']) {
        const link = section(page).locator(`.streamer-chat-stats__list a[href="/analytics/${login}"]`)
        const [name, count, arrow] = await Promise.all(['.streamer-chat-stats__name', '.streamer-chat-stats__cnt', '.streamer-chat-stats__arrow']
          .map(async (sel) => (await link.locator(sel).boundingBox())!))
        expect(count.x).toBeGreaterThan(name.x + name.width)
        expect(arrow.x).toBeGreaterThan(count.x + count.width)
        expect(Math.abs((count.y + count.height / 2) - (name.y + name.height / 2))).toBeLessThan(4)
      }
    } else {
      // phone: the dot only
      for (const c of await counts.all()) await expect(c).toBeHidden()
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    if (!reduced) await page.waitForTimeout(1500)
    // reduced motion: the end state at once, nothing pops or fades (colour transitions aside, which the site cuts to 0.01 ms)
    else expect(await section(page).evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => Number(a.effect?.getTiming().duration ?? 0) > 1).length)).toBe(0)
    await section(page).screenshot({ path: test.info().outputPath(`n1-${width}${reduced ? '-reduced' : ''}.png`) })
  })
}

for (const width of [1440, 1024, 768, 390]) {
  test(`no row grows or moves when the live answer lands (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openHome(page, true)
    await showing(page)
    const before = await rowBoxes(page)
    await openHome(page)
    await showing(page)
    await expect(section(page).locator('.streamer-chat-stats__ldot')).toHaveCount(4)
    expect(await rowBoxes(page)).toEqual(before)
  })
}

test('no live marks when the Hub answer fails, and the listed names look as before', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openHome(page, true)
  await showing(page)
  expect(await listHrefs(page)).toEqual(LISTED.map((login) => `/analytics/${login}`))
  await expect(section(page).locator('.streamer-chat-stats__ldot')).toHaveCount(0)
  await expect(section(page).locator('.streamer-chat-stats__cnt')).toHaveCount(0)
  await expect(section(page)).not.toContainText(/live now|watching/i)
})

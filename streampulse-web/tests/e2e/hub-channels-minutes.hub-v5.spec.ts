import { expect, test, type Page } from '@playwright/test'
import { openV5Hub } from './helpers/openV5Hub'

// Channels (real products board C1, 29 Nov; a list since 1 Jan): the Most watched / Most chat / Picking up switch, and
// the arrow that opens a stream's last 30 minutes under its row. Made-up channels and minutes; every API read is answered here
// (openV5Hub refuses the rest), and the minutes route counts its reads.

/** 40 closed minutes ending a minute ago, one not measured, chat and emotes rising at the end. */
function minutesReply(streamId: string) {
  const now = Date.now()
  const lastStart = Math.floor(now / 60_000) * 60_000 - 60_000
  const started = lastStart - 90 * 60_000
  const minutes = Array.from({ length: 40 }, (_, i) => {
    const offsetSeconds = (lastStart - (39 - i) * 60_000 - started) / 1000
    if (i === 25) return { offsetSeconds, missing: true }
    const rise = i > 30 ? (i - 30) * 45 : 0
    return { offsetSeconds, viewerLatest: 11_400 + i * 6, viewerSamples: 4, chatCount: 170 + rise + (i % 3) * 9, totalEmoteCount: 60 + Math.round(rise * 0.7) + (i % 4) * 5 }
  })
  return { streamId, channel: streamId.slice(2), startedAt: new Date(started).toISOString(), minutes, updatedAt: now }
}

const TRENDS = [12, 46, -3, 210, 8, -40, 100, 0, 22, 5, -10, 30, 2, 0]

async function openHub(page: Page) {
  const payload = await openV5Hub(page)
  // what production rows carry beside openV5Hub's: a stream id, the screener's emote count, and a spread of trendPct
  payload.liveChannels = payload.liveChannels.map((c: Record<string, any>, i: number) => ({
    ...c,
    streamId: `s-${c.login}`,
    trendPct: TRENDS[i] ?? 0,
    screener: c.screener ? { ...c.screener, emotes: { state: 'ready', currentPerMin: Math.round(c.screener.chat.currentPerMin * 0.55), baselinePerMin: 40, multiplier: 1, baselineMeasuredMinutes: 60 } } : c.screener,
  }))
  const reads: string[] = []
  await page.route(/\/v1\/public\/hub(\?.*)?$/, (route) => route.fulfill({ json: payload }))
  await page.route(/\/v1\/portal\/analytics\/streams\/[^/]+\/minutes(\?.*)?$/, (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-2)!)
    reads.push(id)
    return route.fulfill({ json: minutesReply(id) })
  })
  await page.reload()
  const channels = page.locator('#channels')
  await expect(channels.locator('li[data-login]').first()).toBeVisible()
  await channels.scrollIntoViewIfNeeded()
  return { channels, reads }
}

const shot = (name: string) => test.info().outputPath(name)
/** Waits for the open row to finish growing and drawing (board C1: about 1.5 s with motion). */
const settled = (page: Page) => page.waitForFunction(() => document.querySelectorAll('#channels .hv5-cm').length > 0
  && Array.from(document.querySelector('#channels')!.getAnimations({ subtree: true })).every((a) => a.playState !== 'running'))

test('desktop: what each row shows, Picking up, and a row that opens under its channel and stays there through a sort', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { channels, reads } = await openHub(page)
  const first = channels.locator('li[data-login]').first()
  // who is watching and the chat a minute at rest; the change takes the first place once the list is sorted by it
  await expect(first.locator('.hp-ch-q')).toHaveText(/ watching.* chat\/min$/)
  await expect(channels.locator('.hv5-ch5-tr')).toHaveCount(0)

  const pickingUp = channels.getByRole('button', { name: 'Picking up' })
  await pickingUp.click()
  await expect(pickingUp).toHaveAttribute('aria-pressed', 'true')
  await expect(pickingUp).toHaveAccessibleDescription(/compares chat and emotes in the last 5 minutes/)
  await expect(channels.locator('.hv5-ch5-vw')).toHaveCount(0)
  await expect(first).toHaveAttribute('data-login', 'channel3')
  await expect(first.locator('.hv5-ch5-tr.up [aria-hidden="true"]')).toHaveText('▲ 210%')

  // the name is the stream page's link; the arrow after it is the only way to open the row
  const row = channels.locator('li[data-login="channel6"]')
  await expect(row.getByRole('link')).toHaveAttribute('href', /channel6/)
  const arrow = row.getByRole('button', { name: /^Last 30 minutes of / })
  const size = (await arrow.boundingBox())!
  expect(Math.round(size.width)).toBeGreaterThanOrEqual(32)
  expect(Math.round(size.height)).toBeGreaterThanOrEqual(32)
  await arrow.click()
  await expect(arrow).toHaveAttribute('aria-expanded', 'true')
  const open = page.locator('#hv5-ch5-open-channel6')
  await expect(open).toContainText('Last 30 minutes')
  await expect(open.getByRole('slider')).toBeVisible()
  expect(reads).toEqual(['s-channel6'])
  await settled(page)

  // hovering reads a minute; the arrow keys move the same cursor
  const slider = open.getByRole('slider')
  await slider.scrollIntoViewIfNeeded()
  const plot = (await open.locator('.hv5-cm-pl').first().boundingBox())!
  await page.mouse.move(plot.x + plot.width * 0.4, plot.y + plot.height / 2)
  await expect(open.locator('.hv5-cm-read')).toHaveText(/^\d+ min ago · [\d,]+ viewers · /)
  await slider.focus()
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuenow', '28')
  await expect(slider).toHaveAttribute('aria-valuetext', /^1 min ago · /)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(1600)
  await channels.screenshot({ path: shot('c1-1440.png') })

  // a sort keeps the open row under its channel, and reads nothing again
  for (const name of ['Most watched', 'Most chat', 'Picking up']) {
    await channels.getByRole('button', { name }).click()
    await expect(page.locator('#channels ol > li.hv5-ch5-otr #hv5-ch5-open-channel6')).toHaveCount(1)
  }
  expect(reads).toEqual(['s-channel6'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
})

test('desktop, reduced motion: the same end state, nothing slides', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  const { channels } = await openHub(page)
  await channels.getByRole('button', { name: 'Picking up' }).click()
  await channels.locator('li[data-login="channel6"]').getByRole('button', { name: /^Last 30 minutes of / }).click()
  await expect(page.locator('#hv5-ch5-open-channel6').getByRole('slider')).toBeVisible()
  // nothing moves: the site's reduced-motion rule leaves only 0.01 ms colour transitions (global.css), and no row
  // slides, grows or draws
  const moving = await channels.evaluate((el) => el.getAnimations({ subtree: true })
    .filter((a) => Number(a.effect?.getTiming().duration ?? 0) > 1)
    .map((a) => `${a.constructor.name} on ${((a.effect as KeyframeEffect | null)?.target as Element | null)?.getAttribute('class') ?? ''}`))
  expect(moving).toEqual([])
  await channels.screenshot({ path: shot('c1-1440-reduced.png') })
})

test('rows stay one size at every width, and an open row takes no room from the names', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1200 })
  const { channels } = await openHub(page)
  const row = channels.locator('li[data-login="channel6"]')
  const arrow = row.getByRole('button', { name: /^Last 30 minutes of / })
  const nameRoom = async () => Math.round((await row.locator('.hv5-ch5-tx').boundingBox())!.width)
  for (const width of [2560, 1440, 1100, 720, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(row.locator('.hv5-ch5-gn')).toBeVisible()
    const heights = await channels.locator('li[data-login]').evaluateAll((rows) => [...new Set(rows.map((el) => Math.round(el.getBoundingClientRect().height)))])
    expect(heights, `${width} px`).toHaveLength(1)
    const closed = await nameRoom()
    expect(closed, `${width} px`).toBeGreaterThan(100)
    await arrow.click()
    const open = page.locator('#hv5-ch5-open-channel6')
    await expect(open.getByRole('slider')).toBeVisible()
    expect(await nameRoom(), `${width} px, open`).toBe(closed)
    // it opens under its own channel, across the whole list
    const [list, line, minutes] = [(await channels.locator('ol.hp-ch').boundingBox())!, (await row.boundingBox())!, (await open.boundingBox())!]
    expect(minutes.y).toBeGreaterThanOrEqual(line.y + line.height - 1)
    expect(minutes.width).toBeGreaterThan(list.width * 0.9)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await arrow.click()
    await expect(open).toHaveCount(0)
  }
})

for (const reduced of [false, true]) {
  test.describe(`phone${reduced ? ', reduced motion' : ''}`, () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
    test('a tap reads a minute, and nothing scrolls sideways', async ({ page }) => {
      if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' })
      const { channels } = await openHub(page)
      await channels.getByRole('button', { name: 'Picking up' }).tap()
      const first = channels.locator('li[data-login]').first()
      await expect(first.locator('.hv5-ch5-tr')).toBeVisible()
      const nameRoom = async () => (await first.locator('.hv5-ch5-tx').boundingBox())!.width
      expect(await nameRoom()).toBeGreaterThan(100)
      await first.getByRole('button', { name: /^Last 30 minutes of / }).tap()
      const open = page.locator('#hv5-ch5-open-channel3')
      await expect(open.getByRole('slider')).toBeVisible()
      await settled(page)
      await open.getByRole('slider').scrollIntoViewIfNeeded()
      const plot = (await open.locator('.hv5-cm-pl').first().boundingBox())!
      await page.touchscreen.tap(plot.x + plot.width * 0.25, plot.y + plot.height / 2)
      await expect(open.getByRole('slider')).toHaveAttribute('aria-valuenow', '7')
      await expect(open.locator('.hv5-cm-read')).toHaveText(/^22 min ago · /)
      // the names keep their room
      expect(await nameRoom()).toBeGreaterThan(100)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      if (!reduced) await page.waitForTimeout(1600)
      await channels.screenshot({ path: shot(`c1-390${reduced ? '-reduced' : ''}.png`) })
    })
  })
}

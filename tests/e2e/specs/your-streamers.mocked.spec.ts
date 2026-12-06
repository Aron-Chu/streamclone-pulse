import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/**
 * ★S2 with ★L1: Your streamers on the top of the live panel, at 340 px. The
 * card adds the channel being watched and removes a row; the worker asks for
 * each live one's public chart alone, with no credential, and never for the
 * list or for anyone who is not live.
 */

/** Where to keep shots of the top and its card; unset, none are kept. */
const SHOTS = process.env.PULSE_STREAMERS_SHOTS

const HUB = {
  generatedAt: new Date().toISOString(),
  poolSize: 2,
  liveChannels: [
    { login: 'fixturechan', displayName: 'FixtureChan', category: 'Just Chatting', viewers: 41_200, chatPerMin: 300, coverageState: 'synced' },
    { login: 'tarik', displayName: 'tarik', category: 'VALORANT', viewers: 18_000, coverageState: 'stats_only' },
  ],
}

test('Your streamers: who is live, add the channel being watched, remove one', async ({ extension, prepare, api }) => {
  test.setTimeout(120_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live' })
  await extension.context.route('https://api.streampulse.stream/v1/public/hub', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(HUB) }))
  const worker = extension.serviceWorker
  await worker.evaluate(() => Promise.all([
    chrome.storage.sync.set({ yourStreamers: ['tarik', 'awaychan'] }),
    chrome.storage.local.set({ panelTop: { pick: ['streamers'], still: false } }),
  ]))
  const list = () => worker.evaluate(async () => (await chrome.storage.sync.get('yourStreamers')).yourStreamers as string[])

  const page = extension.page
  await page.setViewportSize({ width: 1440, height: 1200 })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator(`#${PULSE_ROOT_ID}`)
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
    col.style.width = '340px'; col.style.minWidth = '340px'; col.style.flex = 'none'
  })

  const face = root.locator('.pulse-st-face')
  await expect(face).toHaveAttribute('role', 'button', { timeout: 15_000 })
  await expect(face.locator('.pulse-top-big')).toHaveText('1')
  await expect(face).toContainText('live')
  if (SHOTS) await root.locator('.pulse-top').screenshot({ path: `${SHOTS}/streamers-face.png` })

  await face.click()
  const card = root.getByRole('group', { name: 'Your streamers' })
  await expect(card).toBeVisible()
  await expect(card.locator('.pulse-st-h')).toHaveText('Your streamers· 1 of 2 live')
  await expect(card.locator('.pulse-st-foot')).toHaveText('1 not live right now · ＋ Add FixtureChan')
  if (SHOTS) await root.locator('.pulse-top').screenshot({ path: `${SHOTS}/streamers-card-before.png` })

  await card.getByRole('button', { name: '＋ Add FixtureChan' }).click()
  await expect.poll(list).toEqual(['tarik', 'awaychan', 'fixturechan'])
  await expect(card.locator('.pulse-st-row')).toHaveCount(2)
  await expect(card.locator('.pulse-st-row .pulse-st-nm')).toHaveText(['FixtureChan', 'tarik'])
  await expect(card.locator('.pulse-st-h')).toHaveText('Your streamers· 2 of 3 live')
  await expect(card.locator('.pulse-st-foot')).toHaveText('1 not live right now · Remove FixtureChan')

  // Remove shows on hover, in place of the viewers.
  const tarik = card.locator('.pulse-st-row').nth(1)
  const remove = tarik.getByRole('button', { name: 'Remove tarik from Your streamers' })
  // The card grew a row under the mouse that clicked Add: move it off first.
  await page.mouse.move(0, 0)
  await expect(remove).toHaveCSS('opacity', '0')
  await tarik.hover()
  await expect(remove).toHaveCSS('opacity', '1')
  if (SHOTS) await root.locator('.pulse-top').screenshot({ path: `${SHOTS}/streamers-card-hover.png` })
  await remove.click()
  await expect.poll(list).toEqual(['awaychan', 'fixturechan'])
  await expect(card.locator('.pulse-st-row')).toHaveCount(1)

  await page.keyboard.press('Escape')
  await expect(card).toHaveCount(0)

  // Each live one's public chart alone, with no credential; never the list, never anyone not live.
  // (fixturechan's chart is also the panel's own read, so only tarik's is Your streamers' alone.)
  const feeds = api.requests().filter(r => new URL(r.url()).pathname === '/v1/extension/pulse/channels/tarik')
  expect(feeds.length).toBeGreaterThan(0)
  for (const request of feeds) {
    const headers = await request.allHeaders()
    expect(headers.authorization).toBeUndefined()
    expect(headers.cookie).toBeUndefined()
  }
  expect(api.requests().filter(r => r.url().includes('awaychan'))).toEqual([])
  // When each feed was read is kept for the worker's next start (the 2-minute limit), in this session only.
  await expect.poll(() => worker.evaluate(async () => Object.keys((await chrome.storage.session.get('yourStreamersFeeds:v1'))['yourStreamersFeeds:v1'] ?? {}))).toEqual(['fixturechan'])
})

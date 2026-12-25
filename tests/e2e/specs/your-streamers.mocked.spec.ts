import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/**
 * ★T1: Across Twitch on the top of the live panel, at 340 px, on its Following
 * tab (Your streamers before ★T1; a saved 'streamers' pick folds into it). The
 * "N live" button opens the card, which adds the channel being watched and
 * removes a row; the worker asks for each live one's public chart alone, with
 * no credential, and never for the list or for anyone who is not live.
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

test('Across Twitch, Following: who is live, add the channel being watched, remove one', async ({ extension, prepare, api }) => {
  test.setTimeout(120_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live' })
  await extension.context.route('https://api.streampulse.stream/v1/public/hub', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(HUB) }))
  const worker = extension.serviceWorker
  await worker.evaluate(() => Promise.all([
    chrome.storage.sync.set({ yourStreamers: ['tarik', 'awaychan'] }),
    // The pre-★T1 pick: it folds into Across Twitch on its Following tab.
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

  const face = root.locator('.pulse-ac')
  await expect(face.getByRole('tablist', { name: 'Across Twitch' })).toBeVisible({ timeout: 15_000 })
  await expect(face.getByRole('tab', { name: 'Following' })).toHaveAttribute('aria-selected', 'true')
  await expect(face.locator('.pulse-ac-row .pulse-ac-nm')).toHaveText(['tarik'], { timeout: 15_000 })
  await expect(face.locator('.pulse-ac-row .pulse-ac-v')).toHaveText('18Kviewers')
  const opener = face.getByRole('button', { name: 'Your streamers: 1 live. Open the list' })
  await expect(opener).toHaveText('1 live')
  if (SHOTS) await root.locator('.pulse-top').screenshot({ path: `${SHOTS}/streamers-face.png` })

  await opener.click()
  await expect(opener).toHaveAttribute('aria-expanded', 'true')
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
  await expect(face.locator('.pulse-ac-row .pulse-ac-nm')).toHaveText(['FixtureChan'])

  await page.keyboard.press('Escape')
  await expect(card).toHaveCount(0)
  // Focus goes back to the button that opened the card.
  await expect(face.getByRole('button', { name: 'Your streamers: 1 live. Open the list' })).toBeFocused()

  // Arrow keys move between the tabs, and the tab picked is kept.
  await face.getByRole('tab', { name: 'Following' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(face.getByRole('tab', { name: 'This game' })).toHaveAttribute('aria-selected', 'true')
  await expect(face.getByRole('tab', { name: 'This game' })).toBeFocused()
  await expect.poll(() => worker.evaluate(async () => ((await chrome.storage.local.get('panelTop')).panelTop as { across?: string }).across)).toBe('game')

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
  await expect.poll(() => worker.evaluate(async () => Object.keys((await chrome.storage.session.get('yourStreamersFeeds:v2'))['yourStreamersFeeds:v2'] ?? {}))).toEqual(['fixturechan'])
})

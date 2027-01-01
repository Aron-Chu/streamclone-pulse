import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '../helpers/testFixtures.ts'
import { stubTwitchMedia } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'

// Jump inside the VOD of a stream that is still live: the server can answer with the live
// chart before it has linked the VOD (vodId null). Jump then opened a new tab each time;
// it moves this player once the page's VOD is known to be that stream's, and only says so if not.
const VOD_ID = '2806037629'
const STREAM_ID = '317967537252'
const readFixture = (name: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.resolve('tests/e2e/fixtures/api', name), 'utf8')) as Record<string, unknown>

// Proof: the note the Jump that opened this tab left, the channel's stream list, or none.
for (const proof of ['note', 'list', 'none'] as const) {
  const known = proof !== 'none'
  test(`Jump inside a VOD the server hasn't linked yet ${known ? `moves its player (${proof})` : 'says so'}, and never opens a tab`, async ({ extension, prepare }, info) => {
    test.setTimeout(40000)
    await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
    const startedAt = new Date(Date.now() - 2 * 3600_000).toISOString()
    const live = { ...readFixture('pulse-live-ready.json'), streamId: STREAM_ID, startedAt }
    await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/**', async route => {
      const url = new URL(route.request().url())
      if (url.pathname === `/v1/extension/pulse/vods/${VOD_ID}`) {
        return route.fulfill({ json: url.searchParams.get('allowLiveBridge') === 'true'
          ? { ...live, mode: 'live_dvr', vodId: null, provisional: true, resolutionState: 'live_stream_validated', retryable: true, channelLogin: 'fixturechan' }
          : { ...readFixture('vod-ready.json'), vodId: VOD_ID, streamId: STREAM_ID, startedAt, durationSeconds: 7200, coverageStatus: 'partial', resolutionState: 'helix_exact' } })
      }
      if (url.pathname === '/v1/extension/pulse/channels/fixturechan') return route.fulfill({ json: live })
      return route.fallback()
    })
    if (proof === 'list') {
      await extension.context.route('https://api.streampulse.stream/v1/analytics/channels/fixturechan/streams**', route => route.fulfill({ json: { items: [{ streamId: STREAM_ID, vodId: VOD_ID, startedAt }] } }))
    }
    await extension.serviceWorker.evaluate(async ({ vodId, streamId, noted }) => {
      await chrome.storage.local.set({ 'sp.momentArrival.v1': { vodId, offsetSeconds: 1230, clock: 'stream', source: 'panel', login: 'fixturechan', title: 'Chat spike', savedAtMs: Date.now() } })
      // What the Jump that opened this tab leaves behind.
      if (noted) {
        const record = { 'sp.vodAnalyticsBridge.v1': { vodId, login: 'fixturechan', streamId, savedAtMs: Date.now() } }
        await chrome.storage.local.set(record)
        await chrome.storage.session.set(record)
      }
    }, { vodId: VOD_ID, streamId: STREAM_ID, noted: proof === 'note' })
    const vod = extension.page
    await vod.setViewportSize({ width: 1440, height: 900 })
    await vod.goto(`https://www.twitch.tv/videos/${VOD_ID}?t=20m30s`, { waitUntil: 'domcontentloaded' })
    await stubTwitchMedia(vod, 'vod')
    await waitForPulseRoot(vod)
    const opened: string[] = []
    extension.context.on('page', page => opened.push(page.url()))
    const root = vod.locator('#streamclone-pulse-root')
    const card = root.getByLabel(/^Selected (moment|minute) at/).first()
    await expect(card).toBeVisible({ timeout: 15000 })
    const jump = card.getByRole('button', { name: /^Jump/ })
    const selected = await card.getAttribute('aria-label')
    expect(selected).toContain('0:20:00')
    for (const press of [1, 2, 3]) {
      await vod.evaluate(() => { document.querySelector('video')!.currentTime = 120 })
      await jump.click()
      if (known) await expect.poll(() => vod.evaluate(() => Math.round(document.querySelector('video')!.currentTime)), { message: `press ${press}` }).toBe(1195)
      else await expect(root.getByText('This VOD isn’t matched to the stream yet').first()).toBeVisible()
      await vod.waitForTimeout(1200)
      await expect(card).toHaveAttribute('aria-label', selected!)
      const clip = card.locator('[data-moment-inspector-action="clip"]')
      if (known) await expect(clip).toHaveAccessibleName(/Clip on Twitch.*0:20:00/)
      else await expect(clip).toHaveCount(0)
    }
    if (!known) expect(await vod.evaluate(() => document.querySelector('video')!.currentTime)).toBeLessThan(200)
    expect(opened).toEqual([])
    await vod.screenshot({ path: info.outputPath(`jump-${proof}.png`) })
  })
}

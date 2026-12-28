import { test, expect } from '../helpers/testFixtures.ts'
import { historyRows } from '../helpers/myMomentsPage.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

type Row = Record<string, string | number>

test('packaged history sync joins the account, sends real jumps, pulls other browsers and respects clear and off', async ({ extension, prepare }, testInfo) => {
  test.setTimeout(60_000)
  await prepare()
  const bearer = 'a'.repeat(64)
  const credentials = () => ({ state: 'approved', accountId: '22222222-2222-4222-8222-222222222222', deviceId: '11111111-1111-4111-8111-111111111111',
    token: bearer, refreshToken: 'b'.repeat(64), expiresAt: new Date(Date.now() + 3600000).toISOString(), refreshExpiresAt: new Date(Date.now() + 86400000).toISOString() })
  await extension.context.route('https://api.streampulse.stream/v1/account/device-links', route => route.fulfill({ status: 201, json: { pollingSecret: 'd'.repeat(64), code: 'ABCDE-12345', expiresAt: new Date(Date.now() + 600000).toISOString() } }))
  await extension.context.route('https://api.streampulse.stream/v1/account/device-links/poll', route => route.fulfill({ status: 200, json: credentials() }))
  await extension.context.route('https://api.streampulse.stream/v1/pulse/bookmarks**', route => route.fulfill({ status: 200, json: { items: [] } }))

  // The account's side, as /v1/account/history/* behaves: newest jump wins, off deletes.
  const server = { settings: { syncEnabled: false, retentionDays: 30 }, rows: new Map<string, Row>(), cleared: false, busy: false, calls: [] as Array<{ path: string; body: Record<string, unknown> }> }
  await extension.context.route('https://api.streampulse.stream/v1/account/history/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/v1/account/history/', '')
    const body = route.request().postDataJSON() as Record<string, unknown>
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers().authorization).toBe(`Bearer ${bearer}`)
    server.calls.push({ path, body })
    if (path === 'settings') {
      expect(Object.keys(body).every(k => k === 'syncEnabled' || k === 'retentionDays')).toBe(true)
      if (server.busy) { await route.fulfill({ status: 429, headers: { 'Retry-After': '600' }, json: { error: 'try_later' } }); return }
      Object.assign(server.settings, body)
      if (body.syncEnabled === false) server.rows.clear()
      await route.fulfill({ status: 200, json: server.settings }); return
    }
    if (path === 'clear') { server.rows.clear(); server.cleared = true; await route.fulfill({ status: 204 }); return }
    if (!server.settings.syncEnabled) { await route.fulfill({ status: 409, json: { error: 'history_sync_off', settings: server.settings } }); return }
    for (const e of body.entries as Row[]) {
      expect(Object.keys(e).every(k => ['login', 'streamId', 'vodId', 'offsetSeconds', 'title', 'jumpedAt'].includes(k))).toBe(true)
      expect(Number.isInteger(e.offsetSeconds)).toBe(true)
      const key = `${e.login}:${e.streamId || e.vodId}:${e.offsetSeconds}`
      server.rows.set(key, { ...e, key, expiresAt: new Date(Date.parse(String(e.jumpedAt)) + server.settings.retentionDays * 86400000).toISOString() })
    }
    await route.fulfill({ status: 200, json: { settings: server.settings, entries: [...server.rows.values()], cursor: `h1.${Date.now() * 1000}`, reset: true,
      ...(server.cleared ? { clearedAt: new Date(Date.now() - 1000).toISOString() } : {}) } })
  })

  const page = extension.page
  // Finite animations only: a looping one (the Supporter card's paint in the
  // release build's settings sidebar) never finishes, as in popup.mocked.spec.ts.
  const settled = () => page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity))
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  const start = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_ACCOUNT', action: 'start' }))
  expect(start.account.state).toBe('pending')
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_ACCOUNT', action: 'poll' }))).account.state,
    { timeout: 15000, intervals: [1000] }).toBe('linked')

  // History sync sits with My Moments' other storage controls in Privacy & data.
  await page.getByRole('tab', { name: 'Privacy & data', exact: true }).click()
  await expect(page.getByText('Sync with your account', { exact: true })).toBeVisible()
  const sync = page.getByRole('checkbox', { name: /Sync watched history to your account/ })
  await expect(sync).not.toBeChecked()
  await expect(page.getByText('Off. Only this browser keeps its history, and removing the extension removes it. Turn sync on to keep it through a reinstall.', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await settled()
  await page.screenshot({ path: testInfo.outputPath('history-sync-off-1440.png'), fullPage: true })

  await sync.click()
  await expect(page.getByText(/History sync is on\./)).toBeVisible()
  await expect(sync).toBeChecked()
  // History's on/off switch lives on My Moments' History tab only (★H1); Privacy & data has no copy of it.
  await expect(page.getByRole('checkbox', { name: /Remember watched moments/ })).toHaveCount(0)
  await expect(page.getByText('Synced just now.', { exact: false })).toBeVisible()
  expect(server.settings).toEqual({ syncEnabled: true, retentionDays: 30 })

  // A real confirmed jump on Twitch is queued, then sent on the next sync.
  const twitch = await extension.context.newPage()
  await openTwitchChannel(twitch)
  const record = () => extension.serviceWorker.evaluate(async () => {
    const tab = (await chrome.tabs.query({ url: 'https://www.twitch.tv/*' }))[0]
    const [response] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, world: 'ISOLATED', func: async () => {
      const status = await chrome.runtime.sendMessage({ type: 'MOMENT_CAPTURE', action: 'status' })
      return chrome.runtime.sendMessage({ type: 'MOMENT_CAPTURE', action: 'record', epoch: status.epoch, watchedSeconds: 10,
        reference: { id: 'moment', channel: 'fixturechan', title: 'Clutch round', streamId: '123456789', vodId: '2806037629', offsetSeconds: 100.4, availability: 'unresolved' } })
    } })
    return response.result
  })
  expect(await record()).toEqual({ ok: true })
  await page.bringToFront()
  await page.reload()
  await expect.poll(() => server.rows.has('fixturechan:123456789:100')).toBe(true)
  expect(server.rows.get('fixturechan:123456789:100')).toMatchObject({ login: 'fixturechan', title: 'Clutch round', offsetSeconds: 100 })

  // Another browser on the account watched something; this one shows it.
  server.rows.set('fixturechan:123456789:250', { key: 'fixturechan:123456789:250', login: 'fixturechan', streamId: '123456789', vodId: '2806037629', offsetSeconds: 250,
    title: 'Seen on my laptop', jumpedAt: new Date(Date.now() - 60000).toISOString(), expiresAt: new Date(Date.now() + 29 * 86400000).toISOString() })
  await page.reload()
  await page.getByRole('tab', { name: 'My Moments', exact: true }).click()
  // ★M1: History rows show no title; each one's ··· names it.
  await expect(historyRows(page).getByRole('button', { name: 'More for Seen on my laptop', exact: true })).toBeVisible()
  await expect(historyRows(page).getByRole('button', { name: 'More for Clutch round', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Privacy & data', exact: true }).click()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await settled()
    await page.screenshot({ path: testInfo.outputPath(`history-sync-on-${width}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 900 })

  // Clearing goes to the account first and says so.
  await page.getByRole('button', { name: /Clear history/ }).click()
  await expect(page.getByText(/in your account and in your other signed-in browsers/)).toBeVisible()
  await page.getByRole('button', { name: 'Confirm change' }).click()
  await expect(page.getByText('History cleared. Bookmarks were kept.', { exact: true })).toBeVisible()
  expect(server.calls.some(c => c.path === 'clear')).toBe(true)
  expect(server.rows.size).toBe(0)

  // The account cannot take the off yet: it is off here at once, and the page
  // does not claim the account's copy is gone.
  server.busy = true
  await sync.click()
  await page.getByRole('button', { name: 'Confirm change' }).click()
  await expect(page.getByText('History sync is off on this device, which kept its history. Your account’s copy is not deleted yet.', { exact: true })).toBeVisible()
  await expect(sync).not.toBeChecked()
  const waiting = page.getByText(/StreamPulse has not confirmed deleting your account’s copy yet/)
  await expect(waiting).toBeVisible()
  expect(server.settings.syncEnabled).toBe(true)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await waiting.scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await settled()
    await page.screenshot({ path: testInfo.outputPath(`history-sync-off-waiting-${width}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  server.busy = false
  await sync.click()
  await expect(sync).toBeChecked()

  // Off deletes the account's copy only.
  await sync.click()
  await expect(page.getByRole('heading', { name: 'Stop syncing history?' })).toBeVisible()
  await page.getByRole('button', { name: 'Confirm change' }).click()
  await expect(page.getByText(/History sync is off\./)).toBeVisible()
  await expect(sync).not.toBeChecked()
  expect(server.settings.syncEnabled).toBe(false)
  // Opt back in, then switch it off elsewhere. No My Moments refresh before
  // capturing: the scheduled push itself must discover the change, without
  // first giving a watch to the stub (even if it would reject that watch).
  await sync.click()
  await expect(sync).toBeChecked()
  await expect(page.getByText(/History sync is on\./)).toBeVisible()
  await page.close()
  server.settings.syncEnabled = false
  server.rows.clear()
  const since = server.calls.length
  expect(await record()).toEqual({ ok: true })
  // The worker batches a viewing session for 20 seconds before pushing.
  await expect.poll(() => server.calls.slice(since).some(c => c.path === 'settings'), { timeout: 30_000 }).toBe(true)
  const library = await extension.context.newPage()
  await library.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  const view = await library.evaluate(() => chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'load' }))
  expect(view.snapshot.historySync.state).toBe('off')
  expect(view.snapshot.moments.some((m: { title: string }) => m.title === 'Clutch round')).toBe(true)
  expect(server.calls.slice(since).filter(c => c.path === 'settings').every(c => !Object.keys(c.body).length)).toBe(true)
  expect(server.calls.slice(since).filter(c => (c.body.entries as Row[] | undefined)?.length)).toEqual([])
  const publicStorage = await extension.serviceWorker.evaluate(() => chrome.storage.local.get(null))
  expect(JSON.stringify(publicStorage)).not.toContain(bearer)
})

import fs from 'node:fs'
import path from 'node:path'
import { test, OUT } from './fixture.ts'
import { act, installRecorder, readRec, RESULTS, saveResults, strip } from './rec.ts'

const hub = JSON.parse(fs.readFileSync(path.resolve('tests/e2e/fixtures/api/hub-popup.json'), 'utf8'))

test('extension pages: popup, full settings, My Moments', async ({ extension, prepare }) => {
  const { context, extensionId } = extension
  await installRecorder(context)
  await prepare({ scenario: 'live-ready', twitchKind: 'live' })
  await context.route(/\/v1\/public\/hub(\?.*)?$/, route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(hub) }))

  // Popup
  const popup = await context.newPage()
  await popup.setViewportSize({ width: 320, height: 600 })
  await popup.goto(`chrome-extension://${extensionId}/popup/index.html`)
  await popup.waitForTimeout(1500)
  RESULTS.push(await readRec(popup, 'popup: mount (hub fixture)'))
  await act(popup, 'popup: hover a row', async () => { await popup.locator('[data-popup-action="open-stream"]').first().hover() }, { settleMs: 400 })
  await popup.close()

  // Full settings
  const page = await context.newPage()
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(`chrome-extension://${extensionId}/options/index.html#pulse`)
  await page.waitForTimeout(1500)
  RESULTS.push(await readRec(page, 'full settings: mount #pulse'))
  const nav = page.locator('nav a, nav button, [role=navigation] a').filter({ hasText: /./ })
  const navNames = await nav.allTextContents()
  RESULTS.push({ label: 'full settings: nav items', animations: [], added: [], removed: [], note: JSON.stringify(navNames.map(n => n.trim()).filter(Boolean)) })
  for (const name of navNames.map(n => n.trim()).filter(Boolean).slice(0, 8)) {
    await act(page, `full settings: section "${name}"`, async () => { await page.locator('nav a, nav button, [role=navigation] a').filter({ hasText: name }).first().click() }, { layout: ['#settings-content', 'main'], settleMs: 500 })
  }
  await act(page, 'full settings: toggle first checkbox (Saved status)', async () => { await page.locator('input[type=checkbox]').first().click({ force: true }) }, { settleMs: 2200 })
  await act(page, 'full settings: toggle it back', async () => { await page.locator('input[type=checkbox]').first().click({ force: true }) }, { settleMs: 2200 })
  const selects = page.locator('select')
  if (await selects.count()) await act(page, 'full settings: change a select', async () => { await selects.first().selectOption({ index: 1 }) }, { settleMs: 2200 })
  const radios = page.locator('input[type=radio]')
  if (await radios.count() > 1) await act(page, 'full settings: choose a radio/choice card', async () => { await radios.nth(1).click({ force: true }) }, { settleMs: 2200 })
  saveResults('pages-settings')

  // My Moments: seed three bookmarks, then add and remove
  await page.goto(`chrome-extension://${extensionId}/options/index.html#moments`)
  for (const [i, label] of ['Moment one', 'Moment two', 'Moment three'].entries()) {
    await page.evaluate(({ i, label }) => chrome.runtime.sendMessage({ type: 'SAVE_BOOKMARK', bookmark: { login: 'fixturechan', streamId: 'stream-fixture-prev', vodId: '2806037629', offsetSeconds: 600 + i * 300, label, source: 'extension' } }), { i, label })
  }
  await page.reload()
  await page.waitForTimeout(1500)
  RESULTS.push(await readRec(page, 'My Moments: mount with 3 items'))
  await page.screenshot({ path: path.join(OUT, 'my-moments-page.png') })
  const tabs = page.getByRole('tab')
  const tabNames = (await tabs.allTextContents()).map(t => t.trim())
  RESULTS.push({ label: 'My Moments: tabs', animations: [], added: [], removed: [], note: JSON.stringify(tabNames) })
  for (const t of tabNames) await act(page, `My Moments: tab "${t}"`, async () => { await page.getByRole('tab', { name: t }).click() }, { layout: ['main', '#settings-content'], settleMs: 500 })
  await page.getByRole('tab', { name: tabNames[0] }).click()
  await page.waitForTimeout(400)
  await act(page, 'My Moments: open ⋯ menu on a row', async () => { await page.locator('summary[aria-label^="More actions"]').first().click() }, { settleMs: 500 })
  await act(page, 'My Moments: close ⋯ menu', async () => { await page.locator('summary[aria-label^="More actions"]').first().click() }, { settleMs: 500 })
  await act(page, 'My Moments: open Preview dialog', async () => {
    await page.locator('summary[aria-label^="More actions"]').first().click()
    await page.getByRole('button', { name: /^Preview:/ }).first().click()
  }, { settleMs: 700 })
  await act(page, 'My Moments: close Preview dialog', async () => { await page.getByRole('button', { name: /Close Moment preview/ }).click() }, { settleMs: 500 })
  const rowsBefore = await page.getByRole('listitem').count()
  const remove = page.getByRole('button', { name: /remove|delete/i }).first()
  if (await remove.count()) {
    await act(page, 'My Moments: remove an item', async () => { await remove.click(); const c = page.getByRole('button', { name: /^(remove|delete|confirm)/i }); if (await c.count() > 0) await c.last().click().catch(() => undefined) }, { layout: ['main'], settleMs: 800 })
  } else {
    await act(page, 'My Moments: open ⋯ then find remove', async () => { await page.locator('summary[aria-label^="More actions"]').first().click() }, { settleMs: 300 })
    const r2 = page.getByRole('button', { name: /remove|delete/i }).first()
    await act(page, 'My Moments: remove an item (via ⋯)', async () => { await r2.click(); const c = page.getByRole('button', { name: /^(remove|delete|confirm)/i }); if (await c.count() > 1) await c.last().click().catch(() => undefined) }, { layout: ['main'], settleMs: 800 })
  }
  RESULTS.push({ label: 'My Moments: list items before/after remove', animations: [], added: [], removed: [], note: `before ${rowsBefore}, after ${await page.getByRole('listitem').count()}` })
  await act(page, 'My Moments: add (save a new bookmark while page is open, then reload not allowed: see storage event)', async () => {
    await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SAVE_BOOKMARK', bookmark: { login: 'fixturechan', streamId: 'stream-fixture-prev', vodId: '2806037629', offsetSeconds: 2400, label: 'Moment four', source: 'extension' } }))
  }, { settleMs: 1500 })
  saveResults('pages-moments')
  void strip
})

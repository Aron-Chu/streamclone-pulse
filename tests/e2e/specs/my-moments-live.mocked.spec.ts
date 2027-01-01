import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { expectNote, historyRows } from '../helpers/myMomentsPage.ts'

// Signed out, everything here stays on this device: no account routes.

test('History shows a newly watched moment without a reload', async ({ extension, prepare }) => {
  test.setTimeout(30_000)
  await prepare()
  const page = extension.page
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  await page.getByRole('switch', { name: 'History', exact: true }).click()
  await expect(page.getByText('Local history enabled.', { exact: false })).toBeVisible()
  // History rows show no title (★N1): each one's ··· names it.
  const clutch = historyRows(page).getByRole('button', { name: 'More for Clutch round', exact: true })
  await expect(clutch).toHaveCount(0)
  // A reload would drop this mark.
  await page.evaluate(() => { (window as unknown as { pulseNoReload?: boolean }).pulseNoReload = true })

  // Ten seconds of a Pulse jump watched in a Twitch tab, as the panel reports it.
  const twitch = await extension.context.newPage()
  await openTwitchChannel(twitch)
  const recorded = await extension.serviceWorker.evaluate(async () => {
    const tab = (await chrome.tabs.query({ url: 'https://www.twitch.tv/*' }))[0]
    const [response] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, world: 'ISOLATED', func: async () => {
      const status = await chrome.runtime.sendMessage({ type: 'MOMENT_CAPTURE', action: 'status' })
      return chrome.runtime.sendMessage({ type: 'MOMENT_CAPTURE', action: 'record', epoch: status.epoch, watchedSeconds: 10,
        reference: { id: 'moment', channel: 'fixturechan', title: 'Clutch round', streamId: '123456789', vodId: '2806037629', offsetSeconds: 100, availability: 'unresolved' } })
    } })
    return response.result
  })
  expect(recorded).toEqual({ ok: true })

  // The open page catches up in place, never reloaded.
  await page.bringToFront()
  await expect(clutch).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { pulseNoReload?: boolean }).pulseNoReload)).toBe(true)
})

test('Undo puts back a note kept on this device, for two minutes', async ({ extension, prepare }) => {
  test.setTimeout(45_000)
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const twitch = extension.page
  await openTwitchVod(twitch)
  await waitForPulseRoot(twitch)
  const root = twitch.locator('#streamclone-pulse-root')
  // A chart minute, as in recap-bookmarks.mocked.spec.ts.
  await root.getByRole('application', { name: /^Chart plot/ }).focus()
  await twitch.keyboard.press('End')
  await twitch.keyboard.press('Enter')
  const save = root.locator('[data-moment-action="bookmark"]')
  const toast = root.locator('.pulse-bookmark-toast')
  await save.click()
  await expect(toast).toContainText('Saved at')

  const moments = await extension.context.newPage()
  await moments.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  // ★M1: the one Saved card's ··· holds its note.
  const more = moments.locator('.pl-mm-grid .pulse-mm-more').first()
  const size = (await more.boundingBox())!
  expect(Math.min(size.width, size.height), 'the ··· is big enough to press').toBeGreaterThanOrEqual(24)
  await more.click()
  await moments.locator('.pl-mm-menu').getByRole('button', { name: /^(Edit note|Note)$/ }).click()
  await moments.getByLabel('Your note').fill('clutch round')
  await moments.getByRole('button', { name: 'Save changes', exact: true }).click()
  const title = (await moments.locator('.pl-mm-grid .pulse-mm-tl b').first().innerText()).trim()
  await expectNote(moments, 'clutch round', title)

  const removeThenUndo = async (late: boolean) => {
    await twitch.bringToFront()
    await save.click()
    await expect(toast).toContainText('Removed at')
    // The worker keeps the note two minutes; move its clock past that.
    if (late) await extension.serviceWorker.evaluate(() => {
      const realNow = Date.now
      Object.assign(globalThis, { pulseRealNow: realNow })
      Date.now = () => realNow() + 121_000
    })
    await toast.locator('[data-bookmark-toast-action="undo"]').click()
    await expect(save).toHaveAttribute('data-moment-save-state', 'saved')
    if (late) await extension.serviceWorker.evaluate(() => { Date.now = (globalThis as unknown as { pulseRealNow: () => number }).pulseRealNow })
    await moments.bringToFront()
    await moments.reload()
    await expect(moments.getByText('1 moment', { exact: true })).toBeVisible()
  }

  await removeThenUndo(false)
  await expectNote(moments, 'clutch round', title)

  // Too late: the bookmark comes back without its note.
  await removeThenUndo(true)
  await expectNote(moments, 'clutch round', null)
})

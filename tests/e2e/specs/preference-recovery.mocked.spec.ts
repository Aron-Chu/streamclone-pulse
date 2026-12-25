import { test, expect } from '../helpers/testFixtures.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

// A disposable extension on the local Twitch fixture. Fail just the selected
// preference once. The retry must reach real Chrome storage.
for (const key of ['chartLook', 'panelLayout', 'panelTop'] as const) {
  test(key + ' restores the saved choice after a write fails and offers Retry', async ({ extension, prepare }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
    const page = extension.page
    await openTwitchChannel(page)
    await waitForPulseRoot(page)
    const root = page.locator('#streamclone-pulse-root')
    await expect(root.locator('.pulse-chart-island')).toBeVisible()
    const read = () => extension.serviceWorker.evaluate(async key => (await chrome.storage[key === 'chartLook' ? 'sync' : 'local'].get(key))[key], key)
    const before = await read()
    await extension.serviceWorker.evaluate(async ({ key, url }) => {
      const [tab] = await chrome.tabs.query({ url })
      if (!tab?.id) throw new Error('Missing fixture tab')
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, world: 'ISOLATED', args: [key], func: (key: string) => {
          const area = chrome.storage[key === 'chartLook' ? 'sync' : 'local']
          const set = area.set
          const failOnce = async (items: Record<string, unknown>) => {
            if (!(key in items)) return set.call(area, items)
            area.set = set
            if (key === 'chartLook') await new Promise(resolve => setTimeout(resolve, 700))
            throw new Error('Synthetic write rejected')
          }
          area.set = failOnce as typeof set
          return area.set === failOnce
        },
      })
      if (!result?.result) throw new Error('Fixture did not install')
    }, { key, url: page.url() })
    if (key === 'chartLook') {
      await root.getByRole('button', { name: 'Open settings', exact: true }).click()
      await root.getByRole('tab', { name: 'Chart' }).click()
      const colours = root.getByRole('radiogroup', { name: 'Chart colours' })
      await colours.getByRole('radio', { name: /Colorblind/ }).click()
      await expect(colours.getByRole('radio', { name: /Today/ })).toBeChecked()
    } else {
      await root.getByRole('button', { name: 'Arrange the panel' }).click()
      if (key === 'panelLayout') {
        await root.getByRole('button', { name: 'Remove Top moments' }).click()
      } else {
        await root.getByRole('button', { name: 'Change top' }).click()
        await root.getByRole('radio', { name: 'Wide' }).click()
        await root.getByRole('button', { name: 'Games', exact: true }).click()
      }
    }
    const alert = root.getByRole('alert').filter({ hasText: 'Retry' })
    await expect(alert).toBeVisible({ timeout: 3500 })
    expect(await read()).toEqual(before)
    if (key === 'panelLayout') {
      await expect(root.locator('.pulse-moments-island')).toBeVisible()
      await expect(root.getByRole('button', { name: 'Remove Top moments' })).toBeVisible()
    }
    if (key === 'panelTop') await expect(root.getByRole('button', { name: 'Games', exact: true })).toHaveAttribute('aria-pressed', 'false')
    await alert.getByRole('button', { name: 'Retry' }).click()
    await expect(alert).toHaveCount(0)
    if (key === 'chartLook') await expect.poll(read).toMatchObject({ colours: 'colorblind' })
    if (key === 'panelTop') await expect.poll(read).toMatchObject({ pick: ['games'] })
    if (key === 'panelLayout') {
      await root.getByRole('button', { name: 'Done', exact: true }).click()
      await expect.poll(read).toMatchObject({ removed: expect.arrayContaining(['moments']) })
      await expect(root.locator('.pulse-moments-island')).toBeHidden()
    }
  })
}

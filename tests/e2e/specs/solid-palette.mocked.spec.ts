import { test, expect } from '../helpers/testFixtures.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

test('a new panel and a return from Glass use the 0.3.0 solid palette', async ({ extension, prepare }) => {
  const { page, serviceWorker } = extension
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const panel = page.locator('#streamclone-pulse-root .pulse-personal-panel')
  // Measure the packaged cascade, including panel inline styles and the loaded component sheet.
  const checkSolid = async () => {
    await expect(panel).not.toHaveAttribute('data-glass')
    await expect(panel).toHaveCSS('background-color', 'rgb(11, 11, 15)')
    await expect(panel).toHaveCSS('background-image', 'none')
    for (const selector of ['.pulse-personal-banner', '.pulse-chart-island']) {
      const card = panel.locator(selector)
      await expect(card).toBeVisible()
      await expect(card).toHaveCSS('background-color', 'rgb(13, 13, 18)')
      await expect(card).toHaveCSS('border-top-color', 'rgb(37, 37, 47)')
      await expect(card).toHaveCSS('background-image', 'none')
    }
  }
  await checkSolid()
  await serviceWorker.evaluate(() => chrome.storage.sync.set({ panelGlass: true }))
  await expect(panel).toHaveAttribute('data-glass', 'dusk')
  await serviceWorker.evaluate(() => chrome.storage.sync.set({ panelGlass: false }))
  await checkSolid()
})

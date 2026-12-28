import { test, expect } from '../helpers/testFixtures.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

test('the panel is plain black, and a Glass choice saved earlier changes nothing', async ({ extension, prepare }) => {
  const { page, serviceWorker } = extension
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const panel = page.locator('#streamclone-pulse-root .pulse-personal-panel')
  // Measure the packaged cascade, including panel inline styles and the loaded component sheet.
  const checkBlack = async () => {
    await expect(panel).not.toHaveAttribute('data-glass')
    await expect(panel).toHaveCSS('background-color', 'rgb(5, 5, 5)')
    await expect(panel).toHaveCSS('background-image', 'none')
    for (const selector of ['.pulse-personal-banner', '.pulse-chart-island']) {
      const card = panel.locator(selector)
      await expect(card).toBeVisible()
      await expect(card).toHaveCSS('background-color', 'rgb(13, 13, 14)')
      await expect(card).toHaveCSS('border-top-color', 'rgb(48, 48, 50)')
      await expect(card).toHaveCSS('background-image', 'none')
      await expect(card).toHaveCSS('box-shadow', 'none')
    }
  }
  await checkBlack()
  await serviceWorker.evaluate(() => chrome.storage.sync.set({ panelGlass: true }))
  await page.reload()
  await waitForPulseRoot(page)
  await checkBlack()
})

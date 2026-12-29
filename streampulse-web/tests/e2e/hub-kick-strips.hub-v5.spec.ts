import { expect, test, type Page } from '@playwright/test'
import { openV5Hub } from './helpers/openV5Hub'

/** Folder for proof shots; unset, none are taken. */
const SHOTS = process.env.KICK_SHOTS_DIR

/** Refuses every request that leaves this machine. Registered before the hub mocks, which are registered later and so still win. */
async function localOnly(page: Page) {
  await page.context().route(/^https?:\/\/(?!127\.0\.0\.1[:/]|localhost[:/])/, route => route.abort())
}

const busiest = (page: Page) => page.locator('[data-hub-v5-page] #busiest')

test.describe('Busiest now with Kick rows (board 2C)', () => {
  test('without Kick rows the hub is unchanged: one strip, no switch, no chips', async ({ page }) => {
    await localOnly(page)
    await openV5Hub(page)
    await expect(page.locator(".hv5-scope")).toHaveText("Coverage varies by channel")
    const section = busiest(page)
    await expect(section.locator('#hv5-busy-track')).toBeVisible()
    await expect(section).not.toHaveAttribute('data-platforms', /./)
    await expect(section.locator('.hv5-bzp-row')).toHaveCount(0)
    await expect(page.locator('.hv5-pf, .hv5-pchip, .hv5-bzt-tag')).toHaveCount(0)
  })

  for (const width of [1440, 700, 390]) {
    test(`with Kick rows: a Twitch and a Kick strip and the switch at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await localOnly(page)
      await openV5Hub(page, { kickLive: true })
      const section = busiest(page)
      await expect(section).toHaveAttribute('data-platforms', 'twitch kick')
      await expect(section.locator('.hv5-bzp-row')).toHaveCount(2)
      await expect(section.locator('.hv5-bzp-row[data-platform="twitch"] h3')).toHaveText('Twitch')
      await expect(section.locator('.hv5-bzp-row[data-platform="kick"] h3')).toHaveText('Kick')
      await expect(section.locator('#hv5-busy-tw-track .hv5-pchip-t').first()).toBeVisible()
      await expect(section.locator('#hv5-busy-kk-track .hv5-pchip-k').first()).toBeVisible()
      await expect(section.locator('#hv5-busy-kk-track .hv5-bzt-tag')).toHaveText('Partly counted')
      await expect(section.locator('#hv5-busy-kk-track [data-login]')).toHaveCount(4)
      await expect(section.locator('[data-platform="kick"] .hv5-bzv-cue')).toHaveText('Recent average, up to 35 min')
      // Twitch counts 5 minutes and Kick an average, so each line names its own and the header names neither
      await expect(section.locator('[data-platform="twitch"] .hv5-bzv-cue')).toHaveText('Live · last 5 min')
      await expect(section.locator('.hv5-bzv-meta')).toHaveText('Chat messages per minute')
      await expect(section.locator('#hv5-busy-kk-track')).not.toContainText('No category')
      // no line runs past the section, and the arrows stay on the platform's own line
      expect(await section.locator('.hv5-bzp-sh').evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth))).toBe(true)
      expect(await section.locator('.hv5-bzp-sh').evaluateAll(els => els.every(el => Math.abs(el.querySelector('h3')!.getBoundingClientRect().top - el.querySelector('.hv5-bzc-pg')!.getBoundingClientRect().top) < 20))).toBe(true)
      // no /kick pages yet: Kick tiles show but link nowhere, and the Kick line has no "All Kick channels"
      await expect(section.locator('#hv5-busy-kk-track .hv5-bzt-t[data-nolink]').first()).toBeVisible()
      await expect(section.locator('.hv5-bzp-row[data-platform="kick"] a')).toHaveCount(0)
      await expect(page.locator('.hv5-scope-row .hv5-scope')).toHaveText('Coverage varies by channel')
      const platform = page.locator('.hv5-pf')
      await expect(platform.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true')
      if (SHOTS) {
        await page.locator('.hv5-scope-row').screenshot({ path: `${SHOTS}/scope-${width}.png` })
        await section.scrollIntoViewIfNeeded()
        await section.screenshot({ path: `${SHOTS}/busiest-all-${width}.png` })
      }

      await platform.getByRole('button', { name: 'Kick', exact: true }).click()
      await expect(section.locator('.hv5-bzp-row')).toHaveCount(1)
      await expect(section.locator('.hv5-bzp-row')).toHaveAttribute('data-platform', 'kick')
      await expect(section.locator('.hv5-bzv-meta')).toContainText('recent average')
      await expect(section.locator('.hv5-bzv-rh')).not.toContainText('Live')
      if (SHOTS) await section.screenshot({ path: `${SHOTS}/busiest-kick-${width}.png` })

      await page.reload()
      await expect(page.locator('.hv5-pf').getByRole('button', { name: 'Kick', exact: true })).toHaveAttribute('aria-pressed', 'true')
      await expect(busiest(page).locator('.hv5-bzp-row')).toHaveCount(1)
    })
  }
})

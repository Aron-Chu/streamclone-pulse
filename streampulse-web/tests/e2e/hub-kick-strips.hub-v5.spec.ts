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
  test('without Kick rows: one strip, no switch, no chips, and one plain line saying so', async ({ page }) => {
    await localOnly(page)
    await openV5Hub(page)
    await expect(busiest(page).locator('.hp-tools .hp-part')).toHaveText('No Kick numbers right now.')
    const section = busiest(page)
    await expect(section.locator('#hv5-busy-track')).toBeVisible()
    await expect(section).not.toHaveAttribute('data-platforms', /./)
    await expect(section.locator('.hv5-bzp-row')).toHaveCount(0)
    await expect(page.locator('.hv5-pf, .hv5-pchip')).toHaveCount(0)
  })

  for (const width of [1440, 700, 390]) {
    test(`with Kick rows: a Twitch strip, a line of Kick channels and the switch at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await localOnly(page)
      await openV5Hub(page, { kickLive: true })
      const section = busiest(page)
      await expect(section).toHaveAttribute('data-platforms', 'twitch kick')
      await expect(section.locator('.hv5-bzp-row')).toHaveCount(2)
      await expect(section.locator('.hv5-bzp-row[data-platform="twitch"] h3')).toHaveText('Twitch')
      await expect(section.locator('.hv5-bzp-row[data-platform="kick"] h3')).toHaveText('Kick')
      await expect(section.locator('.hv5-bzp-row[data-platform="kick"] .hp-part')).toHaveText('Some Kick messages may be missing from these counts')
      // sent no pictures, Kick is one line of names and numbers: no tiles and no arrows
      const line = section.locator('[data-platform="kick"] .hp-line')
      await expect(line.locator('[data-login]')).toHaveCount(4)
      await expect(line.locator('[data-login="rookroost"]')).toContainText('1rookroost150')
      await expect(line.locator('.hp-line-u').first()).toBeVisible({ visible: width >= 720 })
      await expect(section.locator('[data-platform="kick"] :is(.hp-tile, .hv5-bzc-pg)')).toHaveCount(0)
      // one line where it fits, two rows of two on a phone
      expect(await line.evaluate(el => el.getBoundingClientRect().height)).toBe(width < 720 ? 52 : 24)
      expect(await line.evaluate(el => [...el.children].every(li => li.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom && li.scrollWidth <= li.clientWidth))).toBe(true)
      await expect(section.locator('[data-platform="kick"] .hv5-bzv-cue')).toHaveText('Recent average, up to 35 min')
      // Twitch counts 5 minutes and Kick an average, so each line names its own and the header names neither
      await expect(section.locator('[data-platform="twitch"] .hv5-bzv-cue')).toHaveText('Live · last 5 min')
      await expect(section.locator('.hv5-bzv-meta')).toHaveText('Chat messages per minute')
      await expect(line).not.toContainText('No category')
      // no line runs past the section, and the arrows, where a mouse has them, stay on the platform's own line
      expect(await section.locator('.hv5-bzp-sh').evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth))).toBe(true)
      expect(await section.locator('.hv5-bzp-sh').evaluateAll(els => els.every(el => !el.querySelector('.hv5-bzc-pg')?.getClientRects().length || Math.abs(el.querySelector('h3')!.getBoundingClientRect().top - el.querySelector('.hv5-bzc-pg')!.getBoundingClientRect().top) < 20))).toBe(true)
      // no /kick pages yet: the names link nowhere, and the Kick row has no "All Kick channels"
      await expect(section.locator('.hv5-bzp-row[data-platform="kick"] a')).toHaveCount(0)
      const platform = section.locator('.hp-tools .hv5-pf')
      await expect(platform.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true')
      if (SHOTS) {
        await section.locator('.hp-tools').screenshot({ path: `${SHOTS}/scope-${width}.png` })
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

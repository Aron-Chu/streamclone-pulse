import type { Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/**
 * The live panel is one near-black for everyone: with Windows transparency on or off (off is what Chrome reports as
 * prefers-reduced-transparency), and for readers whose earlier version saved Cards as Solid or Glass. Glass once had
 * its own grey there.
 */

/** Where to keep the pictures (<saved>-<transparency>.png). */
const SHOTS = process.env.PULSE_CONTRAST_SHOTS

/** The share of the picture's pixels lighter than `limit` but too dark to be text or a line, and the commonest colour. */
async function greys(page: Page, png: Buffer): Promise<{ grey: number; commonest: string }> {
  return page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    const counts = new Map<string, number>()
    let grey = 0
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!]
      const [low, high] = [Math.min(r, g, b), Math.max(r, g, b)]
      // Lighter than the wells and the solid bar (up to #1c1c1e), without a hue: a tinted chip or a picture isn't a grey card.
      if (low >= 0x1d && high <= 0x50 && high - low <= 12) grey += 1
      const key = `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return { grey: grey / (data.length / 4), commonest: [...counts].sort((a, b) => b[1] - a[1])[0]![0] }
  }, png.toString('base64'))
}

for (const saved of ['solid', 'glass'] as const) {
  for (const transparency of ['on', 'off'] as const) {
    test(`near-black with ${saved} saved earlier and Windows transparency ${transparency}`, async ({ extension, prepare }, info) => {
      await prepare({ scenario: 'live-ready', twitchKind: 'live' })
      await extension.serviceWorker.evaluate(async on => chrome.storage.sync.set({ panelGlass: on }), saved === 'glass')
      const page = extension.page
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: transparency === 'off' ? 'reduce' : 'no-preference' }] })
      await openTwitchChannel(page)
      await waitForPulseRoot(page)
      const root = page.locator(`#${PULSE_ROOT_ID}`)
      await expect(root.locator('.pulse-chart-island')).toBeVisible()
      await expect(root.locator('.pulse-moments-island')).toBeVisible()
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches)).toBe(transparency === 'off')
      const panel = root.locator('.pulse-personal-panel')
      await expect(panel).not.toHaveAttribute('data-glass', /./)
      await page.mouse.move(2, 2)
      const png = await panel.screenshot(SHOTS ? { path: `${SHOTS}/${saved}-${transparency}.png` } : {})
      await info.attach(`${saved}-${transparency}`, { body: png, contentType: 'image/png' })
      const seen = await greys(page, png)
      info.annotations.push({ type: 'grey', description: JSON.stringify(seen) })
      console.log(saved, transparency, JSON.stringify(seen))
      expect(Math.max(...[1, 3, 5].map(i => parseInt(seen.commonest.slice(i, i + 2), 16)))).toBeLessThanOrEqual(0x15)
      // The pills and the glass bar are about a seventh of it; grey cards would be more than half.
      expect(seen.grey).toBeLessThan(0.2)
    })
  }
}

import { test, expect } from '../helpers/testFixtures.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'

test('the bar draws the Discord mark and a held button stays still under reduced motion', async ({ extension, prepare }) => {
  await prepare()
  const { page } = extension
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator(`#${PULSE_ROOT_ID}`)
  const discord = root.getByRole('link', { name: 'Join the Discord' })
  await expect(discord).toBeVisible()
  expect(await discord.evaluate(el => getComputedStyle(el, '::before').maskImage)).toContain('image/svg+xml')
  const gear = root.getByRole('button', { name: 'Open settings', exact: true })
  await gear.hover()
  await page.mouse.down()
  expect(await gear.evaluate(el => getComputedStyle(el).transform)).toBe('none')
  await page.mouse.up()
})

test('dragging a card pauses rain and releasing it resumes the existing canvas', async ({ extension, prepare }) => {
  await prepare()
  const { page, serviceWorker } = extension
  // Rain is a Supporter wallpaper. A free viewer's saved setting stays dormant.
  await linkDevice(serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await serviceWorker.evaluate(() => chrome.storage.sync.set({ pulseWallpaper: { key: 'rain', seed: 7, scrim: 70 } }))
  const root = page.locator(`#${PULSE_ROOT_ID}`)
  const canvas = root.locator('canvas.pulse-wallpaper:not([data-motion])')
  const motion = root.locator('canvas[data-motion]')
  await expect(motion).toBeVisible({ timeout: 12000 })
  const island = root.locator('.pulse-moments-island')
  await island.scrollIntoViewIfNeeded()
  const box = (await island.boundingBox())!
  await page.mouse.move(box.x + 5, box.y + box.height / 2)
  await page.mouse.down()
  await expect(canvas).toHaveAttribute('data-dragging', '')
  const frame = () => motion.evaluate(el => (el as HTMLCanvasElement).toDataURL())
  const held = await frame()
  await page.waitForTimeout(180)
  expect(await frame() === held).toBe(true)
  await page.mouse.up()
  await expect(canvas).not.toHaveAttribute('data-dragging', '')
  await expect.poll(async () => await frame() !== held).toBe(true)
})

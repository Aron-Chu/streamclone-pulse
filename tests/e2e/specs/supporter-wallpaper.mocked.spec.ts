import type { Locator } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'

/** Every tile's name shows whole: nothing spills or is cut, and none runs past two lines. */
async function expectWholeNames(library: Locator) {
  const names = library.locator('.pulse-supporter-wallpaper-thumb span:not(.pulse-wallpaper-empty)')
  expect(await names.count()).toBeGreaterThan(0)
  const cut = await names.evaluateAll(spans => spans.filter(span => {
    const style = getComputedStyle(span)
    const lines = Math.round((span.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / parseFloat(style.lineHeight))
    return span.scrollWidth > span.clientWidth + 1 || style.textOverflow === 'ellipsis' || lines > 2
  }).map(span => span.textContent))
  expect(cut).toEqual([])
}

test('a Supporter wallpaper: drawn behind the panel, chosen in Settings, and still shown on light Twitch', async ({ extension, prepare }, info) => {
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ pulseWallpaper: { key: 'aurora', seed: 1, scrim: 78 } }))
  // The wallpaper is a Supporter perk.
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  const panel = root.locator('section.pulse-personal-panel')
  // The panel asks the worker for content/wallpaper.js and draws once it has a size.
  await expect(panel).toHaveAttribute('data-wallpaper', 'shown')
  await expect(panel.locator('canvas.pulse-wallpaper')).toBeVisible()
  await expect.poll(() => panel.locator('canvas.pulse-wallpaper').evaluate(c => (c as HTMLCanvasElement).width)).toBeGreaterThan(0)
  await panel.screenshot({ path: info.outputPath('panel-aurora.png') })

  // Settings: the Wallpaper tab of Looks draws its library, and the sample panel on the right wears the one being tried (A1).
  const settings = await extension.context.newPage()
  await settings.setViewportSize({ width: 1280, height: 1000 })
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const card = settings.locator('.pulse-supporter-studio [role="tabpanel"]:has(.pulse-wallpaper-library)')
  const row = card.locator('[data-supporter-wallpaper]')
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'aurora')
  await expect(row.locator('input[value="wallpaper-aurora"]')).toBeChecked()
  await card.scrollIntoViewIfNeeded()
  await expect(row.locator('.pulse-supporter-wallpaper-thumb canvas[data-drawn="true"]').first()).toBeVisible()
  // The library: shelf covers in one row, the open shelf's wallpapers four a row with whole names, the pick named under them.
  const covers = row.locator('.pulse-wallpaper-cover')
  // Backgrounds board (30 Nov): Moving first, then Night sky (6), Emotes (3) and the two shelves as they were.
  await expect(covers.locator('b')).toHaveText(['Moving', 'Night sky', 'Emotes', 'Pixel & retro', 'Art & patterns'])
  // Art & patterns holds 11: Impression, sunrise (src/supporter/wallpaper/art.ts) joined its 10.
  await expect(covers.locator('small')).toHaveText(['4 wallpapers', '6 wallpapers', '3 wallpapers', '6 wallpapers', '11 wallpapers'])
  await expect(row.locator('.pulse-wallpaper-cover canvas[data-drawn="true"]')).toHaveCount(5)
  // All five in one row at this width (Aron, 2 Dec: none left hanging under the others), so no arrows.
  const coverTops = await covers.evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)))
  expect(new Set(coverTops).size).toBe(1)
  await expect(row.getByRole('button', { name: 'More shelves', exact: true })).toBeHidden()
  const tileTops = await row.locator('.pulse-supporter-wallpaper-thumb').evaluateAll(tiles => tiles.slice(0, 5).map(tile => Math.round(tile.getBoundingClientRect().top)))
  expect(new Set(tileTops.slice(0, 4)).size).toBe(1)
  expect(tileTops[4]).toBeGreaterThan(tileTops[0])
  await expectWholeNames(row)
  const caption = row.locator('[data-wallpaper-caption]')
  await expect(caption.locator('p')).toHaveText('Aurora Green and violet curtains hanging in the open sky')
  await expect(caption.getByRole('button', { name: 'Back', exact: true })).toBeDisabled()
  // The words come first on screen as in reading order: the buttons sit after them.
  const words = (await caption.locator('p').boundingBox())!
  const acts = (await caption.locator('.pulse-wallpaper-caption-acts').boundingBox())!
  expect(acts.x >= words.x + words.width - 1 || acts.y >= words.y + words.height - 1).toBe(true)
  await card.screenshot({ path: info.outputPath('settings-library-aurora.png') })
  // Paint follows the wallpaper: Ringed planet tries the Paint it looks best in.
  await row.locator('label', { has: settings.locator('input[value="wallpaper-planet"]') }).click()
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'planet')
  await expect(caption.locator('p')).toHaveText('Ringed planet A Saturn-coloured giant rising from the corner, its rings across the open sky')
  await expect(settings.locator('input[name="supporter-finish"][value="finish-etched"]')).toBeChecked()
  const preview = settings.locator('.pulse-supporter-card[data-supporter-wallpaper="planet"]')
  await expect(preview.locator('canvas.pulse-supporter-stage-wallpaper')).toHaveAttribute('data-drawn', 'true')
  await card.screenshot({ path: info.outputPath('settings-card-planet.png') })
  // Back to the saved Paint (in the Look & paint tab), so Equip look changes only the wallpaper.
  const studio = settings.locator('.pulse-supporter-studio')
  await studio.getByRole('tab', { name: 'Look & paint', exact: true }).click()
  await settings.locator('label', { has: settings.locator('input[value="finish-default"]') }).click()
  await studio.getByRole('tab', { name: 'Wallpaper', exact: true }).click()
  // The Emotes shelf draws the last live stream's emotes saved on this device, or says how to get them; never stand-in faces.
  await row.locator('label', { has: settings.locator('input[value="shelf-chat"]') }).click()
  await expect(row.locator('.pulse-wallpaper-source')).toBeVisible()
  await expect(row).not.toContainText('stand-in')
  await expect(row.locator('.pulse-supporter-wallpaper-thumb canvas[data-drawn="true"]').first()).toBeVisible()
  await card.screenshot({ path: info.outputPath('settings-card-chat.png') })
  // Equip look keeps it; the open panel follows the synced setting.
  await settings.getByRole('button', { name: 'Equip look', exact: true }).click()
  await expect(settings.locator('.pulse-supporter-save-status')).toContainText('· Ringed planet wallpaper.')
  expect((await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseWallpaper'))).pulseWallpaper).toMatchObject({ key: 'planet', seed: 1, scrim: 78 })
  await settings.screenshot({ path: info.outputPath('settings-page.png'), fullPage: true })
  await settings.close()
  await expect(panel).toHaveAttribute('data-wallpaper', 'shown')
  await panel.screenshot({ path: info.outputPath('panel-planet.png') })

  // The panel stays dark on light Twitch (L1, 1 Dec), so the picture stays.
  await page.evaluate(() => document.documentElement.classList.add('tw-root--theme-light'))
  await expect(page.locator('#streamclone-pulse-root')).toHaveAttribute('data-twitch-theme', 'dark')
  await expect(panel).toHaveAttribute('data-wallpaper', 'shown')
  await expect(panel.locator('canvas.pulse-wallpaper')).toBeVisible()
})

test('on light Twitch the panel stays dark and the wallpaper draws, as in dark', async ({ extension, prepare }, info) => {
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ pulseWallpaper: { key: 'aurora', seed: 1, scrim: 78 } }))
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  // Every file the worker injects into the tab, as it injects it.
  await extension.serviceWorker.evaluate(() => {
    const seen: string[] = []
    ;(globalThis as unknown as { injectedFiles: string[] }).injectedFiles = seen
    const scripting = chrome.scripting
    const inject = scripting.executeScript.bind(scripting)
    scripting.executeScript = ((injection: chrome.scripting.ScriptInjection<unknown[], unknown>) => {
      seen.push(...(injection.files ?? []))
      return inject(injection)
    }) as typeof scripting.executeScript
  })
  const injected = () => extension.serviceWorker.evaluate(() => (globalThis as unknown as { injectedFiles: string[] }).injectedFiles)
  const page = extension.page
  // Light from the start: Twitch's page already wears it when the panel mounts.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.classList.remove('tw-root--theme-dark')
    document.documentElement.classList.add('tw-root--theme-light')
  }))
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  const panel = root.locator('section.pulse-personal-panel')
  // The panel stays dark on light Twitch, as 0.2.7 did (L1, 1 Dec): the chunk loads and the picture draws.
  await expect(root).toHaveAttribute('data-twitch-theme', 'dark')
  await expect(panel.locator('.pulse-workspace')).toBeVisible()
  await expect(panel).toHaveAttribute('data-wallpaper', 'shown')
  await expect.poll(() => panel.locator('canvas.pulse-wallpaper').evaluate(c => (c as HTMLCanvasElement).width)).toBeGreaterThan(0)
  expect(await injected()).toContain('content/wallpaper.js')
  await root.locator('.pulse-shell').screenshot({ path: info.outputPath('light-wallpaper.png') })

  // Twitch in dark: the same picture, still drawn.
  await page.evaluate(() => {
    document.documentElement.classList.remove('tw-root--theme-light')
    document.documentElement.classList.add('tw-root--theme-dark')
  })
  await expect(root).toHaveAttribute('data-twitch-theme', 'dark')
  await expect(panel).toHaveAttribute('data-wallpaper', 'shown')
  await expect.poll(() => panel.locator('canvas.pulse-wallpaper').evaluate(c => (c as HTMLCanvasElement).width)).toBeGreaterThan(0)
  // And light again: it stays.
  await page.evaluate(() => {
    document.documentElement.classList.remove('tw-root--theme-dark')
    document.documentElement.classList.add('tw-root--theme-light')
  })
  await expect(root).toHaveAttribute('data-twitch-theme', 'dark')
  await expect(panel).toHaveAttribute('data-wallpaper', 'shown')
  await expect(panel.locator('canvas.pulse-wallpaper')).toBeVisible()
})

test('anyone can try a wallpaper in Settings, and only there: the Twitch panel does not change', async ({ extension, prepare }, info) => {
  await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const panel = page.locator('#streamclone-pulse-root section.pulse-personal-panel')
  // Not a Supporter: no wallpaper of their own.
  await expect(panel).not.toHaveAttribute('data-wallpaper', 'shown')

  const settings = await extension.context.newPage()
  await settings.setViewportSize({ width: 1280, height: 1000 })
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const card = settings.locator('.pulse-supporter-studio [role="tabpanel"]:has(.pulse-wallpaper-library)')
  await card.scrollIntoViewIfNeeded()
  // The library opens on Moving (30 Nov remake); Aurora sits on the Night sky shelf.
  await card.locator('label', { has: settings.locator('input[value="shelf-night"]') }).click()
  await card.locator('label', { has: settings.locator('input[value="wallpaper-aurora"]') }).click()
  // A (1 Dec): the banner wears it, and one line under the banner says it is only here.
  await expect(settings.locator('.pulse-supporter-card[data-supporter-wallpaper="aurora"]')).toHaveCount(1)
  const line = settings.locator('.pulse-supporter-trying')
  await expect(line).toContainText('Trying Aurora')
  await expect(line).toContainText("Only here. Your Twitch panel doesn't change.")
  await expect(settings.getByRole('button', { name: /^(Try on my panel|Stop trying)$/ })).toHaveCount(0)
  await settings.locator('.pulse-supporter-card').screenshot({ path: info.outputPath('settings-sample-aurora.png') })
  // The panel never wears it, and nothing was written for it to read.
  await card.getByRole('button', { name: 'Shuffle' }).click()
  expect(await extension.serviceWorker.evaluate(() => chrome.storage.local.get('pulseWallpaperTrial'))).toEqual({})
  await expect(panel).not.toHaveAttribute('data-wallpaper', 'shown')
  await settings.close()
  // Nothing was saved: the synced wallpaper setting was never written.
  expect((await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseWallpaper'))).pulseWallpaper).toBeUndefined()
})

test('a floating panel that starts as the mini dock draws its wallpaper on expanding, at a height its content does not change', async ({ extension, prepare }, info) => {
  await prepare({ storage: { overlayPlacement: 'right', overlayMode: 'mini' } })
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ pulseWallpaper: { key: 'night', seed: 1, scrim: 78 } }))
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  await page.getByRole('button', { name: 'Expand Pulse panel' }).click()
  const panel = page.locator('#streamclone-pulse-root section.pulse-personal-panel')
  await expect(panel).toHaveAttribute('data-wallpaper', 'shown')
  const canvas = panel.locator('canvas.pulse-wallpaper')
  // M5 depth: the picture is the panel's tallest size plus 120 px on purpose, so it can scroll an eighth as far as the islands (theme.ts).
  const tallest = await page.evaluate(() => Math.min(innerHeight * 0.82, 760) + 120)
  const height = () => canvas.evaluate(c => c.clientHeight)
  await expect.poll(height).toBeCloseTo(tallest, 0)
  await panel.screenshot({ path: info.outputPath('floating-night.png') })
  // Opening the Settings window changes what the panel holds; the picture keeps its size, so it is not redrawn or rearranged.
  await page.getByRole('button', { name: 'Open settings', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'StreamPulse settings' })).toBeVisible()
  expect(await height()).toBeCloseTo(tallest, 0)
  await expect(panel).toHaveAttribute('data-wallpaper', 'shown')
})

test('the wallpaper library at phone width: the covers sit two by two, names stay whole, and the line under the grid holds Shuffle, Back and Off', async ({ extension, prepare }, info) => {
  await prepare()
  const settings = extension.page
  await settings.setViewportSize({ width: 390, height: 844 })
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const card = settings.locator('.pulse-supporter-studio [role="tabpanel"]:has(.pulse-wallpaper-library)')
  await card.scrollIntoViewIfNeeded()
  const row = card.locator('[data-supporter-wallpaper]')
  // A (1 Dec): the banner starts on Swirling stars, so the library does too.
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'swirl')
  expect(await settings.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  // S1 (29 Nov): at phone width the covers sit two by two (five since 30 Nov: three rows), all in view, so neither arrow shows.
  const earlier = card.getByRole('button', { name: 'Earlier shelves' })
  const more = card.getByRole('button', { name: 'More shelves' })
  await row.locator('.pulse-wallpaper-covers-wrap').scrollIntoViewIfNeeded()
  const coverBoxes = await row.locator('.pulse-wallpaper-cover').evaluateAll(covers => covers.map(cover => { const box = cover.getBoundingClientRect(); return [Math.round(box.left), Math.round(box.top)] }))
  expect(coverBoxes).toHaveLength(5)
  expect(new Set(coverBoxes.map(([left]) => left)).size).toBe(2)
  expect(new Set(coverBoxes.map(([, top]) => top)).size).toBe(3)
  await expect(earlier).toBeHidden()
  await expect(more).toBeHidden()
  await expect(row.locator('.pulse-wallpaper-cover', { hasText: 'Art & patterns' })).toBeInViewport({ ratio: 1 })
  await expectWholeNames(row)

  // A shelf by keyboard: arrow keys move through the covers' radios.
  await row.locator('input[value="shelf-night"]').focus()
  await settings.keyboard.press('ArrowRight')
  await expect(row.locator('input[value="shelf-chat"]')).toBeChecked()
  await expect(row.locator('.pulse-wallpaper-source')).toBeVisible()
  await row.locator('label', { has: settings.locator('input[value="wallpaper-emoon"]') }).click()
  const caption = row.locator('[data-wallpaper-caption]')
  const back = caption.getByRole('button', { name: 'Back', exact: true })
  const shuffle = caption.getByRole('button', { name: 'Shuffle' })
  await expect(caption.locator('p')).toHaveText('Emote moon The top emote hangs large over the open sky, the next few in a row beside it')
  // Only the stars around the emote move with the seed: Shuffle says so. Back returns to the banner's
  // Swirling stars, where the page started (A, 1 Dec).
  await expect(shuffle).toHaveAttribute('title', 'Same wallpaper, new layout (only small details change on this one)')
  await expect(back).toHaveAttribute('title', 'Back to Swirling stars')
  await expectWholeNames(row)
  await card.screenshot({ path: info.outputPath('settings-library-390-emoon.png') })
  // Back from another shelf to Emote moon: its own shelf opens, and focus stays on Back, which still has
  // a step left (the banner's Swirling stars, A, 1 Dec).
  await row.locator('label', { has: settings.locator('input[value="shelf-art"]') }).click()
  await row.locator('label', { has: settings.locator('input[value="wallpaper-swirl"]') }).click()
  await expect(back).toHaveAttribute('title', 'Back to Emote moon')
  await back.focus()
  await settings.keyboard.press('Enter')
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'emoon')
  await expect(row.locator('input[value="shelf-chat"]')).toBeChecked()
  await expect(back).toBeFocused()
  await expect(back).toHaveAttribute('title', 'Back to Swirling stars')
  // Its shelf's cover sits clear of both arrows, its name whole.
  await expect.poll(() => row.locator('.pulse-wallpaper-covers-wrap').evaluate(wrap => {
    const cover = wrap.querySelector('[data-shelf="chat"]')!.getBoundingClientRect()
    return [...wrap.querySelectorAll<HTMLElement>('.pulse-wallpaper-covers-arrow')].filter(arrow => !arrow.hidden)
      .every(arrow => { const box = arrow.getBoundingClientRect(); return cover.left >= box.right || cover.right <= box.left })
  })).toBe(true)
  // Arrow keys move through the tiles and wrap round; they never reach Off.
  await row.locator('input[value="wallpaper-emoon"]').focus()
  for (let i = 0; i < 2; i++) await settings.keyboard.press('ArrowRight')
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'enight')
  await row.locator('label', { has: settings.locator('input[value="wallpaper-econst"]') }).click()
  await expect(shuffle).toBeVisible()
  await expect(back).toHaveAttribute('title', 'Back to Emote night')
  // At phone width the words sit above the buttons, as they are read.
  const words = (await caption.locator('p').boundingBox())!
  const acts = (await caption.locator('.pulse-wallpaper-caption-acts').boundingBox())!
  expect(acts.y).toBeGreaterThanOrEqual(words.y + words.height - 1)
  expect(await settings.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await card.screenshot({ path: info.outputPath('settings-library-390.png') })
  // Off is its own small button at the end of that line: pressed, the wallpaper goes; pressed again, it comes back.
  const off = caption.getByRole('button', { name: 'Wallpaper off' })
  await expect(off).toHaveAttribute('aria-pressed', 'false')
  await off.click()
  await expect(off).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'off')
  await expect(caption.locator('p')).toHaveText('No wallpaper The panel sits on Twitch as it is. Off again brings back the last one.')
  await expect(off).toBeFocused()
  await settings.keyboard.press('Enter')
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'econst')
  await expect(off).toHaveAttribute('aria-pressed', 'false')
  // Nothing tried was saved.
  expect((await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseWallpaper'))).pulseWallpaper).toBeUndefined()
})

import type { Locator } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'
import { EARLY_ACCESS } from '../helpers/earlyAccess.ts'

/** Every picture's name shows whole on its one line: none is cut short with an ellipsis. */
async function expectWholeNames(library: Locator) {
  const names = library.locator('.pulse-wallpaper-pic-name > span:first-child')
  expect(await names.count()).toBeGreaterThan(0)
  const cut = await names.evaluateAll(spans => spans.filter(span => span.scrollWidth > span.clientWidth + 1).map(span => span.textContent))
  expect(cut).toEqual([])
}

/** The distinct left edges of the first pictures: how many columns the grid has. */
const columns = (pictures: Locator, first: number) => pictures.evaluateAll((els, n) => new Set(els.slice(0, n).map(el => Math.round(el.getBoundingClientRect().left))).size, first)

/** The Wallpaper part of Looks (one page since the wallpaper rehaul, 11 Dec). */
const WALLPAPER_PART = '.pulse-supporter-studio .pulse-supporter-look-group:has(.pulse-wallpaper-library)'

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
  // The islands frost over it (the same glass free readers can choose on Dusk).
  await expect(panel).toHaveAttribute('data-glass', 'wallpaper')
  // The open sky over the cards is a fixed 32 px strip (★G1, 10 Dec), whatever the panel's height.
  await expect(panel.locator('.pulse-sky[data-sky="open"]')).toHaveCSS('padding-top', '32px')
  // Chromium follows the OS (Windows "Transparency effects" off reads as reduce, and the islands stay solid), so ask for none here.
  const cdp = await extension.context.newCDPSession(page)
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }] })
  await expect.poll(() => panel.locator('.pulse-section-card').first().evaluate(card => getComputedStyle(card).backdropFilter)).toContain('blur(18px)')
  await panel.screenshot({ path: info.outputPath('panel-aurora.png') })

  // Settings: every wallpaper as a picture with the live preview pinned beside them (Browsing and Sample ★A, 22 Dec),
  // and the banner on top still wears the one being tried (A1).
  const settings = await extension.context.newPage()
  await settings.setViewportSize({ width: 1280, height: 1000 })
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const card = settings.locator(WALLPAPER_PART)
  const row = card.locator('.pulse-wallpaper-library')
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'aurora')
  await expect(row.locator('input[value="wallpaper-aurora"]')).toBeChecked()
  // The grid opens on All: the 24 wallpapers, each a picture with its name.
  await expect(row.getByRole('tab', { name: 'All, 24 wallpapers' })).toHaveAttribute('aria-selected', 'true')
  await expect(row.getByRole('tab')).toHaveText([/^All/, 'Emotes', 'Night sky', 'Weather', 'Pixel & retro', 'Paintings', 'Patterns'])
  const pictures = row.locator('.pulse-wallpaper-pic')
  await expect(pictures).toHaveCount(24)
  await card.scrollIntoViewIfNeeded()
  // Three columns at 1280, the live preview beside them.
  expect(await columns(pictures, 6)).toBe(3)
  const live = row.locator('.pulse-wallpaper-aside')
  const gridBox = (await row.locator('.pulse-wallpaper-grid').boundingBox())!
  expect((await live.boundingBox())!.x).toBeGreaterThanOrEqual(gridBox.x + gridBox.width)
  await expect(live.getByRole('heading', { name: 'Live preview' })).toBeVisible()
  await expect(live.locator('canvas.pulse-wallpaper-preview-art')).toHaveAttribute('data-drawn', 'true')
  // The pictures in view draw; a small mark shows the four that move with chat.
  await expect(pictures.first().locator('canvas')).toHaveAttribute('data-drawn', 'true')
  await expect(row.locator('.pulse-wallpaper-pic:has(.pulse-wallpaper-moves)')).toHaveCount(4)
  await expectWholeNames(row)
  const caption = row.locator('[data-wallpaper-caption]')
  await expect(caption.locator('p')).toHaveText('Aurora Green and violet curtains hanging in the open sky')
  await expect(caption.getByRole('button', { name: 'Undo wallpaper', exact: true })).toBeDisabled()
  // The words come first on screen as in reading order: the buttons sit after them.
  const words = (await caption.locator('p').boundingBox())!
  const acts = (await caption.locator('.pulse-wallpaper-caption-acts').boundingBox())!
  expect(acts.x >= words.x + words.width - 1 || acts.y >= words.y + words.height - 1).toBe(true)
  await card.screenshot({ path: info.outputPath('settings-library-aurora.png') })
  // The preview stays in view while the pictures scroll past it.
  await pictures.last().scrollIntoViewIfNeeded()
  await expect(live.locator('.pulse-wallpaper-preview')).toBeInViewport({ ratio: 1 })
  // Hide cards shows the whole picture, and brings them back.
  const hide = live.getByRole('button', { name: 'Hide cards' })
  await hide.click()
  await expect(hide).toHaveAttribute('aria-pressed', 'true')
  await expect(live.locator('.pulse-wallpaper-preview')).toHaveAttribute('data-cards', 'hidden')
  await hide.click()
  await expect(hide).toHaveAttribute('aria-pressed', 'false')
  // A tab only filters: Pixel & retro shows its five and tries nothing.
  await row.getByRole('tab', { name: 'Pixel & retro' }).click()
  await expect(pictures).toHaveCount(5)
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'aurora')
  await row.getByRole('tab', { name: 'All, 24 wallpapers' }).click()
  // Paint follows the wallpaper: Ringed planet tries the Paint it looks best in.
  await row.locator('label', { has: settings.locator('input[value="wallpaper-planet"]') }).click()
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'planet')
  await expect(caption.locator('p')).toHaveText('Ringed planet A Saturn-coloured giant rising from the corner, its rings across the open sky')
  await expect(settings.locator('[data-preview-finish]')).toHaveAttribute('data-preview-finish', 'etched')
  const preview = settings.locator('.pulse-supporter-card[data-supporter-wallpaper="planet"]')
  await expect(preview.locator('canvas.pulse-supporter-stage-wallpaper')).toHaveAttribute('data-drawn', 'true')
  await expect(live.locator('.pulse-wallpaper-preview')).toHaveAttribute('data-supporter-wallpaper', 'planet')
  await card.screenshot({ path: info.outputPath('settings-card-planet.png') })
  // Back to the saved Paint, so Equip look changes only the wallpaper (the Paint row went on 10 Dec, ★P1): Undo wallpaper
  // undoes the pick and its paint, then Ringed planet again with Paint follows the wallpaper off (on the same page).
  await caption.getByRole('button', { name: 'Undo wallpaper', exact: true }).click()
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'aurora')
  await expect(settings.locator('[data-preview-finish]')).toHaveAttribute('data-preview-finish', 'default')
  await settings.getByLabel('Paint follows the wallpaper', { exact: true }).uncheck()
  await row.locator('label', { has: settings.locator('input[value="wallpaper-planet"]') }).click()
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'planet')
  await expect(settings.locator('[data-preview-finish]')).toHaveAttribute('data-preview-finish', 'default')
  // The Emotes tab tries nothing; its wallpapers draw the last live stream's emotes saved on this device, or the line says
  // how to get them; never stand-in faces.
  await row.getByRole('tab', { name: 'Emotes' }).click()
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'planet')
  await expect(row.locator('.pulse-wallpaper-source')).toHaveText('Open a live stream with Pulse and its emotes show here.')
  // Emote rain moves with chat: the preview offers Chat spike for it.
  await row.locator('label', { has: settings.locator('input[value="wallpaper-emoterain"]') }).click()
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'emoterain')
  // With none saved and an Emotes wallpaper worn, the sample says how to get them, once: not the library too.
  await expect(settings.locator('[data-supporter-sample] .pulse-wallpaper-sample-empty')).toHaveText('Open a live stream with Pulse and its emotes show here.')
  await expect(row.locator('.pulse-wallpaper-source')).toHaveCount(0)
  await expect(row).not.toContainText('stand-in')
  const spike = live.getByRole('button', { name: 'Chat spike' })
  await expect(spike).toHaveAttribute('title', 'Play a busy minute of chat on this wallpaper')
  await spike.click()
  await card.screenshot({ path: info.outputPath('settings-card-chat.png') })
  // Undo returns to Ringed planet; the Emotes tab hides it, so Night sky opens.
  await caption.getByRole('button', { name: 'Undo wallpaper', exact: true }).click()
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'planet')
  await expect(row.getByRole('tab', { name: 'Night sky' })).toHaveAttribute('aria-selected', 'true')
  await expect(spike).toHaveCount(0)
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
  const card = settings.locator(WALLPAPER_PART)
  await card.scrollIntoViewIfNeeded()
  // Pressing a picture tries it (Browsing ★A, 22 Dec).
  await card.locator('label', { has: settings.locator('input[value="wallpaper-aurora"]') }).click()
  await expect(card.locator('input[value="wallpaper-aurora"]')).toBeChecked()
  // A (1 Dec): the banner wears it, and one line under the banner says it is only here.
  await expect(settings.locator('.pulse-supporter-card[data-supporter-wallpaper="aurora"]')).toHaveCount(1)
  const line = settings.locator('.pulse-supporter-trying')
  // During early access nothing is locked, so there's no Trying line: the pick waits for Equip look.
  if (EARLY_ACCESS) await expect(line).toHaveCount(0)
  else {
    await expect(line).toContainText('Trying Aurora')
    await expect(line).toContainText("Only here. Your Twitch panel doesn't change.")
  }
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

test('the wallpaper library at phone width: the preview is a strip above two columns, names stay whole, and the line under the pictures holds Shuffle, Undo wallpaper and Off', async ({ extension, prepare }, info) => {
  await prepare()
  const settings = extension.page
  await settings.setViewportSize({ width: 390, height: 844 })
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  const card = settings.locator(WALLPAPER_PART)
  await card.scrollIntoViewIfNeeded()
  const row = card.locator('.pulse-wallpaper-library')
  // A (1 Dec): the banner starts on Swirling stars, so the library does too.
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'swirl')
  expect(await settings.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await expect(row.getByRole('tab', { name: 'All, 24 wallpapers' })).toHaveAttribute('aria-selected', 'true')
  // Two columns, with the preview a strip above them (Sample ★A, 22 Dec).
  const pictures = row.locator('.pulse-wallpaper-pic')
  expect(await columns(pictures, 4)).toBe(2)
  const live = row.locator('.pulse-wallpaper-aside')
  const strip = live.locator('.pulse-wallpaper-preview')
  const height = async () => Math.round((await strip.boundingBox())!.height)
  expect(await height()).toBe(112)
  // From the top of the library the strip sits above the tabs; scrolled, it stays pinned flush with the top of the page.
  await row.evaluate(library => library.scrollIntoView({ block: 'start' }))
  const liveBox = (await live.boundingBox())!
  expect(liveBox.y + liveBox.height).toBeLessThanOrEqual((await row.locator('.pulse-wallpaper-tabs').boundingBox())!.y + 1)
  const scroller = settings.locator('.pulse-sw-page')
  const pageTop = (await scroller.boundingBox())!.y
  await pictures.nth(10).scrollIntoViewIfNeeded()
  await expect.poll(async () => Math.round((await live.boundingBox())!.y - pageTop)).toBe(0)
  await expectWholeNames(row)
  await card.screenshot({ path: info.outputPath('settings-library-390-strip.png') })
  // Tapping the strip shows the whole preview, Hide cards with it; tapping again folds it back.
  await live.getByRole('button', { name: 'Show the whole live preview' }).click()
  const less = live.getByRole('button', { name: 'Show less of the live preview' })
  await expect(less).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(height).toBe(340)
  await expect(live.getByRole('button', { name: 'Hide cards' })).toBeVisible()
  await card.screenshot({ path: info.outputPath('settings-library-390-open.png') })
  await less.click()
  await expect.poll(height).toBe(112)
  await expect(live.getByRole('button', { name: 'Hide cards' })).toBeHidden()

  // The tabs by keyboard: an arrow key moves to the next and shows it, and tries nothing.
  await row.getByRole('tab', { name: 'All, 24 wallpapers' }).focus()
  await settings.keyboard.press('ArrowRight')
  const emotes = row.getByRole('tab', { name: 'Emotes' })
  await expect(emotes).toHaveAttribute('aria-selected', 'true')
  await expect(emotes).toBeFocused()
  await expect(pictures).toHaveCount(5)
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'swirl')
  // No emote wallpaper worn and none saved: the line says how to get them.
  await expect(row.locator('.pulse-wallpaper-source')).toHaveText('Open a live stream with Pulse and its emotes show here.')
  await row.locator('label', { has: settings.locator('input[value="wallpaper-ereel"]') }).click()
  const caption = row.locator('[data-wallpaper-caption]')
  const undo = caption.getByRole('button', { name: 'Undo wallpaper', exact: true })
  const shuffle = caption.getByRole('button', { name: 'Shuffle' })
  await expect(caption.locator('p')).toHaveText("Emote reel This stream's emotes on a strip of film, the top one's light falling down the panel")
  await expect(undo).toHaveAttribute('title', 'Back to Swirling stars')
  // With none saved, the sample says how to get emotes, once.
  await expect(settings.locator('[data-supporter-sample] .pulse-wallpaper-sample-empty')).toBeVisible()
  await expect(row.locator('.pulse-wallpaper-source')).toHaveCount(0)
  await row.locator('label', { has: settings.locator('input[value="wallpaper-eharbour"]') }).click()
  await expect(caption.locator('p')).toHaveText('Emote harbour Emotes as lights on a far shore, each reflected down the water in its own colour')
  await expect(undo).toHaveAttribute('title', 'Back to Emote reel')
  await expectWholeNames(row)
  await card.screenshot({ path: info.outputPath('settings-library-390-eharbour.png') })
  // Undo to a wallpaper the open tab hides: its own family opens, and focus stays on Undo, which still has
  // a step left (the banner's Swirling stars, A, 1 Dec).
  await row.getByRole('tab', { name: 'Paintings' }).click()
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'eharbour')
  await undo.focus()
  await settings.keyboard.press('Enter')
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'ereel')
  await expect(emotes).toHaveAttribute('aria-selected', 'true')
  await expect(undo).toBeFocused()
  await expect(undo).toHaveAttribute('title', 'Back to Swirling stars')
  // Arrow keys move through the pictures; they never reach Off.
  await row.locator('input[value="wallpaper-ereel"]').focus()
  for (let i = 0; i < 2; i++) await settings.keyboard.press('ArrowRight')
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'enight')
  await row.locator('label', { has: settings.locator('input[value="wallpaper-eharbour"]') }).click()
  await expect(shuffle).toBeVisible()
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
  await expect(row).toHaveAttribute('data-supporter-wallpaper', 'eharbour')
  await expect(off).toHaveAttribute('aria-pressed', 'false')
  // Nothing tried was saved.
  expect((await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('pulseWallpaper'))).pulseWallpaper).toBeUndefined()
})

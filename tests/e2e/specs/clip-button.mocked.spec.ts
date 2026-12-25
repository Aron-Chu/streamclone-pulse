import type { Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'

/**
 * Clip button board (picked 10 Dec 2026), at 340 px: the bar's Clip button
 * presses Twitch's own Clip control on the viewer's click and says only what it
 * did (1A, 1b, 2D, 3A, 4A); on the live panel the Hub is a row at the
 * chart's foot and Clip carries its word (1c-E).
 *
 * "Twitch's Clip button" here is a stand-in this spec adds to the mocked page.
 * Nothing presses a real Twitch control and nothing asks StreamPulse's live site.
 */
const SIDEBAR = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } as const

async function at340(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1200 })
  await waitForPulseRoot(page)
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')
    if (col) { col.style.width = '340px'; col.style.minWidth = '340px'; col.style.flex = 'none' }
  })
  return page.locator(`#${PULSE_ROOT_ID}`)
}

/** A stand-in for Twitch's player Clip button that counts its clicks on the page. */
async function fakeTwitchClip(page: Page, state: 'on' | 'disabled' | 'none') {
  await page.evaluate(state => {
    const w = window as unknown as { __clipClicks?: number }
    w.__clipClicks ??= 0
    document.querySelector('[data-a-target="player-clip-button"]')?.remove()
    if (state === 'none') return
    const button = document.createElement('button')
    button.setAttribute('data-a-target', 'player-clip-button')
    button.setAttribute('aria-label', 'Clip (alt+x)')
    button.style.cssText = 'position:absolute;right:8px;bottom:8px;opacity:0'
    if (state === 'disabled') button.disabled = true
    button.addEventListener('click', () => { w.__clipClicks = (w.__clipClicks ?? 0) + 1 })
    document.querySelector('#player')?.append(button)
  }, state)
}
const clipClicks = (page: Page) => page.evaluate(() => (window as unknown as { __clipClicks?: number }).__clipClicks ?? 0)

test('live panel: Clip carries its word, the logo opens the Hub, Momentsnip pops out, and a press says what it did', async ({ extension, prepare }) => {
  test.setTimeout(90_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: SIDEBAR })
  const page = await extension.context.newPage()
  await openTwitchChannel(page)
  const root = await at340(page)
  await fakeTwitchClip(page, 'on')
  // A second controls tree may have a layout box but no size. The real
  // button is still usable while the controls have faded out.
  await page.locator('[data-a-target="player-clip-button"]').evaluate(button => {
    button.setAttribute('aria-hidden', 'true')
    const copy = button.cloneNode() as HTMLButtonElement
    copy.style.cssText = 'position:absolute;width:0;height:0;padding:0;border:0;min-width:0;min-height:0;overflow:hidden'
    copy.onclick = () => { throw new Error('Pressed a collapsed player control') }
    button.before(copy)
  })

  const bar = root.locator('.pulse-action-bar')
  const clip = bar.getByRole('button', { name: 'Clip the last moment on Twitch', exact: true })
  await expect(clip).toBeVisible()
  await expect(clip.locator('span')).toBeVisible()
  await expect(clip).toHaveText('Clip')
  // The clapperboard is drawn by the stylesheet, 17 px, in the button's own colour.
  expect(await clip.evaluate(el => { const b = getComputedStyle(el, '::before'); return b.width === '17px' && b.height === '17px' && /svg/.test(b.maskImage || b.webkitMaskImage) })).toBe(true)
  await expect(clip).toHaveAttribute('title', 'Clip the last moment on Twitch · Alt+X')
  // The bar holds tools only; the logo and name at the top open the Hub.
  await expect(bar.locator('.pulse-analytics-hub-cta')).toHaveCount(0)
  const hub = root.locator('.pulse-brand-link')
  await expect(hub).toHaveAccessibleName(/^StreamPulse\s*Open the Hub$/)
  expect(await hub.evaluate(el => el.getBoundingClientRect().height >= 24 && el.scrollWidth <= el.clientWidth)).toBe(true)
  await expect(hub).toHaveAttribute('href', /\/analytics$/)
  await expect(hub).toHaveAttribute('target', '_blank')
  // One row: nothing in the bar wraps or spills at 340 px.
  expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height === 50)).toBe(true)

  // Momentsnip shows above Clip while the pointer is on either, stays inside the panel, and Escape puts it away.
  const snip = bar.locator('.pulse-snip')
  await expect(snip).toHaveCount(0)
  await clip.hover()
  await expect(snip).toHaveAttribute('href', 'https://momentsnip.com/')
  await expect(snip).toHaveAttribute('target', '_blank')
  await snip.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)))
  await snip.hover()
  await expect(snip).toBeVisible()
  const [snipBox, clipBox, panelBox] = [(await snip.boundingBox())!, (await clip.boundingBox())!, (await bar.boundingBox())!]
  expect(snipBox.y + snipBox.height).toBeLessThanOrEqual(clipBox.y + 1)
  expect(snipBox.x).toBeGreaterThanOrEqual(panelBox.x)
  expect(snipBox.x + snipBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width)
  await page.keyboard.press('Escape')
  await expect(snip).toHaveCount(0)

  const note = bar.locator('.pulse-clip-note')
  await expect(note).toBeHidden()
  await clip.click()
  await expect(note).toHaveText("Pressed Twitch's Clip button")
  await expect(note).toHaveAttribute('role', 'status')
  expect(await clipClicks(page)).toBe(1)
  await root.screenshot({ path: test.info().outputPath('clip-live-pressed-340.png'), animations: 'disabled' })
  // A second press inside five seconds is ignored and the note stays.
  await clip.click()
  await page.waitForTimeout(300)
  expect(await clipClicks(page)).toBe(1)
  await expect(note).toHaveText("Pressed Twitch's Clip button")
  // Keyboard: Enter presses it again once the five seconds are up, and the first note has cleared by then.
  await expect(note).toBeHidden({ timeout: 7_000 })
  await clip.focus()
  await page.keyboard.press('Enter')
  await expect(note).toHaveText("Pressed Twitch's Clip button")
  expect(await clipClicks(page)).toBe(2)
  await page.close()
})

test('a Twitch Clip button that is off is not pressed, and a missing one names the shortcut', async ({ extension, prepare }) => {
  test.setTimeout(90_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: SIDEBAR })
  const page = await extension.context.newPage()
  await openTwitchChannel(page)
  const root = await at340(page)
  const clip = root.getByRole('button', { name: 'Clip the last moment on Twitch', exact: true })
  const note = root.locator('.pulse-clip-note')

  await fakeTwitchClip(page, 'disabled')
  await clip.click()
  await expect(note).toHaveText("Twitch's Clip button is off here")
  await expect(note).toHaveClass(/pulse-note-warn/)
  expect(await clipClicks(page)).toBe(0)

  await fakeTwitchClip(page, 'none')
  await expect(note).toBeHidden({ timeout: 7_000 })
  await clip.click()
  await expect(note).toHaveText("Couldn't find Twitch's Clip button. Press Alt+X in the player.")
  // It asks the viewer to do something, so it stays past the five seconds.
  await page.waitForTimeout(5_600)
  await expect(note).toHaveText("Couldn't find Twitch's Clip button. Press Alt+X in the player.")
  expect(await clipClicks(page)).toBe(0)

  // Signed out, Twitch draws no Clip button and its top bar carries Log In: the line says to sign in.
  await page.evaluate(() => {
    const login = document.createElement('button')
    login.setAttribute('data-a-target', 'login-button')
    login.textContent = 'Log In'
    document.body.prepend(login)
  })
  await clip.click()
  await expect(note).toHaveText('Sign in to Twitch to clip')
  await expect(note).toHaveClass(/pulse-note-warn/)
  expect(await clipClicks(page)).toBe(0)
  await page.close()
})

test('replay: the same button, as an icon beside the Hub, presses Clip there too (4A)', async ({ extension, prepare }) => {
  test.setTimeout(90_000)
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: SIDEBAR })
  const page = await extension.context.newPage()
  await openTwitchVod(page)
  const root = await at340(page)
  await fakeTwitchClip(page, 'on')

  const bar = root.locator('.pulse-action-bar')
  const clip = bar.getByRole('button', { name: 'Clip the last moment on Twitch', exact: true })
  await expect(clip).toBeVisible()
  // Beside the Hub it is the icon alone, one square button.
  await expect(clip.locator('span')).toBeHidden()
  expect(await clip.evaluate(el => { const r = el.getBoundingClientRect(); return Math.round(r.width) === Math.round(r.height) })).toBe(true)
  await expect(clip).not.toHaveAttribute('aria-disabled', 'true')
  // A replay keeps the Hub button in the bar; the logo opens the Hub here too.
  await expect(bar.locator('.pulse-analytics-hub-cta')).toBeVisible()
  await expect(root.locator('.pulse-brand-link')).toHaveCount(1)
  expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)

  await clip.click()
  await expect(bar.locator('.pulse-clip-note')).toHaveText("Pressed Twitch's Clip button")
  expect(await clipClicks(page)).toBe(1)
  await root.screenshot({ path: test.info().outputPath('clip-replay-pressed-340.png'), animations: 'disabled' })
  await page.close()
})

test('offline channel: the button shows off, says why, and presses nothing (2D)', async ({ extension, prepare }) => {
  test.setTimeout(90_000)
  await prepare({ scenario: 'offline', twitchKind: 'offline', storage: SIDEBAR })
  const page = await extension.context.newPage()
  await openTwitchChannel(page)
  const root = await at340(page)
  await fakeTwitchClip(page, 'on')

  const clip = root.getByRole('button', { name: 'Clip the last moment on Twitch', exact: true })
  await expect(clip).toHaveAttribute('aria-disabled', 'true')
  await expect(root.locator('.pulse-clip-note')).toHaveText('No live stream to clip')
  await root.screenshot({ path: test.info().outputPath('clip-offline-340.png'), animations: 'disabled' })
  await clip.click({ force: true })
  await page.waitForTimeout(400)
  expect(await clipClicks(page)).toBe(0)
  await expect(root.locator('.pulse-clip-note')).toHaveText('No live stream to clip')
  await page.close()
})

test("Pulse centers its editor through viewport resizes and leaves Alt+X and the player alone", async ({ extension, prepare }) => {
  test.setTimeout(90_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: SIDEBAR })
  const page = await extension.context.newPage()
  await openTwitchChannel(page)
  const root = await at340(page)
  await page.setViewportSize({ width: 1000, height: 900 })
  await fakeTwitchClip(page, 'on')
  await page.evaluate(() => {
    // Even a high editor z-index cannot escape a lower stacking context.
    const layer = document.createElement('div')
    layer.style.cssText = 'position:relative;z-index:1'
    layer.innerHTML = '<div role="dialog" style="position:fixed;left:20px;top:30px">Preferences</div>'
    document.body.append(layer)
    const open = () => setTimeout(() => {
      const editor = document.createElement('div')
      editor.className = 'react-draggable'
      editor.style.cssText = 'position:fixed;left:0;top:0;transform:translate(114px,118px);width:740px;height:750px;background:#18181b;color:white;box-sizing:border-box'
      editor.innerHTML = 'Create Clip<input placeholder="Add a title (required)"><button style="position:absolute;bottom:10px;right:10px">Close</button>'
      editor.querySelector('button')!.onclick = () => editor.remove()
      layer.append(editor)
    }, 150)
    document.querySelector('[data-a-target="player-clip-button"]')!.addEventListener('click', open)
    document.addEventListener('keydown', event => { if (event.altKey && event.code === 'KeyX') open() })
  })
  const editor = page.locator('.react-draggable')
  // The fixed overlay follows the resized chat column after layout settles. Linux keeps a
  // classic scrollbar beside the page, so the column ends at the visible width, not at 1000.
  const columnLeft = await page.evaluate(() => document.documentElement.clientWidth - 340)
  await expect.poll(async () => (await root.boundingBox())?.x).toBe(columnLeft)
  const panelBefore = await root.boundingBox()
  const finish = () => editor.evaluate(el => {
    const s = getComputedStyle(el)
    return [s.border, s.padding, s.backgroundColor, s.color]
  })
  let nativeFinish: string[] | undefined
  for (const trigger of ['shortcut', 'native', 'pulse']) {
    if (trigger === 'shortcut') await page.keyboard.press('Alt+x')
    else if (trigger === 'native') await page.locator('[data-a-target="player-clip-button"]').dispatchEvent('click')
    else await root.getByRole('button', { name: 'Clip the last moment on Twitch', exact: true }).click()
    if (trigger !== 'pulse') {
      await expect(editor).toBeVisible()
      // Long enough for a mistaken centering pass to have moved Twitch's editor.
      await page.waitForTimeout(300)
      expect(await editor.boundingBox()).toMatchObject({ x: 114, y: 118 })
      expect(await editor.getAttribute('popover')).toBeNull()
      nativeFinish = await finish()
      await editor.getByRole('button', { name: 'Close' }).dispatchEvent('click')
      await expect(editor).toHaveCount(0)
      continue
    }
    await expect(editor).toHaveAttribute('popover', 'manual')
    expect(await finish()).toEqual(nativeFinish)
    const box = (await editor.boundingBox())!
    expect(box.x + box.width / 2).toBeCloseTo(500, 0)
    expect(box.y + box.height / 2).toBeCloseTo(450, 0)
    expect(box.x + box.width).toBeGreaterThan(panelBefore!.x)
    expect(await root.boundingBox()).toEqual(panelBefore)
    expect(await page.getByText('Preferences', { exact: true }).boundingBox()).toMatchObject({ x: 20, y: 30 })
    await editor.locator('input').fill('Synthetic clip')
    // Twitch can replace the original drag transform after the viewport
    // resizes. A fixed correction alone leaves the editor 151 px off centre.
    await page.setViewportSize({ width: 1062, height: 1106 })
    await editor.evaluate(el => { el.style.transform = 'translate(265px,145px)' })
    await expect.poll(async () => {
      const b = (await editor.boundingBox())!
      return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]
    }).toEqual([531, 553])
    await expect(editor.locator('input')).toHaveValue('Synthetic clip')
    await editor.getByRole('button', { name: 'Close' }).click({ trial: true })
    await page.setViewportSize({ width: 1000, height: 900 })
    await editor.evaluate(el => { el.style.transform = 'translate(114px,118px)' })
    await expect.poll(() => editor.boundingBox()).toEqual(box)
    await editor.evaluate(el => { el.style.transform = 'translate(144px,118px)' })
    await page.waitForTimeout(250)
    expect((await editor.boundingBox())!.x).toBeCloseTo(box.x + 30, 0)
    await page.screenshot({ path: test.info().outputPath(`clip-editor-${trigger}.png`), animations: 'disabled' })
    // This control is directly over Pulse. Playwright checks hit testing.
    await editor.getByRole('button', { name: 'Close' }).click()
    await expect(editor).toHaveCount(0)
  }
  expect(await clipClicks(page)).toBe(2)
  await page.close()
})

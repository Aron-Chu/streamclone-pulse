import { writeFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'

/**
 * The panel's look (29 Dec): Floating glass for everyone, black with a glass bar over what scrolls under it, and
 * Stream light by choice, the same panel over the colours on screen.
 */

/** Where to keep the pictures (<name>.png). */
const SHOTS = process.env.PULSE_LOOK_SHOTS
const shot = (name: string) => SHOTS ? { path: `${SHOTS}/${name}.png` } : {}

/** Puts a moving picture in the player: bright sky, a warm figure and dark ground, or plain white. */
async function playPicture(page: Page, kind: 'scene' | 'white'): Promise<void> {
  await page.evaluate(async kind => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
    const c = canvas.getContext('2d')!
    const draw = (): void => {
      if (kind === 'white') { c.fillStyle = '#fff'; c.fillRect(0, 0, 640, 360) } else {
        const sky = c.createLinearGradient(0, 0, 640, 360)
        sky.addColorStop(0, '#2fb7ff'); sky.addColorStop(.45, '#ff8b3d'); sky.addColorStop(1, '#6b1fd1')
        c.fillStyle = sky; c.fillRect(0, 0, 640, 360)
        c.fillStyle = '#ffd34d'; c.fillRect(260, 60, 120, 180)
        c.fillStyle = '#12301c'; c.fillRect(0, 280, 640, 80)
      }
    }
    draw()
    setInterval(draw, 200)
    const video = document.querySelector('video') ?? document.body.appendChild(document.createElement('video'))
    video.muted = true
    video.srcObject = canvas.captureStream(10)
    await video.play()
  }, kind)
}

/** What the device asks for; Windows with its transparency effects off asks for less. */
async function device(page: Page, asks: { motion?: 'reduce'; transparency?: 'reduce' } = {}): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-reduced-motion', value: asks.motion ?? 'no-preference' },
    { name: 'prefers-reduced-transparency', value: asks.transparency ?? 'no-preference' },
  ] })
}

const PLACE = { storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } } as const

/** Every line of text on top in `part` that is under WCAG AA on the pixels behind it, as "ratio text". */
async function lowContrast(page: Page, part: Locator): Promise<string[]> {
  await page.mouse.move(2, 2)
  await page.waitForTimeout(500)
  const texts = await part.evaluate(el => {
    const frame = el.getBoundingClientRect()
    const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const found: Array<{ text: string; ink: number[]; box: number[]; floor: number }> = []
    while (walker.nextNode()) {
      const node = walker.currentNode
      const parent = node.parentElement!
      if (!node.textContent!.trim() || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || parent.closest('svg, :disabled, [aria-disabled="true"]')) continue
      // Read out only, or a name or line in its own colours (Settings > Chat shows each one as it looks in chat).
      if (getComputedStyle(parent).clip !== 'auto' || parent.closest('.text-fragment, .sp-fx')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const box = range.getBoundingClientRect()
      const [x, y, w, h] = [box.left - frame.left, box.top - frame.top, box.width, box.height].map(Math.round) as [number, number, number, number]
      if (w < 4 || h < 6 || x < 0 || y < 0 || x + w > frame.width || y + h > frame.height) continue
      // Only text that is on top at its middle: the bottom bar covers what scrolls under it.
      const top = (el.getRootNode() as ShadowRoot).elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      if (!top || !(parent.contains(top) || top.contains(parent))) continue
      const style = getComputedStyle(parent)
      probe.clearRect(0, 0, 1, 1)
      probe.fillStyle = style.color
      probe.fillRect(0, 0, 1, 1)
      const size = parseFloat(style.fontSize)
      found.push({ text: `"${node.textContent!.trim().slice(0, 30)}" .${parent.className}`, ink: [...probe.getImageData(0, 0, 1, 1).data], box: [x, y, w, h], floor: size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5 })
    }
    const blank = document.createElement('style')
    blank.id = 'no-text'
    // A link's underline is its own ink, not the ground behind it.
    blank.textContent = '*, *::before, *::after { -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; text-shadow: none !important; }'
    el.getRootNode().appendChild(blank)
    return found
  })
  const png = await part.screenshot()
  await part.evaluate(el => (el.getRootNode() as ShadowRoot).getElementById('no-text')!.remove())
  expect(texts.length).toBeGreaterThan(8)
  return page.evaluate(async ([base64, texts]) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: 'image/png' }))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const light = (rgb: ArrayLike<number>) => [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => { const v = rgb[i]! / 255; return sum + part * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) }, 0)
    return texts.flatMap(({ text, ink, box, floor }) => {
      const { data } = context.getImageData(box[0]!, box[1]!, box[2]!, box[3]!)
      const alpha = ink[3]! / 255
      const ratios: number[] = []
      for (let i = 0; i < data.length; i += 4) {
        const under = [data[i]!, data[i + 1]!, data[i + 2]!]
        const own = light(under.map((v, c) => ink[c]! * alpha + v * (1 - alpha)))
        const ground = light(under)
        ratios.push((Math.max(own, ground) + 0.05) / (Math.min(own, ground) + 0.05))
      }
      // The hardest twentieth of the ground, so one bright line behind a word counts.
      const ratio = ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 20)]!
      return ratio < floor ? [`${ratio.toFixed(2)} ${text}`] : []
    })
  }, [png.toString('base64'), texts] as const)
}

for (const width of [1440, 390]) test(`pictures at ${width}`, async ({ extension, prepare }) => {
  await prepare(PLACE)
  const page = extension.page
  await page.setViewportSize({ width, height: 844 })
  await device(page)
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await playPicture(page, 'scene')
  const root = page.locator('#streamclone-pulse-root')
  await expect(root.locator('.pulse-moments-island')).toBeVisible()
  await expect.poll(() => root.locator('.pulse-action-bar').evaluate(el => getComputedStyle(el, '::before').backdropFilter)).toContain('url(')
  await page.mouse.move(2, 2)
  await page.screenshot(shot(`black-${width}`))
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ panelLook: 'light' }))
  await expect(root).toHaveAttribute('data-look', 'light')
  await page.waitForTimeout(600)
  await page.screenshot(shot(`light-${width}`))
  await root.locator('.pulse-panel-body').evaluate(el => { el.scrollTop = 260 })
  await page.waitForTimeout(400)
  await page.screenshot(shot(`light-scrolled-${width}`))
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ panelLook: null }))
  await expect(root).not.toHaveAttribute('data-look')
  await page.waitForTimeout(300)
  await page.screenshot(shot(`black-scrolled-${width}`))
})

// Windows at 125% with its transparency effects off, as many PCs are set: a look that is right only at 100% with
// every effect on isn't what people see. Kept for a side by side with the board.
test('pictures at 125% with less transparency', async ({ extension, prepare }) => {
  test.skip(!SHOTS, 'only takes pictures')
  await prepare(PLACE)
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ themePreference: 'white' }))
  const page = extension.page
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false })
  await device(page, { transparency: 'reduce' })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await playPicture(page, 'scene')
  const root = page.locator('#streamclone-pulse-root')
  await expect(root.locator('.pulse-moments-island')).toBeVisible()
  await page.mouse.move(2, 2)
  for (const look of [undefined, 'floating', 'light'] as const) {
    if (look) await extension.serviceWorker.evaluate(value => chrome.storage.sync.set({ panelLook: value }), look)
    await (look ? expect(root).toHaveAttribute('data-look', look) : expect(root).not.toHaveAttribute('data-look'))
    await root.locator('.pulse-panel-body').evaluate(el => { el.scrollTop = 150 })
    await page.waitForTimeout(700)
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(`${SHOTS}/pc-${look ?? 'default'}.png`, Buffer.from(data, 'base64'))
  }
  await root.getByRole('button', { name: 'Open settings' }).click()
  await expect(root.locator('#pulse-sw')).toBeVisible()
  await page.waitForTimeout(700)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${SHOTS}/pc-settings.png`, Buffer.from(data, 'base64'))
})

test('the bar is glass by default, solid for less transparency until a look is picked, and leaves the last card clear', async ({ extension, prepare }) => {
  await prepare(PLACE)
  const page = extension.page
  await device(page, { transparency: 'reduce' })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  const bar = root.locator('.pulse-action-bar')
  const glass = () => bar.evaluate(el => getComputedStyle(el, '::before').backdropFilter)
  await expect(root.locator('.pulse-moments-island')).toBeVisible()
  await expect(root).not.toHaveAttribute('data-look')
  await expect.poll(glass).toBe('none')
  // Asked for in Settings, it is drawn whatever the computer says.
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ panelLook: 'floating' }))
  await expect(root).toHaveAttribute('data-look', 'floating')
  await expect.poll(glass).toMatch(/blur|url/)
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.remove('panelLook'))
  await device(page)
  await expect(root).not.toHaveAttribute('data-look')
  await expect.poll(glass).toContain('url(')
  // At the end of the scroll nothing is left under the bar.
  const gap = await root.locator('.pulse-panel-body').evaluate(el => {
    el.scrollTop = el.scrollHeight
    const cards = [...el.querySelectorAll('.pulse-workspace :is(.pulse-section-card, .pulse-clips-section)')].map(card => card.getBoundingClientRect().bottom)
    return el.parentElement!.querySelector('.pulse-action-bar')!.getBoundingClientRect().top - Math.max(...cards)
  })
  expect(gap).toBeGreaterThanOrEqual(8)
  // No outline on a card.
  await expect(root.locator('.pulse-section-card').first()).toHaveCSS('border-top-width', '0px')
})

test('Stream light waits for a picture, holds still for less motion, and gives way to a wallpaper', async ({ extension, prepare }) => {
  await prepare(PLACE)
  await linkDevice(extension.serviceWorker)
  await serveMembership(extension.context, () => supporterBody('active', 2))
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ panelLook: 'light' }))
  const page = extension.page
  await device(page, { motion: 'reduce' })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  const field = root.locator('canvas.pulse-field')
  // Nothing on screen to read yet: plain black, never an empty glow.
  await expect(root).toHaveAttribute('data-look', 'floating')
  await expect(field).toBeHidden()
  await playPicture(page, 'scene')
  await expect(root).toHaveAttribute('data-look', 'light')
  await expect(field).toBeVisible()
  await expect(page.locator('#streamclone-pulse-tabs')).toHaveAttribute('data-look', 'light')
  // Less motion: the colours step, they never drift.
  const colours = () => field.evaluate((el: HTMLCanvasElement) => [...el.getContext('2d')!.getImageData(0, 0, 12, 20).data].join())
  const first = await colours()
  await page.waitForTimeout(700)
  expect(await colours()).toBe(first)
  // A wallpaper covers it.
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ panelLook: null, pulseWallpaper: { key: 'aurora', seed: 1, scrim: 78 } }))
  await expect(root.locator('.pulse-personal-panel')).toHaveAttribute('data-wallpaper', 'shown')
  await expect(root).not.toHaveAttribute('data-look')
  await expect(field).toBeHidden()
})

for (const kind of ['live', 'offline', 'vod'] as const) test(`${kind} text stays at AA in both looks, over a bright picture`, async ({ extension, prepare }) => {
  await prepare({ ...PLACE, scenario: kind === 'offline' ? 'offline' : 'live-ready', twitchKind: kind })
  const page = extension.page
  await device(page)
  // Tall enough to show every card at once.
  await page.setViewportSize({ width: 1440, height: 2400 })
  await page.goto(kind === 'vod' ? 'https://www.twitch.tv/videos/2806037629' : 'https://www.twitch.tv/fixturechan')
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  const panel = root.locator('.pulse-personal-panel')
  await expect(root.getByText('Top moments', { exact: true })).toBeVisible()
  await playPicture(page, 'white')
  await root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)').first().click()
  await page.waitForTimeout(500)
  if (SHOTS) await panel.screenshot(shot(`aa-${kind}-black`))
  expect.soft(await lowContrast(page, panel), 'Floating glass').toEqual([])
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ panelLook: 'light' }))
  await expect(root).toHaveAttribute('data-look', 'light')
  if (SHOTS) await panel.screenshot(shot(`aa-${kind}-light`))
  expect.soft(await lowContrast(page, panel), 'Stream light').toEqual([])
})

test('Settings text stays at AA over a white stream, on every tab', async ({ extension, prepare }) => {
  await prepare(PLACE)
  const page = extension.page
  await page.setViewportSize({ width: 1440, height: 900 })
  await device(page)
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await playPicture(page, 'white')
  await page.addStyleTag({ content: 'body, main, video { background: #fff !important; }' })
  const root = page.locator('#streamclone-pulse-root')
  await root.getByRole('button', { name: 'Open settings' }).click()
  const window = root.locator('#pulse-sw')
  await expect(window).toBeVisible()
  for (const id of ['panel', 'chart', 'watch', 'chat', 'privacy', 'updates']) {
    await window.locator(`[data-sw-section="${id}"]`).click()
    expect.soft(await lowContrast(page, window), id).toEqual([])
  }
  if (SHOTS) await page.screenshot(shot('aa-settings-white'))
})

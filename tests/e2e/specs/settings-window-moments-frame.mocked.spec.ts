import type { BrowserContext, Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'

// Board settings-roomy, A-lite: My Moments is our own page (window-frame/),
// framed inside the Settings window on Twitch's tab. Signed out, so every
// save here stays on this browser: no account routes.

const PANEL = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } as const

/** One save on this browser, made the way the StreamPulse page makes one. */
async function seedSave(context: BrowserContext, extensionId: string, title: string) {
  const options = await context.newPage()
  await options.goto(`chrome-extension://${extensionId}/options/index.html#moments`)
  const saved = await options.evaluate(async name => {
    const loaded = await chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'load' })
    const reference = { id: 'clutch-round', channel: 'fixturechan', title: name, vodId: '2806037629', offsetSeconds: 100, availability: 'unresolved' }
    const result = await chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'mutate', scope: loaded.snapshot.scope, command: { kind: 'save', reference } })
    return result?.type === 'MY_MOMENTS' && !!result.snapshot
  }, title)
  expect(saved).toBe(true)
  await options.close()
}

/** Keys Twitch's page would hear: its player listens on its window. */
async function listen(page: Page) {
  await page.evaluate(() => {
    const heard: string[] = []
    ;(window as unknown as { __heard: string[] }).__heard = heard
    for (const type of ['keydown', 'keyup', 'keypress']) window.addEventListener(type, event => { heard.push(`${type}:${(event as KeyboardEvent).key}`) })
  })
  return () => page.evaluate(() => (window as unknown as { __heard: string[] }).__heard.splice(0))
}

test('My Moments opens framed in the window, on this channel; notes typed there stay there, and Esc in it closes the window', async ({ extension, prepare }, info) => {
  test.setTimeout(45_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: PANEL })
  await seedSave(extension.context, extension.extensionId, 'Clutch round')
  const page = extension.page
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const heard = await listen(page)
  const root = page.locator('#streamclone-pulse-root')
  const gear = root.getByRole('button', { name: 'Open settings', exact: true })
  await gear.click()
  const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
  await win.getByRole('tab', { name: 'My Moments' }).click()

  // Our page, by the address the manifest's dynamic URL gives the content script.
  const holder = win.locator('iframe.pulse-sw-frame')
  await expect(holder).toBeVisible()
  const src = (await holder.getAttribute('src'))!
  expect(src).toMatch(/\/window-frame\/index\.html#this:fixturechan$/)
  expect(src, 'framed by its dynamic URL, not the extension id').not.toContain(extension.extensionId)
  const frame = win.frameLocator('iframe.pulse-sw-frame')
  await expect(frame.getByRole('heading', { name: 'My Moments', level: 3 })).toBeVisible()
  await expect(frame.getByRole('radio', { name: 'This channel' })).toHaveAttribute('aria-checked', 'true')
  const more = frame.getByRole('button', { name: 'More for Clutch round' })
  await expect(more).toBeVisible()
  // The frame fills the pane: nothing of the window's own page scrolls behind it.
  const pane = (await win.locator('.pulse-sw-page').boundingBox())!
  const box = (await holder.boundingBox())!
  expect(Math.abs(box.width - pane.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(box.height - pane.height)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: info.outputPath('settings-window-my-moments.png'), animations: 'disabled' })

  // A note typed in the frame: Twitch's page hears none of it.
  await more.click()
  await frame.getByRole('button', { name: 'Note', exact: true }).click()
  const note = frame.getByRole('textbox', { name: 'Note · Clutch round' })
  await expect(note).toBeFocused()
  await page.keyboard.type('fmkt/ late clutch')
  await expect(note).toHaveValue('fmkt/ late clutch')
  expect(await heard()).toEqual([])
  await frame.getByRole('button', { name: 'Save note' }).click()
  await expect(frame.getByRole('status')).toHaveText('Note saved.')
  await expect(more).toBeFocused()

  // The close message counts only from our frame: Twitch's page posting it does nothing.
  await page.evaluate(() => window.postMessage('streampulse-window-frame-close', '*'))
  await page.evaluate(() => new Promise(done => setTimeout(done, 100)))
  await expect(win).toBeVisible()

  // Esc in the frame, with no menu or note open, closes the window back to the gear.
  await page.keyboard.press('Escape')
  await expect(win).toBeHidden()
  await expect(gear).toHaveAttribute('aria-expanded', 'false')
  await expect(gear).toBeFocused()
  expect((await heard()).filter(key => !key.endsWith(':Escape'))).toEqual([])

  // The note was kept: cards don't show note text, so the StreamPulse page finds it by search.
  const options = await extension.context.newPage()
  await options.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  await options.getByRole('searchbox', { name: 'Search moments' }).fill('late clutch')
  await expect(options.getByText('Clutch round').first()).toBeVisible()
  await options.close()
})

test('Twitch’s page can’t load the framed page at the extension’s own address', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: PANEL })
  const page = extension.page
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const probe = async (path: string) => {
    const url = `chrome-extension://${extension.extensionId}/${path}`
    const id = `probe-${path.replace(/\W/g, '-')}`
    await page.evaluate(([address, name]) => new Promise<void>(done => {
      const iframe = document.createElement('iframe')
      iframe.id = name!
      iframe.addEventListener('load', () => done(), { once: true })
      iframe.src = address!
      document.body.append(iframe)
    }), [url, id])
    const frame = await (await page.locator(`#${id}`).elementHandle())!.contentFrame()
    return frame?.url() ?? ''
  }
  // The control: a resource listed without use_dynamic_url loads at the extension id.
  expect(await probe('content/shadow.css')).toContain('content/shadow.css')
  // The framed page is listed with use_dynamic_url, so its static address fails.
  expect(await probe('window-frame/index.html')).not.toContain('window-frame/index.html')
})

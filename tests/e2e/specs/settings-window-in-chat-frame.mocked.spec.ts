import path from 'node:path'
import type { Frame, Page, TestInfo } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { linkDevice, supporterBody } from '../helpers/supporterMembership.ts'

/** A PULSE_EXTENSION_TWITCH_SIGNIN=tester or public build has the Twitch check (as chat-badges.mocked.spec.ts). */
const TWITCH_CHECK = process.env.PULSE_EXTENSION_TWITCH_SIGNIN === 'tester' || process.env.PULSE_EXTENSION_TWITCH_SIGNIN === 'public'

// Board widgets-clip round 2, 7A: In chat is our own page (window-frame/in-chat.html),
// framed in the Settings window on Twitch's tab beside Your look. Its line is drawn by
// chat's own code, and turning Seen in chat on first asks the browser (IntersectionObserver
// v2) whether the frame is fully in view and uncovered. Nothing here reaches Twitch:
// the API is mocked, the Twitch window is stubbed in the worker, and the frame's own
// "on" is answered in the frame.

const API = 'https://api.streampulse.stream'
const PANEL = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } as const
/** PULSE_IN_CHAT_EVIDENCE_DIR names a folder for the screenshots; otherwise the test's own output. */
const shot = (info: TestInfo, name: string) => process.env.PULSE_IN_CHAT_EVIDENCE_DIR ? path.join(process.env.PULSE_IN_CHAT_EVIDENCE_DIR, name) : info.outputPath(name)

/** What the browser's v2 observer reports for a page, as the guard asks it. */
const v2 = (frame: Frame) => frame.evaluate(() => new Promise<{ isVisible?: boolean; ratio: number }>(resolve => {
  const observer = new IntersectionObserver(entries => {
    const entry = entries[entries.length - 1] as IntersectionObserverEntry & { isVisible?: boolean }
    observer.disconnect()
    resolve({ isVisible: entry.isVisible, ratio: entry.intersectionRatio })
  }, { threshold: [1], trackVisibility: true, delay: 100 } as IntersectionObserverInit)
  observer.observe(document.documentElement)
}))

/** Twitch's page lays a see-through decoy over everything, top layer included, that clicks pass through. */
const decoy = (page: Page, on: boolean) => page.evaluate(show => {
  let element = document.getElementById('decoy')
  if (!show) { element?.remove(); return }
  element = document.createElement('div')
  element.id = 'decoy'
  element.setAttribute('popover', 'manual')
  element.style.cssText = 'position:fixed;inset:0;margin:0;padding:0;border:0;width:100vw;height:100vh;max-width:none;max-height:none;background:rgba(255,255,255,0.02);pointer-events:none'
  document.body.append(element)
  ;(element as HTMLElement & { showPopover: () => void }).showPopover()
}, on)

async function framePage(page: Page, file: string): Promise<Frame> {
  await expect.poll(() => page.frames().some(frame => frame.url().endsWith(`/window-frame/${file}`))).toBe(true)
  return page.frames().find(frame => frame.url().endsWith(`/window-frame/${file}`))!
}

test('In chat: framed beside Your look, your line by chat’s code, and turning on refused while Twitch’s page covers the frame', async ({ extension, prepare }, info) => {
  test.setTimeout(60_000)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: PANEL })
  await linkDevice(extension.serviceWorker)
  await extension.context.route(`${API}/v1/billing/supporter`, route => route.fulfill({
    json: { ...supporterBody('active', 7, { enabled: true, finish: 'halo' }), accountKind: 'twitch', chatBadge: { available: true, state: 'off', login: 'my_login' } },
  }))
  const offs: unknown[] = []
  await extension.context.route(`${API}/v1/billing/badge`, route => { offs.push(route.request().postDataJSON()); return route.fulfill({ json: { status: 'off' } }) })
  // Nothing may open Twitch's window here.
  await extension.serviceWorker.evaluate(() => {
    chrome.identity.launchWebAuthFlow = (async () => { throw new Error('no Twitch in this test') }) as typeof chrome.identity.launchWebAuthFlow
  })

  const page = extension.page
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
  await expect(win).toBeVisible()

  // In chat follows Your look, in its group, tagged New.
  const tabs = win.getByRole('tab')
  await expect(tabs.nth(0)).toHaveAttribute('data-sw-section', 'supporter')
  await expect(tabs.nth(1)).toHaveAttribute('data-sw-section', 'in-chat')
  await expect(tabs.nth(1)).toHaveText(/^In chat\s*New$/)
  await expect(tabs.nth(2)).toHaveAttribute('data-sw-section', 'panel')
  await tabs.nth(1).click()

  // Our page, by the manifest's dynamic URL.
  const holder = win.locator('iframe.pulse-sw-frame')
  await expect(holder).toBeVisible()
  const src = (await holder.getAttribute('src'))!
  expect(src).toMatch(/\/window-frame\/in-chat\.html$/)
  expect(src, 'framed by its dynamic URL, not the extension id').not.toContain(extension.extensionId)
  const view = win.frameLocator('iframe.pulse-sw-frame')
  await expect(view.getByRole('heading', { name: 'In chat', level: 3, exact: true })).toBeVisible()
  // Your line: two lines around yours; yours wears chat's own crest and paint.
  const lines = view.locator('[data-in-chat-line] > .chat-line__message')
  await expect(lines).toHaveCount(3)
  await expect(lines.nth(2)).toHaveAttribute('data-a-user', 'my_login')
  await expect(lines.nth(2).locator('.sp-cb-crest')).toBeVisible()
  await expect(lines.nth(0).locator('.sp-cb-crest')).toHaveCount(0)
  const card = view.locator('.pulse-chat-badge')
  await expect(card).toHaveAttribute('data-chat-badge-state', 'off')
  await expect(view.getByText('Show my crest in chat')).toBeVisible()
  await expect(view.getByText('Public · Off')).toBeVisible()

  // The browser itself reports the frame fully in view and uncovered.
  const frame = await framePage(page, 'in-chat.html')
  await expect.poll(async () => (await v2(frame)).isVisible).toBe(true)
  expect((await v2(frame)).ratio).toBeGreaterThanOrEqual(0.99)
  await page.screenshot({ path: shot(info, 'in-chat-tab.png'), animations: 'disabled' })

  // What the frame asks the worker; its own "on" is answered here, so no Twitch check starts.
  await frame.evaluate(() => {
    const sent: unknown[] = []
    ;(window as unknown as { __sent: unknown[] }).__sent = sent
    const real = chrome.runtime.sendMessage.bind(chrome.runtime) as (message: unknown) => Promise<unknown>
    ;(window as unknown as { __real: typeof real }).__real = real
    ;(chrome.runtime as unknown as { sendMessage: (message: { type?: string; action?: string }) => Promise<unknown> }).sendMessage = async message => {
      sent.push(message)
      if (message?.type === 'SUPPORTER_CHAT_BADGE' && message.action === 'on') return { type: 'SUPPORTER_CHAT_BADGE', ok: true, listReceived: true, keysPinned: true, own: 'on', login: 'my_login' }
      return real(message)
    }
  })
  const ons = () => frame.evaluate(() => (window as unknown as { __sent: Array<{ type?: string; action?: string }> }).__sent.filter(message => message.type === 'SUPPORTER_CHAT_BADGE' && message.action === 'on').length)

  // Covered: the browser says so, and the press sends nothing.
  await decoy(page, true)
  await expect.poll(async () => (await v2(frame)).isVisible).toBe(false)
  await view.getByRole('button', { name: 'Review and turn on' }).click()
  await view.getByRole('button', { name: 'Continue with Twitch and turn on' }).click()
  await expect(view.getByRole('alert')).toHaveText(/couldn’t confirm this window is fully in view/)
  await expect(view.getByRole('button', { name: 'Open the StreamPulse page' })).toBeVisible()
  expect(await ons()).toBe(0)
  await page.screenshot({ path: shot(info, 'in-chat-refused.png'), animations: 'disabled' })

  // Uncovered, and in view for a moment: the same press goes through.
  await decoy(page, false)
  await expect.poll(async () => (await v2(frame)).isVisible).toBe(true)
  await page.waitForTimeout(800)
  await view.getByRole('button', { name: 'Continue with Twitch and turn on' }).click()
  await expect.poll(ons).toBe(1)
  await expect(view.getByText('Public · Pending')).toBeVisible()

  // The worker itself: an on from this frame asks Twitch to show its approve page (force_verify), even for an app it already approved.
  const starts: unknown[] = []
  await extension.context.route(`${API}/v1/account/auth/twitch/start-device`, route => { starts.push(route.request().postDataJSON()); return route.fulfill({ status: 503, json: { error: 'unavailable' } }) })
  const realOn = await frame.evaluate(() => (window as unknown as { __real: (message: unknown) => Promise<unknown> }).__real({ type: 'SUPPORTER_CHAT_BADGE', action: 'on' }))
  if (TWITCH_CHECK) expect(starts).toEqual([expect.objectContaining({ purpose: 'badge', mode: 'interactive', forceVerify: true })])
  else {
    // A build without the Twitch check refuses before it, so nothing reaches Twitch.
    expect(realOn).toMatchObject({ type: 'SUPPORTER_CHAT_BADGE', ok: false, error: 'unavailable' })
    expect(starts).toEqual([])
  }

  // The worker itself: Seen in chat's off passes from this frame; its on is refused from the Supporter frame.
  const off = await frame.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_CHAT_BADGE', action: 'off' }))
  expect(off).toMatchObject({ type: 'SUPPORTER_CHAT_BADGE' })
  expect(offs).toHaveLength(1)
  await win.locator('[role="tab"][data-sw-section="supporter"]').click()
  const supporter = await framePage(page, 'supporter.html')
  expect(await supporter.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_CHAT_BADGE', action: 'on' }))).toEqual({ error: 'unauthorized_sender' })
  expect(await supporter.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_CHAT_BADGE', action: 'off' }))).toEqual({ error: 'unauthorized_sender' })
  expect(offs).toHaveLength(1)
})

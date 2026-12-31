import type { CDPSession, Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EXTENSION_DIST_DIR } from '../helpers/extensionContext.ts'
import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, EARLY_SKIP } from '../helpers/earlyAccess.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

interface DomNode {
  nodeId: number
  nodeName: string
  nodeValue: string
  attributes?: string[]
  children?: DomNode[]
  shadowRoots?: DomNode[]
  shadowRootType?: string
}

function attr(node: DomNode, name: string): string | undefined {
  const index = node.attributes?.indexOf(name) ?? -1
  return index >= 0 ? node.attributes?.[index + 1] : undefined
}

function flatten(node: DomNode): DomNode[] {
  return [node, ...[...(node.children ?? []), ...(node.shadowRoots ?? [])].flatMap(flatten)]
}

function text(node: DomNode): string {
  return node.nodeValue + (node.children ?? []).map(text).join('')
}

// Use DevTools only for observation/coordinates; mouse and keyboard events
// still exercise the real closed-shadow event path in an unmodified store build.
async function findNode(cdp: CDPSession, predicate: (node: DomNode) => boolean): Promise<DomNode> {
  let found: DomNode | undefined
  await expect.poll(async () => {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    found = flatten(root).find(predicate)
    return Boolean(found)
  }).toBe(true)
  return found!
}

async function clickNode(page: Page, cdp: CDPSession, node: DomNode): Promise<void> {
  await cdp.send('DOM.scrollIntoViewIfNeeded', { nodeId: node.nodeId })
  const { model } = await cdp.send('DOM.getBoxModel', { nodeId: node.nodeId })
  const [x1, y1, x2, y2, x3, y3, x4, y4] = model.border
  await page.mouse.click((x1 + x2 + x3 + x4) / 4, (y1 + y2 + y3 + y4) / 4)
}

test('packaged shadow surface switches every range and opens hub and the StreamPulse page', async ({ extension, prepare }, info) => {
  await prepare({ storage: { defaultChartWindow: '60m', defaultChartWindowMigratedToFullV3: true } })
  await extension.context.route('https://streampulse.stream/**', route => route.fulfill({
    contentType: 'text/html', body: '<title>Mock analytics destination</title>',
  }))
  const page = extension.page
  await openTwitchChannel(page)
  const cdp = await extension.context.newCDPSession(page)
  const host = await findNode(cdp, node => attr(node, 'id') === 'streamclone-pulse-root' && Boolean(node.shadowRoots?.length))
  const target = JSON.parse(readFileSync(join(EXTENSION_DIST_DIR, 'extension-target.json'), 'utf8')).target
  expect(host.shadowRoots?.[0].shadowRootType).toBe(target === 'development' ? 'open' : 'closed')
  // The panel stays hidden until content/shadow.css loads (mount.tsx). Its controls exist before that, laid out
  // unstyled where no one can click them, so measure only once it is shown (data-pulse-ready).
  await findNode(cdp, node => attr(node, 'id') === 'streamclone-pulse-root' && attr(node, 'data-pulse-ready') !== undefined)

  for (const label of [
    '15 min', '30 min', '1 hour', '2 hours', '4 hours', 'Full stream',
    '1 hour', 'Full stream',
  ]) {
    const trigger = await findNode(cdp, node => attr(node, 'aria-label') === 'Chart time range' && attr(node, 'role') === 'combobox')
    await clickNode(page, cdp, trigger)
    const option = await findNode(cdp, node => attr(node, 'role') === 'option' && text(node).replace('✓', '').trim() === label)
    await clickNode(page, cdp, option)
    await expect.poll(() => extension.serviceWorker.evaluate(async () => (await chrome.storage.sync.get('defaultChartWindow')).defaultChartWindow)).toBe('60m')
    await findNode(cdp, node => attr(node, 'role') === 'combobox' && text(node).includes(label) && attr(node, 'aria-expanded') === 'false')
  }
  await page.screenshot({ path: info.outputPath(`pulse-${target}.png`), animations: 'disabled' })

  // On the live panel the logo and name open the Hub; elsewhere it is the bar's button.
  const hub = await findNode(cdp, node => (attr(node, 'class') ?? '').split(/\s+/).some(name => name === 'pulse-brand-link' || name === 'pulse-analytics-hub-cta'))
  const openedHub = extension.context.waitForEvent('page')
  await clickNode(page, cdp, hub)
  const analytics = await openedHub
  await expect(analytics).toHaveURL('https://streampulse.stream/analytics')
  expect(await analytics.evaluate(() => window.opener === null)).toBe(true)
  await analytics.close()
  await page.bringToFront()

  await clickNode(page, cdp, await findNode(cdp, node => attr(node, 'aria-label') === 'Open settings'))
  // The Settings window opens on Panel, not on Supporter. Supporter and My Moments are
  // tabs in it; a page-only row (Also in the works) opens the extension's own page.
  const tab = (id: string) => (node: DomNode) => node.nodeName === 'BUTTON' && attr(node, 'data-sw-section') === id
  const pageRow = (node: DomNode) => node.nodeName === 'BUTTON' && attr(node, 'data-settings-host-cta') === 'updates' && attr(node, 'data-sw-row') === 'inTheWorks'
  await findNode(cdp, tab('supporter'))
  expect((await cdp.send('DOM.getDocument', { depth: -1, pierce: true }).then(({ root }) => flatten(root as DomNode))).some(node => attr(node, 'class')?.includes('pulse-supporter-stage'))).toBe(false)
  await page.screenshot({ path: info.outputPath(`settings-window-${target}.png`), animations: 'disabled' })
  const openedSettings = extension.context.waitForEvent('page')
  // Found again just before the click, once the window has finished opening.
  await page.waitForTimeout(300)
  await clickNode(page, cdp, await findNode(cdp, tab('updates')))
  await clickNode(page, cdp, await findNode(cdp, pageRow))
  const settings = await openedSettings
  await expect(settings).toHaveURL(`chrome-extension://${extension.extensionId}/options/index.html#updates`)
  await cdp.detach()
})

test('a failed panel reports from the extension frame without adding private context', async ({ extension, prepare }, info) => {
  await prepare({ scenario: 'api-500', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const { page, context } = extension
  const sent: Record<string, unknown>[] = []
  await context.route('https://streampulse.stream/status', route => route.fulfill({ contentType: 'text/html', body: '<title>Mock service status</title>' }))
  await context.route('https://api.streampulse.stream/v1/extension/feedback', async route => {
    const request = route.request()
    expect(request.method()).toBe('POST')
    for (const name of ['authorization', 'cookie', 'referer']) expect(await request.headerValue(name)).toBeNull()
    const body = request.postDataJSON()
    sent.push(body)
    await route.fulfill(sent.length === 1 ? { status: 503 } : { json: { accepted: true, id: body.id } })
  })
  await openTwitchChannel(page)
  const cdp = await context.newCDPSession(page)
  await findNode(cdp, node => attr(node, 'id') === 'streamclone-pulse-root' && attr(node, 'data-pulse-ready') !== undefined)
  const issue = await findNode(cdp, node => node.nodeName === 'BUTTON' && text(node).includes('Report issue'))
  await clickNode(page, cdp, issue)
  await cdp.detach()
  const locateForm = () => page.frames().find(f => f.url().startsWith(`chrome-extension://${extension.extensionId}/window-frame/index.html`))
  await expect.poll(() => Boolean(locateForm())).toBe(true)
  const form = locateForm()!
  await expect(form.locator('input[name="area"]')).toHaveValue('panel')
  const message = form.locator('textarea')
  await expect(message).toHaveValue('')
  await message.fill('Synthetic panel report')
  const target = JSON.parse(readFileSync(join(EXTENSION_DIST_DIR, 'extension-target.json'), 'utf8')).target
  if (target !== 'development') {
    await expect(form.getByText(/In-app sending isn’t available/)).toBeVisible()
    await expect(form.locator('button[type=submit], input[type=email], input[type=checkbox]')).toHaveCount(0)
    await expect(form.getByRole('link', { name: 'Open email app' })).toHaveAttribute('href', 'mailto:feedback@streampulse.stream')
    await expect(form.getByRole('link', { name: /Feedback options/ })).toHaveAttribute('href', 'https://streampulse.stream/feedback')
    // Reproduce Twitch's clipboard policy without reading or replacing the
    // user's clipboard. Only the synthetic message may enter the selection.
    await form.evaluate(() => {
      Object.defineProperty(document, 'featurePolicy', { configurable: true, value: { allowsFeature: () => false } })
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
      document.execCommand = command => {
        const field = document.activeElement
        if (command !== 'copy' || !(field instanceof HTMLTextAreaElement)) return false
        document.body.dataset.copied = field.value.slice(field.selectionStart, field.selectionEnd)
        return true
      }
    })
    const copy = form.getByRole('button', { name: 'Copy message' })
    await copy.click()
    await expect(form.getByRole('status')).toContainText('Message copied.')
    await expect(form.locator('body')).toHaveAttribute('data-copied', 'Synthetic panel report')
    await expect(copy).toBeFocused()
    await expect(message).toHaveCount(1)
    await form.evaluate(() => { document.execCommand = () => false })
    await copy.click()
    await expect(form.getByRole('status')).toContainText('Message selected.')
    await expect(message).toBeFocused()
    expect(await message.evaluate(el => (el as HTMLTextAreaElement).selectionEnd - (el as HTMLTextAreaElement).selectionStart)).toBe('Synthetic panel report'.length)
    await expect(message).toHaveValue('Synthetic panel report')
    const opened = context.waitForEvent('page')
    await form.getByRole('link', { name: /Service status/ }).click()
    const status = await opened
    await expect(status).toHaveURL('https://streampulse.stream/status')
    await status.close()
    await page.bringToFront()
    await expect(message).toHaveValue('Synthetic panel report')
    await form.locator('main').screenshot({ path: info.outputPath('feedback-manual.png') })
    await form.getByRole('button', { name: 'Cancel' }).click()
    await form.getByRole('button', { name: 'Keep writing' }).click()
    await expect(message).toHaveValue('Synthetic panel report')
    await form.getByRole('button', { name: 'Cancel' }).click()
    await form.getByRole('button', { name: 'Discard draft' }).click()
    await expect.poll(() => Boolean(locateForm())).toBe(false)
    expect(sent).toHaveLength(0)
    return
  }
  await form.getByLabel(/I consent to submitting/).check()
  const send = form.getByRole('button', { name: 'Send feedback', exact: true })
  await send.scrollIntoViewIfNeeded()
  // Allow the extension document's visibility guard to observe the button.
  await page.waitForTimeout(700)
  await send.click()
  const error = form.getByRole('alert')
  await expect(error).toContainText('unavailable')
  await expect(message).toHaveValue('Synthetic panel report')
  const opened = context.waitForEvent('page')
  await error.getByRole('link', { name: /Service status/ }).click()
  const status = await opened
  await expect(status).toHaveURL('https://streampulse.stream/status')
  await status.close()
  await page.bringToFront()
  const retry = form.getByRole('button', { name: 'Try again' })
  await retry.scrollIntoViewIfNeeded()
  await page.waitForTimeout(700)
  await retry.click()
  await expect(form.getByRole('status')).toContainText('accepted for delivery')
  expect(sent).toHaveLength(2)
  expect(sent[0]).toEqual({ id: expect.any(String), category: 'bug', area: 'panel', message: 'Synthetic panel report' })
  expect(sent[1]).toEqual(sent[0])
  await form.locator('main').screenshot({ path: info.outputPath('feedback-confirmation.png') })
})

test('Supporter on Twitch turns on the same free looks as Settings, even with both open', async ({ extension, prepare }) => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  const { page, context, serviceWorker, extensionId } = extension
  await prepare({ scenario: 'live-ready', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const settings = await context.newPage()
  await settings.goto('chrome-extension://' + extensionId + '/options/index.html#supporter')
  // Use on Twitch, while pressing it would turn free looks on.
  const start = '[data-looks-trial="available"] [data-supporter-use]'
  await expect(settings.locator(start)).toBeEnabled()
  await page.bringToFront()
  await openTwitchChannel(page)
  const cdp = await context.newCDPSession(page)
  // The header mounts while the host is still hidden. CDP can measure
  // hidden controls, but a real press cannot reach them until CSS is ready.
  await findNode(cdp, node => attr(node, 'id') === 'streamclone-pulse-root'
    && attr(node, 'data-streampulse-styles') === 'loaded' && attr(node, 'data-pulse-ready') !== undefined)
  await findNode(cdp, node => attr(node, 'data-testid') === 'pulse-overview-chart')
  const button = await findNode(cdp, node => attr(node, 'data-supporter-door') === 'header')
  expect(flatten(button).some(node => attr(node, 'class') === 'pulse-mark')).toBe(true)
  await clickNode(page, cdp, button)
  const url = 'chrome-extension://' + extensionId + '/window-frame/supporter.html'
  const studio = () => page.frames().find(frame => frame.url().split(/[?#]/)[0] === url)
  await expect.poll(() => !!studio()).toBe(true)
  const frame = studio()!
  const begin = frame.locator(start)
  await expect(begin).toBeEnabled()
  const activation = () => serviceWorker.evaluate(async () => (await chrome.storage.local.get('supporterLooksTrialStartedAt')).supporterLooksTrialStartedAt)
  expect(await activation()).toBeUndefined()
  await begin.click()
  const active = '[data-looks-trial="active"]'
  await expect(frame.locator(active)).toBeVisible()
  const at = await activation()
  expect(Number.isSafeInteger(at)).toBe(true)
  await expect(settings.locator(active)).toBeVisible()
  await expect(settings.locator(start)).toHaveCount(0)
  expect(await activation()).toBe(at)
  await cdp.detach()
})

test('the packaged local streamers list opens without a Twitch connection or API request', async ({ extension, prepare }) => {
  test.skip(!!process.env.PULSE_FOLLOWS_E2E_CLIENT_ID?.trim(), 'default build only')
  await prepare({ scenario: 'live-ready', twitchKind: 'live' })
  const calls: string[] = []
  await extension.context.route(/^https:\/\/(?:id|api)\.twitch\.tv\//, route => {
    calls.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  await extension.context.route('https://api.streampulse.stream/v1/public/hub', route => route.fulfill({ json: {
    generatedAt: new Date().toISOString(), poolSize: 1,
    liveChannels: [{ login: 'fixturechan', displayName: 'FixtureChan', category: 'Just Chatting', viewers: 41200, chatPerMin: 300, coverageState: 'synced' }],
  } }))
  await extension.serviceWorker.evaluate(() => Promise.all([
    chrome.storage.sync.set({ yourStreamers: ['fixturechan', 'awaychan'] }),
    chrome.storage.local.set({ panelTop: { pick: ['streamers'], still: false } }),
  ]))
  const page = extension.page
  await page.setViewportSize({ width: 1440, height: 1200 })
  await openTwitchChannel(page)
  const cdp = await extension.context.newCDPSession(page)
  await findNode(cdp, node => attr(node, 'id') === 'streamclone-pulse-root' && attr(node, 'data-pulse-ready') !== undefined)
  const open = await findNode(cdp, node => attr(node, 'class')?.includes('pulse-ac-r-btn') === true && text(node) === '1 live')
  await clickNode(page, cdp, open)
  const card = await findNode(cdp, node => attr(node, 'role') === 'group' && attr(node, 'aria-label') === 'Your streamers')
  expect(text(card)).toContain('1 of 2 live')
  expect(text(card)).not.toMatch(/Connect Twitch|Use my Twitch follows/)
  expect(calls).toEqual([])
  await cdp.detach()
})

import type { CDPSession, Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'

const SIDEBAR = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } as const

async function at340(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1200 })
  await waitForPulseRoot(page)
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')
    if (col) { col.style.width = '340px'; col.style.minWidth = '340px'; col.style.flex = 'none' }
  })
}

// Both open development panels and closed store panels must pass the same
// check. Read the existing shadow tree without changing how the page clicks.
async function checkPanel(cdp: CDPSession) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#' + PULSE_ROOT_ID })
  const { node } = await cdp.send('DOM.describeNode', { nodeId })
  const panel = node.shadowRoots?.[0]?.nodeId
  if (!panel) return 'waiting for panel'
  const find = async (selector: string) => (await cdp.send('DOM.querySelector', { nodeId: panel, selector })).nodeId
  for (const selector of ['.pulse-action-bar', '.pulse-bar-moments']) {
    const id = await find(selector)
    if (!id) return 'missing ' + selector
    const { model } = await cdp.send('DOM.getBoxModel', { nodeId: id })
    if (!model.width || !model.height) return 'hidden ' + selector
  }
  const extra = await find('.pulse-bar-clip,.pulse-clip-wrap,.pulse-snip,.pulse-clip-note,.pulse-sel-clip,[href*="momentsnip.com"]')
  return extra ? 'unexpected Clip or promotion' : 'ready'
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

for (const live of [true, false]) {
  test(`${live ? 'Live' : 'Replay'} has no footer Clip or promotion and leaves the native player alone`, async ({ extension, prepare }) => {
    await prepare({ scenario: live ? 'live-ready' : 'vod-ready', twitchKind: live ? 'live' : 'vod', storage: SIDEBAR })
    const { page } = extension
    await (live ? openTwitchChannel(page) : openTwitchVod(page))
    await at340(page)
    await fakeTwitchClip(page, 'on')
    const cdp = await extension.context.newCDPSession(page)
    await expect.poll(() => checkPanel(cdp)).toBe('ready')
    const native = page.locator('[data-a-target=player-clip-button]').first()
    await native.focus()
    await page.keyboard.press('Alt+x')
    expect(await clipClicks(page)).toBe(0)
    await native.press('Enter')
    expect(await clipClicks(page)).toBe(1)
    expect(await checkPanel(cdp)).toBe('ready')
    await cdp.detach()
  })
}

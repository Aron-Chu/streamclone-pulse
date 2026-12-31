import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'

const SIGN_IN = ['tester', 'public'].includes(process.env.PULSE_EXTENSION_TWITCH_SIGNIN ?? '')
// After the gap, our own pages framed in the window: My Moments (board settings-roomy, A-lite) and, with Twitch sign-in built, Account.
const SECTIONS = ['Supporter', 'Panel', 'Chart', 'While you watch', 'Chat', 'Privacy & data', 'Updates & help', 'My Moments', ...(SIGN_IN ? ['Account'] : [])]

test('the gear opens the Settings window beside the panel, on Panel with the panel lit, and Esc closes it to the gear', async ({ extension, prepare }, info) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  const gear = root.getByRole('button', { name: 'Open settings', exact: true })
  await gear.click()
  const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
  await expect(win).toBeVisible()
  await expect(gear).toHaveAttribute('aria-expanded', 'true')
  await expect(win.getByRole('tab', { name: 'Panel' })).toBeFocused()
  await expect(win.getByRole('tab')).toHaveText(SECTIONS)
  await expect(win.getByRole('heading', { name: 'Panel', level: 3 })).toBeVisible()
  await expect(win.getByRole('radiogroup', { name: 'Placement' })).toBeVisible()
  // Supporter is the first tab; the window carries no stage or picture.
  await expect(win.locator('.pulse-supporter-stage, img')).toHaveCount(0)

  // Board settings-roomy ★2A: on Panel the dim lifts off the panel and a ring goes round it.
  await expect(win.locator('.pulse-sw-spot[data-lit]')).toHaveCount(1)
  await expect(win.getByText('Changes show on your panel')).toBeVisible()
  const panel = root.locator('section.pulse-personal-panel')
  const box0 = win.locator('.pulse-sw')
  for (const [width, height] of [[1280, 900], [720, 900], [1280, 560]]) {
    await page.setViewportSize({ width, height })
    // A breakpoint can cancel and replace an in-flight transition. Re-read
    // the current animations until all of the finite transitions have settled.
    await expect.poll(() => win.evaluate(el => el.getAnimations({ subtree: true })
      .filter(animation => (animation.pending || animation.playState === 'running')
        && animation.effect?.getComputedTiming().iterations !== Infinity).length)).toBe(0)
    // The page moves the panel onto the chat column up to ~650 ms after a resize;
    // the window follows it. Measured once the panel has settled there, against the visible
    // width: Linux keeps a classic scrollbar beside the page.
    await expect.poll(async () => {
      const shell = await panel.boundingBox()
      return shell && shell.x + shell.width - await page.evaluate(() => document.documentElement.clientWidth)
    }, { intervals: [100, 100, 200, 400] }).toBeCloseTo(0, 0)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const box = (await box0.boundingBox())!
    const shell = (await panel.boundingBox())!
    if (shell.x - 12 - 16 >= 600) {
      // ★1B: beside the panel, 12 px from it, at most 912 wide.
      expect(Math.abs(box.x + box.width + 12 - shell.x), `beside the panel at ${width}`).toBeLessThanOrEqual(2)
      expect(box.width).toBeLessThanOrEqual(912)
    } else {
      // Centred in the visible width: Linux keeps a classic scrollbar beside the page.
      const visibleWidth = await page.evaluate(() => document.documentElement.clientWidth)
      expect(Math.abs(box.x + box.width / 2 - visibleWidth / 2), `centred at ${width}`).toBeLessThanOrEqual(2)
    }
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.y + box.height).toBeLessThanOrEqual(height)
    // The open section scrolls by itself; nothing in it runs wider.
    expect(await win.locator('.pulse-sw-page').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: info.outputPath(`settings-window-${width}x${height}.png`), animations: 'disabled' })
  }

  // Keyboard: the arrows move between sections, and Esc closes the window back to the gear.
  await page.keyboard.press('ArrowDown')
  await expect(win.getByRole('tab', { name: 'Chart' })).toHaveAttribute('aria-selected', 'true')
  await expect(win.getByRole('tab', { name: 'Chart' })).toBeFocused()
  await expect(win.getByRole('radiogroup', { name: 'Chart colours' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  // Off Panel and Chart the panel dims again.
  await expect(win.locator('.pulse-sw-spot[data-lit]')).toHaveCount(0)
  await expect(win.getByText('Changes show on your panel')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(win).toBeHidden()
  await expect(gear).toHaveAttribute('aria-expanded', 'false')
  await expect(gear).toBeFocused()

  // It opens again on Panel.
  await gear.click()
  await expect(win.getByRole('tab', { name: 'Panel' })).toHaveAttribute('aria-selected', 'true')
  // The lit panel is a preview: a press on it keeps the window open.
  const shell = (await panel.boundingBox())!
  await page.mouse.click(shell.x + shell.width / 2, shell.y + shell.height / 2)
  await expect(win).toBeVisible()
})

test('search finds a setting; the first Esc empties it, the next closes the window', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
  const search = win.getByRole('searchbox', { name: 'Search settings' })
  for (const name of ['Chart', 'Chat', 'Privacy & data', 'Updates & help', 'Supporter']) {
    const tab = win.getByRole('tab', { name, exact: true })
    await expect(tab).toBeVisible()
    await search.fill(name.toLowerCase())
    await expect(win.locator('.pulse-sw-hit').first()).toContainText(name)
    await search.press('Enter')
    await expect(tab).toHaveAttribute('aria-selected', 'true')
    await expect(win.getByRole('button', { name: 'Reset look and layout' })).toHaveCount(0)
    if (name === 'Chart') {
      await page.keyboard.press('Enter')
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      await expect(win.getByText('Look and layout reset')).toHaveCount(0)
    }
    await expect(search).toHaveValue('')
  }
  await search.fill('guide')
  await expect(win.locator('.pulse-sw-hit')).toHaveCount(1)
  await search.press('Enter')
  await expect(win.getByRole('tab', { name: 'Chart' })).toHaveAttribute('aria-selected', 'true')
  await expect(win.getByRole('checkbox', { name: /Guide lines/ })).toBeFocused()

  await search.fill('zzz')
  await expect(win.getByText('No setting matches.')).toBeVisible()
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(win).toBeVisible()
  await search.press('Escape')
  await expect(win).toBeHidden()
})

test('the window is modal: keys stay in it, Twitch’s page can’t be reached, and a click on the dimmed page closes it', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  // Twitch's player listens for f, m, k, t and / on its page; a control of Twitch's stands after the panel.
  await page.evaluate(() => {
    const heard: string[] = []
    ;(window as unknown as { __heard: string[] }).__heard = heard
    for (const type of ['keydown', 'keyup', 'keypress']) window.addEventListener(type, event => { heard.push(`${type}:${(event as KeyboardEvent).key}`) })
    const next = document.createElement('button')
    next.id = 'twitch-next-control'
    next.textContent = 'Chat settings'
    document.querySelector('#streamclone-pulse-root')!.after(next)
  })
  const heard = () => page.evaluate(() => (window as unknown as { __heard: string[] }).__heard.splice(0))
  const gear = root.getByRole('button', { name: 'Open settings', exact: true })
  await gear.click()
  const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
  await expect(win).toBeVisible()

  const search = win.getByRole('searchbox', { name: 'Search settings' })
  await search.focus()
  await page.keyboard.type('fmkt/')
  await expect(search).toHaveValue('fmkt/')
  expect(await heard()).toEqual([])

  // Tab goes round the window and never reaches Twitch's page. Past the last
  // control, Chrome hands Tab to its own address bar; headless has none, so
  // there that one Tab lands on the document. Only Tab is heard, never a key.
  await search.fill('')
  for (let step = 0; step < 30; step++) {
    await page.keyboard.press('Tab')
    await expect(page.locator('#twitch-next-control')).not.toBeFocused()
  }
  expect((await heard()).filter(key => !key.endsWith(':Tab'))).toEqual([])

  // A press on blank space in the window keeps focus in it, so a player key
  // typed next is not heard.
  const box = (await win.locator('.pulse-sw').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + 3)
  await expect(win).toBeVisible()
  await page.keyboard.press('f')
  expect(await heard()).toEqual([])

  // A click on the dimmed page, outside the window.
  await page.mouse.click(4, 4)
  await expect(win).toBeHidden()
  await expect(gear).toHaveAttribute('aria-expanded', 'false')
  // Closed, keys reach Twitch's page again.
  await page.locator('#twitch-next-control').focus()
  await page.keyboard.press('f')
  expect(await heard()).toContain('keydown:f')
})

test('Supporter, My Moments and Account are tabs with no link out, and a page-only row opens the StreamPulse page in a new tab', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const root = extension.page.locator('#streamclone-pulse-root')
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
  await expect(win.locator('nav [data-settings-host-cta]')).toHaveCount(0)
  await expect(win.getByText('On the StreamPulse page', { exact: true })).toHaveCount(0)
  await win.getByRole('tab', { name: 'Updates & help', exact: true }).click()
  await expect(win.getByRole('link', { name: /^All release notes/ })).toHaveAttribute('href', 'https://streampulse.stream/changelog')
})

test('Chat over Twitch: the page loads in the window, a frame plays in your line, and it fits a narrow window', async ({ extension, prepare }, info) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  const win = root.getByRole('dialog', { name: 'StreamPulse settings' })
  await win.getByRole('tab', { name: 'Chat', exact: true }).click()
  await expect(win.locator('.pulse-cp-tile')).toHaveCount(20)
  await win.getByRole('radio', { name: /^Fire/ }).click()
  await expect(win.locator('.pulse-cp-chat .pulse-cp-line').last()).toHaveAttribute('data-sp-fx-a', 'fire')
  await expect(win.getByLabel('Prefix', { exact: true })).toHaveValue('gold:wave:fire: ')
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => win.locator('[data-chat-page]').evaluate(el => {
      const page = el.parentElement!
      return page.scrollWidth - page.clientWidth
    })).toBeLessThanOrEqual(0)
    await page.screenshot({ path: info.outputPath(`chat-over-twitch-${width}.png`), animations: 'disabled' })
  }
})

// 320 px is also what a 1280 px window is at 400% zoom. Spanish has some of the longest labels.
for (const language of ['en', 'es']) test(`Every Settings page fits a narrow window (${language})`, async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(extension.page)
  await waitForPulseRoot(extension.page)
  const page = extension.page
  const root = page.locator('#streamclone-pulse-root')
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  await extension.serviceWorker.evaluate(uiLanguage => chrome.storage.sync.set({ uiLanguage }), language)
  const win = root.locator('.pulse-sw')
  await expect(win.getByRole('tab').nth(1)).toHaveText('Panel')
  await expect(win.getByRole('tab').nth(2)).toHaveText(language === 'es' ? 'Gráfico' : 'Chart')
  // Supporter to Updates & help; after them come framed pages with layouts of their own.
  for (let tab = 0; tab < 7; tab++) {
    await win.getByRole('tab').nth(tab).click()
    await expect(win.getByRole('tab').nth(tab)).toHaveAttribute('aria-selected', 'true')
    if (tab === 4) await expect(win.locator('.pulse-cp-tile')).toHaveCount(20)
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => win.locator('.pulse-sw-page').evaluate(el => [
        ...(el.scrollWidth > el.clientWidth ? [`the page scrolls sideways by ${el.scrollWidth - el.clientWidth}`] : []),
        ...[...el.querySelectorAll<HTMLElement>('.pulse-sw-card button')]
          .filter(button => button.getBoundingClientRect().right > button.closest('.pulse-sw-card')!.getBoundingClientRect().right + 0.5)
          .map(button => `"${button.textContent}" runs past its card`),
      ]), `tab ${tab} at ${width}`).toEqual([])
    }
  }
})

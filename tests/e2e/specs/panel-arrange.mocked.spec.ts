import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, assertNoUncaughtErrors, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/**
 * Glass islands W1, hold to move: the live panel's islands can be put in
 * another order, taken off and added back, by drag or by keyboard, and the
 * order is kept on this computer. Edit mode loads from content/panel-arrange.js.
 */

const ISLANDS = {
  now: '.pulse-now-island',
  chart: '.pulse-chart-island',
  moments: '.pulse-moments-island',
  clips: '.pulse-clips-section',
  streams: '.pulse-past-island',
} as const
type Island = keyof typeof ISLANDS

/** Where to keep the build's screenshots (2c-*.png); without it they're attached to the report. */
const SHOTS = process.env.PULSE_ARRANGE_SHOTS

async function shot(page: Page, root: Locator, name: string, info: { attach: (name: string, options: { body: Buffer; contentType: string }) => Promise<void> }): Promise<void> {
  const body = await root.locator('.pulse-shell').screenshot(SHOTS ? { path: `${SHOTS}/${name}` } : {})
  await info.attach(name, { body, contentType: 'image/png' })
}

/** The islands on screen, top first. */
async function order(root: Locator): Promise<Island[]> {
  return root.locator('.pulse-workspace').evaluate((workspace, islands) => Object.entries(islands)
    .map(([id, selector]) => ({ id, el: workspace.querySelector(`${selector}:not(.pulse-ar-ghost)`) }))
    .filter(({ el }) => el && el.getBoundingClientRect().height > 0)
    .sort((a, b) => a.el!.getBoundingClientRect().top - b.el!.getBoundingClientRect().top)
    .map(({ id }) => id), ISLANDS) as Promise<Island[]>
}

async function openPanel(page: Page): Promise<Locator> {
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator(`#${PULSE_ROOT_ID}`)
  await expect(root.locator(ISLANDS.chart)).toBeVisible()
  await expect(root.locator(ISLANDS.moments)).toBeVisible()
  return root
}

const live = (root: Locator) => root.locator('.pulse-ar-live')

test.describe('hold to move', () => {
  test.beforeEach(async ({ prepare }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
  })

  test('Arrange opens edit mode; Move up works from the keyboard and is announced; Stream activity has no remove button', async ({ extension, evidence }, info) => {
    const page = extension.page
    const root = await openPanel(page)
    const before = await order(root)
    expect(before.slice(0, 3)).toEqual(['now', 'chart', 'moments'])
    const arrange = root.getByRole('button', { name: 'Arrange the panel' })
    await expect(arrange).toBeVisible()
    // The Hub stays the bar's one filled button.
    await expect(root.locator('.pulse-action-bar .pulse-primary-btn')).toHaveCount(1)
    await arrange.click()
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toBeVisible()
    await expect(root.getByRole('button', { name: 'Done' })).toBeVisible()
    await expect(arrange).toBeHidden()
    await expect(root.getByRole('button', { name: 'Move Right now down' })).toBeFocused()
    await expect(root.getByRole('button', { name: 'Remove Stream activity' })).toHaveCount(0)
    await expect(root.getByRole('button', { name: 'Remove Top moments' })).toBeVisible()
    await expect(root.getByRole('button', { name: 'Move Right now up' })).toBeDisabled()
    await expect(live(root)).toHaveText('Editing the panel. Drag islands, or use Move up and Move down. Done to finish.')
    await page.waitForTimeout(400)
    await shot(page, root, '2c-edit.png', info)

    const up = root.getByRole('button', { name: 'Move Top moments up' })
    await up.focus()
    await page.keyboard.press('Enter')
    const shown = before.length
    await expect(live(root)).toHaveText(`Top moments moved to 2 of ${shown}`)
    await expect.poll(() => order(root)).toEqual(['now', 'moments', 'chart', ...before.slice(3)])
    await expect(up).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(live(root)).toHaveText(`Top moments moved to 1 of ${shown}`)
    await expect.poll(() => order(root)).toEqual(['moments', 'now', 'chart', ...before.slice(3)])
    // At the top, focus moves to the other arrow instead of falling to the page.
    await expect(root.getByRole('button', { name: 'Move Top moments down' })).toBeFocused()

    await root.getByRole('button', { name: 'Done' }).click()
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toHaveCount(0)
    await expect(arrange).toBeFocused()
    expect((await order(root)).slice(0, 3)).toEqual(['moments', 'now', 'chart'])

    // Kept on this computer: the same order after a reload, outside edit mode.
    await page.reload()
    await waitForPulseRoot(page)
    await expect(root.locator(ISLANDS.moments)).toBeVisible()
    await expect.poll(() => order(root)).toEqual(['moments', 'now', 'chart', ...before.slice(3)])
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toHaveCount(0)
    assertNoUncaughtErrors(evidence)
  })

  test('remove shrinks an island away; Undo takes focus and puts it back', async ({ extension, evidence }) => {
    const page = extension.page
    const root = await openPanel(page)
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await root.getByRole('button', { name: 'Remove Top moments' }).click()
    await expect(root.locator(ISLANDS.moments)).toBeHidden()
    await expect(live(root)).toHaveText('Top moments removed. Undo puts it back.')
    const undo = root.getByRole('button', { name: 'Undo' })
    await expect(undo).toBeFocused()
    await expect(root.locator('.pulse-ar-pill')).toContainText('Top moments removed')
    // Undo waits for the viewer, not a timer.
    await page.waitForTimeout(3_500)
    await expect(undo).toBeVisible()
    await undo.click()
    await expect(root.locator(ISLANDS.moments)).toBeVisible()
    await expect(live(root)).toHaveText('Top moments is back')
    await expect(undo).toHaveCount(0)
    expect((await order(root)).slice(0, 3)).toEqual(['now', 'chart', 'moments'])
    assertNoUncaughtErrors(evidence)
  })

  test('Done pressed in the same frame as Remove keeps the removal, saved; Undo before Done still puts it back', async ({ extension, evidence }) => {
    const page = extension.page
    const stored = () => extension.serviceWorker.evaluate(async () => (await chrome.storage.local.get('panelLayout')).panelLayout as { removed?: string[] } | undefined)
    const root = await openPanel(page)
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await expect(root.getByRole('button', { name: 'Remove Top clips' })).toBeVisible()
    // Both presses in one task: the shrink has only just begun when Done closes edit mode.
    await root.evaluate(host => {
      const doc = host.shadowRoot!
      doc.querySelector<HTMLButtonElement>('button[aria-label="Remove Top clips"]')!.click()
      doc.querySelector<HTMLButtonElement>('.pulse-ar-done')!.click()
    })
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toHaveCount(0)
    await expect(root.locator(ISLANDS.clips)).toBeHidden()
    await expect.poll(stored).toMatchObject({ removed: ['clips'] })
    // Still gone after a reload: the removal was saved.
    await page.reload()
    await waitForPulseRoot(page)
    await expect(root.locator(ISLANDS.chart)).toBeVisible()
    await expect(root.locator(ISLANDS.clips)).toBeHidden()

    // Undo pressed before Done puts it back, and that is what is saved.
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await root.getByRole('button', { name: 'Remove Top moments' }).click()
    const undo = root.getByRole('button', { name: 'Undo' })
    await expect(undo).toBeFocused()
    await expect.poll(stored).toMatchObject({ removed: ['clips', 'moments'] })
    await undo.click()
    await root.getByRole('button', { name: 'Done' }).click()
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toHaveCount(0)
    await expect(root.locator(ISLANDS.moments)).toBeVisible()
    await expect.poll(stored).toMatchObject({ removed: ['clips'] })
    assertNoUncaughtErrors(evidence)
  })

  test('Add widget opens a sheet of the removed islands; Add puts one back below Right now', async ({ extension, evidence }, info) => {
    const page = extension.page
    const root = await openPanel(page)
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await root.getByRole('button', { name: 'Remove Top moments' }).click()
    await expect(root.locator(ISLANDS.moments)).toBeHidden()
    await root.getByRole('button', { name: 'Add widget' }).click()
    const sheet = root.getByRole('dialog', { name: 'Add a widget' })
    await expect(sheet).toBeVisible()
    const add = sheet.getByRole('button', { name: 'Add Top moments' })
    await expect(add).toBeFocused()
    await expect(sheet.locator('.pulse-ar-card[data-on-panel]').first()).toContainText('On the panel')
    await expect(sheet.locator('.pulse-ar-prev')).toHaveCount(1)
    // No other widgets: only islands the panel already has.
    await expect(sheet.locator('.pulse-ar-card')).toHaveCount(5)
    await page.waitForTimeout(400)
    await shot(page, root, '2c-sheet.png', info)
    // While it is open the panel behind it is inert: nothing there takes focus or is read out.
    const behind = () => root.evaluate(host => {
      const doc = host.shadowRoot!
      return {
        panel: doc.querySelector('.pulse-workspace')!.closest('[inert]') !== null,
        bar: doc.querySelector('.pulse-action-bar')?.closest('[inert]') != null,
        sheet: doc.querySelector('[role="dialog"]')!.closest('[inert]') !== null,
        left: doc.querySelectorAll('.pulse-shell > [inert]').length,
      }
    })
    expect(await behind()).toMatchObject({ panel: true, bar: true, sheet: false })
    // Escape closes the sheet, wakes the panel and returns focus to Add widget.
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(root.getByRole('button', { name: 'Add widget' })).toBeFocused()
    expect(await behind().catch(() => null)).toBeNull()
    expect(await root.evaluate(host => host.shadowRoot!.querySelectorAll('.pulse-shell > [inert]').length)).toBe(0)
    // Close, and a press on the scrim, hand focus back the same way.
    await root.getByRole('button', { name: 'Add widget' }).click()
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(root.getByRole('button', { name: 'Add widget' })).toBeFocused()
    await root.getByRole('button', { name: 'Add widget' }).click()
    await root.locator('.pulse-ar-scrim').click({ position: { x: 4, y: 4 } })
    await expect(sheet).toHaveCount(0)
    await expect(root.getByRole('button', { name: 'Add widget' })).toBeFocused()
    expect(await root.evaluate(host => host.shadowRoot!.querySelectorAll('.pulse-shell > [inert]').length)).toBe(0)
    await root.getByRole('button', { name: 'Add widget' }).click()
    await sheet.getByRole('button', { name: 'Add Top moments' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(root.locator(ISLANDS.moments)).toBeVisible()
    await expect(live(root)).toHaveText('Top moments added below Right now')
    await expect.poll(async () => (await order(root)).slice(0, 3)).toEqual(['now', 'moments', 'chart'])
    // Reset puts the default order back, and the Undo pill puts the layout back (G3).
    await root.getByRole('button', { name: 'Reset' }).click()
    await expect(live(root)).toHaveText('Panel reset. Undo puts your layout back.')
    await expect.poll(async () => (await order(root)).slice(0, 3)).toEqual(['now', 'chart', 'moments'])
    await expect(root.locator('.pulse-ar-pill')).toContainText('Panel reset')
    await expect(root.locator('.pulse-ar-undo')).toBeFocused()
    await root.locator('.pulse-ar-undo').click()
    await expect(live(root)).toHaveText('Layout restored')
    await expect.poll(async () => (await order(root)).slice(0, 3)).toEqual(['now', 'moments', 'chart'])
    await expect(root.getByRole('button', { name: 'Reset' })).toBeFocused()
    // Reset on the default layout changes nothing, so it offers no Undo.
    await root.getByRole('button', { name: 'Reset' }).click()
    await root.getByRole('button', { name: 'Reset' }).click()
    await expect(live(root)).toHaveText('Panel reset')
    await expect(root.locator('.pulse-ar-undo')).toHaveCount(0)
    assertNoUncaughtErrors(evidence)
  })

  test('a 450 ms hold on an empty spot picks the island up; dragging it up moves it', async ({ extension, evidence }, info) => {
    const page = extension.page
    const root = await openPanel(page)
    const island = root.locator(ISLANDS.moments)
    await island.scrollIntoViewIfNeeded()
    const box = (await island.boundingBox())!
    // The island's own padding, clear of its title row's buttons.
    const x = box.x + 5
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForTimeout(250)
    await expect(island).toHaveClass(/pulse-ar-press/)
    await page.waitForTimeout(350)
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toBeVisible()
    await expect(root.locator('.pulse-ar-ghost')).toHaveCount(1)
    await expect(live(root)).toHaveText('Picked up Top moments')
    const chart = (await root.locator(ISLANDS.chart).boundingBox())!
    await page.mouse.move(x + 12, chart.y + 12, { steps: 12 })
    await page.waitForTimeout(320)
    await shot(page, root, '2c-drag.png', info)
    await page.mouse.up()
    await expect(root.locator('.pulse-ar-ghost')).toHaveCount(0)
    await expect(live(root)).toHaveText(/^Top moments dropped at 2 of \d$/)
    await expect.poll(async () => (await order(root)).slice(0, 3)).toEqual(['now', 'moments', 'chart'])
    assertNoUncaughtErrors(evidence)
  })

  test('at the narrowest sidebar the bar keeps every button inside it, with Arrange and in edit mode', async ({ extension }) => {
    const page = extension.page
    await page.setViewportSize({ width: 1440, height: 1200 })
    const root = await openPanel(page)
    await page.evaluate(() => {
      const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
      col.style.width = '218px'; col.style.minWidth = '218px'; col.style.flex = 'none'
      const layout = document.querySelector<HTMLElement>('[data-test-selector="chat-room-component-layout"]')
      if (layout) layout.style.minWidth = '0'
    })
    const bar = root.locator('.pulse-action-bar')
    const spill = () => bar.evaluate(el => {
      const box = el.getBoundingClientRect()
      return [...el.querySelectorAll('button, a')]
        .map(b => ({ name: (b.getAttribute('aria-label') || b.textContent || '').trim(), r: b.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && (r.left < box.left - 0.5 || r.right > box.right + 0.5))
        .map(({ name }) => name)
    })
    await expect.poll(() => bar.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBeLessThan(240)
    expect(await spill()).toEqual([])
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await expect(root.getByRole('button', { name: 'Done' })).toBeVisible()
    expect(await spill()).toEqual([])
  })

  test('a press that moves first is a scroll, and buttons in an island keep their clicks', async ({ extension }) => {
    const page = extension.page
    const root = await openPanel(page)
    const island = root.locator(ISLANDS.moments)
    await island.scrollIntoViewIfNeeded()
    const box = (await island.boundingBox())!
    await page.mouse.move(box.x + 5, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 5, box.y + box.height / 2 + 12, { steps: 3 })
    await page.waitForTimeout(600)
    await page.mouse.up()
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toHaveCount(0)
    const sort = island.locator('button').first()
    await sort.hover()
    await page.mouse.down()
    await page.waitForTimeout(600)
    await page.mouse.up()
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toHaveCount(0)
  })

  test('★G1: Change top opens the gallery under the top; a lone small one keeps the left half after Done; a hold on the top opens it', async ({ extension, evidence }, info) => {
    const page = extension.page
    const root = await openPanel(page)
    const top = root.locator('.pulse-top-box')
    await expect(top).toBeVisible()
    // Nothing saved: Chat right now on the left, Top emote now on the right (Aron, 2 Dec).
    await expect(top.locator('.pulse-top-two .pulse-top-half')).toHaveCount(2)
    await expect(top.locator('.pulse-tube-track')).toHaveCount(0)
    // The rest starts from the tube, as a saved pick.
    await extension.serviceWorker.evaluate(() => chrome.storage.local.set({ panelTop: { pick: ['tube'], still: false } }))
    await expect(top.locator('.pulse-tube[role="img"]')).toBeVisible()
    const gallery = root.getByRole('group', { name: 'Widgets for the top' })
    const body = root.locator('.pulse-panel-body')
    const scrolled = await body.evaluate(el => { el.scrollTop = 60; return el.scrollTop })
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    // From Arrange (as from an island) the gallery stays shut.
    const change = root.getByRole('button', { name: 'Change top' })
    await expect(change).toBeVisible()
    await expect(gallery).toHaveCount(0)
    // Nothing was held, so the panel does not scroll by what edit mode adds under the top.
    await page.waitForTimeout(200)
    expect(await body.evaluate(el => el.scrollTop)).toBe(scrolled)
    // Change top sits on the title line and covers none of it.
    const covered = await root.locator('.pulse-personal-banner').evaluate(banner => {
      const r = banner.querySelector('.pulse-top-chg')!.getBoundingClientRect()
      return [...banner.querySelectorAll('.pulse-banner-copy > :first-child > *')].filter(el => {
        const b = el.getBoundingClientRect()
        return b.width > 0 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top
      }).length
    })
    expect(covered).toBe(0)
    await change.click()
    await expect(gallery).toBeVisible()
    await expect(root.getByRole('button', { name: 'Hide widgets' })).toHaveAttribute('aria-expanded', 'true')
    await expect(gallery.locator('.pulse-top-tile')).toHaveCount(8)
    expect(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await gallery.getByRole('radio', { name: 'Small' }).click()
    await expect(gallery.locator('.pulse-top-tile')).toHaveCount(10)
    await gallery.getByRole('button', { name: 'Stream clock', exact: true }).click()
    await expect(gallery.getByRole('button', { name: 'Stream clock, in the left half. Press to remove' })).toHaveAttribute('aria-pressed', 'true')
    await expect(root.getByRole('button', { name: 'Right half, next small one goes here' })).toContainText('Add a small one')
    await root.locator('.pulse-panel-body').evaluate(el => { el.scrollTop = 0 })
    await page.waitForTimeout(300)
    await shot(page, root, '2c-top-gallery.png', info)

    await root.getByRole('button', { name: 'Done' }).click()
    await expect(gallery).toHaveCount(0)
    const halves = root.locator('.pulse-top-half')
    await expect(halves).toHaveCount(2)
    await expect(halves.nth(0)).not.toHaveText('')
    await expect(halves.nth(1)).toHaveText('')

    // A hold on the top opens edit mode with the gallery open, on the size on top now.
    const box = (await top.boundingBox())!
    await page.mouse.move(box.x + 20, box.y + box.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(600)
    await page.mouse.up()
    await expect(gallery).toBeVisible()
    await expect(gallery.locator('.pulse-top-tile')).toHaveCount(10)
    // Removing the last small one brings the tube back.
    await gallery.getByRole('button', { name: 'Stream clock, in the left half. Press to remove' }).click()
    await expect(top.locator('.pulse-tube[role="img"]')).toBeVisible()
    await root.getByRole('button', { name: 'Done' }).click()
    assertNoUncaughtErrors(evidence)
  })
})

import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, assertNoUncaughtErrors, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { TOP_SMALL, TOP_WIDE } from '../../../src/shared/topSlotContract.ts'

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

/** The Add sheet's extras (★I2-I6): they start removed, so a saved layout lists them first. */
const EXTRAS = ['usual', 'range', 'last', 'rising', 'calendar']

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
    // 1c-E (10 Dec): on the live panel the Hub is the row at the chart's foot, so the bar holds no filled button.
    await expect(root.locator('.pulse-action-bar .pulse-primary-btn')).toHaveCount(0)
    await expect(root.locator('.pulse-chart-hub')).toHaveCount(1)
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
    // Edit mode shrinks the islands, so each badge draws under 24 px; its press area still reaches 24 x 24.
    await root.locator(ISLANDS.moments).evaluate(el => el.scrollIntoView({ block: 'center' }))
    const reach = await root.evaluate(host => {
      const doc = host.shadowRoot!
      return [...doc.querySelectorAll<HTMLButtonElement>('.pulse-moments-island :is(.pulse-ar-rm, .pulse-ar-mv button)')].map(button => {
        const r = button.getBoundingClientRect()
        const x = r.left + r.width / 2
        const y = r.top + r.height / 2
        const edges = { top: [x, y - 12], bottom: [x, y + 12], left: [x - 12, y], right: [x + 12, y] }
        const misses = Object.entries(edges).flatMap(([side, [px, py]]) => {
          const hit = doc.elementFromPoint(px, py)
          return hit && button.contains(hit) ? [] : [`${side}: ${hit?.className || hit?.tagName}`]
        })
        return { name: button.getAttribute('aria-label'), drawn: Math.round(r.height), misses }
      })
    })
    expect(reach).toEqual([
      { name: 'Remove Top moments', drawn: 23, misses: [] },
      { name: 'Move Top moments up', drawn: 23, misses: [] },
      { name: 'Move Top moments down', drawn: 23, misses: [] },
    ])
    // Top clips' own buttons step aside, so the move arrows never sit on them (B3).
    await expect(root.locator('.pulse-clips-section .pulse-clips-controls')).toBeHidden()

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

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test('Past streams and Remove have clickable edges in a narrow panel with motion ' + reducedMotion, async ({ extension }) => {
      const { page } = extension
      await page.emulateMedia({ reducedMotion })
      const root = await openPanel(page)
      await page.locator('.channel-root__right-column').evaluate(el => {
        el.style.cssText += ';width:272px;min-width:272px;max-width:272px;flex:none'
      })
      const target = async (locator: Locator) => {
        await expect(locator).toBeVisible()
        return locator.evaluate(async el => {
          el.scrollIntoView({ block: 'center', behavior: 'instant' })
          await Promise.all(el.getAnimations().map(a => a.finished.catch(() => {})))
          // A narrower column and edit mode each move the panel for a few frames. Measure once it has held
          // still, or the press below lands where the button was.
          for (let y = NaN, still = 0; still < 6;) {
            await new Promise(requestAnimationFrame)
            const now = el.getBoundingClientRect().y
            if (now === y) still += 1
            else {
              still = 0
              el.scrollIntoView({ block: 'center', behavior: 'instant' })
              y = el.getBoundingClientRect().y
            }
          }
          const r = el.getBoundingClientRect()
          const host = el.getRootNode() as ShadowRoot
          const x = r.x + r.width / 2
          const y = r.y + r.height / 2
          // Arrange scales cards to .965 and extends the actual targets beyond their border.
          const hits = [[0, -12], [0, 12], [-12, 0], [12, 0]].map(([dx, dy]) => el.contains(host.elementFromPoint(x + dx, y + dy)))
          return { x, y, size: Math.min(r.width, r.height), hits }
        })
      }
      const header = root.locator('.pulse-pv-head')
      // The loading card and the loaded one each draw their own header button.
      await expect(header).not.toContainText('…')
      const head = await target(header)
      expect(head.size).toBeGreaterThanOrEqual(24)
      expect(head.hits).toEqual([true, true, true, true])
      await page.mouse.click(head.x, head.y - 11)
      await expect(header).toHaveAttribute('aria-expanded', 'false', { timeout: 1000 })
      await root.getByRole('button', { name: 'Arrange the panel' }).click()
      const minus = await target(root.getByRole('button', { name: 'Remove Right now' }))
      expect(minus.hits).toEqual([true, true, true, true])
      await page.mouse.click(minus.x, minus.y + 10)
      await expect(root.locator(ISLANDS.now)).toBeHidden({ timeout: 2000 })
      await root.getByRole('button', { name: 'Undo' }).click()
      await expect(root.locator(ISLANDS.now)).toBeVisible()
    })
  }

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
    await expect.poll(stored).toMatchObject({ removed: [...EXTRAS, 'clips'] })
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
    await expect.poll(stored).toMatchObject({ removed: [...EXTRAS, 'clips', 'moments'] })
    await undo.click()
    await root.getByRole('button', { name: 'Done' }).click()
    await expect(root.locator('.pulse-workspace[data-arranged="edit"]')).toHaveCount(0)
    await expect(root.locator(ISLANDS.moments)).toBeVisible()
    await expect.poll(stored).toMatchObject({ removed: [...EXTRAS, 'clips'] })
    assertNoUncaughtErrors(evidence)
  })

  test('the bar\'s Add to panel opens the sheet at its cards; Add puts one back below Stream activity (★1B, ★2B)', async ({ extension, evidence }, info) => {
    const page = extension.page
    const root = await openPanel(page)
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await root.getByRole('button', { name: 'Remove Top moments' }).click()
    await expect(root.locator(ISLANDS.moments)).toBeHidden()
    await root.getByRole('button', { name: 'Add to panel', exact: true }).click()
    const sheet = root.getByRole('dialog', { name: 'Add to panel' })
    await expect(sheet).toBeVisible()
    const add = sheet.getByRole('button', { name: 'Add Top moments' })
    await expect(add).toBeFocused()
    // One sheet for both places: the top's widgets first, then the cards.
    await expect(sheet.getByRole('group', { name: 'Top strip' })).toBeVisible()
    await expect(sheet.locator('.pulse-ar-shelf')).toHaveText(['Top strip 2 small or 1 wide', 'Cards land under the chart'])
    await expect(sheet.locator('.pulse-ar-card[data-on-panel]').first()).toContainText('On the panel')
    // Every card has a picture (★P1): an island, on the panel or removed, shows a copy of itself
    // without its edit controls; an extra never drawn yet shows a sketch.
    await expect(sheet.locator('.pulse-ar-card:not(:has(.pulse-ar-prev))')).toHaveCount(0)
    await expect(sheet.locator('.pulse-ar-card[data-on-panel] .pulse-ar-copy')).toHaveCount(await sheet.locator('.pulse-ar-card[data-on-panel]').count())
    await expect(sheet.locator('.pulse-ar-copy :is(.pulse-ar-rm, .pulse-ar-mv)').first()).toBeAttached()
    await expect(sheet.locator('.pulse-ar-copy :is(.pulse-ar-rm, .pulse-ar-mv):visible')).toHaveCount(0)
    // The panel's own five, plus the extras (★I2-I6). Will it last? only on battery,
    // which the page reads from the same device the panel does.
    const onBattery = await page.evaluate(async () => {
      const read = (navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean }> }).getBattery
      return read ? !(await read.call(navigator)).charging : false
    })
    await expect(sheet.locator('.pulse-ar-card')).toHaveCount(onBattery ? 10 : 9)
    for (const name of ['Versus usual', 'Chat range', 'Rising emotes', 'Stream calendar']) {
      await expect(sheet.getByRole('button', { name: `Add ${name}` })).toBeVisible()
    }
    await expect(sheet.getByRole('button', { name: 'Add Will it last?' })).toHaveCount(onBattery ? 1 : 0)
    await expect(sheet.locator('.pulse-ar-sk')).toHaveCount(onBattery ? 5 : 4)
    await expect(sheet.locator('.pulse-ar-size')).toHaveCount(0)
    await page.waitForTimeout(400)
    await shot(page, root, '2c-sheet.png', info)
    if (SHOTS) {
      // The cards already on the panel sit at the bottom, each with its picture.
      await sheet.locator('.pulse-ar-sheet-g').evaluate(grid => { grid.scrollTop = grid.scrollHeight })
      await shot(page, root, '2c-sheet-bottom.png', info)
      await sheet.locator('.pulse-ar-sheet-g').evaluate(grid => { grid.scrollTop = 0 })
    }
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
    // Escape closes the sheet, wakes the panel and returns focus to the bar's Add to panel.
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(root.getByRole('button', { name: 'Add to panel', exact: true })).toBeFocused()
    expect(await behind().catch(() => null)).toBeNull()
    expect(await root.evaluate(host => host.shadowRoot!.querySelectorAll('.pulse-shell > [inert]').length)).toBe(0)
    // Close, and a press on the scrim, hand focus back the same way.
    await root.getByRole('button', { name: 'Add to panel', exact: true }).click()
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(root.getByRole('button', { name: 'Add to panel', exact: true })).toBeFocused()
    await root.getByRole('button', { name: 'Add to panel', exact: true }).click()
    await root.locator('.pulse-ar-scrim').click({ position: { x: 4, y: 4 } })
    await expect(sheet).toHaveCount(0)
    await expect(root.getByRole('button', { name: 'Add to panel', exact: true })).toBeFocused()
    expect(await root.evaluate(host => host.shadowRoot!.querySelectorAll('.pulse-shell > [inert]').length)).toBe(0)
    await root.getByRole('button', { name: 'Add to panel', exact: true }).click()
    await sheet.getByRole('button', { name: 'Add Top moments' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(root.locator(ISLANDS.moments)).toBeVisible()
    await expect(live(root)).toHaveText('Top moments added below Stream activity')
    await expect.poll(async () => (await order(root)).slice(0, 3)).toEqual(['now', 'chart', 'moments'])
    // Reset puts the default order back, and the Undo pill puts the layout back (G3).
    await root.getByRole('button', { name: 'Move Top moments up' }).click()
    await expect.poll(async () => (await order(root)).slice(0, 3)).toEqual(['now', 'moments', 'chart'])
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

  test('an extra from Add to panel lands below Stream activity and stays after a reload (★2B)', async ({ extension, evidence }, info) => {
    const page = extension.page
    const stored = () => extension.serviceWorker.evaluate(async () => (await chrome.storage.local.get('panelLayout')).panelLayout as { order?: string[]; removed?: string[] } | undefined)
    const root = await openPanel(page)
    const calendar = root.locator('.pulse-calendar-island.pulse-x-island')
    // Off until added: the extras start removed.
    await expect(calendar).toHaveCount(0)
    await root.getByRole('button', { name: 'Arrange the panel' }).click()
    await root.getByRole('button', { name: 'Add to panel', exact: true }).click()
    const sheet = root.getByRole('dialog', { name: 'Add to panel' })
    await sheet.getByRole('button', { name: 'Add Stream calendar' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(live(root)).toHaveText('Stream calendar added below Stream activity')
    await expect(calendar).toBeVisible()
    const below = async () => root.evaluate(host => {
      const doc = host.shadowRoot!
      const top = (selector: string) => doc.querySelector(selector)!.getBoundingClientRect().top
      return top('.pulse-calendar-island') > top('.pulse-chart-island') && top('.pulse-calendar-island') < top('.pulse-moments-island')
    })
    await expect.poll(below).toBe(true)
    await root.getByRole('button', { name: 'Done' }).click()
    await expect.poll(async () => (await stored())?.removed ?? []).not.toContain('calendar')
    await page.waitForTimeout(400)
    await shot(page, root, '2c-calendar.png', info)
    // Kept on this computer.
    await page.reload()
    await waitForPulseRoot(page)
    await expect(calendar).toBeVisible()
    await expect.poll(below).toBe(true)
    assertNoUncaughtErrors(evidence)
  })

  test('a 450 ms hold on an empty spot picks the island up; dragging it up moves it', async ({ extension, evidence }, info) => {
    const page = extension.page
    // Keep both cards in view so the drag tests one swap, outside the 40 px auto-scroll zone.
    await page.setViewportSize({ width: 1440, height: 1400 })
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
    await page.mouse.move(x + 12, chart.y + chart.height / 3, { steps: 12 })
    await page.waitForTimeout(320)
    await shot(page, root, '2c-drag.png', info)
    await page.mouse.up()
    await expect(root.locator('.pulse-ar-ghost')).toHaveCount(0)
    await expect(live(root)).toHaveText(/^Top moments dropped at 2 of \d$/)
    await expect.poll(async () => (await order(root)).slice(0, 3)).toEqual(['now', 'moments', 'chart'])
    assertNoUncaughtErrors(evidence)
  })

  test('at the narrowest sidebar the bar keeps every button inside it, with Arrange and in edit mode, and so does edit mode up to 340 px', async ({ extension }) => {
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
    // Up to a 315 px sidebar the edit bar keeps the short form; from 316 px, "Add to panel" in full, all in the bar.
    for (const [width, more] of [[300, false], [316, true], [340, true]] as const) {
      await page.evaluate(width => {
        const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
        col.style.width = `${width}px`; col.style.minWidth = `${width}px`
      }, width)
      await expect(root.locator('.pulse-ar-more')).toBeVisible({ visible: more })
      expect(await spill(), `${width} px`).toEqual([])
    }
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

  test('★G1 + ★1B: Change top opens Add to panel at the top strip; a lone small one fills the row after Done (★W1); a hold on the top opens it', async ({ extension, evidence }, info) => {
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
    const gallery = root.getByRole('group', { name: 'Top strip' })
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
    await expect(change).toHaveAttribute('aria-haspopup', 'dialog')
    await expect(change).toHaveAttribute('aria-expanded', 'false')
    await change.click()
    const sheet = root.getByRole('dialog', { name: 'Add to panel' })
    await expect(sheet.getByRole('group', { name: 'Top strip' })).toBeVisible()
    await expect(change).toHaveAttribute('aria-expanded', 'true')
    // Its title is an h2; its shelves are h3s, and it opens with Top strip's in sight at the top. (2c-top-gallery.png
    // once lost it: a click that Playwright retried scrolled the sheet so the size switch sat at its top edge.)
    await expect(sheet.getByRole('heading', { level: 2, name: 'Add to panel' })).toBeVisible()
    const stripHead = sheet.getByRole('heading', { level: 3, name: /^Top strip/ })
    const inSight = () => stripHead.evaluate(head => {
      const grid = head.closest('.pulse-ar-sheet-g')!.getBoundingClientRect()
      const r = head.getBoundingClientRect()
      return r.height > 0 && r.top >= grid.top && r.bottom <= grid.bottom
    })
    expect(await inSight()).toBe(true)
    await expect(gallery.getByRole('radio', { name: 'Wide' })).toBeFocused()
    await expect(gallery.locator('.pulse-top-tile')).toHaveCount(TOP_WIDE.length)
    expect(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await gallery.getByRole('radio', { name: 'Small' }).click()
    await expect(gallery.locator('.pulse-top-tile')).toHaveCount(TOP_SMALL.length)
    await gallery.getByRole('button', { name: 'Peak viewers', exact: true }).click()
    await expect(gallery.getByRole('button', { name: 'Peak viewers, in the left half. Press to remove' })).toHaveAttribute('aria-pressed', 'true')
    await root.locator('.pulse-panel-body').evaluate(el => { el.scrollTop = 0 })
    await sheet.locator('.pulse-ar-sheet-g').evaluate(el => { el.scrollTop = 0 })
    await page.waitForTimeout(300)
    expect(await inSight()).toBe(true)
    await shot(page, root, '2c-top-gallery.png', info)
    // Escape closes the sheet and hands focus back to Change top.
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(change).toBeFocused()
    await expect(change).toHaveAttribute('aria-expanded', 'false')
    await expect(root.getByRole('button', { name: 'Right half, next small one goes here' })).toContainText('Add a small one')

    await root.getByRole('button', { name: 'Done' }).click()
    await expect(gallery).toHaveCount(0)
    // ★W1: the lone small one fills the row; no empty half is left beside it.
    await expect(root.locator('.pulse-top-half')).toHaveCount(0)
    await expect(root.locator('.pulse-top-face')).not.toHaveText('')

    // A hold on the top opens edit mode with the gallery open, on the size on top now.
    const box = (await top.boundingBox())!
    await page.mouse.move(box.x + 20, box.y + box.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(600)
    await page.mouse.up()
    await expect(sheet).toBeVisible()
    await expect(gallery).toBeVisible()
    await expect(gallery.locator('.pulse-top-tile')).toHaveCount(TOP_SMALL.length)
    // Removing the last small one brings the tube back.
    await gallery.getByRole('button', { name: 'Peak viewers, in the left half. Press to remove' }).click()
    await expect(top.locator('.pulse-tube[role="img"]')).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toHaveCount(0)
    await root.getByRole('button', { name: 'Done' }).click()
    assertNoUncaughtErrors(evidence)
  })
})

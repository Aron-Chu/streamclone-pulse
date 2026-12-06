import { test, expect, settle, outPath, logProbe } from './fixture.ts'
import { seedMyMoments, ONE } from './seed.ts'
import { openTwitchChannel } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'

/** Test-page-only CSS: checks that the one-line fixes proposed in findings.md do what they say. Nothing in the product changes. */

test('fix check: My Moments ⋯ open keeps one action line', async ({ extension, prepare }) => {
  await prepare()
  const page = extension.page
  await page.setViewportSize({ width: 1170, height: 900 })
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  await seedMyMoments(page, ONE)
  await page.reload()
  await page.getByRole('tab', { name: 'History', exact: true }).click()
  await expect(page.locator('.pl-moment')).toHaveCount(1)
  await page.addStyleTag({ content: '.pl-moment-more[open]{flex-basis:auto;display:inline-flex;gap:8px;align-items:center}.pl-moment-more[open]>.pl-row{flex-wrap:nowrap}' })
  await page.locator('summary[aria-label^="More actions"]').first().click()
  await settle(page)
  await page.locator('.pl-moment').first().screenshot({ path: outPath('fixcheck-mm-more-open-1170.png') })
  logProbe('fixcheck-mm', await page.locator('.pl-actions').first().evaluate(el => [...el.querySelectorAll('button, summary, a')].filter(b => b.getBoundingClientRect().width > 0).map(b => ({ t: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 16), top: Math.round(b.getBoundingClientRect().top) }))))
})

test('fix check: Top moments header and Your look picker at 218', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const page = extension.page
  await page.setViewportSize({ width: 1440, height: 1600 })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  await expect(root.getByText(/^Top moments$/i).first()).toBeAttached({ timeout: 30_000 })
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>('.channel-root__right-column')!
    col.style.width = '218px'; col.style.minWidth = '218px'; col.style.flex = 'none'
    const layout = document.querySelector<HTMLElement>('[data-test-selector="chat-room-component-layout"]')
    if (layout) layout.style.minWidth = '0'
    const style = document.createElement('style')
    style.textContent = [
      '.pulse-section-title-row:has(> .pulse-tm-controls){flex-wrap:wrap;row-gap:6px}',
      '.pulse-look-picker{grid-auto-flow:row;grid-template-columns:repeat(auto-fit,minmax(76px,1fr))}',
      '.pulse-quick-chip{white-space:nowrap;display:inline-block}',
    ].join('\n')
    document.querySelector('#streamclone-pulse-root')!.shadowRoot!.append(style)
  })
  await settle(page, 600)
  const head = root.locator('.pulse-section-title-row:has(.pulse-tm-controls)').first()
  await head.scrollIntoViewIfNeeded()
  const shell = (await root.locator('.pulse-shell').first().boundingBox())!
  const h = (await head.boundingBox())!
  await page.mouse.move(0, 0)
  await page.screenshot({ path: outPath('fixcheck-tm-head-218.png'), clip: { x: shell.x - 2, y: h.y - 10, width: shell.width + 4, height: h.height + 20 } })
  logProbe('fixcheck-tm-head', await head.evaluate(el => ({ scrollW: el.scrollWidth, clientW: el.clientWidth, linkRight: Math.round(el.querySelector('.pulse-my-moments-link')!.getBoundingClientRect().right), shellRight: Math.round(el.closest('.pulse-shell')!.getBoundingClientRect().right) })))
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  const qs = root.locator('[data-overlay-settings-panel]')
  await expect(qs.getByRole('heading', { name: 'StreamPulse settings' })).toBeVisible()
  const picker = qs.locator('.pulse-look-picker').first()
  await picker.scrollIntoViewIfNeeded()
  await settle(page, 300)
  const look = (await qs.locator('.pulse-look-picker').first().locator('xpath=ancestor::*[contains(@class,"pulse-quick-group") or contains(@class,"pulse-settings-control-block")][1]').boundingBox().catch(() => null)) ?? (await picker.boundingBox())!
  await page.screenshot({ path: outPath('fixcheck-your-look-218.png'), clip: { x: shell.x - 2, y: look.y - 40, width: shell.width + 4, height: Math.min(420, look.height + 200) } })
})

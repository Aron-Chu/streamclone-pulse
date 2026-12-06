import { test, expect, settle, outPath, logProbe } from './fixture.ts'
import { probeLayout, summarize } from './probe.ts'
import { seedMyMoments, ONE, SIX } from './seed.ts'
import type { Page } from '@playwright/test'

async function openMoments(page: Page, extensionId: string, tab: 'Saved' | 'History' | 'Storage & privacy') {
  await page.goto(`chrome-extension://${extensionId}/options/index.html#moments`)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'My Moments', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: tab, exact: true }).click()
  await settle(page, 400)
}

/** Geometry of one row's action group and its card. */
async function rowGeometry(page: Page) {
  return page.evaluate(() => {
    const row = document.querySelector('.pl-moment')
    if (!row) return null
    const r = (el: Element | null) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } }
    const actions = row.querySelector('.pl-actions')!
    const kids = [...actions.children].map(k => ({ tag: k.tagName.toLowerCase(), text: (k.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30), rect: r(k), flexBasis: getComputedStyle(k).flexBasis, display: getComputedStyle(k).display }))
    const more = row.querySelector('.pl-moment-more')
    const moreInner = more?.querySelector(':scope > .pl-row') ?? null
    return { row: r(row), body: r(row.querySelector('.pl-moment-body')), media: r(row.querySelector('.pl-media')), actions: r(actions), kids,
      moreOpen: (more as HTMLDetailsElement | null)?.open ?? null, more: r(more), summary: r(more?.querySelector('summary') ?? null), moreInner: r(moreInner),
      results: r(document.querySelector('.pl-library-results')), main: r(document.querySelector('.pulse-host-main')), viewport: innerWidth }
  })
}

test('My Moments History row with picture: actions with ⋯ open (Aron case) and widths', async ({ extension, prepare }) => {
  await prepare()
  const page = extension.page
  await page.setViewportSize({ width: 1170, height: 900 })
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  await seedMyMoments(page, ONE)
  for (const tab of ['History'] as const) {
    await openMoments(page, extension.extensionId, tab)
    await expect(page.locator('.pl-moment')).toHaveCount(1)
    await expect(page.locator('.pl-media-frame img')).toHaveCount(1)
    await page.screenshot({ path: outPath('mm-history-1170-closed.png'), fullPage: true })
    logProbe('mm-history-1170-closed', await rowGeometry(page))
    await page.locator('summary[aria-label^="More actions"]').first().click()
    await settle(page)
    await page.screenshot({ path: outPath('mm-history-1170-more-open.png'), fullPage: true })
    await page.locator('.pl-moment').first().screenshot({ path: outPath('mm-history-1170-more-open-row.png') })
    logProbe('mm-history-1170-open', await rowGeometry(page))
    logProbe('mm-history-1170-open-probe', summarize(await probeLayout(page, { scopeSelector: '.pl-library' })))
  }
})

for (const count of [0, 1, 6] as const) {
  test(`My Moments Saved / History / Storage with ${count} items across widths`, async ({ extension, prepare }) => {
    await prepare()
    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
    if (count) await seedMyMoments(page, count === 1 ? ONE.map(m => ({ ...m, saved: true })) : SIX)
    for (const width of [1280, 1170, 900, 820, 390]) {
      await page.setViewportSize({ width, height: 1000 })
      for (const tab of ['Saved', 'History', 'Storage & privacy'] as const) {
        await openMoments(page, extension.extensionId, tab)
        const name = `mm-${count}-${tab === 'Storage & privacy' ? 'storage' : tab.toLowerCase()}-${width}`
        await page.screenshot({ path: outPath(`${name}.png`), fullPage: true })
        logProbe(name, summarize(await probeLayout(page, { scopeSelector: '.pulse-host' })))
        if (count && tab !== 'Storage & privacy' && (width === 1280 || width === 820 || width === 390)) {
          const summary = page.locator('summary[aria-label^="More actions"]').first()
          if (await summary.count()) {
            await summary.click(); await settle(page)
            await page.locator('.pl-moment').first().screenshot({ path: outPath(`${name}-row-open.png`) })
            logProbe(`${name}-row-open`, await rowGeometry(page))
            logProbe(`${name}-row-open-probe`, summarize(await probeLayout(page, { scopeSelector: '.pl-list' })))
          }
        }
      }
    }
  })
}

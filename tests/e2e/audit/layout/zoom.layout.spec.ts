import { test, expect, settle, outPath, logProbe } from './fixture.ts'
import { seedMyMoments, SIX } from './seed.ts'

test('zoom: no-picture frame, search/select heights, 390 grid', async ({ extension, prepare }) => {
  await prepare()
  const page = extension.page
  await page.setViewportSize({ width: 1170, height: 1000 })
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#moments`)
  await seedMyMoments(page, SIX)
  await page.reload()
  await page.getByRole('tab', { name: 'History', exact: true }).click()
  await settle(page, 400)
  const frame = page.locator('.pl-media-frame[data-empty]').first()
  await frame.screenshot({ path: outPath('mm-no-picture-frame-zoom.png'), scale: 'device' })
  logProbe('no-picture', await frame.evaluate(f => {
    const a = f.querySelector('.pl-media-none')!.getBoundingClientRect(), b = f.querySelector('.pl-media-clock')!.getBoundingClientRect(), r = f.getBoundingClientRect()
    return { frame: [r.width, r.height], none: [a.left - r.left, a.top - r.top, a.width, a.height], clock: [b.left - r.left, b.top - r.top, b.width, b.height] }
  }))
  logProbe('search-vs-select', await page.evaluate(() => {
    const q = (s: string) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { top: Math.round(b.top), h: Math.round(b.height), font: cs.fontSize, radius: cs.borderRadius, border: cs.borderColor, bg: cs.backgroundColor } }
    return { input: q('.pl-search-row input'), select: q('.pl-search-row .pulse-themed-select, .pl-search-row [role="combobox"], .pl-search-row button'), labels: [...document.querySelectorAll('.pl-search-row > label')].map(l => { const b = l.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height)] }) }
  }))
  await page.locator('.pl-search-row').screenshot({ path: outPath('mm-search-row-1170.png') })
  for (const w of [540, 390]) {
    await page.setViewportSize({ width: w, height: 1000 })
    await settle(page)
    logProbe(`grid-${w}`, await page.evaluate(() => { const m = document.querySelector('.pl-moment')!; return { cols: getComputedStyle(m).gridTemplateColumns, body: Math.round(m.querySelector('.pl-moment-body')!.getBoundingClientRect().width), row: Math.round(m.getBoundingClientRect().width) } }))
  }
})

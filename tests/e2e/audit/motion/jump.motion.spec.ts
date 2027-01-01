import fs from 'node:fs'
import path from 'node:path'
import { test, OUT } from './fixture.ts'
import { openTwitchChannel } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'
import { installRecorder, sampleLayout, strip } from './rec.ts'

const SIDEBAR = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } as const

test('top moment card open: height per frame', async ({ extension, prepare }) => {
  const page = extension.page
  await installRecorder(extension.context)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: SIDEBAR })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await page.waitForTimeout(2500)
  const root = page.locator('#streamclone-pulse-root')
  const out: Record<string, unknown> = {}
  const sel = ['.pulse-moment-slot', '.pulse-moment-slot-inner > *', '.pulse-sel', '.pmf-pic', '.pmf-stage']
  const p = sampleLayout(page, sel, 1200)
  await strip(page, extension.context, 'top-moment-open', { x: 1100, y: 0, width: 340, height: 900 }, async () => { await root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)').first().click() }, 7)
  out.openSamples = await p
  // zoom: does the body's scroll height change when the zoom controls arrive?
  const chart = root.locator('svg[data-testid="pulse-overview-chart"]')
  const box = (await chart.boundingBox())!
  await root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)').first().click()
  await page.waitForTimeout(500)
  const h = () => root.locator('.pulse-panel-body').evaluate(el => el.scrollHeight)
  const before = await h()
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5)
  for (let i = 0; i < 4; i += 1) { await page.mouse.wheel(0, -240); await page.waitForTimeout(40) }
  await page.waitForTimeout(500)
  out.zoom = { scrollHeightBefore: before, after: await h() }
  fs.writeFileSync(path.join(OUT, 'raw', 'jump.json'), JSON.stringify(out, null, 1))
})

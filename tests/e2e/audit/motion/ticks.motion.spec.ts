import fs from 'node:fs'
import path from 'node:path'
import { test } from './fixture.ts'
import { openTwitchChannel } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'
import { act, installRecorder, RESULTS, saveResults } from './rec.ts'

const SIDEBAR = { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } as const

test('live ticks: numbers, new minute, new moment', async ({ extension, prepare }) => {
  const page = extension.page
  await installRecorder(extension.context)
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { ...SIDEBAR, pollIntervalMs: 15_000 } })
  let call = 0
  const T0 = Date.now()
  await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', async route => {
    if (new URL(route.request().url()).pathname.endsWith('/fixturechan')) {
      const base = JSON.parse(fs.readFileSync(path.resolve('tests/e2e/fixtures/api/pulse-live-ready.json'), 'utf8'))
      call += 1
      const startedAtMs = T0 - 3600_000
      const elapsed = Math.floor((Date.now() - startedAtMs) / 1000)
      const minuteOffset = Math.floor(elapsed / 60) * 60
      base.startedAt = new Date(startedAtMs).toISOString()
      base.currentOffsetSeconds = elapsed
      const bump = (r: any, off: number) => ({ ...r, offsetSeconds: off, chatCount: r.chatCount + 40 * call, totalEmoteCount: r.totalEmoteCount + 15 * call, viewerCount: r.viewerCount + 130 * call })
      const tail = bump(base.rollups[base.rollups.length - 1], minuteOffset)
      base.rollups = [...base.rollups.slice(0, -1).map((r: any, i: number, a: any[]) => ({ ...r, offsetSeconds: minuteOffset - 60 * (a.length - i) })), tail]
      base.fullRollups = [...base.fullRollups.filter((r: any) => r.offsetSeconds < minuteOffset - 120), ...base.rollups]
      if (call >= 2) base.peaks = [{ ...base.peaks[0], offsetSeconds: minuteOffset, score: 97, chatCount: tail.chatCount }]
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(base) })
    } else await route.fallback()
  })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  await page.waitForTimeout(2500)
  const root = page.locator('#streamclone-pulse-root')
  const metrics = root.locator('.pulse-metric-value')
  const seen: string[][] = [await metrics.allTextContents()]
  for (let i = 0; i < 3; i += 1) {
    await act(page, `live poll ${i + 1}: numbers, new minute, new moment`, async () => { await page.waitForTimeout(16_000) },
      { layout: ['.pulse-panel-body', '.pulse-oc', ':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)', '.pulse-metric-value'], settleMs: 300, layoutMs: 16_500 })
    seen.push(await metrics.allTextContents())
  }
  RESULTS.push({ label: 'live metric text across polls', animations: [], added: [], removed: [], note: JSON.stringify(seen) + ` mockCalls=${call}` })
  saveResults('panel-live-ticks')
})

import fs from 'node:fs'
import path from 'node:path'
import { test } from '@playwright/test'
import { launchExtensionContext, seedExtensionStorage, closeExtensionContext } from '../../helpers/extensionContext.ts'
import { installMockApi } from '../../helpers/mockApi.ts'
import { installTwitchFixtures } from '../../helpers/mockTwitch.ts'
import { INIT_SCRIPT, cdpMetrics, installServer, livePayload, metricDelta, sleep } from './lib.ts'

const OUT = process.env.RT_OUT!
test('scroll with pointer off the chart', async () => {
  const ext = await launchExtensionContext()
  const rows: any[] = []
  try {
    const { context, page } = ext
    await context.route('**/*', r => { const u = r.request().url(); if (u.startsWith('chrome-extension:')) return r.fallback(); return r.abort() })
    await installMockApi(context, 'live-ready'); await installTwitchFixtures(context, { kind: 'live' })
    await installServer(context, () => livePayload(450))
    await seedExtensionStorage(ext.serviceWorker, {})
    await context.addInitScript(INIT_SCRIPT)
    await page.goto('https://www.twitch.tv/fixturechan')
    await page.waitForSelector('#streamclone-pulse-root svg[data-testid="pulse-overview-chart"]')
    await sleep(2500)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable'); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 })
    for (const thr of [1, 4]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: thr })
      for (const run of [1, 2, 3]) {
        const body = page.locator('#streamclone-pulse-root .pulse-panel-body')
        const info = await body.evaluate(e => ({ sh: e.scrollHeight, ch: e.clientHeight }))
        const bb = (await body.boundingBox())!
        const chartBox = (await page.locator('#streamclone-pulse-root svg[data-testid="pulse-overview-chart"]').boundingBox())!
        const y = Math.max(chartBox.y + chartBox.height + 40, bb.y + bb.height * 0.85)
        await page.mouse.move(bb.x + bb.width / 2, Math.min(y, bb.y + bb.height - 10))
        const m0 = await cdpMetrics(cdp)
        const prof = thr === 4 && run === 1
        if (prof) await cdp.send('Profiler.start')
        const t0 = await page.evaluate(() => (window as any).__rt.now())
        for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, 120); await sleep(30) }
        for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, -120); await sleep(30) }
        await sleep(300)
        const t1 = await page.evaluate(() => (window as any).__rt.now())
        if (prof) { const { profile } = await cdp.send('Profiler.stop'); fs.writeFileSync(path.join(OUT, 'profiles', 'scroll-offchart-long-t4.cpuprofile'), JSON.stringify(profile)) }
        const a = await page.evaluate(([x, y]) => (window as any).__rt.analyze(x, y), [t0, t1])
        rows.push({ thr, run, scrollable: info, ...a, ...metricDelta(m0, await cdpMetrics(cdp)) })
        console.log('SCROLL', thr, run, JSON.stringify(rows.at(-1)))
      }
    }
  } finally { fs.writeFileSync(path.join(OUT, 'scroll-offchart.json'), JSON.stringify(rows, null, 1)); await closeExtensionContext(ext) }
})

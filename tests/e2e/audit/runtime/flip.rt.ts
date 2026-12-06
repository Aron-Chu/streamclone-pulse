import fs from 'node:fs'
import path from 'node:path'
import { test } from '@playwright/test'
import { launchExtensionContext, seedExtensionStorage, closeExtensionContext } from '../../helpers/extensionContext.ts'
import { installMockApi } from '../../helpers/mockApi.ts'
import { installTwitchFixtures, replaceTwitchBody } from '../../helpers/mockTwitch.ts'
import { INIT_SCRIPT, cdpMetrics, installServer, livePayload, metricDelta, recapPayload, sleep } from './lib.ts'

const OUT = process.env.RT_OUT!
test('stream end to recap flip, long fixture', async () => {
  const rows: any[] = []
  for (const thr of [1, 4]) {
    for (const run of [1, 2, 3]) {
      const ext = await launchExtensionContext()
      try {
        const { context, page } = ext
        await context.route('**/*', r => { const u = r.request().url(); if (u.startsWith('chrome-extension:')) return r.fallback(); return r.abort() })
        await installMockApi(context, 'live-ready'); await installTwitchFixtures(context, { kind: 'live' })
        const server = await installServer(context, () => livePayload(450))
        await seedExtensionStorage(ext.serviceWorker, {})
        await context.addInitScript(INIT_SCRIPT)
        await page.goto('https://www.twitch.tv/fixturechan')
        await page.waitForSelector('#streamclone-pulse-root svg[data-testid="pulse-overview-chart"]')
        await sleep(2500)
        const cdp = await context.newCDPSession(page)
        await cdp.send('Performance.enable'); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 })
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: thr })
        server.set(() => recapPayload(450))
        const prof = thr === 4 && run === 1
        const m0 = await cdpMetrics(cdp)
        if (prof) await cdp.send('Profiler.start')
        const t0 = await page.evaluate(() => (window as any).__rt.now())
        await replaceTwitchBody(page, 'offline')
        await sleep(4500)
        const t1 = await page.evaluate(() => (window as any).__rt.now())
        if (prof) { const { profile } = await cdp.send('Profiler.stop'); fs.writeFileSync(path.join(OUT, 'profiles', 'recap-flip-long-t4.cpuprofile'), JSON.stringify(profile)) }
        const a = await page.evaluate(([x, y]) => (window as any).__rt.analyze(x, y), [t0, t1])
        const text = await page.evaluate(() => (document.getElementById('streamclone-pulse-root') as any)?.shadowRoot?.textContent?.match(/Channel offline|recap|Stream recap|Last stream/i)?.[0] ?? 'none')
        rows.push({ thr, run, flippedText: text, ...a, ...metricDelta(m0, await cdpMetrics(cdp)) })
        console.log('FLIP', JSON.stringify(rows.at(-1)))
      } finally { await closeExtensionContext(ext) }
    }
  }
  fs.writeFileSync(path.join(OUT, 'recap-flip.json'), JSON.stringify(rows, null, 1))
})

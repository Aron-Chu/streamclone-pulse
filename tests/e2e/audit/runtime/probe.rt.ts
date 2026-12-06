import { test } from '@playwright/test'
import { launchExtensionContext, seedExtensionStorage, closeExtensionContext } from '../../helpers/extensionContext.ts'
import { installMockApi } from '../../helpers/mockApi.ts'
import { installTwitchFixtures } from '../../helpers/mockTwitch.ts'
import { INIT_SCRIPT, installServer, livePayload, sleep } from './lib.ts'

test('probe scroll mutations', async () => {
  const ext = await launchExtensionContext()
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
    await page.evaluate(() => {
      const root = document.getElementById('streamclone-pulse-root')!.shadowRoot!
      const w = window as any; w.__mut = {}
      new MutationObserver(list => { for (const m of list) { const t = (m.target as Element); const k = `${m.type}:${m.attributeName ?? ''}:${(t.className?.toString?.() ?? t.nodeName).slice(0, 50)}`; w.__mut[k] = (w.__mut[k] ?? 0) + 1 } }).observe(root, { subtree: true, childList: true, attributes: true, characterData: true })
    })
    const body = page.locator('#streamclone-pulse-root .pulse-panel-body')
    const bb = (await body.boundingBox())!
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 120); await sleep(30) }
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -120); await sleep(30) }
    await sleep(500)
    const mut = await page.evaluate(() => (window as any).__mut)
    console.log('MUT', JSON.stringify(Object.entries(mut).sort((a: any, b: any) => b[1] - a[1]).slice(0, 25), null, 1))
  } finally { await closeExtensionContext(ext) }
})

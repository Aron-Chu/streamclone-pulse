import { test } from '@playwright/test'
import { launchExtensionContext, seedExtensionStorage, closeExtensionContext } from '../../helpers/extensionContext.ts'
import { installMockApi } from '../../helpers/mockApi.ts'
import { installTwitchFixtures } from '../../helpers/mockTwitch.ts'
import { INIT_SCRIPT, installServer, livePayload, sleep } from './lib.ts'

test('collapse button probe', async () => {
  const ext = await launchExtensionContext()
  try {
    const { context, page } = ext
    await context.route('**/*', r => { const u = r.request().url(); if (u.startsWith('chrome-extension:')) return r.fallback(); return r.abort() })
    await installMockApi(context, 'live-ready'); await installTwitchFixtures(context, { kind: 'live' })
    await installServer(context, () => livePayload(60))
    await seedExtensionStorage(ext.serviceWorker, {})
    await context.addInitScript(INIT_SCRIPT)
    await page.goto('https://www.twitch.tv/fixturechan')
    await page.waitForSelector('#streamclone-pulse-root svg[data-testid="pulse-overview-chart"]')
    await sleep(2500)
    const btn = page.locator('#streamclone-pulse-root').getByRole('button', { name: /(Expand|Collapse) stream activity chart/ })
    await btn.click()
    const probe = () => page.evaluate(() => {
      const root = document.getElementById('streamclone-pulse-root')!.shadowRoot!
      const all = [...root.querySelectorAll('button')].map(x => (x.getAttribute('aria-label') ?? x.textContent ?? '').trim().slice(0, 40))
      const b = [...root.querySelectorAll('button')].find(x => /(Expand|Collapse)/.test(x.getAttribute('aria-label') ?? '')) as HTMLButtonElement | undefined
      if (!b) return { all }
      const r = b.getBoundingClientRect()
      const top = root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      const pe = getComputedStyle(b).pointerEvents
      return { label: b.getAttribute('aria-label'), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), disabled: b.disabled, pe, topIsButton: top === b || b.contains(top), top: top ? top.tagName + '.' + String((top as HTMLElement).className).slice(0, 40) : null, anim: b.getAnimations({ subtree: true }).length, vh: innerHeight }
    })
    for (let i = 0; i < 3; i++) { console.log('T+' + (i * 0.8).toFixed(1), JSON.stringify(await probe())); await sleep(800) }
  } finally { await closeExtensionContext(ext) }
})

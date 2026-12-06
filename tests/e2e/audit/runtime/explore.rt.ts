import { readFileSync } from 'node:fs'
import { test } from '@playwright/test'
import { launchExtensionContext, seedExtensionStorage, closeExtensionContext } from '../../helpers/extensionContext.ts'
import { installMockApi } from '../../helpers/mockApi.ts'
import { installTwitchFixtures, openTwitchChannel } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'

test('explore', async () => {
  const ext = await launchExtensionContext()
  try {
    await ext.context.route('**/*', r => r.abort())
    const api = await installMockApi(ext.context, 'live-ready')
    await installTwitchFixtures(ext.context, { kind: 'live' })
    await seedExtensionStorage(ext.serviceWorker, {})
    await openTwitchChannel(ext.page)
    await waitForPulseRoot(ext.page)
    await ext.page.waitForTimeout(3000)
    const info = await ext.page.evaluate(() => {
      const r = document.getElementById('streamclone-pulse-root')!.shadowRoot!
      return {
        buttons: [...r.querySelectorAll('button,[role=tab],[role=switch],[role=checkbox]')].map(b => (b.getAttribute('role')||'btn')+':'+(b.getAttribute('aria-label')||b.textContent||'').trim().slice(0,50)+'|'+(b.getAttribute('data-testid')||'')),
        scroller: [...r.querySelectorAll('.pulse-panel-body')].map(e=>e.scrollHeight+'/'+e.clientHeight),
        tid: [...r.querySelectorAll('[data-testid]')].map(e=>e.getAttribute('data-testid')),
      }
    })
    console.log(JSON.stringify(info, null, 1))
    await ext.page.screenshot({ path: 'out-explore.png' })
    console.log('blocked', api.requests().length)
  } finally { await closeExtensionContext(ext) }
})

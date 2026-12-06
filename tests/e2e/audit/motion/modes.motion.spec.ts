import fs from 'node:fs'
import path from 'node:path'
import { test, OUT } from './fixture.ts'
import { openTwitchChannel } from '../../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../../helpers/assertions.ts'
import { act, installRecorder, readRec, RESULTS, saveResults, strip } from './rec.ts'

for (const placement of ['right', 'bottom'] as const) {
  test(`dock modes: ${placement}`, async ({ extension, prepare }) => {
    const page = extension.page
    await installRecorder(extension.context)
    await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: placement, sidebarTab: 'pulse', overlayMode: 'collapsed' } })
    await openTwitchChannel(page)
    await waitForPulseRoot(page)
    await page.waitForTimeout(2000)
    const root = page.locator('#streamclone-pulse-root')
    RESULTS.push(await readRec(page, `${placement}: mount collapsed`))
    const names = async () => root.locator('button').evaluateAll(bs => bs.map(b => `${(b as HTMLElement).className} | ${b.getAttribute('aria-label') ?? ''} | ${(b.textContent ?? '').trim().slice(0, 24)}`))
    const dump: Record<string, string[]> = { collapsed: await names() }
    const panelClip = { x: 700, y: 400, width: 740, height: 500 }
    // collapsed -> mini (click the pill)
    await strip(page, extension.context, `${placement}-collapsed-to-next`, panelClip, async () => { await root.locator('button').first().click() }, 6)
    dump.afterPill = await names()
    RESULTS.push(await readRec(page, `${placement}: after pill click (events since mount)`))
    await strip(page, extension.context, `${placement}-expanded-to-mini`, panelClip, async () => { await root.locator('button', { hasText: /^Mini$/ }).click() }, 6)
    dump.mini = await names()
    RESULTS.push(await readRec(page, `${placement}: expanded -> Mini (events since mount)`))
    await act(page, `${placement}: Mini -> expand`, async () => {
      const b = root.locator('button', { hasText: /expand|open/i }).or(root.getByRole('button', { name: /expand|open/i })).first()
      await b.click()
    }, { settleMs: 700 })
    dump.afterMiniExpand = await names()
    await act(page, `${placement}: expanded -> Hide`, async () => { await root.locator('button', { hasText: /^Hide$/ }).click() }, { settleMs: 700 })
    dump.afterHide = await names()
    fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true })
    fs.writeFileSync(path.join(OUT, 'raw', `buttons-${placement}.json`), JSON.stringify(dump, null, 1))
    saveResults(`modes-${placement}`)
  })
}

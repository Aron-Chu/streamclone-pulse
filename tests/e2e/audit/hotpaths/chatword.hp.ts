// Hot-path audit (2026-11-26): A/B the chat-geometry observer against chat
// lines whose aria-label holds the word "chat" (Twitch puts "user: text" on
// every line), and against style churn outside chat. Mocked page only.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from '@playwright/test'
import { closeExtensionContext, launchExtensionContext, seedExtensionStorage } from '../../helpers/extensionContext.ts'
import { installTwitchFixtures, openTwitchChannel } from '../../helpers/mockTwitch.ts'
import { installMockApi } from '../../helpers/mockApi.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const PHASE_MS = 20_000
type W = Record<string, unknown>

test('chat word and style churn cost', async () => {
  const launched = await launchExtensionContext({ headless: true })
  const { context, page, serviceWorker } = launched
  const results: Record<string, unknown> = {}
  try {
    await context.route('**/*', r => r.abort())
    await installTwitchFixtures(context)
    await installMockApi(context, 'live-ready')
    await seedExtensionStorage(serviceWorker, { overlayPlacement: 'sidebar', sidebarTab: 'pulse' })
    await openTwitchChannel(page)
    await page.waitForSelector('#streamclone-pulse-root', { state: 'attached', timeout: 30_000 })
    await page.waitForTimeout(5_000)
    await page.evaluate(() => {
      const area = document.querySelector('[data-test-selector="chat-scrollable-area"]')!
      const log = document.createElement('div')
      log.className = 'chat-scrollable-area__message-container'
      log.setAttribute('data-test-selector', 'chat-scrollable-area__message-container')
      log.setAttribute('role', 'log')
      area.appendChild(log)
      const w = window as unknown as W
      let n = 0
      w.__hpChat = (withWord: boolean) => {
        const t = window.setInterval(() => {
          n++
          const line = document.createElement('div')
          line.className = 'chat-line__message'
          const text = withWord && n % 5 === 0 ? 'Chatting this is it' : 'banjo moment again'
          line.setAttribute('aria-label', `viewer${n}: ${text}`)
          line.setAttribute('data-a-target', 'chat-line-message')
          line.textContent = `viewer${n}: ${text}`
          log.appendChild(line)
          while (log.childElementCount > 150) log.firstElementChild!.remove()
        }, 100)
        return () => window.clearInterval(t)
      }
      w.__hpStyle = () => {
        const el = document.querySelector('[data-a-target="stream-info-card-component"]') as HTMLElement
        let on = true
        const loop = (ts: number) => {
          el.style.transform = `translateX(${(ts / 50) % 4}px)`
          if (on) requestAnimationFrame(loop)
        }
        requestAnimationFrame(loop)
        return () => { on = false }
      }
    })
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval', { interval: 250 })
    const metrics = async (): Promise<Record<string, number>> =>
      Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]))
    const phase = async (name: string, fn: string | null, arg?: boolean) => {
      if (fn) {
        await page.evaluate(([f, a]) => {
          const w = window as unknown as W
          w.__hpStop = (w[f as string] as (x?: boolean) => () => void)(a as boolean | undefined)
        }, [fn, arg] as const)
      }
      const before = await metrics()
      await cdp.send('Profiler.start')
      await page.waitForTimeout(PHASE_MS)
      const { profile } = await cdp.send('Profiler.stop')
      const after = await metrics()
      if (fn) await page.evaluate(() => ((window as unknown as W).__hpStop as () => void)())
      const byNode = new Map(profile.nodes.map(node => [node.id, node]))
      const selfMs: Record<string, number> = {}
      let ext = 0
      profile.samples!.forEach((id, i) => {
        const node = byNode.get(id)!
        const dt = (profile.timeDeltas![i] ?? 0) / 1000
        const url = node.callFrame.url
        if (url.startsWith('chrome-extension://')) {
          ext += dt
          const key = `${url.replace(/^chrome-extension:\/\/[^/]+\//, '')}:${node.callFrame.functionName || '(anon)'}:${node.callFrame.lineNumber}:${node.callFrame.columnNumber}`
          selfMs[key] = (selfMs[key] ?? 0) + dt
        }
      })
      const d = (k: string) => (after[k] ?? 0) - (before[k] ?? 0)
      results[name] = {
        seconds: PHASE_MS / 1000,
        extensionJsSelfMs: Number(ext.toFixed(1)),
        layoutCount: d('LayoutCount'),
        layoutMs: Number((d('LayoutDuration') * 1000).toFixed(1)),
        recalcStyleCount: d('RecalcStyleCount'),
        recalcStyleMs: Number((d('RecalcStyleDuration') * 1000).toFixed(1)),
        scriptMs: Number((d('ScriptDuration') * 1000).toFixed(1)),
        taskMs: Number((d('TaskDuration') * 1000).toFixed(1)),
        topExtensionFrames: Object.entries(selfMs).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${v.toFixed(1)}ms ${k}`),
      }
    }
    await phase('idle', null)
    await phase('chatNoWord', '__hpChat', false)
    await page.waitForTimeout(3_000)
    await phase('chatWithWord', '__hpChat', true)
    await page.waitForTimeout(3_000)
    await phase('styleChurnOutsideChat', '__hpStyle')
  } finally {
    fs.mkdirSync(path.join(here, 'out-pw'), { recursive: true })
    fs.writeFileSync(path.join(here, 'out-pw', 'results.json'), JSON.stringify(results, null, 2))
    await closeExtensionContext(launched)
  }
})

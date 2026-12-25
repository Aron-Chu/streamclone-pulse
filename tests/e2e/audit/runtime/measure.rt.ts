import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { launchExtensionContext, seedExtensionStorage, closeExtensionContext } from '../../helpers/extensionContext.ts'
import { installMockApi } from '../../helpers/mockApi.ts'
import { installTwitchFixtures, replaceTwitchBody } from '../../helpers/mockTwitch.ts'
import { INIT_SCRIPT, cdpMetrics, installServer, livePayload, metricDelta, recapPayload, sleep } from './lib.ts'
import type { Page } from '@playwright/test'
import { historyRows, savedCards } from '../../helpers/myMomentsPage.ts'

const FIX = (process.env.RT_FIX ?? 'short') as 'short' | 'long' | 'day'
const THROTTLE = Number(process.env.RT_THROTTLE ?? 1)
const RUN = Number(process.env.RT_RUN ?? 1)
const PROFILE = process.env.RT_PROFILE === '1'
const OUT = process.env.RT_OUT ?? path.resolve('tests/e2e/audit/runtime/out')
const MINUTES = FIX === 'day' ? 1440 : FIX === 'long' ? 450 : 60
const ROOT = '#streamclone-pulse-root'
const CHART = `${ROOT} svg[data-testid="pulse-overview-chart"]`
const TAG = `${FIX}-t${THROTTLE}-r${RUN}${PROFILE ? '-prof' : ''}`

interface Row { name: string; note?: string; [k: string]: unknown }

function summarizeProfile(profile: any, top = 10) {
  const nodes = new Map<number, any>(profile.nodes.map((n: any) => [n.id, n]))
  const self = new Map<number, number>()
  const dts: number[] = profile.timeDeltas
  profile.samples.forEach((id: number, i: number) => self.set(id, (self.get(id) ?? 0) + (dts[i] ?? 0)))
  const byKey = new Map<string, number>()
  for (const [id, us] of self) {
    const cf = nodes.get(id).callFrame
    const key = `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-2).join('/')}:${cf.lineNumber + 1}:${cf.columnNumber + 1}`
    byKey.set(key, (byKey.get(key) ?? 0) + us)
  }
  const total = [...byKey.values()].reduce((a, b) => a + b, 0)
  return {
    totalMs: Math.round(total / 1000),
    top: [...byKey.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, us]) => `${Math.round(us / 1000)}ms ${k}`),
  }
}

test(`measure ${TAG}`, async () => {
  fs.mkdirSync(OUT, { recursive: true })
  fs.mkdirSync(path.join(OUT, 'profiles'), { recursive: true })
  const ext = await launchExtensionContext({ viewport: { width: 1440, height: 900 } })
  const rows: Row[] = []
  const blocked: string[] = []
  try {
    const { context, page } = ext
    // catch-all first: later routes (mocks) take priority.
    await context.route('**/*', r => {
      const u = r.request().url()
      if (u.startsWith('chrome-extension:') || u.startsWith('data:') || u.startsWith('blob:')) return r.fallback()
      blocked.push(u); return r.abort()
    })
    // emote art is local: a 1x1 PNG stands in so image decode/paint is realistic
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
    await context.route('https://static-cdn.jtvnw.net/**', r => r.fulfill({ contentType: 'image/png', body: PNG }))
    await installMockApi(context, 'live-ready')
    await installTwitchFixtures(context, { kind: 'live' })
    let extra = 0
    const server = await installServer(context, () => livePayload(MINUTES, extra))
    await seedExtensionStorage(ext.serviceWorker, { pollIntervalMs: 15_000 })
    await context.addInitScript(INIT_SCRIPT)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')
    if (PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }) }
    if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })

    const nowOf = (p: Page) => p.evaluate(() => (window as any).__rt.now() as number)
    const step = async (name: string, fn: () => Promise<void>, opts: { p?: Page; c?: typeof cdp; settle?: number } = {}) => {
      const p = opts.p ?? page
      const c = opts.c ?? cdp
      const row: Row = { name }
      try {
        const m0 = await cdpMetrics(c)
        if (PROFILE) await c.send('Profiler.start')
        const t0 = await nowOf(p)
        const f0 = Date.now()
        await fn()
        row.scriptedMs = Date.now() - f0
        await sleep(opts.settle ?? 300)
        const t1 = await nowOf(p)
        if (PROFILE) {
          const { profile } = await c.send('Profiler.stop')
          fs.writeFileSync(path.join(OUT, 'profiles', `${TAG}-${name.replace(/\W+/g, '_')}.cpuprofile`), JSON.stringify(profile))
          row.profile = summarizeProfile(profile)
        }
        const m1 = await cdpMetrics(c)
        Object.assign(row, await p.evaluate(([a, b]) => (window as any).__rt.analyze(a, b), [t0, t1]), metricDelta(m0, m1))
      } catch (e) { row.note = `ERROR ${(e as Error).message.split('\n')[0]}` }
      rows.push(row)
      console.log(TAG, name, row.worstMs, row.over33, row.over50, row.note ?? '')
    }

    // ---- 1. first open: from navigation start until chart + 1.5 s
    {
      const row: Row = { name: 'panel first open' }
      const m0 = await cdpMetrics(cdp)
      if (PROFILE) await cdp.send('Profiler.start')
      const before = Date.now()
      await page.goto('https://www.twitch.tv/fixturechan', { waitUntil: 'domcontentloaded' })
      await page.evaluate(() => { try { Object.defineProperty(document.querySelector('video'), 'duration', { get: () => Infinity }) } catch { /* */ } })
      await page.waitForSelector(CHART, { timeout: 30_000 })
      await sleep(1500)
      const t1 = await nowOf(page)
      if (PROFILE) {
        const { profile } = await cdp.send('Profiler.stop')
        fs.writeFileSync(path.join(OUT, 'profiles', `${TAG}-panel_first_open.cpuprofile`), JSON.stringify(profile))
        row.profile = summarizeProfile(profile)
      }
      const m1 = await cdpMetrics(cdp)
      Object.assign(row, await page.evaluate(b => (window as any).__rt.analyze(0, b), t1), metricDelta(m0, m1), { wallMs: Date.now() - before })
      rows.push(row)
      console.log(TAG, row.name, row.worstMs, row.over33, row.over50)
    }
    await page.locator(`${ROOT} .pulse-panel-body`).scrollIntoViewIfNeeded()
    await sleep(1500)
    const chart = page.locator(CHART)
    const drawn = Number(await chart.getAttribute('data-chart-point-count'))
    expect(drawn).toBeGreaterThan(0)
    expect(drawn).toBeLessThanOrEqual(120)
    console.log(TAG, MINUTES, 'minutes', drawn, 'drawn points')
    await step('idle 3s (baseline)', async () => { await sleep(3000) })

    const box = async () => (await chart.boundingBox())!
    const sweep = async (x0f: number, x1f: number, ms = 1000, yf = 0.5) => {
      const b = await box()
      const n = 60
      for (let i = 0; i <= n; i++) {
        await page.mouse.move(b.x + b.width * (x0f + (x1f - x0f) * i / n), b.y + b.height * yf)
        await sleep(ms / n)
      }
    }
    const wheel = async (dy: number, times: number, gap = 40) => {
      const b = await box()
      await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5)
      for (let i = 0; i < times; i++) { await page.mouse.wheel(0, dy); await sleep(gap) }
    }

    // ---- 2. hover sweep (collapsed chart)
    await step('hover sweep L-to-R ~1s', async () => { await sweep(0.05, 0.95) })
    await step('hover sweep R-to-L ~1s', async () => { await sweep(0.95, 0.05) })
    await page.mouse.move(5, 5); await sleep(300)
    // ---- 3. wheel zoom / pan
    await step('wheel zoom in x8', async () => { await wheel(-240, 8) }, { settle: 600 })
    await step('drag pan', async () => {
      const b = await box()
      await page.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.5)
      await page.mouse.down()
      for (let i = 0; i < 40; i++) { await page.mouse.move(b.x + b.width * 0.7 - i * 8, b.y + b.height * 0.5); await sleep(16) }
      await page.mouse.up()
    })
    await step('hover sweep while zoomed', async () => { await sweep(0.05, 0.95) })
    await step('wheel zoom out x8', async () => { await wheel(240, 8) }, { settle: 600 })
    await step('reset chart view (button)', async () => {
      const r = page.locator(ROOT).getByRole('button', { name: 'Reset chart view', exact: true })
      // Zooming all the way out removes the rail. Exercise Reset for real.
      if (!await r.count()) await wheel(-240, 2)
      await r.click({ timeout: 2000 })
      await expect(r).toHaveCount(0)
    })
    await page.mouse.move(5, 5)

    // ---- 4. expand / collapse, spikes toggle
    const expandBtn = page.locator(ROOT).getByRole('button', { name: /(Expand|Collapse) stream activity chart/ })
    await step('expand chart', async () => { await expandBtn.click() }, { settle: 800 })
    await step('hover sweep (expanded)', async () => { await sweep(0.05, 0.95) })
    await step('collapse chart', async () => { await expandBtn.click() }, { settle: 800 })
    const spikes = page.locator(ROOT).getByRole('button', { name: /spike markers/ })
    await step('spikes toggle on', async () => { await spikes.click() }, { settle: 500 })
    await step('spikes toggle off', async () => { await spikes.click() }, { settle: 500 })
    // ---- 5. emote line pick
    const panel = page.locator(ROOT)
    const picker = panel.getByRole('button', { name: /^Plot on chart/ })
    const clear = panel.getByRole('button', { name: 'Clear plotted emotes' })
    await step('emote picker open + pick line', async () => {
      await picker.click()
      await panel.getByRole('listbox', { name: /Plot on chart/ }).getByRole('option').first().click()
      await expect(clear).toBeVisible()
      if (await picker.getAttribute('aria-expanded') === 'true') await picker.click()
      await chart.scrollIntoViewIfNeeded()
    }, { settle: 600 })
    await step('hover sweep with emote line', async () => { await sweep(0.05, 0.95) })
    await step('emote line unpick', async () => {
      await clear.click()
      await expect(clear).toHaveCount(0)
    }, { settle: 600 })
    // ---- 6. selected-minute card open / switch / close
    const clock = panel.locator('[data-moment-inspector-clock]').first()
    let minute = ''
    const clickMinute = async (portion: number) => {
      await chart.scrollIntoViewIfNeeded()
      const b = await box()
      await page.mouse.click(b.x + b.width * portion, b.y + b.height * 0.5)
    }
    await step('minute card open (click chart)', async () => {
      await clickMinute(0.3)
      await expect(clock).toBeVisible({ timeout: 3000 })
      minute = await clock.innerText()
    }, { settle: 800 })
    await step('minute card switch (click elsewhere)', async () => {
      await clickMinute(0.7)
      await expect(clock).toBeVisible({ timeout: 3000 })
      await expect(clock).not.toHaveText(minute, { timeout: 3000 })
    }, { settle: 800 })
    await step('minute card close (Escape)', async () => {
      await page.keyboard.press('Escape')
      await expect(clock).not.toBeVisible({ timeout: 3000 })
    }, { settle: 800 })
    // ---- 7. Hide and restore each line. One series must always remain visible.
    const lines = panel.getByRole('group', { name: 'Lines on the chart' })
    for (const lane of ['Chat', 'Emotes', 'Viewers']) {
      await step('chart line off / on: ' + lane, async () => {
        const line = lines.getByRole('button', { name: new RegExp(`^${lane}`) })
        await expect(line).toHaveAttribute('aria-pressed', 'true')
        await line.click()
        await expect(line).toHaveAttribute('aria-pressed', 'false')
        await line.click()
        await expect(line).toHaveAttribute('aria-pressed', 'true')
      }, { settle: 500 })
    }
    await step('chart time range: 15 minutes and full stream', async () => {
      for (const name of ['Last 15 minutes', 'Full stream']) {
        const range = panel.getByRole('group', { name: 'Time range' }).getByRole('button', { name, exact: true })
        await range.click({ timeout: 3000 })
        await expect(range).toHaveAttribute('aria-pressed', 'true')
      }
    }, { settle: 600 })
    // ---- 8. scroll panel body (top moments etc.)
    await step('scroll panel body down/up', async () => {
      const body = page.locator(`${ROOT} .pulse-panel-body`)
      const bb = (await body.boundingBox())!
      await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
      for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 120); await sleep(30) }
      for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -120); await sleep(30) }
    })
    // ---- 9. live tick (new rollup + longer stream) x2
    {
      const origin = await page.evaluate(() => performance.timeOrigin)
      const startHits = server.hits.length
      server.set(() => { extra += 1; return livePayload(MINUTES, extra) })
      const m0 = await cdpMetrics(cdp)
      if (PROFILE) await cdp.send('Profiler.start')
      const t0 = await nowOf(page)
      const deadline = Date.now() + 50_000
      while (server.hits.length < startHits + 2 && Date.now() < deadline) await sleep(500)
      await sleep(2000)
      const t1 = await nowOf(page)
      const row: Row = { name: 'live data tick (whole wait)', hitsSeen: server.hits.length - startHits }
      if (PROFILE) { const { profile } = await cdp.send('Profiler.stop'); fs.writeFileSync(path.join(OUT, 'profiles', `${TAG}-live_tick.cpuprofile`), JSON.stringify(profile)); row.profile = summarizeProfile(profile) }
      Object.assign(row, await page.evaluate(([a, b]) => (window as any).__rt.analyze(a, b), [t0, t1]), metricDelta(m0, await cdpMetrics(cdp)))
      rows.push(row)
      server.hits.slice(startHits).forEach((h, i) => { row[`tick${i + 1}Window`] = null })
      for (const [i, h] of server.hits.slice(startHits).entries()) {
        const a = h - origin
        const w = await page.evaluate(([x, y]) => (window as any).__rt.analyze(x, y), [a - 100, a + 1500])
        rows.push({ name: `live tick #${i + 1} (-0.1s..+1.5s after response)`, ...w })
      }
      expect(row.hitsSeen).toBeGreaterThanOrEqual(2)
      console.log(TAG, 'tick', row.worstMs, row.hitsSeen)
    }
    // ---- 10. stream end -> recap flip
    {
      // textContent starts with stylesheet text in an open shadow root.
      // Measure the rendered recap control, never a CSS selector or a hidden node.
      const recapTitle = page.locator(ROOT).getByText('Stream recap', { exact: true }).first()
      await expect(recapTitle).not.toBeVisible()
      const origin = await page.evaluate(() => performance.timeOrigin)
      const startHits = server.hits.length
      server.set(() => recapPayload(MINUTES))
      const m0 = await cdpMetrics(cdp)
      if (PROFILE) await cdp.send('Profiler.start')
      const t0 = await nowOf(page)
      const deadline = Date.now() + 40_000
      while (server.hits.length <= startHits && Date.now() < deadline) await sleep(300)
      await sleep(3500)
      const t1 = await nowOf(page)
      const hit = server.hits[startHits]
      expect(server.hits.length).toBeGreaterThan(startHits)
      const flipped = await recapTitle.isVisible()
      const row: Row = { name: 'stream end -> recap flip (payload swap)', flipped, gotHit: !!hit }
      if (PROFILE) { const { profile } = await cdp.send('Profiler.stop'); fs.writeFileSync(path.join(OUT, 'profiles', `${TAG}-recap_flip.cpuprofile`), JSON.stringify(profile)); row.profile = summarizeProfile(profile) }
      if (hit) Object.assign(row, await page.evaluate(([a, b]) => (window as any).__rt.analyze(a, b), [hit - origin - 100, hit - origin + 3500]), metricDelta(m0, await cdpMetrics(cdp)))
      row.textAfter = flipped ? await recapTitle.innerText() : undefined
      rows.push(row)
      console.log(TAG, 'flip', row.worstMs, flipped)
      if (!flipped) {
        // fall back: Twitch itself flips to the offline page while the backend answers with the recap
        await step('stream end -> recap (Twitch body swapped to offline)', async () => { await replaceTwitchBody(page, 'offline'); await sleep(3500) })
      }
      await expect(recapTitle).toBeVisible({ timeout: 8000 })
    }

    // ---- 11. settings page: navigation + My Moments scroll (data seeded in IDB)
    const personal = {
      preferences: { captureHistory: true, retentionDays: 30 }, epoch: 1, notes: {},
      history: Array.from({ length: 120 }, (_, i) => ({ id: `h${i}`, channel: 'fixturechan', title: `Watched moment ${i}`, streamId: `s${i % 7}`, vodId: '2806037629', offsetSeconds: 100 + i * 60, availability: 'unresolved', note: '', jumpedAt: Date.now() - i * 60000, historyExpiresAt: Date.now() + 86400000 * 20 })),
      bookmarks: Array.from({ length: 120 }, (_, i) => ({ id: `local:00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, login: 'fixturechan', streamId: `s${i % 9}`, vodId: '2806037629', offsetSeconds: 120 + i * 45, label: `Saved moment number ${i}`, notes: i % 3 ? '' : 'a note about this one', source: 'extension', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
    }
    await ext.serviceWorker.evaluate(async ({ scope, data }) => {
      const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open('pulse-my-moments-v1', 1); r.onupgradeneeded = () => r.result.createObjectStore('personal'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
      await new Promise<void>((res, rej) => { const tx = db.transaction('personal', 'readwrite'); tx.objectStore('personal').put(data, scope); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error) })
      db.close()
    }, { scope: 'https://api.streampulse.stream|local', data: personal })
    const opt = await context.newPage()
    const ocdp = await context.newCDPSession(opt)
    await ocdp.send('Performance.enable')
    if (PROFILE) { await ocdp.send('Profiler.enable'); await ocdp.send('Profiler.setSamplingInterval', { interval: 250 }) }
    if (THROTTLE > 1) await ocdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })
    await opt.setViewportSize({ width: 1440, height: 900 })
    await step('settings page first open (#pulse)', async () => {
      await opt.goto(`chrome-extension://${ext.extensionId}/options/index.html#pulse`)
      await opt.waitForSelector('#settings-content', { timeout: 20_000 })
      await sleep(800)
    }, { p: opt, c: ocdp, settle: 500 })
    const tabs = await opt.evaluate(() => [...document.querySelectorAll('[role=tab], nav a, nav button, [data-settings-nav] a, [data-settings-nav] button')].map(e => ({ t: (e.textContent ?? '').trim().slice(0, 30), role: e.getAttribute('role'), href: e.getAttribute('href') })))
    rows.push({ name: 'settings nav items found', items: tabs })
    const sections = ['moments', 'pulse', 'supporter', 'privacy', 'updates', 'pulse']
    for (const s of sections) {
      await step(`settings navigate #${s}`, async () => {
        await opt.evaluate(h => { location.hash = h }, s)
        await expect(opt.getByRole('tab', { selected: true })).toHaveAttribute('data-sw-section', s === 'pulse' ? 'panel' : s)
        await sleep(600)
      }, { p: opt, c: ocdp, settle: 500 })
    }
    await opt.evaluate(() => { location.hash = 'moments' })
    await sleep(1200)
    const counts = await opt.evaluate(() => ({ buttons: document.querySelectorAll('button').length, rows: document.querySelectorAll('li, [role=row], article').length, scrollH: document.documentElement.scrollHeight, text: document.body.innerText.slice(0, 200) }))
    rows.push({ name: 'my moments DOM size', ...counts })
    // Saved and History now share one page. Exercise each real section.
    for (const [name, list] of [['Saved', savedCards(opt)], ['History', historyRows(opt)]] as const) {
      const first = list.first()
      await expect(first).toBeVisible()
      await step('My Moments section: ' + name, async () => {
        await first.scrollIntoViewIfNeeded()
        await first.hover()
      }, { p: opt, c: ocdp, settle: 400 })
      await step('My Moments scroll (' + name + ')', async () => {
        for (let i = 0; i < 25; i++) { await opt.mouse.wheel(0, 240); await sleep(25) }
        for (let i = 0; i < 25; i++) { await opt.mouse.wheel(0, -240); await sleep(25) }
      }, { p: opt, c: ocdp })
    }
    await step('settings: tab click through (role=tab)', async () => {
      const n = await opt.getByRole('tab').count()
      expect(n).toBeGreaterThanOrEqual(8)
      for (let i = 0; i < 8; i++) {
        const tab = opt.getByRole('tab').nth(i)
        await tab.click({ timeout: 2000 })
        await expect(tab).toHaveAttribute('aria-selected', 'true')
        await sleep(300)
      }
    }, { p: opt, c: ocdp })
    rows.push({ name: 'blocked urls', urls: [...new Set(blocked)] })
    expect(rows.filter(row => String(row.note).startsWith('ERROR'))).toEqual([])
  } finally {
    fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ tag: TAG, fix: FIX, throttle: THROTTLE, run: RUN, rows, blocked: [...new Set(blocked)] }, null, 1))
    await closeExtensionContext(ext)
  }
})

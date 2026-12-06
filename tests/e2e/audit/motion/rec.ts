import fs from 'node:fs'
import path from 'node:path'
import type { BrowserContext, Page } from '@playwright/test'
import { OUT } from './fixture.ts'

/**
 * In-page recorder. Installed before any page script so it can attach to the
 * Pulse shadow root the moment it exists. It logs every CSS animation start,
 * transition run, and element add or remove inside the shadow root, with the
 * real duration, easing and delay read from getAnimations().
 */
const RECORDER = () => {
  const w = window as any
  if (w.__rec) return
  const R: any = { events: [], muts: [], t0: performance.now(), attached: false }
  w.__rec = R
  R.reset = () => { R.events = []; R.muts = []; R.t0 = performance.now() }
  const desc = (el: any): string => {
    if (!el || !el.tagName) return '?'
    const cls = typeof el.className === 'string' ? el.className : (el.className?.baseVal ?? '')
    const c = cls.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.')
    return el.tagName.toLowerCase() + (c ? '.' + c : '') + (el.getAttribute?.('data-chart-layer') ? `[layer=${el.getAttribute('data-chart-layer')}]` : '')
  }
  R.desc = desc
  const attach = (root: ShadowRoot) => {
    if (R.attached) return
    R.attached = true
    const grab = (type: string, e: any) => {
      const el = e.target as Element
      const key = e.animationName || e.propertyName
      const an = el.getAnimations ? el.getAnimations().filter((a: any) => (a.animationName || a.transitionProperty) === key) : []
      const timing = an[0]?.effect?.getTiming?.()
      let easing = timing?.easing
      if (type === 'animationstart') {
        const cs = getComputedStyle(el)
        const split = (v: string) => { const out: string[] = []; let d = 0; let cur = ''; for (const ch of v) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = '' } else cur += ch } out.push(cur.trim()); return out }
        const names = split(cs.animationName); const tfs = split(cs.animationTimingFunction)
        const i = names.indexOf(key)
        if (i >= 0) easing = tfs[i % tfs.length]
      }
      R.events.push({
        type, t: Math.round(performance.now() - R.t0), name: key, el: desc(el),
        dur: timing?.duration, easing, delay: timing?.delay, iter: timing?.iterations,
      })
    }
    for (const t of ['animationstart', 'transitionrun']) root.addEventListener(t, e => grab(t, e), true)
    new MutationObserver(ms => {
      const t = Math.round(performance.now() - R.t0)
      for (const m of ms) {
        for (const n of m.addedNodes) if (n.nodeType === 1) R.muts.push({ t, op: 'add', el: desc(n) })
        for (const n of m.removedNodes) if (n.nodeType === 1) R.muts.push({ t, op: 'remove', el: desc(n) })
      }
    }).observe(root, { childList: true, subtree: true })
  }
  const poll = () => {
    const host = document.getElementById('streamclone-pulse-root')
    if (location.protocol === 'chrome-extension:') { if (document.body) attach(document as any); else requestAnimationFrame(poll) }
    else if (host?.shadowRoot) attach(host.shadowRoot)
    else requestAnimationFrame(poll)
  }
  poll()
}

export async function installRecorder(context: BrowserContext): Promise<void> {
  await context.addInitScript(RECORDER)
}

export interface Dedup { type: string; name: string; el: string; dur?: number; easing?: string; delay?: number; iter?: number; n: number; firstT: number }

export interface ActResult {
  label: string
  animations: Dedup[]
  added: { el: string; n: number }[]
  removed: { el: string; n: number }[]
  /** per sampled selector: distinct heights/tops seen frame by frame (layout stability) */
  layout?: Record<string, { frames: number; minH: number; maxH: number; heights: number[]; maxTopDelta: number }>
  note?: string
}

export async function resetRec(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).__rec?.reset())
}

export async function readRec(page: Page, label: string): Promise<ActResult> {
  const raw = await page.evaluate(() => {
    const R = (window as any).__rec
    return R ? { events: R.events, muts: R.muts } : { events: [], muts: [] }
  })
  const map = new Map<string, Dedup>()
  for (const e of raw.events) {
    const k = `${e.type}|${e.name}|${e.el}`
    const cur = map.get(k)
    if (cur) cur.n += 1
    else map.set(k, { type: e.type, name: e.name, el: e.el, dur: e.dur, easing: e.easing, delay: e.delay, iter: e.iter, n: 1, firstT: e.t })
  }
  const tally = (op: string) => {
    const m = new Map<string, number>()
    for (const x of raw.muts) if (x.op === op) m.set(x.el, (m.get(x.el) ?? 0) + 1)
    return [...m].map(([el, n]) => ({ el, n })).sort((a, b) => b.n - a.n).slice(0, 14)
  }
  return { label, animations: [...map.values()].sort((a, b) => a.firstT - b.firstT), added: tally('add'), removed: tally('remove') }
}

/**
 * Samples, every animation frame for `ms`, the height of each selector's first
 * match (and its top relative to the panel body) so a pop or jump shows as a
 * discontinuity. Runs in the page; resolves with the summary.
 */
export async function sampleLayout(page: Page, selectors: string[], ms: number): Promise<ActResult['layout']> {
  return page.evaluate(({ selectors, ms }) => new Promise<any>(resolve => {
    const root: ParentNode = document.getElementById('streamclone-pulse-root')?.shadowRoot ?? document
    const data: Record<string, { h: number[]; top: number[] }> = {}
    for (const s of selectors) data[s] = { h: [], top: [] }
    const start = performance.now()
    const frame = () => {
      for (const s of selectors) {
        const el = root.querySelector(s) as HTMLElement | null
        if (!el) { data[s].h.push(-1); data[s].top.push(NaN); continue }
        const r = el.getBoundingClientRect()
        data[s].h.push(Math.round(r.height * 10) / 10)
        data[s].top.push(Math.round(r.top * 10) / 10)
      }
      if (performance.now() - start < ms) requestAnimationFrame(frame)
      else {
        const out: any = {}
        for (const s of selectors) {
          const hs = data[s].h
          const tops = data[s].top.filter(x => !Number.isNaN(x))
          const dedup = hs.filter((x, i) => i === 0 || x !== hs[i - 1])
          out[s] = {
            frames: hs.length, minH: Math.min(...hs), maxH: Math.max(...hs), heights: dedup.slice(0, 24),
            maxTopDelta: tops.length > 1 ? Math.round(Math.max(...tops.slice(1).map((x, i) => Math.abs(x - tops[i]))) * 10) / 10 : 0,
          }
        }
        resolve(out)
      }
    }
    requestAnimationFrame(frame)
  }), { selectors, ms })
}

export const RESULTS: ActResult[] = []

/** Reset, run the action, let motion settle, then read what the page logged. */
export async function act(
  page: Page, label: string, fn: () => Promise<unknown>,
  opts: { layout?: string[]; settleMs?: number; layoutMs?: number; note?: string } = {},
): Promise<ActResult> {
  await resetRec(page)
  const settle = opts.settleMs ?? 700
  const layoutP = opts.layout ? sampleLayout(page, opts.layout, opts.layoutMs ?? settle + 200) : Promise.resolve(undefined)
  let error: string | undefined
  try { await fn() } catch (e) { error = String(e).slice(0, 200) }
  await page.waitForTimeout(settle)
  const result = await readRec(page, label)
  result.layout = await layoutP
  if (opts.note) result.note = opts.note
  if (error) result.note = `${result.note ?? ''} ERROR: ${error}`
  RESULTS.push(result)
  return result
}

export function saveResults(name: string): void {
  fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true })
  fs.writeFileSync(path.join(OUT, 'raw', `${name}.json`), JSON.stringify(RESULTS, null, 1))
  RESULTS.length = 0
}

/**
 * Frame strip: runs `fn` and takes `n` clipped screenshots back to back, then
 * lays them in one contact sheet (a blank page, no network) with the elapsed ms
 * on each frame.
 */
export async function strip(
  page: Page, context: BrowserContext, name: string,
  clip: { x: number; y: number; width: number; height: number }, fn: () => Promise<unknown>, n = 8,
): Promise<void> {
  fs.mkdirSync(OUT, { recursive: true })
  const frames: { ms: number; b64: string }[] = []
  const t0 = Date.now()
  const before = await page.screenshot({ clip })
  frames.push({ ms: -1, b64: before.toString('base64') })
  const run = fn().catch(e => console.log('strip fn failed', name, String(e).slice(0, 160)))
  for (let i = 0; i < n; i += 1) {
    const buf = await page.screenshot({ clip })
    frames.push({ ms: Date.now() - t0, b64: buf.toString('base64') })
  }
  await run
  const html = `<body style="margin:0;background:#222;display:flex;gap:6px;padding:6px;font:11px Inter,sans-serif;color:#ddd">${frames.map(f => `<figure style="margin:0"><img src="data:image/png;base64,${f.b64}" style="display:block"><figcaption>${f.ms < 0 ? 'before' : '+' + f.ms + ' ms'}</figcaption></figure>`).join('')}</body>`
  const sheet = await context.newPage()
  await sheet.setViewportSize({ width: Math.min(4000, (clip.width + 6) * frames.length + 12), height: clip.height + 40 })
  await sheet.setContent(html)
  await sheet.screenshot({ path: path.join(OUT, `strip-${name}.png`) })
  await sheet.close()
}

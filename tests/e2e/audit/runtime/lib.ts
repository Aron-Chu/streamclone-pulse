import { readFileSync } from 'node:fs'
import type { BrowserContext, CDPSession, Page, Route } from '@playwright/test'

const fx = (name: string) => JSON.parse(readFileSync(new URL(`../../fixtures/api/${name}`, import.meta.url), 'utf8'))
const IMG = (id: number) => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/1.0`
export const EMOTES = [
  { name: 'Kappa', imageUrl: IMG(25), provider: 'twitch' },
  { name: 'LUL', imageUrl: IMG(425618), provider: 'twitch' },
  { name: 'OMEGALUL', imageUrl: IMG(583089), provider: 'twitch' },
  { name: 'PogChamp', imageUrl: IMG(88), provider: 'twitch' },
  { name: 'catJAM', imageUrl: IMG(1), provider: '7tv' },
  { name: 'Sadge', imageUrl: IMG(2), provider: '7tv' },
]

export function rollupsFor(minutes: number, start = 0) {
  return Array.from({ length: minutes }, (_, i) => {
    const idx = i + start
    return {
      offsetSeconds: idx * 60,
      chatCount: 40 + ((idx * 7) % 23) + (idx % 37 === 0 ? 120 : 0),
      totalEmoteCount: 12 + (idx % 5) + (idx % 37 === 0 ? 60 : 0),
      sevenTvEmoteCount: 4,
      viewerCount: 900 + (idx % 50) * 3,
      viewerSamples: 1,
      finalized: true,
      topEmotes: EMOTES.slice(0, 4).map((e, k) => ({ ...e, count: 1 + ((idx * (k + 3)) % 11) })),
    }
  })
}

/** Live payload of `minutes` minutes (6-8h long fixture or 1h short). */
export function livePayload(minutes: number, extraMinutes = 0) {
  const f = fx('pulse-live-ready.json')
  const total = minutes + extraMinutes
  const duration = total * 60
  const rollups = rollupsFor(total)
  const peaks = Array.from({ length: Math.max(3, Math.floor(total / 12)) }, (_, i) => ({
    offsetSeconds: ((10 + i * 12) * 60) % duration, score: 90 - (i % 20), reasons: ['chat_spike'], reasonLabel: i % 2 ? 'Emote spike' : 'Peak chat',
    dominantSignal: i % 2 ? 'emote' : 'chat', chatCount: 140, emoteCount: 55,
    topEmotes: EMOTES.slice(0, 3).map(e => ({ ...e, count: 50 + i })),
  }))
  const gamesCount = Math.max(2, Math.floor(total / 90))
  const games = Array.from({ length: gamesCount }, (_, i) => ({ gameName: ['League of Legends', 'Just Chatting', 'Valorant', 'Elden Ring'][i % 4], offsetSeconds: Math.floor(duration / gamesCount) * i, durationSeconds: Math.floor(duration / gamesCount) }))
  return {
    ...f,
    startedAt: new Date(Date.now() - duration * 1000).toISOString(),
    currentOffsetSeconds: duration,
    coverageStartOffsetSeconds: 0,
    topEmotes: EMOTES.map((e, i) => ({ ...e, count: 400 - i * 50 })),
    rollups: rollups.slice(-60),
    fullRollups: rollups,
    peaks,
    games,
    coverage: { ...f.coverage, coverageStartOffsetSeconds: 0, coverageEndOffsetSeconds: duration, hasFullStreamCoverage: true, trackedFromStart: true },
  }
}

export function recapPayload(minutes: number) {
  const f = fx('pulse-offline.json')
  const duration = minutes * 60
  const rollups = rollupsFor(minutes)
  const first = f.recap.topMoments[0]
  const topMoments = Array.from({ length: 8 }, (_, i) => ({ ...first, offsetSeconds: 1800 + i * 1200, score: 92 - i * 4 }))
  const peaks = topMoments.map(m => ({ ...f.peaks[0], ...m }))
  return {
    ...f,
    startedAt: new Date(Date.now() - duration * 1000 - 3600_000).toISOString(),
    endedAt: new Date(Date.now() - 3600_000).toISOString(),
    durationSeconds: duration,
    currentOffsetSeconds: duration,
    coverageStartOffsetSeconds: 0,
    rollups: rollups.slice(-60),
    fullRollups: rollups,
    peaks,
    games: [],
    coverage: { ...f.coverage, coverageStartOffsetSeconds: 0, coverageEndOffsetSeconds: duration, hasFullStreamCoverage: true, trackedFromStart: true },
    recap: { ...f.recap, durationSeconds: duration, topMoments },
  }
}

export interface Server { set: (fn: () => unknown) => void; hits: number[] }
export async function installServer(context: BrowserContext, make: () => unknown): Promise<Server> {
  let fn = make
  const hits: number[] = []
  const serve = async (route: Route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/fixturechan') || url.pathname.startsWith('/v1/extension/pulse/streams/')) {
      hits.push(Date.now())
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(fn()) })
    } else await route.fallback()
  }
  await context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', serve)
  await context.route('https://api.streampulse.stream/v1/extension/pulse/streams/**', serve)
  return { set: f => { fn = f }, hits }
}

export const INIT_SCRIPT = `(() => {
  if (window.__rt) return
  const rt = window.__rt = { frames: [], lt: [], ls: [] }
  const loop = t => { rt.frames.push(t); requestAnimationFrame(loop) }
  requestAnimationFrame(loop)
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) rt.lt.push({ s: e.startTime, d: e.duration }) }).observe({ type: 'longtask', buffered: true }) } catch (e) {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) rt.ls.push({ s: e.startTime, v: e.value, inp: e.hadRecentInput }) }).observe({ type: 'layout-shift', buffered: true }) } catch (e) {}
  rt.now = () => performance.now()
  rt.analyze = (t0, t1) => {
    const f = rt.frames.filter(t => t >= t0 && t <= t1)
    const prevIdx = rt.frames.findIndex(t => t >= t0)
    const series = prevIdx > 0 ? [rt.frames[prevIdx - 1], ...f] : f
    const d = []
    for (let i = 1; i < series.length; i++) d.push(series[i] - series[i - 1])
    const sorted = [...d].sort((a, b) => a - b)
    const lt = rt.lt.filter(x => x.s >= t0 - 60 && x.s <= t1)
    const ls = rt.ls.filter(x => x.s >= t0 && x.s <= t1)
    return {
      durMs: Math.round(t1 - t0), frames: d.length,
      over33: d.filter(x => x > 33.5).length, over50: d.filter(x => x > 50).length,
      worstMs: Math.round((sorted[sorted.length - 1] || 0) * 10) / 10,
      p95Ms: Math.round((sorted[Math.floor(sorted.length * 0.95)] || 0) * 10) / 10,
      longTasks: lt.length, longTaskMaxMs: Math.round(Math.max(0, ...lt.map(x => x.d))), longTaskSumMs: Math.round(lt.reduce((a, x) => a + x.d, 0)),
      cls: Math.round(ls.reduce((a, x) => a + x.v, 0) * 10000) / 10000,
      clsNoInput: Math.round(ls.filter(x => !x.inp).reduce((a, x) => a + x.v, 0) * 10000) / 10000,
      shifts: ls.length,
    }
  }
})()`

export type Metrics = Record<string, number>
export async function cdpMetrics(cdp: CDPSession): Promise<Metrics> {
  const { metrics } = await cdp.send('Performance.getMetrics')
  return Object.fromEntries(metrics.map((m: { name: string; value: number }) => [m.name, m.value]))
}
export function metricDelta(a: Metrics, b: Metrics) {
  const g = (k: string) => (b[k] ?? 0) - (a[k] ?? 0)
  return {
    scriptMs: Math.round(g('ScriptDuration') * 1000), layoutMs: Math.round(g('LayoutDuration') * 1000),
    recalcMs: Math.round(g('RecalcStyleDuration') * 1000), taskMs: Math.round(g('TaskDuration') * 1000),
    layouts: g('LayoutCount'), recalcs: g('RecalcStyleCount'), nodesDelta: g('Nodes'),
  }
}
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
export type { Page }

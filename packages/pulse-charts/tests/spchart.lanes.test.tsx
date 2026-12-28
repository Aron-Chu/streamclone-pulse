// @vitest-environment jsdom

import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { writeFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { barWidthPx } from '../src/sp/bars.ts'
import { heldKnots, laneFigure, laneFitMax, laneLayout, laneOverMarks, laneRawMax, laneScaleMax, laneTick, laneWidth, snapToSlots } from '../src/sp/lanes.ts'
import { SpChart } from '../src/sp/SpChart.tsx'
import { laneBarsOf } from './laneBarsDom.ts'
import { createSpViewportStore } from '../src/sp/viewportStore.ts'
import type { SpChartData, SpChartHandle, SpChartProps, SpLane } from '../src/sp/types.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const MIN = 60_000
const START = Date.UTC(2026, 9, 11, 18, 3, 0)
const BAND = 'rgb(255 255 255 / .025)'
const W2: readonly [number, number] = [1.55, 2.15]

function data(n: number, gaps: [number, number][] = [[50, 60]]): SpChartData {
  const chat = new Float64Array(n), emotes = new Float64Array(n), viewers = new Float64Array(n), coverage = new Uint8Array(n)
  const overlay = new Float64Array(n)
  for (let i = 0; i < n; i += 1) {
    const gap = gaps.some(([a, b]) => i >= a && i < b)
    coverage[i] = gap ? 2 : i === 70 ? 1 : 0
    chat[i] = gap ? NaN : 20 + ((i * 7) % 34)
    emotes[i] = gap ? NaN : 4 + (i % 9)
    viewers[i] = gap || i === 90 ? NaN : 30_000 + i * 20
    overlay[i] = gap ? NaN : i % 5
  }
  return { startMs: START, stepMs: MIN, chat, emotes, viewers, coverage, overlay }
}

/** The session-original lane set (d3-v2 session-original.js), with a fixed spike threshold. */
function sessionLanes(d: SpChartData, more: { spike?: number; caption?: Partial<Record<string, SpLane['caption']>> } = {}): SpLane[] {
  const ov = new Float64Array(d.chat.length).map((_, i) => (i % 7 ? (i % 11) * 3 : NaN))
  return [
    { key: 'viewers', label: 'Viewers', kind: 'area', color: '#22d3ee', unit: ' viewers', smooth: true, lineOpacity: 0.85, gradient: [0.16, 0], width: W2, baseline: false, caption: more.caption?.viewers },
    { key: 'chat', label: 'Chat', kind: 'bars', color: '#a78bfa', unit: '/min', gap: 8, barOpacity: 0.12, minBarPx: 1, trend: { opacity: 0.84, width: W2 }, bg: BAND, baseline: false, caption: more.caption?.chat },
    { key: 'emotes', label: 'Emotes', kind: 'bars', color: '#34d399', unit: '/min', gap: 0, barOpacity: 0.4, spikeOpacity: 0.72, spikeAbs: more.spike ?? 9, minBarPx: 1, trend: { opacity: 0.84, width: W2 }, bg: BAND, baseline: false, caption: more.caption?.emotes },
    { key: 'overlay', label: 'Emote overlays', kind: 'line', color: '#fb7185', unit: '/min', weight: 0.55, caption: false, gap: 0, lines: [{ key: 'LUL', color: '#fb7185', values: ov }], lineOpacity: 0.95, width: [1.15, 1.7], bridge: false, bg: [BAND, 'rgb(148 163 184 / .055)'], topLine: 'rgb(148 163 184 / .18)', baseline: false },
  ]
}

const store = (count: number, initial?: { startIndex: number; endIndex: number }) =>
  createSpViewportStore({ count, initial, reducedMotion: () => true, raf: () => 0, cancelRaf: () => undefined, now: () => 0 })

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? null

describe('lanes layout and formats', () => {
  it('splits the plot under the band by weight, with per-lane gaps; the last lane takes the rest', () => {
    const d = data(195)
    const lanes = sessionLanes(d)
    const L = laneLayout({ width: 1456, height: 440, tickColumn: 56, band: true, topPx: 0, gap: 12, lanes, raw: [34_282, 757, 699, 160] })
    const b = L.lanes!
    // avail = 440 - 22 - 8 = 410; weights 1, 1, 1, 0.55 -> round(410 / 3.55) = 115
    expect(b.map(x => [x.y, x.height])).toEqual([[22, 115], [145, 115], [260, 115], [375, 65]])
    expect(b.map(x => x.dataTop - x.y)).toEqual([20, 20, 20, 20])
    expect(b.map(x => laneTick(x.max))).toEqual(['40K', '800', '800', '200'])
    // rates spans every lane; viewers is not a panel in lanes mode
    expect(L.rates).toMatchObject({ y: 22, height: 418 })
    expect(L.viewers).toBeNull()
  })

  it('fits a laneFit max 10 % over the max in view, rounded up to two figures', () => {
    expect([0, 0.5, 3, 20, 160, 699, 757, 34_282].map(laneFitMax)).toEqual([1, 1, 3.3, 22, 180, 770, 840, 38_000])
    const L = laneLayout({ width: 1456, height: 440, tickColumn: 56, band: true, topPx: 0, gap: 12, lanes: sessionLanes(data(195)), raw: [34_282, 757, 699, 160], fit: true })
    expect(L.lanes!.map(b => laneTick(b.max))).toEqual(['38K', '840', '770', '180'])
  })

  it('formats ticks like the mockup (40K, 1.5K, 800) and captions like the stat cards (34.3K, 757)', () => {
    expect([40_000, 1_500, 4_000, 800, 200, 0].map(laneTick)).toEqual(['40K', '1.5K', '4K', '800', '200', '0'])
    expect([34_282, 1_550, 757, 15.5, null].map(laneFigure)).toEqual(['34.3K', '1.6K', '757', '16', '—'])
  })

  it('eases line weight from far to near with the zoom (1 - sqrt of the visible share)', () => {
    expect(laneWidth(W2, 675, 675)).toBeCloseTo(1.55)
    expect(laneWidth(W2, 0, 675)).toBeCloseTo(2.15)
    expect(laneWidth(W2, 675 / 4, 675)).toBeCloseTo(1.55 + 0.6 * 0.5)
  })

  it('takes a lane’s max over its measured samples, within a range when given', () => {
    const d = data(120)
    const [, chat, , overlay] = sessionLanes(d)
    // chat is 20 + (7i mod 34): 53 at minute 29; minutes 0..3 hold 20, 27, 34, 41
    expect(laneRawMax(d, chat!)).toBe(53)
    expect(laneRawMax(d, chat!, 0, 3)).toBe(41)
    // a gap counts nothing, and a range past the end stops at the last sample
    expect(laneRawMax(d, chat!, 50, 59)).toBe(0)
    expect(laneRawMax(d, chat!, 118, 1000)).toBe(Math.max(20 + ((118 * 7) % 34), 20 + ((119 * 7) % 34)))
    // a line lane takes the max over every line
    expect(laneRawMax(d, overlay!, 0, 10)).toBe(30)
  })

  it('snaps a span outward to whole slots at a level', () => {
    expect(snapToSlots(12, 13, 5, 0, 100)).toEqual([10, 15])
    expect(snapToSlots(12, 13, 1, 0, 100)).toEqual([12, 13])
    expect(snapToSlots(0, 1, 10, 3, 100)).toEqual([0, 7])
  })
})

describe('SpChart lanes mode', () => {
  let root: Root | null = null
  let container: HTMLDivElement
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root?.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })
  const q = <E extends Element = Element>(sel: string) => container.querySelector<E>(sel)
  const qa = (sel: string) => [...container.querySelectorAll(sel)]
  const show = (props: Partial<SpChartProps> & { data: SpChartData }, initial?: { startIndex: number; endIndex: number }) => {
    const ref = createRef<SpChartHandle>()
    act(() =>
      root!.render(
        <SpChart
          ref={ref}
          viewport={store(props.data.chat.length, initial)}
          plotHeight={440}
          width={1456}
          barOptions={{ minSlotPx: 1.05, tolerance: 0.85, rule: 'prod', maxRects: 1500 }}
          lanes={sessionLanes(props.data)}
          minHatchPx={6}
          {...props}
        />,
      ),
    )
    return ref
  }

  it('draws one bar per minute in each bar lane, a trend over each, and no value grid or peak caps', () => {
    const d = data(675, [])
    show({ data: d })
    expect(q('svg[data-bench-plot]')!.getAttribute('data-activity-bucket-minutes')).toBe('1')
    expect(laneBarsOf(container, 'chat')).toHaveLength(675)
    expect(laneBarsOf(container, 'emotes')).toHaveLength(675)
    // one path per opacity group, not an element per bar
    expect(qa('g.spc-lane-bars path.spc-barline').length).toBeLessThanOrEqual(8)
    expect(qa('g.spc-lane-trend path')).toHaveLength(2)
    expect(q('.spc-grid')!.getAttribute('d')).toBe('')
    expect(qa('[data-activity-bar-peak], .spc-cap, .spc-peak')).toHaveLength(0)
    // the hub's single bars group and panel lines stay empty
    expect(qa('g.spc-bars rect')).toHaveLength(0)
    expect(qa('.spc-line-viewers, .spc-line-emotes')).toHaveLength(0)
  })

  it.each([undefined, false])('keeps line entry animation off for default multi-line consumers (laneFit %s)', laneFit => {
    show({ data: data(120), laneFit })
    expect(qa('path[data-lane-line]')).toHaveLength(1)
    expect(qa('.spc-line-in')).toHaveLength(0)
  })

  it('keeps the picked line entry animation inside the session opt-in', () => {
    show({ data: data(120), laneFit: true })
    expect(q('path[data-lane-line]')?.closest('.spc-line-in')).not.toBeNull()
  })

  it('stands bars on the lane floor at the lane scale, with the spike and partial opacities', () => {
    const d = data(195)
    const ref = show({ data: d })
    const lanes = ref.current!.layout()!.lanes!
    const em = lanes[2]!, floor = em.y + em.height
    const rects = laneBarsOf(container, 'emotes')
    for (const r of rects) expect(r.y + r.height).toBeCloseTo(floor, 0)
    const ops = new Set(rects.map(r => r.opacity))
    // 0.4 bars, 0.72 spikes (emotes over 9), the half-lit partial minute is not a bar here (1-min bars)
    expect(ops).toEqual(new Set(['0.4', '0.72']))
    expect(q('g.spc-lane-bars[data-lane="emotes"]')!.getAttribute('stroke')).toBe('#34d399')
    // chat lane: bars at .12 under the trend, min 1 px tall
    expect(new Set(laneBarsOf(container, 'chat').map(r => r.opacity))).toEqual(new Set(['0.12']))
  })

  it('draws each lane at the fit of the settled view with laneFit, clipped to its box', () => {
    const d = data(200, [])
    for (let i = 0; i < 200; i += 1) d.chat[i] = i >= 100 && i < 104 ? 400 : 20
    expect(laneRawMax(d, sessionLanes(d)[1]!)).toBe(400)
    expect(laneRawMax(d, sessionLanes(d)[1]!, 99.4, 99.6)).toBe(400)
    const ref = show({ data: d, laneFit: true }, { startIndex: 0, endIndex: 99 })
    const chat = ref.current!.layout()!.lanes![1]!
    expect(chat.max).toBe(laneFitMax(20))
    expect(text(q('text.spc-tk[data-lane="chat"]'))).toBe('22')
    // a bar past the view runs over the lane top, and the lane's clip cuts it there
    expect(laneBarsOf(container, 'chat').some(r => r.y < chat.y)).toBe(true)
    const wrap = q('g.spc-lane-bars[data-lane="chat"]')!.parentElement!.parentElement!
    const id = /^url\(#(.+)\)$/.exec(wrap.getAttribute('clip-path')!)![1]!
    const clip = container.querySelector('clipPath[id="' + id + '"] rect')!
    expect([clip.getAttribute('y'), clip.getAttribute('height')]).toEqual([String(chat.y), String(chat.height)])
    // the trend shares the lane's clip
    expect(q('g.spc-lane-trend[data-lane="chat"]')!.parentElement!.parentElement!.getAttribute('clip-path')).toBe('url(#' + id + ')')
    // at rest no lane is rescaled
    expect(qa('g[data-lane-fit]').filter(g => g.hasAttribute('transform'))).toHaveLength(0)
  })

  it('springs each lane to the view per frame, and a settle swaps the drawn scale with no jump (laneFit)', () => {
    const d = data(200, [])
    for (let i = 0; i < 200; i += 1) d.chat[i] = i >= 150 ? 400 : 20
    // the store jumps and settles on its next frame; the chart's spring runs on the page's rAF, both by hand
    const frames: Array<(now: number) => void> = []
    const springs: Array<(now: number) => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => springs.push(cb))
    const vp = createSpViewportStore({ count: 200, initial: { startIndex: 0, endIndex: 99 }, reducedMotion: () => true, raf: cb => frames.push(cb), cancelRaf: () => undefined, now: () => 0 })
    const ref = createRef<SpChartHandle>()
    act(() =>
      root!.render(
        <SpChart ref={ref} data={d} viewport={vp} plotHeight={440} width={1456} barOptions={{ minSlotPx: 1.05, tolerance: 0.85, rule: 'prod', maxRects: 1500 }} lanes={sessionLanes(d)} minHatchPx={6} laneFit />,
      ),
    )
    const chatFit = () => q('g.spc-lane-bars[data-lane="chat"]')!.parentElement!
    const kOf = () => {
      const m = /^matrix\(1 0 0 ([\d.]+) 0 (-?[\d.]+)\)$/.exec(chatFit().getAttribute('transform') ?? '')
      return m ? Number(m[1]) : 1
    }
    const lane = () => ref.current!.layout()!.lanes![1]!
    expect(lane().max).toBe(22)
    // the mount's one frame marks sp:chart-ready; at rest no spring runs
    expect(springs).toHaveLength(1)
    springs.length = 0
    let now = 0
    const spring = (count: number) => {
      for (let i = 0; i < count && springs.length; i += 1) springs.shift()!((now += 16))
    }

    act(() => vp.setTarget({ startIndex: 100, endIndex: 199 }))
    expect(springs).toHaveLength(1)
    spring(3)
    // mid-gesture the drawn scale stays; the lane shrinks toward the view's 440 on a y-scale about its floor
    expect(lane().max).toBe(22)
    const k0 = kOf()
    expect(k0).toBeLessThan(1)
    expect(k0).toBeGreaterThan(22 / 440)
    const floor = lane().y + lane().height
    expect(chatFit().getAttribute('transform')).toBe('matrix(1 0 0 ' + k0 + ' 0 ' + Math.round(floor * (1 - k0) * 100) / 100 + ')')
    // the max tick reads the shown scale
    const shown = 22 / k0
    expect(text(q('text.spc-tk[data-lane="chat"]'))).toBe(laneTick(+shown.toPrecision(2)))
    // the emotes lane fits the same either way (max 12)
    expect(q('g.spc-lane-bars[data-lane="emotes"]')!.parentElement!.hasAttribute('transform')).toBe(false)

    // the settle draws at 440 and rescales by the same shown max: every bar keeps its height on screen
    act(() => {
      while (frames.length) frames.shift()!(0)
    })
    expect(lane().max).toBe(440)
    // (k is written to 4 decimals)
    expect(kOf()).toBeCloseTo(440 / shown, 2)

    spring(60)
    expect(springs).toHaveLength(0)
    expect(chatFit().hasAttribute('transform')).toBe(false)
    expect(text(q('text.spc-tk[data-lane="chat"]'))).toBe('440')
  })

  it('widens bars with the zoom between settles, about their centres (laneFit, prod rule)', () => {
    const d = data(600, [])
    const frames: Array<(now: number) => void> = []
    const vp = createSpViewportStore({ count: 600, reducedMotion: () => true, raf: cb => frames.push(cb), cancelRaf: () => undefined, now: () => 0 })
    act(() =>
      root!.render(
        <SpChart data={d} viewport={vp} plotHeight={440} width={1456} barOptions={{ minSlotPx: 1.05, tolerance: 0.85, rule: 'prod', maxRects: 1500 }} lanes={sessionLanes(d)} minHatchPx={6} laneFit />,
      ),
    )
    // a bar is its path's segment, stroked at the bar's width (data units)
    const at = (sx: number) => barWidthPx(sx, 'prod') / sx
    const widths = () => qa('g.spc-lane-bars path.spc-barline').map(p => Number(p.getAttribute('stroke-width')))
    const centre = () => {
      const b = laneBarsOf(container, 'chat')[10]!
      return b.x + b.width / 2
    }
    expect(widths().every(w => Math.abs(w - at(1400 / 600)) < 1e-3)).toBe(true)
    expect(centre()).toBeCloseTo(10.5, 3)
    act(() => vp.setTarget({ startIndex: 0, endIndex: 99 }))
    // drawn at 1400 / 600 px a minute (1 px bars), shown at 14 px a minute (72 %): every bar lane's paths follow
    expect(widths().every(w => Math.abs(w - at(14)) < 1e-3)).toBe(true)
    expect(centre()).toBeCloseTo(10.5, 3)
    act(() => {
      while (frames.length) frames.shift()!(0)
    })
    // the settle draws the bars at the width the gesture showed: no jump
    expect(widths().every(w => Math.abs(w - at(14)) < 1e-3)).toBe(true)
    expect(centre()).toBeCloseTo(10.5, 3)
  })

  it('marks each lane with one max tick: in the column, or inside the lane head with no column', () => {
    const d = data(195)
    const ref = show({ data: d })
    const lanes = ref.current!.layout()!.lanes!
    const ticks = qa('text.spc-tk[data-lane]')
    expect(ticks.map(t => t.textContent)).toEqual(lanes.map(b => laneTick(b.max)))
    expect(ticks[0]!.getAttribute('x')).toBe(String(1400 + 10))
    expect(Number(ticks[0]!.getAttribute('y'))).toBeCloseTo(lanes[0]!.dataTop + 4, 1)
    expect(q('path.spc-tkmark')!.getAttribute('d')).toContain('M1400 ' + lanes[0]!.dataTop + 'h4v1h-4Z')
    show({ data: d, tickColumnPx: 0 })
    const inside = qa('text.spc-tk[data-lane]')
    expect(inside.every(t => t.getAttribute('class') === 'spc-tk spc-tk-in' && t.getAttribute('text-anchor') === 'end')).toBe(true)
    expect(inside[0]!.getAttribute('x')).toBe(String(1456 - 6))
    expect(q('path.spc-tkmark')).toBeNull()
  })

  it('names the whole stream’s peak once the view is zoomed, when the lane has a name for it', () => {
    const d = data(195)
    const lanes = sessionLanes(d, { caption: { chat: { peak: 757 } } }).map(L => ({ ...L, peakName: 'stream peak' }))
    const draw = (key: string, view?: { startIndex: number; endIndex: number }) => act(() =>
      root!.render(<SpChart key={key} data={d} viewport={store(195, view)} plotHeight={440} width={1456} lanes={lanes} />))
    draw('whole')
    expect(text(qa('.spc-lcap')[1])).toBe('Chat·, peak 757/min')
    draw('zoomed', { startIndex: 100, endIndex: 160 })
    expect(text(qa('.spc-lcap')[1])).toBe('Chat·, stream peak 757/min')
  })

  it('captions each lane in its head; caption false draws none; a passed caption wins over the plotted max', () => {
    const d = data(195)
    act(() =>
      root!.render(
        <SpChart
          data={d}
          viewport={store(195)}
          plotHeight={440}
          width={1456}
          lanes={sessionLanes(d, { caption: { viewers: { peak: 34_282 }, chat: { peak: 757, avg: 400.4 } } })}
        />,
      ),
    )
    const chips = qa('.spc-lcap')
    expect(chips.map(c => c.getAttribute('data-chart-lane-caption'))).toEqual(['viewers', 'chat', 'emotes'])
    expect(text(chips[0])).toBe('Viewers·, peak 34.3K')
    expect(text(chips[1])).toBe('Chat·, peak 757/min·, avg 400/min')
    // emotes: no caption passed -> the lane's plotted maximum (4 + 8)
    expect(text(chips[2])).toBe('Emotes·, peak 12/min')
    expect(q('[data-chart-lane-caption="overlay"]')).toBeNull()
    expect(q('[data-chart-scale-value="chat-avg"]')!.textContent).toBe('400/min')
    // an average draws its dotted hairline in that lane only
    expect(q('.spc-avg')!.getAttribute('d')!.match(/M0 /g)).toHaveLength(1)
  })

  it('joins breaks under 6 px and hatches only gaps at least 6 px wide; bridge false keeps every break', () => {
    // 600 samples on 1200 px: 2 px a minute. A 2-minute gap (4 px) joins; a 5-minute gap (10 px) breaks.
    const d = data(600, [[100, 102], [300, 305]])
    act(() =>
      root!.render(
        <SpChart data={d} viewport={store(600)} plotHeight={440} width={1256} barOptions={{ minSlotPx: 1.05, tolerance: 0.85, rule: 'prod', maxRects: 1500 }} lanes={sessionLanes(d)} minHatchPx={6} gaps={[{ startMs: START + 100 * MIN, endMs: START + 102 * MIN }, { startMs: START + 300 * MIN, endMs: START + 305 * MIN }]} />,
      ),
    )
    const viewersLine = q('g.spc-lane-area path[stroke="#22d3ee"]')!.getAttribute('d')!
    // one break (the 5-minute gap) plus the unmeasured viewer minute 90 (one slot, 2 px, joined): two runs
    expect(viewersLine.match(/M/g)).toHaveLength(2)
    const hatch = q('path.spc-hatch')!.getAttribute('d')!
    expect(hatch.match(/M/g)).toHaveLength(1)
    expect(hatch.startsWith('M300 ')).toBe(true)
    // the overlay lane (bridge false) breaks at every value-less minute
    const ov = q('path[data-lane-line="LUL"]')!.getAttribute('d')!
    expect(ov.match(/M/g)!.length).toBeGreaterThan(60)
    // without minHatchPx both gaps hatch; the viewer-less minute 90 never hatches in lanes (session-original)
    act(() => root!.render(<SpChart data={d} viewport={store(600)} plotHeight={440} width={1256} lanes={sessionLanes(d)} gaps={[{ startMs: START + 100 * MIN, endMs: START + 102 * MIN }, { startMs: START + 300 * MIN, endMs: START + 305 * MIN }]} />))
    expect(q('path.spc-hatch')!.getAttribute('d')!.match(/M/g)).toHaveLength(2)
  })

  it('caps rects per bar lane with maxRects: the level coarsens until the visible bars fit', () => {
    const d = data(675, [])
    show({ data: d, barOptions: { minSlotPx: 1.05, tolerance: 0.85, rule: 'prod', maxRects: 300 } })
    const minutes = Number(q('svg[data-bench-plot]')!.getAttribute('data-activity-bucket-minutes'))
    expect(minutes).toBeGreaterThan(1)
    for (const k of ['chat', 'emotes']) expect(laneBarsOf(container, k).length).toBeLessThanOrEqual(300)
    // default cap (600) also holds in lanes mode
    show({ data: d, barOptions: { minSlotPx: 1.05, tolerance: 0.85, rule: 'prod' } })
    for (const k of ['chat', 'emotes']) expect(laneBarsOf(container, k).length).toBeLessThanOrEqual(600)
  })

  it('dims bars outside a selection to 0.4 of their opacity and frames it on whole bars; lines keep their strength', () => {
    const d = data(195)
    show({ data: d, selected: { startMs: START + 120 * MIN, endMs: START + 121 * MIN, kind: 'minute' } })
    const chat = laneBarsOf(container, 'chat')
    const lit = chat.filter(r => r.opacity === '0.12')
    expect(lit).toHaveLength(1)
    expect(lit[0]!.x).toBeGreaterThan(120)
    expect(lit[0]!.x).toBeLessThan(121)
    expect(chat.filter(r => r.opacity === '0.048').length).toBe(chat.length - 1)
    expect(q('g.spc-lane-trend path')!.getAttribute('stroke-opacity')).toBe('0.84')
    expect(q('.spc-shade')!.getAttribute('d')).toBe('M-195 22H120V440H-195ZM121 22H390V440H121Z')
    expect(qa('.spc-grip')).toHaveLength(2)
  })

  it('dims outside a highlighted span without the dashed edges', () => {
    const d = data(195)
    show({ data: d, highlightRange: { startMs: START + 20 * MIN, endMs: START + 40 * MIN } })
    expect(q('.spc-hl-dim')).not.toBeNull()
    expect(q('.spc-hl-edge')).toBeNull()
  })

  it('labels 0:00 at the first minute’s edge when the stream started under a minute before it (session-original)', () => {
    const at = (offsetS: number, initial?: { startIndex: number; endIndex: number }) => {
      const d = { ...data(675, []), startMs: START + offsetS * 1000 }
      show({ data: d, viewportOriginMs: START }, initial)
      return qa('svg[data-bench-axis] g').filter(g => g.getAttribute('visibility') === 'visible')
    }
    // xqc: the first measured minute starts 54 s in
    const first = at(54)[0]!
    expect([first.textContent, first.getAttribute('transform'), first.lastElementChild!.getAttribute('text-anchor')]).toEqual(['0:00', 'translate(0 0)', 'start'])
    expect(at(54).map(g => g.textContent).slice(0, 2)).toEqual(['0:00', '1:00'])
    // zoomed in, it leaves with the left edge
    expect(at(54, { startIndex: 300, endIndex: 400 }).map(g => g.textContent)).not.toContain('0:00')
    // a minute or more before the data: no 0:00
    expect(at(60).map(g => g.textContent)).not.toContain('0:00')
    expect(at(90).map(g => g.textContent)).not.toContain('0:00')
  })
})

// Byte-identical hub check (no lanes): SPC_PARITY_OUT dumps the DOM of five no-lanes configurations
// so a run before and after a core change can be compared with cmp.
describe('no-lanes parity capture', () => {
  let root: Root | null = null
  let container: HTMLDivElement
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root?.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('renders the no-lanes configurations without lane nodes', () => {
    const d = data(195)
    const cfgs: (Partial<SpChartProps> & { initial?: { startIndex: number; endIndex: number } })[] = [
      { density: 'hub', barOptions: null, fixedLevelMinutes: 6 },
      { density: 'session', barOptions: { minSlotPx: 5, maxBars: 72, tolerance: 0.85, maxLevelMinutes: 10 }, captions: { rates: { peak: 53, avg: 30, unit: 'chat/min' }, viewers: { peak: 34_000, avg: 31_000, unit: 'viewers' } } },
      { density: 'session', gaps: [{ startMs: START + 50 * MIN, endMs: START + 60 * MIN }], selected: { startMs: START + 100 * MIN, endMs: START + 105 * MIN }, highlightRange: { startMs: START + 20 * MIN, endMs: START + 40 * MIN }, liveEdge: { atMs: START + 194 * MIN, pollSeq: 1, label: 'live' } },
      { density: 'session', tickColumnPx: 0, selected: { startMs: START + 10 * MIN, endMs: START + 11 * MIN, kind: 'minute' }, series: { viewers: false } },
      { density: 'session', initial: { startIndex: 40, endIndex: 80 } },
    ]
    const out: string[] = []
    for (const { initial, ...rest } of cfgs) {
      act(() => root!.render(<SpChart data={d} viewport={store(d.chat.length, initial)} plotHeight={420} width={1456} {...rest} />))
      out.push(container.innerHTML)
    }
    if (process.env.SPC_PARITY_OUT) writeFileSync(process.env.SPC_PARITY_OUT, out.join('\n\n'))
    expect(out.every(s => s.includes('data-bench-plot') && !s.includes('spc-lane') && !s.includes('spc-selband'))).toBe(true)
  })
})

/** An 11-hour stream: ~16 emotes a minute with ordinary peaks up to 136, then a goodbye wave of 377, 1,032, 856, 574. */
function goodbyeWave(): SpChartData {
  const n = 686
  const d = data(n, [])
  for (let i = 0; i < n; i += 1) d.emotes[i] = 8 + ((i * 13) % 17)
  for (const [i, v] of [[100, 112], [300, 128], [301, 136], [500, 112], [600, 90]] as const) d.emotes[i] = v
  ;[377, 1032, 856, 574].forEach((v, k) => void (d.emotes[676 + k] = v))
  return d
}
const capped = (L: SpLane): SpLane => ({ ...L, capOutliers: true })

describe('capOutliers: a goodbye wave does not flatten the lane', () => {
  it('scales to 1.6x the 99th percentile when the tallest value is over 4x it, in an hour or more of view', () => {
    const d = goodbyeWave()
    const em = capped(sessionLanes(d)[2]!)
    expect(laneRawMax(d, em)).toBe(1032)
    // 99th percentile of 686 minutes is the 7th tallest (index 678): 112; reach 1.6x = 179.2
    expect(laneScaleMax(d, em)).toBeCloseTo(179.2)
    expect(laneTick(laneFitMax(laneScaleMax(d, em)))).toBe('200')
    // the ordinary peak (136) stands at 68 % of the lane instead of 12 %
    expect(136 / laneFitMax(laneScaleMax(d, em))).toBeGreaterThan(0.6)
  })

  it('leaves a real peak alone: under 4x the 99th percentile the lane fits its tallest value', () => {
    const d = goodbyeWave()
    // like LUL on that stream: 57 against a 99th percentile of 15
    for (let i = 0; i < 686; i += 1) d.emotes[i] = i % 50 === 0 ? 15 : i % 3
    d.emotes[400] = 57
    const em = capped(sessionLanes(d)[2]!)
    expect(laneScaleMax(d, em)).toBe(57)
  })

  it('never caps a lane that did not ask, a view under an hour, or a lane of zeros', () => {
    const d = goodbyeWave()
    const [, , em] = sessionLanes(d)
    expect(laneScaleMax(d, em!)).toBe(1032)
    // zoomed to the last 15 minutes the wave is the shape
    expect(laneScaleMax(d, capped(em!), 671, 685)).toBe(1032)
    const z = data(120, [])
    z.emotes.fill(0)
    z.emotes[60] = 4
    expect(laneScaleMax(z, capped(sessionLanes(z)[2]!))).toBe(4)
  })

  // 29 Nov (Aron: "this still has the emote and chat line bug"): xQc's 28 Nov goodbye ran 11 minutes, 7 of 592 over
  // 200, so the 99th percentile sat inside the wave and the cap never fired. The fixtures above had a 4-minute wave.
  it('caps a wave longer than 1 % of the view, measuring the rest without it', () => {
    const n = 600
    const d = data(n, [])
    for (let i = 0; i < n; i += 1) d.emotes[i] = 8 + ((i * 13) % 17)
    for (const [i, v] of [[100, 112], [300, 128], [301, 136], [500, 112]] as const) d.emotes[i] = v
    ;[300, 150, 210, 220, 215, 160, 700, 800, 450, 60, 20].forEach((v, k) => void (d.emotes[586 + k] = v))
    const em = capped(sessionLanes(d)[2]!)
    // the whole view's 99th percentile (the 7th tallest) is the wave's 210, and 800 is under 4 times it
    expect(800).toBeLessThan(4 * 210)
    // without the 10 minutes either side of 800 it is 24; the scale reaches 1.6 x 210 from the whole view
    expect(laneScaleMax(d, em)).toBeCloseTo(336)
    const box = { key: 'emotes', raw: 800, x: 0, y: 0, width: 800, height: 60, dataTop: 20, max: laneFitMax(laneScaleMax(d, em)), ticks: [] }
    // the 300 ramp fits; one mark for the run past the top, at 800
    expect(laneOverMarks(d, em, box, 0, n - 1, 10)).toEqual([{ key: 'emotes:592', i: 593, v: 800, color: em.color }])
  })

  it('never caps a stretch longer than the wave window: that is the stream shape', () => {
    const n = 600
    const d = data(n, [])
    for (let i = 0; i < n; i += 1) d.emotes[i] = i >= 200 && i < 240 ? 250 + ((i * 7) % 101) : 8 + ((i * 13) % 17)
    const em = capped(sessionLanes(d)[2]!)
    expect(laneScaleMax(d, em)).toBe(laneRawMax(d, em))
  })

  it('caps a line lane over every line, and marks one run per wave at its tallest sample', () => {
    const d = goodbyeWave()
    const lanes = sessionLanes(d)
    const ov = new Float64Array(686).map((_, i) => (i >= 676 && i < 680 ? [120, 468, 300, 200][i - 676]! : 1 + (i % 19)))
    const line = capped({ ...lanes[3]!, lines: [{ key: 'xqcL', color: '#f43f5e', values: ov }, { key: 'LUL', color: '#fb7185', values: new Float64Array(686).fill(2) }] })
    expect(laneScaleMax(d, line)).toBeCloseTo(1.6 * 19)
    const box = { key: 'overlay', raw: 468, x: 0, y: 0, width: 800, height: 60, dataTop: 20, max: laneFitMax(laneScaleMax(d, line)), ticks: [] }
    expect(laneOverMarks(d, line, box, 0, 685, 10)).toEqual([{ key: 'overlay:676', i: 677, v: 468, color: '#f43f5e' }])
    // an uncapped box has no marks
    expect(laneOverMarks(d, line, { ...box, max: 520 }, 0, 685, 10)).toEqual([])
  })
})

describe('capOutliers in SpChart', () => {
  let root: Root | null = null
  let container: HTMLDivElement
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root?.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })
  const mount = (lanes: SpLane[], d: SpChartData, initial?: { startIndex: number; endIndex: number }) => {
    const ref = createRef<SpChartHandle>()
    act(() =>
      root!.render(
        <SpChart ref={ref} data={d} viewport={store(d.chat.length, initial)} plotHeight={440} width={1456} barOptions={{ minSlotPx: 1.05, tolerance: 0.85, rule: 'prod', maxRects: 1500 }} lanes={lanes} minHatchPx={6} laneFit />,
      ),
    )
    return ref
  }

  it('fits the emote lane to the stream, keeps the true raw, and puts one ▲ chip over the wave', () => {
    const d = goodbyeWave()
    const lanes = sessionLanes(d).map((L, k) => (k === 2 ? capped(L) : L))
    const ref = mount(lanes, d)
    const em = ref.current!.layout()!.lanes![2]!
    expect([em.raw, laneTick(em.max)]).toEqual([1032, '200'])
    expect(container.querySelector('text.spc-tk[data-lane="emotes"]')?.textContent).toBe('200')
    const chips = [...container.querySelectorAll('.spc-over')]
    expect(chips.map(c => c.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['▲ 1.0K'])
    expect(chips[0]!.getAttribute('data-chart-lane-over')).toBe('emotes')
    // a settle layer (hidden while the view moves), at the lane's data top (under its caption), near the plot's right end
    expect(chips[0]!.hasAttribute('data-spc-settle')).toBe(true)
    expect((chips[0] as HTMLElement).style.top).toBe(em.dataTop + 'px')
    expect(chips[0]!.getAttribute('data-edge')).toBe('end')
    // a .spc-chip like the captions: the series colour on the ▲ only, the figure in .spc-n
    expect(chips[0]!.classList.contains('spc-chip')).toBe(true)
    expect((chips[0] as HTMLElement).style.color).toBe('')
    expect((chips[0]!.querySelector('.spc-over-up') as HTMLElement).style.color).not.toBe('')
    expect(text(chips[0]!.querySelector('.spc-n'))).toBe('1.0K')
  })

  it('shows the wave at its own scale when zoomed to it, with no chip', () => {
    const d = goodbyeWave()
    const lanes = sessionLanes(d).map((L, k) => (k === 2 ? capped(L) : L))
    const ref = mount(lanes, d, { startIndex: 671, endIndex: 685 })
    expect(ref.current!.layout()!.lanes![2]!.max).toBe(laneFitMax(1032))
    expect(container.querySelectorAll('.spc-over')).toHaveLength(0)
  })

  it('draws no chip for lanes without capOutliers', () => {
    const d = goodbyeWave()
    const ref = mount(sessionLanes(d), d)
    expect(ref.current!.layout()!.lanes![2]!.max).toBe(laneFitMax(1032))
    expect(container.querySelectorAll('.spc-over')).toHaveLength(0)
  })
})

describe('held viewers: the line runs through the samples, not every held minute', () => {
  it("keeps the first point of each stretch of equal values and the run's last point", () => {
    const P = [10, 10, 10, 20, 20, 15, 15, 15].map((y, x) => ({ x, y }))
    expect(heldKnots(P).map(p => p.x)).toEqual([0, 3, 5, 7])
    expect(heldKnots([{ x: 0, y: 1 }, { x: 1, y: 1 }]).map(p => p.x)).toEqual([0, 1])
    expect(heldKnots([{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }]).map(p => p.x)).toEqual([0, 2])
  })

  let root: Root | null = null
  let container: HTMLDivElement
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root?.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  // 120 minutes, a new viewer sample every 5 minutes held between them; a 10-minute coverage gap at 60
  function heldData(): SpChartData {
    const d = data(120, [[60, 70]])
    for (let i = 0; i < 120; i += 1) d.viewers[i] = i >= 60 && i < 70 ? NaN : 30_000 + Math.floor(i / 5) * 400
    return d
  }
  const gaps = [{ startMs: START + 60 * MIN, endMs: START + 70 * MIN }]
  const draw = (held: boolean) => {
    const d = heldData()
    const lanes = sessionLanes(d).map(L => (L.key === 'viewers' ? { ...L, held } : L))
    act(() => root!.render(<SpChart data={d} viewport={store(120)} plotHeight={440} width={1256} lanes={lanes} minHatchPx={6} gaps={gaps} />))
    const line = container.querySelector('g.spc-lane-area path[stroke="#22d3ee"]')!.getAttribute('d')!
    const fill = container.querySelector('g.spc-lane-area path.spc-lane-fill')?.getAttribute('d') ?? ''
    const hatch = container.querySelector('path.spc-hatch')!.getAttribute('d')!
    return { line, fill, hatch }
  }
  const segments = (d: string) => d.split('M').filter(Boolean).map(r => (r.match(/C/g) ?? []).length)

  it('draws one curve segment per sample, both runs reaching their ends, with the gap and hatch as before', () => {
    const before = draw(false)
    const after = draw(true)
    // two runs either side of the gap; every minute is a knot without held (59 and 49 segments)
    expect(segments(before.line)).toEqual([59, 49])
    // held: minutes 0, 5, ... 55 and 59 (12 segments); 70, 75, ... 115 and 119 (10 segments)
    expect(segments(after.line)).toEqual([12, 10])
    // the runs start and end where they did, so the fill and the coverage gap keep their edges
    const ends = (d: string) => d.split('M').filter(Boolean).map(r => [r.split(/[ C]/)[0], r.trim().split(' ').slice(-2)[0]])
    expect(ends(after.line)).toEqual(ends(before.line))
    expect(after.hatch).toBe(before.hatch)
    expect(after.fill.match(/Z/g)?.length ?? 0).toBe(before.fill.match(/Z/g)?.length ?? 0)
  })
})

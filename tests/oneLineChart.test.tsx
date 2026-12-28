// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES } from '../src/background/injectChunk.ts'
import type { ExtensionPeak, ExtensionRollup } from '../src/shared/messages.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { DEFAULT_CHART_LOOK, normalizeChartLook } from '../src/shared/storage.ts'
import { offUsual, OneLineChart, type OneLineChartProps } from '../src/ui/OneLineChart.tsx'
import { between, curve, oneLineShape, POINTS } from '../src/ui/oneLineShape.ts'

vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn(() => Promise.reject(new Error('no worker'))) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEKW = { name: 'KEKW', imageUrl: 'https://cdn.7tv.app/emote/a/1x.webp', count: 9, provider: '7tv' }
const row = (minute: number, chat: number, extra: Partial<ExtensionRollup> = {}): ExtensionRollup => ({
  offsetSeconds: minute * 60, chatCount: chat, emoteCount: Math.round(chat / 2), totalEmoteCount: Math.round(chat / 2), viewerCount: 1000 + minute, topEmotes: [], ...extra,
} as ExtensionRollup)
const rows = Array.from({ length: 120 }, (_, i) => row(i, i === 40 ? 500 : 100, i === 40 ? { topEmotes: [KEKW] as never } : {}))
const spike = { offsetSeconds: 2400, score: 1, topEmotes: [KEKW] } as unknown as ExtensionPeak

let root: Root
let box: HTMLDivElement
const props = (over: Partial<OneLineChartProps> = {}): OneLineChartProps => ({
  rows, recent: rows, peaks: [spike], now: { chat: 120, emotes: 50, viewers: 1119 }, viewerMeta: '+3 · 5m', showViewers: true,
  look: DEFAULT_CHART_LOOK, onLane: vi.fn(), range: 'full', onRange: vi.fn(), durationSeconds: 7200, pinned: null,
  onPick: vi.fn(), onClear: vi.fn(), backendUrl: 'https://api.example.test', ...over,
})
const draw = (over: Partial<OneLineChartProps> = {}) => {
  const all = props(over)
  act(() => root.render(<OneLineChart {...all} />))
  return all
}
const slider = () => box.querySelector<SVGSVGElement>('[role="slider"]')!
const key = (name: string) => act(() => { slider().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
const text = (selector: string) => box.querySelector(selector)?.textContent

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  box = document.createElement('div')
  root = createRoot(box)
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
})

describe('the shape of the line', () => {
  it('keeps a spike at its full height and ends on the latest minute', () => {
    const shape = oneLineShape(rows.map(each => each.chatCount), [40], 156, false)
    expect(shape.ys).toHaveLength(POINTS)
    expect(shape.at[shape.spikes[0]!]).toBe(40)
    expect(shape.ys[shape.spikes[0]!]).toBeCloseTo(Math.min(...shape.ys))
    expect(shape.ys[shape.spikes[0]!]).toBeCloseTo(Math.min(...shape.tops))
    expect(shape.bar(119)).toBe(shape.tops.length - 1)
  })

  it('breaks where nothing was recorded instead of drawing a zero', () => {
    const values = rows.map((each, i) => (i >= 60 && i < 80 ? null : each.chatCount))
    const shape = oneLineShape(values, [], 156, false)
    expect(shape.ys.some(Number.isNaN)).toBe(true)
    expect(curve(shape.ys, 326).match(/M/g)).toHaveLength(2)
    expect(curve(shape.ys, 326)).not.toContain('NaN')
  })

  it('starts viewers under their lowest count, not at zero', () => {
    const shape = oneLineShape([1000, 1010, 1020], [1], 156, true)
    expect(shape.spikes).toEqual([])
    expect(Math.max(...shape.ys) - Math.min(...shape.ys)).toBeGreaterThan(90)
  })

  it('moves between two lines, and only where both have a point', () => {
    expect(between([0, Number.NaN, 10], [10, 5, Number.NaN], 0.5)).toEqual([5, 5, Number.NaN])
  })
})

describe('the single graph', () => {
  it('opens on chat with the live number, three tabs and the busiest minute', () => {
    const all = draw()
    expect(text('.ol-num')).toBe('120')
    expect(text('.ol-label')).toBe('Messages a minute')
    expect([...box.querySelectorAll('[data-lane]')].map(tab => tab.textContent)).toEqual(['Chat', 'Emotes', 'Viewers'])
    expect(box.querySelectorAll('.ol-face')).toHaveLength(1)
    expect(text('.ol-best')).toBe('Busiest at 0:40500 a minute')
    act(() => box.querySelector<HTMLElement>('[data-lane="viewers"]')!.click())
    expect(all.onLane).toHaveBeenCalledWith('viewers')
  })

  it('draws viewers as a line only, with the words the panel already uses', () => {
    draw({ look: { ...DEFAULT_CHART_LOOK, lane: 'viewers' } })
    expect(text('.ol-num')).toBe('1,119')
    expect(text('.ol-sub')).toBe('+3 · 5m')
    expect(box.querySelector('[data-ol="bars"]')!.getAttribute('d')).toBe('')
    expect(box.querySelector('[data-ol="line"]')!.getAttribute('d')).toMatch(/^M/)
    expect(box.querySelectorAll('.ol-face')).toHaveLength(0)
  })

  it('falls back to chat when there are no viewer samples', () => {
    draw({ showViewers: false, look: { ...DEFAULT_CHART_LOOK, lane: 'viewers' } })
    expect(box.querySelectorAll('[data-lane]')).toHaveLength(2)
    expect(text('.ol-label')).toBe('Messages a minute')
  })

  it('reads and keeps a minute from the keyboard', () => {
    const all = draw()
    key('Home')
    expect(text('.ol-num')).toBe('100')
    expect(text('.ol-sub')).toBe('0:00 into the stream')
    expect(slider().getAttribute('aria-valuetext')).toBe('0:00, 100 messages a minute')
    key('Enter')
    expect(all.onPick).toHaveBeenCalledWith(0)
    key('Escape')
    expect(text('.ol-num')).toBe('120')
  })

  it('holds a picked minute, and lets go of it on a second press', () => {
    const all = draw({ pinned: 40 })
    expect(text('.ol-num')).toBe('500')
    expect(text('.ol-sub')).toBe('0:40 into the stream')
    act(() => box.querySelector<HTMLElement>('.ol-best')!.click())
    expect(all.onClear).toHaveBeenCalledOnce()
    expect(all.onPick).not.toHaveBeenCalled()
  })

  it('offers only ranges shorter than the stream', () => {
    draw({ durationSeconds: 2400 })
    expect([...box.querySelectorAll('.ol-chips button')].map(chip => chip.textContent)).toEqual(['30 min', 'Whole stream'])
    draw({ durationSeconds: 900 })
    expect(box.querySelector('.ol-chips')).toBeNull()
  })

  it('says why it is empty and draws no line', () => {
    draw({ rows: [], recent: [], empty: 'Waiting for chat' })
    expect(text('.ol-none')).toBe('Waiting for chat')
    expect(slider()).toBeNull()
  })

  it('compares with the half hour before, once five minutes are recorded', () => {
    expect(offUsual(130, rows.slice(60), 'chat')).toBe(30)
    expect(offUsual(130, rows.slice(0, 5), 'chat')).toBeNull()
    expect(offUsual(null, rows, 'chat')).toBeNull()
  })
})

describe('the saved view and its script', () => {
  it('opens on the three lines and takes only known values', () => {
    expect(DEFAULT_CHART_LOOK).toMatchObject({ graph: 'three', lane: 'chat' })
    expect(normalizeChartLook({ graph: 'one', lane: 'emotes' })).toMatchObject({ graph: 'one', lane: 'emotes' })
    expect(normalizeChartLook({ graph: 'two', lane: 'x' })).toMatchObject({ graph: 'three', lane: 'chat' })
  })

  it('is a fixed file the worker injects on an exact, empty message', () => {
    expect(HOSTED_CHUNK_FILES.ONE_LINE_SCRIPT).toBe('content/one-line.js')
    expect(parseBackgroundRequest({ type: 'ONE_LINE_SCRIPT' })).toEqual({ type: 'ONE_LINE_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'ONE_LINE_SCRIPT', file: 'content/other.js' })).toBeNull()
  })
})

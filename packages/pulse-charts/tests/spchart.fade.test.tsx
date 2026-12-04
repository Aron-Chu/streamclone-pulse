// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { snapshotBars, SP_FADE_MS } from '../src/sp/fade.ts'
import { SpChart } from '../src/sp/SpChart.tsx'
import { createSpViewportStore } from '../src/sp/viewportStore.ts'
import type { SpBarOptions, SpChartData, SpRange } from '../src/sp/types.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const MIN = 60_000
const SESSION: SpBarOptions = { minSlotPx: 5, maxBars: 72, tolerance: 0.85, maxLevelMinutes: 10 }
const START = Date.UTC(2026, 9, 11, 18, 3, 0)

function sessionData(n = 195): SpChartData {
  const chat = new Float64Array(n), emotes = new Float64Array(n), viewers = new Float64Array(n), coverage = new Uint8Array(n)
  for (let i = 0; i < n; i += 1) {
    chat[i] = 20 + ((i * 7) % 34)
    emotes[i] = 4 + (i % 9)
    viewers[i] = 30_000 + i * 20
  }
  return { startMs: START, stepMs: MIN, chat, emotes, viewers, coverage }
}

interface FakeAnim {
  el: Element
  keyframes: Keyframe[]
  timing: KeyframeAnimationOptions
  cancelled: boolean
  onfinish: (() => void) | null
  cancel(): void
}

describe('SpChart settle fade (board 4A)', () => {
  let root: Root | null = null
  let container: HTMLDivElement
  let anims: FakeAnim[] = []
  let reduced = false
  let t = 0, id = 0
  let queue = new Map<number, (now: number) => void>()

  beforeEach(() => {
    anims = []
    reduced = false
    t = 0
    queue = new Map()
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduced && q.includes('reduce') }))
    ;(Element.prototype as { animate?: unknown }).animate = function (this: Element, keyframes: Keyframe[], timing: KeyframeAnimationOptions) {
      const a: FakeAnim = { el: this, keyframes, timing, cancelled: false, onfinish: null, cancel: () => void (a.cancelled = true) }
      anims.push(a)
      return a as unknown as Animation
    }
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    container.remove()
    delete (Element.prototype as { animate?: unknown }).animate
    vi.unstubAllGlobals()
  })

  const q = (sel: string) => container.querySelector(sel)
  const qa = (sel: string) => [...container.querySelectorAll(sel)]
  const mount = () => {
    const store = createSpViewportStore({
      count: 195,
      reducedMotion: () => false,
      now: () => t,
      raf: cb => (queue.set(++id, cb), id),
      cancelRaf: k => void queue.delete(k),
    })
    act(() => root!.render(<SpChart data={sessionData()} viewport={store} plotHeight={420} width={1456} barOptions={SESSION} />))
    return store
  }
  const frame = () => {
    t += 16
    const cbs = [...queue.values()]
    queue.clear()
    cbs.forEach(cb => cb(t))
  }
  const zoom = (store: ReturnType<typeof mount>, r: SpRange) => {
    act(() => store.setTarget(r))
    for (let k = 0; k < 100 && store.isMoving(); k += 1) act(() => frame())
  }

  it('fades the new bars in over the old ones when a settle changes the bar step', () => {
    const store = mount()
    const before = qa('rect.spc-bar').length
    zoom(store, { startIndex: 20, endIndex: 79 })
    const after = qa('rect.spc-bar').length
    expect(after).not.toBe(before)
    const old = q('g.spc-fade-old')!
    expect(old).not.toBeNull()
    // the copy sits just under the live layer, wears renamed bars, and is hidden from bar queries
    const live = q('g.spc-barlayer:not(.spc-fade-old)')!
    expect(old.nextElementSibling).toBe(live)
    expect(old.querySelectorAll('rect.spc-bar')).toHaveLength(0)
    expect(old.querySelectorAll('rect.spc-bar-o')).toHaveLength(before)
    expect(old.getAttribute('aria-hidden')).toBe('true')
    // two whole-layer opacity animations, nothing per bar
    expect(anims).toHaveLength(2)
    expect(anims.map(a => a.el)).toEqual([old, live])
    expect(anims.map(a => a.keyframes.map(k => k.opacity))).toEqual([[1, 0], [0, 1]])
    expect(anims.every(a => a.timing.duration === SP_FADE_MS)).toBe(true)
    // the copy goes when its fade ends
    act(() => anims[0]!.onfinish?.())
    expect(q('g.spc-fade-old')).toBeNull()
  })

  it('copies lane bars with their hooks renamed, so lane bar queries and frame writes skip the copy', () => {
    const NS = 'http://www.w3.org/2000/svg'
    const layer = document.createElementNS(NS, 'g')
    layer.setAttribute('class', 'spc-barlayer')
    layer.innerHTML =
      '<g class="spc-bars"></g><g clip-path="url(#c)"><g data-lane-fit="" transform="scale(1 2)">' +
      '<g class="spc-lane-bars" data-lane="chat" stroke="#a78bfa"><path class="spc-barline" d="M1 2V9" stroke-width="3" data-bar-count="4" data-lane-partial=""></path></g></g></g>'
    expect(snapshotBars(document.createElementNS(NS, 'g'))).toBeNull()
    const old = snapshotBars(layer)!
    expect(old.getAttribute('class')).toBe('spc-barlayer spc-fade-old')
    expect(old.querySelector('g.spc-lane-bars, path.spc-barline, [data-lane], [data-lane-fit], [data-bar-count]')).toBeNull()
    const path = old.querySelector('g.spc-lane-bars-o path.spc-barline-o')!
    expect([path.getAttribute('stroke-width'), path.getAttribute('d')]).toEqual(['3', 'M1 2V9'])
    expect(old.querySelector('[transform]')!.getAttribute('transform')).toBe('scale(1 2)')
    // the live layer is untouched
    expect(layer.querySelectorAll('[data-lane="chat"] path.spc-barline[data-bar-count="4"]')).toHaveLength(1)
  })

  it('a new gesture cuts the fade short: animations cancelled, copy removed', () => {
    const store = mount()
    zoom(store, { startIndex: 20, endIndex: 79 })
    expect(q('g.spc-fade-old')).not.toBeNull()
    act(() => store.setTarget({ startIndex: 25, endIndex: 84 }))
    act(() => frame())
    expect(q('g.spc-fade-old')).toBeNull()
    expect(anims.slice(0, 2).every(a => a.cancelled)).toBe(true)
  })

  it('does not fade when the step stays (a pan) or under reduced motion', () => {
    const store = mount()
    zoom(store, { startIndex: 20, endIndex: 79 })
    act(() => anims[0]!.onfinish?.())
    anims = []
    zoom(store, { startIndex: 30, endIndex: 89 })
    expect(anims).toHaveLength(0)
    expect(q('g.spc-fade-old')).toBeNull()
    reduced = true
    zoom(store, { startIndex: 0, endIndex: 194 })
    expect(anims).toHaveLength(0)
    expect(q('g.spc-fade-old')).toBeNull()
  })
})

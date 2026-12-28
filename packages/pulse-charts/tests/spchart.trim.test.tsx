// @vitest-environment jsdom

// The Trimmer: a drag picks a span on whole bars, the grips move it by pointer or keyboard, Escape drops it.
import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SpChart } from '../src/sp/SpChart.tsx'
import { navOverview, spanBar } from '../src/sp/trim.tsx'
import { createSpViewportStore } from '../src/sp/viewportStore.ts'
import type { SpChartData, SpChartHandle, SpChartProps, SpViewportStore } from '../src/sp/types.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const MIN = 60_000
const START = Date.UTC(2026, 9, 11, 18, 0, 0)
const N = 200
const PW = 1000
/** px per minute */
const SX = PW / N

function data(n = N, startMs = START): SpChartData {
  const chat = new Float64Array(n), emotes = new Float64Array(n), viewers = new Float64Array(n), coverage = new Uint8Array(n)
  for (let i = 0; i < n; i += 1) {
    const gap = i >= 50 && i < 60
    coverage[i] = gap ? 2 : 0
    chat[i] = gap ? NaN : i < 50 ? 10 : 30
    emotes[i] = gap ? NaN : 4
    viewers[i] = gap ? NaN : 1000
  }
  return { startMs, stepMs: MIN, chat, emotes, viewers, coverage }
}
const still = (count = N) => createSpViewportStore({ count, reducedMotion: () => true, raf: () => 0, cancelRaf: () => undefined, now: () => 0 })
const at = (minute: number) => START + minute * MIN

describe('range averages', () => {
  it('skip not-recorded minutes and never read them as zero', () => {
    expect(spanBar(data(), at(40), at(70))).toMatchObject({ chat: 20, emotes: 4, viewers: 1000, observed: 20, expected: 30, partial: true })
    expect(spanBar(data(), at(0), at(50))).toMatchObject({ chat: 10, observed: 50, expected: 50, partial: false })
    expect(spanBar(data(), at(50), at(60))).toMatchObject({ emotes: null, viewers: null, observed: 0, expected: 10 })
  })

  it('average chat and emotes over the minutes whose chat was read; a real 0 is read', () => {
    const d = data()
    // viewers only from 10 to 20, where the emote count is a 0 nobody read; a quiet 0 from 20 to 30
    for (let i = 10; i < 20; i += 1) (d.chat as Float64Array)[i] = NaN, (d.emotes as Float64Array)[i] = 0
    for (let i = 20; i < 30; i += 1) (d.chat as Float64Array)[i] = 0
    const none = spanBar(d, at(10), at(20))
    expect(none).toMatchObject({ chat: NaN, emotes: null, viewers: 1000, observed: 0, expected: 10, partial: true })
    expect(spanBar(d, at(0), at(20))).toMatchObject({ chat: 10, emotes: 4, viewers: 1000, observed: 10, expected: 20, partial: true })
    expect(spanBar(d, at(20), at(30))).toMatchObject({ chat: 0, emotes: 4, observed: 10, expected: 10, partial: false })
  })

  it('the overview draws at most the bars asked for, with none over a gap', () => {
    const o = navOverview(data(), 20)
    expect(o.width).toBe(20)
    expect(o.d.match(/M/g)).toHaveLength(19)
    expect(o.d).not.toContain('NaN')
  })
})

describe('Trimmer', () => {
  let root: Root | null = null
  let box: HTMLDivElement
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    box = document.createElement('div')
    document.body.appendChild(box)
    root = createRoot(box)
  })
  afterEach(() => {
    act(() => root?.unmount())
    root = null
    box.remove()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const onRange = vi.fn(), onBarClick = vi.fn()
  const show = (viewport: SpViewportStore, more: Partial<SpChartProps> = {}) => {
    act(() => root!.render(
      <SpChart data={data()} viewport={viewport} plotHeight={400} width={PW} tickColumnPx={0} fixedLevelMinutes={5} dragPick="always" onRange={onRange} onBarClick={onBarClick} {...more} />,
    ))
  }
  beforeEach(() => void (onRange.mockClear(), onBarClick.mockClear()))
  const plot = () => box.querySelector<SVGSVGElement>('svg[data-bench-plot]')!
  const grips = () => [...box.querySelectorAll<HTMLButtonElement>('.spc-grip')]
  const fire = (el: EventTarget, type: string, minute: number, init: object = {}) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: minute * SX, ...init })
    Object.defineProperty(e, 'pointerId', { value: (init as { pointerId?: number }).pointerId ?? 1 })
    Object.defineProperty(e, 'pointerType', { value: (init as { pointerType?: string }).pointerType ?? 'mouse' })
    act(() => void el.dispatchEvent(e))
  }
  const down = (minute: number, init?: object) => fire(plot(), 'pointerdown', minute, init)
  const move = (minute: number, init: object = {}) => fire(window, 'pointermove', minute, { buttons: 1, ...init })
  const up = (minute: number) => (fire(window, 'pointerup', minute), fire(plot(), 'click', minute))
  const drag = (a: number, b: number) => (down(a), move(b), up(b))
  const key = (el: EventTarget, k: string) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
    act(() => void el.dispatchEvent(e))
    return e
  }
  const last = () => {
    const r = onRange.mock.calls.at(-1)?.[0]
    return r && [(r.startMs - START) / MIN, (r.endMs - START) / MIN]
  }

  it('a drag gives the range on whole bars, either way, and its click opens nothing', () => {
    show(still())
    drag(22, 63)
    expect(last()).toEqual([20, 65])
    drag(63, 22)
    expect(last()).toEqual([20, 65])
    expect(onBarClick).not.toHaveBeenCalled()
    expect(grips()).toHaveLength(2)
    // a drag that comes back to where it began is still a drag
    down(22), move(40), move(22), up(22)
    expect(last()).toEqual([20, 25])
    // a press without a drag stays a click: it drops the range and opens the bar
    down(100), up(100)
    expect(last()).toBeNull()
    expect(onBarClick).toHaveBeenCalledTimes(1)
  })

  it('leaves touch to the page, ignores a second pointer, and ends on cancel', () => {
    show(still())
    down(22, { pointerType: 'touch' }), move(63, { pointerType: 'touch' })
    expect(onRange).not.toHaveBeenCalled()
    down(22), move(63, { pointerId: 2 })
    expect(onRange).not.toHaveBeenCalled()
    fire(window, 'pointercancel', 30)
    move(63)
    expect(onRange).not.toHaveBeenCalled()
  })

  it('drops the window listeners when it unmounts mid-drag, and tells the page the range is gone', () => {
    show(still())
    down(22), move(63)
    act(() => root!.render(null))
    expect(last()).toBeNull()
    const calls = onRange.mock.calls.length
    move(90)
    expect(onRange).toHaveBeenCalledTimes(calls)
  })

  it('the grips move by keyboard, never cross, and say their time', () => {
    show(still(), { density: 'session' })
    drag(20, 38)
    const [a, b] = grips() as [HTMLButtonElement, HTMLButtonElement]
    expect([a.getAttribute('role'), a.getAttribute('aria-label'), b.getAttribute('aria-label')]).toEqual(['slider', 'Picked time, start', 'Picked time, end'])
    expect(b.getAttribute('aria-valuetext')).toBe('0:40, 20m picked')
    b.focus()
    key(b, 'ArrowRight')
    expect(last()).toEqual([20, 45])
    expect(document.activeElement).toBe(b)
    key(b, 'ArrowLeft'), key(a, 'ArrowLeft')
    expect(last()).toEqual([15, 40])
    key(a, 'End')
    expect(last()).toEqual([35, 40])
    key(a, 'ArrowRight')
    expect(last()).toEqual([35, 40])
    key(b, 'End'), key(a, 'Home')
    expect(last()).toEqual([0, N])
  })

  it('a grip moved past the view pans it', () => {
    const store = still()
    show(store)
    act(() => store.setTarget({ startIndex: 40, endIndex: 79 }, { animate: false }))
    down(0), move(PW / SX), up(PW / SX)
    expect(last()).toEqual([40, 80])
    key(grips()[1]!, 'ArrowRight')
    expect(last()).toEqual([40, 85])
    expect(store.getTarget()).toEqual({ startIndex: 45, endIndex: 84 })
  })

  it('names both days when the span crosses midnight, and only then', () => {
    vi.useFakeTimers()
    const midnight = new Date(2026, 9, 12).getTime()
    const said = () => (act(() => void vi.advanceTimersByTime(800)), box.querySelector('[data-chart-pick-status]')!.textContent!)
    const text = () => grips().map(g => g.getAttribute('aria-valuetext')!)
    // midnight is minute 100
    show(still(), { density: 'hub', data: data(N, midnight - 100 * MIN) })
    drag(50, 120)
    expect(text()[0]).toMatch(/^Oct 11, 11:10\sPM, 1h 15m picked$/)
    expect(text()[1]).toMatch(/^Oct 12, 12:25\sAM, 1h 15m picked$/)
    expect(box.querySelector('.spc-trim .spc-tl')!.textContent).toMatch(/^Oct 11, 11:10\sPM/)
    expect(said()).toMatch(/^Picked Oct 11, 11:10\sPM to Oct 12, 12:25\sAM, 1h 15m$/)
    // a span that ends at midnight stays on its day
    drag(50, 98)
    expect(text()[1]).toMatch(/^12:00\sAM, 50m picked$/)
    expect(said()).toMatch(/^Picked 11:10\sPM to 12:00\sAM, 50m$/)
    // a session counts from its start: no dates
    show(still(), { density: 'session', data: data(N, midnight - 100 * MIN) })
    drag(50, 120)
    expect(text()[0]).toBe('0:50, 1h 15m picked')
  })

  it('the page can drop the range', () => {
    const chart = createRef<SpChartHandle>()
    show(still(), { ref: chart } as object)
    drag(20, 38)
    act(() => chart.current!.clearRange())
    expect(last()).toBeNull()
    expect(grips()).toHaveLength(0)
  })

  it('Escape clears the range and nothing else, and focus on a grip moves to the plot', () => {
    show(still())
    drag(20, 38)
    const page = vi.fn()
    window.addEventListener('keydown', page)
    const input = document.createElement('input')
    box.appendChild(input)
    key(input, 'Escape')
    expect(last()).not.toBeNull()
    expect(page).toHaveBeenCalledTimes(1)
    // an open popover's own document listener goes first
    const pop = (e: Event) => e.stopPropagation()
    document.addEventListener('keydown', pop, true)
    key(document.body, 'Escape')
    document.removeEventListener('keydown', pop, true)
    expect(last()).not.toBeNull()
    grips()[0]!.focus()
    expect(key(grips()[0]!, 'Escape').defaultPrevented).toBe(true)
    expect(last()).toBeNull()
    expect(page).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(plot())
    // the next Escape is the page's again
    key(document.body, 'Escape')
    expect(page).toHaveBeenCalledTimes(2)
    window.removeEventListener('keydown', page)
  })

  it('a press on a grip that never drags is the plot\'s click, and focus goes to the plot', () => {
    show(still())
    drag(20, 38)
    const grip = grips()[0]!
    grip.focus()
    act(() => {
      for (const type of ['pointerdown', 'pointerup']) grip.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: 20 }))
    })
    expect(last()).toBeNull()
    expect(document.activeElement).toBe(plot())
  })

  it('live data keeps the span, during a drag too; a span that left the data, or another window, drops it', () => {
    const store = still()
    show(store)
    down(100), move(120)
    // the window rolled on by 10 minutes under the drag
    show(store, { data: data(N, START + 10 * MIN) })
    move(130)
    up(130)
    expect(last()).toEqual([100, 145])
    const calls = onRange.mock.calls.length
    act(() => store.setCount(N + 1))
    show(store, { data: data(N + 1, START + 10 * MIN) })
    expect(onRange).toHaveBeenCalledTimes(calls)
    expect(grips()).toHaveLength(2)
    show(store, { data: data(N, START + 400 * MIN) })
    expect(last()).toBeNull()
    show(store)
    expect(grips()).toHaveLength(0)
    drag(20, 38)
    show(still())
    expect(last()).toBeNull()
    expect(grips()).toHaveLength(0)
  })

  it('full: picks at full view only', () => {
    const store = still()
    show(store, { dragPick: 'full' })
    act(() => store.setTarget({ startIndex: 40, endIndex: 79 }, { animate: false }))
    drag(20, 38)
    expect(onRange).not.toHaveBeenCalled()
    act(() => store.setTarget({ startIndex: 0, endIndex: N - 1 }, { animate: false }))
    drag(20, 38)
    expect(last()).toEqual([20, 40])
  })

  it('hides an axis time the picked-time label covers, and shows it again when the pick is gone', () => {
    const wide = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80)
    show(still())
    const times = () => [...box.querySelectorAll<SVGGElement>('.spc-axis g')].filter(g => g.getAttribute('visibility') === 'visible')
      .map(g => ({ x: Number(/\(([\d.]+)/.exec(g.getAttribute('transform')!)![1]), under: g.querySelector('text')!.hasAttribute('data-under') }))
    const near = times()[2]!.x / SX
    expect(times().some(t => t.under)).toBe(false)
    show(still(), { selSlide: {}, selected: { startMs: at(near + 5), endMs: at(near + 10), kind: 'bar' } })
    expect(times().filter(t => t.under).map(t => t.x / SX)).toEqual([near])
    show(still(), { selected: null })
    expect(times().some(t => t.under)).toBe(false)
    wide.mockRestore()
  })

  it('draws a page selection present from the first render, and says a picked range once', () => {
    vi.useFakeTimers()
    show(still(), { selSlide: {}, selected: { startMs: at(20), endMs: at(25), kind: 'bar' } })
    expect(grips()).toHaveLength(2)
    const said = () => box.querySelector('[data-chart-pick-status]')!.textContent
    down(20), move(30), move(40), move(50)
    act(() => void vi.advanceTimersByTime(300))
    move(58)
    act(() => void vi.advanceTimersByTime(500))
    expect(said()).toBe('')
    act(() => void vi.advanceTimersByTime(300))
    expect(said()).toMatch(/^Picked .+ to .+, 40m$/)
    key(document.body, 'Escape')
    act(() => void vi.advanceTimersByTime(800))
    expect(said()).toBe('Picked time cleared')
  })
})

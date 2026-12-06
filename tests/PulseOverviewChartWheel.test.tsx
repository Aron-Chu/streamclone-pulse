// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'
import type { ChartViewport } from '../src/ui/chartViewport.ts'
import type { ExtensionPeak } from '../src/shared/messages.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Z1 (29 Nov fix board): a wheel tick eases over about 180 ms, ticks during an ease merge,
// reduced motion stays instant, and a viewport change from elsewhere cancels the ease.
// 2 Dec (chart lag fix C): the ease moves the drawn marks by transform and hands the view
// up once, when it lands, so the chart redraws once per zoom instead of once per frame.

const DURATION = 3600
const rollups = Array.from({ length: 61 }, (_, i) => ({
  offsetSeconds: i * 60,
  viewerCount: 100 + (i % 7) * 10,
  chatCount: 10 + (i % 5) * 3,
  sevenTvEmoteCount: i % 4,
}))

let setOutside: ((viewport: ChartViewport) => void) | null = null

function Harness({ calls, reducedMotion = false, initial = { startSeconds: 0, endSeconds: DURATION }, peaks, targets }: {
  calls: ChartViewport[]
  reducedMotion?: boolean
  initial?: ChartViewport
  peaks?: ExtensionPeak[]
  targets?: (ChartViewport | null)[]
}) {
  const [viewport, setViewport] = useState<ChartViewport>(initial)
  setOutside = setViewport
  return (
    <PulseOverviewChart
      rollups={rollups}
      durationSeconds={DURATION}
      viewport={viewport}
      reducedMotion={reducedMotion}
      peakMarkers={peaks}
      showPeakMarkers={peaks != null}
      onViewportChange={(next) => {
        calls.push(next)
        setViewport(next)
      }}
      onWheelZoomTarget={targets ? (next) => { targets.push(next) } : undefined}
    />
  )
}

describe('PulseOverviewChart wheel ease (Z1)', () => {
  let node: HTMLDivElement
  let root: Root
  let frames: Map<number, FrameRequestCallback>
  let nextFrame: number
  let now: number

  beforeEach(() => {
    frames = new Map()
    nextFrame = 1
    now = 1000
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = nextFrame++
      frames.set(id, cb)
      return id
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      frames.delete(id)
    })
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    setOutside = null
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  async function mount(calls: ChartViewport[], reducedMotion = false, initial?: ChartViewport, peaks?: ExtensionPeak[], targets?: (ChartViewport | null)[]) {
    await act(async () => {
      root.render(<Harness calls={calls} reducedMotion={reducedMotion} initial={initial} peaks={peaks} targets={targets} />)
    })
    const chart = node.querySelector<HTMLDivElement>('.pulse-oc')
    expect(chart).not.toBeNull()
    return chart!
  }

  function wheel(target: HTMLElement, deltaY = -120) {
    act(() => {
      target.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: 160, bubbles: true, cancelable: true }))
    })
  }

  const moved = () => [...node.querySelectorAll('[transform]')]
  const zooming = () => node.querySelector('svg[data-chart-zooming]') != null

  async function instantTarget(ticks: number[], initial?: ChartViewport): Promise<ChartViewport> {
    const instant: ChartViewport[] = []
    const chart = await mount(instant, true, initial)
    for (const deltaY of ticks) wheel(chart, deltaY)
    act(() => root.unmount())
    root = createRoot(node)
    return instant[instant.length - 1]
  }

  function flushFrames(at: number) {
    now = at
    const pending = [...frames.values()]
    frames.clear()
    act(() => {
      for (const cb of pending) cb(at)
    })
  }

  it('eases one tick by transform and hands the view up once, where an instant tick lands', async () => {
    const target = await instantTarget([-120])

    const calls: ChartViewport[] = []
    const chart = await mount(calls)
    wheel(chart)
    expect(calls).toHaveLength(0)
    flushFrames(1060)
    // Mid-ease the drawn marks are stretched in place; nothing was redrawn.
    expect(calls).toHaveLength(0)
    expect(zooming()).toBe(true)
    const marks = moved()
    expect(marks.length).toBeGreaterThan(3)
    const scale = Number(/matrix\(([-\d.]+)/.exec(marks[0]!.getAttribute('transform')!)![1])
    expect(scale).toBeGreaterThan(1)
    expect(scale).toBeLessThan(DURATION / (target.endSeconds - target.startSeconds) + 0.01)
    flushFrames(1120)
    flushFrames(1200)
    expect(calls).toEqual([target])
    // The redraw drops the stretch before paint, and the zooming flag a frame later.
    expect(moved()).toHaveLength(0)
    flushFrames(1220)
    flushFrames(1240)
    expect(zooming()).toBe(false)
  })

  // 2 Dec (Aron: the zoom bar waited for the wheel to stop): the zoom row hears where the wheel
  // is headed at each tick, before any frame, and the target clears when the view is drawn.
  it('tells the zoom row where the wheel is headed at each tick, and clears it when the view lands', async () => {
    const target = await instantTarget([-120])
    const twoTicks = await instantTarget([-120, -120])

    const calls: ChartViewport[] = []
    const targets: (ChartViewport | null)[] = []
    const chart = await mount(calls, false, undefined, undefined, targets)
    expect(targets.every(t => t === null)).toBe(true)
    targets.length = 0
    wheel(chart)
    expect(calls).toHaveLength(0)
    expect(targets).toEqual([target])
    flushFrames(1060)
    wheel(chart)
    const headed = targets[targets.length - 1]!
    expect(headed.startSeconds).toBeCloseTo(twoTicks.startSeconds, 3)
    expect(headed.endSeconds).toBeCloseTo(twoTicks.endSeconds, 3)
    flushFrames(1120)
    flushFrames(1200)
    flushFrames(1300)
    expect(calls).toHaveLength(1)
    expect(targets[targets.length - 1]).toBeNull()
  })

  it('zooming out draws the wider view once at the start, then eases inside it', async () => {
    const initial = { startSeconds: 1200, endSeconds: 2400 }
    const target = await instantTarget([120], initial)
    expect(target.endSeconds - target.startSeconds).toBeGreaterThan(1200)

    const calls: ChartViewport[] = []
    const chart = await mount(calls, false, initial)
    wheel(chart, 120)
    expect(calls).toEqual([target])
    // Drawn wide, but laid out where the zoom starts: the 1200 s view, stretched.
    const scale = Number(/matrix\(([-\d.]+)/.exec(moved()[0]!.getAttribute('transform')!)![1])
    expect(scale).toBeCloseTo((target.endSeconds - target.startSeconds) / 1200, 1)
    flushFrames(1060)
    flushFrames(1120)
    flushFrames(1200)
    expect(calls).toEqual([target])
    expect(moved()).toHaveLength(0)
  })

  it('with moment markers shown it redraws each frame instead, so their faces never stretch', async () => {
    const target = await instantTarget([-120])
    const spike: ExtensionPeak = { offsetSeconds: 1800, score: 70, reasons: ['chat burst'], reasonLabel: 'Chat burst', dominantSignal: 'chat' }

    const calls: ChartViewport[] = []
    const chart = await mount(calls, false, undefined, [spike])
    expect(node.querySelector('[data-chart-moment-markers]')).not.toBeNull()
    wheel(chart)
    flushFrames(1060)
    expect(calls).toHaveLength(1)
    expect(moved()).toHaveLength(0)
    expect(zooming()).toBe(false)
    flushFrames(1120)
    flushFrames(1200)
    expect(calls.length).toBeGreaterThanOrEqual(3)
    expect(calls[calls.length - 1]).toEqual(target)
  })

  it('a press mid-zoom lands it and starts from where it was headed', async () => {
    const target = await instantTarget([-120])

    const calls: ChartViewport[] = []
    const chart = await mount(calls)
    wheel(chart)
    flushFrames(1060)
    const plot = chart.querySelector('rect[aria-label^="Chart plot"]')!
    const press = new Event('pointerdown', { bubbles: true, cancelable: true })
    Object.defineProperties(press, {
      clientX: { value: 160 },
      clientY: { value: 60 },
      pointerId: { value: 1 },
      pointerType: { value: 'mouse' },
      button: { value: 0 },
    })
    act(() => { plot.dispatchEvent(press) })
    expect(calls).toEqual([target])
    expect(moved()).toHaveLength(0)
    flushFrames(1120)
    flushFrames(1200)
    expect(calls).toEqual([target])
  })

  it('stays instant with reduced motion: one change per tick, no frames', async () => {
    const calls: ChartViewport[] = []
    const chart = await mount(calls, true)
    const framesBefore = frames.size
    wheel(chart)
    expect(calls).toHaveLength(1)
    expect(frames.size).toBe(framesBefore)
  })

  it('merges a second tick into the running ease', async () => {
    const twoTicks = await instantTarget([-120, -120])

    const calls: ChartViewport[] = []
    const chart = await mount(calls)
    wheel(chart)
    flushFrames(1060)
    wheel(chart)
    flushFrames(1120)
    flushFrames(1200)
    flushFrames(1300)
    expect(calls).toHaveLength(1)
    const last = calls[calls.length - 1]
    expect(last.startSeconds).toBeCloseTo(twoTicks.startSeconds, 3)
    expect(last.endSeconds).toBeCloseTo(twoTicks.endSeconds, 3)
  })

  it('cancels the ease when the viewport changes from elsewhere', async () => {
    const calls: ChartViewport[] = []
    const chart = await mount(calls)
    wheel(chart)
    flushFrames(1060)
    const seen = calls.length
    expect(moved().length).toBeGreaterThan(0)
    act(() => setOutside?.({ startSeconds: 600, endSeconds: 1200 }))
    expect(moved()).toHaveLength(0)
    flushFrames(1120)
    flushFrames(1200)
    expect(calls).toHaveLength(seen)
    expect(zooming()).toBe(false)
  })
})

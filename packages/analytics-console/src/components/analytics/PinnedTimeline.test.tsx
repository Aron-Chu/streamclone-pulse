import { createRef } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PinnedTimeline } from './PinnedTimeline.tsx'
import type { SessionPin } from './SessionChartPins.tsx'
import type { SessionChartModel } from './sessionSpChartModel.ts'

vi.mock('@streampulse/pulse-charts/spchart', async importOriginal => ({
  ...(await importOriginal<object>()),
  navOverview: () => ({ width: 100, height: 10, d: 'M0 0' }),
}))

let report: (past: boolean) => void
let watched: { el: Element; margin: string } | null = null
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: unknown[]) => void, private options: IntersectionObserverInit) {
      report = past => callback([{ isIntersecting: !past, boundingClientRect: { height: 400, bottom: past ? -10 : 500 } }])
    }
    observe(el: Element) { watched = { el, margin: String(this.options.rootMargin) } }
    disconnect() {}
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

// 100 minutes over a 1000 px track: 10 px a minute
const model = { n: 100, originMs: 0, data: { startMs: 0, stepMs: 60_000 } } as unknown as SessionChartModel
const pin = { rank: 1, offsetSeconds: 3000, atMs: 3_000_000, pinMs: 3_030_000, emote: null, tokens: [] } as SessionPin

function show(selectedIndex: number | null = null) {
  const onPickIndex = vi.fn(), onPickMoment = vi.fn()
  const chartRef = createRef<HTMLDivElement>()
  render(<>
    <div ref={chartRef}><div className="spc-plot" /><div className="spc-navslot" /></div>
    <PinnedTimeline chartRef={chartRef} model={model} moments={[pin]} selectedIndex={selectedIndex} onPickIndex={onPickIndex} onPickMoment={onPickMoment} />
  </>)
  act(() => report(true))
  const strip = document.querySelector<HTMLElement>('[data-pinned-timeline]')!
  const track = document.querySelector<HTMLElement>('[data-pinned-track]')!
  track.getBoundingClientRect = () => ({ left: 0, width: 1000, top: 0, bottom: 44, right: 1000, height: 44 }) as DOMRect
  const at = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientX: number) => {
    const event = new MouseEvent(type.toLowerCase(), { bubbles: true, cancelable: true, clientX, button: 0 })
    fireEvent(track, event)
  }
  return { onPickIndex, onPickMoment, strip, at }
}

describe('PinnedTimeline', () => {
  it('shows only while the graph is off screen, hidden from assistive technology with nothing to focus', () => {
    const { strip } = show()
    expect(strip.dataset.pinnedTimeline).toBe('on')
    expect(strip.getAttribute('aria-hidden')).toBe('true')
    expect(strip.querySelector('button, a, input, [tabindex]')).toBeNull()
    expect(document.documentElement.style.scrollPaddingTop).not.toBe('')
    act(() => report(false))
    expect(strip.dataset.pinnedTimeline).toBe('off')
    expect(document.documentElement.style.scrollPaddingTop).toBe('')
  })

  it('watches the plot itself against the site header, not the whole chart with its zoom row', () => {
    show()
    expect(watched!.el.className).toBe('spc-plot')
    expect(watched!.margin.split(' ')[0]).toBe('-56px')
  })

  it('picks the minute under a click, and the moment on a mark', () => {
    const { onPickIndex, onPickMoment, at } = show()
    at('pointerDown', 205); at('pointerUp', 205)
    expect(onPickIndex).toHaveBeenLastCalledWith(20)
    at('pointerDown', 508); at('pointerUp', 508)
    expect(onPickMoment).toHaveBeenCalledWith(pin)
    expect(onPickIndex).toHaveBeenCalledTimes(1)
  })

  it('picks once, on release, after a drag', () => {
    const { onPickIndex, strip, at } = show(20)
    at('pointerDown', 205); at('pointerMove', 300); at('pointerMove', 615)
    expect(strip.querySelector('[data-pinned-time]')!.textContent).toBe('1:01')
    expect(onPickIndex).not.toHaveBeenCalled()
    at('pointerUp', 615)
    expect(onPickIndex.mock.calls).toEqual([[61]])
  })

  it('keeps the picked minute when a drag ends on it', () => {
    const { onPickIndex, at } = show(20)
    at('pointerDown', 205); at('pointerMove', 300); at('pointerMove', 205); at('pointerUp', 205)
    expect(onPickIndex).not.toHaveBeenCalled()
  })
})

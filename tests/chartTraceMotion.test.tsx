// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'
import { panelComponentCss } from '../src/ui/panelComponentStyles.ts'

const rollups = [
  { offsetSeconds: 0, viewerCount: 100, chatCount: 10, sevenTvEmoteCount: 3 },
  { offsetSeconds: 60, viewerCount: 140, chatCount: 25, sevenTvEmoteCount: 9 },
  { offsetSeconds: 120, viewerCount: 120, chatCount: 18, sevenTvEmoteCount: 5 },
]
const picked = { key: 'emote:KEKW', label: 'KEKW', color: '#f97316', values: [1, 4, 2], dashed: true }

describe('picked emote line motion', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
  })

  function renderChart(overlayLines: typeof picked[], reducedMotion = false): void {
    act(() => {
      root.render(<PulseOverviewChart rollups={rollups} overlayLines={overlayLines} reducedMotion={reducedMotion} />)
    })
  }

  const line = () => container.querySelector('[data-chart-series="emote:KEKW"]')?.parentElement ?? null

  it('draws a picked line in and holds an unpicked one for its 150 ms fade', () => {
    renderChart([picked])
    expect(line()?.getAttribute('class')).toBe('pulse-chart-trace-enter')

    renderChart([])
    expect(line()?.getAttribute('class')).toBe('pulse-chart-trace-leave')
    expect(line()?.getAttribute('data-chart-trace-state')).toBe('leaving')

    act(() => { vi.advanceTimersByTime(149) })
    expect(line()).not.toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    expect(line()).toBeNull()
  })

  it('brings a line picked again during its fade straight back', () => {
    renderChart([picked])
    renderChart([])
    renderChart([picked])
    expect(container.querySelectorAll('[data-chart-series="emote:KEKW"]')).toHaveLength(1)
    expect(line()?.getAttribute('class')).toBe('pulse-chart-trace-enter')
    act(() => { vi.advanceTimersByTime(150) })
    expect(line()?.getAttribute('class')).toBe('pulse-chart-trace-enter')
  })

  it('drops an unpicked line at once under reduced motion', () => {
    renderChart([picked], true)
    renderChart([], true)
    expect(line()).toBeNull()
  })

  it('keeps the 220 ms draw-in and 150 ms fade in shadow CSS', () => {
    const css = panelComponentCss()
    expect(css).toContain('.pulse-chart-trace-enter { animation: pulse-chart-trace-draw 220ms')
    expect(css).toContain('.pulse-chart-trace-leave { animation: pulse-chart-trace-fade 150ms')
    expect(css).toContain('@keyframes pulse-chart-trace-draw { from { clip-path: inset(0 100% 0 0); }')
  })
})

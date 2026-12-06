// @vitest-environment jsdom

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'
import { prepareChartRollups } from '../src/ui/chatActivityEmotes.ts'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function overviewPoint(offsetSeconds: number, missing = false): ExtensionRollup {
  return { offsetSeconds, viewerCount: 100, chatCount: 20, sevenTvEmoteCount: 5, missing }
}

describe('chart empty-gap selection', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    container?.remove()
    container = null
    vi.restoreAllMocks()
  })

  function renderChart(node: ReactNode): void {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root?.render(node))
  }

  function renderPlot(node: ReactNode, selector: string): SVGRectElement {
    renderChart(node)
    const plot = container?.querySelector<SVGRectElement>(selector)
    if (!plot) throw new Error('Chart plot did not render')
    const x = Number(plot.getAttribute('x'))
    const y = Number(plot.getAttribute('y'))
    const width = Number(plot.getAttribute('width'))
    const height = Number(plot.getAttribute('height'))
    vi.spyOn(plot, 'getBoundingClientRect').mockReturnValue({
      x, y, left: x, top: y, width, height,
      right: x + width, bottom: y + height, toJSON: () => ({}),
    })
    return plot
  }

  function click(plot: SVGRectElement, clientX: number, clientY: number): void {
    act(() => {
      plot.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX, clientY }))
    })
  }

  function pressKey(target: Element, key: string, shiftKey = false): void {
    act(() => {
      target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key, shiftKey }))
    })
  }

  it('skips missing overview buckets during keyboard navigation and keeps measured zeroes selectable', () => {
    const rollups = [
      overviewPoint(0, true),
      overviewPoint(60),
      overviewPoint(120, true),
      { ...overviewPoint(180), viewerCount: 0, chatCount: 0, sevenTvEmoteCount: 0 },
      overviewPoint(240, true),
      overviewPoint(300),
      overviewPoint(360, true),
    ]
    const select = vi.fn()
    const hover = vi.fn()
    let selectedIndex: number | null = null
    const render = () => (
      <PulseOverviewChart
        rollups={rollups}
        selectedIndex={selectedIndex}
        onSelectIndex={select}
        onHoverOffsetChange={hover}
        reducedMotion
      />
    )
    const plot = renderPlot(render(), '[data-chart-scrubber]')

    for (const [key, index, commit] of [
      ['Home', 1, 'Enter'],
      ['ArrowRight', 3, ' '],
      ['ArrowRight', 5, 'Enter'],
      ['ArrowLeft', 3, 'Enter'],
      ['End', 5, 'Enter'],
      ['Home', 1, 'Enter'],
    ] as const) {
      pressKey(plot, key)
      expect(hover).toHaveBeenLastCalledWith(rollups[index].offsetSeconds)
      pressKey(plot, commit)
      expect(select).toHaveBeenLastCalledWith(index)
      selectedIndex = index
      act(() => root?.render(render()))
    }
    expect(select.mock.calls.map(([index]) => index)).toEqual([1, 3, 5, 3, 5, 1])
  })

  it.each(['Enter', ' '])('rejects %s when an overview preview becomes missing after a refresh', key => {
    const select = vi.fn()
    const hover = vi.fn()
    const render = (missing: boolean) => (
      <PulseOverviewChart
        rollups={[overviewPoint(0, missing), overviewPoint(60)]}
        onSelectIndex={select}
        onHoverOffsetChange={hover}
        reducedMotion
      />
    )
    const plot = renderPlot(render(false), '[data-chart-scrubber]')
    pressKey(plot, 'Home')
    expect(hover).toHaveBeenLastCalledWith(0)
    act(() => root?.render(render(true)))

    pressKey(plot, key)
    expect(select).not.toHaveBeenCalled()
    expect(hover).toHaveBeenLastCalledWith(null)
  })

  it('does not preview or select all-missing overview buckets', () => {
    const select = vi.fn()
    const hover = vi.fn()
    const plot = renderPlot(
      <PulseOverviewChart
        rollups={[overviewPoint(0, true), overviewPoint(60, true)]}
        onSelectIndex={select}
        onHoverOffsetChange={hover}
        reducedMotion
      />,
      '[data-chart-scrubber]',
    )

    for (const key of ['Home', 'End', 'ArrowLeft', 'ArrowRight', 'Enter', ' ']) pressKey(plot, key)
    expect(select).not.toHaveBeenCalled()
    expect(hover).not.toHaveBeenCalled()
  })

  it.each(['sparse', 'missing'] as const)('preserves overview selection inside %s gaps', gap => {
    const rollups = [overviewPoint(0), ...(gap === 'missing' ? [overviewPoint(300, true)] : []), overviewPoint(600)]
    const select = vi.fn()
    const clear = vi.fn()
    const plot = renderPlot(
      <PulseOverviewChart
        rollups={rollups}
        selectedIndex={0}
        onSelectIndex={select}
        onClearSelection={clear}
        reducedMotion
      />,
      '[data-chart-scrubber]',
    )
    const bounds = plot.getBoundingClientRect()

    click(plot, bounds.left + bounds.width / 2, bounds.top + 1)
    expect(select).not.toHaveBeenCalled()
    expect(clear).not.toHaveBeenCalled()
    expect(container?.querySelector('svg')?.getAttribute('data-chart-locked-index')).toBe('0')

    click(plot, bounds.right, bounds.top + 1)
    expect(select).toHaveBeenCalledExactlyOnceWith(rollups.length - 1)
    expect(clear).not.toHaveBeenCalled()

    click(plot, bounds.left, bounds.top + 1)
    expect(clear).toHaveBeenCalledTimes(1)
    expect(select).toHaveBeenCalledTimes(1)
  })

  it.each(['covered quiet', 'missing range', 'missing marker'] as const)(
    'keeps prepared %s minutes honest during overview selection',
    coverageCase => {
      const missing = coverageCase !== 'covered quiet'
      const source = [0, 60, 600, 660].map(offset => overviewPoint(offset))
      if (coverageCase === 'missing marker') {
        source.splice(2, 0, { offsetSeconds: 300, missing: true })
      }
      const payload: PulsePayload = {
        login: 'fixturechan',
        isLive: true,
        tracking: true,
        currentOffsetSeconds: 660,
        rollups: source,
        fullRollups: source,
        lanes: { composite: [], chat: [], seventv: [] },
        peaks: [],
        recap: null,
        coverage: {
          state: missing ? 'missing_ranges_detected' : 'full_stream_tracked',
          coverageStartOffsetSeconds: 0,
          coverageEndOffsetSeconds: 660,
          trackedFromStart: true,
          hasFullStreamCoverage: !missing,
          hasGaps: missing,
          missingRanges: missing ? [{ fromOffsetSeconds: 120, toOffsetSeconds: 600 }] : [],
          canBackfill: false,
        },
      }
      const rollups = prepareChartRollups(payload, {
        chartWindow: 'full',
        currentOffsetSeconds: 660,
      })
      expect(rollups).toHaveLength(12)
      expect(rollups[5]).toMatchObject({ offsetSeconds: 300, chatCount: 0, missing })

      const select = vi.fn()
      const clear = vi.fn()
      const plot = renderPlot(
        <PulseOverviewChart
          rollups={rollups}
          selectedIndex={0}
          onSelectIndex={select}
          onClearSelection={clear}
          reducedMotion
        />,
        '[data-chart-scrubber]',
      )
      const bounds = plot.getBoundingClientRect()
      click(plot, bounds.left + bounds.width * 300 / 660, bounds.top + 1)
      if (missing) expect(select).not.toHaveBeenCalled()
      else expect(select).toHaveBeenCalledExactlyOnceWith(5)
      expect(clear).not.toHaveBeenCalled()

      select.mockClear()
      click(plot, bounds.right, bounds.top + 1)
      expect(select).toHaveBeenCalledExactlyOnceWith(11)
    },
  )

  it('keeps irregular overview activity buckets aligned with their rendered bars', () => {
    const select = vi.fn()
    const plot = renderPlot(
      <PulseOverviewChart
        rollups={[overviewPoint(0), overviewPoint(60), overviewPoint(600)]}
        onSelectIndex={select}
        reducedMotion
      />,
      '[data-chart-scrubber]',
    )

    // Resting bars live in two shapes per lane (plus a picked bar), one bar per bucket.
    const signalBars = (signal: string) => {
      const bars: Array<{ x: number; y: number; width: number; height: number }> = []
      for (const node of container?.querySelectorAll(`[data-chart-signal-bar="${signal}"]`) ?? []) {
        if (node.hasAttribute('data-chart-bar-hover')) continue
        const attr = (name: string) => Number(node.getAttribute(name))
        if (node.tagName.toLowerCase() === 'rect') {
          bars.push({ x: attr('x'), y: attr('y'), width: attr('width'), height: attr('height') })
        } else {
          for (const [, x, y, width, height] of (node.getAttribute('d') ?? '').matchAll(/M([-\d.]+) ([-\d.]+)h([-\d.]+)v([-\d.]+)/g)) {
            bars.push({ x: Number(x), y: Number(y), width: Number(width), height: Number(height) })
          }
        }
      }
      return bars.sort((a, b) => a.x - b.x)
    }
    for (const signal of ['chat', 'emotes']) {
      const bar = signalBars(signal)[1]
      expect(bar).toBeTruthy()
      click(plot, bar!.x + bar!.width / 2, bar!.y + bar!.height / 2)
      expect(select).toHaveBeenLastCalledWith(1)
    }
    expect(select).toHaveBeenCalledTimes(2)
  })
})

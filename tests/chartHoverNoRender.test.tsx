// @vitest-environment jsdom
import { act, Profiler } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rollups = [
  { offsetSeconds: 0, viewerCount: 100, chatCount: 10, sevenTvEmoteCount: 3 },
  { offsetSeconds: 60, viewerCount: 140, chatCount: 25, sevenTvEmoteCount: 9 },
  { offsetSeconds: 120, viewerCount: 120, chatCount: 18, sevenTvEmoteCount: 5 },
  { offsetSeconds: 180, viewerCount: 130, chatCount: 22, sevenTvEmoteCount: 7 },
]

async function settle(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i++) await act(async () => { await Promise.resolve() })
}

describe('chart hover moves the marks without re-rendering the chart', () => {
  let node: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  it('arrow keys move the hover, the bar highlight and the readout offset with no chart commit', async () => {
    let commits = 0
    const onHoverOffsetChange = vi.fn()
    await act(async () => {
      root.render(
        <Profiler id="chart" onRender={() => { commits += 1 }}>
          <PulseOverviewChart
            reducedMotion
            rollups={rollups}
            onSelectIndex={vi.fn()}
            onHoverOffsetChange={onHoverOffsetChange}
          />
        </Profiler>,
      )
    })
    await settle()

    const svg = node.querySelector<SVGSVGElement>('[data-testid="pulse-overview-chart"]')!
    const plot = node.querySelector<SVGElement>('[data-chart-scrubber="true"]')!
    const emoteBars = node.querySelector('[data-chart-signal-group="emotes"]')!
    // Resting bars are one shape per lane, not a node per bar; one hover bar sits over them.
    const shapes = [...node.querySelectorAll('path[data-chart-signal-bar]')]
    expect(shapes.length).toBe(2)
    const hoverBar = emoteBars.querySelector('[data-chart-bar-hover="true"]')!
    expect(emoteBars.querySelectorAll('rect')).toHaveLength(1)
    expect(hoverBar.getAttribute('display')).toBe('none')
    const restingBars = [...(shapes.find(shape => shape.closest('[data-chart-signal-group="emotes"]'))!.getAttribute('d') ?? '')
      .matchAll(/M([-\d.]+) ([-\d.]+)h([-\d.]+)v([-\d.]+)/g)].map(match => match.slice(1).map(Number))
    expect(restingBars).toHaveLength(rollups.length)
    const mutations: MutationRecord[] = []
    const observer = new MutationObserver(records => { mutations.push(...records) })
    for (const shape of shapes) observer.observe(shape, { attributes: true })
    expect(plot).not.toBeNull()
    expect(svg.hasAttribute('data-chart-hover-index')).toBe(false)
    const before = commits
    plot.focus()

    await act(async () => {
      plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(svg.getAttribute('data-chart-hover-index')).toBe('1')
    expect(emoteBars.getAttribute('opacity')).toBe('1')
    expect(hoverBar.hasAttribute('display')).toBe(false)
    expect(hoverBar.getAttribute('data-chart-bucket-index')).toBe('1')
    expect(onHoverOffsetChange).toHaveBeenLastCalledWith(60)

    await act(async () => {
      plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    await settle()
    expect(svg.getAttribute('data-chart-hover-index')).toBe('2')
    // The hover bar moves onto the new bucket's resting bar.
    expect(hoverBar.getAttribute('data-chart-bucket-index')).toBe('2')
    const [x, y, width, height] = restingBars[2]
    expect(Number(hoverBar.getAttribute('x'))).toBeCloseTo(x, 1)
    expect(Number(hoverBar.getAttribute('y'))).toBeCloseTo(y, 1)
    expect(Number(hoverBar.getAttribute('width'))).toBeCloseTo(width, 1)
    expect(Number(hoverBar.getAttribute('height'))).toBeCloseTo(height, 1)
    // Over its resting bar it reads as the hovered bar did (0.84).
    const resting = Number(shapes[0].getAttribute('opacity'))
    const layer = Number(hoverBar.getAttribute('opacity'))
    expect(resting + layer * (1 - resting)).toBeCloseTo(0.84, 3)
    expect(onHoverOffsetChange).toHaveBeenLastCalledWith(120)
    mutations.push(...observer.takeRecords())
    observer.disconnect()
    // Hover never rewrites the lanes' resting shapes.
    expect(mutations).toHaveLength(0)
    expect(commits).toBe(before)
  })
})

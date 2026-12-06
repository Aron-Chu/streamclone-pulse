// @vitest-environment jsdom
import { act, createElement } from 'react'
import type { ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'

// Records each time the panel hands the chart props, with the view it asked for.
const chartPasses = vi.hoisted(() => ({ ends: [] as Array<number | undefined> }))
vi.mock('../src/ui/PulseOverviewChart.tsx', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/PulseOverviewChart.tsx')>()
  function CountedChart(props: ComponentProps<typeof actual.PulseOverviewChart>) {
    chartPasses.ends.push(props.viewport?.endSeconds)
    return createElement(actual.PulseOverviewChart, props)
  }
  return { ...actual, PulseOverviewChart: CountedChart }
})
vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ type: 'BOOKMARKS', items: [] })),
}))

import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function rollupsTo(minutes: number): ExtensionRollup[] {
  return Array.from({ length: minutes }, (_, index) => ({
    offsetSeconds: index * 60,
    viewerCount: 100 + index,
    chatCount: 20 + (index % 5),
    sevenTvEmoteCount: 4 + (index % 3),
  }))
}

function payloadAt(offsetSeconds: number): PulsePayload {
  return {
    login: 'test',
    streamId: 'stream-1',
    isLive: true,
    tracking: true,
    currentOffsetSeconds: offsetSeconds,
    startedAt: '2026-06-11T12:00:00.000Z',
    rollups: rollupsTo(offsetSeconds / 60),
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
  }
}

let root: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  chartPasses.ends = []
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
  vi.unstubAllGlobals()
})

describe('live poll', () => {
  it('draws the chart once per poll, with the new minute and the view that follows it together', async () => {
    const render = (offsetSeconds: number) => root!.render(
      <LiveStatsBand payload={payloadAt(offsetSeconds)} backendUrl="https://api.example.test" isLive currentOffsetSeconds={offsetSeconds} />,
    )
    await act(async () => { render(600) })
    await act(async () => { await Promise.resolve() })
    await act(async () => { render(660) })
    const svg = host!.querySelector('[data-testid="pulse-overview-chart"]')!
    const endBefore = Number(svg.getAttribute('data-chart-viewport-end'))

    chartPasses.ends = []
    await act(async () => { render(720) })
    // Before, the chart drew the new minute in the old view, then again once an effect moved the view.
    expect(chartPasses.ends).toEqual([endBefore + 60])
    expect(Number(svg.getAttribute('data-chart-viewport-end'))).toBe(endBefore + 60)
  })
})

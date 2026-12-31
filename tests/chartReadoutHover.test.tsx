// @vitest-environment jsdom
import { act, createElement } from 'react'
import type { ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'

// Counts how often a parent hands the chart new props: hover must not re-render
// the panel or the recap around it, only the readout that follows it.
const chartRenders = vi.hoisted(() => ({ count: 0 }))
vi.mock('../src/ui/PulseOverviewChart.tsx', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/PulseOverviewChart.tsx')>()
  function CountedChart(props: ComponentProps<typeof actual.PulseOverviewChart>) {
    chartRenders.count += 1
    return createElement(actual.PulseOverviewChart, props)
  }
  return { ...actual, PulseOverviewChart: CountedChart }
})
vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ type: 'BOOKMARKS', items: [] })),
}))

import { RollingNumber } from '../src/ui/RollingNumber.tsx'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'
import { RecapTimelineChart } from '../src/ui/RecapTimelineChart.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rollups: ExtensionRollup[] = Array.from({ length: 10 }, (_, index) => ({
  offsetSeconds: index * 60,
  viewerCount: 100 + index * 7,
  chatCount: 20 + index * 3,
  sevenTvEmoteCount: 4 + index,
  topEmotes: [
    { id: `01EMOTE${index}A`, name: `First${index}`, provider: '7TV', count: 5 },
    { id: `01EMOTE${index}B`, name: `Second${index}`, provider: '7TV', count: 3 },
  ],
}))

function makePayload(overrides: Partial<PulsePayload> = {}): PulsePayload {
  return {
    login: 'test',
    streamId: 'stream-1',
    isLive: true,
    tracking: true,
    currentOffsetSeconds: 600,
    startedAt: '2026-06-11T12:00:00.000Z',
    rollups,
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
    ...overrides,
  }
}

let root: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  chartRenders.count = 0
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

const key = (element: Element, value: string) => act(() => {
  element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }))
})

describe('RollingNumber', () => {
  it('rolls by default and changes at once when asked', () => {
    act(() => root!.render(<><RollingNumber value="1,204" /><RollingNumber value="88" instant /></>))
    const [rolling, instant] = [...host!.querySelectorAll('.pulse-roll')]
    expect(rolling.classList.contains('pulse-roll-now')).toBe(false)
    expect(instant.classList.contains('pulse-roll-now')).toBe(true)
    expect(instant.textContent).toBe('88')
  })
})

describe('chart readout while pointing', () => {
  it('live: the numbers change at once, the emote chips stay the same nodes, and the panel does not re-render', () => {
    act(() => root!.render(
      <LiveStatsBand payload={makePayload()} backendUrl="https://api.example.test" isLive currentOffsetSeconds={600} />,
    ))
    const readout = host!.querySelector('[data-chart-readout="true"]')!
    const values = () => [...readout.querySelectorAll('.pulse-metric-value .pulse-roll')]
    expect(readout.getAttribute('data-chart-readout-state')).toBe('idle')
    expect(values().length).toBeGreaterThan(0)
    expect(values().every(value => !value.classList.contains('pulse-roll-now'))).toBe(true)

    const scrubber = host!.querySelector<SVGElement>('[data-chart-scrubber="true"]')!
    scrubber.focus()
    const before = chartRenders.count
    key(scrubber, 'ArrowLeft')
    expect(readout.getAttribute('data-chart-readout-state')).toBe('preview')
    expect(values().every(value => value.classList.contains('pulse-roll-now'))).toBe(true)
    const chips = [...readout.querySelectorAll('[data-chart-readout-emote="true"]')]
    expect(chips.length).toBe(2)
    const titles = chips.map(chip => chip.getAttribute('title'))

    key(scrubber, 'ArrowRight')
    const after = [...readout.querySelectorAll('[data-chart-readout-emote="true"]')]
    // Same nodes, new emotes.
    expect(after).toEqual(chips)
    expect(after.map(chip => chip.getAttribute('title'))).not.toEqual(titles)
    expect(chartRenders.count).toBe(before)

    // Leaving gives the live numbers back, rolling again.
    key(scrubber, 'Escape')
    expect(readout.getAttribute('data-chart-readout-state')).toBe('idle')
    expect(values().every(value => !value.classList.contains('pulse-roll-now'))).toBe(true)
  })

  it('Past streams: hover updates the readout without re-rendering the recap chart', async () => {
    await act(async () => {
      root!.render(
        <RecapTimelineChart
          payload={makePayload({ isLive: false, vodId: 'vod-1' })}
          backendUrl="https://api.example.test"
          peakOffsets={[]}
          catalog={[]}
          onSelectPoint={() => undefined}
        />,
      )
    })
    const readout = host!.querySelector('[data-chart-readout="true"]')!
    expect(readout.getAttribute('data-chart-readout-state')).toBe('idle')
    const scrubber = host!.querySelector<SVGElement>('[data-chart-scrubber="true"]')!
    scrubber.focus()
    const before = chartRenders.count
    key(scrubber, 'ArrowLeft')
    expect(readout.getAttribute('data-chart-readout-state')).toBe('preview')
    const chips = [...readout.querySelectorAll('[data-chart-readout-emote="true"]')]
    const titles = chips.map(chip => chip.getAttribute('title'))
    key(scrubber, 'ArrowRight')
    expect([...readout.querySelectorAll('[data-chart-readout-emote="true"]')].map(chip => chip.getAttribute('title'))).not.toEqual(titles)
    expect([...readout.querySelectorAll('[data-chart-readout-emote="true"]')]).toEqual(chips)
    expect(chartRenders.count).toBe(before)
    key(scrubber, 'Escape')
    expect(readout.getAttribute('data-chart-readout-state')).toBe('idle')
  })

  it('Past streams: a minute with no record reads "—", never 0 chat', async () => {
    await act(async () => {
      root!.render(
        <RecapTimelineChart
          payload={makePayload({ isLive: false, vodId: 'vod-1', rollups: rollups.filter((_, index) => index !== 5) })}
          backendUrl="https://api.example.test"
          peakOffsets={[]}
          catalog={[]}
          onSelectPoint={() => undefined}
        />,
      )
    })
    const scrubber = host!.querySelector<SVGElement>('[data-chart-scrubber="true"]')!
    const figures = () => [...host!.querySelectorAll('.pulse-rb-value')].map(node => node.textContent)
    scrubber.focus()
    key(scrubber, 'Home')
    expect(figures().slice(1)).toEqual(['20', '4'])
    for (let step = 0; step < 5; step += 1) key(scrubber, 'ArrowRight')
    expect(host!.querySelector('.pulse-rb-time')?.textContent).toBe('0:05:00')
    expect(figures().slice(1)).toEqual(['—', '—'])
  })
})

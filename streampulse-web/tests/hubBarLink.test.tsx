import { act, render } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getHubBucketSelectionSnapshot, resetHubBucketSelectionForTests, setHubChartBridge, type HubChartBridge } from '../src/lib/hubBucketSelection'
import type { HubUrlWindow } from '../src/lib/hubWindows'
import { hubBarLink, linkedBarMs, useLinkedBar, windowHolding } from '../src/ui/components/hub/v5/hubBarLink'

const MIN = 60_000
const NOW = Date.UTC(2026, 9, 13, 18)
const BAR = 30 * MIN

describe('a link to one bar', () => {
  it('carries the bar and a window that will still hold it', () => {
    const link = (href: string) => new URL(hubBarLink(href, NOW)).searchParams.toString()
    expect(link('https://x.test/analytics?window=7d#activity')).toBe(`window=7d&bar=${NOW / 1000}`)
    // half an hour from now the 30-minute graph no longer has it
    expect(link('https://x.test/analytics?window=30m')).toBe(`window=24h&bar=${NOW / 1000}`)
    expect(link('https://x.test/analytics')).toBe(`window=24h&bar=${NOW / 1000}`)
    expect(hubBarLink('https://x.test/analytics#activity', NOW)).not.toContain('#')
  })

  it('reads only a time that can be on the graph', () => {
    const read = (value: string) => linkedBarMs(new URLSearchParams({ bar: value }), NOW)
    expect(read(String(NOW / 1000 - 60))).toBe(NOW - MIN)
    for (const bad of ['', 'x', '-5', '1e9', String(NOW / 1000 + 60), '99999999999999']) expect(read(bad)).toBeNull()
  })

  it('opens the shortest window that still holds the bar', () => {
    expect(windowHolding(NOW - 5 * MIN, '30m', NOW)).toBe('30m')
    expect(windowHolding(NOW - 60 * MIN, '30m', NOW)).toBe('24h')
    expect(windowHolding(NOW - 3 * 1440 * MIN, '24h', NOW)).toBe('7d')
    expect(windowHolding(NOW - 90 * 1440 * MIN, '24h', NOW)).toBeNull()
  })
})

describe('opening a linked bar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => { run(0); return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => {})
  })
  afterEach(() => {
    resetHubBucketSelectionForTests()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  let search = ''
  function Page({ points }: { points: readonly { t: number }[] }) {
    useLinkedBar('24h' as HubUrlWindow, points)
    search = useLocation().search
    return null
  }
  const open = (address: string, points: readonly { t: number }[]) =>
    render(<MemoryRouter initialEntries={[address]}><Page points={points} /></MemoryRouter>)
  const graph = [{ t: NOW - 1440 * MIN }, { t: NOW }]
  const bridge = {
    subscribeFrame: () => () => {},
    xOfMs: () => 0,
    plotElement: () => null,
    panToMs: () => {},
    stepBar: (ms: number, dir: -1 | 1) => {
      const start = dir > 0 ? (Math.floor(ms / BAR) + 1) * BAR : (Math.ceil(ms / BAR) - 1) * BAR
      return { t: start, endT: start + BAR, barMinutes: 30 }
    },
  } as unknown as HubChartBridge

  it('picks the bar once the graph has drawn it, and leaves a plain address behind', () => {
    const wanted = NOW - 120 * MIN
    open(`/analytics?bar=${wanted / 1000}`, graph)
    expect(getHubBucketSelectionSnapshot().selection).toBeNull()
    expect(search).toBe('?window=24h')
    act(() => { setHubChartBridge(bridge) })
    const selection = getHubBucketSelectionSnapshot().selection!
    expect(selection.t).toBeLessThanOrEqual(wanted)
    expect(selection.endT).toBeGreaterThan(wanted)
  })

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])('leaves a reader who has begun to read (%s) where they are', (type) => {
    open(`/analytics?bar=${(NOW - 120 * MIN) / 1000}`, graph)
    act(() => { window.dispatchEvent(new Event(type)) })
    act(() => { setHubChartBridge(bridge) })
    expect(getHubBucketSelectionSnapshot().selection).toBeNull()
  })

  it('stops waiting for a graph that takes too long', () => {
    vi.useRealTimers()
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    open(`/analytics?bar=${(NOW - 120 * MIN) / 1000}`, graph)
    act(() => { vi.advanceTimersByTime(10_000) })
    act(() => { setHubChartBridge(bridge) })
    expect(getHubBucketSelectionSnapshot().selection).toBeNull()
  })

  it('picks nothing for a bar no window holds, and still tidies the address', () => {
    open('/analytics?window=24h&bar=1500000000', graph)
    act(() => { setHubChartBridge(bridge) })
    expect(getHubBucketSelectionSnapshot().selection).toBeNull()
    expect(search).toBe('?window=24h')
  })
})

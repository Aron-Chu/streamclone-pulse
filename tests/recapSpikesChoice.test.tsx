// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'

const rollups: ExtensionRollup[] = [
  { offsetSeconds: 0, viewerCount: 100, chatCount: 10, sevenTvEmoteCount: 3 },
  { offsetSeconds: 60, viewerCount: 140, chatCount: 25, sevenTvEmoteCount: 9 },
  { offsetSeconds: 120, viewerCount: 120, chatCount: 18, sevenTvEmoteCount: 5 },
]

function makePayload(overrides: Partial<PulsePayload> = {}): PulsePayload {
  return {
    login: 'test-channel',
    isLive: false,
    tracking: true,
    streamId: 'stream-a',
    vodId: 'vod-a',
    currentOffsetSeconds: 120,
    rollups,
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
    ...overrides,
  }
}

// Spikes start off on every visit, as on live: a press lasts for its chart only.
describe('recap chart Spikes', () => {
  let container: HTMLDivElement
  let root: Root
  let stored: Record<string, unknown>
  let setCalls: Record<string, unknown>[]

  // The first load compiles the whole chart. Do it here, not inside the first test's time limit.
  beforeAll(async () => { await import('../src/ui/RecapTimelineChart.tsx') }, 30_000)

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.resetModules()
    stored = {}
    setCalls = []
    vi.stubGlobal('chrome', {
      runtime: { id: 'test-extension' },
      storage: {
        sync: {
          get: vi.fn(async (key: string) => (key in stored ? { [key]: stored[key] } : {})),
          set: vi.fn(async (items: Record<string, unknown>) => {
            setCalls.push(items)
            Object.assign(stored, items)
          }),
        },
      },
    })
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  async function renderChart(options: { streamId?: string; leaves?: number } = {}): Promise<HTMLButtonElement> {
    const { RecapTimelineChart } = await import('../src/ui/RecapTimelineChart.tsx')
    // Imported after resetModules, as the chart is, so both share one context.
    const { PanelLeavesContext } = await import('../src/ui/panelLeaves.ts')
    await act(async () => {
      root.render(
        <PanelLeavesContext.Provider value={options.leaves ?? 0}>
        <RecapTimelineChart
          payload={makePayload({ streamId: options.streamId ?? 'stream-a', vodId: `vod-${options.streamId ?? 'a'}` })}
          backendUrl="https://api.example.test"
          peakOffsets={[60]}
          catalog={[]}
          onSelectPoint={() => undefined}
        />
        </PanelLeavesContext.Provider>,
      )
    })
    const button = container.querySelector('[data-chart-moment-toggle="true"]')
    if (!(button instanceof HTMLButtonElement)) throw new Error('Spikes toggle did not render')
    return button
  }

  it('starts off until pressed', async () => {
    expect((await renderChart()).getAttribute('aria-pressed')).toBe('false')
    expect((await renderChart({ streamId: 'b' })).getAttribute('aria-pressed')).toBe('false')
  })

  it('turns on for this chart only, and the next recap starts with Spikes off', async () => {
    const button = await renderChart()
    act(() => button.click())
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(button.getAttribute('aria-label')).toBe('Hide spike markers')

    // A new chart, as when the viewer opens another recap.
    act(() => root.unmount())
    root = createRoot(container)
    expect((await renderChart({ streamId: 'b' })).getAttribute('aria-pressed')).toBe('false')
    expect(setCalls).toEqual([])
  })

  it('is off again when the panel comes back from the Chat tab, which keeps it mounted', async () => {
    const button = await renderChart()
    act(() => button.click())
    expect(button.getAttribute('aria-pressed')).toBe('true')
    // Same chart, same stream: only the panel left for Chat and came back.
    const again = await renderChart({ leaves: 1 })
    expect(again).toBe(button)
    expect(again.getAttribute('aria-pressed')).toBe('false')
  })

  it('ignores a choice an earlier version stored', async () => {
    stored.recapSpikeMarkers = true
    expect((await renderChart({ streamId: 'b' })).getAttribute('aria-pressed')).toBe('false')
  })
})

// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import type { ExtensionRollup, PastVodRow, PulsePayload } from '../src/shared/messages.ts'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'
import { useUsualViewers } from '../src/ui/usualViewers.ts'

vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn() }))

// ★I1: the "× usual" chip under Viewers, from the channel's past streams.
function band(usualViewers: number | null, viewers = 300, isLive = true): string {
  const rollups = Array.from({ length: 10 }, (_, i) => ({
    offsetSeconds: i * 60, finalized: true, chatCount: 10, sevenTvEmoteCount: 0, viewerCount: viewers, viewerSamples: 1,
  })) as ExtensionRollup[]
  const payload: PulsePayload = {
    login: 'test', isLive, tracking: true, currentOffsetSeconds: 600, startedAt: '2026-06-11T12:00:00.000Z',
    rollups, lanes: { composite: [], chat: [], seventv: [] }, recap: null, peaks: [],
  }
  // Read 10 minutes in, so the viewer figure is current, not "Last known".
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-06-11T12:10:00.000Z') })
  try {
    return renderToStaticMarkup(<LiveStatsBand payload={payload} backendUrl="https://api.example.test" isLive={isLive} usualViewers={usualViewers} />)
  } finally {
    vi.useRealTimers()
  }
}

describe('the × usual chip (★I1)', () => {
  it('sets the viewers now against the usual, toned as shown', () => {
    const up = band(200)
    expect(up).toMatch(/class="pulse-usual" data-tone="up" title="Usual: 200 viewers, from past streams">1.5× usual</)
    expect(band(300)).toContain('data-tone="level"')
    expect(band(400)).toContain('data-tone="down"')
  })

  it('stays away without a usual, or off a live stream', () => {
    expect(band(null)).not.toContain('× usual')
    expect(band(200, 300, false)).not.toContain('× usual')
  })
})

describe('the usual viewers behind the chip', () => {
  const rows = [
    { streamId: 'a', title: 'a', avgViewers: 100, analyticsStatus: 'ready' },
    { streamId: 'b', title: 'b', avgViewers: 200, analyticsStatus: 'ready' },
    { streamId: 'c', title: 'c', avgViewers: 3_000, analyticsStatus: 'ready' },
    { streamId: 'live', title: 'live', avgViewers: 9_000, analyticsStatus: 'current-live' },
  ] as PastVodRow[]

  async function read(on: boolean): Promise<{ value: number | null | undefined }> {
    const seen: { value: number | null | undefined } = { value: undefined }
    function Probe() {
      seen.value = useUsualViewers('demo', 'live', on)
      return null
    }
    const reactRoot = createRoot(document.createElement('div'))
    await act(async () => reactRoot.render(<Probe />))
    await act(async () => { await Promise.resolve() })
    act(() => reactRoot.unmount())
    return seen
  }

  it('asks for past streams the way Past streams does, and takes the middle of the past ones (★2A)', async () => {
    const send = vi.mocked(sendBackgroundMessage)
    send.mockReset()
    send.mockResolvedValue({ type: 'PAST_VODS', items: rows } as never)
    // 100, 200 and 3,000: the middle is 200, where the average would be 1,100.
    expect((await read(true)).value).toBe(200)
    expect(send).toHaveBeenCalledWith({ type: 'LIST_PAST_VODS', login: 'demo', liveStreamId: 'live', isLive: true })
  })

  it('asks nothing while off (not live, or Versus usual is on the panel)', async () => {
    const send = vi.mocked(sendBackgroundMessage)
    send.mockReset()
    expect((await read(false)).value).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })
})

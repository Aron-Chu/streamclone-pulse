import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsStreamDetail } from '../../api.ts'
import AnalyticsChart from './AnalyticsChart.tsx'

vi.mock('../../hooks/useConsoleMotion.ts', () => ({
  useConsoleMotion: () => ({ motionEnabled: false }),
}))

afterEach(() => cleanup())

const START = Date.parse('2026-10-07T00:00:00.000Z')

function detail(rows: Array<{ viewerAvg: number | null; chatCount: number | null; emote?: number }>): AnalyticsStreamDetail {
  return {
    stream: { streamId: 'resting-readout', startedAt: new Date(START).toISOString(), peakViewers: 30_000, avgViewers: 25_000 },
    rollups: rows.map((row, index) => ({
      minuteTs: new Date(START + index * 60_000).toISOString(),
      viewerAvg: row.viewerAvg ?? undefined,
      viewerSamples: row.viewerAvg == null ? 0 : 2,
      chatCount: row.chatCount ?? undefined,
      totalEmoteCount: row.emote,
      emotes: row.emote ? { Kappa: row.emote } : {},
    })),
    topEmotes: [],
    sources: [],
  } as unknown as AnalyticsStreamDetail
}

function readout(data: AnalyticsStreamDetail, isLive = false) {
  const { container } = render(
    <AnalyticsChart
      detail={data}
      isLive={isLive}
      selectedEmotes={new Set()}
      onSelectEmote={vi.fn()}
      selectedRollup={null}
      onSelectRollup={vi.fn()}
      viewMode="overview"
      onViewModeChange={vi.fn()}
    />,
  )
  // The toolbar's Now readout (session.html #ro): the resting minute while nothing is hovered or pinned.
  return container.querySelector('[data-session-readout]')?.textContent?.replace(/\s+/g, ' ')
}

describe('AnalyticsChart resting readout', () => {
  it('never calls a still-filling live minute the latest complete sample', () => {
    const data = detail([{ viewerAvg: 500, chatCount: 0, emote: 0 }])
    data.state = 'live'
    data.updatedAt = START + 15_000
    expect(readout(data, true) ?? '').not.toContain('Latest')
  })

  it('keeps a measured zero once the live minute is complete', () => {
    const data = detail(Array.from({ length: 20 }, () => ({ viewerAvg: 500, chatCount: 0, emote: 0 })))
    data.state = 'live'
    data.updatedAt = START + 19 * 60_000 + 15_000
    expect(readout(data, true)).toContain('Latest · 0:18:00 · viewers 500 · chat 0/min')
  })

  it('falls back to the latest recent minute with a viewer sample', () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({ viewerAvg: 24_900 + index, chatCount: 400, emote: 50 }))
    // The newest two minutes have chat but no viewer sample yet.
    rows.push({ viewerAvg: null, chatCount: 118, emote: 60 }, { viewerAvg: null, chatCount: 100, emote: 58 })
    const text = readout(detail(rows))
    expect(text).toContain('0:29:00')
    // session-original count(): K with one decimal from a thousand up.
    expect(text).toContain('viewers 24.9K')
    expect(text).not.toContain('viewers -')
    expect(text).not.toContain('viewers —')
  })

  it('shows an em dash for a value the minute does not have', () => {
    const rows = Array.from({ length: 30 }, () => ({ viewerAvg: null, chatCount: 400, emote: 50 }))
    // The newest plotted minute has emotes but no chat count or viewer sample.
    // (A trailing minute with no data at all is not plotted, so it never rests the readout.)
    rows.push({ viewerAvg: null, chatCount: null, emote: 7 })
    const text = readout(detail(rows))
    expect(text).toContain('viewers —')
    expect(text).toContain('chat —/min')
    expect(text).toContain('emotes 7/min')
    expect(text).not.toMatch(/ - /)
  })
})

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnalyticsConsole } from './AnalyticsConsole.tsx'

const api = vi.hoisted(() => ({
  getAnalyticsStream: vi.fn(),
  getAnalyticsStreams: vi.fn(),
  getChannelUsual: vi.fn(),
  getChannelStreamHistory: vi.fn(),
  getPulseStreamRecap: vi.fn(),
  getStreamGameSegments: vi.fn(),
  getSyncStatus: vi.fn(),
  getStreamSummary: vi.fn(),
  getStreamStatus: vi.fn(),
  getStreamMinutesTail: vi.fn(),
  getReplayHeatmap: vi.fn(),
  startHistoricalSync: vi.fn(),
  watchAnalyticsChannel: vi.fn(),
}))
const mockedLive = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }))

vi.mock('../api.ts', () => api)
vi.mock('../hooks/useAnalyticsLive.ts', () => ({
  useAnalyticsLive: () => ({
    data: mockedLive.data,
    isLoading: false,
    refetch: vi.fn(),
  }),
}))
vi.mock('./analytics/AnalyticsChart.tsx', () => ({
  default: ({ channelUsual }: { channelUsual?: { streams: number } | null }) => (
    <div data-testid="analytics-chart">{channelUsual ? `usual from ${channelUsual.streams}` : 'no usual'}</div>
  ),
}))
vi.mock('./analytics/ConsoleBits.tsx', () => ({
  DataQualityButton: () => null,
  ChatCoverageBadge: () => null,
  StatCard: () => null,
  ViewerSourceBadge: () => null,
  AnalyticsQualityChip: () => null,
  CoverageFacets: () => null,
  CoverageStartMetaItem: () => null,
  VodAvailabilityChip: () => null,
}))
vi.mock('./analytics/StreamSidebar.tsx', () => ({ StreamSidebar: () => null }))
vi.mock('./analytics/TopEmoteTable.tsx', () => ({ TopEmoteTable: () => null }))
vi.mock('./analytics/MomentReviewPanel.tsx', () => ({
  MomentReviewPanel: () => <div>Moment details</div>,
}))
vi.mock('./analytics/PastBroadcastBanner.tsx', () => ({ SessionLifecycleMeta: () => null }))
vi.mock('./analytics/SessionRecapMomentsStrip.tsx', () => ({ SessionRecapMomentsStrip: () => null }))
vi.mock('./analytics/SyncStatusPanel.tsx', () => ({ SyncStatusPanel: () => <div>Sync</div> }))
vi.mock('./analytics/StreamQualityBanner.tsx', () => ({ StreamQualityBanner: () => null }))
vi.mock('./signals/SessionSignalTape.tsx', () => ({ SessionSignalTape: () => <div data-testid="session-signal-tape" /> }))

const streamId = 'usual-stream'
const startedAt = '2026-07-16T18:00:00.000Z'
const live = {
  channel: 'made_up',
  state: 'live',
  stream: {
    streamId, login: 'made_up', displayName: 'Made Up', title: 'Usual fixture', startedAt, endedAt: null as string | null,
    lifecycleState: 'confirmed_live', lifecycleObservedAt: new Date().toISOString(),
  } as Record<string, unknown>,
  rollups: [{ minuteTs: '2026-07-16T18:01:00.000Z', viewerAvg: 100, viewerSamples: 1, chatCount: 10, totalEmoteCount: 2 }],
  topEmotes: [],
  sources: [],
  updatedAt: Date.now(),
}
const usual = { channel: 'made_up', state: 'ready', windowDays: 30, streams: 12, chatPerMinute: 10, slotMinutes: 10, slots: [] }

function open(props: { showChannelUsual?: boolean } = { showChannelUsual: true }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 2, retryDelay: 1 } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/analytics/made_up/${streamId}`]}>
        <Routes><Route path="/analytics/:login/:streamId?" element={<AnalyticsConsole layer2LoadMode="staged" {...props} />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
/** Every other read has gone out, and there was time for one more. */
async function settled() {
  await waitFor(() => {
    expect(api.getStreamSummary).toHaveBeenCalled()
    expect(api.getPulseStreamRecap).toHaveBeenCalled()
  }, { timeout: 5_000 })
  await new Promise(done => setTimeout(done, 150))
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedLive.data = live
  api.getAnalyticsStream.mockResolvedValue(live)
  api.getAnalyticsStreams.mockResolvedValue({ items: [{ streamId, login: 'made_up', startedAt, viewerSamples: 1, chatMessages: 10 }] })
  api.getChannelStreamHistory.mockResolvedValue({ items: [] })
  api.getPulseStreamRecap.mockResolvedValue({ streamId, topMoments: [] })
  api.getStreamGameSegments.mockResolvedValue([])
  api.getSyncStatus.mockResolvedValue(null)
  api.getStreamSummary.mockResolvedValue({ metrics: {} })
  api.getStreamStatus.mockResolvedValue(null)
  api.getStreamMinutesTail.mockResolvedValue(null)
  api.getReplayHeatmap.mockResolvedValue({ points: [] })
  api.watchAnalyticsChannel.mockResolvedValue(undefined)
  api.getChannelUsual.mockResolvedValue(usual)
})
afterEach(cleanup)

describe('AnalyticsConsole channel usual', () => {
  it('reads it once for a live stream, leaving this stream out, and hands it to the chart', async () => {
    open()
    await waitFor(() => expect(screen.getByTestId('analytics-chart').textContent).toBe('usual from 12'), { timeout: 5_000 })
    expect(api.getChannelUsual.mock.calls).toEqual([['made_up', streamId]])
  })

  it('waits for the page’s own reads', async () => {
    let finish!: (value: unknown) => void
    api.getStreamSummary.mockReturnValue(new Promise(resolve => { finish = resolve }))
    open()
    await settled()
    expect(api.getChannelUsual).not.toHaveBeenCalled()
    finish({ metrics: {} })
    await waitFor(() => expect(api.getChannelUsual).toHaveBeenCalledTimes(1))
  })

  it('never asks when the host has it off', async () => {
    open({})
    await settled()
    expect(api.getChannelUsual).not.toHaveBeenCalled()
  })

  it.each([
    ['ended', { ...live, state: 'historical', stream: { ...live.stream, endedAt: '2026-07-16T19:00:00.000Z', lifecycleState: 'confirmed_ended' } }],
    ['not confirmed live', { ...live, state: 'unknown', stream: { ...live.stream, lifecycleState: 'unknown' } }],
    ['on Kick', { ...live, stream: { ...live.stream, platform: 'kick' } }],
  ])('never asks for a stream that is %s', async (_why, detail) => {
    mockedLive.data = detail.state === 'live' ? detail : undefined
    api.getAnalyticsStream.mockResolvedValue(detail)
    open()
    await settled()
    expect(api.getChannelUsual).not.toHaveBeenCalled()
    expect(screen.getByTestId('analytics-chart').textContent).toBe('no usual')
  })

  it.each([
    ['no answer', () => api.getChannelUsual.mockResolvedValue(null)],
    ['a failed read', () => api.getChannelUsual.mockRejectedValue(new Error('404'))],
  ])('shows the page as it is after %s, with no retry and no error', async (_why, answer) => {
    answer()
    open()
    await waitFor(() => expect(api.getChannelUsual).toHaveBeenCalledTimes(1), { timeout: 5_000 })
    await new Promise(done => setTimeout(done, 100))
    expect(api.getChannelUsual).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('analytics-chart').textContent).toBe('no usual')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

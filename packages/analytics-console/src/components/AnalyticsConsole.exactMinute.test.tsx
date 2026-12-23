/**
 * The exact-minute call (session motion board, 11 Dec, "Two calls for #346"): in the session layout v2 a moment
 * picked anywhere (a row, a pin, a #t= link) opens that exact minute on every width, so the console tells the chart
 * the selection is not one to lock a bar for. The shipped page keeps locking the bar that holds the moment.
 * Made-up data only.
 */
import { cleanup, render, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { AnalyticsConsole, type AnalyticsConsoleProps } from './AnalyticsConsole.tsx'

const api = vi.hoisted(() => ({
  getAnalyticsStream: vi.fn(),
  getAnalyticsStreams: vi.fn(),
  getChannelStreamHistory: vi.fn(),
  getPulseStreamRecap: vi.fn(),
  getStreamGameSegments: vi.fn(),
  getSyncStatus: vi.fn(),
  getStreamSummary: vi.fn(),
  getReplayHeatmap: vi.fn(),
  startHistoricalSync: vi.fn(),
  watchAnalyticsChannel: vi.fn(),
}))

/** What the console last told the chart. */
const seen = vi.hoisted(() => ({ props: [] as Array<{ selectionIsMoment?: boolean; selectedOffsetSeconds?: number | null; ranked: boolean }> }))

vi.mock('../api.ts', () => api)
vi.mock('../hooks/useAnalyticsLive.ts', () => ({
  useAnalyticsLive: () => ({ data: undefined, isLoading: false, refetch: vi.fn() }),
}))
vi.mock('./analytics/AnalyticsChart.tsx', () => ({
  default: (props: { selectionIsMoment?: boolean; selectedOffsetSeconds?: number | null; stripPins?: unknown; selectedDetail?: ReactNode | ((bar: null) => ReactNode) }) => {
    // stripPins arrive with the ranked recap moments, the list selectionIsMoment is checked against
    seen.props.push({ selectionIsMoment: props.selectionIsMoment, selectedOffsetSeconds: props.selectedOffsetSeconds, ranked: props.stripPins != null })
    const { selectedDetail } = props
    return <div data-testid="analytics-chart">{typeof selectedDetail === 'function' ? selectedDetail(null) : selectedDetail}</div>
  },
}))
vi.mock('./analytics/ConsoleBits.tsx', async (importOriginal) => ({
  ...(await importOriginal<object>()),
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
vi.mock('./analytics/MomentReviewPanel.tsx', () => ({ MomentReviewPanel: () => null }))
vi.mock('./analytics/PastBroadcastBanner.tsx', () => ({ SessionLifecycleMeta: () => null }))
vi.mock('./analytics/SessionRecapMomentsStrip.tsx', () => ({ SessionRecapMomentsStrip: () => null }))
vi.mock('./analytics/SyncStatusPanel.tsx', () => ({ SyncStatusPanel: () => null }))
vi.mock('./analytics/StreamQualityBanner.tsx', () => ({ StreamQualityBanner: () => null }))
vi.mock('./signals/SessionSignalTape.tsx', () => ({ SessionSignalTape: () => null }))

const streamId = 'exact-minute-stream'
const startedAt = '2026-07-20T18:00:00.000Z'
const startMs = Date.parse(startedAt)
/** The made-up moment: 4 min 10 s into the stream. */
const MOMENT_OFFSET = 250

function detail() {
  return {
    channel: 'fixturechan',
    state: 'historical',
    stream: {
      streamId,
      login: 'fixturechan',
      displayName: 'FixtureChan',
      title: 'Exact minute fixture',
      category: 'Just Chatting',
      startedAt,
      endedAt: new Date(startMs + 20 * 60_000).toISOString(),
    },
    rollups: Array.from({ length: 20 }, (_, index) => ({
      minuteTs: new Date(startMs + index * 60_000).toISOString(),
      viewerAvg: 500 + index,
      viewerSamples: 1,
      chatCount: 40 + index,
      totalEmoteCount: 10 + index,
    })),
    topEmotes: [],
    sources: [],
    updatedAt: Date.now(),
  }
}

function recap() {
  return {
    streamId,
    login: 'fixturechan',
    durationSeconds: 1200,
    totalMessages: 900,
    topMoments: [{ offsetSeconds: MOMENT_OFFSET, score: 60, reasons: ['chat_spike'], chatCount: 44, emoteCount: 14 }],
    clipCandidates: [],
  }
}

function renderConsole(entry: string, props: AnalyticsConsoleProps = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/analytics/:login/:streamId" element={<AnalyticsConsole {...props} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  seen.props = []
  api.getAnalyticsStreams.mockResolvedValue({ items: [{ streamId, login: 'fixturechan', startedAt, viewerSamples: 1, chatMessages: 900 }] })
  api.getChannelStreamHistory.mockResolvedValue({ items: [] })
  api.getAnalyticsStream.mockResolvedValue(detail())
  api.getPulseStreamRecap.mockResolvedValue(recap())
  api.getStreamGameSegments.mockResolvedValue([])
  api.getSyncStatus.mockResolvedValue(null)
  api.getStreamSummary.mockResolvedValue(null)
  api.getReplayHeatmap.mockResolvedValue(null)
  api.watchAnalyticsChannel.mockResolvedValue(undefined)
})

afterEach(() => cleanup())

/** The chart's last props once the #t= link has selected the moment and the recap has ranked it. */
async function settledLink(props: AnalyticsConsoleProps) {
  renderConsole(`/analytics/fixturechan/${streamId}#t=${MOMENT_OFFSET}`, props)
  await waitFor(() => {
    expect(document.querySelector('[data-selected-moment-card]')).not.toBeNull()
    expect(api.getPulseStreamRecap).toHaveBeenCalled()
  })
  // the recap answers after the detail: wait for a render that has both
  await waitFor(() => {
    expect(seen.props.at(-1)?.selectedOffsetSeconds).toBe(MOMENT_OFFSET)
    expect(seen.props.at(-1)?.ranked).toBe(true)
  })
  return seen.props.at(-1)!
}

describe('AnalyticsConsole exact minute (session layout v2)', () => {
  it('shipped: a #t= link at a moment tells the chart to lock the bar that holds it', async () => {
    expect((await settledLink({})).selectionIsMoment).toBe(true)
  })

  it('v2: the same link opens the exact minute; the chart locks no bar for it', async () => {
    expect((await settledLink({ sessionLayout: 'v2' })).selectionIsMoment).toBe(false)
    expect(seen.props.some(props => props.selectionIsMoment)).toBe(false)
    expect(document.querySelector('[data-selected-moment-card] .bkc-s')?.textContent).toBe('Selected minute')
  })
})

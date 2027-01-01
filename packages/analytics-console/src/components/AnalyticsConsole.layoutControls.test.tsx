import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnalyticsConsole, type AnalyticsConsoleProps } from './AnalyticsConsole.tsx'
import type { ReactNode } from 'react'
import type { AnalyticsMinuteRollup } from '../api.ts'
import { sessionTimeRange } from '../utils/sessionLayout.ts'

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

vi.mock('../api.ts', () => api)
vi.mock('../hooks/useAnalyticsLive.ts', () => ({
  useAnalyticsLive: () => ({
    data: undefined,
    isLoading: false,
    refetch: vi.fn(),
  }),
}))
vi.mock('./analytics/AnalyticsChart.tsx', () => ({
  default: ({ selectedDetail, onSelectRollup, onExpandedChange }: { selectedDetail?: ReactNode | ((bar: null) => ReactNode); onSelectRollup: (row: AnalyticsMinuteRollup | null) => void; onExpandedChange?: (expanded: boolean) => void }) => <div data-testid="analytics-chart">Chart<button onClick={() => onSelectRollup(detail().rollups[0])}>Choose measured minute</button><button onClick={() => onExpandedChange?.(true)}>Expand chart</button><button onClick={() => onExpandedChange?.(false)}>Collapse chart</button>{typeof selectedDetail === 'function' ? selectedDetail(null) : selectedDetail}</div>,
}))
vi.mock('./analytics/ConsoleBits.tsx', async (importOriginal) => ({
  // the real helpers (session layout v2's header reads resolveCoverageLeadSeconds); the pieces below stay stubs
  ...(await importOriginal<object>()),
  DataQualityButton: () => <span>Data quality</span>,
  ChatCoverageBadge: () => <span>Coverage</span>,
  StatCard: () => null,
  ViewerSourceBadge: () => <span>Viewer source</span>,
  AnalyticsQualityChip: () => <span>Quality</span>,
  CoverageFacets: () => null,
  CoverageStartMetaItem: () => null,
  VodAvailabilityChip: () => null,
}))
vi.mock('./analytics/StreamSidebar.tsx', () => ({
  StreamSidebar: () => <nav data-testid="stream-sidebar">Streams</nav>,
}))
vi.mock('./analytics/TopEmoteTable.tsx', () => ({ TopEmoteTable: () => null }))
vi.mock('./analytics/MomentReviewPanel.tsx', () => ({
  MomentReviewPanel: () => <div>Moment details</div>,
}))
// v2 hands the time range to the lifecycle item (rangeLine), so the stand-in renders it.
vi.mock('./analytics/PastBroadcastBanner.tsx', () => ({
  SessionLifecycleMeta: ({ rangeLine }: { rangeLine?: string | null }) =>
    rangeLine ? <span data-session-time-range>{rangeLine}</span> : null,
}))
vi.mock('./analytics/SessionRecapMomentsStrip.tsx', () => ({ SessionRecapMomentsStrip: () => null }))
vi.mock('./analytics/SyncStatusPanel.tsx', () => ({
  SyncStatusPanel: () => <div>Status details</div>,
}))
vi.mock('./analytics/StreamQualityBanner.tsx', () => ({ StreamQualityBanner: () => null }))
vi.mock('./signals/SessionSignalTape.tsx', () => ({ SessionSignalTape: () => null }))

const streamId = 'layout-stream'
const startedAt = '2026-07-16T18:00:00.000Z'
const minuteTs = '2026-07-16T18:01:00.000Z'

function detail() {
  return {
    channel: 'xqc',
    state: 'historical',
    stream: {
      streamId,
      login: 'xqc',
      displayName: 'xQc',
      title: 'Layout fixture',
      category: 'Just Chatting',
      startedAt,
      endedAt: '2026-07-16T19:00:00.000Z',
    },
    rollups: [{
      minuteTs,
      viewerAvg: 100,
      viewerSamples: 1,
      chatCount: 10,
      totalEmoteCount: 2,
    }],
    topEmotes: [],
    sources: [],
    updatedAt: Date.now(),
  }
}

function renderConsole(
  props: AnalyticsConsoleProps = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/analytics/xqc/${streamId}`]}>
        <Routes>
          <Route
            path="/analytics/:login/:streamId"
            element={<AnalyticsConsole {...props} />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getAnalyticsStreams.mockResolvedValue({
    items: [{
      streamId,
      login: 'xqc',
      startedAt,
      viewerSamples: 1,
      chatMessages: 10,
    }],
  })
  api.getChannelStreamHistory.mockResolvedValue({ items: [] })
  api.getAnalyticsStream.mockResolvedValue(detail())
  api.getPulseStreamRecap.mockResolvedValue(null)
  api.getStreamGameSegments.mockResolvedValue([])
  api.getSyncStatus.mockResolvedValue(null)
  api.getStreamSummary.mockResolvedValue(null)
  api.getReplayHeatmap.mockResolvedValue(null)
  api.watchAnalyticsChannel.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
})

describe('AnalyticsConsole opt-in layout controls', () => {
  it('has Top rated in place of Status in the new layout only', async () => {
    renderConsole({ sessionLayout: 'v2' })
    await screen.findByTestId('analytics-chart')
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Moments', 'Top rated', 'Emotes'])
    expect(document.getElementById('session-panel-status')).toBeNull()
    // the tab goes back to Moments when the stream resolves, so wait for it first
    await screen.findByText('Layout fixture', { selector: '[data-session-title]' })
    fireEvent.click(screen.getByRole('tab', { name: 'Top rated' }))
    await waitFor(() => expect(document.getElementById('session-panel-rated')!.hidden).toBe(false))
    expect(document.getElementById('session-panel-rated')!.textContent).toContain('Ratings aren’t available for this stream.')
    cleanup()
    renderConsole()
    await screen.findByTestId('analytics-chart')
    expect(screen.getByRole('tab', { name: 'Status' })).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'Top rated' })).toBeNull()
  })

  it('supplies host actions only for an explicitly selected minute on the resolved broadcast', async () => {
    const actions = vi.fn(() => <button>Save selected minute</button>)
    renderConsole({ renderSelectedMomentActions: actions })
    await screen.findByTestId('analytics-chart')
    expect(actions).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Choose measured minute' }))
    expect(await screen.findByRole('button', { name: 'Save selected minute' })).toBeTruthy()
    expect(actions).toHaveBeenLastCalledWith(expect.objectContaining({ login: 'xqc', streamId, offsetSeconds: 60, chatPerMin: 10, emotesPerMin: 2, at: Date.parse(minuteTs) }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear selected moment' }))
    expect(screen.queryByRole('button', { name: 'Save selected minute' })).toBeNull()
  })
  it('keeps package defaults unchanged when layout controls are omitted', async () => {
    renderConsole()
    expect(await screen.findByText('Layout fixture', { selector: '[data-session-title]' })).not.toBeNull()
    expect(await screen.findByTestId('analytics-chart')).not.toBeNull()
    expect(screen.queryByRole('button', { name: /hide streams/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /focus chart/i })).toBeNull()
    expect(screen.getByTestId('stream-sidebar')).not.toBeNull()
    expect(document.querySelector('[data-analytics-console-grid]')).not.toBeNull()
    expect(document.querySelector('[data-analytics-right-column]')).not.toBeNull()
    expect(document.querySelector('[data-session-details-tabs]')).not.toBeNull()
    // the shipped layout carries no v2 scope, so the v2 sheet's rules on shared parts match nothing (call 42)
    expect(document.querySelector('[data-analytics-console-shell]')?.hasAttribute('data-session-layout')).toBe(false)
  })

  it('hides the stream rail without hiding session details', async () => {
    renderConsole({ enableLayoutControls: true })
    expect(await screen.findByText('Layout fixture', { selector: '[data-session-title]' })).not.toBeNull()
    expect(await screen.findByTestId('analytics-chart')).not.toBeNull()

    const toggle = screen.getByRole('button', { name: 'Hide streams' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(toggle.getAttribute('aria-controls')).toBe('analytics-console-streams')
    fireEvent.click(toggle)

    expect(screen.queryByTestId('stream-sidebar')).toBeNull()
    expect(screen.getByText('Moment details')).not.toBeNull()
    expect(document.querySelector('[data-analytics-console-shell]')?.getAttribute('data-streams-visible'))
      .toBe('false')
    expect(screen.getByRole('button', { name: 'Show streams' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('glides the columns with a View Transition on desktop, and jumps on a phone or without one (★6A, 14 Dec)', async () => {
    let wide = true
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('min-width') ? wide : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    const doc = document as unknown as { startViewTransition?: unknown }
    const start = vi.fn((update: () => void) => {
      update()
      return { finished: Promise.resolve() }
    })
    doc.startViewTransition = start
    try {
      renderConsole({ enableLayoutControls: true })
      expect(await screen.findByTestId('analytics-chart')).not.toBeNull()
      act(() => { fireEvent.click(screen.getByRole('button', { name: 'Hide streams' })) })
      expect(start).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('stream-sidebar')).toBeNull()
      // the glide's names and root flag last only while it runs
      await waitFor(() => expect(document.documentElement.hasAttribute('data-ssp-glide')).toBe(false))
      act(() => { fireEvent.click(screen.getByRole('button', { name: 'Focus chart' })) })
      expect(start).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('button', { name: 'Exit chart focus' })).not.toBeNull()
      // narrower than 1280 px: the change happens at once, with no transition
      wide = false
      act(() => { fireEvent.click(screen.getByRole('button', { name: 'Exit chart focus' })) })
      expect(start).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('button', { name: 'Focus chart' })).not.toBeNull()
      // no View Transitions: the same
      delete doc.startViewTransition
      wide = true
      act(() => { fireEvent.click(screen.getByRole('button', { name: 'Show streams' })) })
      expect(screen.getByTestId('stream-sidebar')).not.toBeNull()
    } finally {
      delete doc.startViewTransition
      vi.unstubAllGlobals()
    }
  })

  it('moves streams and session details below the focused chart in details disclosures', async () => {
    renderConsole({ enableLayoutControls: true })
    expect(await screen.findByText('Layout fixture', { selector: '[data-session-title]' })).not.toBeNull()
    expect(await screen.findByTestId('analytics-chart')).not.toBeNull()

    const focus = screen.getByRole('button', { name: 'Focus chart' })
    expect(focus.hasAttribute('aria-pressed')).toBe(false)
    fireEvent.click(focus)

    // the label carries the state; no aria-pressed beside it (site pass A3-11)
    expect(screen.getByRole('button', { name: 'Exit chart focus' }).hasAttribute('data-on')).toBe(true)
    const streamsDisclosure = document.querySelector('details#analytics-console-streams')
    const detailsDisclosure = screen.getByText('Stream details').closest('details')
    expect(streamsDisclosure?.id).toBe('analytics-console-streams')
    expect(detailsDisclosure).not.toBeNull()

    const chart = screen.getByTestId('analytics-chart')
    expect(
      chart.compareDocumentPosition(streamsDisclosure as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Exit chart focus' }))
    expect(screen.getByRole('button', { name: 'Focus chart' }).hasAttribute('data-on')).toBe(false)
    expect(document.querySelector('details#analytics-console-streams')).toBeNull()
    expect(screen.getByTestId('stream-sidebar')).not.toBeNull()
  })

  it('folds streams and session details under the chart while the chart is expanded (B2), apart from Focus chart', async () => {
    renderConsole({ enableLayoutControls: true })
    expect(await screen.findByRole('heading', { name: 'xQc' })).not.toBeNull()
    expect(screen.getByText('Layout fixture', { selector: '[data-session-title]' })).not.toBeNull()
    expect(await screen.findByTestId('analytics-chart')).not.toBeNull()
    expect(document.querySelector('aside[data-analytics-stream-column]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Expand chart' }))
    const streamsDisclosure = document.querySelector('details#analytics-console-streams')
    expect(streamsDisclosure).not.toBeNull()
    expect(screen.getByText('Stream details').closest('details')).not.toBeNull()
    expect(
      screen.getByTestId('analytics-chart').compareDocumentPosition(streamsDisclosure as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // the header's Focus chart is its own switch
    expect(screen.getByRole('button', { name: 'Focus chart' }).hasAttribute('data-on')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Collapse chart' }))
    expect(document.querySelector('details#analytics-console-streams')).toBeNull()
    expect(screen.getByTestId('stream-sidebar')).not.toBeNull()
  })

  it('exposes one keyboard-operable tab set for session details', async () => {
    renderConsole()
    await screen.findByText('Layout fixture', { selector: '[data-session-title]' })
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map(tab => tab.textContent)).toEqual(['Moments', 'Emotes', 'Status'])
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Emotes' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('session-tab-emotes')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Emotes' }), { key: 'End' })
    expect(screen.getByRole('tab', { name: 'Status' }).getAttribute('aria-selected')).toBe('true')
  })
})

describe('AnalyticsConsole session layout v2 header', () => {
  it('ends an ended stream at the stream list\'s endedAt when the detail blanks it, not at the newest minute (data audit C2)', async () => {
    const listEnd = '2026-07-16T19:00:00.000Z'
    api.getAnalyticsStream.mockResolvedValue({
      ...detail(),
      stream: { ...detail().stream, endedAt: '', lifecycleState: 'confirmed_ended' },
    })
    api.getAnalyticsStreams.mockResolvedValue({
      items: [{ streamId, login: 'xqc', startedAt, endedAt: listEnd, viewerSamples: 1, chatMessages: 10 }],
    })
    renderConsole({ sessionLayout: 'v2' })
    const expected = sessionTimeRange({ startedAt, endMs: Date.parse(listEnd), ended: true })
    const newestMinuteEnd = sessionTimeRange({ startedAt, endMs: Date.parse(minuteTs) + 60_000, ended: true })
    expect(expected).not.toBe(newestMinuteEnd)
    await waitFor(() => {
      expect(document.querySelector('[data-session-time-range]')?.textContent).toBe(expected)
    })
    // the scope its rules on parts shared with the shipped page hang off (call 42)
    expect(document.querySelector('[data-analytics-console-shell]')?.getAttribute('data-session-layout')).toBe('v2')
  })
})

describe('AnalyticsConsole data skeleton', () => {
  it('reserves chart-like space while historical detail resolves and keeps the header visible', async () => {
    api.getAnalyticsStream.mockImplementation(() => new Promise(() => undefined))
    renderConsole({ enableLayoutControls: true })

    await waitFor(() => {
      expect(api.getAnalyticsStream).toHaveBeenCalled()
    })
    const status = screen.getByRole('status', { name: /loading analytics chart/i })
    expect(status.getAttribute('data-console-skeleton')).toBe('chart')
    // Representative initial chart: one short named emote and the accessible 44 px control row.
    // Below 390 px Add emote takes its own row, and below 364 px the readout takes another line.
    // Content-dependent additional rows may be taller; native tests check the actual loading transition.
    expect(status.className).toMatch(/(?:^| )min-h-\[55\.625rem\]/)
    expect(status.className).toMatch(/ min-\[364px\]:min-h-\[54\.375rem\]/)
    expect(status.className).toMatch(/ min-\[390px\]:min-h-\[51\.125rem\]/)
    expect(status.className).toMatch(/ min-\[610px\]:min-h-\[49\.125rem\]/)
    expect(status.className).toMatch(/ sm:min-h-\[48\.625rem\]/)
    expect(status.className).toMatch(/ min-\[720px\]:min-h-\[54\.875rem\]/)
    expect(status.className).toMatch(/ xl:min-h-\[54\.625rem\]/)
    // The readout's place holds a loading line in the readout's style, kept out of the status's spoken text.
    const readout = status.querySelector('[data-console-skeleton-readout]')!
    expect(readout.className).toBe('ssc-ro')
    expect(readout.textContent?.trim()).toBe('Latest · loading viewers, chat and emotes for every minute of this stream')
    expect(readout.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('does not leak the latest session title or totals into an invalid stream ID', async () => {
    api.getAnalyticsStream.mockRejectedValue({ status: 404, message: 'not found' })
    renderConsole()
    expect(await screen.findByRole('heading', { name: 'Stream layout-stream not found' })).not.toBeNull()
    expect(screen.getByText(/No stream found for/)).not.toBeNull()
    expect(screen.queryByText('Layout fixture', { selector: '[data-session-title]' })).toBeNull()
  })

  it('does not mislabel a service failure as a nonexistent session', async () => {
    api.getAnalyticsStream.mockRejectedValue({ status: 503, message: 'store unavailable' })
    renderConsole()
    const reason = await screen.findByText(/Couldn’t load stream/)
    // The header keeps its three parts in place: the name, the held line (now the reason and Try again) and the title's slot.
    const header = document.querySelector('[data-session-header]')!
    expect(header.querySelector('h1[data-channel-name]')!.textContent).toBe('xqc')
    const line = header.querySelector('[data-session-meta]')!
    expect(line.contains(reason)).toBe(true)
    expect(line.hasAttribute('data-session-meta-settling')).toBe(true)
    expect(line.querySelector('[data-session-detail-retry]')).not.toBeNull()
    expect(header.querySelector('[data-session-title]')!.textContent).toBe('')
    expect(screen.queryByText(/No stream found for/)).toBeNull()
    expect(screen.queryByText('Layout fixture', { selector: '[data-session-title]' })).toBeNull()
  })
})

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnalyticsConsole, type AnalyticsConsoleProps } from './AnalyticsConsole.tsx'

// OP1-RES-001 / OP1-RES-002: failed, timed-out and pending reads on the channel
// and session routes must not be presented as an empty channel (or a missing date).

const api = vi.hoisted(() => ({
  getAnalyticsLive: vi.fn(),
  getAnalyticsStream: vi.fn(),
  getAnalyticsStreams: vi.fn(),
  getChannelStreamHistory: vi.fn(),
  getPulseStreamRecap: vi.fn(),
  getReplayHeatmap: vi.fn(),
  getStreamGameSegments: vi.fn(),
  getStreamMinutesTail: vi.fn(),
  getStreamStatus: vi.fn(),
  getStreamSummary: vi.fn(),
  getSyncStatus: vi.fn(),
  startHistoricalSync: vi.fn(),
  watchAnalyticsChannel: vi.fn(),
}))

vi.mock('../api.ts', () => api)
vi.mock('./analytics/AnalyticsChart.tsx', () => ({
  default: () => <div data-testid="analytics-chart">No recent data</div>,
}))
vi.mock('./analytics/ConsoleBits.tsx', () => ({
  DataQualityButton: ({ pending }: { pending?: boolean }) => (
    <span data-testid="data-quality">{pending ? 'Data quality: —' : 'Data quality: verdict'}</span>
  ),
  StatCard: ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
    <div data-testid="stat-card" data-tone={tone}>{label}: {value}</div>
  ),
  CoverageStartMetaItem: () => null,
  resolveCoverageLeadSeconds: () => null,
}))
vi.mock('./analytics/MomentReviewPanel.tsx', () => ({
  MomentReviewPanel: ({ loadFailed }: { loadFailed?: boolean }) => (
    <div data-testid="moment-review-panel" data-load-failed={loadFailed ? 'true' : 'false'} />
  ),
}))
vi.mock('./analytics/PastBroadcastBanner.tsx', () => ({ SessionLifecycleMeta: () => null }))
vi.mock('./analytics/StreamQualityBanner.tsx', () => ({ StreamQualityBanner: () => null }))
vi.mock('./analytics/TopEmoteTable.tsx', () => ({ TopEmoteTable: () => null }))

const timeout = { kind: 'timeout', message: 'Request deadline exceeded', status: 0 }
const serverError = { kind: 'server', message: 'internal_error', status: 500 }
const startedAt = '2026-07-11T18:00:00.000Z'

let navigateTo: (to: string) => void = () => undefined
function NavigateGrab() {
  navigateTo = useNavigate()
  return null
}

function renderConsole(route: string, props?: AnalyticsConsoleProps) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <NavigateGrab />
        <Routes>
          <Route path="/analytics/:login/:streamId?" element={<AnalyticsConsole {...props} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  })
})

beforeEach(() => {
  vi.clearAllMocks()
  api.getAnalyticsLive.mockResolvedValue({ channel: 'xqc', state: 'not_collected', rollups: [], topEmotes: [], sources: [], updatedAt: 0 })
  api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items: [], sources: [], updatedAt: 0 })
  api.getPulseStreamRecap.mockResolvedValue(null)
  api.getReplayHeatmap.mockResolvedValue(null)
  api.getStreamGameSegments.mockResolvedValue([])
  api.getStreamMinutesTail.mockResolvedValue(null)
  api.getStreamStatus.mockResolvedValue(null)
  api.getStreamSummary.mockResolvedValue(null)
  api.getSyncStatus.mockResolvedValue(null)
  api.watchAnalyticsChannel.mockResolvedValue(undefined)
})

afterEach(() => cleanup())

describe('AnalyticsConsole channel route load failures', () => {
  it('shows a failed stream list with a working retry, not "No streams yet"', async () => {
    // (fix, 10-30) VOD-4: the list is two reads (12 rows, then 100); both fail here.
    api.getAnalyticsStreams
      .mockRejectedValueOnce({ kind: 'server', message: 'internal_error', status: 500 })
      .mockRejectedValueOnce({ kind: 'server', message: 'internal_error', status: 500 })
    renderConsole('/analytics/xqc')

    await screen.findByText("Couldn't load streams.")
    expect(screen.queryByText('No streams yet.')).toBeNull()

    api.getAnalyticsStreams.mockResolvedValueOnce({
      channel: 'xqc',
      items: [{ streamId: '101', login: 'xqc', startedAt, endedAt: '2026-07-11T20:00:00.000Z', title: 'Recovered broadcast' }],
      sources: [],
      updatedAt: 0,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText("Couldn't load streams.")).toBeNull())
    const column = document.querySelector('[data-analytics-stream-column]') as HTMLElement
    expect(within(column).getByText('Recovered broadcast')).toBeTruthy()
    expect(api.getAnalyticsStreams).toHaveBeenCalledTimes(3)
  })

  it('keeps the failed list panel in place while the list is requested again', async () => {
    // (fix, 10-30) VOD-4: both list reads (12 rows, then 100) fail; the retry stays out.
    api.getAnalyticsStreams
      .mockRejectedValueOnce(serverError)
      .mockRejectedValueOnce(serverError)
      .mockImplementationOnce(() => new Promise(() => undefined))
    renderConsole('/analytics/xqc')

    await screen.findByText("Couldn't load streams.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(api.getAnalyticsStreams).toHaveBeenCalledTimes(3))
    await waitFor(() => expect((screen.getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled).toBe(true))
    expect(screen.getByText("Couldn't load streams.")).toBeTruthy()
    expect(screen.queryByText('Loading streams…')).toBeNull()
  })

  it('says the stream list is loading while the request is pending', async () => {
    api.getAnalyticsStreams.mockImplementation(() => new Promise(() => undefined))
    renderConsole('/analytics/xqc')

    expect(await screen.findByText('Loading streams…')).toBeTruthy()
    expect(screen.queryByText('No streams yet.')).toBeNull()
  })

  it('keeps the empty copy for a channel whose list loads empty while its live read is syncing', async () => {
    // A never-recorded channel (not_collected, empty list) gets one panel instead:
    // see AnalyticsConsole.notRecorded.test.tsx.
    api.getAnalyticsLive.mockResolvedValue({ channel: 'xqc', state: 'syncing', rollups: [], topEmotes: [], sources: [], updatedAt: 0 })
    renderConsole('/analytics/xqc')
    expect(await screen.findByText('No streams yet.')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.querySelector('[data-channel-not-recorded]')).toBeNull()
  })

  it('shows "-" stat cards instead of "Needs sync" while the first live read is pending', async () => {
    api.getAnalyticsLive.mockImplementation(() => new Promise(() => undefined))
    renderConsole('/analytics/xqc')

    await waitFor(() => expect(screen.getAllByTestId('stat-card')).toHaveLength(6))
    expect(screen.queryByText(/Needs sync/)).toBeNull()
    for (const card of screen.getAllByTestId('stat-card')) expect(card.textContent).toMatch(/: -$/)
  })

  it('mutes every placeholder dash the same way, Time tracked included', async () => {
    api.getAnalyticsLive.mockImplementation(() => new Promise(() => undefined))
    renderConsole('/analytics/xqc')

    await waitFor(() => expect(screen.getAllByTestId('stat-card')).toHaveLength(6))
    const tones = screen.getAllByTestId('stat-card').map(card => card.getAttribute('data-tone'))
    expect(new Set(tones)).toEqual(new Set(['text-zinc-400 font-semibold']))
    expect(screen.getAllByTestId('stat-card').at(-1)?.textContent).toBe('Time tracked: -')
  })

  it('reports a failed live read as unavailable instead of an empty chart', async () => {
    api.getAnalyticsLive.mockRejectedValue({ kind: 'server', message: 'internal_error', status: 500 })
    renderConsole('/analytics/xqc')

    const alert = await screen.findByText(/Couldn’t load the latest stream for/)
    expect(alert.textContent).toContain('xqc')
    expect(alert.getAttribute('role')).toBe('alert')
    expect(screen.queryByTestId('analytics-chart')).toBeNull()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('recovers a failed live read from Try again', async () => {
    api.getAnalyticsLive.mockRejectedValueOnce(serverError)
    // A recorded channel, so the recovered read shows its chart rather than the
    // never-recorded panel.
    api.getAnalyticsStreams.mockResolvedValue({
      channel: 'xqc',
      items: [{ streamId: '101', login: 'xqc', startedAt, endedAt: '2026-07-11T20:00:00.000Z', title: 'Stored broadcast' }],
      sources: [],
      updatedAt: 0,
    })
    renderConsole('/analytics/xqc')

    await screen.findByText(/Couldn’t load the latest stream for/)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText(/Couldn’t load the latest stream for/)).toBeNull())
    expect(screen.getByTestId('analytics-chart')).toBeTruthy()
    expect(api.getAnalyticsLive).toHaveBeenCalledTimes(2)
  })

  it('keeps a timed-out live read on screen while it is requested again', async () => {
    api.getAnalyticsLive
      .mockRejectedValueOnce(timeout)
      .mockImplementationOnce(() => new Promise(() => undefined))
    renderConsole('/analytics/xqc')

    await screen.findByText(/took too long to load\./)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(api.getAnalyticsLive).toHaveBeenCalledTimes(2))
    expect(screen.getByText(/took too long to load\./)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Trying again…' }).getAttribute('aria-busy')).toBe('true')
    expect(document.querySelector('[data-console-skeleton]')).toBeNull()
  })

  it('names a timed-out live read as slow', async () => {
    api.getAnalyticsLive.mockRejectedValue(timeout)
    renderConsole('/analytics/xqc')

    expect(await screen.findByText(/took too long to load\./)).toBeTruthy()
    expect(screen.queryByTestId('analytics-chart')).toBeNull()
  })
})

describe('AnalyticsConsole in one column while the first read is out', () => {
  // Under 1280 px the streams list sits under the chart's reserved height. Rendered during the read, a short
  // answer (no minute data) slid it hundreds of pixels up into view; it appears once the read answers.
  const media = (matches: boolean) => () => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  beforeEach(() => { vi.mocked(window.matchMedia).mockImplementation(media(true) as never) })
  afterEach(() => { vi.mocked(window.matchMedia).mockImplementation(media(false) as never) })

  it('shows the streams list once the live read answers, not under the loading chart', async () => {
    let answer: (value: unknown) => void = () => undefined
    api.getAnalyticsLive.mockImplementation(() => new Promise(resolve => { answer = resolve }))
    renderConsole('/analytics/xqc')

    await waitFor(() => expect(document.querySelector('[data-console-skeleton="chart"]')).not.toBeNull())
    expect(document.querySelector('[data-analytics-stream-column]')).toBeNull()

    await act(async () => {
      answer({ channel: 'xqc', state: 'syncing', rollups: [], topEmotes: [], sources: [], updatedAt: 0 })
    })
    expect(await screen.findByText('No streams yet.')).toBeTruthy()
    expect(document.querySelector('[data-console-skeleton="chart"]')).toBeNull()
    expect(document.querySelector('[data-analytics-stream-column]')).not.toBeNull()
  })

  it('shows the failed list with its retry when the live read fails', async () => {
    api.getAnalyticsLive.mockRejectedValue(serverError)
    api.getAnalyticsStreams.mockRejectedValue(serverError)
    renderConsole('/analytics/xqc')

    const column = await waitFor(() => {
      const el = document.querySelector('[data-analytics-stream-column]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(await within(column).findByText("Couldn't load streams.")).toBeTruthy()
  })

  it('keeps the streams list, and the row just tapped, while the next stream reads', async () => {
    const items = [
      { streamId: '320567744986', login: 'xqc', startedAt, endedAt: '2026-07-11T20:00:00.000Z' },
      { streamId: '320511112222', login: 'xqc', startedAt: '2026-07-10T18:00:00.000Z', endedAt: '2026-07-10T20:00:00.000Z' },
    ]
    api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items, sources: [], updatedAt: 0 })
    api.getAnalyticsStream.mockImplementation((id: string) => (id === items[0].streamId
      ? Promise.resolve({ channel: 'xqc', state: 'historical', stream: items[0], rollups: [], topEmotes: [], sources: [], updatedAt: 0 })
      : new Promise(() => undefined)))
    renderConsole(`/analytics/xqc/${items[0].streamId}`)

    const next = await waitFor(() => {
      const column = document.querySelector('[data-analytics-stream-column]')
      expect(column).not.toBeNull()
      const rows = [...column!.querySelectorAll('a')].filter(a => a.getAttribute('href')?.startsWith('/analytics/xqc/'))
      const row = rows.find(a => a.getAttribute('aria-current') !== 'page')
      expect(rows.some(a => a.getAttribute('aria-current') === 'page')).toBe(true)
      expect(row).toBeTruthy()
      return row as HTMLAnchorElement
    })
    fireEvent.click(next)

    await waitFor(() => expect(api.getAnalyticsStream).toHaveBeenCalledWith(items[1].streamId, expect.anything()))
    expect(document.querySelector('[data-console-skeleton="chart"]')).not.toBeNull()
    expect(document.querySelector('[data-analytics-stream-column]')).not.toBeNull()
    expect(next.isConnected).toBe(true)
  })

  it('holds the list again for another channel opened from outside it, after a click in it that opened nothing', async () => {
    api.getAnalyticsLive.mockImplementation((login: string) => (login === 'xqc'
      ? Promise.resolve({ channel: 'xqc', state: 'syncing', rollups: [], topEmotes: [], sources: [], updatedAt: 0 })
      : new Promise(() => undefined)))
    renderConsole('/analytics/xqc')
    const column = await waitFor(() => {
      const el = document.querySelector('[data-analytics-stream-column]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    fireEvent.click(await within(column).findByText('No streams yet.'))

    act(() => navigateTo('/analytics/mock-chan.two'))
    await waitFor(() => expect(api.getAnalyticsLive).toHaveBeenCalledWith('mock-chan.two'))
    expect(document.querySelector('[data-console-skeleton="chart"]')).not.toBeNull()
    expect(document.querySelector('[data-analytics-stream-column]')).toBeNull()
  })
})

describe('AnalyticsConsole data quality chip without data', () => {
  const items = [{ streamId: '320567744986', login: 'xqc', startedAt, endedAt: '2026-07-11T20:00:00.000Z' }]

  it('shows a neutral chip, not a verdict, while the session is loading', async () => {
    api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items, sources: [], updatedAt: 0 })
    api.getAnalyticsStream.mockImplementation(() => new Promise(() => undefined))
    renderConsole('/analytics/xqc/320567744986')

    await waitFor(() => expect(api.getAnalyticsStream).toHaveBeenCalled())
    expect(screen.getByTestId('data-quality').textContent).toBe('Data quality: —')
  })

  it('gives no verdict after the session request failed', async () => {
    api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items, sources: [], updatedAt: 0 })
    api.getAnalyticsStream.mockRejectedValue(serverError)
    renderConsole('/analytics/xqc/320567744986')

    await screen.findByText(/Couldn’t load stream/)
    expect(screen.queryByTestId('data-quality')).toBeNull()
  })

  // OP3-DES-011: the Moments tab says the read failed, not "moments appear once minutes land".
  it('tells the Moments panel the session read failed', async () => {
    api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items, sources: [], updatedAt: 0 })
    api.getAnalyticsStream.mockRejectedValue(serverError)
    renderConsole('/analytics/xqc/320567744986')

    await screen.findByText(/Couldn’t load stream/)
    await waitFor(() => expect(screen.getByTestId('moment-review-panel').getAttribute('data-load-failed')).toBe('true'))
  })

  it('does not tell the Moments panel a loaded session failed', async () => {
    api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items, sources: [], updatedAt: 0 })
    api.getAnalyticsStream.mockResolvedValue({
      channel: 'xqc', state: 'historical', stream: items[0], rollups: [], topEmotes: [], sources: [], updatedAt: 0,
    })
    renderConsole('/analytics/xqc/320567744986')

    await waitFor(() => expect(screen.getByTestId('moment-review-panel').getAttribute('data-load-failed')).toBe('false'))
  })

  it('tells the Moments panel when the session loaded but its minutes could not be read', async () => {
    api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items, sources: [], updatedAt: 0 })
    api.getAnalyticsStream.mockResolvedValue({
      channel: 'xqc', state: 'historical', stream: items[0], rollups: [], topEmotes: [], sources: [], updatedAt: 0, minutesReadFailed: true,
    })
    renderConsole('/analytics/xqc/320567744986')

    await waitFor(() => expect(screen.getByTestId('moment-review-panel').getAttribute('data-load-failed')).toBe('true'))
  })

  it('says nothing about what a stream has when its minutes could not be read', async () => {
    const stream = { ...items[0], peakViewers: 5000, avgViewers: 4000, viewerSamples: 90, chatMessages: 1200 }
    api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items: [stream], sources: [], updatedAt: 0 })
    const detail = { channel: 'xqc', state: 'historical', stream, rollups: [], topEmotes: [], sources: [], updatedAt: 0, minutesUnavailable: true }
    api.getAnalyticsStream.mockResolvedValue({ ...detail, minutesReadFailed: true })
    renderConsole('/analytics/xqc/320567744986')
    const cards = () => screen.getAllByTestId('stat-card').map(card => card.textContent)
    await waitFor(() => expect(cards()).toContain('Chat messages: -'))
    expect(cards().join()).not.toContain('Stats only')
    expect(screen.queryByText(/No minute chart for this stream/)).toBeNull()

    // A stream that never had minutes still says so.
    cleanup()
    api.getAnalyticsStream.mockResolvedValue(detail)
    renderConsole('/analytics/xqc/320567744986')
    await waitFor(() => expect(cards().join()).toContain('Stats only'))
    expect(screen.getAllByText(/No minute chart for this stream/).length).toBeGreaterThan(0)
  })

  it('gives the verdict once the session has loaded', async () => {
    api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items, sources: [], updatedAt: 0 })
    api.getAnalyticsStream.mockResolvedValue({
      channel: 'xqc', state: 'historical', stream: items[0], rollups: [], topEmotes: [], sources: [], updatedAt: 0,
    })
    renderConsole('/analytics/xqc/320567744986')

    await waitFor(() => expect(screen.getByTestId('data-quality').textContent).toBe('Data quality: verdict'))
  })
})

describe('AnalyticsConsole session route timeout', () => {
  it('tells the visitor a timed-out session read was slow, with refresh', async () => {
    api.getAnalyticsStreams.mockResolvedValue({
      channel: 'xqc',
      items: [{ streamId: '320567744986', login: 'xqc', startedAt, endedAt: '2026-07-11T20:00:00.000Z' }],
      sources: [],
      updatedAt: 0,
    })
    api.getAnalyticsStream.mockRejectedValue(timeout)
    renderConsole('/analytics/xqc/320567744986')

    await waitFor(() => {
      const alert = screen.getAllByRole('alert').find(node => node.textContent?.includes('320567744986'))
      expect(alert?.textContent).toBe('Stream 320567744986 took too long to load.')
    })
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})

describe('AnalyticsConsole with reviewed content above it', () => {
  const fallback = <p>The reviewed summary is available above.</p>

  it('replaces the missing-session heading, stat cards and warning with the fallback', async () => {
    api.getAnalyticsStream.mockRejectedValue({ kind: 'not_found', message: 'not found', status: 404 })
    renderConsole('/analytics/xqc/320567744986', { missingSessionFallback: fallback })

    await screen.findByText('The reviewed summary is available above.')
    expect(screen.queryByRole('heading', { name: /Stream .* not found/ })).toBeNull()
    expect(screen.queryByText(/Pick another from the streams list/)).toBeNull()
    expect(screen.queryAllByTestId('stat-card')).toHaveLength(0)
  })

  it('keeps the retry UI when a session read times out', async () => {
    api.getAnalyticsStream.mockRejectedValue(timeout)
    renderConsole('/analytics/xqc/320567744986', { missingSessionFallback: fallback })

    await screen.findByText(/took too long to load/)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByText('The reviewed summary is available above.')).toBeNull()
  })
})

describe('AnalyticsConsole date route with a failed list', () => {
  function dateAlert() {
    return screen.getAllByRole('alert').find(node => node.textContent?.includes('2026-07-11'))
  }

  it('reports the failed list instead of claiming the date has no stream', async () => {
    api.getAnalyticsStreams.mockRejectedValue(serverError)
    renderConsole('/analytics/xqc/2026-07-11')

    await waitFor(() => expect(dateAlert()?.textContent).toBe('Couldn’t load stream 2026-07-11.'))
    expect(screen.queryByText(/We looked through up to 100 recent streams/)).toBeNull()
    expect(api.getAnalyticsStream).not.toHaveBeenCalled()
  })
})

describe('AnalyticsConsole revisiting a failed session', () => {
  // The console stays mounted across session links: a session that is requested
  // again must never borrow another session's failure while its own read is pending.
  it.each([
    ['not found', { kind: 'not_found', message: 'not found', status: 404 }, /No stream found for/],
    ['timed out', timeout, /took too long to load/],
  ])("does not show another session's %s failure while session 200 is requested again", async (_label, otherError, otherCopy) => {
    let calls200 = 0
    api.getAnalyticsStream.mockImplementation((id: string) => {
      if (id !== '200') return Promise.reject(otherError)
      calls200 += 1
      return calls200 === 1 ? Promise.reject(serverError) : new Promise(() => undefined)
    })
    // A recorded channel: with nothing stored, a missing session shows the never-recorded panel instead.
    api.getAnalyticsStreams.mockResolvedValue({
      channel: 'xqc',
      items: [{ streamId: '101', login: 'xqc', startedAt, endedAt: '2026-07-11T20:00:00.000Z', title: 'Stored broadcast' }],
      sources: [],
      updatedAt: 0,
    })
    renderConsole('/analytics/xqc/200')

    await screen.findByText(/Couldn’t load stream/)
    act(() => navigateTo('/analytics/xqc/100'))
    await screen.findByText(otherCopy)
    act(() => navigateTo('/analytics/xqc/200'))
    await waitFor(() => expect(calls200).toBe(2))

    expect(screen.queryByText(otherCopy)).toBeNull()
    expect(document.querySelector('h1')?.textContent).not.toMatch(/not found|Couldn’t load/)
    expect(document.querySelector('[data-console-skeleton]')).not.toBeNull()
  })
})

it('v2 offers another broadcast without chart tools or a second Moments error on a missing stream', async () => {
  api.getAnalyticsStream.mockRejectedValue({ kind: 'not_found', message: 'not found', status: 404 })
  api.getAnalyticsStreams.mockResolvedValue({ channel: 'xqc', items: [
    { streamId: '333', login: 'xqc', title: 'Another broadcast', startedAt },
  ] })
  renderConsole('/analytics/xqc/222', { sessionLayout: 'v2', enableLayoutControls: true })
  await screen.findByText(/Pick another from the streams list/)
  expect(document.querySelector('[data-stream-row-id="333"]')).not.toBeNull()
  expect(document.querySelector('[data-session-details-tabs], [data-session-header-actions], [data-session-stat-row]')).toBeNull()
  expect(screen.getAllByRole('alert')).toHaveLength(1)
})

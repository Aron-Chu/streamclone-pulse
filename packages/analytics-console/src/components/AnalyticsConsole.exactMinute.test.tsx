/**
 * The exact-minute call (session motion board, 11 Dec, "Two calls for #346"): in the session layout v2 a moment
 * picked anywhere (a row, a pin, a #t= link) opens that exact minute on every width, so the console tells the chart
 * the selection is not one to lock a bar for. The shipped page keeps locking the bar that holds the moment.
 * Made-up data only.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { flushSync } from 'react-dom'
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom'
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
const seen = vi.hoisted(() => ({ props: [] as Array<{ selectionIsMoment?: boolean; selectedOffsetSeconds?: number | null; ranked: boolean }>, pick: undefined as undefined | ((offset: number) => void) }))

vi.mock('../api.ts', () => api)
vi.mock('../hooks/useAnalyticsLive.ts', () => ({
  useAnalyticsLive: () => ({ data: undefined, isLoading: false, refetch: vi.fn() }),
}))
vi.mock('./analytics/AnalyticsChart.tsx', () => ({
  default: (props: { selectionIsMoment?: boolean; selectedOffsetSeconds?: number | null; stripPins?: unknown; selectedDetail?: ReactNode | ((bar: null) => ReactNode); onSelectOffset?: (offset: number) => void }) => {
    seen.pick = props.onSelectOffset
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

/** `liveMinutes`: a stream still going, with that many minutes measured so far. `drop`: minutes with no row. */
function detail(liveMinutes?: number, drop: number[] = []) {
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
      ...(liveMinutes == null ? { endedAt: new Date(startMs + 20 * 60_000).toISOString() } : {}),
    },
    rollups: Array.from({ length: liveMinutes ?? 20 }, (_, index) => ({
      minuteTs: new Date(startMs + index * 60_000).toISOString(),
      viewerAvg: 500 + index,
      viewerSamples: 1,
      chatCount: 40 + index,
      totalEmoteCount: 10 + index,
    })).filter((_, index) => !drop.includes(index)),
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

let client: QueryClient
let go: NavigateFunction
function Address() {
  go = useNavigate()
  return null
}

/** `ownUpdate`: false lets a new address land in the same render as whatever else changed with it. */
function renderConsole(entry: string, props: AnalyticsConsoleProps = {}, ownUpdate?: false) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]} useTransitions={ownUpdate}>
        <Address />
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

describe('AnalyticsConsole shared time links', () => {
  // The made-up stream is 20 minutes long.
  it.each(['#t=-1', '#t=NaN', '#t=soon', '#t=', '#t=0x10', '#t=1e3', '#t=1200', '#t=999999999999999999999999', '?offset=99999999', '?offset=-60'])(
    '%s is not a time in this stream, so no minute is picked',
    async link => {
      renderConsole(`/analytics/fixturechan/${streamId}${link}`, { sessionLayout: 'v2' })
      await waitFor(() => expect(seen.props.at(-1)?.ranked).toBe(true))
      expect(seen.props.every(props => props.selectedOffsetSeconds == null)).toBe(true)
      expect(document.querySelector('[data-selected-moment-card]')).toBeNull()
    },
  )

  it.each([['#t=0', 0], ['?offset=0', 0], ['#t=1199', 1199]] as const)('%s still opens its minute', async (link, offset) => {
    renderConsole(`/analytics/fixturechan/${streamId}${link}`, { sessionLayout: 'v2' })
    await waitFor(() => expect(seen.props.at(-1)?.selectedOffsetSeconds).toBe(offset))
  })

  // A link to the newest minute of a live stream can be a read ahead of the page that opens it.
  describe('a live stream that has not reached the minute yet', () => {
    const link = `/analytics/fixturechan/${streamId}#t=1260`

    async function nextRead(minutes: number) {
      const reads = api.getAnalyticsStream.mock.calls.length
      api.getAnalyticsStream.mockResolvedValue(detail(minutes))
      await act(async () => { await client.invalidateQueries() })
      expect(api.getAnalyticsStream.mock.calls.length).toBeGreaterThan(reads)
    }

    it('picks nothing, then opens the minute once a read has it', async () => {
      api.getAnalyticsStream.mockResolvedValue(detail(20))
      renderConsole(link, { sessionLayout: 'v2' })
      await waitFor(() => expect(seen.props.at(-1)?.ranked).toBe(true))
      expect(seen.props.every(props => props.selectedOffsetSeconds == null)).toBe(true)
      await nextRead(25)
      await waitFor(() => expect(seen.props.at(-1)?.selectedOffsetSeconds).toBe(1260))
    })

    it('a stream whose stored end is only an estimate still waits for its next minute', async () => {
      const guessed = (minutes: number) => ({ ...detail(minutes), stream: { ...detail(minutes).stream, endedAt: new Date(startMs + minutes * 60_000).toISOString(), lifecycleState: 'unknown' } })
      api.getAnalyticsStream.mockResolvedValue(guessed(20))
      renderConsole(link, { sessionLayout: 'v2' })
      await waitFor(() => expect(seen.props.at(-1)?.ranked).toBe(true))
      api.getAnalyticsStream.mockResolvedValue(guessed(25))
      await act(async () => { await client.invalidateQueries() })
      await waitFor(() => expect(seen.props.at(-1)?.selectedOffsetSeconds).toBe(1260))
    })

    it('keeps a minute the visitor picked while the link was waiting', async () => {
      api.getAnalyticsStream.mockResolvedValue(detail(20))
      renderConsole(link, { sessionLayout: 'v2' })
      await waitFor(() => expect(seen.props.at(-1)?.ranked).toBe(true))
      act(() => seen.pick?.(300))
      await waitFor(() => expect(seen.props.at(-1)?.selectedOffsetSeconds).toBe(300))
      await nextRead(25)
      expect(seen.props.at(-1)?.selectedOffsetSeconds).toBe(300)
    })
  })
})

/** The time on the card, its line when the minute has no data, and its text. */
const card = () => {
  const el = document.querySelector('[data-selected-moment-card]')
  return { time: el?.querySelector('[data-selected-moment-time]')?.textContent, gap: el?.querySelector('[data-gap-line]')?.textContent, text: el?.textContent ?? '' }
}
const open = (link: string, ownUpdate?: false) => renderConsole(`/analytics/fixturechan/${streamId}${link}`, { sessionLayout: 'v2' }, ownUpdate)
const selectedSettles = (offset: number | null) => waitFor(() => {
  expect(seen.props.at(-1)?.ranked).toBe(true)
  expect(seen.props.at(-1)?.selectedOffsetSeconds ?? null).toBe(offset)
})

describe('a time with no data', () => {
  it('keeps its own time and shows no other minute\'s numbers', async () => {
    api.getAnalyticsStream.mockResolvedValue(detail(undefined, [15]))
    open('#t=900')
    await selectedSettles(900)
    expect(card()).toMatchObject({ time: '0:15:00', gap: 'There’s no chat data for this minute.' })
    // minutes 14 and 16 had 54 and 56 messages
    expect(card().text).not.toMatch(/\b5[46]\b/)
  })

  it.each([300, 420])('#t=%i says how far the gap runs', async offset => {
    api.getAnalyticsStream.mockResolvedValue(detail(undefined, [3, 4, 5, 6, 7, 8]))
    open(`#t=${offset}`)
    await selectedSettles(offset)
    expect(card()).toMatchObject({ time: `0:0${offset / 60}:00`, gap: 'Chat wasn’t tracked from 0:03:00 to 0:09:00.' })
    // the recap's moment at 4:10 is another minute's
    expect(card().text).not.toMatch(/moment #|viewers|\/min/i)
  })

  it('one press leads to the nearest minute with data, and focus stays on the card', async () => {
    api.getAnalyticsStream.mockResolvedValue(detail(undefined, [3, 4, 5, 6, 7, 8]))
    open('#t=300')
    await selectedSettles(300)
    fireEvent.click(screen.getByRole('button', { name: 'Go to the nearest tracked minute, 0:02:00' }))
    await selectedSettles(120)
    expect(card()).toMatchObject({ time: '0:02:00', gap: undefined })
    expect(document.activeElement).toBe(document.querySelector('[data-selected-moment-card] [role="region"]'))
  })

  it('fills in once a later read has the minute', async () => {
    api.getAnalyticsStream.mockResolvedValue(detail(20, [3]))
    open('#t=180')
    await selectedSettles(180)
    expect(card().gap).toBeTruthy()
    api.getAnalyticsStream.mockResolvedValue(detail(20))
    await act(async () => { await client.invalidateQueries() })
    await waitFor(() => expect(card()).toMatchObject({ time: '0:03:00', gap: undefined }))
    expect(card().text).toContain('43')
  })

  it('a pick made before that read arrives wins', async () => {
    api.getAnalyticsStream.mockResolvedValue(detail(20, [3]))
    open('#t=180')
    await selectedSettles(180)
    act(() => seen.pick?.(600))
    await selectedSettles(600)
    api.getAnalyticsStream.mockResolvedValue(detail(20))
    await act(async () => { await client.invalidateQueries() })
    expect(card()).toMatchObject({ time: '0:10:00' })
  })
})

describe('a second time shared for the stream already open', () => {
  const page = `/analytics/fixturechan/${streamId}`

  it('opens the new time, also when the read that fills the first arrives with it', async () => {
    api.getAnalyticsStream.mockResolvedValue(detail(20, [3]))
    open('#t=180')
    await selectedSettles(180)
    api.getAnalyticsStream.mockResolvedValue(detail(20))
    await act(async () => {
      go(`${page}#t=60`)
      await client.invalidateQueries()
    })
    await selectedSettles(60)
    expect(card()).toMatchObject({ time: '0:01:00', gap: undefined })
    expect(card().text).toContain('41')
  })

  it('opens the new time when the first one’s minute fills in the very same render', async () => {
    api.getAnalyticsStream.mockResolvedValue(detail(20, [3]))
    open('#t=180', false)
    await selectedSettles(180)
    // Readers hear of new data one task later; here at once, so the fill and the new address land together.
    notifyManager.setScheduler((tell) => tell())
    try {
      act(() => flushSync(() => {
        const filled = client.setQueriesData({ predicate: ({ state }) => Boolean((state.data as { stream?: unknown } | undefined)?.stream) }, detail(20))
        expect(filled.length).toBeGreaterThan(0)
        go(`${page}#t=60`)
      }))
    } finally {
      notifyManager.setScheduler((tell) => setTimeout(tell, 0))
    }
    await selectedSettles(60)
    expect(card()).toMatchObject({ time: '0:01:00', gap: undefined })
    expect(card().text).toContain('41')
  })

  it('Back to the stream’s own address lets go of the minute the link picked', async () => {
    open('')
    await selectedSettles(null)
    act(() => go(`${page}#t=60`))
    await selectedSettles(60)
    act(() => go(-1))
    await selectedSettles(null)
    expect(document.querySelector('[data-selected-moment-card]')).toBeNull()
  })

  it('but keeps a minute the visitor picked themself', async () => {
    open('')
    await selectedSettles(null)
    act(() => go(`${page}#t=60`))
    await selectedSettles(60)
    act(() => seen.pick?.(300))
    await selectedSettles(300)
    act(() => go(-1))
    await waitFor(() => expect(seen.props.at(-1)?.ranked).toBe(true))
    expect(seen.props.at(-1)?.selectedOffsetSeconds).toBe(300)
  })
})

describe('the address of a picked minute', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it('is the stream’s own link, in place, and goes when the pick does', async () => {
    const path = `/analytics/fixturechan/${streamId}`
    window.history.replaceState(null, '', path)
    renderConsole(path, { sessionLayout: 'v2' })
    await waitFor(() => expect(seen.props.at(-1)?.ranked).toBe(true))
    const entries = window.history.length
    act(() => seen.pick?.(300))
    expect(window.location.pathname + window.location.hash).toBe(`${path}#t=300`)
    act(() => seen.pick?.(300))
    expect(window.location.pathname + window.location.hash).toBe(path)
    expect(window.history.length).toBe(entries)
  })
})

describe('a stream with a stored end', () => {
  const END = 125
  const short = () => ({ ...detail(3), stream: { ...detail(3).stream, isLive: false, endedAt: new Date(startMs + END * 1000).toISOString() } })

  it.each([[120, 120], [124, 124], [125, null], [160, null], [220, null]])('of 2:05 opens #t=%i as %s', async (link, opened) => {
    api.getAnalyticsStream.mockResolvedValue(short())
    open(`#t=${link}`)
    await selectedSettles(opened)
  })

  it('that arrives after the minutes takes back a time past it', async () => {
    api.getAnalyticsStream.mockResolvedValue({ ...short(), stream: { ...short().stream, endedAt: '', lifecycleState: 'confirmed_ended' } })
    open('#t=160')
    await selectedSettles(160)
    api.getAnalyticsStreams.mockResolvedValue({ items: [{ streamId, login: 'fixturechan', startedAt, endedAt: short().stream.endedAt, viewerSamples: 1, chatMessages: 900 }] })
    await act(async () => { await client.invalidateQueries() })
    await selectedSettles(null)
  })
})

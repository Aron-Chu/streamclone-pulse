import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnalyticsConsole, type AnalyticsConsoleProps } from './AnalyticsConsole.tsx'

// d3-v2 session-original page shell (U15): the header, meta line, stat labels,
// stream column and session tabs. ConsoleBits, PastBroadcastBanner and
// StreamSidebar are real; the chart and the tab contents are stubs.

const api = vi.hoisted(() => ({
  getAnalyticsLive: vi.fn(),
  getAnalyticsStream: vi.fn(),
  getAnalyticsStreams: vi.fn(),
  getChannelStreamHistory: vi.fn(),
  getPulseStreamRecap: vi.fn(),
  getStreamGameSegments: vi.fn(),
  getStreamMinutesTail: vi.fn(),
  getStreamStatus: vi.fn(),
  getSyncStatus: vi.fn(),
  getStreamSummary: vi.fn(),
  getReplayHeatmap: vi.fn(),
  startHistoricalSync: vi.fn(),
  watchAnalyticsChannel: vi.fn(),
}))

vi.mock('../api.ts', () => api)
const twitch = vi.hoisted(() => ({ lookupTwitchChannel: vi.fn() }))
vi.mock('../twitchChannelLookup.ts', () => twitch)
vi.mock('../hooks/useAnalyticsLive.ts', () => ({
  useAnalyticsLive: () => ({ data: undefined, isLoading: false, refetch: vi.fn() }),
}))
vi.mock('./analytics/AnalyticsChart.tsx', () => ({
  default: () => <div className="sc-chart-root" data-testid="analytics-chart">Chart</div>,
}))
vi.mock('./analytics/TopEmoteTable.tsx', () => ({ TopEmoteTable: () => <div>Emote list</div> }))
vi.mock('./analytics/MomentReviewPanel.tsx', () => ({ MomentReviewPanel: () => <div>Moment details</div> }))
vi.mock('./analytics/SessionRecapMomentsStrip.tsx', () => ({ SessionRecapMomentsStrip: () => null }))
vi.mock('./analytics/SyncStatusPanel.tsx', () => ({ SyncStatusPanel: () => <div>Status details</div> }))
vi.mock('./analytics/StreamQualityBanner.tsx', () => ({ StreamQualityBanner: () => null }))
vi.mock('./signals/SessionSignalTape.tsx', () => ({ SessionSignalTape: () => null }))

const streamId = 'shell-stream'
const startedAt = '2026-07-16T18:00:00.000Z'

function detail() {
  return {
    channel: 'xqc',
    state: 'historical',
    stream: {
      streamId,
      login: 'xqc',
      displayName: 'xQc',
      title: 'Shell fixture',
      category: 'Grand Theft Auto V',
      startedAt,
      endedAt: '2026-07-16T19:00:00.000Z',
      vodId: '2899924626',
      lifecycleState: 'confirmed_ended',
      lifecycleDetectedAt: '2026-07-16T19:05:00.000Z',
    },
    coverageStartOffsetSeconds: 54,
    availability: { missingRanges: [{ fromOffsetSeconds: 0, toOffsetSeconds: 54 }] },
    rollups: [
      { minuteTs: '2026-07-16T18:01:00.000Z', viewerAvg: 100, viewerSamples: 1, chatCount: 10, totalEmoteCount: 2 },
      { minuteTs: '2026-07-16T18:02:00.000Z', viewerAvg: 120, viewerSamples: 1, chatCount: 12, totalEmoteCount: 3 },
    ],
    topEmotes: [],
    sources: [],
    updatedAt: Date.now(),
  }
}

function renderConsole(props: AnalyticsConsoleProps = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/analytics/xqc/${streamId}`]}>
        <Routes>
          <Route path="/analytics/:login/:streamId" element={<AnalyticsConsole {...props} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getAnalyticsStreams.mockResolvedValue({
    items: [
      { streamId, login: 'xqc', title: 'Shell fixture', startedAt, endedAt: '2026-07-16T19:00:00.000Z', viewerSamples: 1, chatMessages: 10, peakViewers: 120 },
      { streamId: 'older', login: 'xqc', title: 'Older broadcast', startedAt: '2026-07-15T18:00:00.000Z', endedAt: '2026-07-15T19:00:00.000Z', peakViewers: 90 },
    ],
  })
  api.getChannelStreamHistory.mockResolvedValue({ items: [] })
  api.getAnalyticsStream.mockResolvedValue(detail())
  api.getStreamStatus.mockResolvedValue(null)
  api.getStreamMinutesTail.mockResolvedValue(null)
  api.getPulseStreamRecap.mockResolvedValue(null)
  api.getStreamGameSegments.mockResolvedValue([])
  api.getSyncStatus.mockResolvedValue(null)
  api.getStreamSummary.mockResolvedValue(null)
  api.getReplayHeatmap.mockResolvedValue(null)
  api.watchAnalyticsChannel.mockResolvedValue(undefined)
  twitch.lookupTwitchChannel.mockResolvedValue({ state: 'unknown' })
})

afterEach(() => cleanup())

function header() {
  return document.querySelector<HTMLElement>('[data-session-header]')!
}

function sessionUpdatedText() {
  return document.querySelector<HTMLElement>('[data-session-updated]')?.textContent ?? ''
}

function streamedText() {
  return document.querySelector<HTMLElement>('[data-session-streamed]')?.textContent ?? ''
}

function statLabels() {
  return [...document.querySelectorAll('[data-session-stat-row] .sc-stat-card__label')].map(el => el.textContent)
}

describe('AnalyticsConsole session page shell (d3-v2 session-original)', () => {
  it('leads with the channel name (C1); Ended, then the facts, on one meta line; the title is one grey line', async () => {
    renderConsole({ enableLayoutControls: true })
    await screen.findByTestId('analytics-chart')
    await waitFor(() => expect(within(header()).getByRole('link', { name: 'Watch VOD' })).toBeTruthy())

    expect(header().querySelector('[data-session-header-badges]')).toBeNull()
    expect(within(header()).queryByRole('link', { name: 'Analytics hub' })).toBeNull()
    expect(within(header()).queryByText(/^live$|^historical$/i)).toBeNull()

    // The channel's name is the headline, its picture (decorative) beside it, with no live ring on an ended stream.
    const h1 = within(header()).getByRole('heading', { level: 1 })
    expect(h1.textContent).toBe('xQc')
    expect(h1.hasAttribute('data-channel-name')).toBe(true)
    expect(h1.className.split(' ')).not.toContain('truncate')
    const avatar = header().querySelector<HTMLElement>('[data-channel-avatar]')!
    expect(avatar.getAttribute('aria-hidden')).toBe('true')
    expect(avatar.hasAttribute('data-live')).toBe(false)

    // The stream's own title: one line under the header, whole in the page and on hover.
    const title = header().querySelector<HTMLElement>('[data-session-title]')!
    expect(title.textContent).toBe('Shell fixture')
    expect(title.title).toBe('Shell fixture')

    const items = [...header().querySelectorAll<HTMLElement>('.ssp-meta > .mi')]
    const text = items.map(item => item.textContent ?? '')
    expect(text[0]).toBe('Ended')
    expect(items[0]!.getAttribute('data-session-state')).toBe('ended')
    expect(text[1]).toBe('Grand Theft Auto V')
    // An ended stream says when it streamed and for how long, not the read time (which reads as live).
    expect(text[2]).toMatch(/^Streamed Jul 1[56] · 3m\. /)
    expect(text[3]).toBe('')
    expect(text[4]).toBe('First 54s not tracked')
    expect(text[5]).toBe('Watch VOD')
    expect(text[6]).toMatch(/^Data: /)
    expect(items[4]!.hasAttribute('data-coverage-start')).toBe(true)
    // The lifecycle facts ride on the Started item (prod's row hooks kept).
    expect(items[2]!.hasAttribute('data-session-lifecycle-row')).toBe(true)
    expect(items[2]!.hasAttribute('data-has-action')).toBe(true)

    const refresh = within(items[3]!).getByRole('button', { name: 'Refresh data' })
    expect(refresh.title).toBe('Reload the chart and numbers')
    expect(screen.queryByText('Refresh data')).toBeNull()

    const vod = within(items[5]!).getByRole('link', { name: 'Watch VOD' })
    expect(vod.getAttribute('href')).toBe('https://www.twitch.tv/videos/2899924626')
    expect(vod.getAttribute('target')).toBe('_blank')
    expect(vod.getAttribute('rel')).toContain('noopener')

    // The coverage banner, the lifecycle row and the VOD note are gone from the centre column.
    expect(document.querySelector('[data-session-status-row]')).toBeNull()
    expect(screen.queryByText(/open the full VOD/)).toBeNull()
  })

  it('shows Twitch\'s picture beside the name, and the name\'s first letter until then (C1)', async () => {
    let answer: (value: unknown) => void = () => {}
    twitch.lookupTwitchChannel.mockReturnValue(new Promise(resolve => { answer = resolve }))
    renderConsole()
    await screen.findByText('Shell fixture', { selector: '[data-session-title]' })
    const avatar = header().querySelector<HTMLElement>('[data-channel-avatar]')!
    expect(avatar.querySelector('img')).toBeNull()
    expect(avatar.textContent).toBe('X')
    answer({ state: 'found', displayName: 'xQcOW', avatar: 'https://static-cdn.jtvnw.net/jtv_user_pictures/x.png' })
    await waitFor(() => expect(avatar.querySelector('img')?.getAttribute('src')).toBe('https://static-cdn.jtvnw.net/jtv_user_pictures/x.png'))
    expect(avatar.querySelector('img')!.getAttribute('alt')).toBe('')
    expect(twitch.lookupTwitchChannel).toHaveBeenCalledWith('xqc')
    // StreamPulse's own name for the stream wins over Twitch's.
    expect(within(header()).getByRole('heading', { level: 1 }).textContent).toBe('xQc')
  })

  it.each([['the default layout', undefined, true], ['v2', 'v2', false]] as const)('leads a live stream\'s meta line with Live, rings the picture red and links to the stream beside the name; in %s', async (_name, sessionLayout, vodLink) => {
    const base = detail()
    const recent = new Date(Date.now() - 30 * 60_000).toISOString()
    api.getAnalyticsStream.mockResolvedValue({
      ...base,
      state: 'live',
      momentRollups: undefined,
      rollups: [{ minuteTs: new Date(Date.now() - 60_000).toISOString(), viewerAvg: 100, viewerSamples: 1, chatCount: 10, totalEmoteCount: 2 }],
      stream: { ...base.stream, startedAt: recent, endedAt: undefined, lifecycleState: 'confirmed_live', lifecycleDetectedAt: undefined },
    })
    api.getAnalyticsStreams.mockResolvedValue({
      items: [{ streamId, login: 'xqc', title: 'Shell fixture', startedAt: recent, viewerSamples: 1, chatMessages: 10, peakViewers: 120 }],
    })
    renderConsole({ sessionLayout })
    await waitFor(() => expect(header().querySelector('[data-session-state]')?.getAttribute('data-session-state')).toBe('live'))
    expect(header().querySelector('.ssp-meta > .mi')!.textContent).toBe('Live')
    expect(header().querySelector('[data-channel-avatar]')!.hasAttribute('data-live')).toBe(true)
    const watch = await waitFor(() => within(header()).getByRole('link', { name: /^Watch live: xqc on Twitch/ }))
    expect(watch.getAttribute('href')).toBe('https://www.twitch.tv/xqc')
    expect(document.querySelectorAll('[data-live-now]')).toHaveLength(1)
    // While it is live, v2 leaves the unfinished recording to Watch live.
    await screen.findByTestId('analytics-chart')
    await waitFor(() => expect(Boolean(within(header()).queryByRole('link', { name: 'Watch VOD' }))).toBe(vodLink))
  })

  it('keeps Hide streams and Focus chart at the top right, from 1280 px only', async () => {
    renderConsole({ enableLayoutControls: true })
    await screen.findByTestId('analytics-chart')
    const actions = header().querySelector<HTMLElement>('[data-session-header-actions]')!
    expect(actions.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'xl:flex']))
    expect(within(actions).getAllByRole('button').map(button => button.textContent)).toEqual(['Hide streams', 'Focus chart'])
  })

  it('prints the stat labels in plain case, the first one "Viewers at end" on an ended stream', async () => {
    renderConsole()
    await screen.findByTestId('analytics-chart')
    await waitFor(() => expect(statLabels()[0]).toBe('Viewers at end'))
    expect(statLabels()).toEqual(['Viewers at end', 'Average viewers', 'Peak viewers', 'Chat messages', 'Emote uses', 'Time tracked'])
  })

  it('says when an ended stream streamed and for how long, and keeps Refresh data, which then says it refreshed', async () => {
    renderConsole()
    await screen.findByTestId('analytics-chart')
    await waitFor(() => expect(streamedText()).toMatch(/^Streamed Jul 1[56] · 3m$/))
    const updated = document.querySelector<HTMLElement>('[data-session-updated]')!
    expect(updated.textContent).toBe('')
    expect(updated.textContent).not.toMatch(/Updated|Ended/)
    const refresh = within(updated).getByRole('button', { name: 'Refresh data' })
    expect(refresh.hasAttribute('disabled')).toBe(false)
    const reads = api.getAnalyticsStream.mock.calls.length
    fireEvent.click(refresh)
    await waitFor(() => expect(sessionUpdatedText()).toMatch(/^Refreshed /))
    expect(api.getAnalyticsStream.mock.calls.length).toBeGreaterThan(reads)
  })

  it('dates an unknown lifecycle by its last measured minute, and says nothing of an end or of now', async () => {
    const base = detail()
    api.getAnalyticsStream.mockResolvedValue({
      ...base,
      stream: { ...base.stream, lifecycleState: 'unknown', lifecycleDetectedAt: undefined },
    })
    renderConsole()
    await screen.findByTestId('analytics-chart')
    await waitFor(() => expect(within(header()).getByRole('link', { name: 'Watch VOD' })).toBeTruthy())
    expect(sessionUpdatedText()).toMatch(/^Last data /)
    expect(sessionUpdatedText()).not.toMatch(/Ended|Updated/)
    expect(statLabels()[0]).toBe('Latest viewers')
    // Neither Live nor Ended: the badge says only what the data says.
    expect(header().querySelector('[data-session-state]')).toBeNull()
  })

  it('names the end of an older row that states no lifecycle, from its stored end', async () => {
    const base = detail()
    api.getAnalyticsStream.mockResolvedValue({
      ...base,
      stream: { ...base.stream, lifecycleState: undefined, lifecycleDetectedAt: undefined },
    })
    renderConsole()
    await screen.findByTestId('analytics-chart')
    await waitFor(() => expect(streamedText()).toMatch(/^Streamed Jul 1[56] · 3m$/))
  })

  it('reads a hosted ended stream (no endedAt, lifecycle unknown) from availability alone', async () => {
    const base = detail()
    api.getAnalyticsStream.mockResolvedValue({
      ...base,
      stream: { ...base.stream, endedAt: undefined, lifecycleState: 'unknown', lifecycleDetectedAt: undefined },
      availability: { ...base.availability, liveDvrState: 'ended' },
    })
    renderConsole()
    await screen.findByTestId('analytics-chart')
    await waitFor(() => expect(streamedText()).toMatch(/^Streamed Jul 1[56] · 3m$/))
    expect(statLabels()[0]).toBe('Viewers at end')
  })

  it('"Data" opens the Status tab, whose panel is always in the page, and moves focus to it', async () => {
    renderConsole()
    // The tab resets to Moments when the stream resolves, so wait for it first.
    await screen.findByText('Shell fixture', { selector: '[data-session-title]' })
    const data = screen.getByRole('button', { name: /^Data: / })
    expect(data.getAttribute('aria-controls')).toBe('session-panel-status')
    const statusPanel = document.getElementById('session-panel-status')!
    expect(statusPanel.hidden).toBe(true)
    fireEvent.click(data)
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Status' }).getAttribute('aria-selected')).toBe('true'))
    await waitFor(() => expect(document.activeElement?.id).toBe('session-tab-status'))
    expect(statusPanel.hidden).toBe(false)
    expect(within(statusPanel).getByText('Status details')).toBeTruthy()
    expect(document.getElementById('session-panel-moments')!.hidden).toBe(true)
    // Each tab still names its own panel.
    for (const tab of screen.getAllByRole('tab')) {
      expect(document.getElementById(tab.getAttribute('aria-controls')!)).not.toBeNull()
    }
  })

  it('puts the Moments explainer behind an (i) beside the tabs, only while Moments is open', async () => {
    renderConsole()
    await screen.findByText('Shell fixture', { selector: '[data-session-title]' })
    const info = screen.getByRole('button', { name: 'About Pulse Moments' })
    expect(info.closest('[role="tablist"]')).toBeNull()
    const cell = info.closest('.ssp-tl-i')!
    expect(cell.hasAttribute('data-off')).toBe(false)

    fireEvent.click(info)
    expect(info.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Biggest chat reactions first.')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByText('Biggest chat reactions first.')).toBeNull()
    expect(document.activeElement).toBe(info)

    fireEvent.click(screen.getByRole('tab', { name: 'Emotes' }))
    expect(cell.hasAttribute('data-off')).toBe(true)
  })

  it('shows the stream list without the caption, the Synced only filter or the live row', async () => {
    renderConsole({ enableLayoutControls: true })
    await screen.findByText('Older broadcast')
    expect(screen.queryByText('Up to 100 recent stored streams')).toBeNull()
    expect(screen.queryByText(/Synced only/)).toBeNull()
    expect(document.querySelector('[data-live-current-row]')).toBeNull()
    expect(screen.getByRole('link', { current: 'page' }).textContent).toContain('Shell fixture')
  })
})

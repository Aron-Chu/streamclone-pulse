/**
 * /analytics with no hub answer on screen (10-28): Top moments today (the
 * still list) and Picking up now stay in every state (the Moments list is off
 * here, so their rows are the hub's); Top today's peek is off the page since
 * 2B (11-22). Totals only or nothing: grey rows while a hub read runs,
 * "Unavailable right now." once it gave up, with the banner's Try again (the
 * rail has none of its own, Q5b); the cards wait with it and keep
 * "Unavailable right now." through a later poll's read (U1, U2).
 * A saved copy waits with no rows, then says it has none as of when it was
 * saved (Q1b); Busiest now waits on it, Channels says when its count was live (S1,
 * U7); the note says its day (N1). The hub hook is mocked and fetch never
 * answers: no live API.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizePublicHub, type HubLiveChannel, type HubLivePulseMoment, type HubMoment, type PublicHub } from '../src/lib/publicHub'
import type { HubChannelScreenerV1 } from '../src/lib/channelScreenerContract'
import AnalyticsHubV5Page from '../src/routes/analytics/AnalyticsHubV5Page'
import { TOP_HUB_EMPTY, TOP_NONE, topSavedLine } from '../src/ui/components/hub/v5/HubV5TopMoments'
import { hubClock, hubSavedClock } from '../src/ui/components/hub/v5/hubV5Model'

const MIN = 60_000
const NOW = new Date(2026, 9, 28, 10, 55).getTime()
const iso = (t: number) => new Date(t).toISOString()

const hubState = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: () => hubState.value }))

function setHub(over: Record<string, unknown>) {
  hubState.value = {
    data: null,
    loading: false,
    refreshing: false,
    activityRefreshing: false,
    error: null,
    loadSource: null,
    hubEndpointOk: true,
    liveEmpty: false,
    lastUpdated: null,
    lastSuccessfulPollAt: null,
    pollSequence: 1,
    pollAttempt: 0,
    cachedAt: null,
    retryBlocked: false,
    hubReadPending: false,
    hubReadRunning: false,
    hubReadLate: false,
    refresh: () => {},
    ...over,
  }
}

function screener(at: number): HubChannelScreenerV1 {
  const metric = {
    state: 'ready', currentPerMin: 120, baselinePerMin: 60, absoluteDeltaPerMin: 60, changePct: 100, multiplier: 2,
    currentMeasuredMinutes: 5, currentExpectedMinutes: 5, baselineMeasuredMinutes: 40, baselineExpectedMinutes: 40, baselineCoveragePct: 100,
  }
  return {
    version: 1,
    measuredAt: at,
    baselineKind: 'current_stream_measured_average',
    state: 'ready',
    currentWindow: { start: at - 5 * MIN, end: at, expectedMinutes: 5, measuredMinutes: 5, coveragePct: 100 },
    baselineWindow: null,
    baselineMeasuredMinutes: 40,
    chat: metric,
    emotes: null,
  } as unknown as HubChannelScreenerV1
}

const channel = (login: string, over: Partial<HubLiveChannel> = {}): HubLiveChannel => ({
  login,
  displayName: login.toUpperCase(),
  category: 'Just Chatting',
  streamId: `s-${login}`,
  viewers: 1000,
  chatPerMin: 0,
  seventvPerMin: 0,
  coverageState: 'synced',
  trendPct: 0,
  ...over,
}) as HubLiveChannel

const hubWith = (asOf: number, liveChannels: HubLiveChannel[] = [], moments: HubMoment[] = [], livePulseMoments: HubLivePulseMoment[] = []): PublicHub =>
  ({ ...normalizePublicHub(null), generatedAt: iso(asOf), poolSize: 500, liveChannels, moments, livePulseMoments }) as PublicHub

/** A hub answer with one row: ALPHA's chat at 3× its own average, an hour in. */
const answered = (asOf = NOW - 20_000) => hubWith(
  asOf,
  [channel('alpha', { startedAt: iso(asOf - 62 * MIN), viewers: 7000, screenerV1: screener(asOf) })],
  [{ kind: 'chat_spike', login: 'alpha', displayName: 'ALPHA', label: 'Chat spike', at: asOf - 2 * MIN } as HubMoment],
  [{
    login: 'alpha', displayName: 'ALPHA', streamId: 's-alpha', offsetSeconds: 3600, at: asOf - 2 * MIN, score: 80, label: 'Chat spike',
    chatPerMin: 300, emotesPerMin: 40, category: 'Just Chatting',
    comparison: { chat: { state: 'ready', currentPerMin: 300, baselinePerMin: 100, multiplier: 3, baselineMeasuredMinutes: 40 } },
  } as HubLivePulseMoment],
)
/** The stats-only fallback: a fresh time, totals, and no rows at all. */
const totalsOnly = () => hubWith(NOW - 20_000)
/** A saved copy with channels on it but no feed rows. */
const savedCopy = (at: number) => hubWith(at, [channel('bravo'), channel('charlie'), channel('delta')])

const page = () => <MemoryRouter><AnalyticsHubV5Page /></MemoryRouter>
const rail = () => within(document.getElementById('latest')!)
const railEl = () => document.getElementById('latest')!
/** Top today's peek: off the page since 2B (11-22), so never there. */
const peekEl = () => document.querySelector<HTMLElement>('.hv5-f3-peek')
/** Top moments today, the still list (11-25): on the page from the start, holding its rows' height while it waits. */
const topsEl = () => document.getElementById('top-moments')
const tops = () => within(topsEl()!)

/** Nothing to show yet: grey rows, grey dot, no time, no (i), never "none yet". Picking up now waits with it. */
function expectLoading() {
  expect(peekEl()).toBeNull()
  expect(topsEl()!.hasAttribute('data-wait')).toBe(true)
  expect(railEl().querySelector('.hv5-tm-wait')!.getAttribute('aria-busy')).toBe('true')
  expect(rail().getByRole('status').textContent).toBe('Loading channels picking up')
  expect(railEl().querySelector('.hv5-fd-list')).toBeNull()
  for (const el of [railEl()]) {
    expect(el.className).toContain('hv5-f2-stale')
    expect(el.querySelector('.hv5-f2-fresh')!.textContent).toBe('')
    expect(within(el).queryByText(TOP_NONE)).toBeNull()
    expect(within(el).queryByText(/^No standout moments|^Nothing/)).toBeNull()
  }
  expect(screen.queryByRole('button', { name: 'About Top moments today' })).toBeNull()
}

const bannerTryAgain = () => within(document.querySelector<HTMLElement>('.hx-health-banner')!).getByRole('button', { name: 'Try again' }) as HTMLButtonElement

/** The hub read gave up with nothing to show: "Unavailable right now.", and the banner's Try again reads the hub again (Q5b: one button). */
function expectUnavailable() {
  expect(peekEl()).toBeNull()
  expect(topsEl()!.querySelector('.hv5-fd-quiet')!.textContent).toBe(TOP_NONE)
  expect(railEl().querySelector('.hv5-tm-q')!.textContent).toBe(TOP_NONE)
  expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1)
  expect(bannerTryAgain()).toBeTruthy()
  expect(rail().queryByRole('status')).toBeNull()
  for (const el of [railEl(), topsEl()!]) {
    expect(el.className).toContain('hv5-f2-stale')
    expect(el.querySelector('.hv5-f2-fresh')!.textContent).toBe('')
  }
  expect(screen.queryByRole('button', { name: 'About Top moments today' })).toBeNull()
}

/** The cards once the hub read gave up: Busiest now, the chart and Channels. */
function expectCardsUnavailable(container: HTMLElement) {
  expect(within(container.querySelector<HTMLElement>('#busiest')!).getByText('Unavailable right now.')).toBeTruthy()
  expect(container.querySelector('#busiest .hv5-bzc-pg-wait')).toBeNull()
  expect(container.querySelector('#busiest header [data-wait]')).toBeNull()
  expect(within(container.querySelector<HTMLElement>('#channels')!).getByText('Unavailable right now.')).toBeTruthy()
  expect(screen.getByText('Measured activity unavailable')).toBeTruthy()
  expect(container.querySelector('[data-hub-bar-card-host]')).toBeNull()
}

/** The cards while the hub read runs: loading, never "Unavailable right now.". */
function expectCardsWaiting(container: HTMLElement) {
  expect(container.querySelector('#busiest .hv5-bzs-wait')).toBeTruthy()
  // The pager's room is kept, hidden and with nothing to press, so the header doesn't grow when the tiles land.
  const pagerRoom = container.querySelector('#busiest header .hv5-bzc-pg-wait')!
  expect(pagerRoom.getAttribute('aria-hidden')).toBe('true')
  expect(pagerRoom.querySelectorAll('.hv5-ib')).toHaveLength(2)
  expect(pagerRoom.querySelector('button')).toBeNull()
  // So are the (i) and the Live cue's (F2, 11-19), so the line beside them doesn't move either.
  expect([...container.querySelectorAll('#busiest header [data-wait][aria-hidden="true"]')].map((el) => el.className)).toEqual(['hub-tip', 'hv5-bzv-cue'])
  expect(container.querySelector('#channels')!.getAttribute('aria-busy')).toBe('true')
  expect(screen.queryByText('Measured activity unavailable')).toBeNull()
  expect(within(container.querySelector<HTMLElement>('.hub-v5')!).queryAllByText('Unavailable right now.')).toHaveLength(0)
  // Kept in place for the answer.
  expect(container.querySelector('[data-hub-bar-card-host]')).toBeTruthy()
}

const banner = () => document.querySelector('.hx-health-banner')?.textContent ?? null

function expectRows() {
  expect(peekEl()).toBeNull()
  expect(tops().getByRole('link', { name: /^1\. ALPHA, / })).toBeTruthy()
  expect(topsEl()!.className).not.toContain('hv5-f2-stale')
  expect(topsEl()!.querySelector('.hv5-f2-fresh')!.textContent).toMatch(/^as of /)
  expect(tops().getByRole('button', { name: 'About Top moments today' })).toBeTruthy()
  expect(tops().getByRole('link', { name: 'All moments →' })).toBeTruthy()
  expect(topsEl()!.querySelector('.hv5-fd-quiet')).toBeNull()
  expect(rail().queryByRole('status')).toBeNull()
  expect(railEl().className).not.toContain('hv5-f2-stale')
  expect(railEl().querySelector('.hv5-f2-fresh')!.textContent).toMatch(/^as of /)
  expect(screen.queryByText(TOP_NONE)).toBeNull()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.stubEnv('VITE_PUBLIC_MOMENTS_FEED', '')
  // nothing here may reach a real API
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('Top moments today with totals only or nothing (10-28)', () => {
  it('says it is loading while the hub read runs, then shows the hub answer with no extra click', () => {
    setHub({ data: totalsOnly(), loadSource: 'stats-fallback', hubReadPending: true, hubReadRunning: true, hubReadLate: true })
    const { container, rerender } = render(page())
    expectLoading()
    expectCardsWaiting(container)
    // U4: nothing has failed yet, so no error and no Try again.
    expect(banner()).toBe('Live data is slow — still loading…')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()

    setHub({ data: answered(), loadSource: 'full', hubReadPending: false, lastUpdated: NOW })
    rerender(page())
    expectRows()
  })

  it('says unavailable once the hub read gave up; a later poll’s read shows loading everywhere, slow only past its deadline', () => {
    setHub({ data: totalsOnly(), loadSource: 'stats-fallback', hubReadPending: false })
    const { container, rerender } = render(page())
    expectUnavailable()
    expectCardsUnavailable(container)
    expect(banner()).toContain('Hub temporarily unavailable')
    expect(bannerTryAgain().disabled).toBe(false)

    // A poll's read: the feed and the cards wait on it; the banner keeps its text, Try again waits too.
    setHub({ data: totalsOnly(), loadSource: 'stats-fallback', refreshing: true, hubReadPending: true, hubReadRunning: true })
    rerender(page())
    expectLoading()
    expectCardsWaiting(container)
    expect(banner()).toContain('Hub temporarily unavailable')
    expect(bannerTryAgain().disabled).toBe(true)

    // Past its deadline it is called slow.
    setHub({ data: totalsOnly(), loadSource: 'stats-fallback', hubReadPending: true, hubReadRunning: true, hubReadLate: true })
    rerender(page())
    expect(banner()).toBe('Live data is slow — still loading…')

    // The read ended with no answer: back to unavailable.
    setHub({ data: totalsOnly(), loadSource: 'stats-fallback', hubReadPending: false })
    rerender(page())
    expectUnavailable()
    expectCardsUnavailable(container)

    setHub({ data: answered(), loadSource: 'full', hubReadPending: false })
    rerender(page())
    expectRows()
  })

  it('says unavailable with no Try again anywhere while the server asks to wait', () => {
    setHub({ data: totalsOnly(), loadSource: 'stats-fallback', hubReadPending: false, retryBlocked: true })
    render(page())
    expect(railEl().querySelector('.hv5-tm-q')!.textContent).toBe(TOP_NONE)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  // U2: a read under way that the hook does not yet count as pending never reads as given up.
  it('never says unavailable while a first read loads', () => {
    setHub({ loading: true, hubReadPending: false })
    const { container } = render(page())
    expectLoading()
    expectCardsWaiting(container)
  })

  // U2: another window's read is waited on, not given up for it.
  it('starts over on another window: its read is waited on, not given up', () => {
    let go!: (to: string) => void
    function Nav() {
      go = useNavigate()
      return null
    }
    setHub({ data: totalsOnly(), loadSource: 'stats-fallback', hubReadPending: false })
    const { container } = render(<MemoryRouter initialEntries={['/analytics?window=24h']}><AnalyticsHubV5Page /><Nav /></MemoryRouter>)
    expectCardsUnavailable(container)

    setHub({ data: totalsOnly(), loadSource: 'stats-fallback', refreshing: true, hubReadPending: true })
    act(() => go('/analytics?window=7d'))
    expectLoading()
    expectCardsWaiting(container)
  })

  it('waits on the first read and says unavailable when both reads failed', () => {
    setHub({ loading: true, hubReadPending: true })
    const { rerender } = render(page())
    expectLoading()

    setHub({ error: 'Hub unavailable', hubEndpointOk: false, hubReadPending: false })
    rerender(page())
    expectUnavailable()
    expect(screen.queryByText('No live data yet.')).toBeNull()
    // Nothing ever loaded: no "last loaded snapshot" to point at.
    expect(banner()).toContain('Live data is unavailable right now.')
    expect(banner()).not.toContain('last loaded snapshot')
    expect(document.querySelector('main[data-hub-state]')!.getAttribute('data-hub-state')).toBe('error')
  })

  it('reports a cold read under way as loading, not an error, even with its deadline error set', () => {
    setHub({ error: 'The hub took too long to respond.', hubEndpointOk: false, hubReadPending: true, hubReadRunning: true, hubReadLate: true })
    render(page())
    expect(document.querySelector('main[data-hub-state]')!.getAttribute('data-hub-state')).toBe('loading')
    expectLoading()
  })

  it('says none yet for a hub answer with no standout moments, and keeps the link', () => {
    setHub({ data: hubWith(NOW - 20_000), loadSource: 'full' })
    render(page())
    expect(topsEl()!.querySelector('.hv5-fd-quiet')!.textContent).toBe(TOP_HUB_EMPTY)
    expect(tops().getByRole('link', { name: 'All moments →' }).getAttribute('href')).toBe('/analytics/moments')
    expect(topsEl()!.className).not.toContain('hv5-f2-stale')
    expect(tops().getByRole('button', { name: 'About Top moments today' })).toBeTruthy()
    // Picking up now is the hub answer's too: none of its channels is hot
    expect(railEl().querySelector('.hv5-tm-q')!.textContent).toBe('Nothing is picking up right now.')
  })
})

describe('a saved copy on screen (S1, Q1, N1, 10-28)', () => {
  const cachedAt = new Date(2026, 9, 28, 10, 50).getTime()

  it('waits on the hub read: Picking up now loading, Busiest now waiting, Channels timed', () => {
    setHub({ data: savedCopy(cachedAt), loadSource: 'cache', cachedAt, lastUpdated: cachedAt, hubReadPending: true })
    const { container } = render(page())
    expectLoading()
    const busiest = container.querySelector('#busiest')!
    expect(busiest.querySelector('.hv5-bzs-wait')).toBeTruthy()
    expect(busiest.querySelector('.hv5-bzc-it')).toBeNull()
    expect(container.querySelector('[data-hv5-channel-count]')!.textContent).toBe(`Showing 3 live at ${hubClock(cachedAt)}`)
    expect(screen.getByText(`Cached snapshot · Saved at ${hubClock(cachedAt)} · refreshing...`)).toBeTruthy()
  })

  it('says the saved copy has none as of its time once the read gave up (Q1b), and Busiest now says it is unavailable', () => {
    setHub({ data: savedCopy(cachedAt), loadSource: 'cache', cachedAt, lastUpdated: cachedAt, hubReadPending: false })
    const { container } = render(page())
    const none = topSavedLine(0, hubSavedClock(cachedAt, NOW))
    expect(none).toMatch(/^No standout moments as of 10:50\sAM\.$/)
    expect(topsEl()!.querySelector('.hv5-fd-quiet')!.textContent).toBe(none)
    expect(within(topsEl()!).queryByText(TOP_HUB_EMPTY)).toBeNull()
    expect(railEl().querySelector('.hv5-tm-q')!.textContent).toMatch(/^Nothing was picking up as of 10:50\sAM\.$/)
    fireEvent.click(tops().getByRole('button', { name: 'About Top moments today' }))
    const tip = document.querySelector('[data-hub-toggletip-pop]')!.textContent!
    expect(tip).toMatch(/on streams that were live at 10:50\sAM\. /)
    expect(tip).not.toContain('live now')
    // its rows stay as saved: the tip doesn't say ended streams drop out
    expect(tip).not.toContain('drop out')
    for (const el of [railEl(), topsEl()!]) {
      // a saved copy is never live: grey dot, and the time it was saved
      expect(el.className).toContain('hv5-f2-stale')
      expect(el.querySelector('.hv5-f2-fresh')!.textContent).toBe(`Saved ${hubSavedClock(cachedAt, NOW)}`)
    }
    expect(within(container.querySelector<HTMLElement>('#busiest')!).getByText('Unavailable right now.')).toBeTruthy()
    expect(peekEl()).toBeNull()
    expect(screen.getByText(`Cached snapshot · Saved at ${hubClock(cachedAt)}`)).toBeTruthy()
  })

  it('shows a saved copy’s own rows while the read runs', () => {
    const at = NOW - 10 * MIN
    setHub({ data: answered(at), loadSource: 'cache', cachedAt: at, lastUpdated: at, hubReadPending: true })
    render(page())
    expect(tops().getByRole('link', { name: /^1\. ALPHA, / })).toBeTruthy()
    // Q1b: it says when it was saved, not "as of" now
    expect(topsEl()!.querySelector('.hv5-f2-fresh')!.textContent).toBe(`Saved ${hubSavedClock(at, NOW)}`)
    expect(railEl().querySelector('.hv5-f2-fresh')!.textContent).toBe(`Saved ${hubSavedClock(at, NOW)}`)
    expect(rail().queryByRole('status')).toBeNull()
    // the copy's streams may have ended since: the day's list never says live
    expect(within(topsEl()!).queryByText(/live/i)).toBeNull()
  })

  it('says the day on a copy saved before today', () => {
    const late = new Date(2026, 9, 27, 23, 30).getTime()
    setHub({ data: savedCopy(late), loadSource: 'cache', cachedAt: late, lastUpdated: late, hubReadPending: true })
    const { container } = render(page())
    expect(screen.getByText(`Cached snapshot · Saved yesterday, ${hubClock(late)} · refreshing...`)).toBeTruthy()
    expect(screen.getByText(/^Cached snapshot · Saved yesterday, 11:30\sPM · refreshing\.\.\.$/)).toBeTruthy()
    // U7: no "at" before a day.
    expect(container.querySelector('[data-hv5-channel-count]')!.textContent).toMatch(/^Showing 3 live yesterday, 11:30\sPM$/)
  })

  it('says the day in Top moments today’s line, age and (i) on a copy saved before today (Q1b)', () => {
    const late = new Date(2026, 9, 27, 23, 30).getTime()
    setHub({ data: savedCopy(late), loadSource: 'cache', cachedAt: late, lastUpdated: late, hubReadPending: false })
    const { unmount } = render(page())
    expect(topsEl()!.querySelector('.hv5-fd-quiet')!.textContent).toMatch(/^No standout moments as of yesterday, 11:30\sPM\.$/)
    fireEvent.click(tops().getByRole('button', { name: 'About Top moments today' }))
    expect(document.querySelector('[data-hub-toggletip-pop]')!.textContent).toMatch(/ on streams that were live yesterday, 11:30\sPM\. /)
    unmount()
    setHub({ data: answered(late), loadSource: 'cache', cachedAt: late, lastUpdated: late, hubReadPending: false })
    render(page())
    expect(tops().getByRole('link', { name: /^1\. ALPHA, / })).toBeTruthy()
    expect(topsEl()!.querySelector('.hv5-f2-fresh')!.textContent).toMatch(/^Saved yesterday, 11:30\sPM$/)
  })

  it('updates the data age without changing the saved-copy live region', () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(NOW)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    setHub({ data: savedCopy(cachedAt), loadSource: 'cache', cachedAt, lastUpdated: cachedAt,
      dataAsOf: NOW - 20 * MIN, hubReadPending: true })
    const { container } = render(page())
    const notice = container.querySelector<HTMLElement>('.figma-hub-fallback-banner--info')!
    expect(notice.getAttribute('role')).toBe('status')
    const originalNotice = notice.textContent
    expect(screen.getByTestId('hub-data-age').textContent).toBe('Updated 20m ago')
    act(() => vi.advanceTimersByTime(MIN))
    expect(notice.textContent).toBe(originalNotice)
    expect(screen.getByTestId('hub-data-age').textContent).toBe('Updated 21m ago')
    hidden.mockRestore()
  })
})

describe('a chat counts outage on a fresh answer (H1, 11-19)', () => {
  // every channel's 5-minute counts came back unavailable (the 10-30 outage answer)
  const outage = () => normalizePublicHub(JSON.parse(readFileSync(resolve(__dirname, 'fixtures/hub_screener_down_20261030.json'), 'utf8')))
  // Busiest now's line: "… come back with them." or, on the recent average, "Picking up now comes back with them."
  const saying = (root: ParentNode) => [...root.querySelectorAll('p, li')].filter((el) => /back with them\./.test(el.textContent!))

  it('says so once, in Busiest now; Where chat is and Picking up now keep their places (11-29)', () => {
    setHub({ data: outage(), loadSource: 'full', hubReadPending: false, lastUpdated: NOW })
    const { container, rerender } = render(page())
    const hub = container.querySelector<HTMLElement>('.hub-v5')!
    expect(hub.hasAttribute('data-counts-down')).toBe(true)
    // Picking up now keeps its place: its Climbing list is for this state (11-21)
    expect(document.getElementById('latest')).toBeTruthy()
    // Where chat is stays beside the emote map (Aron, 11-29: "why did where chat is disappear")
    expect(document.getElementById('games')).toBeTruthy()
    const said = saying(hub)
    expect(said).toHaveLength(1)
    expect(said[0]!.closest('#busiest')).toBeTruthy()
    // the sections it does not rank stay
    expect(container.querySelector('.hv5-emr')).toBeTruthy()

    // the counts are back: nothing says they are down
    setHub({ data: answered(), loadSource: 'full', hubReadPending: false, lastUpdated: NOW })
    rerender(page())
    expect(hub.hasAttribute('data-counts-down')).toBe(false)
    expect(document.getElementById('latest')).toBeTruthy()
    expect(document.getElementById('games')).toBeTruthy()
    expect(saying(hub)).toHaveLength(0)
  })

  it('never folds them on a saved copy, which shows no live counts at all', () => {
    const cachedAt = NOW - 10 * MIN
    setHub({ data: outage(), loadSource: 'cache', cachedAt, lastUpdated: cachedAt, hubReadPending: true })
    const { container } = render(page())
    expect(container.querySelector('.hub-v5')!.hasAttribute('data-counts-down')).toBe(false)
    expect(document.getElementById('latest')).toBeTruthy()
  })

  // S-1 (11-19): the Top emotes row is the answer's recent emote pool, not the chart's range. On a 7-day chart it says
  // "Recent window", never "Last 7 days", in its label, its chips' words and its empty line.
  it('never names the chart’s 7-day range on the Top emotes row', () => {
    const base = answered()
    const week = {
      ...base,
      activity: { ...base.activity, windowMinutes: 10_080, requestedWindowMinutes: 10_080 },
      topEmotes: [{ id: '7tv:hi', name: 'hi', provider: '7tv', imageUrl: 'https://cdn.7tv.app/emote/01HANIM/4x.webp', count: 900, sharePct: 9, animated: true }],
    } as PublicHub
    setHub({ data: week, loadSource: 'full', hubReadPending: false, lastUpdated: NOW })
    const { rerender } = render(<MemoryRouter initialEntries={['/analytics?window=7d']}><AnalyticsHubV5Page /></MemoryRouter>)
    const emotesRow = () => document.querySelector<HTMLElement>('.hv5-emr')!
    expect(emotesRow().querySelector('.hv5-f2-fresh')!.textContent).toBe('Recent window')
    expect(within(emotesRow()).getByRole('button', { name: '1. hi, 900 uses in the recent window. Finds it on the emote map.' })).toBeTruthy()
    expect(emotesRow().textContent).not.toMatch(/7 days|7d|week/i)

    setHub({ data: { ...week, topEmotes: [] } as PublicHub, loadSource: 'full', hubReadPending: false, lastUpdated: NOW })
    rerender(<MemoryRouter initialEntries={['/analytics?window=7d']}><AnalyticsHubV5Page /></MemoryRouter>)
    expect(emotesRow().querySelector('.hv5-emr-q')!.textContent).toBe('No emotes counted in the recent window yet.')
  })
})

describe('gaps in the activity', () => {
  const T0 = NOW - 60 * MIN
  const withActivity = (skip: (i: number) => boolean): PublicHub => {
    const hub = answered()
    return { ...hub, activity: { ...hub.activity, windowMinutes: 1440, requestedWindowMinutes: 1440, servedWindowMinutes: 1440, availableWindowMinutes: 1440, state: 'ready', bucketMinutes: 6,
      points: Array.from({ length: 240 }, (_, i) => ({ t: Math.floor(T0 / (6 * MIN)) * 6 * MIN - (239 - i) * 6 * MIN, chat: 900, seventv: 90, viewers: 5000, bucketComplete: true }))
        .filter((_, i) => !skip(i)) } } as PublicHub
  }
  const note = () => document.querySelector('[data-testid="hub-gap-note"]')

  it('are said once, under the chart, and never above the search', () => {
    setHub({ data: withActivity(i => i > 99 && i < 106), loadSource: 'full' })
    const { container } = render(page())
    expect(note()!.textContent).toBe('This chart has 1 gap where no counts were saved. Chat may still have been active then.')
    expect(note()!.closest('#activity')).toBeTruthy()
    expect(container.textContent!.match(/may still have been active/g)).toHaveLength(1)
    expect(container.querySelector('.hx-health-banner')?.textContent ?? '').not.toMatch(/gap/)
  })

  it('say nothing when no minutes are missing', () => {
    setHub({ data: withActivity(() => false), loadSource: 'full' })
    render(page())
    expect(note()).toBeNull()
  })
})

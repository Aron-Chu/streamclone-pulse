import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearBucketMomentsCache, writeBucketMomentsCache } from '../src/lib/bucketMomentsCache'
import { resetHubIntervalMomentsForTests } from '../src/lib/hubIntervalMoments'
import type { HubApiWindow } from '../src/lib/hubWindows'
import { normalizePublicHub, type HubActivityPoint, type HubLivePulseMoment, type PublicHubMomentsResponse } from '../src/lib/publicHub'
import AnalyticsHubV5Page from '../src/routes/analytics/AnalyticsHubV5Page'
import { HubV5EmoteMap } from '../src/ui/components/hub/v5/HubV5EmoteMap'
import { hubClock, hubClockRange } from '../src/ui/components/hub/v5/hubV5Model'

const requestHubBucketMoments = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/prefetchHubBucketMoments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/prefetchHubBucketMoments')>()),
  requestHubBucketMoments,
}))

// the page test's hub answer; the map tests above render the map alone
const hubState = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: () => hubState.value }))

const MIN = 60_000
const BM = 6
const T0 = Date.UTC(2026, 9, 29, 12, 0)
/** A 24 h answer: 239 closed six-minute intervals, then the open edge. */
const T1 = T0 + 239 * BM * MIN
const SPIKE = T0 + 100 * BM * MIN
/** In the last hour, not the last 30 minutes. */
const RECENT = T0 + 233 * BM * MIN

/** KEKW leads every interval; Pog made a top 10 twice: 60 uses at SPIKE, 24 at RECENT. */
function points(): HubActivityPoint[] {
  return Array.from({ length: 240 }, (_, i) => ({
    t: T0 + i * BM * MIN,
    bucketComplete: i < 239,
    emotes: 1000,
    topEmotes: [
      { name: 'KEKW', provider: 'seventv', count: 100 },
      ...(i === 100 ? [{ name: 'Pog', provider: 'twitch', count: 60 }] : []),
      ...(i === 233 ? [{ name: 'Pog', provider: 'twitch', count: 24 }] : []),
    ],
  })) as unknown as HubActivityPoint[]
}

const row = (login: string, at: number, top: Array<[string, string, number]>, extra: Partial<HubLivePulseMoment> = {}): HubLivePulseMoment => ({
  offsetSeconds: 600,
  score: 1,
  label: 'Chat spike',
  login,
  displayName: login.toUpperCase(),
  streamId: `s-${login}`,
  at,
  topEmotes: top.map(([name, provider, count]) => ({ name, provider, count, sharePct: 0 })),
  ...extra,
})

function answer(bucketT: number, moments: HubLivePulseMoment[]): PublicHubMomentsResponse {
  return {
    bucketT, bucketStart: '', bucketEnd: '', hubGeneratedAt: '', source: 'corpus_historical',
    status: moments.length ? 'ready' : 'empty', activityWindowMinutes: 1440, moments,
  }
}

function renderMap(
  props: { intervalWindow?: HubApiWindow; historyBehind?: string | null; lockSlot?: HTMLElement | null } = { intervalWindow: '24h' },
  pts = points(),
  bm = BM,
  nowMs = T1 + MIN,
) {
  return render(<MemoryRouter><HubV5EmoteMap points={pts} bucketMinutes={bm} moments={[]} avatars={new Map()} nowMs={nowMs} {...props} /></MemoryRouter>)
}

const pickPog = () => fireEvent.click(screen.getByRole('button', { name: /^#2 Pog/ }))

/** jsdom has no PointerEvent: a press and its release that carry their button, as a browser's do. */
const press = (el: Element, type: string, button = 0) => fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, button }))
const tap = (el: Element, button = 0) => { press(el, 'pointerdown', button); press(el, 'pointerup', button) }
/** A touch that turns into a page scroll: the browser cancels it. */
const scrollFrom = (el: Element) => { press(el, 'pointerdown'); press(el, 'pointercancel') }

/** The chart's bars: two shapes (one subpath a bar) and the busiest as its own rect (4A, 11-22). */
function drawn(svg: Element) {
  const subpaths = (sel: string) => (svg.querySelector(sel)?.getAttribute('d')?.match(/M/g) ?? []).length
  const hi = svg.querySelectorAll('rect.hv5-es-hi').length
  return { all: subpaths('path.hv5-es-b') + subpaths('path.hv5-es-gap') + hi, gaps: subpaths('path.hv5-es-gap'), hi }
}
const chips = () => [...screen.getByRole('group', { name: 'Emote map window' }).querySelectorAll('button')]

beforeEach(() => {
  clearBucketMomentsCache()
  resetHubIntervalMomentsForTests()
  requestHubBucketMoments.mockReset()
})

afterEach(() => {
  cleanup()
  resetHubIntervalMomentsForTests()
})

describe('a clicked emote (C1, 10-30)', () => {
  it('draws its uses a minute per interval on a scale, the busiest named in the line above it (4A, 11-22; L1, 1 Dec)', () => {
    requestHubBucketMoments.mockReturnValue(new Promise(() => {}))
    const { container } = renderMap()
    pickPog()
    const bars = container.querySelector('svg.hv5-es-bars')!
    expect(drawn(bars)).toEqual({ all: 239, gaps: 237, hi: 1 })
    // top, middle and bottom lines; the busiest bar (10 a minute) reaches the top line
    expect(bars.querySelectorAll('.hv5-es-grid line')).toHaveLength(3)
    expect(bars.querySelector('rect.hv5-es-hi')!.getAttribute('height')).toBe('100')
    const busiest = hubClockRange(SPIKE, SPIKE + BM * MIN)
    // L1: one plain line above the bars, no "top line" and no label over the bar
    expect(container.querySelector('.hv5-es-cap')!.textContent).toBe(`Pog a minute · last 24 h · busiest at 10/min, ${busiest}`)
    expect(container.querySelector('.hv5-es-top, .hv5-es-pk')).toBeNull()
    const chart = screen.getByRole('group', { name: `Pog: uses a minute, 6-minute bars, last 24 h, busiest ${busiest} at 10 a minute. Arrow keys step through the bars.` })
    expect(chart.getAttribute('tabindex')).toBe('0')
    expect(container.querySelector('.hv5-es-ax')!.textContent).toMatch(/now$/)
    expect(container.querySelector('.hv5-es-ax')!.querySelectorAll('span').length).toBeGreaterThan(2)
    expect(container.querySelector('.hv5-es-read')!.textContent).toMatch(/^6-minute bars, /)
    expect(container.querySelector('.hv5-es-key')!.textContent).toBe('not in that interval’s top 10, so not counted')
    // the head, in a sentence (L1): its uses in the window and its share of the map; the clear is one icon named Clear
    expect(container.querySelector('.hv5-el-ti')!.textContent).toBe('PogTwitch emote')
    expect(container.querySelector('.hv5-el-facts')!.textContent).toMatch(/^Used 84 times in the last 24 h\. That’s 0\.3\d% of all emote uses on the map\.$/)
    expect(screen.getByRole('button', { name: 'Clear' }).textContent).toBe('Clear')
    // the read is on its way: grey rows, a spoken line
    expect(container.querySelector('[aria-busy="true"]')!.textContent).toContain('Loading the streams for that interval.')
  })

  it('reads one bar out from the keys, and says it (4A, 11-22)', () => {
    requestHubBucketMoments.mockReturnValue(new Promise(() => {}))
    const { container } = renderMap()
    pickPog()
    const chart = container.querySelector<HTMLElement>('.hv5-es-c')!
    const read = () => container.querySelector('.hv5-es-read')!.textContent
    const live = () => container.querySelector('.hv5-es [aria-live="polite"]')!.textContent
    fireEvent.keyDown(chart, { key: 'Home' })
    expect(read()).toMatch(/ · (not in that interval’s top 10|no list for that interval)$/)
    expect(live()).toBe(read())
    // step to the spike's bar: 60 uses over 6 minutes
    const at = Math.floor(Number(container.querySelector('rect.hv5-es-hi')!.getAttribute('x')))
    for (let i = 0; i < at; i += 1) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(read()).toBe(`${hubClockRange(SPIKE, SPIKE + BM * MIN)} · 10/min`)
    expect(live()).toBe(read())
    expect(container.querySelectorAll('rect.hv5-es-on')).toHaveLength(1)
    fireEvent.blur(chart)
    expect(read()).toMatch(/^6-minute bars, /)
  })

  it('lists who drove it from one read of that interval, by provider and name, each row opening its minute in Moments', async () => {
    requestHubBucketMoments.mockResolvedValue(answer(SPIKE, [
      row('pokimane', SPIKE + 3 * MIN, [['KEKW', 'seventv', 90], ['LUL', 'twitch', 50], ['Pog', 'twitch', 12]]),
      row('xqc', SPIKE + 2 * MIN, [['Pog', 'twitch', 41]], { category: 'Just Chatting' }),
      row('shroud', SPIKE + MIN, [['Pog', 'seventv', 99]]),
    ]))
    const { container } = renderMap()
    pickPog()
    await waitFor(() => expect(container.querySelectorAll('.hv5-es-rows a')).toHaveLength(2))
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(1)
    expect(requestHubBucketMoments).toHaveBeenCalledWith(expect.objectContaining({ bucketT: SPIKE, activityWindow: '24h' }))
    expect(container.querySelector('.hv5-el-lh')!.textContent).toBe('Chats using it most at its peak')
    expect(container.textContent).toContain(`${hubClockRange(SPIKE, SPIKE + BM * MIN)} · chats with Pog in their top 3`)
    expect(screen.getByText('2 streams in that interval had Pog in their top 3.').getAttribute('role')).toBe('status')
    const links = [...container.querySelectorAll('.hv5-es-rows a')]
    // one unit with the chart (4A): uses in its busiest minute, and that minute under it, once (L1)
    expect(links.map((a) => a.querySelector('.hv5-es-uses')!.textContent)).toEqual([`41/min▶ ${hubClock(SPIKE + 2 * MIN)}`, `12/min▶ ${hubClock(SPIKE + 3 * MIN)}`])
    expect(links.map((a) => a.querySelectorAll('.hv5-es-at').length)).toEqual([1, 1])
    // 53 a minute from the rows is over half the busiest 10: no line about chats not listed
    expect(container.querySelector('.hv5-es-rest')).toBeNull()
    expect(links[0]!.getAttribute('href')).toContain('login=xqc')
    expect(links[0]!.querySelector('.hv5-es-at')!.textContent).toBe(`▶ ${hubClock(SPIKE + 2 * MIN)}`)
    // The accessible name, from the hidden text: the visible parts are aria-hidden (WCAG 2.5.3).
    expect(screen.getByRole('link', { name: `XQC, Just Chatting, 41 Pog uses in its busiest minute at ${hubClock(SPIKE + 2 * MIN)}. Opens that minute in Moments.` })).toBe(links[0])
    expect(links[1]!.textContent).toContain('No category')
    // up to 3 rows fill the width in one column, not half of it (11-18)
    expect(container.querySelector('.hv5-es-rows')!.classList.contains('hv5-el-one')).toBe(true)
    // the clear names its action; its × is the hub's icon, hidden from screen readers
    const clear = screen.getByRole('button', { name: 'Clear' })
    expect(clear.querySelector('svg.hv5-ico')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('lets go of the lock on a click off the map or on Esc, as the chart’s bucket lock does (1 Dec)', () => {
    requestHubBucketMoments.mockReturnValue(new Promise(() => {}))
    const off = document.body.appendChild(document.createElement('p'))
    const locked = () => screen.queryByRole('button', { name: 'Clear' }) != null
    try {
      const { container } = renderMap()
      pickPog()
      expect(locked()).toBe(true)
      // a click inside the map, a right click, or the page's scrollbar keeps it
      tap(container.querySelector('#emotes')!)
      tap(off, 2)
      tap(document.documentElement)
      // a finger that scrolls the page from off the map is not a click off
      scrollFrom(off)
      expect(locked()).toBe(true)
      tap(off)
      expect(locked()).toBe(false)
      pickPog()
      expect(locked()).toBe(true)
      // Esc while typing in a field leaves it; Esc anywhere else lets go
      const field = document.body.appendChild(document.createElement('input'))
      fireEvent.keyDown(field, { key: 'Escape' })
      field.remove()
      expect(locked()).toBe(true)
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(locked()).toBe(false)
    } finally {
      off.remove()
    }
  })

  it('keeps the lock on a click inside its panel where the page puts it beside the map (1 Dec)', () => {
    requestHubBucketMoments.mockReturnValue(new Promise(() => {}))
    const slot = document.body.appendChild(document.createElement('div'))
    const off = document.body.appendChild(document.createElement('p'))
    const locked = () => screen.queryByRole('button', { name: 'Clear' }) != null
    try {
      renderMap({ intervalWindow: '24h', lockSlot: slot })
      pickPog()
      expect(locked()).toBe(true)
      expect(slot.childElementCount).toBeGreaterThan(0)
      tap(slot.firstElementChild!)
      expect(locked()).toBe(true)
      tap(off)
      expect(locked()).toBe(false)
    } finally {
      off.remove()
      slot.remove()
    }
  })

  it('says most of the busiest rate came from chats not listed when the rows add up to under half of it (L1, 1 Dec)', async () => {
    requestHubBucketMoments.mockResolvedValue(answer(SPIKE, [row('xqc', SPIKE + 2 * MIN, [['Pog', 'twitch', 3]])]))
    const { container } = renderMap()
    pickPog()
    await waitFor(() => expect(container.querySelectorAll('.hv5-es-rows a')).toHaveLength(1))
    expect(container.querySelector('.hv5-es-rest')!.textContent).toBe('Most of the 10 a minute came from chats not listed here.')
  })

  it('says when the read fails, lists nothing, or finds no match; the bars stay', async () => {
    requestHubBucketMoments.mockRejectedValueOnce(new Error('down'))
    const failed = renderMap()
    pickPog()
    await waitFor(() => expect(failed.container.textContent).toContain('Couldn’t load the streams for that interval.'))
    expect(failed.container.querySelector('svg.hv5-es-bars')).not.toBeNull()
    failed.unmount()

    requestHubBucketMoments.mockResolvedValueOnce(answer(SPIKE, []))
    const empty = renderMap()
    pickPog()
    await waitFor(() => expect(empty.container.textContent).toContain('No streams were listed for that interval.'))
    empty.unmount()

    requestHubBucketMoments.mockResolvedValueOnce(answer(SPIKE, [row('shroud', SPIKE, [['Pog', 'seventv', 99]])]))
    const none = renderMap()
    pickPog()
    await waitFor(() => expect(none.container.textContent).toContain(`None of the busiest chats in ${hubClockRange(SPIKE, SPIKE + BM * MIN)} had Pog in their top 3.`))
    none.unmount()

    // while history is behind, an empty interval is one that isn't in yet
    requestHubBucketMoments.mockResolvedValueOnce(answer(SPIKE, []))
    const behind = renderMap({ intervalWindow: '24h', historyBehind: '24-hour history is behind right now' })
    pickPog()
    await waitFor(() => expect(behind.container.textContent).toContain('The streams for that interval aren’t in yet.'))
  })

  it('shows a cached read on the first frame without asking again', () => {
    writeBucketMomentsCache(SPIKE, '24h', [], answer(SPIKE, [row('xqc', SPIKE + 2 * MIN, [['Pog', 'twitch', 41]])]))
    const { container } = renderMap()
    pickPog()
    expect(container.querySelectorAll('.hv5-es-rows a')).toHaveLength(1)
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
    expect(requestHubBucketMoments).not.toHaveBeenCalled()
  })

  it('draws no bar where the hub sent no list: an outage, not a quiet emote', () => {
    requestHubBucketMoments.mockReturnValue(new Promise(() => {}))
    const pts = points()
    pts[50] = { ...pts[50]!, topEmotes: [] }
    const { container } = renderMap({ intervalWindow: '24h' }, pts)
    pickPog()
    const bars = container.querySelector('svg.hv5-es-bars')!
    expect(drawn(bars)).toEqual({ all: 238, gaps: 236, hi: 1 })
  })

  it('asks for 7 days or less on longer pages, and reads nothing without a window', () => {
    const long = renderMap({ intervalWindow: '1m' })
    pickPog()
    expect(long.container.textContent).toContain('Set the time window to 7 days or less to see streams.')
    long.unmount()
    const bare = renderMap({})
    pickPog()
    expect(bare.container.querySelector('svg.hv5-es-bars')).not.toBeNull()
    expect(bare.container.textContent).not.toContain('Who drove it')
    expect(requestHubBucketMoments).not.toHaveBeenCalled()
  })
})

describe('the window chips (W1, 10-30)', () => {
  it('re-cut the answer: the bars, the busiest interval and its read follow the chip', async () => {
    requestHubBucketMoments.mockImplementation(({ bucketT }: { bucketT: number }) => Promise.resolve(answer(bucketT, [row('xqc', bucketT + MIN, [['Pog', 'twitch', 9]])])))
    const { container } = renderMap()
    expect(chips().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['30m', 'false'], ['1h', 'false'], ['6h', 'false'], ['24h', 'true']])
    pickPog()
    fireEvent.click(screen.getByRole('button', { name: '1h' }))
    expect(screen.getByRole('button', { name: '1h' }).getAttribute('aria-pressed')).toBe('true')
    const bars = container.querySelector('svg.hv5-es-bars')!
    expect(drawn(bars).all).toBe(10)
    expect(container.querySelector('.hv5-es-c')!.getAttribute('aria-label')).toBe(`Pog: uses a minute, 6-minute bars, last hour, busiest ${hubClockRange(RECENT, RECENT + BM * MIN)} at 4 a minute. Arrow keys step through the bars.`)
    await waitFor(() => expect(requestHubBucketMoments).toHaveBeenCalledWith(expect.objectContaining({ bucketT: RECENT, activityWindow: '24h' })))
    // Pog made no top 10 in the last 30 minutes: back to the list, without it
    fireEvent.click(screen.getByRole('button', { name: '30m' }))
    expect(container.querySelector('svg.hv5-es-bars')).toBeNull()
    expect(screen.queryByRole('button', { name: /Pog/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^#1 KEKW/ })).toBeTruthy()
  })

  it('cut 5m · 15m · 30m on the live-pool fallback, the meta leading with the chart\'s behind words', () => {
    const pts = Array.from({ length: 31 }, (_, i) => ({
      t: T0 + i * MIN,
      bucketComplete: i < 30,
      emotes: 100,
      topEmotes: [{ name: 'KEKW', provider: 'seventv', count: 10 }],
    })) as unknown as HubActivityPoint[]
    renderMap({ intervalWindow: '30m', historyBehind: '24-hour history is behind right now' }, pts, 1, T0 + 31 * MIN)
    expect(chips().map((b) => b.textContent)).toEqual(['5m', '15m', '30m'])
    expect(screen.getByText('24-hour history is behind right now · last 30 min')).toBeTruthy()
  })
})

describe('on the page, on the live-pool fallback (W1 + C1, 10-30)', () => {
  // The hub's 24h answer of 2026-10-30 07:19Z: the backend served its 30-minute live-pool fallback. The hub hook is
  // mocked and fetch never answers: no live API.
  const raw = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/hub_screener_down_20261030.json'), 'utf8'))
  const NOW = Date.parse(normalizePublicHub(raw).generatedAt)
  const EDGE = Math.floor(NOW / MIN) * MIN
  const POG_T = EDGE - 10 * MIN
  // 30 closed minutes and the open one, each with its top 10, after a stale minute from 25 hours back the chart drops
  const pts = [EDGE - 25 * 60 * MIN, ...Array.from({ length: 31 }, (_, i) => EDGE - (30 - i) * MIN)].map((t) => ({
    t, chat: 100, emotes: 100, seventv: 50, twitch: 50, bttv: 0, ffz: 0, viewers: 1000, bucketComplete: t < EDGE,
    topEmotes: [{ name: 'KEKW', provider: 'seventv', count: 10 }, ...(t === POG_T ? [{ name: 'Pog', provider: 'twitch', count: 6 }] : [])],
  }))
  const hub = normalizePublicHub({ ...raw, activity: { ...raw.activity, points: pts } })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW + 20_000)
    vi.stubEnv('VITE_PUBLIC_MOMENTS_FEED', '')
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    hubState.value = {
      data: hub, loading: false, refreshing: false, activityRefreshing: false, error: null, loadSource: 'full',
      hubEndpointOk: true, liveEmpty: false, lastUpdated: NOW, lastSuccessfulPollAt: null, pollSequence: 1, pollAttempt: 0,
      cachedAt: null, retryBlocked: false, hubReadPending: false, hubReadRunning: false, hubReadLate: false, refresh: () => {},
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('maps the minutes the chart draws, says history is behind, and reads that minute on the 30m grid', async () => {
    requestHubBucketMoments.mockReturnValue(new Promise(() => {}))
    render(<MemoryRouter initialEntries={['/analytics?window=24h']}><AnalyticsHubV5Page /></MemoryRouter>)
    const section = document.querySelector<HTMLElement>('#emotes')!
    const group = within(section).getByRole('group', { name: 'Emote map window' })
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['5m', '15m', '30m'])
    expect(within(section).getByText('24-hour history is behind right now · last 29 min')).toBeTruthy()
    fireEvent.click(within(section).getByRole('button', { name: /^#2 Pog/ }))
    await waitFor(() => expect(requestHubBucketMoments).toHaveBeenCalledWith(expect.objectContaining({ bucketT: POG_T, activityWindow: '30m' })))
  })
})

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUCKET_MOMENTS_CACHE_EMPTY_MS, clearBucketMomentsCache, writeBucketMomentsCache } from '../src/lib/bucketMomentsCache'
import { resetHubIntervalMomentsForTests } from '../src/lib/hubIntervalMoments'
import type { HubActivityPoint, HubLivePulseMoment, PublicHubMomentsResponse } from '../src/lib/publicHub'
import {
  clearHubBucketSelection,
  getHubBucketSelectionSnapshot,
  resetHubBucketSelectionForTests,
  selectHubBucket,
  setHubChartBridge,
  type HubChartBridge,
} from '../src/lib/hubBucketSelection'
import { HubV5BarCard, type HubV5BarCardProps } from '../src/ui/components/hub/v5/HubV5BarCard'

const requestHubBucketMoments = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/prefetchHubBucketMoments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/prefetchHubBucketMoments')>()),
  requestHubBucketMoments,
}))

const MIN = 60_000
const BUCKET = 6 * MIN
const T0 = Date.UTC(2026, 9, 19, 12, 0)

const points: HubActivityPoint[] = Array.from({ length: 4 }, (_, i) => ({
  t: T0 + i * BUCKET,
  chat: 600 * (i + 1),
  emotes: 120,
  seventv: 60,
  viewers: 40_000,
  viewerCoverage: 'complete',
  hasChatRollup: true,
  hasViewerRollup: true,
  bucketComplete: true,
  topEmotes: [{ name: 'KEKW', provider: 'twitch', count: 30 }],
}))

/** The hub's own moment: xQc at 12:02, inside the first bar. */
const moments: HubLivePulseMoment[] = [
  { offsetSeconds: 120, score: 1, label: 'Emote spike', login: 'xqc', displayName: 'xQc', streamId: 's1', at: T0 + 2 * MIN },
]

/** A stream's busiest minute in a bucket, as hub/moments lists it. */
const row = (login: string, chatPerMin: number, at: number, extra: Partial<HubLivePulseMoment> = {}): HubLivePulseMoment => ({
  offsetSeconds: 120,
  score: 1,
  label: 'Chat spike',
  login,
  displayName: login === 'xqc' ? 'xQc' : login,
  streamId: `s-${login}`,
  at,
  chatPerMin,
  ...extra,
})

function answer(bucketT: number, rows: HubLivePulseMoment[], status = rows.length ? 'ready' : 'empty'): PublicHubMomentsResponse {
  return { bucketT, bucketStart: '', bucketEnd: '', hubGeneratedAt: '', source: 'corpus_historical', status, activityWindowMinutes: 1440, moments: rows }
}

function bridge(over: Partial<HubChartBridge> = {}): HubChartBridge {
  return {
    subscribeFrame: () => () => {},
    xOfMs: () => 0,
    plotElement: () => null,
    panToMs: vi.fn(),
    stepBar: vi.fn((ms: number, dir: -1 | 1) => ({ t: ms + dir * BUCKET, endT: ms + (dir + 1) * BUCKET, barMinutes: 6 })),
    zoomToMs: vi.fn(),
    focusPlot: vi.fn(),
    ...over,
  }
}

function lockTree(props: Partial<HubV5BarCardProps> = {}) {
  return (
    <MemoryRouter>
      <div className="hub-v5">
        <input aria-label="Search a streamer" />
        <HubV5BarCard points={points} bucketMinutes={6} moments={moments} intervalWindow="24h" intervalBucketMinutes={6} {...props} />
      </div>
    </MemoryRouter>
  )
}

function renderLock(props: Partial<HubV5BarCardProps> = {}) {
  return render(lockTree(props))
}

const select = (i: number) => act(() => selectHubBucket({ t: T0 + i * BUCKET, endT: T0 + (i + 1) * BUCKET, barMinutes: 6, source: 'bar' }))
const card = () => document.querySelector('[data-hub-bar-card]')

/** jsdom has no PointerEvent: a press and its release that carry their button, as a browser's do. */
const press = (el: Element, type: string, button = 0) => fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, button }))
const tap = (el: Element, button = 0) => { press(el, 'pointerdown', button); press(el, 'pointerup', button) }
/** A touch that turns into a page scroll: the browser cancels it. */
const scrollFrom = (el: Element) => { press(el, 'pointerdown'); press(el, 'pointercancel') }
const names = () => [...card()!.querySelectorAll('.hbk-name b, .hbk-l1 .hbk-n')].map((n) => n.textContent)
const note = () => card()!.querySelector('.hbk-none')?.textContent ?? null
const live = () => document.querySelector('[data-hub-bar-card-live]')!.textContent

beforeEach(() => {
  clearBucketMomentsCache()
  resetHubIntervalMomentsForTests()
  requestHubBucketMoments.mockReset()
  requestHubBucketMoments.mockReturnValue(new Promise(() => {}))
})

afterEach(() => {
  cleanup()
  resetHubBucketSelectionForTests()
  resetHubIntervalMomentsForTests()
  vi.useRealTimers()
})

describe('HubV5BarCard (L1, bar-lock board 11-01)', () => {
  it('shows nothing until a bar is locked, then the bar under the chart with its busiest chats', async () => {
    requestHubBucketMoments.mockResolvedValue(answer(T0, [
      row('soda', 100, T0 + 4 * MIN, { category: 'Just Chatting' }),
      row('xqc', 220, T0 + 2 * MIN, { category: 'Just Chatting', topEmotes: [{ name: 'DinoDance', count: 45, sharePct: 0 }] }),
      row('xqc', 90, T0 + 5 * MIN),
    ]))
    setHubChartBridge(bridge())
    renderLock()
    expect(card()).toBeNull()
    select(0)
    const region = screen.getByRole('region', { name: /^Picked bar, / })
    expect(region.getAttribute('data-hub-bar-card')).not.toBe('leave')
    expect(region.querySelector('.hbk-day')!.textContent).toMatch(/^Oct 19, 6-min bar$/)
    await waitFor(() => expect(names()).toEqual(['xQc', 'soda']))
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(1)
    expect(requestHubBucketMoments).toHaveBeenCalledWith(expect.objectContaining({ bucketT: T0, activityWindow: '24h' }))
    expect(screen.getByRole('heading', { name: 'Busiest chats in this bar' })).toBeTruthy()
    // the busiest chat leads, with its game and the way into its minute
    const hero = region.querySelector('.hbk-hero')!
    expect(hero.querySelector('.hbk-game')!.textContent).toBe('Just Chatting')
    expect(hero.querySelector('.hbk-lead')!.textContent).toBe('220 a minuteDinoDance')
    expect(screen.getByRole('link', { name: /^Open xQc at .+ in Moments$/ }).getAttribute('href')).toBe('/analytics/moments?login=xqc&stream=s-xqc&offset=120')
    // the rest share its bar: 100 of 220
    const soda = region.querySelector<HTMLAnchorElement>('.hbk-rows a')!
    expect(soda.querySelector('.hbk-v')!.textContent).toBe('100')
    expect(soda.querySelector<HTMLElement>('.hbk-share i')!.style.width).toMatch(/^45\.4/)
    // The name screen readers hear, from the row's hidden text rather than an aria-label (WCAG 2.5.3).
    expect(screen.getByRole('link', { name: /^soda, Just Chatting, 100 chat a minute at .+\. Opens that minute in Moments\.$/ })).toBe(soda)
    // 100 chats a minute over the bar, less than the two busiest minutes: nothing to say about the rest
    expect(region.querySelector('.hbk-rest')).toBeNull()
    // The top emotes come from the hub's own data.
    expect(region.querySelector('.hbk-emo .hbk-sub')!.textContent).toBe('Top emotes')
    expect([...region.querySelectorAll('.hbk-e')].map((e) => [e.querySelector('.hbk-en')!.textContent, e.querySelector('.hbk-ev')!.textContent])).toEqual([['KEKW', '5 a minute']])
  })

  it('says how far over usual the busiest chat is, and what every other chat adds at least', async () => {
    requestHubBucketMoments.mockResolvedValue(answer(T0 + 3 * BUCKET, [
      row('xqc', 120, T0 + 19 * MIN, { comparison: { chat: { state: 'ready', multiplier: 5.8, currentPerMin: 120 } } as never }),
      row('soda', 80, T0 + 20 * MIN),
    ]))
    setHubChartBridge(bridge())
    renderLock()
    select(3)
    await waitFor(() => expect(names()).toEqual(['xQc', 'soda']))
    expect(card()!.querySelector('.hbk-lead b')!.textContent).toBe('5.8× its usual')
    // the bar sent 400 a minute; the two listed chats at most 200 of it
    expect(card()!.querySelector('.hbk-rest')!.textContent).toBe('All other Twitch chats≥200')
  })

  it('copies a link to the bar, and shows the link where the browser refuses the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'))
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    try {
      setHubChartBridge(bridge())
      renderLock()
      select(1)
      const copy = screen.getByRole('button', { name: 'Copy a link to this bar' })
      fireEvent.click(copy)
      await waitFor(() => expect(screen.getByText('Link copied')).toBeTruthy())
      expect(writeText.mock.calls[0]![0]).toContain(`bar=${(T0 + BUCKET) / 1000}`)
      fireEvent.click(copy)
      const field = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Link to this bar' })
      expect(field.value).toBe(writeText.mock.calls[1]![0])
      // another bar: the old link goes
      select(2)
      expect(screen.queryByRole('textbox', { name: 'Link to this bar' })).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('stands its notch under the bar, and takes it away when the bar is out of view', () => {
    let x: number | null = 312
    const frames: (() => void)[] = []
    setHubChartBridge(bridge({ xOfMs: () => x, subscribeFrame: (fn) => { frames.push(fn as () => void); return () => {} } }))
    renderLock()
    select(1)
    const panel = card() as HTMLElement
    expect(panel.style.getPropertyValue('--hbk-x')).toBe('312px')
    expect(panel.hasAttribute('data-notch')).toBe(true)
    x = null
    act(() => frames.forEach((frame) => frame()))
    expect(panel.hasAttribute('data-notch')).toBe(false)
  })

  it('steps with ‹ › through the chart bridge and zooms to the bar', () => {
    const b = bridge()
    setHubChartBridge(b)
    renderLock()
    select(1)
    fireEvent.click(screen.getByRole('button', { name: 'Next bar' }))
    expect(b.stepBar).toHaveBeenCalledWith(T0 + BUCKET, 1)
    expect(getHubBucketSelectionSnapshot().selection).toMatchObject({ t: T0 + 2 * BUCKET, source: 'bar' })
    fireEvent.click(screen.getByRole('button', { name: 'Previous bar' }))
    expect(getHubBucketSelectionSnapshot().selection!.t).toBe(T0 + BUCKET)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(b.zoomToMs).toHaveBeenCalledWith(T0 + BUCKET, T0 + 2 * BUCKET)
  })

  it('unlocks on Close and gives focus back to the plot', () => {
    const b = bridge()
    setHubChartBridge(b)
    renderLock()
    select(0)
    const clear = screen.getByRole('button', { name: 'Close' })
    clear.focus()
    fireEvent.click(clear)
    expect(getHubBucketSelectionSnapshot().selection).toBeNull()
    expect(b.focusPlot).toHaveBeenCalledTimes(1)
  })

  it('unlocks on Escape, but not while typing in a field', () => {
    vi.useFakeTimers()
    const b = bridge()
    setHubChartBridge(b)
    renderLock()
    select(0)
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search a streamer' }), { key: 'Escape' })
    expect(getHubBucketSelectionSnapshot().selection).not.toBeNull()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(getHubBucketSelectionSnapshot().selection).toBeNull()
    expect(b.focusPlot).not.toHaveBeenCalled()
    expect(card()?.getAttribute('data-hub-bar-card')).toBe('leave')
    act(() => { vi.advanceTimersByTime(200) })
    expect(card()).toBeNull()
  })

  it('unlocks on a click off the chart and the card, not on a click inside either (1 Dec)', () => {
    vi.useFakeTimers()
    const chart = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'activity' }))
    const off = document.body.appendChild(document.createElement('p'))
    try {
      setHubChartBridge(bridge())
      renderLock()
      select(0)
      tap(chart)
      tap(card()!)
      // a right click, or the page's own scrollbar, is not a click off
      tap(off, 2)
      tap(document.documentElement)
      // a finger that scrolls the page from off the chart is not a click off
      scrollFrom(off)
      expect(getHubBucketSelectionSnapshot().selection).not.toBeNull()
      tap(off)
      expect(getHubBucketSelectionSnapshot().selection).toBeNull()
      expect(card()?.getAttribute('data-hub-bar-card')).toBe('leave')
    } finally {
      chart.remove()
      off.remove()
    }
  })

  it('says the lock after the swap, then only what its list did', async () => {
    let resolve!: (value: PublicHubMomentsResponse) => void
    requestHubBucketMoments.mockReturnValue(new Promise((r) => { resolve = r }))
    setHubChartBridge(bridge())
    renderLock()
    select(2)
    await waitFor(() => expect(live()).toMatch(/^\S.* to .+ locked\. Loading the streams for this bar\.$/))
    resolve(answer(T0 + 2 * BUCKET, [row('xqc', 220, T0 + 13 * MIN)]))
    await waitFor(() => expect(live()).toBe('1 busiest chat listed.'))
  })

  it('holds the busiest chat’s place and five rows while it reads, then offers Retry on a failed read that waits out Retry-After', async () => {
    requestHubBucketMoments.mockRejectedValueOnce(Object.assign(new Error('rate limited'), { retryAfterMs: 400 }))
    setHubChartBridge(bridge())
    renderLock()
    select(1)
    expect(card()!.querySelectorAll('.hbk-hero--wait, .hbk-ph')).toHaveLength(6)
    expect(card()!.querySelector('.hbk-chats')!.getAttribute('aria-busy')).toBe('true')
    await waitFor(() => expect(card()!.querySelector('.hbk-none')!.textContent).toBe('Couldn’t load the streams for this bar.Retry'))
    expect(card()!.getAttribute('data-hub-bar-chats')).toBe('note')
    // The top emotes still show: they come from the hub's own data.
    expect(card()!.querySelector('.hbk-erows')!.textContent).toContain('KEKW')

    requestHubBucketMoments.mockResolvedValueOnce(answer(T0 + BUCKET, [row('xqc', 220, T0 + 8 * MIN)]))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(card()!.querySelectorAll('.hbk-hero--wait, .hbk-ph')).toHaveLength(6)
    await act(() => new Promise((r) => setTimeout(r, 150)))
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(names()).toEqual(['xQc']))
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(2)
  })

  it('lists the first chats while the rest of the bar is still being read', async () => {
    let finish: () => void = () => {}
    requestHubBucketMoments.mockImplementation(({ bucketT }: { bucketT: number }) => {
      const got = answer(bucketT, [row(bucketT === T0 ? 'lirik' : 'xqc', bucketT === T0 ? 90 : 220, bucketT + MIN)])
      return bucketT === T0 ? Promise.resolve(got) : new Promise((resolve) => { finish = () => resolve(got) })
    })
    setHubChartBridge(bridge())
    renderLock()
    act(() => selectHubBucket({ t: T0, endT: T0 + 2 * BUCKET, barMinutes: 12, source: 'bar' }))
    await waitFor(() => expect(card()!.querySelector('.hbk-miss')?.textContent).toBe('Loading the missing minutes…'))
    expect(names()).toHaveLength(1)
    expect(card()!.querySelector('.hbk-chats')!.getAttribute('aria-busy')).toBe('true')
    // the line takes the list's last place and the unread chats keep theirs, so nothing under the list moves
    expect(card()!.querySelectorAll('.hbk-rows > li')).toHaveLength(6)
    expect(card()!.querySelector('.hbk-rows > li:last-child')!.classList.contains('hbk-miss')).toBe(true)
    await act(async () => finish())
    await waitFor(() => expect(card()!.querySelector('.hbk-miss')).toBeNull())
    expect(names()).toHaveLength(2)
    expect(names()[0]).toBe('xQc') // the busier one goes first once it is in
    expect(card()!.querySelector('.hbk-chats')!.getAttribute('aria-busy')).toBeNull()
  })

  it('keeps the chats it has when part of the bar didn’t load, says so, and Retry reads only that part', async () => {
    let down = true
    requestHubBucketMoments.mockImplementation(async ({ bucketT }: { bucketT: number }) => {
      if (bucketT === T0 && down) throw Object.assign(new Error('rate limited'), { retryAfterMs: 0 })
      const got = answer(bucketT, [row(bucketT === T0 ? 'lirik' : 'xqc', 220, bucketT + MIN)])
      writeBucketMomentsCache(bucketT, '24h', [], got)
      return got
    })
    setHubChartBridge(bridge())
    renderLock()
    act(() => selectHubBucket({ t: T0, endT: T0 + 2 * BUCKET, barMinutes: 12, source: 'bar' }))
    await waitFor(() => expect(card()!.querySelector('.hbk-miss')!.textContent).toBe('Some minutes are missing.Retry'))
    expect(names()).toEqual(['xQc'])
    down = false
    requestHubBucketMoments.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(card()!.querySelector('.hbk-miss')!.textContent).toBe('Loading the missing minutes…')
    expect(names()).toEqual(['xQc'])
    await waitFor(() => expect(card()!.querySelector('.hbk-miss')).toBeNull())
    expect(names()).toHaveLength(2)
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(1)
  })

  it('turns Zoom in off while the graph is as close as it goes', () => {
    let near = false
    let moved = () => {}
    const zoomToMs = vi.fn(() => { near = true; moved() })
    setHubChartBridge(bridge({ zoomToMs, canZoomToMs: () => !near, subscribeFrame: (listener) => { moved = listener; return () => {} } }))
    renderLock()
    select(1)
    const zoom = card()!.querySelector<HTMLButtonElement>('[data-act="zoom"]')!
    expect(zoom.getAttribute('aria-disabled')).toBe('false')
    fireEvent.click(zoom)
    expect(zoom.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(zoom)
    expect(zoomToMs).toHaveBeenCalledTimes(1)
  })

  it('says no streams were listed, or that the streams aren’t in yet for the newest bar or behind history', async () => {
    requestHubBucketMoments.mockImplementation(({ bucketT }: { bucketT: number }) => Promise.resolve(answer(bucketT, [])))
    setHubChartBridge(bridge())
    const view = renderLock()
    select(0)
    await waitFor(() => expect(card()!.querySelector('.hbk-none')!.textContent).toBe('No streams were listed for this bar.'))
    select(3)
    await waitFor(() => expect(card()!.querySelector('.hbk-none')!.textContent).toBe('The streams for this bar aren’t in yet.'))
    view.unmount()
    renderLock({ historyBehind: '24-hour history is behind right now' })
    select(0)
    await waitFor(() => expect(card()!.querySelector('.hbk-none')!.textContent).toBe('The streams for this bar aren’t in yet.'))
  })

  it('says a bar that could not list can’t be loaded, with no Retry', async () => {
    requestHubBucketMoments.mockResolvedValue(answer(T0, [], 'unavailable'))
    setHubChartBridge(bridge())
    renderLock()
    select(0)
    await waitFor(() => expect(card()!.querySelector('.hbk-none')!.textContent).toBe('Couldn’t load the streams for this bar.'))
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })

  it('asks to zoom in on a bar wider than five buckets, and reads nothing', () => {
    const b = bridge()
    setHubChartBridge(b)
    renderLock()
    act(() => selectHubBucket({ t: T0, endT: T0 + 6 * BUCKET, barMinutes: 36, source: 'bar' }))
    expect(card()!.querySelector('.hbk-none')!.textContent).toBe('Zoom in to list streams.Zoom in')
    const zooms = screen.getAllByRole('button', { name: 'Zoom in' })
    expect(zooms).toHaveLength(2)
    fireEvent.click(zooms[1]!)
    expect(b.zoomToMs).toHaveBeenCalledWith(T0, T0 + 6 * BUCKET)
    expect(card()!.querySelector('.hbk-erows')!.textContent).toContain('KEKW')
    expect(requestHubBucketMoments).not.toHaveBeenCalled()
  })

  it('asks for a window of 7 days or less on long windows, and reads nothing', () => {
    setHubChartBridge(bridge())
    renderLock({ intervalWindow: '1m' })
    select(0)
    expect(card()!.querySelector('.hbk-none')!.textContent).toBe('Set the time window to 7 days or less to see streams.')
    expect(requestHubBucketMoments).not.toHaveBeenCalled()
  })

  it('shows the hatch and says so for a bar with no counts, and reads nothing', () => {
    setHubChartBridge(bridge())
    renderLock({ points: points.map((p, i) => (i === 1 ? { ...p, hasChatRollup: false } : p)) })
    select(1)
    expect(card()!.hasAttribute('data-gap')).toBe(true)
    expect(card()!.querySelector('.hbk-hatch')).not.toBeNull()
    expect(card()!.querySelector('.hbk-day')!.textContent).toMatch(/, 6-min bar$/)
    expect(card()!.querySelector('.hbk-none')!.textContent).toBe('No chat or emote counts for this bar.')
    expect(card()!.querySelector('.hbk-chats, .hbk-emo')).toBeNull()
    expect(requestHubBucketMoments).not.toHaveBeenCalled()
  })

  it('lists no streams without an interval window, and reads nothing', () => {
    setHubChartBridge(bridge())
    renderLock({ intervalWindow: undefined })
    select(0)
    expect(card()!.querySelector('.hbk-chats')).toBeNull()
    expect(card()!.querySelector('.hbk-erows')!.textContent).toContain('KEKW')
    expect(requestHubBucketMoments).not.toHaveBeenCalled()
  })

  it('drops a late answer for a bar stepped past', async () => {
    let first!: (value: PublicHubMomentsResponse) => void
    requestHubBucketMoments
      .mockReturnValueOnce(new Promise((r) => { first = r }))
      .mockResolvedValueOnce(answer(T0 + BUCKET, [row('soda', 100, T0 + 8 * MIN)]))
    setHubChartBridge(bridge())
    renderLock()
    select(0)
    await waitFor(() => expect(requestHubBucketMoments).toHaveBeenCalledTimes(1))
    select(1)
    await waitFor(() => expect(names()).toEqual(['soda']))
    await act(async () => {
      first(answer(T0, [row('xqc', 220, T0 + 2 * MIN)]))
      await new Promise((r) => setTimeout(r, 60))
    })
    expect(names()).toEqual(['soda'])
  })

  it('drops a selection the points no longer hold', () => {
    setHubChartBridge(bridge())
    renderLock()
    act(() => selectHubBucket({ t: T0 + 40 * BUCKET, endT: T0 + 41 * BUCKET, barMinutes: 6, source: 'bar' }))
    expect(getHubBucketSelectionSnapshot().selection).toBeNull()
  })
})

describe('HubV5BarCard read edges (review, 11-01)', () => {
  it('lists a bar locked again after Clear once the shared read has answered, and reads nothing new', async () => {
    let resolve!: (value: PublicHubMomentsResponse) => void
    requestHubBucketMoments.mockReturnValue(new Promise((r) => { resolve = r }))
    setHubChartBridge(bridge())
    renderLock()
    select(0)
    await waitFor(() => expect(requestHubBucketMoments).toHaveBeenCalledTimes(1))
    act(() => clearHubBucketSelection())
    // The shared transport outlives the lock: it answers and fills the tab cache.
    const a = answer(T0, [row('xqc', 220, T0 + 2 * MIN)])
    writeBucketMomentsCache(T0, '24h', [], a)
    await act(async () => { resolve(a) })
    await waitFor(() => expect(card()).toBeNull())
    select(0)
    expect(names()).toEqual(['xQc'])
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(1)
  })

  it('lists a bar stepped back to once its read has answered, and reads nothing new', async () => {
    let resolve!: (value: PublicHubMomentsResponse) => void
    requestHubBucketMoments.mockReturnValue(new Promise((r) => { resolve = r }))
    // Bar 1 is in the tab cache already, so stepping to it reads nothing.
    writeBucketMomentsCache(T0 + BUCKET, '24h', [], answer(T0 + BUCKET, [row('soda', 90, T0 + 8 * MIN)]))
    setHubChartBridge(bridge())
    renderLock()
    select(0)
    await waitFor(() => expect(requestHubBucketMoments).toHaveBeenCalledTimes(1))
    select(1)
    expect(names()).toEqual(['soda'])
    const a = answer(T0, [row('xqc', 220, T0 + 2 * MIN)])
    writeBucketMomentsCache(T0, '24h', [], a)
    await act(async () => { resolve(a) })
    select(0)
    expect(names()).toEqual(['xQc'])
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(1)
  })

  it('keeps a grown bar’s rows while its new bucket reads, and says nothing new', async () => {
    requestHubBucketMoments.mockImplementation(({ bucketT }: { bucketT: number }) =>
      bucketT === T0 + 2 * BUCKET ? Promise.resolve(answer(bucketT, [row('xqc', 220, T0 + 14 * MIN)])) : new Promise(() => {}))
    setHubChartBridge(bridge())
    // The newest 12-min bar, with one of its two buckets closed.
    const view = renderLock({ points: points.slice(0, 3) })
    act(() => selectHubBucket({ t: T0 + 2 * BUCKET, endT: T0 + 3 * BUCKET, barMinutes: 12, source: 'bar' }))
    await waitFor(() => expect(names()).toEqual(['xQc']))
    await waitFor(() => expect(live()).toMatch(/ locked\. 1 busiest chat listed\.$/))
    const said = live()
    // The next poll closes the second bucket, and the chart re-selects the grown bar.
    view.rerender(lockTree())
    act(() => selectHubBucket({ t: T0 + 2 * BUCKET, endT: T0 + 4 * BUCKET, barMinutes: 12, source: 'bar' }))
    expect(card()!.querySelector('.hbk-ph')).toBeNull()
    expect(names()).toEqual(['xQc'])
    await waitFor(() => expect(requestHubBucketMoments).toHaveBeenCalledWith(expect.objectContaining({ bucketT: T0 + 3 * BUCKET })))
    await act(() => new Promise((r) => setTimeout(r, 60)))
    expect(names()).toEqual(['xQc'])
    expect(live()).toBe(said)
  })

  it('keeps “aren’t in yet” after a poll closes the newest bar, and reads it again once that answer leaves the tab cache', async () => {
    vi.useFakeTimers()
    const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    requestHubBucketMoments.mockImplementation(({ bucketT }: { bucketT: number }) => Promise.resolve(answer(bucketT, [])))
    setHubChartBridge(bridge())
    const view = renderLock()
    select(3)
    await tick(50)
    expect(note()).toBe('The streams for this bar aren’t in yet.')
    // The next poll closes one more bucket: bar 3 is no longer the newest, but its empty answer came too early to say none.
    view.rerender(lockTree({ points: [...points, { ...points[3]!, t: T0 + 4 * BUCKET }] }))
    await tick(50)
    expect(note()).toBe('The streams for this bar aren’t in yet.')
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(1)
    requestHubBucketMoments.mockResolvedValueOnce(answer(T0 + 3 * BUCKET, [row('xqc', 220, T0 + 20 * MIN)]))
    await tick(BUCKET_MOMENTS_CACHE_EMPTY_MS)
    await tick(50)
    await tick(50)
    expect(requestHubBucketMoments).toHaveBeenCalledTimes(2)
    expect(names()).toEqual(['xQc'])
  })

  it('keeps focus in the lock when Retry takes its button away', async () => {
    // the first failure is asked again without a word
    requestHubBucketMoments.mockRejectedValueOnce(new Error('server')).mockRejectedValueOnce(new Error('server'))
    setHubChartBridge(bridge())
    renderLock()
    select(1)
    const retry = await screen.findByRole('button', { name: 'Retry' })
    retry.focus()
    fireEvent.click(retry)
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    expect(document.activeElement).toBe(card()!.querySelector('.hbk-chats h3'))
  })

  it('keeps focus in the lock when the note’s Zoom in re-locks a narrower bar', () => {
    // The chart re-selects the bar at the finer level it zooms to.
    setHubChartBridge(bridge({ zoomToMs: vi.fn(() => selectHubBucket({ t: T0, endT: T0 + BUCKET, barMinutes: 6, source: 'bar' })) }))
    renderLock()
    act(() => selectHubBucket({ t: T0, endT: T0 + 6 * BUCKET, barMinutes: 36, source: 'bar' }))
    const zoom = screen.getAllByRole('button', { name: 'Zoom in' })[1]!
    zoom.focus()
    fireEvent.click(zoom)
    expect(note()).toBeNull()
    expect(document.activeElement).toBe(card()!.querySelector('.hbk-chats h3'))
  })

  it('says ‹ or › is off at either end of the chart, where a press keeps the lock', () => {
    const stepBar = vi.fn((ms: number, dir: -1 | 1) => {
      const t = ms + dir * BUCKET
      return t < T0 || t > T0 + 3 * BUCKET ? null : { t, endT: t + BUCKET, barMinutes: 6 }
    })
    setHubChartBridge(bridge({ stepBar }))
    renderLock()
    select(0)
    const prev = () => screen.getByRole('button', { name: 'Previous bar' })
    const next = () => screen.getByRole('button', { name: 'Next bar' })
    expect(prev().getAttribute('aria-disabled')).toBe('true')
    expect(next().getAttribute('aria-disabled')).toBe('false')
    fireEvent.click(prev())
    expect(getHubBucketSelectionSnapshot().selection!.t).toBe(T0)
    select(3)
    expect(prev().getAttribute('aria-disabled')).toBe('false')
    expect(next().getAttribute('aria-disabled')).toBe('true')
  })
})

describe('HubV5BarCard images', () => {
  const SAFE = 'https://cdn.7tv.app/emote/01HXYZ/1x.webp'
  const PROFILE = 'https://static-cdn.jtvnw.net/jtv_user_pictures/abc-profile_image-300x300.png'
  const REJECTED = ['javascript:alert(1)', 'data:image/svg+xml,<svg onload="alert(1)"/>', 'http://cdn.7tv.app/emote/01HXYZ/1x.webp', 'https://evil.example/emote.webp']

  async function renderImages(imageUrl: string) {
    const withImages = points.map((p) => ({ ...p, topEmotes: [{ name: 'KEKW', provider: 'twitch', count: 30, imageUrl }] }))
    requestHubBucketMoments.mockResolvedValue(answer(T0, [
      row('soda', 900, T0 + MIN),
      row('xqc', 220, T0 + 2 * MIN, { profileImageUrl: PROFILE, topEmotes: [{ name: 'KEKW', count: 44, sharePct: 10, imageUrl }] }),
    ]))
    setHubChartBridge(bridge())
    renderLock({ points: withImages })
    select(0)
    await waitFor(() => expect(card()!.querySelector('.hbk-r')).not.toBeNull())
    return { emotes: card()!.querySelector('.hbk-erows')!, row: card()!.querySelector('.hbk-r')! }
  }

  it('binds an allowlisted emote URL unchanged and asks for the 70 px avatar', async () => {
    const { emotes, row: r } = await renderImages(SAFE)
    expect(emotes.querySelector('img')!.getAttribute('src')).toBe(SAFE)
    expect(r.querySelector('.hbk-te img')!.getAttribute('src')).toBe(SAFE)
    expect(r.querySelector('img.hv5-av')!.getAttribute('src')).toBe(PROFILE.replace('300x300', '70x70'))
  })

  it.each(REJECTED)('draws the placeholder and no emote picture for %s', async (url) => {
    const { emotes, row: r } = await renderImages(url)
    expect(emotes.querySelector('img')).toBeNull()
    expect(emotes.querySelector('.hbk-noimg')!.textContent).toBe('KE')
    expect(r.querySelector('.hbk-te img')).toBeNull()
    expect(r.querySelector('.hbk-te')!.textContent).toBe('KEKW×44')
  })

  it('names the emote when its picture does not load', async () => {
    const { row: r } = await renderImages(SAFE)
    fireEvent.error(r.querySelector('.hbk-te img')!)
    expect(r.querySelector('.hbk-te img')).toBeNull()
    expect(r.querySelector('.hbk-te')!.textContent).toBe('KEKW×44')
  })
})

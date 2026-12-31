/**
 * The Emotes page itself (/analytics/emotes), rendered whole with the hub read stood in: while the read
 * runs, once it gave up, with an answer on screen, and opened on ?emote=. Then what its Trending rows do
 * to the map: an exact pick (two emotes can share a name, and a name can be one letter) and the ring a
 * pointed-at row puts on its tile. Last, the Providers card under Trending and the map's provider switch.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicHubState } from '../src/hooks/usePublicHubData'
import { normalizePublicHub } from '../src/lib/publicHub'
import AnalyticsEmotesPage from '../src/routes/analytics/AnalyticsEmotesPage'

const hubState = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: () => hubState.current }))
// the map's interval read and the lock's where-it's-used read never answer here: nothing leaves the test
vi.mock('../src/lib/prefetchHubBucketMoments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/prefetchHubBucketMoments')>()),
  requestHubBucketMoments: vi.fn(() => new Promise(() => {})),
}))

const MIN = 60_000
const BM = 6
/** 240 six-minute intervals ending now; the newest is still open, as on a live answer. */
const END = Math.floor(Date.now() / (BM * MIN)) * BM * MIN
const T0 = END - 239 * BM * MIN

/**
 * KEKW and the 7TV "LOL" hold their pace. Twitch has its own, smaller "LOL" that tripled this hour, and
 * a one-letter "W" that more than doubled; DinoDance fell to a fifth.
 */
function hub() {
  const points = Array.from({ length: 240 }, (_, i) => {
    const inHour = i >= 229
    return {
      t: T0 + i * BM * MIN,
      chat: 900,
      seventv: 100,
      viewers: 5000,
      emotes: 400,
      hasChatRollup: true,
      bucketComplete: i < 239,
      topEmotes: [
        { name: 'KEKW', provider: 'seventv', count: 100 },
        { name: 'LOL', provider: 'seventv', count: 60 },
        { name: 'LOL', provider: 'twitch', count: inHour ? 30 : 10 },
        { name: 'W', provider: 'twitch', count: inHour ? 25 : 10 },
        { name: 'DinoDance', provider: 'twitch', count: inHour ? 4 : 20 },
      ],
    }
  })
  return normalizePublicHub({
    generatedAt: new Date(END).toISOString(),
    poolSize: 96,
    activity: { points, windowMinutes: 1440, bucketMinutes: BM, channelCount: 96 },
  } as unknown as Parameters<typeof normalizePublicHub>[0])
}

const base: PublicHubState = {
  data: null, loading: false, refreshing: false, activityRefreshing: false, error: null, loadSource: null, hubEndpointOk: true,
  liveEmpty: false, lastUpdated: null, displayedSnapshotAt: null, dataAsOf: null, lastSuccessfulPollAt: null, pollSequence: 0,
  pollAttempt: 1, cachedAt: null, retryBlocked: false, hubReadPending: false, hubReadRunning: false, hubReadLate: false, refresh: () => {},
}
const waiting: PublicHubState = { ...base, loading: true, hubReadPending: true, hubReadRunning: true }
const gaveUp: PublicHubState = { ...base, error: 'Hub request failed', hubEndpointOk: false }
const answered = (): PublicHubState => ({ ...base, data: hub(), loadSource: 'full', lastUpdated: Date.now(), dataAsOf: END, pollSequence: 1 })

function renderPage(state: PublicHubState, path = '/analytics/emotes') {
  hubState.current = state
  return render(<MemoryRouter initialEntries={[path]}><AnalyticsEmotesPage /></MemoryRouter>)
}

const page = () => document.querySelector<HTMLElement>('[data-emotes-page]')!
const map = () => page().querySelector<HTMLElement>('#emotes')!
const trending = () => page().querySelector<HTMLElement>('#trending')!
const lock = () => page().querySelector<HTMLElement>('.hv5-emp-side .hv5-lock')!
const tiles = () => [...map().querySelectorAll<HTMLElement>('.hv5-em-ly:not([data-out]) > .hv5-em-t')]
const row = (name: RegExp) => within(trending()).getByRole('button', { name })

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
  // jsdom has no scrolling: the map brings itself into view on a pick
  Element.prototype.scrollIntoView = vi.fn()
  // jsdom never lays out the map. Send the browser's initial observation instead.
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (!target.classList.contains('hv5-em-map')) return
      const contentRect = new DOMRect(0, 0, 900, 450)
      this.callback([{ target, contentRect } as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    disconnect() {}
    unobserve() {}
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the Emotes page', () => {
  it('sizes tiles from the observer without reading the map’s dimensions or computed style', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get')
    const style = vi.spyOn(window, 'getComputedStyle')
    renderPage(answered())
    const el = map().querySelector('.hv5-em-map')!
    expect(tiles()).toHaveLength(5)
    expect(width.mock.contexts).not.toContain(el)
    expect(height.mock.contexts).not.toContain(el)
    expect(style.mock.calls.some(([node]) => node === el)).toBe(false)
    expect(map().querySelector<HTMLElement>('.hv5-em-cam')!.style.width).toBe('900px')
  })

  it('holds its heading, its scope line and both panels’ places while the hub read runs', () => {
    renderPage(waiting)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Most used Twitch emotes' })).toBeTruthy()
    // the scope line is there from the first render, and states no channel count (the Hub's words)
    expect(page().querySelector('.hv5-emp-scope')!.textContent).toBe('Twitch, 7TV, BTTV and FFZ · coverage varies by channel')
    expect(map().getAttribute('aria-busy')).toBe('true')
    expect(map().querySelector('.hv5-em-skel')).toBeTruthy()
    expect(trending().getAttribute('aria-busy')).toBe('true')
    expect(trending().querySelector('.hv5-tr-skel')).toBeTruthy()
    expect(screen.queryByText('Unavailable right now.')).toBeNull()
    expect(document.querySelector('main#analytics-main')!.getAttribute('tabindex')).toBe('-1')
    // the hub's own blocks stay on the Hub
    expect(document.querySelector('.hv5-mast, #busiest, #activity, #channels')).toBeNull()
  })

  it('waits, as on a first visit, on a saved copy: it keeps no emotes, so there is nothing of it to show', () => {
    const copy = hub()
    copy.activity.points = copy.activity.points.map(({ topEmotes: _none, ...point }) => point)
    const saved: PublicHubState = { ...waiting, data: copy, loading: false, refreshing: true, loadSource: 'cache', cachedAt: END - 90 * MIN }
    renderPage(waiting)
    const first = [...page().querySelectorAll('*')].map((el) => el.className)
    cleanup()
    renderPage(saved)
    // the same places held, and nothing above them that live numbers would take away again
    expect([...page().querySelectorAll('*')].map((el) => el.className)).toEqual(first)
    expect(document.querySelector('.figma-hub-fallback-banner')).toBeNull()
    cleanup()
    // a copy that does hold emotes is shown, and says how old it is in the line under the heading
    renderPage({ ...saved, data: hub() })
    expect(tiles().length).toBeGreaterThan(0)
    expect(document.querySelector('.hv5-emp-saved')!.textContent).toMatch(/^Cached snapshot · Saved /)
    expect(document.querySelector('.figma-hub-fallback-banner')).toBeNull()
  })

  it('says both panels are unavailable once the hub read gave up', () => {
    renderPage(gaveUp)
    expect(within(map()).getByText('Unavailable right now.')).toBeTruthy()
    expect(within(trending()).getByText('Unavailable right now.')).toBeTruthy()
    expect(map().querySelector('.hv5-em-skel')).toBeNull()
    expect(trending().querySelector('.hv5-tr-skel')).toBeNull()
    expect(page().querySelector('.hv5-emp-scope')!.textContent).toBe('Twitch, 7TV, BTTV and FFZ · coverage varies by channel')
  })

  it('shows the map and Trending from the hub’s answer, under one h1 and what it covers', () => {
    renderPage(answered())
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(page().querySelector('.hv5-emp-scope')!.textContent).toBe('Twitch, 7TV, BTTV and FFZ · coverage varies by channel')
    // the map got the answer's points: its five emotes, each on a tile
    expect(within(map()).getByRole('heading', { level: 2, name: 'Emote map' })).toBeTruthy()
    expect(within(map()).queryByText('No emote counts in this window yet.')).toBeNull()
    expect(tiles()).toHaveLength(5)
    expect(tiles().map((t) => t.getAttribute('aria-label')).filter((label) => /^#\d+ LOL, /.test(label ?? ''))).toHaveLength(2)
    // Trending reads the same aggregates: the hour is about now, so it says "Last hour"
    expect(trending().querySelector('[data-trend-caption]')!.textContent).toBe('Last hour compared with each emote’s 24 h average')
    const rising = within(trending()).getByRole('list', { name: 'Rising' })
    expect(within(rising).getAllByRole('button').map((b) => b.querySelector('.hv5-tr-nm')!.textContent)).toEqual(['LOL', 'W'])
    expect(within(within(trending()).getByRole('list', { name: 'Cooling' })).getAllByRole('button')).toHaveLength(1)
    // nothing is locked: the side slot is empty and Trending is the side column
    expect(lock().childElementCount).toBe(0)
  })

  it('says missing minutes under the map they affect, announced, not above the heading', () => {
    const state = answered()
    // an hour with nothing measured, in the middle of the day
    const points = state.data!.activity.points.filter((_, i) => i < 100 || i >= 110)
    renderPage({ ...state, data: { ...state.data!, activity: { ...state.data!.activity, points, availableWindowMinutes: 1440 } } })
    const note = screen.getByTestId('emotes-gap-note')
    expect(note.textContent).toBe('We missed some minutes here (1 gap). Chat may still have been active then.')
    expect(note.getAttribute('role')).toBe('status')
    expect(map().contains(note)).toBe(true)
    expect(map().querySelector('.hv5-em-map')!.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByText(/missed some minutes/)).toHaveLength(1)
  })

  it('says nothing about missing minutes when none are missing', () => {
    renderPage(answered())
    expect(screen.queryByTestId('emotes-gap-note')).toBeNull()
  })

  it('lays the day in emotes under the map row, and a picked hour is what the strip says the map shows', () => {
    renderPage(answered())
    const day = page().querySelector<HTMLElement>('#day')!
    expect(within(day).getByRole('heading', { level: 2, name: 'The day in emotes' })).toBeTruthy()
    const bars = () => [...day.querySelectorAll<HTMLButtonElement>('.hv5-day-b')]
    // 24 h of six-minute intervals: every whole clock hour in it, each at least the five emotes' counts
    expect(bars().length).toBeGreaterThanOrEqual(22)
    expect(bars().every((b) => /: at least [\d,]+ uses\. Twitch \d+%, 7TV \d+%$/.test(b.getAttribute('aria-label') ?? ''))).toBe(true)
    const status = () => day.querySelector('.hv5-day-status')!.textContent
    expect(status()).toBe('Showing the last 24 h')
    fireEvent.click(bars().at(-1)!)
    expect(status()).toMatch(/^Showing \d{1,2}:00/)
    expect(bars().at(-1)!.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(within(day).getByRole('button', { name: 'Back to 24 h' }))
    expect(status()).toBe('Showing the last 24 h')
    expect(document.activeElement).toBe(within(day).getByRole('button', { name: 'Play the day' }))
    // the graphs' place below it
    expect(page().querySelector('.hv5-emp-graphs')).toBeTruthy()
  })

  it('pins a small hour bar to the map while the day plays, and only then', () => {
    renderPage(answered())
    const day = page().querySelector<HTMLElement>('#day')!
    const pin = () => document.querySelector<HTMLElement>('.hv5-day-pin')
    // its place lies over the map and is not read out
    const slot = map().querySelector<HTMLElement>('.hv5-em-map > .hv5-em-hourslot')!
    expect(slot.getAttribute('aria-hidden')).toBe('true')
    expect(pin()).toBeNull()
    fireEvent.click(within(day).getByRole('button', { name: 'Play the day' }))
    expect(pin()!.parentElement).toBe(slot)
    // the hour it shows is the one the strip says the map shows
    expect(`Showing ${pin()!.querySelector('.hv5-day-pin-t')!.textContent}`).toBe(day.querySelector('.hv5-day-status')!.textContent)
    fireEvent.click(within(day).getByRole('button', { name: 'Stop' }))
    expect(pin()).toBeNull()
  })

  it('opens on ?emote= with that emote found and locked in the side column, by name as the Hub’s search does', async () => {
    renderPage(answered(), '/analytics/emotes?emote=LOL')
    await waitFor(() => expect(lock().querySelector('.hv5-el-ti')).toBeTruthy())
    expect(within(map()).getByRole('searchbox', { name: 'Find emote on the map' })).toHaveProperty('value', 'LOL')
    // by name alone the map takes the most used "LOL": 7TV's
    expect(lock().querySelector('.hv5-el-ti')!.textContent).toMatch(/^LOL\s*7TV/)
  })
})

describe('sharing a lock', () => {
  function History() {
    const location = useLocation()
    const navigate = useNavigate()
    return <><output data-testid="url">{location.search}{location.hash}</output><button onClick={() => navigate(-1)}>Back</button></>
  }
  function show(path: string) {
    hubState.current = answered()
    return render(<MemoryRouter initialEntries={['/analytics/emotes?emote=KEKW', path]} initialIndex={1}>
      <AnalyticsEmotesPage /><History />
    </MemoryRouter>)
  }
  const url = () => screen.getByTestId('url').textContent!

  it('replaces a tile pick, preserves other parameters and the hash, and follows Back', async () => {
    show('/analytics/emotes?window=24h#emotes')
    fireEvent.click(tiles().find((t) => t.getAttribute('aria-label')?.includes('DinoDance'))!)
    await waitFor(() => expect(url()).toBe('?window=24h&emote=DinoDance#emotes'))
    expect(within(map()).getByRole('searchbox')).toHaveProperty('value', '')
    fireEvent.click(screen.getByRole('button', { name: /^Back$/ }))
    await waitFor(() => expect(lock().querySelector('.hv5-el-ti')?.textContent).toMatch(/^KEKW/))
    expect(url()).toBe('?emote=KEKW')
  })

  it.each(['LOL', 'W'])('reopens the same Twitch %s on reload and removes only its keys on Clear', async (name) => {
    const current = show('/analytics/emotes?other=kept')
    fireEvent.click(row(new RegExp(`^${name}, Twitch, `)))
    await waitFor(() => expect(url()).toContain(`&emote=${name}&emoteVariant=`))
    const query = url()
    current.unmount()
    show('/analytics/emotes' + query)
    await waitFor(() => expect(lock().querySelector('.hv5-el-ti')?.textContent).toBe(name + 'Twitch emote'))
    fireEvent.click(lock().querySelector<HTMLElement>('.hv5-el-clear')!)
    await waitFor(() => expect(url()).toBe('?other=kept'))
  })
})

describe('closing an emote opened from the map', () => {
  it.each(['tile', 'row'])('returns focus to the %s after Clear or Escape inside the lock', async (kind) => {
    renderPage(answered())
    const opener = kind === 'tile' ? tiles()[0]! : map().querySelector<HTMLElement>('.hv5-el-r')!
    fireEvent.click(opener)
    const clear = lock().querySelector<HTMLElement>('.hv5-el-clear')!
    act(() => clear.focus())
    if (kind === 'tile') fireEvent.click(clear)
    else fireEvent.keyDown(clear, { key: 'Escape' })
    await waitFor(() => expect(lock().childElementCount).toBe(0))
    expect(document.activeElement).toBe(opener)
  })
})

describe('a Trending row and the map', () => {
  it('picks exactly its emote when another shares its name', async () => {
    renderPage(answered())
    fireEvent.click(row(/^LOL, Twitch, /))
    await waitFor(() => expect(lock().querySelector('.hv5-el-ti')).toBeTruthy())
    // Twitch's LOL, though 7TV's is the more used; the box still fills with the name
    expect(lock().querySelector('.hv5-el-ti')!.textContent).toMatch(/^LOL\s*Twitch/)
    expect(within(map()).getByRole('searchbox', { name: 'Find emote on the map' })).toHaveProperty('value', 'LOL')
    const pressed = tiles().filter((t) => t.getAttribute('aria-pressed') === 'true')
    expect(pressed).toHaveLength(1)
    expect(pressed[0]!.getAttribute('aria-label')).toMatch(/^#\d+ LOL, Twitch, /)
    expect(pressed[0]!.hasAttribute('data-found')).toBe(true)
  })

  it('picks an emote whose name is one letter, which the map’s own box would not search for', async () => {
    renderPage(answered())
    fireEvent.click(row(/^W, Twitch, /))
    await waitFor(() => expect(lock().querySelector('.hv5-el-ti')).toBeTruthy())
    expect(lock().querySelector('.hv5-el-ti')!.textContent).toMatch(/^W\s*Twitch/)
    expect(tiles().filter((t) => t.getAttribute('aria-pressed') === 'true').map((t) => t.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^#\d+ W, Twitch, /)])
  })

  it('rings the tile of the row the pointer or focus rests on, dims the rest, and lets go when it leaves', async () => {
    renderPage(answered())
    const ringed = () => tiles().filter((t) => t.hasAttribute('data-ring')).map((t) => t.getAttribute('aria-label'))
    const dimmed = () => tiles().filter((t) => t.hasAttribute('data-dim'))
    expect(ringed()).toEqual([])
    expect(dimmed()).toHaveLength(0)
    const w = row(/^W, Twitch, /)
    fireEvent.pointerEnter(w)
    // not at once: rows sliding under a still mouse in a scroll would each ring the map in turn
    expect(ringed()).toEqual([])
    await waitFor(() => expect(ringed()).toEqual([expect.stringMatching(/^#\d+ W, Twitch, /)]))
    expect(dimmed()).toHaveLength(4)
    fireEvent.pointerLeave(w)
    await waitFor(() => expect(ringed()).toEqual([]))
    expect(dimmed()).toHaveLength(0)
    // a row the pointer only passes over rings nothing
    const dino = row(/^DinoDance, Twitch, /)
    fireEvent.pointerEnter(dino)
    fireEvent.pointerLeave(dino)
    await act(() => new Promise((r) => setTimeout(r, 250)))
    expect(ringed()).toEqual([])
    expect(dimmed()).toHaveLength(0)
    // the keyboard gets the same hint
    fireEvent.focus(dino)
    await waitFor(() => expect(ringed()).toEqual([expect.stringMatching(/^#\d+ DinoDance, Twitch, /)]))
    fireEvent.blur(dino)
    await waitFor(() => expect(ringed()).toEqual([]))
  })

  it('moves focus into the lock a row opened, and back to that row when the lock is cleared', async () => {
    renderPage(answered())
    const w = row(/^W, Twitch, /)
    act(() => w.focus())
    fireEvent.click(w)
    await waitFor(() => expect(document.activeElement).toBe(lock().querySelector('.hv5-el-clear')))
    fireEvent.click(lock().querySelector<HTMLElement>('.hv5-el-clear')!)
    await waitFor(() => expect(lock().childElementCount).toBe(0))
    await waitFor(() => expect(document.activeElement).toBe(row(/^W, Twitch, /)))
  })

  it('keeps trying the row each frame while it can’t take focus yet (with reduced motion Trending stays hidden about two frames)', async () => {
    renderPage(answered())
    act(() => row(/^W, Twitch, /).focus())
    fireEvent.click(row(/^W, Twitch, /))
    await waitFor(() => expect(document.activeElement).toBe(lock().querySelector('.hv5-el-clear')))
    // the row refuses focus as a row still hidden does, twice per try (as the opener, then as the row): at once and
    // on the next frame, so it takes on the frame after
    const w = row(/^W, Twitch, /)
    const own = HTMLElement.prototype.focus
    let refused = 0
    w.focus = function (this: HTMLElement, options?: FocusOptions) {
      if (refused < 4) { refused += 1; return }
      own.call(this, options)
    }
    fireEvent.click(lock().querySelector<HTMLElement>('.hv5-el-clear')!)
    await waitFor(() => expect(lock().childElementCount).toBe(0))
    await waitFor(() => expect(document.activeElement).toBe(w))
    expect(refused).toBe(4)
  })

  /** A laid-out box, top to bottom in px; everything else stays jsdom's empty box. */
  const box = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
  // The side column (the lock, then Trending) where the page lays it out. An empty lock takes no room in a browser
  // (.hv5-lock:empty is display: none), so it reads as an empty box until it opens, at the column's top.
  const layOut = (mapBox: DOMRect, sideBox: DOMRect) => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.id === 'emotes') return mapBox
    if (this.classList.contains('hv5-emp-side')) return sideBox
    if (this.classList.contains('hv5-lock')) return this.childElementCount > 0 ? box(sideBox.top, sideBox.top + 400) : box(0, 0)
    return box(0, 0)
  })
  const scrolled = () => vi.mocked(Element.prototype.scrollIntoView).mock.contexts

  it('on a phone (the lock under the map, Trending under it) scrolls to the opened emote, its tile ringed on the map above, and Clear takes focus there', async () => {
    layOut(box(60, 660), box(680, 1400))
    renderPage(answered())
    const w = row(/^W, Twitch, /)
    act(() => w.focus())
    fireEvent.click(w)
    await waitFor(() => expect(document.activeElement).toBe(lock().querySelector('.hv5-el-clear')))
    // the scroll waits for the lock to open, so it lands on the lock's top and not on an empty slot
    await waitFor(() => expect(scrolled()).toContain(lock()))
    expect(scrolled()).not.toContain(map())
    expect(vi.mocked(Element.prototype.scrollIntoView)).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
    // the ring is the map's own pick: the tile pressed and found
    const pressed = tiles().filter((t) => t.getAttribute('aria-pressed') === 'true')
    expect(pressed.map((t) => t.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^#\d+ W, Twitch, /)])
    expect(pressed[0]!.hasAttribute('data-found')).toBe(true)
    // Clear still gives focus back to the row
    fireEvent.click(lock().querySelector<HTMLElement>('.hv5-el-clear')!)
    await waitFor(() => expect(document.activeElement).toBe(row(/^W, Twitch, /)))
  })

  it('beside the map, brings the map into view as before', async () => {
    layOut(box(60, 660), box(92, 1400))
    renderPage(answered())
    fireEvent.click(row(/^W, Twitch, /))
    await waitFor(() => expect(lock().querySelector('.hv5-el-ti')).toBeTruthy())
    expect(scrolled()).toContain(map())
    expect(scrolled()).not.toContain(lock())
  })

  it('gives focus back to the Graphs line a pick came from, not the Trending row with that emote', async () => {
    renderPage(answered())
    const big = () => page().querySelector<HTMLElement>('.hv5-emp-graphs [data-graph="big"]')!
    const line = within(big()).getAllByRole('button').find((b) => /^W\b/.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))!
    expect(line).toBeTruthy()
    act(() => line.focus())
    fireEvent.click(line)
    await waitFor(() => expect(document.activeElement).toBe(lock().querySelector('.hv5-el-clear')))
    fireEvent.click(lock().querySelector<HTMLElement>('.hv5-el-clear')!)
    await waitFor(() => expect(lock().childElementCount).toBe(0))
    await waitFor(() => expect(document.activeElement).toBe(line))
  })
})

describe('the Providers card and the map', () => {
  const card = () => page().querySelector<HTMLElement>('.hv5-emp-side .hv5-epv')!
  const cardRow = (field: string) => card().querySelector<HTMLElement>(`.hv5-epv-r[data-field="${field}"]`)!
  const switchOf = (field: string) => map().querySelector<HTMLElement>(`.hv5-emp-prov button[data-field="${field}"]`)!
  const all = () => within(map().querySelector<HTMLElement>('.hv5-emp-prov')!).getByRole('button', { name: /^All/ })

  it('sits under Trending, and its rows set the map’s provider switch and follow it', () => {
    renderPage(answered())
    expect(trending().nextElementSibling).toBe(card())
    expect(within(card()).getByRole('heading', { level: 2, name: 'Providers' })).toBeTruthy()
    // this answer has Twitch and 7TV emotes only
    expect(['bttv', 'ffz'].map((f) => cardRow(f).getAttribute('aria-disabled'))).toEqual(['true', 'true'])
    fireEvent.click(cardRow('twitch'))
    expect(switchOf('twitch').getAttribute('aria-pressed')).toBe('true')
    expect(cardRow('twitch').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(cardRow('twitch'))
    expect(all().getAttribute('aria-pressed')).toBe('true')
    expect(cardRow('twitch').getAttribute('aria-pressed')).toBe('false')
    // the map's own switch moves the card too
    fireEvent.click(switchOf('seventv'))
    expect(cardRow('seventv').getAttribute('aria-pressed')).toBe('true')
    // a provider with no emotes stays off from the card as from the switch
    fireEvent.click(cardRow('bttv'))
    expect(switchOf('bttv').getAttribute('aria-pressed')).toBe('false')
    expect(switchOf('seventv').getAttribute('aria-pressed')).toBe('true')
  })

  it('makes way for a locked emote, with Trending', async () => {
    renderPage(answered())
    fireEvent.click(row(/^W, Twitch, /))
    await waitFor(() => expect(lock().querySelector('.hv5-el-ti')).toBeTruthy())
    // the side stack stays in the page; the stylesheet hides it while the lock row is filled
    expect(card().closest('.hv5-emp-stack')).toBe(trending().closest('.hv5-emp-stack'))
  })
})

describe('the page’s own styles', () => {
  const sheet = (name: string) => readFileSync(resolve(process.cwd(), `src/ui/components/hub/v5/${name}`), 'utf8')

  it('says rise and fall on its change chips in its own orange and blue, and the Hub keeps its green and red', () => {
    const page = sheet('hub-v5-emotes-page.css')
    expect(page).toContain(':is(.hv5-emp, .hv5-emc[data-emp]) .hv5-chg[data-dir="up"] { color: var(--hv5-rise);')
    expect(page).toContain(':is(.hv5-emp, .hv5-emc[data-emp]) .hv5-chg[data-dir="dn"] { color: var(--hv5-cool);')
    const hub = sheet('hub-v5.css')
    expect(hub).toContain('.hv5-chg[data-dir="up"] { color: #4cc38a;')
    expect(hub).toContain('.hv5-chg[data-dir="dn"] { color: #f0716a;')
  })

  it('fades a stepped-back provider’s bar, not its words, which stay at 4.5:1', () => {
    const providers = sheet('hub-v5-emotes-providers.css')
    const faded = [...providers.matchAll(/\n\.hv5-epv\[data-one\][^{]*\{ opacity: 0\.45; \}/g)].map((m) => m[0])
    expect(faded).toEqual(['\n.hv5-epv[data-one] .hv5-epv-r:not([aria-pressed="true"]) :is(.hv5-epv-tr, .hv5-epv-nm i) { opacity: 0.45; }'])
    expect(providers).toContain('.hv5-epv[data-one] .hv5-epv-r:not([aria-pressed="true"]) :is(.hv5-epv-v, .hv5-epv-nm) { color: var(--sp-text-3); }')
  })
})

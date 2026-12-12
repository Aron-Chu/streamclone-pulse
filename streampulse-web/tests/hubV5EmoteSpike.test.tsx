import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearBucketMomentsCache } from '../src/lib/bucketMomentsCache'
import { normalizeHubEmoteWhere } from '../src/lib/hubEmoteWhere'
import { resetHubIntervalMomentsForTests } from '../src/lib/hubIntervalMoments'
import type { HubApiWindow } from '../src/lib/hubWindows'
import { normalizePublicHub, type HubActivityPoint } from '../src/lib/publicHub'
import AnalyticsHubV5Page from '../src/routes/analytics/AnalyticsHubV5Page'
import { HubV5EmoteMap } from '../src/ui/components/hub/v5/HubV5EmoteMap'
import { emoteDayGrid, emoteMapData, emoteMapId, type DayCellKind } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'
import { hubClock, hubClockRange } from '../src/ui/components/hub/v5/hubV5Model'

// the emote lock reads no interval's streams now (1C): kept mocked so a call would show, and so nothing goes out
const requestHubBucketMoments = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/prefetchHubBucketMoments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/prefetchHubBucketMoments')>()),
  requestHubBucketMoments,
}))

// G1's where read: one public read per page window, mocked (no live API)
const where = vi.hoisted(() => ({ load: vi.fn(), read: vi.fn() }))
vi.mock('../src/lib/hubEmoteWhere', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/hubEmoteWhere')>()),
  loadHubEmoteWhere: where.load,
  readHubEmoteWhere: where.read,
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
const at = (i: number) => hubClockRange(T0 + i * BM * MIN, T0 + (i + 1) * BM * MIN)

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

/** The where answer for the 24 h window: Pog's top 3 games and chat languages, and who loves it most. */
const WHERE = normalizeHubEmoteWhere({
  generatedAt: '2026-10-30T11:54:00Z',
  windowMinutes: 1440,
  bucketMinutes: 180,
  coveredSince: '2026-10-29T12:00:00Z',
  coveredThrough: '2026-10-30T12:00:00Z',
  emotes: [
    { name: 'KEKW', provider: 'seventv', total: 9000, games: [{ name: 'Fortnite', categoryId: '33214', count: 9000 }], languages: [{ code: 'en', count: 9000 }] },
    {
      name: 'Pog',
      provider: 'twitch',
      total: 200,
      games: [
        { name: 'Just Chatting', categoryId: '509658', count: 120 },
        { name: 'VALORANT', categoryId: '516575', count: 50 },
        { name: 'Minecraft', categoryId: '27471', count: 20 },
      ],
      languages: [{ code: 'en', count: 150 }, { code: 'ja', count: 40 }, { code: 'pt-br', count: 10 }],
      lovedMostBy: { code: 'ja', ratio: 4.46 },
    },
  ],
})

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

/** One subpath a cell: every mark of a kind is one path (1C). */
const subpaths = (el: Element | null | undefined) => (el?.getAttribute('d')?.match(/M/g) ?? []).length
/**
 * Pog's cells of a kind, and the pieces they draw as: rows follow the local
 * clock, so where a row starts inside a cell (a part-hour offset such as
 * UTC+05:45) that cell is drawn in two pieces.
 */
function pogCells(pts: HubActivityPoint[], kind: DayCellKind) {
  const g = emoteDayGrid(pts, emoteMapData(pts, BM)!, { id: emoteMapId({ name: 'Pog', provider: 'twitch' }) }, 'all')
  const cells = g.cells.filter((c) => c.kind === kind)
  return { cells: cells.length, pieces: cells.reduce((s, c) => s + c.pieces.length, 0) }
}
const keyWords = (root: ParentNode) => [...root.querySelectorAll('.hv5-dr-key > span')].map((s) => s.textContent)
const texts = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((el) => el.textContent)
const chips = () => [...screen.getByRole('group', { name: 'Emote map window' }).querySelectorAll('button')]

beforeEach(() => {
  clearBucketMomentsCache()
  resetHubIntervalMomentsForTests()
  requestHubBucketMoments.mockReset()
  where.load.mockReset()
  where.load.mockReturnValue(new Promise(() => {}))
  where.read.mockReset()
  where.read.mockReturnValue(null)
})

afterEach(() => {
  cleanup()
  resetHubIntervalMomentsForTests()
})

describe('a clicked emote: when it’s used (1C, emote lock board, 7 Dec)', () => {
  it('draws the window as thin rows of real time, a cell per interval, the busiest outlined', () => {
    const { container } = renderMap()
    pickPog()
    const busiest = at(100)
    expect(container.querySelector('.hv5-es-cap')!.textContent).toBe('When it’s used · last 24 h · one row per 6 hours · fewer  more')
    const svg = container.querySelector('svg.hv5-dr-svg')!
    // 23 h 54 min in 6-hour rows on the local clock: 4 rows, or 5 where the window starts mid-row
    const rows = container.querySelectorAll('.hv5-dr-l > div').length
    expect(rows).toBeGreaterThanOrEqual(4)
    expect(rows).toBeLessThanOrEqual(5)
    expect(svg.getAttribute('height')).toBe(String(rows * 17))
    expect(subpaths(svg.querySelector('path.hv5-dr-track'))).toBe(rows)
    // its two counted cells in two steps of its ramp (60 is the top, 24 a middle step); "—" for the 237 under its top 10
    const steps = [...svg.querySelectorAll('path[style]')]
    expect(steps.map(subpaths)).toEqual([1, 1])
    expect(steps.map((p) => p.getAttribute('style'))).toEqual([expect.stringContaining('var(--dr-hi) 57%'), expect.stringContaining('var(--dr-hi) 100%')])
    const ticks = pogCells(points(), 'tick')
    expect(ticks.cells).toBe(237)
    expect(subpaths(svg.querySelector('path.hv5-dr-tick'))).toBe(ticks.pieces)
    expect(subpaths(svg.querySelector('path.hv5-dr-refill'))).toBe(0)
    expect(subpaths(svg.querySelector('path[fill^="url("]'))).toBe(0)
    expect(svg.querySelectorAll('rect.hv5-dr-peak')).toHaveLength(1)
    expect(svg.querySelectorAll('line.hv5-dr-now')).toHaveLength(1)
    const chart = screen.getByRole('group', { name: `Pog: when it’s used, last 24 h, one row per 6 hours, busiest ${busiest} at 10 a minute. Arrow keys step through the intervals; up and down move a row.` })
    expect(chart.getAttribute('tabindex')).toBe('0')
    expect(container.querySelector('.hv5-es-read')!.textContent).toBe('Each cell is 6 min of chat, up to now')
    // the key names only the marks drawn
    expect(keyWords(container)).toEqual(['used · brighter is more', '— under its top 10, count unknown'])
    // the head: its uses and share; every interval was recorded, so no time clause
    expect(container.querySelector('.hv5-el-ti')!.textContent).toBe('PogTwitch emote')
    expect(container.querySelector('.hv5-el-facts')!.textContent).toMatch(/^Used 84 times in the last 24 h · 0\.3\d% of emote uses on the map$/)
    expect(container.querySelector('.hv5-el-busy')!.textContent).toBe(`Busiest ${busiest} · 10/min, outlined in the rows`)
    expect(screen.getByRole('button', { name: 'Clear' }).querySelector('svg.hv5-ico')!.getAttribute('aria-hidden')).toBe('true')
    // the chats that drove it sit behind one link now, and nothing reads an interval's streams
    expect(screen.getByRole('link', { name: 'Open in Moments →' }).getAttribute('href')).toBe('/analytics/moments?emote=Pog')
    expect(container.querySelector('svg.hv5-es-bars, .hv5-es-rows')).toBeNull()
    expect(requestHubBucketMoments).not.toHaveBeenCalled()
  })

  it('reads one cell out from the keys, and says it; up and down move a row', () => {
    const { container } = renderMap()
    pickPog()
    const chart = container.querySelector<HTMLElement>('.hv5-dr-c')!
    const read = () => container.querySelector('.hv5-es-read')!.textContent
    const live = () => container.querySelector('.hv5-dr [aria-live="polite"]')!.textContent
    fireEvent.keyDown(chart, { key: 'Home' })
    expect(read()).toBe(`${at(0)} · under its top 10, count unknown`)
    expect(live()).toBe(read())
    for (let i = 0; i < 100; i += 1) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(read()).toBe(`${at(100)} · 10/min · 60 uses`)
    expect(live()).toBe(read())
    // the busiest keeps its one outline; any other cell gets the cursor's
    expect(container.querySelectorAll('rect.hv5-dr-on')).toHaveLength(0)
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(container.querySelectorAll('rect.hv5-dr-on')).toHaveLength(1)
    // a row down is 6 hours on: 60 intervals
    fireEvent.keyDown(chart, { key: 'ArrowDown' })
    expect(read()).toBe(`${at(161)} · under its top 10, count unknown`)
    fireEvent.keyDown(chart, { key: 'ArrowUp' })
    expect(read()).toBe(`${at(101)} · under its top 10, count unknown`)
    fireEvent.keyDown(chart, { key: 'End' })
    expect(read()).toBe(`${hubClockRange(T0 + 238 * BM * MIN, T1)} · under its top 10, count unknown`)
    fireEvent.blur(chart)
    expect(read()).toBe('Each cell is 6 min of chat, up to now')
  })

  it('lets go of the cell it reads when a new answer no longer has it, and keeps it while it does', () => {
    const view = render(<MemoryRouter><HubV5EmoteMap points={points()} bucketMinutes={BM} moments={[]} avatars={new Map()} nowMs={T1 + MIN} intervalWindow="24h" /></MemoryRouter>)
    pickPog()
    const chart = view.container.querySelector<HTMLElement>('.hv5-dr-c')!
    const read = () => view.container.querySelector('.hv5-es-read')!.textContent
    const live = () => view.container.querySelector('.hv5-dr [aria-live="polite"]')!.textContent
    fireEvent.keyDown(chart, { key: 'Home' })
    for (let i = 0; i < 100; i += 1) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(read()).toBe(`${at(100)} · 10/min · 60 uses`)
    // a new answer one interval on (its first interval gone, a new open one): the same interval is still read out, one cell earlier
    const next = [...points().slice(1).map((p) => ({ ...p, bucketComplete: true })), { ...points()[239]!, t: T1 + BM * MIN }]
    const later = T1 + BM * MIN + MIN
    view.rerender(<MemoryRouter><HubV5EmoteMap points={next} bucketMinutes={BM} moments={[]} avatars={new Map()} nowMs={later} intervalWindow="24h" /></MemoryRouter>)
    expect(read()).toBe(`${at(100)} · 10/min · 60 uses`)
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    expect(read()).toBe(`${at(99)} · under its top 10, count unknown`)
    // the last cell, then a shorter answer without it: no stale cell, the caption again
    fireEvent.keyDown(chart, { key: 'End' })
    expect(live()).toBe(read())
    const short = points().slice(0, 121).map((p, i) => ({ ...p, bucketComplete: i < 120 }))
    view.rerender(<MemoryRouter><HubV5EmoteMap points={short} bucketMinutes={BM} moments={[]} avatars={new Map()} nowMs={later} intervalWindow="24h" /></MemoryRouter>)
    expect(view.container.querySelectorAll('.hv5-dr-c')).toHaveLength(1)
    expect(read()).toMatch(/^Each cell is 6 min of chat, up to /)
    expect(live()).toBe('')
    expect(view.container.querySelectorAll('rect.hv5-dr-on')).toHaveLength(0)
    // and the keys pick up from the start of the new rows
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(read()).toBe(`${at(0)} · under its top 10, count unknown`)
  })

  it('marks what it does not know: hollow refilled cells, a quiet 0, hatched time not recorded (R2)', () => {
    const pts = points()
    pts[100] = { ...pts[100]!, refilled: true }
    // a measured interval with no emotes in chat: a real 0
    pts[50] = { ...pts[50]!, topEmotes: [], chat: 40, emotes: 0, hasChatRollup: true } as HubActivityPoint
    // three intervals with nothing measured
    for (const i of [60, 61, 62]) pts[i] = { ...pts[i]!, topEmotes: [] }
    const { container } = renderMap({ intervalWindow: '24h' }, pts)
    pickPog()
    const svg = container.querySelector('svg.hv5-dr-svg')!
    expect(subpaths(svg.querySelector('path.hv5-dr-refill'))).toBe(1)
    const gaps = pogCells(pts, 'gap')
    expect(gaps.cells).toBe(3)
    expect(subpaths(svg.querySelector('path[fill^="url("]'))).toBe(gaps.pieces)
    expect([...svg.querySelectorAll('path[style]')].map(subpaths)).toEqual([1])
    expect(svg.querySelector('.hv5-dr-run text')!.textContent).toMatch(/^Not recorded · \w{3} .+ – \w{3} .+$/)
    expect(keyWords(container)).toEqual([
      'used · brighter is more',
      'refilled from VODs, at least',
      '— under its top 10, count unknown',
      'empty · 0, quiet chat',
      'not recorded',
    ])
    // refilled counts are lower bounds; the time says how much was live, how much refilled, and how much is missing
    expect(container.querySelector('.hv5-el-facts')!.textContent).toMatch(/^Used at least 84 times in the last 24 h · 0\.3\d% of emote uses on the map · 23 h live, 6 min refilled, 18 min not recorded$/)
    expect(container.querySelector('.hv5-el-busy')!.textContent).toBe(`Busiest ${at(100)} · at least 10/min, outlined in the rows`)
    const chart = container.querySelector<HTMLElement>('.hv5-dr-c')!
    const read = () => container.querySelector('.hv5-es-read')!.textContent
    fireEvent.keyDown(chart, { key: 'Home' })
    for (let i = 0; i < 50; i += 1) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(read()).toBe(`${at(50)} · 0 · quiet, no emotes in chat`)
    for (let i = 50; i < 60; i += 1) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(read()).toBe(`${at(60)} · not recorded`)
    for (let i = 60; i < 100; i += 1) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(read()).toBe(`${at(100)} · at least 10/min · refilled from VODs`)
  })

  it('says what is missing when the recorded time floors to the window’s, and names chat with no list', () => {
    const pts = points()
    pts[50] = { ...pts[50]!, topEmotes: [] }
    // measured chat with emotes but no top 10 sent: its count is unknown, not 0
    pts[51] = { ...pts[51]!, topEmotes: [], chat: 40, emotes: 12, hasChatRollup: true } as HubActivityPoint
    const { container } = renderMap({ intervalWindow: '24h' }, pts)
    pickPog()
    // 23 h 48 min of 23 h 54 min both floor to "23 h": the 6 minutes missing are named instead
    expect(container.querySelector('.hv5-el-facts')!.textContent).toMatch(/ · 6 min not recorded$/)
    expect(keyWords(container)).toContain('— count unknown: under its top 10, or no list')
    const chart = container.querySelector<HTMLElement>('.hv5-dr-c')!
    fireEvent.keyDown(chart, { key: 'Home' })
    for (let i = 0; i < 51; i += 1) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(container.querySelector('.hv5-es-read')!.textContent).toBe(`${at(51)} · no emote list, count unknown`)
  })

  it('lets go of the lock on a click off the map or on Esc, as the chart’s bucket lock does (1 Dec)', () => {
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

  it('keeps the lock on a click inside its panel where the page puts it beside the map, rows and lists side by side (1 Dec)', () => {
    const slot = document.body.appendChild(document.createElement('div'))
    const off = document.body.appendChild(document.createElement('p'))
    const locked = () => screen.queryByRole('button', { name: 'Clear' }) != null
    try {
      renderMap({ intervalWindow: '24h', lockSlot: slot })
      pickPog()
      expect(locked()).toBe(true)
      expect(slot.querySelector('.hv5-lk-body .hv5-lk-l .hv5-dr')).not.toBeNull()
      expect(slot.querySelector('.hv5-lk-body .hv5-lk-r .hv5-wu')).not.toBeNull()
      tap(slot.firstElementChild!)
      expect(locked()).toBe(true)
      tap(off)
      expect(locked()).toBe(false)
    } finally {
      off.remove()
      slot.remove()
    }
  })
})

describe('a clicked emote: where it’s used (G1, emote lock board, 7 Dec)', () => {
  it('lists its top 3 games and chat languages with their shares, and the chat that loves it most', async () => {
    where.load.mockResolvedValue(WHERE)
    const { container } = renderMap()
    pickPog()
    // on its way: grey rows and a spoken line
    expect(container.querySelector('.hv5-wu[aria-busy="true"]')!.querySelectorAll('.hv5-es-ph')).toHaveLength(3)
    expect(within(container.querySelector<HTMLElement>('.hv5-wu')!).getByRole('status').textContent).toBe('Loading where it’s used.')
    await waitFor(() => expect(container.querySelector('.hv5-wu-cols')).not.toBeNull())
    expect(where.load).toHaveBeenCalledWith('24h')
    expect(container.querySelector('.hv5-wu[aria-busy]')).toBeNull()
    const [games, langs] = [...container.querySelectorAll('.hv5-wu-cols > div')]
    expect(texts(container, '.hv5-wu .hv5-el-lh')).toEqual(['Played in', 'Chat language'])
    expect(texts(games!, '.hv5-wl-n')).toEqual(['Just Chatting', 'VALORANT', 'Minecraft'])
    expect(texts(games!, '.hv5-wl-v')).toEqual(['60%', '25%', '10%'])
    expect(games!.querySelectorAll('.hv5-wl-art')).toHaveLength(3)
    expect(texts(games!, '.hv5-wl-more')).toEqual(['+ 5.0% in other games'])
    expect(texts(langs!, '.hv5-wl-n')).toEqual(['English', 'Japanese', 'Brazilian Portuguese'])
    expect(texts(langs!, '.hv5-wl-code')).toEqual(['EN', 'JA', 'PT'])
    expect(texts(langs!, '.hv5-wl-v')).toEqual(['75%', '20%', '5.0%'])
    // the three add up to all of it: no rest line
    expect(langs!.querySelector('.hv5-wl-more')).toBeNull()
    // each share as a bar under its name
    expect((games!.querySelector('.hv5-wl-n b') as HTMLElement).style.width).toBe('60%')
    const a = Date.parse('2026-10-29T12:00:00Z')
    const b = Date.parse('2026-10-30T12:00:00Z')
    const day = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    expect(container.querySelector('.hv5-wl-span')!.textContent).toBe(`${day(a)}, ${hubClock(a)} – ${day(b)}, ${hubClock(b)} · a language is the stream’s language tag`)
    expect(container.querySelector('.hv5-wl-loved')!.textContent).toBe('Loved most by Japanese chat: they use it 4.5× as much as chat overall.')
    expect(within(container.querySelector<HTMLElement>('.hv5-wu')!).getByRole('status').textContent).toBe('Pog: played most in Just Chatting, VALORANT, Minecraft; chat languages English, Japanese, Brazilian Portuguese.')
  })

  it('says when the read fails or has no split for it; the rows stay', async () => {
    where.load.mockRejectedValueOnce(new Error('down'))
    const failed = renderMap()
    pickPog()
    await waitFor(() => expect(failed.container.querySelector('.hv5-wu .hv5-el-none')!.textContent).toBe('Couldn’t load where it’s used.'))
    expect(failed.container.querySelector('svg.hv5-dr-svg')).not.toBeNull()
    failed.unmount()

    where.load.mockResolvedValueOnce({ ...WHERE, emotes: WHERE.emotes.filter((e) => e.name !== 'Pog') })
    const none = renderMap()
    pickPog()
    await waitFor(() => expect(none.container.querySelector('.hv5-wu .hv5-el-none')!.textContent).toBe('No game or language split for Pog in this window yet.'))
    expect(none.container.querySelector('.hv5-wu-cols')).toBeNull()
  })

  it('finds the row for an emote that names no provider, as the answer names none either', async () => {
    const pts = points().map((p) => ({ ...p, topEmotes: p.topEmotes!.map((e) => (e.name === 'Pog' ? { name: 'Pog', count: e.count } : e)) }))
    const pog = WHERE.emotes.find((e) => e.name === 'Pog')!
    where.load.mockResolvedValue({ ...WHERE, emotes: [WHERE.emotes[0]!, { ...pog, provider: undefined }] })
    const { container } = renderMap({ intervalWindow: '24h' }, pts)
    pickPog()
    await waitFor(() => expect(container.querySelector('.hv5-wu-cols')).not.toBeNull())
    expect(texts(container.querySelector('.hv5-wu-cols > div')!, '.hv5-wl-n')).toEqual(['Just Chatting', 'VALORANT', 'Minecraft'])
  })

  it('shows a cached read on the first frame without asking again, and reads nothing without a window', () => {
    where.read.mockReturnValue(WHERE)
    const cached = renderMap()
    pickPog()
    expect(cached.container.querySelector('.hv5-wu-cols')).not.toBeNull()
    expect(where.load).not.toHaveBeenCalled()
    cached.unmount()

    where.read.mockReturnValue(null)
    const bare = renderMap({})
    pickPog()
    expect(bare.container.querySelector('svg.hv5-dr-svg')).not.toBeNull()
    expect(bare.container.querySelector('.hv5-wu')).toBeNull()
    expect(where.load).not.toHaveBeenCalled()
  })
})

describe('the window chips (W1, 10-30)', () => {
  it('re-cut the answer: the rows, their size and the busiest follow the chip', () => {
    const { container } = renderMap()
    expect(chips().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['30m', 'false'], ['1h', 'false'], ['6h', 'false'], ['24h', 'true']])
    pickPog()
    fireEvent.click(screen.getByRole('button', { name: '1h' }))
    expect(screen.getByRole('button', { name: '1h' }).getAttribute('aria-pressed')).toBe('true')
    // an hour is two 30-minute rows
    expect(container.querySelectorAll('.hv5-dr-l > div')).toHaveLength(2)
    expect(container.querySelector('.hv5-dr-c')!.getAttribute('aria-label')).toBe(`Pog: when it’s used, last hour, one row per 30 min, busiest ${hubClockRange(RECENT, RECENT + BM * MIN)} at 4 a minute. Arrow keys step through the intervals; up and down move a row.`)
    expect(container.querySelector('.hv5-el-facts')!.textContent).toMatch(/^Used 24 times in the last hour · /)
    // Pog made no top 10 in the last 30 minutes: back to the list, without it
    fireEvent.click(screen.getByRole('button', { name: '30m' }))
    expect(container.querySelector('svg.hv5-dr-svg')).toBeNull()
    expect(screen.queryByRole('button', { name: /Pog/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^#1 KEKW/ })).toBeTruthy()
  })

  it('cut 5m · 15m · 30m on the live-pool fallback, the meta and the lock’s strip leading with the chart\'s behind words', () => {
    const pts = Array.from({ length: 31 }, (_, i) => ({
      t: T0 + i * MIN,
      bucketComplete: i < 30,
      emotes: 100,
      topEmotes: [{ name: 'KEKW', provider: 'seventv', count: 10 }],
    })) as unknown as HubActivityPoint[]
    const { container } = renderMap({ intervalWindow: '30m', historyBehind: '24-hour history is behind right now' }, pts, 1, T0 + 31 * MIN)
    expect(chips().map((b) => b.textContent)).toEqual(['5m', '15m', '30m'])
    expect(screen.getByText('24-hour history is behind right now · last 30 min')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^#1 KEKW/ }))
    expect(container.querySelector('.hv5-el-standin')!.textContent).toBe('24-hour history is behind right now. Showing the last 30 min, live.')
    expect(container.querySelector('.hv5-es-cap')!.textContent).toBe('When it’s used · last 30 min · one row per 30 min · fewer  more')
    expect(container.querySelector('.hv5-es-read')!.textContent).toBe('Each cell is 1 min of chat, up to now')
  })
})

describe('on the page, on the live-pool fallback (W1 + 1C, 10-30)', () => {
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

  it('maps the minutes the chart draws, says history is behind, and draws that minute in the rows on the 30m grid', async () => {
    render(<MemoryRouter initialEntries={['/analytics?window=24h']}><AnalyticsHubV5Page /></MemoryRouter>)
    const section = document.querySelector<HTMLElement>('#emotes')!
    const group = within(section).getByRole('group', { name: 'Emote map window' })
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['5m', '15m', '30m'])
    expect(within(section).getByText('24-hour history is behind right now · last 29 min')).toBeTruthy()
    fireEvent.click(within(section).getByRole('button', { name: /^#2 Pog/ }))
    const rows = screen.getByRole('group', { name: /^Pog: when it’s used, last 29 min, one row per 30 min, busiest / })
    expect(subpaths(rows.querySelector('path[style]'))).toBe(1)
    await waitFor(() => expect(where.load).toHaveBeenCalledWith('30m'))
  })
})

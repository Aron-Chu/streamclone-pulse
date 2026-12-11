/**
 * The live wire beside the Hub's graph (VITE_PUBLIC_HUB_WIRE), with two mocked polls: the first lists, the second
 * lands what is new from 3× (a tint for 8 s, the emote dropped on the newest bar with one ring) and from 6× a
 * moment also counts up and shows the 8 s line over the plot. Pause holds arrivals and counts them; a row's hover
 * outlines its bar, its click locks it; nothing is scheduled between polls and nothing is left after unmount.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearHubBucketSelection, getHubBucketSelectionSnapshot, setHubChartBridge } from '../src/lib/hubBucketSelection'
import type { TopToday } from '../src/ui/components/hub/v5/HubV5TopMoments'
import type { FeedUpRow } from '../src/ui/components/hub/v5/hubV5FeedModel'
import type { TopRowData } from '../src/ui/components/hub/v5/hubV5TopModel'
import { HubV5WireStage } from '../src/ui/components/hub/v5/HubV5Wire'
import { createWireMarkStore, type WireMarkStore } from '../src/ui/components/hub/v5/HubV5WireMarks'
import { wireFresh } from '../src/ui/components/hub/v5/hubV5WireModel'

const MIN = 60_000
const NOW = new Date(2026, 11, 10, 15, 0).getTime()
const BAR = 5 * MIN

const mom = (id: string, login: string, x: number | null, at: number, over: Partial<TopRowData> = {}): TopRowData => ({
  id, login, name: login.toUpperCase(), streamId: `s-${login}`, offsetSeconds: 3600, avatar: null, kind: 'chat', x,
  plain: x == null ? 'early' : null, at, game: 'Just Chatting', art: null, emote: null, emotes: [], rate: 300, usual: 100,
  viewers: 1000, live: true, href: `/analytics/moments?m=${id}`, also: [], checked: null, ...over,
}) as TopRowData
const pick = (login: string, x: number, add = 74): FeedUpRow => ({ login, name: login.toUpperCase(), cat: 'Fortnite', streamId: `s-${login}`, avatar: null, x, add })

function topOf(rows: TopRowData[], up: FeedUpRow[] = [], upAsOf: number | null = null, asOf = NOW - 20_000): TopToday {
  return {
    shown: { key: '', source: 'hub', asOf, total: rows.length, rows },
    hold: () => {}, chips: false, game: null, games: [], pickGame: () => {}, open: null, setOpen: () => {},
    up: { up, upWindow: '' }, upAsOf, upSaved: false, upDown: false, avatars: new Map(), art: new Map(),
  }
}

const KEKW = { name: 'KEKW', imageUrl: 'https://cdn.7tv.app/emote/kekw/1x.webp', count: 80 }
const FIRST = [mom('a', 'alpha', 4.2, NOW - 30 * MIN), mom('b', 'bravo', 2, NOW - 5 * MIN), mom('c', 'charlie', null, NOW - 2 * MIN)]
const UP = [pick('papa', 3.1)]

let marks: WireMarkStore
const onWider = vi.fn()
const stage = (top: TopToday, windowKey = '24h', points: unknown = 'p1'): ReactElement => (
  <MemoryRouter>
    <HubV5WireStage top={top} nowMs={NOW} marks={marks} points={points} windowKey={windowKey} onWider={onWider}>
      <div id="activity" />
    </HubV5WireStage>
  </MemoryRouter>
)
const wire = () => within(document.getElementById('wire')!)
const rowIds = () => Array.from(document.querySelectorAll<HTMLElement>('#wire .hw-row')).map((li) => li.dataset.wireId)
const fresh = () => Array.from(document.querySelectorAll<HTMLElement>('#wire .hw-row.hw-fresh')).map((li) => li.dataset.wireId)
const big = () => document.querySelector<HTMLElement>('[data-hub-wire-big]')

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  marks = createWireMarkStore()
  onWider.mockReset()
})
afterEach(() => {
  cleanup()
  clearHubBucketSelection()
  vi.useRealTimers()
})

describe('the live wire', () => {
  it('lists moments and picks on one ruler, newest first, each with its own time, as of the older answer', () => {
    render(stage(topOf(FIRST, UP, NOW - MIN)))
    expect(rowIds()).toEqual(['p|papa|s-papa', 'm|b', 'm|a'])
    const rows = document.querySelectorAll<HTMLElement>('#wire .hw-row')
    expect(rows[0]!.textContent).toContain('3.1×')
    expect(rows[0]!.textContent).toContain('+74/min')
    expect(rows[0]!.textContent).toContain('1 min ago')
    expect(rows[1]!.textContent).toContain('5 min ago')
    expect(rows[2]!.textContent).toContain('30 min ago')
    expect(rows[2]!.querySelector<HTMLElement>('.hw-ruler i')!.style.width).toBe('52.5%')
    expect(document.querySelector('.hw-asof')!.textContent).toBe(wireFresh(NOW - MIN, NOW))
    expect(screen.getByText('All 3 shown')).toBeTruthy()
    // the 1 h old row says its own time, never “just now”
    expect(document.body.textContent).not.toContain('just now')
    expect(document.querySelector('[data-hub-wire-stage] #activity')).not.toBeNull()
  })

  it('filters to moments or picks', () => {
    render(stage(topOf(FIRST, UP, NOW - MIN)))
    fireEvent.click(wire().getByRole('button', { name: 'Picking up' }))
    expect(rowIds()).toEqual(['p|papa|s-papa'])
    expect(wire().getByRole('button', { name: 'Picking up' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(wire().getByRole('button', { name: 'Moments' }))
    expect(rowIds()).toEqual(['m|b', 'm|a'])
  })

  it('lands nothing on the first poll, then a new row from 3×: a tint, the drop and one ring', () => {
    const { rerender } = render(stage(topOf(FIRST, UP, NOW - MIN)))
    expect(fresh()).toEqual([])
    expect(marks.get().ev).toBeNull()

    rerender(stage(topOf([mom('e', 'echo', 3.4, NOW - MIN, { kind: 'emotes', emote: KEKW }), ...FIRST], UP, NOW - MIN)))
    expect(fresh()).toEqual(['m|e'])
    expect(marks.get().ev).toMatchObject({ img: KEKW.imageUrl, animate: true })
    expect(big()).toBeNull()

    // 8 s later the tint and the mark are gone
    act(() => { vi.advanceTimersByTime(8_000) })
    expect(fresh()).toEqual([])
    expect(marks.get().ev).toBeNull()
  })

  it('lands nothing under 3× or older than 15 minutes', () => {
    const { rerender } = render(stage(topOf(FIRST, UP, NOW - MIN)))
    rerender(stage(topOf([mom('f', 'fox', 2.9, NOW - MIN), mom('g', 'golf', 5, NOW - 40 * MIN), ...FIRST], UP, NOW - MIN)))
    expect(rowIds()).toContain('m|f')
    expect(fresh()).toEqual([])
    expect(marks.get().ev).toBeNull()
  })

  it('from 6× a moment also counts up and shows the 8 s line over the plot', () => {
    const { rerender } = render(stage(topOf(FIRST, UP, NOW - MIN)))
    rerender(stage(topOf([mom('h', 'hotel', 6.4, NOW - MIN), ...FIRST], UP, NOW - MIN)))
    const line = big()!
    expect(line.textContent).toContain('Big moment')
    expect(line.textContent).toContain('HOTEL')
    act(() => { vi.advanceTimersByTime(700) })
    for (const el of document.querySelectorAll('[data-hw-count="m|h"]')) expect(el.textContent).toBe('6.4×')
    act(() => { vi.advanceTimersByTime(7_300) })
    expect(big()!.classList.contains('hw-out')).toBe(true)
    act(() => { vi.advanceTimersByTime(300) })
    expect(big()).toBeNull()
  })

  it('folds into a tab beside the full-width graph (call 49): it counts what landed, opens the wire and keeps the choice', () => {
    window.localStorage.removeItem('sp.hub.wireOpen')
    const { rerender } = render(stage(topOf(FIRST, UP, NOW - MIN)))
    const tab = screen.getByRole('button', { name: /^Live wire/ })
    expect(tab.getAttribute('aria-expanded')).toBe('false')
    expect(tab.getAttribute('aria-controls')).toBe('wire')
    expect(document.querySelector('[data-hub-wire-stage]')!.hasAttribute('data-wire-open')).toBe(false)
    expect(tab.querySelectorAll('.hw-tab-face')).toHaveLength(3)
    expect(tab.querySelector('.hw-tab-n')).toBeNull()

    // an arrival from 3× while folded: the tab counts it; one under 3× does not count
    rerender(stage(topOf([mom('j', 'juliet', 4, NOW - MIN), mom('k', 'kilo', 2, NOW - MIN), ...FIRST], UP, NOW - MIN)))
    expect(tab.querySelector('.hw-tab-n')!.textContent).toBe('1 new')
    expect(tab.textContent).toContain('1 new')

    fireEvent.click(tab)
    expect(document.querySelector('[data-hub-wire-stage]')!.hasAttribute('data-wire-open')).toBe(true)
    expect(tab.getAttribute('aria-expanded')).toBe('true')
    expect(tab.querySelector('.hw-tab-n')).toBeNull()
    expect(document.activeElement).toBe(wire().getByRole('button', { name: 'Hide the live wire' }))
    expect(window.localStorage.getItem('sp.hub.wireOpen')).toBe('1')

    fireEvent.click(wire().getByRole('button', { name: 'Hide the live wire' }))
    expect(document.querySelector('[data-hub-wire-stage]')!.hasAttribute('data-wire-open')).toBe(false)
    expect(document.activeElement).toBe(tab)
    expect(window.localStorage.getItem('sp.hub.wireOpen')).toBe('0')
  })

  it('opens beside the graph on a visit after it was left open', () => {
    window.localStorage.setItem('sp.hub.wireOpen', '1')
    render(stage(topOf(FIRST, UP, NOW - MIN)))
    expect(document.querySelector('[data-hub-wire-stage]')!.hasAttribute('data-wire-open')).toBe(true)
    window.localStorage.removeItem('sp.hub.wireOpen')
  })

  it('holds arrivals while paused and counts them; Resume lands them', () => {
    const { rerender } = render(stage(topOf(FIRST, UP, NOW - MIN)))
    const pause = wire().getByRole('button', { name: 'Pause' })
    fireEvent.click(pause)
    expect(pause.getAttribute('aria-pressed')).toBe('true')
    rerender(stage(topOf([mom('i', 'india', 4, NOW - MIN), ...FIRST], UP, NOW - MIN)))
    expect(rowIds()).not.toContain('m|i')
    expect(marks.get().ev).toBeNull()
    const resume = wire().getByRole('button', { name: 'Resume · 1 new' })
    fireEvent.click(resume)
    expect(rowIds()[0]).toBe('m|i')
    expect(fresh()).toEqual(['m|i'])
    expect(marks.get().ev).not.toBeNull()
  })

  it('outlines a row’s bar on hover and locks it on click, so the bar card opens', () => {
    const dispose = setHubChartBridge({
      subscribeFrame: () => () => {},
      xOfMs: () => 0,
      plotElement: () => null,
      panToMs: () => {},
      stepBar: (ms, dir) => {
        const t = (Math.floor(ms / BAR) + dir) * BAR
        return { t, endT: t + BAR, barMinutes: 5 }
      },
    })
    try {
      render(stage(topOf(FIRST, UP, NOW - MIN)))
      const button = document.querySelector<HTMLButtonElement>('[data-wire-id="m|b"] button')!
      fireEvent.pointerEnter(button)
      expect(marks.get().hover).toBe(NOW - 5 * MIN)
      fireEvent.pointerLeave(document.querySelector('.hw-list')!)
      expect(marks.get().hover).toBeNull()
      fireEvent.click(button)
      const sel = getHubBucketSelectionSnapshot().selection!
      expect(sel).toMatchObject({ t: Math.floor((NOW - 5 * MIN) / BAR) * BAR, barMinutes: 5, source: 'latest', openerId: button.id })
    } finally {
      dispose()
    }
  })

  it('on the 30 min window, an older moment switches the graph to 24 h first', () => {
    render(stage(topOf(FIRST, UP, NOW - MIN), '30m'))
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-wire-id="m|a"] button')!)
    expect(onWider).toHaveBeenCalledTimes(1)
  })

  it('slides as far as the rows that came, and fades each new one in (call 47)', () => {
    const animate = vi.fn((..._args: unknown[]) => ({ cancel: () => {} }))
    const had = Element.prototype.animate
    Element.prototype.animate = animate as unknown as typeof Element.prototype.animate
    try {
      const { rerender } = render(stage(topOf(FIRST, UP, NOW - MIN)))
      animate.mockClear()
      rerender(stage(topOf([mom('e', 'echo', 3.4, NOW - MIN), mom('i', 'india', 4.1, NOW - 2 * MIN), ...FIRST], UP, NOW - MIN)))
      const frames = new Map(animate.mock.contexts.map((el, i) => [(el as HTMLElement).dataset.wireId, (animate.mock.calls[i]![0] as Keyframe[])[0]]))
      expect([...frames.keys()].sort()).toEqual([...rowIds()].sort())
      // two came: every row starts two rows up; only the two new ones start unseen
      for (const [id, first] of frames) {
        expect(first!.transform).toBe('translateY(-112px)')
        expect(first!.opacity).toBe(id === 'm|e' || id === 'm|i' ? 0 : undefined)
      }
    } finally {
      Element.prototype.animate = had
    }
  })

  it('moves nothing under reduced motion', () => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({ ...real(query), matches: query === '(prefers-reduced-motion: reduce)' })) as typeof window.matchMedia
    try {
      const { rerender } = render(stage(topOf(FIRST, UP, NOW - MIN)))
      rerender(stage(topOf([mom('j', 'juliet', 6.5, NOW - MIN), ...FIRST], UP, NOW - MIN)))
      expect(marks.get().ev).toMatchObject({ animate: false })
      expect(big()).not.toBeNull()
      expect(document.querySelector('[data-hw-count="m|j"]')!.textContent).toBe('6.5×')
    } finally {
      window.matchMedia = real
    }
  })

  it('beside the graph, the day’s moments with no × fill the column after the rows with one, up to 8, and never land (call 27)', () => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({ ...real(query), matches: query === '(min-width: 1200px)' })) as typeof window.matchMedia
    // a graph tall enough for 8 rows
    const tall = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('hw-graph') ? 8 * 56 : 0
    })
    try {
      const busiest = mom('d', 'delta', null, NOW - 60 * MIN, { plain: 'busiest', rate: 1204 })
      const { rerender } = render(stage(topOf([...FIRST, busiest], UP, NOW - MIN)))
      expect(rowIds()).toEqual(['p|papa|s-papa', 'm|b', 'm|a', 'o|c', 'o|d'])
      const rows = document.querySelectorAll<HTMLElement>('#wire .hw-row')
      // real rows, at their own time, with Top moments' reason and rate; no ruler, no ×
      expect(rows[3]!.textContent).toContain('2 min ago')
      expect(rows[3]!.textContent).toContain('Early in the stream')
      expect(rows[3]!.textContent).toContain('300 chat/min')
      expect(rows[4]!.textContent).toContain('Busiest minute')
      expect(rows[4]!.textContent).toContain('1,204 chat/min')
      expect(rows[4]!.querySelector('.hw-ruler, .hw-x')).toBeNull()
      expect(screen.getByText('All 3 shown · 2 with no ×')).toBeTruthy()

      // a new one with no × takes its place by time and never lands
      rerender(stage(topOf([mom('e', 'echo', null, NOW - MIN), ...FIRST, busiest], UP, NOW - MIN)))
      expect(rowIds()).toEqual(['p|papa|s-papa', 'm|b', 'm|a', 'o|e', 'o|c', 'o|d'])
      expect(fresh()).toEqual([])
      expect(marks.get().ev).toBeNull()

      // Moments keeps the fill; Picking up has none
      fireEvent.click(wire().getByRole('button', { name: 'Moments' }))
      expect(rowIds()).toEqual(['m|b', 'm|a', 'o|e', 'o|c', 'o|d'])
      fireEvent.click(wire().getByRole('button', { name: 'Picking up' }))
      expect(rowIds()).toEqual(['p|papa|s-papa'])
    } finally {
      tall.mockRestore()
      window.matchMedia = real
    }
  })

  it('schedules nothing between polls and leaves nothing after unmount', () => {
    const { rerender, unmount } = render(stage(topOf(FIRST, UP, NOW - MIN)))
    expect(vi.getTimerCount()).toBe(0)
    rerender(stage(topOf([mom('k', 'kilo', 7, NOW - MIN), ...FIRST], UP, NOW - MIN)))
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    expect(marks.get()).toEqual({ hover: null, ev: null })
  })
})

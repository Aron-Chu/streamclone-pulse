/**
 * The Hub's Live wire (VITE_PUBLIC_HUB_WIRE; Live wire 1, 1 Jan 2027), with two mocked polls: the first lists, the
 * second slides in what is new, drops an emote on the graph from 3× and shows the 8 s line from 6×. It holds still
 * while someone is in it and counts what came; every row is a link; nothing is scheduled between polls and nothing is
 * left after unmount.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearHubBucketSelection, getHubBucketSelectionSnapshot, setHubChartBridge } from '../src/lib/hubBucketSelection'
import type { TopToday } from '../src/ui/components/hub/v5/HubV5TopMoments'
import type { FeedUpRow } from '../src/ui/components/hub/v5/hubV5FeedModel'
import type { TopRowData } from '../src/ui/components/hub/v5/hubV5TopModel'
import { HubV5Wire } from '../src/ui/components/hub/v5/HubV5Wire'
import { createWireMarkStore, type WireMarkStore } from '../src/ui/components/hub/v5/HubV5WireMarks'

const MIN = 60_000
const NOW = new Date(2026, 11, 10, 15, 0).getTime()
const BAR = 5 * MIN

const mom = (login: string, x: number | null, at: number, over: Partial<TopRowData> = {}): TopRowData => ({
  id: `${login}-${at}`, login, name: login.toUpperCase(), streamId: `s-${login}`, offsetSeconds: 3600, avatar: null, kind: 'chat', x,
  plain: x == null ? 'early' : null, at, game: 'Just Chatting', art: null, emote: null, emotes: [], rate: 300, usual: 100,
  viewers: 1000, live: true, href: `/analytics/moments?m=${login}`, also: [], checked: null, ...over,
}) as TopRowData
const pick = (login: string, x: number): FeedUpRow => ({ login, name: login.toUpperCase(), cat: 'Fortnite', streamId: `s-${login}`, avatar: null, x, add: 74, now: 110, usual: 36 })

function topOf(rows: TopRowData[], up: FeedUpRow[] = [], over: Partial<TopToday> = {}): TopToday {
  return {
    shown: { key: '', source: 'hub', asOf: NOW - 20_000, total: rows.length, rows },
    hold: () => {}, chips: false, game: null, games: [], pickGame: () => {}, open: null, setOpen: () => {},
    up: { up, upWindow: '' }, upAsOf: NOW - MIN, upSaved: false, upDown: false, avatars: new Map(), art: new Map(), ...over,
  } as TopToday
}

const KEKW = { name: 'KEKW', imageUrl: 'https://cdn.7tv.app/emote/kekw/1x.webp', count: 80 }
const FIRST = [mom('alpha', 4.2, NOW - 30 * MIN), mom('bravo', 2, NOW - 5 * MIN), mom('charlie', null, NOW - 12 * MIN)]
const UP = [pick('papa', 3.1), pick('quebec', 2.4), pick('romeo', 2), pick('sierra', 1.8), pick('tango', 1.6)]

let marks: WireMarkStore
let graph: HTMLElement
const stage = (top: TopToday): ReactElement => <MemoryRouter><HubV5Wire top={top} nowMs={NOW} marks={marks} graph={graph} /></MemoryRouter>
const wireEl = () => document.getElementById('wire')!
const wire = () => within(wireEl())
const ids = (kind: 'pick' | 'mom') => Array.from(wireEl().querySelectorAll<HTMLElement>(`li[data-type="${kind}"]`)).map((li) => li.dataset.wireId!.split('|')[1])
const fresh = () => Array.from(wireEl().querySelectorAll<HTMLElement>('.hw-fresh')).map((li) => li.dataset.wireId!.split('|')[1])
const big = () => document.querySelector<HTMLElement>('[data-hub-wire-big]')
const reduced = () => {
  const real = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({ ...real(query), matches: query === '(prefers-reduced-motion: reduce)' }))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  marks = createWireMarkStore()
  graph = document.body.appendChild(document.createElement('div'))
})
afterEach(() => {
  cleanup()
  graph.remove()
  clearHubBucketSelection()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the live wire', () => {
  it('leads with the channel furthest above its usual, lists three more, then the spikes newest first', () => {
    render(stage(topOf(FIRST, UP)))
    expect(ids('pick')).toEqual(['papa', 'quebec', 'romeo', 'sierra'])
    expect(ids('mom')).toEqual(['bravo', 'charlie', 'alpha'])
    const lead = wireEl().querySelector<HTMLElement>('.hw-ld')!
    expect(lead.textContent).toContain('3.1× its usual chat')
    expect(lead.textContent).toContain('110 a minute, usually about 36')
    expect(wire().getByRole('heading', { level: 2 }).textContent).toBe('Live wire')
    expect(wire().getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Picking up now', 'Latest spikes'])
  })

  it('makes every row a link: a channel to its stream page, a spike to its moment', () => {
    render(stage(topOf(FIRST, UP)))
    expect(wire().getByRole('link', { name: /^PAPA, Fortnite, 3\.1 times its usual chat/ }).getAttribute('href')).toContain('/analytics/papa')
    expect(wire().getByRole('link', { name: /^BRAVO, Just Chatting, 300 chat a minute, 2\.0 times its usual chat/ }).getAttribute('href')).toBe('/analytics/moments?m=bravo')
    expect(wire().getByRole('link', { name: 'All moments' }).getAttribute('href')).toBe('/analytics/moments')
  })

  it('filters to spikes, or to every channel picking up', () => {
    render(stage(topOf(FIRST, UP)))
    fireEvent.click(wire().getByRole('button', { name: 'Picking up' }))
    expect(ids('pick')).toHaveLength(5)
    expect(ids('mom')).toEqual([])
    expect(wire().getByRole('button', { name: 'Picking up' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(wire().getByRole('button', { name: 'Spikes' }))
    expect(ids('pick')).toEqual([])
    expect(ids('mom')).toHaveLength(3)
  })

  it('says what it can when a list is empty, old or did not load', () => {
    const { rerender } = render(stage(topOf([])))
    expect(wire().getByText('Nothing is picking up right now.')).toBeTruthy()
    expect(wire().getByText('No spikes yet today.')).toBeTruthy()
    rerender(stage(topOf(FIRST, [], { upDown: true })))
    expect(wire().getByText(/chat counts didn’t load for many channels/)).toBeTruthy()
    rerender(stage(topOf(FIRST, UP, { upAsOf: NOW - 16 * MIN })))
    expect(wire().getByText('Can’t tell right now.')).toBeTruthy()
    expect(ids('pick')).toEqual([])
  })

  it('keeps its room while the first answer loads', () => {
    render(stage(topOf([], [], { shown: null, upAsOf: null })))
    expect(wire().getByRole('status').textContent).toBe('Loading the live wire')
    expect(wire().queryByRole('link')).toBeNull()
  })
})

describe('a new spike', () => {
  it('lands nothing on the first poll; then it is marked new, and from 3× its emote drops onto the graph', () => {
    const { rerender } = render(stage(topOf(FIRST, UP)))
    expect(fresh()).toEqual([])
    expect(marks.get().ev).toBeNull()
    rerender(stage(topOf([mom('echo', 3.4, NOW - MIN, { kind: 'emotes', emotes: [KEKW] }), ...FIRST], UP)))
    expect(ids('mom')[0]).toBe('echo')
    expect(fresh()).toEqual(['echo'])
    expect(wire().getByRole('link', { name: /^New\. ECHO/ })).toBeTruthy()
    expect(marks.get().ev).toMatchObject({ img: KEKW.imageUrl, animate: true })
    expect(big()).toBeNull()
    act(() => { vi.advanceTimersByTime(8_000) })
    expect(fresh()).toEqual([])
    expect(marks.get().ev).toBeNull()
  })

  it('under 3× is only marked new, and an old one the list just got is not', () => {
    const { rerender } = render(stage(topOf(FIRST, UP)))
    rerender(stage(topOf([mom('fox', 2.9, NOW - MIN), mom('golf', 5, NOW - 40 * MIN), ...FIRST], UP)))
    expect(fresh()).toEqual(['fox'])
    expect(marks.get().ev).toBeNull()
  })

  it('from 6× shows the 8 s line over the graph, which locks its bar', () => {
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
      const { rerender } = render(stage(topOf(FIRST, UP)))
      const at = NOW - MIN
      rerender(stage(topOf([mom('hotel', 6.4, at), ...FIRST], UP)))
      expect(graph.contains(big())).toBe(true)
      act(() => { vi.advanceTimersByTime(700) })
      expect(document.querySelector('[data-hw-count]')!.textContent).toBe('6.4×')
      fireEvent.click(screen.getByRole('button', { name: /^Big moment: HOTEL, 6\.4 times its usual chat/ }))
      expect(big()).toBeNull()
      expect(getHubBucketSelectionSnapshot().selection).toMatchObject({ t: Math.floor(at / BAR) * BAR, barMinutes: 5, source: 'latest' })
    } finally {
      dispose()
    }
  })

  it('takes the line away after 8 s', () => {
    const { rerender } = render(stage(topOf(FIRST, UP)))
    rerender(stage(topOf([mom('hotel', 6.4, NOW - MIN), ...FIRST], UP)))
    act(() => { vi.advanceTimersByTime(8_000) })
    expect(big()!.classList.contains('hw-out')).toBe(true)
    act(() => { vi.advanceTimersByTime(300) })
    expect(big()).toBeNull()
  })

  it('slides the rows it moves and fades in; reduced motion moves nothing', () => {
    const animate = vi.fn((..._args: unknown[]) => ({ cancel: () => {} }))
    const had = Element.prototype.animate
    Element.prototype.animate = animate as unknown as typeof Element.prototype.animate
    const tops = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('li[data-type="mom"]') ? [...this.parentElement!.children].indexOf(this) * 60 : 0
    })
    try {
      const { rerender, unmount } = render(stage(topOf(FIRST, UP)))
      rerender(stage(topOf([mom('echo', 3.4, NOW - MIN), ...FIRST], UP)))
      const first = new Map(animate.mock.contexts.map((el, i) => [(el as HTMLElement).dataset.wireId!.split('|')[1], (animate.mock.calls[i]![0] as Keyframe[])[0]]))
      expect(first.get('echo')).toEqual({ opacity: 0 })
      for (const login of ['bravo', 'charlie', 'alpha']) expect(first.get(login)).toEqual({ transform: 'translateY(-60px)' })
      unmount()

      animate.mockClear()
      reduced()
      const again = render(stage(topOf(FIRST, UP)))
      again.rerender(stage(topOf([mom('juliet', 6.5, NOW - MIN), ...FIRST], UP)))
      expect(animate).not.toHaveBeenCalled()
      expect(marks.get().ev).toMatchObject({ animate: false })
      expect(document.querySelector('[data-hw-count]')!.textContent).toBe('6.5×')
    } finally {
      tops.mockRestore()
      Element.prototype.animate = had
    }
  })
})

describe('holding still', () => {
  const next = topOf([mom('india', 4, NOW - MIN), ...FIRST], UP)

  it('keeps its rows while the pointer is in it and counts what came; leaving lands them', () => {
    const { rerender } = render(stage(topOf(FIRST, UP)))
    fireEvent.pointerEnter(wireEl(), { pointerType: 'mouse' })
    rerender(stage(next))
    expect(ids('mom')).not.toContain('india')
    expect(marks.get().ev).toBeNull()
    expect(wire().getByRole('button', { name: '1 new spike' })).toBeTruthy()
    fireEvent.pointerLeave(wireEl(), { pointerType: 'mouse' })
    expect(ids('mom')[0]).toBe('india')
    expect(fresh()).toEqual(['india'])
    expect(wire().queryByRole('button', { name: /new spike/ })).toBeNull()
  })

  it('shows them from the button too, without letting go', () => {
    const { rerender } = render(stage(topOf(FIRST, UP)))
    fireEvent.pointerEnter(wireEl(), { pointerType: 'mouse' })
    rerender(stage(next))
    fireEvent.click(wire().getByRole('button', { name: '1 new spike' }))
    expect(ids('mom')[0]).toBe('india')
    rerender(stage(topOf([mom('kilo', 4, NOW), mom('india', 4, NOW - MIN), ...FIRST], UP)))
    expect(ids('mom')[0]).toBe('india')
    expect(wire().getByRole('button', { name: '1 new spike' })).toBeTruthy()
  })

  it('held before it has rows, takes the first ones and then holds those', () => {
    const { rerender } = render(stage(topOf([], [], { shown: null })))
    fireEvent.pointerEnter(wireEl(), { pointerType: 'mouse' })
    rerender(stage(topOf(FIRST, UP)))
    expect(ids('mom')[0]).toBe('bravo')
    rerender(stage(next))
    expect(ids('mom')).not.toContain('india')
    expect(wire().getByRole('button', { name: '1 new spike' })).toBeTruthy()
  })

  it('keeps the button out of the list, so the held rows do not move', () => {
    const { rerender } = render(stage(topOf(FIRST, UP)))
    fireEvent.pointerEnter(wireEl(), { pointerType: 'mouse' })
    rerender(stage(next))
    expect(wire().getByRole('button', { name: '1 new spike' }).closest('.hw-body')).toBeNull()
  })

  it('holds while its list is scrolled down', () => {
    const { rerender } = render(stage(topOf(FIRST, UP)))
    const body = wireEl().querySelector<HTMLElement>('.hw-body')!
    body.scrollTop = 200
    fireEvent.scroll(body)
    rerender(stage(next))
    expect(ids('mom')).not.toContain('india')
    body.scrollTop = 0
    fireEvent.scroll(body)
    expect(ids('mom')[0]).toBe('india')
  })
})

describe('the wire and the graph', () => {
  it('outlines a row’s bar while it is pointed at, and lights the rows of the bar under the pointer', () => {
    render(stage(topOf(FIRST, UP)))
    const row = wireEl().querySelector<HTMLElement>('[data-wire-id^="s|bravo"]')!
    fireEvent.pointerEnter(row.querySelector('a')!)
    expect(marks.get().hover).toBe(NOW - 5 * MIN)
    fireEvent.pointerLeave(wireEl(), { pointerType: 'mouse' })
    expect(marks.get().hover).toBeNull()
    act(() => marks.set({ bar: { from: NOW - 6 * MIN, to: NOW - MIN, newest: false } }))
    expect(Array.from(wireEl().querySelectorAll<HTMLElement>('.hw-lit')).map((li) => li.dataset.wireId)).toEqual([row.dataset.wireId])
  })

  it('schedules nothing between polls for its rows, and leaves nothing after unmount', () => {
    const { rerender, unmount } = render(stage(topOf(FIRST, UP)))
    const quiet = vi.getTimerCount()
    rerender(stage(topOf([...FIRST], UP)))
    expect(vi.getTimerCount()).toBe(quiet)
    rerender(stage(topOf([mom('kilo', 7, NOW - MIN), ...FIRST], UP)))
    expect(vi.getTimerCount()).toBeGreaterThan(quiet)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    expect(marks.get()).toMatchObject({ hover: null, ev: null, bar: null })
  })
})

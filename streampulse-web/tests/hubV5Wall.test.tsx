/**
 * The wall of live streams behind the Hub's search (sides 2, 1 Jan 2027). Which streams hang on it and where: after the
 * six Busiest now opens on, no Kick, one game spread out, and a stream that is still live keeps its place. The wall
 * itself is decoration: hidden from screen readers, out of the tab order, and each picture is checked before it shows.
 */
import { act, cleanup, render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HubLiveChannel } from '../src/lib/publicHub'

const pictures = vi.hoisted(() => ({
  saves: vi.fn(() => false),
  prove: vi.fn(async (_url: string) => true),
}))
vi.mock('../src/ui/components/hub/v5/hubV5Pictures', () => ({ savesData: pictures.saves, provePicture: pictures.prove }))

import { HubV5Wall } from '../src/ui/components/hub/v5/HubV5Wall'
import { WALL_COLUMNS, WALL_ROWS, WALL_SLOTS, wallColumn, wallKeep, wallPool, wallSlots, type WallStream } from '../src/ui/components/hub/v5/hubV5WallModel'

const END = Date.UTC(2027, 0, 1, 18, 0)
const MIN = 60_000

/** A channel with a full 5-minute window at `chat` a minute, or none (`chat` null). */
const channel = (login: string, chat: number | null, extra: Partial<HubLiveChannel> = {}): HubLiveChannel => ({
  login,
  displayName: login.toUpperCase(),
  category: `Game of ${login}`,
  viewers: 100,
  chatPerMin: 0,
  seventvPerMin: 0,
  coverageState: 'synced',
  trendPct: 0,
  screenerV1: chat == null ? undefined : {
    version: 1,
    measuredAt: END,
    baselineKind: 'current_stream_measured_average',
    state: 'ready',
    currentWindow: { start: END - 5 * MIN, end: END, expectedMinutes: 5, measuredMinutes: 5, coveragePct: 100 },
    baselineWindow: null,
    baselineMeasuredMinutes: 40,
    chat: { state: 'ready', currentPerMin: chat, baselinePerMin: 60, multiplier: 2, baselineMeasuredMinutes: 40 },
    emotes: null,
  },
  ...extra,
} as HubLiveChannel)
/** c1 is the busiest. */
const many = (count: number, extra: (i: number) => Partial<HubLiveChannel> = () => ({})) =>
  Array.from({ length: count }, (_, i) => channel(`c${i + 1}`, 1000 - i, extra(i)))
const logins = (streams: readonly WallStream[]) => streams.map((s) => s.login)

describe('which streams hang on the wall', () => {
  it('starts after the six Busiest now opens on, in the same order', () => {
    expect(logins(wallPool(many(20), '24h')).slice(0, 4)).toEqual(['c7', 'c8', 'c9', 'c10'])
    expect(logins(wallPool(many(20), '24h'))).toHaveLength(14)
  })

  it('leaves out Kick, whose pictures are never sent, and the channel Live wire leads with', () => {
    const live = [...many(20), channel('kicker', 5000, { platform: 'kick' })]
    const pool = logins(wallPool(live, '24h', 'c8'))
    expect(pool).not.toContain('kicker')
    expect(pool).not.toContain('c8')
    expect(pool.slice(0, 2)).toEqual(['c7', 'c9'])
  })

  it('leaves out a name that could not be a Twitch channel', () => {
    expect(logins(wallPool([...many(20), channel('../x?y=1', 1)], '24h'))).toHaveLength(14)
  })

  it('orders by viewers while the chat counts are down', () => {
    const live = Array.from({ length: 20 }, (_, i) => channel(`v${i + 1}`, null, { viewers: 100 + i }))
    expect(logins(wallPool(live, '24h')).slice(0, 2)).toEqual(['v14', 'v13'])
  })

  it('spreads one game out, but not Just Chatting, whose streams all look different', () => {
    const same = (category: string) => logins(wallPool(many(30, (i) => (i >= 6 && i < 10 ? { category } : {})), '24h'))
    const spread = same('Grand Theft Auto V')
    expect(spread[0]).toBe('c7')
    expect(spread.indexOf('c8')).toBeGreaterThanOrEqual(5)
    expect(spread.indexOf('c9')).toBeGreaterThanOrEqual(spread.indexOf('c8') + 5)
    expect(same('Just Chatting').slice(0, 4)).toEqual(['c7', 'c8', 'c9', 'c10'])
  })
})

describe('their places', () => {
  const pool = wallPool(many(20), '24h')

  it('fills every place, round again when there are few, and hangs nothing with too few for one row', () => {
    const slots = wallSlots(pool)
    expect(slots).toHaveLength(WALL_SLOTS)
    expect(slots[pool.length]).toBe(pool[0])
    expect(wallColumn(slots, 1)).toHaveLength(WALL_ROWS)
    expect(wallColumn(slots, 1)[1]).toBe(slots[WALL_COLUMNS + 1])
    expect(wallSlots(pool.slice(0, WALL_COLUMNS - 1))).toEqual([])
  })

  it('keeps a stream that is still live where it is, whatever the new order', () => {
    const slots = wallSlots(pool)
    expect(wallKeep(slots, [...pool].reverse(), new Set(logins(pool)))).toBe(slots)
  })

  it('gives only an ended stream’s places to the next one', () => {
    const big = wallPool(many(80), '24h')
    const slots = wallSlots(big)
    const gone = slots[3]!.login
    const next = wallKeep(slots, big.filter((s) => s.login !== gone), new Set(logins(big).filter((l) => l !== gone)))
    expect(next.filter((s, i) => s !== slots[i])).toEqual([big[WALL_SLOTS]])
    expect(next[3]).toBe(big[WALL_SLOTS])
  })

  it('hangs again from the start when there is nothing left to fill a gap with', () => {
    const slots = wallSlots(pool)
    const left = pool.slice(1)
    expect(wallKeep(slots, left, new Set(logins(left)))).toEqual(wallSlots(left))
  })
})

describe('the wall on the page', () => {
  const show = async (live: HubLiveChannel[]) => {
    const page = (list: HubLiveChannel[]) => <MemoryRouter><HubV5Wall live={list} windowKey="24h" /></MemoryRouter>
    const view = render(page(live))
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
    return { clip: view.container.querySelector<HTMLElement>('.hwl-clip')!, again: (list: HubLiveChannel[]) => view.rerender(page(list)) }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    // jsdom lays nothing out: every column is on screen
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
    pictures.saves.mockReset().mockReturnValue(false)
    pictures.prove.mockReset().mockImplementation(async () => true)
  })

  it('has all its places before any stream is known, so nothing moves when pictures land', async () => {
    const { clip } = await show([])
    expect(clip.querySelectorAll('.hwl-t')).toHaveLength(2 * WALL_SLOTS)
    expect(clip.querySelector('img')).toBeNull()
    expect(pictures.prove).not.toHaveBeenCalled()
  })

  it('is decoration: hidden from screen readers, out of the tab order, and still opens the stream', async () => {
    const { clip } = await show(many(80))
    expect(clip.getAttribute('aria-hidden')).toBe('true')
    const links = [...clip.querySelectorAll('a')]
    expect(links).toHaveLength(2 * WALL_SLOTS)
    expect(links.every((a) => a.tabIndex === -1)).toBe(true)
    expect(links[0]!.getAttribute('href')).toContain('c7')
    expect(links[0]!.querySelector('img')!.alt).toBe('')
  })

  it('reads each stream’s picture once, and leaves an ended stream’s place dark', async () => {
    pictures.prove.mockImplementation(async (url) => !url.includes('live_user_c8-'))
    const { clip } = await show(many(80))
    expect(pictures.prove).toHaveBeenCalledTimes(WALL_SLOTS)
    expect(clip.querySelectorAll('a')).toHaveLength(2 * (WALL_SLOTS - 1))
    expect(clip.innerHTML).not.toContain('live_user_c8-')
  })

  it('loads no pictures when the reader asked to save data', async () => {
    pictures.saves.mockReturnValue(true)
    const { clip } = await show(many(80))
    expect(pictures.prove).not.toHaveBeenCalled()
    expect(clip.querySelector('img')).toBeNull()
  })

  it('keeps its pictures in place when a new answer comes in another order', async () => {
    const { clip, again } = await show(many(80))
    const before = clip.innerHTML
    again(many(80).reverse())
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
    expect(clip.innerHTML).toBe(before)
  })

  it('comes down when nobody is live, so it links to no ended stream', async () => {
    const { clip, again } = await show(many(80))
    again([])
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
    expect(clip.querySelector('a')).toBeNull()
  })

  it('reads the pictures of the columns a wider window brings in, and no other again', async () => {
    let columns = 4
    const wider = new Set<() => void>()
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      get matches() { return columns > 4 && query.includes('min-width') },
      addEventListener: (_: string, fn: () => void) => wider.add(fn), removeEventListener: (_: string, fn: () => void) => wider.delete(fn),
    }) as unknown as MediaQueryList)
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
      return ([...this.parentElement!.children].indexOf(this) < columns ? [{}] : []) as unknown as DOMRectList
    })
    await show(many(80))
    expect(pictures.prove).toHaveBeenCalledTimes(4 * WALL_ROWS)
    columns = WALL_COLUMNS
    act(() => wider.forEach((fn) => fn()))
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
    expect(pictures.prove).toHaveBeenCalledTimes(WALL_SLOTS)
  })
})

describe('how it moves', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/ui/components/hub/v5/hub-wall.css'), 'utf8')
  it('drifts only for readers who did not ask for less motion, and stops off screen or under the pointer', () => {
    const at = css.indexOf('animation: hwl')
    expect(at).toBeGreaterThan(-1)
    expect(css.slice(0, at)).toContain('@media (prefers-reduced-motion: no-preference)')
    expect(css).toMatch(/\.hwl-clip[^{]*\[data-off\][^{]*\{[^}]*animation-play-state: paused/)
  })
})

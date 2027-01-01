/**
 * Busiest now's live pictures (mockup §5, Aron 10-31; every tile since 11-22, whatever the numbers' age). Each tile loads
 * Twitch's live picture with CORS, hidden over the face tile until the offline check clears it: Twitch answers a
 * channel that isn't live with its offline picture (HTTP 200), so a proven offline picture or a failed load keeps
 * the face. The picture moves every 5 minutes, and the last proven one stays up while the next is checked under it.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HubLiveChannel } from '../src/lib/publicHub'

const check = vi.hoisted(() => ({ offline: vi.fn(async (_img: HTMLImageElement) => false) }))

vi.mock('../../packages/analytics-console/src/utils/twitchBoxArt.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../packages/analytics-console/src/utils/twitchBoxArt.ts')>()),
  isTwitchOfflinePreview: check.offline,
}))

import { HubV5Busiest } from '../src/ui/components/hub/v5/HubV5Busiest'

afterEach(() => {
  cleanup()
  check.offline.mockReset()
  check.offline.mockImplementation(async () => false)
  vi.unstubAllGlobals()
})

const MIN = 60_000
const W1 = Date.UTC(2026, 9, 19, 18, 0)
const PROFILE = 'https://static-cdn.jtvnw.net/jtv_user_pictures/abc-profile_image-300x300.png'
const PROFILE_70 = 'https://static-cdn.jtvnw.net/jtv_user_pictures/abc-profile_image-70x70.png'
const NEW_PROFILE = 'https://static-cdn.jtvnw.net/jtv_user_pictures/def-profile_image-300x300.png'
const NEW_PROFILE_70 = 'https://static-cdn.jtvnw.net/jtv_user_pictures/def-profile_image-70x70.png'
const preview = (t: number, size = '440x248') =>
  `https://static-cdn.jtvnw.net/previews-ttv/live_user_xqc-${size}.jpg?t=${Math.floor(t / (5 * MIN))}`

/** xQc with a full 5-minute window ending at `end`. */
const live = (end: number, profileImageUrl: string | undefined = PROFILE): HubLiveChannel[] => [{
  login: 'xqc',
  displayName: 'xQc',
  category: 'Just Chatting',
  streamId: 's1',
  viewers: 1000,
  chatPerMin: 0,
  seventvPerMin: 0,
  coverageState: 'synced',
  trendPct: 0,
  profileImageUrl,
  screenerV1: {
    version: 1,
    measuredAt: end,
    baselineKind: 'current_stream_measured_average',
    state: 'ready',
    currentWindow: { start: end - 5 * MIN, end, expectedMinutes: 5, measuredMinutes: 5, coveragePct: 100 },
    baselineWindow: null,
    baselineMeasuredMinutes: 40,
    chat: { state: 'ready', currentPerMin: 120, baselinePerMin: 60, multiplier: 2, baselineMeasuredMinutes: 40 },
    emotes: null,
  },
} as HubLiveChannel]

function busiest(end: number, nowMs = end, profileImageUrl: string | undefined = PROFILE) {
  const view = render(<MemoryRouter><HubV5Busiest live={live(end, profileImageUrl)} nowMs={nowMs} /></MemoryRouter>)
  const at = (nextEnd: number, nextNow = nextEnd) =>
    view.rerender(<MemoryRouter><HubV5Busiest live={live(nextEnd, profileImageUrl)} nowMs={nextNow} /></MemoryRouter>)
  const pictures = () => [...view.container.querySelectorAll<HTMLImageElement>('img.hv5-bzv-prev')]
  const shown = () => view.container.querySelector<HTMLImageElement>('img.hv5-bzv-prev[data-shown]')
  const tile = () => view.container.querySelector('.hp-tile')!
  return { ...view, at, pictures, shown, tile }
}

const load = async (img: HTMLImageElement) => {
  await act(async () => { fireEvent.load(img) })
}

describe('Busiest now live pictures (mockup §5, 10-31)', () => {
  it('while Live, loads Twitch’s live picture with CORS, hidden over the face until it is checked', () => {
    const view = busiest(W1)
    const [img, more] = view.pictures()
    expect(more).toBeUndefined()
    expect(img!.getAttribute('src')).toBe(preview(W1))
    expect(img!.getAttribute('crossorigin')).toBe('anonymous')
    expect(img!.getAttribute('referrerpolicy')).toBe('no-referrer')
    // on every screen at once, so it does not wait for the layout (12-30)
    expect(img!.getAttribute('loading')).toBe('eager')
    expect(img!.getAttribute('fetchpriority')).toBe('high')
    expect(view.container.querySelector('img.hv5-bzv-fa')!.getAttribute('fetchpriority')).toBe('low')
    expect(img!.hasAttribute('data-under')).toBe(false)
    expect(view.shown()).toBeNull()
    expect(view.container.querySelector('img.hv5-bzv-fa')).not.toBeNull()
    expect(screen.getByRole('link', { name: /\. Profile picture\.$/ })).toBe(view.tile())
  })

  it('sets loading, priority, CORS and the referrer policy before the address, so the request starts once', () => {
    const names = busiest(W1).pictures()[0]!.getAttributeNames()
    for (const name of ['loading', 'fetchpriority', 'crossorigin', 'referrerpolicy']) expect(names.indexOf(name)).toBeLessThan(names.indexOf('src'))
  })

  it('has the small face in the caption from the start, so nothing moves when the picture is settled (Hub parts, 30 Dec)', async () => {
    const face = (view: ReturnType<typeof busiest>) => view.container.querySelector('.hp-face img.hv5-bzv-av')?.getAttribute('src')
    const view = busiest(W1)
    expect(face(view)).toBe(PROFILE_70)
    await load(view.pictures()[0]!)
    expect(face(view)).toBe(PROFILE_70)
    view.unmount()

    const failed = busiest(W1)
    fireEvent.error(failed.pictures()[0]!)
    expect(face(failed)).toBe(PROFILE_70)
    failed.unmount()

    // no real profile picture: the initials, in the same place
    expect(busiest(W1, W1, '').container.querySelector('.hp-face .hp-mono')!.textContent).toBe('XQ')
  })

  it('asks for 640×360 at a pixel ratio of 2 or more', () => {
    vi.stubGlobal('devicePixelRatio', 2)
    const view = busiest(W1)
    expect(view.pictures()[0]!.getAttribute('src')).toBe(preview(W1, '640x360'))
  })

  it('asks for 440×248 on a phone at any pixel ratio: its tiles are 175 px wide', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 719px'), addEventListener() {}, removeEventListener() {} }))
    expect(busiest(W1).pictures()[0]!.getAttribute('src')).toBe(preview(W1))
  })

  it('loads only the first two tiles’ pictures at once, and says when one of them is settled (12-30)', async () => {
    const onPicture = vi.fn()
    const rows = ['xqc', 'second', 'third'].map((login, i) => {
      const [row] = live(W1)
      return { ...row, login, displayName: login, streamId: login, screenerV1: { ...row!.screenerV1!, chat: { ...row!.screenerV1!.chat!, currentPerMin: 300 - i } } } as HubLiveChannel
    })
    const view = render(<MemoryRouter><HubV5Busiest live={rows} nowMs={W1} onPicture={onPicture} /></MemoryRouter>)
    const pictures = [...view.container.querySelectorAll<HTMLImageElement>('img.hv5-bzv-prev')]
    expect(pictures.map((img) => img.getAttribute('loading'))).toEqual(['eager', 'eager', 'lazy'])
    await load(pictures[2]!)
    expect(onPicture).not.toHaveBeenCalled()
    await load(pictures[0]!)
    expect(onPicture).toHaveBeenCalledTimes(1)
    fireEvent.error(pictures[1]!)
    expect(onPicture).toHaveBeenCalledTimes(2)
  })

  it('shows the picture once the check clears it, with the small face in the caption', async () => {
    const view = busiest(W1)
    const img = view.pictures()[0]!
    await load(img)
    expect(check.offline).toHaveBeenCalledWith(img)
    expect(view.shown()).toBe(img)
    expect(view.container.querySelector('img.hv5-bzv-av')!.getAttribute('src')).toBe(PROFILE_70)
    // The accessible name, from the hidden text: the visible parts are aria-hidden (WCAG 2.5.3).
    expect(screen.getByRole('link', { name: 'xQc, 120 chat messages per minute, Just Chatting, rank 1 of 1. Twitch’s live picture, can be a few minutes old.' })).toBe(view.tile())
  })

  it('keeps the face when the picture is Twitch’s offline picture', async () => {
    check.offline.mockImplementation(async () => true)
    const view = busiest(W1)
    await load(view.pictures()[0]!)
    expect(view.pictures()).toEqual([])
    expect(view.container.querySelector('img.hv5-bzv-av')).not.toBeNull()
    expect(screen.getByRole('link', { name: /\. Profile picture\.$/ })).toBe(view.tile())
  })

  it('keeps the face when the picture does not load', () => {
    const view = busiest(W1)
    fireEvent.error(view.pictures()[0]!)
    expect(view.pictures()).toEqual([])
  })

  it('shows the picture when the check cannot tell', async () => {
    check.offline.mockImplementation(async () => { throw new Error('tainted canvas') })
    const view = busiest(W1)
    await load(view.pictures()[0]!)
    expect(view.shown()).not.toBeNull()
  })

  it('shows initials without a real profile picture, or when it fails', async () => {
    const bare = busiest(W1, W1, '')
    await load(bare.pictures()[0]!)
    expect(bare.shown()).not.toBeNull()
    expect(bare.container.querySelector('img.hv5-bzv-av')).toBeNull()
    expect(bare.container.querySelector('.hp-face .hp-mono')).not.toBeNull()
    bare.unmount()

    const view = busiest(W1)
    await load(view.pictures()[0]!)
    const small = () => view.container.querySelector('img.hv5-bzv-av')
    fireEvent.error(small()!)
    expect(small()!.getAttribute('src')).toBe(PROFILE)
    fireEvent.error(small()!)
    expect(small()).toBeNull()
    expect(view.container.querySelector('.hp-face .hp-mono')).not.toBeNull()
  })

  it('tries the small face again when the profile picture changes', async () => {
    const view = busiest(W1)
    await load(view.pictures()[0]!)
    const small = () => view.container.querySelector('img.hv5-bzv-av')
    fireEvent.error(small()!)
    fireEvent.error(small()!)
    expect(small()).toBeNull()
    view.rerender(<MemoryRouter><HubV5Busiest live={live(W1, NEW_PROFILE)} nowMs={W1} /></MemoryRouter>)
    expect(small()!.getAttribute('src')).toBe(NEW_PROFILE_70)
  })

  it('asks again only in the next 5 minutes, checking the next picture under the proven one so the swap never shows the face', async () => {
    const view = busiest(W1)
    const first = view.pictures()[0]!
    await load(first)
    view.at(W1, W1 + MIN)
    expect(view.pictures()).toEqual([first])
    view.at(W1 + 5 * MIN)
    // first in the tile is underneath: drawn in full, but covered by the proven picture until its check passes
    const [next, kept] = view.pictures()
    expect(kept).toBe(view.shown())
    expect(kept!.getAttribute('src')).toBe(preview(W1))
    expect(next!.getAttribute('src')).toBe(preview(W1 + 5 * MIN))
    expect(next!.hasAttribute('data-shown')).toBe(false)
    expect(next!.hasAttribute('data-under')).toBe(true)
    await load(next!)
    expect(view.pictures()).toEqual([next])
    expect(view.shown()).toBe(next)
    expect(next!.hasAttribute('data-under')).toBe(false)
  })

  it('drops back to the face when the next picture is offline, and the old one does not come back', async () => {
    const view = busiest(W1)
    await load(view.pictures()[0]!)
    check.offline.mockImplementation(async () => true)
    view.at(W1 + 5 * MIN)
    const [next] = view.pictures()
    expect(next!.getAttribute('src')).toBe(preview(W1 + 5 * MIN))
    await load(next!)
    expect(view.pictures()).toEqual([])
    view.at(W1 + 10 * MIN)
    expect(view.pictures().map((img) => img.getAttribute('src'))).toEqual([preview(W1 + 10 * MIN)])
    expect(view.shown()).toBeNull()
  })

  it('a check that ends after its 5 minutes have passed changes nothing', async () => {
    let finish: (offline: boolean) => void = () => {}
    check.offline.mockImplementationOnce(() => new Promise<boolean>((resolve) => { finish = resolve }))
    const view = busiest(W1)
    await load(view.pictures()[0]!)
    view.at(W1 + 5 * MIN)
    await act(async () => { finish(false) })
    expect(view.shown()).toBeNull()
    expect(view.pictures().map((img) => img.getAttribute('src'))).toEqual([preview(W1 + 5 * MIN)])
  })

  it('old numbers still try Twitch’s live picture, checked the same way (11-22)', async () => {
    // the picture is Twitch's and says nothing about our counts, so stale numbers keep it
    const view = busiest(W1, W1 + 10 * MIN)
    expect(view.pictures().map((img) => img.getAttribute('src'))).toEqual([preview(W1 + 10 * MIN)])
    expect(view.shown()).toBeNull()
    expect(screen.getByRole('link', { name: /\. Profile picture\.$/ })).toBe(view.tile())
    await load(view.pictures()[0]!)
    expect(view.shown()).toBe(view.pictures()[0])
    expect(screen.getByRole('link', { name: /Twitch’s live picture, can be a few minutes old\.$/ })).toBe(view.tile())
  })
})

describe('Busiest now’s first load keeps the room of what lands (F2, 11-19)', () => {
  it('holds the (i) and a Live cue unseen, with nothing to press, then shows the real ones', () => {
    const view = render(<MemoryRouter><HubV5Busiest live={[]} nowMs={W1} loading /></MemoryRouter>)
    const header = view.container.querySelector('#busiest header')!
    const held = [...header.querySelectorAll('[data-wait]')]
    // the pager's room keeps its own convention (.hv5-bzc-pg-wait)
    expect(held.map((el) => el.className)).toEqual(['hub-tip', 'hv5-bzv-cue'])
    for (const el of held) expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(held[1]!.textContent).toBe('Live')
    expect(header.querySelector('button')).toBeNull()
    expect(screen.queryByRole('button', { name: 'About Busiest now' })).toBeNull()

    view.rerender(<MemoryRouter><HubV5Busiest live={live(W1)} nowMs={W1} loading /></MemoryRouter>)
    expect(header.querySelector('[data-wait]')).toBeNull()
    expect(screen.getByRole('button', { name: 'About Busiest now' })).toBeTruthy()
    expect(header.querySelector('.hv5-bzv-cue')!.textContent).toBe('Live')
  })

  it('holds nothing once the read is over', () => {
    const view = render(<MemoryRouter><HubV5Busiest live={[]} nowMs={W1} unavailable /></MemoryRouter>)
    expect(view.container.querySelector('#busiest [data-wait]')).toBeNull()
    expect(view.container.querySelector('#busiest .hv5-bzv-cue')).toBeNull()
  })

  it('lands the tiles in a new frame, not the placeholder moved up 4 px (a layout shift)', () => {
    const view = render(<MemoryRouter><HubV5Busiest live={[]} nowMs={W1} loading /></MemoryRouter>)
    const wait = view.container.querySelector('.hv5-bzs-wait')!
    view.rerender(<MemoryRouter><HubV5Busiest live={live(W1)} nowMs={W1} loading /></MemoryRouter>)
    const strip = view.container.querySelector('.hv5-bzc-vp')!
    expect(strip).not.toBe(wait)
    expect(wait.isConnected).toBe(false)
    expect(view.container.querySelector('.hv5-bzs-wait')).toBeNull()
  })

  it('once tiles have shown, keeps their box when a poll finds none, its line in it, until they come back (call 44)', () => {
    const at = (channels: HubLiveChannel[], nowMs: number) => <MemoryRouter><HubV5Busiest live={channels} nowMs={nowMs} /></MemoryRouter>
    // before any tiles: the line alone, as shipped
    const view = render(at([], W1))
    expect(view.container.querySelector('[data-busiest-held]')).toBeNull()
    expect(view.container.querySelector('.hv5-bzv-in > .hv5-bzv-none')).toBeTruthy()
    view.rerender(at(live(W1), W1))
    expect(view.container.querySelector('.hv5-bzc-vp')).toBeTruthy()
    view.rerender(at([], W1 + MIN))
    const held = view.container.querySelector('[data-busiest-held]')!
    expect(held.classList.contains('hv5-bzs-held')).toBe(true)
    expect(held.querySelector('.hv5-bzv-none')!.textContent).toBe('No synced channel has a full 5-minute window right now.')
    // the pager keeps its room too, hidden (on a phone it has a row of its own)
    expect(view.container.querySelector('.hv5-bzc-pg-wait')).toBeTruthy()
    view.rerender(at(live(W1 + 5 * MIN), W1 + 5 * MIN))
    expect(view.container.querySelector('[data-busiest-held]')).toBeNull()
    expect(view.container.querySelector('.hv5-bzc-vp')).toBeTruthy()
  })
})

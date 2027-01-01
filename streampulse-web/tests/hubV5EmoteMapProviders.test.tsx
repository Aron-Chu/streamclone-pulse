/**
 * The Emotes page's map controls: the provider switch (All, Twitch, 7TV, BTTV, FFZ with counts; an empty one says
 * so and does nothing), the Provider / Pace colour switch (Pace off with a reason for a picked hour) and a picked
 * hour (range) that no window chip claims. The Hub passes none of the props and shows none of it.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HubActivityPoint } from '../src/lib/publicHub'
import { HubV5EmoteMap, type EmoteMapRange } from '../src/ui/components/hub/v5/HubV5EmoteMap'

vi.mock('../src/lib/prefetchHubBucketMoments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/prefetchHubBucketMoments')>()),
  requestHubBucketMoments: vi.fn(() => new Promise(() => {})),
}))

const MIN = 60_000
const BM = 6
const T0 = Date.UTC(2026, 9, 29, 12, 0)
const T1 = T0 + 239 * BM * MIN

/** A day of 6-minute intervals: KEKW (7TV) and Pog (Twitch) always, catJAM (BTTV) only in the first half; no FFZ. */
function points(): HubActivityPoint[] {
  return Array.from({ length: 240 }, (_, i) => ({
    t: T0 + i * BM * MIN,
    bucketComplete: i < 239,
    emotes: 1000,
    topEmotes: [
      { name: 'KEKW', provider: 'seventv', count: 100 },
      { name: 'Pog', provider: 'twitch', count: 40 },
      ...(i < 120 ? [{ name: 'catJAM', provider: 'bttv', count: 20 }] : []),
    ],
  })) as unknown as HubActivityPoint[]
}

function renderMap(props: { providerSplit?: boolean; range?: EmoteMapRange | null; onWindowPick?: () => void; points?: HubActivityPoint[] } = {}) {
  render(
    <MemoryRouter>
      <HubV5EmoteMap points={points()} bucketMinutes={BM} moments={[]} avatars={new Map()} nowMs={T1 + MIN} intervalWindow="24h" reflow {...props} />
    </MemoryRouter>,
  )
}

const providers = () => screen.getByRole('group', { name: 'Providers on the map' })
const colour = () => screen.getByRole('group', { name: 'Color' })
const pressed = (el: HTMLElement) => el.getAttribute('aria-pressed')

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('the provider switch', () => {
  it('lists every provider in order with its count, All pressed', () => {
    renderMap({ providerSplit: true })
    const buttons = within(providers()).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['All3', 'Twitch1, 1 emote', '7TV1, 1 emote', 'BTTV1, 1 emote', 'FFZ0, no FFZ emote made a top 10 in the last 24 h'])
    expect(pressed(buttons[0]!)).toBe('true')
    expect(buttons.slice(1).map(pressed)).toEqual(['false', 'false', 'false', 'false'])
  })

  it('shows one provider alone and says its shares are of all uses', () => {
    renderMap({ providerSplit: true })
    const bttv = within(providers()).getByRole('button', { name: /^BTTV/ })
    fireEvent.click(bttv)
    expect(pressed(bttv)).toBe('true')
    // one provider alone says its shares are of every emote use, on the meta line: no extra row above the map
    expect(document.querySelector('.hv5-em-meta')!.textContent).toBe('1 BTTV emote reached a top 10 · bigger means more uses · last 24 h')
    expect(document.querySelector('.hv5-emp-note')).toBeNull()
    expect(document.querySelector('.hv5-el-h')!.textContent).toMatch(/^Most used BTTV emotesuses counted · % of all counted uses · last 24 h/)
  })

  it('clears an incompatible provider when a search widens the window', () => {
    renderMap({ providerSplit: true })
    fireEvent.click(within(providers()).getByRole('button', { name: /^Twitch/ }))
    fireEvent.click(screen.getByText('30m'))
    const find = screen.getByLabelText('Find emote on the map')
    fireEvent.change(find, { target: { value: 'catJAM' } })
    fireEvent.keyDown(find, { key: 'Enter' })
    expect(pressed(within(providers()).getByRole('button', { name: /^All/ }))).toBe('true')
    expect(document.querySelector('.hv5-em-meta')!.textContent).toContain('last 24 h')
  })

  it('keeps an empty provider off, and says why', () => {
    renderMap({ providerSplit: true })
    const ffz = within(providers()).getByRole('button', { name: /^FFZ/ })
    expect(ffz.getAttribute('aria-disabled')).toBe('true')
    expect(ffz.getAttribute('title')).toBe('No FFZ emote made a top 10 in the last 24 h')
    fireEvent.click(ffz)
    expect(pressed(ffz)).toBe('false')
    expect(pressed(within(providers()).getByRole('button', { name: /^All/ }))).toBe('true')
  })

  it('names all four providers in the legend, with a share each', () => {
    renderMap({ providerSplit: true })
    const lg = document.querySelector('.hv5-em-lg')!
    expect([...lg.children].map((c) => c.getAttribute('data-field'))).toEqual(['twitch', 'seventv', 'bttv', 'ffz'])
    expect(lg.querySelector('[data-field="ffz"]')!.textContent).toBe('FFZ – not counted')
  })
})

describe('every emote on the map, in reach', () => {
  const many = () => points().map((p) => ({
    ...p,
    topEmotes: Array.from({ length: 23 }, (_, k) => ({ name: `Em${k}`, provider: k % 2 ? 'twitch' : 'seventv', count: 100 - k })),
  })) as HubActivityPoint[]
  const list = () => document.querySelector<HTMLOListElement>('.hv5-el-cols')!
  const names = () => [...list().querySelectorAll('button')].map((b) => /^#\d+ (\S+),/.exec(b.querySelector('.hv5-vh')!.textContent!)![1])

  it('lists all of them as rows on the Emotes page, so none needs its small tile', () => {
    renderMap({ providerSplit: true, points: many() })
    expect(names()).toHaveLength(10)
    const all = screen.getByRole('button', { name: 'Show all 23' })
    expect(all.getAttribute('aria-expanded')).toBe('false')
    expect(all.getAttribute('aria-controls')).toBe(list().id)
    fireEvent.click(all)
    expect(names()).toEqual(Array.from({ length: 23 }, (_, k) => `Em${k}`))
    expect(list().style.getPropertyValue('--hv5-el-rows')).toBe('12')
    // the last one, whose tile is the smallest, locks from its row
    fireEvent.click(within(list()).getByRole('button', { name: /^#23 Em22,/ }))
    expect(document.querySelector('.hv5-emotes')!.textContent).toContain('Em22')
  })

  it('goes back to the top 10', () => {
    renderMap({ providerSplit: true, points: many() })
    fireEvent.click(screen.getByRole('button', { name: 'Show all 23' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show top 10' }))
    expect(names()).toHaveLength(10)
  })

  it('has nothing to open for 10 or fewer, nor on the Hub', () => {
    renderMap({ providerSplit: true })
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
    cleanup()
    renderMap({ points: many() })
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
  })
})

describe('the color switch and a picked hour', () => {
  // an hour in the second half: no BTTV
  const hour: EmoteMapRange = { from: T0 + 150 * BM * MIN, to: T0 + 160 * BM * MIN, label: '3:00–4:00 PM' }

  it('starts on Provider', () => {
    renderMap({ providerSplit: true })
    const [prov, pace] = within(colour()).getAllByRole('button')
    expect(pressed(prov!)).toBe('true')
    expect(pressed(pace!)).toBe('false')
  })

  it('cuts the map to the hour: its label everywhere, no chip pressed, Pace off with its reason', () => {
    renderMap({ providerSplit: true, range: hour })
    expect(document.querySelector('.hv5-em-meta')!.textContent).toBe('2 emotes reached a top 10 · bigger means more uses · 3:00–4:00 PM')
    for (const chip of document.querySelectorAll('.hv5-em-rh .hv5-seg button')) expect(pressed(chip as HTMLElement)).toBe('false')
    const pace = within(colour()).getByRole('button', { name: 'Pace' })
    expect(pace.getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText('Pace is off while an hour is picked').id).toBe(pace.getAttribute('aria-describedby'))
    fireEvent.click(pace)
    expect(pressed(pace)).toBe('false')
    // BTTV has none in this hour
    expect(within(providers()).getByRole('button', { name: /^BTTV/ }).getAttribute('aria-disabled')).toBe('true')
  })

  it('lets go of the hour when a chip is picked, and tells the page', () => {
    const onWindowPick = vi.fn()
    renderMap({ providerSplit: true, range: hour, onWindowPick })
    const chip = screen.getByRole('button', { name: '1h' })
    fireEvent.click(chip)
    expect(onWindowPick).toHaveBeenCalledTimes(1)
    expect(pressed(chip)).toBe('true')
    expect(document.querySelector('.hv5-em-meta')!.textContent).not.toContain('3:00–4:00 PM')
  })
})

describe('the Hub', () => {
  it('has no provider switch, colour switch or split legend', () => {
    renderMap()
    expect(screen.queryByRole('group', { name: 'Providers on the map' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Color' })).toBeNull()
    expect(document.querySelector('.hv5-emotes')!.hasAttribute('data-split')).toBe(false)
    expect(document.querySelector('.hv5-emp-bar')).toBeNull()
  })
})

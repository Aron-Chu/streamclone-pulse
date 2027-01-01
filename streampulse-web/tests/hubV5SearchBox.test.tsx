import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HubLiveChannel } from '../src/lib/publicHub'
import type { ChannelLookup } from '../src/lib/channelLookup'

const lookup = vi.hoisted(() => ({
  lookupChannel: vi.fn(),
  readChannelLookup: vi.fn(),
}))
vi.mock('../src/lib/channelLookup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/channelLookup')>()),
  lookupChannel: lookup.lookupChannel,
  readChannelLookup: lookup.readChannelLookup,
}))

import { HUB_SEARCH_LABEL, HubV5SearchBox, LOOKUP_DELAY_MS } from '../src/ui/components/hub/v5/HubV5SearchBox'
import { HubV5SearchContext, createHubV5SearchStore, type HubV5SearchStore } from '../src/ui/components/hub/v5/hubV5SearchStore'

const live = (login: string, viewers: number, category = 'Just Chatting'): HubLiveChannel => ({
  login,
  displayName: login.toUpperCase(),
  viewers,
  category,
} as HubLiveChannel)

const LIVE = [live('shroud', 900, 'VALORANT'), live('pokimane', 700), live('summit1g', 500, 'Grand Theft Auto V')]
const GAMES = [{ name: 'Grand Theft Auto V', n: 12 }, { name: 'VALORANT', n: 1 }]
const EMOTES = [{ name: 'KEKW', provider: '7tv', uses: 90 }, { name: 'OMEGALUL', provider: 'bttv', uses: 40 }]

let where = ''
function Where() {
  const l = useLocation()
  where = `${l.pathname}${l.search}`
  return null
}

function renderBox(store: HubV5SearchStore = createHubV5SearchStore()) {
  render(
    <HubV5SearchContext.Provider value={store}>
      <MemoryRouter initialEntries={['/']}>
        <Where />
        <Routes>
          <Route path="*" element={<HubV5SearchBox live={LIVE} variant="hero" games={GAMES} emotes={EMOTES} />} />
        </Routes>
      </MemoryRouter>
    </HubV5SearchContext.Provider>,
  )
  const input = screen.getByRole('combobox', { name: HUB_SEARCH_LABEL })
  const list = document.querySelector<HTMLElement>('[role="listbox"]')!
  expect(list.getAttribute('aria-label')).toBe('Search suggestions')
  return { input, list, store }
}

const type = (input: HTMLElement, value: string) => {
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value } })
}

beforeEach(() => {
  lookup.lookupChannel.mockReset()
  lookup.readChannelLookup.mockReset()
  lookup.readChannelLookup.mockReturnValue(undefined)
  where = ''
})
afterEach(() => cleanup())

describe('HubV5SearchBox: one box that knows more (3A, 11-02)', () => {
  it('says what it searches, without promising every Twitch channel', () => {
    const { input } = renderBox()
    // Q1 (11-02): the field shows what it finds; its name keeps the verb
    expect(input.getAttribute('placeholder')).toBe('Streamers or games')
    expect(input.getAttribute('aria-label')).toBe('Search streamers or games')
    expect(document.body.textContent).not.toMatch(/any Twitch/i)
  })

  it('looks a login up once typing pauses, then shows the real row', async ({ onTestFinished }) => {
    // Keep the fixture in the same year without faking debounce timers.
    vi.useFakeTimers({ toFake: ['Date'] })
    onTestFinished(() => { vi.useRealTimers() })
    vi.setSystemTime(new Date('2026-11-02T12:00:00Z'))
    const answer: ChannelLookup = {
      state: 'recorded',
      login: 'xqc',
      profile: { displayName: 'xQc' },
      stream: { streamId: '42', startedAt: '2026-10-31T20:00:00Z', category: 'GTA V', ended: true },
    }
    lookup.lookupChannel.mockResolvedValue(answer)
    const { input, list } = renderBox()
    type(input, 'xq')
    type(input, 'xqc')
    const row = within(list).getByRole('option', { name: /Open analytics for xqc/ })
    expect(row.getAttribute('data-state')).toBe('pending')
    expect(lookup.lookupChannel).not.toHaveBeenCalled()
    await waitFor(() => expect(lookup.lookupChannel).toHaveBeenCalledTimes(1), { timeout: LOOKUP_DELAY_MS + 1000 })
    expect(lookup.lookupChannel).toHaveBeenCalledWith('xqc')
    const done = await within(list).findByRole('option', { name: /xQc/ })
    expect(done.getAttribute('data-state')).toBe('recorded')
    expect(done.textContent).toMatch(/last streamed Oct 31 · GTA V/)
    expect(done.getAttribute('href')).toBe('/analytics/xqc/42')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(where).toBe('/analytics/xqc/42')
  })

  it('says "can’t check right now" when the read fails, and still opens the login', async () => {
    lookup.lookupChannel.mockResolvedValue({ state: 'unknown', login: 'zzzqqqxx1' } satisfies ChannelLookup)
    const { input, list } = renderBox()
    type(input, 'zzzqqqxx1')
    const row = await within(list).findByRole('option', { name: /Can’t check right now/ }, { timeout: LOOKUP_DELAY_MS + 1000 })
    expect(row.getAttribute('data-state')).toBe('unknown')
    expect(row.textContent).not.toMatch(/doesn.t exist|no such/i)
    expect(row.getAttribute('href')).toBe('/analytics/zzzqqqxx1')
  })

  it('shows a kept answer at once', () => {
    lookup.readChannelLookup.mockReturnValue({ state: 'unrecorded', login: 'newbie', profile: null } satisfies ChannelLookup)
    const { input, list } = renderBox()
    type(input, 'newbie')
    expect(within(list).getByRole('option', { name: /Not recorded yet/ })).toBeTruthy()
    expect(lookup.lookupChannel).not.toHaveBeenCalled()
  })

  it('lists games live now and emotes under their own headings, as links off the hub', () => {
    const { input, list } = renderBox()
    type(input, 'gr')
    const game = within(list).getByRole('option', { name: /Grand Theft Auto V/ })
    expect(game.getAttribute('data-kind')).toBe('game')
    expect(game.textContent).toMatch(/12 channels live/)
    expect(game.getAttribute('href')).toBe('/analytics?game=Grand%20Theft%20Auto%20V')
    expect(list.textContent).toMatch(/Games live now/)
    type(input, 'KEK')
    const emote = within(list).getByRole('option', { name: /KEKW/ })
    expect(emote.getAttribute('data-kind')).toBe('emote')
    expect(emote.textContent).toMatch(/7TV/)
    expect(emote.getAttribute('href')).toBe('/analytics?emote=KEKW')
    expect(list.textContent).toMatch(/Emotes/)
  })

  it('on the hub, a game pick sets the filter in place and an emote pick finds it on the map', () => {
    const store = createHubV5SearchStore()
    const game = vi.fn()
    const emote = vi.fn()
    store.actions.game = game
    store.actions.emote = emote
    const { input, list } = renderBox(store)
    type(input, 'valo')
    // "valo" could be a login too: its row, then the game
    const options = within(list).getAllByRole('option')
    expect(options.map((o) => o.getAttribute('data-kind'))).toEqual(['login', 'game'])
    fireEvent.click(within(list).getByRole('option', { name: /VALORANT/ }))
    expect(game).toHaveBeenCalledWith('VALORANT')
    expect(where).toBe('/')
    expect(store.get().value).toBe('')
    type(input, 'omega')
    const kinds = within(list).getAllByRole('option').map((o) => o.getAttribute('data-kind'))
    expect(kinds).toEqual(['login', 'emote'])
    // the login's row is highlighted already (nothing else starts with the word), so one step down is the emote
    expect(within(list).getAllByRole('option')[0]!.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(emote).toHaveBeenCalledWith('OMEGALUL')
    expect(where).toBe('/')
  })

  it('Enter on part of a name opens the live channel it starts, once the typed name is known to have no records', async () => {
    let answer: (value: ChannelLookup) => void = () => {}
    lookup.lookupChannel.mockReturnValue(new Promise<ChannelLookup>((done) => { answer = done }))
    const { input } = renderBox()
    type(input, 'poki')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(where).toBe('/')
    answer({ state: 'unrecorded', login: 'poki', profile: null } as ChannelLookup)
    await waitFor(() => expect(where).toBe('/analytics/pokimane'))
  })

  it.each([
    ['recorded', '/analytics/poki/42'],
    ['unknown', '/analytics/poki'],
  ] as const)('Enter keeps the typed name when its lookup says %s, and never swaps in the live one', async (state, to) => {
    lookup.lookupChannel.mockResolvedValue({
      state, login: 'poki', profile: {}, stream: { streamId: '42', startedAt: '2026-10-31T20:00:00Z', ended: true },
    } as ChannelLookup)
    const { input } = renderBox()
    type(input, 'poki')
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(where).toBe(to))
  })

  it('typing on drops the name Enter was checking', async () => {
    let answer: (value: ChannelLookup) => void = () => {}
    lookup.lookupChannel.mockReturnValueOnce(new Promise<ChannelLookup>((done) => { answer = done })).mockReturnValue(new Promise(() => {}))
    const { input } = renderBox()
    type(input, 'poki')
    fireEvent.keyDown(input, { key: 'Enter' })
    type(input, 'pokim')
    answer({ state: 'unrecorded', login: 'poki', profile: null } as ChannelLookup)
    await new Promise((done) => setTimeout(done, 20))
    expect(where).toBe('/')
  })

  it('Enter on text no login can be opens the first game', () => {
    const { input } = renderBox()
    type(input, 'grand theft')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(where).toBe('/analytics?game=Grand%20Theft%20Auto%20V')
  })

  it('says nothing matches when the text is no login, game or emote', () => {
    const { input, list } = renderBox()
    type(input, 'just chatting!!')
    expect(within(list).queryAllByRole('option')).toHaveLength(0)
    expect(list.textContent).toBe('No channel, game or emote matches “just chatting!!”. Try the name in their Twitch link.')
  })
})

describe('HubV5SearchBox: the list above a phone keyboard (K1, 11-02)', () => {
  const viewport = (height: number) => Object.assign(new EventTarget(), { height, offsetTop: 0, scale: 1 })
  afterEach(() => {
    Reflect.deleteProperty(window, 'visualViewport')
  })

  it('ends 8 px above the keyboard while open, follows it, and leaves the list alone once closed', () => {
    const vv = viewport(window.innerHeight)
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv })
    const { input, list } = renderBox()
    list.getBoundingClientRect = () => ({ top: 300 }) as DOMRect
    const room = () => list.style.getPropertyValue('--hv5-sugg-room')
    fireEvent.focus(input)
    expect(list.hidden).toBe(false)
    // keyboard closed: the stylesheet's own limits
    expect(room()).toBe('')
    // a keyboard over the lower part: 500 visible, the list starts at 300
    vv.height = 500
    vv.dispatchEvent(new Event('resize'))
    expect(room()).toBe('192px')
    // the visual viewport scrolled 40 px down the page: the offset is not added, as iPhone Safari measures the list
    // from the visual viewport (real phones, 11-03: 223 px of offset put the front page's list under the keyboard)
    vv.offsetTop = 40
    vv.dispatchEvent(new Event('scroll'))
    expect(room()).toBe('192px')
    // the iPhone reading: 435.66 visible, offset 223.34, list at 251.56 → the 176 px above the keyboard, not 399
    list.getBoundingClientRect = () => ({ top: 251.5625 }) as DOMRect
    vv.height = 435.65625
    vv.offsetTop = 223.34375
    vv.dispatchEvent(new Event('scroll'))
    expect(room()).toBe('176px')
    list.getBoundingClientRect = () => ({ top: 300 }) as DOMRect
    // never shorter than 120 px
    vv.offsetTop = 0
    vv.height = 380
    vv.dispatchEvent(new Event('resize'))
    expect(room()).toBe('120px')
    // the keyboard goes: the limit goes with it
    vv.height = window.innerHeight
    vv.dispatchEvent(new Event('resize'))
    expect(room()).toBe('')
    // closed, the box stops listening
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(list.hidden).toBe(true)
    vv.height = 500
    vv.dispatchEvent(new Event('resize'))
    expect(room()).toBe('')
  })

  it('Escape closes the list, then clears the words, then leaves the cursor in the field', () => {
    const { input, list } = renderBox()
    input.focus()
    type(input, 'shr')
    expect(list.hidden).toBe(false)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(list.hidden).toBe(true)
    expect(input).toHaveProperty('value', 'shr')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveProperty('value', '')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(document.activeElement).toBe(input)
  })

  it('sets nothing where there is no visual viewport', () => {
    const { input, list } = renderBox()
    fireEvent.focus(input)
    expect(list.style.getPropertyValue('--hv5-sugg-room')).toBe('')
  })

  it('caps the hero, front page and dock lists by the room', () => {
    const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')
    const hub = read('src/ui/components/hub/v5/hub-v5.css')
    expect(hub).toMatch(/\n\.hv5-sugg \{[^}]*max-height: min\(72vh, 640px, var\(--hv5-sugg-room, 640px\)\);/)
    expect(hub).toMatch(/\.hv5-dock \.hv5-sugg \{ max-height: min\(calc\(100dvh - 200px\), var\(--hv5-sugg-room, 100dvh\)\);/)
    expect(read('src/ui/components/landing/landing.css')).toMatch(/:is\(\.sl-search, \.sl-dock\) \.hv5-sugg \{[^}]*max-height: min\(72vh, 640px, var\(--hv5-sugg-room, 640px\)\);/)
  })
})

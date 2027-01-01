/**
 * What Enter opens is what the list highlights, for a typed name, part of one, a pasted link and a slow or failed
 * answer; and an Enter that has to wait goes once or not at all.
 */
import { StrictMode, useEffect } from 'react'
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HubLiveChannel } from '../src/lib/publicHub'
import type { ChannelLookup } from '../src/lib/channelLookup'

const lookup = vi.hoisted(() => ({ lookupChannel: vi.fn(), readChannelLookup: vi.fn() }))
vi.mock('../src/lib/channelLookup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/channelLookup')>()),
  lookupChannel: lookup.lookupChannel,
  readChannelLookup: lookup.readChannelLookup,
}))

import { HUB_SEARCH_LABEL, HubV5SearchBox } from '../src/ui/components/hub/v5/HubV5SearchBox'
import { searchListState, type SearchListState } from '../src/ui/components/hub/v5/hubSearchChoice'
import { HubV5SearchContext, createHubV5SearchStore } from '../src/ui/components/hub/v5/hubV5SearchStore'
import { earlySearchIdle, takeEarlySearch, watchEarlySearch } from '../src/lib/earlySearch'

const channel = (login: string, viewers: number, displayName = login) => ({ login, displayName, viewers, category: 'Chess' } as HubLiveChannel)
const LIVE = [channel('theharbor', 9000), channel('harborlight', 700, 'Harbor Light'), channel('harbortown', 500), channel('zed', 10)]
const GAMES = [{ name: 'Hades', n: 3 }]
const EMOTES = [{ name: 'HUH', provider: '7tv', uses: 40 }]

let where = ''
let moves: string[] = []
let go: (to: string) => void = () => {}
function Where() {
  const { pathname, search } = useLocation()
  go = useNavigate()
  useEffect(() => {
    where = pathname + search
    moves.push(where)
  }, [pathname, search])
  return null
}

function Box({ live = LIVE, list = 'ready' }: { live?: HubLiveChannel[]; list?: SearchListState }) {
  return <HubV5SearchBox live={live} variant="hero" games={GAMES} emotes={EMOTES} list={list} />
}
function show(props: Parameters<typeof Box>[0] = {}, strict = false) {
  const store = createHubV5SearchStore()
  const page = (p: Parameters<typeof Box>[0]) => {
    const tree = (
      <HubV5SearchContext.Provider value={store}>
        <MemoryRouter initialEntries={['/here']}><Where /><Box {...p} /></MemoryRouter>
      </HubV5SearchContext.Provider>
    )
    return strict ? <StrictMode>{tree}</StrictMode> : tree
  }
  const view = render(page(props))
  const input = screen.getByRole<HTMLInputElement>('combobox', { name: HUB_SEARCH_LABEL })
  return { input, update: (p: Parameters<typeof Box>[0]) => view.rerender(page(p)) }
}
const type = (input: HTMLElement, value: string) => {
  act(() => input.focus())
  fireEvent.change(input, { target: { value } })
}
const enter = (input: HTMLElement) => fireEvent.keyDown(input, { key: 'Enter' })
/** The highlighted row, by where it goes. Fails when the field names another row than the one marked. */
function highlighted(input: HTMLElement): string | null {
  const marked = document.querySelectorAll('[role="option"][aria-selected="true"]')
  expect(marked.length).toBeLessThan(2)
  expect(input.getAttribute('aria-activedescendant')).toBe(marked[0]?.id ?? null)
  expect(marked[0]?.querySelector('.hv5-sg-go')?.textContent).toBe(marked[0] ? 'Enter' : undefined)
  return marked[0]?.getAttribute('href') ?? null
}
function answers() {
  const done = new Map<string, (answer: ChannelLookup) => void>()
  lookup.lookupChannel.mockImplementation((login: string) => new Promise((resolve) => done.set(login, resolve)))
  return (login: string, state: 'recorded' | 'unrecorded' | 'unknown') => act(async () => {
    const stream = state === 'recorded' ? { streamId: '42', startedAt: '2026-10-31T20:00:00Z', ended: true } : undefined
    done.get(login)!({ state, login, profile: null, stream } as ChannelLookup)
  })
}
const settle = () => act(() => new Promise<void>((done) => { setTimeout(done, 30) }))

beforeEach(() => {
  lookup.lookupChannel.mockReset().mockReturnValue(new Promise(() => {}))
  lookup.readChannelLookup.mockReset().mockReturnValue(undefined)
  moves = []
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  takeEarlySearch()
  window.history.replaceState(null, '', '/')
})

describe('the highlighted row is the one Enter opens', () => {
  it.each([
    ['one letter', 'h', '/analytics/harborlight'],
    ['the exact name', 'harborlight', '/analytics/harborlight'],
    ['the exact name in capitals, with an @', '@HarborLight', '/analytics/harborlight'],
    ['a pasted link', 'https://www.twitch.tv/harborlight?tt=1', '/analytics/harborlight'],
    ['a display name with a space', 'harbor light', '/analytics/harborlight'],
    ['a name no row could stand in for', 'nobody_here', '/analytics/nobody_here'],
    ['a game typed in full', 'hades', null],
  ])('%s', (_, words, to) => {
    const { input } = show()
    type(input, words)
    const row = highlighted(input)
    expect(row).toBe(to)
    enter(input)
    expect(where).toBe(to ?? '/here')
  })

  it('part of a name waits for its lookup with no row marked, then takes the busiest name it starts', async () => {
    const answer = answers()
    const { input } = show()
    type(input, 'harb')
    expect(highlighted(input)).toBeNull()
    expect(screen.getByRole('option', { name: /harb.*Checking/ })).toBeTruthy()
    enter(input)
    expect(where).toBe('/here')
    expect(screen.getByRole('status').textContent).toBe('Finding “harb”…')
    await settle() // asked at once, not after the typing pause
    expect(lookup.lookupChannel).toHaveBeenCalledWith('harb')
    await answer('harb', 'unrecorded')
    expect(moves).toEqual(['/here', '/analytics/harborlight'])
  })

  it('the row marked after the lookup is the one Enter then opens', async () => {
    lookup.readChannelLookup.mockReturnValue({ state: 'recorded', login: 'harb', profile: null, stream: { streamId: '42', startedAt: '2026-10-31T20:00:00Z', ended: true } })
    const { input } = show()
    type(input, 'harb')
    expect(highlighted(input)).toBe('/analytics/harb/42')
    enter(input)
    expect(moves).toEqual(['/here', '/analytics/harb/42'])
  })

  it('text no login can be, matching nothing, says so and is ready to be typed over', () => {
    const { input } = show()
    type(input, '!!??')
    expect(highlighted(input)).toBeNull()
    enter(input)
    expect(moves).toEqual(['/here'])
    expect(screen.getByRole('status').textContent).toBe('No channel, game or emote matches “!!??”. Try the name in their Twitch link.')
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 4])
  })

  it('the arrows and the pointer move the one highlight; typing gives it back', () => {
    const { input } = show()
    type(input, 'harborlight')
    type(input, 'h')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(highlighted(input)).toBe('/analytics/harbortown')
    const row = screen.getByRole('option', { name: /theharbor/ })
    const move = createEvent.pointerMove(row)
    for (const [key, value] of Object.entries({ pointerType: 'mouse', movementX: 2, movementY: 0 })) Object.defineProperty(move, key, { value })
    fireEvent(row, move)
    expect(highlighted(input)).toBe('/analytics/theharbor')
    type(input, 'ha')
    type(input, 'h')
    expect(highlighted(input)).toBe('/analytics/harborlight')
  })

  it('names the login where the display name is another word', () => {
    const { input } = show()
    type(input, 'harborlight')
    expect(screen.getByRole('option', { name: /Harbor Light/ }).textContent).toContain('@harborlight')
    type(input, 'zed')
    expect(screen.getByRole('option', { name: /zed/ }).textContent).not.toContain('@')
  })
})

describe('a name typed another way', () => {
  it.each([
    ['spaces', 'the harbor', '/analytics/theharbor'],
    ['dots', 'harbor.light', '/analytics/harborlight'],
    ['underscores', 'harbor_town', '/analytics/harbortown'],
    ['a channel with a recap that is not live', 'kai cenat', '/analytics/kaicenat'],
    ['the name people know it by', 'asmongold', '/analytics/zackrawrr/319604372055'],
  ])('finds it past %s', async (_, words, to) => {
    lookup.readChannelLookup.mockImplementation((login: string) => ({ state: 'unrecorded', login, profile: null }))
    const { input } = show()
    type(input, words)
    expect(highlighted(input)).toBe(to)
    enter(input)
    expect(where).toBe(to)
  })

  it('takes a missing underscore only once nobody recorded goes by the name as typed', async () => {
    const answer = answers()
    const { input } = show()
    type(input, 'caseoh')
    expect(screen.getByRole('option', { name: /CaseOh.*@caseoh_ · Stream recap/ })).toBeTruthy()
    enter(input)
    expect(where).toBe('/here')
    await settle()
    await answer('caseoh', 'unrecorded')
    expect(moves).toEqual(['/here', '/analytics/caseoh_'])
  })

  it('looks a spaced name up run together when nothing else matches', () => {
    const { input } = show()
    type(input, 'nobody here')
    expect(highlighted(input)).toBe('/analytics/nobodyhere')
    enter(input)
    expect(where).toBe('/analytics/nobodyhere')
  })

  it('offers the nearest names for a typo, and never swaps one in for what was typed', () => {
    lookup.readChannelLookup.mockImplementation((login: string) => ({ state: 'unrecorded', login, profile: null }))
    const { input } = show()
    type(input, 'habrorlight')
    const list = document.querySelector('[role="listbox"]')!
    expect(list.textContent).toContain('Did you mean')
    expect(screen.getAllByRole('option').map((row) => row.getAttribute('href'))).toEqual(['/analytics/habrorlight', '/analytics/harborlight'])
    expect(highlighted(input)).toBe('/analytics/habrorlight')
    type(input, 'kai cennat')
    expect(screen.getByRole('option', { name: /Kai Cenat/ }).getAttribute('href')).toBe('/analytics/kaicenat')
    type(input, 'nothingclose')
    expect(list.textContent).not.toContain('Did you mean')
  })
})

describe('the live list still loading, failed or replaced', () => {
  it('waits for the list, then opens the row it brings, once', async () => {
    const answer = answers()
    const { input, update } = show({ live: [], list: 'loading' })
    type(input, 'harb')
    expect(document.querySelector('[role="listbox"]')!.textContent).toContain('Loading live channels…')
    expect(document.body.textContent).not.toContain('Nothing live')
    enter(input)
    enter(input)
    await settle()
    await answer('harb', 'unrecorded')
    expect(where).toBe('/here')
    update({ live: LIVE, list: 'ready' })
    update({ live: [...LIVE], list: 'ready' })
    await settle()
    expect(moves).toEqual(['/here', '/analytics/harborlight'])
  })

  it('opens the typed name when neither the list nor the lookup answers', async () => {
    const answer = answers()
    const { input, update } = show({ live: [], list: 'loading' })
    type(input, 'harborlight')
    enter(input)
    await settle()
    update({ live: [], list: 'failed' })
    await answer('harborlight', 'unknown')
    expect(moves).toEqual(['/here', '/analytics/harborlight'])
  })

  it('says the list is not loading rather than that nothing matches', () => {
    const { input } = show({ live: [], list: 'failed' })
    type(input, 'x!')
    expect(screen.getByRole('status').textContent).toMatch(/aren’t loading right now/)
  })

  it('keeps the chosen row when a refresh reorders the list', () => {
    const { input, update } = show()
    type(input, 'h')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(highlighted(input)).toBe('/analytics/harbortown')
    update({ live: [channel('harbortown', 99_000), channel('harborlight', 1), channel('harborside', 5)] })
    expect(highlighted(input)).toBe('/analytics/harbortown')
  })

  it('a late answer for an earlier name changes nothing', async () => {
    const answer = answers()
    const { input } = show()
    type(input, 'harb')
    enter(input)
    await settle()
    type(input, 'zedd')
    enter(input)
    await settle()
    await answer('harb', 'unrecorded')
    expect(where).toBe('/analytics/zedd') // no live name starts with "zedd": opened at once
    expect(moves).toEqual(['/here', '/analytics/zedd'])
  })

  it('reads the list state off the hub read', () => {
    const hub = { data: null, loadSource: null, loading: true, hubReadPending: true, hubReadLate: false }
    expect(searchListState(hub)).toBe('loading')
    expect(searchListState({ ...hub, hubReadLate: true })).toBe('failed')
    expect(searchListState({ ...hub, loading: false, hubReadPending: false })).toBe('failed')
    expect(searchListState({ ...hub, data: {}, loadSource: 'stats-fallback' })).toBe('loading')
    expect(searchListState({ ...hub, data: {}, loadSource: 'full' })).toBe('ready')
  })

  it('takes a saved copy for a list only when it kept the channels', () => {
    const saved = { loadSource: 'cache', loading: false, hubReadPending: true, hubReadLate: false }
    expect(searchListState({ ...saved, data: { liveChannels: LIVE } })).toBe('ready')
    // The front page saves its tickers without them: on a return visit the live read still decides.
    for (const data of [{}, { liveChannels: [] }]) {
      expect(searchListState({ ...saved, data })).toBe('loading')
      expect(searchListState({ ...saved, data, hubReadLate: true })).toBe('failed')
      expect(searchListState({ ...saved, data, hubReadPending: false })).toBe('failed')
    }
  })
})

describe('a name the site has a page for', () => {
  const page = () => screen.queryByRole('option', { name: /Open the .* page/ })
  it('opens the page and says so, once no recording goes by that name', async () => {
    const answer = answers()
    const { input } = show()
    type(input, 'moments')
    expect(screen.queryByRole('option', { name: /Open analytics for/ })).toBeNull()
    expect(page()?.textContent).toContain('Open the Moments page')
    expect(highlighted(input)).toBeNull()
    enter(input)
    await settle()
    await answer('moments', 'unrecorded')
    expect(moves).toEqual(['/here', '/analytics/moments'])
  })

  it('opens the channel’s recorded stream when there is one', () => {
    lookup.readChannelLookup.mockReturnValue({ state: 'recorded', login: 'moments', profile: null, stream: { streamId: '42', startedAt: '2026-10-31T20:00:00Z', ended: true } })
    const { input } = show()
    type(input, 'moments')
    expect(page()).toBeTruthy()
    expect(highlighted(input)).toBe('/analytics/moments/42')
  })

  it('opens a live channel by its stream, never by the bare name', () => {
    const live = { ...channel('moments', 50), streamId: '77' }
    const { input, update } = show({ live: [live] })
    type(input, 'moments')
    expect(highlighted(input)).toBe('/analytics/moments/77')
    update({ live: [channel('moments', 50)] })
    expect([...document.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual([expect.stringContaining('Open the Moments page')])
  })

  it.each(['streams', 'explore', 'clips', 'newsroom'])('says that %s can’t open as a channel, live or not', (name) => {
    const { input, update } = show()
    type(input, name)
    const said = `“${name}” is also a page name here, so it can’t open as a channel.`
    expect(screen.getByRole('status').textContent).toBe(said)
    expect(screen.queryAllByRole('option')).toEqual([])
    enter(input)
    update({ live: [channel(name, 9)] })
    expect(screen.queryAllByRole('option')).toEqual([])
    expect(screen.getByRole('status').textContent).toBe(said)
    expect(moves).toEqual(['/here'])
  })

  it('leaves longer names alone', () => {
    const { input } = show({ live: [channel('momentsofjoy', 9)] })
    type(input, 'momentsofjoy')
    expect(highlighted(input)).toBe('/analytics/momentsofjoy')
    expect(page()).toBeNull()
  })
})

describe('an Enter that is waiting is dropped when the reader moves on', () => {
  it.each<[string, (input: HTMLInputElement) => void]>([
    ['Escape', (input) => fireEvent.keyDown(input, { key: 'Escape' })],
    ['typing on', (input) => fireEvent.change(input, { target: { value: 'harbo' } })],
    ['leaving the box', () => act(() => { document.body.appendChild(document.createElement('button')).focus() })],
    ['another page', () => act(() => go('/elsewhere'))],
    ['an arrow key', (input) => fireEvent.keyDown(input, { key: 'ArrowDown' })],
  ])('%s', async (_, move) => {
    const answer = answers()
    const { input } = show()
    type(input, 'harb')
    enter(input)
    await settle()
    move(input)
    await answer('harb', 'unrecorded')
    await settle()
    expect(moves.filter((m) => m.startsWith('/analytics'))).toEqual([])
  })

  it('stays when only the window lost focus', async () => {
    const answer = answers()
    const { input } = show()
    type(input, 'harb')
    enter(input)
    await settle()
    fireEvent.blur(input) // the field is still the page's active element
    await answer('harb', 'unrecorded')
    expect(where).toBe('/analytics/harborlight')
  })
})

describe('keys and presses that are not an Enter on a row', () => {
  it('leaves Enter to an input method that is putting a word together', () => {
    const { input } = show()
    type(input, 'harborlight')
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
    expect(moves).toEqual(['/here'])
  })

  it('keeps the list under a slow press, so the click still lands', async () => {
    const { input } = show()
    type(input, 'h')
    const row = screen.getByRole('option', { name: /harbortown/ })
    expect(fireEvent.mouseDown(row)).toBe(false) // the field keeps the cursor
    await act(() => new Promise<void>((done) => { setTimeout(done, 250) }))
    expect(document.querySelector<HTMLElement>('[role="listbox"]')!.hidden).toBe(false)
    fireEvent.click(row)
    expect(moves).toEqual(['/here', '/analytics/harbortown'])
  })

  it('the Search button does what Enter does', () => {
    const { input } = show()
    type(input, 'h')
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(moves).toEqual(['/here', '/analytics/harborlight'])
  })
})

describe('words typed into the prerendered box', () => {
  function prerendered(value = '', path = '/') {
    window.history.replaceState(null, '', path)
    const root = document.createElement('div')
    root.id = 'root'
    root.innerHTML = '<form data-search="hero" action="/analytics"><input role="combobox" name="q"><button type="submit">Search</button></form>'
    document.body.append(root)
    const input = root.querySelector('input')!
    if (value) {
      input.focus()
      input.value = value
    }
    watchEarlySearch(root)
    return { root, input, form: root.querySelector('form')! }
  }

  it.each([false, true])('move to the app’s box with the cursor where it was (strict: %s)', (strict) => {
    const { root, input: early } = prerendered('harb')
    early.setSelectionRange(1, 3, 'backward')
    root.remove()
    const { input } = show({}, strict)
    expect(input.value).toBe('harb')
    expect(document.activeElement).toBe(input)
    expect([input.selectionStart, input.selectionEnd, input.selectionDirection]).toEqual([1, 3, 'backward'])
    expect(where).toBe('/here')
  })

  it.each([false, true])('an Enter there opens its row once the list is in, once (strict: %s)', async (strict) => {
    const { root, form } = prerendered('harborlight')
    expect(fireEvent.submit(form)).toBe(false) // no page load
    root.remove()
    const { update } = show({ live: [], list: 'loading' }, strict)
    expect(where).toBe('/here')
    update({ live: LIVE, list: 'ready' })
    await waitFor(() => expect(where).toBe('/analytics/harborlight'))
    expect(moves.filter((m) => m !== '/here')).toEqual(['/analytics/harborlight'])
  })

  it('an Enter followed by more typing, Escape or leaving is dropped', () => {
    for (const drop of ['input', 'Escape', 'focus'] as const) {
      const { root, input, form } = prerendered('harborlight')
      fireEvent.submit(form)
      if (drop === 'input') fireEvent.input(input, { target: { value: 'harborlights' } })
      if (drop === 'Escape') fireEvent.keyDown(input, { key: 'Escape' })
      if (drop === 'focus') document.body.appendChild(document.createElement('button')).focus()
      expect(takeEarlySearch(), drop).toMatchObject({ submitted: false, focused: drop !== 'focus' })
      root.remove()
    }
  })

  it('leaves the cursor alone when the reader has put it somewhere else', () => {
    const { root } = prerendered('harb')
    root.remove()
    const other = document.body.appendChild(document.createElement('button'))
    other.focus()
    const { input } = show()
    expect(input.value).toBe('harb')
    expect(document.activeElement).toBe(other)
  })

  it('takes ?q= off the Hub’s address and searches for it, and leaves other pages’ addresses alone', () => {
    prerendered('', '/analytics?q=harborlight&window=1h')
    expect(window.location.search).toBe('?window=1h')
    expect(takeEarlySearch()).toMatchObject({ value: 'harborlight', submitted: true })
    expect(takeEarlySearch()).toBeNull()
    prerendered('', '/moments?q=zed')
    expect(window.location.search).toBe('?q=zed')
    expect(takeEarlySearch()).toBeNull()
  })

  it('does nothing on a page nobody typed on', () => {
    prerendered()
    expect(takeEarlySearch()).toBeNull()
  })

  it('go in as typing, so Ctrl+Z can take them back out', () => {
    const { root } = prerendered('harb')
    root.remove()
    const typed = vi.fn((_: string, __: boolean, text: string) => {
      (document.activeElement as HTMLInputElement).value = text
      return true
    })
    Object.defineProperty(document, 'execCommand', { value: typed, configurable: true })
    try {
      const { input } = show()
      expect(input.value).toBe('harb')
      expect(typed).toHaveBeenCalledExactlyOnceWith('insertText', false, 'harb')
    } finally {
      Reflect.deleteProperty(document, 'execCommand')
    }
  })

  describe('with a word an input method is still putting together', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })
    /** Whether the app may take the page over yet. */
    async function ready(after: number, wait: { done: boolean }) {
      await vi.advanceTimersByTimeAsync(after)
      return wait.done
    }
    const waiting = () => {
      const wait = { done: false }
      void earlySearchIdle().then(() => { wait.done = true })
      return wait
    }

    it('waits for the word, for as long as it takes', async () => {
      const { form } = prerendered('h')
      fireEvent.compositionStart(form)
      const wait = waiting()
      expect(await ready(10_000, wait)).toBe(false)
      fireEvent.compositionEnd(form)
      expect(await ready(50, wait)).toBe(true)
    })

    it('waits for one begun before the script, once a key says it goes on', async () => {
      const { input } = prerendered('にほ')
      const wait = waiting()
      expect(await ready(2000, wait)).toBe(false)
      fireEvent.keyDown(input, { key: 'Process', isComposing: true })
      expect(await ready(10_000, wait)).toBe(false)
      fireEvent.compositionEnd(input)
      expect(await ready(50, wait)).toBe(true)
    })

    it('holds the page for three seconds at most when nothing more is heard, and not at all for plain words', async () => {
      prerendered('にほん')
      const wait = waiting()
      expect(await ready(2900, wait)).toBe(false)
      expect(await ready(200, wait)).toBe(true)
      document.body.replaceChildren()
      prerendered('harb')
      expect(await ready(0, waiting())).toBe(true)
    })
  })
})

// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TWITCH_FOLLOWS_KEY, TWITCH_FOLLOWS_STATE_KEY } from '../src/shared/twitchFollows.ts'
import { YOUR_STREAMERS_HIDDEN_KEY, YOUR_STREAMERS_KEY, type StreamerRow } from '../src/shared/yourStreamers.ts'
import { Streamers } from '../src/ui/topSlot/Streamers.tsx'

// Your streamers with Twitch follows (board widget-ideas ★T1 with ★U1). The
// worker is a mock: every channel and answer here is a test sample.

const bridge = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: bridge.send }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const MIN = 60_000
const onTab = vi.fn()

describe('Your streamers with Twitch follows', () => {
  let host: HTMLDivElement
  let view: Root
  let sync: Record<string, unknown>
  let local: Record<string, unknown>
  let listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>

  const area = (store: Record<string, unknown>, name: 'sync' | 'local') => ({
    get: vi.fn(async (key: string) => ({ [key]: store[key] })),
    set: vi.fn(async (items: Record<string, unknown>) => {
      const changes = Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { oldValue: store[key], newValue }]))
      Object.assign(store, items)
      for (const listener of listeners) listener(changes, name)
    }),
  })

  const stubChrome = (list: string[], flag?: 'on' | 'ended', hidden: string[] = []): void => {
    sync = { [YOUR_STREAMERS_KEY]: list }
    local = { [TWITCH_FOLLOWS_STATE_KEY]: flag, [YOUR_STREAMERS_HIDDEN_KEY]: hidden }
    listeners = []
    vi.stubGlobal('chrome', {
      storage: {
        sync: area(sync, 'sync'),
        local: area(local, 'local'),
        onChanged: {
          addListener: (listener: (typeof listeners)[number]) => listeners.push(listener),
          removeListener: (listener: (typeof listeners)[number]) => { listeners = listeners.filter(item => item !== listener) },
        },
      },
    })
  }

  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve() })
  }
  const draw = async (chat?: string): Promise<void> => {
    host = document.createElement('div')
    document.body.append(host)
    view = createRoot(host)
    await act(async () => {
      view.render(<div className="pulse-top"><Streamers chat={chat} tab="following" onTab={onTab} editing={false} box={face => <div className="pulse-top-box">{face}</div>} /></div>)
    })
    await flush()
  }
  /** The tab's rows, and the figure on its right: a button that opens the card once who is live is known. */
  const panel = () => host.querySelector<HTMLElement>('.pulse-ac-p')!
  const right = () => host.querySelector<HTMLElement>('.pulse-ac-r')!
  const rightButton = () => host.querySelector<HTMLButtonElement>('.pulse-ac-r button')!
  const names = () => [...panel().querySelectorAll('.pulse-ac-row .pulse-ac-nm')].map(el => el.textContent)
  const card = () => host.querySelector<HTMLElement>('.pulse-st-card')
  const click = async (el: Element | null | undefined): Promise<void> => {
    await act(async () => { (el as HTMLElement).click() })
    await flush()
  }
  const button = (label: string) => [...host.querySelectorAll('button')].find(item => item.textContent === label)
  const asked = () => bridge.send.mock.calls.map(([request]) => request)
  /** The worker writes the flag beside the token; every tab hears it. */
  const flagFromWorker = async (flag: 'on' | 'ended' | undefined): Promise<void> => {
    await act(async () => {
      local[TWITCH_FOLLOWS_STATE_KEY] = flag
      for (const listener of listeners) listener({ [TWITCH_FOLLOWS_STATE_KEY]: { newValue: flag } }, 'local')
    })
    await flush()
  }

  const started = Date.now() - (2 * 60 + 5) * MIN
  const follows: StreamerRow[] = [
    { login: 'caedrel', name: 'Caedrel', category: 'League of Legends', viewers: 41_200, startedAt: started, moment: { label: 'Chat spike', at: Date.now() - 4 * MIN } },
    { login: 'tarik', name: 'tarik', category: 'VALORANT', viewers: 18_000, added: true },
    { login: 'shroud', name: 'shroud', category: 'VALORANT', viewers: 9_000, startedAt: started },
  ]

  afterEach(() => {
    act(() => view?.unmount())
    host?.remove()
    bridge.send.mockReset()
    vi.unstubAllGlobals()
  })

  it('looks as it does today when not connected, and offers Connect in the card', async () => {
    stubChrome(['tarik'])
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [{ login: 'tarik', name: 'tarik', category: 'VALORANT', viewers: 18_000 }], follows: { state: 'off' } })
    await draw()
    expect(names()).toEqual(['tarik'])
    expect(panel().querySelector('.pulse-ac-row')!.textContent).toBe('TtarikVALORANT18Kviewers')
    expect(right().textContent).toBe('1 live')
    expect(rightButton().getAttribute('aria-expanded')).toBe('false')
    await click(rightButton())
    expect(rightButton().getAttribute('aria-expanded')).toBe('true')
    expect(card()!.querySelector('.pulse-st-row .pulse-st-q')).toBeNull()
    expect(card()!.querySelector('.pulse-st-rm')!.textContent).toBe('Remove')
    expect(card()!.querySelector('.pulse-st-con')!.textContent).toBe('Use my Twitch followsEvery live channel you follow, not just the top 250.Connect Twitch')
    expect(card()!.querySelector('.pulse-st-note')!.textContent).toBe('Connect Twitch opens Twitch\'s own sign-in window. You sign in there, never inside StreamPulse.')
    bridge.send.mockResolvedValue({ type: 'TWITCH_FOLLOWS', state: 'on' })
    await click(button('Connect Twitch'))
    expect(asked()).toContainEqual({ type: 'TWITCH_FOLLOWS', action: 'connect' })
  })

  it('offers no Connect in a build without a Twitch app', async () => {
    stubChrome(['tarik'])
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [], follows: { state: 'none' } })
    await draw()
    await click(rightButton())
    expect(card()!.querySelector('.pulse-st-con')).toBeNull()
    expect(card()!.textContent).not.toContain('Twitch')
  })

  it('says when Twitch did not connect, but not when the window was closed', async () => {
    stubChrome(['tarik'])
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [], follows: { state: 'off' } })
    await draw()
    await click(rightButton())
    bridge.send.mockResolvedValueOnce({ type: 'TWITCH_FOLLOWS', state: 'off', error: 'cancelled' })
    await click(button('Connect Twitch'))
    expect(card()!.querySelector('.pulse-st-con')!.textContent).toContain('Every live channel you follow')
    bridge.send.mockResolvedValueOnce({ type: 'TWITCH_FOLLOWS', state: 'off', error: 'state_mismatch' })
    await click(button('Connect Twitch'))
    expect(card()!.querySelector('.pulse-st-con')!.textContent).toContain('Twitch didn\'t connect. Try again.')
  })

  it('once connected, lists every live follow busiest first, tags the names added and tells how long each has been live', async () => {
    stubChrome(['tarik'])
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [follows[1]], follows: { state: 'off' } })
    await draw()
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: follows, follows: { state: 'on', notLive: 37 } })
    await flagFromWorker('on')
    expect(rightButton().getAttribute('aria-label')).toBe('Your streamers: 3 live. Open the list')
    expect(right().textContent).toBe('3 live')
    // The tab shows the first three, with each one's latest moment: its sub line, and its figure compact from 10,000.
    expect(names()).toEqual(['Caedrel', 'tarik', 'shroud'])
    expect(panel().querySelector('.pulse-ac-s')!.textContent).toBe('League of Legends · chat spike 4m ago')
    expect([...panel().querySelectorAll('.pulse-ac-v')].map(el => el.textContent)).toEqual(['41.2Kviewers', '18Kviewers', '9,000viewers'])
    await click(rightButton())
    expect(card()!.querySelector('.pulse-st-h')!.textContent).toBe('Your streamers· 3 live')
    const rows = [...card()!.querySelectorAll('.pulse-st-list .pulse-st-row')]
    expect(rows.map(row => row.querySelector('.pulse-st-nm')!.textContent)).toEqual(['Caedrel', 'tarik', 'shroud'])
    expect(rows.map(row => row.querySelector('.pulse-st-q')?.textContent ?? '')).toEqual(['', 'added', ''])
    expect(rows.map(row => row.querySelector('.pulse-st-rm')!.textContent)).toEqual(['Hide', 'Remove', 'Hide'])
    expect(rows[0].querySelector('.pulse-st-sub')!.textContent).toBe('League of Legends · 2h 05m')
    expect(rows[1].querySelector('.pulse-st-sub')!.textContent).toBe('VALORANT')
    expect(card()!.querySelector('.pulse-st-con')).toBeNull()
    expect(card()!.querySelector('.pulse-st-foot')!.textContent).toBe('37 follows not live · Twitch connectedDisconnect')
    // Only ever the watched channel, or one of three actions: never the list, never a token.
    for (const request of asked()) expect(Object.keys(request).every(key => ['type', 'login', 'action'].includes(key))).toBe(true)
  })

  it('says so when none of the follows are live', async () => {
    stubChrome([], 'on')
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [], follows: { state: 'on', notLive: 12 } })
    await draw()
    expect(panel().textContent).toBe('None of your follows are live')
    expect(right().textContent).toBe('0 live')
  })

  it('Hide drops a follow from this widget only, Show hidden brings it back to see, and Twitch is never told', async () => {
    stubChrome(['tarik'], 'on')
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: follows, follows: { state: 'on', notLive: 37 } })
    await draw()
    await click(rightButton())
    const before = asked().length
    await click(card()!.querySelectorAll('.pulse-st-rm')[2])
    expect(local[YOUR_STREAMERS_HIDDEN_KEY]).toEqual(['shroud'])
    expect(sync[YOUR_STREAMERS_KEY]).toEqual(['tarik'])
    expect(asked().slice(before).every(request => request.type === 'YOUR_STREAMERS')).toBe(true)
    expect([...card()!.querySelectorAll('.pulse-st-row')].map(row => row.querySelector('.pulse-st-nm')!.textContent)).toEqual(['Caedrel', 'tarik'])
    expect(right().textContent).toBe('2 live')
    expect(names()).toEqual(['Caedrel', 'tarik'])
    expect(card()!.querySelector('.pulse-st-foot > span')!.textContent).toBe('37 follows not live · 1 hidden')
    const show = button('Show hidden')!
    expect(show.getAttribute('aria-pressed')).toBe('false')
    await click(show)
    const shroud = [...card()!.querySelectorAll('.pulse-st-row')].find(row => row.textContent!.includes('shroud'))!
    expect(shroud.hasAttribute('data-hidden')).toBe(true)
    expect(shroud.querySelector('.pulse-st-rm')!.textContent).toBe('Unhide')
    await click(shroud.querySelector('.pulse-st-rm'))
    expect(local[YOUR_STREAMERS_HIDDEN_KEY]).toEqual([])
    expect(button('Show hidden')).toBeUndefined()
  })

  it('Remove is for the names added', async () => {
    stubChrome(['tarik'], 'on')
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: follows, follows: { state: 'on' } })
    await draw()
    await click(rightButton())
    await click(card()!.querySelectorAll('.pulse-st-rm')[1])
    expect(sync[YOUR_STREAMERS_KEY]).toEqual([])
    expect(local[YOUR_STREAMERS_HIDDEN_KEY]).toEqual([])
  })

  it('Disconnect asks the worker, and the widget goes back to the names added', async () => {
    stubChrome(['tarik'], 'on')
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: follows, follows: { state: 'on', notLive: 37 } })
    await draw()
    await click(rightButton())
    bridge.send.mockResolvedValue({ type: 'TWITCH_FOLLOWS', state: 'off' })
    await click(button('Disconnect'))
    expect(asked()).toContainEqual({ type: 'TWITCH_FOLLOWS', action: 'disconnect' })
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [{ login: 'tarik', name: 'tarik', category: 'VALORANT', viewers: 18_000 }], follows: { state: 'off' } })
    await flagFromWorker(undefined)
    expect(names()).toEqual(['tarik'])
    expect(right().textContent).toBe('1 live')
    expect(card()!.querySelector('.pulse-st-q')).toBeNull()
  })

  it('when Twitch ends it, falls back to the names added and offers Reconnect', async () => {
    stubChrome(['tarik', 'away'], 'ended')
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [{ login: 'tarik', name: 'tarik', category: 'VALORANT', viewers: 18_000 }], follows: { state: 'ended' } })
    await draw()
    expect(right().textContent).toBe('1 live')
    expect(names()).toEqual(['tarik'])
    expect(panel().querySelector('.pulse-ac-e')!.textContent).toBe('Twitch ended the connection · Reconnect')
    bridge.send.mockResolvedValueOnce({ type: 'TWITCH_FOLLOWS', state: 'on' })
    await click(panel().querySelector('.pulse-ac-e button'))
    expect(asked()).toContainEqual({ type: 'TWITCH_FOLLOWS', action: 'connect' })
    expect(card()).toBeNull()
    await click(rightButton())
    expect(card()!.querySelector('.pulse-st-con')!.textContent).toBe('Twitch ended the connectionShowing the names you added until you reconnect.Reconnect')
    expect(card()!.querySelector('.pulse-st-note')).toBeNull()
  })

  it('never reads the token, only the flag beside it', async () => {
    stubChrome(['tarik'], 'on')
    local[TWITCH_FOLLOWS_KEY] = { v: 1, token: 'never-read-here-0123', userId: '42', login: 'viewer', checkedAt: 0 }
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: follows, follows: { state: 'on' } })
    await draw()
    const keys = vi.mocked(chrome.storage.local.get).mock.calls.map(([key]) => key)
    expect(keys).not.toContain(TWITCH_FOLLOWS_KEY)
    expect(keys).toContain(TWITCH_FOLLOWS_STATE_KEY)
  })
})

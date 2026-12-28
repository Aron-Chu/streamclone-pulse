// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TWITCH_FOLLOWS_STATE_KEY } from '../src/shared/twitchFollows.ts'
import type { StreamerRow } from '../src/shared/yourStreamers.ts'
import { FollowsIsland } from '../src/ui/islands/FollowsIsland.tsx'

// Following above the chart. The worker is
// a mock: every channel and answer here is a test sample.

const bridge = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: bridge.send }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let view: Root

const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve() })
}
const draw = async (node: React.ReactNode): Promise<void> => {
  host = document.createElement('div')
  document.body.append(host)
  view = createRoot(host)
  await act(async () => { view.render(node) })
  await flush()
}
const button = (label: string) => [...host.querySelectorAll('button')].find(item => item.textContent === label)
const click = async (el: Element | null | undefined): Promise<void> => {
  await act(async () => { (el as HTMLElement).click() })
  await flush()
}

afterEach(() => {
  act(() => view?.unmount())
  host?.remove()
  bridge.send.mockReset()
  vi.unstubAllGlobals()
})

describe('Following', () => {
  const stubFlag = (flag?: 'on' | 'ended'): void => {
    vi.stubGlobal('chrome', { storage: {
      local: { get: vi.fn(async (key: string) => ({ [key]: key === TWITCH_FOLLOWS_STATE_KEY ? flag : undefined })) },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    } })
  }
  const answer = (live: StreamerRow[] | null, notLive = 12) => bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live, follows: { state: 'on', notLive } })
  const row = (i: number, extra: Partial<StreamerRow> = {}): StreamerRow => ({ login: `channel${i}`, name: `Channel ${i}`, category: 'VALORANT', viewers: 20_000 - i * 1000, ...extra })

  it('offers the sign-in, asks nothing before a press, and can be put away', async () => {
    stubFlag()
    const hide = vi.fn()
    await draw(<FollowsIsland onHide={hide} />)
    expect(host.textContent).toContain('See who you follow is live')
    expect(host.textContent).toContain('Your list stays in this browser. We look up chat for up to 5 live channels.')
    expect(bridge.send).not.toHaveBeenCalled()
    bridge.send.mockResolvedValue({ type: 'TWITCH_FOLLOWS', state: 'off', error: 'failed' })
    await click(button('Sign in with Twitch'))
    expect(bridge.send).toHaveBeenCalledExactlyOnceWith({ type: 'TWITCH_FOLLOWS', action: 'connect' })
    expect(host.querySelector('[role="status"]')!.textContent).toBe('Twitch didn’t connect. Try again.')
    await click(button('Not now'))
    expect(hide).toHaveBeenCalledOnce()
  })

  it('hands the focus to the chart’s range when Not now takes the card away', async () => {
    stubFlag()
    await draw(<div className="pulse-workspace"><FollowsIsland onHide={() => {}} /><div className="pulse-chart-island"><button role="combobox">Full stream</button></div></div>)
    await click(button('Not now'))
    expect(document.activeElement?.textContent).toBe('Full stream')
  })

  it('says when Twitch ended the sign-in', async () => {
    stubFlag('ended')
    await draw(<FollowsIsland />)
    expect(host.textContent).toContain('Twitch signed you out')
    expect(button('Sign in with Twitch')).toBeTruthy()
  })

  it('offers the sign-in when the flag says on but the worker has no token', async () => {
    stubFlag('on')
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [row(1, { added: true })], follows: { state: 'off' } })
    await draw(<FollowsIsland />)
    expect(host.innerHTML).toContain('Sign in with Twitch')
    expect(host.textContent).not.toContain('Channel 1')
    // Signed in again: the flag was already on, so no change event comes. The card asks by itself.
    bridge.send.mockImplementation(async (message: { type: string }) => message.type === 'TWITCH_FOLLOWS'
      ? { type: 'TWITCH_FOLLOWS', state: 'on' }
      : { type: 'YOUR_STREAMERS', live: [row(2)], follows: { state: 'on', notLive: 3 } })
    await click(button('Sign in with Twitch'))
    expect(host.textContent).toContain('Channel 2')
  })

  it('shows the busiest faces, marks a busy chat, and opens the whole list', async () => {
    stubFlag('on')
    answer([row(1, { ratio: 2.4, spark: [1, 2, 3, 4, 9] }), ...[2, 3, 4, 5, 6, 7].map(i => row(i)), row(8, { hidden: true })])
    await draw(<FollowsIsland />)
    expect(host.textContent).toContain('7 live')
    expect([...host.querySelectorAll<HTMLAnchorElement>('.xfs a')].map(a => a.href)).toEqual([1, 2, 3, 4].map(i => `https://www.twitch.tv/channel${i}`))
    expect(host.querySelector('.xfs a small')!.textContent).toBe('2.4× chat')
    expect(host.querySelector('.xfs button')!.getAttribute('aria-label')).toBe('Show all (7)')
    await click(host.querySelector('.xfs button'))
    expect(host.querySelectorAll('.xfl li')).toHaveLength(7)
    // "+3 more" is gone, so focus goes on to the list it opened.
    expect(document.activeElement).toBe(host.querySelector('.xfl a'))
    expect(host.textContent).not.toContain('Channel 8')
    expect(host.querySelectorAll('.xfl svg')).toHaveLength(1)
    expect(host.textContent).toContain('12 not live')
    await click(button('Disconnect Twitch'))
    expect(bridge.send).toHaveBeenLastCalledWith({ type: 'TWITCH_FOLLOWS', action: 'disconnect' })
    await click(button('Show less'))
    expect(host.querySelector('.xfl')).toBeNull()
  })

  it('tells nobody live apart from not knowing', async () => {
    stubFlag('on')
    answer([])
    await draw(<FollowsIsland />)
    expect(host.textContent).toContain('Nobody you follow is live.')
    act(() => view.unmount())
    host.remove()
    answer(null)
    await draw(<FollowsIsland />)
    expect(host.textContent).toContain('Can’t check who’s live right now.')
    expect(host.textContent).not.toContain('Nobody you follow is live.')
  })
})

// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MyMomentsPanel } from '../src/ui/MyMomentsPanel.tsx'
import { Overlay } from '../src/ui/Overlay.tsx'
import type { TwitchPageContext } from '../src/content/twitch.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async (message: { type: string }) => message.type === 'LIST_BOOKMARKS' ? { type: 'BOOKMARKS', items: [] } : { ok: false }),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * ★ P2 in the panel (1 Dec review): the bookmark opens My Moments over the
 * panel body, and a channel change, or a VOD page still finding its channel,
 * closes it, so the panel never sits blank and inert behind a missing view.
 */
async function settle(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) await act(async () => { await Promise.resolve() })
}

describe('My Moments in the overlay', () => {
  let node: HTMLDivElement
  let root: Root

  beforeEach(() => {
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.2' }), getURL: (path: string) => path },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    // As if the worker had already injected content/my-moments.js.
    globalThis.__pulseMyMoments = MyMomentsPanel
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    delete globalThis.__pulseMyMoments
    delete globalThis.__pulseMyMomentsHost
    vi.unstubAllGlobals()
  })

  async function show(login: string, context: TwitchPageContext = { kind: 'channel', login } as TwitchPageContext): Promise<void> {
    await act(async () => {
      root.render(
        <Overlay
          login={login}
          context={context}
          payload={null}
          effectivePlacement="right"
          overlayMode="expanded"
          sidebarPart="full"
          sessionOpenedAtMs={1}
        />,
      )
    })
    await settle()
  }

  const bookmark = () => node.querySelector<HTMLButtonElement>('.pulse-bar-moments')
  const body = () => node.querySelector<HTMLElement>('.pulse-panel-body')!
  const away = () => body().hasAttribute('data-mm-away') || body().hasAttribute('inert')

  it('opens over the panel body, and a new channel closes it', async () => {
    await show('xqc')
    await act(async () => { bookmark()!.click() })
    await settle()
    expect(node.querySelector('.pulse-mm[data-open]')).not.toBeNull()
    expect(body().hasAttribute('data-mm-away')).toBe(true)
    expect(body().hasAttribute('inert')).toBe(true)
    expect(bookmark()!.getAttribute('aria-pressed')).toBe('true')

    await show('forsen')
    expect(node.querySelector('.pulse-mm[data-open]')).toBeNull()
    expect(away()).toBe(false)
    expect(bookmark()!.getAttribute('aria-pressed')).toBe('false')
  })

  it('a VOD page still finding its channel has no bookmark and never leaves the panel blank', async () => {
    await show('xqc')
    await act(async () => { bookmark()!.click() })
    await settle()
    expect(away()).toBe(true)

    // Channel → one of its VODs: until the VOD's channel is known, login is a placeholder.
    const vod = { kind: 'vod', login: null, vodId: '2806037629' } as TwitchPageContext
    await show('__vod__:2806037629', vod)
    expect(bookmark()).toBeNull()
    expect(node.querySelector('.pulse-mm')).toBeNull()
    expect(away()).toBe(false)

    // The channel resolves: the view stays closed rather than coming back and taking focus.
    await show('xqc', vod)
    expect(bookmark()).not.toBeNull()
    expect(node.querySelector('.pulse-mm[data-open]')).toBeNull()
    expect(away()).toBe(false)
  })
})

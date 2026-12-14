// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.twitch.tv/fixturechan"}
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PULSE_ROOT_HOST_ID, mountOverlay, unmountOverlay } from '../src/content/mount.tsx'
import type { PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'
import type { SidebarSnapLayout } from '../src/content/twitchChat.ts'

/**
 * Chat reopens on the Chat tab while Pulse floats ("Keep Pulse visible when
 * chat closes"). The floating host is unsized, so a chat-column exit drawn in
 * it would cover the page: the panel goes at once instead.
 */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const page = vi.hoisted(() => {
  const rect = (top: number, height: number) => ({ top, left: 1000, width: 340, height, right: 1340, bottom: top + height })
  return {
    layout: { column: rect(50, 800), header: rect(50, 40), headerTabs: rect(55, 30), panel: rect(90, 700) },
    emit: null as ((layout: SidebarSnapLayout | null) => void) | null,
  }
})

vi.mock('../src/content/twitchChat.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/content/twitchChat.ts')>()
  return {
    ...actual,
    observeChatSnapLayout: (cb: (layout: SidebarSnapLayout | null) => void) => {
      page.emit = cb
      cb(null)
      return () => { page.emit = null }
    },
  }
})

vi.mock('../src/content/twitch.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/content/twitch.ts')>()
  return { ...actual, detectTwitchChannelLive: () => true }
})

const channel: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }
const answer = {
  login: 'fixturechan',
  streamId: 's1',
  isLive: true,
  tracking: true,
  rosterEligible: true,
  rollups: [],
  lanes: { composite: [], chat: [], seventv: [] },
  recap: null,
} as unknown as PulsePayload

async function settle(run: () => void = () => {}, ms = 0): Promise<void> {
  await act(async () => {
    run()
    for (let i = 0; i < 4; i += 1) await new Promise(resolve => setTimeout(resolve, 0))
    if (ms) await new Promise(resolve => setTimeout(resolve, ms))
  })
}

function host(): HTMLElement {
  const el = document.getElementById(PULSE_ROOT_HOST_ID)
  if (!el) throw new Error('no panel host')
  return el
}

describe('chat reopening on the Chat tab from the floating dock', () => {
  beforeEach(() => {
    const synced: Record<string, unknown> = {
      overlayPlacement: 'sidebar',
      overlayMode: 'expanded',
      sidebarTab: 'chat',
      chatClosedPulseDockEnabled: true,
    }
    const sync = {
      get: vi.fn(async (keys?: string | string[] | null) => {
        if (keys == null) return { ...synced }
        const wanted = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys)
        return Object.fromEntries(wanted.filter(key => key in synced).map(key => [key, synced[key]]))
      }),
      set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(synced, items) }),
      remove: vi.fn(async () => {}),
    }
    const local = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test',
        getManifest: () => ({ version: '0.3.1' }),
        getURL: (path: string) => path,
        sendMessage: vi.fn(async () => ({ ok: false })),
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: { sync, local, session: local, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    // Twitch's Expand chat button: chat was closed by the reader, so the dock floats quickly.
    document.body.innerHTML = '<button data-a-target="right-column__toggle-collapse-btn" aria-label="Expand Chat"></button>'
  })

  afterEach(async () => {
    await settle(() => unmountOverlay())
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('hides the floating panel at once instead of playing a page-sized exit', async () => {
    await settle(() => mountOverlay('fixturechan', null, channel, { sessionOpenedAtMs: 1 }))
    await settle(() => mountOverlay('fixturechan', answer, channel, { sessionOpenedAtMs: 1 }), 200)

    // Floating: shown, and unsized (the floating panel inside is fixed to the right).
    expect(host().style.display).toBe('block')
    expect(host().style.width).toBe('')

    await settle(() => page.emit?.(page.layout))

    expect(host().style.display).toBe('none')
    expect(host().getAttribute('aria-hidden')).toBe('true')
  })
})

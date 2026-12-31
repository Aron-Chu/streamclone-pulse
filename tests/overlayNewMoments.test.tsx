// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Overlay } from '../src/ui/Overlay.tsx'
import '../src/content/liveCards.ts'
import liveReady from './e2e/fixtures/api/pulse-live-ready.json'
import coverageActive from './e2e/fixtures/api/coverage-active.json'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

/**
 * The real Overlay wires "N new" into the Mini dock and the pill only for a
 * live channel Pulse charts in full, from the payload the live poll fetched.
 */

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }
const VOD: TwitchPageContext = { kind: 'vod', login: 'fixturechan', vodId: '123' }

type OverlayProps = Parameters<typeof Overlay>[0]

const base = liveReady as unknown as PulsePayload
/** The same broadcast a few minutes on, with its new minutes and two more peaks. */
const minutes = [3660, 3720, 3780, 3840, 3900, 3960].map(offsetSeconds => ({ ...base.rollups.at(-1)!, offsetSeconds }))
const later = {
  ...base,
  currentOffsetSeconds: 4000,
  rollups: [...base.rollups, ...minutes],
  peaks: [...base.peaks!, { ...base.peaks![0], offsetSeconds: 3780, score: 70 }, { ...base.peaks![0], offsetSeconds: 3960, score: 60 }],
} as PulsePayload

const poll = {
  getSnapshot: () => ({ phase: 'scheduled' }) as never,
  subscribe: () => () => undefined,
}

describe('Overlay new moments', () => {
  let node: HTMLDivElement
  let root: Root
  let stored: Record<string, unknown>

  beforeEach(() => {
    stored = {}
    const local = {
      get: vi.fn(async (keys?: string | null) => (typeof keys === 'string' ? (keys in stored ? { [keys]: stored[keys] } : {}) : {})),
      set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(stored, items) }),
    }
    const sync = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.2' }), getURL: (path: string) => path },
      storage: { sync, local, session: sync, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  async function render(props: Partial<OverlayProps> = {}): Promise<void> {
    await act(async () => {
      root.render(
        <Overlay
          login="fixturechan"
          context={CHANNEL}
          payload={base}
          coverageTier={coverageActive as ExtensionCoverageTierResponse}
          pageIsLive
          effectivePlacement="right"
          overlayMode="mini"
          sidebarPart="full"
          sessionOpenedAtMs={1}
          livePollStore={poll}
          {...props}
        />,
      )
    })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  }

  function count(): string | null {
    return node.querySelector('.pulse-new-count')?.textContent ?? null
  }

  it('shows "2 new" in the Mini dock once the poll brings two new peaks, and keeps Jump on the top moment', async () => {
    await render()
    expect(node.querySelector('[data-mini-top-moment="true"]')).not.toBeNull()
    expect(count()).toBeNull()
    await render({ payload: later })
    expect(count()).toBe('2 new')
    expect(node.querySelector('.pulse-mini-dock-main')?.getAttribute('aria-label')).toBe('Expand Pulse panel, 2 new moments')
    expect(node.querySelector('[data-mini-top-moment-jump="true"]')?.getAttribute('aria-label')).toContain('about 1:00:00')
  })

  it('shows the count on the pill too, and clears it when Pulse opens', async () => {
    await render({ overlayMode: 'collapsed' })
    await render({ overlayMode: 'collapsed', payload: later })
    expect(count()).toBe('2 new')
    expect(node.querySelector('.pulse-collapsed-pill')?.getAttribute('aria-label')).toBe('Open Pulse panel, 2 new moments')
    await render({ overlayMode: 'expanded', payload: later })
    expect(count()).toBeNull()
    await render({ overlayMode: 'collapsed', payload: later })
    expect(node.querySelector('.pulse-collapsed-pill')?.getAttribute('aria-label')).toBe('Open Pulse panel')
    expect(count()).toBeNull()
  })

  it('shows no count where Pulse does not chart the live stream in full', async () => {
    await render({ coverageTier: null })
    await render({ coverageTier: null, payload: later })
    expect(count()).toBeNull()
    expect(stored).toEqual({})
  })

  it('shows no count on a replay', async () => {
    await render({ context: VOD, pageIsLive: false, payload: { ...base, isLive: false } as PulsePayload })
    await render({ context: VOD, pageIsLive: false, payload: { ...later, isLive: false } as PulsePayload })
    expect(count()).toBeNull()
    expect(stored).toEqual({})
  })
})

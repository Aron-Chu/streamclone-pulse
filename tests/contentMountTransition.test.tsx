// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.twitch.tv/fixturechan"}
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const transitionSpy = vi.hoisted(() => ({ calls: 0 }))

vi.mock('react', async importOriginal => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    startTransition: (fn: () => void) => {
      transitionSpy.calls += 1
      return actual.startTransition(fn)
    },
  }
})

import {
  PULSE_ROOT_HOST_ID,
  mountOverlay,
  unmountOverlay,
  updateOverlayPayload,
} from '../src/content/mount.tsx'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }

const ACTIVE_TIER = {
  login: 'fixturechan',
  coverageTier: 'active_live_coverage',
  hostedCap: { activeCount: 120, activeLimit: 250 },
} as unknown as ExtensionCoverageTierResponse

function shellText(): string {
  return document.getElementById(PULSE_ROOT_HOST_ID)?.shadowRoot?.querySelector('.pulse-shell')?.textContent ?? ''
}

async function settle(run: () => void = () => {}): Promise<void> {
  await act(async () => {
    run()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

function makeLivePayload(currentOffsetSeconds: number, lastChatCount: number): PulsePayload {
  const startedAt = new Date(Date.now() - currentOffsetSeconds * 1000).toISOString()
  return {
    login: 'fixturechan',
    streamId: '320000000001',
    isLive: true,
    tracking: true,
    startedAt,
    currentOffsetSeconds,
    coverageStartOffsetSeconds: 0,
    top500Eligible: true,
    rosterEligible: true,
    rollups: Array.from({ length: 12 }, (_, index) => ({
      offsetSeconds: currentOffsetSeconds - (12 - index) * 60,
      chatCount: index === 11 ? lastChatCount : 40 + index,
      sevenTvEmoteCount: 10,
      viewerCount: 14_321,
      finalized: true,
    })),
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
  } as PulsePayload
}

describe('content mount poll startTransition', () => {
  beforeEach(() => {
    transitionSpy.calls = 0
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test',
        getManifest: () => ({ version: '0.3.0' }),
        getURL: (path: string) => path,
        sendMessage: vi.fn(async () => ({ ok: false })),
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })

  afterEach(async () => {
    await settle(() => unmountOverlay())
    vi.unstubAllGlobals()
  })

  it('renders the first payload, errors, and soft-stale immediately, and routes a same-stream poll replacement through startTransition', async () => {
    // 1. Mount empty, then deliver the first payload: must render synchronously (no startTransition).
    await settle(() => mountOverlay('fixturechan', null, CHANNEL, { sessionOpenedAtMs: Date.now(), coverageTier: ACTIVE_TIER }))
    const first = makeLivePayload(7_200, 174)
    await settle(() => updateOverlayPayload(first, undefined, ACTIVE_TIER))
    expect(transitionSpy.calls).toBe(0)
    expect(shellText()).toContain('174')

    // 2. Second payload replacing an on-screen payload without error: uses startTransition and commits to DOM.
    const second = makeLivePayload(7_260, 289)
    await settle(() => updateOverlayPayload(second, undefined, ACTIVE_TIER))
    expect(transitionSpy.calls).toBe(1)
    expect(shellText()).toContain('289')

    // 3. Soft-stale refresh (null payload): renders immediately without startTransition.
    await settle(() => updateOverlayPayload(null, undefined, undefined, { softStaleRefresh: true }))
    expect(transitionSpy.calls).toBe(1)
    expect(shellText()).toContain('paused briefly')

    // 4. Error update: renders immediately without startTransition.
    await settle(() => updateOverlayPayload(second, 'pulse 503', ACTIVE_TIER))
    expect(transitionSpy.calls).toBe(1)
  })

  it('skips a repeat of the same poll even though its coverage tier is a new object, and draws a tier that changed', async () => {
    // A fixed clock: only the step that moves it on crosses a minute.
    const start = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
    try {
      await settle(() => mountOverlay('fixturechan', null, CHANNEL, { sessionOpenedAtMs: Date.now(), coverageTier: ACTIVE_TIER }))
      await settle(() => updateOverlayPayload(makeLivePayload(7_200, 174), undefined, ACTIVE_TIER))
      const second = makeLivePayload(7_260, 289)
      await settle(() => updateOverlayPayload(second, undefined, ACTIVE_TIER))
      expect(transitionSpy.calls).toBe(1)

      // The worker's broadcast and its reply carry the same poll, each a fresh copy.
      await settle(() => updateOverlayPayload(structuredClone(second), undefined, structuredClone(ACTIVE_TIER)))
      expect(transitionSpy.calls).toBe(1)

      // The same poll a minute later draws once, so the header's stream time moves on.
      clock.mockReturnValue(start + 60_000)
      await settle(() => updateOverlayPayload(structuredClone(second), undefined, structuredClone(ACTIVE_TIER)))
      expect(transitionSpy.calls).toBe(2)
      await settle(() => updateOverlayPayload(structuredClone(second), undefined, structuredClone(ACTIVE_TIER)))
      expect(transitionSpy.calls).toBe(2)

      // Same minute, same poll: only the changed tier makes it draw.
      const BOUNDED_TIER = { ...structuredClone(ACTIVE_TIER), coverageTier: 'bounded_live_coverage' } as ExtensionCoverageTierResponse
      await settle(() => updateOverlayPayload(structuredClone(second), undefined, BOUNDED_TIER))
      expect(transitionSpy.calls).toBe(3)
    } finally {
      clock.mockRestore()
    }
  })

  it('skips the broadcast copy of the first fetch that the mount already drew', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now())
    try {
      // The first fetch's reply mounts the panel with its payload...
      const first = makeLivePayload(7_200, 174)
      await settle(() => mountOverlay('fixturechan', first, CHANNEL, { sessionOpenedAtMs: Date.now(), coverageTier: ACTIVE_TIER }))
      expect(shellText()).toContain('174')

      // ...and the worker also sends the same answer to this tab.
      await settle(() => updateOverlayPayload(structuredClone(first), undefined, structuredClone(ACTIVE_TIER)))
      expect(transitionSpy.calls).toBe(0)

      // A new poll still draws.
      await settle(() => updateOverlayPayload(makeLivePayload(7_260, 289), undefined, ACTIVE_TIER))
      expect(transitionSpy.calls).toBe(1)
      expect(shellText()).toContain('289')
    } finally {
      clock.mockRestore()
    }
  })
})

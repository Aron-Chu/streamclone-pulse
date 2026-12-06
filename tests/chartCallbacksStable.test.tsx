// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.twitch.tv/fixturechan"}
import { act, createElement } from 'react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Each time the panel hands the chart props: the Jump and moment callbacks it gave.
const passes = vi.hoisted(() => ({ jump: [] as unknown[], select: [] as unknown[] }))
vi.mock('../src/ui/PulseOverviewChart.tsx', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/PulseOverviewChart.tsx')>()
  function CountedChart(props: ComponentProps<typeof actual.PulseOverviewChart>) {
    passes.jump.push(props.onJumpToOffset)
    passes.select.push(props.onSelectMoment)
    return createElement(actual.PulseOverviewChart, props)
  }
  return { ...actual, PulseOverviewChart: CountedChart }
})

import { mountOverlay, unmountOverlay, updateOverlayPayload } from '../src/content/mount.tsx'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }

const ACTIVE_TIER = {
  login: 'fixturechan',
  coverageTier: 'active_live_coverage',
  hostedCap: { activeCount: 120, activeLimit: 250 },
} as unknown as ExtensionCoverageTierResponse

async function settle(run: () => void = () => {}): Promise<void> {
  await act(async () => {
    run()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

function livePayload(currentOffsetSeconds: number): PulsePayload {
  return {
    login: 'fixturechan',
    streamId: '320000000001',
    isLive: true,
    tracking: true,
    startedAt: new Date(Date.now() - currentOffsetSeconds * 1000).toISOString(),
    currentOffsetSeconds,
    coverageStartOffsetSeconds: 0,
    top500Eligible: true,
    rosterEligible: true,
    rollups: Array.from({ length: 12 }, (_, index) => ({
      offsetSeconds: currentOffsetSeconds - (12 - index) * 60,
      chatCount: 40 + index,
      sevenTvEmoteCount: 10,
      viewerCount: 14_321,
      finalized: true,
    })),
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
  } as PulsePayload
}

describe('the chart’s Jump and moment callbacks', () => {
  beforeEach(() => {
    passes.jump = []
    passes.select = []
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

  it('stay the same functions across polls, so the memoised chart can skip a redraw', async () => {
    await settle(() => mountOverlay('fixturechan', null, CHANNEL, { sessionOpenedAtMs: Date.now(), coverageTier: ACTIVE_TIER }))
    for (const offset of [7_200, 7_260, 7_320]) {
      await settle(() => updateOverlayPayload(livePayload(offset), undefined, ACTIVE_TIER))
    }
    expect(passes.jump.length).toBeGreaterThanOrEqual(3)
    expect(typeof passes.jump[0]).toBe('function')
    expect(new Set(passes.jump).size).toBe(1)
    expect(typeof passes.select[0]).toBe('function')
    expect(new Set(passes.select).size).toBe(1)
  })

  it('is not drawn again for a copy of the poll on screen, from the first fetch on', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now())
    try {
      // The first fetch's answer mounts the panel; the worker also sends this tab a copy of it.
      const poll = livePayload(7_200)
      await settle(() => mountOverlay('fixturechan', poll, CHANNEL, { sessionOpenedAtMs: Date.now(), coverageTier: ACTIVE_TIER }))
      const drawn = passes.jump.length
      expect(drawn).toBeGreaterThan(0)
      await settle(() => updateOverlayPayload(structuredClone(poll), undefined, structuredClone(ACTIVE_TIER)))
      await settle(() => updateOverlayPayload(structuredClone(poll), undefined, structuredClone(ACTIVE_TIER)))
      expect(passes.jump.length).toBe(drawn)
      // A new poll is drawn.
      await settle(() => updateOverlayPayload(livePayload(7_260), undefined, ACTIVE_TIER))
      expect(passes.jump.length).toBeGreaterThan(drawn)
    } finally {
      clock.mockRestore()
    }
  })
})

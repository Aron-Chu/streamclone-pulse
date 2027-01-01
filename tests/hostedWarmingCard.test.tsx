// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.twitch.tv/fixturechan"}
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PULSE_ROOT_HOST_ID, mountOverlay, unmountOverlay } from '../src/content/mount.tsx'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

/**
 * Hosted backend, warming tier: StreamPulse has just started reading the
 * channel's chat and no minute is saved yet. The panel shows the warm-up card
 * tracked channels get, not "not tracked".
 */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }

async function settle(run: () => void = () => {}): Promise<void> {
  await act(async () => {
    run()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

function panelText(): string {
  return document.getElementById(PULSE_ROOT_HOST_ID)?.shadowRoot?.textContent ?? ''
}

function justStarted(tracking: boolean): PulsePayload {
  return {
    login: 'fixturechan',
    streamId: '320000000002',
    isLive: true,
    tracking,
    startedAt: new Date(Date.now() - 60_000).toISOString(),
    currentOffsetSeconds: 60,
    coverageStartOffsetSeconds: 0,
    rosterEligible: true,
    rollups: [],
    peaks: [],
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
  } as PulsePayload
}

function tier(coverageTier: string): ExtensionCoverageTierResponse {
  return {
    login: 'fixturechan',
    coverageTier,
  } as ExtensionCoverageTierResponse
}

describe('hosted warming channel', () => {
  beforeEach(() => {
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'store-copy',
        getManifest: () => ({ version: '0.2.2' }),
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

  it('says in one card that the stream just started, and waits with the rest', async () => {
    await settle(() => mountOverlay('fixturechan', { ...justStarted(true), viewerCount: 1200 } as PulsePayload, CHANNEL, {
      sessionOpenedAtMs: Date.now(),
      coverageTier: tier('warming'),
    }))
    const text = panelText()
    expect(text).toContain('The stream just started')
    expect(text).toContain('Chat numbers start after the first full minute, and top moments after five.')
    // The chart, which has its own link to the Hub, is not there yet.
    expect(document.getElementById(PULSE_ROOT_HOST_ID)!.shadowRoot!.querySelector('[data-pulse-hub-cta]')).not.toBeNull()
    expect(text).not.toContain('min to go')
    expect(text).not.toContain('No clips')
    expect(text).not.toContain('Waiting')
    expect(text).not.toContain('Not charted')
  })

  it('shows the warm-up card, not the not-tracked card, on a stream StreamPulse only now began reading', async () => {
    const late = { ...justStarted(true), startedAt: new Date(Date.now() - 3_600_000).toISOString(), currentOffsetSeconds: 3600, coverageStartOffsetSeconds: 3540 }
    await settle(() => mountOverlay('fixturechan', late, CHANNEL, {
      sessionOpenedAtMs: Date.now(),
      coverageTier: tier('warming'),
    }))
    const text = panelText()
    // Warming sits in Top moments' own spot (board :16411, 2C).
    expect(text).toContain('Top moments')
    expect(text).toContain('5 min to go')
    expect(text).toContain('Opens after 5 minutes of chat.')
    expect(text).not.toContain('The stream just started')
    expect(text).not.toContain('Not charted')
    expect(text).not.toContain('isn’t reading')
  })

  it.each([5, 7, 30])('after %i quiet minutes says there are no big moments, never a countdown past zero', async minutes => {
    const quiet = {
      ...justStarted(true),
      startedAt: new Date(Date.now() - (minutes + 1) * 60_000).toISOString(),
      currentOffsetSeconds: (minutes + 1) * 60,
      rollups: Array.from({ length: minutes }, (_, i) => ({ offsetSeconds: i * 60, chatCount: 3, sevenTvEmoteCount: 0, viewerCount: 40 })),
    } as unknown as PulsePayload
    await settle(() => mountOverlay('fixturechan', quiet, CHANNEL, { sessionOpenedAtMs: Date.now(), coverageTier: tier('warming') }))
    const text = panelText()
    expect(text).toContain('No big moments yet.')
    expect(text).not.toContain('min to go')
    expect(text).not.toContain('Opens after')
  })
})

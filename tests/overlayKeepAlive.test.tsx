// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StreamRecapSection } from '../src/ui/StreamRecapSection.tsx'
import { PastVodsSection } from '../src/ui/PastVodsSection.tsx'
import { Overlay } from '../src/ui/Overlay.tsx'
import { SettingsWindow } from '../src/ui/settingsWindow/SettingsWindow.tsx'
import { EXIT_MS } from '../src/ui/useExitPresence.ts'
import type { OverlayMode, SidebarTab } from '../src/shared/storage.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { ExtensionVodPulseResponse } from '../src/types/vodPulseTypes.ts'
import { vodPulseToChannelPayload } from '../src/vod/vodPulseToChannelPayload.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// jsdom has no modal dialogs; browser runs cover focus and Escape.
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

const VOD_ID = '2903671992'
const VOD: TwitchPageContext = { kind: 'vod', login: null, vodId: VOD_ID }

function finishedVod(lastOffset = 7_730): ExtensionVodPulseResponse {
  const points = []
  for (let offset = 50; offset <= lastOffset; offset += 60) points.push({ offsetSeconds: offset, chatPerMin: 40, emotesPerMin: 9, viewers: 9_000 })
  return {
    mode: 'vod',
    vodId: VOD_ID,
    provisional: false,
    channelLogin: 'jerma985',
    streamId: 'stream-jerma',
    coverageStatus: 'ready',
    startedAt: '2026-10-17T22:00:00.000Z',
    durationSeconds: lastOffset + 70,
    timeline: { bucketSeconds: 60, points },
  } as ExtensionVodPulseResponse
}

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'jerma985', vodId: null }

const ACTIVE: ExtensionCoverageTierResponse = {
  login: 'jerma985',
  coverageTier: 'active_live_coverage',
  hostedCap: { activeLimit: 1000, activeCount: 10, activeAvailable: true },
}

/** A live stream tracked from its start, `minutes` minutes in. */
function liveStream(minutes: number): PulsePayload {
  return {
    login: 'jerma985',
    isLive: true,
    tracking: true,
    streamId: 'stream-live',
    startedAt: '2026-10-17T22:00:00.000Z',
    currentOffsetSeconds: minutes * 60,
    rollups: Array.from({ length: minutes }, (_, i) => ({
      offsetSeconds: i * 60,
      chatCount: 30 + i,
      sevenTvEmoteCount: 4,
      totalEmoteCount: 8 + i,
    })),
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
  }
}

async function settle(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) await act(async () => { await Promise.resolve() })
}

describe('sidebar body: the Chat tab keeps the Pulse panel to come back to', () => {
  let node: HTMLDivElement
  let root: Root

  beforeEach(() => {
    // As if the worker had already injected content/recap.js.
    globalThis.__pulseRecap = { StreamRecapSection, PastVodsSection }
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.2' }), getURL: (path: string) => path },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    globalThis.__pulseSettingsWindow = SettingsWindow
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    act(() => root.unmount())
    node.remove()
    delete globalThis.__pulseSettingsWindow
    delete globalThis.__pulseSettingsWindowHost
    delete globalThis.__pulseRecap
    delete globalThis.__pulseRecapHost
    vi.unstubAllGlobals()
  })

  async function show(tab: SidebarTab, overlayMode: OverlayMode = 'expanded', vodPulse = finishedVod()): Promise<void> {
    await act(async () => {
      root.render(
        <Overlay
          login="jerma985"
          context={VOD}
          payload={vodPulseToChannelPayload(vodPulse, 'jerma985')}
          vodPulse={vodPulse}
          vodPulseLoading={false}
          effectivePlacement="sidebar"
          sidebarSnapped
          sidebarPart="body"
          sidebarTab={tab}
          overlayMode={overlayMode}
          sessionOpenedAtMs={1}
        />,
      )
    })
    await settle()
  }

  async function showLive(tab: SidebarTab, minutes: number): Promise<void> {
    await act(async () => {
      root.render(
        <Overlay
          login="jerma985"
          context={CHANNEL}
          payload={liveStream(minutes)}
          pageIsLive
          coverageTier={ACTIVE}
          effectivePlacement="sidebar"
          sidebarSnapped
          sidebarPart="body"
          sidebarTab={tab}
          overlayMode="expanded"
          sessionOpenedAtMs={Date.parse('2026-10-17T22:00:30.000Z')}
        />,
      )
    })
    await settle()
  }

  async function finishExit(): Promise<void> {
    await act(async () => { vi.advanceTimersByTime(EXIT_MS) })
    await settle()
  }

  const shell = () => node.querySelector<HTMLElement>('section.pulse-shell')
  const pointCount = () => node.querySelector('[data-testid="pulse-overview-chart"]')?.getAttribute('data-chart-point-count')

  it('Chat → Pulse shows the same panel and chart, frozen meanwhile, then catches up', async () => {
    await show('pulse')
    const panel = shell()!
    const chart = node.querySelector('[data-chart-surface]')!
    expect(chart).not.toBeNull()
    const pointsBefore = pointCount()

    await show('chat')
    expect(panel.classList.contains('pulse-exit')).toBe(true)
    await finishExit()
    // Still mounted, still leaving (out of the way) while mount.tsx hides the host.
    expect(shell()).toBe(panel)
    expect(chart.isConnected).toBe(true)
    expect(panel.getAttribute('aria-hidden')).toBe('true')
    expect(panel.hasAttribute('inert')).toBe(true)

    // New data while on Chat does not re-render the hidden panel.
    await show('chat', 'expanded', finishedVod(3_650))
    expect(pointCount()).toBe(pointsBefore)

    await show('pulse', 'expanded', finishedVod(3_650))
    expect(shell()).toBe(panel)
    expect(node.querySelector('[data-chart-surface]')).toBe(chart)
    expect(panel.classList.contains('pulse-exit')).toBe(false)
    expect(panel.hasAttribute('aria-hidden')).toBe(false)
    expect(panel.hasAttribute('inert')).toBe(false)
    expect(pointCount()).not.toBe(pointsBefore)
  })

  it('a live stream: polls on Chat leave the hidden chart alone, and Pulse shows it caught up', async () => {
    await showLive('pulse', 12)
    // The live stats band's own chart, not the recap's.
    expect(node.querySelector('[data-chart-status-lane]')).not.toBeNull()
    const panel = shell()!
    const chart = node.querySelector('[data-chart-surface]')
    expect(chart).not.toBeNull()
    const pointsBefore = pointCount()
    expect(pointsBefore).toBeTruthy()

    await showLive('chat', 12)
    await finishExit()
    expect(shell()).toBe(panel)
    expect(panel.hasAttribute('inert')).toBe(true)

    // Two polls land while Chat shows.
    await showLive('chat', 14)
    await showLive('chat', 16)
    expect(pointCount()).toBe(pointsBefore)

    await showLive('pulse', 16)
    expect(shell()).toBe(panel)
    expect(node.querySelector('[data-chart-surface]')).toBe(chart)
    expect(panel.hasAttribute('inert')).toBe(false)
    expect(pointCount()).not.toBe(pointsBefore)
  })

  it('Spikes is off again after a trip to the Chat tab', async () => {
    const spikes = () => node.querySelector<HTMLButtonElement>('[data-chart-moment-toggle="true"]:not([disabled])')
    const spiky = (payload: PulsePayload): PulsePayload => ({
      ...payload,
      rollups: payload.rollups.map(r => r.offsetSeconds === 8 * 60 ? { ...r, chatCount: 900, totalEmoteCount: 400, sevenTvEmoteCount: 300 } : r),
    })
    const liveWithSpike = (tab: SidebarTab) => act(async () => {
      root.render(
        <Overlay
          login="jerma985"
          context={CHANNEL}
          payload={spiky(liveStream(16))}
          pageIsLive
          coverageTier={ACTIVE}
          effectivePlacement="sidebar"
          sidebarSnapped
          sidebarPart="body"
          sidebarTab={tab}
          overlayMode="expanded"
          sessionOpenedAtMs={Date.parse('2026-10-17T22:00:30.000Z')}
        />,
      )
    })
    await liveWithSpike('pulse')
    await settle()
    const button = spikes()
    expect(button).not.toBeNull()
    await act(async () => { button!.click() })
    expect(button!.getAttribute('aria-pressed')).toBe('true')
    const panel = shell()!

    await liveWithSpike('chat')
    await finishExit()
    // Already off while Chat shows, so coming back can't flash it on.
    expect(button!.getAttribute('aria-pressed')).toBe('false')
    await liveWithSpike('pulse')
    await settle()
    expect(shell()).toBe(panel)
    expect(spikes()).toBe(button)
    expect(button!.getAttribute('aria-pressed')).toBe('false')
    // A second trip resets it again.
    await act(async () => { button!.click() })
    await liveWithSpike('chat')
    await finishExit()
    await liveWithSpike('pulse')
    await settle()
    expect(button!.getAttribute('aria-pressed')).toBe('false')
  })

  it('a page that opens on the Chat tab mounts no panel until Pulse is picked', async () => {
    await show('chat')
    expect(shell()).toBeNull()
    await show('pulse')
    expect(shell()).not.toBeNull()
  })

  it('switching to the full panel while on Chat mounts nothing until Pulse is shown', async () => {
    await show('pulse', 'collapsed')
    await show('chat', 'collapsed')
    await finishExit()
    await show('chat', 'expanded')
    expect(shell()).toBeNull()
    await show('pulse', 'expanded')
    expect(node.querySelector('[data-chart-surface]')).not.toBeNull()
  })

  it('the collapsed pill is not kept on the Chat tab', async () => {
    await show('pulse', 'collapsed')
    expect(shell()).not.toBeNull()
    await show('chat', 'collapsed')
    await finishExit()
    expect(shell()).toBeNull()
  })
})

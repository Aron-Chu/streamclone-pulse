// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { StreamRecapSection } from '../src/ui/StreamRecapSection.tsx'
import { PastVodsSection } from '../src/ui/PastVodsSection.tsx'
import { Overlay } from '../src/ui/Overlay.tsx'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import liveReady from './e2e/fixtures/api/pulse-live-ready.json'
import coverageActive from './e2e/fixtures/api/coverage-active.json'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

/**
 * Overlay.openAnalytics passes "no offset" through as undefined, and
 * buildAnalyticsUrl keeps offset 0 as a real minute. Both halves matter:
 * the coverage link calls openAnalytics() with no argument, so an
 * `offsetSeconds ?? 0` there would aim them at minute 0 instead of the stream,
 * and the live "From start" fallback outside Twitch's DVR window must keep
 * `#t=0`. These tests click the real buttons and read what window.open got.
 */

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }
const STREAM_ANALYTICS = 'https://streampulse.stream/analytics/fixturechan/stream-fixture-1'

type OverlayProps = Parameters<typeof Overlay>[0]

describe('Overlay analytics links', () => {
  let node: HTMLDivElement
  let root: Root
  let open: MockInstance<typeof window.open>
  let video: HTMLVideoElement | null = null

  beforeEach(() => {
    // As if the worker had already injected content/recap.js.
    globalThis.__pulseRecap = { StreamRecapSection, PastVodsSection }
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.2' }), getURL: (path: string) => path },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    vi.mocked(sendBackgroundMessage).mockImplementation(async message => {
      if (message.type === 'LIST_PAST_VODS') {
        return {
          type: 'PAST_VODS',
          items: [{ streamId: 'stream-fixture-1', title: 'Fixture live stream', analyticsStatus: 'current-live' }],
        } as never
      }
      return { ok: false } as never
    })
    open = vi.spyOn(window, 'open').mockImplementation(() => null)
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    video?.remove()
    video = null
    open.mockRestore()
    vi.mocked(sendBackgroundMessage).mockImplementation(async () => ({ ok: false }))
    delete globalThis.__pulseRecap
    delete globalThis.__pulseRecapHost
    vi.unstubAllGlobals()
  })

  async function render(props: Partial<OverlayProps> = {}): Promise<void> {
    await act(async () => {
      root.render(
        <Overlay
          login="fixturechan"
          context={CHANNEL}
          payload={liveReady as unknown as PulsePayload}
          coverageTier={coverageActive as ExtensionCoverageTierResponse}
          pageIsLive
          effectivePlacement="right"
          overlayMode="expanded"
          sidebarPart="full"
          sessionOpenedAtMs={1}
          {...props}
        />,
      )
    })
    // Let the Past streams list answer from the mocked worker.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  }

  function button(label: string): HTMLButtonElement {
    const matches = [...node.querySelectorAll('button')].filter(el => el.textContent?.trim() === label)
    expect(matches, `button "${label}"`).toHaveLength(1)
    return matches[0]!
  }

  /** D2: a way off the page is a real new-tab link, with no tracking tags. */
  function link(label: string): HTMLAnchorElement {
    const matches = [...node.querySelectorAll('a')].filter(el => el.textContent?.trim() === label)
    expect(matches, `link "${label}"`).toHaveLength(1)
    const anchor = matches[0]!
    expect(anchor.target).toBe('_blank')
    expect(anchor.rel).toBe('noopener noreferrer')
    expect(anchor.getAttribute('href')).not.toMatch(/utm_|[?&]ref=/)
    return anchor
  }

  function openedUrls(): string[] {
    return open.mock.calls.map(call => String(call[0]))
  }

  /** A live player whose DVR window holds only the last 100 s. */
  function mountLivePlayerWithShortDvr(): void {
    video = document.createElement('video')
    const ranges = { length: 1, start: () => 0, end: () => 100 } as unknown as TimeRanges
    const empty = { length: 0, start: () => 0, end: () => 0 } as unknown as TimeRanges
    Object.defineProperty(video, 'seekable', { configurable: true, get: () => ranges })
    Object.defineProperty(video, 'buffered', { configurable: true, get: () => empty })
    Object.defineProperty(video, 'currentTime', { configurable: true, get: () => 90, set: () => {} })
    document.body.append(video)
  }

  it('the live panel has one Hub link, the logo and name in the header, and no "Stream analytics"', async () => {
    await render()
    const hubs = [...node.querySelectorAll<HTMLAnchorElement>('[data-pulse-hub-cta]')]
    expect(hubs).toHaveLength(1)
    expect(hubs[0]!.className).toBe('pulse-brand-link')
    expect(hubs[0]!.querySelector('h2')?.textContent).toBe('StreamPulse')
    expect(hubs[0]!.textContent).toContain('Open the Hub')
    expect([hubs[0]!.getAttribute('href'), hubs[0]!.target, hubs[0]!.rel]).toEqual(['https://streampulse.stream/analytics', '_blank', 'noopener noreferrer'])
    // The bar gave the Hub's place to Clip, which carries its word there.
    expect(node.querySelector('.pulse-action-bar .pulse-analytics-hub-cta')).toBeNull()
    expect(node.querySelector('.pulse-action-bar .pulse-bar-clip')?.textContent).toBe('Clip')
    expect(node.textContent).not.toContain('Stream analytics')
  })

  it('this stream\'s Past streams row opens the stream itself, with no #t minute', async () => {
    await render()
    expect(link('Stats').getAttribute('href')).toBe(STREAM_ANALYTICS)
  })

  it('a Past streams row is one toggle that opens and closes its actions, one row at a time', async () => {
    vi.mocked(sendBackgroundMessage).mockImplementation(async message => {
      if (message.type === 'LIST_PAST_VODS') {
        return {
          type: 'PAST_VODS',
          items: [
            { streamId: 'stream-fixture-1', title: 'Fixture live stream', category: 'League of Legends', analyticsStatus: 'current-live', durationMinutes: 125 },
            { streamId: 'stream-fixture-0', videoId: '654321', title: 'Yesterday', category: 'Just Chatting', startedAt: '2026-11-28T12:00:00Z', analyticsStatus: 'stats-only', durationMinutes: 75 },
          ],
        } as never
      }
      return { ok: false } as never
    })
    await render()
    const toggles = [...node.querySelectorAll<HTMLButtonElement>('button.pulse-pv-main')]
    expect(toggles).toHaveLength(2)
    // Collapsed: one quiet line each; no Synced pill, a flag only when the chart is missing.
    expect(toggles.map(el => el.querySelector('.pulse-pv-meta')?.textContent)).toEqual(['Live · 2h 05m · League of Legends', 'Nov 28 · 1h 15m · No chart · Just Chatting'])
    // A row with no picture keeps a plain tile: no word in it.
    expect(toggles[1]!.querySelector('.pulse-pv-thumb-wrap')?.childNodes).toHaveLength(0)
    expect(toggles.map(el => el.getAttribute('aria-expanded'))).toEqual(['false', 'false'])
    const reveal = (el: HTMLButtonElement) => document.getElementById(el.getAttribute('aria-controls')!)!
    // Only actions the row really has: no Watch without a VOD, From start only live.
    expect([...reveal(toggles[0]!).querySelectorAll('a, button')].map(el => el.textContent)).toEqual(['From start', 'Stats'])
    expect([...reveal(toggles[1]!).querySelectorAll('a, button')].map(el => el.textContent)).toEqual(['▶Watch', 'Stats'])

    await act(async () => { toggles[0]!.click() })
    expect(toggles[0]!.getAttribute('aria-expanded')).toBe('true')
    expect(toggles[0]!.closest('[data-open]')).not.toBeNull()
    await act(async () => { toggles[1]!.click() })
    expect(toggles.map(el => el.getAttribute('aria-expanded'))).toEqual(['false', 'true'])
    await act(async () => { toggles[1]!.click() })
    expect(node.querySelector('.pulse-pv-row[data-open]')).toBeNull()
  })

  it('an open Past streams row shows From start, Watch and Stats as quiet buttons, in that order', async () => {
    vi.mocked(sendBackgroundMessage).mockImplementation(async message => {
      if (message.type === 'LIST_PAST_VODS') {
        return {
          type: 'PAST_VODS',
          items: [{ streamId: 'stream-fixture-1', videoId: '123456', title: 'Fixture live stream', analyticsStatus: 'current-live' }],
        } as never
      }
      return { ok: false } as never
    })
    await render()
    const line = node.querySelector('.pulse-past-vod-actions')!
    expect([...line.querySelectorAll('a, button')].map(el => el.textContent)).toEqual(['From start', '▶Watch', 'Stats'])
    // Quiet, never filled: the panel keeps its one primary button.
    for (const el of line.querySelectorAll('a, button')) expect(el.className).toBe('pulse-quiet-btn')
    // The play mark is decoration: the link reads "Watch".
    expect(line.querySelector('.pulse-past-vod-play')?.getAttribute('aria-hidden')).toBe('true')
    // From start seeks this page, so it stays a button; Watch leaves for Twitch.
    expect(line.querySelector('button')?.textContent).toBe('From start')
    expect(link('▶Watch').getAttribute('href')).toBe('https://www.twitch.tv/videos/123456')
  })

  it('"From start" outside the live DVR window opens the stream analytics at #t=0', async () => {
    mountLivePlayerWithShortDvr()
    await render()
    await act(async () => { button('From start').click() })
    expect(openedUrls()).toEqual([`${STREAM_ANALYTICS}#t=0`])
    expect(node.textContent).toContain('outside Twitch’s live DVR window')
  })
})

// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PastVodsSection } from '../src/ui/PastVodsSection.tsx'
import { Overlay } from '../src/ui/Overlay.tsx'
import { overlayBaseStyles } from '../src/ui/overlayStyles.ts'
import { shadowStyles } from '../src/ui/theme.ts'
import { PanelErrorBoundary } from '../src/ui/PanelErrorBoundary.tsx'
import { StreamRecapSection } from '../src/ui/StreamRecapSection.tsx'
import { CoverageCard } from '../src/ui/CoverageCard.tsx'
import { SettingsWindow } from '../src/ui/settingsWindow/SettingsWindow.tsx'
import { resetSupporterAppearanceForTests } from '../src/ui/useSupporterAppearance.ts'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import offlinePulse from './e2e/fixtures/api/pulse-offline.json'
import { buildChange, EXTENSION_RECONNECT_MESSAGE } from '../src/shared/backgroundResponse.ts'
import type { PulsePayload } from '../src/shared/messages.ts'
import type { ExtensionVodPulseResponse } from '../src/types/vodPulseTypes.ts'
import { vodPulseToChannelPayload } from '../src/vod/vodPulseToChannelPayload.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// jsdom has no modal dialogs; browser runs cover focus and Escape.
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }
const VOD: TwitchPageContext = { kind: 'vod', login: null, vodId: '2806037629' }

function livePayload(): PulsePayload {
  return {
    login: 'fixturechan',
    isLive: true,
    tracking: true,
    streamId: 'stream-1',
    currentOffsetSeconds: 120,
    rollups: [],
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
  }
}

function vodStatus(coverageStatus: 'missing' | 'syncing', coverageMessage: string): ExtensionVodPulseResponse {
  return {
    mode: 'vod',
    vodId: '2806037629',
    provisional: false,
    channelLogin: 'fixturechan',
    coverageStatus,
    coverageMessage,
  } as ExtensionVodPulseResponse
}

type OverlayProps = Parameters<typeof Overlay>[0]

describe('Overlay load, error and dock states', () => {
  let node: HTMLDivElement
  let root: Root

  beforeEach(() => {
    // As if the worker had already injected content/recap.js.
    globalThis.__pulseRecap = { StreamRecapSection, PastVodsSection }
    const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.1' }), getURL: (path: string) => path },
      storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    // As if the worker had already injected content/settings-window.js.
    globalThis.__pulseSettingsWindow = SettingsWindow
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.mocked(sendBackgroundMessage).mockImplementation(async () => ({ ok: false }))
    delete globalThis.__pulseSettingsWindow
    delete globalThis.__pulseSettingsWindowHost
    vi.useRealTimers()
    delete globalThis.__pulseRecap
    delete globalThis.__pulseRecapHost
    vi.unstubAllGlobals()
  })

  async function render(props: Partial<OverlayProps>): Promise<void> {
    await act(async () => {
      root.render(
        <Overlay
          login="fixturechan"
          context={CHANNEL}
          payload={null}
          effectivePlacement="right"
          overlayMode="expanded"
          sidebarPart="full"
          sessionOpenedAtMs={1}
          {...props}
        />,
      )
    })
  }

  function text(): string {
    return node.textContent ?? ''
  }

  function headerStatus(): string | null {
    return node.querySelector('header.pulse-personal-banner span[aria-label]')?.textContent ?? null
  }

  function buttons(label: string): HTMLButtonElement[] {
    return [...node.querySelectorAll('button')].filter(button => button.textContent?.trim() === label)
  }

  describe('UX-3: floating Mini and Hide are sized by placement CSS, not the viewport', () => {
    for (const placement of ['right', 'bottom'] as const) {
      it(`collapsed and mini sections carry no inline 100% size in ${placement} placement`, async () => {
        await render({ effectivePlacement: placement, overlayMode: 'collapsed' })
        const collapsed = node.querySelector<HTMLElement>('section[aria-label="StreamPulse collapsed"]')
        expect(collapsed?.className).toContain(`placement-${placement}`)
        expect(collapsed?.style.width).toBe('')
        expect(collapsed?.style.height).toBe('')

        await render({ effectivePlacement: placement, overlayMode: 'mini' })
        const mini = node.querySelector<HTMLElement>('section[aria-label="StreamPulse mini overlay"]')
        expect(mini?.className).toContain(`placement-${placement}`)
        expect(mini?.style.width).toBe('')
        expect(mini?.style.height).toBe('')
      })
    }

    it('lets the placement CSS shrink the hidden pill to its content in right and bottom docks', async () => {
      const style = document.createElement('style')
      style.textContent = overlayBaseStyles + shadowStyles
      document.head.append(style)
      try {
        for (const placement of ['right', 'bottom'] as const) {
          await render({ effectivePlacement: placement, overlayMode: 'collapsed' })
          const collapsed = node.querySelector<HTMLElement>('section[aria-label="StreamPulse collapsed"]')!
          const computed = getComputedStyle(collapsed)
          expect(computed.position).toBe('fixed')
          expect(computed.width).toBe('auto')
          expect(computed.borderRadius).toBe('999px')
          // The bottom pill keeps its translateX(-50%) centring after the entry animation.
          if (placement === 'bottom') expect(computed.animationName).toBe('pulse-in-bottom')
        }
      } finally {
        style.remove()
      }
    })

    it('keeps the fill size for the sidebar body host', async () => {
      await render({ effectivePlacement: 'sidebar', sidebarSnapped: true, sidebarPart: 'body', sidebarTab: 'pulse', overlayMode: 'collapsed' })
      const collapsed = node.querySelector<HTMLElement>('section[aria-label="StreamPulse collapsed"]')
      expect(collapsed?.style.width).toBe('100%')
      expect(collapsed?.style.height).toBe('100%')

      // Inside chat ignores a saved Mini: the lit Pulse tab shows the full panel, never a strip over chat.
      await render({ effectivePlacement: 'sidebar', sidebarSnapped: true, sidebarPart: 'body', sidebarTab: 'pulse', overlayMode: 'mini' })
      expect(node.querySelector('section[aria-label="StreamPulse mini overlay"]')).toBeNull()
      expect(node.querySelector('[aria-label="StreamPulse overlay"]')).not.toBeNull()
    })
  })

  describe('UX-1 / LIFE-1: a load that never answers ends in an error card with Try now', () => {
    it('shows Still loading with Try now after ~10 s and switches to the error card after ~30 s', async () => {
      vi.useFakeTimers()
      await render({})
      expect(text()).toContain('Loading Pulse')
      expect(buttons('Try now')).toHaveLength(0)

      // Slow at 10 s (board :16411, 1B): a status row with Try now stands in for "Loading Pulse".
      await act(async () => { vi.advanceTimersByTime(10_000) })
      expect(text()).not.toContain('Loading Pulse')
      expect(node.querySelector('.pulse-slow[role="status"]')?.textContent).toContain('Still loadingTaking longer than usual.')
      expect(buttons('Try now')).toHaveLength(1)
      expect(buttons('Try now')[0]?.className).toBe('pulse-secondary-btn')

      await act(async () => { vi.advanceTimersByTime(20_000) })
      expect(text()).not.toContain('Still loading')
      expect(text()).toContain('StreamPulse isn’t answering')
      expect(buttons('Try now')).toHaveLength(1)
      expect(headerStatus()).toBe('Unavailable')
    })

    it("treats a cleared error ('') as no error, so the watchdog still ends the wait", async () => {
      // mount.tsx clears the error lane with '' (resolveOverlayErrorState: an explicit '' wins).
      vi.useFakeTimers()
      await render({ error: '' })
      expect(text()).toContain('Loading Pulse')
      expect(text()).not.toContain('StreamPulse isn’t answering')

      await act(async () => { vi.advanceTimersByTime(30_000) })
      expect(text()).not.toContain('Loading Pulse')
      expect(text()).toContain('StreamPulse isn’t answering')
      expect(buttons('Try now')).toHaveLength(1)
      expect(headerStatus()).toBe('Unavailable')
    })

    it('restarts the watchdog for a new channel session instead of carrying the old timeout', async () => {
      vi.useFakeTimers()
      await render({})
      await act(async () => { vi.advanceTimersByTime(30_000) })
      expect(text()).toContain('StreamPulse isn’t answering')

      await render({ login: 'otherchan', context: { kind: 'channel', login: 'otherchan', vodId: null }, sessionOpenedAtMs: 2 })
      expect(text()).toContain('Loading Pulse')
      expect(text()).not.toContain('StreamPulse isn’t answering')
    })

    it('renders a reported first-load error immediately, in viewer language on the hosted backend', async () => {
      await render({ error: 'pulse 500' })
      expect(text()).toContain('StreamPulse isn’t answering')
      expect(text()).not.toContain('Loading Pulse')
      expect(text()).not.toMatch(/stack running|api\.streampulse\.stream|pulse 500/)
      expect(buttons('Try now')).toHaveLength(1)
    })
  })

  describe('UX-2: missing or syncing replay data is a status, not an outage', () => {
    for (const [status, message] of [
      ['missing', 'No replay analytics have been indexed for this VOD yet.'],
      ['syncing', 'Replay Pulse is syncing this VOD'],
    ] as const) {
      it(`VOD ${status} shows the replay status card without "Can't reach" or an endless loader`, async () => {
        vi.useFakeTimers()
        await render({ context: VOD, login: '__vod__:2806037629', vodPulse: vodStatus(status, message), vodPulseLoading: false })
        await act(async () => { vi.advanceTimersByTime(30_000) })
        expect(text()).toContain(message)
        expect(buttons('Try now')).toHaveLength(1)
        expect(node.querySelector('.pulse-vod-state a')?.textContent).toBe('Open in the Hub (opens in a new tab)')
        expect(text()).not.toContain("Can't reach StreamPulse")
        expect(text()).not.toContain('stack running')
        expect(text()).not.toContain('Loading Pulse')
        expect(headerStatus()).not.toBe('Unavailable')
        expect(headerStatus()).not.toBe('Loading')
      })
    }

    it('a VOD Twitch does not list says so instead of "yet", and keeps Retry and Open in Analytics', async () => {
      // Production answer for a VOD id Twitch does not know (2026-10-09 probe).
      await render({
        context: VOD,
        login: '__vod__:2999999999',
        vodPulse: { mode: 'vod', vodId: null, provisional: false, coverageStatus: 'missing', coverageMessage: 'Twitch does not report this VOD.', resolutionState: 'vod_not_found' } as ExtensionVodPulseResponse,
        vodPulseLoading: false,
      })
      expect(text()).toContain('Twitch doesn’t list this VOD')
      expect(text()).toContain('It may be deleted, expired or private.')
      expect(text()).not.toContain('No replay data for this VOD yet')
      expect(buttons('Try now')).toHaveLength(1)
      expect(node.querySelector('.pulse-vod-state a')?.textContent).toBe('Open in the Hub (opens in a new tab)')
    })

    it('a stalled VOD load stops after 20 s with one error state, Retry and Open in Analytics', async () => {
      vi.useFakeTimers()
      await render({ context: VOD, login: '__vod__:2806037629', vodPulse: null, vodPulseLoading: true })
      expect(text()).toContain('Loading this replay')
      expect(text()).not.toContain('Loading Pulse')
      await act(async () => { vi.advanceTimersByTime(19_000) })
      expect(text()).toContain('Loading this replay')
      await act(async () => { vi.advanceTimersByTime(1_000) })
      expect(text()).toContain('We couldn’t load this replay')
      expect(text()).not.toContain('Loading this replay')
      expect(text()).not.toContain("Can't reach StreamPulse")
      expect(buttons('Try now')).toHaveLength(1)
      expect(node.querySelector<HTMLAnchorElement>('.pulse-vod-state a')?.href).toBe('https://streampulse.stream/analytics')
    })

    it('a replay never shows Live or Offline in the header, and names its own stream', async () => {
      await render({
        context: VOD,
        login: 'fixturechan',
        vodPulse: { ...vodStatus('syncing', 'Replay Pulse is syncing this VOD'), startedAt: '2026-07-10T12:00:00.000Z', durationSeconds: 8 * 3600 + 25 * 60, games: [{ gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 30300 }] },
        vodPulseLoading: false,
      })
      expect(headerStatus()).toBe('Replay')
      // The date and length only: the Games played strip is the one place that names games.
      const lead = node.querySelector('header.pulse-personal-banner p')?.textContent
      expect(lead).toContain('8h 25m')
      expect(lead).not.toContain('Just Chatting')
    })

    it.each([
      ['a normal replay', 8 * 3600 + 25 * 60, '8h 25m'],
      ['exactly 48 h', 172_800, '48h 0m'],
      ['a stream "longer" than 48 h (another stream mapped to this VOD)', 226_440, null],
      ['no length', 0, null],
    ] as const)('replay lead length for %s', async (_case, durationSeconds, length) => {
      await render({
        context: VOD,
        login: 'fixturechan',
        vodPulse: { ...vodStatus('syncing', 'Replay Pulse is syncing this VOD'), startedAt: '2026-07-10T12:00:00.000Z', durationSeconds, games: [{ gameName: 'Counter-Strike', offsetSeconds: 0, durationSeconds: 3600 }] },
        vodPulseLoading: false,
      })
      const lead = node.querySelector('header.pulse-personal-banner p')?.textContent ?? ''
      if (length) expect(lead).toContain(length)
      else expect(lead).not.toMatch(/\d+h \d+m|\d+m/)
      expect(lead).not.toContain('Counter-Strike')
    })

    // Oct 16 xQc (VOD 2902672687): the stream's close was recorded at 19h 43m,
    // its chat ends at 9h 26m and Twitch's VOD is 9h 22m. The header said
    // 19h 43m above a recap that said 9h 26m.
    it.each([
      ['this stream', '320853413088', '9h 26m', '19h 43m'],
      ['another stream', 'other-stream', '19h 43m', '9h 26m'],
    ] as const)('replay lead takes the recap length when the payload is %s', async (_case, payloadStreamId, shown, hidden) => {
      const vod = {
        ...vodStatus('syncing', 'Replay Pulse is syncing this VOD'),
        coverageStatus: 'partial',
        streamId: '320853413088',
        startedAt: '2026-10-16T22:26:40Z',
        durationSeconds: 71_033,
        timeline: {
          bucketSeconds: 60,
          points: Array.from({ length: 562 }, (_, index) => ({ offsetSeconds: 260 + index * 60, chatPerMin: 200, emotesPerMin: 100, score: 10 })),
        },
      } as ExtensionVodPulseResponse
      const payload = vodPulseToChannelPayload(vod, 'fixturechan')
      expect(payload).not.toBeNull()
      await render({ context: VOD, login: 'fixturechan', vodPulse: vod, payload: { ...payload!, streamId: payloadStreamId }, vodPulseLoading: false })
      const lead = node.querySelector('header.pulse-personal-banner p')?.textContent ?? ''
      expect(lead).toContain(shown)
      expect(lead).not.toContain(hidden)
    })

    it.each([
      ['stream_not_collected', 'No replay data for this VOD', 'Pulse wasn’t recording this channel’s chat during this stream.', 0],
      ['vod_not_found', 'Twitch doesn’t list this VOD', 'It may be deleted, expired or private.', 1],
      ['duration_implausible', 'No replay data for this VOD', 'could not be matched to one recorded stream', 0],
      ['', 'No replay data for this VOD yet', 'No replay analytics', 1],
    ] as const)('a %s replay says why, with Retry only when retrying can help', async (resolutionState, title, body, retries) => {
      await render({
        context: VOD,
        login: '__vod__:2859854973',
        vodPulse: {
          mode: 'vod', vodId: '2859854973', provisional: false, channelLogin: 'fixturechan', streamId: resolutionState === 'duration_implausible' ? undefined : '316772155990',
          coverageStatus: 'missing', coverageMessage: resolutionState === 'duration_implausible' ? 'This replay could not be matched to one recorded stream, so no other stream’s data is shown.' : 'No replay analytics have been indexed for this VOD yet.',
          resolutionState: resolutionState || undefined, retryable: !resolutionState,
        } as ExtensionVodPulseResponse,
        vodPulseLoading: false,
      })
      expect(text()).toContain(title)
      expect(text()).toContain(body)
      expect(buttons('Try now')).toHaveLength(retries)
      expect(node.querySelector<HTMLAnchorElement>('.pulse-vod-state a')?.textContent).toBe('Open in the Hub (opens in a new tab)')
      // No raw codes on screen: support details are a copy button.
      expect(text()).not.toContain('For support')
      if (resolutionState) expect(text()).not.toContain(resolutionState)
      expect(buttons('Copy support details')).toHaveLength(1)
    })

    it('a VOD that cannot be matched explains why, and still offers Retry and Open in Analytics', async () => {
      await render({
        context: VOD,
        login: '__vod__:2806037629',
        vodPulse: {
          mode: 'vod',
          vodId: null,
          provisional: false,
          channelLogin: 'ohnepixel',
          channelDisplayName: 'ohnePixel',
          streamId: '317950783460',
          coverageStatus: 'error',
          resolutionState: 'live_archive_conflict',
          retryable: false,
        } as ExtensionVodPulseResponse,
        vodPulseLoading: false,
      })
      expect(text()).toContain('We couldn’t match this VOD to a recorded stream')
      expect(text()).toContain('following ohnePixel’s chat')
      expect(text()).not.toContain('Archive verification failed')
      expect(buttons('Try now')).toHaveLength(1)
      const link = node.querySelector<HTMLAnchorElement>('.pulse-vod-state a')
      expect(link?.textContent).toBe('Open in the Hub (opens in a new tab)')
      expect(link?.href).toBe('https://streampulse.stream/analytics/ohnepixel/317950783460')
      expect(link?.rel).toBe('noopener noreferrer')
      // The support details are copied, never printed as raw codes.
      expect(text()).not.toContain('live_archive_conflict')
      const writeText = vi.fn(async () => {})
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
      await act(async () => { buttons('Copy support details')[0].click() })
      expect(writeText).toHaveBeenCalledWith('vod 2806037629 · stream 317950783460 · live_archive_conflict')
      expect(buttons('Support details copied')).toHaveLength(1)
      vi.unstubAllGlobals()
      expect(headerStatus()).toBe('Replay')
    })

    it('an orphaned VOD tab offers Reload page only, never a Retry through the dead port', async () => {
      await render({ context: VOD, login: '__vod__:2806037629', vodPulse: null, vodPulseLoading: false, error: EXTENSION_RECONNECT_MESSAGE })
      expect(text()).toContain('StreamPulse updatedReload this tab to reconnect. Chat keeps working.')
      expect(buttons('Reload page')).toHaveLength(1)
      expect(buttons('Retry')).toHaveLength(0)
      expect(buttons('Try now')).toHaveLength(0)
    })

    it('after an unpacked build swap, the card says to reload StreamPulse itself first', async () => {
      buildChange.note = 'Reload StreamPulse in your extensions page, then this tab.'
      try {
        await render({ context: VOD, login: '__vod__:2806037629', vodPulse: null, vodPulseLoading: false, error: EXTENSION_RECONNECT_MESSAGE })
        expect(text()).toContain('StreamPulse updatedReload StreamPulse in your extensions page, then this tab. Chat keeps working.')
        expect(buttons('Reload page')).toHaveLength(1)
        expect(buttons('Retry')).toHaveLength(0)
      } finally {
        delete buildChange.note
      }
    })
  })

  describe('UX-5 / LIFE-2: refresh failures over a chart use viewer copy', () => {
    it('never shows a raw error code in the refresh banner', async () => {
      await render({ payload: livePayload(), pageIsLive: true, error: 'extension_api_invalid_pulse_payload' })
      const banner = node.querySelector('.pulse-refresh-error')
      expect(banner?.querySelector('[role="status"]')?.textContent).toMatch(/^Live updates paused/)
      expect(banner?.textContent).toContain('Report issue')
      expect(text()).not.toContain('extension_api_invalid_pulse_payload')
    })

    it('keeps the render-crash error class out of the panel copy', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      function Crash(): never {
        throw new TypeError('boom')
      }
      await act(async () => {
        root.render(<PanelErrorBoundary><Crash /></PanelErrorBoundary>)
      })
      expect(text()).toContain('Pulse couldn’t draw this panel')
      expect(text()).not.toMatch(/type_error|unknown|\(/)
      expect(text()).toContain('Reload this tab to try again.')
      expect(node.querySelector('a')).toBeNull()
      expect([...node.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Reload page', 'Report issue'])
      consoleError.mockRestore()
    })

    it('a failed Full chart request shows viewer copy, not the transport message', async () => {
      vi.mocked(sendBackgroundMessage).mockImplementation(async message => {
        if (message.type === 'GET_PULSE' && message.window === 'full') {
          throw new Error('The message port closed before a response was received.')
        }
        return { ok: false }
      })
      // Without fullRollups the recap chart asks for the Full timeline on its own
      // when it mounts (here: on expanding the hidden panel of an open activation).
      const recap = { payload: { ...offlinePulse, fullRollups: undefined } as unknown as PulsePayload, pageIsLive: false }
      await render({ ...recap, overlayMode: 'collapsed' })
      await render({ ...recap, overlayMode: 'expanded' })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(vi.mocked(sendBackgroundMessage)).toHaveBeenCalledWith(expect.objectContaining({ type: 'GET_PULSE', window: 'full' }))
      expect(text()).toContain('Could not load full stream chart.')
      expect(text()).not.toContain('message port closed')
    })

    it('the recap error card never shows a raw poll error code', async () => {
      const recapProps = {
        payload: offlinePulse as unknown as PulsePayload,
        backendUrl: 'https://api.streampulse.stream',
        uiState: 'error' as const,
        isLive: false,
        onJump: vi.fn(),
        onAnalytics: vi.fn(),
        onOpenAnalytics: vi.fn(),
      }
      await act(async () => {
        root.render(<StreamRecapSection {...recapProps} pollError="extension_api_invalid_pulse_payload" />)
      })
      expect(text()).toContain('Stream recap is unavailable right now.')
      expect(text()).not.toContain('extension_api_invalid_pulse_payload')

      await act(async () => {
        root.render(<StreamRecapSection {...recapProps} pollError={EXTENSION_RECONNECT_MESSAGE} />)
      })
      expect(text()).toContain(EXTENSION_RECONNECT_MESSAGE)
    })

    it('a failed backfill job with an unmapped code still explains itself', async () => {
      await act(async () => {
        root.render(
          <CoverageCard
            source={{
              coverage: { state: 'backfill_failed', coverageStartOffsetSeconds: 900, hasFullStreamCoverage: false } as never,
              coverageStartOffsetSeconds: 900,
              vodId: '2806037629',
            }}
            busy={false}
            refreshed={false}
            job={{ jobId: 'job-1', status: 'failed', error: 'pulse_backfill_internal_42' } as never}
            onLoad={vi.fn()}
          />,
        )
      })
      expect(text()).toContain('Backfill failed.')
      expect(text()).not.toContain('pulse_backfill_internal_42')
      expect(buttons('Retry backfill')).toHaveLength(1)
    })

    it('asks an orphaned tab to reload instead of offering a Retry that cannot work', async () => {
      await render({ payload: livePayload(), pageIsLive: true, error: EXTENSION_RECONNECT_MESSAGE })
      const banner = node.querySelector('.pulse-refresh-error')
      expect(banner?.textContent).toContain('Reload this tab to reconnect.')
      expect(banner?.querySelector('button')?.textContent).toBe('Reload page')
    })

    it('after an unpacked build swap, the paused banner says to reload StreamPulse itself first', async () => {
      buildChange.note = 'Reload StreamPulse in your extensions page, then this tab.'
      try {
        await render({ payload: livePayload(), pageIsLive: true, error: EXTENSION_RECONNECT_MESSAGE })
        const banner = node.querySelector('.pulse-refresh-error')
        expect(banner?.querySelector('span')?.textContent).toBe('Reload StreamPulse in your extensions page, then this tab.')
        expect(banner?.querySelector('button')?.textContent).toBe('Reload page')
      } finally {
        delete buildChange.note
      }
    })
  })

  describe('LIFE-4: a growing live VOD page asks for past streams and clips as that VOD', () => {
    function liveDvrPayload(): PulsePayload {
      return { ...livePayload(), mode: 'live_dvr', vodId: '2806037629' } as PulsePayload
    }

    function sent(type: string): Record<string, unknown> | undefined {
      return vi.mocked(sendBackgroundMessage).mock.calls
        .map(([message]) => message as unknown as Record<string, unknown>)
        .find(message => message.type === type)
    }

    it('sends the page VOD id with LIST_PAST_VODS and GET_CLIP', async () => {
      vi.mocked(sendBackgroundMessage).mockClear()
      await render({ context: VOD, payload: liveDvrPayload(), pageIsLive: true })
      expect(sent('LIST_PAST_VODS')).toMatchObject({ login: 'fixturechan', contextVodId: '2806037629' })
      expect(sent('GET_CLIP')).toMatchObject({ login: 'fixturechan', vodId: '2806037629' })
    })

    it('a channel page still sends no VOD id', async () => {
      vi.mocked(sendBackgroundMessage).mockClear()
      await render({ payload: livePayload(), pageIsLive: true })
      expect(sent('LIST_PAST_VODS')).toMatchObject({ login: 'fixturechan', contextVodId: undefined })
      expect(sent('GET_CLIP')).toMatchObject({ login: 'fixturechan', vodId: undefined })
    })

    it('a refused stream-history request reads as a failed load, not "No stream history yet"', async () => {
      vi.mocked(sendBackgroundMessage).mockImplementation(async () => ({ error: 'unauthorized_sender' }) as never)
      await render({ context: VOD, payload: liveDvrPayload(), pageIsLive: true })
      expect(node.querySelector('[data-past-vods-state]')?.getAttribute('data-past-vods-state')).toBe('error')
      expect(text()).toContain("Couldn't load stream history")
      expect(text()).not.toContain('No stream history yet')
      expect(buttons('Retry stream history')).toHaveLength(1)
    })
  })

  describe('LIFE-5 / TWI-6: the Settings window never names the internal VOD placeholder', () => {
    async function openSettings(): Promise<void> {
      const entry = node.querySelector<HTMLButtonElement>('button[data-pulse-settings-entry="bottom-bar"]')
      expect(entry).not.toBeNull()
      await act(async () => { entry!.click() })
      // The window is a modal dialog outside the panel, straight under Pulse's root (here the page's body).
      expect(document.querySelector('#pulse-sw[open]')).not.toBeNull()
      expect(entry!.getAttribute('aria-expanded')).toBe('true')
      expect(document.body.textContent).not.toContain('__vod__')
    }

    it('leaves the placeholder out of the menu and the header while the VOD owner is unknown', async () => {
      await render({
        context: VOD,
        login: '__vod__:2806037629',
        backendUrl: 'https://api.streampulse.stream',
        vodPulse: vodStatus('missing', 'No replay analytics have been indexed for this VOD yet.'),
        vodPulseLoading: false,
      })
      await openSettings()
      expect(node.querySelector('.pulse-channel-link')).toBeNull()
      expect(text()).not.toContain('__vod__')
    })

    it('names the channel in the header, as a link to its page, once the VOD names it', async () => {
      await render({
        context: VOD,
        login: 'fixturechan',
        backendUrl: 'https://api.streampulse.stream',
        vodPulse: vodStatus('missing', 'No replay analytics have been indexed for this VOD yet.'),
        vodPulseLoading: false,
      })
      const link = node.querySelector<HTMLAnchorElement>('a.pulse-channel-link')
      expect(link?.textContent).toBe('fixturechan')
      expect(link?.getAttribute('href')).toBe('https://streampulse.stream/analytics/fixturechan')
      expect(link?.getAttribute('target')).toBe('_blank')
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer')
      await openSettings()
      expect(text()).not.toContain('__vod__')
    })
  })
  describe('The Settings window arrives as its own script', () => {
    const vodRender = {
      context: VOD,
      login: 'fixturechan',
      vodPulse: vodStatus('missing', 'No replay analytics have been indexed for this VOD yet.'),
      vodPulseLoading: false,
    } as const

    function settingsEntry(): HTMLButtonElement {
      const entry = node.querySelector<HTMLButtonElement>('button[data-pulse-settings-entry="bottom-bar"]')
      expect(entry).not.toBeNull()
      return entry!
    }

    const menuOpen = () => document.querySelector('#pulse-sw[open]')

    it('keeps the panel as it is until the script is in, then opens the window over it', async () => {
      delete globalThis.__pulseSettingsWindow
      let inject!: () => void
      vi.mocked(sendBackgroundMessage).mockImplementation(async message => {
        // A connected tab: a tab that lost the extension shows only Reload page.
        if (message.type === 'HEALTH') return { type: 'HEALTH', ok: true } as never
        if (message.type !== 'SETTINGS_WINDOW_SCRIPT') return { ok: false } as never
        await new Promise<void>(done => { inject = done })
        globalThis.__pulseSettingsWindow = SettingsWindow
        return { type: 'SETTINGS_WINDOW_SCRIPT', ok: true }
      })
      await render(vodRender)
      await act(async () => { settingsEntry().click() })
      expect(menuOpen()).toBeNull()
      expect(settingsEntry().getAttribute('aria-expanded')).toBe('false')
      await act(async () => { inject() })
      expect(menuOpen()).not.toBeNull()
      expect(settingsEntry().getAttribute('aria-expanded')).toBe('true')
      expect(document.querySelector('#pulse-sw [data-settings-host-cta="moments"]')).not.toBeNull()
      // The panel stays under the window.
      expect(node.querySelector('.pulse-panel-view-settings')).toBeNull()
    })

    it('falls back to the settings page on click only, then tries inline again', async () => {
      delete globalThis.__pulseSettingsWindow
      vi.mocked(sendBackgroundMessage).mockImplementation(async message => (
        message.type === 'SETTINGS_WINDOW_SCRIPT' ? { type: 'SETTINGS_WINDOW_SCRIPT', ok: false } : { ok: false }
      ) as never)
      await render(vodRender)
      await act(async () => { settingsEntry().focus() })
      expect(sendBackgroundMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'OPEN_SETTINGS_HOST' }))
      await act(async () => { settingsEntry().click() })
      expect(sendBackgroundMessage).toHaveBeenCalledWith({ type: 'OPEN_SETTINGS_HOST', section: 'pulse' })
      expect(menuOpen()).toBeNull()
      vi.mocked(sendBackgroundMessage).mockImplementation(async message => {
        if (message.type !== 'SETTINGS_WINDOW_SCRIPT') return { ok: false } as never
        globalThis.__pulseSettingsWindow = SettingsWindow
        return { type: 'SETTINGS_WINDOW_SCRIPT', ok: true }
      })
      await act(async () => { settingsEntry().click() })
      expect(menuOpen()).not.toBeNull()
    })
  })

  describe('supporter-door 1A: the Supporter chip in the header', () => {
    const chip = () => node.querySelector<HTMLButtonElement>('button[data-supporter-door="header"]')
    const opened = () => document.querySelector('#pulse-sw[open]')
    const selectedTab = () => document.querySelector('#pulse-sw [role="tab"][aria-selected="true"]')?.getAttribute('data-sw-section')
    const FRAMED = { version: '0.2.1', web_accessible_resources: [{ resources: ['window-frame/index.html', 'window-frame/supporter.html'], matches: ['https://www.twitch.tv/*'], use_dynamic_url: true }] }
    function stubFramed() {
      const storage = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }
      vi.stubGlobal('chrome', {
        runtime: { id: 'test', getManifest: () => FRAMED, getURL: (path: string) => `chrome-extension://dynamic/${path}` },
        storage: { sync: storage, local: storage, session: storage, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
      })
      // A connected tab: a tab that lost the extension shows only Reload page.
      vi.mocked(sendBackgroundMessage).mockImplementation(async message => (
        message.type === 'HEALTH' ? { type: 'HEALTH', ok: true } : { ok: false }
      ) as never)
    }
    beforeEach(() => { resetSupporterAppearanceForTests() })
    afterEach(() => { resetSupporterAppearanceForTests() })

    it('opens the Supporter page if the framed window failed to load', async () => {
      stubFramed()
      delete globalThis.__pulseSettingsWindow
      await render({})
      await act(async () => { chip()!.click() })
      expect(sendBackgroundMessage).toHaveBeenCalledWith({ type: 'OPEN_SETTINGS_HOST', section: 'supporter' })
      expect(opened()).toBeNull()
    })

    it('shows a quiet chip when not a Supporter; with no framed page it opens the StreamPulse page', async () => {
      await render({})
      expect(chip()?.textContent).toBe('Supporter')
      expect(chip()!.className).toContain('pulse-quiet-btn')
      vi.mocked(sendBackgroundMessage).mockClear()
      await act(async () => { chip()!.click() })
      expect(vi.mocked(sendBackgroundMessage)).toHaveBeenCalledWith({ type: 'OPEN_SETTINGS_HOST', section: 'supporter' })
      expect(opened()).toBeNull()
    })

    it('hides for a Supporter, from the check the header already runs', async () => {
      vi.mocked(sendBackgroundMessage).mockImplementation(async message => (
        message.type === 'SUPPORTER_APPEARANCE' ? { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 60_000, perks: true } : { ok: false }
      ) as never)
      await render({})
      expect(chip()).toBeNull()
    })

    it('opens the window on the framed Supporter tab', async () => {
      stubFramed()
      await render({})
      await act(async () => { chip()!.click() })
      expect(opened()).not.toBeNull()
      expect(selectedTab()).toBe('supporter')
      expect(document.querySelector<HTMLIFrameElement>('#pulse-sw iframe.pulse-sw-frame')!.getAttribute('src')).toBe('chrome-extension://dynamic/window-frame/supporter.html')
    })

    it('keeps Supporter mounted while the channel resolves, then releases it on navigation', async () => {
      stubFramed()
      await render({})
      await act(async () => { chip()!.click() })
      const frame = document.querySelector('#pulse-sw iframe.pulse-sw-frame')
      expect(frame).not.toBeNull()
      await render({ payload: livePayload() })
      expect(opened()).not.toBeNull()
      expect(document.querySelector('#pulse-sw iframe.pulse-sw-frame')).toBe(frame)
      await render({ login: 'anotherchan', context: { ...CHANNEL, login: 'anotherchan' } })
      expect(opened()).toBeNull()
      expect(frame!.isConnected).toBe(false)
    })

    it('detaches the Supporter frame on close and reopens a fresh one', async () => {
      stubFramed()
      await render({})
      await act(async () => { chip()!.click() })
      const frame = document.querySelector('#pulse-sw iframe.pulse-sw-frame')!
      await act(async () => { document.querySelector<HTMLButtonElement>('#pulse-sw [aria-label="Close settings"]')!.click() })
      expect(opened()).toBeNull()
      expect(frame.isConnected).toBe(false)
      await act(async () => { chip()!.click() })
      expect(selectedTab()).toBe('supporter')
      expect(document.querySelectorAll('#pulse-sw iframe.pulse-sw-frame')).toHaveLength(1)
    })

    it('opens it once for a fresh ask from the toolbar popup, never for a stale one', async () => {
      stubFramed()
      await render({ settingsAsk: { section: 'supporter', at: Date.now() - 10_000 } })
      expect(opened()).toBeNull()
      await render({ settingsAsk: { section: 'supporter', at: Date.now() } })
      expect(opened()).not.toBeNull()
      expect(selectedTab()).toBe('supporter')
    })

    it.each([['pulse', 'panel'], ['moments', 'moments']] as const)('opens it at the popup’s %s', async (section, tab) => {
      stubFramed()
      await render({ settingsAsk: { section, at: Date.now() } })
      expect(opened()).not.toBeNull()
      expect(selectedTab()).toBe(tab)
    })
  })
})

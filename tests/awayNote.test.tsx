// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { Overlay } from '../src/ui/Overlay.tsx'
import { awayDurationText, momentsWhileAway } from '../src/ui/awayNote.ts'
import liveReady from './e2e/fixtures/api/pulse-live-ready.json'
import coverageActive from './e2e/fixtures/api/coverage-active.json'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

/**
 * While you were away: after the tab was hidden 5+ minutes on a live channel,
 * the Chat tab shows one note above the chat box with the moments missed,
 * read from the payload the live poll fetched on coming back.
 */

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function at(offsetSeconds: number, score = 50, collecting = false): LiveHeatPoint {
  return {
    minuteTs: new Date(Date.UTC(2026, 10, 22, 12) + offsetSeconds * 1000).toISOString(),
    offsetSeconds,
    score,
    estimated: false,
    reason: 'chat_spike',
    reasonLabel: 'Chat spike',
    chatCount: 10,
    emoteCount: 1,
    topEmotes: [],
    collecting,
  }
}

describe('the moments missed', () => {
  it('counts the finished moments after the hidden point, up to the return, and names the biggest', () => {
    const found = momentsWhileAway([at(3000, 90), at(3700, 40), at(4100, 80), at(4500, 99, true), at(4800, 99)], 3600, 4600)
    expect(found?.count).toBe(2)
    expect(found?.top.offsetSeconds).toBe(4100)
  })

  it('has nothing to say when no moment happened in that time', () => {
    expect(momentsWhileAway([at(3000, 90)], 3600, 4600)).toBeNull()
  })

  it('does not count a moment seen before leaving whose minute moved since', () => {
    const found = momentsWhileAway([at(3620, 90), at(4100, 80)], 3600, 4600, [3540])
    expect(found?.count).toBe(1)
    expect(found?.top.offsetSeconds).toBe(4100)
  })

  it('says how long the tab was away', () => {
    expect(awayDurationText(18)).toBe('18 min')
    expect(awayDurationText(60)).toBe('1 h')
    expect(awayDurationText(65)).toBe('1 h 5 min')
  })
})

const CHANNEL: TwitchPageContext = { kind: 'channel', login: 'fixturechan', vodId: null }
type OverlayProps = Parameters<typeof Overlay>[0]

const base = liveReady as unknown as PulsePayload
const peak = base.peaks![0]
const minutes = Array.from({ length: 18 }, (_, i) => ({ ...base.rollups.at(-1)!, offsetSeconds: 3660 + i * 60 }))
/** The poll on coming back, 18 minutes on: two peaks happened, the later one bigger. */
const back = {
  ...base,
  currentOffsetSeconds: 3600 + 18 * 60 + 20,
  rollups: [...base.rollups, ...minutes],
  peaks: [
    ...base.peaks!,
    { ...peak, offsetSeconds: 3960, score: 70, topEmotes: [{ ...peak.topEmotes![0], name: 'KEKW' }] },
    { ...peak, offsetSeconds: 4380, score: 95, topEmotes: [{ ...peak.topEmotes![0], name: 'OMEGALUL' }] },
  ],
} as PulsePayload
const quiet = { ...back, peaks: base.peaks } as PulsePayload

describe('Overlay While you were away', () => {
  let node: HTMLDivElement
  let root: Root
  let visibility: DocumentVisibilityState
  let nowMs: number

  beforeEach(() => {
    const sync = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }
    vi.stubGlobal('chrome', {
      runtime: { id: 'test', getManifest: () => ({ version: '0.2.8' }), getURL: (path: string) => path },
      storage: { sync, local: sync, session: sync, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    visibility = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    nowMs = Date.UTC(2026, 10, 26, 2)
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs)
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.restoreAllMocks()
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
          effectivePlacement="sidebar"
          sidebarSnapped
          sidebarPart="body"
          sidebarTab="chat"
          overlayMode="expanded"
          sessionOpenedAtMs={1}
          {...props}
        />,
      )
    })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  }

  async function away(minutesAway: number): Promise<void> {
    await act(async () => {
      visibility = 'hidden'
      document.dispatchEvent(new Event('visibilitychange'))
    })
    nowMs += minutesAway * 60_000
    await act(async () => {
      visibility = 'visible'
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }

  const note = () => node.querySelector('[data-away-note="true"]')
  const status = () => node.querySelector('[role="status"]')?.textContent

  it('shows the moments missed above the chat box, once the poll on coming back lands', async () => {
    const onChatNoteChange = vi.fn()
    await render({ onChatNoteChange })
    expect(node.textContent).toBe('')
    await away(18)
    await render({ onChatNoteChange })
    expect(note()).toBeNull()
    await render({ onChatNoteChange, payload: back })
    expect(note()?.textContent).toContain('While you were away · 18 min')
    // Time first, as the mini dock's line: a narrow chat cuts the emote, not the time.
    expect(note()?.querySelector('.pulse-mini-moment-detail > .pulse-mini-moment-time')).not.toBeNull()
    expect(note()?.textContent).toMatch(/ · biggest of 2 · OMEGALUL$/)
    expect(node.querySelector('.pulse-mini-dock-main')?.getAttribute('aria-label')).toMatch(/^Open in Pulse\. While you were away, 18 min: 2 moments, biggest at .+, led by OMEGALUL\.$/)
    expect(onChatNoteChange).toHaveBeenLastCalledWith(true)
  })

  it('announces the note once it is on screen, not as it mounts', async () => {
    await render()
    await away(18)
    await render({ payload: back })
    expect(note()).not.toBeNull()
    expect(status()).toBe('')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })
    expect(status()).toMatch(/^While you were away, 18 min: 2 moments, biggest at .+, led by OMEGALUL\.$/)
  })

  it('closes on ×, and the host goes back to Twitch with focus on its chat box', async () => {
    const onChatNoteChange = vi.fn()
    await render({ onChatNoteChange })
    await away(18)
    await render({ onChatNoteChange, payload: back })
    await act(async () => { (node.querySelector('button[aria-label="Dismiss"]') as HTMLButtonElement).click() })
    expect(note()).toBeNull()
    expect(onChatNoteChange).toHaveBeenLastCalledWith(false, true)
  })

  it('opens Pulse from the note, which closes it', async () => {
    const onSidebarTabChange = vi.fn()
    const onChatNoteChange = vi.fn()
    await render({ onSidebarTabChange, onChatNoteChange })
    await away(18)
    await render({ onSidebarTabChange, onChatNoteChange, payload: back })
    await act(async () => { (node.querySelector('.pulse-mini-dock-main') as HTMLButtonElement).click() })
    expect(onSidebarTabChange).toHaveBeenCalledWith('pulse', 'user')
    await render({ onSidebarTabChange, onChatNoteChange, payload: back, sidebarTab: 'pulse' })
    expect(note()).toBeNull()
    expect(onChatNoteChange).toHaveBeenLastCalledWith(false, false)
    await render({ onSidebarTabChange, onChatNoteChange, payload: back })
    expect(note()).toBeNull()
  })

  it('opens the full panel with a saved Mini, where the moments are listed', async () => {
    // Inside chat ignores a saved Mini: the note opens the Pulse tab on the full panel and
    // leaves the saved mode alone (it applies again when Pulse floats).
    const onSidebarTabChange = vi.fn()
    const onOverlayModeChange = vi.fn()
    await render({ onSidebarTabChange, onOverlayModeChange, overlayMode: 'mini' })
    await away(18)
    await render({ onSidebarTabChange, onOverlayModeChange, overlayMode: 'mini', payload: back })
    await act(async () => { (node.querySelector('.pulse-mini-dock-main') as HTMLButtonElement).click() })
    expect(onSidebarTabChange).toHaveBeenCalledWith('pulse', 'user')
    expect(onOverlayModeChange).not.toHaveBeenCalledWith('mini')
    await render({ onSidebarTabChange, onOverlayModeChange, overlayMode: 'mini', payload: back, sidebarTab: 'pulse' })
    expect(node.querySelector('section[aria-label="StreamPulse mini overlay"]')).toBeNull()
    expect(node.querySelector('[aria-label="StreamPulse overlay"]')).not.toBeNull()
  })

  it('says nothing when the stream changed while away', async () => {
    await render()
    await away(18)
    await render({ payload: { ...back, streamId: 'stream-fixture-2' } as PulsePayload })
    expect(note()).toBeNull()
  })

  it('does not count a moment that was there before leaving and moved its minute since', async () => {
    const before = { ...base, peaks: [{ ...peak, offsetSeconds: 3540 }] } as PulsePayload
    const moved = {
      ...back,
      peaks: [
        { ...peak, offsetSeconds: 3620 },
        { ...peak, offsetSeconds: 3960, score: 70, topEmotes: [{ ...peak.topEmotes![0], name: 'KEKW' }] },
      ],
    } as PulsePayload
    await render({ payload: before })
    await away(18)
    await render({ payload: moved })
    expect(note()?.textContent).toMatch(/ · 1 moment · KEKW$/)
  })

  it('says nothing after a short glance away, or when nothing happened', async () => {
    await render()
    await away(4)
    await render({ payload: back })
    expect(note()).toBeNull()
    await render({ payload: base })
    await away(18)
    await render({ payload: quiet })
    expect(note()).toBeNull()
  })

  it('says nothing when the poll on coming back is late, or on the Pulse tab', async () => {
    await render()
    await away(18)
    nowMs += 120_000
    await render({ payload: back })
    expect(note()).toBeNull()
    await render({ payload: base, sidebarTab: 'pulse' })
    await away(18)
    await render({ payload: back, sidebarTab: 'pulse' })
    expect(note()).toBeNull()
  })
})

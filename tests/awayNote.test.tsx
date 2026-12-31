// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { HOSTED_CHUNK_FILES } from '../src/background/injectChunk.ts'
import type { AwayCardProps } from '../src/shared/awayCardContract.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { AwayCard } from '../src/ui/AwayCard.tsx'
import { Overlay } from '../src/ui/Overlay.tsx'
import { awayDurationText, momentsWhileAway } from '../src/ui/awayNote.ts'
import liveReady from './e2e/fixtures/api/pulse-live-ready.json'
import coverageActive from './e2e/fixtures/api/coverage-active.json'
import type { ExtensionCoverageTierResponse, PulsePayload } from '../src/shared/messages.ts'
import type { TwitchPageContext } from '../src/content/twitch.ts'

/**
 * While you were away: after the tab was hidden 5+ minutes on a live channel,
 * the Chat tab shows one note above the chat box with the moments missed,
 * read from the payload the live poll fetched on coming back. The card is its
 * own script (content/away-card.js); with more than one moment it opens into
 * them (away card board ★E1, 11 Dec).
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
    // All of them for the card's list, the biggest first.
    expect(found?.moments.map(point => point.offsetSeconds)).toEqual([4100, 3700])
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
    // content/away-card.js, as if the worker had injected it.
    globalThis.__pulseAwayCard = AwayCard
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
    delete globalThis.__pulseAwayCard
    delete globalThis.__pulseAwayCardHost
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
  /** Opens the card's list, then See them in Pulse. */
  async function openPulse(): Promise<void> {
    await act(async () => { (node.querySelector('.pulse-mini-dock-main') as HTMLButtonElement).click() })
    await act(async () => { (node.querySelector('.pulse-awaycard-more') as HTMLButtonElement).click() })
  }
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
    // Time of the biggest moment, then how many; the emote is its picture, never its name.
    expect(note()?.querySelector('.pulse-mini-moment-detail')?.textContent).toMatch(/^(about )?\d+m ago · 2 moments$/)
    expect(node.querySelector('.pulse-awaycard-face img')?.getAttribute('alt')).toBe('OMEGALUL')
    expect(node.querySelector('.pulse-mini-dock-main')?.textContent).not.toMatch(/OMEGALUL|KEKW/)
    // With two, the card opens into them rather than into Pulse.
    const head = node.querySelector('.pulse-mini-dock-main')
    expect(head?.getAttribute('aria-label')).toMatch(/^While you were away, 18 min: 2 moments, biggest at .+, led by OMEGALUL\.$/)
    expect(head?.getAttribute('aria-expanded')).toBe('false')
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

  it('opens Pulse from the list in the card, which closes it', async () => {
    const onSidebarTabChange = vi.fn()
    const onChatNoteChange = vi.fn()
    await render({ onSidebarTabChange, onChatNoteChange })
    await away(18)
    await render({ onSidebarTabChange, onChatNoteChange, payload: back })
    await openPulse()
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
    await openPulse()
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
    // One moment: when it was and its chat/min, its emote a picture.
    expect(note()?.querySelector('.pulse-mini-moment-detail')?.textContent).toMatch(/^(about )?\d+m ago · 140 chat\/min$/)
    expect(node.querySelector('.pulse-awaycard-face img')?.getAttribute('alt')).toBe('KEKW')
    expect(node.querySelector('.pulse-mini-dock-main')?.getAttribute('aria-label')).toMatch(/^Open in Pulse\. While you were away, 18 min: 1 moment, at .+, led by KEKW\.$/)
  })

  it('closes, leaving chat clear, when its script will not load', async () => {
    delete globalThis.__pulseAwayCard
    const onChatNoteChange = vi.fn()
    await render({ onChatNoteChange })
    await away(18)
    await render({ onChatNoteChange, payload: back })
    expect(note()).toBeNull()
    expect(onChatNoteChange).toHaveBeenCalledWith(true)
    expect(onChatNoteChange).toHaveBeenLastCalledWith(false, false)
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

const emote = (name: string) => ({ ...peak.topEmotes![0], name })
/** A moment with 312 chat/min, led by `name`, or with no emote. */
function moment(offsetSeconds: number, name?: string, chatCount = 312): LiveHeatPoint {
  return { ...at(offsetSeconds), chatCount, topEmotes: name ? [emote(name)] : [] }
}

describe('the away card', () => {
  let node: HTMLDivElement
  let root: Root
  let sized: (() => void) | undefined

  beforeEach(() => {
    sized = undefined
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { sized = callback }
      observe() {}
      disconnect() {}
    })
    node = document.createElement('div')
    document.body.append(node)
    root = createRoot(node)
  })

  afterEach(() => {
    act(() => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  })

  async function card(moments: LiveHeatPoint[], props: Partial<AwayCardProps> = {}): Promise<void> {
    await act(async () => {
      root.render(
        <AwayCard
          note={{ awayMinutes: 18, count: moments.length, top: moments[0], moments }}
          nowOffset={4700}
          backendUrl="https://api.streampulse.stream"
          onOpen={() => undefined}
          onDismiss={() => undefined}
          {...props}
        />,
      )
    })
  }
  const head = () => node.querySelector('.pulse-mini-dock-main') as HTMLButtonElement
  const rows = () => [...node.querySelectorAll<HTMLButtonElement>('.pulse-awaycard-row')]
  const list = () => node.querySelector('.pulse-awaycard-list')

  it('opens into its moments, oldest first with the biggest marked: each row the emote picture, when, and chat/min', async () => {
    const onOpen = vi.fn()
    await card([moment(4380, 'OMEGALUL'), moment(3960, 'KEKW', 120)], { onOpen })
    // Closed: the list is out of reach.
    expect(list()?.hasAttribute('inert')).toBe(true)
    await act(async () => { head().click() })
    expect(head().getAttribute('aria-expanded')).toBe('true')
    expect(head().getAttribute('aria-controls')).toBe(list()?.id)
    expect(node.querySelector('.pulse-awaycard')?.classList.contains('pulse-awaycard-open')).toBe(true)
    expect(list()?.hasAttribute('inert')).toBe(false)
    expect(rows()).toHaveLength(2)
    expect(rows().map(row => row.querySelector('img')?.getAttribute('alt'))).toEqual(['KEKW', 'OMEGALUL'])
    // The head gives the count alone once the rows give the times.
    expect(head().querySelector('.pulse-mini-moment-detail')?.textContent).toBe('2 moments')
    expect(rows().map(row => row.textContent)).toEqual([
      expect.stringMatching(/^\d+m ago · 120 chat\/min$/),
      expect.stringMatching(/^\d+m ago · 312 chat\/min · biggest$/),
    ])
    expect(rows()[1].getAttribute('aria-label')).toMatch(/^Jump in player to the moment at .+, led by OMEGALUL, 312 chat\/min$/)
    expect(node.querySelector('.pulse-awaycard-more')?.textContent).toBe('See them in Pulse ›')
    await act(async () => { (node.querySelector('.pulse-awaycard-more') as HTMLButtonElement).click() })
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('closes its list on Esc, with focus back on the card', async () => {
    await card([moment(4380, 'OMEGALUL'), moment(3960, 'KEKW')])
    await act(async () => { head().click() })
    rows()[1].focus()
    await act(async () => { rows()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(head().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(head())
  })

  it('plays a row with the panel\'s Jump, and a failed one offers Open in the Hub under it', async () => {
    const onJump = vi.fn(async () => ({ ok: false, text: 'Couldn’t jump · Try again' }))
    const onAnalytics = vi.fn()
    const moments = [moment(4380, 'OMEGALUL'), moment(3960, 'KEKW')]
    await card(moments, { onJump, onAnalytics, jumpLabel: 'Jump in VOD' })
    await act(async () => { head().click() })
    expect(rows()[1].getAttribute('aria-label')).toMatch(/^Jump in VOD to the moment at /)
    await act(async () => { rows()[1].click() })
    expect(onJump).toHaveBeenCalledWith(moments[0])
    const second = node.querySelectorAll('.pulse-awaycard-rows > li')[1]
    expect(second.querySelector('.pulse-mini-note.pulse-note-warn')?.textContent).toBe('Couldn’t jump · Try again')
    expect([...node.querySelectorAll('[role="status"]')].map(el => el.textContent)).toContain('Couldn’t jump · Try again')
    await act(async () => { (second.querySelector('.pulse-mini-note-link') as HTMLButtonElement).click() })
    expect(onAnalytics).toHaveBeenCalledWith(moments[0])
  })

  it('moves focus from Open in the Hub to its row as the note goes; tooltips leave the emote name out', async () => {
    vi.useFakeTimers()
    try {
      const onJump = vi.fn(async () => ({ ok: false, text: 'Couldn’t jump · Try again' }))
      await card([moment(4380, 'OMEGALUL'), moment(3960, 'KEKW')], { onJump, onAnalytics: () => undefined })
      await act(async () => { head().click() })
      expect(rows()[1].getAttribute('aria-label')).toContain('led by OMEGALUL')
      expect(rows()[1].title).not.toContain('OMEGALUL')
      expect(head().title).not.toContain('OMEGALUL')
      await act(async () => { rows()[1].click() })
      node.querySelector<HTMLButtonElement>('.pulse-mini-note-link')!.focus()
      await act(async () => { vi.advanceTimersByTime(5000) })
      expect(node.querySelector('.pulse-mini-note-link')).toBeNull()
      expect(document.activeElement).toBe(rows()[1])
    } finally {
      vi.useRealTimers()
    }
  })

  it('with one moment, opens Pulse and plays it from its own button; no emote shows the logo and the kind', async () => {
    const onOpen = vi.fn()
    const onJump = vi.fn(async () => ({ ok: true, text: 'Jumped to 1:13:00' }))
    const only = moment(4380)
    await card([only], { onOpen, onJump })
    expect(list()).toBeNull()
    expect(head().hasAttribute('aria-expanded')).toBe(false)
    expect(head().getAttribute('aria-label')).toMatch(/^Open in Pulse\. While you were away, 18 min: 1 moment, at [^,]+\.$/)
    expect(head().querySelector('.pulse-mini-brand-mark')).not.toBeNull()
    expect(node.querySelector('.pulse-mini-moment-detail')?.textContent).toMatch(/^(about )?\d+m ago · Chat spike · 312 chat\/min$/)
    expect(node.querySelector('.pulse-mini-moment-detail span[style]')?.textContent).toBe('Chat spike')
    await act(async () => { head().click() })
    expect(onOpen).toHaveBeenCalledTimes(1)
    const play = node.querySelector('.pulse-mini-jump') as HTMLButtonElement
    expect(play.getAttribute('aria-label')).toMatch(/^Jump in player to the moment at .+, 312 chat\/min$/)
    await act(async () => { play.click() })
    expect(onJump).toHaveBeenCalledWith(only)
    expect(node.querySelector('.pulse-awaycard > .pulse-mini-note-row .pulse-mini-note')?.textContent).toBe('Jumped to 1:13:00')
    expect(node.querySelector('.pulse-awaycard')!.classList.contains('pulse-mini-dock-noted')).toBe(true)
  })

  it('lists four and leaves the rest to Pulse', async () => {
    await card(Array.from({ length: 6 }, (_, i) => moment(4400 - i * 100, `E${i}`)))
    await act(async () => { head().click() })
    expect(rows()).toHaveLength(4)
    expect(node.querySelector('.pulse-awaycard-more')?.textContent).toBe('See all 6 in Pulse ›2 more')
  })

  it('says its height with its margins, so the strip over chat grows with the list', async () => {
    const onHeight = vi.fn()
    await card([moment(4380, 'OMEGALUL'), moment(3960, 'KEKW')], { onHeight })
    Object.defineProperty(node.querySelector('.pulse-awaycard'), 'offsetHeight', { configurable: true, value: 180 })
    sized?.()
    expect(onHeight).toHaveBeenLastCalledWith(180 + 10 + 6)
  })
})

describe('the away card script', () => {
  it('is a fixed file the worker injects on an exact, empty message', () => {
    expect(HOSTED_CHUNK_FILES.AWAY_CARD_SCRIPT).toBe('content/away-card.js')
    expect(parseBackgroundRequest({ type: 'AWAY_CARD_SCRIPT' })).toEqual({ type: 'AWAY_CARD_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'AWAY_CARD_SCRIPT', file: 'content/other.js' })).toBeNull()
  })
})

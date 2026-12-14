// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { MiniDock } from '../src/ui/MiniDock.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The Mini dock shows the first row of the panel's Top moments list, with a
 * Jump that does what the list's Jump does. With no moment it looks as before.
 */

const point: LiveHeatPoint = {
  minuteTs: '2026-06-11T12:05:00.000Z',
  offsetSeconds: 300,
  score: 95,
  estimated: false,
  reason: 'chat_spike',
  reasonLabel: 'Chat spike',
  chatCount: 40,
  emoteCount: 3,
  topEmotes: [],
  collecting: false,
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function renderDock(props: Partial<Parameters<typeof MiniDock>[0]> = {}) {
  const handlers = { onExpand: vi.fn(), onHide: vi.fn(), onJumpTopMoment: vi.fn() }
  act(() => {
    root.render(
      <MiniDock
        login="test"
        payload={null}
        tracking
        trackBusy={false}
        {...handlers}
        {...props}
      />,
    )
  })
  return handlers
}

describe('Mini dock top moment', () => {
  it('shows the top moment with its time and reason, and Jump jumps to it', () => {
    const handlers = renderDock({ topMoment: point })
    const moment = host.querySelector('[data-mini-top-moment="true"]')
    expect(moment?.textContent).toContain('Top moment')
    expect(moment?.textContent).toContain('about 0:05:00')
    expect(moment?.textContent).toContain('Chat spike')
    // The moment replaces the brand and status line.
    expect(host.querySelector('.pulse-mini-brand')).toBeNull()

    const jump = host.querySelector<HTMLButtonElement>('[data-mini-top-moment-jump="true"]')!
    // Icon only at 324 px: the name and tooltip say Jump.
    expect(jump.textContent).toBe('')
    expect(jump.getAttribute('aria-label')).toBe('Jump in player to the top moment at about 0:05:00')
    expect(jump.title).toBe(jump.getAttribute('aria-label'))
    act(() => jump.click())
    expect(handlers.onJumpTopMoment).toHaveBeenCalledWith(point)
    // Jump does not also open the panel.
    expect(handlers.onExpand).not.toHaveBeenCalled()

    // The card itself opens the full panel.
    act(() => host.querySelector<HTMLButtonElement>('.pulse-mini-dock-main')!.click())
    expect(handlers.onExpand).toHaveBeenCalledTimes(1)
  })

  it('names its main button and says where Jump goes (EXT-MOMENTS-9)', () => {
    renderDock({ topMoment: point, jumpLabel: 'Jump in VOD' })
    expect(host.querySelector('.pulse-mini-dock-main')?.getAttribute('aria-label')).toBe('Expand Pulse panel')
    expect(host.querySelector('[data-mini-top-moment-jump="true"]')?.getAttribute('aria-label'))
      .toBe('Jump in VOD to the top moment at about 0:05:00')
  })

  it('says what Jump did across its whole second line for a few seconds, with a real Open in the Hub, read out as a status (U1)', async () => {
    vi.useFakeTimers()
    try {
      const text = 'Past Twitch’s rewind window'
      const analytics = vi.fn()
      renderDock({ topMoment: point, onJumpTopMoment: () => Promise.resolve({ ok: false, text }), onAnalyticsTopMoment: analytics })
      await act(async () => { host.querySelector<HTMLButtonElement>('[data-mini-top-moment-jump="true"]')!.click() })
      expect(host.querySelector('.pulse-mini-dock')?.classList.contains('pulse-mini-dock-noted')).toBe(true)
      // Its own line, outside the main button; the time and reason stay where they were.
      expect(host.querySelector('.pulse-mini-dock-main .pulse-mini-note')).toBeNull()
      expect(host.querySelector('.pulse-mini-note-row .pulse-mini-note')?.textContent).toBe(text)
      expect(host.querySelector('.pulse-mini-note')?.classList.contains('pulse-note-warn')).toBe(true)
      expect(host.querySelector('.pulse-mini-moment-detail')?.textContent).toBe('about 0:05:00 · Chat spike')
      expect(host.querySelector('[role="status"]')?.textContent).toBe(text)
      // Jump stays Jump (icon only since the Mini strip got Open Pulse, its name unchanged); Open in the Hub is a button that opens the Hub at the moment.
      expect(host.querySelector('[data-mini-top-moment-jump="true"]')?.getAttribute('aria-label')).toMatch(/^Jump in player to the top moment/)
      const open = host.querySelector<HTMLButtonElement>('button.pulse-mini-note-link')!
      expect(open.textContent).toBe('Open in the Hub')
      act(() => open.click())
      expect(analytics).toHaveBeenCalledWith(point)
      act(() => { vi.advanceTimersByTime(5000) })
      expect(host.querySelector('.pulse-mini-note-row')).toBeNull()
      expect(host.querySelector('.pulse-mini-dock')?.classList.contains('pulse-mini-dock-noted')).toBe(false)
      expect(host.querySelector('[role="status"]')?.textContent).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('moves focus on Open in the Hub to Jump, the control that stays, when the note clears', async () => {
    vi.useFakeTimers()
    try {
      renderDock({ topMoment: point, onJumpTopMoment: () => Promise.resolve({ ok: false, text: 'Past Twitch’s rewind window' }), onAnalyticsTopMoment: vi.fn() })
      const jump = host.querySelector<HTMLButtonElement>('[data-mini-top-moment-jump="true"]')!
      await act(async () => { jump.click() })
      host.querySelector<HTMLButtonElement>('button.pulse-mini-note-link')!.focus()
      act(() => { vi.advanceTimersByTime(5000) })
      expect(host.querySelector('.pulse-mini-note-link')).toBeNull()
      expect(document.activeElement).toBe(jump)
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves focus alone when the note clears with focus elsewhere', async () => {
    vi.useFakeTimers()
    try {
      renderDock({ topMoment: point, onJumpTopMoment: () => Promise.resolve({ ok: false, text: 'Past Twitch’s rewind window' }), onAnalyticsTopMoment: vi.fn() })
      await act(async () => { host.querySelector<HTMLButtonElement>('[data-mini-top-moment-jump="true"]')!.click() })
      const hide = host.querySelector<HTMLButtonElement>('button[aria-label="Hide overlay"]')!
      hide.focus()
      act(() => { vi.advanceTimersByTime(5000) })
      expect(document.activeElement).toBe(hide)
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers no Open in the Hub after a Jump that worked', async () => {
    renderDock({ topMoment: point, onJumpTopMoment: () => Promise.resolve({ ok: true, text: 'Jumped to 0:05:00' }), onAnalyticsTopMoment: vi.fn() })
    await act(async () => { host.querySelector<HTMLButtonElement>('[data-mini-top-moment-jump="true"]')!.click() })
    expect(host.querySelector('.pulse-mini-note')?.textContent).toBe('Jumped to 0:05:00')
    expect(host.querySelector('.pulse-mini-note-link')).toBeNull()
  })

  it('looks as before when there is no moment', () => {
    renderDock({ topMoment: null })
    expect(host.querySelector('[data-mini-top-moment="true"]')).toBeNull()
    expect(host.querySelector('[data-mini-top-moment-jump="true"]')).toBeNull()
    expect(host.querySelector('.pulse-mini-brand')?.textContent).toBe('Pulse')
    expect(host.querySelector('.pulse-mini-status-text')?.textContent).toBe('Tracking')
  })

  it('is one card: open, Jump and Hide are sibling buttons, each doing only its own thing', () => {
    const handlers = renderDock({ topMoment: point })
    const card = host.querySelector<HTMLElement>('section.pulse-mini-dock')!
    const main = card.querySelector<HTMLButtonElement>('.pulse-mini-dock-main')!
    const jump = card.querySelector<HTMLButtonElement>('[data-mini-top-moment-jump="true"]')!
    const hide = card.querySelector<HTMLButtonElement>('button[aria-label="Hide overlay"]')!
    // Nothing interactive nests inside the open button, so it never swallows Jump or Hide.
    expect(main.querySelector('button, a, input, [tabindex]')).toBeNull()
    expect(jump.closest('.pulse-mini-dock-main')).toBeNull()
    expect(hide.closest('.pulse-mini-dock-main')).toBeNull()
    // Jump and Hide are a named group beside the open button.
    const group = card.querySelector('.pulse-mini-dock-actions')!
    expect(group.getAttribute('role')).toBe('group')
    expect(group.getAttribute('aria-label')).toBe('Mini dock controls')
    expect(group.contains(jump) && group.contains(hide)).toBe(true)
    // Keyboard: native buttons in reading order, each its own tab stop with its own name;
    // the labelled Open Pulse sits beside Hide.
    const open = card.querySelector<HTMLButtonElement>('.pulse-mini-open')!
    expect(open.textContent).toContain('Open Pulse')
    expect(group.contains(open)).toBe(true)
    const stops = [...card.querySelectorAll<HTMLElement>('button')].filter(node => node.tabIndex >= 0)
    expect(stops).toEqual([main, jump, open, hide])
    expect(stops.map(node => node.getAttribute('aria-label'))).toEqual([
      'Expand Pulse panel',
      'Jump in player to the top moment at about 0:05:00',
      null, // named by its own words, Open Pulse
      'Hide overlay',
    ])

    act(() => jump.click())
    expect(handlers.onJumpTopMoment).toHaveBeenCalledTimes(1)
    act(() => hide.click())
    expect(handlers.onHide).toHaveBeenCalledTimes(1)
    expect(handlers.onExpand).not.toHaveBeenCalled()
    act(() => main.click())
    expect(handlers.onExpand).toHaveBeenCalledTimes(1)
    expect(handlers.onJumpTopMoment).toHaveBeenCalledTimes(1)
    expect(handlers.onHide).toHaveBeenCalledTimes(1)

    // Keyboard activation goes to the focused button only.
    for (const [node, handler] of [[jump, handlers.onJumpTopMoment], [hide, handlers.onHide], [main, handlers.onExpand]] as const) {
      node.focus()
      expect(document.activeElement).toBe(node)
      act(() => { (document.activeElement as HTMLButtonElement).click() })
      expect(handler).toHaveBeenCalledTimes(2)
    }
  })

  it('has no settings gear and no second expand icon', () => {
    renderDock({ topMoment: point })
    expect(host.querySelector('button[aria-label="Open settings"]')).toBeNull()
    expect(host.querySelector('button[aria-label="Expand panel"]')).toBeNull()
    expect([...host.querySelectorAll('button')].map(node => node.getAttribute('aria-label')))
      .toEqual(['Expand Pulse panel', 'Jump in player to the top moment at about 0:05:00', null, 'Hide overlay'])
  })

  it('shows Track only when it is handed a Track action', () => {
    renderDock({ tracking: false })
    expect([...host.querySelectorAll('button')].some(node => node.textContent === 'Track')).toBe(false)

    const onTrack = vi.fn()
    renderDock({ tracking: false, onTrack })
    const track = [...host.querySelectorAll<HTMLButtonElement>('button')].find(node => node.textContent === 'Track')!
    expect(track.closest('.pulse-mini-dock-main')).toBeNull()
    expect(track.getAttribute('aria-label')).toBe('Track this channel')
    act(() => track.click())
    expect(onTrack).toHaveBeenCalledTimes(1)

    // Busy, it shows an ellipsis but keeps its name.
    renderDock({ tracking: false, onTrack, trackBusy: true })
    const busy = host.querySelector<HTMLButtonElement>('button[aria-label="Track this channel"]')!
    expect(busy.textContent).toBe('…')
    expect(busy.disabled).toBe(true)
  })

  it('keeps the Jump note row inside the card', async () => {
    renderDock({ topMoment: point, onJumpTopMoment: () => Promise.resolve({ ok: false, text: 'Past Twitch’s rewind window' }), onAnalyticsTopMoment: vi.fn() })
    await act(async () => { host.querySelector<HTMLButtonElement>('[data-mini-top-moment-jump="true"]')!.click() })
    const row = host.querySelector('.pulse-mini-note-row')!
    expect(row.parentElement?.matches('section.pulse-mini-dock')).toBe(true)
    expect(row.textContent).toBe('Past Twitch’s rewind windowOpen in the Hub')
  })

  it('shows a small count beside the title and says it in the open button name', () => {
    renderDock({ topMoment: point, newCount: 2 })
    expect(host.querySelector('.pulse-mini-moment-label')?.textContent).toBe('Top moment2 new')
    expect(host.querySelector('.pulse-mini-moment-label .pulse-new-count')?.textContent).toBe('2 new')
    expect(host.querySelector('.pulse-mini-dock-main')?.getAttribute('aria-label')).toBe('Expand Pulse panel, 2 new moments')
    // Jump stays on the top moment, and the count is not in a live region.
    expect(host.querySelector('[data-mini-top-moment-jump="true"]')?.getAttribute('aria-label'))
      .toBe('Jump in player to the top moment at about 0:05:00')
    expect(host.querySelector('[role="status"] .pulse-new-count, [aria-live] .pulse-new-count')).toBeNull()

    renderDock({ topMoment: point, newCount: 1 })
    expect(host.querySelector('.pulse-mini-dock-main')?.getAttribute('aria-label')).toBe('Expand Pulse panel, 1 new moment')

    for (const newCount of [0, null, undefined]) {
      renderDock({ topMoment: point, newCount })
      expect(host.querySelector('.pulse-new-count')).toBeNull()
      expect(host.querySelector('.pulse-mini-dock-main')?.getAttribute('aria-label')).toBe('Expand Pulse panel')
    }
  })

  it('shows the count beside Pulse when there is no top moment', () => {
    renderDock({ topMoment: null, newCount: 3 })
    expect(host.querySelector('.pulse-mini-brand')?.textContent).toBe('Pulse3 new')
  })

  it('gives the live dot no looping animation class', () => {
    renderDock({ topMoment: null, tracking: true })
    expect(host.querySelector('.pulse-mini-dot')?.className).toBe('pulse-mini-dot pulse-mini-dot-live')
    expect(host.querySelector('.pulse-live-dot')).toBeNull()
  })
})

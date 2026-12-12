import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LandingInTheWorks } from '../src/routes/public/LandingInTheWorks'

function renderSection() {
  return render(
    <MemoryRouter>
      <LandingInTheWorks />
    </MemoryRouter>,
  )
}

const section = () => screen.getByRole('region', { name: 'Also in the works' })
const picks = () => within(section()).getAllByRole('button', { name: /^(BrainChat|ReplayForge|ClipFind)/ })
const stage = () => document.getElementById('in-the-works-demo')!
const answer = () => stage().querySelector('.sl-itw-bc__ans[data-on]')

/** An observer the test can fire, to bring the demo into view. */
function observable() {
  const seen: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = []
  const original = globalThis.IntersectionObserver
  globalThis.IntersectionObserver = class {
    constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) { seen.push(callback) }
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() { return [] }
  } as unknown as typeof IntersectionObserver
  return {
    inView: () => act(() => { seen.forEach((callback) => callback([{ isIntersecting: true }])) }),
    restore: () => { globalThis.IntersectionObserver = original },
  }
}

function reducedMotion() {
  const original = window.matchMedia
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion: reduce'),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia
  return () => { window.matchMedia = original }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Also in the works, on the front page (board demos-1dec, ★ A)', () => {
  it('names the three tools in order, BrainChat first, and says none is out', () => {
    const { container } = renderSection()
    const region = section()
    expect(within(region).getByRole('heading', { level: 2, name: 'Also in the works' })).toBeTruthy()
    expect(within(region).getByText('Three tools we’re building next to the extension. None is out yet.')).toBeTruthy()
    expect(within(region).getByText('Coming later')).toBeTruthy()
    expect(picks().map((b) => b.querySelector('.sl-itw__name')!.textContent)).toEqual(['BrainChat', 'ReplayForge', 'ClipFind'])
    expect(picks().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
    expect(picks().every((b) => b.getAttribute('aria-controls') === 'in-the-works-demo')).toBe(true)
    const more = container.querySelector('.sl-itw__more')!
    expect(more.textContent).toContain('It isn’t out yet.')
    expect(more.textContent).toContain('isn’t connected to the extension')
    expect(within(more as HTMLElement).getByRole('link', { name: 'See the demo' }).getAttribute('href')).toBe('/brainchat')
    expect(within(region).getByText('Made-up stream and clips. A simplified picture of the app’s real screen.')).toBeTruthy()
    // A screen reader hears one line for the moving picture, not its labels as page text.
    expect(within(region).getByRole('img', { name: /^Picture of BrainChat on a made-up stream/ })).toBeTruthy()
    // Nothing to sign up for and nothing collected: no field, no form, no GitHub link, no date.
    expect(container.querySelector('input, textarea, select, form')).toBeNull()
    expect(container.innerHTML).not.toMatch(/github/i)
    expect(container.textContent).not.toMatch(/\b20\d\d\b|\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/i)
    // Our words have no dashes; the pictures keep each app's own labels.
    for (const copy of container.querySelectorAll('.sl-itw__head, .sl-itw__list, .sl-itw__copy, .sl-itw__foot')) {
      expect(copy.textContent).not.toContain('—')
    }
  })

  it('shows BrainChat’s Stream page with the real Studio labels', () => {
    renderSection()
    const demo = within(stage())
    for (const label of ['Top this week', 'Moments', 'Clips', 'Channels', 'Showcase run — the clutch night', 'People chatting per 10 s', 'What chat was doing', 'Aimed at', 'How chat felt', '@ fakechan01']) {
      expect(demo.getByText(label)).toBeTruthy()
    }
  })

  it('picks another tool: presses its name, shows its demo and its note, with no demo link', () => {
    renderSection()
    fireEvent.click(picks()[1]!)
    expect(picks().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    let demo = within(stage())
    for (const label of ['Forge clip', 'Adjust framing', 'Keep full frame', 'Fill center', 'Fit source', 'Download', 'Try again', 'Fine tune']) {
      expect(demo.getByText(label)).toBeTruthy()
    }
    expect(within(section()).getByText(/Nothing is posted for you/)).toBeTruthy()
    expect(document.querySelector('.sl-itw__item[data-on] .sl-itw__more a')).toBeNull()

    fireEvent.click(picks()[2]!)
    demo = within(stage())
    for (const label of ['What is the recording?', 'Find moments', 'Export EDL, chapters and JSON', 'YouTube chapters', '01:37:30 The clutch']) {
      expect(demo.getByText(label)).toBeTruthy()
    }
    expect(within(section()).getByText(/the recording never leaves it/)).toBeTruthy()
    expect(within(section()).getByRole('img', { name: /^Picture of ClipFind/ })).toBeTruthy()
  })

  it('waits out of view, plays once in view, and Replay runs it again', () => {
    vi.useFakeTimers()
    const io = observable()
    try {
      renderSection()
      // jsdom puts the demo at 0 x 0, out of view: its first frame waits
      const line = stage().querySelector('.sl-itw-bc__ln')!
      expect(stage().querySelector('[data-mode]')!.getAttribute('data-mode')).toBe('ready')
      expect(line.hasAttribute('data-on')).toBe(false)
      expect(answer()).toBeNull()
      io.inView()
      expect(stage().querySelector('[data-mode]')!.getAttribute('data-mode')).toBe('play')
      act(() => { vi.advanceTimersByTime(100) })
      expect(line.hasAttribute('data-on')).toBe(true)
      expect(answer()).toBeNull()
      act(() => { vi.advanceTimersByTime(4100) })
      expect(stage().querySelector('.sl-itw-bc__q')!.textContent).toMatch(/^When did/)
      expect(answer()).toBeNull()
      act(() => { vi.advanceTimersByTime(2000) })
      expect(answer()!.textContent).toContain('Chat went off at 41:20')
      expect(stage().querySelector('.sl-itw-bc__caret')).toBeNull()

      fireEvent.click(within(section()).getByRole('button', { name: 'Replay' }))
      expect(answer()).toBeNull()
      act(() => { vi.advanceTimersByTime(6000) })
      expect(answer()).not.toBeNull()
    } finally {
      io.restore()
    }
  })

  it('plays a picked tool’s demo at once', () => {
    vi.useFakeTimers()
    renderSection()
    fireEvent.click(picks()[2]!)
    const verdict = stage().querySelector('.sl-itw-cf__verdict')!
    expect(verdict.hasAttribute('data-on')).toBe(false)
    act(() => { vi.advanceTimersByTime(6000) })
    expect(verdict.hasAttribute('data-on')).toBe(true)
    expect(stage().querySelector('.sl-itw-cf__probe')!.hasAttribute('data-found')).toBe(true)
  })

  it('keeps all three notes rendered, the closed ones inert and hidden, and moves the open one with the pick (W1)', () => {
    const { container } = renderSection()
    const notes = () => Array.from(container.querySelectorAll<HTMLElement>('.sl-itw__more'))
    const state = () => notes().map((n) => [n.closest('li')!.hasAttribute('data-on'), n.inert, n.getAttribute('aria-hidden')])
    expect(notes()).toHaveLength(3)
    expect(state()).toEqual([[true, false, null], [false, true, 'true'], [false, true, 'true']])
    fireEvent.click(picks()[2]!)
    expect(state()).toEqual([[false, true, 'true'], [false, true, 'true'], [true, false, null]])
    // the demo link sits in BrainChat's note, now closed and out of reach
    expect(notes()[0]!.querySelector('a')!.getAttribute('href')).toBe('/brainchat')
    // one highlight behind the names, out of the accessibility tree
    const hl = container.querySelectorAll('.sl-itw__hl')
    expect(hl).toHaveLength(1)
    expect(hl[0]!.getAttribute('aria-hidden')).toBe('true')
    expect(hl[0]!.closest('ul')).toBeNull()
  })

  it('fades the old picture out on top while the new one rises, then drops the old one (W1)', () => {
    const calls: Array<{ el: Element; frames: Keyframe[]; options: KeyframeAnimationOptions }> = []
    const running: Array<{ onfinish: (() => void) | null; cancel: () => void }> = []
    const original = Element.prototype.animate
    Element.prototype.animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
      calls.push({ el: this, frames, options })
      const run = { onfinish: null as (() => void) | null, cancel() {} }
      running.push(run)
      return run as unknown as Animation
    } as typeof Element.prototype.animate
    try {
      renderSection()
      fireEvent.click(picks()[1]!)
      const shot = stage().querySelector('.sl-itw__shot')!
      const outgoing = shot.querySelector('[data-stage="out"]')!
      const incoming = shot.querySelector('[data-stage="in"]')!
      // the old BrainChat picture, as it was, on top and hidden; the new ReplayForge one in place
      expect(outgoing.getAttribute('aria-hidden')).toBe('true')
      expect(outgoing.querySelector('.sl-itw-bc')).not.toBeNull()
      expect(incoming.querySelector('.sl-itw-rf')).not.toBeNull()
      expect(within(section()).getByRole('img', { name: /^Picture of ReplayForge/ })).toBeTruthy()
      const fade = calls.find((c) => c.el === outgoing)!
      expect(fade.frames).toEqual([{ opacity: 1 }, { opacity: 0 }])
      expect(fade.options).toMatchObject({ duration: 120 })
      const rise = calls.find((c) => c.el === incoming)!
      expect(rise.frames[0]).toEqual({ opacity: 0, transform: 'translateY(8px)' })
      expect(rise.options).toMatchObject({ duration: 200, delay: 60 })
      // the fade ends: only the new picture is left
      act(() => { running[calls.indexOf(fade)]!.onfinish?.() })
      expect(shot.querySelector('[data-stage="out"]')).toBeNull()
      expect(shot.querySelector('.sl-itw-bc')).toBeNull()
    } finally {
      Element.prototype.animate = original
    }
  })

  it('shows each demo’s last frame, still, with reduced motion or without an observer', () => {
    const restore = reducedMotion()
    // a browser that can animate, so only reduced motion keeps the swap still
    const animate = Element.prototype.animate
    Element.prototype.animate = (() => ({ onfinish: null, cancel() {} })) as unknown as typeof Element.prototype.animate
    try {
      const { unmount } = renderSection()
      expect(stage().querySelector('[data-mode]')!.getAttribute('data-mode')).toBe('still')
      expect(answer()!.textContent).toContain('Chat went off at 41:20')
      expect(within(section()).queryByRole('button', { name: 'Replay' })).toBeNull()
      fireEvent.click(picks()[1]!)
      // the swap is at once: no old picture left on top
      expect(stage().querySelector('[data-stage="out"]')).toBeNull()
      expect(stage().querySelector('.sl-itw-rf__frame')!.hasAttribute('data-on')).toBe(true)
      expect(stage().querySelector('.sl-itw-rf__kick')!.textContent).toBe('Ready · Draft 1')
      unmount()
    } finally {
      restore()
      Element.prototype.animate = animate
    }

    const observer = globalThis.IntersectionObserver
    // @ts-expect-error: a browser without IntersectionObserver
    delete globalThis.IntersectionObserver
    try {
      const { unmount } = renderSection()
      expect(stage().querySelector('[data-mode]')!.getAttribute('data-mode')).toBe('still')
      expect(stage().querySelector('.sl-itw-bc__ln')!.hasAttribute('data-on')).toBe(true)
      unmount()
    } finally {
      globalThis.IntersectionObserver = observer
    }
  })
})

/**
 * The extension on the Hub (sides 2, 1 Jan 2027): one slim bar under the search, and its box near the foot of the page
 * with the demo. The demo plays five beats, at most twice, only while it is in view; reduced motion keeps the last
 * beat still. A phone can't install it, so its bar goes to the demo instead.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HubV5ExtBar } from '../src/ui/components/hub/v5/HubV5ExtBar'
import { HubV5Promo } from '../src/ui/components/hub/v5/HubV5Promo'

const wall = readFileSync(resolve(process.cwd(), 'src/ui/components/hub/v5/hub-wall.css'), 'utf8')
const LOOP_MS = 12_200

/** An observer the test reports through. */
let report: (isIntersecting: boolean) => void = () => {}
class TestObserver {
  constructor(call: (entries: unknown[]) => void) { report = (isIntersecting) => call([{ isIntersecting }]) }
  observe() {}
  disconnect() {}
}
const reduced = () => {
  const real = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({ ...real(query), matches: query === '(prefers-reduced-motion: reduce)' }))
}

function renderPromo() {
  vi.stubGlobal('IntersectionObserver', TestObserver)
  const { container } = render(<HubV5Promo />)
  return { card: container.querySelector<HTMLElement>('.hv5-promo')!, stage: container.querySelector<HTMLElement>('.hv5-pr-stage')! }
}
const later = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the extension’s box and its demo', () => {
  it('says what it does, with one install button and where it runs; the demo is hidden from screen readers', () => {
    const { card, stage } = renderPromo()
    expect(card.id).toBe('extension')
    expect(screen.getByRole('region', { name: 'See chat’s big moments on Twitch' })).toBe(card)
    expect(card.querySelectorAll('[data-cta="chrome-install-hub-demo"]')).toHaveLength(1)
    expect(Array.from(card.querySelectorAll('.hv5-pr-sub a'), (a) => a.getAttribute('data-store'))).toEqual(['chrome', 'edge', 'firefox'])
    expect(card.querySelector('.hv5-pr-sub')!.textContent).toBe('Free for Chrome, Edge and Firefox on desktop')
    expect(stage.getAttribute('aria-hidden')).toBe('true')
    for (const img of stage.querySelectorAll('img')) expect(img.getAttribute('loading')).toBe('lazy')
  })

  it('waits on its first beat until it is in view, plays twice, and rests on the last', () => {
    vi.useFakeTimers()
    const { card, stage } = renderPromo()
    later(5_000)
    expect(stage.dataset.beat).toBe('0')
    act(() => report(true))
    later(2_600)
    expect(stage.dataset.beat).toBe('1')
    later(LOOP_MS - 2_601)
    expect(stage.dataset.beat).toBe('4')
    later(2)
    expect(stage.dataset.beat).toBe('0')
    later(LOOP_MS)
    expect(stage.dataset.beat).toBe('4')
    later(3 * LOOP_MS)
    expect(stage.dataset.beat).toBe('4')
    // pointing at it plays it once more
    fireEvent.pointerEnter(card)
    expect(stage.dataset.beat).toBe('0')
    later(2 * LOOP_MS)
    expect(stage.dataset.beat).toBe('4')
  })

  it('stops once it leaves the screen', () => {
    vi.useFakeTimers()
    const { stage } = renderPromo()
    act(() => report(true))
    later(2_600)
    act(() => report(false))
    const beat = stage.dataset.beat
    later(LOOP_MS)
    expect(stage.dataset.beat).toBe(beat)
  })

  it('keeps the last beat still with reduced motion, and places it again when its side changes size', () => {
    reduced()
    let resized = () => {}
    let stopped = false
    const watched: Element[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(say: () => void) { resized = say }
      observe(el: Element) { watched.push(el) }
      disconnect() { stopped = true }
    })
    const { stage } = renderPromo()
    expect(stage.dataset.beat).toBe('4')
    const side = stage.querySelector<HTMLElement>('.hv5-pr-side')!
    const vp = stage.querySelector<HTMLElement>('.hv5-pr-vp')!
    expect(watched).toEqual([side, vp])
    const size = (width: number) => {
      Object.defineProperty(side, 'clientWidth', { configurable: true, value: width })
      Object.defineProperty(vp, 'clientHeight', { configurable: true, value: 100 })
      resized()
      return stage.style.getPropertyValue('--hv5-pr-shift')
    }
    // Jump sits at y 357 of the 338-wide card picture and belongs 52 px above the window's foot.
    expect(size(338)).toBe('-309px')
    expect(size(676)).toBe('-666px')
    cleanup()
    expect(stopped).toBe(true)
  })
})

describe('the slim bar under the search', () => {
  it('has one install button, and a way to the demo that only a phone shows in its place', () => {
    render(<HubV5ExtBar />)
    expect(document.querySelectorAll('.hwl-ext [data-cta="chrome-install-hub-hero"]')).toHaveLength(1)
    expect(screen.getByText('See how it works').getAttribute('href')).toBe('#extension')
    expect(wall).toMatch(/\n\.hub-v5\.hub-d3 \.hwl-white\.hwl-ext-more \{ display: none; \}/)
    const at = wall.indexOf('.hub-v5.hub-d3 .hwl-ext .hwl-white.hwl-ext-more { display: inline-flex; }')
    expect(at).toBeGreaterThan(-1)
    expect(wall.startsWith('@media (max-width: 719px) {', wall.lastIndexOf('@media', at))).toBe(true)
    expect(wall).toContain('.hub-v5.hub-d3 .hwl-ext .hwl-white { display: none; grid-column: 1 / -1; }')
  })
})

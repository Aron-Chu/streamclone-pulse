// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { findHeroEmote } from '../src/ui/components/landing/heroEmotes'
import { mountEmoteRain } from '../src/ui/components/landing/heroBackdrop/emoteRain'
import { emoteImg, failedEmotes, type Part } from '../src/ui/components/landing/heroBackdrop/shared'
import { EmoteTicker } from '../src/ui/components/landing/EmoteTicker'

interface MockAnim {
  playState: 'running' | 'paused' | 'idle'
  currentTime: number
  onfinish: (() => void) | null
  pause: ReturnType<typeof vi.fn>
  play: ReturnType<typeof vi.fn>
  cancel: ReturnType<typeof vi.fn>
  updatePlaybackRate: ReturnType<typeof vi.fn>
}

let animations: MockAnim[] = []
let host: HTMLDivElement
let part: Part | null = null
const origAnimate = HTMLElement.prototype.animate

function makeAnim(): MockAnim {
  const anim: MockAnim = {
    playState: 'running',
    currentTime: 0,
    onfinish: null,
    pause: vi.fn(() => { anim.playState = 'paused' }),
    play: vi.fn(() => { anim.playState = 'running' }),
    cancel: vi.fn(() => { anim.playState = 'idle' }),
    updatePlaybackRate: vi.fn(),
  }
  animations.push(anim)
  return anim
}

beforeEach(() => {
  animations = []
  failedEmotes.clear()
  host = document.createElement('div')
  Object.defineProperty(host, 'clientWidth', { configurable: true, value: 1920 })
  Object.defineProperty(host, 'clientHeight', { configurable: true, value: 1080 })
  document.body.appendChild(host)
  HTMLElement.prototype.animate = vi.fn(() => makeAnim() as unknown as Animation)
})

afterEach(() => {
  cleanup()
  part?.dispose()
  part = null
  host.remove()
  failedEmotes.clear()
  HTMLElement.prototype.animate = origAnimate
  vi.restoreAllMocks()
})

describe('emoteRain performance guards', () => {
  it('sets zero live CSS filter on drops at rest, on pointer focus, and on moment bursts', () => {
    const tickwrap = document.createElement('div')
    tickwrap.className = 'sl-tickwrap'
    tickwrap.getBoundingClientRect = () => ({ left: 400, right: 1520, top: 480, bottom: 540, width: 1120, height: 60, x: 400, y: 480, toJSON: () => ({}) })
    document.body.appendChild(tickwrap)

    try {
      part = mountEmoteRain(host)
      const drops = [...host.querySelectorAll<HTMLElement>('.sl-fx__drop')]
      expect(drops.length).toBeGreaterThan(0)
      for (const drop of drops) expect(drop.style.filter).toBe('')

      part.pointer({ x: 80, y: 300 }, false)
      part.tick(performance.now(), 0.05)
      for (const drop of drops) expect(drop.style.filter).toBe('')

      part.moment({ key: 'm1', login: 'xqc', name: 'xQc', label: 'Chat spike', short: '4x', at: Date.now(), emote: 'KEKW', series: 'chat' }, Date.now())
      const bursts = [...host.querySelectorAll<HTMLElement>('.sl-fx__drop--burst')]
      expect(bursts.length).toBeGreaterThan(0)
      for (const burst of bursts) expect(burst.style.filter).toBe('')
    } finally {
      tickwrap.remove()
    }
  })

  it('pauses all drop animations when hero leaves viewport and resumes when visible again', () => {
    part = mountEmoteRain(host)
    expect(animations.length).toBeGreaterThan(0)
    expect(animations.every((a) => a.playState === 'running')).toBe(true)

    part.setVisible?.(false)
    expect(animations.every((a) => a.playState === 'paused')).toBe(true)

    part.setVisible?.(true)
    expect(animations.every((a) => a.playState === 'running')).toBe(true)

    // Scroll pause still holds even when setVisible(true) fires during a scroll.
    window.dispatchEvent(new Event('scroll'))
    expect(animations.every((a) => a.playState === 'paused')).toBe(true)
    part.setVisible?.(false)
    part.setVisible?.(true)
    expect(animations.every((a) => a.playState === 'paused')).toBe(true)
  })
})

describe('emoteImg static fallback', () => {
  it('tries 1x.webp once before marking an animated 7TV emote failed', () => {
    const emote = findHeroEmote('catJAM')!
    const onFail = vi.fn()
    const img = emoteImg(emote, 32, onFail)
    host.appendChild(img)

    expect(img.src).toBe(`https://cdn.7tv.app/emote/${emote.id}/1x_static.webp`)
    img.dispatchEvent(new Event('error'))
    expect(img.src).toBe(`https://cdn.7tv.app/emote/${emote.id}/1x.webp`)
    expect(failedEmotes.has(emote.name)).toBe(false)
    expect(onFail).not.toHaveBeenCalled()
    expect(img.isConnected).toBe(true)

    img.dispatchEvent(new Event('error'))
    expect(failedEmotes.has(emote.name)).toBe(true)
    expect(onFail).toHaveBeenCalledTimes(1)
    expect(img.isConnected).toBe(false)
  })
})

describe('EmoteTicker off-screen pause', () => {
  it('pauses the marquee when off-screen without changing aria-pressed', () => {
    let ioCallback: IntersectionObserverCallback | null = null
    const origIO = globalThis.IntersectionObserver
    globalThis.IntersectionObserver = class {
      constructor(cb: IntersectionObserverCallback) { ioCallback = cb }
      observe = vi.fn()
      disconnect = vi.fn()
      unobserve = vi.fn()
      takeRecords = vi.fn(() => [])
      root = null
      rootMargin = ''
      thresholds = []
    } as unknown as typeof IntersectionObserver

    try {
      const { container, getByRole } = render(
        <EmoteTicker
          variant="a"
          label="Trending emotes"
          items={[{ lead: 'KEKW', label: 'KEKW', value: '1.2K', tone: 'up' }]}
        />,
      )
      const root = container.querySelector<HTMLElement>('.sl-ticker')!
      const button = getByRole('button', { name: 'Pause trending emotes' })
      expect(root.hasAttribute('data-paused')).toBe(false)
      expect(button.getAttribute('aria-pressed')).toBe('false')

      act(() => {
        ioCallback?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)
      })
      expect(root.hasAttribute('data-paused')).toBe(true)
      expect(button.getAttribute('aria-pressed')).toBe('false')

      act(() => {
        ioCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
      })
      expect(root.hasAttribute('data-paused')).toBe(false)
      expect(button.getAttribute('aria-pressed')).toBe('false')
    } finally {
      globalThis.IntersectionObserver = origIO
    }
  })
})

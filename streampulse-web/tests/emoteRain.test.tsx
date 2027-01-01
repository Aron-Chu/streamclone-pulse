// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { findHeroEmote } from '../src/ui/components/landing/heroEmotes'
import { mountEmoteRain } from '../src/ui/components/landing/heroBackdrop/emoteRain'
import { createHeroBackdrop } from '../src/ui/components/landing/heroBackdrop/engine'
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

  it.each([true, false])('sleeps without data until user input (reduced %s)', (reduced) => {
    vi.useFakeTimers()
    const frames = vi.spyOn(window, 'requestAnimationFrame')
    const stage = document.createElement('div')
    const ridge = document.createElement('canvas')
    const ctl = createHeroBackdrop({ isSearchInput: () => false })
    try {
      ctl.setStage({ stage, chat: null, ridge }, { live: [], points: [], moments: [] }, reduced)
      vi.advanceTimersByTime(3500)
      expect(frames).toHaveBeenCalledTimes(1)
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300 }))
      vi.advanceTimersByTime(2000)
      expect(frames).toHaveBeenCalledTimes(2)
    } finally {
      ctl.dispose()
      frames.mockRestore()
      vi.useRealTimers()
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

  it('bakes a loaded drop image into a static canvas sprite and preserves img when canvas is unavailable', () => {
    const drawImage = vi.fn()
    const stubCtx = { filter: 'none', drawImage } as unknown as CanvasRenderingContext2D
    const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(stubCtx)

    part = mountEmoteRain(host)
    const fall = host.querySelector<HTMLElement>('.sl-fx__fall')!
    const img = fall.querySelector<HTMLImageElement>('img')!
    const w = parseFloat(fall.style.width)
    const h = parseFloat(fall.style.height)
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 32 })
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 32 })
    img.dispatchEvent(new Event('load'))

    const sprite = fall.querySelector<HTMLCanvasElement>('.sl-fx__sprite')
    expect(sprite).not.toBeNull()
    expect(fall.querySelector('img')).toBeNull()
    expect(stubCtx.filter).toContain('saturate(0.75)')
    expect(drawImage).toHaveBeenCalledTimes(1)
    const [, dx, dy, dw, dh] = drawImage.mock.calls[0]!
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    expect(dx).toBe(dy)
    expect(Math.abs(dw - w * dpr)).toBeLessThanOrEqual(0.1 * dpr)
    expect(Math.abs(dh - h * dpr)).toBeLessThanOrEqual(0.1 * dpr)

    // When 2D canvas context is unavailable, the static img stays in place with zero CSS filter.
    part.dispose()
    getContextSpy.mockReturnValue(null)
    part = mountEmoteRain(host)
    const fallNoCanvas = host.querySelector<HTMLElement>('.sl-fx__fall')!
    const imgNoCanvas = fallNoCanvas.querySelector<HTMLImageElement>('img')!
    Object.defineProperty(imgNoCanvas, 'naturalWidth', { configurable: true, value: 32 })
    Object.defineProperty(imgNoCanvas, 'naturalHeight', { configurable: true, value: 32 })
    imgNoCanvas.dispatchEvent(new Event('load'))

    expect(fallNoCanvas.querySelector('.sl-fx__sprite')).toBeNull()
    expect(fallNoCanvas.querySelector('img')).toBe(imgNoCanvas)
    expect(fallNoCanvas.parentElement?.style.filter).toBe('')
  })

  it('resynchronizes a null pointer to rain when the hero re-enters the viewport', () => {
    const ioCallbacks: IntersectionObserverCallback[] = []
    const origIO = globalThis.IntersectionObserver

    globalThis.IntersectionObserver = class {
      constructor(cb: IntersectionObserverCallback) { ioCallbacks.push(cb) }
      observe = vi.fn()
      disconnect = vi.fn()
      unobserve = vi.fn()
      takeRecords = vi.fn(() => [])
      root = null
      rootMargin = ''
      thresholds = []
    } as unknown as typeof IntersectionObserver

    vi.useFakeTimers({ now: 0 })
    vi.advanceTimersByTime(100)

    const stage = document.createElement('div')
    Object.defineProperty(stage, 'clientWidth', { configurable: true, value: 1920 })
    Object.defineProperty(stage, 'clientHeight', { configurable: true, value: 1080 })
    const ridge = document.createElement('canvas')
    stage.appendChild(ridge)
    document.body.appendChild(stage)

    const ctl = createHeroBackdrop({ isSearchInput: () => false })
    try {
      vi.spyOn(Math, 'random').mockReturnValue(0.6)
      ctl.setRain(host)
      ctl.setStage({ stage, chat: null, ridge }, { live: [], points: [], moments: [] }, false)

      const maxOpacity = () => Math.max(...[...host.querySelectorAll<HTMLElement>('.sl-fx__drop')].map((el) => Number(el.style.opacity)))

      // Move pointer into the left gutter while hero is visible so a layer-1/2 drop comes into focus.
      const moveEvent = new Event('pointermove') as PointerEvent
      Object.defineProperty(moveEvent, 'pointerType', { value: 'mouse' })
      Object.defineProperty(moveEvent, 'clientX', { value: 220 })
      Object.defineProperty(moveEvent, 'clientY', { value: 680 })
      window.dispatchEvent(moveEvent)
      vi.advanceTimersByTime(600)
      expect(maxOpacity()).toBeGreaterThan(0.18)

      // Scroll past the hero, then leave the window so engine clears pointer to null while offscreen.
      for (const cb of ioCallbacks) cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)
      const outEvent = new Event('pointerout') as PointerEvent
      Object.defineProperty(outEvent, 'relatedTarget', { value: null })
      document.documentElement.dispatchEvent(outEvent)
      vi.advanceTimersByTime(100)

      // Re-enter the hero without moving the mouse: rain must receive null and relax back to baseline opacity.
      for (const cb of ioCallbacks) cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
      vi.advanceTimersByTime(2500)
      expect(maxOpacity()).toBeLessThanOrEqual(0.171)
    } finally {
      ctl.dispose()
      stage.remove()
      globalThis.IntersectionObserver = origIO
      vi.useRealTimers()
    }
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

import { act, fireEvent, render, screen } from '@testing-library/react'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LandingDemoFilm } from '../src/ui/components/landing/LandingDemoFilm'
import { requestDemoPlay } from '../src/ui/components/landing/demoPlayEvent'

let report: (ratio: number) => void
let play: ReturnType<typeof vi.fn>

function stubReducedMotion(reduced: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList)
}

beforeEach(() => {
  // jsdom plays nothing: keep the paused flag and its events as a browser would.
  let paused = true
  play = vi.fn(function (this: HTMLVideoElement) { if (paused) { paused = false; fireEvent.play(this) } return Promise.resolve() })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as () => Promise<void>)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) { if (!paused) { paused = true; fireEvent.pause(this) } })
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused)
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private readonly cb: IntersectionObserverCallback) {
      report = (ratio) => act(() => this.cb([{ intersectionRatio: ratio }] as IntersectionObserverEntry[], this as unknown as IntersectionObserver))
    }
    observe() {}
    disconnect() {}
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const film = () => document.querySelector('video')!

describe('the front page demo video', () => {
  it('downloads only its picture until it plays, and is named for people who cannot see it', () => {
    stubReducedMotion(false)
    render(<LandingDemoFilm />)
    expect(film().getAttribute('preload')).toBe('none')
    expect(film().getAttribute('poster')).toBeTruthy()
    expect(film().getAttribute('aria-label')).toMatch(/beside Twitch chat/)
    expect(film().muted).toBe(true)
    expect(play).not.toHaveBeenCalled()
  })

  it('plays on screen, rests off screen, and stays paused once the visitor pauses it', () => {
    stubReducedMotion(false)
    render(<LandingDemoFilm />)
    report(0.2)
    expect(film().paused).toBe(true)
    report(0.8)
    expect(film().paused).toBe(false)
    report(0)
    expect(film().paused).toBe(true)
    report(0.8)
    fireEvent.click(screen.getByRole('button', { name: 'Pause video' }))
    expect(film().paused).toBe(true)
    report(0)
    report(0.8)
    expect(film().paused).toBe(true)
    expect(screen.getByRole('button', { name: 'Play video' })).toBeTruthy()
  })

  it('starts from the top when the hero cue is pressed, even after a pause', () => {
    stubReducedMotion(false)
    render(<LandingDemoFilm />)
    report(0.8)
    fireEvent.click(screen.getByRole('button', { name: 'Pause video' }))
    film().currentTime = 9
    act(() => requestDemoPlay())
    expect(film().currentTime).toBe(0)
    expect(film().paused).toBe(false)
  })

  it('never starts by itself under reduced motion, and Play still works', () => {
    stubReducedMotion(true)
    render(<LandingDemoFilm />)
    report(0.8)
    act(() => requestDemoPlay())
    expect(play).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }))
    expect(film().paused).toBe(false)
  })

  it('rests when the visitor asks for calm, even after they pressed Play', () => {
    stubReducedMotion(false)
    render(<LandingDemoFilm />)
    report(0.8)
    fireEvent.click(screen.getByRole('button', { name: 'Pause video' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }))
    document.documentElement.setAttribute('data-calm', '')
    act(() => { window.dispatchEvent(new Event('sp:motion')) })
    report(0.8)
    expect(film().paused).toBe(true)
    document.documentElement.removeAttribute('data-calm')
  })

  it('shows Play, not Pause, when the file cannot be loaded', async () => {
    stubReducedMotion(true)
    render(<LandingDemoFilm />)
    play.mockImplementationOnce(function (this: HTMLVideoElement) {
      vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) { fireEvent.pause(this) })
      fireEvent.play(this)
      return Promise.reject(new DOMException('no source', 'NotSupportedError'))
    })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play video' })) })
    expect(screen.getByRole('button', { name: 'Play video' })).toBeTruthy()
  })

  it('keeps a video the visitor started when they press the cue while saving data', () => {
    stubReducedMotion(false)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { connection: { saveData: true } }))
    render(<LandingDemoFilm />)
    report(0.8)
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }))
    film().currentTime = 9
    act(() => requestDemoPlay())
    expect(film().paused).toBe(false)
    expect(film().currentTime).toBe(9)
  })

  it('never starts by itself when the browser is saving data', () => {
    stubReducedMotion(false)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { connection: { saveData: true } }))
    render(<LandingDemoFilm />)
    report(0.8)
    expect(play).not.toHaveBeenCalled()
  })

  it.each([
    ['beside-chat-1280.webm', 1_100],
    ['beside-chat-1280.mp4', 1_600],
    ['beside-chat-720.mp4', 700],
    ['beside-chat-poster.webp', 60],
  ])('keeps %s under %i KB', (file, kb) => {
    expect(statSync(resolve('src/demo/film', file)).size).toBeLessThanOrEqual(kb * 1000)
  })
})

import { useRef } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { frontPageLeaving, onFrontPageLeaving, STILL_FOR_MS, useStillOnLeave } from '../src/ui/components/landing/useStillOnLeave'

const animation = (playState: string, iterations: number) => ({ playState, effect: { getTiming: () => ({ iterations }) }, pause: vi.fn(), play: vi.fn() })
let strip: ReturnType<typeof animation>
let entrance: ReturnType<typeof animation>
let paused: ReturnType<typeof animation>

function Page() {
  const root = useRef<HTMLDivElement>(null)
  useStillOnLeave(root)
  return (
    <div ref={(el) => { (root as { current: HTMLDivElement | null }).current = el; if (el) el.getAnimations = () => [strip, entrance, paused] as unknown as Animation[] }}>
      <a href="/analytics" onClick={(e) => e.preventDefault()}><span>Hub</span></a>
      <a href="/analytics" target="_blank" onClick={(e) => e.preventDefault()}>New tab</a>
      <a href="#how" onClick={(e) => e.preventDefault()}>How</a>
      <a href="mailto:a@example.com" onClick={(e) => e.preventDefault()}>Mail</a>
      <button type="button">Pause</button>
      <video />
    </div>
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  strip = animation('running', Infinity)
  entrance = animation('running', 1)
  paused = animation('paused', Infinity)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useStillOnLeave', () => {
  it('stops the endless motion and the film on a press of a link away, before the router sees it', () => {
    const { getByText, container } = render(<Page />)
    const film = container.querySelector('video')!
    Object.defineProperty(film, 'paused', { value: false })
    film.pause = vi.fn()
    const told = vi.fn()
    const off = onFrontPageLeaving(told)
    let stillAtRouter = false
    getByText('Hub').addEventListener('click', () => { stillAtRouter = frontPageLeaving() })
    fireEvent.click(getByText('Hub'))
    expect(stillAtRouter).toBe(true)
    expect(strip.pause).toHaveBeenCalledOnce()
    expect(film.pause).toHaveBeenCalledOnce()
    expect(entrance.pause).not.toHaveBeenCalled()
    expect(paused.pause).not.toHaveBeenCalled()
    expect(told).toHaveBeenCalledOnce()
    off()
  })

  it('keeps moving for a new tab, a place on this page, mail and a button', () => {
    const { getByText } = render(<Page />)
    fireEvent.click(getByText('New tab'))
    fireEvent.click(getByText('Hub'), { ctrlKey: true })
    fireEvent.click(getByText('Hub'), { metaKey: true })
    fireEvent.click(getByText('How'))
    fireEvent.click(getByText('Mail'))
    fireEvent.click(getByText('Pause'))
    expect(frontPageLeaving()).toBe(false)
    expect(strip.pause).not.toHaveBeenCalled()
  })

  it('moves again when the next page never came, but not what a reader had paused', () => {
    const { getByText } = render(<Page />)
    fireEvent.click(getByText('Hub'))
    vi.advanceTimersByTime(STILL_FOR_MS - 1)
    expect(strip.play).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(frontPageLeaving()).toBe(false)
    expect(strip.play).toHaveBeenCalledOnce()
    expect(paused.play).not.toHaveBeenCalled()
  })

  it('moves again on a page the browser kept whole', () => {
    const { getByText } = render(<Page />)
    fireEvent.click(getByText('Hub'))
    fireEvent(window, Object.assign(new Event('pageshow'), { persisted: true }))
    expect(frontPageLeaving()).toBe(false)
    expect(strip.play).toHaveBeenCalledOnce()
  })

  it('starts afresh on the next visit', () => {
    const { getByText, unmount } = render(<Page />)
    fireEvent.click(getByText('Hub'))
    unmount()
    expect(frontPageLeaving()).toBe(false)
  })
})

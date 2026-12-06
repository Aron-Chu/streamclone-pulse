// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const motion = vi.hoisted(() => ({ reduce: false }))
vi.mock('../src/ui/motion/useReducedMotion.ts', () => ({ prefersReducedMotion: () => motion.reduce }))

import { EXITING, EXIT_MS, useExitPresence } from '../src/ui/useExitPresence.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Piece({ open }: { open: boolean }) {
  const [shown, closing] = useExitPresence(open)
  return shown
    ? <div data-piece className={closing ? 'piece pulse-exit' : 'piece'} {...(closing ? EXITING : null)}>Piece</div>
    : null
}

describe('useExitPresence', () => {
  let host: HTMLDivElement
  let root: Root
  const piece = () => host.querySelector<HTMLElement>('[data-piece]')
  const render = (open: boolean) => act(() => root.render(<Piece open={open} />))

  beforeEach(() => {
    vi.useFakeTimers()
    motion.reduce = false
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.useRealTimers()
  })

  it('plays the exit, out of the way, then removes the piece', () => {
    render(true)
    expect(piece()?.className).toBe('piece')
    render(false)
    expect(piece()?.className).toBe('piece pulse-exit')
    expect(piece()?.getAttribute('aria-hidden')).toBe('true')
    expect(piece()?.hasAttribute('inert')).toBe(true)
    act(() => { vi.advanceTimersByTime(EXIT_MS - 1) })
    expect(piece()).not.toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    expect(piece()).toBeNull()
  })

  it('opening again during the exit cancels it on the same element', () => {
    render(true)
    const node = piece()
    render(false)
    act(() => { vi.advanceTimersByTime(EXIT_MS / 2) })
    render(true)
    expect(piece()).toBe(node)
    expect(piece()?.className).toBe('piece')
    expect(piece()?.hasAttribute('aria-hidden')).toBe(false)
    expect(piece()?.hasAttribute('inert')).toBe(false)
    act(() => { vi.advanceTimersByTime(EXIT_MS * 2) })
    expect(piece()).toBe(node)
  })

  it('leaves at once under reduced motion', () => {
    motion.reduce = true
    render(true)
    render(false)
    expect(piece()).toBeNull()
  })

  it('starts closed with nothing to play', () => {
    render(false)
    expect(piece()).toBeNull()
  })
})

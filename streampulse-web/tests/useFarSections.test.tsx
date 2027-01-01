import { useRef } from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFarSections } from '../src/hooks/useFarSections'

let seen: Array<{ hit(el: Element): void; left: number }> = []

beforeEach(() => {
  vi.useFakeTimers()
  seen = []
  vi.stubGlobal('IntersectionObserver', class {
    #watched = new Set<Element>()
    constructor(cb: (entries: Array<{ isIntersecting: boolean; target: Element }>) => void) {
      const watched = this.#watched
      seen.push({ hit: (target) => cb([{ isIntersecting: true, target }]), get left() { return watched.size } })
    }
    observe(el: Element) { this.#watched.add(el) }
    unobserve(el: Element) { this.#watched.delete(el) }
    disconnect() { this.#watched.clear() }
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Page({ ready }: { ready: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  useFarSections(root, '#a, #b, #c', ready)
  return <div ref={root}><section id="a" /><section id="b" /><section id="c" /></div>
}
const near = (root: HTMLElement) => Array.from(root.querySelectorAll('[data-near]')).map((el) => el.id)

describe('useFarSections', () => {
  it('marks a section when it comes near the screen, and only that one', () => {
    const { container } = render(<Page ready={false} />)
    expect(near(container)).toEqual([])
    act(() => seen[0].hit(container.querySelector('#b')!))
    expect(near(container)).toEqual(['b'])
    expect(seen[0].left).toBe(2)
  })

  it('waits for the page, then marks the rest one at a time', () => {
    const { container, rerender } = render(<Page ready={false} />)
    vi.advanceTimersByTime(60_000)
    expect(near(container)).toEqual([])
    rerender(<Page ready />)
    vi.advanceTimersByTime(3000)
    expect(near(container)).toEqual(['a'])
    vi.advanceTimersByTime(300)
    expect(near(container)).toEqual(['a', 'b'])
    vi.advanceTimersByTime(300)
    expect(near(container)).toEqual(['a', 'b', 'c'])
  })

  it('marks every section at once where the browser cannot watch the screen', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const { container } = render(<Page ready={false} />)
    expect(near(container)).toEqual(['a', 'b', 'c'])
  })

  it('stops its timer with the page', () => {
    const { container, unmount } = render(<Page ready />)
    const el = container.querySelector('#a')!
    unmount()
    vi.advanceTimersByTime(60_000)
    expect(el.hasAttribute('data-near')).toBe(false)
  })
})

// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useConsoleMotion } from './useConsoleMotion.ts'
import { useGlideFill } from './useGlideFill.ts'

const animate = vi.fn()
function Switch({ on }: { on: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const { motionEnabled } = useConsoleMotion()
  useGlideFill(ref, '[aria-pressed="true"]', motionEnabled)
  return <div ref={ref}>{[0, 1, 9].map(i => <button key={i} data-i={i} aria-pressed={i === on} />)}</div>
}

beforeEach(() => {
  animate.mockClear()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  HTMLElement.prototype.animate = animate as never
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return { left: 0, top: Number(this.dataset.i) * 100, width: 50, height: 20 } as DOMRect
  })
})
afterEach(() => {
  cleanup()
  document.documentElement.removeAttribute('data-calm')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (HTMLElement.prototype as { animate?: unknown }).animate
})

describe('useGlideFill', () => {
  it('slides the fill from the last choice, a long jump starting part way, and nothing on arrival or a plain redraw', () => {
    const { rerender } = render(<Switch on={0} />)
    rerender(<Switch on={0} />)
    expect(animate).not.toHaveBeenCalled()
    rerender(<Switch on={1} />)
    expect(animate.mock.calls[0]![0][0].transform).toContain('translate(0px, -100px)')
    expect(animate.mock.calls[0]![1].pseudoElement).toBe('::before')
    rerender(<Switch on={9} />)
    expect(animate.mock.calls[1]![0][0].transform).toContain('translate(0px, -180px)')
  })

  it('stays still when the site’s Pause motion switch is on', () => {
    document.documentElement.setAttribute('data-calm', '')
    const { rerender } = render(<Switch on={0} />)
    rerender(<Switch on={1} />)
    expect(animate).not.toHaveBeenCalled()
  })
})

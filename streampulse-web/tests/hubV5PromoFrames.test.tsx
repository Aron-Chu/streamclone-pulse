/**
 * The extension bar's picture (Hub parts, 30 Dec): one still of the panel from 720 px, with nothing moving. Phones
 * render none of it, so their card loads no picture.
 */
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HubV5Promo } from '../src/ui/components/hub/v5/HubV5Promo'

/** Renders the bar with the given media queries matching. */
function renderPromo(matching: string[]) {
  const real = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({ ...real(query), matches: matching.includes(query) }))
  return render(<HubV5Promo />).container
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('the extension bar’s picture (Hub parts, 30 Dec)', () => {
  it('is not there on a phone', () => {
    expect(renderPromo([]).querySelector('.hv5-pr-frames')).toBeNull()
  })

  it('is one still from 720 px, hidden from screen readers and last in the queue', () => {
    const frames = renderPromo(['(min-width: 720px)']).querySelector<HTMLElement>('.hv5-pr-frames')!
    expect(frames.getAttribute('aria-hidden')).toBe('true')
    expect(frames.querySelectorAll('img')).toHaveLength(1)
    expect(frames.querySelector('img')!.getAttribute('fetchpriority')).toBe('low')
    expect(frames.querySelector('.hv5-pr-frame-dots')).toBeNull()
  })
})

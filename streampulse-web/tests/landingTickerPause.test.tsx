import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EmoteTicker } from '../src/ui/components/landing/EmoteTicker'
import type { TickerItem } from '../src/ui/components/landing/landingData'

afterEach(cleanup)

const items: TickerItem[] = [{ label: 'KEKW', value: '1.2K/min', lead: 'K' } as TickerItem]

// WCAG 2.2.2: the home strips scroll forever, so each has its own Pause (hover holds it too, in CSS).
describe('home ticker pause', () => {
  it('pauses and plays one strip from its own button', () => {
    const { container } = render(<EmoteTicker variant="a" label="Trending emotes" items={items} />)
    const strip = container.querySelector('.sl-ticker')!
    const pause = screen.getByRole('button', { name: 'Pause trending emotes' })
    expect(pause.getAttribute('aria-pressed')).toBe('false')
    expect(strip.hasAttribute('data-paused')).toBe(false)

    fireEvent.click(pause)
    const play = screen.getByRole('button', { name: 'Play trending emotes' })
    expect(play.getAttribute('aria-pressed')).toBe('true')
    expect(strip.hasAttribute('data-paused')).toBe(true)

    fireEvent.click(play)
    expect(strip.hasAttribute('data-paused')).toBe(false)
  })

  it('keeps the button out of the hidden marquee, so screen readers reach it', () => {
    render(<EmoteTicker variant="b" label="Trending channels" items={items} />)
    const button = screen.getByRole('button', { name: 'Pause trending channels' })
    expect(button.closest('[aria-hidden="true"]')).toBeNull()
  })
})

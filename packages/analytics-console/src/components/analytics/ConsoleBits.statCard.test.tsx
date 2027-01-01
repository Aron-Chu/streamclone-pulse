import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StatCard } from './ConsoleBits.tsx'

vi.mock('../../hooks/useConsoleMotion.ts', () => ({
  useConsoleMotion: () => ({ motionEnabled: false }),
}))

afterEach(() => cleanup())

describe('StatCard', () => {
  it('pins the value to the bottom of the card so a wrapped label does not lift it', () => {
    const { container } = render(<StatCard label="Measured emote uses" value="223.0K" />)
    const card = container.querySelector<HTMLElement>('.sc-stat-card')!
    const value = container.querySelector<HTMLElement>('.sc-stat-card__value')!
    // Cards in a grid row share a height; a column flex with an auto top
    // margin on the value puts every value on the same bottom line.
    expect(card.className).toMatch(/\bflex\b/)
    expect(card.className).toMatch(/\bflex-col\b/)
    expect(value.className).toMatch(/\bmt-auto\b/)
    expect(value.className).toMatch(/\bpt-1\b/)
    expect(value.className).not.toMatch(/\bmt-1\b/)
  })

  it('prints its label in plain case (d3-v2 session-original)', () => {
    const { container } = render(<StatCard label="Emote uses" value="223.0K" />)
    const label = container.querySelector<HTMLElement>('.sc-stat-card__label')!
    expect(label.textContent).toBe('Emote uses')
    expect(label.className).not.toMatch(/\buppercase\b/)
    expect(label.className).toMatch(/\bfont-semibold\b/)
  })

  it('holds an empty second line while its figures load, and only where the layout asks for one', () => {
    const { container, rerender } = render(<StatCard label="Peak viewers" value="-" subSlot />)
    const held = container.querySelector<HTMLElement>('.sc-stat-card__sub')!
    expect(held.textContent).toBe('')
    expect(held.getAttribute('aria-hidden')).toBe('true')
    expect(held.hasAttribute('data-stat-sub')).toBe(false)
    rerender(<StatCard label="Peak viewers" value="40.1K" sub="average 37.8K" subSlot />)
    const sub = container.querySelector<HTMLElement>('.sc-stat-card__sub')!
    expect(sub.textContent).toBe('average 37.8K')
    expect(sub.hasAttribute('aria-hidden')).toBe(false)
    expect(container.querySelectorAll('.sc-stat-card__sub')).toHaveLength(1)
    rerender(<StatCard label="Peak viewers" value="40.1K" />)
    expect(container.querySelector('.sc-stat-card__sub')).toBeNull()
  })
})

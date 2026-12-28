import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StatCard } from './ConsoleBits.tsx'
import { SessionShowAll } from './SessionChartToolbar.tsx'

afterEach(cleanup)

describe('the number cards as the graph’s switches', () => {
  it('is a toggle button that says its state without colour', () => {
    const onToggle = vi.fn()
    const card = (alone: boolean, drawn = true) => <StatCard label="Chat messages" value="376.4K" line={{ series: 'chat', alone, drawn, onToggle }} />
    const { container, rerender } = render(card(false))
    const button = screen.getByRole('button', { name: /Chat messages/ })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(button)
    expect(onToggle).toHaveBeenCalledTimes(1)
    rerender(card(true))
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('.ssl-card-on')).not.toBeNull()
    rerender(card(false, false))
    expect(button.getAttribute('data-drawn')).toBe('false')
  })

  it('stays a plain card without a line', () => {
    render(<StatCard label="Time tracked" value="5h" />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('offers Show all only while one line shows', () => {
    const onShowAll = vi.fn()
    const { rerender } = render(<SessionShowAll viewMode="overview" onShowAll={onShowAll} />)
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<SessionShowAll viewMode="viewers" onShowAll={onShowAll} />)
    fireEvent.click(screen.getByRole('button', { name: /Viewers only\s*Show all/ }))
    expect(onShowAll).toHaveBeenCalledTimes(1)
  })
})

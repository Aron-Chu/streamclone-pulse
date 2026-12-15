import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { TickerTape } from './TickerTape.tsx'

describe('TickerTape', () => {
  afterEach(cleanup)

  it('offers Pause and Resume only when overflow auto-pan is eligible', () => {
    const { rerender } = render(
      <TickerTape itemIds={['one']} overflowing motionEnabled autoScroll="overflow">
        <span>One</span>
      </TickerTape>,
    )

    const pause = screen.getByRole('button', { name: 'Pause ticker' })
    expect(pause.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(pause)
    expect(screen.getByRole('button', { name: 'Resume ticker' }).getAttribute('aria-pressed')).toBe('true')

    rerender(
      <TickerTape itemIds={['one']} overflowing motionEnabled={false} autoScroll="overflow">
        <span>One</span>
      </TickerTape>,
    )
    expect(screen.queryByRole('button', { name: /ticker/i })).toBeNull()
  })

  it('holds still while a pointer or keyboard focus is on the chips, and moves again once both leave', () => {
    render(
      <TickerTape itemIds={['one', 'two']} overflowing motionEnabled autoScroll="overflow">
        <button type="button">One</button>
        <button type="button">Two</button>
      </TickerTape>,
    )
    const scroller = screen.getByTestId('ticker-scroller')
    const tape = scroller.parentElement!
    const [one, two] = screen.getAllByRole('button', { name: /One|Two/ })
    expect(tape.hasAttribute('data-held')).toBe(false)
    fireEvent.focus(one)
    expect(tape.hasAttribute('data-held')).toBe(true)
    // Focus moving between chips keeps the hold.
    fireEvent.blur(one, { relatedTarget: two })
    expect(tape.hasAttribute('data-held')).toBe(true)
    fireEvent.pointerEnter(scroller)
    fireEvent.blur(two, { relatedTarget: document.body })
    expect(tape.hasAttribute('data-held')).toBe(true)
    fireEvent.pointerLeave(scroller)
    expect(tape.hasAttribute('data-held')).toBe(false)
  })

  it('lets go of the hold when the focused chip leaves the tape', () => {
    const { rerender } = render(
      <TickerTape itemIds={['one', 'two']} overflowing motionEnabled autoScroll="overflow">
        <button type="button" key="one">One</button>
        <button type="button" key="two">Two</button>
      </TickerTape>,
    )
    const tape = screen.getByTestId('ticker-scroller').parentElement!
    act(() => screen.getByRole('button', { name: 'One' }).focus())
    expect(tape.hasAttribute('data-held')).toBe(true)
    // The chip's signal ages out while it has focus. Its removal fires no blur React can see.
    rerender(
      <TickerTape itemIds={['two']} overflowing motionEnabled autoScroll="overflow">
        <button type="button" key="two">Two</button>
      </TickerTape>,
    )
    expect(tape.hasAttribute('data-held')).toBe(false)
  })

  it('keeps the hold when the focused chip stays and another one leaves', () => {
    const { rerender } = render(
      <TickerTape itemIds={['one', 'two']} overflowing motionEnabled autoScroll="overflow">
        <button type="button" key="one">One</button>
        <button type="button" key="two">Two</button>
      </TickerTape>,
    )
    const tape = screen.getByTestId('ticker-scroller').parentElement!
    act(() => screen.getByRole('button', { name: 'Two' }).focus())
    rerender(
      <TickerTape itemIds={['two']} overflowing motionEnabled autoScroll="overflow">
        <button type="button" key="two">Two</button>
      </TickerTape>,
    )
    expect(tape.hasAttribute('data-held')).toBe(true)
  })

  it('lets its own Pause button restart the tape while the button keeps focus and the pointer', () => {
    render(
      <TickerTape itemIds={['one', 'two']} overflowing motionEnabled autoScroll="overflow">
        <button type="button">One</button>
        <button type="button">Two</button>
      </TickerTape>,
    )
    const tape = screen.getByTestId('ticker-scroller').parentElement!
    const pause = screen.getByRole('button', { name: 'Pause ticker' })
    fireEvent.pointerEnter(pause)
    fireEvent.focus(pause)
    expect(tape.hasAttribute('data-held')).toBe(false)
    fireEvent.click(pause)
    fireEvent.click(screen.getByRole('button', { name: 'Resume ticker' }))
    expect(tape.hasAttribute('data-held')).toBe(false)
    expect(screen.getByRole('button', { name: 'Pause ticker' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('assigns item ids to one direct track and exposes polite deduplicated updates', () => {
    const { rerender } = render(
      <TickerTape itemIds={['one', 'two']} announcement="Two arrived">
        <span>One</span>
        <span>Two</span>
      </TickerTape>,
    )

    const track = screen.getByTestId('ticker-track')
    expect([...track.children].map(child => child.getAttribute('data-tape-id'))).toEqual(['one', 'two'])
    expect(screen.getByRole('status').textContent).toBe('Two arrived')

    rerender(
      <TickerTape itemIds={['one', 'two']} announcement="Two arrived">
        <span>One</span>
        <span>Two</span>
      </TickerTape>,
    )
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('is a keyboard stop only while it overflows', () => {
    const { rerender } = render(
      <TickerTape itemIds={['one']} overflowing autoScroll="overflow">
        <span>One</span>
      </TickerTape>,
    )
    expect(screen.getByTestId('ticker-scroller').getAttribute('tabindex')).toBe('0')
    rerender(
      <TickerTape itemIds={['one']} overflowing={false} autoScroll="overflow">
        <span>One</span>
      </TickerTape>,
    )
    expect(screen.getByTestId('ticker-scroller').hasAttribute('tabindex')).toBe(false)
  })
})

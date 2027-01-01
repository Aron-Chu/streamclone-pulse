// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { BusiestMinute } from './BusiestMinute.tsx'

afterEach(cleanup)
const minute = { offsetSeconds: 4920, when: '1h 22m in', chat: 6053, emote: { name: 'cloudCry', count: 3654, id: 'x', provider: '7tv' } } as never

it('says when chat was busiest, how busy, and what it used most', () => {
  const onWatch = vi.fn()
  const { container } = render(<BusiestMinute minute={minute} onWatch={onWatch} />)
  expect(container.querySelector('.ssl-busy-t')?.textContent).toBe('Busiest minute1h 22m in6,053 chat · 3,654 cloudCry')
  fireEvent.click(screen.getByRole('button', { name: 'Watch it: the busiest minute, 1h 22m in' }))
  expect(onWatch).toHaveBeenCalledTimes(1)
})

it('offers no Watch it without a replay to open, and no emote it doesn’t have', () => {
  const { container } = render(<BusiestMinute minute={{ ...(minute as object), emote: null } as never} />)
  expect(screen.queryByRole('button')).toBeNull()
  expect(container.querySelector('.ssl-busy-e')).toBeNull()
  expect(container.querySelector('.ssl-busy-s')?.textContent).toBe('6,053 chat')
})

it('holds its place while the minutes load', () => {
  const { container } = render(<BusiestMinute minute={null} onWatch={() => {}} />)
  expect(container.querySelector('.ssl-busy-v')?.textContent).toBe('-')
  expect(screen.queryByRole('button')).toBeNull()
})

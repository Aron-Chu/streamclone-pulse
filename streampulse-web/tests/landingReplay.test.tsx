import { fireEvent, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Replay } from '../src/ui/components/landing/replay/Replay'

it('loads a clip only on request and cancels pending playback when motion is reduced', () => {
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const view = render(<Replay state="ready" reduced={false} phone={false} />)
  const root = view.container
  const marks = root.querySelectorAll<HTMLButtonElement>('[data-moment-id]')
  expect(marks).toHaveLength(4)
  expect(root.querySelector('video')).toBeNull()
  fireEvent.click(marks[0])
  expect(root.querySelector('video')).toBeTruthy()
  view.rerender(<Replay state="ready" reduced phone={false} />)
  expect(root.querySelector('video')).toBeNull()
  fireEvent.click(marks[1])
  expect(root.querySelector('[data-selected]')?.getAttribute('data-selected')).toBe(marks[1].dataset.momentId)
  expect(root.querySelector('video')).toBeNull()
  fireEvent.click(view.getByRole('button', { name: 'Save in this demo' }))
  expect(view.getByRole('button', { name: 'Saved in this demo' }).getAttribute('aria-pressed')).toBe('true')
})

import { act, fireEvent, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Replay } from '../src/ui/components/landing/replay/Replay'

it('keeps a late video frame paused until an explicit play', () => {
  vi.useFakeTimers()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  const view = render(<Replay state="ready" reduced={false} phone={false} />)
  try {
    fireEvent.click(view.getByRole('button', { name: 'Jump in VOD in the sample replay' }))
    const video = view.container.querySelector('video')!
    fireEvent.click(view.getByRole('button', { name: 'Pause the replay' }))
    fireEvent.loadedData(video)
    act(() => vi.advanceTimersByTime(700))
    expect(play).not.toHaveBeenCalled()
    fireEvent.click(view.getByRole('button', { name: 'Play the replay' }))
    fireEvent.loadedData(video)
    expect(play).toHaveBeenCalledOnce()
  } finally {
    view.unmount()
    vi.restoreAllMocks()
    vi.useRealTimers()
  }
})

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

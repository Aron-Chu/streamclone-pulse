import { useRef } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createHeroBackdrop } from '../src/ui/components/landing/heroBackdrop/engine'
import { STILL_FOR_MS, useStillOnLeave } from '../src/ui/components/landing/useStillOnLeave'

const { step } = vi.hoisted(() => ({ step: vi.fn() }))
vi.mock('../src/ui/components/landing/heroBackdrop/emoteRain', () => ({ mountEmoteRain: () => ({ tick: step, pointer: () => false, search() {}, moment() {}, setVisible: vi.fn(), dispose() {} }) }))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function Page() {
  const root = useRef<HTMLDivElement>(null)
  useStillOnLeave(root)
  return <div ref={root}><a href="/analytics" onClick={(e) => e.preventDefault()}>Hub</a></div>
}

it('draws no background frame once a link away is pressed, and goes on if the page stays', () => {
  vi.useFakeTimers()
  const { getByText } = render(<Page />)
  const backdrop = createHeroBackdrop({ isSearchInput: () => false })
  backdrop.setRain(document.body.appendChild(document.createElement('div')))
  vi.advanceTimersByTime(1000)
  expect(step).toHaveBeenCalled()
  fireEvent.click(getByText('Hub'))
  step.mockClear()
  vi.advanceTimersByTime(STILL_FOR_MS - 1)
  expect(step).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1000)
  expect(step).toHaveBeenCalled()
  backdrop.dispose()
})

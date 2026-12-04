/**
 * useEdgeFade under React 18's StrictMode: a scroller that mounts with its component (the Moments list) lost its
 * fade in dev, because the simulated unmount ran the hook's cleanup without calling the ref again (2026-11-28).
 */
import { act, cleanup, render } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { useEdgeFade } from './useSessionColumnFill.ts'

function Scroller() {
  const ref = useEdgeFade<HTMLDivElement>()
  return <div ref={ref} data-testid="sc" />
}

const frame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => done())))

afterEach(cleanup)

describe('useEdgeFade', () => {
  it('still tracks the scroll after StrictMode mounts the scroller twice', async () => {
    const { getByTestId } = render(<StrictMode><Scroller /></StrictMode>)
    const el = getByTestId('sc')
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 400 })
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: 100 })
    el.scrollTop = 10
    el.dispatchEvent(new Event('scroll'))
    await frame()
    expect(el.style.getPropertyValue('--ft')).toBe('10px')
    expect(el.style.getPropertyValue('--fb')).toBe('24px')
  })
})

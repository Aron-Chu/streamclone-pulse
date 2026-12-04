import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSessionChartView, setSessionChartView, subscribeSessionChartView, useSessionChartView } from './sessionChartView.ts'

afterEach(() => setSessionChartView(null))

describe('sessionChartView', () => {
  it('tells listeners of a new view, and stays quiet for the same one', () => {
    const listener = vi.fn()
    const off = subscribeSessionChartView(listener)
    setSessionChartView({ streamId: 's1', fromSeconds: 60, toSeconds: 600 })
    setSessionChartView({ streamId: 's1', fromSeconds: 60, toSeconds: 600 })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(getSessionChartView()).toEqual({ streamId: 's1', fromSeconds: 60, toSeconds: 600 })
    setSessionChartView(null)
    expect(listener).toHaveBeenCalledTimes(2)
    off()
    setSessionChartView({ streamId: 's1', fromSeconds: 0, toSeconds: 60 })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it("gives a stream's rail its own view only", () => {
    const { result } = renderHook(({ id }) => useSessionChartView(id), { initialProps: { id: 's1' as string | null } })
    expect(result.current).toBeNull()
    act(() => setSessionChartView({ streamId: 's1', fromSeconds: 60, toSeconds: 600 }))
    expect(result.current).toEqual({ streamId: 's1', fromSeconds: 60, toSeconds: 600 })
    act(() => setSessionChartView({ streamId: 's2', fromSeconds: 60, toSeconds: 600 }))
    expect(result.current).toBeNull()
  })
})

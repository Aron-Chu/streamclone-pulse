import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { firstFrameShown, worthSeeing } from '../src/lib/firstFrame'

type Report = (list: { getEntriesByName: (name: string) => unknown[] }) => void

let report: Report
let disconnect: ReturnType<typeof vi.fn>

const settled = async (promise: Promise<void>) => {
  let done = false
  void promise.then(() => { done = true })
  await vi.advanceTimersByTimeAsync(0)
  return () => done
}

describe('worthSeeing', () => {
  const root = (html: string, served = true) => {
    const element = document.createElement('div')
    if (served) element.setAttribute('data-prerendered', '')
    element.innerHTML = html
    return element
  }

  it('holds a served page with something to read', () => {
    expect(worthSeeing(root('<main><h1>Usual times</h1></main>'))).toBe(true)
  })

  it('replaces a loading placeholder at once', () => {
    expect(worthSeeing(root('<main data-analytics-route-skeleton><p>Loading</p></main>'))).toBe(false)
    expect(worthSeeing(root('<div><main data-analytics-route-skeleton=""></main></div>'))).toBe(false)
  })

  it('has nothing to hold when the page was not served', () => {
    expect(worthSeeing(root('', false))).toBe(false)
  })
})

describe('firstFrameShown', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    disconnect = vi.fn()
    vi.spyOn(performance, 'getEntriesByName').mockReturnValue([])
    vi.stubGlobal('PerformanceObserver', class {
      constructor(callback: Report) { report = callback }
      observe = vi.fn()
      disconnect = disconnect
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('waits for the frame with the page in it, not an earlier empty one', async () => {
    const done = await settled(firstFrameShown())
    report({ getEntriesByName: () => [] })
    await vi.advanceTimersByTimeAsync(0)
    expect(done()).toBe(false)
    report({ getEntriesByName: (name) => (name === 'first-contentful-paint' ? [{}] : []) })
    await vi.advanceTimersByTimeAsync(0)
    expect(done()).toBe(true)
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('does not wait when that frame is already on screen', async () => {
    vi.mocked(performance.getEntriesByName).mockReturnValue([{} as PerformanceEntry])
    expect((await settled(firstFrameShown()))()).toBe(true)
  })

  it('does not wait in a tab nobody is looking at', async () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    expect((await settled(firstFrameShown()))()).toBe(true)
  })

  it('starts anyway after a second when no frame is ever reported', async () => {
    const done = await settled(firstFrameShown())
    await vi.advanceTimersByTimeAsync(999)
    expect(done()).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(done()).toBe(true)
  })

  it('does not wait in a browser without paint reports', async () => {
    vi.stubGlobal('PerformanceObserver', undefined)
    expect((await settled(firstFrameShown()))()).toBe(true)
  })
})

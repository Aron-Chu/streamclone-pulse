// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { frameFullyInView, VISIBILITY_DELAY_MS, VISIBLE_FOR_MS, watchFrameVisibility } from '../src/windowFrame/visibilityGuard.ts'

/** A stand-in for the browser's IntersectionObserver v2: each test says what it reports. */
class FakeObserver {
  static made: FakeObserver[] = []
  static next: Partial<IntersectionObserverEntry & { isVisible: boolean }> | null = { isVisible: true, intersectionRatio: 1 }
  observed: Element[] = []
  disconnected = false
  constructor(public report: IntersectionObserverCallback, public options: IntersectionObserverInit & { trackVisibility?: boolean; delay?: number }) {
    FakeObserver.made.push(this)
  }
  observe(target: Element) {
    this.observed.push(target)
    // A new observer reports once straight away, as the browser's does.
    const entry = FakeObserver.next
    if (entry) queueMicrotask(() => this.send(entry))
  }
  send(entry: Partial<IntersectionObserverEntry & { isVisible: boolean }>) {
    if (!this.disconnected) this.report([entry as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
  disconnect() { this.disconnected = true }
}

function stubObserver() {
  FakeObserver.made = []
  FakeObserver.next = { isVisible: true, intersectionRatio: 1 }
  vi.stubGlobal('IntersectionObserver', FakeObserver)
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('the framed visibility guard (IntersectionObserver v2)', () => {
  it('asks the browser for v2 visibility, at least 100 ms apart, over the whole page', async () => {
    stubObserver()
    expect(await frameFullyInView()).toBe(true)
    const [observer] = FakeObserver.made
    expect(observer.options.trackVisibility).toBe(true)
    expect(observer.options.delay).toBeGreaterThanOrEqual(100)
    expect(VISIBILITY_DELAY_MS).toBeGreaterThanOrEqual(100)
    expect(observer.options.threshold).toEqual([0.99, 1])
    expect(observer.observed).toEqual([document.documentElement])
    expect(observer.disconnected).toBe(true)
  })

  it('refuses a covered, see-through or partly hidden page, and a browser without v2', async () => {
    stubObserver()
    for (const entry of [{ isVisible: false, intersectionRatio: 1 }, { intersectionRatio: 1 }, { isVisible: true, intersectionRatio: 0.9 }]) {
      FakeObserver.next = entry
      expect(await frameFullyInView(), JSON.stringify(entry)).toBe(false)
    }
    vi.stubGlobal('IntersectionObserver', undefined)
    expect(await frameFullyInView()).toBe(false)
    vi.stubGlobal('IntersectionObserver', class { constructor() { throw new TypeError('delay') } })
    expect(await frameFullyInView()).toBe(false)
  })

  it('refuses when the browser never reports in time (a frame that is not drawn)', async () => {
    vi.useFakeTimers()
    stubObserver()
    FakeObserver.next = null
    const answer = frameFullyInView(document.documentElement, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await answer).toBe(false)
    expect(FakeObserver.made[0].disconnected).toBe(true)
  })

  it('at a press, needs the page reported in view without a break for the last half second, then again just after', async () => {
    stubObserver()
    let now = 1000
    const watch = watchFrameVisibility(document.documentElement, () => now)
    await flush()
    // Reported in view only just now: a decoy could have gone just before the press.
    expect(await watch.inView()).toBe(false)
    now += VISIBLE_FOR_MS
    expect(await watch.inView()).toBe(true)
    // A report of a cover resets the clock, even after the cover goes again.
    const [watcher] = FakeObserver.made
    watcher.send({ isVisible: false, intersectionRatio: 1 })
    expect(await watch.inView()).toBe(false)
    watcher.send({ isVisible: true, intersectionRatio: 1 })
    now += VISIBLE_FOR_MS - 1
    expect(await watch.inView()).toBe(false)
    now += 1
    expect(await watch.inView()).toBe(true)
    // In view before the press, covered in the fresh report after it: refused.
    FakeObserver.next = { isVisible: false, intersectionRatio: 1 }
    expect(await watch.inView()).toBe(false)
    watch.stop()
    expect(watcher.disconnected).toBe(true)
  })

  it('a browser without v2 never confirms a press', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    let now = 0
    const watch = watchFrameVisibility(document.documentElement, () => now)
    now += 10_000
    expect(await watch.inView()).toBe(false)
    watch.stop()
  })
})

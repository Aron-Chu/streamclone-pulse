/**
 * Whether the served page is left on screen until it has been seen. A loading placeholder has nothing
 * to read, so the app replaces it at once: waiting there only delays the page it stands in for.
 */
export const worthSeeing = (root: Element): boolean =>
  root.hasAttribute('data-prerendered') && !root.querySelector('[data-analytics-route-skeleton]')

/**
 * Resolves once the browser has shown its first frame of the page. A served page the app takes over
 * sooner loses its paint record: moving its nodes makes the browser count the heading again at the
 * next paint, up to a second after the reader saw it. A hidden tab shows no frame, so it doesn't wait,
 * and a browser that never reports one waits a second at most.
 */
export function firstFrameShown(): Promise<void> {
  return new Promise((done) => {
    const name = 'first-contentful-paint'
    if (document.hidden || typeof PerformanceObserver === 'undefined' || performance.getEntriesByName(name).length) return done()
    const watch = new PerformanceObserver((list) => { if (list.getEntriesByName(name).length) finish() })
    const timer = window.setTimeout(finish, 1000)
    function finish() {
      window.clearTimeout(timer)
      watch.disconnect()
      done()
    }
    try { watch.observe({ type: 'paint', buffered: true }) } catch { finish() }
  })
}

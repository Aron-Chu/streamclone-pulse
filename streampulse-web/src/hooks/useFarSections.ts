import { useLayoutEffect, type RefObject } from 'react'

/** Sections this far below the screen are laid out before they come up (px). */
const NEAR_PX = 600
/** Once the page is ready and quiet this long, the rest are laid out, one at a time. */
const QUIET_MS = 3000
const APART_MS = 300

/**
 * Lays the sections far below the screen out later (12-30). The page's CSS holds each one's room and skips its inside
 * (content-visibility) until this marks it `data-near`: when it comes near the screen, or in a quiet moment once
 * `ready`. So the first draw stays short, and the page ends up as if nothing had waited: a card that opens over a
 * section's edge is never cut off. Without the browser parts it needs, every section is marked at once.
 */
export function useFarSections(root: RefObject<HTMLElement>, selector: string, ready: boolean): void {
  useLayoutEffect(() => {
    const far = Array.from(root.current?.querySelectorAll<HTMLElement>(selector) ?? []).filter((el) => !el.hasAttribute('data-near'))
    const show = (el: Element) => el.setAttribute('data-near', '')
    if (typeof IntersectionObserver === 'undefined') {
      far.forEach(show)
      return undefined
    }
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        show(entry.target)
        io.unobserve(entry.target)
      }
    }, { rootMargin: `${NEAR_PX}px 0px` })
    far.forEach((el) => io.observe(el))
    let timer = 0
    const next = () => {
      const el = far.find((x) => !x.hasAttribute('data-near'))
      if (!el) return
      show(el)
      timer = window.setTimeout(next, APART_MS)
    }
    if (ready) timer = window.setTimeout(next, QUIET_MS)
    return () => {
      io.disconnect()
      window.clearTimeout(timer)
    }
  }, [root, selector, ready])
}

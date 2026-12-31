import { useEffect, type RefObject } from 'react'

/**
 * The front page holds still from the moment a link away is pressed (12-30). Its strips, falling emotes and film kept
 * taking the processor while the next page loaded: on a slow laptop the Hub came up in 3.6 s, and in 1.4 s with motion
 * off. Its script-drawn background asks frontPageLeaving(); the rest is paused here.
 */

/** Still here after this: the next page did not come (a failed load, a stopped one), so the page moves again. */
export const STILL_FOR_MS = 8000

let leaving = false
const heard = new Set<() => void>()

export const frontPageLeaving = () => leaving

/** Told when the page starts to leave, and when it stays after all. */
export function onFrontPageLeaving(fn: () => void): () => void {
  heard.add(fn)
  return () => { heard.delete(fn) }
}

/** The link this press opens in this tab, on another page of the site or off it; null for a new tab, a download or a place on this page. */
function linkAway(event: MouseEvent): HTMLAnchorElement | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return null
  const to = new URL(link.href, window.location.href)
  if (!/^https?:$/.test(to.protocol)) return null
  return to.origin === window.location.origin && to.pathname === window.location.pathname ? null : link
}

export function useStillOnLeave(root: RefObject<HTMLElement>): void {
  useEffect(() => {
    let held: Array<{ play(): unknown }> = []
    let timer = 0
    const tell = (next: boolean) => {
      leaving = next
      for (const fn of heard) fn()
    }
    const move = () => {
      window.clearTimeout(timer)
      if (!leaving) return
      for (const one of held) one.play()
      held = []
      tell(false)
    }
    const still = () => {
      if (leaving) return
      const page = root.current
      const moving = (page?.getAnimations?.({ subtree: true }) ?? [])
        .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)
      const films = Array.from(page?.querySelectorAll('video') ?? []).filter((film) => !film.paused)
      for (const one of [...moving, ...films]) one.pause()
      held = [...moving, ...films]
      tell(true)
      timer = window.setTimeout(move, STILL_FOR_MS)
    }
    const onClick = (event: MouseEvent) => { if (linkAway(event)) still() }
    // Back to a page the browser kept whole.
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) move() }
    // The capture phase, so it is still before the router starts on the next page.
    document.addEventListener('click', onClick, true)
    window.addEventListener('pageshow', onShow)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('pageshow', onShow)
      window.clearTimeout(timer)
      held = []
      leaving = false
    }
  }, [root])
}

import { useEffect, useState, type RefObject } from 'react'

/** How often a view asks while it is on screen and the tab is in front. The worker keeps each feed for a while. */
const POLL_MS = 60_000

/** True while any of `refs` is on screen. */
export function useSeen(refs: ReadonlyArray<RefObject<HTMLElement | null>>, again: unknown): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const els = refs.map(ref => ref.current).filter((el): el is HTMLElement => !!el)
    if (!els.length || typeof IntersectionObserver !== 'function') return setSeen(true)
    const shown = new Set<Element>()
    const watch = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) shown.add(entry.target)
        else shown.delete(entry.target)
      }
      setSeen(shown.size > 0)
    })
    for (const el of els) watch.observe(el)
    return () => watch.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the refs are stable; `again` says when their elements change
  }, [again])
  return seen
}

/** Runs `ask` at once, then every minute while the tab is in front, and at once again when the tab comes back. */
export function usePoll(on: boolean, ask: (live: () => boolean) => void, deps: readonly unknown[]): void {
  useEffect(() => {
    if (!on) return
    let alive = true
    let timer = 0
    const live = (): boolean => alive
    const run = (): void => {
      clearTimeout(timer)
      if (document.hidden) return
      ask(live)
      timer = window.setTimeout(run, POLL_MS)
    }
    const back = (): void => { if (!document.hidden) run() }
    run()
    document.addEventListener('visibilitychange', back)
    return () => {
      alive = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deps` lists what `ask` reads
  }, [on, ...deps])
}

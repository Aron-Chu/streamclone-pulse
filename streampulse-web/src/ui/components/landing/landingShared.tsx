import { startTransition, Suspense, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { usePublicHubData } from '../../../hooks/usePublicHubData'

const ENGLISH_DEMO_FALLBACK = 'A 20-second video of the extension beside Twitch chat: the panel takes new backgrounds, marks the minute chat spikes, and that moment becomes a clip. It plays when this section is in view and JavaScript is available.'

/**
 * Heavy illustrative UI loads near its section, not on every public route. The
 * home page and its translations share it; a translation passes its own words.
 */
export function DeferredDemo({ children, fallbackText = ENGLISH_DEMO_FALLBACK }: { children: ReactNode; fallbackText?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!host.current || typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect() }
    }, { rootMargin: '0px' })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  const fallback = <p className="sl-demo-placeholder">{fallbackText}</p>
  return <div ref={host} style={{ scrollMarginTop: '4.5rem' }}><Suspense fallback={fallback}>{visible ? children : fallback}</Suspense></div>
}

/** What the page was built with: no numbers yet. */
const NOT_READ = { data: null, loadSource: null, hubEndpointOk: false, loading: true, dataAsOf: null } as const

/**
 * The home page's one Hub read, for the English page and its translations: one bounded snapshot, not a poll loop.
 * A return visit has numbers saved from the last one. They wait for the served page to be taken over: a first draw
 * that differs from it makes React throw the page away and start again, and so does an urgent update (12-30).
 */
export function useHomeHub() {
  const read = usePublicHubData({ pollMs: 0, activityWindow: '30m', projection: 'tickers' })
  const [takenOver, setTakenOver] = useState(() => typeof document === 'undefined' || !document.querySelector('.sp-landing'))
  useEffect(() => startTransition(() => setTakenOver(true)), [])
  return takenOver ? read : { ...read, ...NOT_READ }
}

/** How long the home page's one Hub read may say who is live. */
const LIVE_NOW_MAX_AGE_MS = 10 * 60_000

/**
 * Whether the home page may still say who is live (S1). Pass whether the Hub
 * answer was read just now: a saved copy or the stats fallback never confirms
 * who is live. The page reads it once, so this turns off LIVE_NOW_MAX_AGE_MS
 * after that answer's data (or, when its age can't be seen, after it arrived),
 * and a page left open never shows a stale live list (the review, 29 Nov). The
 * English home page and its translations share it.
 */
export function useLiveNowShown(hubFresh: boolean, data: unknown, dataAsOf: number | null): boolean {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!hubFresh) { setShown(false); return }
    // Read when an answer arrives: the effect runs again only for a new answer, so a re-render does not restart it.
    const until = (dataAsOf ?? Date.now()) + LIVE_NOW_MAX_AGE_MS
    const check = () => { const left = until - Date.now(); setShown(left > 0); return left }
    const left = check()
    if (left <= 0) return
    // One long timer can fire late after a laptop sleeps or a phone tab is put away, so the clock is read again every
    // 30 s and whenever the page is shown again (the review, 29 Nov).
    const t = setInterval(() => { if (check() <= 0) clearInterval(t) }, Math.min(30_000, left))
    const back = () => { if (document.visibilityState !== 'hidden') check() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('pageshow', back)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', back) }
  }, [hubFresh, data, dataAsOf])
  return hubFresh && shown
}

/**
 * Whether the hero's own buttons are on screen below the header. While they
 * are, the header's step back, so the page shows one of each at a time
 * (11-01). On at first paint, which is the top of the page.
 */
export function useHeroButtonsInView(mainRef: RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(true)
  useEffect(() => {
    const targets = Array.from(mainRef.current?.querySelectorAll<HTMLElement>('.sl-hero__actions') ?? [])
    if (!targets.length || typeof IntersectionObserver === 'undefined') { setInView(false); return }
    const header = document.querySelector('.site-header')?.getBoundingClientRect().height ?? 0
    const showing = new Set<Element>()
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) showing.add(entry.target)
        else showing.delete(entry.target)
      }
      setInView(showing.size > 0)
    }, { rootMargin: `${-Math.round(header)}px 0px 0px 0px` })
    targets.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [mainRef])
  return inView
}

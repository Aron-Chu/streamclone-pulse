import { Suspense, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

const ENGLISH_DEMO_FALLBACK = 'A short demo of the extension beside Twitch chat: chat floods, Pulse marks the spike and jumps the video to just before it. It plays when this section is in view and JavaScript is available.'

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
  return <div ref={host}><Suspense fallback={fallback}>{visible ? children : fallback}</Suspense></div>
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

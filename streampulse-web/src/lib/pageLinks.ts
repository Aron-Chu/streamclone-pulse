/**
 * Gets the big pages ready before their link is followed, and shows at once that a tap on a link was taken.
 * One set of listeners on the document, so no link has to know about it.
 */
import { pageKind, type PageKind } from './openingPage'
import { weakDevice } from './weakDevice'

/** Marks the followed link until its page is on screen (global.css). */
export const OPENING_LINK = 'data-opening'
/** A link whose page never came (a cancelled navigation) goes back to normal. */
const OPENING_LINK_MS = 10_000

type Connection = { saveData?: boolean; effectiveType?: string }
const connection = () => (navigator as Navigator & { connection?: Connection }).connection

/** The site page an anchor opens in this tab, or null: another site, a new tab, a download, or a place on this page. */
export function pageOf(target: EventTarget | null): { link: HTMLAnchorElement; url: URL } | null {
  const link = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href]') : null
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return null
  const url = new URL(link.href, window.location.href)
  return url.origin === window.location.origin && url.pathname !== window.location.pathname ? { link, url } : null
}

let pageFiles: Promise<Partial<Record<PageKind, string[]>>> | undefined

/**
 * Downloads a page's code and styles without running or applying them: a page's stylesheet can restyle
 * the page that is still on screen. scripts/prerender.mjs lists the files.
 */
export async function loadPageFiles(kind: PageKind): Promise<void> {
  if (import.meta.env.DEV) return
  pageFiles ??= fetch('/page-files.json').then((answer) => answer.json())
  try {
    for (const file of (await pageFiles)[kind] ?? []) {
      const link = document.createElement('link')
      link.rel = file.endsWith('.css') ? 'prefetch' : 'modulepreload'
      if (file.endsWith('.css')) link.as = 'style'
      link.crossOrigin = ''
      link.href = `/${file}`
      document.head.append(link)
    }
  } catch (error) {
    pageFiles = undefined
    throw error
  }
}

export interface PageLinks {
  /** Gets a page's files. Asked for once per kind of page. */
  load: (kind: PageKind) => Promise<unknown>
  /** A link was followed: its first read can start now. */
  followed: (url: URL) => void
}

export function watchPageLinks({ load, followed }: PageLinks): { routeShown: () => void; stop: () => void } {
  const asked = new Set<PageKind>()
  const warm = (kind: PageKind) => {
    if (kind === 'other' || asked.has(kind) || connection()?.saveData) return
    asked.add(kind)
    // Tried again on the next hint; the page itself reports a load that keeps failing.
    load(kind).catch(() => asked.delete(kind))
  }
  const hint = (event: Event) => {
    const page = pageOf(event.target)
    if (page) warm(pageKind(page.url.pathname))
  }
  const unmark = () => { for (const link of document.querySelectorAll(`[${OPENING_LINK}]`)) link.removeAttribute(OPENING_LINK) }
  let unmarkTimer = 0
  const follow = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const page = pageOf(event.target)
    if (!page) return
    unmark()
    page.link.setAttribute(OPENING_LINK, '')
    window.clearTimeout(unmarkTimer)
    // The page itself took the click and stayed put ("All streams" scrolls down to the list): nothing is opening.
    const from = window.location.href
    window.setTimeout(() => { if (event.defaultPrevented && window.location.href === from) page.link.removeAttribute(OPENING_LINK) }, 0)
    unmarkTimer = window.setTimeout(unmark, OPENING_LINK_MS)
    followed(page.url)
  }

  // A link on screen counts as a hint too, once the page it is on has finished loading and the browser is free.
  let looking: IntersectionObserver | undefined
  let lookTimer = 0
  const stopLooking = () => {
    looking?.disconnect()
    window.clearTimeout(lookTimer)
  }
  const look = (tries: number) => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('main a[href^="/analytics"]')].filter((link) => {
      const page = pageOf(link)
      const kind = page ? pageKind(page.url.pathname) : 'other'
      return (kind === 'hub' || kind === 'channel') && !asked.has(kind)
    })
    // The Hub's streams come with its data, so the first look may be early.
    if (!links.length) {
      if (tries > 0) lookTimer = window.setTimeout(() => look(tries - 1), 2000)
      return
    }
    looking = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        looking?.unobserve(entry.target)
        const page = pageOf(entry.target)
        if (page) warm(pageKind(page.url.pathname))
      }
    })
    links.slice(0, 40).forEach((link) => looking?.observe(link))
  }
  const whenFree = (then: () => void) => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(then, { timeout: 10_000 })
    else lookTimer = globalThis.setTimeout(then, 3000) as unknown as number
  }
  /** Call when a page is on screen: the followed link is done, and this page's own links are looked at. */
  const routeShown = () => {
    unmark()
    stopLooking()
    // A weak phone or a slow line gets a page's files when its link is touched, not for having it on screen.
    if (typeof IntersectionObserver === 'undefined' || weakDevice() || /[23]g$/.test(connection()?.effectiveType ?? '')) return
    const start = () => { lookTimer = window.setTimeout(() => whenFree(() => look(10)), 1500) }
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })
  }

  const passive = { capture: true, passive: true }
  document.addEventListener('pointerover', hint, passive)
  document.addEventListener('touchstart', hint, passive)
  document.addEventListener('focusin', hint, passive)
  document.addEventListener('click', follow, true)
  // The browser can bring the page back from its own memory, mark and all.
  window.addEventListener('pageshow', unmark)
  return {
    routeShown,
    stop: () => {
      stopLooking()
      window.clearTimeout(unmarkTimer)
      document.removeEventListener('pointerover', hint, passive)
      document.removeEventListener('touchstart', hint, passive)
      document.removeEventListener('focusin', hint, passive)
      document.removeEventListener('click', follow, true)
      window.removeEventListener('pageshow', unmark)
    },
  }
}

/**
 * The In chat tab's guard before Seen in chat turns on (board widgets-clip
 * round 2, ★7A). The tab is our own page, but it sits in a Twitch tab, and
 * Twitch's page could lay a decoy over it, make it see-through or move part
 * of it out of view, so that a press meant for the decoy lands on our button
 * (clickjacking). So the press asks the browser itself, through
 * IntersectionObserver v2, whether this page is fully in view and nothing
 * covers it.
 *
 * Two reports must agree. The page is watched from the start, and at the
 * press the browser's reports must have said "in view and uncovered" for the
 * last VISIBLE_FOR_MS without a break, so a decoy laid just before the press
 * is caught. Then a fresh report, straight after the press, must say so too,
 * so a decoy still there is caught.
 *
 * It fails closed: no v2 (`trackVisibility`, which Firefox lacks), no report
 * in time (a frame that isn't drawn never reports), any part out of view, or
 * the browser reporting it see-through, transformed, filtered or covered all
 * answer no.
 */

/** v2 asks for at least 100 ms between its reports. */
export const VISIBILITY_DELAY_MS = 100
/** How long a press waits for the fresh report. */
export const VISIBILITY_WAIT_MS = 1000
/** How long the page must have been reported in view, without a break, before a press counts. */
export const VISIBLE_FOR_MS = 500
/** All of the page, give or take a sub-pixel. */
const WHOLE = 0.99

type VisibilityEntry = IntersectionObserverEntry & { isVisible?: boolean }

// Both edges: a report also comes when the page drops below WHOLE without leaving 1 (a crop from 0.995 down).
const OPTIONS = { threshold: [WHOLE, 1], trackVisibility: true, delay: VISIBILITY_DELAY_MS } as IntersectionObserverInit
const whole = (entry: VisibilityEntry | undefined) => entry?.isVisible === true && entry.intersectionRatio >= WHOLE

/** One fresh report: a new observer reports once straight away, so this is the state just after the press. */
export function frameFullyInView(target: Element = document.documentElement, wait = VISIBILITY_WAIT_MS): Promise<boolean> {
  const Observer = globalThis.IntersectionObserver
  if (typeof Observer !== 'function') return Promise.resolve(false)
  return new Promise(resolve => {
    let observer: IntersectionObserver | null = null
    const finish = (inView: boolean) => {
      clearTimeout(timer)
      observer?.disconnect()
      resolve(inView)
    }
    const timer = setTimeout(() => finish(false), wait)
    try {
      observer = new Observer(entries => finish(whole(entries[entries.length - 1])), OPTIONS)
      observer.observe(target)
    } catch {
      finish(false)
    }
  })
}

export interface FrameVisibility {
  /** Call at the press: in view and uncovered for the last VISIBLE_FOR_MS, and in a fresh report just after. */
  inView: () => Promise<boolean>
  stop: () => void
}

/** Watches the page from now on, for `inView` at a press. */
export function watchFrameVisibility(target: Element = document.documentElement, now = () => performance.now()): FrameVisibility {
  // Since when every report has said in view and uncovered; null after any that didn't.
  let since: number | null = null
  let observer: IntersectionObserver | null = null
  try {
    observer = new IntersectionObserver(entries => {
      if (whole(entries[entries.length - 1])) since ??= now()
      else since = null
    }, OPTIONS)
    observer.observe(target)
  } catch {
    observer = null
  }
  return {
    inView: async () => since !== null && now() - since >= VISIBLE_FOR_MS && await frameFullyInView(target),
    stop: () => observer?.disconnect(),
  }
}

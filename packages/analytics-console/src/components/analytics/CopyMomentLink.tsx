import { useEffect, useRef, useState } from 'react'
import { momentLinkHref } from '../../utils/sessionLayout.ts'

type CopyState = 'idle' | 'copied' | 'address'

/**
 * Session layout v2: "Copy link" on the picked minute. The address gets `#t=<seconds>` in place (replaceState: no
 * new history entry, router state kept, the canonical link untouched), and the same address goes to the clipboard.
 * Opening it lands on that minute (parseDeepLinkOffset reads `#t=`). Where the clipboard is refused, the link is
 * still in the address bar, and the button says so.
 */
export function CopyMomentLink({ seconds }: { seconds: number }) {
  const [state, setState] = useState<CopyState>('idle')
  const timer = useRef<number | null>(null)
  // the minute on screen, so a copy still running when another minute is picked doesn't say Copied for it
  const shown = useRef(seconds)
  shown.current = seconds
  useEffect(() => () => {
    if (timer.current != null) window.clearTimeout(timer.current)
  }, [])
  // a new minute starts over
  useEffect(() => {
    if (timer.current != null) window.clearTimeout(timer.current)
    setState('idle')
  }, [seconds])

  const copy = async () => {
    const href = momentLinkHref(window.location.href, seconds)
    const url = new URL(href)
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    let next: CopyState = 'address'
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(href)
        next = 'copied'
      }
    } catch {
      next = 'address'
    }
    if (shown.current !== seconds) return
    setState(next)
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState('idle'), 2400)
  }

  return (
    <button
      type="button"
      className="bkc-qb ssl-copy"
      onClick={() => void copy()}
      title="Copy a link that opens this minute"
      data-moment-copy-link
      data-copy-state={state === 'idle' ? undefined : state}
    >
      {/* session motion ★C2 (11 Dec): a check while the link is copied, the link icon otherwise */}
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        data-copy-icon={state === 'copied' ? 'check' : 'link'}>
        {state === 'copied' ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : (
          <>
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </>
        )}
      </svg>
      <span className="ssl-copy-t" aria-live="polite">{state === 'copied' ? 'Copied' : state === 'address' ? 'Link in address bar' : 'Copy link'}</span>
    </button>
  )
}

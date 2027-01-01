import { useEffect, useId, useRef, useState } from 'react'
import { formatStripClock } from '../../utils/sessionBarStrip.ts'
import { momentLinkHref } from '../../utils/sessionLayout.ts'

/**
 * Session layout v2: "Copy link" on the picked minute. The address gets `#t=<seconds>` in place (replaceState: no
 * new history entry, router state kept, the canonical link untouched), and the same address goes to the clipboard.
 * Opening it lands on that minute (parseDeepLinkOffset reads `#t=`). A bar of several minutes shows averages but its
 * link opens one minute, so the button names that minute. Where the clipboard is refused the link stays on the card,
 * ready to select.
 */
export function CopyMomentLink({ seconds, barMinutes = 1 }: { seconds: number; barMinutes?: number }) {
  const [copied, setCopied] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const fieldId = useId()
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
    setCopied(false)
    setRefused(null)
    setSaid('')
  }, [seconds])

  const copy = async () => {
    const href = momentLinkHref(window.location.href, seconds)
    const url = new URL(href)
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    setSaid('') // so a second copy is said again
    let done = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(href)
        done = true
      }
    } catch {
      done = false
    }
    if (shown.current !== seconds) return
    setCopied(done)
    setRefused(done ? null : href)
    setSaid(done ? 'Link copied' : 'Couldn’t copy. The link is in the box below this button.')
    if (timer.current != null) window.clearTimeout(timer.current)
    if (done) timer.current = window.setTimeout(() => setCopied(false), 2400)
  }

  const bar = barMinutes > 1
  const at = formatStripClock(seconds)
  const name = bar ? `Copy link to ${at}` : 'Copy link'
  return (
    <>
      <button
        type="button"
        className="bkc-qb ssl-copy"
        onClick={() => void copy()}
        title={bar ? `The numbers here average ${barMinutes} minutes. The link opens one of them, ${at}.` : 'Copy a link that opens this minute'}
        aria-label={name}
        data-moment-copy-link
        data-copy-state={copied ? 'copied' : undefined}
      >
        {/* session motion ★C2 (11 Dec): a check while the link is copied, the link icon otherwise */}
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          data-copy-icon={copied ? 'check' : 'link'}>
          {copied ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : (
            <>
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </>
          )}
        </svg>
        <span className="ssl-copy-t">{copied ? 'Copied' : name}</span>
      </button>
      <span className="sr-only" role="status" data-copy-status>{said}</span>
      {refused ? (
        <div className="ssl-copy-f" data-copy-fallback>
          <label htmlFor={fieldId}>Couldn’t copy. Select this link instead</label>
          <input id={fieldId} type="text" readOnly value={refused} onFocus={event => event.currentTarget.select()} />
        </div>
      ) : null}
    </>
  )
}

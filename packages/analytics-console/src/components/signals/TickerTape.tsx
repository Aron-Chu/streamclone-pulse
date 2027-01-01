import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'

export function TickerTape({
  itemIds,
  children,
  overflowing = false,
  motionEnabled = true,
  autoScroll = 'off',
  announcement,
}: {
  itemIds: string[]
  children: ReactNode
  overflowing?: boolean
  motionEnabled?: boolean
  autoScroll?: 'off' | 'overflow'
  announcement?: string
}) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const announcementRef = useRef<string | undefined>()
  const [paused, setPaused] = useState(false)
  // A pointer or keyboard focus on the chips holds the tape still, so a focused chip never drifts out of view (WCAG 2.4.11).
  // The Pause button sits outside the chips, so Resume restarts the tape while the button keeps focus.
  const [held, setHeld] = useState(false)
  const pointerInside = useRef(false)
  const focusInside = useRef(false)
  const syncHeld = () => setHeld(pointerInside.current || focusInside.current)
  const [measuredOverflow, setMeasuredOverflow] = useState(false)
  const isOverflowing = overflowing || measuredOverflow
  const eligible = isOverflowing && motionEnabled && autoScroll === 'overflow'
  const liveAnnouncement = announcement && announcement !== announcementRef.current ? announcement : ''

  useEffect(() => {
    announcementRef.current = announcement
  }, [announcement])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return

    const measure = () => {
      setMeasuredOverflow(scroller.scrollWidth > scroller.clientWidth + 1)
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(scroller)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [itemIds, children])

  // A focused chip that leaves the tape fires no blur React can see (events are off during commit), so recheck focus.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller || !focusInside.current) return
    focusInside.current = scroller.contains(document.activeElement)
    setHeld(pointerInside.current || focusInside.current)
  }, [itemIds, children])

  useEffect(() => {
    if (!eligible || paused || held) return
    const scroller = scrollerRef.current
    if (!scroller) return

    let frame = 0
    let last = performance.now()
    let direction = 1
    let dwellUntil = 0
    const step = (now: number) => {
      const max = Math.max(0, scroller.scrollWidth - scroller.clientWidth)
      if (max > 0 && now >= dwellUntil) {
        const next = scroller.scrollLeft + direction * ((now - last) * 0.04)
        if (next >= max) {
          scroller.scrollLeft = max
          direction = -1
          dwellUntil = now + 550
        } else if (next <= 0) {
          scroller.scrollLeft = 0
          direction = 1
          dwellUntil = now + 550
        } else {
          scroller.scrollLeft = next
        }
      }
      last = now
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [eligible, paused, held, itemIds])

  const items = Children.toArray(children)
  return (
    <div className="session-signal-ticker" data-held={held ? '' : undefined}>
      <div
        ref={scrollerRef}
        className="session-signal-scroller"
        data-testid="ticker-scroller"
        // A Tab stop only when there is something to scroll to; four chips that fit are reached through their own stops
        tabIndex={isOverflowing ? 0 : undefined}
        onPointerEnter={() => { pointerInside.current = true; syncHeld() }}
        onPointerLeave={() => { pointerInside.current = false; syncHeld() }}
        onFocus={() => { focusInside.current = true; syncHeld() }}
        onBlur={(event) => {
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
          focusInside.current = false
          syncHeld()
        }}
        onKeyDown={(event) => {
          if (event.currentTarget !== event.target) return
          if (event.key === 'Home') {
            event.preventDefault()
            event.currentTarget.scrollLeft = 0
          } else if (event.key === 'End') {
            event.preventDefault()
            event.currentTarget.scrollLeft = event.currentTarget.scrollWidth
          } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.currentTarget.scrollBy({ left: event.key === 'ArrowLeft' ? -120 : 120 })
          }
        }}
      >
        <div className="session-signal-track" data-testid="ticker-track">
          {items.map((child, index) => (
            isValidElement(child)
              ? cloneElement(child as ReactElement<{ 'data-tape-id'?: string }>, {
                  'data-tape-id': itemIds[index],
                })
              : <span data-tape-id={itemIds[index]} key={itemIds[index]}>{child}</span>
          ))}
        </div>
      </div>
      {eligible ? (
        <button
          type="button"
          className="session-signal-pause"
          aria-pressed={paused}
          aria-label={paused ? 'Resume ticker' : 'Pause ticker'}
          onClick={() => setPaused(value => !value)}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{liveAnnouncement}</span>
    </div>
  )
}

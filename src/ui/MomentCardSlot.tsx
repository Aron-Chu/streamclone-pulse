import { useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react'
import { keepInPlaceAnchor } from './keepPressedInPlace.ts'
import { EASE_OUT, easeOut, tween } from './motion/curves.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'

/** Space kept between the card and the panel's edges when it is scrolled into view. */
const REVEAL_PAD = 8
/** `--pulse-motion-lock`: the card grows and the panel scrolls on this one curve (`--pulse-ease-out`). */
const LOCK_MS = 280
const SCROLL_STOP = ['wheel', 'touchmove', 'pointerdown'] as const
/** Each opening slot's growth, so closing early can hand over to the shrink. */
const growing = new WeakMap<Element, Animation>()

/**
 * L1 + L2 minute lock, when the card opens: the slot grows from nothing to
 * the card's full height (its grid row, 0fr to 1fr) while the panel
 * scrolls, both on one 280 ms curve, so the card's bottom edge lands once and
 * nothing moves after. It runs before the first paint, with the card at its
 * full height, its picture's space already held.
 *
 * The panel scrolls only after the viewer's own press (a chart minute, a row),
 * the keep-in-place session it started (`data-keep-in-place`): just far enough
 * that the card shows down to its bottom edge, never so far that its top leaves
 * the panel. A card a poll opens, with no press, leaves the panel where it is.
 * A press below the card is held still by that session, which follows the
 * growing card frame by frame, and an arrival chip's reveal (revealCardBelow)
 * follows its card the same way, so neither gets a scroll of its own here.
 * Any scroll of the viewer's ends it. Reduced motion: the card is just there.
 */
function openSlot(slot: HTMLElement): () => void {
  const scroller = slot.closest<HTMLElement>('.pulse-panel-body')
  let by = 0
  if (scroller?.hasAttribute('data-keep-in-place') && !scroller.hasAttribute('data-card-reveal')) {
    const anchor = keepInPlaceAnchor(scroller)
    if (!anchor || !(slot.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      const view = scroller.getBoundingClientRect()
      const box = slot.getBoundingClientRect()
      by = Math.min(box.bottom + REVEAL_PAD - Math.min(view.bottom, innerHeight), box.top - view.top - REVEAL_PAD)
    }
  }
  if (prefersReducedMotion()) {
    if (scroller && by >= 1) scroller.scrollTop += by
    return () => undefined
  }
  slot.setAttribute('data-moving', '')
  // An animation, not a transition: the card's own effects run first and may
  // already have laid the slot out at full height, leaving no shut style to
  // transition from.
  const grow = typeof slot.animate === 'function'
    ? slot.animate([{ gridTemplateRows: '0fr' }, { gridTemplateRows: '1fr' }], { duration: LOCK_MS, easing: EASE_OUT })
    : undefined
  if (grow) growing.set(slot, grow)
  let done = 0
  const cancel = scroller && by >= 1
    ? tween(LOCK_MS, easeOut, k => {
      // By what the curve adds each frame, so a keep-in-place correction in the same frame still counts.
      scroller.scrollTop += by * k - done
      done = by * k
    })
    : () => undefined
  const timer = window.setTimeout(() => slot.removeAttribute('data-moving'), LOCK_MS)
  for (const type of SCROLL_STOP) scroller?.addEventListener(type, cancel, { capture: true, passive: true })
  return () => {
    cancel()
    grow?.cancel()
    window.clearTimeout(timer)
    slot.removeAttribute('data-moving')
    for (const type of SCROLL_STOP) scroller?.removeEventListener(type, cancel, true)
  }
}

/**
 * The place a selected-moment card occupies.
 *
 * Opening, it grows to the card's height while the panel scrolls just enough
 * to show it, on one curve (openSlot), and the card fades in; `exiting` (from
 * usePinnedCardHold) shrinks it back to nothing, quicker, before it goes.
 * While open it holds the tallest height it has shown, so clicking from one
 * moment to the next never moves the content below it. Two things start the hold over from the card's
 * own height, since a height held past them left an empty band below the card:
 * a new width (the card lays out again, its 16:9 picture with it), and the same
 * moment's card getting shorter (its picture gone, say Moment pictures turned
 * off), which is no click. `momentKey` names the moment the card shows.
 *
 * It clips only while it grows or shrinks: the card's emote previews may
 * extend past it. Put any spacing the card needs inside `children` so it
 * comes and goes with the card, and keep the slot out of gapped grids.
 */
export function MomentCardSlot({ exiting, momentKey, children, ...rest }: HTMLAttributes<HTMLDivElement> & { exiting: boolean; momentKey: string | number }) {
  const slotRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [heldHeight, setHeldHeight] = useState(0)
  // The moment the hold counts as shown, and the card it last took in.
  const shownKey = useRef(momentKey)
  const seen = useRef<{ key?: string | number; width?: number; height: number }>({ height: 0 })

  // Once, when the card opens: a click from one moment to the next keeps the slot.
  useLayoutEffect(() => (slotRef.current ? openSlot(slotRef.current) : undefined), [])
  // Closing before it has finished opening: the shrink takes over from where the growth is.
  useLayoutEffect(() => {
    if (exiting && slotRef.current) growing.get(slotRef.current)?.cancel()
  }, [exiting])

  const take = useCallback(() => {
    const card = cardRef.current
    if (!card) return
    const box = card.getBoundingClientRect()
    const key = shownKey.current
    const width = Math.round(box.width)
    const height = Math.ceil(box.height)
    const last = seen.current
    seen.current = { key, width, height }
    if (width !== last.width || (key === last.key && height < last.height)) setHeldHeight(height)
    else setHeldHeight(previous => Math.max(previous, height))
  }, [])

  useEffect(() => {
    const card = cardRef.current
    if (!card || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(take)
    observer.observe(card)
    return () => observer.disconnect()
  }, [take])

  // A new moment counts once the card's own effects (its picture) have run,
  // so the picture it swaps out is never taken for this moment getting shorter.
  useEffect(() => {
    shownKey.current = momentKey
    take()
  }, [momentKey, take])

  return (
    <div {...rest} ref={slotRef} className={`pulse-moment-slot${exiting ? ' pulse-moment-slot-exit' : ''}`}>
      <div className="pulse-moment-slot-inner">
        <div style={heldHeight ? { minHeight: heldHeight } : undefined}>
          {/* flow-root keeps the card's own bottom margin inside the box the hold
              measures, so the space under the card never depends on whether the
              hold is taller than the card. */}
          <div ref={cardRef} style={{ display: 'flow-root' }}>{children}</div>
        </div>
      </div>
    </div>
  )
}

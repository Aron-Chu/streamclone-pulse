import { useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react'
import { BAR_ROOM, keepInPlaceAnchor, settlePressedRow } from './keepPressedInPlace.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'

/** Final geometry before paint. The contents fade, the hit boxes do
 * not travel through the moment list. The viewer's own scroll always wins. */
function openSlot(slot: HTMLElement) {
  const scroller = slot.closest<HTMLElement>('.pulse-panel-body')
  if (!scroller?.hasAttribute('data-keep-in-place') || scroller.hasAttribute('data-card-reveal')) return
  const anchor = keepInPlaceAnchor(scroller)
  if (anchor && (slot.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)) {
    settlePressedRow(scroller)
    return
  }
  const view = scroller.getBoundingClientRect()
  const box = slot.getBoundingClientRect()
  const by = Math.min(box.bottom + 8 - Math.min(view.bottom, innerHeight) + BAR_ROOM, box.top - view.top - 8)
  if (by >= 1) scroller.scrollTop += by
}

/** A pick far down the list has its card above the screen: glide up to it. A card in view moves nothing. */
function showSlot(slot: HTMLElement) {
  const scroller = slot.closest<HTMLElement>('.pulse-panel-body')
  if (!scroller || scroller.hasAttribute('data-card-reveal') || !keepInPlaceAnchor(scroller)) return
  const top = slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8
  if (top < -8) scroller.scrollBy({ top, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
}

/**
 * The place a selected-moment card occupies.
 *
 * Opening, it reserves the full card height immediately. Only the contents fade.
 * The exit class lets the card leave after a deselection.
 * While open it holds the tallest height it has shown, so clicking from one
 * moment to the next never moves the content below it. Two things start the hold over from the card's
 * own height, since a height held past them left an empty band below the card:
 * a new width (the card lays out again, its 16:9 picture with it), and the same
 * moment's card getting shorter (its picture gone, say Moment pictures turned
 * off), which is no click. `momentKey` names the moment the card shows.
 *
 * It clips only when it shrinks: the card's emote previews may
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
  useLayoutEffect(() => (slotRef.current ? showSlot(slotRef.current) : undefined), [momentKey])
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

import { useCallback, useRef } from 'react'

/** A card a press inside anchors past, holding the content below it still. */
const SLOT = '.pulse-moment-slot'
/**
 * What may move the pressed element: the moment-card slots, the live
 * readout (locking a minute drops its trend row), and the 7TV
 * plot panel, which folds shut when a moment is selected. Nothing else is
 * corrected, so list expanders and other disclosures still grow downward.
 */
const TRACKED = '.pulse-moment-slot,.pulse-seven-tv-panel,.pulse-now-island'
const PRESSABLE = 'button,a[href],[role="button"]'
/** How long a press keeps its target still while a card opens or closes. */
const SESSION_MS = 600
const QUIET_MS = 120
/** Never push the opening card above the panel's top edge, less this margin. */
const CARD_TOP_PAD = 8

/** Each panel's pressed element while its session runs. */
const anchors = new WeakMap<Element, Element>()
const corrections = new WeakMap<Element, () => void>()

/** Apply the same anchor correction before a newly mounted card can receive a click. */
export function settlePressedRow(scroller: Element): void {
  corrections.get(scroller)?.()
}

/** What the panel's keep-in-place session holds still, while one runs (MomentCardSlot leaves a press below its card to it). */
export function keepInPlaceAnchor(scroller: Element): Element | undefined {
  return anchors.get(scroller)
}

function elementAfter(slot: Element, scroller: Element): Element | null {
  for (let node: Element | null = slot; node && node !== scroller; node = node.parentElement) {
    if (node.nextElementSibling) return node.nextElementSibling
  }
  return null
}

/** The live panel's islands, which the viewer can put in another order (W1, usePanelArrange.tsx). */
const ISLAND = '.pulse-now-island,.pulse-chart-island,.pulse-moments-island,.pulse-clips-section,.pulse-past-island,.pulse-x-island'

/**
 * Whether `element` is laid out above `anchor`. The islands' order is CSS
 * `order`, so between two islands their places on screen decide; anywhere
 * else, document order does.
 */
function precedes(element: Element, anchor: Element): boolean {
  const from = element.closest(ISLAND)
  const to = anchor.closest(ISLAND)
  if (from && to && from !== to) return from.getBoundingClientRect().top < to.getBoundingClientRect().top
  return Boolean(element.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)
}

/** Total height of the tracked elements laid out before the anchor. */
function trackedHeightBefore(scroller: Element, anchor: Element): number {
  let height = 0
  for (const element of scroller.querySelectorAll(TRACKED)) {
    if (element.contains(anchor) || !precedes(element, anchor)) continue
    height += element.getBoundingClientRect().height
  }
  return height
}

/**
 * Keep whatever the user pressed under the pointer while a moment card opens
 * or closes above it, by scrolling the panel instead of moving the content.
 *
 * The chart's card and the Top Moments card both sit above the Top Moments
 * list, so opening or closing either moves the rows below (a row pick opens
 * the one and closes the other; picking the row again or Escape closes it).
 * Each press records the pressed element's position; every frame until the
 * layout settles, any drift is taken back out of `scrollTop`. Content above
 * the card therefore moves up ("the card expands up"), but the card itself is
 * never scrolled out of view: with too little above it to scroll away, the
 * card stays in view and the pressed element moves only as far as that takes.
 * A press inside a card (its close button, or Escape there) holds the content
 * below the card still instead. Any scroll the user makes ends the correction.
 */
export function bindKeepPressedInPlace(scroller: HTMLElement): () => void {
  let anchor: Element | null = null
  let top = 0
  let trackedBase = 0
  let expected = 0
  let until = 0
  /** No session outlives this, whatever keeps moving underneath it. */
  let deadline = 0
  let frame = 0

  const stop = (): void => {
    if (!anchor) return
    cancelAnimationFrame(frame)
    scroller.removeAttribute('data-keep-in-place')
    anchors.delete(scroller)
    corrections.delete(scroller)
    anchor = null
  }
  const tick = (now: number): void => {
    if (!anchor) return
    if (!anchor.isConnected) return stop()
    if (Math.abs(scroller.scrollTop - expected) > 1) {
      // Content shrinking under the panel's bottom clamps scrollTop: that is the layout, not the viewer scrolling.
      const max = scroller.scrollHeight - scroller.clientHeight
      if (scroller.scrollTop < expected && scroller.scrollTop >= max - 1) {
        // At the bottom Chrome may have already absorbed the shrinking trend row.
        trackedBase += scroller.scrollTop - expected
        expected = scroller.scrollTop
      } else return stop()
    }
    let drift = anchor.getBoundingClientRect().top - top
    // Only movement the tracked elements caused is taken back.
    const tracked = trackedHeightBefore(scroller, anchor) - trackedBase
    drift = drift > 0 ? Math.min(drift, Math.max(0, tracked)) : Math.max(drift, Math.min(0, tracked))
    if (drift > 0) {
      let slot: Element | null = null
      for (const candidate of scroller.querySelectorAll(SLOT)) {
        if (precedes(candidate, anchor)) slot = candidate
      }
      if (slot) {
        const room = slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top - CARD_TOP_PAD
        drift = Math.min(drift, Math.max(0, room))
      }
    }
    if (Math.abs(drift) >= 0.5) {
      const before = scroller.scrollTop
      scroller.scrollTop = before + drift
      expected = scroller.scrollTop
      const applied = expected - before
      // The panel clamps at its top and bottom. Whatever it could not absorb is
      // the anchor's new resting place, not something to retry every frame.
      // Rounding scrollTop to device pixels is not a clamp: that remainder stays
      // in the drift for the next frame, or it adds up over the animation.
      if (Math.abs(drift - applied) >= 1) top += drift - applied
      trackedBase += applied
      if (Math.abs(applied) >= 0.5) until = Math.min(deadline, Math.max(until, now + QUIET_MS))
    }
    if (now > until) return stop()
    frame = requestAnimationFrame(tick)
  }
  const start = (target: EventTarget | null): void => {
    stop()
    if (!(target instanceof Element) || target === scroller) return
    const slot = target.closest(SLOT)
    anchor = slot ? elementAfter(slot, scroller) : (target.closest(PRESSABLE) ?? target)
    if (!anchor) return
    // Measured at pointerdown, before any handler can change the layout.
    top = anchor.getBoundingClientRect().top
    trackedBase = trackedHeightBefore(scroller, anchor)
    expected = scroller.scrollTop
    until = performance.now() + SESSION_MS
    deadline = until + SESSION_MS
    scroller.setAttribute('data-keep-in-place', '')
    anchors.set(scroller, anchor)
    corrections.set(scroller, () => {
      cancelAnimationFrame(frame)
      tick(performance.now())
    })
    frame = requestAnimationFrame(tick)
  }
  const down = (event: PointerEvent): void => {
    if (event.button === 0 && event.isPrimary) start(event.target)
  }
  // A long press can outlast the session before the click changes anything.
  const click = (event: MouseEvent): void => {
    if (anchor) {
      until = Math.max(until, performance.now() + SESSION_MS)
      deadline = Math.max(deadline, until + SESSION_MS)
    } else start(event.target)
  }
  const key = (event: KeyboardEvent): void => {
    // Escape closes a card wherever focus is; Enter and Space press a control.
    if (event.key === 'Escape' || ((event.key === 'Enter' || event.key === ' ') && (event.target as Element | null)?.closest?.(PRESSABLE))) start(event.target)
  }

  // Capture listeners inside the shadow tree see the real target even when
  // the root is closed, and run before the chart's outside-press handling.
  scroller.addEventListener('pointerdown', down, true)
  scroller.addEventListener('click', click, true)
  scroller.addEventListener('keydown', key, true)
  scroller.addEventListener('wheel', stop, { capture: true, passive: true })
  scroller.addEventListener('touchmove', stop, { capture: true, passive: true })
  return () => {
    stop()
    scroller.removeEventListener('pointerdown', down, true)
    scroller.removeEventListener('click', click, true)
    scroller.removeEventListener('keydown', key, true)
    scroller.removeEventListener('wheel', stop, true)
    scroller.removeEventListener('touchmove', stop, true)
  }
}

/**
 * Follow a reveal through a late picture. A capture can make the open card
 * taller many seconds after the initial layout.
 */
const REVEAL_MS = 60_000
/** Frame by frame while the card opens; after that, whenever the layout resizes. */
const REVEAL_OPEN_MS = 600
const REVEAL_STOP = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const

/** How much of the panel's end the floating bottom bar covers, with the gap over it (theme.ts .pulse-action-bar). */
export const BAR_ROOM = 74

/**
 * Scroll the panel once so the card opening right after `chip` (an
 * arrival's chip) comes into view down to its actions: only as far as the
 * card's bottom needs, so the chip stays when both fit and scrolls off when
 * they don't. The visible part of the panel ends at the window's bottom edge.
 * It follows the card while it grows, for up to a minute; nothing in the panel
 * moves, and any input of the viewer's, or any scroll it did not make (the
 * scrollbar), ends it.
 * A scroll that leaves the chip where it was on screen, or that comes with the
 * content growing or shrinking, is the panel's own scroll anchoring, as when
 * the summary above loads taller or shorter than its placeholder: the reveal
 * goes on from there. The viewer's own scroll changes no height.
 * A getter follows the chip when it moves to the card that opens (a recap
 * opens a ranked moment in Top moments, anything else under the chart).
 */
export function revealCardBelow(chip: HTMLElement | (() => HTMLElement | null)): () => void {
  const chipNow = typeof chip === 'function' ? chip : () => chip
  const scroller = chipNow()?.closest<HTMLElement>('.pulse-panel-body')
  if (!scroller) return () => undefined
  const opened = performance.now()
  let frame = 0
  let expected = scroller.scrollTop
  let height = scroller.scrollHeight
  // Where the chip was on screen after the last look.
  let last: { chip: HTMLElement; top: number } | null = null
  let observer: ResizeObserver | null = null
  const stop = (): void => {
    cancelAnimationFrame(frame)
    observer?.disconnect()
    scroller.removeAttribute('data-card-reveal')
    scroller.removeEventListener('scroll', look)
    for (const type of REVEAL_STOP) scroller.removeEventListener(type, stop, true)
  }
  const follow = (now: number): boolean => {
    const anchor = chipNow()
    if (!anchor?.isConnected || !scroller.contains(anchor) || now - opened > REVEAL_MS) {
      stop()
      return false
    }
    if (Math.abs(scroller.scrollTop - expected) > 1) {
      if (scroller.scrollHeight === height && last?.chip === anchor && Math.abs(anchor.getBoundingClientRect().top - last.top) > 1) {
        stop()
        return false
      }
      expected = scroller.scrollTop
    }
    // The card's slot follows the chip, or is the first child of what does.
    const next = anchor.nextElementSibling
    const card = (next?.matches(SLOT) ? next : next?.querySelector(`:scope > ${SLOT}`)) ?? anchor
    const need = card.getBoundingClientRect().bottom + CARD_TOP_PAD - Math.min(scroller.getBoundingClientRect().bottom, innerHeight) + BAR_ROOM
    if (need >= 1) {
      scroller.scrollTop += need
      // Read back: the panel clamps at its end.
      expected = scroller.scrollTop
    }
    last = { chip: anchor, top: anchor.getBoundingClientRect().top }
    height = scroller.scrollHeight
    return true
  }
  const look = (): void => { follow(performance.now()) }
  const tick = (now: number): void => {
    if (follow(now) && now - opened <= REVEAL_OPEN_MS) frame = requestAnimationFrame(tick)
  }
  for (const type of REVEAL_STOP) scroller.addEventListener(type, stop, { capture: true, passive: true })
  // Each scroll is judged as it happens, before a later resize can hide whose it was.
  scroller.addEventListener('scroll', look, { passive: true })
  // MomentCardSlot leaves the scrolling to this reveal while it runs.
  scroller.setAttribute('data-card-reveal', '')
  frame = requestAnimationFrame(tick)
  if (typeof ResizeObserver !== 'undefined') {
    // The card's picture, anything above it, or the window resizing.
    observer = new ResizeObserver(look)
    observer.observe(scroller)
    if (scroller.firstElementChild) observer.observe(scroller.firstElementChild)
  }
  return stop
}

/** Callback ref for the panel's scroll container. */
export function useKeepPressedInPlace(): (node: HTMLElement | null) => void {
  const unbind = useRef<(() => void) | null>(null)
  return useCallback((node: HTMLElement | null) => {
    unbind.current?.()
    unbind.current = node ? bindKeepPressedInPlace(node) : null
  }, [])
}

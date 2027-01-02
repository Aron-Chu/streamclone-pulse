import { useLayoutEffect, useRef, type RefObject } from 'react'

/** Farther than this the fill starts part way, so a jump down a long list never streaks across it. */
const MAX_TRAVEL_PX = 180

/**
 * The filled shape behind the chosen item of a switch or a list slides from the item chosen before it to the one
 * chosen now. The fill is the item's own `::before`, so nothing extra is in the page, the items and their hit areas
 * never move, and without script, motion or the Web Animations API the fill is simply in its place.
 *
 * It measures only when the chosen element changes.
 */
export function useGlideFill<T extends HTMLElement>(container: RefObject<T | null>, chosen: string, motionEnabled: boolean): void {
  const last = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const now = container.current?.querySelector<HTMLElement>(chosen) ?? null
    const from = last.current
    if (now === from) return
    last.current = now
    if (!now || !from?.isConnected || !motionEnabled || typeof now.animate !== 'function') return
    const a = from.getBoundingClientRect()
    const b = now.getBoundingClientRect()
    if (!a.width || !b.width || !b.height) return
    const travel = (d: number) => Math.max(-MAX_TRAVEL_PX, Math.min(MAX_TRAVEL_PX, d))
    now.animate(
      [
        { transformOrigin: '0 0', transform: `translate(${travel(a.left - b.left)}px, ${travel(a.top - b.top)}px) scale(${a.width / b.width}, ${a.height / b.height})` },
        { transformOrigin: '0 0', transform: 'none' },
      ],
      { duration: 240, easing: 'cubic-bezier(.16, 1, .3, 1)', pseudoElement: '::before' },
    )
  })
}

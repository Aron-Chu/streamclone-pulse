import { alignTop } from '../../motion/keepInPlace'

/** How long the page follows an opening slot: its 280 ms, and the 600 ms a swapped row is held. */
const FOLLOW_MS = 650
/** The site's bar, and a little air under it. */
const TOP = 56 + 16
/** How much of the detail comes with its first line, when it would otherwise open below the screen. */
const PEEK = 160
const STOP_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const

/**
 * A row pressed near the bottom of the screen opens its detail below it, where nothing
 * seems to happen. Bring the detail's first lines on screen, and never the pressed row's
 * name under the site's bar. A detail that opens in view leaves the page alone.
 *
 * The slot grows as it opens, so at the end of a page the room to scroll comes with it:
 * the row is set to the same place each frame until then, or until the reader scrolls.
 */
export function revealOpenedDetail(row: HTMLElement | null, slot: HTMLElement | null): void {
  const head = slot?.querySelector<HTMLElement>('.moments-detail-head')
  const name = row?.querySelector<HTMLElement>('.moments-card-primary')
  if (!row || !head || !name) return
  const bottom = head.getBoundingClientRect().bottom
  if (bottom <= window.innerHeight) return
  const room = name.getBoundingClientRect().top - TOP
  const move = Math.min(room, bottom + PEEK - window.innerHeight)
  if (move <= 0) return
  const top = row.getBoundingClientRect().top - move
  const until = performance.now() + FOLLOW_MS
  let frame = 0
  const stop = () => {
    cancelAnimationFrame(frame)
    for (const type of STOP_EVENTS) window.removeEventListener(type, stop)
  }
  const step = () => {
    if (!row.isConnected || !slot!.isConnected) return stop()
    alignTop(row, top)
    if (performance.now() < until) frame = requestAnimationFrame(step)
    else stop()
  }
  for (const type of STOP_EVENTS) window.addEventListener(type, stop, { passive: true })
  step()
}

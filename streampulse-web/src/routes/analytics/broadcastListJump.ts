/**
 * "All <login> broadcasts" on a session page opened without a return path (a shared link) jumps to the page's own
 * broadcast list and rings this stream's row (14 Dec, call 5A): /analytics/<login> only opened the latest stream again.
 * The console's list is the column `#analytics-console-streams`. Hide streams takes it away and chart focus folds it,
 * so the jump shows it again first, since the link asks for it.
 */
export const STREAM_COLUMN_ID = 'analytics-console-streams'
/** How long the landed row keeps its ring. */
export const RING_MS = 2400
/** Frames to wait for a shown list's rows before landing on the list itself. */
const WAIT_FRAMES = 30

const column = (root: ParentNode) => root.querySelector<HTMLElement>(`#${STREAM_COLUMN_ID}`)

/** Shows the list when Hide streams or a closed Streams fold hid it; false when the page has no list to show. */
export function revealStreamList(root: ParentNode): boolean {
  const col = column(root)
  if (col instanceof HTMLDetailsElement) {
    if (!col.open) col.open = true
    return true
  }
  if (col) return true
  const show = root.querySelector<HTMLButtonElement>(`button[aria-controls="${STREAM_COLUMN_ID}"][aria-expanded="false"]`)
  if (!show) return false
  show.click()
  return true
}

/** A stream row in either list layout (today's rows and the compact ones). */
const ROW = '.sc-stream-row, [data-stream-row-id]'
/** On screen: a phone folds rows past the first few away (where the browser can say). */
const shown = (el: HTMLElement) => typeof el.checkVisibility !== 'function' || el.checkVisibility()

/** This stream's row in the list, else its first row on screen; null while the list has none. */
export function streamListRow(root: ParentNode): HTMLElement | null {
  const rows = [...(column(root)?.querySelectorAll<HTMLElement>(ROW) ?? [])]
  return rows.find((row) => row.getAttribute('aria-current') === 'page' && shown(row)) ?? rows.find(shown) ?? null
}

/** Scrolls only as far as needed when the row is on screen (desktop), else centres it; moves focus there and rings it. */
export function ringStreamRow(row: HTMLElement, smooth: boolean): void {
  const r = row.getBoundingClientRect()
  const onScreen = r.top >= 0 && r.bottom <= window.innerHeight
  row.scrollIntoView({ block: onScreen ? 'nearest' : 'center', behavior: smooth ? 'smooth' : 'auto' })
  if (!row.matches('a[href], button, [tabindex]')) row.setAttribute('tabindex', '-1')
  row.focus({ preventScroll: true })
  row.setAttribute('data-return-ring', '')
  window.setTimeout(() => row.removeAttribute('data-return-ring'), RING_MS)
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Lands on this stream's row, showing the list first when it was hidden. False when the page has no list to show,
 * so the link's own address opens; `onMiss` opens it when a shown list never appeared.
 */
export function jumpToStreamList(root: ParentNode, { motion, onMiss }: { motion: boolean; onMiss: () => void }): boolean {
  const smooth = motion && !reducedMotion()
  // shown first: a closed Streams fold still holds its rows
  if (!revealStreamList(root)) return false
  const now = streamListRow(root)
  if (now) {
    ringStreamRow(now, smooth)
    return true
  }
  let frames = 0
  const look = () => {
    const row = streamListRow(root)
    if (row) return ringStreamRow(row, smooth)
    if (++frames < WAIT_FRAMES) return void requestAnimationFrame(look)
    // the list is there with no rows yet (still loading): land on the list itself
    const col = column(root)
    if (col) ringStreamRow(col, smooth)
    else onMiss()
  }
  requestAnimationFrame(look)
  return true
}

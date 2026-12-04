/**
 * Light dismiss, the way a popover="auto" closes: a press and its release both off the thing let it go.
 * A touch that turns into a scroll ends in pointercancel, so scrolling the page never lets go; nor does a right
 * click, a press on the page's own scrollbar, or a press inside an open dialog.
 * Returns the cleanup.
 */
export function listenClickOff(isInside: (target: Element) => boolean, onOff: () => void): () => void {
  let pressedOff = false
  const off = (event: PointerEvent) => {
    if (event.button !== 0) return false
    const target = event.target as Element | null
    if (!target?.isConnected || target === document.documentElement) return false
    return !isInside(target) && !target.closest('[role="dialog"]')
  }
  const onDown = (event: PointerEvent) => {
    pressedOff = off(event)
  }
  const onUp = (event: PointerEvent) => {
    const go = pressedOff && off(event)
    pressedOff = false
    if (go) onOff()
  }
  const onCancel = () => {
    pressedOff = false
  }
  document.addEventListener('pointerdown', onDown)
  document.addEventListener('pointerup', onUp)
  document.addEventListener('pointercancel', onCancel)
  return () => {
    document.removeEventListener('pointerdown', onDown)
    document.removeEventListener('pointerup', onUp)
    document.removeEventListener('pointercancel', onCancel)
  }
}

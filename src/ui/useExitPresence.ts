import { useEffect, useState } from 'react'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'

/** How long a piece takes to leave: --pulse-motion-exit in theme.ts. */
export const EXIT_MS = 140

/**
 * Keeps a leaving piece on screen for its exit (fade and a 2px drop), then lets
 * React remove it. Returns [shown, closing]: render while `shown`, and while
 * `closing` add the `pulse-exit` class and spread EXITING. Opening again during
 * the exit cancels it on the same element; under reduced motion it leaves at once.
 */
export function useExitPresence(open: boolean): [shown: boolean, closing: boolean] {
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const closing = !open && shown && !prefersReducedMotion()
  useEffect(() => {
    if (open || !shown) return
    const timer = setTimeout(() => setShown(false), closing ? EXIT_MS : 0)
    return () => clearTimeout(timer)
  }, [open, shown, closing])
  return [open || closing, closing]
}

/** A leaving piece is out of the accessibility tree, the tab order and the pointer's way. */
export const EXITING: object = { 'aria-hidden': true, inert: '' }

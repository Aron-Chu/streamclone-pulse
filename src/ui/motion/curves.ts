import { prefersReducedMotion } from './useReducedMotion.ts'

/**
 * The glass islands curves in JS, for what CSS can't move: a scroll that
 * follows a CSS height change, and the chart's eased top. The CSS twins are
 * theme.ts's `--pulse-ease-out` and `--pulse-ease-expo`.
 */

/** A cubic-bezier as a function of time, so a scroll follows the same curve as a CSS transition. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (s: number, a: number, b: number) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s
  return t => {
    if (t <= 0) return 0
    if (t >= 1) return 1
    let lo = 0
    let hi = 1
    let s = t
    for (let i = 0; i < 20; i++) {
      s = (lo + hi) / 2
      if (at(s, x1, x2) < t) lo = s
      else hi = s
    }
    return at(s, y1, y2)
  }
}

/** The CSS curves as strings, for element.animate() and inline styles: theme.ts's tokens of the same names. */
/** `--pulse-ease-out`. */
export const EASE_OUT = 'cubic-bezier(0.2, 0, 0, 1)'
/** `--pulse-ease-expo`. */
export const EASE_EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)'
/** `--pulse-ease-land`: a small overshoot, then rest. */
export const EASE_LAND = 'cubic-bezier(0.34, 1.32, 0.64, 1)'

/** The id of the panel's glide between spots, so the Settings window can travel with it. */
export const GLIDE_ID = 'pulse-glide'

/** `--pulse-ease-out`: starts quickly, settles. */
export const easeOut = bezier(0.2, 0, 0, 1)
/** The board's expo-out, for the chart's top. */
export const easeExpo = (t: number): number => (t >= 1 ? 1 : 1 - 2 ** (-10 * t))

/**
 * Runs `step` with the eased progress every frame for `ms`, and returns a
 * cancel. Reduced motion jumps straight to the end.
 */
export function tween(ms: number, ease: (t: number) => number, step: (k: number) => void, done?: () => void): () => void {
  if (ms <= 0 || prefersReducedMotion()) {
    step(1)
    done?.()
    return () => undefined
  }
  const start = performance.now()
  let frame = requestAnimationFrame(function tick(now) {
    const t = Math.min(1, (now - start) / ms)
    step(ease(t))
    if (t < 1) frame = requestAnimationFrame(tick)
    else done?.()
  })
  return () => cancelAnimationFrame(frame)
}

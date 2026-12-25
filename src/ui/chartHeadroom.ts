import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { EASE_EXPO, easeExpo, tween } from './motion/curves.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'

/**
 * N1 Headroom, eased: the live chart's top. Live, the top used to be the
 * biggest value, so a new high (or an old high leaving a sliding window)
 * rescaled every line and bar in one frame. Now it rounds up with about 10%
 * headroom, changes only when a value reaches 98% of it or everything drops
 * under half of it, and eases to the new top over 240 ms (the motion rule).
 * A new minute slides in from the right (240 ms).
 */
const HEADROOM_MS = 240
const SLIDE_MS = 240
/** What moves with the data when a minute lands: the lines, their live ends and the bars. */
const SLIDE = '[data-chart-live-end],[data-chart-viewer-line],[data-chart-signal-group],path[data-chart-path-state]'

/** `max` with about 10% headroom, rounded up to a step that suits its size. */
export function headroomTop(max: number): number {
  const value = Math.max(1, max * 1.1)
  const step = value <= 10 ? 2 : value <= 25 ? 5 : value <= 60 ? 10 : value <= 150 ? 25 : 50
  return Math.ceil(value / step) * step
}

/** The top after `max` comes in: the same `previous` top unless a value nears it or everything falls under half of it. */
export function nextHeadroomTop(previous: number | null, max: number): number {
  return previous == null || max > previous * 0.98 || max < previous * 0.5 ? headroomTop(max) : previous
}

/**
 * Counts the times the viewer moves the view (zoom, pan, back to Full). A view
 * that only follows the live edge, a window sliding or Full growing, keeps
 * its count, so the chart eases there and jumps when the viewer moves it.
 */
export function useViewEpoch(start: number, end: number, liveEdge: boolean): number {
  const seen = useRef({ start, end, liveEdge, epoch: 0 })
  const last = seen.current
  if (last.start !== start || last.end !== end || last.liveEdge !== liveEdge) {
    const follows = last.liveEdge && liveEdge && (Math.abs(start - last.start) < 1 || Math.abs(end - start - (last.end - last.start)) < 1)
    seen.current = { start, end, liveEdge, epoch: follows ? last.epoch : last.epoch + 1 }
  }
  return seen.current.epoch
}

/**
 * Each of `maxes` as its live top: `target` is where each settles (for the
 * legend), `shown` what the chart draws now. Off (`on` false), both are
 * `maxes` as they are; a new view jumps straight to its tops.
 */
export function useEasedHeadroom(maxes: readonly number[], on: boolean, epoch: number): { shown: readonly number[]; target: readonly number[] } {
  const committed = useRef<{ target: readonly number[]; epoch: number } | null>(null)
  const drawn = useRef<readonly number[] | null>(null)
  const [eased, setEased] = useState<readonly number[] | null>(null)
  const snap = !on || committed.current?.epoch !== epoch
  const target = on ? maxes.map((max, index) => nextHeadroomTop(snap ? null : committed.current!.target[index] ?? null, max)) : maxes
  const key = target.join(' ')
  useLayoutEffect(() => {
    committed.current = on ? { target, epoch } : null
    const from = drawn.current
    if (!on || snap || !from || from.length !== target.length) {
      drawn.current = on ? target : null
      setEased(on ? target : null)
      return
    }
    if (from.every((value, index) => value === target[index])) return
    return tween(HEADROOM_MS, easeExpo, progress => {
      const next = target.map((to, index) => from[index]! + (to - from[index]!) * progress)
      drawn.current = next
      setEased(next)
    })
    // `target` is read through `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on, epoch])
  return { shown: on && !snap && eased && eased.length === target.length ? eased : target, target }
}

/** Slides the lines and bars in from the right by one point when a live minute adds a point to the same view. */
export function useNewMinuteSlide(
  svg: RefObject<SVGSVGElement | null>,
  on: boolean,
  epoch: number,
  points: { n: number; first?: number; last?: number },
  plotWidth: number,
): void {
  const seen = useRef({ epoch, ...points })
  useLayoutEffect(() => {
    const last = seen.current
    seen.current = { epoch, ...points }
    const root = svg.current
    if (!on || !root || prefersReducedMotion() || last.epoch !== epoch || last.last == null || points.last == null) return
    // A minute only grows the last of Full's merged points: nothing to slide.
    if (points.last <= last.last || (points.n === last.n && points.first === last.first)) return
    const step = plotWidth / Math.max(1, points.n - 1)
    const moves = [...root.querySelectorAll<SVGGraphicsElement>(SLIDE)].flatMap(node => typeof node.animate === 'function'
      ? [node.animate([{ transform: `translateX(${step.toFixed(1)}px)` }, { transform: 'none' }], { duration: SLIDE_MS, easing: EASE_EXPO })]
      : [])
    return () => { for (const move of moves) move.cancel() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, epoch, points.n, points.first, points.last, plotWidth])
}

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { areaPath } from './chartLook.ts'
import { easeOut, tween } from './motion/curves.ts'

/**
 * E1 (Aron, 6 Dec): a lane's resting line and its minute-by-minute line
 * reshape into each other instead of swapping. Hover, a Top Moments preview
 * or a lock brings the minute line in over 200 ms; leaving puts the resting
 * line back over 160 ms. Reduced motion keeps the instant swap.
 */
export const LINE_RESHAPE_IN_MS = 200
export const LINE_RESHAPE_OUT_MS = 160

const NUMBER = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi

/**
 * Tweens one path into another of the same shape: the same commands and the
 * same count of numbers, as both lines of a lane are when their gaps match.
 * Null when the shapes differ, so the caller swaps instead.
 */
export function pathMorph(from: string, to: string): ((k: number) => string) | null {
  if (!from || !to) return null
  const a = from.match(NUMBER)
  const b = to.match(NUMBER)
  if (!a || !b || a.length !== b.length) return null
  const text = from.split(NUMBER)
  if (text.join('|') !== to.split(NUMBER).join('|')) return null
  const fromNumbers = a.map(Number)
  const toNumbers = b.map(Number)
  return k => {
    if (k <= 0) return from
    if (k >= 1) return to
    let d = text[0] ?? ''
    for (let i = 0; i < fromNumbers.length; i += 1) {
      d += (fromNumbers[i]! + (toNumbers[i]! - fromNumbers[i]!) * k).toFixed(1) + (text[i + 1] ?? '')
    }
    return d
  }
}

export type ReshapeLane = {
  /** The resting line, shown when nothing is previewed or locked. */
  rest: RefObject<SVGPathElement | null>
  /** The minute-by-minute line, shown on hover, preview and lock. */
  detail: RefObject<SVGPathElement | null>
  /** The 'areas' look's fills under each line. */
  restArea?: RefObject<SVGPathElement | null>
  detailArea?: RefObject<SVGPathElement | null>
  /** The lane's floor, where an area closes. */
  bottom: number
}

type Look = { d: string | null; opacity: string | null }
type Track = {
  node: SVGPathElement
  /** React's committed values, put back when the run ends or stops. */
  committed: Look
  /** What the run wrote last, to tell its frames from a React rewrite. */
  last: Look
}
type Run = { stop: () => void; tracks: Track[] }

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

function lookOf(node: SVGPathElement): Look {
  return { d: node.getAttribute('d'), opacity: node.getAttribute('opacity') }
}

function write(track: Track, d: string, opacity: number): void {
  const value = opacity.toFixed(3)
  track.node.setAttribute('d', d)
  track.node.setAttribute('opacity', value)
  track.last = { d, opacity: value }
}

/** React rewrote an attribute the run was moving. */
function rewritten(track: Track): boolean {
  return track.node.getAttribute('d') !== track.last.d || track.node.getAttribute('opacity') !== track.last.opacity
}

/** Hands a node back to React: attributes the run still owns get React's values; one React rewrote keeps it. */
function release(track: Track): void {
  const { node, committed, last } = track
  if (committed.d != null && node.getAttribute('d') === last.d) node.setAttribute('d', committed.d)
  if (committed.opacity != null && node.getAttribute('opacity') === last.opacity) node.setAttribute('opacity', committed.opacity)
}

function opacityOf(look: Look | undefined): number {
  const value = Number(look?.opacity ?? 0)
  return Number.isFinite(value) ? value : 0
}

/**
 * Reshapes each lane's visible line when `detailActive` flips. The swap still
 * happens in React (one line at a time, as the motion tests pin); this only
 * moves the newly shown line from where the old one was, then leaves it on
 * React's values. A commit that rewrites a moving line, or a shape change,
 * ends the move on React's values.
 */
export function useLineReshape(detailActive: boolean, motionEnabled: boolean, lanes: ReadonlyArray<ReshapeLane>): void {
  const memory = useRef<{ active: boolean; looks: Map<SVGPathElement, Look>; runs: Run[] }>({
    active: detailActive,
    looks: new Map(),
    runs: [],
  })

  useIsomorphicLayoutEffect(() => {
    const m = memory.current
    const flipped = m.active !== detailActive
    m.active = detailActive

    // Where each moving line is on screen right now, so a reshape that turns
    // back half-way starts from there.
    const onScreen = new Map<SVGPathElement, Look>()
    m.runs = m.runs.filter(run => {
      if (!flipped && motionEnabled && !run.tracks.some(rewritten)) return true
      run.stop()
      for (const track of run.tracks) {
        onScreen.set(track.node, track.last)
        release(track)
      }
      return false
    })

    // The committed look of every line and area, read before any new run
    // writes its first frame (a still-moving node reports its target).
    const moving = new Map<SVGPathElement, Look>()
    for (const run of m.runs) for (const track of run.tracks) moving.set(track.node, track.committed)
    const previous = m.looks
    const looks = new Map<SVGPathElement, Look>()
    for (const lane of lanes) {
      for (const ref of [lane.rest, lane.detail, lane.restArea, lane.detailArea]) {
        const node = ref?.current
        if (node) looks.set(node, moving.get(node) ?? lookOf(node))
      }
    }
    m.looks = looks

    if (!flipped || !motionEnabled) return
    const steps: Array<(k: number) => void> = []
    const tracks: Track[] = []
    for (const lane of lanes) {
      const shown = (detailActive ? lane.detail : lane.rest).current
      const hidden = (detailActive ? lane.rest : lane.detail).current
      if (!shown || !hidden) continue
      const from = onScreen.get(hidden) ?? previous.get(hidden)
      const to = looks.get(shown)
      const morph = from?.d && to?.d ? pathMorph(from.d, to.d) : null
      if (!morph || !to) continue
      const line: Track = { node: shown, committed: to, last: to }
      const lineFrom = opacityOf(from)
      const lineTo = opacityOf(to)
      tracks.push(line)

      const shownArea = (detailActive ? lane.detailArea : lane.restArea)?.current ?? null
      const hiddenArea = (detailActive ? lane.restArea : lane.detailArea)?.current ?? null
      const areaTo = shownArea ? looks.get(shownArea) : undefined
      const area: Track | null = shownArea && areaTo ? { node: shownArea, committed: areaTo, last: areaTo } : null
      const areaFrom = hiddenArea ? opacityOf(onScreen.get(hiddenArea) ?? previous.get(hiddenArea)) : 0
      const areaEnd = opacityOf(areaTo)
      if (area) tracks.push(area)

      steps.push(k => {
        const d = morph(k)
        write(line, d, lineFrom + (lineTo - lineFrom) * k)
        if (area) write(area, areaPath(d, lane.bottom), areaFrom + (areaEnd - areaFrom) * k)
      })
    }
    if (steps.length === 0) return

    const frame = (k: number) => { for (const step of steps) step(k) }
    // The first frame lands before paint, so the new line never flashes in at
    // its final shape.
    frame(0)
    const run: Run = { tracks, stop: () => undefined }
    m.runs.push(run)
    run.stop = tween(detailActive ? LINE_RESHAPE_IN_MS : LINE_RESHAPE_OUT_MS, easeOut, frame, () => {
      for (const track of tracks) release(track)
      memory.current.runs = memory.current.runs.filter(item => item !== run)
    })
  })

  useEffect(() => () => {
    for (const run of memory.current.runs) {
      run.stop()
      for (const track of run.tracks) release(track)
    }
    memory.current.runs = []
  }, [])
}

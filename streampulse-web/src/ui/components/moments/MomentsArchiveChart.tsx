import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  ACTIVITY_HEIGHT,
  ACTIVITY_MINUTES_AFTER,
  ACTIVITY_MINUTES_BEFORE,
  ACTIVITY_WIDTH,
  monotonePath,
  type ActivityFrame,
  type ActivityGeometry,
} from '../../../lib/momentActivityLine'
import type { MomentMinuteSlot } from '../../../lib/momentMinuteWindow'
import { EmoteImg } from '../analytics/EmoteImg'

/** While chat replays, the chart sinks to a strip along the bottom (board round 2). */
export const ARCHIVE_FRAME_ECHO: ActivityFrame = { top: 130, bottom: 174, side: 0, barMax: 20 }

const SPAN = ACTIVITY_MINUTES_BEFORE + ACTIVITY_MINUTES_AFTER + 1
const BAR_WIDTH = 6
/** Critically damped spring (board: K 320, C 2√K): settles in about half a second with no overshoot. */
const K = 320
const C = 2 * Math.sqrt(K)
const EPSILON = 0.05

type Values = { line: (number | null)[]; bars: number[]; usual: number | null; surgeFrom: number; surgeTo: number; surge: number; top: number; floor: number }

const xAt = (relative: number) => (relative + ACTIVITY_MINUTES_BEFORE) * ACTIVITY_WIDTH / (ACTIVITY_MINUTES_BEFORE + ACTIVITY_MINUTES_AFTER)

function targetValues(geometry: ActivityGeometry): Values {
  const line: (number | null)[] = Array.from({ length: SPAN }, () => null)
  for (const run of geometry.runs) for (const point of run) line[point.relative + ACTIVITY_MINUTES_BEFORE] = point.y
  const bars = Array.from({ length: SPAN }, () => 0)
  for (const bar of geometry.bars) bars[bar.relative + ACTIVITY_MINUTES_BEFORE] = bar.height
  return { line, bars, usual: geometry.baselineY, top: geometry.top, floor: geometry.floor,
    surgeFrom: geometry.surge?.fromX ?? xAt(0), surgeTo: geometry.surge?.toX ?? xAt(0), surge: geometry.surge ? 1 : 0 }
}

/** The line's path from the current values, broken where the target has no measured minute. */
function linePaths(values: Values, target: Values): { line: string; area: string } {
  const runs: { x: number; y: number }[][] = []
  let run: { x: number; y: number }[] = []
  target.line.forEach((y, index) => {
    const now = values.line[index]
    if (y != null && now != null) run.push({ x: Number(xAt(index - ACTIVITY_MINUTES_BEFORE).toFixed(1)), y: Number(now.toFixed(1)) })
    else if (run.length) { runs.push(run); run = [] }
  })
  if (run.length) runs.push(run)
  return {
    line: runs.map(monotonePath).join(''),
    area: runs.map(points => `${monotonePath(points)}L${points.at(-1)!.x},${values.floor.toFixed(1)}L${points[0]!.x},${values.floor.toFixed(1)}Z`).join(''),
  }
}

export interface ArchiveChartTip { relative: number; chat: number | null; emotes: number | null }

/**
 * The card's picture: today's Mixed chart (MomentStreamCard's geometry, 10 minutes
 * either side of the peak), drawn in once and then morphed between moments on a
 * spring, as on the round 4 board. Reduced motion jumps straight to each moment.
 */
export function MomentsArchiveChart({ geometry, slots, motion, momentKey, emote }: {
  geometry: ActivityGeometry
  slots: readonly MomentMinuteSlot[]
  motion: boolean
  /** Changes when another moment shows: the line morphs instead of drawing in again. */
  momentKey: string
  emote: { name: string; src: string } | null
}) {
  const svg = useRef<SVGSVGElement>(null)
  const target = useRef<Values>(targetValues(geometry))
  const current = useRef<Values | null>(null)
  const velocity = useRef<Values | null>(null)
  const frame = useRef(0)
  const [drawn, setDrawn] = useState(false)
  const [tip, setTip] = useState<ArchiveChartTip | null>(null)
  const markRef = useRef<{ x: number; y: number } | null>(null)
  markRef.current = geometry.moment ? { x: geometry.moment.x, y: geometry.moment.y } : null

  const paint = (values: Values) => {
    const root = svg.current
    if (!root) return
    const { line, area } = linePaths(values, target.current)
    root.querySelector('.mac-line')?.setAttribute('d', line)
    root.querySelector('.mac-area')?.setAttribute('d', area)
    root.querySelectorAll<SVGRectElement>('.mac-bars rect').forEach((rect, index) => {
      const height = Math.max(0, values.bars[index]!)
      rect.setAttribute('height', height.toFixed(1))
      rect.setAttribute('y', (values.floor - height).toFixed(1))
    })
    const usual = root.querySelector<SVGLineElement>('.mac-usual')
    if (usual) {
      usual.style.opacity = target.current.usual == null ? '0' : '1'
      if (values.usual != null) { usual.setAttribute('y1', values.usual.toFixed(1)); usual.setAttribute('y2', values.usual.toFixed(1)) }
    }
    const surge = root.querySelector<SVGRectElement>('.mac-surge')
    if (surge) {
      surge.setAttribute('x', values.surgeFrom.toFixed(1))
      surge.setAttribute('width', Math.max(0, values.surgeTo - values.surgeFrom).toFixed(1))
      surge.setAttribute('y', (values.top - 6).toFixed(1))
      surge.setAttribute('height', Math.max(0, values.floor - values.top + 6).toFixed(1))
      surge.style.opacity = Math.max(0, Math.min(1, values.surge)).toFixed(3)
    }
    const peak = values.line[ACTIVITY_MINUTES_BEFORE]
    const dot = root.querySelectorAll<SVGCircleElement>('.mac-dot, .mac-ping')
    const mark = root.querySelector<SVGLineElement>('.mac-mark')
    if (peak != null && target.current.line[ACTIVITY_MINUTES_BEFORE] != null) {
      dot.forEach(circle => { circle.setAttribute('cy', peak.toFixed(1)); circle.style.display = '' })
      if (mark) { mark.setAttribute('y1', (values.top - 10).toFixed(1)); mark.setAttribute('y2', values.floor.toFixed(1)); mark.style.display = '' }
      const face = root.parentElement?.querySelector<HTMLElement>('.mac-emote')
      if (face) face.style.top = `${peak / ACTIVITY_HEIGHT * 100}%`
    } else {
      dot.forEach(circle => { circle.style.display = 'none' })
      if (mark) mark.style.display = 'none'
    }
  }

  const step = (last: number) => (now: number) => {
    const dt = Math.min(1 / 30, (now - last) / 1000)
    const c = current.current!, v = velocity.current!, t = target.current
    let moving = false
    const spring = (value: number, speed: number, goal: number): [number, number] => {
      const next = speed + (K * (goal - value) - C * speed) * dt
      const out = value + next * dt
      if (Math.abs(goal - out) > EPSILON || Math.abs(next) > EPSILON) moving = true
      return [out, next]
    }
    for (let index = 0; index < SPAN; index += 1) {
      const goal = t.line[index]
      if (goal == null) { c.line[index] = null; v.line[index] = 0; continue }
      const from = c.line[index] ?? t.floor
      ;[c.line[index], v.line[index]] = spring(from, c.line[index] == null ? 0 : v.line[index] ?? 0, goal)
      ;[c.bars[index], v.bars[index]] = spring(c.bars[index]!, v.bars[index]!, t.bars[index]!)
    }
    for (let index = 0; index < SPAN; index += 1) if (t.line[index] == null) [c.bars[index], v.bars[index]] = spring(c.bars[index]!, v.bars[index]!, t.bars[index]!)
    if (t.usual != null) [c.usual, v.usual] = c.usual == null ? [t.usual, 0] : spring(c.usual, v.usual ?? 0, t.usual)
    for (const key of ['surgeFrom', 'surgeTo', 'surge', 'top', 'floor'] as const) [c[key], v[key]] = spring(c[key], v[key], t[key])
    paint(c)
    frame.current = moving ? requestAnimationFrame(step(now)) : 0
    if (!moving) { current.current = structuredClone(t); paint(t) }
  }

  // A new moment (or frame): spring toward it, or jump there with motion off or before the first draw.
  useLayoutEffect(() => {
    target.current = targetValues(geometry)
    cancelAnimationFrame(frame.current)
    if (!motion || !current.current) {
      current.current = structuredClone(target.current)
      velocity.current = { line: Array.from({ length: SPAN }, () => 0), bars: Array.from({ length: SPAN }, () => 0), usual: 0, surgeFrom: 0, surgeTo: 0, surge: 0, top: 0, floor: 0 }
      paint(target.current)
      return
    }
    frame.current = requestAnimationFrame(now => step(now - 16)(now))
    return () => cancelAnimationFrame(frame.current)
  // The geometry is the whole input; step and paint read refs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometry, motion])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  // The first moment draws in (CSS); later ones morph from it.
  useEffect(() => { const timer = setTimeout(() => setDrawn(true), motion ? 1400 : 0); return () => clearTimeout(timer) }, [motion])
  useEffect(() => { setTip(null) }, [momentKey])

  const inRange = slots.filter(slot => slot.relative >= -ACTIVITY_MINUTES_BEFORE && slot.relative <= ACTIVITY_MINUTES_AFTER)
  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'touch') return
    const box = event.currentTarget.getBoundingClientRect()
    const relative = Math.round((event.clientX - box.left) / box.width * (SPAN - 1)) - ACTIVITY_MINUTES_BEFORE
    const slot = inRange.find(item => item.relative === relative)
    setTip(slot && slot.state === 'measured' ? { relative, chat: slot.chatPerMin ?? null, emotes: slot.emotesPerMin ?? null } : null)
  }
  const at = geometry.moment ? Math.round(geometry.momentAt * 900 * 0.8) : 0
  const tipX = tip ? xAt(tip.relative) : 0
  const tipY = tip ? target.current.line[tip.relative + ACTIVITY_MINUTES_BEFORE] : null
  return <div className="mac" data-drawn={drawn ? '' : undefined} data-animate={motion ? '' : undefined} style={{ '--mac-at': `${at}ms` } as CSSProperties}>
    <svg ref={svg} viewBox={`0 0 ${ACTIVITY_WIDTH} ${ACTIVITY_HEIGHT}`} aria-hidden="true" focusable="false" onPointerMove={onMove} onPointerLeave={() => setTip(null)}>
      <rect className="mac-surge" />
      <g className="mac-bars">
        {Array.from({ length: SPAN }, (_, index) => <rect key={index} x={(xAt(index - ACTIVITY_MINUTES_BEFORE) - BAR_WIDTH / 2).toFixed(1)} width={BAR_WIDTH} rx="1.5"
          style={{ '--mac-delay': `${Math.min(400, Math.abs(index - ACTIVITY_MINUTES_BEFORE) * 36)}ms` } as CSSProperties} />)}
      </g>
      <line className="mac-usual" x1="0" x2={ACTIVITY_WIDTH} />
      <g className="mac-draw">
        <path className="mac-area" />
        <path className="mac-line" />
      </g>
      <line className="mac-mark" x1={xAt(0)} x2={xAt(0)} />
      <circle className="mac-ping" cx={xAt(0)} r="4" />
      <circle className="mac-dot" cx={xAt(0)} r="4" />
      {tip && tipY != null ? <g className="mac-guide"><line x1={tipX} x2={tipX} y1={target.current.top - 10} y2={target.current.floor} /><circle cx={tipX} cy={tipY} r="3.5" /></g> : null}
    </svg>
    {geometry.moment && emote ? <span className="mac-emote" style={{ left: `${xAt(0) / ACTIVITY_WIDTH * 100}%`, top: `${geometry.moment.y / ACTIVITY_HEIGHT * 100}%` }}>
      <EmoteImg name={emote.name} src={emote.src} width={28} height={28} hideFallbackText />
    </span> : null}
    {tip ? <span className="mac-tip" role="presentation" style={{ left: `${Math.min(78, Math.max(4, tipX / ACTIVITY_WIDTH * 100))}%` }}>
      <b>{tip.relative === 0 ? 'Peak minute' : tip.relative < 0 ? `${-tip.relative} min before` : `${tip.relative} min after`}</b>
      {tip.chat != null ? <span>{tip.chat.toLocaleString()} chat a minute</span> : null}
      {tip.emotes != null ? <span>{tip.emotes.toLocaleString()} emotes</span> : null}
    </span> : null}
  </div>
}

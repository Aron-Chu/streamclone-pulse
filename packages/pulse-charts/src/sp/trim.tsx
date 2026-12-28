/**
 * Trimmer: the selection as a frame with two grips, the way a phone trims a video.
 * TrimShade darkens the plot outside the selection (in the scaled group). TrimFrame draws the frame, the grips and
 * the cursor in screen px and follows the view by direct writes, as the live dot does. navOverview is the day drawn
 * small for the strip under the graph, and spanBar a range's averages for the readout.
 */
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useSmoothedScalar } from '../useSmoothedScalar.ts'
import { CHART_MOTION } from '../chartTheme.ts'
import { lineSegs, lineYAt } from './lineAt.ts'
import type { SpBar, SpChartData, SpHoverStore } from './types.ts'

export type Span = readonly [number, number]
interface FrameView { offset: number; scale: number; moving: boolean; subscribe(cb: () => void): () => void }

const useSlide = (sel: Span, sx: number, still: boolean, settleMs?: number): Span => {
  const o = { settleMs: settleMs ?? CHART_MOTION.selectionSettleMs, snapEpsilon: 0.25 / Math.max(1e-6, sx) }
  return [useSmoothedScalar(sel[0], !still, o), useSmoothedScalar(sel[1], !still, o)]
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4

/** The plot outside the selection, darker, and the selection's own box (unpainted: the moment card measures it). Data units. */
export function TrimShade({ sel, n, y0, y1, sx, settleMs, still }: { sel: Span; n: number; y0: number; y1: number; sx: number; settleMs?: number; still: boolean }) {
  const [a, b] = useSlide(sel, sx, still, settleMs), inset = 0.5 / sx
  return (
    <>
      <path className="spc-shade" d={`M${-n} ${y0}H${r4(a)}V${y1}H${-n}ZM${r4(b)} ${y0}H${2 * n}V${y1}H${r4(b)}Z`} />
      <rect
        className="spc-selband"
        data-chart-selband=""
        data-sliding={a !== sel[0] || b !== sel[1] ? '' : undefined}
        x={r4(a + inset)}
        y={y0 + 0.5}
        width={r4(Math.max(1 / sx, b - a - 2 * inset))}
        height={Math.max(1, y1 - y0 - 1)}
      />
    </>
  )
}

/** "45m", "1h 30m", "2d 4h" */
export const spanText = (ms: number): string => {
  const m = Math.round(ms / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24)
  return d ? `${d}d${h % 24 ? ` ${h % 24}h` : ''}` : h ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`
}

/** True when a span needs its dates: it holds more than one local day (one that ends at midnight does not), or a whole one. */
export const crossesDay = (startMs: number, endMs: number): boolean =>
  new Date(startMs).toDateString() !== new Date(endMs - 1).toDateString() || endMs - startMs >= 23 * 3_600_000

export interface TrimFrameProps {
  sel: Span
  /** Samples per bar: one arrow press. */
  step: number
  n: number
  PW: number
  y0: number
  y1: number
  /** Plot height: the time labels sit under it, on the axis. */
  H: number
  sx: number
  settleMs?: number
  still: boolean
  frame: FrameView
  msOf(u: number): number
  label(ms: number): string
  /** The whole bar edge nearest a clientX, in samples. */
  edgeAt(clientX: number): number
  onRange(a: number, b: number): void
  /** The keyboard moved a grip to this sample edge. */
  onReveal(u: number): void
  onEscape(): void
  /** A grip pressed without moving it: the click belongs to the bar under it. */
  onTap(clientX: number): void
}

const put = (el: HTMLElement | null, x: number, on = true) => {
  if (!el) return
  el.style.transform = `translateX(${Math.round(x * 10) / 10}px)`
  el.style.visibility = on ? '' : 'hidden'
}

const tickW = new Map<string, number>()

/** Hides an axis time while any of it sits under a picked-time label ([left, right] in plot px), so no half of it shows beside one. */
function clearTicks(chart: Element | null | undefined, labels: readonly (readonly [number, number])[]) {
  chart?.querySelectorAll<SVGGElement>('.spc-axis g').forEach(g => {
    const text = g.lastElementChild as SVGTextElement | null, say = text?.textContent ?? ''
    const x = Number(/\(([-\d.]+)/.exec(g.getAttribute('transform') ?? '')?.[1])
    let w = tickW.get(say)
    if (w == null && text) tickW.set(say, (w = text.getComputedTextLength?.() || say.length * 7))
    const anchor = text?.getAttribute('text-anchor'), left = x - (anchor === 'end' ? w! : anchor === 'middle' ? w! / 2 : 0)
    text?.toggleAttribute('data-under', labels.some(([a, b]) => left < b + 4 && left + w! > a - 4))
  })
}

export function TrimFrame(p: TrimFrameProps) {
  const { sel, PW, H, y0, y1 } = p
  const [drag, setDrag] = useState(false)
  const box = useRef<HTMLDivElement>(null), g0 = useRef<HTMLButtonElement>(null), g1 = useRef<HTMLButtonElement>(null)
  const len = useRef<HTMLSpanElement>(null), l0 = useRef<HTMLSpanElement>(null), l1 = useRef<HTMLSpanElement>(null)
  const held = useRef<{ x: number; moved: boolean } | null>(null)
  const [a, b] = useSlide(sel, p.sx, p.still || drag, p.settleMs)
  const now = useRef({ a, b, PW })
  now.current = { a, b, PW }
  const start = p.label(p.msOf(sel[0])), end = p.label(p.msOf(sel[1])), bars = Math.round((sel[1] - sel[0]) / p.step)
  const span2 = `${start} – ${end}`
  // label widths, read when a label changes and never while the view moves
  const wide = useRef({ a: 0, b: 0, ab: 0 })
  useLayoutEffect(() => {
    const el = l0.current, text = el?.firstElementChild
    if (!el || !text) return
    text.textContent = span2
    wide.current.ab = el.offsetWidth
    text.textContent = start
    wide.current.a = el.offsetWidth
    wide.current.b = l1.current?.offsetWidth ?? 0
  }, [span2, start])
  const draw = () => {
    const { a, b, PW } = now.current, { offset, scale } = p.frame
    const xa = offset + a * scale, xb = offset + b * scale, L = Math.max(0, xa), R = Math.min(PW, xb), w = R - L, on = w > 0.5
    const el = box.current
    if (!el) return
    put(el, L, on)
    el.style.width = `${Math.max(1, w)}px`
    // grips sit outside the frame, and slide inside it at the ends of the plot; one with focus stays, at the edge
    const at = (x: number) => Math.max(0, Math.min(PW - 8, x)), focused = document.activeElement
    put(g0.current, at(xa - 8), (on && xa >= -1 && xa <= PW) || focused === g0.current)
    put(g1.current, at(xb), (on && xb <= PW + 1 && xb >= 0) || focused === g1.current)
    put(len.current, L + w / 2, on && w > 70)
    const text = l0.current?.firstElementChild, W = wide.current
    const both = bars > 1 && w > W.a + W.b + 6, say = both || bars < 2 ? start : span2, half = (say === start ? W.a : W.ab) / 2
    if (text && text.textContent !== say) text.textContent = say
    const mid = Math.min(PW - half, Math.max(half, L + w / 2))
    put(l0.current, both ? L : mid, on)
    put(l1.current, R, on && both)
    l0.current?.toggleAttribute('data-mid', !both)
    clearTicks(el.closest('.spc'), !on ? [] : both ? [[L, L + W.a], [R - W.b, R]] : [[mid - half, mid + half]])
  }
  const drawNow = useRef(draw)
  drawNow.current = draw
  useLayoutEffect(draw)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => p.frame.subscribe(() => drawNow.current()), [p.frame])
  // the pick is gone: every axis time shows again
  useLayoutEffect(() => {
    const chart = box.current?.closest('.spc')
    return () => clearTicks(chart, [])
  }, [])
  const move = (side: 0 | 1, u: number) => {
    const v = side ? Math.min(p.n, Math.max(sel[0] + 1, u)) : Math.max(0, Math.min(sel[1] - 1, u))
    if (v !== sel[side]) p.onRange(side ? sel[0] : v, side ? v : sel[1])
  }
  const drop = () => { held.current = null; setDrag(false) }
  const grip = (side: 0 | 1) => ({
    type: 'button' as const,
    role: 'slider',
    className: `spc-grip spc-grip-${side ? 'b' : 'a'} spc-pe`,
    style: { top: y0, height: y1 - y0 },
    'aria-label': side ? 'Picked time, end' : 'Picked time, start',
    'aria-orientation': 'horizontal' as const,
    'aria-valuemin': side ? sel[0] + 1 : 0,
    'aria-valuemax': side ? p.n : sel[1] - 1,
    'aria-valuenow': sel[side],
    'aria-valuetext': `${side ? end : start}, ${spanText(p.msOf(sel[1]) - p.msOf(sel[0]))} picked`,
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return
      e.stopPropagation()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      held.current = { x: e.clientX, moved: false }
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const h = held.current
      if (!h) return
      e.stopPropagation()
      if (!h.moved && Math.abs(e.clientX - h.x) < 4) return
      if (!h.moved) { h.moved = true; setDrag(true) }
      move(side, p.edgeAt(e.clientX))
    },
    onPointerUp: (e: ReactPointerEvent) => {
      const h = held.current
      held.current = null
      setDrag(false)
      if (h && !h.moved) p.onTap(e.clientX)
    },
    onPointerCancel: drop,
    onLostPointerCapture: drop,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') return p.onEscape()
      const dir = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0
      // Home and End: as far as this end can go, one bar from the other end or the end of the data
      const u = dir ? sel[side] + dir * p.step : e.key === 'Home' ? (side ? sel[0] + p.step : 0) : e.key === 'End' ? (side ? p.n : sel[1] - p.step) : null
      if (u == null) return
      e.preventDefault()
      e.stopPropagation()
      if (side ? u <= sel[0] : u >= sel[1]) return
      move(side, u)
      p.onReveal(Math.max(0, Math.min(p.n, u)))
    },
  })
  return (
    <div className="spc-trim" data-chart-trim="" data-bars={bars} data-drag={drag ? '' : undefined}>
      <div ref={box} className="spc-frame" style={{ top: y0, height: y1 - y0 }} />
      {bars > 1 && <span ref={len} className="spc-len" style={{ top: y0 + 8 }}><b>{spanText(p.msOf(sel[1]) - p.msOf(sel[0]))}</b></span>}
      <button ref={g0} {...grip(0)} />
      <button ref={g1} {...grip(1)} />
      <span ref={l0} className="spc-tl" style={{ top: H }}><b>{start}</b></span>
      <span ref={l1} className="spc-tl spc-tl-b" style={{ top: H }}><b>{end}</b></span>
    </div>
  )
}

/** Says the picked range once it has stood still for a moment, not on every bar it crosses. */
export function TrimStatus({ text }: { text: string }) {
  const [said, setSaid] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setSaid(was => text || (was ? 'Picked time cleared' : '')), 700)
    return () => clearTimeout(t)
  }, [text])
  return <span className="spc-vh" aria-live="polite" data-chart-pick-status="">{said}</span>
}

/* ---- the cursor: a ring on the emote line, a dot on the viewers line, the time on the axis ---- */

export interface TrimCursorHandle { draw(): void }

const segsOf = new WeakMap<SVGPathElement, { d: string; segs: ReturnType<typeof lineSegs> }>()

/** Page y of a line where it crosses a sample, or null over a break in it. */
function lineY(svg: SVGSVGElement, sel: string, u: number, y0: number): number | null {
  for (const path of svg.querySelectorAll<SVGPathElement>(sel)) {
    const d = path.getAttribute('d') ?? ''
    let c = segsOf.get(path)
    if (c?.d !== d) segsOf.set(path, (c = { d, segs: lineSegs(d) }))
    const m = c.segs.length ? path.getScreenCTM?.() : null
    const y = m && lineYAt(c.segs, u, 1.5 / m.a)
    if (m && y != null) return m.d * y + m.f - y0
  }
  return null
}

export const TrimCursor = forwardRef<TrimCursorHandle, {
  svg(): SVGSVGElement | null
  hover: SpHoverStore
  frame: FrameView
  PW: number
  H: number
  msOf(u: number): number
  label(ms: number): string
}>(function TrimCursor(p, ref) {
  const ring = useRef<HTMLElement>(null), dot = useRef<HTMLElement>(null), time = useRef<HTMLSpanElement>(null)
  const live = useRef(p)
  live.current = p
  useImperativeHandle(ref, () => ({
    draw() {
      const { svg, hover, frame, PW, msOf, label } = live.current
      if (frame.moving) return
      const h = hover.get(), el = svg()
      const all = [ring.current, dot.current, time.current]
      if (!h || !el || h.x < 0 || h.x > PW) return all.forEach(x => x && (x.style.visibility = 'hidden'))
      const u = h.fine || !h.bar ? h.index + 0.5 : (h.bar.fromIndex + h.bar.toIndex) / 2, x = frame.offset + u * frame.scale
      const top = el.getBoundingClientRect().top
      const at = (node: HTMLElement | null, sel: string) => {
        if (!node) return
        const y = lineY(el, sel, u, top)
        node.style.visibility = y == null ? 'hidden' : ''
        if (y != null) node.style.transform = `translate(${Math.round(x * 10) / 10}px,${Math.round(y * 10) / 10}px)`
      }
      at(ring.current, '.spc-line-emotes .spc-line:not(.spc-dots):not(.spc-halo), .spc-lane-trend[data-lane=emotes] path')
      at(dot.current, '.spc-line-viewers .spc-line:not(.spc-dots), .spc-lane-area[data-lane=viewers] path[stroke]')
      const t = time.current
      if (t) {
        t.firstChild!.textContent = label(msOf(h.fine || !h.bar ? h.index : h.bar.fromIndex))
        put(t, Math.min(PW - 28, Math.max(28, x)))
      }
    },
  }))
  return (
    <div className="spc-cur" aria-hidden="true">
      <i ref={ring} className="spc-cur-ring" style={{ visibility: 'hidden' }} />
      <i ref={dot} className="spc-cur-dot" style={{ visibility: 'hidden' }} />
      <span ref={time} className="spc-tl spc-tl-cur" data-mid="" style={{ top: p.H, visibility: 'hidden' }}><b /></span>
    </div>
  )
})

/**
 * Averages over [startMs, endMs), as one wide bar. Chat and emotes average only the samples whose chat was read
 * (`observed` of `expected`; a read 0 counts); with none read `chat` is NaN and `emotes` null. Viewers have their own.
 */
export function spanBar(data: SpChartData, startMs: number, endMs: number): SpBar {
  const at = (ms: number) => Math.max(0, Math.min(data.chat.length, Math.round((ms - data.startMs) / data.stepMs)))
  const from = at(startMs), to = at(endMs)
  const read = (i: number) => data.coverage[i] !== 2 && Number.isFinite(data.chat[i]!)
  const mean = (v: ArrayLike<number> | null | undefined, counts: (i: number) => boolean) => {
    let sum = 0, seen = 0
    for (let i = from; v && i < to; i += 1) if (counts(i) && Number.isFinite(v[i]!)) { sum += v[i]!; seen += 1 }
    return seen ? sum / seen : null
  }
  let observed = 0
  for (let i = from; i < to; i += 1) if (read(i)) observed += 1
  const chat = mean(data.chat, read) ?? NaN
  return {
    startMs, endMs, fromIndex: from, toIndex: to, chat, emotes: mean(data.emotes, read), viewers: mean(data.viewers, i => data.coverage[i] !== 2), overlay: null,
    chatPeak: chat, chatPeakIndex: from, emotesPeak: null, emotesPeakIndex: -1, observed, expected: to - from, partial: observed < to - from,
  }
}

/** The whole view as at most `most` thin bars, for the navigator's track. */
export function navOverview(data: SpChartData, most: number): { d: string; width: number; height: number } {
  const n = data.chat.length, k = Math.max(1, Math.ceil(n / most)), out: number[] = []
  for (let i = 0; i < n; i += k) {
    let s = 0, c = 0
    for (let j = i; j < Math.min(n, i + k); j += 1) if (data.coverage[j] !== 2 && Number.isFinite(data.chat[j]!)) { s += data.chat[j]!; c += 1 }
    out.push(c ? s / c : 0)
  }
  const hi = Math.max(1, ...out), w = n / k
  return { width: w, height: 100, d: out.map((v, i) => (v ? `M${i + 0.15} 100V${(100 - (v / hi) * 100).toFixed(1)}H${i + 0.85}V100Z` : '')).join('') }
}

/**
 * The Emotes page's two graphs (mock e-emotes "Busiest this hour" and "Rank through the day"), under "The day in
 * emotes". Busiest this hour: the ten biggest emotes this hour, one bar each to its uses this hour, with a mark at
 * what its own pace predicts; past the mark is warm (rising: the extra uses Trending ranks by), short of it
 * pale cool. A long bar is big, a warm end is rising. Rank through the day: the eight most used in the last
 * hour, ranked hour by hour across the window. Both read the map's aggregates (hubV5EmoteGraphsModel), so a
 * mark says what its tile says.
 *
 * Tied to the map: pointing at or focusing a row or a line rings its tile (onHint), a click or Enter opens
 * it there (onPick), and a mark pointed at elsewhere (a Trending row, hintId) lights here. Keyboard: one tab
 * stop per graph; arrows walk the rows (up and down) and the lines (up and down by rank, left and right
 * through the hours of the focused line).
 *
 * On Rank through the day a line is drawn straight from hour to hour only while it ranks; it enters and
 * leaves the ranks faint and dashed, and never runs along the floor.
 *
 * Motion: on first scroll into view the bars grow from the left once, top to bottom within 300 ms, and the
 * lines draw in (600 ms); new data glides the bars, marks and line ends to their new places (280 ms); a
 * resize lays out still. Nothing loops. Reduced motion: no growth, draw or glide; highlights still change.
 */
import {
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode,
} from 'react'
import { sanitizeEmoteImageUrl } from '../../../../lib/emoteAssetUrl'
import { EMOTE_CHANGE_UNKNOWN, PACE_HEAT_MIN_USES, emoteImageAt, providerName, type HubEmoteMapData } from './hubV5EmoteMapModel'
import {
  bigLayout, bigStep, bumpBinStep, bumpLayout, bumpReadout, bumpStepWords, graphName, graphProvider, nearestBump,
  type BigRow, type BumpLayout,
} from './hubV5EmoteGraphsModel'
import { formatHubInt } from './hubV5Model'
import './hub-v5-emotes-graphs.css'

export interface HubV5EmoteGraphsProps {
  data: HubEmoteMapData | null
  loading?: boolean
  unavailable?: boolean
  /** A pick opens that emote on the map, exactly as a Trending row does. */
  onPick: (e: { name: string; id: string }) => void
  /** Pointing at a mark rings its tile on the map (null when the pointer leaves). */
  onHint: (id: string | null) => void
  /** The tile pointed at elsewhere (a Trending row): its mark lights here too. */
  hintId?: string | null
}

export const GRAPHS_UNAVAILABLE = 'Unavailable right now.'
export const GRAPHS_NO_COUNTS = 'No emote counts in this window yet.'
export const BIG_NONE = `No emote has ${PACE_HEAT_MIN_USES} uses this hour yet.`
export const BIG_NO_PACE = 'The usual hour needs more than an hour of history: the bars show uses only.'
/** P5 (14 Dec): under the rows, once, when a chip reads "—". */
export const BIG_SHORT_NOTE = '—: too little history to compare.'
export const BUMP_SHORT = 'Ranks need more than an hour of history.'
/** With too little history to tell the hour apart, the bars are the whole window's uses, and the title says no hour. */
export const bigTitle = (paceOk: boolean) => (paceOk ? 'Busiest this hour' : 'Busiest emotes')
/** The line under its title; "24 h" never splits across lines. */
export const bigSub = (windowLabel: string | null, paceOk: boolean) => {
  const span = windowLabel?.replace(/ /g, '\u00a0')
  if (!paceOk) return `Uses in the last ${span}`
  return `Uses this hour, next to the usual hour${span ? ` (${span} average)` : ''}`
}
export const BUMP_TITLE = 'Rank through the day'

/** The entrance runs this long in all (the lines' 600 ms draw, then the line ends). */
const ENTER_MS = 900
/** Width laid out before the first measure (and in tests, which have no layout). */
const FALLBACK_W = 480

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']
const REDUCE_QUERY = '(prefers-reduced-motion: reduce)'

function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(REDUCE_QUERY).matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const mq = window.matchMedia(REDUCE_QUERY)
    const on = () => setReduce(mq.matches)
    on()
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return reduce
}

type Enter = 'wait' | 'run' | 'done'

/**
 * The graphs' entrance, once: waiting (marks hidden) until the section, with data in it, first scrolls into
 * view, then running, then done for good. It only watches once there is data, so a view of the loading boxes
 * (or of the page before its styles land) spends nothing. With reduced motion, or no IntersectionObserver, it
 * is done at once.
 */
function useEnterOnce(el: Element | null, ready: boolean, reduce: boolean): Enter {
  const [phase, setPhase] = useState<Enter>(() => (typeof IntersectionObserver === 'undefined' ? 'done' : 'wait'))
  useEffect(() => {
    if (reduce) setPhase('done')
  }, [reduce])
  useEffect(() => {
    if (phase !== 'wait' || !ready || !el) return undefined
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      io.disconnect()
      setPhase('run')
    }, { rootMargin: '0px 0px -10% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [el, phase, ready])
  useEffect(() => {
    if (phase !== 'run') return undefined
    const t = window.setTimeout(() => setPhase('done'), ENTER_MS)
    return () => window.clearTimeout(t)
  }, [phase])
  return reduce ? 'done' : phase
}

/** An element's inner width, kept current; read before paint so the first frame is drawn at its size. */
function useWidth(el: HTMLElement | null): number {
  const [w, setW] = useState(FALLBACK_W)
  useIsoLayoutEffect(() => {
    if (!el) return undefined
    const read = () => {
      const x = Math.round(el.clientWidth)
      if (x > 0) setW(x)
    }
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return w
}

/** New data glides; a new width (a resize, dragged every frame) or the first data lays out still. */
function useMoveKind(data: unknown, width: number): 'still' | 'glide' {
  const [prev, setPrev] = useState({ data, width, move: 'still' as 'still' | 'glide' })
  if (prev.data !== data || prev.width !== width) {
    const move = prev.width !== width || prev.data == null ? 'still' : 'glide'
    setPrev({ data, width, move })
    return move
  }
  return prev.move
}

const pointIn = (e: { clientX: number; clientY: number }, el: Element) => {
  const r = el.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function Pic({ url, size }: { url: string | undefined; size: number }) {
  const src = sanitizeEmoteImageUrl(emoteImageAt(url, size))
  return (
    <span className="hv5-eg-im" style={{ width: size, height: size }} aria-hidden="true">
      {src ? (
        <img
          key={src}
          loading="lazy"
          src={src}
          alt=""
          width={size}
          height={size}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={(event) => { event.currentTarget.style.visibility = 'hidden' }}
        />
      ) : null}
    </span>
  )
}

/**
 * The readout over a plot: what pointing does, or the mark pointed at in its place. Both share one cell, so the
 * readout is as tall as the taller of them (a hint that wraps on a phone) and the plot never moves under the
 * pointer.
 */
function Readout({ hint, children }: { hint: ReactNode; children: ReactNode }) {
  return (
    <div className="hv5-eg-ro" aria-hidden="true" data-on={children ? '' : undefined}>
      <span className="hv5-eg-ro-hint">{hint}</span>
      {children ? <span className="hv5-eg-ro-on">{children}</span> : null}
    </div>
  )
}

interface CardProps {
  data: HubEmoteMapData | null
  loading?: boolean
  unavailable?: boolean
  hintId: string | null
  enter: Enter
  onPick: HubV5EmoteGraphsProps['onPick']
  onHint: HubV5EmoteGraphsProps['onHint']
}

/** No data yet: the plot's own height while it loads, else a line that says why. */
function Waiting({ loading, unavailable }: Pick<CardProps, 'loading' | 'unavailable'>) {
  return loading ? <div className="hv5-eg-skel" aria-hidden="true" /> : <p className="hv5-eg-none">{unavailable ? GRAPHS_UNAVAILABLE : GRAPHS_NO_COUNTS}</p>
}

/* ---------- Busiest this hour ---------- */

/** The key over the bars: what the bar, the mark and the two colours mean. */
function BigKey() {
  return (
    <p className="hv5-eg-key" aria-hidden="true">
      <span><i className="hv5-eg-k-bar" />uses this hour</span>
      <span><i className="hv5-eg-k-mk" />its usual hour</span>
      <span><i className="hv5-eg-k-up" />above it</span>
      <span><i className="hv5-eg-k-dn" />below it</span>
    </p>
  )
}

/**
 * A row's track: the bar to its uses, the stretch past its pace mark warm, a shortfall pale cool, and the mark.
 * Every part is always drawn (at no length when it has none), so new data glides each one to its new length.
 */
function BigTrack({ row }: { row: BigRow }) {
  const { w, u, cut, change } = row
  const m = u ?? 0
  const up = u != null && change.dir === 'up' && w > m ? w - m : 0
  const dn = u != null && change.dir === 'dn' && m > w ? m - w : 0
  const base = up > 0 ? m : w
  const pct = (x: number) => `${(x * 100).toFixed(2)}%`
  return (
    <span className="hv5-eg-track" aria-hidden="true">
      <span className="hv5-eg-fill" style={{ '--d': `${row.delay}ms` } as CSSProperties}>
        <i className="hv5-eg-base" style={{ transform: `scaleX(${base.toFixed(4)})` }} />
        <i className="hv5-eg-up" style={{ transform: `translateX(${pct(m)}) scaleX(${up.toFixed(4)})` }} />
        <i className="hv5-eg-dn" style={{ transform: `translateX(${pct(w)}) scaleX(${dn.toFixed(4)})` }} />
        {u != null ? <i className="hv5-eg-mk" style={{ transform: `translateX(${pct(m)})` }} /> : null}
        {cut ? <i className="hv5-eg-cut" /> : null}
      </span>
    </span>
  )
}

function BigCard({ data, loading, unavailable, hintId, enter, onPick, onHint }: CardProps) {
  const layout = useMemo(() => (data ? bigLayout(data) : null), [data])
  const move = useMoveKind(data, 0)
  const titleId = `hv5eg${useId().replace(/[^a-zA-Z0-9]/g, '')}-h`
  const [hover, setHover] = useState<string | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [stop, setStop] = useState<string | null>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const rows = useMemo(() => layout?.rows ?? [], [layout])
  const byId = useMemo(() => new Map(rows.map((r) => [r.a.id, r])), [rows])
  const known = (id: string | null | undefined) => (id && byId.has(id) ? id : null)
  const lit = known(hover) ?? known(focus) ?? known(hintId)
  const litRow = lit ? byId.get(lit) : undefined
  // the tab stop: the row last focused while it is still drawn, else the first
  const tabStop = known(stop) ?? rows[0]?.a.id ?? null

  const point = (id: string | null) => {
    if (id === hover) return
    setHover(id)
    onHint(id ?? known(focus))
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.target instanceof HTMLElement) || !e.target.classList.contains('hv5-eg-row')) return
    const next = bigStep(rows, focus ?? tabStop, e.key)
    if (next == null) return
    e.preventDefault()
    buttons.current.get(next)?.focus()
  }

  // a usually big emote keeps its row when it cools, so the count says both
  const hint = layout && rows.length ? (
    <>
      {rows.length < layout.eligible ? `The ${rows.length} biggest${layout.paceOk ? ', this hour or usually' : ''}` : `${rows.length} ${rows.length === 1 ? 'emote' : 'emotes'}`}{' · '}
      <span className="hv5-cm-hint-p">point at one to find it on the map</span><span className="hv5-cm-hint-t">tap one to find it on the map</span>
    </>
  ) : null

  return (
    <div className="hv5-eg-card" data-graph="big">
      <h2 id={titleId}>{bigTitle(data?.paceOk ?? true)}</h2>
      <p className="hv5-eg-sub">{bigSub(data?.windowLabel ?? null, data?.paceOk ?? true)}</p>
      <div className="hv5-eg-body">
        <Readout hint={hint}>
          {litRow ? (
            <>
              <Pic url={litRow.a.e.imageUrl} size={20} />
              <span className="hv5-eg-ro-n">{litRow.a.e.name}<small>{providerName(litRow.a.prov)}</small></span>
              <span className="hv5-eg-ro-v">
                {litRow.pace == null
                  ? `${litRow.usesText} uses`
                  : litRow.a.isNew
                    ? `${litRow.usesText} uses this hour · none before it`
                    : `${litRow.usesText} uses this hour · usually ${formatHubInt(Math.round(litRow.pace))}`}
              </span>
              {layout?.paceOk ? <span className="hv5-eg-pc" data-dir={litRow.change.dir}>{litRow.change.text}</span> : null}
            </>
          ) : null}
        </Readout>
        {!data ? <Waiting loading={loading} unavailable={unavailable} /> : !layout || !rows.length ? <p className="hv5-eg-none">{BIG_NONE}</p> : (
          <div
            className="hv5-eg-bars"
            role="group"
            aria-labelledby={titleId}
            aria-describedby={`${titleId}-k`}
            data-enter={enter}
            data-move={move}
            data-lit={lit ? '' : undefined}
            data-pace={layout.paceOk || undefined}
            onKeyDown={onKey}
          >
            <span id={`${titleId}-k`} className="hv5-vh">Up and down arrow keys move between emotes.</span>
            {layout.paceOk ? <BigKey /> : <p className="hv5-eg-key">{BIG_NO_PACE}</p>}
            <ol>
              {rows.map((r) => {
                const id = r.a.id
                return (
                  <li key={id}>
                    <button
                      ref={(el) => { if (el) buttons.current.set(id, el); else buttons.current.delete(id) }}
                      type="button"
                      className="hv5-eg-row"
                      data-prov={graphProvider(r.a.prov)}
                      data-lit={lit === id || undefined}
                      data-cut={r.cut || undefined}
                      tabIndex={tabStop === id ? 0 : -1}
                      aria-label={r.name}
                      onPointerEnter={(e) => { if (e.pointerType !== 'touch') point(id) }}
                      onPointerLeave={() => point(null)}
                      onFocus={() => {
                        setFocus(id)
                        setStop(id)
                        onHint(id)
                      }}
                      onBlur={() => {
                        setFocus(null)
                        onHint(null)
                      }}
                      onClick={() => onPick({ name: r.a.e.name, id })}
                    >
                      <Pic url={r.a.e.imageUrl} size={20} />
                      <span className="hv5-eg-rn" aria-hidden="true">{r.a.e.name}</span>
                      <BigTrack row={r} />
                      <span className="hv5-eg-rv" aria-hidden="true">{r.usesText}</span>
                      {layout.paceOk ? <span className="hv5-eg-pc" data-dir={r.change.dir} aria-hidden="true">{r.change.text}</span> : null}
                    </button>
                  </li>
                )
              })}
            </ol>
            {layout.paceOk && rows.some((r) => r.change.text === EMOTE_CHANGE_UNKNOWN) ? <p className="hv5-eg-fn">{BIG_SHORT_NOTE}</p> : null}
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------- Rank through the day ---------- */

function BumpSvg({ layout, lit, litBin }: { layout: BumpLayout; lit: string | null; litBin: number | null }) {
  const { W, H, plot } = layout
  const litLine = lit ? layout.lines.find((l) => l.a.id === lit) : undefined
  const litPoint = litLine && litBin != null ? litLine.points[litBin] : null
  const last = layout.bins.length - 1
  return (
    <svg className="hv5-eg-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      {layout.yTicks.map((t) => (
        <g key={`y${t.label}`}>
          <line className="hv5-eg-grid" x1={plot.l} x2={plot.r} y1={t.at} y2={t.at} />
          <text className="hv5-eg-tx" x={plot.l - 10} y={t.at + 4} textAnchor="end">{t.label}</text>
        </g>
      ))}
      {layout.xTicks.map((t) => <text key={`x${t.at}`} className="hv5-eg-tx" x={t.at} y={H - 8} textAnchor="middle">{t.label}</text>)}
      {litPoint && litBin != null ? <line className="hv5-eg-cross" x1={layout.bins[litBin]!.x} x2={layout.bins[litBin]!.x} y1={plot.t} y2={plot.b} /> : null}
      {/* entering and leaving the ranks: faint and dashed, under the lines */}
      {layout.lines.map((l) => (l.edge ? <path key={`e${l.a.id}`} className="hv5-eg-edge" d={l.edge} /> : null))}
      {layout.lines.map((l) => (l.d ? (
        <path
          key={l.a.id}
          className="hv5-eg-line"
          data-prov={graphProvider(l.a.prov)}
          data-lit={l.a.id === lit || undefined}
          d={l.d}
          pathLength={1}
        />
      ) : null))}
      {/* the lit line again on top, so a crossing line never covers it */}
      {litLine?.edge ? <path className="hv5-eg-edge hv5-eg-line-top" data-prov={graphProvider(litLine.a.prov)} d={litLine.edge} /> : null}
      {litLine?.d ? <path className="hv5-eg-line hv5-eg-line-top" data-prov={graphProvider(litLine.a.prov)} data-lit="" d={litLine.d} pathLength={1} /> : null}
      {layout.lines.map((l) => {
        const p = l.points[last]
        return p ? (
          // a rect, so its corners can take the map's provider marks (hub-v5-emotes-graphs.css)
          <rect
            key={l.a.id}
            className="hv5-eg-end"
            data-prov={graphProvider(l.a.prov)}
            data-lit={l.a.id === lit || undefined}
            x={-4}
            y={-4}
            width={8}
            height={8}
            style={{ transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)` }}
          />
        ) : null
      })}
      {litPoint && litLine ? <circle className="hv5-eg-at" data-prov={graphProvider(litLine.a.prov)} r={5} cx={litPoint.x} cy={litPoint.y} /> : null}
    </svg>
  )
}

type LineAt = { id: string; bin: number }

function BumpCard({ data, loading, unavailable, hintId, enter, onPick, onHint }: CardProps) {
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const W = useWidth(body)
  const layout = useMemo(() => (data ? bumpLayout(data, W) : null), [data, W])
  const move = useMoveKind(data, W)
  const titleId = `hv5eg${useId().replace(/[^a-zA-Z0-9]/g, '')}-h`
  const [hover, setHover] = useState<LineAt | null>(null)
  const [focus, setFocus] = useState<LineAt | null>(null)
  const [stop, setStop] = useState<string | null>(null)
  const [say, setSay] = useState('')
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const lines = useMemo(() => layout?.lines ?? [], [layout])
  const byId = useMemo(() => new Map(lines.map((l) => [l.a.id, l])), [lines])
  const last = layout ? layout.bins.length - 1 : 0
  const valid = (x: LineAt | null) => (x && layout && byId.has(x.id) && x.bin >= 0 && x.bin <= last ? x : null)
  const here = valid(hover) ?? valid(focus)
  const lit = here?.id ?? (hintId && byId.has(hintId) ? hintId : null)
  const litBin = here ? here.bin : null
  const litLine = lit ? byId.get(lit) : undefined
  const tabStop = stop && byId.has(stop) ? stop : lines[0]?.a.id ?? null
  const count = lines.length
  const steps = layout && layout.binMinutes > 60 ? bumpStepWords(layout.binMinutes) : null
  const sub = `The ${count > 0 && count < 8 ? COUNT_WORDS[count] : 'eight'} most used emotes ${steps ? `lately, ${steps} at a time` : 'right now, hour by hour'}`

  const point = (next: LineAt | null) => {
    if (next?.id === hover?.id && next?.bin === hover?.bin) return
    if ((next?.id ?? null) !== (hover?.id ?? null)) onHint(next?.id ?? null)
    setHover(next)
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!layout || e.pointerType === 'touch') return
    if (e.target instanceof Element && e.target.closest('.hv5-eg-bl')) return
    const p = pointIn(e, e.currentTarget)
    point(nearestBump(layout, p.x, p.y))
  }
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!layout) return
    const p = pointIn(e, e.currentTarget)
    const hit = nearestBump(layout, p.x, p.y)
    const l = hit ? byId.get(hit.id) : undefined
    if (l) onPick({ name: l.a.e.name, id: l.a.id })
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!layout || !lines.length || !(e.target instanceof HTMLElement) || !e.target.classList.contains('hv5-eg-bl')) return
    const at = valid(focus) ?? { id: tabStop ?? lines[0]!.a.id, bin: last }
    const i = Math.max(0, lines.findIndex((l) => l.a.id === at.id))
    let to: string | null = null
    if (e.key === 'ArrowUp') to = lines[Math.max(0, i - 1)]!.a.id
    else if (e.key === 'ArrowDown') to = lines[Math.min(lines.length - 1, i + 1)]!.a.id
    else if (e.key === 'Home') to = lines[0]!.a.id
    else if (e.key === 'End') to = lines[lines.length - 1]!.a.id
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const bin = bumpBinStep(layout, at.bin, e.key === 'ArrowLeft' ? -1 : 1)
      const l = byId.get(at.id)
      setFocus({ id: at.id, bin })
      if (l) setSay(`${l.a.e.name}: ${bumpReadout(layout, l, bin)}`)
      return
    }
    if (to == null) return
    e.preventDefault()
    buttons.current.get(to)?.focus()
  }

  return (
    <div className="hv5-eg-card" data-graph="bump">
      <h2 id={titleId}>{BUMP_TITLE}</h2>
      <p className="hv5-eg-sub">{sub}</p>
      <div className="hv5-eg-body" ref={setBody}>
        <Readout hint={layout ? <><span className="hv5-cm-hint-p">Point at a line to find its emote on the map</span><span className="hv5-cm-hint-t">Tap a line to find its emote on the map</span></> : null}>
          {litLine && layout ? (
            <>
              <Pic url={litLine.a.e.imageUrl} size={20} />
              <span className="hv5-eg-ro-n">{litLine.a.e.name}<small>{providerName(litLine.a.prov)}</small></span>
              <span className="hv5-eg-ro-v">{bumpReadout(layout, litLine, litBin ?? last)}</span>
            </>
          ) : null}
        </Readout>
        {!data ? <Waiting loading={loading} unavailable={unavailable} /> : !layout ? <p className="hv5-eg-none">{BUMP_SHORT}</p> : (
          <div
            className="hv5-eg-plot"
            role="group"
            aria-labelledby={titleId}
            aria-describedby={`${titleId}-k`}
            data-enter={enter}
            data-move={move}
            data-lit={lit ? '' : undefined}
            data-hover={hover ? '' : undefined}
            onPointerMove={onMove}
            onPointerLeave={() => point(null)}
            onClick={onClick}
            onKeyDown={onKey}
          >
            <span id={`${titleId}-k`} className="hv5-vh">Up and down move between emotes by rank; left and right step through the hours.</span>
            <span className="hv5-vh" aria-live="polite">{say}</span>
            <BumpSvg layout={layout} lit={lit} litBin={litBin} />
            {lines.map((l) => {
              const id = l.a.id
              return (
                <button
                  key={id}
                  ref={(el) => { if (el) buttons.current.set(id, el); else buttons.current.delete(id) }}
                  type="button"
                  className="hv5-eg-bl"
                  data-lit={lit === id || undefined}
                  tabIndex={tabStop === id ? 0 : -1}
                  aria-label={l.name}
                  style={{ transform: `translate(${(layout.plot.r + 6).toFixed(1)}px, ${(l.endY - 11).toFixed(1)}px)`, width: Math.max(40, W - layout.plot.r - 8) }}
                  onPointerEnter={() => point({ id, bin: last })}
                  onPointerLeave={() => point(null)}
                  onFocus={() => {
                    setFocus({ id, bin: last })
                    setStop(id)
                    setSay('')
                    onHint(id)
                  }}
                  onBlur={() => {
                    setFocus(null)
                    onHint(null)
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    onPick({ name: l.a.e.name, id })
                  }}
                >
                  <Pic url={l.a.e.imageUrl} size={18} />
                  <span>{graphName(l.a.e.name, 13)}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export function HubV5EmoteGraphs({ data, loading, unavailable, onPick, onHint, hintId = null }: HubV5EmoteGraphsProps) {
  const reduce = useReducedMotion()
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const enter = useEnterOnce(root, data != null, reduce)
  const card: CardProps = { data, loading, unavailable, hintId, enter, onPick, onHint }
  return (
    <section ref={setRoot} className="hv5-eg" aria-label="Emote graphs" aria-busy={(loading && !data) || undefined}>
      <div className="hv5-eg-two">
        <BigCard {...card} />
        <BumpCard {...card} />
      </div>
    </section>
  )
}

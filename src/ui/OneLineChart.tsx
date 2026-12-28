import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import type { ExtensionEmote, ExtensionRollup } from '../shared/messages.ts'
import type { OneLineProps } from '../shared/oneLineContract.ts'
import type { ChartTimelineWindow } from './chatActivityEmotes.ts'
import { laneValue, type ChartLane } from './chartLaneValue.ts'
import { CHART_PALETTES } from './chartLook.ts'
import { chartSpikeLeadEmote } from './chartMomentMarkers.ts'
import { easeExpo, tween } from './motion/curves.ts'
import { barPath, between, curve, oneLineShape, POINTS } from './oneLineShape.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'
import { RollingNumber } from './RollingNumber.tsx'
import { t } from './uiText.ts'

/**
 * The panel's single graph (after Cash App, Aron's pick of 24 Dec): Chat,
 * Emotes and Viewers as tabs, one big number, and one thick line over its
 * minute bars. Pointing at it turns the number into that minute's and leaves
 * the rest of the line grey; a click keeps the minute and opens its card.
 */

const LANES: Record<ChartLane, { name: string; label: string; unit: string }> = {
  chat: { name: 'Chat', label: 'Messages a minute', unit: 'messages a minute' },
  emotes: { name: 'Emotes', label: 'Emotes a minute', unit: 'emotes a minute' },
  viewers: { name: 'Viewers', label: 'Watching now', unit: 'viewers' },
}
const LANE_KEYS = Object.keys(LANES) as ChartLane[]
const RANGES: ReadonlyArray<[ChartTimelineWindow, string, number]> = [
  ['15m', '15 min', 900], ['30m', '30 min', 1800], ['60m', '1 hour', 3600], ['2h', '2 hours', 7200], ['4h', '4 hours', 14_400], ['full', 'Whole stream', 0],
]
const HEIGHT = 156
const SIZE = 26
const WEIGHTS = { thin: 2, regular: 3, bold: 4.5 } as const
/** The card's own padding: the line runs edge to edge through it. */
const BLEED = 12

const CSS = `
.ol{--ink:#fff;--mut:#bababb;--rest:#444445;--rest-soft:#252526;--rest-bar:#3b3b3c;--press:#ffffff1c;--row:#ffffff0d;color:var(--ink);display:grid;font-size:13px;line-height:1.35;min-width:0;text-align:left}
.ol *{box-sizing:border-box}
.ol button{background:none;border:0;border-radius:8px;color:var(--mut);cursor:pointer;font-family:inherit;font-size:13px;font-weight:600;line-height:1.35;margin:0;min-height:34px;padding:0}
.ol button:hover,.ol [aria-pressed=true]{color:var(--ink)}
.ol-top{align-items:center;display:flex;gap:16px}
.ol-top button{padding:0 2px}
.ol-label,.ol-sub{color:var(--mut)}
.ol-num{font-size:44px;font-variant-numeric:tabular-nums;font-weight:750;letter-spacing:-.035em;line-height:1.12;margin-top:2px}
.ol-sub{font-weight:600;margin-top:5px;min-height:18px}
.ol-sub b{color:var(--k);font-weight:600}
.ol-plot{height:${HEIGHT}px;margin:12px -${BLEED}px 0;position:relative}
.ol-plot svg{border-radius:4px;cursor:crosshair;display:block;height:100%;overflow:visible;touch-action:pan-y;width:100%}
.ol-line{fill:none;stroke-linecap:round;stroke-linejoin:round}
.ol-face{pointer-events:none;position:absolute;transition:opacity .25s}
.ol-plot[data-moving] .ol-face{opacity:0;transition:none}
.ol-plot[data-on] .ol-face{opacity:.45}
.ol-plot[data-on] .ol-held{opacity:1;transition:none}
.ol-chips{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:12px}
.ol-chips button{padding:0 13px}
.ol-chips [aria-pressed=true]{background:var(--press)}
.ol .ol-best{align-items:center;background:var(--row);border-radius:10px;color:var(--ink);display:flex;gap:9px;margin-top:12px;min-height:44px;padding:0 12px;text-align:left;width:100%}
.ol .ol-best:hover{background:var(--press)}
.ol-best>span:last-child{color:var(--mut);font-weight:500;margin-left:auto}
.ol-none{align-content:center;color:var(--mut);height:${HEIGHT}px;margin-top:12px;text-align:center}
@media (prefers-reduced-motion:reduce){.ol-face{transition:none}}
.placement-bottom.mode-expanded .ol{column-gap:24px;grid-template-columns:224px minmax(0,1fr);grid-template-rows:auto auto auto auto 1fr}
.placement-bottom.mode-expanded .ol>:is(.ol-top,.ol-best){grid-column:1/-1}
.placement-bottom.mode-expanded .ol>:is(.ol-plot,.ol-none){grid-column:2;grid-row:2/6;margin:0 -${BLEED}px 0 0}
.placement-bottom.mode-expanded .ol>.ol-chips{align-self:end;flex-wrap:nowrap;gap:2px;grid-column:1;justify-content:flex-start}
.placement-bottom.mode-expanded .ol-chips button{padding:0 9px;white-space:nowrap}
`

const full = (value: number): string => Math.round(value).toLocaleString('en-US')
const clock = (seconds: number): string => `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}`

export type OneLineChartProps = Pick<OneLineProps, 'recent' | 'peaks' | 'viewerMeta' | 'showViewers' | 'look' | 'range' | 'onRange' | 'durationSeconds' | 'onClear' | 'backendUrl' | 'empty'> & {
  /** The chosen range's points, each the same share of it; a missing one stays a gap. */
  rows: ExtensionRollup[]
  /** The live number of each line; null when it is unknown. */
  now: Record<ChartLane, number | null>
  onLane: (lane: ChartLane) => void
  /** The picked point's place in `rows`. */
  pinned: number | null
  onPick?: (index: number) => void
}

/** How far the live number is from the half hour before it, in percent; null without five recorded minutes. */
export function offUsual(now: number | null, recent: readonly ExtensionRollup[], lane: ChartLane): number | null {
  const end = recent[recent.length - 1]?.offsetSeconds
  if (now == null || end == null) return null
  const before = recent
    .filter(row => row.offsetSeconds < end && row.offsetSeconds >= end - 1800)
    .map(row => laneValue(row, lane))
    .filter((value): value is number => value != null)
  const usual = before.reduce((sum, value) => sum + value, 0) / before.length
  return before.length >= 5 && usual > 0 ? Math.round((now / usual - 1) * 100) : null
}

/** Takes the overlay's own values and draws exactly what the range shows. */
export function OneLine({ rollups, view, zoomed, stats, viewers, viewerMeta, onLook, pin, onSelect, ...rest }: OneLineProps) {
  const { startSeconds, endSeconds } = view ?? { startSeconds: 0, endSeconds: Infinity }
  // The rows on show count on from the first one's place in the stream.
  const [first, rows] = useMemo(() => [
    Math.max(0, rollups.findIndex(row => row.offsetSeconds >= startSeconds)),
    rollups.filter(row => row.offsetSeconds >= startSeconds && row.offsetSeconds < endSeconds),
  ] as const, [rollups, startSeconds, endSeconds])
  // This graph has no zoom bar, so a zoomed-in chart goes back to its range first.
  useEffect(() => {
    if (view && zoomed) rest.onRange(rest.range)
    // Only when the graph takes over, not on each new minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <OneLineChart
      {...rest}
      rows={rows}
      now={{ chat: stats.chatPerMin1m, emotes: stats.totalEmotePerMin, viewers }}
      viewerMeta={<span style={{ color: stats.viewerState === 'stale' ? '#fcd34d' : undefined }}>{viewerMeta}</span>}
      onLane={lane => void onLook({ ...rest.look, lane })}
      pinned={pin == null ? null : pin - first}
      onPick={onSelect && (index => onSelect(index + first))}
    />
  )
}

export function OneLineChart({ rows, recent, peaks, now, viewerMeta, showViewers, look, onLane, range, onRange, durationSeconds, pinned, onPick, onClear, backendUrl, empty }: OneLineChartProps) {
  const lanes = showViewers ? LANE_KEYS : LANE_KEYS.slice(0, 2)
  const lane = lanes.includes(look.lane) ? look.lane : 'chat'
  const copy = LANES[lane]
  // Viewers never drop to zero, so bars and fills would mislead: that one is always a line.
  const style = lane === 'viewers' ? 'lines' : look.style
  const bars = style === 'bars'
  const colour = (look.colours === 'custom' ? look.custom : CHART_PALETTES[look.colours])[LANE_KEYS.indexOf(lane)]!

  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(326)
  const [hover, setHover] = useState<number | null>(null)
  const values = useMemo(() => rows.map(row => laneValue(row, lane)), [rows, lane])
  const known = values.filter(value => value != null).length
  const ready = known > 1
  /** The row of each ranked spike in this range. */
  const spikes = useMemo(() => {
    const found = new Map<number, OneLineProps['peaks'][number]>()
    const step = rows.length > 1 ? (rows[rows.length - 1]!.offsetSeconds - rows[0]!.offsetSeconds) / (rows.length - 1) : 60
    for (const peak of peaks) {
      let near = -1
      rows.forEach((row, i) => { if (near < 0 || Math.abs(row.offsetSeconds - peak.offsetSeconds) < Math.abs(rows[near]!.offsetSeconds - peak.offsetSeconds)) near = i })
      if (near >= 0 && !found.has(near) && Math.abs(rows[near]!.offsetSeconds - peak.offsetSeconds) <= Math.max(step, 60)) found.set(near, peak)
    }
    return found
  }, [rows, peaks])
  const shape = useMemo(() => oneLineShape(values, [...spikes.keys()], HEIGHT, lane === 'viewers'), [values, spikes, lane])

  useLayoutEffect(() => {
    const box = plot.current
    if (!box) return
    const read = () => { if (box.clientWidth > 0) setWidth(box.clientWidth) }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(read)
    watch.observe(box)
    return () => watch.disconnect()
  }, [ready])

  // Each layer is there twice, grey under the coloured part, so both are drawn at once and by hand.
  const drawn = useRef<{ key: string; width: number; ys: number[]; tops: number[] } | null>(null)
  useLayoutEffect(() => {
    const box = plot.current
    if (!box) { drawn.current = null; return }
    const paint = (ys: number[], tops: number[]) => {
      const set = (layer: string, d: string) => box.querySelectorAll(`[data-ol="${layer}"]`).forEach(path => path.setAttribute('d', d))
      set('line', bars ? '' : curve(ys, width))
      set('fill', style === 'areas' ? curve(ys, width, HEIGHT) : '')
      set('bars', bars || style === 'both' ? barPath(tops, width, HEIGHT) : '')
      drawn.current = { key: `${lane}|${range}|${style}`, width, ys, tops }
    }
    const from = drawn.current
    if (!from || from.width !== width) {
      box.removeAttribute('data-moving')
      paint(shape.ys, shape.tops)
      return
    }
    const turned = from.key !== `${lane}|${range}|${style}`
    // Bars count back from now, so they line up from the right; ones that weren't there rise from the floor.
    const gone = from.tops.length - shape.tops.length
    const tops = shape.tops.map((_, i) => (turned && gone !== 0 ? HEIGHT : from.tops[i + gone] ?? HEIGHT))
    if (turned) box.setAttribute('data-moving', '')
    return tween(520, easeExpo, k => {
      paint(between(from.ys, shape.ys, k), between(tops, shape.tops, k))
      if (k > 0.94) box.removeAttribute('data-moving')
    })
  }, [shape, width, lane, range, style, bars])

  const x = (point: number) => (bars ? (shape.bar(shape.at[point]!) + 0.5) / shape.tops.length : point / (POINTS - 1)) * width
  const y = (point: number) => (bars ? shape.tops[shape.bar(shape.at[point]!)]! : shape.ys[point]!)
  const pointOf = (row: number) => {
    const spike = shape.spikes.find(point => shape.at[point] === row)
    return spike ?? (rows.length > 1 ? Math.round(row / (rows.length - 1) * (POINTS - 1)) : POINTS - 1)
  }
  const held = hover ?? (pinned != null && pinned >= 0 && pinned < rows.length ? pointOf(pinned) : null)
  const row = held == null ? null : hover == null ? pinned! : shape.at[held]!
  const minute = row == null ? null : rows[row]!
  const value = row == null ? now[lane] : values[row]!
  const read = value == null ? '—' : full(value)

  const emoteAt = (at: number): ExtensionEmote | null => chartSpikeLeadEmote(spikes.get(at) ?? { topEmotes: [] }, rows[at])
  /** The tallest spikes with an emote to show, none on top of another. */
  const faces: Array<{ point: number; left: number; emote: ExtensionEmote }> = []
  if (ready && lane !== 'viewers') {
    for (const point of [...shape.spikes].sort((a, b) => shape.ys[a]! - shape.ys[b]!)) {
      const emote = emoteAt(shape.at[point]!)
      const centre = Math.min(width - SIZE / 2 - 2, Math.max(SIZE / 2 + 2, x(point)))
      if (!emote || faces.length === 5 || faces.some(face => Math.abs(face.left + SIZE / 2 - centre) < SIZE + 12)) continue
      faces.push({ point, left: centre - SIZE / 2, emote })
    }
  }
  const mine = row != null && lane !== 'viewers' && value != null ? emoteAt(row) : null
  const big = held != null && shape.spikes.includes(held) ? 32 : SIZE

  let most = -1
  values.forEach((each, i) => { if (each != null && (most < 0 || each > values[most]!)) most = i })
  const off = offUsual(now[lane], recent, lane)
  const sub = minute
    ? value == null ? t('Not recorded') : `${clock(minute.offsetSeconds)} ${t('into the stream')}`
    : lane === 'viewers' ? viewerMeta
      : off == null ? null
        : Math.abs(off) < 4 ? t('About the usual')
          : off > 0 ? <b>{off}% {t('above usual')}</b> : `${-off}% ${t('below usual')}`
  const chips = RANGES.filter(([key, , seconds]) => key === range || key === 'full' || ((key === '30m' || key === '60m') && seconds < durationSeconds))

  const pick = (at: number) => {
    if (values[at] == null) return
    if (at === pinned) onClear?.()
    else onPick?.(at)
  }
  const pointed = (event: PointerEvent<SVGSVGElement>): number => {
    const box = event.currentTarget.getBoundingClientRect()
    const point = Math.round(Math.max(0, Math.min(1, (event.clientX - box.left) / (box.width || width))) * (POINTS - 1))
    return shape.spikes.find(spike => Math.abs(spike - point) <= 1) ?? point
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -8, PageUp: 8 }[event.key]
    if (step) setHover(Math.max(0, Math.min(POINTS - 1, (held ?? POINTS - 1) + step)))
    else if (event.key === 'Home') setHover(0)
    else if (event.key === 'End') setHover(POINTS - 1)
    else if ((event.key === 'Enter' || event.key === ' ') && row != null) pick(row)
    else if (event.key === 'Escape' && held != null) {
      setHover(null)
      if (hover == null) onClear?.()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }
  useEffect(() => setHover(null), [lane, range])

  const cut = held == null || !look.dim ? width + 8 : (bars ? (shape.bar(row!) + 1) / shape.tops.length * width : x(held)) + 4
  const clip = `ol-${useId().replace(/:/g, '')}`
  const layers = (lit: boolean) => <>
    <path data-ol="fill" fill={lit ? 'var(--k)' : 'var(--rest-soft)'} opacity={lit ? 0.24 : undefined} />
    <path data-ol="bars" fill={lit ? 'var(--k)' : bars ? 'var(--rest-bar)' : 'var(--rest-soft)'} opacity={lit ? bars ? 0.85 : 0.34 : undefined} />
    <path data-ol="line" className="ol-line" stroke={lit ? 'var(--k)' : 'var(--rest)'} strokeWidth={WEIGHTS[look.weight]} />
  </>

  return (
    <div className="ol" data-one-line={lane} style={{ '--k': colour } as CSSProperties}>
      <style>{CSS}</style>
      <div className="ol-top" role="group" aria-label={t('Lines on the chart')}>
        {lanes.map(key => <button key={key} type="button" data-lane={key} aria-pressed={key === lane} onClick={() => onLane(key)}>{t(LANES[key].name)}</button>)}
      </div>
      <div className="ol-label">{t(lane === 'viewers' && minute ? 'Watching' : copy.label)}</div>
      <div className="ol-num"><RollingNumber value={read} instant={hover != null} /></div>
      <div className="ol-sub">{sub}</div>
      {ready ? (
        <div ref={plot} className="ol-plot" data-on={held != null ? '' : undefined}>
          <svg
            data-chart-scrubber="true"
            role="slider"
            tabIndex={0}
            aria-label={`${t(copy.name)} ${t('by minute')}`}
            aria-valuemin={0}
            aria-valuemax={rows.length - 1}
            aria-valuenow={row ?? rows.length - 1}
            aria-valuetext={`${minute ? `${clock(minute.offsetSeconds)}, ` : ''}${value == null ? t('Not recorded') : `${read} ${t(copy.unit)}`}`}
            onPointerMove={event => setHover(pointed(event))}
            onPointerDown={event => setHover(pointed(event))}
            onPointerLeave={() => setHover(null)}
            onPointerCancel={() => setHover(null)}
            onBlur={() => setHover(null)}
            onClick={() => { if (row != null) pick(row) }}
            onKeyDown={onKeyDown}
          >
            <clipPath id={clip}><rect x={-4} y={-40} width={cut} height={HEIGHT + 80} /></clipPath>
            {/* In full colour nothing grey may show through the soft layers. */}
            <g visibility={held != null && look.dim ? undefined : 'hidden'}>{layers(false)}</g>
            <g clipPath={`url(#${clip})`}>{layers(true)}</g>
            {held != null && !bars ? <line x1={x(held)} x2={x(held)} y1={0} y2={HEIGHT} stroke="var(--ink)" opacity={0.5} /> : null}
          </svg>
          {faces.map(face => (
            <span key={shape.at[face.point]} className="ol-face" style={{ left: face.left, top: y(face.point) - SIZE - 6 }}>
              <PulseEmoteImg emote={face.emote} backendUrl={backendUrl} width={SIZE} height={SIZE} style={FACE} eager />
            </span>
          ))}
          {mine && held != null ? (
            <span className="ol-face ol-held" style={{ left: Math.min(width - big, Math.max(0, x(held) - big / 2)), top: Math.max(0, y(held) - big - 6) }}>
              <PulseEmoteImg emote={mine} backendUrl={backendUrl} width={big} height={big} style={FACE} eager />
            </span>
          ) : null}
        </div>
      ) : <div className="ol-none">{empty ?? t('Not recorded')}</div>}
      {chips.length > 1 ? (
        <div className="ol-chips" role="group" aria-label={t('Time range')}>
          {chips.map(([key, name]) => <button key={key} type="button" aria-pressed={key === range} onClick={() => onRange(key)}>{t(name)}</button>)}
        </div>
      ) : null}
      {ready && most >= 0 ? (
        <button type="button" className="ol-best" aria-pressed={most === pinned} onClick={() => pick(most)}>
          {lane !== 'viewers' && emoteAt(most) ? <PulseEmoteImg emote={emoteAt(most)!} backendUrl={backendUrl} width={24} height={24} style={FACE} eager /> : null}
          <span>{t(lane === 'viewers' ? 'Most at' : 'Busiest at')} {clock(rows[most]!.offsetSeconds)}</span>
          <span>{full(values[most]!)} {t(lane === 'viewers' ? 'viewers' : 'a minute')}</span>
        </button>
      ) : null}
    </div>
  )
}

const FACE: CSSProperties = { display: 'block', objectFit: 'contain' }

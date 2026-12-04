/**
 * Top emotes as the emote map (R5-13; re-done as r4 A2 on 2026-10-21, mockup
 * emotemap-moments-r4, then restyled as r5 C1 quiet tiles and r6 D2 field
 * frames, mockups emotemap-r5 and emotemap-r6). A treemap in three provider
 * fields (Twitch, 7TV, BTTV & FFZ), each in one thin frame in its legend colour
 * around neutral dark tiles with 2 px seams, so colour marks the group and not
 * every tile; a tile's size is its uses over the window and it shows its picture, then its
 * name and share as room allows (wide, short tiles on one line). Every emote has
 * a tile (Z1, 10-22): the wheel, a pinch, a double-click or −/+ zoom up to 8×, a
 * drag pans, and a field's label or legend item flies into it; what a tile shows
 * follows its size on screen. With a pace to compare (K1), a tile's fill is its
 * last hour against its own pace and the frames go grey.
 * The engine (A and M1, 10-31 board): the map is laid out once per answer and
 * one camera moves over it by CSS transitions the compositor runs, so zooming
 * and panning never re-render the tiles; once the camera rests, the tiles near
 * the view take the face their size on screen allows, and the 8 most used
 * pictures on screen move while the rest show a still. A poll keeps the rows
 * and glides what moved on a spring; another window, or a poll that would move
 * most tiles far, fades to the new layout instead.
 * Under the map, the ten most used emotes with the last hour against their own
 * pace as a change chip. A click on a tile or a row selects the emote (C1,
 * 10-30 board): the list turns into its uses per interval with the busiest one
 * marked, the streams in that interval that had it in their top 3 (one
 * hub/moments read, cached), then the hub's live moments it led; each row
 * opens its minute in Moments. Hover (or focus) shows an emote's numbers;
 * arrow keys move to the nearest tile, Home and End to the ends, with one tab
 * stop. The window chips (W1, 10-30 board) re-cut the tiles from the same
 * answer; Taller map gives 1.8 times the height.
 */
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent as ReactFocusEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { listenClickOff } from '../../../../lib/clickOff'
import { sanitizeEmoteImageUrl } from '../../../../lib/emoteAssetUrl'
import { useMomentProfiles } from '../../../../hooks/useMomentProfiles'
import { loadHubIntervalMoments, readHubIntervalMoments, type HubIntervalMomentsState, type HubIntervalRequest } from '../../../../lib/hubIntervalMoments'
import type { HubApiWindow } from '../../../../lib/hubWindows'
import { measureTextWidth } from '../../../../lib/textWidth'
import type { HubActivityPoint, HubEmote, HubLivePulseMoment } from '../../../../lib/publicHub'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import { HubToggletip } from '../d3/HubToggletip'
import { HubV5Avatar } from './HubV5Avatar'
import { HubV5Icon } from './HubV5Icon'
import {
  EMOTE_ZOOM_MAX,
  MAP_VIEW_1X,
  NO_TILE_FITS,
  clampMapView,
  emoteAxisTicks,
  emoteBurst,
  burstPinLabels,
  emoteBarWords,
  emoteChange,
  emoteDrivers,
  animatedFlagsFromKey,
  animatedFlagsKey,
  emoteFlagKey,
  emoteImageAt,
  emoteInWindow,
  emoteIntervalLabel,
  emoteMapChips,
  emoteMapHeight,
  emoteMapMeta,
  emoteMapNext,
  emoteMapTip,
  emoteMapValue,
  emoteMomentRows,
  emoteNiceTop,
  emoteSharePct,
  emotePerMinute,
  emoteSpanWords,
  emoteSpike,
  emoteWindowWords,
  fieldMapView,
  findMapEmote,
  isSameEmote,
  keepEmoteMapData,
  mapViewShowing,
  nearestTile,
  paceHeat,
  playingTiles,
  providerName,
  springCurve,
  tileFits,
  tileMapView,
  tilePicUrl,
  zoomMapAt,
  type EmoteBurst,
  type EmoteChange,
  type EmoteDriver,
  type EmoteSpike,
  type HubEmoteAgg,
  type HubEmoteMapData,
  type HubEmoteWindow,
  type MapField,
  type MapLayer,
  type MapLayout,
  type MapShown,
  type MapTile,
  type MapView,
  type Rect,
  type TileFit,
} from './hubV5EmoteMapModel'
import { feedAgo } from './hubV5FeedModel'
import { formatHubInt, formatHubMultiplier, hubClock, momentHref, momentRowAria, momentRowKey, momentRowsV5 } from './hubV5Model'
import { isFocusVisible, placeHubV5Card } from './hubV5HoverCard'

const H_ID = 'hv5-te-h'
const META_ID = 'hv5-em-meta'
const HELP_ID = 'hv5-em-help'
const px = (n: number) => `${n.toFixed(1)}px`
/** Map units: the camera scales them up to 8×, so they keep two decimals. */
const mpx = (n: number) => `${n.toFixed(2)}px`
/** Z1: the field labels sit on the frames' top line, so the tiles start this far down. */
const LABEL_TOP = 12
const MINI_W = 96
/** A (10-31): how long the camera takes, by what moved it; a drag, a pinch, the keyboard and reduced motion follow at once. */
const WHEEL_MS = 160
const BUTTON_MS = 260
const FLY_MS = 420
const CAM_EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)'
/** The camera rests this long after its glide ends; then the tiles near the view re-fit. */
const SETTLE_MS = 120
/** M1 (10-31): a glide on its spring and a newcomer's rise; a dropped tile and an old layer fade as long as the CSS says. */
const GLIDE_MS = 460
const ENTER_MS = 340
const GONE_MS = 180
const FADE_MS = 200
const NO_TILES: readonly MapTile[] = []
const NO_LAYERS: readonly MapLayer[] = []
const NO_IDS: ReadonlySet<string> = new Set()

const cssEscape = (s: string) => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&'))

let springEasing: string | null = null
/** M1's spring as a CSS linear() easing; the hub's ease where a browser has no linear(). */
function springEase(): string {
  if (springEasing == null) {
    const ok = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timing-function', 'linear(0, 1)')
    springEasing = ok ? `linear(${springCurve().map((p) => Number(p.toFixed(4))).join(', ')})` : CAM_EASE
  }
  return springEasing
}

/** The camera's transform: none at 1×, so the whole map draws as it does unzoomed. */
const camTransform = (v: MapView) => (v.k === 1 && v.tx === 0 && v.ty === 0 ? 'none' : `translate(${v.tx}px, ${v.ty}px) scale(${v.k})`)

/** A tile or a frame in map units, 1 px in on every side at the resting zoom (--iz is 1 / zoom), so the seams stay 2 px on screen. */
function cellStyle(r: Rect): CSSProperties {
  return {
    left: `calc(${mpx(r.x)} + 1px * var(--iz, 1))`,
    top: `calc(${mpx(r.y)} + 1px * var(--iz, 1))`,
    width: `max(1px * var(--iz, 1), ${mpx(r.w)} - 2px * var(--iz, 1))`,
    height: `max(1px * var(--iz, 1), ${mpx(r.h)} - 2px * var(--iz, 1))`,
  }
}

/** K1: the rising or cooling colour mixed into the tile's dark fill (and its hover fill). */
function heatStyle(a: HubEmoteAgg): CSSProperties | null {
  const h = paceHeat(a)
  if (!h) return null
  const c = h.dir === 'up' ? 'var(--hv5-rise)' : 'var(--hv5-cool)'
  return { '--bg': `color-mix(in oklab, ${c} ${h.mix}%, #17171a)`, '--bgh': `color-mix(in oklab, ${c} ${h.mix + 8}%, #1e1e22)` } as CSSProperties
}

function Chg({ c, hidden }: { c: EmoteChange; hidden?: boolean }) {
  return <span className="hv5-chg" data-dir={c.dir} title={c.words} aria-hidden={hidden || undefined}>{c.text}</span>
}

/** The picture at its size; a sharper file is loaded before it replaces the one on show, so nothing blinks. */
function EmotePic({ a, size, zoomed = false }: { a: HubEmoteAgg; size: number; zoomed?: boolean }) {
  const want = sanitizeEmoteImageUrl(emoteImageAt(a.e.imageUrl, size, zoomed))
  const [src, setSrc] = useState(want)
  useEffect(() => {
    if (!want || want === src) return undefined
    let live = true
    const next = new Image()
    next.referrerPolicy = 'no-referrer'
    next.onload = () => { if (live) setSrc(want) }
    next.src = want
    return () => { live = false }
  }, [want, src])
  return src ? (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={(event) => { event.currentTarget.style.visibility = 'hidden' }}
    />
  ) : null
}

/** Stills that failed to load: their emote shows its moving file from then on. */
const noStill = new Set<string>()

/**
 * A map picture (A, 10-31): the file for the tile's size on screen, a still
 * unless it is one of the pictures that move. A new file is decoded before it
 * replaces the one on show, so nothing blinks; a still that fails falls back
 * to the moving file.
 */
const TilePic = memo(function TilePic({ url, size, play, animated }: { url?: string; size: number; play: boolean; animated: boolean }) {
  const dpr = Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)
  const moving = sanitizeEmoteImageUrl(tilePicUrl(url, size, true, animated, dpr))
  const still = play ? moving : sanitizeEmoteImageUrl(tilePicUrl(url, size, false, animated, dpr))
  const want = still && noStill.has(still) ? moving : still
  const [src, setSrc] = useState(want)
  useEffect(() => {
    if (!want || want === src) return undefined
    let live = true
    const next = new Image()
    next.referrerPolicy = 'no-referrer'
    next.src = want
    const swap = () => { if (live) setSrc(want) }
    if (typeof next.decode === 'function') next.decode().then(swap, swap)
    else next.onload = swap
    return () => { live = false }
  }, [want, src])
  return src ? (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(event) => { event.currentTarget.style.visibility = '' }}
      onError={(event) => {
        if (src === moving) {
          event.currentTarget.style.visibility = 'hidden'
          return
        }
        noStill.add(src)
        setSrc(moving)
      }}
    />
  ) : null
})

interface TileProps {
  t: MapTile
  fit: TileFit | undefined
  heat: boolean
  play: boolean
  animated: boolean
  tab: boolean
  pressed: boolean
  label: string
  /** Dropped by a glide: it fades where it was. */
  gone?: boolean
  /** The emote Find emote matched (3A). */
  found?: boolean
  /** 2A: a game is picked; true rings it (it led a live moment in that game), false dims it. */
  ring?: boolean
}

/** A tile: its plate (the fill and the rings) and its content, which the resting zoom counter-scales to screen pixels. */
const Tile = memo(function Tile({ t, fit, heat, play, animated, tab, pressed, label, gone, found, ring }: TileProps) {
  const face = fit?.face ?? t
  return (
    <button
      type="button"
      className={`hv5-em-t hv5-em-${face.size}`}
      data-eid={t.a.id}
      data-field={t.field}
      data-out={gone || undefined}
      data-found={found || undefined}
      data-ring={ring || undefined}
      data-dim={ring === false || undefined}
      style={heat ? { ...cellStyle(t), ...heatStyle(t.a) } : cellStyle(t)}
      tabIndex={tab ? 0 : -1}
      aria-pressed={pressed}
      aria-label={label}
      aria-hidden={gone || undefined}
    >
      <span className="hv5-em-pl" />
      {/* most tiles are bare dots: no content box, so a layer builds about 40% fewer elements */}
      {face.pic || face.name || face.val ? (
        <span className="hv5-em-c" style={fit?.pad ? { padding: fit.pad } : undefined}>
          {face.pic ? <TilePic url={t.a.e.imageUrl} size={face.pic} play={play} animated={animated} /> : null}
          {face.name || face.val ? (
            <span className="hv5-em-ft">
              {face.name ? <span className="hv5-em-nm">{t.a.e.name}</span> : null}
              {face.val ? <span className="hv5-em-v">{t.share}</span> : null}
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  )
})

interface TileLayerProps {
  gen: number
  layout: MapLayout
  gone: readonly MapTile[]
  out: boolean
  fits: ReadonlyMap<string, TileFit>
  playing: ReadonlySet<string>
  hoverId: string | null
  tabId: string | null
  selId: string | null
  foundId: string | null
  /** 2A: the emotes that led a live moment in the picked game; null when no game is picked. */
  ringIds: ReadonlySet<string> | null
  heat: boolean
  animatedSet: ReadonlySet<string>
  words: string
  hourOk: boolean
  windowLabel: string
}

/**
 * One layout's frames and tiles. A layer that fades out keeps what it showed,
 * since the live map's faces and pictures are for the new layout.
 */
const TileLayer = memo(function TileLayer(props: TileLayerProps) {
  const kept = useRef(props)
  if (!props.out) kept.current = props
  const { gen, layout, gone, fits, playing, hoverId, tabId, selId, foundId, ringIds, heat, animatedSet, words, hourOk, windowLabel } = props.out ? kept.current : props
  const out = props.out
  const labels = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of [...layout.tiles, ...gone]) {
      const a = t.a
      m.set(a.id, `#${t.rank} ${a.e.name}, ${providerName(a.prov)}, ${formatHubInt(t.v)} uses in the ${words}, ${t.share} of the map${hourOk ? `, ${emoteChange(a, windowLabel).words}` : ''}.`)
    }
    return m
  }, [layout, gone, words, hourOk, windowLabel])
  const tile = (t: MapTile, isGone: boolean) => (
    <Tile
      key={t.a.id}
      t={t}
      fit={isGone ? undefined : fits.get(t.a.id)}
      heat={heat}
      play={!isGone && (playing.has(t.a.id) || hoverId === t.a.id)}
      animated={animatedSet.has(emoteFlagKey(t.a.prov, t.a.e.name))}
      tab={!out && !isGone && tabId === t.a.id}
      pressed={!isGone && selId === t.a.id}
      label={labels.get(t.a.id) ?? ''}
      gone={isGone}
      found={!isGone && foundId === t.a.id}
      ring={isGone || !ringIds ? undefined : ringIds.has(t.a.id)}
    />
  )
  return (
    <div className="hv5-em-ly" data-gen={gen} data-out={out || undefined} aria-hidden={out || undefined}>
      {layout.fields.map((f) => (
        <div key={f.field} className="hv5-em-ff" data-field={f.field} style={cellStyle(f)} aria-hidden="true" />
      ))}
      {gone.map((t) => tile(t, true))}
      {layout.tiles.map((t) => tile(t, false))}
    </div>
  )
})

/**
 * M1's glide, FLIP style: each tile already sits in its new place and starts
 * from its old one. The plate morphs (a move and a scale) while the content
 * only slides, so text never stretches; a newcomer rises in, and the frames
 * morph like plates. A tile too small to see, or off screen before and after,
 * just jumps.
 */
function glideLayer(cam: HTMLElement, from: MapLayout, to: MapLayer, v: MapView, iz: number, W: number, H: number): Animation[] {
  const layer = cam.querySelector<HTMLElement>(`.hv5-em-ly[data-gen="${to.gen}"]`)
  if (!layer || typeof layer.animate !== 'function') return []
  const ease = springEase()
  const out: Animation[] = []
  const zoomed = v.k > 1 + 1e-3
  const x0 = -v.tx / v.k
  const y0 = -v.ty / v.k
  const x1 = (W - v.tx) / v.k
  const y1 = (H - v.ty) / v.k
  const onView = (r: Rect) => r.x + r.w > x0 && r.x < x1 && r.y + r.h > y0 && r.y < y1
  const moved = (a: Rect, b: Rect) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h)) * v.k >= 1
  // from the old box to the new one, both 1 px in at the resting zoom
  const morph = (a: Rect, b: Rect) => `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${Math.max(0.01, (a.w - 2 * iz) / Math.max(iz, b.w - 2 * iz))}, ${Math.max(0.01, (a.h - 2 * iz) / Math.max(iz, b.h - 2 * iz))})`
  const tiles = new Map<string, HTMLElement>()
  const frames = new Map<string, HTMLElement>()
  for (const el of layer.children) {
    if (!(el instanceof HTMLElement) || el.dataset.out != null) continue
    if (el.dataset.eid) tiles.set(el.dataset.eid, el)
    else if (el.dataset.field) frames.set(el.dataset.field, el)
  }
  const was = new Map(from.tiles.map((t) => [t.a.id, t]))
  to.layout.tiles.forEach((b, i) => {
    const el = tiles.get(b.a.id)
    const plate = el?.firstElementChild
    // a bare dot has no content box
    const content = el?.children[1]
    if (!(plate instanceof HTMLElement) || Math.max(b.w, b.h) * v.k < 10) return
    const a = was.get(b.a.id)
    if (!a) {
      if (zoomed && !onView(b)) return
      const delay = Math.min(240, i * 1.5)
      out.push(plate.animate([{ opacity: 0, transform: 'translate(4%, 4%) scale(0.92)' }, { opacity: 1, transform: 'none' }], { duration: ENTER_MS, delay, easing: ease, fill: 'backwards' }))
      if (content instanceof HTMLElement) out.push(content.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: delay + 60, fill: 'backwards' }))
      return
    }
    if (!moved(a, b) || (zoomed && !onView(a) && !onView(b))) return
    out.push(plate.animate([{ transform: morph(a, b) }, { transform: 'none' }], { duration: GLIDE_MS, easing: ease }))
    if (content instanceof HTMLElement) out.push(content.animate([{ translate: `${a.x - b.x + (a.w - b.w) / 2}px ${a.y - b.y + (a.h - b.h) / 2}px` }, { translate: '0px 0px' }], { duration: GLIDE_MS, easing: ease }))
  })
  const wasField = new Map(from.fields.map((f) => [f.field, f]))
  for (const f of to.layout.fields) {
    const el = frames.get(f.field)
    const a = wasField.get(f.field)
    if (el && a && moved(a, f)) out.push(el.animate([{ transform: morph(a, f) }, { transform: 'none' }], { duration: GLIDE_MS, easing: ease }))
  }
  return out
}

function EmoteCard({ a, data, win, total }: { a: HubEmoteAgg; data: HubEmoteMapData; win: HubEmoteWindow; total: number }) {
  const w = emoteInWindow(data, a, win)
  const src = sanitizeEmoteImageUrl(emoteImageAt(a.e.imageUrl, 48))
  return (
    <>
      <div className="hv5-ec-h">
        <span className="hv5-ec-im">{src ? <img src={src} alt="" width={40} height={40} referrerPolicy="no-referrer" /> : null}</span>
        <span className="hv5-ec-tx"><b>{a.e.name}</b><span>{providerName(a.prov)}</span></span>
      </div>
      <dl className="hv5-ec-dl">
        <dt>Uses, {emoteWindowWords(data, win)}</dt>
        <dd>{formatHubInt(w.v)} <span>· {emoteSharePct(total > 0 ? (w.v / total) * 100 : 0)} of the map</span></dd>
        {data.paceOk ? (
          <>
            <dt>Last hour</dt>
            <dd>{formatHubInt(a.c1h)} <Chg c={emoteChange(a, data.windowLabel)} /> <span>vs its pace</span></dd>
          </>
        ) : null}
        <dt>Busiest</dt>
        <dd>{emotePerMinute(w.peak, data.bucketMinutes)}/min <span>· {emoteIntervalLabel(data, win, w.peakT)}</span></dd>
        <dt>In a top 10</dt>
        <dd>{w.n} <span>of {w.intervals} intervals</span></dd>
      </dl>
    </>
  )
}

const CHART_H = 100

/**
 * C1's timeline as a chart (4A, 11-22; Aron: "4a looks fine"): a bar per
 * interval of the window in uses a minute, on a scale whose top is a round rate,
 * round times under it, a faint tick where it made no top 10 and nothing where
 * the hub sent no list. L1 (1 Dec): one line above it says what the bars are and
 * the busiest rate and time, and the busiest bar is the accent. A pointer or the
 * arrow keys (Home, End) read one bar out in the line under it; the keys also say
 * it to screen readers.
 */
function SpikeChart({ spike, data, view, name, windowWords, busiest, fresh }: {
  spike: EmoteSpike
  data: HubEmoteMapData
  view: HubEmoteWindow
  name: string
  windowWords: string
  busiest: string | null
  fresh: boolean
}) {
  const n = spike.bars.length
  const bm = data.bucketMinutes
  const slot = bm * 60_000
  const start = data.t1 - n * slot
  const top = emoteNiceTop(spike.peakCount / Math.max(1, bm))
  const pad = n > 120 ? 0.08 : 0.14
  const barH = (c: number) => Math.max(1.2, (c / Math.max(1, bm) / top) * CHART_H)
  // the bars as two shapes, not one element each: a tap adds a handful of elements, not ~280 (11-22 perf check)
  const shapes = useMemo(() => {
    const w = (1 - 2 * pad).toFixed(3)
    let bars = ''
    let gaps = ''
    spike.bars.forEach((c, i) => {
      if (c === undefined || i === spike.peak) return
      const x = (i + pad).toFixed(3)
      if (c === null) {
        gaps += `M${x} ${CHART_H - 1.6}h${w}v1.6h-${w}z`
        return
      }
      const h = Math.max(1.2, (c / Math.max(1, bm) / top) * CHART_H)
      bars += `M${x} ${(CHART_H - h).toFixed(2)}h${w}v${h.toFixed(2)}h-${w}z`
    })
    return { bars, gaps }
  }, [spike, pad, bm, top])
  const svgRef = useRef<SVGSVGElement>(null)
  const [cur, setCur] = useState(-1)
  const [said, setSaid] = useState('')
  const ticks = useMemo(() => emoteAxisTicks(start, data.t1), [start, data.t1])
  const words = emoteBarWords(bm)
  const rate = (c: number) => emotePerMinute(c, bm)
  const read = (i: number) => {
    const c = spike.bars[i]
    return {
      label: emoteIntervalLabel(data, view, start + i * slot),
      value: c != null ? `${rate(c)}/min` : null,
      tail: c === null ? 'not in that interval’s top 10' : 'no list for that interval',
    }
  }
  const show = (i: number, keys: boolean) => {
    setCur(i)
    if (!keys) return
    const r = read(i)
    setSaid(`${r.label} · ${r.value ?? r.tail}`)
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = e.key === 'ArrowRight' ? cur + 1 : e.key === 'ArrowLeft' ? (cur < 0 ? n - 1 : cur - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null
    if (to === null) return
    e.preventDefault()
    show(Math.max(0, Math.min(n - 1, to)), true)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = svgRef.current?.getBoundingClientRect()
    if (!box || box.width <= 0) return
    show(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - box.left) / box.width) * n))), false)
  }
  const on = cur >= 0 ? read(cur) : null
  return (
    <div className="hv5-es">
      <p className="hv5-es-cap" aria-hidden="true">
        <b>{name} a minute</b> · {windowWords}{busiest ? <> · busiest at <b>{rate(spike.peakCount)}/min, {busiest}</b></> : null}
      </p>
      <div
        className="hv5-es-c"
        tabIndex={0}
        role="group"
        aria-label={`${name}: uses a minute, ${words}, ${windowWords}${busiest ? `, busiest ${busiest} at ${rate(spike.peakCount)} a minute` : ''}. Arrow keys step through the bars.`}
        onKeyDown={onKey}
        onPointerMove={onMove}
        onPointerLeave={(e) => { if (document.activeElement !== e.currentTarget) setCur(-1) }}
        onBlur={() => setCur(-1)}
      >
        <svg ref={svgRef} className="hv5-es-bars" viewBox={`0 0 ${n} ${CHART_H}`} preserveAspectRatio="none" aria-hidden="true">
          <g className="hv5-es-grid">
            <line x1={0} x2={n} y1={0.5} y2={0.5} />
            <line x1={0} x2={n} y1={CHART_H / 2} y2={CHART_H / 2} />
            <line x1={0} x2={n} y1={CHART_H - 0.5} y2={CHART_H - 0.5} />
          </g>
          <path className="hv5-es-b" d={shapes.bars} />
          <path className="hv5-es-gap" d={shapes.gaps} />
          {spike.peak >= 0 ? <rect className="hv5-es-hi" x={spike.peak + pad} y={CHART_H - barH(spike.peakCount)} width={1 - 2 * pad} height={barH(spike.peakCount)} /> : null}
          {cur >= 0 && spike.bars[cur] != null ? (
            <rect className="hv5-es-on" x={cur + pad} y={CHART_H - barH(spike.bars[cur]!)} width={1 - 2 * pad} height={barH(spike.bars[cur]!)} />
          ) : null}
        </svg>
      </div>
      <div className="hv5-es-ax" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t.x} className={t.x < 0.06 ? 'hv5-es-ax-l' : undefined} style={{ left: `${t.x * 100}%` }}>{t.label}</span>
        ))}
        <span className="hv5-es-ax-end">{fresh ? 'now' : hubClock(data.t1)}</span>
      </div>
      <p className="hv5-es-read" aria-hidden="true">
        {on ? <>{on.label} · {on.value ? <b>{on.value}</b> : on.tail}</> : `${words}, ${emoteSpanWords(start, data.t1, bm)}`}
      </p>
      <p className="hv5-vh" aria-live="polite">{said}</p>
      {spike.bars.includes(null) ? <p className="hv5-es-key"><i aria-hidden="true" />not in that interval’s top 10, so not counted</p> : null}
    </div>
  )
}

function driverAria(d: EmoteDriver, emote: string): string {
  const name = d.m.displayName || d.m.login
  const when = d.m.at != null ? ` at ${hubClock(d.m.at)}` : ''
  return `${name}, ${d.m.category || 'game not sent'}, ${formatHubInt(d.uses)} ${emote} uses in its busiest minute${when}. Opens that minute in Moments.`
}

/**
 * C1's "Who drove it": one hub/moments read for the busiest interval, through
 * the tab cache the chart's interval list shares (30 min). The lock reads it
 * once, for its rows and (1A) the burst card's pins.
 */
function useIntervalMoments(peakT: number, intervalWindow: HubApiWindow | undefined, bucketMinutes: number): HubIntervalMomentsState | null {
  const request = useMemo<HubIntervalRequest | null>(
    () => (intervalWindow ? { t: peakT, activityWindow: intervalWindow, bucketMinutes } : null),
    [peakT, intervalWindow, bucketMinutes],
  )
  const key = `${intervalWindow}|${bucketMinutes}|${peakT}`
  // the cache first, so a read from the last 30 minutes shows on the first frame
  const cached = useMemo(() => (request ? readHubIntervalMoments(request) : null), [request])
  const [got, setGot] = useState<{ key: string; s: HubIntervalMomentsState } | null>(null)
  useEffect(() => {
    if (!request || readHubIntervalMoments(request)) return undefined
    const ctrl = new AbortController()
    const put = (s: HubIntervalMomentsState) => { if (!ctrl.signal.aborted) setGot({ key, s }) }
    loadHubIntervalMoments(request, { signal: ctrl.signal, onProgress: put })
      .then(put, (error: unknown) => put({ status: 'error', error, retryAfterMs: null, bucketsRead: 0, bucketsTotal: 1 }))
    return () => ctrl.abort()
  }, [request, key])
  return got?.key === key ? got.s : cached ?? null
}

/**
 * The streams that had the emote in their top 3, from the interval read. With a
 * game picked (2A), only that game's streams.
 */
function intervalDrivers(state: HubIntervalMomentsState | null, a: HubEmoteAgg, game: string | null): EmoteDriver[] {
  if (state?.status !== 'ready') return []
  if (!game) return emoteDrivers(state.rows, a)
  return emoteDrivers(state.rows, a, Number.MAX_SAFE_INTEGER).filter((d) => d.m.category === game).slice(0, 5)
}

/**
 * Who drove it's rows ("Chats using it most at its peak", L1). Rows carry no ×:
 * they come with no comparison. One status line says each state, so a screen
 * reader hears the rows land or the read fail. When the rows add up to under
 * half the busiest rate, a line says most of it came from chats not listed:
 * each row is a chat's busiest minute, so their sum is never less than what they
 * made a minute across the interval.
 */
function EmoteDrivers({ a, state, drivers, iv, behind, avatars, game, peakRate }: {
  a: HubEmoteAgg
  state: HubIntervalMomentsState | null
  drivers: readonly EmoteDriver[]
  /** The interval's clock span, named in the empty line (4A). */
  iv: string
  /** The backend serves its live-pool fallback: an empty read means the interval isn't in yet. */
  behind?: boolean
  avatars?: ReadonlyMap<string, string>
  game: string | null
  /** The busiest interval's uses a minute, all of chat. */
  peakRate: number
}) {
  const loading = !state || state.status === 'loading'
  // the page's own window decides the read: a chip can't make it shorter
  const note = !state || state.status === 'loading' ? null
    : state.status === 'zoom-in' ? 'Set the time window to 7 days or less to see streams.'
      : state.status === 'error' || state.status === 'unavailable' ? 'Couldn’t load the streams for that interval.'
        : state.status === 'empty' ? (behind ? 'The streams for that interval aren’t in yet.' : 'No streams were listed for that interval.')
          : drivers.length ? null : `None of the busiest chats in ${iv} had ${a.e.name} in their top 3${game ? ` in ${game}` : ''}.`
  const say = loading
    ? 'Loading the streams for that interval.'
    : note ?? `${drivers.length} ${drivers.length === 1 ? 'stream' : 'streams'} in that interval had ${a.e.name} in their top 3${game ? ` in ${game}` : ''}.`
  return (
    <div aria-busy={loading || undefined}>
      <p className={note ? 'hv5-el-none' : 'hv5-vh'} role="status">{say}</p>
      {/* up to 3 rows fill the width in one column; 4 or 5 take the second column */}
      {loading ? (
        <ol className="hv5-el-cols hv5-es-rows hv5-el-one" aria-hidden="true">
          {[0, 1, 2].map((i) => <li key={i} className="hv5-es-ph" />)}
        </ol>
      ) : drivers.length ? (
        <ol className={`hv5-el-cols hv5-es-rows${drivers.length <= 3 ? ' hv5-el-one' : ''}`} key={`${iv}|${game ?? ''}`}>
          {drivers.map((d, i) => (
            <li key={momentRowKey(d.m)} style={{ animationDelay: `${i * 18}ms` }}>
              <Link to={momentHref(d.m)} state={{ from: 'hub' }} className="hv5-el-r">
                <span className="hv5-el-i" aria-hidden="true">{i + 1}</span>
                <HubV5Avatar login={d.m.login!} name={d.m.displayName || d.m.login!} src={d.m.profileImageUrl || avatars?.get(d.m.login!)} size={24} />
                <span className="hv5-el-n" aria-hidden="true">{d.m.displayName || d.m.login}<small>{d.m.category || 'No category'}</small></span>
                {/* one unit with the chart above (4A): uses in its busiest minute, and that minute under it, once (L1) */}
                <span className="hv5-el-v hv5-es-uses" aria-hidden="true"><b>{formatHubInt(d.uses)}</b>/min{d.m.at != null ? <small className="hv5-es-at">▶ {hubClock(d.m.at)}</small> : null}</span>
                {/* What screen readers hear: the visible parts are hidden from them, so the name never disagrees with them (WCAG 2.5.3). */}
                <span className="hv5-vh">{driverAria(d, a.e.name)}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : null}
      {!loading && drivers.length && drivers.reduce((s, d) => s + d.uses, 0) < peakRate / 2 ? (
        <p className="hv5-el-sub hv5-es-rest">Most of the {emotePerMinute(peakRate, 1)} a minute came from chats not listed here.</p>
      ) : null}
    </div>
  )
}

/** The burst card's ruler: minute ticks, and three clock labels. */
function burstTicks(t0: number, bm: number): { m: number; label: string | null }[] {
  const step = bm <= 12 ? 1 : bm <= 30 ? 5 : 10
  const marks = new Set([0, Math.round(bm / 2), bm])
  const out: { m: number; label: string | null }[] = []
  for (let m = 0; m <= bm; m += step) out.push({ m, label: marks.has(m) ? hubClock(t0 + m * 60_000) : null })
  if (out[out.length - 1]!.m !== bm) out.push({ m: bm, label: hubClock(t0 + bm * 60_000) })
  return out
}

/**
 * 1A: a lock whose top-10 intervals all sit within an hour. Its busiest
 * interval's rate and time, where that interval sits in the window, and the
 * interval zoomed to its minutes with each driving stream's busiest minute
 * pinned at its rate. Every number is one the lock already reads.
 */
function BurstCard({ burst, spike, data, name, busiest, windowWords, fresh, drivers, avatars }: {
  burst: EmoteBurst
  spike: EmoteSpike
  data: HubEmoteMapData
  name: string
  busiest: string
  windowWords: string
  fresh: boolean
  drivers: readonly EmoteDriver[]
  avatars?: ReadonlyMap<string, string>
}) {
  const n = spike.bars.length
  const bm = Math.max(1, data.bucketMinutes)
  const slot = bm * 60_000
  const start = data.t1 - n * slot
  const t0 = spike.peakT
  const rate = (c: number) => emotePerMinute(c, bm)
  const markX = (spike.peak / n) * 100
  const markW = 100 / n
  const pins = drivers.filter((d) => d.m.at != null && d.m.at >= t0 && d.m.at < t0 + slot)
  const maxU = Math.max(1, ...pins.map((d) => d.uses))
  const ticks = useMemo(() => burstTicks(t0, bm), [t0, bm])
  // the pins' row width, so labels can make room for each other and stay on the card
  const pinsRef = useRef<HTMLDivElement | null>(null)
  const [pinsW, setPinsW] = useState(0)
  useLayoutEffect(() => {
    const el = pinsRef.current
    if (!el) return undefined
    const read = () => setPinsW(Math.round(el.clientWidth))
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const pinX = (at: number) => Math.min(1, Math.max(0, (at - t0) / slot + 0.5 / bm))
  const labels = burstPinLabels(
    pins.map((d) => ({ x: pinX(d.m.at!), rate: `${formatHubInt(d.uses)}/min`, name: d.m.displayName || d.m.login || '', uses: d.uses })),
    pinsW,
  )
  const what = burst.only ? `Its only top-10 interval in the ${windowWords}` : `All ${burst.counted} of its top-10 intervals in the ${windowWords} sit within an hour; this is the busiest`
  return (
    <div className="hv5-bu">
      <p className="hv5-bu-h">
        <span className="hv5-bu-fig">{rate(spike.peakCount)}<small>/min</small></span>
        <span className="hv5-bu-when">{busiest}</span>
        <span className="hv5-bu-what">{what} · {formatHubInt(spike.peakCount)} uses</span>
      </p>
      <div
        className="hv5-bu-pic"
        role="img"
        aria-label={`${name}: ${burst.only ? 'its only' : 'its busiest'} top-10 interval, ${busiest}, at ${rate(spike.peakCount)} a minute, drawn across its ${bm} minutes with each driving stream's busiest minute`}
      >
        <div className="hv5-bu-strip" aria-hidden="true">
          <i style={{ left: `${markX}%`, width: `max(3px, ${markW}%)` }} />
        </div>
        <div className="hv5-bu-ends" aria-hidden="true"><span>{hubClock(start)}</span><span>{fresh ? 'now' : hubClock(data.t1)}</span></div>
        <svg className="hv5-bu-win" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
          <path d={`M${markX.toFixed(2)} 0L0 24H100L${(markX + markW).toFixed(2)} 0z`} vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="hv5-bu-pins" ref={pinsRef} aria-hidden="true">
          {pins.map((d, i) => {
            const h = 14 + (d.uses / maxU) * 50
            const lab = labels[i]!
            return (
              <span key={momentRowKey(d.m)} className={`hv5-bu-pin hv5-bu-pin-${lab.side}`} style={{ left: `${pinX(d.m.at!) * 100}%`, height: h }}>
                {lab.show !== 'none' ? (
                  <span className="hv5-bu-pv"><b>{formatHubInt(d.uses)}/min</b>{lab.show === 'full' ? <span>{d.m.displayName || d.m.login}</span> : null}</span>
                ) : null}
                <HubV5Avatar login={d.m.login!} name={d.m.displayName || d.m.login!} src={d.m.profileImageUrl || avatars?.get(d.m.login!)} size={20} />
              </span>
            )
          })}
        </div>
        <div className="hv5-bu-ax" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t.m} className={t.label ? 'hv5-bu-tk hv5-bu-tl' : 'hv5-bu-tk'} data-end={t.m === 0 ? 'l' : t.m === bm ? 'r' : undefined} style={{ left: `${(t.m / bm) * 100}%` }}>{t.label}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * The lock under its head: the 24-hour bars (or, 1A, the burst card), Who
 * drove it, then what follows. In the lock row (wide) the picture and the
 * streams sit side by side.
 */
function LockBody({ a, spike, data, view, windowWords, busiest, fresh, intervalWindow, behind, avatars, game, wide, after }: {
  a: HubEmoteAgg
  spike: EmoteSpike
  data: HubEmoteMapData
  view: HubEmoteWindow
  windowWords: string
  busiest: string | null
  fresh: boolean
  intervalWindow?: HubApiWindow
  behind: boolean
  avatars?: ReadonlyMap<string, string>
  game: string | null
  wide: boolean
  after: ReactNode
}) {
  const state = useIntervalMoments(spike.peakT, busiest ? intervalWindow : undefined, data.bucketMinutes)
  const drivers = useMemo(() => intervalDrivers(state, a, game), [state, a, game])
  // Who drove it reads the interval's busiest chats, many no longer live, so the live channels' pictures miss them
  // (Aron, 1 Dec: "who drove it doesn't have proper pfp"); the rest come from the channel lookup the Moments page uses.
  const driverMoments = useMemo(() => drivers.map((d) => {
    const known = d.m.profileImageUrl || (d.m.login ? avatars?.get(d.m.login) ?? avatars?.get(d.m.login.toLowerCase()) : undefined)
    return known === d.m.profileImageUrl ? d.m : { ...d.m, profileImageUrl: known }
  }), [drivers, avatars])
  const profiled = useMomentProfiles(driverMoments)
  const shown = useMemo(() => drivers.map((d, i) => (profiled[i] === d.m ? d : { ...d, m: profiled[i]! })), [drivers, profiled])
  const burst = busiest ? emoteBurst(spike, data.bucketMinutes) : null
  const picture = burst && busiest ? (
    <BurstCard burst={burst} spike={spike} data={data} name={a.e.name} busiest={busiest} windowWords={windowWords} fresh={fresh} drivers={shown} avatars={avatars} />
  ) : (
    <SpikeChart spike={spike} data={data} view={view} name={a.e.name} windowWords={windowWords} busiest={busiest} fresh={fresh} />
  )
  const who = busiest && intervalWindow ? (
    <>
      <p className="hv5-el-lh">Chats using it most at its peak</p>
      <p className="hv5-el-sub">{busiest} · chats with {a.e.name} in their top 3{game ? ` · ${game} only` : ''}</p>
      <EmoteDrivers a={a} state={state} drivers={shown} iv={busiest} behind={behind} avatars={avatars} game={game} peakRate={spike.peakCount / Math.max(1, data.bucketMinutes)} />
    </>
  ) : null
  if (!wide) return <>{picture}{who}{after}</>
  return (
    <div className="hv5-lk-body">
      <div className="hv5-lk-l">{picture}</div>
      <div className="hv5-lk-r">{who}{after}</div>
    </div>
  )
}

export function HubV5EmoteMap({
  points,
  bucketMinutes,
  loading,
  unavailable,
  moments = [],
  avatars,
  nowMs,
  intervalWindow,
  historyBehind,
  topEmotes,
  findRequest,
  game = null,
  lockSlot = null,
}: {
  points: readonly HubActivityPoint[]
  bucketMinutes: number
  loading?: boolean
  /** The hub request failed: the empty line says so (INT-02). */
  unavailable?: boolean
  /** The hub's live moments: where a selected emote led chat. */
  moments?: readonly HubLivePulseMoment[]
  avatars?: ReadonlyMap<string, string>
  nowMs: number
  /** The window whose bucket grid the answer uses (30m on the live-pool fallback): C1 reads its busiest interval on it. No read without one. */
  intervalWindow?: HubApiWindow
  /** "24-hour history is behind right now" while the backend serves its live-pool fallback (the chart's IRC-2 pick A words). */
  historyBehind?: string | null
  /** The hub's top emotes: which are animated, so a 7TV still is asked for only those (A). */
  topEmotes?: readonly HubEmote[]
  /** The hub search's emote pick (3A): find it on the map once per n. */
  findRequest?: { name: string; n: number } | null
  /** 2A: the game Where chat is filters by: the map rings the emotes that led a live moment in it, and Who drove it keeps its streams. */
  game?: string | null
  /** 1A: the page's lock row. A locked emote opens there, across both columns, instead of under the map. */
  lockSlot?: HTMLElement | null
}) {
  // one pass over the points per poll: while what the map reads is unchanged, its data (so its layout and tiles) stays the same object
  const keptRef = useRef<{ sig: string; data: HubEmoteMapData | null } | null>(null)
  const kept = useMemo(() => keepEmoteMapData(keptRef.current, points, bucketMinutes), [points, bucketMinutes])
  useLayoutEffect(() => {
    keptRef.current = kept
  }, [kept])
  const data = kept.data
  const phone = useMatchMedia('(max-width: 719px)')
  const reduce = useMatchMedia('(prefers-reduced-motion: reduce)')
  // a phone has no Esc key: Find emote's × clears there (X1, 11-02)
  const touch = useMatchMedia('(pointer: coarse)')
  const [win, setWin] = useState<HubEmoteWindow>('all')
  const chips = useMemo(() => (data ? emoteMapChips(data) : []), [data])
  // n counts the clicks, so the resize each one causes glides (M1)
  const [tall, setTall] = useState<{ on: boolean; from: number; n: number }>({ on: false, from: 0, n: 0 })
  const [tallGlided, setTallGlided] = useState(0)
  const mapRef = useRef<HTMLDivElement>(null)
  const vpRef = useRef<HTMLDivElement>(null)
  const camRef = useRef<HTMLDivElement>(null)
  const readRef = useRef<HTMLSpanElement>(null)
  const miniBoxRef = useRef<HTMLElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [focusId, setFocusId] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const secRef = useRef<HTMLElement>(null)
  // The lock lets go the way the chart's bucket lock does (1 Dec): a click off the map and its lock panel (which may
  // sit in the side slot), or Esc outside a text field. One Esc unlocks one thing: a lock that already took it
  // (defaultPrevented) leaves this one.
  const locked = sel != null
  useEffect(() => {
    if (!locked) return undefined
    const stopClickOff = listenClickOff(
      (target) => Boolean(secRef.current?.contains(target) || lockSlot?.contains(target)),
      () => setSel(null),
    )
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if ((event.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      setSel(null)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      stopClickOff()
      document.removeEventListener('keydown', onKey)
    }
  }, [locked, lockSlot])
  const [on, setOn] = useState<{ id: string; el: HTMLElement } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  // A: the camera. The goal is where it is going (the handlers start from it); settled is where it last rested (the tiles' faces follow that)
  const goalRef = useRef<MapView>(MAP_VIEW_1X)
  const settledRef = useRef<MapView>(MAP_VIEW_1X)
  const [settled, setSettled] = useState<MapView>(MAP_VIEW_1X)
  const [edge, setEdge] = useState({ zoomed: false, max: false })
  const movingRef = useRef(false)
  const settleT = useRef<number | undefined>(undefined)
  const vpBox = useRef<DOMRect | null>(null)
  const [panning, setPanning] = useState(false)
  const drag = useRef<{ id: number; x: number; y: number; v: MapView; moved: boolean } | null>(null)
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<number | null>(null)
  const dragged = useRef(false)
  const selBefore = useRef<{ id: string | null; at: number } | null>(null)
  const anims = useRef<Animation[]>([])
  const fitsRef = useRef<ReadonlyMap<string, TileFit>>(NO_TILE_FITS)
  const [shown, setShown] = useState<MapShown | null>(null)

  const hourOk = Boolean(data?.paceOk)
  const heat = hourOk
  // a chip this answer no longer has (another page window) falls back to the whole answer
  const pressed: HubEmoteWindow = chips.some((c) => c.win === win) ? win : 'all'
  // the chip shows pressed in the click's own frame; the map's new layer (over a thousand fresh elements to style) follows in the next
  const mapWin = useDeferredValue(win)
  const view: HubEmoteWindow = chips.some((c) => c.win === mapWin) ? mapWin : 'all'
  // min-height: the map grows to fill a taller grid row
  const prefH = size.w ? emoteMapHeight(size.w, phone, tall.on, tall.from) : (phone ? 320 : 340)
  const W = size.w
  const VH = Math.max(0, size.h - LABEL_TOP)
  const dims = useRef({ W, VH })
  const reduceRef = useRef(reduce)
  useLayoutEffect(() => {
    dims.current = { W, VH }
    reduceRef.current = reduce
  })
  const zoomed = settled.k > 1 + 1e-3

  // M1: a new answer, window or size works out the next layout and how the map gets there
  let cur = shown
  if (!data) {
    if (cur) {
      cur = null
      setShown(null)
    }
  } else if (!cur || cur.data !== data || cur.win !== view || cur.W !== W || cur.H !== VH) {
    const glideResize = cur != null && (cur.W !== W || cur.H !== VH) && tall.n !== tallGlided
    cur = emoteMapNext(cur, data, view, W, VH, { reduce, glideResize })
    setShown(cur)
    if (glideResize) setTallGlided(tall.n)
  }
  const layers = cur?.layers ?? NO_LAYERS
  const goneTiles = cur?.gone ?? NO_TILES
  const layout: MapLayout | null = layers.length ? layers[layers.length - 1]!.layout : null

  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map) return undefined
    const read = () => setSize((prev) => {
      const w = Math.round(map.clientWidth)
      const h = Math.round(map.clientHeight)
      return prev.w === w && prev.h === h ? prev : { w, h }
    })
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    let raf = 0
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(read)
    })
    ro.observe(map)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [data != null])

  // a field label sits on its frame's top line only as far as the field goes: a narrow field drops the share, then the label
  const [labelFit, setLabelFit] = useState<Record<string, 'name' | 'none'>>({})
  const labelFamily = useRef<string | null>(null)
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || !layout) return undefined
    const measure = () => {
      // The labels' text is measured on a canvas in their own fonts (600 and 500 12px), so the fit never forces a layout
      // of the freshly styled map (S1, 11-19). Without a canvas it reads the DOM as before.
      labelFamily.current ??= getComputedStyle(map).getPropertyValue('--sp-font').trim() || '"Inter", system-ui, sans-serif'
      const next: Record<string, 'name' | 'none'> = {}
      for (const f of layout.fields) {
        if (f.h < 40) continue
        let name = measureTextWidth(String(f.name), `600 12px ${labelFamily.current}`)
        let share = measureTextWidth(String(f.share), `500 12px ${labelFamily.current}`)
        if (name == null || share == null) {
          const el = map.querySelector<HTMLElement>(`.hv5-em-fl[data-field="${cssEscape(String(f.field))}"]`)
          if (!el) continue
          name = el.querySelector('span')?.getBoundingClientRect().width ?? 0
          share = el.querySelector('b')?.getBoundingClientRect().width ?? 0
        }
        // 7 px pads, the dot and its 6 px gap, the name, a 6 px gap, the share; 10 px in from the field and 6 px short of its end
        const bare = 14 + (heat ? 0 : 13) + name
        const room = f.w - 16
        if (bare > room) next[f.field] = 'none'
        else if (bare + 6 + share > room) next[f.field] = 'name'
      }
      setLabelFit((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    measure()
    let live = true
    void document.fonts?.ready.then(() => { if (live) measure() })
    return () => { live = false }
  }, [layout, heat])
  const momentRows = useMemo(() => momentRowsV5(moments), [moments])
  const selAgg = sel ? data?.byId.get(sel) : undefined
  const selected = selAgg && data && emoteMapValue(selAgg, view, data) > 0 ? selAgg : null
  const spammed = useMemo(() => (selected ? emoteMomentRows(momentRows, selected) : []), [selected, momentRows])
  const spike = useMemo(() => (selected && data ? emoteSpike(data, selected, view) : null), [data, selected, view])
  // 2A: a picked game rings the emotes that led a live moment in it, from the moments the page already has; tile sizes
  // stay all of chat
  const gameRings = useMemo(() => {
    if (!game || !data) return null
    const ids = new Set<string>()
    for (const r of momentRows) {
      if (r.series !== 'emotes' || !r.topEmote || r.moment.category !== game) continue
      for (const a of data.byId.values()) if (isSameEmote(r.topEmote, a)) ids.add(a.id)
    }
    return ids
  }, [game, data, momentRows])
  // no ring anywhere: nothing dims, and the key says so
  const ringIds = gameRings && gameRings.size ? gameRings : null
  // 1A: a click that locks an emote brings the lock row into view when it sits off screen
  const lockScroll = useRef(false)
  useEffect(() => {
    if (!lockScroll.current || !selected || !lockSlot) return
    lockScroll.current = false
    const box = lockSlot.getBoundingClientRect()
    if (box.top > window.innerHeight - 120 || box.bottom < 72) lockSlot.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [selected, lockSlot, reduce])

  // A: once the camera rests, the tiles near the view take the face their size on screen allows, and 8 pictures move
  const fits = useMemo(
    () => (layout ? tileFits(layout.tiles, settled, W, VH, fitsRef.current) : NO_TILE_FITS),
    [layout, settled, W, VH],
  )
  useLayoutEffect(() => {
    fitsRef.current = fits
  }, [fits])
  const playing = useMemo(() => (layout ? playingTiles(layout.tiles, settled, W, VH, fits) : NO_IDS), [layout, settled, W, VH, fits])
  // 7TV has a still frame only for an animated emote: the hub's top list says which are
  const animatedKey = useMemo(() => animatedFlagsKey(topEmotes), [topEmotes])
  const animatedSet = useMemo(() => animatedFlagsFromKey(animatedKey), [animatedKey])

  const hide = useCallback(() => {
    window.clearTimeout(timer.current)
    setOn(null)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // a poll or a resize keeps the card on its emote while the emote is still drawn; a fade hands it to the same tile in the new layer
  useEffect(() => {
    if (!on) return
    if (!data?.byId.has(on.id)) {
      hide()
      return
    }
    if (on.el.isConnected && !on.el.closest('[data-out]')) return
    const el = camRef.current?.querySelector<HTMLElement>(`.hv5-em-ly:not([data-out]) > .hv5-em-t[data-eid="${cssEscape(on.id)}"]:not([data-out])`)
    if (el) setOn({ id: on.id, el })
    else hide()
  }, [cur, data, on, hide])
  useEffect(() => {
    if (!on) return undefined
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') hide() }
    const onScroll = () => { if (!mapRef.current?.contains(document.activeElement)) hide() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [on, hide])
  // the card waits for the camera to rest, then sits by its tile
  useLayoutEffect(() => {
    if (on && on.el.isConnected && cardRef.current && !movingRef.current) placeHubV5Card(cardRef.current, on.el, vpRef.current)
  }, [on, layout, settled])

  /* ---------- A: one camera, moved by CSS transitions; the readout, mini map and buttons follow it ---------- */
  const paintZoom = useCallback((v: MapView, ms: number) => {
    if (readRef.current) readRef.current.textContent = `${v.k.toFixed(1)}×`
    const box = miniBoxRef.current
    const { W: w, VH: h } = dims.current
    if (box && w > 0 && h > 0) {
      const tr = ms > 0 ? `left ${ms}ms ${CAM_EASE}, top ${ms}ms ${CAM_EASE}, width ${ms}ms ${CAM_EASE}, height ${ms}ms ${CAM_EASE}` : 'none'
      if (box.style.transition !== tr) box.style.transition = tr
      box.style.left = px((-v.tx / v.k / w) * MINI_W)
      box.style.top = px((-v.ty / v.k / w) * MINI_W)
      box.style.width = px(MINI_W / v.k)
      box.style.height = px((MINI_W * h) / w / v.k)
    }
    const z = v.k > 1 + 1e-3
    const max = v.k >= EMOTE_ZOOM_MAX - 1e-3
    setEdge((prev) => (prev.zoomed === z && prev.max === max ? prev : { zoomed: z, max }))
  }, [])
  const settleCam = useCallback(() => {
    movingRef.current = false
    vpBox.current = null
    if (camRef.current) camRef.current.style.willChange = ''
    mapRef.current?.removeAttribute('data-moving')
    settledRef.current = goalRef.current
    setSettled(goalRef.current)
  }, [])
  /**
   * Retargets the camera's transition: the compositor runs it, so nothing
   * re-renders while it moves (a transform written every frame from script
   * rebuilt the layer list each frame: about 13 fps at 4× CPU).
   */
  const moveCam = useCallback((to: MapView, ms: number) => {
    const { W: w, VH: h } = dims.current
    const goal = clampMapView(to, w, h)
    goalRef.current = goal
    const cam = camRef.current
    if (!cam) return
    if (!movingRef.current) {
      movingRef.current = true
      mapRef.current?.setAttribute('data-moving', '')
      cam.style.willChange = 'transform'
      if (cardRef.current) cardRef.current.style.visibility = 'hidden'
    }
    const quick = reduceRef.current || ms <= 1
    const tr = quick ? 'transform 1ms linear' : `transform ${ms}ms ${CAM_EASE}`
    if (cam.style.transition !== tr) cam.style.transition = tr
    cam.style.transform = camTransform(goal)
    paintZoom(goal, quick ? 0 : ms)
    window.clearTimeout(settleT.current)
    // a drag rests when the pointer lets go
    if (!drag.current?.moved) settleT.current = window.setTimeout(settleCam, (quick ? 1 : ms) + SETTLE_MS)
  }, [paintZoom, settleCam])
  /** Straight back to the whole map, with no glide. */
  const jumpCam = useCallback(() => {
    window.clearTimeout(settleT.current)
    movingRef.current = false
    vpBox.current = null
    goalRef.current = MAP_VIEW_1X
    settledRef.current = MAP_VIEW_1X
    const cam = camRef.current
    if (cam) {
      cam.style.transition = ''
      cam.style.willChange = ''
      cam.style.transform = 'none'
    }
    mapRef.current?.removeAttribute('data-moving')
    paintZoom(MAP_VIEW_1X, 0)
    setSettled(MAP_VIEW_1X)
  }, [paintZoom])
  useEffect(() => () => {
    window.clearTimeout(settleT.current)
    for (const a of anims.current) a.cancel()
  }, [])
  // a new size or window lays the map out again: start from the whole map
  const hasMap = data != null
  useLayoutEffect(() => {
    jumpCam()
  }, [W, VH, view, hasMap, jumpCam])

  // M1: glide what moved, fade what went, and hand focus from a layer that fades out to the new one
  const tid = cur?.tid ?? 0
  useLayoutEffect(() => {
    for (const a of anims.current) a.cancel()
    anims.current = []
    const s = shown
    const cam = camRef.current
    if (!s || !cam || s.tid !== tid) return undefined
    const timers: number[] = []
    const liveLayer = s.layers[s.layers.length - 1]!
    if (s.move === 'glide' && s.from) {
      const { W: w, VH: h } = dims.current
      anims.current = glideLayer(cam, s.from, liveLayer, goalRef.current, 1 / settledRef.current.k, w, h)
    }
    if (s.gone.length) timers.push(window.setTimeout(() => setShown((p) => (p && p.tid === s.tid ? { ...p, gone: [] } : p)), GONE_MS))
    if (s.layers.length > 1) {
      // the layer fading out is already aria-hidden, out of the tab order and lets pointers through; inert would restyle all of it inside the click
      const active = document.activeElement
      for (const ly of cam.querySelectorAll<HTMLElement>('.hv5-em-ly[data-out]')) {
        if (active instanceof HTMLElement && ly.contains(active)) {
          const id = active.dataset.eid
          const next = (id ? cam.querySelector<HTMLElement>(`.hv5-em-ly:not([data-out]) > .hv5-em-t[data-eid="${cssEscape(id)}"]:not([data-out])`) : null)
            ?? cam.querySelector<HTMLElement>('.hv5-em-ly:not([data-out]) > .hv5-em-t[tabindex="0"]')
          next?.focus({ preventScroll: true })
        }
      }
      timers.push(window.setTimeout(() => setShown((p) => (p ? { ...p, layers: p.layers.filter((l) => !l.out) } : p)), FADE_MS))
    }
    return () => {
      for (const t of timers) window.clearTimeout(t)
    }
  }, [tid])

  const flyTo = (f: MapField) => {
    hide()
    moveCam(fieldMapView(f, W, VH), FLY_MS)
  }
  const zoomBy = (factor: number) => {
    hide()
    const v = goalRef.current
    moveCam(zoomMapAt(v, W / 2, VH / 2, v.k * factor, W, VH), BUTTON_MS)
  }
  const resetZoom = () => {
    hide()
    moveCam(MAP_VIEW_1X, FLY_MS)
  }
  /** A pointer's place in the view (the tiles' box, under the label strip); the box is read once a gesture. */
  const vpPoint = useCallback((x: number, y: number): [number, number] => {
    if (!movingRef.current || !vpBox.current) vpBox.current = vpRef.current?.getBoundingClientRect() ?? null
    const r = vpBox.current
    return r ? [x - r.left, y - r.top] : [0, 0]
  }, [])
  /** Where the camera is mid-glide: a drag that starts then takes it from there. */
  const liveView = (): MapView => {
    const cam = camRef.current
    if (!cam || typeof DOMMatrixReadOnly !== 'function') return goalRef.current
    const s = getComputedStyle(cam).transform
    if (!s || s === 'none') return MAP_VIEW_1X
    const m = new DOMMatrixReadOnly(s)
    return { k: m.a, tx: m.e, ty: m.f }
  }
  // the wheel zooms anywhere over the map; at either end of the range it goes back to the page
  useEffect(() => {
    const map = mapRef.current
    if (!map) return undefined
    const onWheel = (event: WheelEvent) => {
      const { W: w, VH: h } = dims.current
      const v = goalRef.current
      if (!event.cancelable || !w || !h || !event.deltaY || (event.deltaY < 0 ? v.k >= EMOTE_ZOOM_MAX - 1e-3 : v.k <= 1 + 1e-3)) {
        vpBox.current = null
        return
      }
      event.preventDefault()
      hide()
      const [x, y] = vpPoint(event.clientX, event.clientY)
      const dy = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * h : event.deltaY
      moveCam(zoomMapAt(v, x, y, v.k * Math.exp(-dy * 0.0022), w, h), WHEEL_MS)
    }
    map.addEventListener('wheel', onWheel, { passive: false })
    return () => map.removeEventListener('wheel', onWheel)
  }, [hasMap, hide, moveCam, vpPoint])
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragged.current = false
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (event.target instanceof Element && event.target.closest('.hv5-em-fl')) return
    if (event.pointerType === 'touch') {
      fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (fingers.current.size === 2) {
        const [p, q] = [...fingers.current.values()]
        pinch.current = Math.hypot(p!.x - q!.x, p!.y - q!.y)
        drag.current = null
        return
      }
    }
    // at 1× a drag is no pan, so a finger still scrolls the page
    if (goalRef.current.k <= 1 + 1e-3) return
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, v: goalRef.current, moved: false }
  }
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (fingers.current.has(event.pointerId)) fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinch.current != null && fingers.current.size === 2) {
      const [p, q] = [...fingers.current.values()]
      const d = Math.hypot(p!.x - q!.x, p!.y - q!.y)
      if (pinch.current > 0 && d > 0) {
        const [x, y] = vpPoint((p!.x + q!.x) / 2, (p!.y + q!.y) / 2)
        const v = goalRef.current
        hide()
        moveCam(zoomMapAt(v, x, y, v.k * (d / pinch.current), W, VH), 1)
      }
      pinch.current = d
      dragged.current = true
      return
    }
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    if (!d.moved) {
      if (Math.hypot(event.clientX - d.x, event.clientY - d.y) < 4) return
      d.moved = true
      dragged.current = true
      mapRef.current?.setPointerCapture(event.pointerId)
      hide()
      setPanning(true)
      // mid-glide, the pan starts where the camera is, not where it was going
      if (movingRef.current) {
        d.v = liveView()
        d.x = event.clientX
        d.y = event.clientY
      }
    }
    moveCam({ k: d.v.k, tx: d.v.tx + event.clientX - d.x, ty: d.v.ty + event.clientY - d.y }, 1)
  }
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    fingers.current.delete(event.pointerId)
    if (fingers.current.size < 2) pinch.current = null
    if (drag.current?.id === event.pointerId) {
      const moved = drag.current.moved
      drag.current = null
      setPanning(false)
      if (moved) {
        window.clearTimeout(settleT.current)
        settleT.current = window.setTimeout(settleCam, SETTLE_MS)
      }
    }
  }
  // a drag or a pinch ends without a click on the tile under it
  const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!dragged.current) return
    dragged.current = false
    event.stopPropagation()
    event.preventDefault()
  }
  const select = (id: string) => {
    lockScroll.current = true
    setSel((prev) => (prev === id ? null : id))
  }
  // one click handler for every tile
  const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>('button.hv5-em-t') : null
    const id = el?.dataset.eid
    if (!el || !id || el.closest('[data-out]') || event.detail > 1) return
    selBefore.current = { id: sel, at: event.timeStamp }
    select(id)
  }
  // a double-click zooms 3× at the point, or back out; its two clicks leave the selection as it was
  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('.hv5-em-fl')) return
    const before = selBefore.current
    if (before && event.timeStamp - before.at < 800) setSel(before.id)
    selBefore.current = null
    hide()
    const v = goalRef.current
    if (v.k > 1.01) {
      moveCam(MAP_VIEW_1X, FLY_MS)
      return
    }
    const [x, y] = vpPoint(event.clientX, event.clientY)
    moveCam(zoomMapAt(v, x, y, 3, W, VH), FLY_MS)
  }

  const itemOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('.hv5-em-t') : null)
  const onPointerOver = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' || drag.current?.moved || movingRef.current) return
    const el = itemOf(event.target)
    if (!el || el === on?.el || el.closest('[data-out]')) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (el.isConnected) setOn({ id: el.dataset.eid!, el })
    }, on ? 0 : 90)
  }
  // touch fires a leave after every tap
  const onPointerLeave = (event: ReactPointerEvent<HTMLDivElement>) => { if (event.pointerType !== 'touch') hide() }
  const tiles = layout?.tiles ?? NO_TILES
  /** Zoomed in, the keyboard brings its tile into view. */
  const showTile = (t: MapTile) => {
    const to = mapViewShowing(goalRef.current, t, W, VH)
    if (to !== goalRef.current) moveCam(to, 1)
  }
  const onFocus = (event: ReactFocusEvent<HTMLDivElement>) => {
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>('button.hv5-em-t') : null
    if (!el || !isFocusVisible(el)) return
    const t = tiles.find((x) => x.a.id === el.dataset.eid)
    if (t) showTile(t)
    setOn({ id: el.dataset.eid!, el })
  }
  const onBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    if (!(event.relatedTarget instanceof Node) || !mapRef.current?.contains(event.relatedTarget)) hide()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>('button.hv5-em-t') : null
    if (!el) return
    const from = tiles.find((t) => t.a.id === el.dataset.eid)
    if (!from) return
    const dir = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, [number, number]>)[event.key]
    let next: MapTile | null = null
    if (dir) next = nearestTile(tiles, from, dir[0], dir[1])
    else if (event.key === 'Home') next = tiles[0] ?? null
    else if (event.key === 'End') next = tiles[tiles.length - 1] ?? null
    else return
    event.preventDefault()
    if (!next) return
    const target = camRef.current?.querySelector<HTMLElement>(`.hv5-em-ly:not([data-out]) > button.hv5-em-t[data-eid="${cssEscape(next.a.id)}"]:not([data-out])`)
    if (!target) return
    setFocusId(next.a.id)
    showTile(next)
    // the view moves itself; the browser must not scroll the clipped map
    target.focus({ preventScroll: true })
  }

  /* ---------- Find emote (3A, 11-02): typing highlights an emote and flies to it; Esc or the × clears ---------- */
  const [findText, setFindText] = useState('')
  // `from`: the window the search key widened from (E1); `win`: the window the match was found in
  const [found, setFound] = useState<{ id: string; n: number; from?: HubEmoteWindow; win: HubEmoteWindow } | null>(null)
  // 'wider': not in this window, but in the whole answer
  const [findMiss, setFindMiss] = useState<'nowhere' | 'wider' | null>(null)
  const findRef = useRef<HTMLInputElement>(null)
  const flyFound = useRef<string | null>(null)
  /**
   * The best match in this window; `pick` (Enter, the search key, the hub search) also selects it. A window that misses
   * widens to the whole answer only on a pick (E1, 11-02: its chip then switches); typing just says the whole answer has it.
   */
  const runFind = (text: string, pick: boolean): boolean => {
    if (!data) return false
    let hit = findMapEmote(layout?.ranked ?? [], text)?.a ?? null
    let from: HubEmoteWindow | undefined
    let wider = false
    if (!hit && view !== 'all') {
      const wide = findMapEmote(data.emotes.map((a) => ({ a, v: emoteMapValue(a, 'all', data) })).filter((x) => x.v > 0), text)?.a ?? null
      if (wide && pick) {
        hit = wide
        from = view
        setWin('all')
      } else wider = Boolean(wide)
    }
    setFindMiss(hit ? null : wider ? 'wider' : 'nowhere')
    if (!hit) {
      if (found) {
        setFound(null)
        moveCam(MAP_VIEW_1X, FLY_MS)
      }
      return false
    }
    const id = hit.id
    hide()
    flyFound.current = id
    setFound((prev) => ({ id, n: (prev?.n ?? 0) + 1, from, win: from !== undefined ? 'all' : view }))
    if (pick) setSel(id)
    return true
  }
  const clearFind = () => {
    setFindText('')
    setFindMiss(null)
    if (found) {
      setFound(null)
      moveCam(MAP_VIEW_1X, FLY_MS)
    }
  }
  // once the found emote has its tile (a switched window lays out first), the camera flies to it
  useEffect(() => {
    const id = flyFound.current
    if (!id || !layout) return
    const t = layout.tiles.find((x) => x.a.id === id)
    if (!t) return
    flyFound.current = null
    moveCam(tileMapView(t, W, VH), FLY_MS)
  }, [found, layout, W, VH, moveCam])
  // a chip that changes the window asks again, so neither a 'not in this window' line nor a match outlives the window
  // it names (E1; a 24h match kept its line after a tap back to 30m on real phones, 11-03)
  const missView = useRef(view)
  useEffect(() => {
    if (missView.current === view) return
    missView.current = view
    if (findMiss !== 'wider' && (!found || found.win === view)) return
    if (findText.trim().length >= 2) runFind(findText, false)
    else if (found) {
      setFound(null)
      moveCam(MAP_VIEW_1X, FLY_MS)
    }
  }, [view, layout])
  // the hub search's pick: fill the box, select the emote and bring the map into view, once per request
  const askedFind = useRef(0)
  useEffect(() => {
    if (!findRequest || findRequest.n === askedFind.current || !data || !layout) return
    askedFind.current = findRequest.n
    setFindText(findRequest.name)
    runFind(findRequest.name, true)
    mapRef.current?.closest('section')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  }, [findRequest, data, layout])
  const foundAgg = found ? data?.byId.get(found.id) : undefined
  const wideLabel = chips.find((c) => c.win === 'all')?.label ?? data?.windowLabel ?? ''
  const findLine = !data
    ? ''
    : findMiss === 'wider'
      ? `Not in the ${emoteWindowWords(data, view)}. ${touch ? 'Search' : 'Press Enter'} to look in ${wideLabel}.`
      : findMiss
        ? `No emote matches “${findText.trim()}” here.${touch ? '' : ' Esc clears.'}`
        : foundAgg
          ? found?.from !== undefined
            ? `${foundAgg.e.name} is marked on the map (${wideLabel}; not in the ${emoteWindowWords(data, found.from)}).`
            : `${foundAgg.e.name} is marked on the map.`
          : ''

  const tabId = layout && tiles.some((t) => t.a.id === focusId) ? focusId : tiles[0]?.a.id ?? null
  const onAgg = on ? data?.byId.get(on.id) : undefined
  const meta = data && layout ? emoteMapMeta(data, layout, view, historyBehind) : ''
  const windowWords = data ? emoteWindowWords(data, view) : 'last 24 h'
  const shareOf = (v: number) => emoteSharePct(layout && layout.total > 0 ? (v / layout.total) * 100 : 0)
  const slot = (data?.bucketMinutes ?? 0) * 60_000
  const busiest = data && spike && spike.peak >= 0 ? emoteIntervalLabel(data, view, spike.peakT) : null
  // the timeline ends at the last closed interval: "now" only while that is recent, as on a saved copy it is not
  const fresh = data ? nowMs - data.t1 <= 2 * slot + 60_000 : false
  // 2A: with a game picked, the live moments the lock lists are that game's
  const spammedShown = game ? spammed.filter((r) => r.moment.category === game) : spammed
  // the locked emote's view: under the map, or (1A) in the page's lock row across both columns
  const lockView = selected && data && spike ? (
    <>
      {/* 4A (11-22): its picture, name and provider, its uses and share, and a clear that never wraps */}
      <div className="hv5-el-h hv5-el-lk">
        <span className="hv5-el-pic"><EmotePic a={selected} size={32} /></span>
        <span className="hv5-el-ti"><b>{selected.e.name}</b><span>{providerName(selected.prov)} emote</span></span>
        <span className="hv5-el-facts">
          Used {formatHubInt(emoteMapValue(selected, view, data))} times in the {windowWords}. That’s {shareOf(emoteMapValue(selected, view, data))} of all emote uses on the map.
        </span>
        <button type="button" className="hv5-el-clear" title="Clear" onClick={() => setSel(null)}><span className="hv5-vh">Clear</span><HubV5Icon name="x" /></button>
      </div>
      {hourOk ? (() => {
        const c = emoteChange(selected, data.windowLabel)
        // L1: the chip in words ("↘ 45% below its usual pace this hour"); the map's rows keep "↘ −45%"
        const pct = Math.abs(Math.round((selected.pace - 1) * 100))
        const said = !selected.c1h || selected.isNew ? c.text : c.dir === 'up' ? `↗ ${pct}% above` : c.dir === 'dn' ? `↘ ${pct}% below` : '→ about'
        const tail = !selected.c1h ? 'no top 10 in the last hour' : selected.isNew ? 'this hour: no top 10 before it' : 'its usual pace this hour'
        return <p className="hv5-el-pc"><Chg c={{ ...c, text: said }} hidden /><span aria-hidden="true">{tail}</span><span className="hv5-vh">{`Last hour: ${c.words}.`}</span></p>
      })() : null}
      <LockBody
        key={`${selected.id}|${view}|${spike.peakT}`}
        a={selected}
        spike={spike}
        data={data}
        view={view}
        windowWords={windowWords}
        busiest={busiest}
        fresh={fresh}
        intervalWindow={intervalWindow}
        behind={Boolean(historyBehind)}
        avatars={avatars}
        game={game}
        wide={Boolean(lockSlot)}
        after={(
          <>
            {/* the live moments it led stay, under the streams, when there are any (C1) */}
            {spammedShown.length ? (
              <>
                <p className="hv5-el-sub hv5-es-live">Where {selected.e.name} led chat on streams live now{game ? ` in ${game}` : ''} · × is emotes against the 15 minutes before</p>
                <ol className={`hv5-el-cols${spammedShown.length <= 5 ? ' hv5-el-one' : ''}`} key={`m|${selected.id}`}>
                  {spammedShown.map((r, i) => (
                    <li key={r.key} style={{ animationDelay: `${i * 18}ms` }}>
                      <Link to={r.href} state={{ from: 'hub' }} className="hv5-el-r">
                        <span className="hv5-el-i" aria-hidden="true">{i + 1}</span>
                        <HubV5Avatar login={r.login} name={r.displayName} src={r.moment.profileImageUrl || avatars?.get(r.login)} size={24} />
                        <span className="hv5-el-n" aria-hidden="true">{r.displayName}<small>{r.moment.category || 'No category'}</small></span>
                        {'x' in r.cmp ? <span className="hv5-el-v hv5-el-x" aria-hidden="true">{formatHubMultiplier(r.cmp.x)}</span> : <span className="hv5-el-v" title={r.cmp.long} aria-hidden="true">{r.cmp.why}</span>}
                        <span className="hv5-el-v" aria-hidden="true">{r.at != null ? feedAgo(r.at, nowMs) : ''}</span>
                        {/* What screen readers hear: the visible parts are hidden from them, so the name never disagrees with them (WCAG 2.5.3). */}
                        <span className="hv5-vh">{momentRowAria(r)}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
            <div className="hv5-el-foot"><Link to="/analytics/moments">Open in Moments →</Link></div>
          </>
        )}
      />
    </>
  ) : null

  return (
    <section ref={secRef} id="emotes" className="hv5-sec hv5-emotes" aria-labelledby={H_ID} aria-busy={loading || undefined}>
      <div className="hv5-rh hv5-em-rh">
        <h2 id={H_ID}>Emote map</h2>
        {data ? <HubToggletip tip={emoteMapTip(data)} label="About the emote map" /> : null}
        {data ? (
          <span className="hv5-end">
            <label className="hv5-field hv5-em-find">
              <HubV5Icon name="search" />
              <input
                ref={findRef}
                type="search"
                value={findText}
                placeholder="Find emote"
                aria-label="Find emote on the map"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                onChange={(event) => {
                  const next = event.target.value
                  setFindText(next)
                  if (next.trim().length >= 2) runFind(next, false)
                  else if (found || findMiss) {
                    setFindMiss(null)
                    if (found) {
                      setFound(null)
                      moveCam(MAP_VIEW_1X, FLY_MS)
                    }
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    runFind(findText, true)
                  } else if (event.key === 'Escape' && (findText || found)) {
                    event.preventDefault()
                    event.stopPropagation()
                    clearFind()
                  }
                }}
              />
              {findText || found ? (
                <button
                  className="hv5-ib hv5-em-fx"
                  type="button"
                  aria-label="Clear emote search"
                  onClick={() => {
                    clearFind()
                    resetZoom()
                    findRef.current?.focus()
                  }}
                >
                  <HubV5Icon name="x" />
                </button>
              ) : null}
            </label>
            <span className="hv5-em-zoom" role="group" aria-label="Map zoom">
              {/* written as the camera moves, never by a render (A) */}
              <span ref={readRef} className="hv5-em-zr">1.0×</span>
              <button type="button" className="hv5-em-zb" aria-label="Zoom out" disabled={!edge.zoomed} onClick={() => zoomBy(1 / 1.6)}>−</button>
              <button type="button" className="hv5-em-zb" aria-label="Zoom in" disabled={edge.max} onClick={() => zoomBy(1.6)}>+</button>
              <button type="button" className="hv5-em-zb" disabled={!edge.zoomed} onClick={resetZoom}>Reset</button>
            </span>
            {chips.length ? (
              <span className="hv5-seg" role="group" aria-label="Emote map window">
                {chips.map((c) => (
                  <button key={String(c.win)} type="button" aria-pressed={pressed === c.win} onClick={() => { hide(); setWin(c.win) }}>{c.label}</button>
                ))}
              </span>
            ) : null}
          </span>
        ) : null}
        {data ? <span className="hv5-meta hv5-em-meta" id={META_ID}>{meta}</span> : null}
        {data ? (
          <span className={findMiss ? 'hv5-meta hv5-em-fmsg' : 'hv5-vh'} role="status">
            {findLine}
          </span>
        ) : null}
      </div>
      {data ? (
        <>
          <div
            ref={mapRef}
            className={`hv5-em-map${panning ? ' hv5-em-pan' : ''}`}
            role="group"
            aria-labelledby={`${H_ID} ${META_ID}`}
            aria-describedby={HELP_ID}
            data-heat={heat || undefined}
            data-zoomed={zoomed || undefined}
            // at 1× one finger scrolls the page and two pinch the map; zoomed in, one finger pans
            style={{ '--em-h': `${prefH}px`, touchAction: edge.zoomed ? 'none' : 'pan-x pan-y' } as CSSProperties}
            onPointerOver={onPointerOver}
            onPointerLeave={onPointerLeave}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onClickCapture={onClickCapture}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          >
            {/* each field's name on its frame's top line, at 1×; a click flies into the field */}
            {layout?.fields.filter((f) => f.h >= 40).map((f) => (
              <button
                key={`fl:${f.field}`}
                type="button"
                className="hv5-em-fl"
                data-field={f.field}
                data-fit={labelFit[f.field]}
                style={{ left: px(f.x + 10), top: px(LABEL_TOP + f.y - 9) }}
                tabIndex={zoomed || labelFit[f.field] === 'none' ? -1 : 0}
                aria-hidden={zoomed || labelFit[f.field] === 'none' || undefined}
                aria-label={`Zoom into ${f.name}, ${f.share} of uses`}
                onClick={() => flyTo(f)}
              >
                {heat ? null : <i aria-hidden="true" />}<span>{f.name}</span>{' '}<b>{f.share}</b>
              </button>
            ))}
            <div ref={vpRef} className="hv5-em-vp" style={{ top: LABEL_TOP }}>
              <div ref={camRef} className="hv5-em-cam" style={{ width: W, height: VH, '--iz': String(1 / settled.k) } as CSSProperties}>
                {layers.map((l, i) => {
                  const live = i === layers.length - 1
                  return (
                    <TileLayer
                      key={l.gen}
                      gen={l.gen}
                      layout={l.layout}
                      gone={live ? goneTiles : NO_TILES}
                      out={Boolean(l.out)}
                      fits={live ? fits : NO_TILE_FITS}
                      playing={live ? playing : NO_IDS}
                      hoverId={live ? on?.id ?? null : null}
                      tabId={live ? tabId : null}
                      selId={live ? selected?.id ?? null : null}
                      foundId={live ? found?.id ?? null : null}
                      ringIds={live ? ringIds : null}
                      heat={heat}
                      animatedSet={animatedSet}
                      words={windowWords}
                      hourOk={hourOk}
                      windowLabel={data.windowLabel}
                    />
                  )
                })}
              </div>
            </div>
            {layout && W > 0 && VH > 0 ? (
              <div className="hv5-em-mini" aria-hidden="true" data-on={edge.zoomed || undefined} style={{ height: px((MINI_W * VH) / W) }}>
                {layout.fields.map((f) => (
                  <i key={f.field} style={{ left: px((f.x / W) * MINI_W), top: px((f.y / W) * MINI_W), width: px((f.w / W) * MINI_W), height: px((f.h / W) * MINI_W) }} />
                ))}
                {/* where the view is: written as the camera moves (A) */}
                <b ref={miniBoxRef} />
              </div>
            ) : null}
          </div>
          <p className="hv5-vh" id={HELP_ID}>Arrow keys move between emotes. Enter selects one and shows its busiest interval and the streams behind it.</p>
          <div className="hv5-em-foot">
            {heat ? (
              <span className="hv5-em-heat">
                Cooling<b aria-hidden="true" />Taking off<span>last hour vs its {data.windowLabel} pace</span>
              </span>
            ) : null}
            <span className="hv5-em-lg">
              {layout?.fields.map((f) => (
                <button key={f.field} type="button" data-field={f.field} aria-label={`Zoom into ${f.name}, ${f.share} of uses`} onClick={() => flyTo(f)}>
                  {heat ? null : <i aria-hidden="true" />}{f.name}{' '}<b>{f.share}</b>
                </button>
              ))}
            </span>
            <button
              type="button"
              className="hv5-qb hv5-em-tall"
              aria-expanded={tall.on}
              onClick={() => {
                hide()
                setTall((prev) => ({ on: !prev.on, from: prev.on ? 0 : Math.round(mapRef.current?.clientHeight ?? 0), n: prev.n + 1 }))
              }}
            >
              {tall.on ? 'Shorter map' : 'Taller map'}
            </button>
          </div>
          {game ? (
            <p className="hv5-em-ring" role="status">
              {ringIds ? <span><i aria-hidden="true" />Ringed: led a live moment in {game} now</span> : <span>No emote leads a live moment in {game} now</span>}
              <span>sizes are still all of chat</span>
            </p>
          ) : null}
          <div className="hv5-el">
            {selected && !lockSlot ? (
              lockView
            ) : (
              <>
                <div className="hv5-el-h">
                  <b>Most used</b>
                  <span>share of uses, {windowWords}{hourOk ? ` · ↗↘ last hour vs its ${data.windowLabel} pace` : ''}</span>
                </div>
                <ol className="hv5-el-cols" key={`t|${view}`}>
                  {(layout?.ranked ?? []).slice(0, 10).map((x, i) => (
                    <li key={x.a.id} style={{ animationDelay: `${i * 18}ms` }}>
                      <button
                        type="button"
                        className={hourOk ? 'hv5-el-r hv5-el-pace' : 'hv5-el-r'}
                        aria-pressed={lockSlot ? selected?.id === x.a.id : undefined}
                        onClick={() => select(x.a.id)}
                      >
                        <span className="hv5-el-i" aria-hidden="true">{i + 1}</span>
                        <span className="hv5-el-im" aria-hidden="true"><EmotePic a={x.a} size={24} /></span>
                        <span className="hv5-el-n" aria-hidden="true">{x.a.e.name}<small>{providerName(x.a.prov)}</small></span>
                        <span className="hv5-el-v" aria-hidden="true">{shareOf(x.v)}</span>
                        {hourOk ? <Chg c={emoteChange(x.a, data.windowLabel)} hidden /> : <span />}
                        {/* What screen readers hear: the visible parts are hidden from them, so the name never disagrees with them (WCAG 2.5.3). */}
                        <span className="hv5-vh">{`#${i + 1} ${x.a.e.name}, ${providerName(x.a.prov)}, ${shareOf(x.v)} of uses${hourOk ? `, ${emoteChange(x.a, data.windowLabel).words}` : ''}. Shows its busiest interval and the streams behind it.`}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </div>
          {selected && lockSlot ? createPortal(
            <section className="hv5-lk" aria-label={`${selected.e.name}, locked`}>
              <div className="hv5-el hv5-lk-wide">{lockView}</div>
            </section>,
            lockSlot,
          ) : null}
          {onAgg && layout && typeof document !== 'undefined'
            ? createPortal(
              <div ref={cardRef} className="hub-d3-layer hv5-layer hv5-em-card hv5-emc" aria-hidden="true" style={{ left: 0, top: 0, visibility: 'hidden' }}>
                <EmoteCard a={onAgg} data={data} win={view} total={layout.total} />
              </div>,
              document.body,
            )
            : null}
        </>
      ) : loading ? (
        <div className="hv5-em-map hv5-em-skel" aria-hidden="true" />
      ) : (
        <p className="hv5-none">{unavailable ? 'Unavailable right now.' : 'No emote counts in this window yet.'}</p>
      )}
    </section>
  )
}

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
 * pace as a change chip. A click on a tile or a row selects the emote (1C + G1,
 * emote lock board, 7 Dec): the list turns into the window as thin rows of real
 * time, a cell per interval tinted by the emote, with its honesty marks, beside
 * its top games and chat languages (one public read per window, cached); the
 * chats behind it are one link away in Moments. Hover (or focus) shows an emote's numbers;
 * arrow keys move to the nearest tile, Home and End to the ends, with one tab
 * stop. The window chips (W1, 10-30 board) re-cut the tiles from the same
 * answer; Taller map gives 1.8 times the height.
 */
import { memo, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent as ReactFocusEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { listenClickOff } from '../../../../lib/clickOff'
import { sanitizeEmoteImageUrl } from '../../../../lib/emoteAssetUrl'
import { findHubEmoteWhere, loadHubEmoteWhere, readHubEmoteWhere, type PublicHubEmoteWhere } from '../../../../lib/hubEmoteWhere'
import type { HubApiWindow } from '../../../../lib/hubWindows'
import { measureTextWidth } from '../../../../lib/textWidth'
import type { HubActivityPoint, HubEmote, HubLivePulseMoment } from '../../../../lib/publicHub'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import { HubToggletip } from '../d3/HubToggletip'
import { HubV5Icon } from './HubV5Icon'
import { GameArt } from './HubV5Rack'
import {
  EMOTE_CHANGE_UNKNOWN,
  EMOTE_PROVIDERS,
  EMOTE_ZOOM_MAX,
  MAP_VIEW_1X,
  NO_TILE_FITS,
  clampMapView,
  dayCellLevel,
  dayGridAt,
  dayGridCellAt,
  dayGridDuration,
  dayGridGapRun,
  dayRowSpan,
  emoteChange,
  emoteCountedNote,
  emoteDayGrid,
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
  emoteVariant,
  emoteSharePct,
  emoteTintFromPixels,
  emoteTintRamp,
  emotePerMinute,
  emoteCutKey,
  splitFieldOf,
  emoteFieldName,
  emoteProviderTotals,
  emoteWindowKey,
  emoteWindowThe,
  emoteWindowWords,
  fieldMapView,
  findMapEmote,
  foldFace,
  foldWhat,
  foldsOpen,
  isEmoteRange,
  isSameEmote,
  sameEmoteWindow,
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
  type DayCell,
  type DayGrid,
  type EmoteChange,
  type EmoteField,
  type EmoteMapCut,
  type EmoteMapRange,
  type FoldFace,
  type HubEmoteAgg,
  type HubEmoteMapData,
  type HubEmoteWindow,
  type MapField,
  type MapFold,
  type MapLayer,
  type MapLayout,
  type MapShown,
  type MapTile,
  type MapView,
  type Rect,
  type TileFit,
} from './hubV5EmoteMapModel'
import { PROVIDER_NOT_COUNTED } from './hubV5EmoteProvidersModel'
import { formatHubInt, hubClock, momentRowsV5 } from './hubV5Model'
import { isFocusVisible, placeHubV5Card } from './hubV5HoverCard'

const H_ID = 'hv5-te-h'
const META_ID = 'hv5-em-meta'
const HELP_ID = 'hv5-em-help'
/** Most used shows this many; the Emotes page can list them all. */
const LIST_ROWS = 10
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
  // data-unk: P5's "—" (too little history) is a plain mark, not a chip, as on the ★ board
  return <span className="hv5-chg" data-dir={c.dir} data-unk={c.text === EMOTE_CHANGE_UNKNOWN || undefined} title={c.words} aria-hidden={hidden || undefined}>{c.text}</span>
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
  /** "in the last 24 h"; "in 3:00–4:00 PM" for a range. */
  inWords: string
  /** "of counted uses"; "of all counted uses" while one provider is shown alone. */
  shareWords: string
  hourOk: boolean
  windowLabel: string
  /** The window's closed intervals: a change under call 40's rule says too little history (P5). */
  intervals: number
  /** Frames a re-flow dropped: they fade where they were. */
  goneFields?: readonly MapField[]
  /** P3: the folds whose emotes are drawn (foldsOpen); a shut fold is its "+N more" tile. */
  open: ReadonlySet<string>
  /** P3: what each shut fold shows at its size on screen. */
  foldFaces: ReadonlyMap<string, FoldFace>
  /** "tap to zoom" on a phone, else "click to zoom". */
  foldHint: string
}

/** A tile's or a "+N more" tile's id in the map's tab order and arrow keys. */
const foldNav = (key: string) => `fold:${key}`
/** A stop for the map's arrow keys: a tile drawn, or a shut "+N more" tile. */
type NavItem = MapTile | MapFold
const navIdOf = (n: NavItem) => ('a' in n ? n.a.id : foldNav(n.key))

/**
 * One layout's frames and tiles. A layer that fades out keeps what it showed,
 * since the live map's faces and pictures are for the new layout.
 * P3: a shut fold is one "+N more" button and its emotes are not built; an
 * open one is a dashed frame under its emotes' tiles.
 */
const TileLayer = memo(function TileLayer(props: TileLayerProps) {
  const kept = useRef(props)
  if (!props.out) kept.current = props
  const { gen, layout, gone, fits, playing, hoverId, tabId, selId, foundId, ringIds, heat, animatedSet, inWords, shareWords, hourOk, windowLabel, intervals, goneFields, open, foldFaces, foldHint } = props.out ? kept.current : props
  const out = props.out
  const labels = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of [...layout.tiles, ...gone]) {
      const a = t.a
      m.set(a.id, `#${t.rank} ${a.e.name}, ${providerName(a.prov)}, ${formatHubInt(t.v)} counted uses ${inWords}, ${t.share} ${shareWords}${hourOk ? `, ${emoteChange(a, windowLabel, intervals).words}` : ''}.`)
    }
    for (const f of layout.folds) m.set(foldNav(f.key), `${formatHubInt(f.n)} more ${foldWhat(f.field)}, ${formatHubInt(f.v)} counted uses ${inWords}, ${f.share} ${shareWords}. Zooms in to show them.`)
    return m
  }, [layout, gone, inWords, shareWords, hourOk, windowLabel, intervals])
  const drawn = (t: MapTile) => !t.in || open.has(t.in)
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
      {goneFields?.map((f) => (
        <div key={`out:${f.field}`} className="hv5-em-ff" data-field={f.field} data-out="" style={cellStyle(f)} aria-hidden="true" />
      ))}
      {layout.fields.map((f) => (
        <div key={f.field} className="hv5-em-ff" data-field={f.field} style={cellStyle(f)} aria-hidden="true" />
      ))}
      {layout.folds.map((f) => {
        if (f.parent && !open.has(f.parent)) return null
        if (open.has(f.key)) return <div key={f.key} className="hv5-em-mf" data-more={f.key} style={cellStyle(f)} aria-hidden="true" />
        const face = foldFaces.get(f.key) ?? 0
        return (
          <button
            key={f.key}
            type="button"
            className="hv5-em-mo"
            data-more={f.key}
            style={cellStyle(f)}
            tabIndex={!out && tabId === foldNav(f.key) ? 0 : -1}
            aria-label={labels.get(foldNav(f.key)) ?? ''}
          >
            <span className="hv5-em-pl" />
            {face ? (
              <span className="hv5-em-c" aria-hidden="true">
                <b>+{formatHubInt(f.n)}{face >= 2 ? ' more' : ''}</b>
                {face === 2 ? <span>{f.share}</span> : null}
                {/* a no-break space keeps the · at a line's end when it wraps ("counted uses ·" / "tap to zoom"), as on the board */}
                {face === 3 ? <span className="hv5-em-mw">{`${f.share} ${shareWords} · ${foldHint}`}</span> : null}
              </span>
            ) : null}
          </button>
        )
      })}
      {gone.filter(drawn).map((t) => tile(t, true))}
      {layout.tiles.filter(drawn).map((t) => tile(t, false))}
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
  const folds = new Map<string, HTMLElement>()
  for (const el of layer.children) {
    if (!(el instanceof HTMLElement) || el.dataset.out != null) continue
    if (el.dataset.eid) tiles.set(el.dataset.eid, el)
    else if (el.dataset.field) frames.set(el.dataset.field, el)
    else if (el.dataset.more) folds.set(el.dataset.more, el)
  }
  // P3: a "+N more" tile glides like a tile (its plate morphs, its words slide); an open one like a frame
  const wasFold = new Map(from.folds.map((f) => [f.key, f]))
  for (const b of to.layout.folds) {
    const el = folds.get(b.key)
    const a = wasFold.get(b.key)
    if (!el || !a || !moved(a, b) || (zoomed && !onView(a) && !onView(b))) continue
    const plate = el.classList.contains('hv5-em-mf') ? el : el.firstElementChild
    const content = el.children[1]
    if (plate instanceof HTMLElement) out.push(plate.animate([{ transform: morph(a, b) }, { transform: 'none' }], { duration: GLIDE_MS, easing: ease }))
    if (content instanceof HTMLElement) out.push(content.animate([{ translate: `${a.x - b.x + (a.w - b.w) / 2}px ${a.y - b.y + (a.h - b.h) / 2}px` }, { translate: '0px 0px' }], { duration: GLIDE_MS, easing: ease }))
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

/** The Emotes page's re-flow: the named tiles glide this long, on the page's arrival curve, inside Play the day's 1.2 s step. */
const REFLOW_MS = 450
const REFLOW_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
/** At most this many named tiles (the biggest) glide; every other tile snaps. */
const REFLOW_NAMED = 60
/** A named tile or a frame that arrives fades in while the leavers fade out (140 ms in the page CSS), so the map is never blank. */
const REFLOW_IN_MS = 200
/** A field frame that moves more than this many px, or grows or shrinks by more than REFLOW_REFRAME, takes its smaller tiles' settle fade; otherwise they snap. */
const REFLOW_REFRAME_PX = 24
const REFLOW_REFRAME = 1.25
/** A named tile's content scales from the old picture's size to the new one's, never by more than this either way. */
const REFLOW_CONTENT_MAX = 2

/** One glide: the rect it left, the rect it is going to, and its animation, so a new layout can start from where it is. */
interface Flight { a: Rect; b: Rect; anim: Animation }

/** The re-flow that last touched an element: a cancelled glide's late cleanup must not undo the next one's. */
const reflowOwner = new WeakMap<Element, Animation>()
/** Alternates each re-flow, so a tile that snaps twice in a row starts its settle fade again (see hub-v5-emotes-map.css). */
let settleTurn: 'a' | 'b' = 'a'

/** Where a glide is now: its eased progress between the two rects. */
function flightAt(f: Flight): Rect {
  if (f.anim.playState === 'finished') return f.b
  const p = f.anim.effect?.getComputedTiming().progress
  if (p == null) return f.a
  const at = (x: number, y: number) => x + (y - x) * p
  return { x: at(f.a.x, f.b.x), y: at(f.a.y, f.b.y), w: at(f.a.w, f.b.w), h: at(f.a.h, f.b.h) }
}

/**
 * The Emotes page's re-flow (FLIP, like M1's glide): the layer is the same, so
 * each tile already sits in its new place. The named tiles (the biggest
 * REFLOW_NAMED that show a name) and the frames glide from where they were,
 * or from where an interrupted glide has them now; the plate morphs, the
 * content slides and scales evenly with it from the old picture's size to the
 * new one's (a name never stretches, never blinks out and never shrinks past
 * reading), and a gliding tile rides above the rest, a shrinking one highest.
 * What arrives fades in while the leavers fade out. A smaller tile in a frame
 * that moves or resizes a lot snaps to its place hidden and fades in on that
 * beat, so it never sits outside a frame that is still on its way; in a frame
 * that barely moves it just snaps. Transform and opacity only; will-change
 * only while a glide runs. The field labels slide with their frames.
 */
function reflowLayer(
  cam: HTMLElement, labels: ParentNode | null, from: MapLayout, to: MapLayer, iz: number,
  mid: ReadonlyMap<string, Rect>, flights: Map<string, Flight>,
  fitsWas: ReadonlyMap<string, TileFit>, fitsNow: ReadonlyMap<string, TileFit>,
): Animation[] {
  flights.clear()
  const layer = cam.querySelector<HTMLElement>(`.hv5-em-ly[data-gen="${to.gen}"]`)
  if (!layer || typeof layer.animate !== 'function') return []
  const out: Animation[] = []
  const glide: KeyframeAnimationOptions = { duration: REFLOW_MS, easing: REFLOW_EASE }
  const arrive: KeyframeAnimationOptions = { duration: REFLOW_IN_MS, easing: 'ease-out', fill: 'backwards' }
  const moved = (a: Rect, b: Rect) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h)) >= 0.5
  const morph = (a: Rect, b: Rect) => `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${Math.max(0.01, (a.w - 2 * iz) / Math.max(iz, b.w - 2 * iz))}, ${Math.max(0.01, (a.h - 2 * iz) / Math.max(iz, b.h - 2 * iz))})`
  const clampScale = (s: number) => Math.min(REFLOW_CONTENT_MAX, Math.max(1 / REFLOW_CONTENT_MAX, s))
  const run = (el: HTMLElement, frames: Keyframe[], opts: KeyframeAnimationOptions, key?: string, a?: Rect, b?: Rect, lift?: HTMLElement, over?: boolean) => {
    el.style.willChange = 'transform, opacity'
    const anim = el.animate(frames, opts)
    reflowOwner.set(el, anim)
    if (lift) {
      lift.dataset.glide = over ? 'over' : ''
      reflowOwner.set(lift, anim)
    }
    const done = () => {
      if (reflowOwner.get(el) === anim) el.style.willChange = ''
      if (lift && reflowOwner.get(lift) === anim) delete lift.dataset.glide
    }
    anim.finished.then(done, done)
    if (key && a && b) flights.set(key, { a, b, anim })
    out.push(anim)
  }
  const tiles = new Map<string, HTMLElement>()
  const frames = new Map<string, HTMLElement>()
  const folds = new Map<string, HTMLElement>()
  for (const el of layer.children) {
    if (!(el instanceof HTMLElement) || el.dataset.out != null) continue
    if (el.dataset.eid) tiles.set(el.dataset.eid, el)
    else if (el.dataset.field) frames.set(el.dataset.field, el)
    else if (el.dataset.more) folds.set(el.dataset.more, el)
  }
  // P3: a "+N more" tile glides with the named tiles (its plate morphs, its words slide), or fades in where it arrives
  const wasFold = new Map(from.folds.map((f) => [f.key, f]))
  for (const b of to.layout.folds) {
    const el = folds.get(b.key)
    if (!el) continue
    const a = mid.get(`m:${b.key}`) ?? wasFold.get(b.key)
    const plate = el.classList.contains('hv5-em-mf') ? el : el.firstElementChild
    const content = el.children[1]
    if (!a) {
      run(el, [{ opacity: 0 }, { opacity: 1 }], arrive)
      continue
    }
    if (!moved(a, b) || !(plate instanceof HTMLElement)) continue
    run(plate, [{ transform: morph(a, b) }, { transform: 'none' }], glide, `m:${b.key}`, a, b, el)
    if (content instanceof HTMLElement) run(content, [{ translate: `${a.x - b.x + (a.w - b.w) / 2}px ${a.y - b.y + (a.h - b.h) / 2}px` }, { translate: '0px 0px' }], glide)
  }
  const was = new Map<string, MapTile>(from.tiles.map((t) => [t.a.id, t]))
  // the picture side each tile shows: its fit near the view, else the face of its size in the layout
  const picWas = (id: string) => fitsWas.get(id)?.face.pic ?? was.get(id)?.pic ?? 0
  const picNow = (b: MapTile) => fitsNow.get(b.a.id)?.face.pic ?? b.pic
  const named = to.layout.tiles.filter((t) => t.name).sort((p, q) => q.w * q.h - p.w * p.h).slice(0, REFLOW_NAMED)
  const namedIds = new Set<string>()
  for (const b of named) {
    namedIds.add(b.a.id)
    const el = tiles.get(b.a.id)
    const plate = el?.firstElementChild
    const content = el?.children[1]
    if (!el || !(plate instanceof HTMLElement)) continue
    const a = mid.get(b.a.id) ?? was.get(b.a.id)
    if (!a) {
      run(plate, [{ opacity: 0, transform: `translate(${b.w * 0.02}px, ${b.h * 0.02}px) scale(0.96)` }, { opacity: 1, transform: 'none' }], arrive, undefined, undefined, undefined, el)
      if (content instanceof HTMLElement) run(content, [{ opacity: 0 }, { opacity: 1 }], arrive)
      continue
    }
    if (!moved(a, b)) continue
    // the content keeps the new tile's layout and scales evenly from the old picture's size to the new one's,
    // centred on the old tile; a tile without a picture scales with its box. Both stay within 0.5 to 2
    const p0 = picWas(b.a.id)
    const p1 = picNow(b)
    const s = clampScale(p0 > 0 && p1 > 0 ? p0 / p1 : Math.min(a.w / Math.max(1, b.w), a.h / Math.max(1, b.h)))
    // a shrinking tile's content starts larger than its plate, so it rides above the other gliders
    run(plate, [{ transform: morph(a, b) }, { transform: 'none' }], glide, b.a.id, a, b, el, s > 1)
    if (content instanceof HTMLElement) {
      const start = `${a.x - b.x + (a.w - s * b.w) / 2}px ${a.y - b.y + (a.h - s * b.h) / 2}px`
      run(content, [{ translate: start, scale: String(s) }, { translate: '0px 0px', scale: '1' }], glide)
    }
  }
  // a frame that moves or resizes a lot: its smaller tiles fade in on the arrivals' beat instead of sitting outside it
  const wasField = new Map<string, Rect>(from.fields.map((f) => [f.field, f]))
  const ratio = (p: number, q: number) => Math.max(p, q) / Math.max(1, Math.min(p, q))
  const reframed = new Set<string>()
  for (const f of to.layout.fields) {
    const a = mid.get(`f:${f.field}`) ?? wasField.get(f.field)
    if (!a || Math.abs(a.x - f.x) > REFLOW_REFRAME_PX || Math.abs(a.y - f.y) > REFLOW_REFRAME_PX || ratio(a.w, f.w) > REFLOW_REFRAME || ratio(a.h, f.h) > REFLOW_REFRAME) reframed.add(f.field)
  }
  // every other tile that arrived, or moved inside a reframed field, snaps to its place and fades in; the rest just snap
  settleTurn = settleTurn === 'a' ? 'b' : 'a'
  const now = new Map<string, MapTile>(to.layout.tiles.map((t) => [t.a.id, t]))
  for (const [id, el] of tiles) {
    const b = now.get(id)
    const a = was.get(id)
    if (!namedIds.has(id) && b && (!a || (moved(a, b) && reframed.has(b.field)))) el.dataset.settle = settleTurn
    else if (el.dataset.settle) delete el.dataset.settle
  }
  for (const f of to.layout.fields) {
    const el = frames.get(f.field)
    if (!el) continue
    const a = mid.get(`f:${f.field}`) ?? wasField.get(f.field)
    if (!a) run(el, [{ opacity: 0 }, { opacity: 1 }], arrive)
    else if (moved(a, f)) run(el, [{ transform: morph(a, f) }, { transform: 'none' }], glide, `f:${f.field}`, a, f)
  }
  if (labels) {
    for (const el of labels.querySelectorAll<HTMLElement>(':scope > .hv5-em-fl[data-field]')) {
      const field = el.dataset.field!
      const b = to.layout.fields.find((f) => f.field === field)
      if (!b) continue
      const a = mid.get(`l:${field}`) ?? wasField.get(field)
      const at = (r: Rect): Rect => ({ x: r.x, y: r.y, w: 0, h: 0 })
      if (!a) run(el, [{ opacity: 0 }, { opacity: 1 }], arrive)
      else if (moved(at(a), at(b))) run(el, [{ translate: `${a.x - b.x}px ${a.y - b.y}px` }, { translate: '0px 0px' }], glide, `l:${field}`, at(a), at(b))
    }
  }
  return out
}

function EmoteCard({ a, data, win, total, shareWords = 'of counted uses', pace = data.paceOk }: {
  a: HubEmoteAgg
  data: HubEmoteMapData
  win: HubEmoteWindow
  total: number
  shareWords?: string
  /** The last hour against its pace: not for a picked hour, which it says nothing about. */
  pace?: boolean
}) {
  const w = emoteInWindow(data, a, win)
  const src = sanitizeEmoteImageUrl(emoteImageAt(a.e.imageUrl, 48))
  return (
    <>
      <div className="hv5-ec-h">
        <span className="hv5-ec-im">{src ? <img src={src} alt="" width={40} height={40} referrerPolicy="no-referrer" /> : null}</span>
        <span className="hv5-ec-tx"><b>{a.e.name}</b><span>{providerName(a.prov)}</span></span>
      </div>
      <dl className="hv5-ec-dl">
        <dt>Counted uses, {emoteWindowWords(data, win)}</dt>
        <dd>{formatHubInt(w.v)} <span>· {emoteSharePct(total > 0 ? (w.v / total) * 100 : 0)} {shareWords}</span></dd>
        {pace ? (
          <>
            <dt>Last hour</dt>
            <dd>{formatHubInt(a.c1h)} <Chg c={emoteChange(a, data.windowLabel, data.intervals)} /> <span>vs its pace</span></dd>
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

/** 1C's rows: 8 px tall on a 17 px pitch, as on the board ("bars don't need to be so fat"). */
const ROW_H = 8
const ROW_PITCH = 17
/** The colour steps a count falls in, low to high (k^0.75 of the busiest). */
const STEPS = 8

const rectPath = (x: number, y: number, w: number, h: number) => `M${x.toFixed(2)} ${y.toFixed(2)}h${w.toFixed(2)}v${h}h${(-w).toFixed(2)}z`

/**
 * The rows' ramp from the emote's own picture (1C, "tinted by the emote"): one
 * 16-pixel read of the small picture, kept for the tab. A picture its host
 * serves without CORS, a grey one, or no canvas keeps the amber ramp the CSS
 * sets; the picture itself is never drawn here.
 */
const tintCache = new Map<string, { lo: string; hi: string } | null>()
function useEmoteTint(url: string | undefined): { lo: string; hi: string } | null {
  const src = url ? sanitizeEmoteImageUrl(emoteImageAt(url, 28)) : ''
  const [got, setGot] = useState<{ src: string; ramp: { lo: string; hi: string } | null } | null>(null)
  useEffect(() => {
    if (!src || tintCache.has(src) || typeof Image === 'undefined') return undefined
    let live = true
    const done = (ramp: { lo: string; hi: string } | null) => {
      tintCache.set(src, ramp)
      if (live) setGot({ src, ramp })
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = 16
        c.height = 16
        const ctx = c.getContext('2d', { willReadFrequently: true })
        if (!ctx) return done(null)
        ctx.drawImage(img, 0, 0, 16, 16)
        const tint = emoteTintFromPixels(ctx.getImageData(0, 0, 16, 16).data)
        done(tint ? emoteTintRamp(tint) : null)
      } catch {
        done(null)
      }
    }
    img.onerror = () => done(null)
    img.src = src
    return () => { live = false }
  }, [src])
  if (!src) return null
  if (tintCache.has(src)) return tintCache.get(src) ?? null
  return got?.src === src ? got.ramp : null
}

/** A run's ends in the rows' own terms: a clock on hour rows, a weekday and clock on longer ones, a date on week and month rows. */
function dayRunWhen(unit: DayGrid['unit'], t: number): string {
  if (unit === 'half' || unit === 'hour') return hubClock(t)
  const d = new Date(t)
  if (unit === 'week' || unit === 'month') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${hubClock(t)}`
}

/** What one cell reads out: its time, and its count or why there is none. */
function dayCellRead(grid: DayGrid, data: HubEmoteMapData, view: HubEmoteWindow, i: number): { label: string; value: string | null; tail: string } {
  const c = grid.cells[i]!
  const label = emoteIntervalLabel(data, view, c.t)
  const rate = emotePerMinute(c.count, data.bucketMinutes)
  if (c.kind === 'used') return { label, value: `${rate}/min`, tail: `${formatHubInt(c.count)} uses` }
  if (c.kind === 'refill') return { label, value: `at least ${rate}/min`, tail: 'refilled from VODs' }
  if (c.kind === 'quiet') return { label, value: '0', tail: 'quiet, no emotes in chat' }
  if (c.kind === 'tick') return { label, value: null, tail: c.noList ? 'no emote list, count unknown' : 'under its top 10, count unknown' }
  return { label, value: null, tail: 'not recorded' }
}

/**
 * 1C (emote lock board, 7 Dec; Aron: "c day rows looks a bit better but bars
 * don't need to be so fat"): the window as thin rows of real time, one row per
 * 30 min, hour, 6 hours, day, week or month as the window allows, a cell per
 * interval tinted by the emote, brighter for more. The honesty marks: a count is
 * a filled cell, a refilled one is hollow (a lower bound), "—" is chat it missed
 * the top 10 of (count unknown), an empty track is a real quiet 0, hatching is
 * time nothing was recorded. The busiest cell is outlined; a tick marks the end.
 * The family's chart read-out stays: one tab stop, arrow keys (up and down move a
 * row), Home and End, or a pointer, read one cell out under the rows.
 */
function EmoteDayRows({ grid, data, view, name, windowWords, fresh }: {
  grid: DayGrid
  data: HubEmoteMapData
  view: HubEmoteWindow
  name: string
  windowWords: string
  fresh: boolean
}) {
  const n = grid.cells.length
  const bm = data.bucketMinutes
  const plotRef = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(600)
  useLayoutEffect(() => {
    const el = plotRef.current
    if (!el) return undefined
    const read = () => {
      const w = Math.round(el.clientWidth)
      if (w > 0) setW(w)
    }
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const hatchId = `hv5-dr-h${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const H = grid.rows.length * ROW_PITCH
  const y0 = (r: number) => r * ROW_PITCH + (ROW_PITCH - ROW_H) / 2
  // every mark as one path per kind (and colour step), not an element per cell
  const shapes = useMemo(() => {
    const steps = Array.from({ length: STEPS }, () => '')
    let track = ''
    let refill = ''
    let ticks = ''
    let gaps = ''
    grid.rows.forEach((_, r) => {
      const [a, b] = dayRowSpan(grid, r)
      if (b > a) track += rectPath(a * W, y0(r), (b - a) * W, ROW_H)
    })
    for (const c of grid.cells) {
      for (const p of c.pieces) {
        const x = p.x0 * W
        const w = (p.x1 - p.x0) * W
        const y = y0(p.r)
        const seam = w >= 6 ? 1 : w >= 3 ? 0.5 : 0
        if (c.kind === 'used') steps[dayCellLevel(c.count, grid.top) - 1] += rectPath(x + seam / 2, y, Math.max(0.6, w - seam), ROW_H)
        else if (c.kind === 'refill') refill += rectPath(x + 0.5 + seam / 2, y + 0.5, Math.max(0.6, w - 1 - seam), ROW_H - 1)
        else if (c.kind === 'tick') {
          const tw = Math.min(3, Math.max(1, w * 0.5))
          ticks += rectPath(x + (w - tw) / 2, y + ROW_H / 2 - 1, tw, 2)
        } else if (c.kind === 'gap') gaps += rectPath(x, y, w, ROW_H)
      }
    }
    return { steps, track, refill, ticks, gaps }
  }, [grid, W])
  const run = useMemo(() => dayGridGapRun(grid), [grid])
  // the cell being read, kept by its time: a new answer keeps it while that
  // interval is still in the rows, and lets go once it is not (a stale index
  // would read a cell the rows no longer have)
  const [curT, setCurT] = useState<number | null>(null)
  const [said, setSaid] = useState('')
  const cur = curT == null ? -1 : grid.cells.findIndex((c) => c.t === curT)
  const setCur = (i: number) => setCurT(i >= 0 ? grid.cells[i]?.t ?? null : null)
  const show = (i: number, keys: boolean) => {
    setCur(i)
    if (!keys) return
    const r = dayCellRead(grid, data, view, i)
    setSaid(`${r.label} · ${r.value ? `${r.value} · ` : ''}${r.tail}`)
  }
  const rowStep = (i: number, dr: number) => {
    const p = grid.cells[i]?.pieces[0]
    if (!p) return i
    const to = dayGridCellAt(grid, p.r + dr, (p.x0 + p.x1) / 2)
    return to >= 0 ? to : i
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const k = e.key
    const to = k === 'ArrowRight' ? cur + 1
      : k === 'ArrowLeft' ? (cur < 0 ? n - 1 : cur - 1)
        : k === 'ArrowDown' ? (cur < 0 ? 0 : rowStep(cur, 1))
          : k === 'ArrowUp' ? (cur < 0 ? n - 1 : rowStep(cur, -1))
            : k === 'Home' ? 0 : k === 'End' ? n - 1 : null
    if (to === null) return
    e.preventDefault()
    show(Math.max(0, Math.min(n - 1, to)), true)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = plotRef.current?.getBoundingClientRect()
    if (!box || box.width <= 0) return
    const i = dayGridCellAt(grid, Math.floor((e.clientY - box.top) / ROW_PITCH), (e.clientX - box.left) / box.width)
    if (i >= 0) show(i, false)
  }
  const on = cur >= 0 ? dayCellRead(grid, data, view, cur) : null
  const end = dayGridAt(grid, grid.end)
  const peak = grid.peak >= 0 ? grid.cells[grid.peak]! : null
  const peakRate = peak ? emotePerMinute(peak.count, bm) : ''
  const peakWhen = peak ? emoteIntervalLabel(data, view, peak.t) : ''
  const runLabel = run ? `Not recorded · ${dayRunWhen(grid.unit, run.from)} – ${dayRunWhen(grid.unit, run.to)}` : ''
  // the pill's text at 12 px (the family's small size): about 6.6 px a character
  const runW = Math.round(runLabel.length * 6.6 + 18)
  const runAt = run ? grid.cells[run.i]!.pieces[0] : undefined
  const ring = (c: DayCell | null | undefined, cls: string) => c ? c.pieces.map((p) => (
    <rect key={`${cls}${p.r}`} className={cls} x={p.x0 * W - 1} y={y0(p.r) - 2} width={(p.x1 - p.x0) * W + 2} height={ROW_H + 4} rx={2.5} />
  )) : null
  return (
    <div className="hv5-es hv5-dr">
      <p className="hv5-es-cap" aria-hidden="true">
        <b>When it’s used</b> · {windowWords} · one row per {grid.unitWords} · <span className="hv5-dr-scale">fewer <i /> more</span>
      </p>
      <div className="hv5-dr-g">
        <span aria-hidden="true" />
        <div className="hv5-dr-ax" aria-hidden="true">
          {grid.ticks.map((t) => (
            <span key={t.x} data-end={t.x <= 0.001 ? 'l' : t.x >= 0.999 ? 'r' : undefined} style={{ left: `${t.x * 100}%` }}>{t.label}</span>
          ))}
        </div>
        <div className="hv5-dr-l" aria-hidden="true">
          {grid.rows.map((row) => <div key={row.start}>{row.label}</div>)}
        </div>
        <div
          ref={plotRef}
          className="hv5-es-c hv5-dr-c"
          tabIndex={0}
          role="group"
          aria-label={`${name}: when it’s used, ${windowWords}, one row per ${grid.unitWords}${peak ? `, busiest ${peakWhen} at ${peakRate} a minute` : ''}. Arrow keys step through the intervals; up and down move a row.`}
          onKeyDown={onKey}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={(e) => { if (document.activeElement !== e.currentTarget) setCur(-1) }}
          onBlur={() => setCur(-1)}
        >
          <svg className="hv5-dr-svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
            <defs>
              <pattern id={hatchId} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line className="hv5-dr-hl" x1={0} y1={0} x2={0} y2={4} />
              </pattern>
            </defs>
            <path className="hv5-dr-track" d={shapes.track} />
            <path d={shapes.gaps} fill={`url(#${hatchId})`} />
            {shapes.steps.map((d, i) => (d ? <path key={i} d={d} style={{ fill: `color-mix(in oklab, var(--dr-lo), var(--dr-hi) ${Math.round((i / (STEPS - 1)) * 100)}%)` }} /> : null))}
            <path className="hv5-dr-refill" d={shapes.refill} />
            <path className="hv5-dr-tick" d={shapes.ticks} />
            {ring(peak, 'hv5-dr-peak')}
            {cur >= 0 && cur !== grid.peak ? ring(grid.cells[cur], 'hv5-dr-on') : null}
            {end ? <line className="hv5-dr-now" x1={end.x * W} x2={end.x * W} y1={y0(end.r) - 3} y2={y0(end.r) + ROW_H + 3} /> : null}
            {run && runAt && W >= runW + 4 ? (
              <g className="hv5-dr-run">
                <rect x={Math.max(0, Math.min(runAt.x0 * W + 8, W - runW - 2))} y={y0(runAt.r) + ROW_H / 2 - 9} width={runW} height={18} rx={5} />
                <text x={Math.max(0, Math.min(runAt.x0 * W + 8, W - runW - 2)) + 9} y={y0(runAt.r) + ROW_H / 2 + 4}>{runLabel}</text>
              </g>
            ) : null}
          </svg>
        </div>
      </div>
      <p className="hv5-es-read" aria-hidden="true">
        {on ? <>{on.label} · {on.value ? <><b>{on.value}</b> · </> : null}{on.tail}</> : `Each cell is ${dayGridDuration(bm)} of chat${fresh ? ', up to now' : `, up to ${hubClock(grid.end)}`}`}
      </p>
      <p className="hv5-vh" aria-live="polite" aria-atomic="true">{cur >= 0 ? said : ''}</p>
      <p className="hv5-es-key hv5-dr-key">
        {grid.marks.used ? <span><i className="hv5-dr-k-cell" aria-hidden="true" />used · brighter is more</span> : null}
        {grid.marks.refill ? <span><i className="hv5-dr-k-refill" aria-hidden="true" />refilled from VODs, at least</span> : null}
        {grid.marks.tick ? <span><i className="hv5-dr-k-tick" aria-hidden="true" />{grid.cells.some((c) => c.noList) ? '— count unknown: under its top 10, or no list' : '— under its top 10, count unknown'}</span> : null}
        {grid.marks.quiet ? <span><i className="hv5-dr-k-quiet" aria-hidden="true" />empty · 0, quiet chat</span> : null}
        {grid.marks.gap ? <span><i className="hv5-dr-k-gap" aria-hidden="true" />not recorded</span> : null}
      </p>
    </div>
  )
}

type WhereState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: PublicHubEmoteWhere }

/** G1's read: one public read per page window, kept for the tab (hubEmoteWhere). No window, no read. */
function useEmoteWhere(apiWindow: HubApiWindow | undefined): WhereState | null {
  const cached = useMemo(() => (apiWindow ? readHubEmoteWhere(apiWindow) : null), [apiWindow])
  const [got, setGot] = useState<{ apiWindow: HubApiWindow; s: WhereState } | null>(null)
  useEffect(() => {
    if (!apiWindow || readHubEmoteWhere(apiWindow)) return undefined
    let live = true
    loadHubEmoteWhere(apiWindow).then(
      (data) => { if (live) setGot({ apiWindow, s: { status: 'ready', data } }) },
      () => { if (live) setGot({ apiWindow, s: { status: 'error' } }) },
    )
    return () => { live = false }
  }, [apiWindow])
  if (!apiWindow) return null
  if (got?.apiWindow === apiWindow) return got.s
  return cached ? { status: 'ready', data: cached } : { status: 'loading' }
}

/** Made for the first name asked for: a weak phone takes a quarter of a second to load the browser's list. */
let languageNames: Intl.DisplayNames | undefined
/** "Japanese", "Brazilian Portuguese"; the tag itself where the browser has no name for it. */
function languageName(code: string): string {
  try {
    languageNames ??= new Intl.DisplayNames(['en'], { type: 'language' })
    const name = languageNames.of(code)
    return name && name.toLowerCase() !== code ? name : code.toUpperCase()
  } catch {
    return code.toUpperCase()
  }
}

/** The span the lists counted: "Nov 30 – Dec 7", or with clocks when it is 3 days or less. */
function whereSpan(since?: string, through?: string): string | null {
  const a = since ? Date.parse(since) : NaN
  const b = through ? Date.parse(through) : NaN
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null
  const day = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return b - a <= 3 * 86_400_000 ? `${day(a)}, ${hubClock(a)} – ${day(b)}, ${hubClock(b)}` : `${day(a)} – ${day(b)}`
}

/** "4.5×", "12×": how many times its share a language's chat uses it. */
const lovedTimes = (ratio: number) => `${ratio >= 10 ? Math.round(ratio) : (Math.round(ratio * 10) / 10).toFixed(1)}×`

/**
 * G1 (emote lock board, 7 Dec; Aron: "games played/region specific since
 * different regions prefer their own emotes"): its top 3 games and top 3 chat
 * languages, each with its share of the emote's uses, the rest in one line, and
 * the one chat language that uses it most for its size. A language is the
 * stream's language tag, never where viewers are. The rest reads as a share, not
 * a count of games: each 3-hour rollup keeps only its busiest games, so a count
 * would understate it.
 */
function EmoteWhereLists({ a, state }: { a: HubEmoteAgg; state: WhereState }) {
  // the emote's own provider, as the where answer carries it (a.prov reads "other" where it has none)
  const row = state.status === 'ready' ? findHubEmoteWhere(state.data, { name: a.e.name, provider: a.e.provider }) : null
  const span = state.status === 'ready' ? whereSpan(state.data.coveredSince, state.data.coveredThrough) : null
  const pct = (count: number) => (row && row.total > 0 ? (count / row.total) * 100 : 0)
  const rest = (items: readonly { count: number }[]) => Math.max(0, 100 - items.reduce((s, x) => s + pct(x.count), 0))
  const note = state.status === 'loading' ? null
    : state.status === 'error' ? 'Where it’s used isn’t available right now.'
      : !row || (!row.games.length && !row.languages.length) ? `No game or language split for ${a.e.name} in this window yet.`
        : null
  const say = state.status === 'loading' ? 'Loading where it’s used.'
    : note ?? `${a.e.name}: played most in ${row!.games.map((g) => g.name).join(', ') || 'no listed game'}; chat languages ${row!.languages.map((l) => languageName(l.code)).join(', ') || 'none listed'}.`
  const list = <T extends { count: number }>(items: readonly T[], key: (x: T) => string, tile: (x: T) => ReactNode, label: (x: T) => string, more: string) => (
    <>
      <ol className="hv5-wl">
        {items.map((x) => (
          <li key={key(x)}>
            {tile(x)}
            <span className="hv5-wl-n">{label(x)}<i aria-hidden="true"><b style={{ width: `${Math.max(2, Math.min(100, pct(x.count)))}%` }} /></i></span>
            <span className="hv5-wl-v">{emoteSharePct(pct(x.count))}</span>
          </li>
        ))}
      </ol>
      {rest(items) >= 0.5 ? <p className="hv5-el-sub hv5-wl-more">+ {emoteSharePct(rest(items))} {more}</p> : null}
    </>
  )
  return (
    <div className="hv5-wu" aria-busy={state.status === 'loading' || undefined}>
      <p className={note ? 'hv5-el-none' : 'hv5-vh'} role="status">{say}</p>
      {state.status === 'loading' ? (
        <ol className="hv5-wl" aria-hidden="true">{[0, 1, 2].map((i) => <li key={i} className="hv5-es-ph" />)}</ol>
      ) : row && !note ? (
        <>
          <div className="hv5-wu-cols">
            <div>
              <p className="hv5-el-lh">Played in</p>
              {row.games.length ? list(row.games, (g) => g.categoryId || g.name, (g) => <span className="hv5-gr-art hv5-wl-art" aria-hidden="true"><GameArt url={undefined} name={g.name} w={22} h={29} /></span>, (g) => g.name, 'in other games')
                : <p className="hv5-el-sub">No game listed</p>}
            </div>
            <div>
              <p className="hv5-el-lh">Chat language</p>
              {row.languages.length ? list(row.languages, (l) => l.code, (l) => <span className="hv5-wl-code" aria-hidden="true">{l.code.split('-')[0]!.toUpperCase()}</span>, (l) => languageName(l.code), 'in other languages')
                : <p className="hv5-el-sub">No language listed</p>}
            </div>
          </div>
          {span ? <p className="hv5-el-sub hv5-wl-span">{span} · a language is the stream’s language tag</p> : null}
          {row.lovedMostBy ? (
            <p className="hv5-wl-loved">Used most in <b>{languageName(row.lovedMostBy.code)} chat</b>: {lovedTimes(row.lovedMostBy.ratio)} as much as chat overall.</p>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

/**
 * The lock under its head (1C + G1, emote lock board, 7 Dec): the day rows, and
 * where it's used, side by side in the lock row (wide), one under the other
 * under the map. Both take the emote's tint. The chats that drove it now sit
 * behind Open in Moments.
 */
function LockBody({ a, grid, data, view, windowWords, fresh, intervalWindow, wide, after, onWhere }: {
  a: HubEmoteAgg
  grid: DayGrid
  data: HubEmoteMapData
  view: HubEmoteWindow
  windowWords: string
  fresh: boolean
  intervalWindow?: HubApiWindow
  wide: boolean
  after: ReactNode
  /** Where it's used answered (true) or failed (false) for this window: the map's labels say "and where" only once it answers. */
  onWhere?: (apiWindow: HubApiWindow, ok: boolean) => void
}) {
  const ramp = useEmoteTint(a.e.imageUrl)
  const where = useEmoteWhere(intervalWindow)
  const whereStatus = where?.status
  useEffect(() => {
    if (intervalWindow && (whereStatus === 'ready' || whereStatus === 'error')) onWhere?.(intervalWindow, whereStatus === 'ready')
  }, [intervalWindow, whereStatus, onWhere])
  const peak = grid.peak >= 0 ? grid.cells[grid.peak]! : null
  const tint = ramp ? ({ '--dr-lo': ramp.lo, '--dr-hi': ramp.hi } as CSSProperties) : undefined
  const picture = <EmoteDayRows grid={grid} data={data} view={view} name={a.e.name} windowWords={windowWords} fresh={fresh} />
  const side = (
    <>
      {where ? <EmoteWhereLists a={a} state={where} /> : null}
      {peak ? (
        <p className="hv5-el-busy">Busiest <b>{emoteIntervalLabel(data, view, peak.t)}</b> · {peak.kind === 'refill' ? 'at least ' : ''}{emotePerMinute(peak.count, data.bucketMinutes)}/min, outlined in the rows</p>
      ) : null}
      {after}
    </>
  )
  return (
    <div className={wide ? 'hv5-lk-body hv5-lk-tint' : 'hv5-lk-tint'} style={tint}>
      {wide ? <><div className="hv5-lk-l">{picture}</div><div className="hv5-lk-r">{side}</div></> : <>{picture}{side}</>}
    </div>
  )
}

/** An hour (or any span) of the window: the Emotes page's day strip cuts the map to it. */
export type { EmoteMapRange }

/** The Emotes page's provider switch: every provider, or one alone. */
type ProviderPick = 'all' | EmoteField
type MapColour = 'provider' | 'pace'
const PACE_WHY_ID = 'hv5-emp-pace-why'
const FILTERS_ID = 'hv5-emp-filters'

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
  onLockChange,
  game = null,
  lockSlot = null,
  hintId = null,
  providerSplit = false,
  range = null,
  reflow = false,
  onWindowPick,
  providerRequest = null,
  onProviderChange,
  hourSlot,
  gapNote,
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
  /** The window whose bucket grid the answer uses (30m on the live-pool fallback): G1 reads where it's used on it. No read without one. */
  intervalWindow?: HubApiWindow
  /** "24-hour history is behind right now" while the backend serves its live-pool fallback. */
  historyBehind?: string | null
  /** The hub's top emotes: which are animated, so a 7TV still is asked for only those (A). */
  topEmotes?: readonly HubEmote[]
  /**
   * The hub search's emote pick (3A): find it on the map once per n. With an `id` (the Emotes page's Trending rows) that
   * emote is the one found and selected, whatever else shares its name; the box still fills with its name.
   */
  findRequest?: { name: string; n: number; id?: string; variant?: string } | null
  /** The Emotes page keeps the current lock in the address bar. */
  onLockChange?: (name: string, variant: string) => void
  /** 2A: the game Where chat is filters by: the map rings the emotes that led a live moment in it. */
  game?: string | null
  /** 1A: the page's lock row. A locked emote opens there, across both columns, instead of under the map. */
  lockSlot?: HTMLElement | null
  /** The Emotes page's Trending rows: while a row is pointed at and nothing is locked, its tile is ringed and the rest dim, as a game's ringed tiles are. */
  hintId?: string | null
  /** The Emotes page: four provider fields (Twitch, 7TV, BTTV, FFZ), a provider switch and a Provider / Pace colour switch. The Hub passes none. */
  providerSplit?: boolean
  /** The Emotes page's day strip: the map cut to the closed intervals with from <= t < to; null is the chosen window. */
  range?: EmoteMapRange | null
  /** The Emotes page: tiles glide to their new place when the layout changes (window, provider, range). Off is today's swap. */
  reflow?: boolean
  /** A window chip was picked while a range is set: the map lets go of the range, and the page can clear its pick. */
  onWindowPick?: () => void
  /** The Emotes page's Providers card: set the provider switch to this once per n (with providerSplit only). The Hub passes none. */
  providerRequest?: { provider: 'all' | EmoteField; n: number } | null
  /** The Emotes page's Providers card: the provider switch's value, whenever it changes (and once at first). */
  onProviderChange?: (provider: 'all' | EmoteField) => void
  /**
   * The Emotes page (call 24): a place on the map, over its foot, where The day in emotes pins its small hour bar while
   * Play runs (hub-v5-emotes-page.css). The Hub passes none.
   */
  hourSlot?: (el: HTMLDivElement | null) => void
  /** The Emotes page: minutes missing from this window, said under the map. The Hub's chart says it there. */
  gapNote?: string | null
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
  const [listAll, setListAll] = useState(false)
  const listId = useId()
  const secRef = useRef<HTMLElement>(null)
  // The lock lets go the way the chart's bucket lock does (1 Dec): a click off the map and its lock panel (which may
  // sit in the side slot), or Esc outside a text field. One Esc unlocks one thing: a lock that already took it
  // (defaultPrevented) leaves this one.
  const locked = sel != null
  const mapOpener = useRef<HTMLElement | null>(null)
  const releaseLock = useCallback(() => {
    // The panel is about to disappear. Only restore focus when it was inside.
    // Trending and graph picks have their own return path in AnalyticsEmotesPage.
    const active = document.activeElement
    const opener = mapOpener.current
    if (active instanceof HTMLElement && lockSlot?.contains(active) && opener?.isConnected) {
      opener.focus({ preventScroll: !isFocusVisible(active) })
    }
    mapOpener.current = null
    setSel(null)
  }, [lockSlot])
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
      releaseLock()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      stopClickOff()
      document.removeEventListener('keydown', onKey)
    }
  }, [locked, lockSlot, releaseLock])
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
  const fitsWasRef = useRef<ReadonlyMap<string, TileFit>>(NO_TILE_FITS)
  const [shown, setShown] = useState<MapShown | null>(null)

  // a chip this answer no longer has (another page window) falls back to the whole answer
  const pressed: HubEmoteWindow = chips.some((c) => c.win === win) ? win : 'all'
  // the chip shows pressed in the click's own frame; the map's new layer (over a thousand fresh elements to style) follows in the next
  const mapWin = useDeferredValue(win)
  // The Emotes page's day strip: a range cuts the map to its span. A chip picked while one is set lets go of it
  // (and tells the page); the next range the page sets takes over again.
  const rangeKey = range && Number.isFinite(range.from) && Number.isFinite(range.to) && range.to > range.from ? emoteWindowKey(range) : ''
  const rangeLabel = range?.label ?? ''
  const [rangeOff, setRangeOff] = useState<string | null>(null)
  useEffect(() => {
    if (rangeOff != null && rangeOff !== rangeKey) setRangeOff(null)
  }, [rangeKey, rangeOff])
  const rangeView = useMemo<EmoteMapRange | null>(
    () => (range && rangeKey && rangeKey !== rangeOff ? { from: range.from, to: range.to, label: rangeLabel } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the span's key and label stand for the range object
    [rangeKey, rangeLabel, rangeOff],
  )
  const view: HubEmoteWindow = rangeView ?? (chips.some((c) => c.win === mapWin) ? mapWin : 'all')
  const viewKey = emoteWindowKey(view)
  // The Emotes page's provider switch and colour switch. The Hub keeps its three fields and pace heat.
  const [provider, setProvider] = useState<ProviderPick>('all')
  const mapProv = useDeferredValue(provider)
  const only: EmoteField | null = providerSplit && mapProv !== 'all' ? mapProv : null
  // P3's "+N more" folds are for a phone; desktop draws every emote (14 Dec, call 2C)
  const cut = useMemo<EmoteMapCut | null>(() => (providerSplit ? { split: true, only, fold: phone } : null), [providerSplit, only, phone])
  const cutKey = emoteCutKey(cut)
  const [colour, setColour] = useState<MapColour>('provider')
  const hourOk = Boolean(data?.paceOk)
  // the last hour against its pace says nothing about a picked hour, so a range shows neither the heat nor the chips
  const paceShown = hourOk && !rangeView
  const heat = providerSplit ? colour === 'pace' && paceShown : hourOk
  // P4 (14 Dec): the Emotes page on a phone. One control row (window, Find emote, Filters), the provider switch with
  // shares, then the map with + and − on it. Colour and the map's height move into Filters; the legend goes.
  const compact = providerSplit && phone
  const [filtersOpen, setFiltersOpen] = useState(false)
  // min-height: the map grows to fill a taller grid row
  const prefH = size.w ? emoteMapHeight(size.w, phone, tall.on, tall.from) : (phone ? 320 : 340)
  const W = size.w
  // The same render sets this minimum on the map. Lay out its tiles at that height
  // immediately, rather than drawing hundreds of them twice on first measurement.
  const VH = Math.max(0, (W ? Math.max(size.h, prefH) : 0) - LABEL_TOP)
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
  } else if (!cur || cur.data !== data || !sameEmoteWindow(cur.win, view) || (cur.cut ?? '') !== cutKey || cur.W !== W || cur.H !== VH) {
    const glideResize = cur != null && (cur.W !== W || cur.H !== VH) && tall.n !== tallGlided
    cur = emoteMapNext(cur, data, view, W, VH, { reduce, glideResize, reflow, cut })
    setShown(cur)
    if (glideResize) setTallGlided(tall.n)
  }
  const layers = cur?.layers ?? NO_LAYERS
  const goneTiles = cur?.gone ?? NO_TILES
  const layout: MapLayout | null = layers.length ? layers[layers.length - 1]!.layout : null

  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map) return undefined
    const resize = (width: number, height: number) => {
      const w = Math.round(width)
      const h = Math.round(height)
      setSize((prev) => prev.w === w && prev.h === h ? prev : { w, h })
    }
    if (typeof ResizeObserver === 'undefined') {
      resize(map.clientWidth, map.clientHeight)
      return undefined
    }
    // This box has no border or padding. Use the browser's completed layout, including
    // its first observation, instead of forcing a synchronous pass over the page.
    const ro = new ResizeObserver(([entry]) => {
      if (entry) resize(entry.contentRect.width, entry.contentRect.height)
    })
    ro.observe(map)
    return () => ro.disconnect()
  }, [data != null])

  // a field label sits on its frame's top line only as far as the field goes: a narrow field drops the share, then the label
  const [labelFit, setLabelFit] = useState<Record<string, 'name' | 'none'>>({})
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || !layout) return undefined
    const measure = () => {
      // The labels' text is measured on a canvas in their own fonts (600 and 500 12px), so the fit never forces a layout
      // of the freshly styled map (S1, 11-19). Without a canvas it reads the DOM as before.
      // The canvas uses the same stack as --sp-font in hub-d3-tokens.css. Reading
      // computed style from the newly mounted tile layer can flush its styles.
      const labelFamily = '"Inter", system-ui, sans-serif'
      const next: Record<string, 'name' | 'none'> = {}
      for (const f of layout.fields) {
        if (f.h < 40) continue
        let name = measureTextWidth(String(f.name), `600 12px ${labelFamily}`)
        let share = measureTextWidth(String(f.share), `500 12px ${labelFamily}`)
        if (name == null || share == null) {
          const el = map.querySelector<HTMLElement>(`.hv5-em-fl[data-field="${cssEscape(String(f.field))}"]`)
          if (!el) continue
          name = el.querySelector('span')?.getBoundingClientRect().width ?? 0
          share = el.querySelector('b')?.getBoundingClientRect().width ?? 0
        }
        // 7 px pads, the dot and its 6 px gap, the name, a 6 px gap, the share; 10 px in from the field and 6 px short of its end
        const bare = 14 + (heat ? 0 : 13) + name
        // + and − sit in their own row above the map (call 1A), so a label only has its field to fit in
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
  // a picked hour keeps the lock on its emote while Play the day steps, even through an hour it was not used in
  const selected = selAgg && data && (rangeView || emoteMapValue(selAgg, view, data) > 0) ? selAgg : null
  const lastLock = useRef<string | null>(null)
  useEffect(() => {
    const id = selected?.id ?? null
    if (!onLockChange || lastLock.current === id) return
    lastLock.current = id
    const name = selected?.e.name ?? ''
    // One-letter names cannot be reopened through the ordinary fuzzy finder.
    const needsKey = name.length < 2 || data?.emotes.some((a) => a.id !== id && a.e.name === name)
    onLockChange(name, id && needsKey ? emoteVariant(id) : '')
  }, [selected, data, onLockChange])
  // 1C: its intervals as rows of real time, from the same points (gaps and refills included)
  const grid = useMemo(() => (selected && data ? emoteDayGrid(points, data, selected, view) : null), [points, data, selected, view])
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
  // a pointed-at Trending row rings its own tile the same way; a game's rings and a lock come first
  const hintRing = useMemo(() => (hintId && sel == null && data?.byId.has(hintId) ? new Set([hintId]) : null), [hintId, sel, data])
  // 1A: a click that locks an emote brings the lock row into view when it sits off screen
  // ('start': call 30's pick from under the map, below, which scrolls to the lock's top once it has opened)
  const lockScroll = useRef<false | 'nearest' | 'start'>(false)
  useEffect(() => {
    const how = lockScroll.current
    if (!how || !selected || !lockSlot) return
    lockScroll.current = false
    const behavior = reduce ? 'auto' : 'smooth'
    if (how === 'start') {
      lockSlot.scrollIntoView?.({ block: 'start', behavior })
      return
    }
    const box = lockSlot.getBoundingClientRect()
    if (box.top > window.innerHeight - 120 || box.bottom < 72) lockSlot.scrollIntoView?.({ block: 'nearest', behavior })
  }, [selected, lockSlot, reduce])

  // P3: the folds open at the resting view (tapped, found, or zoomed into) and the tiles drawn; the rest stay
  // folded into their "+N more" tile and are not built
  const [askedFold, setAskedFold] = useState<string | null>(null)
  // the fold whose first emote takes focus once it opens
  const foldFocus = useRef<string | null>(null)
  const open = useMemo(() => (layout ? foldsOpen(layout.folds, settled, W, VH, askedFold) : NO_IDS), [layout, settled, W, VH, askedFold])
  const shownTiles = useMemo(
    () => (!layout ? NO_TILES : layout.folds.length ? layout.tiles.filter((t) => !t.in || open.has(t.in)) : layout.tiles),
    [layout, open],
  )
  const foldFaces = useMemo(
    () => new Map<string, FoldFace>((layout?.folds ?? []).map((f) => [f.key, foldFace(f.w * settled.k - 2, f.h * settled.k - 2)])),
    [layout, settled.k],
  )
  // back at the whole map, a tapped fold is forgotten
  const wasZoomed = useRef(false)
  useEffect(() => {
    const z = settled.k > 1 + 1e-3
    if (wasZoomed.current && !z) setAskedFold(null)
    wasZoomed.current = z
  }, [settled])
  // A: once the camera rests, the tiles near the view take the face their size on screen allows, and 8 pictures move
  const fits = useMemo(
    () => (layout ? tileFits(shownTiles, settled, W, VH, fitsRef.current, providerSplit) : NO_TILE_FITS),
    [layout, shownTiles, settled, W, VH, providerSplit],
  )
  useLayoutEffect(() => {
    // the re-flow scales a named tile's content from the picture the old layout showed (fitsWas)
    fitsWasRef.current = fitsRef.current
    fitsRef.current = fits
  }, [fits])
  const playing = useMemo(() => (layout ? playingTiles(shownTiles, settled, W, VH, fits) : NO_IDS), [layout, shownTiles, settled, W, VH, fits])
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
  }, [W, VH, viewKey, cutKey, hasMap, jumpCam])

  // M1: glide what moved, fade what went, and hand focus from a layer that fades out to the new one
  // Unnamed tiles and tiles beyond the fade cap unmount before the layout effect.
  const tid = cur?.tid ?? 0
  const findRef = useRef<HTMLInputElement>(null)
  const focusedTile = useRef<HTMLElement | null>(null)
  // A camera reset can close a fold in a separate commit after the range reflow.
  useLayoutEffect(() => {
    const cam = camRef.current
    const tile = focusedTile.current
    if (!tile || !cam) return
    const active = document.activeElement
    if ((!tile.isConnected && active === document.body) || (active === tile && tile.dataset.out != null)) {
      focusedTile.current = null
      const stop = cam.querySelector<HTMLElement>('.hv5-em-ly:not([data-out]) > :is(.hv5-em-t, .hv5-em-mo)[tabindex="0"]:not([data-out])')
      ;(stop ?? findRef.current)?.focus({ preventScroll: true })
    }
  }, [tid, open])
  const flights = useRef(new Map<string, Flight>())
  useLayoutEffect(() => {
    const s = shown
    // a re-flow that interrupts one starts each tile from where it is now, not from where it was going
    const mid = new Map<string, Rect>()
    if (s?.move === 'reflow') for (const [k, f] of flights.current) mid.set(k, flightAt(f))
    for (const a of anims.current) a.cancel()
    anims.current = []
    flights.current.clear()
    const cam = camRef.current
    if (!s || !cam || s.tid !== tid) return undefined
    const timers: number[] = []
    const liveLayer = s.layers[s.layers.length - 1]!
    if (s.move === 'glide' && s.from) {
      const { W: w, VH: h } = dims.current
      anims.current = glideLayer(cam, s.from, liveLayer, goalRef.current, 1 / settledRef.current.k, w, h)
    }
    if (s.move === 'reflow' && s.from) {
      anims.current = reflowLayer(cam, mapRef.current, s.from, liveLayer, 1 / settledRef.current.k, mid, flights.current, fitsWasRef.current, fitsRef.current)
    }
    if (s.gone.length || s.goneFields?.length) timers.push(window.setTimeout(() => setShown((p) => (p && p.tid === s.tid ? { ...p, gone: [], goneFields: undefined } : p)), GONE_MS))
    if (s.layers.length > 1) {
      // the layer fading out is already aria-hidden, out of the tab order and lets pointers through; inert would restyle all of it inside the click
      const active = document.activeElement
      for (const ly of cam.querySelectorAll<HTMLElement>('.hv5-em-ly[data-out]')) {
        if (active instanceof HTMLElement && ly.contains(active)) {
          const id = active.dataset.eid
          const next = (id ? cam.querySelector<HTMLElement>(`.hv5-em-ly:not([data-out]) > .hv5-em-t[data-eid="${cssEscape(id)}"]:not([data-out])`) : null)
            ?? cam.querySelector<HTMLElement>('.hv5-em-ly:not([data-out]) > :is(.hv5-em-t, .hv5-em-mo)[tabindex="0"]')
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
    if (event.target instanceof Element && event.target.closest('.hv5-em-fl, .hv5-em-zo')) return
    // the Emotes page (P4): a finger scrolls and a pinch zooms the page, never the map
    if (providerSplit && event.pointerType === 'touch') return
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
  const select = (id: string, opener: HTMLElement) => {
    mapOpener.current = opener
    lockScroll.current = 'nearest'
    setSel((prev) => (prev === id ? null : id))
  }
  // P3: a "+N more" tile flies the camera onto itself and opens; a keyboard (or a click that focused it) moves on to its first emote
  const openFold = (f: MapFold, focusIn: boolean) => {
    hide()
    setAskedFold(f.key)
    foldFocus.current = focusIn ? f.key : null
    moveCam(fieldMapView(f, W, VH), FLY_MS)
  }
  // one click handler for every tile
  const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const foldEl = event.target instanceof Element ? event.target.closest<HTMLElement>('button.hv5-em-mo') : null
    if (foldEl) {
      const f = layout?.folds.find((x) => x.key === foldEl.dataset.more)
      if (f && !foldEl.closest('[data-out]') && event.detail <= 1) openFold(f, event.detail === 0 || document.activeElement === foldEl)
      return
    }
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>('button.hv5-em-t') : null
    const id = el?.dataset.eid
    if (!el || !id || el.closest('[data-out]') || event.detail > 1) return
    selBefore.current = { id: sel, at: event.timeStamp }
    select(id, el)
  }
  // a double-click zooms 3× at the point, or back out; its two clicks leave the selection as it was
  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('.hv5-em-fl, .hv5-em-zo, .hv5-em-mo')) return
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
  // the keyboard's stops: the tiles drawn, then each shut "+N more" tile (P3)
  const navItems = useMemo<readonly NavItem[]>(() => {
    if (!layout?.folds.length) return shownTiles
    return [...shownTiles, ...layout.folds.filter((f) => (!f.parent || open.has(f.parent)) && !open.has(f.key))]
  }, [layout, shownTiles, open])
  // a fold opened from the keyboard hands focus to its first emote
  useEffect(() => {
    const key = foldFocus.current
    if (!key || !open.has(key)) return
    foldFocus.current = null
    const first = shownTiles.find((t) => t.in === key)
    const el = first && camRef.current?.querySelector<HTMLElement>(`.hv5-em-ly:not([data-out]) > button.hv5-em-t[data-eid="${cssEscape(first.a.id)}"]:not([data-out])`)
    if (!first || !el) return
    setFocusId(first.a.id)
    el.focus({ preventScroll: true })
  }, [open, shownTiles])
  /** Zoomed in, the keyboard brings its tile into view. */
  const showTile = (t: Rect) => {
    const to = mapViewShowing(goalRef.current, t, W, VH)
    if (to !== goalRef.current) moveCam(to, 1)
  }
  const onFocus = (event: ReactFocusEvent<HTMLDivElement>) => {
    focusedTile.current = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('button.hv5-em-t, button.hv5-em-mo') : null
    const foldEl = event.target instanceof Element ? event.target.closest<HTMLElement>('button.hv5-em-mo') : null
    if (foldEl) {
      const f = isFocusVisible(foldEl) ? layout?.folds.find((x) => x.key === foldEl.dataset.more) : undefined
      if (f) showTile(f)
      hide()
      return
    }
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>('button.hv5-em-t') : null
    if (!el || !isFocusVisible(el)) return
    const t = shownTiles.find((x) => x.a.id === el.dataset.eid)
    if (t) showTile(t)
    setOn({ id: el.dataset.eid!, el })
  }
  const onBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    if (event.relatedTarget) focusedTile.current = null
    if (!(event.relatedTarget instanceof Node) || !mapRef.current?.contains(event.relatedTarget)) hide()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>('button.hv5-em-t, button.hv5-em-mo') : null
    if (!el) return
    const fromId = el.dataset.eid ?? (el.dataset.more ? foldNav(el.dataset.more) : '')
    const from = navItems.find((n) => navIdOf(n) === fromId)
    if (!from) return
    const dir = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, [number, number]>)[event.key]
    let next: NavItem | null = null
    if (dir) next = nearestTile(navItems, from, dir[0], dir[1])
    else if (event.key === 'Home') next = navItems[0] ?? null
    else if (event.key === 'End') next = navItems[navItems.length - 1] ?? null
    else return
    event.preventDefault()
    if (!next) return
    const which = 'a' in next ? `button.hv5-em-t[data-eid="${cssEscape(next.a.id)}"]` : `button.hv5-em-mo[data-more="${cssEscape(next.key)}"]`
    const target = camRef.current?.querySelector<HTMLElement>(`.hv5-em-ly:not([data-out]) > ${which}:not([data-out])`)
    if (!target) return
    setFocusId(navIdOf(next))
    showTile(next)
    // the view moves itself; the browser must not scroll the clipped map
    target.focus({ preventScroll: true })
  }

  /* ---------- Find emote (3A, 11-02): typing highlights an emote and flies to it; Esc or the × clears ---------- */
  const [findText, setFindText] = useState('')
  // `from`: the window the search key widened from (E1); `win`: the window the match was found in
  const [found, setFound] = useState<{ id: string; n: number; from?: HubEmoteWindow; win: HubEmoteWindow } | null>(null)
  // 'wider': not in this window, but in the whole answer; 'provider': not in the provider shown alone, but in another
  const [findMiss, setFindMiss] = useState<'nowhere' | 'wider' | 'provider' | null>(null)
  const flyFound = useRef<string | null>(null)
  const findIdentity = useRef<{ id?: string; variant?: string }>({})
  /**
   * The best match in this window; `pick` (Enter, the search key, the hub search) also selects it. A window that misses
   * widens to the whole answer only on a pick (E1, 11-02: its chip then switches); typing just says the whole answer has it.
   */
  const runFind = (text: string, pick: boolean, exactId?: string, variant?: string): boolean => {
    if (!data) return false
    // an exact id names one emote, whatever its name matches; without one, the best match by name as before
    const match = (rows: readonly { a: HubEmoteAgg; v: number }[]) => {
      if (exactId) return rows.find((x) => x.a.id === exactId)?.a ?? null
      if (variant) {
        const hits = rows.filter(({ a }) => a.e.name === text && emoteVariant(a.id) === variant)
        return hits.length === 1 ? hits[0]!.a : null
      }
      return findMapEmote(rows, text)?.a ?? null
    }
    let hit = match(layout?.ranked ?? [])
    let from: HubEmoteWindow | undefined
    let wider = false
    let other = false
    if (!hit && only) {
      // another provider has it in this window: a pick shows every provider again
      const every = match(data.emotes.map((a) => ({ a, v: emoteMapValue(a, view, data) })).filter((x) => x.v > 0))
      if (every && pick) {
        hit = every
        setProvider('all')
      } else other = Boolean(every)
    }
    // a picked hour is the page's to change, so the search never widens past it
    if (!hit && !other && view !== 'all' && !isEmoteRange(view)) {
      const wide = match(data.emotes.map((a) => ({ a, v: emoteMapValue(a, 'all', data) })).filter((x) => x.v > 0))
      if (wide && pick) {
        hit = wide
        if (only && splitFieldOf(wide.prov) !== only) setProvider('all')
        from = view
        setWin('all')
      } else wider = Boolean(wide)
    }
    setFindMiss(hit ? null : other ? 'provider' : wider ? 'wider' : 'nowhere')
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
    if (pick) {
      mapOpener.current = document.activeElement === findRef.current ? findRef.current : null
      setSel(id)
    }
    return true
  }
  const clearFind = () => {
    findIdentity.current = {}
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
    // P3: a folded emote opens the folds it sits in
    if (t.in) setAskedFold(t.in)
    moveCam(tileMapView(t, W, VH), FLY_MS)
  }, [found, layout, W, VH, moveCam])
  // a chip that changes the window asks again, so neither a 'not in this window' line nor a match outlives the window
  // it names (E1; a 24h match kept its line after a tap back to 30m on real phones, 11-03)
  // (the Emotes page: so does a range step or another provider)
  const missView = useRef({ view, cut: cutKey })
  useEffect(() => {
    const was = missView.current
    if (sameEmoteWindow(was.view, view) && was.cut === cutKey) return
    missView.current = { view, cut: cutKey }
    if (was.cut === cutKey && findMiss !== 'wider' && findMiss !== 'provider' && (!found || sameEmoteWindow(found.win, view))) return
    if (findIdentity.current.id || findIdentity.current.variant || findText.trim().length >= 2) {
      runFind(findText, false, findIdentity.current.id, findIdentity.current.variant)
    } else if (found) {
      setFound(null)
      moveCam(MAP_VIEW_1X, FLY_MS)
    }
  }, [view, cutKey, layout])
  // the hub search's pick: fill the box, select the emote and bring the map into view, once per request
  const askedFind = useRef(0)
  useEffect(() => {
    if (!findRequest || findRequest.n === askedFind.current || !data || !layout) return
    askedFind.current = findRequest.n
    if (!findRequest.name) {
      clearFind()
      setSel(null)
      return
    }
    findIdentity.current = { id: findRequest.id, variant: findRequest.variant }
    setFindText(findRequest.name)
    const hit = runFind(findRequest.name, true, findRequest.id, findRequest.variant)
    if (!hit && onLockChange) setSel(null)
    const behavior = reduce ? 'auto' : 'smooth'
    const sec = mapRef.current?.closest('section')
    // call 30: on the Emotes page with the lock under the map (a phone, with Trending stacked under it), a pick that
    // finds its emote scrolls to the opened emote, not the map: its tile is ringed (selected, found) on the map above,
    // and the lock's Clear, which the page gives focus, is on screen. An empty lock takes no room (.hv5-lock:empty), so
    // where it opens is read off its column, and the scroll waits until it has opened (the lockScroll effect); a lock
    // already showing this emote is scrolled to at once. Beside the map, on the Hub, on a miss (the map's search line
    // says why) or with nothing laid out, the map comes into view as before.
    const column = lockSlot?.parentElement
    const secBox = providerSplit && column ? sec?.getBoundingClientRect() : undefined
    if (hit && lockSlot && column && secBox && secBox.height > 0 && column.getBoundingClientRect().top >= secBox.bottom - 1) {
      if (lockSlot.childElementCount > 0 && findRequest.id != null && findRequest.id === sel) lockSlot.scrollIntoView?.({ block: 'start', behavior })
      else lockScroll.current = 'start'
      return
    }
    sec?.scrollIntoView({ block: 'start', behavior })
  }, [findRequest, data, layout])
  const foundAgg = found ? data?.byId.get(found.id) : undefined
  const wideLabel = chips.find((c) => c.win === 'all')?.label ?? data?.windowLabel ?? ''
  const onlyName = only ? emoteFieldName(only, true) : ''
  const findLine = !data
    ? ''
    : findMiss === 'wider'
      ? `Not in ${emoteWindowThe(data, view)}. ${touch ? 'Search' : 'Press Enter'} to look in ${wideLabel}.`
      : findMiss === 'provider'
        ? `Not a ${onlyName} emote. ${touch ? 'Search' : 'Press Enter'} to show all providers.`
        : findMiss
        ? `No emote matches “${findText.trim()}” here.${touch ? '' : ' Esc clears.'}`
        : foundAgg
          ? found?.from !== undefined
            ? `${foundAgg.e.name} is marked on the map (${wideLabel}; not in the ${emoteWindowWords(data, found.from)}).`
            : `${foundAgg.e.name} is marked on the map.`
          : ''

  const tabId = layout && navItems.some((n) => navIdOf(n) === focusId) ? focusId : navItems[0] ? navIdOf(navItems[0]) : null
  const onAgg = on ? data?.byId.get(on.id) : undefined
  const meta = data && layout ? emoteMapMeta(data, layout, view, historyBehind, only ? onlyName : null, providerSplit) : ''
  const windowWords = data ? emoteWindowWords(data, view) : 'last 24 h'
  // "the last 24 h"; a picked hour's own label ("3:00–4:00 PM")
  const theWords = data ? emoteWindowThe(data, view) : 'the last 24 h'
  // the labels promise where it's used only once its read has answered for this window (a lock makes the read)
  const [whereOk, setWhereOk] = useState<HubApiWindow | null>(null)
  const onWhere = useCallback((w: HubApiWindow, ok: boolean) => setWhereOk((was) => (ok ? w : was === w ? null : was)), [])
  const whereShown = intervalWindow ? whereOk === intervalWindow || readHubEmoteWhere(intervalWindow) !== null : false
  const showsWhat = whereShown ? 'when and where it’s used' : 'when it’s used'
  // one provider alone: its tiles' shares stay shares of every emote use in the window, and say so
  const shareTotal = layout ? layout.shareTotal ?? layout.total : 0
  const shareOf = (v: number) => emoteSharePct(shareTotal > 0 ? (v / shareTotal) * 100 : 0)
  // the Emotes page's switch counts and legend: every provider's emotes and share in this window
  const totals = useMemo(() => (providerSplit && data ? emoteProviderTotals(data, view) : null), [providerSplit, data, view])
  const pickProvider = (p: ProviderPick) => {
    hide()
    setProvider(p)
  }
  // the Emotes page's Providers card: its pick sets the switch, once per request; the map comes into view when it is off screen
  const askedProvider = useRef(0)
  useEffect(() => {
    if (!providerSplit || !providerRequest || providerRequest.n === askedProvider.current) return
    askedProvider.current = providerRequest.n
    const want = providerRequest.provider
    // as the switch's own button: a provider with no emotes in this view stays off
    if (want !== 'all' && want !== provider && totals && totals.by[want].n === 0) return
    pickProvider(want)
    const box = mapRef.current?.getBoundingClientRect()
    if (box && (box.bottom < 60 || box.top > window.innerHeight - 60)) {
      mapRef.current?.closest('section')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
    }
  }, [providerRequest, providerSplit])
  const providerChanged = useRef(onProviderChange)
  providerChanged.current = onProviderChange
  useEffect(() => {
    providerChanged.current?.(provider)
  }, [provider])
  const paceWhy = rangeView ? 'Pace is off while an hour is picked' : 'Pace needs a longer window'
  const slot = (data?.bucketMinutes ?? 0) * 60_000
  // the rows end at the last closed interval: "now" only while that is recent, as on a saved copy it is not
  const fresh = data ? nowMs - (grid?.end ?? data.t1) <= 2 * slot + 60_000 : false
  // the locked emote's view: under the map, or (1A) in the page's lock row across both columns
  const lockView = selected && data && grid ? (() => {
    const uses = emoteMapValue(selected, view, data)
    const span = (grid.end - grid.start) / 60_000
    // R2: refilled minutes count, as lower bounds; times floor, so they never read more than was there
    const got = dayGridDuration(grid.recordedMinutes)
    const of = dayGridDuration(span)
    // where both floor to the same words ("23 h of 23 h"), say what is missing instead
    const missing = span - grid.recordedMinutes - grid.refilledMinutes
    const time = grid.refilledMinutes > 0
      ? ` · ${got} live, ${dayGridDuration(grid.refilledMinutes)} refilled${missing > 0 ? `, ${dayGridDuration(missing)} not recorded` : ''}`
      : grid.recordedMinutes < span ? (got === of ? ` · ${dayGridDuration(span - grid.recordedMinutes)} not recorded` : ` · ${got} of ${of} recorded`) : ''
    return (
      <>
        {/* 4A (11-22): its picture, name and provider, its uses and share, and a clear that never wraps */}
        <div className="hv5-el-h hv5-el-lk">
          <span className="hv5-el-pic"><EmotePic a={selected} size={32} /></span>
          <span className="hv5-el-ti"><b>{selected.e.name}</b><span>{providerName(selected.prov)} emote</span></span>
          <span className="hv5-el-facts">
            {grid.marks.refill ? 'At least ' : ''}{formatHubInt(uses)} counted uses in {theWords} · {shareOf(uses)} {only ? 'of all counted uses' : 'of counted uses'}{time}
          </span>
          <button type="button" className="hv5-el-clear" title="Clear" onClick={releaseLock}><span className="hv5-vh">Clear</span><HubV5Icon name="x" /></button>
        </div>
        {/* the board's stand-in strip: the page window's history is behind, so the lock shows the live pool's window */}
        {historyBehind ? <p className="hv5-el-standin"><i aria-hidden="true" />{historyBehind}. Showing {theWords}, live.</p> : null}
        <LockBody
          key={`${selected.id}|${viewKey}`}
          a={selected}
          grid={grid}
          data={data}
          view={view}
          windowWords={windowWords}
          fresh={fresh}
          intervalWindow={intervalWindow}
          onWhere={onWhere}
          wide={Boolean(lockSlot)}
          after={<div className="hv5-el-foot"><Link to={`/analytics/moments?emote=${encodeURIComponent(selected.e.name)}`}>Open in Moments →</Link></div>}
        />
      </>
    )
  })() : null

  const pickWin = (w: HubEmoteWindow) => {
    hide()
    setWin(w)
    if (rangeView) {
      setRangeOff(rangeKey)
      onWindowPick?.()
    }
  }
  const findField = (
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
          findIdentity.current = {}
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
            runFind(findText, true, findIdentity.current.id, findIdentity.current.variant)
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
  )
  const zoomGroup = (
    <span className="hv5-em-zoom" role="group" aria-label="Map zoom">
      {/* written as the camera moves, never by a render (A) */}
      <span ref={readRef} className="hv5-em-zr">1.0×</span>
      <button type="button" className="hv5-em-zb" aria-label="Zoom out" disabled={!edge.zoomed} onClick={() => zoomBy(1 / 1.6)}>−</button>
      <button type="button" className="hv5-em-zb" aria-label="Zoom in" disabled={edge.max} onClick={() => zoomBy(1.6)}>+</button>
      <button type="button" className="hv5-em-zb" disabled={!edge.zoomed} onClick={resetZoom}>Reset</button>
    </span>
  )
  const windowChips = (
    <span className="hv5-seg" role="group" aria-label="Emote map window">
      {chips.map((c) => (
        // a picked hour (the Emotes page's range) presses none; a chip lets go of it
        <button key={String(c.win)} type="button" aria-pressed={!rangeView && pressed === c.win} onClick={() => pickWin(c.win)}>
          {c.label}
        </button>
      ))}
    </span>
  )
  // P4: on a phone the window is one menu; a picked hour shows as its own, unpickable entry
  const windowMenu = (
    <label className="hv5-emp-win">
      <span className="hv5-vh">Emote map window</span>
      <select
        value={rangeView ? 'range' : String(pressed)}
        onChange={(event) => {
          const c = chips.find((x) => String(x.win) === event.target.value)
          if (c) pickWin(c.win)
        }}
      >
        {rangeView ? <option value="range" disabled>{rangeView.label}</option> : null}
        {chips.map((c) => <option key={String(c.win)} value={String(c.win)}>{c.label}</option>)}
      </select>
    </label>
  )
  // the colour switch: provider frames on neutral tiles, or today's pace heat; a picked hour has no pace
  const colourSwitch = (
    <span className="hv5-emp-col">
      <span className="hv5-emp-cl" id="hv5-emp-col-l">Color</span>
      <span className="hv5-seg" role="group" aria-labelledby="hv5-emp-col-l">
        <button type="button" aria-pressed={!heat} onClick={() => setColour('provider')}>Provider</button>
        <button
          type="button"
          aria-pressed={heat}
          aria-disabled={!paceShown || undefined}
          aria-describedby={paceShown ? undefined : PACE_WHY_ID}
          onClick={() => { if (paceShown) setColour('pace') }}
        >
          Pace
        </button>
      </span>
      {paceShown ? null : <span className="hv5-emp-why" id={PACE_WHY_ID}>{paceWhy}</span>}
    </span>
  )
  const ranked = layout?.ranked ?? []
  const listed = providerSplit && listAll ? ranked : ranked.slice(0, LIST_ROWS)
  // P5: what a "—" in the list means, only when one shows (Busiest this hour says it the same way)
  const unknownShown = data && paceShown && listed.some((x) => emoteChange(x.a, data.windowLabel, data.intervals).text === EMOTE_CHANGE_UNKNOWN)
  // the Emotes page says what a count counts once, at its foot
  const listNote = [
    data && !providerSplit && layout?.ranked.length ? emoteCountedNote(data) : null,
    unknownShown ? `${EMOTE_CHANGE_UNKNOWN}: too little history to compare.` : null,
  ].filter(Boolean).join(' ')
  const gapLine = gapNote ? <p className="hv5-el-note" role="status" data-testid="emotes-gap-note">{gapNote}</p> : null
  const tallButton = (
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
  )

  return (
    <section ref={secRef} id="emotes" className="hv5-sec hv5-emotes" aria-labelledby={H_ID} aria-busy={loading || undefined} data-split={providerSplit || undefined} data-compact={compact || undefined}>
      <div className="hv5-rh hv5-em-rh">
        <h2 id={H_ID}>Emote map</h2>
        {data ? <HubToggletip tip={emoteMapTip(data, providerSplit)} label="About the emote map" /> : null}
        {data ? (
          <span className="hv5-end">
            {compact && chips.length ? windowMenu : null}
            {findField}
            {compact ? (
              <button type="button" className="hv5-emp-fbtn" aria-expanded={filtersOpen} aria-controls={FILTERS_ID} onClick={() => setFiltersOpen((o) => !o)}>
                Filters
              </button>
            ) : zoomGroup}
            {!compact && chips.length ? windowChips : null}
          </span>
        ) : null}
        {data ? <span className="hv5-meta hv5-em-meta" id={META_ID}>{meta}</span> : null}
        {data ? (
          <span className={findMiss ? 'hv5-meta hv5-em-fmsg' : 'hv5-vh'} role="status">
            {findLine}
          </span>
        ) : null}
      </div>
      {/* P4: a phone's display settings, under its control row */}
      {compact && data ? (
        <div className="hv5-emp-filters" id={FILTERS_ID} role="group" aria-label="Map display" hidden={!filtersOpen}>
          {totals ? colourSwitch : null}
          {tallButton}
        </div>
      ) : null}
      {providerSplit && data && totals ? (
        <div className="hv5-emp-bar">
          {/* the provider switch: every provider, or one alone; one with no emotes in this window says so and stays off.
              On a phone each carries its share of counted uses, in place of the legend (P4) */}
          <span className="hv5-seg hv5-emp-prov" role="group" aria-label="Providers on the map">
            <button type="button" aria-pressed={provider === 'all'} onClick={() => pickProvider('all')}>
              All{compact ? null : <span className="hv5-emp-n" aria-hidden="true">{formatHubInt(EMOTE_PROVIDERS.reduce((s, p) => s + totals.by[p].n, totals.by.other.n))}</span>}
            </button>
            {EMOTE_PROVIDERS.map((p) => {
              const n = totals.by[p].n
              const name = emoteFieldName(p, true)
              const off = n === 0 && provider !== p
              const v = totals.by[p].v
              const share = v > 0 && totals.total > 0 ? emoteSharePct((v / totals.total) * 100) : PROVIDER_NOT_COUNTED
              return (
                <button
                  key={p}
                  type="button"
                  data-field={p}
                  aria-pressed={provider === p}
                  aria-disabled={off || undefined}
                  title={n === 0 ? `No ${name} emote made a top 10 in ${theWords}` : undefined}
                  onClick={() => { if (!off) pickProvider(p) }}
                >
                  <i aria-hidden="true" />{name}<span className="hv5-emp-n" aria-hidden="true">{compact ? share : formatHubInt(n)}</span>
                  <span className="hv5-vh">{!n ? `, no ${name} emote made a top 10 in ${theWords}` : compact ? `, ${share} of counted uses` : `, ${formatHubInt(n)} ${n === 1 ? 'emote' : 'emotes'}`}</span>
                </button>
              )
            })}
          </span>
          {compact ? null : colourSwitch}
        </div>
      ) : null}
      {data ? (
        <>
          {/* P4: a phone's zoom, on the map's top right, centred on the frames' top line as the board draws it. It sits
              outside the map, which clips, so the buttons can reach above its edge. */}
          {compact ? (
            <span className="hv5-em-zo" role="group" aria-label="Map zoom">
              <button type="button" className="hv5-em-zb" aria-label="Zoom in" disabled={edge.max} onClick={() => zoomBy(1.6)}>+</button>
              <button type="button" className="hv5-em-zb" aria-label="Zoom out" disabled={!edge.zoomed} onClick={() => zoomBy(1 / 1.6)}>−</button>
              {edge.zoomed ? <button type="button" className="hv5-em-zb" onClick={resetZoom}>Reset</button> : null}
            </span>
          ) : null}
          <div
            ref={mapRef}
            className={`hv5-em-map${panning ? ' hv5-em-pan' : ''}`}
            role="group"
            aria-labelledby={`${H_ID} ${META_ID}`}
            aria-describedby={HELP_ID}
            data-heat={heat || undefined}
            data-zoomed={zoomed || undefined}
            // the Hub: at 1× one finger scrolls the page and two pinch the map; zoomed in, one finger pans. The Emotes page
            // (P4) leaves every touch to the browser: a pinch zooms the page, and + and − zoom the map
            style={{ '--em-h': `${prefH}px`, touchAction: providerSplit ? undefined : edge.zoomed ? 'none' : 'pan-x pan-y' } as CSSProperties}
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
                aria-label={`Zoom into ${f.name}, ${f.share} of counted uses`}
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
                      ringIds={live ? ringIds ?? hintRing : null}
                      heat={heat}
                      animatedSet={animatedSet}
                      inWords={`in ${theWords}`}
                      shareWords={only ? 'of all counted uses' : 'of counted uses'}
                      hourOk={paceShown}
                      windowLabel={data.windowLabel}
                      intervals={data.intervals}
                      goneFields={live ? cur?.goneFields : undefined}
                      open={live ? open : NO_IDS}
                      foldFaces={foldFaces}
                      foldHint={compact ? 'tap to zoom' : 'click to zoom'}
                    />
                  )
                })}
              </div>
            </div>
            {/* the Emotes page: a provider shown alone, or a picked hour, with nothing to lay out */}
            {providerSplit && layout && !layout.count ? (
              <p className="hv5-emp-empty">{only ? `No ${onlyName} emote made a top 10 in ${theWords}.` : `No emote made a top 10 in ${theWords}.`}</p>
            ) : null}
            {layout && W > 0 && VH > 0 ? (
              <div className="hv5-em-mini" aria-hidden="true" data-on={edge.zoomed || undefined} style={{ height: px((MINI_W * VH) / W) }}>
                {layout.fields.map((f) => (
                  <i key={f.field} style={{ left: px((f.x / W) * MINI_W), top: px((f.y / W) * MINI_W), width: px((f.w / W) * MINI_W), height: px((f.h / W) * MINI_W) }} />
                ))}
                {/* where the view is: written as the camera moves (A) */}
                <b ref={miniBoxRef} />
              </div>
            ) : null}
            {/* the Emotes page: The day in emotes pins its hour bar here while Play runs; it says nothing the strip's own line does not */}
            {hourSlot ? <div ref={hourSlot} className="hv5-em-hourslot" aria-hidden="true" /> : null}
          </div>
          <p className="hv5-vh" id={HELP_ID}>Arrow keys move between emotes. Enter selects one and shows {showsWhat}.</p>
          {compact && !heat ? null : <div className="hv5-em-foot">
            {heat ? (
              <span className="hv5-em-heat">
                Cooling<b aria-hidden="true" />Taking off<span>last hour vs its {data.windowLabel} pace</span>
              </span>
            ) : null}
            {compact ? null : <span className="hv5-em-lg">
              {providerSplit && totals ? (
                // the Emotes page: all four providers in their order, each with its share of all counted uses in the window;
                // a provider on the map flies into its field, one that is not is a plain label
                [...EMOTE_PROVIDERS, ...(totals.by.other.n ? ['other' as const] : [])].map((p) => {
                  const f = layout?.fields.find((x) => x.field === p)
                  const v = totals.by[p].v
                  const counted = v > 0 && totals.total > 0
                  const share = counted ? emoteSharePct((v / totals.total) * 100) : PROVIDER_NOT_COUNTED
                  const name = emoteFieldName(p, true)
                  const body = <>{heat ? null : <i aria-hidden="true" />}{name}{' '}<b>{share}</b>{counted ? null : <span className="hv5-vh"> not counted</span>}</>
                  return f ? (
                    <button key={p} type="button" data-field={p} aria-label={`Zoom into ${name}, ${share} of counted uses`} onClick={() => flyTo(f)}>{body}</button>
                  ) : (
                    <span key={p} className="hv5-emp-lgx" data-field={p}>{body}</span>
                  )
                })
              ) : layout?.fields.map((f) => (
                <button key={f.field} type="button" data-field={f.field} aria-label={`Zoom into ${f.name}, ${f.share} of counted uses`} onClick={() => flyTo(f)}>
                  {heat ? null : <i aria-hidden="true" />}{f.name}{' '}<b>{f.share}</b>
                </button>
              ))}
            </span>}
            {compact ? null : tallButton}
          </div>}
          {gapLine}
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
                  <b>{only ? `Most used ${onlyName} emotes` : 'Most used'}</b>
                  {/* the map draws its smallest emotes too small to tap: the Emotes page lists every one, a full row each */}
                  {providerSplit && ranked.length > LIST_ROWS ? (
                    <button type="button" className="hv5-el-all" aria-expanded={listAll} aria-controls={listId} onClick={() => setListAll((on) => !on)}>
                      {listAll ? `Show top ${LIST_ROWS}` : `Show all ${formatHubInt(ranked.length)}`}
                    </button>
                  ) : null}
                  <span>uses counted · {only ? '% of all counted uses · ' : ''}{windowWords}{paceShown ? ` · ↗↘ last hour vs its ${data.windowLabel} pace` : ''}</span>
                </div>
                {/* a new window or provider lists afresh (every row rises); stepping hour to hour (Play the day) keeps
                    the list, so only an emote that enters it rises */}
                <ol
                  className="hv5-el-cols"
                  id={listId}
                  key={`t|${isEmoteRange(view) ? 'hour' : viewKey}${cutKey ? `|${cutKey}` : ''}`}
                  style={{ '--hv5-el-rows': Math.max(LIST_ROWS / 2, Math.ceil(listed.length / 2)) } as CSSProperties}
                >
                  {listed.map((x, i) => (
                    <li key={x.a.id} style={{ animationDelay: `${(i % LIST_ROWS) * 18}ms` }}>
                      <button
                        type="button"
                        className={paceShown ? 'hv5-el-r hv5-el-pace' : 'hv5-el-r'}
                        aria-pressed={lockSlot ? selected?.id === x.a.id : undefined}
                        onClick={(event) => select(x.a.id, event.currentTarget)}
                      >
                        <span className="hv5-el-i" aria-hidden="true">{i + 1}</span>
                        <span className="hv5-el-im" aria-hidden="true"><EmotePic a={x.a} size={24} /></span>
                        <span className="hv5-el-n" aria-hidden="true">{x.a.e.name}<small>{providerName(x.a.prov)}</small></span>
                        <span className="hv5-el-v hv5-el-cnt" aria-hidden="true">{formatHubInt(x.v)}<small>{shareOf(x.v)}</small></span>
                        {paceShown ? <Chg c={emoteChange(x.a, data.windowLabel, data.intervals)} hidden /> : <span />}
                        {/* What screen readers hear: the visible parts are hidden from them, so the name never disagrees with them (WCAG 2.5.3). */}
                        <span className="hv5-vh">{`#${i + 1} ${x.a.e.name}, ${providerName(x.a.prov)}, ${formatHubInt(x.v)} counted uses, ${shareOf(x.v)} ${only ? 'of all counted uses' : 'of counted uses'}${paceShown ? `, ${emoteChange(x.a, data.windowLabel, data.intervals).words}` : ''}. Shows ${showsWhat}.`}</span>
                      </button>
                    </li>
                  ))}
                </ol>
                {listNote ? <p className="hv5-el-note">{listNote}</p> : null}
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
              // data-emp: on the Emotes page its change chip takes the page's pace colours (call 25, hub-v5-emotes-page.css)
              <div ref={cardRef} className="hub-d3-layer hv5-layer hv5-em-card hv5-emc" data-emp={providerSplit || undefined} aria-hidden="true" style={{ left: 0, top: 0, visibility: 'hidden' }}>
                <EmoteCard a={onAgg} data={data} win={view} total={shareTotal} shareWords={only ? 'of all counted uses' : 'of counted uses'} pace={paceShown} />
              </div>,
              document.body,
            )
            : null}
        </>
      ) : loading ? (
        <>
          {/* keyed, so the answer's map is a new element rather than this one moved down under the controls */}
          <div key="skel" className="hv5-em-map hv5-em-skel" aria-hidden="true" />
          {/* the Emotes page: the room its controls, key and Most used list fill once the answer lands (hub-v5-emotes-page.css) */}
          {providerSplit ? <div key="wait" className="hv5-emp-wait" aria-hidden="true" /> : null}
        </>
      ) : (
        <>
          <p className="hv5-none">{unavailable ? 'Unavailable right now.' : 'No emote counts in this window yet.'}</p>
          {gapLine}
        </>
      )}
    </section>
  )
}

/**
 * The selected bar's strip under the session chart (F22, d3-v2
 * session-original `.bkc--below`, bucket-card.js + card-model.js sessionBar).
 *
 * In the page's flow under the chart at every width, so nothing covers the
 * plot. Read like the hub's bar lock (L1): one header row (the bucket's size,
 * its actions and close), no boxed tiles, no capitals. Under it, the time and
 * game on the left with the bar's picture (a VOD storyboard frame, or Play and
 * the reason; the game's sharp cover sits by the title, candidate 10-30,
 * PIC-2) and the VOD link beside Play; its figures, top emotes and moments
 * (the locked one marked) on the right. Under 600 px the picture is a 128 px
 * thumbnail beside the time and the rest stacks. Twitch's player loads only
 * when the viewer presses Play.
 *
 * Still the single owner of the selected-moment detail
 * (check-analytics-overlap.mjs), still `[data-selected-moment-card]`.
 * Styles: WEB/src/ui/charts/sp-session-strip.css.
 *
 * The session layout v2 renders ★C2 instead (session motion board 11 Dec,
 * #lock: one column, the picture first; see the C2 block below), styled by
 * WEB/src/ui/charts/sp-session-card-v2.css. Off: the strip above, as shipped.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { recapMomentAnalyticalOffset, type StreamEdges } from '@streampulse/pulse-core'
import { useConsoleMotion } from '../../hooks/useConsoleMotion.ts'
import type { AnalyticsMinuteRollup, AnalyticsTopEmote, PulseRecapMoment } from '../../apiTypes.ts'
import type { ReplayHeatmapDetailPoint, ReplayHeatmapPoint } from '../../types/heatmap.ts'
import {
  buildSessionBarStrip,
  formatStripClock,
  resolveBarSpan,
  STRIP_MAX_EMOTES,
  STRIP_MAX_MOMENTS,
  stripInt,
  stripRate,
  type SessionBarMoment,
  type SessionBarStripModel,
  type StripGame,
  type StripMomentItem,
} from '../../utils/sessionBarStrip.ts'
import { boxArtAtSize } from '../../utils/boxArtSize.ts'
import { findNearestRollupByOffset, rollupOffsetSeconds, untrackedSpanAround } from '../../utils/momentSelection.ts'
import type { VodLinkState } from '../../utils/twitchVodUrl.ts'
import { useVodFrame } from '../../utils/vodFrames.ts'
import { ConsoleEmoteImg } from './ConsoleEmoteImg.tsx'
import { MomentVodPanel, useVodAutoPreview, vodClockNote } from './MomentVodPanel.tsx'

export interface SelectedMomentCompactCardProps {
  /** The selected minute (the bar's first measured minute, or the pinned one). */
  rollup: AnalyticsMinuteRollup
  /** Every measured minute of the stream. */
  rollups: AnalyticsMinuteRollup[]
  startedAt?: string
  vodLinkState: VodLinkState
  topEmotesCatalog?: AnalyticsTopEmote[]
  /** Kept for the current wiring; the strip doesn't read them. */
  heatmapPoint?: ReplayHeatmapPoint | null
  heatmapDetail?: ReplayHeatmapDetailPoint | null
  onOpenAnalytics?: () => void
  onClear?: () => void
  /** Today's wiring: the recap moment nearest the selection (90 s). Used when `barMoments` is absent. */
  recapMoment?: PulseRecapMoment | null
  gameName?: string | null
  vodAlignSeconds?: number | null
  vodDurationSeconds?: number | null
  // ---- PORT-PLAN T0 (U14) ----
  /** The chart's bar (epoch ms) from `onSelectBar`; absent = the selected minute. */
  barSpan?: { startMs: number; endMs: number; levelMinutes?: number | null } | null
  /** The Moments list's entries inside the bar, with their rank (`momentsInBar`). */
  barMoments?: SessionBarMoment[] | null
  /**
   * The closest moment when the bar holds none (`nearestMomentToBar`): the Moments half shows it as one row,
   * click to jump there (board session-moments-cards-20261130, pick A1).
   */
  nearestMoment?: (SessionBarMoment & { gapSec: number; side: 'before' | 'after' }) | null
  /** The analytical offset of the moment the bar locked (`bestMomentInSpan` or a row click). */
  lockedMomentOffsetSeconds?: number | null
  /** A moment row in the strip was clicked: lock that moment (the bar stays). */
  onLockMoment?: (offsetSeconds: number) => void
  vodId?: string | null
  // ---- optional extras (requested from Page) ----
  /** Game segments: box art and a category switch inside the bar. */
  games?: StripGame[] | null
  /**
   * The page's flag: this is the channel's current live stream, still recording. Pass the same value as the
   * Moments strip's `recording`, so the bar's picture and the reel say the same line (fix, 10-30, PIC-3).
   */
  vodRecording?: boolean
  /** "N more": open the Moments list past the strip's three. */
  onShowMoreMoments?: () => void
  /** "Zoom to bucket". */
  onZoomToBar?: () => void
  /**
   * A moment card's Play was pressed (G1, 11-13): the details player starts at the moment's lead-in. The page
   * passes it only while it names the locked moment; each press is a new token.
   */
  playRequest?: { offsetSeconds: number; token: number } | null
  /** The page's stream edges (the Moments list's), so a closing-edge row says "Stream end" (E1, round 2). */
  streamEdges?: StreamEdges
  /** The host's actions for the selected minute (the portal's Save and View saved moments): in the header row. */
  actions?: ReactNode
  /**
   * The session layout v2 (session review 10 Dec, fact 6): a pick from a card, row or pin scrolls just enough to show
   * the player when under 60 % of it is on the screen, and not at all while it shows. Off: J1 and round 2 as shipped.
   */
  revealPlayer?: boolean
  /**
   * The session layout v2 (open call 21): a moment row shows its reason alone ("Emote spike"); the reaction score
   * stays in the row's accessible name and its tooltip. Off: "Emote spike · score 41" as shipped.
   */
  quietScore?: boolean
  /**
   * The session layout v2: the card is named "Selected minute" (call 33), and a minute-only moment's time prints
   * h:mm with no "about" (session review ★A). Off: "Bucket selected" and "about h:mm:ss" as shipped.
   */
  layoutV2?: boolean
  /** The session layout v2: seconds into the stream of its busiest chat minute, so that minute is named on its card (31 Dec, pick 9A). */
  busiestOffsetSeconds?: number | null
}

const ICON = {
  x: <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18" /></svg>,
  ext: <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 16 16 8M10 8h6v6" /></svg>,
  zoom: <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6" /><path d="m20 20-4.6-4.6M11 8.5v5M8.5 11h5" /></svg>,
  earlier: <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 6l-6 6 6 6" /></svg>,
  later: <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6" /></svg>,
}
// "not in the data": the chart's 45° hatch for unmeasured spans
const HATCH = (
  <svg className="bkc-hatch" viewBox="0 0 16 12" aria-hidden="true" focusable="false">
    <path d="M-3 9 6-0M1 13 14 0M7 15 19 3M13 15l6-6" stroke="#8e8e96" strokeOpacity=".7" strokeWidth="1.25" fill="none" />
  </svg>
)

// The failed state lives in the strip, so the picture's note claims box art only while the cover shows
// (fix, 10-30, PIC-3). Asked at 2x its 36x48 (candidate, 10-30, PIC-2); a failure reports the answer's URL.
function BoxArt({ src, onFail }: { src: string | null; onFail: (src: string) => void }) {
  if (!src) return null
  return (
    <img className="bkc-art" src={boxArtAtSize(src, 72, 96)} alt="" width={36} height={48} decoding="async"
      referrerPolicy="no-referrer" onError={() => onFail(src)} />
  )
}

/** 'emotes/min' may break after the slash on a 320 px phone rather than cut (SESSION-MOMENTS-5). */
function slashBreak(label: string) {
  const parts = label.split('/')
  return parts.map((part, i) => (i === 0 ? part : <span key={i}>/<wbr />{part}</span>))
}

/** The bar's three figures as plain figures (no tiles, L1); the sub line ("peak N") only where one says something. */
function Figures({ model }: { model: SessionBarStripModel }) {
  return (
    <div className="bkc-fg">
      <div className="bkc-figs">
        {model.figures.map((fig) => (
          <div key={fig.key} className="bkc-fig" title={fig.tip ?? undefined} data-strip-figure={fig.key}>
            <span className={`bkc-n${fig.value == null ? ' na' : ''}`}>{stripInt(fig.value)}</span>
            <span className="bkc-fl"><i className={`sw ${fig.key}`} aria-hidden="true" /><span>{slashBreak(fig.label)}</span></span>
            {fig.third ? <span className="bkc-u"><span className="bkc-ut">{fig.third}</span></span> : null}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Top emotes, with the provider split (the hub lock's quiet line, L1) on the label line, for the whole row. */
function TopEmotes({ model }: { model: SessionBarStripModel }) {
  const unit = model.span.levelMinutes === 1 ? 'minute' : 'bar'
  const list = model.topEmotes.slice(0, STRIP_MAX_EMOTES)
  if (!list.length) {
    return (
      <div className="bkc-emo">
        <div className="bkc-eh">
          <p className="bkc-sl"><span>Top emotes</span><span className="r">{model.topEmotesNote}</span></p>
          <Providers model={model} />
        </div>
      </div>
    )
  }
  const exact = model.topEmotesExact
  const mk = exact ? '' : '≥'
  return (
    <div className="bkc-emo">
      <div className="bkc-eh">
        <p className="bkc-sl"><span>Top emotes</span><span className="r">per min{exact ? '' : ' · ≥ = at least'}</span></p>
        <Providers model={model} />
      </div>
      <ul className="bkc-el" aria-label="Top emotes in this bar">
        {list.map((emote) => (
          <li key={emote.key}
            title={`${emote.code}: ${exact ? '' : 'at least '}${stripInt(emote.count)} uses in this ${unit}, ${mk}${stripRate(emote.perMin)}/min`}>
            <ConsoleEmoteImg src={emote.imageUrl ?? undefined} name={emote.code} width={28} height={28} fallbackClassName="bkc-noimg" />
            <span className="bkc-en">{emote.code}</span>
            <span className="bkc-ec">{mk}{stripRate(emote.perMin ?? emote.count)}</span>
          </li>
        ))}
      </ul>
      {model.namedNote ? <p className="bkc-cap">{model.namedNote}</p> : null}
    </div>
  )
}

/**
 * One moment row: rank, clock, label, edge and the minute's top emote. A row click locks that moment.
 * `nearest` is the closest moment to a bar that holds none (board session-moments-cards-20261130, pick A1):
 * the same row, its label saying how far ("Nearest · 12 min before").
 */
function MomentRow({
  item,
  nearest,
  onLockMoment,
  quietScore = false,
}: {
  item: StripMomentItem
  nearest?: string | null
  onLockMoment?: (offsetSeconds: number) => void
  quietScore?: boolean
}) {
  // quietScore: the row reads its reason alone; its name and tooltip keep "· score N" (item.label)
  const quiet = quietScore && item.reason != null && item.reason !== item.label
  const label = nearest ? `Nearest · ${nearest}` : quiet ? item.reason! : item.label
  const content = (
    <>
      <span className="rk">{item.rank ?? ''}</span>
      <span className="tm">{item.approximate ? <><span className="ab">about</span>{' '}</> : null}{item.offsetLabel}</span>
      <span className="lb" title={quiet && !nearest ? item.label : undefined}>{label}</span>
      {item.edgeLabel ? <span className="eg" data-strip-moment-edge>{item.edgeLabel}</span> : null}
      {item.topEmote ? (
        <span className="em" title={`${item.topEmote.code}: ${stripInt(item.topEmote.count)} uses in that minute`}>
          {item.topEmote.imageUrl ? (
            <ConsoleEmoteImg src={item.topEmote.imageUrl} name={item.topEmote.code} width={20} height={20} fallbackClassName="bkc-noimg sm" />
          ) : null}
          <span className="sr-only">{item.topEmote.code} </span>{stripInt(item.topEmote.count)} uses
        </span>
      ) : null}
    </>
  )
  const at = `${item.approximate ? 'about ' : ''}${item.offsetLabel}`
  const rank = item.rank != null ? ` ${item.rank}` : ''
  const aria = `Moment${rank} at ${at}, ${nearest ? `${label}, ${item.label}` : item.label}${item.edgeLabel ? `, ${item.edgeLabel}` : ''}`
  return onLockMoment ? (
    <button type="button" className={`bkc-mr${item.locked ? ' lk' : ''}`} aria-label={aria}
      aria-current={item.locked ? 'true' : undefined} data-strip-moment={item.offsetSec}
      data-strip-moment-nearest={nearest ? '' : undefined}
      onClick={() => onLockMoment(item.offsetSec)}>
      {content}
    </button>
  ) : (
    <div className={`bkc-mr${item.locked ? ' lk' : ''}`}
      aria-current={item.locked ? 'true' : undefined} data-strip-moment={item.offsetSec}
      data-strip-moment-nearest={nearest ? '' : undefined}>
      {content}
    </div>
  )
}

function Moments({
  model,
  onLockMoment,
  onShowMoreMoments,
  quietScore = false,
}: {
  model: SessionBarStripModel
  onLockMoment?: (offsetSeconds: number) => void
  onShowMoreMoments?: () => void
  quietScore?: boolean
}) {
  const items = model.moments
  if (!items.length) {
    const near = model.nearest
    return (
      <div className="bkc-mom">
        <p className="bkc-sl">
          <span>Moments</span>
          <span className="r">{near ? `none in this ${model.span.levelMinutes === 1 ? 'minute' : 'bar'}` : 'none'}</span>
        </p>
        {near ? (
          <ul className="bkc-ml">
            <li key={near.key}><MomentRow item={near} nearest={near.gapLabel} onLockMoment={onLockMoment} quietScore={quietScore} /></li>
          </ul>
        ) : null}
      </div>
    )
  }
  const shown = items.slice(0, STRIP_MAX_MOMENTS)
  const rest = Math.max(0, items.length - shown.length)
  return (
    <div className="bkc-mom">
      <p className="bkc-sl"><span>Moments</span><span className="r">{items.length}</span></p>
      <ul className="bkc-ml">
        {shown.map((item) => (
          <li key={item.key}><MomentRow item={item} onLockMoment={onLockMoment} quietScore={quietScore} /></li>
        ))}
      </ul>
      {rest > 0 ? (
        onShowMoreMoments ? (
          <button type="button" className="bkc-more" onClick={onShowMoreMoments}>{rest} more</button>
        ) : (
          <span className="bkc-more">{rest} more</span>
        )
      ) : null}
    </div>
  )
}

/** 7TV and other (= total - 7TV), per minute: one quiet line, as the hub's lock writes it (`.hbk-prov`). */
function Providers({ model }: { model: SessionBarStripModel }) {
  const p = model.providers
  if (!p) return null
  return (
    <p className="bkc-pv" title="The minutes data splits out 7TV only. Twitch, BTTV and FFZ are in other.">
      7TV <b>{stripInt(p.sevenTv)}</b> · other <b>{stripInt(p.other)}</b> per min
    </p>
  )
}

/**
 * The selection's name in the session layout v2 (call 33): "Selected minute", or "Selected 5 minutes" for a wider
 * bar. Flag off keeps "Bucket selected".
 */
export function selectedUnitWords(levelMinutes: number): string {
  return levelMinutes === 1 ? 'Selected minute' : `Selected ${levelMinutes} minutes`
}

/**
 * The zoom button in the session layout v2 (call 41), in the selection's own words: "Zoom to this minute", or
 * "Zoom to these 5 minutes" for a wider bar. Flag off keeps "Zoom to bucket".
 */
export function zoomWords(levelMinutes: number, layoutV2: boolean): string {
  if (!layoutV2) return 'Zoom to bucket'
  return levelMinutes === 1 ? 'Zoom to this minute' : `Zoom to these ${levelMinutes} minutes`
}

/** A minute with no data in plain words, with the stretch around it that has none. */
export function gapWords(span: ReturnType<typeof untrackedSpanAround>): string {
  if (!span.certain) return 'There’s no chat data for this minute'
  if (span.fromSec != null && span.toSec != null) return `Chat wasn’t tracked from ${formatStripClock(span.fromSec)} to ${formatStripClock(span.toSec)}`
  if (span.toSec != null) return `Chat wasn’t tracked before ${formatStripClock(span.toSec)}`
  return span.fromSec != null ? `Chat wasn’t tracked after ${formatStripClock(span.fromSec)}` : 'Chat wasn’t tracked here'
}

/**
 * What a screen reader hears when the strip opens or swaps (bucket-card.js `summary`). The session layout v2 (★C2,
 * 11 Dec) adds the game after the time, as the board's line does, and says a wider bar's figures are averages
 * ("Average viewers 19,455"), as its labels do.
 */
export function stripSummary(model: SessionBarStripModel, layoutV2 = false, gapLine = 'Not measured', noMoment?: string): string {
  const t = model.title.replace('–', ' to ')
  const name = layoutV2 ? selectedUnitWords(model.span.levelMinutes) : 'Bucket selected'
  const game = layoutV2 && model.category ? `, ${model.category.name}` : ''
  if (model.gap) return `${name}, ${t}${game}. ${gapLine}.`
  const parts = [`${name}, ${t}${game}`]
  for (const fig of model.figures) {
    if (fig.value == null) continue
    const avg = layoutV2 && /^avg /.test(fig.label)
    const what = fig.key === 'viewers' ? 'viewers' : fig.key === 'chat' ? 'chat' : 'emotes'
    const said = avg ? `Average ${what}` : `${what.charAt(0).toUpperCase()}${what.slice(1)}`
    parts.push(fig.key === 'viewers' ? `${said} ${stripInt(fig.value)}` : `${said} ${stripInt(fig.value)} per minute`)
  }
  const momentSaid = layoutV2 ? c2MomentSaid(model, noMoment) : null
  if (momentSaid) parts.push(momentSaid)
  else if (model.moments.length) parts.push(`${model.moments.length} moment${model.moments.length === 1 ? '' : 's'}`)
  else if (model.nearest) parts.push(`No moment in this ${model.span.levelMinutes === 1 ? 'minute' : 'bar'}. Nearest · ${model.nearest.gapLabel}`)
  return `${parts.join('. ')}.`
}

// The strip scrolls into view only when it opens from the plot (a click, a tap or Enter on a bar). A pick in the
// Moments list or a #t= link selects the same minute and keeps the page still (prod: analytics-chart-touch).
const PLOT_SELECTOR = '.spc-svg, [data-chart-plot]'
let lastPlotGesture = Number.NEGATIVE_INFINITY
let lastPointerDown = Number.NEGATIVE_INFINITY
// ★C2: the arrow keys step the lock a bar at a time, so no mark travels for them
let lastPlotKey = Number.NEGATIVE_INFINITY
const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now())
if (typeof document !== 'undefined') {
  const note = (event: Event) => {
    if (event.type === 'pointerdown') lastPointerDown = nowMs()
    const target = event.target as Element | null
    if (target && typeof target.closest === 'function' && target.closest(PLOT_SELECTOR)) {
      lastPlotGesture = nowMs()
      if (event.type === 'keydown') lastPlotKey = lastPlotGesture
    }
  }
  document.addEventListener('pointerdown', note, true)
  document.addEventListener('keydown', note, true)
}
/** True when the plot took a pointer or key press in the last second. */
export function openedFromPlot(): boolean {
  return nowMs() - lastPlotGesture < 1000
}

/** The Play token for the locked moment, or for a picked minute that holds none; null when the request names another. */
function playRequestFor(
  model: SessionBarStripModel,
  request: { offsetSeconds: number; token: number } | null | undefined,
): number | null {
  const locked = model.lockedMoment
  if (!request || model.vod.playAt == null) return null
  if (locked) return Math.abs(locked.offsetSec - request.offsetSeconds) < 1 ? request.token : null
  const { startSec, endSec } = model.span
  return endSec - startSec <= 60 && request.offsetSeconds > startSec - 1 && request.offsetSeconds < endSec ? request.token : null
}

/** Walk up from the strip to the chart that owns it and read its plot's top. */
function plotTopOf(el: HTMLElement): number {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const plot = node.querySelector(PLOT_SELECTOR)
    if (plot && !el.contains(plot)) return plot.getBoundingClientRect().top
  }
  return Number.POSITIVE_INFINITY
}

/**
 * The bottom of whatever sticks to the top of the window (the site's header, and the pinned
 * timeline under it), so the scroll never parks the plot under it. 0 when nothing does, or without layout.
 */
function stickyTopInset(self: Element): number {
  if (typeof document.elementsFromPoint !== 'function') return 0
  let inset = 0
  try {
    for (const el of document.elementsFromPoint(Math.round(window.innerWidth / 2), 1)) {
      if (self.contains(el) || el === document.documentElement || el === document.body) continue
      const pos = getComputedStyle(el).position
      if (pos !== 'fixed' && pos !== 'sticky') continue
      const r = el.getBoundingClientRect()
      if (r.top <= 1 && r.bottom > inset && r.bottom < window.innerHeight * 0.4) inset = r.bottom
    }
  } catch {
    return 0
  }
  return Math.max(inset, document.querySelector('[data-pinned-timeline="on"]')?.getBoundingClientRect().bottom ?? 0)
}

/** True when no part of `el` is on the screen (under the sticky header counts as off). */
function fullyOffScreen(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return false // no layout (jsdom): nothing to measure
  return r.bottom <= stickyTopInset(el) || r.top >= window.innerHeight
}

/** Scrolls `el` to just under the sticky header when it is fully off the screen (J1, 11-13). */
function bringIntoView(el: HTMLElement, smooth: boolean): boolean {
  if (typeof window.scrollBy !== 'function' || !fullyOffScreen(el)) return false
  const by = Math.round(el.getBoundingClientRect().top - (stickyTopInset(el) + 8))
  if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: smooth ? 'smooth' : 'auto' })
  return true
}

/** The share of `el`'s height on the screen, below the sticky header; null without layout (jsdom). */
function visibleShare(el: Element): number | null {
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return null
  if (r.height <= 0) return 0
  const shown = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, stickyTopInset(el))
  return Math.max(0, shown) / r.height
}

/** Less than `min` of `el` shows (round 2: G at 60 %, the opener at half). */
function mostlyOffScreen(el: Element, min: number): boolean {
  const share = visibleShare(el)
  return share != null && share < min
}

/**
 * Round 2 (G, J): scrolls the least that shows `el` whole when under 60 % of it is on the screen: its bottom to the
 * window's foot when it hangs below, its top under the sticky header when it hides above (or is taller than the window).
 */
function revealMostly(el: HTMLElement, smooth: boolean): boolean {
  if (typeof window.scrollBy !== 'function' || !mostlyOffScreen(el, 0.6)) return false
  const r = el.getBoundingClientRect()
  const top = stickyTopInset(el) + 8
  const by = r.top < top ? r.top - top : Math.min(r.bottom - (window.innerHeight - 8), r.top - top)
  if (Math.abs(by) > 1) window.scrollBy({ top: Math.round(by), behavior: smooth ? 'smooth' : 'auto' })
  return true
}

type Opener = { el: HTMLElement | SVGElement; offset: string | null }

/** The control that opened the details: the focused card, pin or row, never the page or the details. */
function focusedOpener(host: HTMLElement | null): Opener | null {
  const active = typeof document === 'undefined' ? null : document.activeElement
  if (!(active instanceof HTMLElement || active instanceof SVGElement) || active === document.body) return null
  if (host?.contains(active)) return null
  return { el: active, offset: active.getAttribute('data-moment-offset') }
}

// ======================================================================================
// ★C2, the locked-minute card (session motion board 11 Dec, #lock), the session layout v2 only. One column: the time's
// row carries the state (the chart's teal lock square) with the actions and Unpin; on the glass stage the three
// figures and the top three emotes share one row, one line says whether a moment is in this minute (or moves the lock
// to the nearest), then the picture at full width and where playback starts. Styles: WEB/src/ui/charts/
// sp-session-card-v2.css. A wider bar keeps its moments list.
// ======================================================================================

const C2_EASE = 'cubic-bezier(.16, 1, .3, 1)'
/** ★2A (session motion board 14 Dec): today's card's words that slide on a move (never the picture or the player). */
const SHIPPED_SLIDE = '.bkc-s, .bkc-id, .bkc-fg, .bkc-emo, .bkc-mom'

/** "avg chat/min" → "Chat/min": the card says once that a wider bar's figures are averages ("5-min avg"). */
function c2Label(label: string): string {
  const plain = label.replace(/^avg /, '')
  return `${plain.charAt(0).toUpperCase()}${plain.slice(1)}`
}

/** "this minute" or "these 5 minutes". */
function c2Unit(levelMinutes: number): string {
  return levelMinutes === 1 ? 'this minute' : `these ${levelMinutes} minutes`
}

/** The three figures, label over value; the peak and sampling stay in the tooltip. */
function C2Figures({ model }: { model: SessionBarStripModel }) {
  return (
    <div className="c2-figs">
      {model.figures.map((fig) => (
        <div key={fig.key} className="c2-fig" title={fig.tip ?? fig.third ?? undefined} data-strip-figure={fig.key}>
          <span className="c2-fl"><i className={`sw ${fig.key}`} aria-hidden="true" />{c2Label(fig.label)}</span>
          <b className={`c2-fn${fig.value == null ? ' na' : ''}`} data-c2-slide>{stripInt(fig.value)}</b>
        </div>
      ))}
    </div>
  )
}

/**
 * The top three emotes of the minute itself. A minute whose rollup names none gets one plain line, never the nearest
 * moment's emotes.
 */
function C2Emotes({ model }: { model: SessionBarStripModel }) {
  const one = model.span.levelMinutes === 1
  const list = model.topEmotes.slice(0, 3)
  if (!list.length) {
    const why = model.topEmotesNote === 'names not in this update'
      ? `Emote names for ${c2Unit(model.span.levelMinutes)} aren't in this update`
      : `No emotes named in ${c2Unit(model.span.levelMinutes)}`
    return <p className="c2-noemo" data-c2-slide data-c2-no-emotes>{why}</p>
  }
  const exact = model.topEmotesExact
  const mk = exact ? '' : '≥'
  return (
    <ul className="c2-emo" aria-label={one ? 'Top emotes, uses in this minute' : 'Top emotes, uses a minute in this bar'}
      title={model.namedNote ?? undefined}>
      {list.map((emote) => (
        <li key={emote.key} className="c2-e"
          title={one && exact
            ? `${emote.code}: ${stripInt(emote.count)} use${emote.count === 1 ? '' : 's'} in this minute`
            : `${emote.code}: ${exact ? '' : 'at least '}${stripInt(emote.count)} uses in this bar, ${mk}${stripRate(emote.perMin)}/min`}>
          <ConsoleEmoteImg src={emote.imageUrl ?? undefined} name={emote.code} width={24} height={24} fallbackClassName="bkc-noimg c2-noimg" />
          <span className="c2-en">{emote.code}</span>
          <b className="c2-ec" data-c2-slide>{mk}{stripRate(emote.perMin ?? emote.count)}<small>/min</small></b>
        </li>
      ))}
    </ul>
  )
}

/** "#3", "#3 and #7", "#3, #5 and #7". */
function rankList(ranks: number[]): string {
  const names = ranks.map((rank) => `#${rank}`)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? ''
}

/** "Moment #14", "Moments #3 and #7"; "A moment" or "2 moments" when the list's ranks aren't known. */
function c2Who(items: SessionBarStripModel['moments']): string {
  const ranks = items.map((item) => item.rank)
  const many = items.length > 1
  return ranks.every((rank): rank is number => rank != null)
    ? `${many ? 'Moments' : 'Moment'} ${rankList(ranks as number[])}`
    : many ? `${items.length} moments` : 'A moment'
}

/** What the line says for a minute without a moment: the stream's busiest minute is named as that. */
function c2NoMoment(model: SessionBarStripModel, busiestOffsetSeconds: number | null | undefined, live: boolean): string {
  const { startSec, levelMinutes } = model.span
  const busiest = levelMinutes === 1 && busiestOffsetSeconds != null && Math.abs(busiestOffsetSeconds - startSec) < 30
  return busiest ? `Busiest minute of the stream${live ? ' so far' : ''}` : `No moment in this ${levelMinutes === 1 ? 'minute' : 'bar'}`
}

/** The moment line in words, for the live summary (v2). */
function c2MomentSaid(model: SessionBarStripModel, noMoment = c2NoMoment(model, null, false)): string | null {
  const unit = model.span.levelMinutes === 1 ? 'minute' : 'bar'
  const items = model.moments
  if (items.length) return `${c2Who(items)} ${items.length > 1 ? 'are' : 'is'} in this ${unit}`
  const near = model.nearest
  if (!near) return null
  const gap = near.gapLabel.replace(/ (before|after)$/, '')
  const side = /before$/.test(near.gapLabel) ? 'earlier' : 'later'
  return `${noMoment}. Nearest: ${near.rank != null ? `moment #${near.rank}` : 'a moment'}, ${gap} ${side}`
}

/** One line: the moments in this minute, or a button that moves the lock to the nearest one. */
function C2MomentLine({ model, noMoment, onLockMoment }: { model: SessionBarStripModel; noMoment: string; onLockMoment?: (offsetSeconds: number) => void }) {
  const items = model.moments
  if (items.length) {
    const many = items.length > 1
    const who = c2Who(items)
    return (
      <p className="c2-mo" data-c2-slide data-c2-moment-line>
        <b>{who}</b> {many ? 'are' : 'is'} in this minute
      </p>
    )
  }
  const near = model.nearest
  if (!near) return <p className="c2-mo" data-c2-slide data-c2-moment-line>{noMoment}</p>
  const earlier = /before$/.test(near.gapLabel)
  const gap = near.gapLabel.replace(/ (before|after)$/, '')
  const content = (
    <>
      {earlier ? ICON.earlier : null}
      <span>
        <span className="q">{noMoment} ·</span>{' '}
        <b>{near.rank != null ? `Nearest: #${near.rank}` : 'Nearest moment'}</b>, <span className="c2-nw">{gap} {earlier ? 'earlier' : 'later'}</span>
      </span>
      {earlier ? null : ICON.later}
    </>
  )
  const tip = `Moment${near.rank != null ? ` #${near.rank}` : ''} at ${near.approximate ? 'about ' : ''}${near.offsetLabel} · ${near.label}`
  return onLockMoment ? (
    <button type="button" className="c2-near" data-c2-slide data-strip-moment={near.offsetSec} data-strip-moment-nearest=""
      title={tip} onClick={() => onLockMoment(near.offsetSec)}>
      {content}
    </button>
  ) : (
    <p className="c2-near" data-c2-slide data-strip-moment={near.offsetSec} data-strip-moment-nearest="" title={tip}>{content}</p>
  )
}

/** Where `el` sits inside `host`, from the offsets (transforms, such as the card's enter, don't count). */
function offsetWithin(el: HTMLElement, host: HTMLElement): { x: number; y: number } | null {
  let x = 0
  let y = 0
  for (let node: HTMLElement | null = el; node && node !== host; node = node.offsetParent as HTMLElement | null) {
    if (!host.contains(node)) return null
    x += node.offsetLeft
    y += node.offsetTop
  }
  return { x, y }
}

/** The chart's locked band (the one for this lock, not the copy of a released one). */
function lockedBandOf(host: HTMLElement): DOMRect | null {
  for (let node = host.parentElement; node; node = node.parentElement) {
    const plot = node.querySelector(PLOT_SELECTOR)
    if (!plot || host.contains(plot)) continue
    const band = [...plot.querySelectorAll<SVGElement>('[data-chart-selband]')].find((el) => !el.closest('[data-chart-selband-out]'))
    return band ? band.getBoundingClientRect() : null
  }
  return null
}

/**
 * ★C2 travel: an 8 px teal mark travels from the chart's locked band into the card's lock square (340 ms), then the
 * square settles from a little larger, and everything stays still. WAAPI, transform and opacity only. It leaves at
 * once from where the band is, as the board does (audit, 11 Dec: waiting for the band's slide launched it at about
 * 570 ms, after the words had moved), and stops at once when the card is released or unmounted. The mark lives in the
 * card's host, so a scroll during the travel moves both ends with it. Returns the stop.
 */
function travelToSquare(host: HTMLElement, square: HTMLElement): () => void {
  if (typeof square.animate !== 'function' || typeof requestAnimationFrame !== 'function') return () => {}
  let raf = 0
  let stopped = false
  let mark: HTMLElement | null = null
  let flight: Animation | null = null
  let pop: Animation | null = null
  const stop = () => {
    stopped = true
    cancelAnimationFrame(raf)
    flight?.cancel()
    pop?.cancel()
    mark?.remove()
    mark = null
  }
  // released: the chart keeps the card for its 120 ms fade, inert, in its leaving slot
  const released = () => !host.isConnected || host.closest('[inert], [data-chart-selected-detail-leaving]') != null
  const launch = (band: DOMRect): boolean => {
    const hr = host.getBoundingClientRect()
    const to = offsetWithin(square, host)
    const top = stickyTopInset(host)
    if (!to || band.right < 0 || band.left > window.innerWidth || band.bottom < top || band.top > window.innerHeight) return false
    const fx = band.left + band.width / 2 - hr.left
    const fy = Math.min(band.bottom, window.innerHeight - 8) - hr.top
    const tx = to.x + square.offsetWidth / 2
    const ty = to.y + square.offsetHeight / 2
    mark = document.createElement('i')
    mark.className = 'c2-trv'
    mark.setAttribute('aria-hidden', 'true')
    mark.setAttribute('data-c2-travel', '')
    host.appendChild(mark)
    const at = (x: number, y: number, s: number) => `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${s})`
    flight = mark.animate([
      { transform: at(fx, fy, 0.5), opacity: 0 },
      { transform: at(fx, fy, 1), opacity: 1, offset: 0.14 },
      { transform: at(tx, ty, 1), opacity: 1, offset: 0.9 },
      { transform: at(tx, ty, 1), opacity: 0 },
    ], { duration: 340, easing: C2_EASE })
    flight.onfinish = () => {
      mark?.remove()
      mark = null
      if (stopped || released()) return
      pop = square.animate([{ transform: 'scale(1.9)' }, { transform: 'none' }], { duration: 260, easing: C2_EASE })
      pop.onfinish = () => stop()
    }
    return true
  }
  const step = () => {
    if (stopped) return
    if (released()) {
      stop()
      return
    }
    if (!flight) {
      const band = lockedBandOf(host)
      if (!band) {
        stop()
        return
      }
      if (!launch(band)) {
        stop()
        return
      }
    }
    raf = requestAnimationFrame(step) // keep watching for a release while the mark is in the air
  }
  raf = requestAnimationFrame(step)
  return stop
}

/**
 * ★C2 phone reveal: how far to scroll so the card's heading and its player both show, 0 when they already do (the
 * heading whole, 60 % of the player). When both fit the window, the least scroll that shows them together; else the
 * heading just under the site's sticky header. 0 without layout (jsdom).
 */
function headAndPlayerScroll(head: HTMLElement, player: HTMLElement): number {
  const h = head.getBoundingClientRect()
  const p = player.getBoundingClientRect()
  if ((h.width === 0 && h.height === 0) || (p.width === 0 && p.height === 0)) return 0
  const top = stickyTopInset(head) + 8
  const foot = window.innerHeight - 8
  const headShown = h.top >= top - 1 && h.bottom <= foot + 1
  if (headShown && (visibleShare(player) ?? 1) >= 0.6) return 0
  if (p.bottom - h.top <= foot - top) return h.top < top ? h.top - top : Math.min(p.bottom - foot, h.top - top)
  return h.top - top
}

/**
 * Scrolls until the heading and the player show. A smooth scroll is checked once when it ends (or after 900 ms) and
 * finished at once if the page moved under it (a list closing, the player arriving); the reader's own scroll, wheel,
 * touch or key (Esc included) stops the smooth scroll where it is (audit, 11 Dec: it used to run on). Returns how far it
 * scrolled (0: it didn't), and the cancel.
 */
function revealHeadAndPlayer(head: HTMLElement, player: HTMLElement, smooth: boolean): { by: number; cancel: () => void } {
  const none = { by: 0, cancel: () => {} }
  if (typeof window.scrollBy !== 'function') return none
  // no further than the page can go, so the distance also says where the opener will be
  const room = Math.max(0, document.documentElement.scrollHeight - window.innerHeight - window.scrollY)
  const by = Math.round(Math.max(-window.scrollY, Math.min(room, headAndPlayerScroll(head, player))))
  if (Math.abs(by) <= 1) return none
  window.scrollBy({ top: by, behavior: smooth ? 'smooth' : 'auto' })
  if (!smooth) return { by, cancel: () => {} }
  let done = false
  const unhook = () => {
    done = true
    window.clearTimeout(timer)
    window.removeEventListener('scrollend', settle)
    for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.removeEventListener(type, off, true)
  }
  const off = () => {
    if (done) return
    unhook()
    window.scrollTo({ top: window.scrollY, behavior: 'instant' })
  }
  const settle = () => {
    if (done) return
    unhook()
    if (!head.isConnected || !player.isConnected) return
    const again = headAndPlayerScroll(head, player)
    if (Math.abs(again) > 1) window.scrollBy({ top: Math.round(again), behavior: 'auto' })
  }
  const timer = window.setTimeout(settle, 900)
  window.addEventListener('scrollend', settle)
  for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.addEventListener(type, off, { capture: true, passive: true })
  return { by, cancel: off }
}

/** Whether at least `min` of `el` will show once the page has scrolled `by` px (a box can't be measured mid-scroll). */
function shownAfterScroll(el: Element, by: number, min: number): boolean {
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return false
  if (r.height <= 0) return false
  const shown = Math.min(r.bottom - by, window.innerHeight) - Math.max(r.top - by, stickyTopInset(el))
  return Math.max(0, shown) / r.height >= min
}

/**
 * ★B pick + ★C2 reveal (audit, 11 Dec): how long a rail moment card that was just picked still replays its minute,
 * read from its running pick animations (sp-session-pick-v2.css `sspk-*`: the line, the bars, the dot, the emote
 * drop). The dot's ping is an after-glow and isn't waited for. 0 for anything else, or with no replay running
 * (reduced motion, a lock from the chart).
 */
function railReplayLeftMs(opener: Element): number {
  if (!opener.classList.contains('ssr-rc') || typeof opener.getAnimations !== 'function') return 0
  let left = 0
  for (const animation of opener.getAnimations({ subtree: true })) {
    const name = (animation as Animation & { animationName?: string }).animationName
    if (!name || !name.startsWith('sspk-') || name === 'sspk-ping' || animation.playState !== 'running') continue
    const end = Number(animation.effect?.getComputedTiming().endTime)
    const now = Number(animation.currentTime ?? 0)
    if (Number.isFinite(end) && Number.isFinite(now)) left = Math.max(left, end - now)
  }
  return Math.min(Math.ceil(left), 1200)
}

/** Selected bar's strip, attached beneath the session chart. */
export function SelectedMomentCompactCard({
  rollup,
  rollups,
  startedAt,
  vodLinkState,
  topEmotesCatalog,
  onClear,
  recapMoment,
  gameName,
  vodAlignSeconds,
  vodDurationSeconds,
  barSpan,
  barMoments,
  nearestMoment,
  lockedMomentOffsetSeconds,
  onLockMoment,
  vodId,
  games,
  vodRecording,
  onShowMoreMoments,
  onZoomToBar,
  playRequest,
  streamEdges,
  actions,
  revealPlayer = false,
  quietScore = false,
  layoutV2 = false,
  busiestOffsetSeconds,
}: SelectedMomentCompactCardProps) {
  const titleId = useId()
  const hostRef = useRef<HTMLDivElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const { motionEnabled } = useConsoleMotion()
  const [entering, setEntering] = useState(motionEnabled)

  const clockStart = startedAt ?? rollup.minuteTs
  const model = useMemo(() => {
    const span = resolveBarSpan({ barSpan, rollup, startedAt: clockStart })
    // Today's wiring has no bar moments: the moment matched to the selection stands in, when it is in the bar.
    let moments = barMoments ?? null
    let locked = lockedMomentOffsetSeconds ?? null
    if (!moments && recapMoment) {
      const off = recapMomentAnalyticalOffset(recapMoment)
      if (off < span.endSec && off + 60 > span.startSec) {
        moments = [{ rank: null, moment: recapMoment }]
        if (locked == null) locked = off
      }
    } else if (layoutV2 && !barSpan && locked == null && moments?.length) {
      // v2 also passes the exact minute's ranked moments ("Moment #4 is in this minute"); the matched moment
      // still plays, as the stand-in above has it
      const off = recapMoment ? recapMomentAnalyticalOffset(recapMoment) : Number.NaN
      locked = moments.some((item) => recapMomentAnalyticalOffset(item.moment) === off)
        ? off : recapMomentAnalyticalOffset(moments[0]!.moment)
    }
    return buildSessionBarStrip({
      span,
      rollups,
      startedAt: clockStart,
      topEmotesCatalog,
      games,
      gameName,
      moments: moments ?? [],
      nearestMoment: nearestMoment ?? null,
      lockedMomentOffsetSeconds: locked,
      vodLinkState,
      vodId,
      vodAlignSeconds,
      vodDurationSeconds,
      streamEdges,
      minuteTimes: layoutV2,
      averageLabels: layoutV2,
    })
  }, [layoutV2, barMoments, barSpan, clockStart, gameName, games, lockedMomentOffsetSeconds, nearestMoment, recapMoment, rollup, rollups,
    streamEdges, topEmotesCatalog, vodAlignSeconds, vodDurationSeconds, vodId, vodLinkState])

  const { vod } = model
  const frameState = useVodFrame(vod.vodId, layoutV2 && vodRecording ? null : vod.frameVodOffset)
  const frame = frameState.result?.frame ?? null
  const recording = vodRecording
    ?? (frameState.result?.reason === 'recording' || /live archive/i.test(vodLinkState.label))
  const [failedArt, setFailedArt] = useState<string | null>(null)
  const artSrc = model.category?.artUrl ?? null
  const shownArt = artSrc && failedArt !== artSrc ? artSrc : null

  // ★C2 motion. The lock's previous start, read once per move (a memo, so React's development double effects
  // don't lose it): the words slide the way the lock moved, and a fresh lock or a jump of more than a minute sends
  // the travel mark. None under reduced motion.
  const c2 = layoutV2
  const [c2Enter] = useState(motionEnabled)
  const startSec = model.span.startSec
  const committedStart = useRef<number | null>(null)
  const prevStart = useMemo(() => committedStart.current, [startSec])
  useLayoutEffect(() => {
    committedStart.current = startSec
  }, [startSec])
  const squareRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!motionEnabled || prevStart == null || prevStart === startSec) return
    const dx = startSec < prevStart ? -14 : 14
    // ★2A (session motion board 14 Dec): today's card slides its words the same way, 14 px over 200 ms
    const words = sectionRef.current?.querySelectorAll<HTMLElement>(c2 ? '[data-c2-slide]' : SHIPPED_SLIDE) ?? []
    const slides = [...words].flatMap((el) => (typeof el.animate === 'function'
      ? [el.animate([{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: C2_EASE })]
      : []))
    return () => slides.forEach((slide) => slide.cancel())
  }, [c2, motionEnabled, prevStart, startSec])
  useEffect(() => {
    if (!c2 || !motionEnabled || model.gap) return
    if (prevStart != null && Math.abs(startSec - prevStart) <= 60) return
    if (nowMs() - lastPlotKey < 1000) return // the arrow keys on the chart
    const host = hostRef.current
    const square = squareRef.current
    return host && square ? travelToSquare(host, square) : undefined
    // a move is a new start
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c2, startSec, motionEnabled])

  // 120 ms enter on the first open only (a swap keeps the strip in place); none under reduced motion
  useLayoutEffect(() => {
    if (!entering) return
    const id = requestAnimationFrame(() => setEntering(false))
    return () => cancelAnimationFrame(id)
    // first open only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // B1 (11-13, SESSION-MOMENTS-1): what opened the details (a card, a pin, a row) gets focus back when they close
  // (Clear, Esc), as the extension does. Read before anything moves focus; a pick inside the details keeps it.
  const selectionKey = `${model.span.startSec}-${model.span.endSec}:${model.lockedMoment?.offsetSec ?? ''}`
  const openerRef = useRef<Opener | null>(null)
  const openerNow = useRef<Opener | null>(null)
  useLayoutEffect(() => {
    const opener = focusedOpener(hostRef.current)
    openerNow.current = opener
    if (opener) openerRef.current = opener
  }, [selectionKey])
  useLayoutEffect(() => {
    const host = hostRef.current
    return () => {
      const active = document.activeElement
      if (active && active !== document.body && !host?.contains(active)) return // focus already moved on
      const opener = openerRef.current
      const target = opener?.el.isConnected
        ? opener.el
        : opener?.offset != null
          ? document.querySelector<HTMLElement>(`[data-moment-row][data-moment-offset="${opener.offset}"]`)
          : null
      // a tap or click (Clear, outside) keeps the page where it is; Esc or Enter brings the card back into view
      target?.focus({ preventScroll: nowMs() - lastPointerDown < 600 })
    }
  }, [])

  // A first open from the plot scrolls toward the strip, but the chart wins: it stops before the plot's top leaves
  // the window (or slides under the site's sticky header), so the locked bar and the strip's head and figures show
  // together. Swapping bars and a #t= link don't scroll.
  // J1 (11-13, SESSION-MOMENTS-2): a card, row or pin that opens the details fully off the screen (phones, pin
  // presses) scrolls them into view and moves focus to them; a desktop list pick with the details in view stays
  // still and keeps focus on the card. The live line under the strip announces them either way.
  // Round 2: focus stays on the opener only while it stays in view. When opening the details pushes the tapped
  // card off the screen (a phone, the card under the chart), focus moves to the details, which say their name.
  const allowMotion = useRef(motionEnabled)
  useLayoutEffect(() => { allowMotion.current = motionEnabled }, [motionEnabled])
  const firstOpen = useRef(true)
  const autoPlayToken = playRequestFor(model, playRequest)
  // 11-21: on a desktop pointer the picture is Twitch's player, loaded paused once the pick holds still
  const autoPreview = useVodAutoPreview()
  useEffect(() => {
    const first = firstOpen.current
    firstOpen.current = false
    const el = sectionRef.current
    if (!el) return
    if (openedFromPlot()) {
      if (!first || typeof window.scrollBy !== 'function') return
      const r = el.getBoundingClientRect()
      const top = stickyTopInset(el) + 8
      const want = Math.min(r.height, Math.round(window.innerHeight * 0.6))
      const by = Math.round(Math.min(r.top + want - (window.innerHeight - 8), r.top - top, plotTopOf(el) - top))
      if (by > 1) window.scrollBy({ top: by, behavior: motionEnabled ? 'smooth' : 'auto' })
      return
    }
    // a #t= link or a pick inside the details has no outside opener: the page stays still
    if (!openerNow.current || autoPlayToken != null) return // Play brings its player in view itself
    if (revealPlayer) {
      // v2: the player is what a pick is for. Under 60 % of it showing, scroll the least that shows it; the opener
      // keeps focus while it stays on the screen, else the details take it (they say their name)
      const player = el.querySelector<HTMLElement>('[data-moment-vod-panel]') ?? el
      const opener = openerNow.current.el
      const head = c2 ? el.querySelector<HTMLElement>('h2') : null
      if (head) {
        // ★C2 (phone reveal fix): the player sits under the time, so the scroll shows the heading and the player
        // together, and checks once that it landed. The opener keeps focus only if half of it still shows once the
        // page has moved by that much (or, with no scroll, now: on a phone the card opens above the rail and pushes
        // the card that was tapped down); else the card takes it (WCAG 2.4.11, audit 11 Dec).
        let cancelReveal = () => {}
        const reveal = () => {
          const smooth = motionEnabled && allowMotion.current
          const done = revealHeadAndPlayer(head, player, smooth)
          cancelReveal = done.cancel
          if (!(opener.isConnected && shownAfterScroll(opener, smooth ? done.by : 0, 0.5))) el.focus({ preventScroll: true })
        }
        // a rail card's pick replays its minute first (★B): the page moves once it has played; Esc, the reader's own
        // scroll or a new pick in the wait cancels the move. No wait for a card already pushed off the screen.
        const wait = motionEnabled && !mostlyOffScreen(opener, 0.5) ? railReplayLeftMs(opener) : 0
        if (wait <= 0) {
          reveal()
          return () => cancelReveal()
        }
        const unwait = () => {
          window.clearTimeout(timer)
          for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.removeEventListener(type, unwait, true)
        }
        const timer = window.setTimeout(() => {
          unwait()
          if (el.isConnected) reveal()
        }, wait)
        for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.addEventListener(type, unwait, { capture: true, passive: true })
        return () => {
          unwait()
          cancelReveal()
        }
      }
      const openerShown = opener.isConnected && !mostlyOffScreen(opener, 0.5)
      if (revealMostly(player, motionEnabled) && !openerShown) el.focus({ preventScroll: true })
      return
    }
    if (bringIntoView(el, motionEnabled)) {
      el.focus({ preventScroll: true })
      return
    }
    const opener = openerNow.current.el
    if (opener.isConnected && !mostlyOffScreen(opener, 0.5)) return // the opener is still on the screen: focus stays
    revealMostly(el, motionEnabled)
    el.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey])

  // G1 (11-13, SESSION-MOMENTS-3): a card's Play starts the details player at the moment's lead-in (the player
  // takes focus); it scrolls into view when most of it is off the screen (under 60 % showing, round 2).
  // Round 3: the player mounts a render after Play (a plain Play tile grows to 16:9; a framed one keeps its size), so
  // the reveal waits until the player is in the panel and measures it then: once, on the first size report or DOM
  // change that has the player.
  useEffect(() => {
    if (autoPlayToken == null) return
    const box = hostRef.current?.querySelector<HTMLElement>('[data-moment-vod-panel]')
    if (!box) return
    if (typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function') {
      revealMostly(box, motionEnabled)
      return
    }
    let done = false
    const attempt = () => {
      if (done || !box.querySelector('[data-vod-player-mounted]')) return
      done = true
      sized.disconnect()
      mounted.disconnect()
      revealMostly(box, motionEnabled)
    }
    const sized = new ResizeObserver(attempt)
    const mounted = new MutationObserver(attempt)
    sized.observe(box)
    mounted.observe(box, { childList: true, subtree: true })
    return () => {
      done = true
      sized.disconnect()
      mounted.disconnect()
    }
  }, [autoPlayToken, motionEnabled])

  // The screen-reader line fills after the strip mounts, so a live region that arrives with the strip still speaks.
  const gapLine = model.gap && layoutV2 ? gapWords(untrackedSpanAround(rollups, clockStart, model.span.startSec)) : undefined
  const noMoment = c2NoMoment(model, busiestOffsetSeconds, Boolean(vodRecording))
  const summary = stripSummary(model, layoutV2, gapLine, noMoment)
  const [said, setSaid] = useState('')
  useEffect(() => setSaid(summary), [summary])

  // v2 (call 33): "Selected minute" carries the width itself, so no "· 1 min" follows it
  const v2Name = layoutV2 ? selectedUnitWords(model.span.levelMinutes) : null
  const unitEyebrow = v2Name ?? (model.gap ? 'Bucket selected' : `Bucket selected · ${model.span.levelMinutes} min`)
  // what the heading says to screen readers, in one hidden line (two spans would read "0:04:00 , 1 min")
  const heard = v2Name
    ? `${v2Name}: ${model.title}`
    : model.gap ? `Bucket selected: ${model.title}` : `Bucket selected: ${model.title}, ${model.span.levelMinutes} min`
  const when = [model.clockLabel, model.zone].filter(Boolean).join(' ')
  const sw = model.category ? model.categorySwitch : null
  const unit = model.span.levelMinutes === 1 ? 'minute' : 'bar'
  const zoom = !model.gap && onZoomToBar ? onZoomToBar : null
  // Play says the VOD time, so its Twitch link beside it doesn't say it again; screen readers still hear it.
  // A minute with no chat data still has its own place in the VOD; the link shows only when it opens that very minute.
  const vodLink = vod.open && (!model.gap || (layoutV2 && vod.playAt != null && vod.subject === 'minute')) ? (
    <a className="bkc-vod" href={vod.open.href} target="_blank" rel="noopener noreferrer" data-strip-vod-link>
      {vod.playAt != null
        ? <>Open on Twitch{' '}<span className="sr-only">at {formatStripClock(vod.playAt)}</span></>
        : vod.open.label}
      {ICON.ext}
    </a>
  ) : null

  if (c2) {
    const n = model.span.levelMinutes
    const nearestRow = model.gap && onLockMoment ? findNearestRollupByOffset(rollups, clockStart, model.span.startSec) : null
    const nearestSec = nearestRow ? rollupOffsetSeconds(nearestRow, clockStart) : null
    const game = model.category ? (sw ?? model.category.name) : null
    const avg = !model.gap && n > 1 ? `${n}-min avg` : null
    const lead = vod.playAt != null ? vod.leadCaption : null
    return (
      <div ref={hostRef} className="bkc-below-host" data-selected-moment-card data-card="c2"
        data-selected-bar={`${model.span.startSec}-${model.span.endSec}`}>
        <section ref={sectionRef} tabIndex={-1} className={`bkc bkc--c2${c2Enter ? ' c2-in' : ''}`} role="region"
          aria-labelledby={titleId} data-scope="session">
          <div className="c2-h c2-p" style={{ '--i': 0 } as CSSProperties}>
            {model.category ? <BoxArt src={shownArt} onFail={setFailedArt} /> : null}
            <div className="c2-hl" data-c2-slide>
              <h2 className="c2-t" id={titleId}>
                {/* the state is the chart's teal lock square; screen readers hear its name in the heading */}
                <span ref={squareRef} className="c2-sq" aria-hidden="true" data-c2-square />
                <span className="sr-only"><span className="bkc-s c2-name">{v2Name}</span>: {model.title}</span>
                <span aria-hidden="true" data-selected-moment-time>{model.title}</span>
              </h2>
              <p className="c2-m">
                {when ? <span>{when}</span> : null}
                {avg ? <>{when ? ' · ' : ''}<span data-c2-avg>{avg}</span></> : null}
                {game ? <>{when || avg ? ' · ' : ''}<b title={sw && model.category ? `Most of this ${unit}: ${model.category.name}` : game}>{game}</b></> : null}
              </p>
              {!model.gap && model.coverage.partial ? (
                <p className="c2-m c2-prog">{HATCH}<span>{model.coverage.label}</span></p>
              ) : null}
            </div>
          </div>
          {zoom || actions ? (
            <div className="bkc-hact c2-act c2-p" style={{ '--i': 0 } as CSSProperties}>
              {zoom ? (
                <button type="button" className="bkc-qb bkc-zoom" onClick={zoom} title={zoomWords(n, true)} aria-label={`Zoom in to ${c2Unit(n)}`}>
                  {ICON.zoom}Zoom in
                </button>
              ) : null}
              {actions}
            </div>
          ) : null}
          {onClear ? (
            <div className="c2-x c2-p" style={{ '--i': 0 } as CSSProperties}>
              <button type="button" className="bkc-ib bkc-x" onClick={onClear}
                aria-label={n === 1 ? 'Unpin minute' : `Unpin ${n} minutes`} title="Unpin (Esc)">
                {ICON.x}
              </button>
            </div>
          ) : null}
          <div className="c2-st">
            {model.gap ? (
              <div className="c2-gap c2-p" style={{ '--i': 1 } as CSSProperties}>
                <span className="bkc-gapm" aria-hidden="true">{HATCH}</span>
                <p className="bkc-gt" data-gap-line>{gapLine}.</p>
                {nearestSec != null || vodLink ? (
                  <div className="c2-gapa">
                    {nearestSec != null ? (
                      <button type="button" className="c2-near" data-gap-nearest
                        onClick={() => {
                          // the button goes away with the gap, so focus moves to the card, which says its new time
                          sectionRef.current?.focus({ preventScroll: true })
                          onLockMoment?.(nearestSec)
                        }}>
                        <span>Go to the nearest tracked minute, <b>{formatStripClock(nearestSec)}</b></span>
                      </button>
                    ) : null}
                    {vodLink}
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                <div className="c2-band c2-p" style={{ '--i': 1 } as CSSProperties}>
                  <C2Figures model={model} />
                  <span className="c2-dv" aria-hidden="true" />
                  <C2Emotes model={model} />
                </div>
                <div className="c2-mw c2-p" style={{ '--i': 2 } as CSSProperties}>
                  {n === 1 ? (
                    <C2MomentLine model={model} noMoment={noMoment} onLockMoment={onLockMoment} />
                  ) : (
                    <Moments model={model} onLockMoment={onLockMoment} onShowMoreMoments={onShowMoreMoments} quietScore={quietScore} />
                  )}
                </div>
                <div className="c2-pvw c2-p" style={{ '--i': 3 } as CSSProperties} aria-busy={frameState.loading ? true : undefined}>
                  <MomentVodPanel
                    link={null}
                    vodId={vod.vodId}
                    playAt={vod.playAt}
                    playVerb={vod.playVerb}
                    leadCaption={null}
                    message={vod.message}
                    frame={frame}
                    loading={frameState.loading}
                    subject={vod.subject}
                    subjectVodStart={vod.subjectVodStart}
                    hasArt={Boolean(shownArt)}
                    recording={recording}
                    autoPlayToken={autoPlayToken}
                    preview={autoPreview}
                    pictureFirst={layoutV2}
                  />
                  {vod.playAt != null || vodLink ? (
                    <div className="c2-pvf">
                      {vod.playAt != null ? (
                        <span className="c2-at" data-c2-slide data-c2-starts
                          title={lead ? vodClockNote(lead.alignSeconds, lead.leadSeconds) : undefined}>
                          Starts {formatStripClock(vod.playAt)}
                          {lead ? <span className="c2-ld"> · {lead.leadSeconds} seconds before</span> : null}
                        </span>
                      ) : <span />}
                      {vodLink}
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </section>
        <p className="sr-only" aria-live="polite" aria-atomic="true">{said}</p>
      </div>
    )
  }

  return (
    <div ref={hostRef} className="bkc-below-host" data-selected-moment-card
      data-selected-bar={`${model.span.startSec}-${model.span.endSec}`}>
      <section ref={sectionRef} tabIndex={-1} className={`bkc bkc--below${entering ? ' bkc-enter' : ''}`} role="region" aria-labelledby={titleId} data-scope="session">
        <div className="bkc-in">
          <header className="bkc-h">
            <div className="bkc-top">
              {/* the heading below says "Bucket selected: <time>, <n> min" to screen readers (and names the
                  region), so the visible state line is not read a second time */}
              <p className="bkc-s" aria-hidden="true">{unitEyebrow}</p>
              {zoom || actions ? (
                <div className="bkc-hact">
                  {zoom ? (
                    <button type="button" className="bkc-qb bkc-zoom" onClick={zoom}>{ICON.zoom}{zoomWords(model.span.levelMinutes, layoutV2)}</button>
                  ) : null}
                  {actions}
                </div>
              ) : null}
              {onClear ? (
                <button type="button" className="bkc-ib bkc-x" onClick={onClear} aria-label="Clear selected moment" title="Close (Esc)">
                  {ICON.x}
                </button>
              ) : null}
            </div>
          </header>
          {/* the time and the figures (or the gap's line): the picture's right-hand column from 600 px
              (sp-session-strip.css) */}
          <div className="bkc-body">
            <div className="bkc-id">
              {model.category ? <BoxArt src={shownArt} onFail={setFailedArt} /> : null}
              <div className="bkc-hl">
                <h2 className="bkc-t" id={titleId}>
                  <span className="sr-only">{heard}</span>
                  <span aria-hidden="true" data-selected-moment-time>{model.title}</span>
                </h2>
                {when ? <p className="bkc-m"><span className="bkc-d bkc-dc">{when}</span></p> : null}
                {model.category ? (
                  <p className={`bkc-cat${sw ? ' bkc-sw2' : ''}`} title={sw ? `Most of this ${unit}: ${model.category.name}` : undefined}>
                    <span>{sw ?? model.category.name}</span>
                  </p>
                ) : null}
                {!model.gap && model.coverage.partial ? (
                  <p className="bkc-m bkc-prog">{HATCH}<span>{model.coverage.label}</span></p>
                ) : null}
              </div>
            </div>
            {model.gap ? (
              <div className="bkc-gap">
                <span className="bkc-gapm" aria-hidden="true">{HATCH}</span>
                <div><p className="bkc-gt">Not measured</p></div>
              </div>
            ) : (
              <Figures model={model} />
            )}
          </div>
          {model.gap ? null : (
            <div className="bkc-pvw">
              <MomentVodPanel
                link={vodLink}
                vodId={vod.vodId}
                playAt={vod.playAt}
                playVerb={vod.playVerb}
                leadCaption={vod.leadCaption}
                message={vod.message}
                frame={frame}
                loading={frameState.loading}
                subject={vod.subject}
                subjectVodStart={vod.subjectVodStart}
                hasArt={Boolean(shownArt)}
                recording={recording}
                autoPlayToken={autoPlayToken}
                preview={autoPreview}
              />
            </div>
          )}
          {/* the emotes and the moments are rows of their own under the picture and the body, so the emotes'
              chips and the moments take the card's width (sp-session-strip.css) */}
          {model.gap ? null : <TopEmotes model={model} />}
          {model.gap ? null : (
            <Moments model={model} onLockMoment={onLockMoment} onShowMoreMoments={onShowMoreMoments} quietScore={quietScore} />
          )}
        </div>
      </section>
      <p className="sr-only" aria-live="polite" aria-atomic="true">{said}</p>
    </div>
  )
}

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import type { AnalyticsStream } from '../../apiTypes.ts'
import {
  streamIsSidebarVisible,
  analyticsStreamPathSlug,
  streamSyncBadgeState,
  streamRowIsLive,
  streamSyncBadgeLabel,
  streamSyncBadgeTitle,
  type StreamSyncEvidence,
} from '../../utils/syncedLiveStream.ts'
import { count, displayStreamTitle, duration, formatDateDotTime, getLocalDateString } from '../../utils/consoleFormat.ts'
import { CoreMinuteChartsNotice } from '../CoreMinuteChartsNotice.tsx'
import { useEdgeFade } from '../../hooks/useSessionColumnFill.ts'
import {
  SIDEBAR_GAME_COVER_LIMIT,
  sidebarCategoryIdsByName,
  sidebarStreamGames,
  type SidebarGame,
} from '../../utils/streamSidebarGames.ts'
import { gameArtCandidates, initialsForGame, isKnownGenericTwitchArtwork } from './GamesPlayedStrip.tsx'
import { isTwitchPlaceholderBoxArt } from '../../utils/twitchBoxArt.ts'
import { streamListTitleTrims, type StreamTitleTrim } from '../../utils/sessionLayout.ts'

const EDGE_FADE_PX = 24
/** A list row's game cover, portrait like Twitch box art (GP-4, candidate, 10-30). */
const GAME_COVER_W_PX = 20
const GAME_COVER_H_PX = 27
/** The compact row's covers (session layout v2, page.html ★: 12 × 16). */
const SMALL_COVER_W_PX = 12
const SMALL_COVER_H_PX = 16

/*
 * Session layout v2, Expand (session motion board 11 Dec, ★A: render1 / anchor / .xp). From 1280 px, beside the
 * chart, a header button opens a 560 px panel of full titles over the chart's left edge; the chart keeps its width.
 * The panel unclips from the list's width in 300 ms and clips back in 180 ms (sp-session-streams-v2.css).
 */
type ExpandPhase = 'closed' | 'mount' | 'open' | 'closing'
/** Where focus goes once the panel closes: Expand, the list row of the stream just opened, or nowhere. */
type ExpandFocus = 'collapse' | 'expand' | { row: string } | null
/** The close's clip (180 ms) plus slack, for when no transitionend arrives. */
const EXPAND_CLOSE_FALLBACK_MS = 260
/** The first stream row in view in a list and its top relative to the list's top (negative when cut off). */
interface StreamRowAnchor { id: string; offset: number }

function streamRowById(scroller: HTMLElement, id: string): HTMLElement | null {
  for (const row of scroller.querySelectorAll<HTMLElement>('[data-stream-row-id]')) {
    if (row.dataset.streamRowId === id) return row
  }
  return null
}

/** The board's anchor(), keyed by stream id: the first row whose bottom is below the list's top. */
function firstVisibleStreamRow(scroller: HTMLElement): StreamRowAnchor | null {
  const top = scroller.getBoundingClientRect().top
  for (const row of scroller.querySelectorAll<HTMLElement>('[data-stream-row-id]')) {
    const box = row.getBoundingClientRect()
    if (box.height <= 0) continue // folded under "Show all"
    if (box.bottom > top + 1) return { id: row.dataset.streamRowId ?? '', offset: box.top - top }
  }
  return null
}

/** Scrolls `scroller` so the anchor's stream sits at the same offset from its top. */
function anchorStreamRow(scroller: HTMLElement, anchor: StreamRowAnchor | null): void {
  if (!anchor) return
  const row = streamRowById(scroller, anchor.id)
  if (!row) return
  scroller.scrollTop += row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - anchor.offset
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Focus, retried for a few frames (an element just un-inerted or un-hidden can refuse it for a frame or two). */
function focusSoon(get: () => HTMLElement | null | undefined): () => void {
  let frame = 0
  let tries = 0
  const attempt = () => {
    const el = get()
    if (el) {
      el.focus({ preventScroll: true })
      if (document.activeElement === el) {
        const rect = el.getBoundingClientRect()
        if (rect.top < 56 || rect.bottom > window.innerHeight) el.scrollIntoView?.({ block: 'center' })
        return
      }
    }
    tries += 1
    if (tries < 6 && typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(attempt)
  }
  attempt()
  return () => {
    if (frame) cancelAnimationFrame(frame)
  }
}

const ExpandIcon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={d} /></svg>
)

/**
 * One game cover in a list row (GP-4, candidate, 10-30). Id-based Twitch box
 * art only, standard then IGDB, else initials: a name-based path is a guess
 * and can land on Twitch's placeholder. Keyed by name + id by the caller, so a
 * new game starts from its first candidate.
 *
 * (fix, 10-30) A newer game's standard id cover redirects to Twitch's grey "?"
 * (checked 10-30: ttv-boxart/1419480843-144x192.jpg → 404_boxart, HTTP 200, so
 * no onError); only its _IGDB cover is real. Each cover loads with CORS, stays
 * hidden until checked, and a proven placeholder moves to the next candidate.
 */
function StreamGameCover({ name, categoryId, small = false }: SidebarGame & { small?: boolean }) {
  const candidates = useMemo(
    () => (categoryId ? gameArtCandidates(undefined, categoryId).filter((url) => !isKnownGenericTwitchArtwork(url, categoryId)) : []),
    [categoryId],
  )
  const [failed, setFailed] = useState(0)
  const [checked, setChecked] = useState<string | null>(null)
  const src = candidates[failed]
  const size = small ? { width: SMALL_COVER_W_PX, height: SMALL_COVER_H_PX } : { width: GAME_COVER_W_PX, height: GAME_COVER_H_PX }
  if (!src) {
    return (
      <span
        className="grid shrink-0 place-items-center overflow-hidden rounded-sm bg-white/10 text-xs font-bold leading-none tracking-tighter text-zinc-300"
        style={size}
        data-game-cover="initials"
      >
        {initialsForGame(name)}
      </span>
    )
  }
  return (
    <img
      key={src}
      src={src}
      alt=""
      width={size.width}
      height={size.height}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      crossOrigin="anonymous"
      className="block shrink-0 rounded-sm bg-white/10 object-cover"
      style={checked === src ? size : { ...size, opacity: 0 }}
      data-game-cover="art"
      onLoad={(event) => {
        const url = src
        void isTwitchPlaceholderBoxArt(event.currentTarget).then((placeholder) => {
          if (!placeholder) setChecked(url)
          else setFailed((index) => (candidates[index] === url ? index + 1 : index))
        })
      }}
      onError={() => setFailed((index) => index + 1)}
    />
  )
}

/**
 * A row's games (GP-4, candidate, 10-30): up to 3 covers, their names as
 * Twitch writes them on at most two lines, and "+N" for the rest. Replaces the
 * uppercase "Games played: …" chip; the words stay for screen readers and the
 * hover title. Covers are decorative; the names carry the meaning.
 */
function StreamRowGames({ games, small = false }: { games: SidebarGame[]; small?: boolean }) {
  const shown = games.slice(0, SIDEBAR_GAME_COVER_LIMIT)
  const more = games.length - shown.length
  return (
    <span
      className="flex min-w-0 max-w-full items-center gap-1.5"
      title={`Games played: ${games.map((game) => game.name).join(' · ')}`}
      data-stream-games
    >
      <span className="sr-only">{`Games played: ${games.map((game) => game.name).join(', ')}`}</span>
      <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
        {shown.map((game) => <StreamGameCover key={`${game.name}:${game.categoryId ?? ''}`} {...game} small={small} />)}
      </span>
      <span
        className={small
          ? 'min-w-0 truncate text-xs leading-4 text-zinc-400'
          : 'line-clamp-2 min-w-0 break-words text-xs font-semibold leading-[14px] text-zinc-300'}
        aria-hidden="true"
        data-stream-games-names
      >
        {shown.map((game) => game.name).join(' · ')}
      </span>
      {more > 0 ? (
        <span className="shrink-0 text-xs font-bold tabular-nums text-zinc-400" aria-hidden="true" data-stream-games-more>
          +{more}
        </span>
      ) : null}
    </span>
  )
}

export function StreamSidebar({
  login,
  streams,
  activeID,
  isLiveView,
  liveState,
  liveStreamId,
  activeLive,
  syncing,
  syncedOnly,
  onSyncedOnlyChange,
  coreMinuteChartsBlocked = false,
  activeRollupStats,
  activeSyncEvidence,
  activeMinutesUnavailable = false,
  buildSessionPath,
  buildChannelPath,
  liveSessionPath,
  loading = false,
  loadFailed = false,
  retrying = false,
  onRetry,
  showLiveRow = true,
  streamsPartial = false,
  compactRows = false,
}: {
  login: string
  streams: AnalyticsStream[]
  /** The first stream list request is in flight; a later poll of a failed list keeps the failure shown. */
  loading?: boolean
  /**
   * `streams` is only the first page of the list and more rows may exist: the
   * count reads "12+" and "Show all" names no number, so a partial page is never
   * shown as the channel's total (VOD-4, fix, 10-30).
   */
  streamsPartial?: boolean
  /** The stream list request failed and nothing is loaded; never shown as an empty channel. */
  loadFailed?: boolean
  /** A list request is in flight; the retry stays in place but cannot restart it. */
  retrying?: boolean
  onRetry?: () => void
  /**
   * The "Live session" / "Latest indexed session" row above the list. The
   * d3-v2 session page turns it off (owner switch `sidebarLiveRow`).
   */
  showLiveRow?: boolean
  activeID?: string
  isLiveView: boolean
  liveState?: string
  liveStreamId?: string
  /**
   * The open page's own live verdict for the active row: false once the page knows the stream
   * ended (the header says "Streamed …"), so the row never says LIVE beside it; true while the
   * page says the stream is live ("Live now"), so the open live row says LIVE like every other
   * live row (L1, 11-02; this replaces pick 11A's Synced on a live open row only). Undefined
   * falls back to the row rule. A row that is not live keeps the header's "Data:" verdict (11A).
   */
  activeLive?: boolean
  liveSessionPath?: string
  syncing?: boolean
  syncedOnly?: boolean
  onSyncedOnlyChange?: (value: boolean) => void
  coreMinuteChartsBlocked?: boolean
  activeRollupStats?: { avg: number; peak: number; current: number } | null
  activeSyncEvidence?: StreamSyncEvidence
  activeMinutesUnavailable?: boolean
  buildSessionPath: (login: string, streamId: string) => string
  buildChannelPath: (login: string) => string
  /**
   * The session layout v2 (page.html ★, about 77 px a row): the date and the peak, one line of the words that differ
   * from the other titles (the full title stays the row's name and its hover), the games, and a peak bar.
   */
  compactRows?: boolean
}) {
  const visibleStreams = useMemo(() => {
    return streams.filter((s) => streamIsSidebarVisible(s, Boolean(syncedOnly)))
  }, [streams, syncedOnly])
  // Name → category id from the list's own rows, no extra requests (GP-4, candidate, 10-30).
  const categoryIdsByName = useMemo(() => sidebarCategoryIdsByName(streams), [streams])
  // v2: each row's title as the list shows it, then its short line (the words that differ)
  const rowTitles = useMemo(() => visibleStreams.map((stream) => {
    const fallback = `${login} / ${getLocalDateString(stream.startedAt) || 'session'}`
    const title = displayStreamTitle(stream, login, [fallback])
    return { title, real: title !== fallback ? title : null }
  }), [login, visibleStreams])
  const titleTrims = useMemo<StreamTitleTrim[] | null>(
    () => (compactRows ? streamListTitleTrims(rowTitles.map((row) => row.real)) : null),
    [compactRows, rowTitles],
  )
  const peakMax = useMemo(
    () => (compactRows ? Math.max(0, ...visibleStreams.map((stream) => stream.peakViewers ?? 0)) : 0),
    [compactRows, visibleStreams],
  )

  // An empty first page has nothing after it, so only a non-empty one gets the "+" (fix, 10-30).
  const countIsPartial = streamsPartial && streams.length > 0
  const [archiveExpanded, setArchiveExpanded] = useState(false)
  const MOBILE_COLLAPSED_ROWS = 2
  const hasCollapsibleRows = visibleStreams.length > MOBILE_COLLAPSED_ROWS
  const hasListedLiveSession = Boolean(
    liveStreamId && visibleStreams.some((stream) => stream.streamId === liveStreamId),
  )
  const fadeRef = useEdgeFade<HTMLDivElement>(EDGE_FADE_PX)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const setScroller = (el: HTMLDivElement | null) => {
    scrollerRef.current = el
    fadeRef(el)
  }
  const hasActiveRow = !isLiveView && Boolean(activeID)
  // The current stream's row starts in view when the list scrolls (from 1280 px
  // every row shows in a capped box): centred when it was out of view, clear of
  // the edge fades. The window itself never scrolls for it (MOCK slReveal).
  // Measured in the frame before its paint, not in React's commit, where the
  // read forced the page's layout into that task (mobile TBT, PR #122 bench).
  useLayoutEffect(() => {
    const sc = scrollerRef.current
    if (!sc || !hasActiveRow) return
    const frame = requestAnimationFrame(() => {
      if (sc.scrollHeight <= sc.clientHeight + 1) return
      const row = sc.querySelector<HTMLElement>('[aria-current="page"]')
      if (!row || row.offsetParent === null) return
      const sb = sc.getBoundingClientRect()
      const rb = row.getBoundingClientRect()
      let top = Math.max(sb.top, 0)
      let bottom = Math.min(sb.bottom, window.innerHeight)
      if (bottom - top < rb.height + 2 * EDGE_FADE_PX) {
        top = sb.top
        bottom = sb.bottom
      }
      if (rb.top >= top + (sc.scrollTop > 0 ? EDGE_FADE_PX : 0) && rb.bottom <= bottom - EDGE_FADE_PX) return
      sc.scrollTop += rb.top - top - Math.max(0, (bottom - top - rb.height) / 2)
    })
    return () => cancelAnimationFrame(frame)
  }, [hasActiveRow, activeID, visibleStreams.length])

  // ---- v2 Expand: the full-title panel over the chart's edge (CSS shows the button only beside the chart) ----
  const canExpand = compactRows && visibleStreams.length > 0
  const panelId = useId()
  const [expand, setExpand] = useState<ExpandPhase>('closed')
  const [expandFrom, setExpandFrom] = useState(296)
  const expandRef = useRef(expand)
  expandRef.current = expand
  const expandPending = useRef<{ anchor: StreamRowAnchor | null; focus: ExpandFocus }>({ anchor: null, focus: null })
  const rootRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const expandButtonRef = useRef<HTMLButtonElement | null>(null)
  const collapseButtonRef = useRef<HTMLButtonElement | null>(null)
  const panelScrollerRef = useRef<HTMLDivElement | null>(null)
  const panelFadeRef = useEdgeFade<HTMLDivElement>(EDGE_FADE_PX)
  const setPanelScroller = useCallback((el: HTMLDivElement | null) => {
    panelScrollerRef.current = el
    panelFadeRef(el)
  }, [panelFadeRef])
  const panelCovers = expand === 'mount' || expand === 'open'

  const openExpanded = () => {
    if (!canExpand) return
    const list = scrollerRef.current
    expandPending.current = { anchor: list ? firstVisibleStreamRow(list) : null, focus: 'collapse' }
    setExpandFrom(rootRef.current?.offsetWidth || 296)
    setExpand('mount')
  }
  // Collapsing keeps your place too: the stream at the panel's top goes to the list's top, at the same offset.
  const closeExpanded = (focus: ExpandFocus) => {
    const phase = expandRef.current
    if (phase !== 'mount' && phase !== 'open') return
    const panelList = panelScrollerRef.current
    const list = scrollerRef.current
    if (panelList && list) anchorStreamRow(list, firstVisibleStreamRow(panelList))
    expandPending.current = { anchor: null, focus }
    setExpand(prefersReducedMotion() ? 'closed' : 'closing')
  }
  const closeExpandedRef = useRef(closeExpanded)
  closeExpandedRef.current = closeExpanded
  // The dimmed chart is covered for keyboard input as well as pointer input. Moments stays available.
  useLayoutEffect(() => {
    if (!panelCovers) return
    const center = rootRef.current?.closest('[data-analytics-console-grid]')
      ?.querySelector<HTMLElement>('[data-analytics-center-column]')
    if (!center || center.inert) return
    center.inert = true
    return () => { center.inert = false }
  }, [panelCovers])

  // Opening a stream from the panel closes it; focus goes to that stream's row in the list.
  const onPanelRowClick = (event: MouseEvent<HTMLAnchorElement>, streamId: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    closeExpanded({ row: streamId })
  }

  useLayoutEffect(() => {
    // The list under the open panel leaves the tab order and the accessibility tree.
    const root = rootRef.current
    if (root) {
      for (const child of Array.from(root.children)) {
        if (child instanceof HTMLElement) child.inert = child === panelRef.current ? !panelCovers : panelCovers
      }
    }
    if (expand === 'mount') {
      // Expanding keeps your place: the list's top stream at the same offset in the panel.
      const panelList = panelScrollerRef.current
      if (panelList) anchorStreamRow(panelList, expandPending.current.anchor)
      // The clipped start paints first and the unclip starts a frame later, so the open's 300 ms are all seen
      // (set in this layout effect, the slow first frame of a new panel ate half of it).
      const frame = requestAnimationFrame(() => setExpand(phase => (phase === 'mount' ? 'open' : phase)))
      return () => cancelAnimationFrame(frame)
    }
    const want = expandPending.current.focus
    if (expand === 'open' && want === 'collapse') {
      expandPending.current.focus = null
      return focusSoon(() => collapseButtonRef.current)
    }
    if ((expand === 'closing' || expand === 'closed') && want && want !== 'collapse') {
      expandPending.current.focus = null
      if (want === 'expand') return focusSoon(() => expandButtonRef.current)
      // A width change also reflows the chart above the list. Reveal the focused row
      // after that first layout pass, including inside a clipped list.
      const getRow = () => scrollerRef.current ? streamRowById(scrollerRef.current, want.row) : null
      const stop = focusSoon(getRow)
      const frame = requestAnimationFrame(() => {
        const row = getRow()
        if (row && row === document.activeElement) row.scrollIntoView?.({ block: 'center', behavior: 'instant' })
      })
      return () => { stop(); cancelAnimationFrame(frame) }
    }
    return undefined
  }, [expand, panelCovers])

  // The clip back ends the panel; a timer stands in when no transitionend arrives.
  useEffect(() => {
    if (expand !== 'closing') return
    const panel = panelRef.current
    const done = () => setExpand(phase => (phase === 'closing' ? 'closed' : phase))
    const onEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === 'clip-path') done()
    }
    panel?.addEventListener('transitionend', onEnd)
    const timer = window.setTimeout(done, EXPAND_CLOSE_FALLBACK_MS)
    return () => {
      panel?.removeEventListener('transitionend', onEnd)
      window.clearTimeout(timer)
    }
  }, [expand])

  // While open, from the frame it mounts: Esc closes it (ahead of the chart's own Esc, which would drop a locked
  // minute); a press on the dimmed chart only closes it; a press anywhere else closes it and goes through; narrower
  // than 1280 px it just goes.
  useEffect(() => {
    if (!panelCovers) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      const active = document.activeElement
      const fromPanel = !active || active === document.body || Boolean(panelRef.current?.contains(active))
      closeExpandedRef.current(fromPanel ? 'expand' : null)
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null
      if (!target || panelRef.current?.contains(target)) return
      const grid = rootRef.current?.closest('[data-analytics-console-grid]')
      const onDim = Boolean(grid?.contains(target)) && !target.closest('[data-analytics-right-column]')
      if (onDim) event.preventDefault()
      closeExpandedRef.current(onDim ? 'expand' : null)
    }
    const wide = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1280px)') : null
    const onWidth = () => {
      if (!wide || wide.matches) return
      // Expand is unavailable in the stacked layout. Return to a row that stays visible when folded.
      const list = scrollerRef.current
      const row = list?.querySelector<HTMLElement>('[aria-current="page"]') ?? list?.querySelector<HTMLElement>('[data-stream-row-id]')
      const id = row?.dataset.streamRowId
      expandPending.current.focus = id && panelRef.current?.contains(document.activeElement) ? { row: id } : null
      setExpand('closed')
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onDown, true)
    wide?.addEventListener?.('change', onWidth)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onDown, true)
      wide?.removeEventListener?.('change', onWidth)
    }
  }, [panelCovers])

  useEffect(() => {
    if (!canExpand && expand !== 'closed') setExpand('closed')
  }, [canExpand, expand])

  // One row of the list; `full` is the v2 Expand panel's row, with the whole title (shared words dimmed).
  const renderStreamRow = (stream: AnalyticsStream, rowIndex: number, full = false) => {
    const streamTitle = rowTitles[rowIndex]?.title ?? displayStreamTitle(stream, login, [`${login} / ${getLocalDateString(stream.startedAt) || 'session'}`])
    const targetSlug = analyticsStreamPathSlug(stream, streams)
    const dateSlug = targetSlug !== stream.streamId ? targetSlug : ''
    const isActive = !isLiveView && (activeID === stream.streamId || activeID === dateSlug || activeID === targetSlug)
    // The badge and its hover text read the same evidence (pick 11A, 10-30).
    const syncEvidence = isActive ? activeSyncEvidence : undefined
    const syncBadge = streamSyncBadgeState(stream, Boolean(syncing && isActive), syncEvidence)
    const isSyncingActive = syncBadge === 'syncing'
    const rowLive = !isSyncingActive && (isActive && activeLive !== undefined ? activeLive : streamRowIsLive(stream, { liveStreamId, liveState }))
    const rollupStats = isSyncingActive ? activeRollupStats : null
    const games = sidebarStreamGames(stream, categoryIdsByName) // (candidate, 10-30)
    // The current stream's row stays in view while the list is collapsed (MOCK).
    const mobileHiddenClass = !archiveExpanded && !isActive && rowIndex >= MOBILE_COLLAPSED_ROWS ? 'hidden xl:block' : ''
    const badgeTone =
      syncBadge === 'syncing'
        ? 'bg-violet-500/10 text-violet-300'
        : syncBadge === 'unknown'
          ? 'bg-white/[0.06] text-zinc-400'
          : 'bg-amber-500/10 text-amber-300'
    // A synced row has no badge: one every row carries says nothing, so only the exceptions show (audit P3, 12-04).
    const rowBadge = rowLive ? (
      <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-xs font-black uppercase text-red-300" data-stream-row-live>
        Live
      </span>
    ) : syncBadge === 'synced' ? null : (
      <span
        className={`rounded px-1.5 py-0.5 text-xs font-black uppercase ${badgeTone}`}
        title={streamSyncBadgeTitle(syncBadge, stream, syncEvidence)}
      >
        {streamSyncBadgeLabel(syncBadge)}
      </span>
    )

    if (titleTrims) {
      const trim = titleTrims[rowIndex] ?? { prefix: '', shown: streamTitle, suffix: '' }
      const peak = rollupStats?.peak ?? stream.peakViewers
      const peakText = count(peak)
      const peakShare = peakMax > 0 && typeof peak === 'number' && peak > 0 ? Math.min(1, peak / peakMax) : 0
      return (
        <Link
          key={stream.streamId}
          to={buildSessionPath(login, targetSlug)}
          aria-current={isActive ? 'page' : undefined}
          // the row is a grid: 'hidden xl:block' would undo it, so its own class folds it on narrow screens
          className={`sc-stream-row ssl-row ${mobileHiddenClass && !full ? 'ssl-row-more' : ''} ${isActive ? 'ssl-row-on' : ''}`}
          data-stream-row-compact={full ? undefined : true}
          data-stream-row-full={full ? true : undefined}
          data-stream-row-id={stream.streamId}
          onClick={full ? (event) => onPanelRowClick(event, stream.streamId) : undefined}
        >
          <span className="ssl-row-d">{formatDateDotTime(stream.startedAt)}</span>
          {peakText !== '-' ? (
            <span className="ssl-row-pk" title="Peak viewers"><span className="sr-only">, peak </span>{peakText}</span>
          ) : <span aria-hidden="true" />}
          {full ? (
            // the panel's whole title: the shared words dimmed, so the words that change stand out (board .xp .t)
            <span className="ssl-row-t" title={streamTitle} data-stream-row-title>
              <span className="sr-only">, </span>
              {trim.prefix ? <span className="ssl-xp-sh">{trim.prefix}</span> : null}
              <span className="ssl-xp-m">{trim.shown || streamTitle}</span>
              {trim.suffix ? <span className="ssl-xp-sh">{trim.suffix}</span> : null}
            </span>
          ) : (
            // the full title is the row's name: the shared words are hidden spans inside the clipped
            // line, which is position: relative so they never widen a phone's page
            <span className="ssl-row-t" title={streamTitle} data-stream-row-title>
              <span className="sr-only">, </span>
              {trim.prefix ? <span className="sr-only">{trim.prefix}</span> : null}
              {trim.shown || streamTitle}
              {trim.suffix ? <span className="sr-only">{trim.suffix}</span> : null}
            </span>
          )}
          {games.length || rowBadge ? (
            <span className="ssl-row-g">
              {games.length ? <StreamRowGames games={games} small /> : null}
              {rowBadge}
            </span>
          ) : null}
          {peakShare > 0 ? (
            <span className="ssl-row-pkb" aria-hidden="true"><i style={{ width: `${(peakShare * 100).toFixed(1)}%` }} /></span>
          ) : null}
          {isActive && activeMinutesUnavailable ? (
            <span className="ssl-row-note">Session metadata synced; minute chart unavailable — try refresh or pick another session.</span>
          ) : null}
          {syncBadge === 'stats_only' && isActive && coreMinuteChartsBlocked ? (
            <span className="ssl-row-note"><CoreMinuteChartsNotice /></span>
          ) : null}
        </Link>
      )
    }

    return (
      <Link
        key={stream.streamId}
        to={buildSessionPath(login, targetSlug)}
        aria-current={isActive ? 'page' : undefined}
        className={`sc-stream-row block border-l-2 px-3 py-2.5 transition hover:bg-white/[0.05] ${mobileHiddenClass} ${
          isActive ? 'border-l-cyan-400 bg-cyan-400/10' : 'border-l-transparent'
        }`}
      >
        <div className="text-xs font-semibold text-zinc-400">
          {formatDateDotTime(stream.startedAt)}
        </div>
        <div
          className="sc-stream-row__title mt-0.5 text-[13px] font-bold leading-snug text-white"
          title={streamTitle}
        >
          {streamTitle}
        </div>
        {games.length || rowBadge ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {/* Covers + names, not the uppercase "Games played: …" chip (GP-4, candidate, 10-30). */}
            {games.length ? <StreamRowGames games={games} /> : null}
            {rowBadge}
          </div>
        ) : null}
        {isActive && activeMinutesUnavailable ? (
          <p className="mt-1.5 text-xs font-semibold leading-snug text-amber-200/80">
            Session metadata synced; minute chart unavailable — try refresh or pick another session.
          </p>
        ) : null}
        {syncBadge === 'stats_only' && isActive && coreMinuteChartsBlocked ? (
          <div className="mt-1.5">
            <CoreMinuteChartsNotice />
          </div>
        ) : null}
        {(() => {
          // Omit a metric the list response does not carry instead of printing "-".
          const facts = [
            { key: 'measured', text: `measured ${duration(stream)}`, missing: duration(stream) === '-', title: 'Measured span, not broadcast duration' },
            { key: 'avg', text: `avg ${count(rollupStats?.avg ?? stream.avgViewers)}`, missing: count(rollupStats?.avg ?? stream.avgViewers) === '-' },
            { key: 'peak', text: `peak ${count(rollupStats?.peak ?? stream.peakViewers)}`, missing: count(rollupStats?.peak ?? stream.peakViewers) === '-' },
          ].filter(fact => !fact.missing)
          return facts.length ? <div className="mt-1.5 grid grid-cols-3 gap-1 text-xs font-bold text-zinc-400">
            {facts.map(fact => <span key={fact.key} title={fact.title}>{fact.text}</span>)}
          </div> : null
        })()}
      </Link>
    )
  }

  const countText = `${visibleStreams.length}${syncedOnly ? `/${streams.length}` : ''}${countIsPartial ? '+' : ''}`

  return (
    <div
      ref={rootRef}
      className="ssp-sl flex min-h-0 w-full flex-col overflow-hidden rounded border border-white/10 bg-white/[0.035]"
      data-stream-list
      data-xp={expand !== 'closed' ? expand : undefined}
    >
      <div className={`flex items-center justify-between border-b border-white/10 px-3 py-2.5${compactRows ? ' ssl-sh' : ''}`}>
        {/* the session layout v2 (call 36): the list's section heading for screen readers, as the board's mock has;
            the visible label stays a span so nothing moves, and is not read twice */}
        {compactRows ? <h2 className="sr-only" data-stream-list-heading="">Streams</h2> : null}
        <span className={`text-xs font-black uppercase tracking-wide text-zinc-400${compactRows ? ' ssl-sh-t' : ''}`} aria-hidden={compactRows ? true : undefined}>Streams</span>
        {/* Hidden, not removed, while the first list request is in flight or after it
            failed: "0" would read as an empty channel, and the header keeps its height. */}
        <span
          className={`rounded bg-white/10 px-1.5 py-0.5 text-xs font-black text-zinc-400${streams.length === 0 && (loading || loadFailed) ? ' invisible' : ''}`}
          data-stream-count
          title={countIsPartial ? `At least ${streams.length} streams` : undefined}
        >
          {countText}
        </span>
        {canExpand ? (
          <button
            ref={expandButtonRef}
            type="button"
            className="ssl-xbtn ssl-xbtn-open"
            aria-expanded={panelCovers}
            aria-controls={expand !== 'closed' ? panelId : undefined}
            onClick={openExpanded}
            data-stream-list-expand
          >
            Expand <span className="sr-only">streams</span>
            <ExpandIcon d="M9 6l6 6-6 6" />
          </button>
        ) : null}
      </div>
      {onSyncedOnlyChange ? (
        <label className="flex cursor-pointer items-center gap-2 border-b border-white/5 px-3 py-2 text-xs font-semibold text-zinc-400">
          <input
            type="checkbox"
            checked={Boolean(syncedOnly)}
            onChange={(e) => onSyncedOnlyChange(e.target.checked)}
            className="accent-violet-500"
          />
          Synced only (hide stats-only rows)
        </label>
      ) : null}
      <div ref={setScroller} className="ssp-sl-sc sc-console-scroll min-h-0 flex-1 overflow-y-auto">
        {showLiveRow && !hasListedLiveSession ? (
          <Link
            to={liveSessionPath ?? buildChannelPath(login)}
            data-live-current-row
            className={`sc-stream-row block border-b border-white/5 px-3 py-2.5 transition hover:bg-white/[0.05] ${
              isLiveView ? 'border-l-2 border-l-red-400 bg-red-500/10' : 'border-l-2 border-l-transparent'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${liveState === 'live' ? 'bg-red-400 animate-pulse' : 'bg-zinc-600'}`} />
              <span className="text-sm font-black text-white">
                {liveState === 'live' ? 'Live session' : 'Latest indexed session'}
              </span>
            </div>
            <div className="mt-1 text-xs font-semibold text-zinc-400">
              {liveState === 'live' ? 'Live tracking' : 'No live session confirmed'}
            </div>
          </Link>
        ) : null}
        {streams.length === 0 && loading ? (
          <div role="status" className="px-3 py-4 text-center text-xs font-semibold text-zinc-400">
            Loading streams…
          </div>
        ) : streams.length === 0 && loadFailed ? (
          <div role="alert" className="px-3 py-4 text-center text-xs font-semibold text-zinc-400">
            Couldn&apos;t load streams.
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                disabled={retrying}
                className="mx-auto mt-2 block min-h-11 rounded border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-black uppercase text-zinc-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 disabled:opacity-50"
              >
                Try again
              </button>
            ) : null}
          </div>
        ) : streams.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs font-semibold text-zinc-400">
            No past streams indexed yet.
          </div>
        ) : visibleStreams.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs font-semibold text-zinc-400">
            No synced streams match this filter. Turn off &quot;Synced only&quot; to see stats-only sessions.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {visibleStreams.map((stream, rowIndex) => renderStreamRow(stream, rowIndex))}
          </div>
        )}
      </div>
      {hasCollapsibleRows ? (
        <button
          type="button"
          onClick={() => setArchiveExpanded((prev) => !prev)}
          aria-expanded={archiveExpanded}
          className="ssp-sl-more block w-full shrink-0 border-t border-white/10 px-3 py-2 text-center text-xs font-black uppercase tracking-wide text-zinc-400 transition hover:bg-white/[0.05] hover:text-white xl:hidden"
        >
          {/* A partial page's length is not "all" (VOD-4, fix, 10-30). */}
          {archiveExpanded ? 'Show fewer streams' : countIsPartial ? 'Show all streams' : `Show all ${visibleStreams.length} streams`}
        </button>
      ) : null}
      {canExpand && expand !== 'closed' ? (
        <div
          ref={panelRef}
          id={panelId}
          className="ssl-xp"
          role="region"
          aria-label="Streams, expanded"
          data-xp={expand}
          style={{ '--ssl-xp-from': `${expandFrom}px` } as CSSProperties}
        >
          <div className="ssl-xp-h flex items-center border-b border-white/10 px-3 py-2.5">
            <span className="ssl-sh-t" aria-hidden="true">Streams</span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs font-black text-zinc-400" aria-hidden="true">{countText}</span>
            <span className="ssl-xp-hint">Full titles · Esc to close</span>
            <button
              ref={collapseButtonRef}
              type="button"
              className="ssl-xbtn"
              aria-expanded="true"
              aria-controls={panelId}
              onClick={() => closeExpanded('expand')}
              data-stream-list-collapse
            >
              Collapse <span className="sr-only">streams</span>
              <ExpandIcon d="M15 6l-6 6 6 6" />
            </button>
          </div>
          <div ref={setPanelScroller} className="ssl-xp-sc">
            <div className="divide-y divide-white/5">
              {visibleStreams.map((stream, rowIndex) => renderStreamRow(stream, rowIndex, true))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

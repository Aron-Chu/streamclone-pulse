import { useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import { useConsoleMotion } from '../../hooks/useConsoleMotion.ts'
import { useGlideFill } from '../../hooks/useGlideFill.ts'
import {
  SIDEBAR_GAME_COVER_LIMIT,
  sidebarCategoryIdsByName,
  sidebarStreamGames,
  type SidebarGame,
} from '../../utils/streamSidebarGames.ts'
import { gameArtCandidates, initialsForGame, isKnownGenericTwitchArtwork } from './GamesPlayedStrip.tsx'
import { isTwitchPlaceholderBoxArt } from '../../utils/twitchBoxArt.ts'

const EDGE_FADE_PX = 24
/** A list row's game cover, portrait like Twitch box art (GP-4, candidate, 10-30). */
const GAME_COVER_W_PX = 20
const GAME_COVER_H_PX = 27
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
function StreamGameCover({ name, categoryId, sizedByCss = false }: SidebarGame & { sizedByCss?: boolean }) {
  const candidates = useMemo(
    () => (categoryId ? gameArtCandidates(undefined, categoryId).filter((url) => !isKnownGenericTwitchArtwork(url, categoryId)) : []),
    [categoryId],
  )
  const [failed, setFailed] = useState(0)
  const [checked, setChecked] = useState<string | null>(null)
  const src = candidates[failed]
  // the v2 row's one cover takes its size from the stylesheet (42 x 56, smaller in a narrow column)
  const size = { width: sizedByCss ? 42 : GAME_COVER_W_PX, height: sizedByCss ? 56 : GAME_COVER_H_PX }
  const box = sizedByCss ? undefined : size
  if (!src) {
    return (
      <span
        className="grid shrink-0 place-items-center overflow-hidden rounded-sm bg-white/10 text-xs font-bold leading-none tracking-tighter text-zinc-300"
        style={box}
        aria-hidden="true"
        data-game-cover="initials"
      >
        {initialsForGame(name)}
      </span>
    )
  }
  return (
    <img
      key={src}
      loading="lazy"
      src={src}
      alt=""
      width={size.width}
      height={size.height}
      decoding="async"
      referrerPolicy="no-referrer"
      crossOrigin="anonymous"
      className="block shrink-0 rounded-sm bg-white/10 object-cover"
      style={checked === src ? box : { ...box, opacity: 0 }}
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
function StreamRowGames({ games }: { games: SidebarGame[] }) {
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
        {shown.map((game) => <StreamGameCover key={`${game.name}:${game.categoryId ?? ''}`} {...game} />)}
      </span>
      <span
        className="line-clamp-2 min-w-0 break-words text-xs font-semibold leading-[14px] text-zinc-300"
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

/**
 * The v2 row's games: the first one's cover at the row's side (Aron, 1 Jan, "A and 2"). Every game stays in the row's
 * name for screen readers and in the cover's hover title, and only the one cover is asked for.
 */
function StreamRowCover({ games }: { games: SidebarGame[] }) {
  const first = games[0]
  if (!first) return <span className="ssl-row-g" aria-hidden="true" />
  return (
    <span className="ssl-row-g" title={`Games played: ${games.map((game) => game.name).join(' · ')}`} data-stream-games>
      <span className="sr-only">{`, games played: ${games.map((game) => game.name).join(', ')}`}</span>
      <StreamGameCover key={`${first.name}:${first.categoryId ?? ''}`} {...first} sizedByCss />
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
  layoutV2 = false,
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
   * The session layout v2: the shipped row, tidied (Aron, 25 Dec: "still liked our old streams just needed to be
   * formatted better"). Date and peak on one line, the full title on up to three, then the games and the badge.
   */
  layoutV2?: boolean
}) {
  const visibleStreams = useMemo(() => {
    return streams.filter((s) => streamIsSidebarVisible(s, Boolean(syncedOnly)))
  }, [streams, syncedOnly])
  // Name → category id from the list's own rows, no extra requests (GP-4, candidate, 10-30).
  const categoryIdsByName = useMemo(() => sidebarCategoryIdsByName(streams), [streams])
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
  const { motionEnabled } = useConsoleMotion()
  useGlideFill(scrollerRef, '.ssl-row-on', motionEnabled)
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

  const renderStreamRow = (stream: AnalyticsStream, rowIndex: number) => {
    const streamTitle = displayStreamTitle(stream, login, [`${login} / ${getLocalDateString(stream.startedAt) || 'session'}`])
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

    if (layoutV2) {
      const peakText = count(rollupStats?.peak ?? stream.peakViewers)
      return (
        <Link
          key={stream.streamId}
          to={buildSessionPath(login, targetSlug)}
          aria-current={isActive ? 'page' : undefined}
          // the row is a grid: 'hidden xl:block' would undo it, so its own class folds it on narrow screens
          className={`sc-stream-row ssl-row ${mobileHiddenClass ? 'ssl-row-more' : ''} ${isActive ? 'ssl-row-on' : ''}`}
          data-stream-row-id={stream.streamId}
        >
          <span className="ssl-row-d">{formatDateDotTime(stream.startedAt)}</span>
          {peakText !== '-' ? (
            <span className="ssl-row-pk" title="Peak viewers"><span className="sr-only">, </span>peak <b>{peakText}</b></span>
          ) : <span aria-hidden="true" />}
          {/* clamped to one line by CSS only: the whole title stays in the row's name and its hover */}
          <span className="ssl-row-t" title={streamTitle} data-stream-row-title>
            <span className="sr-only">, </span>
            {streamTitle}
          </span>
          {rowBadge ? <span className="ssl-row-b">{rowBadge}</span> : null}
          <StreamRowCover games={games} />
          {isActive && activeMinutesUnavailable ? (
            <span className="ssl-row-note">No minute chart for this stream. Try refresh, or pick another.</span>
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
            No minute chart for this stream. Try refresh, or pick another.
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
      className="ssp-sl flex min-h-0 w-full flex-col overflow-hidden rounded border border-white/10 bg-white/[0.035]"
      data-stream-list
    >
      <div className={`flex items-center justify-between border-b border-white/10 px-3 py-2.5${layoutV2 ? ' ssl-sh' : ''}`}>
        {/* the session layout v2 (call 36): the list's section heading for screen readers, as the board's mock has;
            the visible label stays a span so nothing moves, and is not read twice */}
        {layoutV2 ? <h2 className="sr-only" data-stream-list-heading="">Streams</h2> : null}
        <span className={`text-xs font-black text-zinc-400${layoutV2 ? ' ssl-sh-t' : ''}`} aria-hidden={layoutV2 ? true : undefined}>Streams</span>
        {/* Hidden, not removed, while the first list request is in flight or after it
            failed: "0" would read as an empty channel, and the header keeps its height. */}
        <span
          className={`rounded bg-white/10 px-1.5 py-0.5 text-xs font-black text-zinc-400${streams.length === 0 && (loading || loadFailed) ? ' invisible' : ''}`}
          data-stream-count
          title={countIsPartial ? `At least ${streams.length} streams` : undefined}
        >
          {countText}
        </span>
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
                {liveState === 'live' ? 'Live stream' : 'Latest stream'}
              </span>
            </div>
            <div className="mt-1 text-xs font-semibold text-zinc-400">
              {liveState === 'live' ? 'Live tracking' : 'No live stream confirmed'}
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
            No streams yet.
          </div>
        ) : visibleStreams.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs font-semibold text-zinc-400">
            No synced streams match this filter. Turn off &quot;Synced only&quot; to see streams with totals only.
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
    </div>
  )
}

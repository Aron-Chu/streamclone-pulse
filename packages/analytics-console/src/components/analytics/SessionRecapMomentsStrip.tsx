/**
 * The session page's Moments list: the d3-v2 session-original moment rows
 * (moment-rows.js + session-original.css "moment rows", 2026-10-15), on the
 * strip's own ranking (utils/sessionStripMoments.ts, so pin N is row N).
 *
 * `lockMode="strip"` (default): a row click locks that moment on the chart
 * (`onSelectOffset`), the same row again releases it (`onReleaseOffset`), and
 * the locked row is ringed (`aria-pressed`). A lock past the collapsed rows
 * opens the list. `lockMode="row"`: a row click opens the moment's detail in
 * place (player box + `selectedDetail`) and selects it on the chart.
 *
 * Collapsed, the list shows the top SESSION_MOMENTS_SHOWN rows (Aron
 * 2026-10-15: "show at most the top 3 moments"); the footer counts the rest.
 *
 * `reel` (strip mode only; the page passes SESSION_OWNER_SWITCHES.momentsReel):
 * the top three are the highlight reel (MomentReel.tsx, recap-r1 C1, Aron
 * 2026-10-16) instead of rows: #1 large, #2 and #3 side by side, each the
 * moment's VOD preview frame or, without one, the game's box art as a sharp
 * cover (candidate, 10-30, PIC-2; blurred and zoomed until 10-30). Rows #4 on
 * open under it, and the cards lock, release and play exactly as the rows do.
 *
 * `recording` (fix, 10-30, PIC-3): the page's one flag for "this is the
 * channel's current live stream". The reel's note and the bar picture's note
 * (SelectedMomentCompactCard `vodRecording`) both read it, so they say the
 * same line.
 *
 * `liveNowLogin` (candidate, 10-30, PIC-4): set by the page only while this
 * stream is the channel's live one; a "Live now" tile with Twitch's own live
 * picture tops the list (LiveNowTile.tsx). Never on a moment card or the bar.
 *
 * Session rail round 3 (reel on; Aron 2026-11-27: "we can combine a and b",
 * then "Go with 1 ★"; board session-rail-round3 `#ab` 1): the cards lead with
 * the moment's chat a minute; every moment in the order it happened
 * (MomentOrderList.tsx) always follows the cards, with no button (Aron
 * 2026-11-28: "Show all N in order" went). One lock and one hover light every
 * copy of a moment (card, row, chart pin). The heat ribbon that sat above the
 * cards went on 2026-12-05 (Aron: "top heat bar is unnecessary").
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  recapMomentAnalyticalOffset,
  recapMomentReasonLabel,
  type StreamEdges,
} from '@streampulse/pulse-core'
import type {
  AnalyticsMinuteRollup,
  AnalyticsTopEmote,
  PulseStreamRecap,
} from '../../apiTypes.ts'
import type { ReplayHeatmapPoint } from '../../types/heatmap.ts'
import {
  momentActivityWindow,
  momentMinuteChat,
  momentRowClock,
  momentRowEdgeLabel,
  momentRowGameAt,
  momentRowMomentClock,
  momentRowNamesNotCaptured,
  momentRowRate,
  momentRowReasonLabel,
  momentRowReasonTone,
  momentRowSeries,
  momentRowSparkBars,
  resolveMomentRowRollup,
  type MomentRowGameSegment,
} from '../../utils/momentRowDisplay.ts'
import {
  MOMENTS_MAX_VISIBLE,
  SESSION_MOMENTS_SHOWN,
  useCollapsedList,
} from '../../utils/momentListDisplay.tsx'
import {
  SESSION_PIN_COUNT,
  sessionStripMoments,
  stripHasReactionCoverage,
  stripMomentEmotes,
  useStripPinHover,
  type StripMomentOrder,
} from '../../utils/sessionStripMoments.ts'
import { alignedVodOffset } from '../../utils/twitchVodUrl.ts'
import { getEmoteImageUrl } from '../../utils/consoleFormat.ts'
import { useVodFrame } from '../../utils/vodFrames.ts'
import { useEdgeFade } from '../../hooks/useSessionColumnFill.ts'
import { sessionCanPlay } from '../../utils/sessionState.ts'
import { gameArtCandidates, isKnownGenericTwitchArtwork } from './GamesPlayedStrip.tsx'
import { LiveNowTile } from './LiveNowTile.tsx'
import { MomentReelCard, REEL_CLIP_WINDOW_SECONDS, REEL_SIZE, reelNote, type MomentBurst } from './MomentReel.tsx'
import { loadMomentClips, matchNearbyClip, momentClipRange, wantMomentClips, type MomentClip } from '../../moment-previews.ts'
import { MomentOrderList } from './MomentOrderList.tsx'
import {
  SessionMomentDetail,
  SessionMomentPlayer,
  SessionMomentRow,
  type SessionMomentRowModel,
} from './MomentRow.tsx'

export type MomentLockMode = 'strip' | 'row'

const VOD_ID_PATTERN = /^\d{6,20}$/
/** A parent selection this close to a moment rings that moment. */
const LOCK_MATCH_SECONDS = 90
/** The detail's close animation (SessionMomentDetail) before it unmounts. */
const DETAIL_CLOSE_MS = 210
/** The biggest emote burst is tagged on the first moment (in rank order) this close to it. */
const BURST_MATCH_SECONDS = 300

function matchMomentIndex(offsets: number[], selected: number | null | undefined): number {
  if (selected == null || !Number.isFinite(selected) || offsets.length === 0) return -1
  const exact = offsets.indexOf(selected)
  if (exact >= 0) return exact
  let best = -1
  let bestDelta = Infinity
  offsets.forEach((offset, index) => {
    const delta = Math.abs(offset - selected)
    if (delta < bestDelta) {
      best = index
      bestDelta = delta
    }
  })
  return bestDelta <= LOCK_MATCH_SECONDS ? best : -1
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function SessionRecapMomentsStrip({
  recap,
  streamStartedAt,
  selectedOffsetSeconds,
  onSelectOffset,
  onPreviewOffset,
  layout = 'rightRail',
  rollups = [],
  heatmapPoints,
  topEmotesCatalog,
  selectedDetail,
  onReleaseOffset,
  lockMode = 'strip',
  games,
  vodId,
  vodAlignSeconds,
  vodDurationSeconds,
  recording,
  vodRecording,
  onPlayOffset,
  reel = false,
  streamEdges,
  liveNowLogin,
  liveNowMinuteMs,
  order,
  layoutV2 = false,
}: {
  recap: PulseStreamRecap
  streamStartedAt?: string
  selectedOffsetSeconds?: number | null
  onSelectOffset: (offsetSeconds: number) => void
  onPreviewOffset?: (offsetSeconds: number | null) => void
  layout?: 'belowChart' | 'rightRail'
  rollups?: AnalyticsMinuteRollup[]
  heatmapPoints?: ReplayHeatmapPoint[]
  topEmotesCatalog?: AnalyticsTopEmote[]
  /** Strip mode: pinned above the list. Row mode: beside the open row's player. */
  selectedDetail?: ReactNode
  /** The locked row clicked again: release that moment's chart lock. */
  onReleaseOffset?: (offsetSeconds: number) => void
  lockMode?: MomentLockMode
  /** The stream's game segments: each row's game and its box art (the cover by the name, the reel's cover). */
  games?: MomentRowGameSegment[] | null
  vodId?: string | null
  vodAlignSeconds?: number | null
  vodDurationSeconds?: number | null
  /**
   * The page's flag: this is the channel's current live stream, still recording (fix, 10-30, PIC-3). The reel
   * note and row mode's player note read it; pass the same value as SelectedMomentCompactCard's `vodRecording`.
   * Unset: the reel falls back to the frame answer's own reason.
   */
  recording?: boolean
  /** The older name for `recording` (row mode's frame note); `recording` wins when both are set. */
  vodRecording?: boolean
  /** Strip mode: the row's play button was pressed (after it locks the moment). */
  onPlayOffset?: (offsetSeconds: number) => void
  /** Strip mode: the top three as the highlight reel (MomentReel.tsx) instead of rows. */
  reel?: boolean
  /** The session's stream edges (sessionStreamEdges): hello / goodbye spam ranks last. */
  streamEdges?: StreamEdges
  /** The channel's Twitch login while this stream is live: shows the "Live now" tile (candidate, 10-30, PIC-4). */
  liveNowLogin?: string | null
  /** The newest measured minute (ms): the tile hides once it is over 10 minutes old (LiveNowTile.tsx). */
  liveNowMinuteMs?: number | null
  /** The strip's order (sessionStripMoments); pass the chart pins the same. 'rank' (shipped) when omitted. */
  order?: StripMomentOrder
  /**
   * The session layout v2: a minute-only moment prints h:mm with no "about" (session review ★A) on the cards and
   * the time-order list; a second-precise one keeps h:mm:ss. Off: "about h:mm:ss" as shipped. The pick (session
   * motion board ★B, 11 Dec): the ring settles as a layer and the rank pops on a new lock, with no glow flash, and a
   * pick in this rail replays the card's minute (MomentReel.tsx, MomentOrderList.tsx, sp-session-pick-v2.css).
   */
  layoutV2?: boolean
}) {
  // Shared with the session chart pins (utils/sessionStripMoments.ts): pin N
  // is row N.
  const hasReactionCoverage = useMemo(() => stripHasReactionCoverage(recap), [recap])
  const moments = useMemo(
    () => sessionStripMoments({ recap, hasReactionCoverage, heatmapPoints, streamStartedAt, topEmotesCatalog, streamEdges, order }),
    [recap, hasReactionCoverage, heatmapPoints, streamStartedAt, topEmotesCatalog, streamEdges, order],
  )
  const offsets = useMemo(() => moments.map(recapMomentAnalyticalOffset), [moments])
  const pinHover = useStripPinHover()
  const detailId = `${useId()}-moment-detail`
  // From 1280 px the list scrolls inside the Moments tab; its edges fade as the Emotes rows' and the streams
  // column's do (the mask is CSS, in the grid only: sp-session-rows.css)
  const listFadeRef = useEdgeFade<HTMLDivElement>()
  // strip mode with the reel: the round-3 rail (count-led cards, every moment in order)
  const reelOn = reel && lockMode === 'strip'
  const validVodId = vodId && VOD_ID_PATTERN.test(String(vodId).trim()) ? String(vodId).trim() : null
  const pageRecording = recording ?? vodRecording

  // ---- the row-mode detail ----
  const [open, setOpen] = useState<{ offset: number; play: boolean } | null>(null)
  const [closing, setClosing] = useState<number | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  // ---- collapsed count: the top rows; the open row stays shown ----
  const baseCollapsed = SESSION_MOMENTS_SHOWN
  const openIndex = open ? offsets.indexOf(open.offset) : -1
  const collapsedCount = Math.max(baseCollapsed, openIndex + 1)
  const {
    visible: visibleMoments,
    expanded: listExpanded,
    canExpand,
    hiddenCount,
    setExpanded: setListExpanded,
  } = useCollapsedList(moments, collapsedCount, MOMENTS_MAX_VISIBLE, recap.streamId)

  // ---- the lock: the moment the chart's selection holds ----
  // A click locks at once (local), then follows the page's selection: any
  // change of `selectedOffsetSeconds` (including Esc clearing it) drops the
  // local value, so the ring never outlives the chart's selection.
  const [localLock, setLocalLock] = useState<{ offset: number | null } | null>(null)
  useEffect(() => {
    setLocalLock(null)
  }, [selectedOffsetSeconds])
  // The moment under the pointer in this rail (a card, a row, a pin): every copy of it lights.
  const [hoverOffset, setHoverOffset] = useState<number | null>(null)
  // v2 pick (session motion board ★B, 11 Dec): the latest pick made in this rail (a card or a row), set in the same
  // render as its lock, so the picked moment's card replays its minute before the frame paints. A lock from the chart
  // never sets it: the ring settles there, and the minute does not replay.
  const [railPick, setRailPick] = useState<{ offset: number; token: number } | null>(null)
  useEffect(() => {
    setLocalLock(null)
    setOpen(null)
    setClosing(null)
    setHoverOffset(null)
    setRailPick(null)
  }, [recap.streamId])

  const parentLockIndex = useMemo(
    () => matchMomentIndex(offsets, selectedOffsetSeconds),
    [offsets, selectedOffsetSeconds],
  )
  const lockedIndex = localLock
    ? (localLock.offset == null ? -1 : offsets.indexOf(localLock.offset))
    : parentLockIndex
  const lockedOffset = lockedIndex >= 0 ? offsets[lockedIndex]! : null

  // The glow plays once per new lock; a lock past the collapsed rows opens the list.
  const [pop, setPop] = useState<{ offset: number; token: number } | null>(null)
  const prevLocked = useRef<number | null>(lockedOffset)
  const lockState = useRef({ lockedIndex, collapsedCount, listExpanded })
  lockState.current = { lockedIndex, collapsedCount, listExpanded }
  useEffect(() => {
    if (lockedOffset === prevLocked.current) return
    prevLocked.current = lockedOffset
    if (lockedOffset == null) return
    setPop((current) => ({ offset: lockedOffset, token: (current?.token ?? 0) + 1 }))
    const state = lockState.current
    if (state.lockedIndex >= state.collapsedCount && !state.listExpanded) setListExpanded(true)
  }, [lockedOffset, setListExpanded])

  // ---- game art: the first candidate that loads; a failed URL is skipped everywhere ----
  const [failedArt, setFailedArt] = useState<ReadonlySet<string>>(() => new Set())
  const handleArtError = useCallback((url: string) => {
    setFailedArt((current) => (current.has(url) ? current : new Set(current).add(url)))
  }, [])

  // The reel's list holds every moment (in stream order), so its rows are built for all of them.
  const rowMoments = useMemo(
    () => (reelOn ? moments.slice(0, MOMENTS_MAX_VISIBLE) : visibleMoments),
    [reelOn, moments, visibleMoments],
  )
  const rows = useMemo((): SessionMomentRowModel[] =>
    rowMoments.map((moment, index) => {
      const offsetSeconds = offsets[index]!
      const reasonLabel = momentRowReasonLabel(recapMomentReasonLabel(moment))
      const series = momentRowSeries(moment.reasons?.[0])
      const exactRollup = resolveMomentRowRollup({ moment, rollups, streamStartedAt })
      const { exact, fromRecap, emotes } = stripMomentEmotes({ moment, rollups, streamStartedAt, topEmotesCatalog })
      const rawScore = moment.reactionScore ?? moment.score
      const game = momentRowGameAt(games, offsetSeconds)
      const clock = momentRowMomentClock(moment, layoutV2)
      return {
        key: `${offsetSeconds}:${moment.score}:${index}`,
        rank: index + 1,
        offsetSeconds,
        offsetLabel: clock.text,
        approximate: clock.approximate,
        edgeLabel: momentRowEdgeLabel(moment, streamEdges),
        clockLabel: momentRowClock(streamStartedAt, offsetSeconds),
        reasonLabel,
        reasonTone: momentRowReasonTone(reasonLabel),
        series,
        score: typeof rawScore === 'number' && Number.isFinite(rawScore) ? Math.round(rawScore) : null,
        // The recap's count, else the measured minute the card's line marks, so the headline, the accessible
        // name, the line and the order row agree on whether the moment has a count.
        chat: typeof moment.chatCount === 'number' && Number.isFinite(moment.chatCount) && moment.chatCount > 0
          ? Math.round(moment.chatCount)
          : momentMinuteChat({ offsetSeconds, rollups, streamStartedAt }),
        rate: momentRowRate(exactRollup, series),
        spark: momentRowSparkBars({ offsetSeconds, rollups, streamStartedAt, series }),
        game: game
          ? {
            name: game.gameName.trim(),
            artUrls: gameArtCandidates(game.boxArtUrl, game.categoryId, game.gameName)
              .filter((url) => !isKnownGenericTwitchArtwork(url, game.categoryId)),
          }
          : null,
        emotes,
        // the recap's names stand in when the minute named too few; then nothing is missing to say
        namesNotCaptured: fromRecap ? null : momentRowNamesNotCaptured(exactRollup),
        snapshotOnly: !exact,
      }
    }),
  [rowMoments, offsets, rollups, streamStartedAt, topEmotesCatalog, games, streamEdges, layoutV2])

  // ---- the reel: the top three as pictures (strip mode only) ----
  const align = typeof vodAlignSeconds === 'number' && Number.isFinite(vodAlignSeconds) ? vodAlignSeconds : null
  // Play shows only when the moment can play: a VOD and its verified alignment (never a dead Play icon).
  const canPlay = sessionCanPlay({ vodId: validVodId, vodAlignSeconds: align })
  // A frame needs the VOD and its verified alignment (PORT-PLAN §2.4); the tile is the one under the
  // middle of the moment's minute (sessionBarStrip frameMid).
  const vodAt = (offset: number) => (validVodId && align != null
    ? alignedVodOffset(offset, align, vodDurationSeconds ?? undefined) ?? null
    : null)
  const reelRows = reelOn ? rows.slice(0, REEL_SIZE) : []
  const listRows = reelOn ? [] : rows
  // The live archive has no storyboard yet. Keep the verified playback offset and clip fallback.
  const loadFrames = !layoutV2 || !pageRecording
  const heroFrame = useVodFrame(validVodId, loadFrames && reelRows[0] ? vodAt(reelRows[0].offsetSeconds + 30) : null)
  // Without frames, a clip viewers made near each moment is its picture, as on the Moments section (Aron 2026-12-01):
  // the channel's clips, read once per page view (moment-previews.ts), matched on the VOD's clock, so a clip needs the
  // VOD and its verified alignment like a frame does. Asked once the frame answer is in and only when it has none.
  const startedMs = streamStartedAt ? Date.parse(streamStartedAt) : Number.NaN
  const clipLogin = reelOn && validVodId && align != null && Number.isFinite(startedMs) && recap.login ? recap.login.toLowerCase() : null
  const wantClips = Boolean(clipLogin && reelRows.length > 0 && !heroFrame.loading && !heroFrame.result?.frame)
  const reelAtKey = reelRows.map((model) => model.offsetSeconds).join(',')
  const [reelClips, setReelClips] = useState<{ login: string; clips: MomentClip[] } | null>(null)
  useEffect(() => {
    if (!wantClips || !clipLogin) return
    const ranges = reelAtKey.split(',').map((offset) => momentClipRange(startedMs + Number(offset) * 1000)).filter((range) => range != null)
    if (!ranges.length) return
    for (const range of ranges) wantMomentClips(clipLogin, range)
    let alive = true
    void loadMomentClips(clipLogin, ranges[0]!).then((clips) => {
      if (alive) setReelClips({ login: clipLogin, clips })
    })
    return () => {
      alive = false
    }
  }, [wantClips, clipLogin, startedMs, reelAtKey])
  const shownClips = wantClips && reelClips?.login === clipLogin ? reelClips.clips : null
  const clipsLoading = wantClips && reelClips?.login !== clipLogin
  const clipFor = (model: SessionMomentRowModel) => (shownClips
    ? matchNearbyClip(shownClips, { vodId: validVodId, vodSecond: vodAt(model.offsetSeconds + 30) }, REEL_CLIP_WINDOW_SECONDS)
    : null)

  // ---- round 3: the peak, the burst tag (reel on only) ----
  const spike = recap.biggestChatSpike
  const peak = spike && Number.isFinite(spike.offsetSeconds) && Number.isFinite(spike.chatPerMin) ? spike : null
  // Every card's twenty minutes, the Moments card's line (board stream-moment-cards ★ C1), keyed by the moment's offset.
  const reelOffsetsKey = reelRows.map((row) => row.offsetSeconds).join(',')
  const reelWindows = useMemo(() => {
    const out = new Map<number, ReturnType<typeof momentActivityWindow>>()
    for (const offsetSeconds of reelOffsetsKey ? reelOffsetsKey.split(',').map(Number) : []) {
      out.set(offsetSeconds, momentActivityWindow({ offsetSeconds, rollups, streamStartedAt }))
    }
    return out
  }, [reelOffsetsKey, rollups, streamStartedAt])
  // The burst goes on the first moment in rank order near it, and only when that moment is one of the cards.
  const burst = useMemo((): { offsetSeconds: number; burst: MomentBurst } | null => {
    const fact = recap.funniestEmoteBurst
    if (!reelOn || !fact || !Number.isFinite(fact.offsetSeconds) || !(fact.count > 0)) return null
    const home = rows.find((row) => Math.abs(row.offsetSeconds - fact.offsetSeconds) <= BURST_MATCH_SECONDS)
    if (!home || home.rank > REEL_SIZE) return null
    const code = fact.code?.trim() || null
    const emote = code
      ? home.emotes.find((item) => item.name === code) ?? topEmotesCatalog?.find((item) => item.name === code) ?? null
      : null
    return {
      offsetSeconds: home.offsetSeconds,
      burst: { offsetSeconds: fact.offsetSeconds, count: fact.count, code, src: (emote && getEmoteImageUrl(emote)) || null },
    }
  }, [reelOn, recap.funniestEmoteBurst, rows, topEmotesCatalog])
  // the full dot in the list: the largest chat a minute the page has
  const dotPeak = Math.max(
    peak?.chatPerMin ?? 0,
    recap.peakChatPerMin ?? 0,
    ...rows.map((row) => row.chat ?? 0),
  )

  // No per-row shading since 10-30: the rows have no backdrop to shade (candidate, 10-30, PIC-2).
  const hasMoments = moments.length > 0

  if (!hasMoments) return null

  function closeDetail() {
    if (!open) return
    const offset = open.offset
    setOpen(null)
    clearTimeout(closeTimer.current)
    if (prefersReducedMotion()) {
      setClosing(null)
      return
    }
    setClosing(offset)
    closeTimer.current = setTimeout(() => setClosing(null), DETAIL_CLOSE_MS)
  }

  function lockMoment(offset: number) {
    setLocalLock({ offset })
    // v2 and ★4A (session motion board 14 Dec, today's layout): the picked card replays its minute
    setRailPick((current) => ({ offset, token: (current?.token ?? 0) + 1 }))
    onSelectOffset(offset)
  }

  function releaseMoment(offset: number) {
    if (!onReleaseOffset) {
      // Nothing to release into: keep today's behaviour (the click re-selects).
      onSelectOffset(offset)
      return
    }
    setLocalLock({ offset: null })
    onReleaseOffset(offset)
  }

  function activateRow(offset: number, play: boolean) {
    if (lockMode === 'row') {
      if (open?.offset === offset) {
        if (play) {
          setOpen({ offset, play: true })
          return
        }
        closeDetail()
        // Closing the detail lets go of its chart selection (mockup onClose).
        if (lockedOffset === offset && onReleaseOffset) releaseMoment(offset)
        return
      }
      clearTimeout(closeTimer.current)
      setClosing(null)
      setOpen({ offset, play })
      lockMoment(offset)
      return
    }
    if (lockedOffset === offset) {
      if (play) onPlayOffset?.(offset)
      else releaseMoment(offset)
      return
    }
    lockMoment(offset)
    if (play) onPlayOffset?.(offset)
  }

  function toggleList() {
    if (listExpanded && open && openIndex >= baseCollapsed) {
      setOpen(null)
      setClosing(null)
    }
    setListExpanded(!listExpanded)
  }

  function hoverMoment(offset: number | null) {
    setHoverOffset(offset)
    onPreviewOffset?.(offset)
  }
  const hotOffset = hoverOffset ?? pinHover

  const isRightRail = layout === 'rightRail'
  const artFor = (model: SessionMomentRowModel) =>
    model.game?.artUrls.find((url) => !failedArt.has(url)) ?? null
  const reelCard = (model: SessionMomentRowModel, size: 'hero' | 'small') => (
    <MomentReelCard
      key={model.key}
      model={model}
      size={size}
      artUrl={artFor(model)}
      locked={lockedOffset === model.offsetSeconds}
      ghost={pinHover === model.offsetSeconds || hoverOffset === model.offsetSeconds}
      showPlay={canPlay}
      pop={pop?.offset === model.offsetSeconds ? pop.token : 0}
      pickMotion={layoutV2}
      replayOnPick
      pick={railPick?.offset === model.offsetSeconds ? railPick.token : 0}
      vodId={validVodId}
      frameVodOffset={loadFrames ? vodAt(model.offsetSeconds + 30) : null}
      clip={clipFor(model)}
      momentVodStart={vodAt(model.offsetSeconds)}
      alignSeconds={align}
      burst={burst?.offsetSeconds === model.offsetSeconds ? burst.burst : null}
      activity={reelWindows.get(model.offsetSeconds)}
      onActivate={(play) => activateRow(model.offsetSeconds, play)}
      onHover={(hovering) => hoverMoment(hovering ? model.offsetSeconds : null)}
      onArtError={handleArtError}
    />
  )
  // what each card shows without a frame: a clip, else the game's cover blurred behind its line (★ C1), or nothing
  const reelPictures = reelRows.map((model) => (clipFor(model) ? 'clip' : artFor(model) ? 'art' : 'none'))
  const reelNoteText = reelRows.length > 0
    ? reelNote({
      frame: heroFrame.result?.frame ?? null,
      reason: heroFrame.result?.reason ?? null,
      loading: heroFrame.loading || clipsLoading,
      hasArt: reelPictures.includes('art'),
      recording: pageRecording,
      clipCards: reelPictures.filter((picture) => picture === 'clip').length,
      cards: reelRows.length,
    })
    : null
  // The session layout v2 (order 'chat'): the cards say what ranks them, and that the pins follow (page.html ★).
  // Busiest among the recap's moments, not of every minute: the recap picks its moments by reaction, so a busier
  // minute it left out can exist (data audit C1, 11 Dec).
  const orderLine = order === 'chat' && reelRows.length > 0
    ? `${reelRows.length === 1 ? 'The busiest' : `The ${reelRows.length} busiest`} of ${rows.length === 1 ? 'this moment' : `these ${rows.length} moments`} by chat a minute. Chart pins ${Math.min(rows.length, SESSION_PIN_COUNT) > 1 ? `1–${Math.min(rows.length, SESSION_PIN_COUNT)}` : '1'} follow this order.`
    : null
  const footerLabel = listExpanded
    ? 'Show fewer moments'
    : `Show ${hiddenCount} more moment${hiddenCount === 1 ? '' : 's'}`
  const showAll = reelOn && rows.length > REEL_SIZE

  return (
    <section
      className={`ssr ${isRightRail ? 'ssr--rail' : 'ssr--below scroll-mt-24'}`}
      aria-label="Pulse moments recap"
      data-moment-lock-mode={lockMode}
    >
      {/* Inside the Moments tab the tab is the heading; kept for screen readers.
          The explainer moved into the tab's (i) (F17). */}
      <div className={isRightRail ? 'ssr-vh' : 'ssr-h'}>
        <h2>Pulse Moments</h2>
      </div>
      <p className="ssr-vh">{order === 'chat'
        ? 'Ranked by chat messages a minute, busiest first. Select one to watch it.'
        : 'Ranked by how strongly chat reacted, not by clip quality. Select one to watch it.'}</p>

      {lockMode === 'strip' && selectedDetail ? (
        <div className="ssr-pinned" data-moment-review-pinned>
          {selectedDetail}
        </div>
      ) : null}

      <div ref={listFadeRef} className="ssr-list" data-moment-list>
        {liveNowLogin ? <LiveNowTile login={liveNowLogin} lastMinuteMs={liveNowMinuteMs ?? null} /> : null}
        {reelRows.length > 0 ? (
          <div className="ssr-reel" data-moment-reel>
            {reelCard(reelRows[0]!, 'hero')}
            {reelRows.length > 1 ? (
              <div className="ssr-reel-two">
                {reelRows.slice(1).map((model) => reelCard(model, 'small'))}
              </div>
            ) : null}
            {orderLine ? <p className="ssr-reel-note ssl-order-note" data-moment-order-note>{orderLine}</p> : null}
            {reelNoteText ? <p className="ssr-reel-note" data-moment-reel-note>{reelNoteText}</p> : null}
          </div>
        ) : null}
        {/* Every moment in order, always under the cards: no "Show all N in order" (Aron 2026-11-28, "why do we
            need a show more makes it look weird"). In the grid the list scrolls inside the tab (sp-session-rows.css). */}
        {showAll ? (
          <MomentOrderList
            rows={rows}
            games={games}
            peak={dotPeak}
            lockedOffset={lockedOffset}
            hotOffset={hotOffset}
            burst={burst}
            failedArt={failedArt}
            onActivate={(offset) => activateRow(offset, false)}
            onHover={hoverMoment}
            onArtError={handleArtError}
            pickMotion={layoutV2}
            pick={railPick}
          />
        ) : null}
        {listRows.map((model) => {
          const artUrl = artFor(model)
          const isOpen = lockMode === 'row' && open?.offset === model.offsetSeconds
          const isClosing = lockMode === 'row' && !isOpen && closing === model.offsetSeconds
          return (
            <MomentRowWithDetail
              key={model.key}
              model={model}
              artUrl={artUrl}
              lockMode={lockMode}
              locked={lockedOffset === model.offsetSeconds}
              isOpen={isOpen}
              isClosing={isClosing}
              detailId={detailId}
              ghost={pinHover === model.offsetSeconds}
              showPlay={canPlay}
              pop={pop?.offset === model.offsetSeconds ? pop.token : 0}
              autoPlay={isOpen && Boolean(open?.play)}
              selectedDetail={selectedDetail}
              vodId={validVodId}
              vodAlignSeconds={vodAlignSeconds}
              vodDurationSeconds={vodDurationSeconds}
              vodRecording={pageRecording ?? false}
              onActivate={(play) => activateRow(model.offsetSeconds, play)}
              onHover={(hovering) => onPreviewOffset?.(hovering ? model.offsetSeconds : null)}
              onArtError={handleArtError}
            />
          )
        })}
      </div>

      {canExpand && !reelOn ? (
        <button
          type="button"
          className="ssr-more"
          aria-expanded={listExpanded}
          onClick={toggleList}
          data-moment-list-more
        >
          {footerLabel}
        </button>
      ) : null}
    </section>
  )
}

function MomentRowWithDetail({
  model,
  artUrl,
  lockMode,
  locked,
  isOpen,
  isClosing,
  detailId,
  ghost,
  showPlay,
  pop,
  autoPlay,
  selectedDetail,
  vodId,
  vodAlignSeconds,
  vodDurationSeconds,
  vodRecording,
  onActivate,
  onHover,
  onArtError,
}: {
  model: SessionMomentRowModel
  artUrl: string | null
  lockMode: MomentLockMode
  locked: boolean
  isOpen: boolean
  isClosing: boolean
  detailId: string
  ghost: boolean
  showPlay: boolean
  pop: number
  autoPlay: boolean
  selectedDetail?: ReactNode
  vodId: string | null
  vodAlignSeconds?: number | null
  vodDurationSeconds?: number | null
  vodRecording: boolean
  onActivate: (play: boolean) => void
  onHover: (hovering: boolean) => void
  onArtError: (url: string) => void
}) {
  return (
    <>
      <SessionMomentRow
        model={model}
        artUrl={artUrl}
        lockMode={lockMode}
        locked={locked}
        expanded={isOpen}
        detailId={detailId}
        ghost={ghost}
        showPlay={showPlay}
        pop={pop}
        onActivate={onActivate}
        onHover={onHover}
        onArtError={onArtError}
      />
      {isOpen || isClosing ? (
        <SessionMomentDetail id={detailId} model={model} closing={isClosing}>
          {/* U14's MomentVodPanel / MomentPreviewTile can take this player's place once frames load. */}
          <SessionMomentPlayer
            model={model}
            artUrl={artUrl}
            vodId={vodId}
            vodAlignSeconds={vodAlignSeconds}
            vodDurationSeconds={vodDurationSeconds}
            vodRecording={vodRecording}
            autoPlay={autoPlay}
            onArtError={onArtError}
          />
          {selectedDetail ? (
            <div className="ssr-det-card" data-moment-review-pinned>
              {selectedDetail}
            </div>
          ) : null}
        </SessionMomentDetail>
      ) : null}
    </>
  )
}

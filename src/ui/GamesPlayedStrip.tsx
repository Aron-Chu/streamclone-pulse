import { t } from './uiText.ts'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useReducedMotion } from './motion/useReducedMotion.ts'
import { formatMomentOffset } from '@streampulse/pulse-core'
import {
  buildGamesPlayedTimelineSlots,
  gameSegmentKey,
  normalizeGameSegments,
  resolveGamesPlayedTimelineRange,
} from '@streampulse/pulse-charts'
import type { ExtensionGameSegment } from '../shared/messages.ts'
import { onOutsidePointerDown, usePulsePortalRoot } from './pulsePortalContext.ts'
import { isRenderableGameName } from './extensionChartAdapter.ts'
import { markGameArtLoaded, resolveGameArtCandidates, resolveGamesPlayedKeyboardTarget, type GamesPlayedVisibleRange } from './gameArt.ts'
import {
  GAMES_PLAYED_ART_WIDTH_PX,
  GAMES_PLAYED_CHIP_GAP_PX as CHIP_GAP_PX,
  GAMES_PLAYED_HIT_TARGET_PX,
  GAMES_PLAYED_ICON_SIZE_PX,
} from './gamesPlayedLayout.ts'

export { isRenderableGameName } from './extensionChartAdapter.ts'
export type { GamesPlayedVisibleRange } from './gameArt.ts'

export {
  GAMES_PLAYED_ART_WIDTH_PX,
  GAMES_PLAYED_HIT_TARGET_HEIGHT_PX,
  GAMES_PLAYED_HIT_TARGET_PX,
  GAMES_PLAYED_ICON_SIZE_PX,
} from './gamesPlayedLayout.ts'
export const GAMES_PLAYED_CHIP_WIDTH_PX = GAMES_PLAYED_HIT_TARGET_PX
/** Compatibility name retained for existing layout tests and consumers. */
export const GAMES_PLAYED_CHIP_MIN_WIDTH_PX = GAMES_PLAYED_HIT_TARGET_PX

const CHIP_STEP_PX = GAMES_PLAYED_HIT_TARGET_PX + CHIP_GAP_PX
const SCROLL_EDGE_EPSILON_PX = 0.5
// Inline, not in shadow.css: the portal's `.app-shell button:focus-visible`
// ring outranks a class rule but not an inline style.
const CARD_STYLE = { outline: 'none' } as const
export interface GamesPlayedScrollState {
  maxScroll: number
  canScrollLeft: boolean
  canScrollRight: boolean
  visibleStart: number
  visibleEnd: number
}

export interface GamesPlayedStripProps {
  games?: ExtensionGameSegment[]
  activationKey?: string | null
  streamId?: string | null
  durationSeconds: number
  highlightedKey?: string | null
  onHighlightKey?: (key: string | null) => void
  onSelectKey?: (key: string | null) => void
  visibleRange?: GamesPlayedVisibleRange | null
  plotPadLeft?: number
  plotPadRight?: number
  /** The stream is over and its games are known: an empty strip closes instead of keeping room for cards. */
  settled?: boolean
  /** False when the games are only the channel's category standing in for the stream: no time is claimed for them. */
  timed?: boolean
  /** One game that runs the whole stream says so in the header ("4h 31m · the whole stream so far"). */
  whole?: boolean
}

export function resolveGamesPlayedActivationKey(
  activationKey: string | null | undefined,
  streamId: string | null | undefined,
): string | null {
  return activationKey === undefined ? streamId ?? null : activationKey
}

export function resolveGamesPlayedScrollState(
  scrollLeft: number,
  scrollWidth: number,
  clientWidth: number,
  totalItems: number,
): GamesPlayedScrollState {
  const maxScroll = Math.max(0, (Number.isFinite(scrollWidth) ? scrollWidth : 0) - (Number.isFinite(clientWidth) ? clientWidth : 0))
  const left = Math.max(0, Math.min(maxScroll, Number.isFinite(scrollLeft) ? scrollLeft : 0))
  const visibleApprox = Math.max(1, Math.floor((Math.max(0, clientWidth - 6) + CHIP_GAP_PX) / CHIP_STEP_PX))
  const first = Math.max(0, Math.min(Math.max(0, totalItems - 1), Math.floor(left / CHIP_STEP_PX)))
  const visibleStart = maxScroll - left <= SCROLL_EDGE_EPSILON_PX
    ? Math.max(0, totalItems - visibleApprox)
    : first
  const visibleEnd = Math.min(totalItems, visibleStart + visibleApprox)
  return {
    maxScroll,
    canScrollLeft: maxScroll > SCROLL_EDGE_EPSILON_PX && left > SCROLL_EDGE_EPSILON_PX,
    canScrollRight: maxScroll > SCROLL_EDGE_EPSILON_PX && maxScroll - left > SCROLL_EDGE_EPSILON_PX,
    visibleStart,
    visibleEnd,
  }
}

export function initialsForGame(gameName: string): string {
  const words = gameName.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return `${words[0]![0]}${words[words.length - 1]![0]}`.toUpperCase()
}

function formatStreamDuration(durationSeconds: number): string {
  const total = Math.max(0, Math.round(durationSeconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m`
  return `${total}s`
}

function formatWindowLabel(startOffset: number, endOffset: number): string {
  return `${formatMomentOffset(startOffset)}–${formatMomentOffset(endOffset)} · ${formatStreamDuration(endOffset - startOffset)}`
}

function GameArt({
  gameName,
  boxArtUrl,
  categoryId,
}: {
  gameName: string
  boxArtUrl?: string
  categoryId?: string
}) {
  const candidates = useMemo(() => resolveGameArtCandidates(boxArtUrl, categoryId), [boxArtUrl, categoryId])
  const [candidateIndex, setCandidateIndex] = useState(0)
  useEffect(() => setCandidateIndex(0), [candidates.join('\n')])
  const src = candidates[candidateIndex]
  return (
    <span aria-hidden="true" className="pulse-games-art">
      <span data-game-art-fallback className="pulse-games-art-fallback">
        {initialsForGame(gameName)}
      </span>
      {src ? (
        <img
          data-game-art
          src={src}
          alt=""
          width={GAMES_PLAYED_ART_WIDTH_PX}
          height={GAMES_PLAYED_ICON_SIZE_PX}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          className="pulse-games-art-image"
          onLoad={() => markGameArtLoaded(src)}
          onError={() => setCandidateIndex(index => index + 1)}
        />
      ) : null}
    </span>
  )
}

export function GamesPlayedStrip({
  games,
  activationKey,
  streamId = null,
  durationSeconds,
  highlightedKey = null,
  onHighlightKey,
  onSelectKey,
  visibleRange = null,
  plotPadLeft = 0,
  plotPadRight = 0,
  settled = false,
  timed = true,
  whole: sayWhole = false,
}: GamesPlayedStripProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const portalRoot = usePulsePortalRoot()
  const trackRef = useRef<HTMLDivElement | null>(null)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [scrollState, setScrollState] = useState<GamesPlayedScrollState>({
    maxScroll: 0,
    canScrollLeft: false,
    canScrollRight: false,
    visibleStart: 0,
    visibleEnd: 1,
  })
  const reducedMotion = useReducedMotion()
  const resolvedActivationKey = resolveGamesPlayedActivationKey(activationKey, streamId)
  const segments = useMemo(
    () => normalizeGameSegments(
      (games ?? []).filter(game => isRenderableGameName(game.gameName)),
      durationSeconds,
    ),
    [games, durationSeconds],
  )
  const timelineRange = useMemo(
    () => resolveGamesPlayedTimelineRange(visibleRange, durationSeconds, segments),
    [durationSeconds, segments, visibleRange],
  )
  const gameSlots = useMemo(() => {
    if (!timelineRange) return []
    return buildGamesPlayedTimelineSlots(segments, timelineRange).filter(
      (slot): slot is Extract<typeof slot, { kind: 'segment' }> => slot.kind === 'segment',
    )
  }, [segments, timelineRange])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    let frame = 0
    const sync = () => {
      frame = 0
      const next = resolveGamesPlayedScrollState(track.scrollLeft, track.scrollWidth, track.clientWidth, gameSlots.length)
      setScrollState(current => current.maxScroll === next.maxScroll
        && current.canScrollLeft === next.canScrollLeft
        && current.canScrollRight === next.canScrollRight
        && current.visibleStart === next.visibleStart
        && current.visibleEnd === next.visibleEnd ? current : next)
    }
    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(sync)
    }
    const onWheel = (event: WheelEvent) => {
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      if (!delta || scrollState.maxScroll <= 0) return
      event.preventDefault()
      event.stopPropagation()
      track.scrollLeft = Math.max(0, Math.min(scrollState.maxScroll, track.scrollLeft + delta))
    }
    sync()
    track.addEventListener('scroll', schedule, { passive: true })
    track.addEventListener('wheel', onWheel, { passive: false })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(track)
    return () => {
      track.removeEventListener('scroll', schedule)
      track.removeEventListener('wheel', onWheel)
      observer?.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [gameSlots.length, scrollState.maxScroll])

  useEffect(() => {
    trackRef.current?.scrollTo?.({ left: 0, behavior: 'auto' })
    setActiveKey(null)
    setSelectedKey(null)
    onSelectKey?.(null)
    onHighlightKey?.(null)
  }, [resolvedActivationKey])

  useEffect(() => {
    const validKeys = new Set(gameSlots.map(slot => gameSegmentKey(slot.segment)))
    if (selectedKey && !validKeys.has(selectedKey)) {
      setSelectedKey(null)
      onSelectKey?.(null)
    }
    if (activeKey && !validKeys.has(activeKey)) setActiveKey(null)
  }, [activeKey, gameSlots, onSelectKey, selectedKey])

  useEffect(() => {
    if (!selectedKey) return
    function clear() {
      setSelectedKey(null)
      onSelectKey?.(null)
      onHighlightKey?.(null)
    }
    // Controls keep the selection; any other press clears it.
    const stopOutside = onOutsidePointerDown(
      portalRoot,
      event => Boolean((event.target as Element | null)?.closest?.('button, a, input, select, [data-chart-action="true"]')),
      event => { if (!event.defaultPrevented) clear() },
    )
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') clear()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      stopOutside()
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onHighlightKey, onSelectKey, portalRoot, selectedKey])

  // One game is still a game: its card shows, on live and replay alike. The
  // empty strip keeps the cards' height, so games that arrive push nothing down.
  // On a replay (settled) with no games at all, none will arrive, so it closes to
  // its header and one line. A zoomed stretch with no game keeps the room, so
  // zooming moves nothing below it, and so does a replay whose length is not
  // known yet (its category may still stand in as its one game).
  const unknown = segments.length === 0 || !timelineRange || gameSlots.length === 0
  if (unknown) {
    return (
      <div data-games-played data-games-played-empty data-games-settled={settled && segments.length === 0 && durationSeconds > 0 ? 'true' : undefined} aria-label={t('Games played')} className="pulse-games">
        <div data-games-played-header className="pulse-games-header">
          <span data-games-played-label className="pulse-games-label">{t('Games played')}</span>
          <span data-games-played-count className="pulse-games-count">Unavailable</span>
        </div>
        <p data-games-played-empty-copy className="pulse-games-empty-copy">
          {segments.length > 0 ? 'Game metadata is unavailable for the visible stream.' : 'No game metadata is available for this stream yet.'}
        </p>
      </div>
    )
  }

  const displayedKey = activeKey ?? selectedKey
  const displayedSlot = displayedKey
    ? gameSlots.find(slot => gameSegmentKey(slot.segment) === displayedKey)
    : gameSlots.length === 1
      ? gameSlots[0]
      : null
  const scrollBehavior = reducedMotion ? 'auto' : 'smooth'
  // A game's stretch and length; none when no time can be claimed for it.
  const windowText = (slot: typeof gameSlots[number]) => timed ? formatWindowLabel(slot.visibleStart, slot.visibleEnd) : ''
  const shown = displayedSlot?.segment
  const meta = !shown ? ''
    : timed && sayWhole && gameSlots.length === 1 && shown.offsetSeconds <= 60 && shown.offsetSeconds + shown.durationSeconds >= durationSeconds - 120
      ? `${formatStreamDuration(shown.durationSeconds)} · ${t(settled ? 'the whole stream' : 'the whole stream so far')}`
      : windowText(displayedSlot!)

  function scrollBy(direction: -1 | 1): void {
    const track = trackRef.current
    if (!track) return
    track.scrollTo({ left: Math.max(0, Math.min(scrollState.maxScroll, track.scrollLeft + direction * CHIP_STEP_PX)), behavior: scrollBehavior })
  }

  function focusItem(index: number): void {
    const items = Array.from(trackRef.current?.querySelectorAll<HTMLButtonElement>('[data-games-played-item]') ?? [])
    const next = items[Math.max(0, Math.min(items.length - 1, index))]
    next?.focus({ preventScroll: true })
  }

  function onItemKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const next = resolveGamesPlayedKeyboardTarget(event.key, index, gameSlots.length)
    if (next == null) return
    event.preventDefault()
    focusItem(next)
  }

  return (
    <div
      ref={rootRef}
      data-games-played
      aria-label={t('Games played')}
      className="pulse-games"
      onPointerLeave={() => {
        setActiveKey(null)
        onHighlightKey?.(selectedKey)
      }}
      onClick={event => {
        const target = event.target as HTMLElement | null
        if (target?.closest('button, a, input, select')) return
        if (selectedKey != null) {
          setSelectedKey(null)
          onSelectKey?.(null)
          onHighlightKey?.(null)
        }
      }}
    >
      <div data-games-played-header className="pulse-games-header">
        <span data-games-played-label className="pulse-games-label-shell">
          {displayedSlot ? (
            <>
              <strong className="pulse-games-name">{displayedSlot.segment.gameName}</strong>
              <span className="pulse-games-meta">
                {[meta, selectedKey != null && selectedKey === displayedKey && 'pinned'].filter(Boolean).join(' · ')}
              </span>
            </>
          ) : <span className="pulse-games-label">{t('Games played')}</span>}
        </span>
        <span data-games-played-trail className="pulse-games-trail">
          <span data-games-played-count className="pulse-games-count">{gameSlots.length} {t(gameSlots.length === 1 ? 'game' : 'games')}</span>
          {scrollState.maxScroll > SCROLL_EDGE_EPSILON_PX ? (
            <span className="pulse-games-nav" aria-label="Games played navigation">
              <button type="button" data-chart-action="true" aria-label="Previous games" title="Previous games" disabled={!scrollState.canScrollLeft} className="pulse-games-arrow" onClick={() => scrollBy(-1)}>‹</button>
              <button type="button" data-chart-action="true" aria-label="Next games" title="Next games" disabled={!scrollState.canScrollRight} className="pulse-games-arrow" onClick={() => scrollBy(1)}>›</button>
            </span>
          ) : null}
        </span>
      </div>
      <div
        data-games-timeline
        data-timeline-start={timelineRange.startOffset}
        data-timeline-end={timelineRange.endOffset}
        className="pulse-games-timeline"
        style={{ paddingLeft: plotPadLeft, paddingRight: plotPadRight }}
      >
        <div ref={trackRef} data-games-played-track className="pulse-no-scrollbar pulse-games-track" role="list" tabIndex={-1}>
          {gameSlots.map((slot, index) => {
            const key = gameSegmentKey(slot.segment)
            const selected = selectedKey === key
            const highlighted = highlightedKey === key || selected
            const title = [slot.segment.gameName, windowText(slot), slot.clipped && 'clipped to chart'].filter(Boolean).join(' · ')
            return (
              <div key={`${key}-${index}`} role="listitem" className="pulse-games-item">
                <button
                  type="button"
                  data-games-played-item
                  data-chart-action="true"
                  data-game-key={key}
                  data-game-name={slot.segment.gameName}
                  data-game-offset={slot.segment.offsetSeconds}
                  aria-label={title}
                  aria-pressed={selected}
                  title={title}
                  className={`pulse-games-card${highlighted ? ' pulse-games-card-active' : ''}${slot.clipped ? ' pulse-games-card-clipped' : ''}`}
                  style={CARD_STYLE}
                  onPointerEnter={() => {
                    setActiveKey(key)
                    onHighlightKey?.(key)
                  }}
                  onFocus={() => {
                    setActiveKey(key)
                    onHighlightKey?.(key)
                  }}
                  onPointerLeave={() => {
                    setActiveKey(current => current === key ? null : current)
                    onHighlightKey?.(selectedKey)
                  }}
                  onBlur={event => {
                    if (event.relatedTarget instanceof Node && rootRef.current?.contains(event.relatedTarget)) return
                    setActiveKey(current => current === key ? null : current)
                    onHighlightKey?.(selectedKey)
                  }}
                  onClick={() => {
                    const next = selected ? null : key
                    setSelectedKey(next)
                    onSelectKey?.(next)
                    onHighlightKey?.(next)
                  }}
                  onKeyDown={event => onItemKeyDown(event, index)}
                >
                  <GameArt gameName={slot.segment.gameName} boxArtUrl={slot.segment.boxArtUrl} categoryId={slot.segment.categoryId} />
                  <span aria-hidden="true" lang="en" className="pulse-games-card-name"><span className="pulse-games-card-name-text">{slot.segment.gameName}</span></span>
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

import { t } from './uiText.ts'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import {
  LIVE_HEAT_MIN_COMPLETED_ROLLUPS,
  reactionAnalyticalOffset,
  type LiveHeatPoint,
} from '@streampulse/pulse-core'
import type { PulsePayload } from '../shared/messages.ts'
import type { ExtensionRollup } from '../shared/messages.ts'
import { resolvePinnedMomentPoint } from './chartSelectedMoment.ts'
import {
  MOST_REACTED_VISIBLE_COUNT,
  TOP_MOMENTS_TITLE,
  isQuietSoFar,
  liveHeatPointKey,
  resolveMostReactedHeat,
  sortLiveHeatPoints,
  usualMinute,
  type MomentSortMode,
} from './mostReacted.ts'
import { PulseMomentRow, momentRowKey } from './PulseMomentRow.tsx'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { TopMomentsControls } from './TopMomentsControls.tsx'
import { TopMomentCard } from './TopMomentCard.tsx'
import type { JumpResult } from './jumpMomentAction.ts'
import { useFoldHeight } from './motion/panelMotion.ts'

export interface MostReactedSectionProps {
  payload: PulsePayload
  backendUrl: string
  sidebarFill?: boolean
  pinnedOffsetSeconds?: number | null
  chartMinuteSelection?: ExtensionRollup | null
  onJump: (point: LiveHeatPoint) => void
  onJumpToOffset?: (offsetSeconds: number) => JumpResult
  onAnalytics: (point: LiveHeatPoint) => void
  onAnalyticsAtOffset?: (offsetSeconds: number) => void
  onHighlightOffset?: (offsetSeconds: number | null) => void
  /**
   * Pins a moment, or clears the pin. The pinned moment, picked here or as a
   * ranked moment on the chart, opens the card above the list; picking its
   * row again clears the pin.
   */
  onPinOffset?: (offsetSeconds: number | null) => void
  hasVodContext?: boolean
  demoMode?: boolean
}

export function MostReactedSection({
  payload,
  backendUrl,
  pinnedOffsetSeconds = null,
  onJumpToOffset,
  onAnalyticsAtOffset,
  onHighlightOffset,
  onPinOffset,
  hasVodContext = false,
  demoMode = false,
}: MostReactedSectionProps) {
  const heat = resolveMostReactedHeat(payload)
  const [sortMode, setSortMode] = useState<MomentSortMode>('reaction')
  const [listExpanded, setListExpanded] = useState(false)
  // Show more / Show less eases the list's height (180 ms) instead of jumping.
  const fold = useFoldHeight<HTMLDivElement>(listExpanded)
  const cardId = useId()

  const sortedPoints = useMemo(
    () => sortLiveHeatPoints(heat.points, sortMode),
    [heat.points, sortMode],
  )
  const pinnedMomentPoint = useMemo(
    () =>
      resolvePinnedMomentPoint({
        pinOffsetSeconds: pinnedOffsetSeconds,
        heatPoints: heat.points,
      }),
    [pinnedOffsetSeconds, heat.points],
  )
  const pinnedMomentKey = pinnedMomentPoint
    ? liveHeatPointKey(payload.streamId, pinnedMomentPoint)
    : null

  const usual = useMemo(() => usualMinute(payload), [payload])
  // A few messages count as a spike in a very quiet chat. One line says so
  // instead, and a minute picked on the chart still lists its row.
  const quietNow = isQuietSoFar(heat.points, usual)
  // Once a stream's moments have shown they stay, or a pace near the limit
  // would swap the rows and this line back and forth between polls.
  const [shownFor, setShownFor] = useState<string | null>(null)
  const streamKey = payload.streamId ?? payload.login
  if (usual && heat.points.length > 0 && !quietNow && shownFor !== streamKey) setShownFor(streamKey)
  const quiet = payload.isLive && quietNow && shownFor !== streamKey
  const showStatus = (!heat.visible || quiet) && !pinnedMomentPoint
  // The line can take the place of the row or button that had focus; focus
  // then moves to the line instead of back to the top of the page.
  const statusRef = useRef<HTMLDivElement>(null)
  const heldFocus = useRef(false)
  useLayoutEffect(() => {
    const status = statusRef.current
    const active = (status?.getRootNode() as Document | undefined)?.activeElement
    if (status && heldFocus.current && (!active || active === document.body)) status.focus({ preventScroll: true })
  }, [showStatus])

  // Collapsed, a picked row that ranks past the fold (a poll can push it
  // there) stays listed at the end, so its row and its focus stay.
  const visiblePoints = listExpanded && !quiet
    ? sortedPoints
    : sortedPoints.filter((point, index) => (index < MOST_REACTED_VISIBLE_COUNT && !quiet)
      || liveHeatPointKey(payload.streamId, point) === pinnedMomentKey)
  // The card above the list shows only a picked moment.
  const cardPoint = demoMode ? null : pinnedMomentPoint
  const hiddenPointCount = quiet ? 0 : sortedPoints.length - visiblePoints.length
  const hasExplicitPeaks = payload.peaks !== undefined
  const isCollectingMoments = hasExplicitPeaks && (
    (payload.peaks?.length ?? 0) === 0
    || (heat.points.length === 0 && heat.completedRollupCount < LIVE_HEAT_MIN_COMPLETED_ROLLUPS)
  )

  useEffect(() => {
    setListExpanded(false)
    onHighlightOffset?.(null)
  }, [onHighlightOffset, payload.streamId, sortMode])

  const handleHighlight = (offsetSeconds: number | null): void => {
    onHighlightOffset?.(offsetSeconds)
  }

  return (
    <PulseSectionCard
      className="pulse-moments-island"
      title={t(TOP_MOMENTS_TITLE)}
      titleAction={
        <TopMomentsControls
          sortMode={sortMode}
          onSortChange={setSortMode}
          showSort={heat.visible && !quiet}
          sortDisabled={demoMode}
          showMyMoments={!demoMode}
        />
      }
    >
      {/*
        The status line, the card, the list and its Show more control share one
        grid child, so an empty list leaves no gap under the line, the card's
        slot never adds or drops a grid gap, and a row that leaves the list
        hands focus on to Show more (PulseMomentRow).
      */}
      <div onFocus={() => { heldFocus.current = true }} onBlur={() => { heldFocus.current = false }}>
        {showStatus ? (
          <div
            ref={statusRef}
            tabIndex={-1}
            data-testid="most-reacted-status"
            data-most-reacted-state={quiet ? 'quiet' : isCollectingMoments ? 'collecting' : 'empty'}
            role="status"
            className="pulse-tm-status"
          >
            <strong className="pulse-tm-status-title">
              {quiet ? t('Quiet so far') : isCollectingMoments ? 'Collecting reaction moments' : 'No reaction moments yet'}
            </strong>
            <span className="pulse-tm-status-text">
              {quiet
                ? t('Chat has stayed near its usual pace. Moments show up here when it jumps.')
                : isCollectingMoments
                ? `Top moments appear after enough chat and emote rollups are complete. ${heat.completedRollupCount} completed minute${heat.completedRollupCount === 1 ? '' : 's'} recorded.`
                : 'There are no qualifying chat or emote moments in this stream yet.'}
            </span>
          </div>
        ) : null}
        <TopMomentCard
          id={cardId}
          point={cardPoint}
          backendUrl={backendUrl}
          jumpLabel={hasVodContext || payload.vodId ? 'Jump in VOD' : undefined}
          onJump={next => onJumpToOffset?.(reactionAnalyticalOffset(next))}
          onAnalytics={next => onAnalyticsAtOffset?.(reactionAnalyticalOffset(next))}
          onClear={() => onPinOffset?.(null)}
          games={payload.games}
          moments={heat.points}
        />
        <div ref={fold.ref} style={styles.momentList} data-pmf-list="true">
          {visiblePoints.map(point => {
            const selected =
              pinnedMomentKey != null && liveHeatPointKey(payload.streamId, point) === pinnedMomentKey
            return (
              <PulseMomentRow
                // Stable while the backend refines the moment, so its row (and
                // its focus) stays mounted through a poll.
                key={momentRowKey(point, heat.points)}
                point={point}
                backendUrl={backendUrl}
                selected={selected}
                controls={cardPoint ? cardId : undefined}
                usual={usual}
                onHighlight={demoMode ? () => undefined : handleHighlight}
                // Picking the picked row again closes its card.
                onSelect={demoMode ? () => undefined : next => {
                  onPinOffset?.(selected ? null : reactionAnalyticalOffset(next))
                }}
              />
            )
          })}
          {heat.collectingPoint && !quiet ? (
            <PulseMomentRow
              point={heat.collectingPoint}
              backendUrl={backendUrl}
              selected={false}
              onHighlight={() => {}}
              onSelect={() => {}}
            />
          ) : null}
        </div>
        {(listExpanded && !quiet) || hiddenPointCount > 0 ? (
          <button
            type="button"
            className="pulse-tm-more"
            disabled={demoMode}
            data-chart-action="true"
            data-most-reacted-expand="true"
            aria-expanded={listExpanded}
            onClick={demoMode ? undefined : () => {
              fold.measure()
              setListExpanded(expanded => !expanded)
            }}
          >
            <span>
              {listExpanded
                ? 'Show less'
                : `Show ${hiddenPointCount} more moment${hiddenPointCount === 1 ? '' : 's'}`}
            </span>
            <span className="pulse-tm-chevron" aria-hidden="true">
              ›
            </span>
          </button>
        ) : null}
      </div>
    </PulseSectionCard>
  )
}

const styles: Record<string, CSSProperties> = {
  momentList: { display: 'grid', gap: 4 },
}

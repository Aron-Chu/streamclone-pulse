import { t } from './uiText.ts'
import { displayMomentReasonLabel, formatMomentClock, momentClockDisplay, reactionAnalyticalOffset, type LiveHeatPoint } from '@streampulse/pulse-core'
import type { ExtensionGameSegment } from '../shared/messages.ts'
import { MomentSelectionCard } from './MomentSelectionCard.tsx'
import { gameAtOffset, momentPictureView } from './momentPicture.ts'
import { formatMomentMetricsLine } from './momentActivity.ts'
import type { JumpResult } from './jumpMomentAction.ts'
import { momentEdgeLabel } from './MomentTime.tsx'
import { momentReasonLabelStyle } from './momentReasonStyles.ts'
import { liveHeatPointKey } from './mostReacted.ts'
import { keptMomentSecond } from './keptMoment.ts'

export interface SelectedMomentCardProps {
  point: LiveHeatPoint
  backendUrl: string
  onJump: (point: LiveHeatPoint) => JumpResult
  onAnalytics: (point: LiveHeatPoint) => void
  onClear?: () => void
  jumpLabel?: string
  compact?: boolean
  interactionState?: 'preview' | 'selected'
  viewerUnavailableDetail?: string
  /** The stream's games, to name the one on screen at this moment. */
  games?: readonly ExtensionGameSegment[]
  /** Other moments of its list open on a picture, so this card keeps the place for one. */
  holdPicture?: boolean
}

export function SelectedMomentCard({
  point,
  backendUrl,
  onJump,
  onAnalytics,
  onClear,
  // Says where it goes; a caller with the VOD passes 'Jump in VOD' (Z07).
  jumpLabel = 'Jump in player',
  viewerUnavailableDetail,
  games,
  holdPicture,
}: SelectedMomentCardProps) {
  const clock = momentClockDisplay(point)
  const pointIdentity = liveHeatPointKey(undefined, point)
  const label = displayMomentReasonLabel(point.reason, point.reasonLabel)
  const edge = momentEdgeLabel(point)

  return (
    <MomentSelectionCard
      kind="moment"
      label="Selected moment"
      timeLabel={clock.text}
      about={clock.approximate}
      detail={edge ? <>{t(label)} <span className="pulse-edge-tag">{edge}</span></> : t(label)}
      detailStyle={momentReasonLabelStyle(point.reason, point.reasonLabel, 'md')}
      activityLine={formatMomentMetricsLine(point)}
      activityTitle={viewerUnavailableDetail}
      topEmotes={point.topEmotes}
      backendUrl={backendUrl}
      jumpLabel={jumpLabel}
      onJump={() => onJump(point)}
      onAnalytics={() => onAnalytics(point)}
      onClose={onClear}
      style={{ marginBottom: 8 }}
      contentKey={pointIdentity}
      ariaLabel={`Selected moment at ${formatMomentClock(point)}`}
      picture={{ ...momentPictureView('card', point), hold: holdPicture }}
      game={gameAtOffset(games, reactionAnalyticalOffset(point))}
      bookmark={{ kind: 'moment', offsetSeconds: keptMomentSecond(point), label }}
    />
  )
}

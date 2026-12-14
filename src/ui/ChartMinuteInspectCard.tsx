import { t } from './uiText.ts'
import { formatMomentOffset } from '@streampulse/pulse-core'
import type { JumpResult } from './jumpMomentAction.ts'
import type { ExtensionGameSegment, ExtensionRollup } from '../shared/messages.ts'
import { MomentSelectionCard } from './MomentSelectionCard.tsx'
import { isUnrecordedMinute } from './chartRollupUtils.ts'
import { gameAtOffset, minutePictureView } from './momentPicture.ts'
import { formatCount } from './mostReacted.ts'
import { theme } from './theme.ts'

export interface ChartMinuteInspectCardProps {
  rollup: ExtensionRollup
  backendUrl: string
  jumpLabel: string
  onJump?: (offsetSeconds: number) => JumpResult
  onAnalytics?: (offsetSeconds: number) => void
  onClose?: () => void
  viewerUnavailableDetail: string
  /** The stream's games, to name the one on screen in this minute. */
  games?: readonly ExtensionGameSegment[]
}

/** A chart minute the viewer picked, in the selection card the Top moments card uses. */
export function ChartMinuteInspectCard({
  rollup,
  backendUrl,
  jumpLabel,
  onJump,
  onAnalytics,
  onClose,
  viewerUnavailableDetail,
  games,
}: ChartMinuteInspectCardProps) {
  const offset = Math.max(0, Math.round(rollup.offsetSeconds))
  const timeLabel = formatMomentOffset(offset)
  const viewers = rollup.viewerCount ?? 0
  const sampled = (rollup.viewerSamples ?? 0) > 0 || viewers > 0
  // A minute Pulse has no record of says so once, as the card's label: the
  // figures' line stays short enough to show whole in a 340 px panel.
  const unrecorded = isUnrecordedMinute(rollup)

  return (
    <MomentSelectionCard
      kind="minute"
      label={t('Selected minute')}
      timeLabel={timeLabel}
      detail={t(unrecorded ? 'Not recorded' : 'Minute activity')}
      detailStyle={DETAIL_STYLE}
      activityLine={activityLine(rollup, sampled ? viewers : null, unrecorded)}
      activityTitle={sampled ? undefined : viewerUnavailableDetail}
      viewerSampleState={sampled ? 'sampled' : 'not-sampled'}
      topEmotes={rollup.topEmotes ?? []}
      backendUrl={backendUrl}
      jumpLabel={jumpLabel}
      onJump={onJump ? () => onJump(offset) : undefined}
      onAnalytics={onAnalytics ? () => onAnalytics(offset) : undefined}
      onClose={onClose}
      contentKey={timeLabel}
      ariaLabel={`Selected minute at ${timeLabel}`}
      picture={minutePictureView('card', offset)}
      game={gameAtOffset(games, offset)}
      bookmark={{ kind: 'minute', offsetSeconds: offset, label: 'Minute activity' }}
    />
  )
}

/**
 * The minute's figures, per the guardrail policy's three states: a measured 0
 * reads "0", a count the minute left out reads "—", and a minute Pulse has no
 * record of (missing, or filled in between records) reads "—" for each figure
 * it has no number for; the card's label says "Not recorded".
 */
function activityLine(rollup: ExtensionRollup, sampledViewers: number | null, unrecorded: boolean): string {
  const viewerText = sampledViewers != null ? `${formatCount(Math.max(0, sampledViewers))} ${t('viewers')}` : null
  if (unrecorded) return [viewerText ?? '— viewers', '— chat/min', '— emotes/min'].join(' · ')
  return [
    viewerText ?? 'Viewers not sampled',
    `${rateText(rollup.chatCount)} ${t('chat/min')}`,
    `${rateText(rollup.totalEmoteCount ?? rollup.sevenTvEmoteCount)} ${t('emotes/min')}`,
  ].join(' · ')
}

function rateText(count: number | undefined): string {
  return typeof count === 'number' && Number.isFinite(count) ? formatCount(Math.max(0, count)) : '—'
}

/** The selection card's label: a quiet grey label, as the card's own kicker (board A); the numbers under it carry the white. */
const DETAIL_STYLE = { color: theme.textMuted, fontSize: 11, fontWeight: 800 }

import { t } from '../ui/uiText.ts'
import type { CSSProperties } from 'react'
import type { SupporterPaintStyle, SupporterTenure } from '../shared/supporterPaint.ts'
import { finishVars, TENURES, tenureIndex } from '../supporter/kit.ts'
import type { LiveMetricIconKind } from '../ui/liveMetricIcons.tsx'
import { StreamPulseTitleBlock } from '../ui/StreamPulseTitleBlock.tsx'
import { SUPPORTER_FINISH_OPTIONS, type SupporterFinishId } from '../ui/supporterFinish.ts'

/** The small panel's numbers (S1, 29 Nov), word for word from the board. They are a sample, never a channel's real figures. */
export const SAMPLE_PANEL: { metrics: readonly (readonly [LiveMetricIconKind, string, string])[] } = {
  metrics: [['viewers', 'Viewers', '29.9K'], ['chat', 'Chat/min', '198'], ['emotes', 'Emotes/min', '185']],
}

/**
 * The Supporter page's one preview (Supporter board, 27 Dec): your panel's
 * title card and its three live numbers in the look being tried. It draws with
 * the panel's own title, paint and crest, so nothing unbuilt is shown.
 */
export function SupporterLookPreview({ finish, paint, tenure, shown }: {
  finish: SupporterFinishId | null
  paint: SupporterPaintStyle
  tenure: SupporterTenure
  /** Whose look it wears: a Supporter's own, the sample, or one being tried; unset while membership is unknown. */
  shown?: 'own' | 'sample' | 'trying'
}) {
  const stage = TENURES[tenureIndex(tenure)]
  const colour = SUPPORTER_FINISH_OPTIONS.find(option => option.id === finish)?.label
  const description = `Sample preview of this look: your Pulse panel title in ${colour ? colour.toLowerCase() : 'the default colour'} and the ${stage.title} badge`
  return (
    <div className="pulse-supporter-preview" data-supporter-preview={shown ?? 'pending'} style={finishVars(finish) as CSSProperties} role="img" aria-label={description}>
      <div className="pulse-supporter-sample pulse-supporter-sample-head" aria-hidden="true">
        <StreamPulseTitleBlock finish={finish} tenure={tenure} paint={paint} statusLabel="Live" statusTone="live" />
      </div>
      <dl className="pulse-supporter-sample pulse-supporter-sample-metrics" aria-hidden="true">
        {SAMPLE_PANEL.metrics.map(([kind, label, value]) => <div key={kind}><dt>{t(label)}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  )
}

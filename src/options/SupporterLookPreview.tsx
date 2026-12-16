import { t } from '../ui/uiText.ts'
import type { CSSProperties, ReactNode } from 'react'
import type { SupporterPaintStyle, SupporterTenure } from '../shared/supporterPaint.ts'
import { finishVars, TENURES, tenureIndex } from '../supporter/kit.ts'
import { LiveMetricIcon, type LiveMetricIconKind } from '../ui/liveMetricIcons.tsx'
import { StreamPulseTitleBlock } from '../ui/StreamPulseTitleBlock.tsx'
import { SUPPORTER_FINISH_OPTIONS, type SupporterFinishId } from '../ui/supporterFinish.ts'

/**
 * The small panel's numbers (S1, 29 Nov), word for word from the board, and
 * its header's time line in the panel's own shape. They are a sample, never a
 * channel's real figures, and the panel says so.
 */
export const SAMPLE_PANEL: {
  lead: string
  metrics: readonly (readonly [LiveMetricIconKind, string, string])[]
} = {
  lead: '2h 14m · started 7:00 PM',
  metrics: [['viewers', 'Viewers', '29.9K'], ['chat', 'Chat/min', '198'], ['emotes', 'Emotes/min', '185']],
}

/**
 * Your look's live preview, the small panel on the Supporter banner (A,
 * 1 Dec): your Pulse panel in the look being tried (paint and crest), with a
 * Sample chip, since the numbers are never a channel's. Since 9 Dec it is drawn
 * as the panel's own islands, the header card and then Right now (Aron: "our
 * original stuff almost looks better"), with no line of light and no rule
 * under the title. Under it, `now` says what the panel shows. Nothing
 * unbuilt is shown: the preview draws with the overlay's own paint and crest.
 */
export function SupporterLookPreview({ finish, paint, tenure, name, shown, now }: {
  finish: SupporterFinishId | null
  paint: SupporterPaintStyle
  tenure: SupporterTenure
  /** A starter's name, for the preview's description and caption; unset for a look of your own. */
  name?: string
  /** Whose look it wears: a Supporter's own, the sample, or one being tried; unset while membership is unknown. */
  shown?: 'own' | 'sample' | 'trying'
  /** What the panel shows (the wallpaper and the look), under the panel. */
  now?: ReactNode
}) {
  const stage = TENURES[tenureIndex(tenure)]
  const paintLabel = SUPPORTER_FINISH_OPTIONS.find(option => option.id === finish)?.label
  const description = `Sample preview of ${name ? `the ${name} look` : 'this look'}: your Pulse panel title in ${paintLabel ? `${paintLabel} paint` : 'the default colour'} and the ${stage.title} badge`
  return (
    <div className="pulse-supporter-preview" data-supporter-preview={shown ?? 'pending'} style={finishVars(finish) as CSSProperties}>
      <div className="pulse-supporter-sample-panel" role="img" aria-label={description}>
        <div className="pulse-supporter-sample pulse-supporter-mini-head" aria-hidden="true">
          <div className="pulse-supporter-sample-head">
            <div className="pulse-supporter-sample-copy">
              <StreamPulseTitleBlock finish={finish} tenure={tenure} paint={paint} statusLabel="Live" statusTone="live" lead={t(SAMPLE_PANEL.lead)} />
            </div>
            <span className="pulse-supporter-preview-state">{t('Sample')}</span>
          </div>
        </div>
        <div className="pulse-supporter-sample pulse-supporter-sample-now pulse-now" aria-hidden="true">
          <div className="pulse-now-h"><p className="pulse-now-l">{t('Right now')}</p></div>
          <dl className="pulse-supporter-sample-metrics pulse-metrics pulse-metrics-sidebar">
            {SAMPLE_PANEL.metrics.map(([kind, label, value]) => (
              <div key={kind} className="pulse-metric">
                <dt className="pulse-metric-label">{t(label)}</dt>
                <dd className="pulse-metric-row"><LiveMetricIcon kind={kind} /><span className="pulse-metric-value">{value}</span></dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {now ? <div className="pulse-supporter-preview-foot">{now}</div> : null}
    </div>
  )
}

import type { CSSProperties } from 'react'
import { deriveLiveStats, toLiveStatsInputFromExtension, type LiveViewerMetadata } from '@streampulse/pulse-core'
import type { PulsePayload } from '../shared/messages.ts'
import { t } from './uiText.ts'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { topViewers } from './viewerAvailability.ts'

/**
 * A stream's first minute, when no chat minute is complete: one card says what
 * is coming and when, in place of a row of empty ones. The first of its five
 * bars fills with the stream's own minute, as Top moments' do after it.
 */
export function StartingCard({ payload, liveMetadata }: { payload: PulsePayload; liveMetadata: LiveViewerMetadata | null }) {
  const { count } = topViewers(deriveLiveStats({ ...toLiveStatsInputFromExtension(payload), liveMetadata }), liveMetadata, false)
  return (
    <PulseSectionCard className="pulse-starting" title={t('The stream just started')}>
      <p>
        {count && count > 1 ? `${t('{n} people are watching.').replace('{n}', count.toLocaleString('en-US'))} ` : ''}
        {t('Chat numbers start after the first full minute, and top moments after five.')}
      </p>
      <div className="pulse-wm-ticks" style={{ '--d': `-${Math.min(60, payload.currentOffsetSeconds ?? 0)}s` } as CSSProperties} aria-hidden="true">
        <i className="c" /><i /><i /><i /><i />
      </div>
    </PulseSectionCard>
  )
}

import { t } from './uiText.ts'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { RecapSkeleton } from './RecapSkeleton.tsx'
import { formatPulseApiError } from './pulseApiErrors.ts'
import type { RecapUiState } from './recapUiState.ts'

export const RECAP_TITLE = 'Stream recap'

/**
 * The Stream recap card for every state but a recap to show: loading, an
 * error, or no recap yet (null when that card is turned off). It lives in
 * content/twitch.js, so the panel draws it while content/recap.js loads too,
 * and draws the error card when that script can't load (src/ui/lazyRecap.tsx).
 */
export function RecapStateCard({ uiState, showEmptyState = true, pollError, onRetry }: {
  uiState: Exclude<RecapUiState, 'ready' | 'partial'>
  showEmptyState?: boolean
  pollError?: string | null
  onRetry?: () => void
}) {
  if (uiState === 'empty' && !showEmptyState) return null
  return (
    <PulseSectionCard title={t(RECAP_TITLE)} titleTone="muted">
      {uiState === 'loading' ? (
        <RecapSkeleton />
      ) : uiState === 'error' ? (
        <div className="pulse-sr-stack">
          <p className="pulse-sr-state">
            {formatPulseApiError(pollError) ?? t('Stream recap is unavailable right now.')}
          </p>
          {onRetry ? (
            <button type="button" className="pulse-secondary-btn pulse-sr-retry" onClick={onRetry}>
              {t('Retry')}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="pulse-sr-empty">
          No recap yet. Track this channel to capture chat and emote analytics the next time it goes live.
        </p>
      )}
    </PulseSectionCard>
  )
}

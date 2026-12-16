import type { CSSProperties } from 'react'
import { formatMomentOffset } from '@streampulse/pulse-core'
import type { PulseLiveAccessState } from './resolvePulseLiveAccess.ts'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { theme } from './theme.ts'

export interface PulseLiveUnavailablePanelProps {
  variant: Extract<PulseLiveAccessState, 'chat_unavailable' | 'late_session'>
  login: string
  coverageStartOffsetSeconds: number
  onOpenSettings?: () => void
}

export function PulseLiveUnavailablePanel({
  variant,
  login,
  coverageStartOffsetSeconds,
  onOpenSettings,
}: PulseLiveUnavailablePanelProps) {
  const title =
    variant === 'chat_unavailable'
      ? 'Not tracked live'
      : 'Pulse Live starts from stream open'

  const body =
    variant === 'chat_unavailable'
      ? `${login} is live, but your StreamPulse stack isn’t reading this channel’s chat, so there’s no chart or moments here.`
      : `StreamPulse is tracking this stream from ${formatMomentOffset(coverageStartOffsetSeconds)}, but you opened the channel late. Full live charts are available for protected watchlist channels or when you open a stream within the first 2 minutes.`

  return (
    <PulseSectionCard title={title}>
      <p style={styles.text}>{body}</p>
      {onOpenSettings ? (
        <div style={styles.actions}>
          <button type="button" style={styles.secondaryButton} onClick={onOpenSettings}>
            {variant === 'late_session' ? 'Protect for future streams' : 'Extension settings'}
          </button>
        </div>
      ) : null}
    </PulseSectionCard>
  )
}

const styles: Record<string, CSSProperties> = {
  text: { color: theme.textSecondary, fontSize: 12, fontWeight: 600, lineHeight: 1.5, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  secondaryButton: {
    background: theme.panel,
    border: `1px solid ${theme.border}`,
    borderRadius: theme.radiusButton,
    color: theme.textPrimary,
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 700,
    padding: '8px 12px',
  },
}

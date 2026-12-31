import { t } from './uiText.ts'
import type { CSSProperties } from 'react'
import type { SupporterPaintStyle, SupporterTenure } from '../shared/supporterPaint.ts'
import type { SupporterFinishId } from './supporterFinish.ts'
import { ink, theme } from './theme.ts'

/**
 * The header's identity: the Chorus logo (a Supporter's crest), title, status pill, lead line.
 *
 * Shared with the Supporter finish preview in settings. A previous preview
 * re-implemented this markup and drifted — wrong width, no status pill — so it
 * showed something the extension never renders. Rendering the same component in
 * both places is what keeps the preview honest.
 */
export type StreamPulseStatusTone = 'live' | 'idle' | 'local' | 'replay'

/** Unframed header; personal recognition is the crest and paint on the title itself. */
export const streamPulseHeaderChrome: CSSProperties = {
  alignItems: 'flex-start',
  boxSizing: 'border-box',
  display: 'flex',
  flexShrink: 0,
  flexWrap: 'wrap',
  gap: 12,
  justifyContent: 'space-between',
  marginBottom: 12,
  padding: '12px 14px',
  width: '100%',
}

export const streamPulseHeaderChromeSidebar: CSSProperties = {
  alignItems: 'stretch',
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  flexShrink: 0,
  gap: 10,
  marginBottom: 10,
  padding: '10px 12px',
  width: '100%',
}

export function StreamPulseTitleBlock({
  title = 'StreamPulse',
  finish = null,
  tenure,
  early = false,
  paint,
  news,
  statusLabel,
  statusTone = 'idle',
  lead,
  channel,
  hubHref,
}: {
  title?: string
  finish?: SupporterFinishId | null
  /** The crest earned from the server's support count, under any paint (Default too). Drawn by the stylesheet. */
  tenure?: SupporterTenure
  /** Early access lends the paint, never the crest: that stays a membership's. */
  early?: boolean
  /** How the paint moves; the finish is its colour. */
  paint?: SupporterPaintStyle
  /** The New button: at the right of the line under the title, which wraps beside it; beside the status without one. */
  news?: React.ReactNode
  statusLabel: string
  statusTone?: StreamPulseStatusTone
  /** The line under the title, only on a replay: its date, length and category. */
  lead?: string
  /** The channel the panel is open on (D1): its name opens that channel's page on streampulse.stream, then the lead. */
  channel?: { name: string; href: string }
  /** The logo and the title open the Hub, in the panel. */
  hubHref?: string
}) {
  const brand = (
    <>
      {/* Chorus by default. Keep the earned crest for Supporters. Drawn by the stylesheet. */}
      {tenure || (finish && !early) ? <i className="pulse-mark pulse-crest" data-tenure={tenure ?? 'new'} aria-hidden="true" style={styles.mark} /> : <i className="pulse-mark" aria-hidden="true" style={styles.mark} />}
      {finish
        ? <h2 className="pulse-paint" data-finish={finish} data-wave={paint?.wave} data-sheen={paint?.sheen} data-text={title} style={styles.paintedTitle}>{title}</h2>
        : <h2 style={styles.plainTitle}>{title}</h2>}
    </>
  )
  return (
    <>
      <div style={styles.titleRow}>
        {hubHref ? (
          <a className="pulse-brand-link" data-pulse-hub-cta="true" href={hubHref} target="_blank" rel="noopener noreferrer" title={t('Open the Hub')}>
            {brand}
            <span className="pulse-sr-only">{t('Open the Hub')}</span>
            <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M4 2h6v6M10 2 3 9" /></svg>
          </a>
        ) : brand}
        <span style={styles[`${statusTone}Pill`]} aria-label={t(statusLabel)}>{t(statusLabel)}</span>
        {channel || lead ? null : news}
      </div>
      {channel || lead ? (
        <p style={styles.lead}>
          {news}
          {channel ? <a className="pulse-channel-link" href={channel.href} target="_blank" rel="noopener noreferrer">{channel.name}</a> : null}
          {channel && lead ? ' · ' : null}
          {lead}
        </p>
      ) : null}
    </>
  )
}

/** A status change (Replay to Live, Stream changed) eases its colours over 160 ms; the pill's width snaps. */
const PILL_EASE = 'var(--pulse-ease-out, cubic-bezier(.2,0,0,1))'

const pillBase: CSSProperties = {
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 600,
  padding: '1px 8px',
  transition: `background-color 160ms ${PILL_EASE}, border-color 160ms ${PILL_EASE}, color 160ms ${PILL_EASE}`,
}

const styles: Record<string, CSSProperties> = {
  // The mark hangs in the row's left gutter, so a pill that wraps on a narrow panel lines up under the title and the lead.
  titleRow: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 6, paddingLeft: 24, position: 'relative' },
  // Centred on the title's first line: (17 px × 1.25 − 18 px) / 2.
  mark: { left: 0, position: 'absolute', top: 1.625 },
  plainTitle: { color: ink('#fafafa'), fontSize: 17, fontWeight: 700, letterSpacing: 0, lineHeight: 1.25, margin: 0, overflowWrap: 'anywhere', minWidth: 0 },
  paintedTitle: { fontSize: 17, fontWeight: 700, letterSpacing: 0, lineHeight: 1.25, margin: 0, overflowWrap: 'anywhere', minWidth: 0 },
  // Under the title, past the logo and the row's gap.
  lead: { color: theme.textSecondary, fontSize: 12, fontWeight: 500, fontVariantNumeric: 'tabular-nums', lineHeight: 1.4, margin: '3px 0 0', paddingLeft: 24 },
  livePill: {
    ...pillBase,
    background: 'rgba(34, 197, 94, 0.2)',
    border: '1px solid transparent',
    color: ink('rgba(187, 247, 208, 0.95)'),
  },
  /** Offline, Not charted, Unavailable, Stream changed: as quiet as a replay. */
  idlePill: {
    ...pillBase,
    background: 'rgba(128, 128, 134, 0.2)',
    border: '1px solid transparent',
    color: theme.textSecondary,
  },
  /** A quiet grey: a replay is the calm state, so only Live and Local carry colour. */
  replayPill: {
    ...pillBase,
    background: 'rgba(128, 128, 134, 0.2)',
    border: '1px solid transparent',
    color: theme.textSecondary,
  },
  localPill: {
    ...pillBase,
    background: 'rgba(245, 158, 11, 0.14)',
    border: '1px solid transparent',
    color: ink('rgba(253, 230, 138, 0.95)'),
  },
}

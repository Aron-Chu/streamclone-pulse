/** The mini dock's logo square, play and × icons, shared with the While you were away card (content/away-card.js). */

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={compact ? 'pulse-mini-brand-mark pulse-mini-brand-mark-compact' : 'pulse-mini-brand-mark'}>
      <span className={compact ? 'pulse-mini-brand-dot pulse-mini-brand-dot-compact' : 'pulse-mini-brand-dot'} />
    </span>
  )
}

export function PlayIcon() {
  return (
    <svg width="9" height="10" viewBox="0 0 9 10" fill="none" aria-hidden>
      <path d="M1.5 1.6v6.8a.6.6 0 0 0 .9.5l5.5-3.4a.6.6 0 0 0 0-1L2.4 1.1a.6.6 0 0 0-.9.5Z" fill="currentColor" />
    </svg>
  )
}

export function HideIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path d="M3 3l8 8M11 3 3 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

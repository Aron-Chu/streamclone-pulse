/** The Supporter crest: one shape in the accent, the same at every tenure. Original line art. */
export function CrestIcon({ size = 14, className = 'pulse-supporter-card-crest' }: { size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 18 18" width={size} height={size} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 1.8l6 2.4v4.6c0 3.6-2.6 6.2-6 7.4-3.4-1.2-6-3.8-6-7.4V4.2z" strokeWidth="1.4" />
      <path d="M6 7.5l3 2 3-2M6 10.5l3 2 3-2" fill="none" strokeWidth="1.4" />
    </svg>
  )
}

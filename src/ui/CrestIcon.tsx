import { CHORUS_CENTER, CHORUS_SIDES } from '../shared/brandPeak.ts'

/** Chorus on Supporter entry points. Earned tenure badges have their own artwork. */
export function CrestIcon({ size = 14, className = 'pulse-supporter-card-crest' }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ stroke: 'none' }}>
      <rect width="64" height="64" rx="14" fill="#050608" />
      <path fill="#2dd4bf" d={CHORUS_SIDES} />
      <path fill="#d0ff54" d={CHORUS_CENTER} />
    </svg>
  )
}

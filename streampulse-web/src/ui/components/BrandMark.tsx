import type { CSSProperties } from 'react'

/**
 * The StreamPulse mark, Chorus: three bars on a near-black tile, a lime centre
 * bar between two teal ones. It replaced the Peak line in December 2026; the
 * geometry is the extension's Chorus icon. Keep public/favicon.svg and
 * scripts/og/og-default.html in step (tests/branding.test.tsx checks both).
 */
export const CHORUS_SIDES = 'M6 29l14-6v19h-7l-7 8zM44 22l14-6v23h-7l-7 8z'
export const CHORUS_CENTER = 'M25 13l14-6v40h-7l-7 9z'

export interface BrandMarkProps {
  className?: string
  /** Pixel size (width & height). Default 28. */
  size?: number
  style?: CSSProperties
  title?: string
}

export function BrandMark({ className, size = 28, style, title }: BrandMarkProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      aria-label={title}
      data-brand-mark="chorus"
      style={{ display: 'block', flexShrink: 0, ...style }}
    >
      <rect width="64" height="64" rx="14" fill="#050608" />
      <path d={CHORUS_SIDES} fill="#2dd4bf" />
      <path d={CHORUS_CENTER} fill="#d0ff54" />
    </svg>
  )
}

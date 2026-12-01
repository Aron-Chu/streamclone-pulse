import type { CSSProperties, ReactNode } from 'react'

/**
 * A row of pressed-or-not buttons with a thumb that glides to the pressed one (the archive's
 * months and Biggest/Newest, and the Day river's order). Styled by moments-archive.css (.maa-seg).
 * An index under 0 hides the thumb.
 */
export function Segmented({ label, index, count, children }: { label: string; index: number; count: number; children: ReactNode }) {
  return <div className="maa-seg" role="group" aria-label={label} style={{ '--maa-i': Math.max(0, index), '--maa-n': count } as CSSProperties} data-none={index < 0 ? '' : undefined}>
    <span className="maa-seg-thumb" aria-hidden="true" />
    {children}
  </div>
}

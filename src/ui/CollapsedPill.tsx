import { NewCount, newMomentsLabel } from './newCount.tsx'

export interface CollapsedPillProps {
  tracking: boolean
  sidebarFill?: boolean
  onOpen: () => void
  /** Moments new since Pulse was last open; none shown when absent or 0. */
  newCount?: number | null
}

/** Tucked pill shown when Pulse is hidden — tap to reopen (Figma state-collapsed). Drawn by the stylesheet. */
export function CollapsedPill({ tracking, sidebarFill = false, onOpen, newCount }: CollapsedPillProps) {
  const name = `Open Pulse panel${newMomentsLabel(newCount)}`
  return (
    <div className="pulse-pill-wrap" data-fill={sidebarFill || undefined}>
      <button
        type="button"
        className="pulse-collapsed-pill"
        onClick={onOpen}
        title={name}
        aria-label={name}
      >
        <b className="pulse-mark" aria-hidden />
        <strong>Pulse<NewCount count={newCount} /></strong>
        <i data-live={tracking || undefined} aria-hidden />
      </button>
    </div>
  )
}

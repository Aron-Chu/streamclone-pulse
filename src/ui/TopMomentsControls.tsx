import { MOMENT_SORT_OPTIONS, type MomentSortMode } from './mostReacted.ts'
import { MyMomentsLink } from './momentBookmarks.tsx'
import { PulseThemedSelect } from './PulseThemedSelect.tsx'

export interface TopMomentsControlsProps {
  sortMode: MomentSortMode
  onSortChange: (mode: MomentSortMode) => void
  /** Sort shows once there are moments to sort. */
  showSort: boolean
  sortDisabled?: boolean
  showMyMoments?: boolean
}

/**
 * Sort and My Moments on the Top moments title line, for Live and Replay alike,
 * so the heading stays one line.
 */
export function TopMomentsControls({ sortMode, onSortChange, showSort, sortDisabled = false, showMyMoments = true }: TopMomentsControlsProps) {
  return (
    <span className="pulse-tm-controls">
      {showSort ? (
        <PulseThemedSelect
          value={sortMode}
          options={MOMENT_SORT_OPTIONS}
          ariaLabel="Sort top moments"
          disabled={sortDisabled}
          onChange={onSortChange}
        />
      ) : null}
      {showMyMoments ? <MyMomentsLink /> : null}
    </span>
  )
}

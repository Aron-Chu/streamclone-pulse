/** ', 2 new moments' for a control's name; empty with nothing new. */
export function newMomentsLabel(count?: number | null): string {
  return count ? `, ${count} new moment${count === 1 ? '' : 's'}` : ''
}

/** The small "2 new" beside the dock's title and the pill's name. Keyed by the count, so each new count fades in once. */
export function NewCount({ count }: { count?: number | null }) {
  return count ? <span key={count} className="pulse-new-count">{count} new</span> : null
}

/**
 * Icons for the community links (settings page only).
 *
 * Page surfaces only: nothing in the Twitch content script imports this file.
 * The Discord mark's path lives in discordMark.tsx; only the panel's bottom bar
 * draws it, as a mask in theme.ts (D1: Discord sits on the panel bar and in All settings' rail).
 */

/** A speech bubble with two lines: private feedback to the team. */
export function FeedbackIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
      <path d="M8.5 11h7M8.5 14.5h4" />
    </svg>
  )
}

/** The north-east arrow every new-tab link carries. */
export function NewTabArrow() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  )
}

/**
 * Build-time switch for the Emotes page at /analytics/emotes
 * (VITE_PUBLIC_EMOTES_PAGE). Off unless the build sets it to `on` (or `1`).
 * Off, the address is the old alias that opens the Hub, the header has no
 * Emotes link and the build writes no page for it. On, the page reads the
 * Hub's own public routes; it needs nothing new from the backend.
 *
 * A production build reads the flag inline in src/routes/index.tsx, where the
 * page's code folds away; this is the read for the header, tests and dev.
 */
export function emotesPageEnabled(): boolean {
  const value = import.meta.env.VITE_PUBLIC_EMOTES_PAGE
  return value === 'on' || value === '1'
}

/** The Emotes page's address. */
export const EMOTES_PATH = '/analytics/emotes'

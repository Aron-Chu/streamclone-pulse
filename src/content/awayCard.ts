import { AwayCard } from '../ui/AwayCard.tsx'

/**
 * Entry of `content/away-card.js`: the Chat tab's While you were away card.
 * The worker injects it into a Twitch tab (src/background/injectChunk.ts) the
 * first time the card shows, so it never counts against the content script's
 * size budget. It registers the view in the extension's isolated world and
 * draws nothing by itself; the overlay renders it in its own React tree
 * (src/shared/awayCardContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseAwayCard !== 'function') globalThis.__pulseAwayCard = AwayCard

import { Away, Chant, Next, Vote } from '../ui/topSlot/TopMore.tsx'

/**
 * Entry of `content/top-more.js`: what shows for a while on the top (While you
 * were away, Chat's chanting, Chat's voting, Next moment in replay). The worker injects it into a Twitch tab
 * (src/background/injectChunk.ts) the first time one of them shows, so it
 * counts against neither the content script nor top-slot.js. It registers the
 * views in the extension's isolated world and draws nothing by itself; the top
 * renders them in its own React tree (src/shared/topMoreContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseTopMore?.Next !== 'function') globalThis.__pulseTopMore = { Chant, Vote, Away, Next }

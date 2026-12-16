import { Islands } from '../ui/islands/Islands.tsx'

/**
 * Entry of `content/islands.js`: the Add sheet's extras (Versus usual, Chat
 * range, Will it last?, Rising emotes, Stream calendar). The worker injects it
 * into a Twitch tab (src/background/injectChunk.ts) the first time one of them
 * is on the panel, so it never counts against the content script's size
 * budget. It registers the view in the extension's isolated world and draws
 * nothing by itself; the overlay renders it in its own React tree
 * (src/shared/islandsContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseIslands !== 'function') globalThis.__pulseIslands = Islands

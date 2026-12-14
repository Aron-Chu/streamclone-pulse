import { Streamers } from '../ui/topSlot/Streamers.tsx'

/**
 * Entry of `content/streamers.js`: Across Twitch (Following, This game and
 * Busiest), a widget for the top of the live panel. The worker injects it into a Twitch tab
 * (src/background/injectChunk.ts) the first time the widget is on top, so it
 * counts against neither the content script nor top-slot.js. It registers the
 * view in the extension's isolated world and draws nothing by itself; the top
 * renders it in its own React tree (src/shared/streamersContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseStreamers !== 'function') globalThis.__pulseStreamers = Streamers

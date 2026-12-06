import { TopSlot } from '../ui/topSlot/TopSlot.tsx'

/**
 * Entry of `content/top-slot.js`: the top of the live panel (the emote tube and
 * the widgets that can take its place). The worker injects it into a Twitch
 * tab (src/background/injectChunk.ts) when the panel first shows its top, so it
 * never counts against the content script's size budget. It registers the view
 * in the extension's isolated world and draws nothing by itself; the overlay
 * renders it in its own React tree (src/shared/topSlotContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseTopSlot !== 'function') globalThis.__pulseTopSlot = TopSlot

import { MyMomentsPanel } from '../ui/MyMomentsPanel.tsx'

/**
 * Entry of `content/my-moments.js`: My Moments inside the panel, this channel's
 * saves. The worker injects it into a Twitch tab (src/background/injectChunk.ts)
 * the first time the bar's bookmark is hovered, focused or pressed, so it never
 * counts against the content script's size budget. It registers the view in the
 * extension's isolated world and draws nothing by itself; the overlay renders it
 * in its own React tree (src/shared/myMomentsContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseMyMoments !== 'function') globalThis.__pulseMyMoments = MyMomentsPanel

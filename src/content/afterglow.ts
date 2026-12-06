import { createAfterglow } from '../supporter/afterglow.ts'

/**
 * Entry of `content/afterglow.js` (src/shared/afterglowContract.ts). The
 * worker injects it into a Twitch tab the first time a header shows
 * Afterglow; it registers the renderer and draws nothing by itself.
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseAfterglow !== 'function') globalThis.__pulseAfterglow = createAfterglow

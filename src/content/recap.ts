import { PastVodsSection } from '../ui/PastVodsSection.tsx'
import '../shared/recapBestContract.ts'
import { StreamRecapSection } from '../ui/StreamRecapSection.tsx'

/**
 * Entry of `content/recap.js`: the panel's Stream recap and Past streams. The
 * worker injects it into a Twitch tab (src/background/injectChunk.ts) when the
 * panel first shows either, so they never count against the content script's
 * size budget. It registers the views in the extension's isolated world and
 * draws nothing by itself; the overlay renders them in its own React tree
 * (src/shared/recapContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseRecap?.StreamRecapSection !== 'function') globalThis.__pulseRecap = { StreamRecapSection, PastVodsSection }

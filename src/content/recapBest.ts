import { RecapCover } from '../ui/recapBest/RecapCover.tsx'
import { RecapStory } from '../ui/recapBest/RecapStory.tsx'

/**
 * Entry of `content/recap-best.js`. Registers the recap's best-five list and
 * its story; it draws nothing by itself
 * (src/shared/recapBestContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseRecapBest?.RecapCover !== 'function') globalThis.__pulseRecapBest = { RecapCover, RecapStory }

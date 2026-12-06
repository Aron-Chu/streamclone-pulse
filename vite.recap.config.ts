import { defineConfig } from 'vite'
import { RECAP_SHARED_MODULES, RECAP_SHARED_PACKAGES } from './src/shared/recapContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/recap.js: the panel's Stream recap and Past streams, built on their
 * own so they never count against the Twitch content script's size budget.
 * The worker injects it into a Twitch tab with chrome.scripting when the panel
 * first shows either (src/background/injectChunk.ts). Like the Settings window
 * it renders in the overlay's React tree, so it takes React and the modules
 * that render or hold state from the content script (src/shared/recapContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/recap.ts',
  fileName: 'content/recap.js',
  name: 'StreamPulseRecap',
  contract: {
    host: '__pulseRecapHost',
    packages: RECAP_SHARED_PACKAGES,
    modules: RECAP_SHARED_MODULES,
  },
}))

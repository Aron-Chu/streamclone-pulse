import { defineConfig } from 'vite'
import { STREAMERS_SHARED_MODULES, STREAMERS_SHARED_PACKAGES } from './src/shared/streamersContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/streamers.js: Your streamers, a widget for the top of the live panel
 * (its face and the card it opens), built on its own so it counts against
 * neither the Twitch content script nor top-slot.js. The worker injects it into
 * a Twitch tab with chrome.scripting the first time the widget is on top
 * (src/background/injectChunk.ts). It renders in the top's React tree, so it
 * takes React and the bridge from the top slot's host object
 * (src/shared/streamersContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/streamers.ts',
  fileName: 'content/streamers.js',
  name: 'StreamPulseStreamers',
  contract: {
    host: '__pulseTopSlotHost',
    packages: STREAMERS_SHARED_PACKAGES,
    modules: STREAMERS_SHARED_MODULES,
  },
}))

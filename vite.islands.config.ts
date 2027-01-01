import { defineConfig } from 'vite'
import { ISLANDS_SHARED_MODULES, ISLANDS_SHARED_PACKAGES } from './src/shared/islandsContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/islands.js: Following above the chart, and the Add sheet's extras (★I2-I6: Versus usual, Chat
 * range, Will it last?, Rising emotes, Stream calendar), built on their own so
 * they never count against the Twitch content script's size budget. The worker
 * injects it into a Twitch tab with chrome.scripting the first time one of
 * them is on the panel (src/background/injectChunk.ts). It renders in the
 * overlay's React tree, so it takes React, the bridge, the section card and
 * the emote image from the content script (src/shared/islandsContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/islands.ts',
  fileName: 'content/islands.js',
  name: 'StreamPulseIslands',
  contract: {
    host: '__pulseIslandsHost',
    packages: ISLANDS_SHARED_PACKAGES,
    modules: ISLANDS_SHARED_MODULES,
  },
}))

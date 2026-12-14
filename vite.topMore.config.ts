import { defineConfig } from 'vite'
import { TOP_MORE_SHARED_MODULES, TOP_MORE_SHARED_PACKAGES } from './src/shared/topMoreContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/top-more.js: the top's smaller widgets from the widget-ideas board
 * (Also in this game, Chant now, While you were away, Next moment in replay),
 * built on their own so they count against neither the Twitch content script
 * nor top-slot.js. The worker injects it into a Twitch tab with
 * chrome.scripting the first time one of them shows
 * (src/background/injectChunk.ts). It renders in the top's React tree, so it
 * takes React, the bridge, chat's seconds and the player lookup from the top
 * slot's host object (src/shared/topMoreContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/topMore.ts',
  fileName: 'content/top-more.js',
  name: 'StreamPulseTopMore',
  contract: {
    host: '__pulseTopSlotHost',
    packages: TOP_MORE_SHARED_PACKAGES,
    modules: TOP_MORE_SHARED_MODULES,
  },
}))

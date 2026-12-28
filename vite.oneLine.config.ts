import { defineConfig } from 'vite'
import { ONE_LINE_SHARED_MODULES, ONE_LINE_SHARED_PACKAGES } from './src/shared/oneLineContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/one-line.js: the panel's single graph (one number, one line, three
 * tabs), built on its own so it never counts against the Twitch content
 * script's size budget. The worker injects it into a Twitch tab with
 * chrome.scripting the first time the chart is set to one line
 * (src/background/injectChunk.ts). It renders in the overlay's React tree, so
 * it takes React, the emote picture and the palettes from the content script
 * (src/shared/oneLineContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/oneLine.ts',
  fileName: 'content/one-line.js',
  name: 'StreamPulseOneLine',
  contract: {
    host: '__pulseOneLineHost',
    packages: ONE_LINE_SHARED_PACKAGES,
    modules: ONE_LINE_SHARED_MODULES,
  },
}))

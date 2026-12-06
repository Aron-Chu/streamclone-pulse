import { defineConfig } from 'vite'
import { MY_MOMENTS_SHARED_MODULES, MY_MOMENTS_SHARED_PACKAGES } from './src/shared/myMomentsContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/my-moments.js: My Moments inside the panel (this channel's saves),
 * built on its own so it never counts against the Twitch content script's size
 * budget. The worker injects it into a Twitch tab with chrome.scripting the
 * first time the bar's bookmark is used (src/background/injectChunk.ts). It
 * renders in the overlay's React tree, so it takes React and the bridge from
 * the content script (src/shared/myMomentsContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/myMoments.ts',
  fileName: 'content/my-moments.js',
  name: 'StreamPulseMyMoments',
  contract: {
    host: '__pulseMyMomentsHost',
    packages: MY_MOMENTS_SHARED_PACKAGES,
    modules: MY_MOMENTS_SHARED_MODULES,
  },
}))

import { defineConfig } from 'vite'
import { RECAP_SHARED_MODULES, RECAP_SHARED_PACKAGES } from './src/shared/recapContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/recap-best.js: the recap's cover, "Watch the best 5", its "you and
 * this stream" card and its story. The worker injects it with content/recap.js
 * (src/background/injectChunk.ts); it is its own file so each keeps its own
 * size budget. It takes React and the shared modules from the same host.
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/recapBest.ts',
  fileName: 'content/recap-best.js',
  name: 'StreamPulseRecapBest',
  contract: {
    host: '__pulseRecapHost',
    packages: RECAP_SHARED_PACKAGES,
    modules: RECAP_SHARED_MODULES,
  },
}))

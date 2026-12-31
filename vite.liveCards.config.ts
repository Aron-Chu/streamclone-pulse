import { defineConfig } from 'vite'
import { LIVE_CARDS_SHARED_MODULES, LIVE_CARDS_SHARED_PACKAGES } from './src/shared/liveCardsContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/live-cards.js: Catch up, the card that reacts to a spike, and the
 * Mini dock (src/shared/liveCardsContract.ts), built on its own so they never
 * count against the Twitch content script's size budget.
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/liveCards.ts',
  fileName: 'content/live-cards.js',
  name: 'StreamPulseLiveCards',
  contract: {
    host: '__pulseLiveCardsHost',
    packages: LIVE_CARDS_SHARED_PACKAGES,
    modules: LIVE_CARDS_SHARED_MODULES,
  },
}))

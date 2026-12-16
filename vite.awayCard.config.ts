import { defineConfig } from 'vite'
import { AWAY_CARD_SHARED_MODULES, AWAY_CARD_SHARED_PACKAGES } from './src/shared/awayCardContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/away-card.js: the Chat tab's While you were away card (away card
 * board ★E1 + ★R1, 11 Dec), built on its own so it never counts against the
 * Twitch content script's size budget. The worker injects it into a Twitch tab
 * with chrome.scripting the first time the card shows
 * (src/background/injectChunk.ts). It renders in the overlay's React tree, so
 * it takes React and the emote picture from the content script
 * (src/shared/awayCardContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/awayCard.ts',
  fileName: 'content/away-card.js',
  name: 'StreamPulseAwayCard',
  contract: {
    host: '__pulseAwayCardHost',
    packages: AWAY_CARD_SHARED_PACKAGES,
    modules: AWAY_CARD_SHARED_MODULES,
  },
}))

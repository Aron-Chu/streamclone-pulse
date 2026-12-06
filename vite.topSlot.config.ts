import { defineConfig } from 'vite'
import { TOP_SLOT_SHARED_MODULES, TOP_SLOT_SHARED_PACKAGES } from './src/shared/topSlotContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/top-slot.js: the top of the live panel (the emote tube and the
 * widgets a viewer can pick in its place), built on its own so it never counts
 * against the Twitch content script's size budget. The worker injects it into a
 * Twitch tab with chrome.scripting when the panel first shows its top
 * (src/background/injectChunk.ts). It renders in the overlay's React tree, so
 * it takes React and the chat reader from the content script
 * (src/shared/topSlotContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/topSlot.ts',
  fileName: 'content/top-slot.js',
  name: 'StreamPulseTopSlot',
  contract: {
    host: '__pulseTopSlotHost',
    packages: TOP_SLOT_SHARED_PACKAGES,
    modules: TOP_SLOT_SHARED_MODULES,
  },
}))

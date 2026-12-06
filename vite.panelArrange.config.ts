import { defineConfig } from 'vite'
import { PANEL_ARRANGE_SHARED_MODULES, PANEL_ARRANGE_SHARED_PACKAGES } from './src/shared/panelArrangeContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/panel-arrange.js: the live panel's edit mode (hold to move: drag,
 * Move up / Move down, remove and Undo, the Add sheet), built on its own so it
 * never counts against the Twitch content script's size budget. The worker
 * injects it into a Twitch tab with chrome.scripting on the first hold or
 * Arrange press (src/background/injectChunk.ts). It renders in the
 * overlay's React tree, so it takes React from the content script
 * (src/shared/panelArrangeContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/panelArrange.ts',
  fileName: 'content/panel-arrange.js',
  name: 'StreamPulsePanelArrange',
  contract: {
    host: '__pulseArrangeHost',
    packages: PANEL_ARRANGE_SHARED_PACKAGES,
    modules: PANEL_ARRANGE_SHARED_MODULES,
  },
}))

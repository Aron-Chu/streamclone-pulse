import { defineConfig } from 'vite'
import { CHAT_PAGE_SHARED_MODULES, CHAT_PAGE_SHARED_PACKAGES } from './src/shared/chatPageContract.ts'
import { hostedChunkConfig } from './vite.shared.ts'

/**
 * content/chat-page.js: Settings > Chat (the sample chat and every colour,
 * motion and frame), built on its own so it never counts against the Settings
 * window or the Twitch content script. The worker injects it into a Twitch tab
 * with chrome.scripting when the window opens (src/background/injectChunk.ts).
 * It renders in the window's React tree, so it takes React and the display
 * language from the window (src/shared/chatPageContract.ts).
 */
export default defineConfig(hostedChunkConfig({
  entry: 'src/content/chatPage.ts',
  fileName: 'content/chat-page.js',
  name: 'StreamPulseChatPage',
  contract: {
    host: '__pulseChatPageHost',
    packages: CHAT_PAGE_SHARED_PACKAGES,
    modules: CHAT_PAGE_SHARED_MODULES,
  },
}))

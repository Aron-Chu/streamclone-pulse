import '../shared/chatPageContract.ts'
import { ChatPage } from '../ui/ChatPage.tsx'

/**
 * Entry of `content/chat-page.js`: Settings > Chat. The worker injects it into
 * a Twitch tab (src/background/injectChunk.ts) when the Settings window opens,
 * so the effects' styles never count against the window's or the content
 * script's size budget. It registers the page in the extension's isolated
 * world and draws nothing by itself (src/shared/chatPageContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseChatPage !== 'function') globalThis.__pulseChatPage = ChatPage

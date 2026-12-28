/**
 * Contract between `content/settings-window.js` and `content/chat-page.js`,
 * the lazily injected script that carries Settings > Chat (Aron's pick,
 * 26 Dec): every chat colour, motion and frame, drawn with its real effect.
 * The effects' own styles are most of its size, so they wait until Settings
 * opens and never count against the window or the content script.
 *
 * It renders in the window's React tree, so it takes React and the display
 * language from the window, which has them from the content script
 * (src/ui/ChatPageSlot.tsx).
 */

import type { ChatPageView } from '../ui/ChatPage.tsx'

/** Packages the script takes whole from the host: package → host key. */
export const CHAT_PAGE_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export → its host key. */
export const CHAT_PAGE_SHARED_MODULES = {
  'src/ui/uiText.ts': { t: 't' },
} as const

export interface ChatPageHost {
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  t: typeof import('../ui/uiText.ts').t
}

declare global {
  /** Set by content/settings-window.js before it asks for the script; read once when the script runs. */
  var __pulseChatPageHost: ChatPageHost | undefined
  /** Registered by content/chat-page.js in the extension's isolated world. */
  var __pulseChatPage: ChatPageView | undefined
}

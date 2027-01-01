import * as react from 'react'
import { useEffect, useState } from 'react'
import * as jsx from 'react/jsx-runtime'
import '../shared/chatPageContract.ts'
import type { ChatPageView } from './ChatPage.tsx'
import { hostedChunkLoader } from './hostedChunk.ts'
import { t } from './uiText.ts'

/** content/chat-page.js, asked for when the Settings window opens. */
export const loadChatPage = hostedChunkLoader(
  'CHAT_PAGE_SCRIPT',
  () => globalThis.__pulseChatPage,
  () => { globalThis.__pulseChatPageHost ??= { react, jsx, t } },
)

/** Settings > Chat once its script is in; null before that, and when it can't load, so the section's own row still works. */
export function useChatPage(ask: boolean): ChatPageView | null {
  const [View, setView] = useState<ChatPageView | null>(() => globalThis.__pulseChatPage ?? null)
  useEffect(() => { if (ask) void loadChatPage().then(view => { if (view) setView(() => view) }) }, [ask])
  return View
}

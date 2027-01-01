import { CHAT_EFFECTS_KEY, getChatEffectsEnabled } from '../shared/chatEffects.ts'
import { reconcileChatBadgeScript, type ChatScriptSpec } from './chatBadgeScript.ts'

/** Built by vite.chatFrames.config.ts and vite.chatEffects.config.ts, in the order they run; never part of content/twitch.js. */
export const CHAT_EFFECTS_SCRIPT: ChatScriptSpec = { id: 'pulse-chat-effects', files: ['content/chat-frames.js', 'content/chat-effects.js'] }

let reconciling: Promise<void> | null = null
let reconcileAgain = false

/**
 * Register chat effects for Twitch pages while the viewer's setting is on
 * (the default), and unregister them when it is off. A tab that already has
 * them turns them off itself from the same setting. A change that arrives
 * while one pass runs gets a fresh pass afterwards, so the last setting wins.
 */
export function reconcileChatEffects(): Promise<void> {
  if (reconciling) {
    reconcileAgain = true
    return reconciling
  }
  reconciling = (async () => {
    do {
      reconcileAgain = false
      try {
        const want = await getChatEffectsEnabled()
        if (typeof chrome.scripting?.registerContentScripts === 'function') await reconcileChatBadgeScript(chrome.scripting, chrome.tabs, want, CHAT_EFFECTS_SCRIPT)
      } catch { /* the next change reconciles again */ }
    } while (reconcileAgain)
  })().finally(() => { reconciling = null })
  return reconciling
}

/** Listener; called once from the service worker. Startup and install reconcile too. */
export function installChatEffects(): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && CHAT_EFFECTS_KEY in changes) void reconcileChatEffects()
  })
}

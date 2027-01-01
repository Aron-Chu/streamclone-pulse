import '../shared/chatFramesContract.ts'
import { CHAT_EFFECTS_KEY, chatEffectsMode, type ChatEffectsMode } from '../shared/chatEffects.ts'
import { PANEL_MOTION_KEY } from '../shared/panelMotion.ts'
import { CHAT_EFFECTS_STYLE_ID, ChatEffectsDecorator } from './chatEffectsDom.ts'
import { ChatEffectsPicker } from './chatEffectsPicker.ts'
import { ChatEffectsPreview } from './chatEffectsPreview.ts'

/**
 * content/chat-effects.js: chat effects (`gold:wave: hi`), built on its own by
 * vite.chatEffects.config.ts so it never counts against content/twitch.js's
 * size budget. The worker registers it for Twitch pages while the viewer's
 * "Chat effects" setting is on (src/background/chatEffectsRuntime.ts),
 * right after content/chat-frames.js, which leaves it the rest of its stylesheet.
 *
 * It only reads Twitch's chat DOM on this computer and adds its own nodes: no
 * messages to the worker, no Twitch GQL, cookies or storage, and nothing is
 * ever sent anywhere. That includes the chat box: while you type a message
 * with an effect word, it reads the box to show a preview above it, and it
 * never stops a key or keeps what you typed. It writes to the box only when
 * you pick an effect from its FX button (the words go at the start); nothing
 * is sent until you press Enter.
 */

/** A decorator left behind by a reloaded extension notices within this and removes itself. */
const ALIVE_CHECK_MS = 5_000

interface ChatEffectsInstance {
  alive(): boolean
  refresh(): void
  teardown(): void
}

declare global {
  // eslint-disable-next-line no-var
  var __pulseChatEffects: ChatEffectsInstance | undefined
}

function runtimeAlive(): boolean {
  try { return Boolean(chrome.runtime?.id) } catch { return false }
}

function start(): ChatEffectsInstance {
  // Checked by type: a page element with this id can show through window's named access.
  const extras = globalThis.__pulseChatFrames
  const decorator = new ChatEffectsDecorator(document, typeof extras === 'string' ? extras : '')
  const preview = new ChatEffectsPreview(document)
  const picker = new ChatEffectsPicker(document, preview)
  // An orphaned decorator from before an extension reload may still be on the
  // page; once it has removed itself (and everything it added), look again.
  const orphan = document.getElementById(CHAT_EFFECTS_STYLE_ID) !== null
  let dead = false
  let revision = 0

  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  let current: ChatEffectsMode = 'off'
  // Settings > Panel > Motion covers chat too: Still stops everything.
  let still = false
  const refreshMotion = () => apply(current)
  const apply = (mode: ChatEffectsMode) => {
    if (dead) return
    current = mode
    if (mode === 'off') {
      decorator.stop()
      picker.stop()
      preview.stop()
    } else {
      const animate = mode === 'all' && !still && !motion?.matches
      decorator.start(animate)
      preview.start(animate)
      picker.start(animate)
    }
  }

  const read = () => {
    const at = revision
    void chrome.storage.sync.get([CHAT_EFFECTS_KEY, PANEL_MOTION_KEY]).then(settings => {
      if (revision !== at) return
      still = settings[PANEL_MOTION_KEY] === 'still'
      apply(chatEffectsMode(settings[CHAT_EFFECTS_KEY]))
    }).catch(() => {
      if (!runtimeAlive()) teardown()
      else if (revision === at) apply('all')
    })
  }

  const timer = setInterval(() => { if (!runtimeAlive()) teardown() }, ALIVE_CHECK_MS)
  if (orphan) setTimeout(() => { if (!dead) decorator.restart() }, ALIVE_CHECK_MS + 1_000)

  const onStorage = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'sync' || !(CHAT_EFFECTS_KEY in changes || PANEL_MOTION_KEY in changes)) return
    revision += 1
    read()
  }

  function teardown() {
    dead = true
    decorator.stop()
    picker.stop()
    preview.stop()
    clearInterval(timer)
    motion?.removeEventListener?.('change', refreshMotion)
    try { chrome.storage.onChanged.removeListener(onStorage) } catch { /* context gone */ }
    if (globalThis.__pulseChatEffects === instance) globalThis.__pulseChatEffects = undefined
  }

  motion?.addEventListener?.('change', refreshMotion)
  chrome.storage.onChanged.addListener(onStorage)
  const instance: ChatEffectsInstance = { alive: () => !dead && runtimeAlive(), refresh: read, teardown }
  read()
  return instance
}

// Idempotent across re-injection: the worker injects into open tabs when it
// registers, and a registered script also runs on the next load. An instance
// left behind by a reloaded extension is torn down and replaced.
const existing = globalThis.__pulseChatEffects
// Checked by shape: a page element with this id can show through window's named access.
const live = typeof existing?.alive === 'function'
if (live && existing.alive()) existing.refresh()
else {
  if (typeof existing?.teardown === 'function') existing.teardown()
  globalThis.__pulseChatEffects = start()
}

export {}

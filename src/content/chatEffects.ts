import { CHAT_EFFECTS_KEY, DEFAULT_CHAT_EFFECTS } from '../shared/chatEffects.ts'
import { CHAT_EFFECTS_STYLE_ID, ChatEffectsDecorator } from './chatEffectsDom.ts'

/**
 * content/chat-effects.js: chat effects (`gold:wave: hi`), built on its own by
 * vite.chatEffects.config.ts so it never counts against content/twitch.js's
 * size budget. The worker registers it for Twitch pages while the viewer's
 * "Show chat effects" setting is on (src/background/chatEffectsRuntime.ts).
 *
 * It only reads Twitch's chat DOM on this computer and adds its own nodes: no
 * messages to the worker, no Twitch GQL, cookies or storage, and nothing is
 * ever sent anywhere.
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
  const decorator = new ChatEffectsDecorator(document)
  // An orphaned decorator from before an extension reload may still be on the
  // page; once it has removed itself (and everything it added), look again.
  const orphan = document.getElementById(CHAT_EFFECTS_STYLE_ID) !== null
  let dead = false
  let revision = 0

  const apply = (enabled: boolean) => {
    if (dead) return
    if (enabled) decorator.start()
    else decorator.stop()
  }

  const read = () => {
    const at = revision
    void chrome.storage.sync.get(CHAT_EFFECTS_KEY).then(settings => {
      if (revision === at) apply((settings[CHAT_EFFECTS_KEY] ?? DEFAULT_CHAT_EFFECTS) !== false)
    }).catch(() => {
      if (!runtimeAlive()) teardown()
      else if (revision === at) apply(DEFAULT_CHAT_EFFECTS)
    })
  }

  const timer = setInterval(() => { if (!runtimeAlive()) teardown() }, ALIVE_CHECK_MS)
  if (orphan) setTimeout(() => { if (!dead) decorator.restart() }, ALIVE_CHECK_MS + 1_000)

  const onStorage = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'sync' || !(CHAT_EFFECTS_KEY in changes)) return
    revision += 1
    apply(changes[CHAT_EFFECTS_KEY].newValue !== false)
  }

  function teardown() {
    dead = true
    decorator.stop()
    clearInterval(timer)
    try { chrome.storage.onChanged.removeListener(onStorage) } catch { /* context gone */ }
    if (globalThis.__pulseChatEffects === instance) globalThis.__pulseChatEffects = undefined
  }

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

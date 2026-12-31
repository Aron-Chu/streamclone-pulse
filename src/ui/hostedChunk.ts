import { sendBackgroundMessage } from '../content/bridge.ts'

/** The scripts the worker injects into the asking tab on request. */
export type HostedChunkMessage =
  | 'SETTINGS_WINDOW_SCRIPT' | 'RECAP_SCRIPT' | 'ARRANGE_SCRIPT'
  | 'MOMENT_FRAMES_SCRIPT' | 'AFTERGLOW_SCRIPT' | 'WALLPAPER_SCRIPT' | 'TOP_SLOT_SCRIPT'
  | 'MY_MOMENTS_SCRIPT' | 'STREAMERS_SCRIPT' | 'TOP_MORE_SCRIPT' | 'ISLANDS_SCRIPT'
  | 'AWAY_CARD_SCRIPT' | 'ONE_LINE_SCRIPT' | 'CHAT_PAGE_SCRIPT' | 'GLASS_SCRIPT'
  | 'LIVE_CARDS_SCRIPT'

/**
 * Asks the worker once to inject a script. Sent on the next microtask, so a
 * bridge that fails at once rejects the promise instead of throwing at the caller.
 */
export function askForHostedChunk(type: HostedChunkMessage): Promise<unknown> {
  return Promise.resolve().then(() => sendBackgroundMessage({ type }))
}

/**
 * Loads a script the worker injects on request (content/settings-window.js,
 * content/recap.js, content/panel-arrange.js,
 * content/afterglow.js, content/wallpaper.js, content/top-slot.js,
 * content/my-moments.js, content/streamers.js, content/top-more.js, content/islands.js, content/away-card.js, content/one-line.js, content/chat-page.js, content/glass.js, content/live-cards.js) and returns what it registers: at
 * once when it is already in, else after one ask. `prepare` hands the script its
 * host object before the ask. Resolves null when the script cannot load (no
 * extension runtime or a failed injection); a later call asks again. One ask is
 * in flight at a time.
 */
export function hostedChunkLoader<T>(
  type: HostedChunkMessage,
  registered: () => T | null | undefined,
  prepare?: () => void,
): () => Promise<T | null> {
  let loading: Promise<T | null> | undefined
  return () => {
    const ready = registered()
    if (ready) return Promise.resolve(ready)
    prepare?.()
    loading ??= askForHostedChunk(type)
      .then(() => registered() ?? null, () => null)
      .finally(() => { loading = undefined })
    return loading
  }
}

import { SettingsWindow } from '../ui/settingsWindow/SettingsWindow.tsx'

/**
 * Entry of `content/settings-window.js`: the panel's Settings window. The
 * worker injects it into a Twitch tab (src/background/injectChunk.ts) when the
 * pointer or focus first reaches the bar's gear, or when settings are asked
 * for, so it never counts against the content script's size budget. It
 * registers the window in the extension's isolated world and draws nothing by
 * itself; the overlay renders it in its own React tree
 * (src/shared/settingsWindowContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseSettingsWindow !== 'function') globalThis.__pulseSettingsWindow = SettingsWindow

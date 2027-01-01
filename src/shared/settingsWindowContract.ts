/**
 * Contract between the Twitch content script and `content/settings-window.js`,
 * the lazily injected script that carries the panel's Settings window
 * (src/ui/settingsWindow/SettingsWindow.tsx), so the window never counts
 * against the content script's size budget.
 *
 * The window renders inside the overlay's own React tree, so it must use the
 * content script's React, not a copy. The same goes for every module that
 * keeps state between the panel's views: the bridge (it reports an orphaned
 * extension context), and the two consent modules, whose sharing switches the
 * window only needs to know are off. The content script hands these over in one
 * object before it asks the worker for the script (src/ui/settingsWindowLoader.ts);
 * vite.settingsWindow.config.ts turns the script's imports of them into reads
 * of that object, so the build fails if the window imports anything else from
 * them. Everything else the window uses holds no state of its own (a module
 * that does, like chartLook.ts, re-reads storage and hears its changes) and is
 * bundled into the script itself.
 */

import type { SettingsWindow } from '../ui/settingsWindow/SettingsWindow.tsx'

/** The toolbar popup asked the panel to open its Settings window: where, and when (Date.now()). */
export interface SettingsAsk { section: 'pulse' | 'moments' | 'supporter'; at: number }

/** Packages the script takes whole from the host: package → host key. */
export const SETTINGS_WINDOW_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/**
 * Modules the script takes from the host, by repo-relative path: each export
 * it may import → the host key that carries it.
 */
export const SETTINGS_WINDOW_SHARED_MODULES = {
  'src/ui/uiText.ts': { t: 't', uiLanguage: 'uiLanguage' },
  'src/content/bridge.ts': { sendBackgroundMessage: 'send' },
  'src/ui/FeedbackButton.tsx': { FeedbackButton: 'feedback' },
  'src/ui/PulseThemedSelect.tsx': { PulseThemedSelect: 'select' },
  'src/shared/extensionAnalytics.ts': { EXTENSION_ANALYTICS_INGEST_ENABLED: 'analyticsIngest' },
  'src/shared/diagnosticsConsent.ts': { EXTENSION_DIAGNOSTICS_INGEST_ENABLED: 'diagnosticsIngest' },
} as const

export interface SettingsWindowHost {
  t: typeof import('../ui/uiText.ts').t
  uiLanguage: typeof import('../ui/uiText.ts').uiLanguage
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  send: typeof import('../content/bridge.ts').sendBackgroundMessage
  feedback: typeof import('../ui/FeedbackButton.tsx').FeedbackButton
  select: typeof import('../ui/PulseThemedSelect.tsx').PulseThemedSelect
  analyticsIngest: boolean
  diagnosticsIngest: boolean
}

export type SettingsWindowView = typeof SettingsWindow

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseSettingsWindowHost: SettingsWindowHost | undefined
  /** Registered by content/settings-window.js in the extension's isolated world. */
  var __pulseSettingsWindow: SettingsWindowView | undefined
}

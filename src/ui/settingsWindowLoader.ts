import { t, uiLanguage } from './uiText.ts'
import { FeedbackButton } from './FeedbackButton.tsx'
import { PulseThemedSelect } from './PulseThemedSelect.tsx'
import * as react from 'react'
import * as jsx from 'react/jsx-runtime'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { EXTENSION_DIAGNOSTICS_INGEST_ENABLED } from '../shared/diagnosticsConsent.ts'
import { EXTENSION_ANALYTICS_INGEST_ENABLED } from '../shared/extensionAnalytics.ts'
import type { SettingsWindowHost } from '../shared/settingsWindowContract.ts'
import { hostedChunkLoader } from './hostedChunk.ts'

/** What content/settings-window.js takes from this content script (src/shared/settingsWindowContract.ts). */
export function settingsWindowHost(): SettingsWindowHost {
  return {
    react,
    jsx,
    t, uiLanguage,
    feedback: FeedbackButton, select: PulseThemedSelect, send: sendBackgroundMessage,
    analyticsIngest: EXTENSION_ANALYTICS_INGEST_ENABLED,
    diagnosticsIngest: EXTENSION_DIAGNOSTICS_INGEST_ENABLED,
  }
}

/**
 * The Settings window, from content/settings-window.js: at once when the
 * worker has already injected it, else after one ask. Null when it cannot load
 * (no extension runtime or a failed injection); a later call asks again.
 */
export const loadSettingsWindow = hostedChunkLoader(
  'SETTINGS_WINDOW_SCRIPT',
  // Checked by shape: a page element named __pulseSettingsWindow can show through window's named access.
  () => typeof globalThis.__pulseSettingsWindow === 'function' ? globalThis.__pulseSettingsWindow : undefined,
  () => { globalThis.__pulseSettingsWindowHost ??= settingsWindowHost() },
)

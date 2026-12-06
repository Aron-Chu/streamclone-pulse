import { useState } from 'react'
import { backgroundErrorMessage, EXTENSION_RECONNECT_MESSAGE } from '../shared/backgroundResponse.ts'
import { sendBackgroundMessage } from '../content/bridge.ts'
import type { SettingsHostTarget } from '../shared/messages.ts'

/**
 * Opens a section of the StreamPulse page in a new tab, for the Settings
 * window's ↗ rows. Settings pages are extension pages, which a page on
 * twitch.tv can't link to, so the worker opens them. The Settings window
 * (content/settings-window.js) carries its own copy of this hook.
 */
export function useSettingsHostOpener() {
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  async function open(section: SettingsHostTarget): Promise<void> {
    setOpening(true)
    setError(null)
    try {
      const response = await sendBackgroundMessage({ type: 'OPEN_SETTINGS_HOST', section })
      const failure = backgroundErrorMessage(response, EXTENSION_RECONNECT_MESSAGE)
      if (failure || !response || !('type' in response) || response.type !== 'OPEN_SETTINGS_HOST') setError(failure ?? EXTENSION_RECONNECT_MESSAGE)
    } catch {
      setError(EXTENSION_RECONNECT_MESSAGE)
    } finally { setOpening(false) }
  }
  return { error, opening, open }
}

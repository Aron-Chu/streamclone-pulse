import { subscribeToLanguage } from '../ui/useUiLanguage.ts'
import { sendBackgroundMessage } from './bridge.ts'

/** Both sidebar roots and standalone Twitch chat use the same extension dictionary. */
export const languageChanges = subscribeToLanguage(async language => {
  const result = await sendBackgroundMessage({ type: 'UI_COPY', language })
  if (!result || !('type' in result) || result.type !== 'UI_COPY') throw new Error('Language unavailable')
  return result.strings
})

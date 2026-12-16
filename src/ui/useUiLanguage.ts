import { useSyncExternalStore } from 'react'
import { browserLanguage, languagePreference, LANGUAGE_KEY, type Translation, type UiCopy } from '../shared/uiLanguage.ts'
import { uiLanguage } from './uiText.ts'

type Loader = (language: Translation) => UiCopy | Promise<UiCopy>
const views = new Set<() => void>()
let stop: (() => void) | undefined

/** A single listener for both sidebar roots. A newer selection always wins over a slow read. */
function watch(load: Loader) {
  const storage = typeof chrome !== 'undefined' && chrome.storage
  if (!storage || !storage.sync || !storage.onChanged) return
  let revision = 0
  const refresh = async () => {
    const current = ++revision
    try {
      const saved = languagePreference((await storage.sync.get(LANGUAGE_KEY))[LANGUAGE_KEY])
      const language = saved === 'auto' ? browserLanguage(chrome.i18n?.getUILanguage?.() ?? navigator.language) : saved
      if (current !== revision || language === uiLanguage()) return
      const strings = language === 'en' ? undefined : await load(language)
      if (current !== revision) return
      globalThis.__pulseUiText = { language, strings }
      for (const notify of views) notify()
    } catch {
      // A disconnected extension keeps its last readable copy.
    }
  }
  const change = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'sync' && LANGUAGE_KEY in items) void refresh()
  }
  storage.onChanged.addListener(change)
  void refresh()
  return () => { ++revision; storage.onChanged.removeListener(change) }
}

export function subscribeToLanguage(load: Loader) {
  return (notify: () => void) => {
    views.add(notify)
    if (views.size === 1) stop = watch(load)
    return () => {
      views.delete(notify)
      if (!views.size) stop?.()
    }
  }
}

export function useUiLanguage(subscribe: ReturnType<typeof subscribeToLanguage>) {
  return useSyncExternalStore(subscribe, uiLanguage, () => 'en')
}

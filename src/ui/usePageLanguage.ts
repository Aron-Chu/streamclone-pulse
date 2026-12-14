import { useEffect } from 'react'
import { uiCatalog } from '../shared/uiCatalog.ts'
import { subscribeToLanguage, useUiLanguage } from './useUiLanguage.ts'

const pages = subscribeToLanguage(uiCatalog)

/** Extension pages only. The Twitch document always retains its own language. */
export function usePageLanguage(): void {
  const language = useUiLanguage(pages)
  useEffect(() => { document.documentElement.lang = language }, [language])
}

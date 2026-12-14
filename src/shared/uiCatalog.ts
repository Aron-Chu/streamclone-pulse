import type { Translation, UiCopy } from './uiLanguage.ts'
import es from './translations/es.json'
import pt from './translations/pt-BR.json'
import ja from './translations/ja.json'
import zh from './translations/zh-TW.json'

// Only the worker and extension pages import these files. A Twitch tab gets
// one dictionary if necessary, never all languages in its startup script.
const translations: Record<Translation, UiCopy> = { es, 'pt-BR': pt, ja, 'zh-TW': zh }
export function uiCatalog(language: Translation): UiCopy {
  return translations[language]
}

import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Globe, X } from 'lucide-react'
import { isTranslatedPath, localizedPath, type TranslatedLocale } from '../../lib/siteLocales'
import './SiteLanguageSuggestion.css'

const choiceKey = 'sp.languageSuggestion.dismissed'
const prompts: Record<TranslatedLocale, { link: string; dismiss: string }> = {
  es: { link: 'Ver esta página en español', dismiss: 'Cerrar sugerencia de idioma' },
  'pt-BR': { link: 'Ver esta página em português do Brasil', dismiss: 'Fechar sugestão de idioma' },
  ja: { link: 'このページを日本語で見る', dismiss: '言語の提案を閉じる' },
  'zh-TW': { link: '以繁體中文瀏覽此頁', dismiss: '關閉語言建議' },
}

function preferredTranslation(language: string): TranslatedLocale | null {
  const tag = language.toLowerCase()
  if (/^es(-|$)/.test(tag)) return 'es'
  if (/^ja(-|$)/.test(tag)) return 'ja'
  if (/^pt(-br)?$/.test(tag)) return 'pt-BR'
  if (/^zh-(hant|tw|hk|mo)(-|$)/.test(tag)) return 'zh-TW'
  return null
}

export function dismissLanguageSuggestion() {
  try { sessionStorage.setItem(choiceKey, '1') } catch { /* Storage is optional. */ }
}

/** Offer a link on English originals. The URL always decides which language renders. */
export function SiteLanguageSuggestion() {
  const { pathname } = useLocation()
  const path = pathname.replace(/\/+$/, '') || '/'
  const [locale, setLocale] = useState<TranslatedLocale | null>(null)
  useEffect(() => {
    if (!isTranslatedPath(path)) return
    let dismissed = false
    try { dismissed = !!sessionStorage.getItem(choiceKey) } catch { /* Storage is optional. */ }
    setLocale(dismissed ? null : preferredTranslation(navigator.languages?.[0] || navigator.language || ''))
  }, [path])
  if (!locale || !isTranslatedPath(path)) return null

  function dismiss() {
    dismissLanguageSuggestion()
    setLocale(null)
  }

  return (
    <div className="language-suggestion" lang={locale}>
      <Link to={localizedPath(locale, path)} hrefLang={locale} onClick={dismiss}>
        <Globe size={17} aria-hidden="true" />
        <span>{prompts[locale].link}</span>
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
      <button type="button" aria-label={prompts[locale].dismiss} onClick={dismiss}>
        <X size={17} aria-hidden="true" />
      </button>
    </div>
  )
}

import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChromeGlyph } from './ChromeGlyph'
import { LANGUAGE_WORDS } from '../../lib/siteLanguageWords'
import { isTranslatedPath, localizedPath, SITE_LOCALES, splitLocalePath, type SiteLocale } from '../../lib/siteLocales'
import { dismissLanguageSuggestion } from './SiteLanguageSuggestion'
import './SiteLanguagePicker.css'

const LANGUAGES: readonly { code: SiteLocale; name: string }[] = [{ code: 'en', name: 'English' }, ...SITE_LOCALES]

/**
 * The footer's language button (board 6 Dec ★A). On a translated page each row
 * is the same page in that language; on a page that exists only in English,
 * each row is that language's home page (★U1). A disclosure like the footer's
 * Analytics preferences: Esc closes it and returns to the button.
 */
export function SiteLanguagePicker() {
  const { pathname } = useLocation()
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const { locale, path } = splitLocalePath(pathname)
  const trimmed = path.replace(/\/+$/, '') || '/'
  // The English page this one translates, or null on a page that exists only in English.
  const english = isTranslatedPath(trimmed) ? trimmed : null
  const translated = english !== null
  const current: SiteLocale = translated ? locale : 'en'
  const currentName = LANGUAGES.find(({ code }) => code === current)!.name
  const words = LANGUAGE_WORDS[current]

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const open = details.current
      if (open?.open && !open.contains(event.target as Node)) open.open = false
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  const close = () => {
    if (details.current) details.current.open = false
  }

  return (
    <details
      className="language-picker"
      ref={details}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !details.current?.open) return
        event.preventDefault()
        close()
        summary.current?.focus()
      }}
      onBlur={(event) => {
        // Tabbing out closes it; a click that moves focus nowhere is left to the pointer handler.
        const next = event.relatedTarget as Node | null
        if (next && !event.currentTarget.contains(next)) close()
      }}
    >
      <summary ref={summary} className="language-picker__button" aria-label={`${words.language}: ${currentName}`}>
        <ChromeGlyph name="Globe" size={16} />
        <span>{words.language}</span>
        <span lang={current}>{currentName}</span>
        <ChromeGlyph name="ChevronDown" className="language-picker__chevron" size={14} />
      </summary>
      <div className="language-picker__menu">
        <p className="language-picker__head" lang={translated ? current : 'en'}>
          {translated ? words.language : 'This page is in English only'}
        </p>
        <ul className="language-picker__list">
          {LANGUAGES.map(({ code, name }) => {
            if (code === current) {
              return (
                <li key={code}>
                  <span className="language-picker__row" aria-current="page" lang={code}>
                    <span className="language-picker__name">{name}</span>
                    {translated ? null : <span className="language-picker__hint" lang="en">this page</span>}
                    <ChromeGlyph name="Check" size={15} />
                  </span>
                </li>
              )
            }
            return (
              <li key={code}>
                <Link
                  to={english ? localizedPath(code, english) : localizedPath(code, '/')}
                  className="language-picker__row"
                  hrefLang={english ? code : undefined}
                  lang={code}
                  onClick={() => { dismissLanguageSuggestion(); close() }}
                >
                  <span className="language-picker__name">{name}</span>
                  {english ? null : (
                    <>
                      <span className="language-picker__hint">{LANGUAGE_WORDS[code].home}</span>
                      <ChromeGlyph name="ArrowRight" size={15} />
                    </>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </details>
  )
}

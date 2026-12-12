/**
 * The languages the site has besides English, and the pages written in them.
 *
 * Each language has the home page and the two guides, written by hand, at its
 * own address: /es, /es/guides/twitch-vod-timestamps and so on. Everything else
 * (the Hub, Moments, Help, the legal pages) stays English. Nobody is moved by
 * country or browser language: each page names its other languages in
 * <link rel="alternate" hreflang> and search picks the one to show.
 */
export const SITE_LOCALES = [
  { code: 'es', prefix: '/es', name: 'Español' },
  { code: 'pt-BR', prefix: '/pt-br', name: 'Português (Brasil)' },
  { code: 'ja', prefix: '/ja', name: '日本語' },
  { code: 'zh-TW', prefix: '/zh-tw', name: '繁體中文' },
] as const

/** A page language, as <html lang> and hreflang write it. */
export type SiteLocale = 'en' | (typeof SITE_LOCALES)[number]['code']
export type TranslatedLocale = Exclude<SiteLocale, 'en'>

/** The English pages that have a version in every language above. */
export const TRANSLATED_PATHS = ['/', '/guides/twitch-vod-timestamps', '/guides/find-twitch-moments'] as const
export type TranslatedPath = (typeof TRANSLATED_PATHS)[number]

export function isTranslatedPath(path: string): path is TranslatedPath {
  return (TRANSLATED_PATHS as readonly string[]).includes(path)
}

/** A translated page's address in one language: /es for the home page, /es/guides/… for a guide. */
export function localizedPath(locale: SiteLocale, path: TranslatedPath): string {
  if (locale === 'en') return path
  const { prefix } = SITE_LOCALES.find(entry => entry.code === locale)!
  return path === '/' ? prefix : `${prefix}${path}`
}

/**
 * The language a path is written under and the English path it stands for:
 * /es/guides/x is Spanish /guides/x, /es is Spanish /, anything else English.
 * The router matches addresses in any case, so a language's path comes back
 * lowercase, as every translated path is written.
 */
export function splitLocalePath(pathname: string): { locale: SiteLocale; path: string } {
  const lower = pathname.toLowerCase()
  for (const { code, prefix } of SITE_LOCALES) {
    if (lower === prefix || lower === `${prefix}/`) return { locale: code, path: '/' }
    if (lower.startsWith(`${prefix}/`)) return { locale: code, path: lower.slice(prefix.length) }
  }
  return { locale: 'en', path: pathname }
}

/** The language a page is written in: a translated page's own language, else English (a 404 under /es is English). */
export function pageLocale(canonicalPath: string): SiteLocale {
  const { locale, path } = splitLocalePath(canonicalPath)
  return isTranslatedPath(path.replace(/\/+$/, '') || '/') ? locale : 'en'
}

/** A path's translated page in its own language, or null for an English page or one that exists only in English. */
function translatedPage(pathname: string): HubCameFrom | null {
  const { locale, path } = splitLocalePath(pathname)
  const english = path.replace(/\/+$/, '') || '/'
  if (locale === 'en' || !isTranslatedPath(english)) return null
  return { locale, path: localizedPath(locale, english) }
}

/**
 * Where a Hub visit came from, when it came from a translated page (board 6 Dec
 * ★H1). It rides in the link's history state, never a cookie or storage: a
 * reload keeps it, a shared or typed Hub address never has it.
 */
export interface HubCameFrom {
  locale: TranslatedLocale
  path: string
}

/** Carry only a validated language origin through navigation. Never inherit other route state. */
export function hubLinkState(pathname: string, state?: unknown): { cameFrom: HubCameFrom } | undefined {
  const cameFrom = translatedPage(pathname) ?? readHubCameFrom(state)
  return cameFrom ? { cameFrom } : undefined
}

/** The translated page a Hub visit's state names, or null for any other state. */
export function readHubCameFrom(state: unknown): HubCameFrom | null {
  const value = (state as { cameFrom?: { locale?: unknown; path?: unknown } } | null)?.cameFrom
  if (typeof value?.locale !== 'string' || typeof value.path !== 'string') return null
  const page = translatedPage(value.path)
  return page?.locale === value.locale ? page : null
}

export interface HreflangLink {
  hreflang: string
  path: string
}

/**
 * A translated page's versions, its own included, for <link rel="alternate">:
 * English, each language, and x-default (English) for everyone else. None for
 * a page that exists only in English.
 */
export function pageAlternates(canonicalPath: string): HreflangLink[] {
  const { path } = splitLocalePath(canonicalPath)
  const english = path.replace(/\/+$/, '') || '/'
  if (!isTranslatedPath(english)) return []
  return [
    { hreflang: 'en', path: english },
    ...SITE_LOCALES.map(({ code }) => ({ hreflang: code, path: localizedPath(code, english) })),
    { hreflang: 'x-default', path: english },
  ]
}

/** User preference is independent of the manifest locale and Twitch's page language. */
export const LANGUAGE_KEY = 'uiLanguage'
export const LANGUAGE_NAMES = {
  en: 'English',
  es: 'Español',
  'pt-BR': 'Português (Brasil)',
  ja: '日本語',
  'zh-TW': '繁體中文',
} as const
export type UiLanguage = keyof typeof LANGUAGE_NAMES
export type Translation = Exclude<UiLanguage, 'en'>
export type LanguagePreference = 'auto' | UiLanguage
export type UiCopy = Readonly<Record<string, string>>

export function languagePreference(value: unknown): LanguagePreference {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LANGUAGE_NAMES, value) ? value as UiLanguage : 'auto'
}

export function browserLanguage(tag: string): UiLanguage {
  const [language, region] = tag.toLowerCase().split(/[-_]/)
  if (language === 'es' || language === 'ja') return language
  if (language === 'pt') return 'pt-BR'
  if (language === 'zh' && /^(hant|tw|hk|mo)$/.test(region ?? '')) return 'zh-TW'
  return 'en'
}

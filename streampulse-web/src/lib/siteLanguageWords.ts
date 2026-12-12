import type { SiteLocale, TranslatedLocale } from './siteLocales'

/**
 * The few words needed in every language at once, so they cannot ride on one
 * page's chrome: the footer's language picker names each language's home page
 * (board 6 Dec ★A, ★U1), and the Hub, which is English, speaks to a visitor in
 * the language they came from (★H1).
 */
export const LANGUAGE_WORDS: Readonly<Record<SiteLocale, { language: string; home: string }>> = {
  en: { language: 'Language', home: 'Home' },
  es: { language: 'Idioma', home: 'Inicio' },
  'pt-BR': { language: 'Idioma', home: 'Início' },
  ja: { language: '言語', home: 'ホーム' },
  'zh-TW': { language: '語言', home: '首頁' },
}

export const HUB_CAME_FROM_WORDS: Readonly<Record<TranslatedLocale, { note: string; page: string; back: string; close: string }>> = {
  es: { page: 'Por ahora, esta página solo está en inglés.', note: 'El Hub está en inglés por ahora.', back: 'Volver a la página en español', close: 'Cerrar' },
  'pt-BR': { page: 'Por enquanto, esta página só está em inglês.', note: 'O Hub está em inglês por enquanto.', back: 'Voltar para a página em português', close: 'Fechar' },
  ja: { page: 'このページは現在英語のみです。', note: 'Hubは今のところ英語のみです。', back: '日本語のページに戻る', close: '閉じる' },
  'zh-TW': { page: '此頁面目前只有英文版。', note: 'Hub 目前只有英文版。', back: '回到中文頁面', close: '關閉' },
}

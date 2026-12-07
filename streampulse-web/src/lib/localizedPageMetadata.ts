import type { TranslatedLocale, TranslatedPath } from './siteLocales'
import { SITE_LOCALES, TRANSLATED_PATHS, localizedPath } from './siteLocales'

interface LocalizedText {
  title: string
  description: string
}

/**
 * Titles and descriptions of the translated pages, written by hand per language.
 * Same jobs as the English ones in pageMetadata.ts and growthPages.ts.
 */
const LOCALIZED_TEXT: Record<TranslatedLocale, Record<TranslatedPath, LocalizedText>> = {
  es: {
    '/': {
      title: 'StreamPulse: estadísticas del chat de Twitch y mejores momentos',
      description: 'Estadísticas del chat de Twitch, emotes más usados y los momentos en que el chat reaccionó. Extensión gratis para Chrome, Edge y Firefox, junto al chat.',
    },
    '/guides/twitch-vod-timestamps': {
      title: 'Enlaces de VOD de Twitch con marca de tiempo: generador y guía — StreamPulse',
      description: 'Crea un enlace a un VOD de Twitch que empiece en un minuto exacto. Pega el enlace del video y el tiempo del reproductor, y copia la URL.',
    },
    '/guides/find-twitch-moments': {
      title: 'Encuentra y guarda los momentos de Twitch en que reaccionó el chat — StreamPulse',
      description: 'Usa la cobertura de StreamPulse, las reacciones medidas del chat, enlaces verificados a VOD y marcadores locales para revisar momentos de streams de Twitch.',
    },
  },
  'pt-BR': {
    '/': {
      title: 'StreamPulse: estatísticas do chat da Twitch e melhores momentos',
      description: 'Estatísticas do chat da Twitch, emotes mais usados e os momentos em que o chat reagiu. Extensão grátis para Chrome, Edge e Firefox, ao lado do chat.',
    },
    '/guides/twitch-vod-timestamps': {
      title: 'Link de VOD da Twitch com tempo marcado: gerador e guia — StreamPulse',
      description: 'Crie um link de VOD da Twitch que começa no momento certo. Cole o link do vídeo e o tempo do player e copie a URL com o tempo.',
    },
    '/guides/find-twitch-moments': {
      title: 'Encontre e salve os momentos da Twitch em que o chat reagiu — StreamPulse',
      description: 'Use a cobertura do StreamPulse, as reações medidas do chat, links de replay verificados e favoritos locais para rever momentos de lives da Twitch.',
    },
  },
  ja: {
    '/': {
      title: 'StreamPulse：Twitchチャット統計と盛り上がりシーン',
      description: 'Twitchチャットの統計、よく使われたエモート、チャットが盛り上がった瞬間を配信ごとに確認。Chrome・Edge・Firefox用の無料拡張機能で、チャットの横に表示します。',
    },
    '/guides/twitch-vod-timestamps': {
      title: 'Twitchアーカイブの時間指定リンク作成ツールとガイド — StreamPulse',
      description: 'Twitchのアーカイブ（VOD）を指定した時間から再生するリンクを作成。動画のリンクと再生時間を貼り付けて、時間付きURLをコピーできます。',
    },
    '/guides/find-twitch-moments': {
      title: 'Twitchでチャットが盛り上がったシーンを見つけて保存する — StreamPulse',
      description: 'StreamPulseの計測範囲、チャットの反応データ、確認済みのアーカイブリンク、端末内のブックマークを使って、Twitch配信の名場面を振り返る方法。',
    },
  },
  'zh-TW': {
    '/': {
      title: 'StreamPulse：Twitch 聊天室統計與精彩時刻',
      description: '查看我們追蹤的 Twitch 實況的聊天室統計、熱門表情符號，以及聊天室反應最熱烈的時刻。免費的 Chrome、Edge 與 Firefox 擴充功能，就在聊天室旁邊。',
    },
    '/guides/twitch-vod-timestamps': {
      title: 'Twitch VOD 時間戳連結產生器與教學 — StreamPulse',
      description: '建立從指定時間開始播放的 Twitch VOD 連結。貼上影片連結和播放器時間，就能複製帶時間戳的網址。',
    },
    '/guides/find-twitch-moments': {
      title: '找出並收藏 Twitch 聊天室反應熱烈的時刻 — StreamPulse',
      description: '利用 StreamPulse 的追蹤範圍、測得的聊天室反應、已驗證的重播連結與本機書籤，回顧 Twitch 實況的精彩時刻。',
    },
  },
}

export interface LocalizedPage extends LocalizedText {
  locale: TranslatedLocale
  /** The English page it translates. */
  englishPath: TranslatedPath
  /** Its own address, as canonical and sitemap write it: /es, /es/guides/…. */
  canonicalPath: string
  /** Its address without the leading slash, as prerender names the file: es, es/guides/…. */
  path: string
}

/** Every translated page, language by language. */
export const LOCALIZED_PAGES: readonly LocalizedPage[] = SITE_LOCALES.flatMap(({ code }) =>
  TRANSLATED_PATHS.map(englishPath => {
    const canonicalPath = localizedPath(code, englishPath)
    return { locale: code, englishPath, canonicalPath, path: canonicalPath.slice(1), ...LOCALIZED_TEXT[code][englishPath] }
  }),
)

/** The translated page at this address (any case, trailing slash or not), if there is one. */
export function findLocalizedPage(pathname: string): LocalizedPage | undefined {
  const normalized = pathname.toLowerCase().replace(/\/+$/, '')
  return LOCALIZED_PAGES.find(page => page.canonicalPath === normalized)
}

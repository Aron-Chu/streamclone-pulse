import { registerPageMetadata } from './pageMetadata'
import type { TranslatedLocale, TranslatedPath } from './siteLocales'
import { SITE_LOCALES, TRANSLATED_PATHS, localizedPath } from './siteLocales'

interface LocalizedText {
  title: string
  description: string
}

/**
 * Titles and descriptions of the translated pages, written by hand per language.
 * Same jobs as the English ones in pageMetadata.ts and growthPages.ts. They load with the translated
 * pages (LocalizedPages.tsx), so an English page's first script does not carry them.
 */
const LOCALIZED_TEXT: Record<TranslatedLocale, Record<TranslatedPath, LocalizedText>> = {
  es: {
    '/': {
      title: 'StreamPulse: estadísticas del chat de Twitch y mejores momentos',
      description: 'Estadísticas del chat de Twitch, emotes más usados y los momentos en que el chat reaccionó. Extensión gratis para Chrome, Edge y Firefox, junto al chat.',
    },
    '/guides/twitch-vod-timestamps': {
      title: 'Enlaces de VOD de Twitch con marca de tiempo: generador y guía — StreamPulse',
      description: 'Pega un VOD de Twitch y un tiempo para crear un enlace que empiece ahí. Mira cuánto duran los VOD y qué hacer si el video ya no está.',
    },
    '/guides/find-twitch-moments': {
      title: 'Cómo encontrar los mejores momentos de un VOD de Twitch — StreamPulse',
      description: 'Encuentra los mejores momentos de un VOD de Twitch con los picos del chat. Un ejemplo muestra cómo revisar los huecos, abrir el VOD y compartir el momento.',
    },
  },
  'pt-BR': {
    '/': {
      title: 'StreamPulse: estatísticas do chat da Twitch e melhores momentos',
      description: 'Estatísticas do chat da Twitch, emotes mais usados e os momentos em que o chat reagiu. Extensão grátis para Chrome, Edge e Firefox, ao lado do chat.',
    },
    '/guides/twitch-vod-timestamps': {
      title: 'Link de VOD da Twitch com tempo marcado: gerador e guia — StreamPulse',
      description: 'Cole um VOD da Twitch e um tempo para criar um link que começa ali. Veja por quanto tempo os VODs ficam no ar e o que fazer se o vídeo sumiu.',
    },
    '/guides/find-twitch-moments': {
      title: 'Como encontrar os melhores momentos de um VOD da Twitch — StreamPulse',
      description: 'Encontre os melhores momentos de um VOD da Twitch pelos picos do chat. Um exemplo mostra como conferir lacunas, abrir o VOD e compartilhar o momento.',
    },
  },
  ja: {
    '/': {
      title: 'StreamPulse：Twitchチャット統計と盛り上がりシーン',
      description: 'Twitchチャットの統計、よく使われたエモート、チャットが盛り上がった瞬間を配信ごとに確認。Chrome・Edge・Firefox用の無料拡張機能で、チャットの横に表示します。',
    },
    '/guides/twitch-vod-timestamps': {
      title: 'Twitchアーカイブの時間指定リンク作成ツールとガイド — StreamPulse',
      description: 'Twitchのアーカイブと時間を貼り付けると、その時間から再生されるリンクを作れます。アーカイブの保存期間と、動画が消えていたときの対処も紹介します。',
    },
    '/guides/find-twitch-moments': {
      title: 'Twitchでチャットが盛り上がったシーンを見つけて保存する — StreamPulse',
      description: 'チャットの山からTwitchアーカイブの見どころを探す方法。抜けの確認、アーカイブの開き方、シーンの共有までを1つの例で紹介します。',
    },
  },
  'zh-TW': {
    '/': {
      title: 'StreamPulse：Twitch 聊天室統計與精彩時刻',
      description: '查看我們追蹤的 Twitch 實況的聊天室統計、熱門表情符號，以及聊天室反應最熱烈的時刻。免費的 Chrome、Edge 與 Firefox 擴充功能，就在聊天室旁邊。',
    },
    '/guides/twitch-vod-timestamps': {
      title: 'Twitch VOD 時間戳連結產生器與教學 — StreamPulse',
      description: '貼上 Twitch VOD 和時間，就能建立從那一刻開始播放的連結。也說明 VOD 會保留多久，以及影片消失時該怎麼辦。',
    },
    '/guides/find-twitch-moments': {
      title: '找出並收藏 Twitch 聊天室反應熱烈的時刻 — StreamPulse',
      description: '從聊天室高峰找出 Twitch VOD 的精彩片段。用一個例子說明如何檢查空缺、打開 VOD，以及分享那個時刻。',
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

for (const { title, description, canonicalPath } of LOCALIZED_PAGES) registerPageMetadata({ title, description, canonicalPath, robots: 'index,follow' })

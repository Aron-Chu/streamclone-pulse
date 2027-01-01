import type { ReactNode } from 'react'
import type { SiteChrome } from '../../../lib/siteChrome'
import type { TranslatedLocale } from '../../../lib/siteLocales'
import type { TimestampBuilderCopy } from '../TimestampLinkBuilder'

/**
 * Everything a language writes for its home page and two guides. The pages
 * themselves (LocalizedPages.tsx) keep the English pages' layout and classes;
 * only the words differ. Written by hand per language, not machine-translated.
 * The pages add no spaces between pieces: a language that puts a space before
 * a link or after a lead-in writes it into its own words (Japanese and Chinese
 * do not).
 */
export interface LocalizedSiteContent {
  locale: TranslatedLocale
  chrome: SiteChrome
  /** " (in English)", after the name of a link to a page that exists only in English. */
  inEnglish: string
  landing: {
    headlineLead: string
    headlineAccent: string
    lead: string
    tickerLabel: string
    trendingEmotes: string
    trendingChannels: string
    /** A ticker's Pause button, named with the ticker (trendingEmotes or trendingChannels). */
    tickerPause: (ticker: string) => string
    /** The same ticker's Play button once it is paused. */
    tickerPlay: (ticker: string) => string
    tryLabel: string
    liveChannelLabel: (name: string, viewers: string) => string
    openHub: string
    /** Optional quiet note beside the hero Hub CTA clarifying the web Hub is currently in English. */
    openHubNote?: string
    desktopNote: (chrome: ReactNode, edge: ReactNode, firefox: ReactNode) => ReactNode
    scrollCue: string
    /** Over the hero's side chat while a pointer holds it still. */
    pausedNote: string
    demoTitle: string
    demoSample: string
    demoText: string
    demoFallback: string
    aboutTitle: string
    aboutText: string
    /** What the website does with nothing installed, then what the extension adds. */
    aboutWays: string
    guidesTitle: string
    /** Says which parts of the site are still English. */
    englishNote: string
    timestampsGuide: string
    momentsGuide: string
  }
  timestamps: {
    title: string
    /** One line above the builder. */
    builderIntro: string
    builder: TimestampBuilderCopy
    /** Straight after the builder: how long a VOD stays up, and what the link can't do. */
    retentionTitle: string
    retention: readonly string[]
    /** Before the link to Twitch's guide to on-demand content. */
    retentionSource: string
    twitchVodGuide: string
    howTitle: string
    how: ReactNode
    shareTip: string
    whichTimeTitle: string
    whichTime: readonly string[]
    checkTitle: string
    checkSteps: readonly string[]
    exploreHub: string
    relatedLabel: string
    relatedMoments: string
    relatedHelp: string
    /** The review date line, before the link to Twitch's sharing guide. */
    sourceNote: string
    twitchShareGuide: string
  }
  moments: {
    title: string
    intro: string
    /** The English guide's one example: a spike, its gaps, the replay, then the link. */
    example: { title: string; steps: readonly ReactNode[]; findChannel: string; caption: string; figureNote: string }
    tocLabel: string
    toc: { coverage: string; data: string; review: string; save: string; editor: string; questions: string }
    coverage: { title: string; paragraphs: readonly ReactNode[] }
    /** Each item is a term in bold, then its text: a language that puts a space after the term ends the term with it. */
    data: { title: string; items: readonly { term: string; text: string }[] }
    review: { title: string; paragraphs: readonly string[] }
    save: { title: string; paragraphs: readonly ReactNode[] }
    editor: { title: string; steps: readonly string[]; outro: string }
    questions: { title: string; items: readonly { question: string; answer: ReactNode }[] }
    publicExamples?: {
      title: string
      intro: string
      items: readonly { name: string; to: string; stat: string }[]
      recapsLabel: string
    }
    installGuide: string
    relatedLabel: string
    relatedTimestamps: string
    relatedHelp: string
  }
}

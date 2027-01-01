import { createContext, useContext } from 'react'
import type { SiteLocale } from './siteLocales'

/**
 * The words of the header, the footer, the phone Menu and the install button.
 * English everywhere; a translated page (src/routes/public/localized/)
 * provides its language's words around its own header and footer, so only
 * that page's chunk carries them.
 */
export interface SiteChrome {
  locale: SiteLocale
  /** Where the StreamPulse name in the header and footer goes. */
  homePath: string
  skipLink: string
  /** The bar's search: its name, the words in the field, and what it says when it couldn't load. */
  search: { label: string; words: string; failed: string }
  homeLabel: string
  tagline: string
  discordLabel: string
  menu: string
  close: string
  closeMenu: string
  mainNavLabel: string
  menuPagesLabel: string
  menuInfoLabel: string
  footerNavLabel: string
  /** Only localized pages override the demo's English words. */
  demo?: {
    beats: readonly [string, string, string, string, string]
    caps: readonly [string, string, string, string, string]
    steps: string
    replay: string
    /** The front page's demo video: what it shows, and its button. */
    video: { label: string; play: string; pause: string }
  }
  preferences?: {
    title: string
    description: string
    blocked: string
    unavailable: string
    on: string
    off: string
    allow: string
    disable: string
    decline: string
    note: string
    policy: string
  }
  /** Link names by destination (siteNav.ts); a destination not here keeps its English name. */
  /** The headings over the footer's link groups. */
  footerGroups: Readonly<Record<'explore' | 'extension' | 'help' | 'legal', string>>
  navLabels: Readonly<Record<string, string>>
  /** "Add StreamPulse to Chrome" and "Add to Chrome", for the visitor's browser's store. */
  installLong: (store: string) => string
  installShort: (store: string) => string
}

export const ENGLISH_CHROME: SiteChrome = {
  locale: 'en',
  homePath: '/',
  skipLink: 'Skip to main content',
  search: { label: 'Search streamers or games', words: 'Streamers or games', failed: 'Search didn’t load. Try again' },
  homeLabel: 'StreamPulse home',
  tagline: 'Free Twitch chat and emote stats. Not affiliated with Twitch.',
  discordLabel: 'Join the StreamPulse Discord (opens in a new tab)',
  menu: 'Menu',
  close: 'Close',
  closeMenu: 'Close menu',
  mainNavLabel: 'Main',
  menuPagesLabel: 'Pages',
  menuInfoLabel: 'Site information',
  footerNavLabel: 'Footer',
  footerGroups: { explore: 'Explore', extension: 'Extension', help: 'Help', legal: 'Legal and settings' },
  navLabels: {},
  installLong: store => `Add StreamPulse to ${store}`,
  installShort: store => `Add to ${store}`,
}

export const SiteChromeContext = createContext<SiteChrome>(ENGLISH_CHROME)

export function useSiteChrome(): SiteChrome {
  return useContext(SiteChromeContext)
}

/** A link's name in the page's language. */
export function navLabel(chrome: SiteChrome, item: { label: string; to: string }): string {
  return chrome.navLabels[item.to] ?? item.label
}

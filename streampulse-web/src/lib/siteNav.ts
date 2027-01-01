import { EMOTES_PATH, emotesPageEnabled } from './emotesPageFlag'
import { HELP_PATH, PRIVACY_PATH, TERMS_PATH } from './externalLinks'

export interface SiteNavItem {
  label: string
  to: string
}

/**
 * The site's main destinations. Emotes sits between Hub and Moments only in a build that has the
 * Emotes page (VITE_PUBLIC_EMOTES_PAGE); without it the list is Hub, Moments and Help.
 */
export function siteNavItems(emotesPage: boolean): readonly SiteNavItem[] {
  return [
    { label: 'Hub', to: '/analytics' },
    ...(emotesPage ? [{ label: 'Emotes', to: EMOTES_PATH }] : []),
    { label: 'Moments', to: '/analytics/moments' },
    { label: 'Help', to: HELP_PATH },
  ]
}

/**
 * The site's main destinations, in every header and footer: the home page,
 * the site pages and the analytics pages all list these, under these names.
 */
export const SITE_NAV_ITEMS: readonly SiteNavItem[] = siteNavItems(emotesPageEnabled())

/**
 * Site information: spread over the footer's groups (SiteFooter), and the phone Menu's second group. Recaps leads it (Aron
 * 2026-12-05, board stream-moment-cards ★ R1): reachable from every page without a fourth header link.
 */
export const SITE_FOOTER_ITEMS: readonly SiteNavItem[] = [
  { label: 'Recaps', to: '/recaps' },
  { label: 'Guides', to: '/guides' },
  { label: 'Developers', to: '/docs' },
  { label: 'Status', to: '/status' },
  { label: 'Changelog', to: '/changelog' },
  { label: 'Privacy', to: PRIVACY_PATH },
  { label: 'Terms', to: TERMS_PATH },
]

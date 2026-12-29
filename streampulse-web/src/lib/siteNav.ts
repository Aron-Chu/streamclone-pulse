import { HELP_PATH, PRIVACY_PATH, TERMS_PATH } from './externalLinks'

export interface SiteNavItem {
  label: string
  to: string
}

/**
 * The site's main destinations, in every header and footer: the home page,
 * the site pages and the analytics pages all list these, under these names.
 */
export const SITE_NAV_ITEMS: readonly SiteNavItem[] = [
  { label: 'Hub', to: '/analytics' },
  { label: 'Moments', to: '/analytics/moments' },
  { label: 'Help', to: HELP_PATH },
]

/**
 * Site information: the footer's second row, and the phone Menu's second group. Recaps leads it (Aron
 * 2026-12-05, board stream-moment-cards ★ R1): reachable from every page without a fourth header link.
 */
export const SITE_FOOTER_ITEMS: readonly SiteNavItem[] = [
  { label: 'Recaps', to: '/recaps' },
  { label: 'Status', to: '/status' },
  { label: 'Changelog', to: '/changelog' },
  { label: 'Privacy', to: PRIVACY_PATH },
  { label: 'Terms', to: TERMS_PATH },
]

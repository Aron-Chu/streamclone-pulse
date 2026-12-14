import { safeWebAnalyticsOrigin } from './analyticsLinks.ts'
import { DEVICE_LINK_ENABLED } from './deviceLink.ts'
import { HELP_ANCHORS, SITE_ORIGIN, SITE_URLS } from './siteUrls.ts'

/**
 * Every streampulse.stream link the extension publishes, in one place.
 *
 * Two classes of link, deliberately different:
 *
 *   - **Policy links are always canonical production.** A local dev portal has no
 *     privacy policy, and the published policy is a single canonical document, so
 *     a configured dev origin must never rewrite where it points.
 *   - **Product links follow the configured portal origin**, so `/supporter` and
 *     the account pages resolve against a local portal during development instead
 *     of sending a developer to production.
 *
 * No trailing slashes anywhere. `public/sitemap.xml` and every
 * `<link rel="canonical">` use the bare path, so a trailing slash costs a
 * redirect hop on every click.
 *
 * This module must stay out of the content bundle — the content-script gzip
 * budget has three figures of headroom. `tests/portalLinks.test.ts` asserts it.
 */
export const CANONICAL_PORTAL_ORIGIN = SITE_ORIGIN

/** Legal and help destinations. Always production, never a configured origin. */
export const POLICY_LINKS = {
  privacy: `${CANONICAL_PORTAL_ORIGIN}/privacy`,
  terms: `${CANONICAL_PORTAL_ORIGIN}/terms`,
  /**
   * The Supporter section of the terms, the one policy link with a fragment: it
   * is a place in the terms document, not a separate address. A site without the
   * `supporter` anchor opens the terms at the top, so it is safe before deploy.
   */
  supporterTerms: `${CANONICAL_PORTAL_ORIGIN}/terms#supporter`,
  refunds: `${CANONICAL_PORTAL_ORIGIN}/refunds`,
  withdrawal: `${CANONICAL_PORTAL_ORIGIN}/withdraw`,
  support: `${CANONICAL_PORTAL_ORIGIN}/support`,
  supportBillingEmail: `${CANONICAL_PORTAL_ORIGIN}/support#billing-email`,
} as const

/**
 * Community destinations: the website's private feedback page and its Discord page.
 *
 * Fixed production pages, separate from the policy links. The extension never
 * embeds a Discord invite: `/discord` is the website's own page, which holds the
 * current invite (or says the server isn't open yet), so an invite can rotate
 * without a store release.
 *
 * Both pages are website work this file depends on, not something it provides.
 * `tests/portalLinks.test.ts` fails while streampulse-web has no route for a
 * path here, and the store review checklist requires the deployed /discord page
 * to forward to an invite and the /feedback form to be on before a release.
 */
export const COMMUNITY_LINKS = {
  feedback: `${CANONICAL_PORTAL_ORIGIN}/feedback`,
  discord: SITE_URLS.discord,
} as const

/** Public source repository, separate from the portal routes. */
export { GITHUB_REPO_URL } from './siteUrls.ts'

/**
 * Help and status pages, written once in `siteUrls.ts` (the panel reads them
 * there). Fixed production pages: the "?" links beside settings open a section
 * of the help page, and "Can't reach StreamPulse" links to the status page.
 */
export const HELP_LINKS = {
  help: SITE_URLS.help,
  install: HELP_ANCHORS.install,
  coverage: HELP_ANCHORS.coverage,
  fix: HELP_ANCHORS.fix,
  status: SITE_URLS.status,
} as const

/**
 * Pages about features that are not out yet. Fixed production pages, like the
 * community links: `/brainchat` says BrainChat is coming later and asks for
 * nothing. Website work this file depends on: the route lands, and is
 * deployed, before an extension release carries the link.
 */
export const PREVIEW_LINKS = {
  brainchat: `${CANONICAL_PORTAL_ORIGIN}/brainchat`,
} as const

const PRODUCT_PATHS = {
  supporter: '/supporter',
  billing: '/account/billing',
  signIn: '/account/sign-in',
  // Firefox builds have no device link (deviceLink.ts), so not its page either.
  linkDevice: DEVICE_LINK_ENABLED ? '/account/link-device' : '/account/sign-in',
  // Download or delete the account. The backend takes both only from the
  // website's own sign-in, never this extension's device credential. A site
  // built without My Moments sends /account to Settings, which has neither.
  account: '/account',
} as const

export type ProductLinkName = keyof typeof PRODUCT_PATHS

/**
 * An unrecognized origin falls back to production rather than being emitted:
 * a link is a place we send the user, so an unvalidated origin must never
 * become an `href`.
 */
export function portalOriginOrCanonical(portalOrigin?: string | null): string {
  if (!portalOrigin) return CANONICAL_PORTAL_ORIGIN
  return safeWebAnalyticsOrigin(portalOrigin) ?? CANONICAL_PORTAL_ORIGIN
}

export function productLink(name: ProductLinkName, portalOrigin?: string | null): string {
  return `${portalOriginOrCanonical(portalOrigin)}${PRODUCT_PATHS[name]}`
}

/** Where the website continues after approval. Allowlisted, never a URL. */
export type DeviceLinkContinuation = 'billing'

/**
 * Prefill only the worker's human-readable code; no credentials belong in this
 * link. The fragment never reaches a server, and the website strips it before
 * any telemetry runs. The optional continuation is a fixed flow name, not a
 * destination, so a crafted link cannot redirect anywhere.
 */
export function deviceLinkWithCode(code: unknown, portalOrigin?: string | null, then?: DeviceLinkContinuation): string {
  const link = productLink('linkDevice', portalOrigin)
  if (typeof code !== 'string' || code.length !== 11 || !/^[A-F0-9]{5}-[A-F0-9]{5}$/.test(code)) return link
  return `${link}#code=${code.replace('-', '')}${then === 'billing' ? '&then=billing' : ''}`
}

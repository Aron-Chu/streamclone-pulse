/**
 * The Emotes page (/analytics/emotes) ships behind the build switch VITE_PUBLIC_EMOTES_PAGE.
 *
 * Off: public/_redirects keeps the address as the old alias that 301s to the Hub, and the sitemap
 * does not list it. On: the build prerenders the page, so dist/_redirects swaps the alias for the
 * page's own rewrite (above /analytics/:login, so the channel-page rule never applies to it). The
 * sitemap lists it only once EMOTES_PAGE_LISTED is true.
 */

/**
 * Unlisted at first (hub reformat board, call 37): the page is noindex (EMOTES_PAGE_METADATA in
 * src/lib/pageMetadata.ts) and out of the sitemap until its prerendered HTML carries a dated snapshot of
 * the top emotes. Flip both together; check-public-pages fails a sitemap line for a noindex page.
 */
export const EMOTES_PAGE_LISTED = false
/** Even once listed, a build without a fresh ranking (or with made-up numbers) keeps the page out of search. */
export function emotesPageListed(snapshot) { return EMOTES_PAGE_LISTED && snapshot !== null && !snapshot.localOnly }

/** The alias as public/_redirects carries it: two adjacent lines. */
export const EMOTES_ALIAS_RULES = Object.freeze(['/analytics/emotes /analytics 301', '/analytics/emotes/ /analytics 301'])
/**
 * The page's own lines. The trailing-slash twin moves to the page; the page is served from the
 * canonical asset URL (a folder, not a .html file, which Pages answers with a 308), as the account
 * pages are.
 */
export const EMOTES_PAGE_RULES = Object.freeze(['/analytics/emotes/ /analytics/emotes 301', '/analytics/emotes /analytics-emotes/ 200'])
export const EMOTES_PAGE_URL = 'https://streampulse.stream/analytics/emotes'

/** The same "on" spellings as emotesPageEnabled() in src/lib/emotesPageFlag.ts. */
export function emotesPageOn(env) {
  const value = env?.VITE_PUBLIC_EMOTES_PAGE
  return value === 'on' || value === '1'
}

/**
 * `source` (the text of public/_redirects) for this build: unchanged with the switch off, the alias
 * swapped for the page's lines with it on. Throws when the alias is not there as two adjacent lines,
 * so a renamed rule can never leave the page behind a redirect.
 */
export function emotesPageRedirects(source, on) {
  // A Windows checkout carries CRLF; compare without it and keep the file's own line ending.
  const lines = source.split('\n')
  const bare = lines.map((line) => line.replace(/\r$/, ''))
  const at = EMOTES_ALIAS_RULES.map((rule) => bare.indexOf(rule))
  if (at.some((index) => index < 0) || at[1] !== at[0] + 1) {
    throw new Error(`public/_redirects must carry ${EMOTES_ALIAS_RULES.join(' and ')} as two adjacent lines`)
  }
  if (!on) return source
  const eol = lines[at[0]].endsWith('\r') ? '\r' : ''
  lines.splice(at[0], 2, ...EMOTES_PAGE_RULES.map((rule) => rule + eol))
  return lines.join('\n')
}

/** `xml` (public/sitemap.xml) for this build: the Emotes page listed right after the Hub with the switch on. */
export function sitemapWithEmotes(xml, on) {
  if (!on) return xml
  const hub = /^([ \t]*)<url><loc>https:\/\/streampulse\.stream\/analytics<\/loc><\/url>(\r?\n)/m
  if (!hub.test(xml)) throw new Error('public/sitemap.xml must list https://streampulse.stream/analytics on its own line')
  if (xml.includes(`<loc>${EMOTES_PAGE_URL}</loc>`)) return xml
  return xml.replace(hub, (line, indent, eol) => `${line}${indent}<url><loc>${EMOTES_PAGE_URL}</loc></url>${eol}`)
}

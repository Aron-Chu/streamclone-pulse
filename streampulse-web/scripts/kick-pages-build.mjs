/**
 * The Kick pages (/kick and /kick/<channel>) ship behind the build switch VITE_PUBLIC_KICK_PAGES.
 * Off: both addresses stay the site's 404. On: the edge serves them the plain app shell, which is noindex.
 */
export const KICK_PAGE_RULES = Object.freeze(['/kick /analytics-fallback/ 200', '/kick/ /kick 301', '/kick/:slug /analytics-fallback/ 200', '/kick/:slug/ /kick/:slug 301'])

/** The same "on" spellings as KICK_PAGES_LIVE in src/lib/hubBusiest.ts. */
export const kickPagesOn = (env) => env?.VITE_PUBLIC_KICK_PAGES === 'on' || env?.VITE_PUBLIC_KICK_PAGES === '1'

/** `source` (the text of public/_redirects) for this build. */
export const kickPageRedirects = (source, on) => on ? `${source.replace(/\s*$/, '')}\n${KICK_PAGE_RULES.join('\n')}\n` : source

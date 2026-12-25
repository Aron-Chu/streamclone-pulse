/**
 * Plain public page addresses, and nothing else: string constants
 * with no imports, so any surface can use them without pulling in code.
 *
 * Each address is written once, here. `portalLinks.ts` re-exports these for the
 * page surfaces (options, popup); the Twitch panel imports this module directly
 * and never `portalLinks.ts`, which must stay out of the content bundle.
 *
 * Help anchors are places in one help page, so a site without the anchor opens
 * the page at the top. No trailing slashes and no query strings: these are
 * plain links, never tracked ones.
 */
export const SITE_ORIGIN = 'https://streampulse.stream'

/**
 * The status page on its own, for the panel's "Can't reach StreamPulse": a
 * panel import of SITE_URLS would carry every address into content/twitch.js.
 */
export const STATUS_URL = `${SITE_ORIGIN}/status`

/**
 * The website's Discord page, on its own for the panel bar's Discord link (D1/D2).
 * The page holds the current invite; no invite ships in the extension.
 */
export const DISCORD_URL = `${SITE_ORIGIN}/discord`

/** Public source, shared by the action bar and Settings. */
export const GITHUB_REPO_URL = 'https://github.com/Aron-Chu/streamclone-pulse'

/** Momentsnip, our clipper that saves part of a video as a file; the Clip button's pop-out links to it. */
export const MOMENTSNIP_URL = 'https://momentsnip.com/'

export const SITE_URLS = {
  discord: DISCORD_URL,
  status: STATUS_URL,
  help: `${SITE_ORIGIN}/help`,
} as const

/** Sections of the help page the settings "?" links open. */
export const HELP_ANCHORS = {
  install: `${SITE_URLS.help}#install`,
  coverage: `${SITE_URLS.help}#coverage`,
  fix: `${SITE_URLS.help}#fix`,
} as const

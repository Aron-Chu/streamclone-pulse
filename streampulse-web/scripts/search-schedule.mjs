/**
 * New pages open to search one a day, so a release doesn't hand search engines a batch at once. Visitors can open every
 * page from the first day: this decides only the robots tag and the sitemap line. The day is the build's (UTC), never the
 * visitor's, so a page opens with the first publish on or after its day, and a missed day catches up with the next one.
 * A page that has opened stays open: never move the start date later, or reorder this list, once it is set.
 */
/** The day the website release goes live, as 'YYYY-MM-DD'. Until it is set, only the first page below is open. */
export const SEARCH_START = '2027-01-01'

/** The first opens with the release, then one a day. Most-searched first, the two list pages last. */
export const SEARCH_ORDER = [
  '/guides/save-twitch-streams',
  '/guides/rewind-twitch-stream',
  '/guides/twitch-chat-history',
  '/guides/watch-old-twitch-streams',
  '/docs/api',
  '/docs',
  '/guides',
]

const DAY = 86_400_000
/** The pages still kept out of search on a day. */
export function waitingForSearch(today = new Date().toISOString().slice(0, 10), start = SEARCH_START) {
  if (start === null) return SEARCH_ORDER.slice(1)
  const from = /^\d{4}-\d{2}-\d{2}$/.test(start) ? Date.parse(start) : NaN
  if (Number.isNaN(from) || new Date(from).toISOString().slice(0, 10) !== start) throw new Error(`search start ${start} is not a date`)
  return SEARCH_ORDER.slice(1 + Math.max(0, Math.round((Date.parse(today) - from) / DAY)))
}

/** The sitemap without the pages still waiting: listing a noindex page is a Search Console error. */
export const sitemapWithoutWaiting = (sitemap, waiting) => sitemap.split('\n')
  .filter(line => !waiting.some(path => line.includes(`<loc>https://streampulse.stream${path}</loc>`))).join('\n')

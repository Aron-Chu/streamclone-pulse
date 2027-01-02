import { isChannelRouteLogin } from './channelRoute'
import { GROWTH_PAGES, TIMESTAMP_TOOL_PATH } from './growthPages'
import reviewedRecapMetadata from '../generated/recap-page-metadata.json'

export interface PageMetadata {
  title: string
  description: string
  canonicalPath: string
  robots: 'index,follow' | 'noindex,nofollow'
  /** A local draft page: shown like a reviewed one, but its robots tag always says noindex. */
  draft?: boolean
}

/**
 * Pages whose title comes with their own code or data (the data pages in src/routes/public/DataPageRoute.tsx, the
 * translated pages in localizedPageMetadata.ts), named once that is in, so the first script does not carry a title
 * for every emote and language. Addresses are lowercase; the router matches any case.
 */
const loadedPages = new Map<string, PageMetadata>()
const waiting = new Set<() => void>()
export function registerPageMetadata(metadata: PageMetadata): void {
  loadedPages.set(metadata.canonicalPath, metadata)
  for (const update of waiting) update()
}
/** For useSyncExternalStore: a page shown before its code arrived gets its own title once it does. */
export function onPageRegistered(update: () => void): () => void {
  waiting.add(update)
  return () => waiting.delete(update)
}
export const registeredPages = () => loadedPages.size

const DEFAULT_DESCRIPTION =
  'StreamPulse adds free chat and emote stats beside Twitch chat, with Top Moments, pictures, and Stream Recap.'

/**
 * The Emotes page's own title and description. "and", not "&": the prerender splices the title into
 * attributes as it is. It names the tracked channels, never all of Twitch.
 */
export const EMOTES_PAGE_METADATA: PageMetadata = {
  title: 'Most Used Twitch Emotes Right Now, Counted From Chat — StreamPulse',
  // 155 characters: search results cut a description at about 160
  description: 'The most used Twitch, 7TV, BTTV and FFZ emotes of the last 24 hours across the live channels StreamPulse tracks, and which rose or cooled in the last hour.',
  canonicalPath: '/analytics/emotes',
  // Unlisted at first (hub reformat board, call 37): its HTML has no emote names or counts until the
  // script runs. List it, here and in the sitemap (EMOTES_PAGE_LISTED, scripts/emotes-page-build.mjs),
  // once the prerender carries a dated snapshot of the top emotes.
  robots: 'noindex,nofollow',
}

function channelTitle(pathname: string): string | null {
  const match = pathname.match(/^\/analytics\/([^/]+)(?:\/(?:s\/)?[^/]+)?$/)
  if (!match) return null
  try {
    const rawLogin = decodeURIComponent(match[1])
    if (!isChannelRouteLogin(rawLogin)) return null
    return `${rawLogin} Analytics — StreamPulse`
  } catch {
    return null
  }
}

/** A path as the reviewed recaps' metadata keys it: /s/… and /analytics/:login/s/… are the same page. */
function reviewedRecapKey(normalizedPath: string): string {
  return normalizedPath
    .replace(/^\/s\/([^/]+)(\/[^/]+)?$/, '/analytics/$1$2')
    .replace(/^\/analytics\/([^/]+)\/s\/([^/]+)$/, '/analytics/$1/$2')
}

/**
 * Session layout v2 (VITE_PUBLIC_SESSION_LAYOUT): a session page's tab names its stream's date,
 * "zackrawrr, Dec 9 stream — StreamPulse", once the page has read the stream. Null for a reviewed recap
 * (its reviewed title stays), for a channel's own page and for any other address. Only the title: the
 * description, robots and canonical stay as resolvePageMetadata gives them.
 */
export function sessionPageTitle(pathname: string, startedAt: string | null | undefined, timeZone?: string): string | null {
  const normalizedPath = pathname !== '/' ? pathname.replace(/\/+$/, '') : pathname
  const match = normalizedPath.match(/^\/analytics\/([^/]+)\/(?:s\/)?[^/]+$/)
  if (!match || Object.prototype.hasOwnProperty.call(reviewedRecapMetadata, reviewedRecapKey(normalizedPath))) return null
  const startMs = startedAt ? Date.parse(startedAt) : Number.NaN
  if (!Number.isFinite(startMs)) return null
  try {
    const rawLogin = decodeURIComponent(match[1])
    if (!isChannelRouteLogin(rawLogin)) return null
    const day = new Date(startMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone })
    return `${rawLogin}, ${day} stream — StreamPulse`
  } catch {
    return null
  }
}

function resolveBasePageMetadata(pathname: string): PageMetadata {
  // The router matches /Account/Settings as /account/settings, so the account checks ignore case too.
  const lowerPath = pathname.toLowerCase()
  if (lowerPath.replace(/\/+$/, '') === '/account/restore') return { title: 'Restore Supporter — StreamPulse', description: 'Confirm a requested Supporter restore for your extension.', canonicalPath: '/account/restore', robots: 'noindex,nofollow' }
  // The Account page itself (/account) exists only with My Moments on (VITE_ACCOUNT_MOMENTS=1).
  if (lowerPath.startsWith('/account/') || (import.meta.env.VITE_ACCOUNT_MOMENTS === '1' && lowerPath.replace(/\/+$/, '') === '/account')) {
    const accountPath = pathname.split(/[?#]/)[0]
    const accountTitles: Record<string, string> = {
      '/account/sign-in': 'Sign in',
      '/account/confirm': 'Confirm sign-in',
      '/account/link-device': 'Link extension',
      '/account/settings': 'Account & devices',
    }
    const page = accountPath.replace(/\/+$/, '')
    const key = page.toLowerCase()
    const accountTitle = accountTitles[key]
    // Pages this build has with no title of their own. Any other account address is the ordinary 404
    // (/account/moments with My Moments off, say), so it is titled that way, as a clip address is with clips off.
    const untitled = ['/account/billing', '/account/billing/return']
    if (import.meta.env.VITE_TWITCH_SIGNIN === '1') untitled.push('/account/twitch/callback')
    if (import.meta.env.VITE_ACCOUNT_MOMENTS === '1') untitled.push('/account', '/account/moments')
    if (!accountTitle && !untitled.includes(key)) {
      return { title: 'Page not found — StreamPulse', description: DEFAULT_DESCRIPTION, canonicalPath: page, robots: 'noindex,nofollow' }
    }
    return { title: accountTitle ? `${accountTitle} — StreamPulse` : 'Your account — StreamPulse', description: 'Manage your StreamPulse account and connected extension.', canonicalPath: accountPath, robots: 'noindex,nofollow' }
  }
  const normalizedPath = pathname !== '/' ? pathname.replace(/\/+$/, '') : pathname

  const loadedPage = loadedPages.get(normalizedPath.toLowerCase())
  if (loadedPage) return loadedPage

  const growthPage = GROWTH_PAGES.find(page => page.canonicalPath === normalizedPath)
  if (growthPage) {
    const { path: _path, ...metadata } = growthPage
    return metadata
  }
  // The builder's old address shows the guide it moved into, and points search there.
  if (normalizedPath === TIMESTAMP_TOOL_PATH) {
    const { path: _path, ...metadata } = GROWTH_PAGES.find(page => page.canonicalPath === '/guides/twitch-vod-timestamps')!
    return { ...metadata, robots: 'noindex,nofollow' }
  }

  const reviewedPath = reviewedRecapKey(normalizedPath)
  const reviewed = Object.prototype.hasOwnProperty.call(reviewedRecapMetadata, reviewedPath)
    ? (reviewedRecapMetadata as Record<string, PageMetadata>)[reviewedPath] : undefined
  if (reviewed) return reviewed

  // The Emotes page, only in a build that has it (VITE_PUBLIC_EMOTES_PAGE, read inline as index.tsx reads it).
  // Without it the address is the Hub's old alias, below.
  const emotesFlag = import.meta.env.VITE_PUBLIC_EMOTES_PAGE
  if ((emotesFlag === 'on' || emotesFlag === '1') && normalizedPath === '/analytics/emotes') return EMOTES_PAGE_METADATA

  // The Kick pages, only in a build that has them. Out of search until they are opened to it.
  const kickFlag = import.meta.env.VITE_PUBLIC_KICK_PAGES
  const kickSlug = kickFlag === 'on' || kickFlag === '1' ? /^\/kick(?:\/([a-z0-9_-]{1,64}))?$/i.exec(normalizedPath) : null
  if (kickSlug) {
    const slug = kickSlug[1]?.toLowerCase()
    return slug
      ? { title: `${slug} Kick Stats — StreamPulse`, description: `How busy ${slug}’s Kick chat is: the last 24 hours, day by day, and its place among the Kick channels we count.`, canonicalPath: `/kick/${slug}`, robots: 'noindex,nofollow' }
      : { title: 'Top Kick Streamers by Chat — StreamPulse', description: 'The Kick streamers with the most chat in the last day, week and month, and how busy Kick chat is, from the channels we count.', canonicalPath: '/kick', robots: 'noindex,nofollow' }
  }

  switch (normalizedPath) {
    case '/':
      return {
        title: 'StreamPulse: Twitch Chat Stats & Top Moments',
        description: 'Explore Twitch chat stats, top emotes and reaction moments for tracked streams. Add the free Chrome, Edge or Firefox extension beside Twitch chat.',
        canonicalPath: '/',
        robots: 'index,follow',
      }
    case '/analytics':
    case '/analytics/hub':
    case '/analytics/emotes':
    case '/analytics/streams':
    case '/atlas':
      return {
        title: 'Twitch Chat Analytics: Live Stats & Top Emotes | StreamPulse',
        description: 'Search tracked Twitch channels to compare messages per minute, see top Twitch and 7TV emotes, and find the moments that sparked a reaction.',
        canonicalPath: '/analytics',
        robots: 'index,follow',
      }
    // The old help pages open a section of Help and point search to it.
    case '/help':
    case '/docs/getting-started':
    case '/docs/coverage':
    case '/support':
    case '/feedback':
      return {
        title: 'Help — StreamPulse',
        description: 'Install the free StreamPulse extension, fix common problems, or ask us on Discord, on GitHub or with the private feedback form.',
        canonicalPath: '/help',
        robots: normalizedPath === '/help' ? 'index,follow' : 'noindex,nofollow',
      }
    case '/status':
      return {
        title: 'Service Status — StreamPulse',
        description: 'Is StreamPulse working right now? Live status of the website, live Twitch chat tracking and the Twitch panel data, with when it was last checked.',
        canonicalPath: '/status',
        robots: 'index,follow',
      }
    case '/privacy':
      return {
        title: 'Privacy Policy — StreamPulse',
        description: 'How the StreamPulse browser extension and website observe, send, and store data.',
        canonicalPath: '/privacy',
        robots: 'index,follow',
      }
    case '/supporter':
      return { title: 'Pulse Supporter — StreamPulse', description: 'The optional Pulse Supporter membership: price, renewal, cancellation, and what it includes.', canonicalPath: normalizedPath, robots: 'index,follow' }
    case '/supporter/thanks':
        return { title: 'Return to your extension — StreamPulse', description: 'Return to StreamPulse to check your membership after Checkout.', canonicalPath: normalizedPath, robots: 'noindex,nofollow' }
    case '/terms':
      return { title: 'Terms of Use — StreamPulse', description: 'Terms of use for the StreamPulse website, the StreamPulse browser extension and the optional Pulse Supporter subscription.', canonicalPath: normalizedPath, robots: 'index,follow' }
    case '/refunds':
      return { title: 'Cancellation and Refunds — StreamPulse', description: 'How cancelling the optional Pulse Supporter membership works: no fee or minimum term, access until the paid period ends, and when a charge is refunded.', canonicalPath: normalizedPath, robots: 'index,follow' }
    case '/withdraw':
      return { title: 'Withdraw from your contract — StreamPulse', description: 'Send a withdrawal request for your Pulse Supporter subscription.', canonicalPath: normalizedPath, robots: 'noindex,nofollow' }
    case '/discord':
      return { title: 'Discord — StreamPulse', description: 'Join the public StreamPulse community on Discord.', canonicalPath: normalizedPath, robots: 'noindex,nofollow' }
    case '/changelog':
      return { title: 'Changelog — StreamPulse', description: 'What changed in each released version of the StreamPulse browser extension, newest first, with new features, fixes and known limitations.', canonicalPath: normalizedPath, robots: 'index,follow' }
    case '/brainchat':
      return { title: 'BrainChat — StreamPulse', description: 'BrainChat reads Twitch chat around a moment and says what it was about. Coming later.', canonicalPath: normalizedPath, robots: 'noindex,nofollow' }
    default: {
      // The retired Explorer only redirects, so it names the page it sends people to.
      if (normalizedPath === '/analytics/moments' || normalizedPath === '/analytics/explore' || /^\/analytics\/explore\/[^/]+$/.test(normalizedPath)) {
        return { title: 'Moments — StreamPulse', description: 'Discover measured reactions, review exact sources, and save moments on this device.', canonicalPath: '/analytics/moments', robots: 'noindex,nofollow' }
      }
      // A clip's own page, only in a build that has it; the page names the clip once it has read it.
      // Without the page every clip address is not found, never a channel named "clips".
      const clips = import.meta.env.VITE_PUBLIC_NATIVE_CLIPS
      const clipsOn = clips === 'on' || clips === '1'
      if (clipsOn && /^\/analytics\/clips\/[^/]+$/.test(normalizedPath)) {
        return { title: 'Clip — StreamPulse', description: 'A Twitch clip StreamPulse made when chat reacted strongly, with why it was clipped.', canonicalPath: normalizedPath, robots: 'noindex,nofollow' }
      }
      if (!clipsOn && /^\/analytics\/clips(?:\/|$)/.test(normalizedPath)) {
        return { title: 'Page not found — StreamPulse', description: DEFAULT_DESCRIPTION, canonicalPath: normalizedPath, robots: 'noindex,nofollow' }
      }
      if (normalizedPath === '/analytics/newsroom' || /^\/analytics\/newsroom\/[^/]+$/.test(normalizedPath)) {
        return {
          title: normalizedPath === '/analytics/newsroom' ? 'Moment updates — StreamPulse' : 'Moment update — StreamPulse',
          description: 'Explore grouped Twitch moment updates with source-relative evidence and timestamped stream context.',
          canonicalPath: normalizedPath,
          robots: 'noindex,nofollow',
        }
      }
      const channel = channelTitle(normalizedPath)
      if (channel) {
        return {
          title: channel,
          description: 'Review aggregate Twitch stream activity, moments, coverage, games, and emote reactions.',
          canonicalPath: normalizedPath.replace(/\/s\//, '/'),
          // Route syntax does not prove this channel/session exists. Indexable
          // dynamic metadata requires server-verified delivery, not a slug guess.
          robots: 'noindex,nofollow',
        }
      }
      return {
        title: 'Page not found — StreamPulse',
        description: DEFAULT_DESCRIPTION,
        canonicalPath: normalizedPath,
        robots: 'noindex,nofollow',
      }
    }
  }
}

export function resolvePageMetadata(pathname: string, search = ''): PageMetadata {
  const metadata = resolveBasePageMetadata(pathname)
  const params = new URLSearchParams(search)
  const latestChannel = params.get('view') === 'latest' &&
    /^\/analytics\/[^/]+$/.test(metadata.canonicalPath) &&
    Object.prototype.hasOwnProperty.call(reviewedRecapMetadata, metadata.canonicalPath)
  return latestChannel || params.get('figma') === '1'
    ? { ...metadata, robots: 'noindex,nofollow' }
    : metadata
}

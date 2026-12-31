import { isChannelRouteLogin } from './channelRoute'
import { emotesPageEnabled } from './emotesPageFlag'

/** The pages big enough to be waited for: their outline shows while they get ready. Every other page is "other". */
export type PageKind = 'hub' | 'moments' | 'moment' | 'emotes' | 'channel' | 'other'

export function pageKind(pathname: string): PageKind {
  const [root, first, second, third, ...rest] = pathname.split('/').filter(Boolean)
  if (root !== 'analytics' || rest.length) return 'other'
  if (!first) return 'hub'
  if (first === 'moments') return !second ? 'moments' : third ? 'moment' : 'other'
  if (first === 'emotes') return !second && emotesPageEnabled() ? 'emotes' : 'other'
  return first !== 'clips' && !third && isChannelRouteLogin(first) ? 'channel' : 'other'
}

/** What a reader waiting for the page is told. */
export function openingLabel(pathname: string): string {
  switch (pageKind(pathname)) {
    case 'hub': return 'Opening the Hub'
    case 'moments': return 'Opening Moments'
    case 'moment': return 'Opening the moment'
    case 'emotes': return 'Opening Emotes'
    case 'channel': return `Opening ${pathname.split('/')[2]}`
    default: return 'Opening the page'
  }
}

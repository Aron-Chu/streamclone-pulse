/** System routes (including the retired Explorer and Newsroom redirects) are not logins. */
const RESERVED = new Set(['hub', 'emotes', 'streams', 'newsroom', 'explore', 'admin', 'settings', 'login', 'setup', 'docs', 'status', 'privacy', 'support'])
export function isChannelRouteLogin(value: string): boolean {
  return /^[a-z0-9_]{1,25}$/i.test(value) && !RESERVED.has(value.toLowerCase())
}

/**
 * What a login's analytics address opens: the channel ("channel"), only a named stream of it ("stream":
 * /analytics/moments is the Moments page), or never the channel ("none").
 */
export function channelAddress(login: string): 'channel' | 'stream' | 'none' {
  const name = login.toLowerCase()
  if (name === 'moments') return 'stream'
  return name !== 'clips' && isChannelRouteLogin(name) ? 'channel' : 'none'
}

/** Whether a link to this login, with the stream it names, opens the channel and not a page of the site. */
export function opensChannel(login: string, streamId?: string | null): boolean {
  const address = channelAddress(login)
  return address === 'channel' || (address === 'stream' && Boolean(streamId))
}

/** Public pages with a useful job before an extension install. */
export const GROWTH_PAGES = [
  { path: 'guides/find-twitch-moments', canonicalPath: '/guides/find-twitch-moments',
    title: 'How to Find the Best Moments in a Twitch VOD | StreamPulse',
    description: 'Use chat spikes and emote counts to find Twitch VOD highlights. See examples from xQc and IShowSpeed, check replay coverage and save a timestamp.', robots: 'index,follow' as const },
  // The timestamp link builder sits at the top of this guide. Its old address,
  // TIMESTAMP_TOOL_PATH, opens here. The builder makes no network call, so the
  // description must not say it checks whether a replay is still up.
  { path: 'guides/twitch-vod-timestamps', canonicalPath: '/guides/twitch-vod-timestamps',
    title: 'Twitch VOD Timestamp Link Maker | StreamPulse',
    description: 'Paste a Twitch VOD link and the time from the player, then copy a link that opens at that second. Plus the ?t= format and how long Twitch keeps VODs.', robots: 'index,follow' as const },
  // Lists every reviewed recap in content/recap-pilot.json, so it grows with the manifest.
  { path: 'recaps', canonicalPath: '/recaps',
    title: 'Twitch Chat Recaps — StreamPulse',
    description: 'Reviewed recaps of tracked Twitch streams: the top chat reactions, most-used emotes and measured coverage for each broadcast, with replay links where available.', robots: 'index,follow' as const },
] as const

/** The timestamp builder's old address. It opens the guide, so search lists only the guide. */
export const TIMESTAMP_TOOL_PATH = '/tools/twitch-vod-timestamp-link'

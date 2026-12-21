/** Public pages with a useful job before an extension install. */
export const GROWTH_PAGES = [
  { path: 'guides/find-twitch-moments', canonicalPath: '/guides/find-twitch-moments',
    title: 'Find Twitch VOD Highlights Using Chat Spikes — StreamPulse',
    description: 'See how to spot chat and emote spikes in tracked Twitch streams, check the replay and save timestamps. Walk through examples from xQc and IShowSpeed.', robots: 'index,follow' as const },
  // The timestamp link builder sits at the top of this guide. Its old address,
  // TIMESTAMP_TOOL_PATH, opens here.
  { path: 'guides/twitch-vod-timestamps', canonicalPath: '/guides/twitch-vod-timestamps',
    title: 'Twitch VOD Timestamps: Create and Share Exact Stream Links | StreamPulse',
    description: 'Create a shareable Twitch VOD timestamp link in seconds. Jump to an exact moment, check replay availability, and share stream context with an editor.', robots: 'index,follow' as const },
  // Lists every reviewed recap in content/recap-pilot.json, so it grows with the manifest.
  { path: 'recaps', canonicalPath: '/recaps',
    title: 'Twitch Chat Recaps — StreamPulse',
    description: 'Reviewed recaps of tracked Twitch streams: the top chat reactions, most-used emotes and measured coverage for each broadcast, with replay links where available.', robots: 'index,follow' as const },
] as const

/** The timestamp builder's old address. It opens the guide, so search lists only the guide. */
export const TIMESTAMP_TOOL_PATH = '/tools/twitch-vod-timestamp-link'

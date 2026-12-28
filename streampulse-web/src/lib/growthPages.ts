/** Public pages with a useful job before an extension install. */
export const GROWTH_PAGES = [
  { path: 'guides/find-twitch-moments', canonicalPath: '/guides/find-twitch-moments',
    title: 'How to Find the Best Moments in a Twitch VOD | StreamPulse',
    description: 'Find the best parts of a Twitch VOD from chat spikes. One example shows how to check for gaps, open the replay a little early and share the moment.', robots: 'index,follow' as const },
  // The timestamp link builder sits at the top of this guide. Its old address,
  // TIMESTAMP_TOOL_PATH, opens here. The builder makes no network call, so the
  // description must not say it checks whether a replay is still up.
  { path: 'guides/twitch-vod-timestamps', canonicalPath: '/guides/twitch-vod-timestamps',
    title: 'Twitch VOD Timestamp Link Maker | StreamPulse',
    description: 'Paste a Twitch VOD and a time to create a link that starts at that moment. See how long replays last and what to do if the video is gone.', robots: 'index,follow' as const },
  // Lists every reviewed recap in content/recap-pilot.json, so it grows with the manifest.
  { path: 'recaps', canonicalPath: '/recaps',
    title: 'Twitch Chat Recaps — StreamPulse',
    description: 'Reviewed recaps of tracked Twitch streams: the top chat reactions, most-used emotes and measured coverage for each broadcast, with replay links where available.', robots: 'index,follow' as const },
] as const

/** The timestamp builder's old address. It opens the guide, so search lists only the guide. */
export const TIMESTAMP_TOOL_PATH = '/tools/twitch-vod-timestamp-link'

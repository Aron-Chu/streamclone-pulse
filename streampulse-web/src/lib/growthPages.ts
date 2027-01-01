/** A new page's robots: out of search until its day (scripts/search-schedule.mjs). Vitest has no build day, so every page is open there. */
const searchRobots = (path: string) => typeof __WAITING_FOR_SEARCH__ !== 'undefined' && __WAITING_FOR_SEARCH__.includes(path)
  ? 'noindex,nofollow' as const : 'index,follow' as const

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
  { path: 'guides', canonicalPath: '/guides',
    title: 'Twitch Guides: Save, Rewind and Rewatch Streams | StreamPulse',
    description: 'Short guides to saving Twitch streams, watching old ones, rewinding live, seeing old chat and linking to an exact second.', robots: searchRobots('/guides') },
  { path: 'guides/save-twitch-streams', canonicalPath: '/guides/save-twitch-streams',
    title: 'How to Save Streams on Twitch (VODs) | StreamPulse',
    description: 'Turn on Store past broadcasts so Twitch saves your streams, see how long VODs last, and keep a copy before they expire.', robots: searchRobots('/guides/save-twitch-streams') },
  { path: 'guides/watch-old-twitch-streams', canonicalPath: '/guides/watch-old-twitch-streams',
    title: 'How to Watch Old Twitch Streams and VODs | StreamPulse',
    description: 'Find a streamer’s past broadcasts, see how long Twitch keeps them, and what to try when a VOD has been deleted.', robots: searchRobots('/guides/watch-old-twitch-streams') },
  { path: 'guides/rewind-twitch-stream', canonicalPath: '/guides/rewind-twitch-stream',
    title: 'How to Rewind a Twitch Stream While It’s Live | StreamPulse',
    description: 'Use Stream Rewind to go back in a live Twitch stream, see why it may be missing, and what to do instead.', robots: searchRobots('/guides/rewind-twitch-stream') },
  { path: 'guides/twitch-chat-history', canonicalPath: '/guides/twitch-chat-history',
    title: 'Twitch Chat History: How to See Old Chat | StreamPulse',
    description: 'See old Twitch chat with Chat Replay, request your own messages, and check a viewer’s messages as a mod.', robots: searchRobots('/guides/twitch-chat-history') },
  { path: 'docs', canonicalPath: '/docs',
    title: 'Twitch Chat Stats API for Developers | StreamPulse',
    description: 'Read live Twitch chat counts, top emotes and stream moments from your own script. Free, read-only, no key and no sign-up.', robots: searchRobots('/docs') },
  { path: 'docs/api', canonicalPath: '/docs/api',
    title: 'API Reference: Live Twitch Chat Counts as JSON | StreamPulse',
    description: 'Every StreamPulse API address with its fields, an example in JavaScript, Python and curl, error codes and how often you can ask.', robots: searchRobots('/docs/api') },
  // Not open yet, so it stays out of search and out of the sitemap until it is.
  { path: 'docs/connector', canonicalPath: '/docs/connector',
    title: 'AI Connector for Twitch Chat Stats | StreamPulse',
    description: 'What the StreamPulse AI connector will be able to look up about a stream’s chat, and what it can’t. Not open yet.', robots: 'noindex,nofollow' as const },
  // Lists every reviewed recap in content/recap-pilot.json, so it grows with the manifest.
  { path: 'recaps', canonicalPath: '/recaps',
    title: 'Twitch Chat Recaps — StreamPulse',
    description: 'Reviewed recaps of tracked Twitch streams: the top chat reactions, most-used emotes and measured coverage for each broadcast, with replay links where available.', robots: 'index,follow' as const },
] as const

/** The timestamp builder's old address. It opens the guide, so search lists only the guide. */
export const TIMESTAMP_TOOL_PATH = '/tools/twitch-vod-timestamp-link'

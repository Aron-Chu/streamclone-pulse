/** Every English guide, grouped as the help menu and /guides list them. */
export type GuideKey = 'save' | 'old' | 'find' | 'link' | 'rewind' | 'chat'
export type Guide = { key: GuideKey; group: 'Watch' | 'Save and share'; path: string; title: string; short: string; blurb: string }

export const GUIDES_PATH = '/guides'
export const GUIDE_GROUPS = ['Watch', 'Save and share'] as const

export const GUIDES: readonly Guide[] = [
  { key: 'old', group: 'Watch', path: '/guides/watch-old-twitch-streams', title: 'How to watch old Twitch streams', short: 'Watch old streams',
    blurb: 'Find a past stream, and what to do when it’s gone.' },
  { key: 'rewind', group: 'Watch', path: '/guides/rewind-twitch-stream', title: 'How to rewind a Twitch stream', short: 'Rewind a live stream',
    blurb: 'Go back while the stream is still live.' },
  { key: 'chat', group: 'Watch', path: '/guides/twitch-chat-history', title: 'How to see old Twitch chat', short: 'See old chat',
    blurb: 'Replay chat with a VOD, or find when it blew up.' },
  { key: 'save', group: 'Save and share', path: '/guides/save-twitch-streams', title: 'How to save streams on Twitch', short: 'Save streams',
    blurb: 'Turn on VODs and keep a copy before they expire.' },
  { key: 'find', group: 'Save and share', path: '/guides/find-twitch-moments', title: 'Find Twitch VOD highlights with chat spikes', short: 'Find highlights',
    blurb: 'Spot the best minutes in a long stream.' },
  { key: 'link', group: 'Save and share', path: '/guides/twitch-vod-timestamps', title: 'Create a Twitch VOD timestamp link', short: 'Link to a timestamp',
    blurb: 'Send someone to the exact second.' },
]

export function guide(key: GuideKey): Guide {
  return GUIDES.find((entry) => entry.key === key)!
}

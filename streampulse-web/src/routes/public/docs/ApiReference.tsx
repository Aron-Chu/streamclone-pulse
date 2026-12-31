import { Link } from 'react-router-dom'
import { HelpShell } from '../guides/HelpShell'
import { API_ORIGIN, Code, Endpoint, Names } from './DocParts'
import './docs-ref.css'

const HUB = `${API_ORIGIN}/v1/public/hub?activityWindow=30m`

// Kick channels have no displayName, so the examples print the login.
const FIRST_REQUEST = [
  ['JavaScript', `const res = await fetch('${HUB}')
const { liveChannels } = await res.json()

liveChannels
  .sort((a, b) => b.chatPerMin - a.chatPerMin)
  .slice(0, 5)
  .forEach(c => console.log(c.login, c.chatPerMin))`],
  ['Python', `import requests

hub = requests.get("${HUB}", timeout=20).json()
busiest = sorted(hub["liveChannels"], key=lambda c: -c["chatPerMin"])

for c in busiest[:5]:
    print(c["login"], c["chatPerMin"])`],
  ['curl', `curl "${HUB}"`],
] as const

const HUB_ANSWER = `{
  "generatedAt": "2026-12-30T17:00:00Z",
  "activity": {
    "bucketMinutes": 1,
    "points": [
      {
        "t": 1798650000000,
        "chat": 24643,
        "emotes": 9712,
        "viewers": 486210,
        "hasChatRollup": true
      }
    ]
  },
  "liveChannels": [
    {
      "streamId": "320000000001",
      "login": "harborlight",
      "displayName": "Harborlight",
      "category": "Music",
      "viewers": 20210,
      "chatPerMin": 1158,
      "emotesPerMin": 402
    }
  ],
  "topEmotes": [
    { "name": "mugShake", "provider": "seventv", "count": 18220 }
  ]
}`

const SECTIONS = [
  { id: 'first', label: 'Your first request' },
  { id: 'live', label: 'Live numbers' },
  { id: 'stream', label: 'One stream' },
  { id: 'errors', label: 'Errors' },
  { id: 'limits', label: 'Limits and fair use' },
]

/** /docs/api: every address we document, one after another. Only fields the server really sends. */
export default function ApiReference() {
  return (
    <HelpShell testId="docs-api" sections={SECTIONS}>
      <h1>API reference</h1>
      <p className="doc__lede">Twitch chat counts as JSON. Every address is read-only and needs no key.</p>

      <section aria-labelledby="first">
        <h2 id="first">Your first request</h2>
        <p>This prints the five busiest chats right now.</p>
        <Code title="Your first request" samples={FIRST_REQUEST} />
      </section>

      <section aria-labelledby="live">
        <h2 id="live">Live numbers</h2>
        <p>The same numbers as the <Link to="/analytics">Hub</Link>: live channels, chat over time and top emotes.</p>
        <Endpoint path="/v1/public/hub" />
        <h3>What you can ask for</h3>
        <Names caption="What you can ask for: live numbers" head="Name" rows={[
          ['activityWindow', 'text', <>How far back to go: <code>30m</code>, <code>24h</code>, <code>7d</code>, <code>30d</code>, <code>90d</code> or <code>1y</code>. Leave it out for <code>30m</code>.</>],
        ]} />
        <h3>What comes back</h3>
        <Names caption="What comes back: live numbers" head="Field" rows={[
          ['generatedAt', 'time', 'When these numbers were put together.'],
          ['activity.bucketMinutes', 'number', 'How many minutes each point covers.'],
          ['activity.points[].t', 'number', 'When the point starts, in milliseconds since 1970.'],
          ['activity.points[].chat', 'number', 'Messages in that stretch, across the Twitch channels we track.'],
          ['activity.points[].emotes', 'number', 'Emotes in that stretch.'],
          ['activity.points[].viewers', 'number', 'Viewers in that stretch.'],
          ['activity.points[].hasChatRollup', 'yes or no', <><code>false</code> when we couldn’t count that stretch. Treat it as unknown, not as zero messages.</>],
          ['liveChannels[].login', 'text', 'The channel’s name in its web address.'],
          ['liveChannels[].displayName', 'text', 'The name as the channel writes it. Twitch only.'],
          ['liveChannels[].streamId', 'text', 'Use it to ask for that stream. Twitch only.'],
          ['liveChannels[].category', 'text', 'The game or category. Twitch only.'],
          ['liveChannels[].viewers', 'number', 'Viewers at the last check. Twitch only.'],
          ['liveChannels[].chatPerMin', 'number', 'Messages a minute.'],
          ['liveChannels[].emotesPerMin', 'number', 'Emotes a minute.'],
          ['liveChannels[].platform', 'text', <><code>kick</code> on Kick channels. Left out on Twitch.</>],
          ['liveChannels[].partlyCounted', 'yes or no', <><code>true</code> on a Kick channel when some of its chat may be missing.</>],
          ['topEmotes[].name', 'text', 'What people type to use the emote.'],
          ['topEmotes[].provider', 'text', <><code>twitch</code>, <code>seventv</code>, <code>bttv</code> or <code>ffz</code>.</>],
          ['topEmotes[].count', 'number', 'Times it was used.'],
        ]} />
        <p>The answer has more fields than these. Ones not listed here can change without notice.</p>
        <Code title="Example answer, shortened" samples={[['JSON', HUB_ANSWER]]} />
      </section>

      <section aria-labelledby="stream">
        <h2 id="stream">One stream</h2>
        <p>Chat for one Twitch stream we tracked, live or finished. Each address takes Twitch’s number for the stream, which you get from <code>liveChannels[].streamId</code>.</p>
        <h3>Its busiest moments</h3>
        <Endpoint path="/v1/portal/analytics/streams/{streamId}/peaks" />
        <Names caption="What comes back: busiest moments" head="Field" rows={[
          ['peaks[].offsetSeconds', 'number', 'Seconds from the start of the stream.'],
          ['peaks[].chatCount', 'number', 'Messages in that minute.'],
          ['peaks[].emoteCount', 'number', 'Emotes in that minute.'],
          ['peaks[].topEmotes[].name', 'text', 'The emotes used most in it.'],
        ]} />
        <h3>Every minute</h3>
        <Endpoint path="/v1/portal/analytics/streams/{streamId}/minutes" />
        <Names caption="What comes back: every minute" head="Field" rows={[
          ['startedAt', 'time', 'When the stream started.'],
          ['minutes[].offsetSeconds', 'number', 'Seconds from the start of the stream.'],
          ['minutes[].chatCount', 'number', 'Messages in that minute.'],
          ['minutes[].chatMissing', 'yes or no', <><code>true</code> when we couldn’t count that minute. It has no <code>chatCount</code> then. Treat it as unknown, not as zero messages.</>],
          ['minutes[].totalEmoteCount', 'number', 'Emotes in that minute. Left out when it’s 0.'],
          ['minutes[].viewerAvg', 'number', 'Average viewers in that minute. 0 when we have no reading.'],
        ]} />
      </section>

      <section aria-labelledby="errors">
        <h2 id="errors">Errors</h2>
        <Names caption="Errors" head="Code" cols={['Meaning', 'What to do']} rows={[
          ['404', 'Not found', 'Check the stream’s number. We may not have tracked it.'],
          ['429', 'Too fast', <>Wait as many seconds as <code>Retry-After</code> says, then ask again.</>],
          ['503', 'Not ready', 'Try again in a minute.'],
        ]} />
      </section>

      <section aria-labelledby="limits">
        <h2 id="limits">Limits and fair use</h2>
        <p>Ask once a minute at most, and keep the answer until you ask again.</p>
        <ul>
          <li>Fine: your own scripts, charts and studies. Say the numbers come from StreamPulse.</li>
          <li>Not allowed: selling the data, passing it on as your own product, or calling it official Twitch data.</li>
        </ul>
        <p>The full rules are in the <Link to="/terms">Terms</Link>. There are no chat messages or viewer names in these answers.</p>
      </section>
    </HelpShell>
  )
}

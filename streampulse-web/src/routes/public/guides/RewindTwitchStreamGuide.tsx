import { Link } from 'react-router-dom'
import { GuideArticle } from './GuideArticle'
import { TwitchSource } from './TwitchSource'

export default function RewindTwitchStreamGuide() {
  return <GuideArticle of="rewind" updated={{ iso: '2026-12-29', label: 'December 29, 2026' }}
    sources={<><a href="https://link.twitch.tv/StreamRewind" rel="noopener noreferrer">Twitch’s Stream Rewind help</a> and <TwitchSource of="vod" /></>} next={['old', 'find']}
    answer={<>If the channel has <strong>Stream Rewind</strong>, drag the seek bar back on the live player. Subscribers and Turbo users get it first.</>}
    sections={[
      { id: 'rewind-live', title: 'Rewind on the live player', body: <>
        <ol>
          <li>Open the live stream.</li>
          <li>Drag the seek bar at the bottom of the player back. You can pause and resume too.</li>
          <li>No bar? Open the player’s settings cog and choose <strong>Show Seek Bar</strong>.</li>
        </ol>
      </> },
      { id: 'cant-rewind', title: 'Why you can’t rewind', body: <ul>
        <li>You aren’t subscribed to the channel. Twitch says it will come to everyone later.</li>
        <li>The channel isn’t an Affiliate or Partner.</li>
        <li>The streamer turned Stream Rewind off.</li>
        <li>The stream is in the DJ category, which doesn’t have it.</li>
      </ul> },
      { id: 'without-rewind', title: 'What to do instead', body: <p>Check the channel’s clips for the moment you missed. After the stream ends, look for the VOD under <strong>Videos</strong> on the channel page. <Link to="/guides/watch-old-twitch-streams">How to watch old streams</Link>.</p> },
      { id: 'find-it', title: 'Find what you missed', body: <p>You don’t have to scrub around. For the channels it tracks, StreamPulse lists the times chat reacted, so you know how far back to go. <Link to="/analytics">Look up a channel</Link>.</p> },
    ]} />
}

import { Link } from 'react-router-dom'
import { InstallCta } from '../../ui/components/InstallCta'
import { HELP_PATH } from '../../lib/externalLinks'
import { TimestampLinkBuilder } from './TimestampLinkBuilder'
import { HelpShell } from './guides/HelpShell'
import './growth-guides.css'

const SECTIONS = [
  { id: 'builder', label: 'Build a link' },
  { id: 'vod-retention', label: 'How long a VOD stays up' },
  { id: 'how-links-work', label: 'How the links work' },
  { id: 'which-time', label: 'Which time to enter' },
  { id: 'check-link', label: 'Check before you share' },
]

/**
 * The timestamp link builder, with the short guide to Twitch replay times
 * under it. The builder's old address (/tools/twitch-vod-timestamp-link)
 * opens this page.
 */
export default function TwitchVodTimestampsGuide() {
  return <HelpShell sections={SECTIONS}><article className="growth-guide vod-guide">
    <h1>Create a Twitch VOD timestamp link</h1>
    <p className="doc__lede">Add <code>?t=1h23m45s</code> after the video ID to start a Twitch replay at 1:23:45. Or paste your link below and enter the time shown in the player.</p>
    <div className="vod-guide__workspace">
      <div>
        <TimestampLinkBuilder />
        <h2 id="vod-retention">How long does a Twitch VOD stay up?</h2>
        <p>Usually 7 days. It’s 14 days for Affiliates and 60 for Partners, Prime and Turbo users. Twitch only saves the stream if past broadcasts were turned on before it started, and the streamer can delete or restrict the video sooner.</p>
        <p>Saving the link doesn’t save the video, and this builder doesn’t check that it still exists. If the video is gone, a link can’t bring it back. Ask the streamer if they kept a copy.</p>
        <p><a href="https://help.twitch.tv/s/article/video-on-demand" target="_blank" rel="noopener noreferrer">Twitch’s past broadcast rules</a></p>
      </div>
      <figure className="vod-example">
        <figcaption>Example timestamp</figcaption>
        <div className="vod-example__time">1:23:45</div>
        <svg className="vod-example__ruler" aria-hidden="true" viewBox="0 0 300 32" preserveAspectRatio="none" stroke="currentColor">
          {Array.from({ length: 31 }, (_, second) => (
            <line key={second} x1={second * 10} x2={second * 10} y1={second % 5 === 0 ? 12 : 22} y2={32} />
          ))}
          <line className="playhead" x1="150" x2="150" y1="0" y2="32" strokeWidth="3" />
        </svg>
        <div className="vod-example__axis" aria-hidden="true"><span>1:23:30</span><span>1:24:00</span></div>
        <code>twitch.tv/videos/<var>video-ID</var><strong>?t=1h23m45s</strong></code>
        <p>The link starts 1 hour, 23 minutes and 45 seconds into the replay.</p>
      </figure>
    </div>
    <h2 id="how-links-work">How Twitch timestamp links work</h2>
    <p>The builder keeps the video ID and one start time. Enter a new time to replace the one in your link, or leave the field blank to keep it. The builder removes other parameters and anything after <code>#</code>.</p>
    <p>Already watching the replay on Twitch? Its Share button has a <strong>Skip to</strong> option that shares the replay from the second you choose.</p>
    <h2 id="which-time">Which time to enter</h2>
    <p>Use the elapsed time in the Twitch player: 1:23:45 is one hour, 23 minutes and 45 seconds into that replay. A clock time such as “8:15 pm” doesn’t point to a place in a replay.</p>
    <p>Still looking for the right second? <Link to="/guides/find-twitch-moments">Find Twitch highlights using chat spikes</Link> or <Link to="/analytics">explore tracked channels in StreamPulse</Link>. When a moment has a replay button, use it. A stream’s time and its replay’s time can differ, and this builder doesn’t line them up.</p>
    <h2 id="check-link">Check a link before you share it</h2>
    <ol><li>Open the right broadcaster’s replay.</li><li>Check that the people you share it with can watch it.</li><li>Make sure the time is inside the replay.</li><li>Open the final link and watch a few seconds to confirm the scene.</li></ol>
    <p>For an editor, send a short note with the link. For example, “The comeback starts at 1:23:45. Keep the ten seconds before it for context.”</p>
    <div className="public-document__actions"><InstallCta className="btn btn-primary" /><a className="btn btn-secondary" href="#builder">Back to the link builder</a></div>
    <nav className="growth-guide__related" aria-label="Related guides and help"><Link to="/recaps">Browse Twitch stream recaps</Link><Link to={HELP_PATH}>Get help with StreamPulse</Link></nav>
    <p className="doc__meta">Last updated: December 25, 2026. Past broadcast rules checked December 25, 2026, and the sharing guide November 30, 2026. <a href="https://help.twitch.tv/s/article/how-to-share-a-stream" target="_blank" rel="noopener noreferrer">Twitch’s sharing guide</a> describes its “Skip to” option.</p>
  </article></HelpShell>
}

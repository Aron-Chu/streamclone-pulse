import { Link } from 'react-router-dom'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { InstallCta } from '../../ui/components/InstallCta'
import { HELP_PATH } from '../../lib/externalLinks'
import { TimestampLinkBuilder } from './TimestampLinkBuilder'
import './growth-guides.css'

/**
 * The timestamp link builder, with the short guide to Twitch replay times
 * under it. The builder's old address (/tools/twitch-vod-timestamp-link)
 * opens this page.
 */
export default function TwitchVodTimestampsGuide() {
  return <PublicLayout><article className="panel public-document growth-guide vod-guide">
    <h1>Create a Twitch VOD timestamp link</h1>
    <p className="vod-guide__intro">Paste a Twitch replay link and enter the time shown in the player. You’ll get a link that opens at that moment.</p>
    <div className="vod-guide__workspace">
      <TimestampLinkBuilder />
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
    <p className="vod-guide__note">Your link and time stay in this browser. Open the link on Twitch to check that the replay is available.</p>
    <h2>How to add a timestamp to a Twitch VOD URL</h2>
    <p>Add <code>?t=1h23m45s</code> to the end of the replay URL. If it already contains a query string, use <code>&amp;t=</code> instead. Replace any existing <code>t</code> value and keep the timestamp before any <code>#</code> fragment.</p>
    <p>Already watching the replay on Twitch? Its Share button has a <strong>Skip to</strong> option that shares the replay from the second you choose.</p>
    <h2>Which time to enter</h2>
    <p>Use the elapsed time in the Twitch player: 1:23:45 is one hour, 23 minutes and 45 seconds into that replay. A clock time such as “8:15 pm” doesn’t point to a place in a replay.</p>
    <p>Still looking for the right second? <Link to="/guides/find-twitch-moments">Find Twitch highlights using chat spikes</Link> or <Link to="/analytics">explore tracked channels in StreamPulse</Link>. When a moment has a replay button, use it. A stream’s time and its replay’s time can differ, and this builder doesn’t line them up.</p>
    <h2>Why a replay link can stop working</h2>
    <p>Twitch saves a replay only when the broadcaster has past broadcasts turned on. It keeps past broadcasts for:</p>
    <ul><li>7 days for most broadcasters.</li><li>14 days for Affiliates.</li><li>60 days for Partners, Prime and Turbo users.</li></ul>
    <p>The broadcaster can also delete a replay or limit who can watch it. <a href="https://help.twitch.tv/s/article/video-on-demand" target="_blank" rel="noopener noreferrer">Twitch’s on-demand content guide</a> has the current rules.</p>
    <h2>Check a link before you share it</h2>
    <ol><li>Open the right broadcaster’s replay.</li><li>Check that the people you share it with can watch it.</li><li>Make sure the time is inside the replay.</li><li>Open the final link and watch a few seconds to confirm the scene.</li></ol>
    <p>For an editor, send a short note with the link. For example, “The comeback starts at 1:23:45. Keep the ten seconds before it for context.”</p>
    <p>A saved link isn’t a backup of the video. StreamPulse shows chat reactions for the streams it tracks; it doesn’t restore deleted replays or analyze every past VOD.</p>
    <div className="public-document__actions"><InstallCta className="btn btn-primary" /><a className="btn btn-secondary" href="#builder">Back to the link builder</a></div>
    <nav className="growth-guide__related" aria-label="Related guides and help"><Link to="/recaps">Browse Twitch stream recaps</Link><Link to={HELP_PATH}>Get help with StreamPulse</Link></nav>
    <p className="growth-guide__source">Last updated: December 21, 2026. Twitch sources reviewed November 30, 2026. <a href="https://help.twitch.tv/s/article/how-to-share-a-stream" target="_blank" rel="noopener noreferrer">Twitch’s sharing guide</a> describes its “Skip to” option.</p>
  </article></PublicLayout>
}

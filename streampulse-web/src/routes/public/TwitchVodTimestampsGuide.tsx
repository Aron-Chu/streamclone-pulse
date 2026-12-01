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
  return <PublicLayout><article className="panel public-document growth-guide">
    <h1>Twitch VOD timestamp links</h1>
    <p>To link to a time in a Twitch replay, add <code>?t=</code> and the time to its URL. For example, <code>twitch.tv/videos/<var>video-ID</var>?t=1h23m45s</code> starts 1 hour, 23 minutes and 45 seconds in. If the URL already has a query string, use <code>&amp;t=</code> instead. If it already has a <code>t</code> parameter, replace its value. If the URL has a <code>#</code> followed by text, put the timestamp before the <code>#</code>.</p>
    <p>Paste the replay link and time below to build a link you can copy. The link and time stay in your browser. Check that the replay still exists before sharing.</p>
    <TimestampLinkBuilder />
    <p>Already watching the replay on Twitch? Its Share button has a <strong>Skip to</strong> option that shares the replay from the second you choose.</p>
    <h2>Which time to enter</h2>
    <p>Use the elapsed time in the Twitch player: 1:23:45 is one hour, 23 minutes and 45 seconds into that replay. A clock time such as “8:15 pm” doesn’t point to a place in a replay.</p>
    <p>Found the moment in StreamPulse? Use its replay button when it has one. A stream’s time and its replay’s time can differ, and this builder doesn’t line them up.</p>
    <h2>Why a replay link can stop working</h2>
    <p>Twitch saves a replay only when the broadcaster has past broadcasts turned on. It keeps past broadcasts for:</p>
    <ul><li>7 days for most broadcasters.</li><li>14 days for Affiliates.</li><li>60 days for Partners, Prime and Turbo users.</li></ul>
    <p>The broadcaster can also delete a replay or limit who can watch it. <a href="https://help.twitch.tv/s/article/video-on-demand" target="_blank" rel="noopener noreferrer">Twitch’s on-demand content guide</a> has the current rules.</p>
    <h2>Check a link before you share it</h2>
    <ol><li>Open the right broadcaster’s replay.</li><li>Check that the people you share it with can watch it.</li><li>Make sure the time is inside the replay.</li><li>Open the final link and watch a few seconds to confirm the scene.</li></ol>
    <p>A saved link isn’t a backup of the video. StreamPulse shows chat reactions for the streams it tracks; it doesn’t restore deleted replays or analyze every past VOD.</p>
    <div className="public-document__actions"><InstallCta className="btn btn-primary" /><Link className="btn btn-secondary" to="/analytics">Explore tracked channels</Link></div>
    <nav className="growth-guide__related" aria-label="Related guides and help"><Link to="/guides/find-twitch-moments">Find and bookmark tracked moments</Link><Link to={HELP_PATH}>Get help with StreamPulse</Link></nav>
    <p className="growth-guide__source">Twitch sources reviewed November 30, 2026. <a href="https://help.twitch.tv/s/article/how-to-share-a-stream" target="_blank" rel="noopener noreferrer">Twitch’s sharing guide</a> describes its “Skip to” option.</p>
  </article></PublicLayout>
}

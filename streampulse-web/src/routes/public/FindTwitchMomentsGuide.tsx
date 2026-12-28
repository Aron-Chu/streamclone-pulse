import { Link } from 'react-router-dom'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { InstallCta } from '../../ui/components/InstallCta'
import { StreamerChatStats } from '../../ui/components/StreamerChatStats'
import { SpikeFigure } from './SpikeFigure'
import './growth-guides.css'

export default function FindTwitchMomentsGuide() {
  return <PublicLayout><article className="panel public-document growth-guide moments-guide">
    <h1>Find Twitch VOD highlights with chat spikes</h1>
    <p className="moments-guide__intro">Look for a jump in messages or emotes, then watch a few seconds before the peak to see what happened.</p>
    <div className="moments-guide__example">
      <div>
        <h2>Where would you start watching?</h2>
        <ol>
          <li><strong>Find the spike.</strong> On December 17, 2026, xQc’s chat went from about 250 messages a minute to 899, about 1 hour 27 minutes in.</li>
          <li><strong>Check for gaps.</strong> A gap in the chart means nothing was measured there, so a bigger reaction could be missing.</li>
          <li><strong>Open the replay.</strong> Start about 15 seconds early to catch the lead-up. Replay times can be a few seconds off. If the replay is gone, the chart still shows when chat jumped, but there’s nothing left to watch or link to.</li>
          <li><strong>Share it.</strong> Put the video link and the time from the player into the <Link to="/guides/twitch-vod-timestamps">link builder</Link>.</li>
        </ol>
        <Link className="btn btn-primary" to="/analytics">Find a tracked channel</Link>
      </div>
      <SpikeFigure caption="xQc · December 17, 2026 (UTC)" note="The tall line marks the spike. The ruler shows stream time, not how busy chat was." />
    </div>
    <p>Use StreamPulse to shortlist reactions in streams it tracked. If you know the exact phrase or emote, search the VOD chat with a transcript tool. To cut a clip, open the replay in an editor. StreamPulse doesn’t edit clips automatically.</p>
    <p><Link to="/#demo">Watch the 20-second demo</Link> with a sample stream, or <Link to="/guides/twitch-vod-timestamps">create a timestamp link</Link> if you already know the time.</p>
    <nav className="public-toc" aria-label="On this page"><a href="#coverage-first">Which streams can I check?</a><a href="#data-details">Chat activity by the minute</a><a href="#review-moment">Highlights in a long VOD</a><a href="#save-context">Save a moment</a><a href="#chat-stats-questions">Common questions</a><a href="#streamer-chat-stats">Streamer chat stats</a></nav>
    <section id="coverage-first"><h2>Which Twitch streams can I check?</h2>
      <p>Open a Twitch channel or VOD with the StreamPulse extension installed, or look up a streamer in the <Link to="/analytics">public analytics Hub</Link>. Check which minutes StreamPulse tracked and when the counts last updated.</p>
      <p>Installing the extension won’t fill in streams we didn’t measure. You can still note times by hand while you watch a replay.</p>
    </section>
    <section id="data-details"><h2>How do I see Twitch chat activity minute by minute?</h2>
      <p>Choose Pulse beside Twitch chat on a tracked broadcast. Point to a minute on the chart to compare chat messages, emote uses and viewers. A gap means the measurement is missing. A recorded zero means the count was zero.</p>
      <p><strong>Messages and emotes.</strong> One person can send several messages, and a single message can contain several emotes. A high count can include repeats from the same viewer.</p>
      <p><strong>Reaction scores.</strong> StreamPulse ranks moments by measured chat activity. A high score tells you where to look. It can’t tell you how often viewers replayed that scene or how they felt about it.</p>
      <p><strong>Partial coverage.</strong> If only part of a stream was measured, the top reaction is the biggest one in that part. Its recap says how many minutes were measured.</p>
      <p>StreamPulse is independent of the creators, Twitch and 7TV.</p>
    </section>
    <section id="review-moment"><h2>How do I find highlights in a long Twitch VOD?</h2>
      <p>Open Past streams in Pulse and choose a tracked broadcast. Pick a peak in Top moments and check its timestamp and emotes. If a replay is linked, jump to the moment and start a few seconds earlier.</p>
      <p>Check that the replay matches the broadcast and the timing lines up. StreamPulse can show a measured peak even when the replay is pending or unavailable. It can’t restore an expired Twitch VOD.</p>
    </section>
    <section id="save-context"><h2>How do I save a moment?</h2>
      <p>Choose Save on the moment card to keep the timestamp in My Moments. In a normal window, you can save bookmarks locally without an account. If you’ve linked an account, bookmarks are stored with that account. Private windows keep no bookmarks.</p>
      <p>Keep the same browser profile. Bookmarks saved there don’t follow you to another device, and clearing browser data or uninstalling the extension can remove your saves.</p>
      <p>When sharing, prefer the verified replay link. If you already know the correct time in a Twitch VOD that’s still up, the <Link to="/guides/twitch-vod-timestamps">timestamp link builder</Link> makes a clean link. Sharing a link doesn’t save the video.</p>
      <p>StreamPulse finds the moment. You still need the right to use the clip.</p></section>
    <section id="chat-stats-questions"><h2>Twitch chat stats: common questions</h2>
      <h3>Can I see the most replayed parts of a Twitch VOD?</h3>
      <p>No. We count chat, not replays. A chat spike is a good place to look.</p>
      <h3>Do I need the extension to see streamer chat stats?</h3>
      <p>You can explore available measurements in the <Link to="/analytics">public analytics Hub</Link>. The free desktop extension adds the Pulse panel beside Twitch chat, so you can inspect reactions while watching.</p>
    </section>
    <StreamerChatStats />
    <div className="public-document__actions"><InstallCta className="btn btn-primary" /><Link className="btn btn-secondary" to="/help#install">Installation guide</Link></div>
    <nav className="growth-guide__related" aria-label="Related tools and guides"><Link to="/guides/twitch-vod-timestamps">Build a Twitch timestamp link</Link><Link to="/analytics">Explore tracked channels in Analytics</Link><Link to="/help">Get help with StreamPulse</Link></nav>
    <p className="growth-guide__source">Last updated: December 25, 2026.</p>
  </article></PublicLayout>
}

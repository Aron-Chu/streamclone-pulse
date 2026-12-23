import { Link } from 'react-router-dom'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { InstallCta } from '../../ui/components/InstallCta'
import { StreamerChatStats } from '../../ui/components/StreamerChatStats'
import './growth-guides.css'

export default function FindTwitchMomentsGuide() {
  return <PublicLayout><article className="panel public-document growth-guide moments-guide">
    <h1>Find Twitch VOD highlights with chat spikes</h1>
    <p className="moments-guide__intro">Look for a jump in messages or emotes, then watch a few seconds before the peak to see what sparked it.</p>
    <div className="moments-guide__example">
      <div>
        <h2>Where would you start watching?</h2>
        <p>On December 13, 2026, xQc’s chat used the FASTER emote 132 times in one minute. If the replay is available, start at 4:38:45 to catch the lead-up.</p>
        <Link className="btn btn-primary" to="/analytics">Find a tracked channel</Link>
      </div>
      <figure>
        <figcaption>xQc · December 13, 2026</figcaption>
        <strong>4:39:00</strong>
        <svg aria-hidden="true" viewBox="0 0 300 36" stroke="currentColor">
          {Array.from({ length: 31 }, (_, i) => <line key={i} x1={i * 10} x2={i * 10} y1={i % 5 ? 26 : 16} y2="36" />)}
          <line x1="150" x2="150" y2="36" strokeWidth="3" />
        </svg>
        <div><span>4:38:45</span><span>4:39:15</span></div>
        <p>132 uses of FASTER in one minute</p>
      </figure>
    </div>
    <p>Use StreamPulse to shortlist reactions in streams it tracked. If you know the exact phrase or emote, search the VOD chat with a transcript tool. To cut a clip, open the replay in an editor. StreamPulse doesn’t edit clips automatically.</p>
    <p><Link to="/#demo">Try the interactive demo</Link> with a sample stream, or <Link to="/guides/twitch-vod-timestamps">create a timestamp link</Link> if you already know the time.</p>
    <nav className="public-toc" aria-label="On this page"><a href="#coverage-first">Check coverage</a><a href="#data-details">What the numbers mean</a><a href="#review-moment">Review a moment</a><a href="#save-context">Save context</a><a href="#editor-workflow">Editor workflow</a><a href="#chat-stats-questions">Common questions</a><a href="#streamer-chat-stats">Streamer chat stats</a></nav>
    <section id="coverage-first"><h2>Which Twitch streams can I check?</h2>
      <p>Open a Twitch channel or VOD with the StreamPulse extension installed, or look up a streamer in the <Link to="/analytics">public analytics Hub</Link>. Check which minutes StreamPulse tracked and when the counts last updated.</p>
      <p>Installing the extension does not reconstruct missing history. If a stream has no measurements, you can still note timestamps manually while watching an available replay.</p>
    </section>
    <section id="data-details"><h2>How do I see Twitch chat activity minute by minute?</h2>
      <p>Choose Pulse beside Twitch chat on a tracked broadcast. Point to a minute on the chart to compare chat messages, emote uses and viewers. A gap means the measurement is missing. A recorded zero means the count was zero.</p>
      <p><strong>Messages and emotes.</strong> One person can send several messages, and a single message can contain several emotes. The 132 uses of FASTER around 4:39:00 in the example above could include repeats from the same viewer.</p>
      <p><strong>Reaction scores.</strong> StreamPulse ranks moments by measured chat activity. A high score tells you where to look. It can’t tell you how often viewers replayed that scene or how they felt about it.</p>
      <p><strong>Partial coverage.</strong> A partial recap of IShowSpeed’s December 2, 2026 stream shows a chat peak about five minutes in. A bigger reaction could have happened outside the measured window.</p>
      <p>StreamPulse is independent of the creators, Twitch and 7TV.</p>
    </section>
    <section id="review-moment"><h2>How do I find highlights in a long Twitch VOD?</h2>
      <p>Open Past streams in Pulse and choose a tracked broadcast. Pick a peak in Top moments and check its timestamp and emotes. If a replay is linked, jump to the moment and start a few seconds earlier. You might catch the setup for a joke, a surprising play or a raid.</p>
      <p>Check that the replay matches the broadcast and the timing lines up. StreamPulse can show a measured peak even when the replay is pending or unavailable. It can’t restore an expired Twitch VOD.</p>
    </section>
    <section id="save-context"><h2>How do I save a moment?</h2>
      <p>Choose Save on the moment card to keep the timestamp in My Moments. In a normal window, you can save bookmarks locally without an account. If you’ve linked an account, bookmarks are stored with that account. Private windows keep no bookmarks.</p>
      <p>Keep the same browser profile. Local storage is not a cross-device backup, and clearing browser data or uninstalling the extension can remove your saves.</p>
      <p>When sharing, prefer the verified replay link. If you already know the correct time in an accessible Twitch VOD, the <Link to="/guides/twitch-vod-timestamps">timestamp link builder</Link> makes a clean link without uploading your input. Sharing a link does not preserve the video itself.</p></section>
    <section id="editor-workflow"><h2>A practical editor or moderator pass</h2>
      <ol><li>Confirm the broadcast and measured window before selecting peaks.</li><li>Review a small shortlist of reactions in context instead of treating every spike as a finished highlight.</li><li>Write a brief human note for each useful moment: what happened and how much context it needs.</li><li>Test each replay link with the permissions your audience will have.</li><li>Recheck the link before publishing a timestamp thread or handing it to an editor.</li></ol>
      <p>StreamPulse helps with discovery and review. This workflow does not create an edited video, grant media rights, or bypass subscriber-only access.</p></section>
    <section id="chat-stats-questions"><h2>Twitch chat stats: common questions</h2>
      <h3>Can I see the most replayed parts of a Twitch VOD?</h3>
      <p>StreamPulse measures chat and emote activity rather than video playback counts. Reaction peaks can suggest moments worth reviewing, but they do not establish how often that part of a VOD was replayed.</p>
      <h3>Do I need the extension to see streamer chat stats?</h3>
      <p>You can explore available measurements in the <Link to="/analytics">public analytics Hub</Link>. The free desktop extension adds the Pulse panel beside Twitch chat, so you can inspect reactions while watching.</p>
      <h3>Is the full chat history available for every streamer?</h3>
      <p>History depends on which broadcasts and minutes StreamPulse measured. Coverage and gaps are shown with the data. A listed channel does not mean that every past stream was collected or that an accessible replay still exists.</p>
    </section>
    <StreamerChatStats />
    <div className="public-document__actions"><InstallCta className="btn btn-primary" /><Link className="btn btn-secondary" to="/help#install">Installation guide</Link></div>
    <nav className="growth-guide__related" aria-label="Related tools and guides"><Link to="/guides/twitch-vod-timestamps">Build a Twitch timestamp link</Link><Link to="/analytics">Explore tracked channels in Analytics</Link><Link to="/help">Get help with StreamPulse</Link></nav>
    <p className="growth-guide__source">Last updated: December 21, 2026.</p>
  </article></PublicLayout>
}

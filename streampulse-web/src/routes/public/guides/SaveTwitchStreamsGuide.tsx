import { Link } from 'react-router-dom'
import { ClickPath, GuideArticle } from './GuideArticle'
import { KeepTimes } from './KeepTimes'
import { TwitchSource } from './TwitchSource'

export default function SaveTwitchStreamsGuide() {
  return <GuideArticle of="save" updated={{ iso: '2026-12-29', label: 'December 29, 2026' }} sources={<TwitchSource of="vod" />} next={['find', 'link']}
    answer={<>Turn on <strong>Store past broadcasts</strong> before you go live. Twitch keeps each stream for 7 to 60 days, so download the ones you want to keep.</>}
    sections={[
      { id: 'turn-on-vods', title: 'Turn on VODs', body: <>
        <ol>
          <li>In a browser, open <ClickPath steps={['Creator Dashboard', 'Settings', 'Stream', 'VOD Settings']} />. The Twitch app doesn’t have this setting.</li>
          <li>Turn on <strong>Store past broadcasts</strong>.</li>
        </ol>
        <p>Do it before the stream starts. Twitch can’t recover a broadcast it didn’t save.</p>
      </> },
      { id: 'how-long', title: 'How long Twitch keeps a VOD', body: <>
        <KeepTimes />
        <p>The 2K or vertical copy goes after 7 days. The 1080p or horizontal copy stays for the rest of your time.</p>
      </> },
      { id: 'keep-for-good', title: 'Keep a VOD for good', body: <>
        <p><strong>Download it.</strong> In Video Producer, open the three dots beside the video and choose <strong>Download</strong>. It’s one video at a time, and any audio Twitch muted stays muted.</p>
        <p><strong>Send it to YouTube.</strong> Connect YouTube on Twitch’s Connections page, then choose <strong>Export</strong> in Video Producer. For videos over 15 minutes, verify your YouTube account first.</p>
        <p><strong>Cut a Highlight.</strong> Highlights don’t expire, but Highlights and Uploads share a 100-hour limit. Unpublished ones count too.</p>
      </> },
      { id: 'best-parts', title: 'Save the best parts first', body: <p>Long stream? Start where chat jumped. StreamPulse marks those minutes for the channels it tracks. <Link to="/guides/find-twitch-moments">Find highlights with chat spikes</Link>.</p> },
      { id: 'not-showing', title: 'Why your VODs aren’t showing', body: <ul>
        <li><strong>Store past broadcasts</strong> was off when the stream started.</li>
        <li>The VOD is past its 7, 14 or 60 days.</li>
        <li><strong>Always publish VODs</strong> is off, so the video is saved but hidden. Publish it in Video Producer. Twitch can turn this off after three copyrighted-audio detections in 24 hours.</li>
      </ul> },
    ]} />
}

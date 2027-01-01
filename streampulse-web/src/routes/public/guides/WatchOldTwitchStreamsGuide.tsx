import { Link } from 'react-router-dom'
import { GuideArticle } from './GuideArticle'
import { ChatSpikeFigure } from './ChatSpikeFigure'
import { KeepTimes } from './KeepTimes'
import { TwitchSource } from './TwitchSource'

export default function WatchOldTwitchStreamsGuide() {
  return <GuideArticle of="old" updated={{ iso: '2026-12-29', label: 'December 29, 2026' }} sources={<TwitchSource of="vod" />} next={['chat', 'link']}
    answer={<>Open the channel and choose <strong>Videos</strong>. Past streams are called VODs, and most are gone after 7 to 60 days.</>}
    sections={[
      { id: 'what-is-a-vod', title: 'What is a VOD on Twitch?', body: <p>VOD means video on demand. On Twitch it’s the recording of a finished stream. Twitch also calls it a past broadcast.</p> },
      { id: 'find-a-past-stream', title: 'Find a past stream', body: <>
        <ol>
          <li>Open the streamer’s channel page.</li>
          <li>Choose <strong>Videos</strong>.</li>
          <li>Pick past or recent broadcasts to leave out clips and highlights.</li>
        </ol>
        <p>Nothing there? The streamer may not save streams, or may have deleted them. Affiliates and Partners can also keep past streams for subscribers. Clips stay open to everyone.</p>
      </> },
      { id: 'how-long', title: 'How long old streams stay up', body: <>
        <KeepTimes />
        <p>A streamer can delete one sooner. Streaming yourself? <Link to="/guides/save-twitch-streams">Save your streams</Link>.</p>
      </> },
      { id: 'deleted-vods', title: 'Can you watch a deleted VOD?', body: <p>Not on Twitch. It lists no way to get one back. Look for the streamer’s YouTube channel, check their clips, or ask them.</p> },
      { id: 'good-part', title: 'Skip to the good part', body: <>
        <p>Six hours is a lot. StreamPulse shows when chat reacted in the streams it tracks, so you can start there while the VOD is still up.</p>
        <ChatSpikeFigure />
        <p><Link to="/recaps">See more Twitch chat recaps</Link></p>
      </> },
    ]} />
}

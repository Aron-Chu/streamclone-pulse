import { Link } from 'react-router-dom'
import { ClickPath, GuideArticle } from './GuideArticle'
import { ChatSpikeFigure } from './ChatSpikeFigure'
import { TwitchSource } from './TwitchSource'

export default function TwitchChatHistoryGuide() {
  return <GuideArticle of="chat" updated={{ iso: '2026-12-29', label: 'December 29, 2026' }} sources={<><TwitchSource of="vod" /> and <TwitchSource of="data" /></>} next={['old', 'find']}
    answer={<>Play the VOD on a computer. <strong>Chat Replay</strong> shows the old chat beside the video.</>}
    sections={[
      { id: 'chat-replay', title: 'Replay chat with a VOD', body: <>
        <ol>
          <li>Open the channel and choose <strong>Videos</strong>.</li>
          <li>Play the stream you want.</li>
          <li>Read along in Chat Replay. You can’t send messages there.</li>
        </ol>
        <p>No VOD? <Link to="/guides/watch-old-twitch-streams">See why a stream may be missing</Link>.</p>
      </> },
      { id: 'your-messages', title: 'Find your own old messages', body: <>
        <ol>
          <li>On a computer, open <ClickPath steps={['Settings', 'Security and Privacy', 'Download Your Data']} /> on Twitch.</li>
          <li>Choose <strong>Request a Copy of Your Data</strong>.</li>
        </ol>
        <p>Twitch gets it ready within 14 days. It includes the chat messages you sent.</p>
      </> },
      { id: 'mods', title: 'See a viewer’s messages as a mod', body: <p>Click the viewer’s name in chat. Their Viewer Card shows what they said in that channel, up to 3.5 years back, unless the streamer turned that off.</p> },
      { id: 'busiest', title: 'See when chat blew up', body: <>
        <p>StreamPulse counts messages and emotes each minute. It never shows what people said or who said it.</p>
        <ChatSpikeFigure />
      </> },
    ]} />
}

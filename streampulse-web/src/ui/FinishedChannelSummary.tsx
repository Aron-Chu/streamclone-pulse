import type { FinishedChannelStats } from '../lib/channelStats.mjs'

const utc = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' })
function atMinute(start: string, offset: number) {
  const date = new Date(Date.parse(start) + offset * 1000)
  return <time dateTime={date.toISOString()}>{utc.format(date)} UTC</time>
}
function offsetLabel(offset: number) {
  return [Math.floor(offset / 3600), Math.floor(offset / 60) % 60, offset % 60]
    .map((part, index) => index ? String(part).padStart(2, '0') : String(part)).join(':')
}

export function FinishedChannelSummary({ heading, stats }: { heading: string; stats: FinishedChannelStats }) {
  return <article className="public-document panel" data-recap-summary>
    <nav className="muted public-document__back" aria-label="Breadcrumb"><a href="/analytics">Twitch analytics</a> › {stats.login}</nav>
    <h1>{heading}</h1>
    <p>Latest qualifying finished broadcast · Started {atMinute(stats.startedAt, 0)}.</p>
    <dl className="channel-stats-metrics">
      <div><dt>Chat messages</dt><dd>{stats.messages.toLocaleString('en-US')}</dd></div>
      <div><dt>Peak messages per minute</dt><dd>{stats.peak.toLocaleString('en-US')}</dd></div>
      <div><dt>Measured minutes</dt><dd>{stats.measured.toLocaleString('en-US')}</dd></div>
    </dl>
    <p><a href={`/analytics/${stats.login}/${stats.streamId}`}>Explore this broadcast’s timeline</a></p>
    <h2>Coverage</h2>
    <p>The first measured minute began {atMinute(stats.startedAt, stats.firstOffset)} and the last began {atMinute(stats.startedAt, stats.lastOffset)}. Totals include only measured minutes. This page updates when another finished broadcast has enough verified data.</p>
    <h2>Top chat reactions</h2>
    <ol>{stats.moments.map(m => <li key={m.offsetSeconds} id={`moment-${m.offsetSeconds}`}>
      {offsetLabel(m.offsetSeconds)} into the broadcast · {m.chatCount.toLocaleString('en-US')} chat messages and {m.emoteCount.toLocaleString('en-US')} emote uses in that minute
    </li>)}</ol>
    <h2>Most-used emotes in the measured data</h2>
    <p>{stats.emoteUses.toLocaleString('en-US')} emote uses recorded.</p>
    <ul>{stats.topEmotes.map((e, i) => <li key={i}>{e.code} · {e.count.toLocaleString('en-US')} uses</li>)}</ul>
    <p><a href="/help#install">Get StreamPulse for tracked Twitch streams</a> · <a href="/analytics">Explore tracked channels</a></p>
  </article>
}

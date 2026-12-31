import { useState } from 'react'
import { Play } from 'lucide-react'
import list from '../../generated/recap-page-list.json'
import { useLocalDay } from '../../lib/localDay'
import { DATA_PAGE_LINKS as across } from '../../lib/dataPageLinks'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { formatStreamOffset as clock } from '../../lib/formatStreamOffset'
import { twitchProfileImageRendition } from '../../lib/twitchProfileImage'
import { useMomentProfiles } from '../../hooks/useMomentProfiles'
import { Link } from 'react-router-dom'
import { guide } from './guides/guideList'
import './recaps.css'

/** One reviewed page, as scripts/recap-pilot.mjs recapIndex writes it at build time. */
type RecapEntry = {
  path: string; heading: string; tone: string
  kind: 'channel' | 'stream'; login: string; name: string
  startedAt: string
  strip: { lengthSeconds: number; recordedSeconds: number | null }
  moments: { offsetSeconds: number }[]
  avatarUrl?: string
  /** The emote on its poster: from the minute that stood out most, or from the whole stream where that is all we kept. */
  cover?: { code: string; imageUrl: string; of: 'minute' | 'stream' }
  replay?: { url: string; vodSeconds: number }
}

// Nearest minute, the convention the recap pages use (shortDuration in scripts/recap-pilot.mjs).
function span(seconds: number) {
  const total = Math.round(seconds / 60)
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}
/** Whose stream it was. A channel can be named unlike its streamer (zackrawrr is Asmongold), and a recap's heading has the name people know. */
const streamer = (recap: RecapEntry) => recap.kind === 'stream' ? recap.heading.match(/^(.+?)(?::| Twitch )/)?.[1] ?? recap.name : recap.name
function initials(name: string) {
  const capitals = name.replace(/[^A-Z]/g, '')
  return capitals.length >= 2 ? capitals.slice(0, 2) : name.slice(0, 2).toUpperCase()
}

const NUMBERS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

// The ones you can still watch lead, then the newest.
const recaps = [...(list as RecapEntry[])].sort((a, b) => Number(Boolean(b.replay)) - Number(Boolean(a.replay)) || Date.parse(b.startedAt) - Date.parse(a.startedAt))
const faces = recaps.map((recap) => ({ login: recap.login, profileImageUrl: recap.avatarUrl }))

function Face({ name, src, className }: { name: string; src?: string; className: string }) {
  const [failed, setFailed] = useState<string>()
  return src && failed !== src
    ? <img className={className} src={twitchProfileImageRendition(src, 70)} alt="" width="36" height="36" decoding="async" onError={() => setFailed(src)} />
    : <span className={className} aria-hidden="true">{initials(name)}</span>
}

/** One stream: the emote chat used, the time it stood out most, whose it was. The poster opens the recap; Watch opens Twitch. */
function Poster({ recap, face }: { recap: RecapEntry; face?: string }) {
  const [emoteFailed, setEmoteFailed] = useState(false)
  const name = streamer(recap)
  const top = recap.moments[0]
  const date = useLocalDay()(recap.startedAt)
  return <li className="recap-poster">
    <div className="recap-poster__art" style={{ background: recap.tone }}>
      {recap.cover && !emoteFailed
        ? <img className="recap-poster__emote" loading="lazy" src={recap.cover.imageUrl} alt={`${recap.cover.code} emote`} width="112" height="112" decoding="async" onError={() => setEmoteFailed(true)} />
        : <span className="recap-poster__initials" aria-hidden="true">{initials(name)}</span>}
      {top && <span className="recap-poster__time"><span className="sr-only">Top moment at </span>{clock(top.offsetSeconds)}</span>}
    </div>
    <div className="recap-poster__who">
      <Face className="recap-poster__face" name={name} src={face} />
      <div>
        {/* A plain anchor, a full page load: the reviewed summary ships only in the recap's own document. */}
        <h2><a href={recap.path}>{name}<span className="sr-only"> Twitch chat recap, {date}</span></a></h2>
        <p><time dateTime={recap.startedAt}>{date}</time> · {span(recap.strip.recordedSeconds ?? recap.strip.lengthSeconds)}</p>
      </div>
    </div>
    {recap.replay && <a className="recap-poster__watch" href={recap.replay.url} rel="noopener noreferrer" aria-label={`Watch ${name} on Twitch at ${clock(recap.replay.vodSeconds)}`}><Play aria-hidden="true" /><span aria-hidden="true">Watch</span></a>}
  </li>
}

/** Every reviewed page in content/recap-pilot.json as a poster (board one-site-board-20261229, pick 9: Posters). */
export default function Recaps() {
  const named = useMomentProfiles(faces)
  const watchable = recaps.filter((recap) => recap.replay).length
  return <PublicLayout><article className="public-document recaps-page">
    <h1>Twitch chat recaps</h1>
    {recaps.length === 0 ? <p className="page-lede">No reviewed recaps yet.</p> : <>
      <p className="page-lede">When chat reacted hardest in each stream.{watchable > 0 ? ` ${NUMBERS[watchable] ?? watchable} ${watchable === 1 ? 'is' : 'are'} still up to watch.` : ''}</p>
      <ul className="recap-posters">{recaps.map((recap, index) => <Poster key={recap.path} recap={recap} face={named[index].profileImageUrl} />)}</ul>

      {across.length > 0 && <section aria-labelledby="recaps-across">
        <h2 id="recaps-across">Across 25 big chats</h2>
        <ul className="recaps-across">{across.map((page) => <li key={page.path}><a href={page.path}>{page.heading}</a><span>{page.description}</span></li>)}</ul>
      </section>}

      <section className="recaps-how" aria-labelledby="recaps-method">
        <h2 id="recaps-method">How we count</h2>
        <div>
          <p>We count messages and emotes each minute. We never quote chat. The time on a poster is the minute that stood out most from the rest of that stream, so it isn’t always the busiest one.</p>
          <p>Each picture is one of chat’s most used emotes, from that minute where we kept it and from the whole stream where we didn’t. Minutes we missed are left out, not counted as quiet.</p>
          <p>A person checks every recap before it goes up. Twitch or the streamer can remove a replay at any time.</p>
        </div>
      </section>
    </>}
    <section aria-labelledby="recaps-next"><h2 id="recaps-next">Next</h2><ul className="recaps-across">{[guide('old'), guide('find')].map((entry) => <li key={entry.key}><Link to={entry.path}>{entry.title}</Link><span>{entry.blurb}</span></li>)}</ul></section>
  </article></PublicLayout>
}

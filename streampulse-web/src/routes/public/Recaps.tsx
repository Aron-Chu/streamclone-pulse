import { useState } from 'react'
import { Play } from 'lucide-react'
import { useLocalDay } from '../../lib/localDay'
import { DATA_PAGE_LINKS as across } from '../../lib/dataPageLinks'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { Face, RECAPS, initials, newestFirst, span, streamer, type RecapEntry } from '../../ui/components/recaps/recapParts'
import { formatStreamOffset as clock } from '../../lib/formatStreamOffset'
import { useMomentProfiles } from '../../hooks/useMomentProfiles'
import { Link } from 'react-router-dom'
import { guide } from './guides/guideList'
import './recaps.css'

const NUMBERS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

// The ones you can still watch lead, then the newest.
const recaps = [...RECAPS].sort((a, b) => Number(Boolean(b.replay)) - Number(Boolean(a.replay)) || newestFirst(a, b))
const faces = recaps.map((recap) => ({ login: recap.login, profileImageUrl: recap.avatarUrl }))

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

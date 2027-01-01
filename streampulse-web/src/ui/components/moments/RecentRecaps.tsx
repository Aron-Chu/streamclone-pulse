/** Fills the space on Moments while its past days are away (pick 4A, 31 Dec): the newest reviewed recap of up to four streamers. */
import type { ReactNode } from 'react'
import { useMomentProfiles } from '../../../hooks/useMomentProfiles'
import { formatStreamOffset } from '../../../lib/formatStreamOffset'
import { localDay } from '../../../lib/localDay'
import { Face, RECAPS, RecapPicture, newestFirst, span, streamer, type RecapEntry } from '../recaps/recapParts'
import './recent-recaps.css'

const picks = [...RECAPS].sort(newestFirst).filter((recap, at, all) => all.findIndex(other => other.login === recap.login) === at).slice(0, 4)
const faces = picks.map(recap => ({ login: recap.login, profileImageUrl: recap.avatarUrl }))

function Card({ recap, face }: { recap: RecapEntry; face?: string }) {
  const name = streamer(recap)
  const top = recap.moments[0]
  const day = localDay(recap.startedAt, false)
  return <li className="mr-rr-card">
    <div className="mr-rr-art" style={{ background: recap.tone }}>
      <RecapPicture recap={recap} name={name} />
      {top ? <span className="mr-rr-time"><span className="mr-sr">Top moment at </span>{formatStreamOffset(top.offsetSeconds)}</span> : null}
    </div>
    <div className="mr-rr-who">
      <Face className="mr-rr-face" name={name} src={face} />
      <div>
        {/* A plain anchor, a full page load: the reviewed summary ships only in the recap's own document. */}
        <h3><a href={recap.path}>{name}<span className="mr-sr"> chat recap, {day}</span></a></h3>
        <p><time dateTime={recap.startedAt}>{day}</time>, {span(recap.strip.recordedSeconds ?? recap.strip.lengthSeconds)}</p>
      </div>
    </div>
  </li>
}

/** `lead` says why the row is here; `fallback` is the plain line shown when no recap is left to offer. */
export function RecentRecaps({ lead, fallback }: { lead?: string; fallback: ReactNode }) {
  const named = useMomentProfiles(faces)
  if (!picks.length) return <>{fallback}</>
  return <section className="mr-day mr-rr" aria-labelledby="mr-rr-title">
    <div className="mr-head">
      <h2 id="mr-rr-title">Recent recaps</h2>
      <p className="mr-meta" role="status">{lead ? `${lead} ` : ''}These streams are ready to read.</p>
    </div>
    <ul className="mr-rr-row">{picks.map((recap, at) => <Card key={recap.path} recap={recap} face={named[at].profileImageUrl} />)}</ul>
  </section>
}

/**
 * The dated ranking on the Emotes page: the week's most used emotes in the served HTML, above the live
 * map. scripts/emote-snapshot.mjs writes the copy it reads, or null when there is no fresh one to show.
 * The numbers are a saved count, so the date is always beside them and an old copy says how old it is.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import generated from '../../../../generated/emote-snapshot.json'
import { sanitizeEmoteImageUrl } from '../../../../lib/emoteAssetUrl'
import { emoteInitials } from './hubV5EmoteTrendModel'
import './hub-v5-emotes-ranking.css'

type Provider = 'twitch' | 'seventv' | 'ffz' | 'bttv'
export type RankedEmote = {
  code: string
  provider: Provider
  uses: number
  channels: number
  previousRank: number | null
  imageUrl?: string
  meaning?: { text: string; sourceUrl: string }
  topChannel?: { name: string; path: string; uses: number }
}
export type EmoteSnapshot = {
  takenAt: string
  windowDays: number
  channels: number
  emotes: RankedEmote[]
  moments: { code: string; provider: Provider; name: string; path: string; at: string; offsetSeconds: number; uses: number }[]
  localOnly?: boolean
}
export const EMOTE_SNAPSHOT = generated as EmoteSnapshot | null

const NAMES: Record<Provider, string> = { twitch: 'Twitch', seventv: '7TV', ffz: 'FFZ', bttv: 'BTTV' }
/** From this share of an emote's uses, it is one chat's emote rather than everyone's. */
const ONE_CHAT_SHARE = 0.5
const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const n = (value: number) => value.toLocaleString('en-US')
const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`
const takenWords = (iso: string) => `${DATE.format(new Date(iso))}, ${iso.slice(11, 16)} UTC`
const clock = (seconds: number) => `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

export function emoteSpread(emotes: RankedEmote[], channels: number) {
  const share = (emote: RankedEmote) => (emote.topChannel ? emote.topChannel.uses / emote.uses : 0)
  return {
    everywhere: emotes.filter((emote) => share(emote) < ONE_CHAT_SHARE).sort((a, b) => b.channels - a.channels).slice(0, 5)
      .map((emote) => ({ emote, words: `in ${percent(emote.channels, channels)} of chats` })),
    oneChat: emotes.filter((emote) => share(emote) >= ONE_CHAT_SHARE).sort((a, b) => share(b) - share(a)).slice(0, 5)
      .map((emote) => ({ emote, words: `${percent(emote.topChannel!.uses, emote.uses)} of uses in ` })),
  }
}

function Picture({ emote, size }: { emote: RankedEmote; size: number }) {
  const [failed, setFailed] = useState(false)
  const src = emote.imageUrl ? sanitizeEmoteImageUrl(emote.imageUrl) : ''
  return (
    <span className="hv5-rk-pic" data-field={emote.provider} style={{ width: size, height: size }} aria-hidden="true">
      {src && !failed
        ? <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setFailed(true)} />
        : emoteInitials(emote.code)}
    </span>
  )
}

function Change({ rank, previous }: { rank: number; previous: number | null }) {
  if (previous == null) return <span className="hv5-rk-new">New</span>
  const moved = previous - rank
  if (moved === 0) return <span className="hv5-rk-same">No change</span>
  return <span className={moved > 0 ? 'hv5-rk-up' : 'hv5-rk-down'}>{moved > 0 ? `Up ${moved}` : `Down ${-moved}`}</span>
}

/** How long ago the numbers were saved, once the page is open: a served page can outlive its two days. */
function useSnapshotAgeDays(takenAt: string): number {
  const [days, setDays] = useState(0)
  useEffect(() => setDays(Math.floor((Date.now() - Date.parse(takenAt)) / 86_400_000)), [takenAt])
  return days
}

export function HubV5EmoteRankingLead({ snapshot }: { snapshot: EmoteSnapshot }) {
  const days = useSnapshotAgeDays(snapshot.takenAt)
  const first = snapshot.emotes[0]
  return (
    <>
      {snapshot.localOnly ? <p className="hv5-rk-local"><strong>Local draft, not published.</strong> The ranking’s numbers are made up.</p> : null}
      <p className="hv5-rk-answer">
        <strong>{first.code}</strong> led in the last {snapshot.windowDays} days: {n(first.uses)} uses across {n(first.channels)} channels.
      </p>
      <p className="hv5-emp-scope">
        Counted <time dateTime={snapshot.takenAt}>{takenWords(snapshot.takenAt)}</time>{days > 2 ? `, ${days} days ago` : ''}, from {n(snapshot.channels)} channels we track
      </p>
    </>
  )
}

export function HubV5EmoteRanking({ snapshot }: { snapshot: EmoteSnapshot }) {
  const { everywhere, oneChat } = emoteSpread(snapshot.emotes, snapshot.channels)
  const most = snapshot.emotes[0].uses
  return (
    <div className="hv5-rk">
      <section aria-labelledby="hv5-rk-h">
        <h2 id="hv5-rk-h">Top {snapshot.emotes.length}, last {snapshot.windowDays} days</h2>
        <table className="hv5-rk-table">
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Emote</th>
              <th scope="col">Uses</th>
              <th scope="col">Channels</th>
              <th scope="col">Since last week</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.emotes.map((emote, index) => (
              <tr key={`${emote.provider}:${emote.code}`}>
                <td className="hv5-rk-rank">{index + 1}</td>
                <th scope="row">
                  <span className="hv5-rk-emote">
                    <Picture emote={emote} size={32} />
                    <span className="hv5-rk-name">
                      <span className="hv5-rk-code">{emote.code} <span className="hv5-rk-by">{NAMES[emote.provider]}</span></span>
                      {emote.meaning ? <span className="hv5-rk-means">{emote.meaning.text} <a href={emote.meaning.sourceUrl} rel="noopener noreferrer" aria-label={`Source for ${emote.code}`}>Source</a></span> : null}
                    </span>
                  </span>
                </th>
                <td className="hv5-rk-uses">
                  <span>{n(emote.uses)}</span>
                  <span className="hv5-rk-bar" aria-hidden="true"><i style={{ width: `${Math.max(1, (emote.uses / most) * 100)}%` }} /></span>
                </td>
                <td className="hv5-rk-channels">{n(emote.channels)}<span className="hv5-rk-unit"> {emote.channels === 1 ? 'channel' : 'channels'}</span></td>
                <td className="hv5-rk-change"><Change rank={index + 1} previous={emote.previousRank} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="hv5-rk-side">
        {everywhere.length > 0 ? (
          <section aria-labelledby="hv5-rk-all">
            <h2 id="hv5-rk-all">Used everywhere</h2>
            <ul>{everywhere.map(({ emote, words }) => <li key={`${emote.provider}:${emote.code}`}><Picture emote={emote} size={24} /><span><strong>{emote.code}</strong> {words}</span></li>)}</ul>
          </section>
        ) : null}
        {oneChat.length > 0 ? (
          <section aria-labelledby="hv5-rk-one">
            <h2 id="hv5-rk-one">Mostly one big chat</h2>
            <ul>{oneChat.map(({ emote, words }) => <li key={`${emote.provider}:${emote.code}`}><Picture emote={emote} size={24} /><span><strong>{emote.code}</strong> {words}<Link to={emote.topChannel!.path}>{emote.topChannel!.name}</Link></span></li>)}</ul>
          </section>
        ) : null}
        {snapshot.moments.length > 0 ? (
          <section aria-labelledby="hv5-rk-off">
            <h2 id="hv5-rk-off">Where they took off</h2>
            <ul>{snapshot.moments.map((moment) => (
              <li key={`${moment.path}:${moment.offsetSeconds}`}>
                <Picture emote={snapshot.emotes.find((emote) => emote.code === moment.code && emote.provider === moment.provider)!} size={24} />
                <span><strong>{moment.code}</strong> {n(moment.uses)} times in one minute, <Link to={moment.path}>{clock(moment.offsetSeconds)} into {moment.name}’s stream</Link> on {DATE.format(new Date(moment.at))}</span>
              </li>
            ))}</ul>
          </section>
        ) : null}
        <section aria-labelledby="hv5-rk-how">
          <h2 id="hv5-rk-how">How we count</h2>
          <p>Every time an emote appears in a message counts as one use. We count the live channels we track, not all of Twitch. An emote with the same name on two services is listed twice.</p>
        </section>
      </div>
    </div>
  )
}

import { useState } from 'react'
import list from '../../../generated/recap-page-list.json'
import { twitchProfileImageRendition } from '../../../lib/twitchProfileImage'
import './recap-picture.css'

/** One reviewed page, as scripts/recap-pilot.mjs recapIndex writes it at build time. */
export type RecapEntry = {
  path: string; heading: string; tone: string
  kind: 'channel' | 'stream'; login: string; name: string
  startedAt: string
  strip: { lengthSeconds: number; recordedSeconds: number | null }
  moments: { offsetSeconds: number }[]
  avatarUrl?: string
  /** The emote on its poster: from the minute that stood out most, or from the whole stream where that is all we kept. */
  cover?: { code: string; imageUrl: string; of: 'minute' | 'stream' }
  /** The stream at that minute: which of the 50 frames on Twitch's preview sheet. Gone once the recording is. */
  frame?: { sheet: string; tile: number }
  replay?: { url: string; vodSeconds: number }
}

export const RECAPS = list as RecapEntry[]
export const newestFirst = (a: RecapEntry, b: RecapEntry) => Date.parse(b.startedAt) - Date.parse(a.startedAt)

// Nearest minute, the convention the recap pages use (shortDuration in scripts/recap-pilot.mjs).
export function span(seconds: number) {
  const total = Math.round(seconds / 60)
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}
/** Whose stream it was. A channel can be named unlike its streamer (zackrawrr is Asmongold), and a recap's heading has the name people know. */
export const streamer = (recap: RecapEntry) => recap.kind === 'stream' ? recap.heading.match(/^(.+?)(?::| Twitch )/)?.[1] ?? recap.name : recap.name
export function initials(name: string) {
  const capitals = name.replace(/[^A-Z]/g, '')
  return capitals.length >= 2 ? capitals.slice(0, 2) : name.slice(0, 2).toUpperCase()
}

export function Face({ name, src, className }: { name: string; src?: string; className: string }) {
  const [failed, setFailed] = useState<string>()
  return src && failed !== src
    ? <img className={className} src={twitchProfileImageRendition(src, 70)} alt="" width="36" height="36" decoding="async" onError={() => setFailed(src)} />
    : <span className={className} aria-hidden="true">{initials(name)}</span>
}

/**
 * What a recap's card shows: the stream at its top minute with the emote in the corner. Twitch drops the picture with
 * the recording, so a card without one shows the emote alone, and a card without either shows the streamer's initials.
 */
export function RecapPicture({ recap, name }: { recap: RecapEntry; name: string }) {
  const [frameFailed, setFrameFailed] = useState(false)
  const [emoteFailed, setEmoteFailed] = useState(false)
  const frame = frameFailed ? undefined : recap.frame
  const emote = recap.cover && !emoteFailed
    ? <img className={frame ? 'recap-picture__badge' : 'recap-picture__emote'} loading="lazy" decoding="async" src={recap.cover.imageUrl} alt={`${recap.cover.code} emote`} width="112" height="112" onError={() => setEmoteFailed(true)} />
    : null
  if (!frame) return emote ?? <span className="recap-picture__initials" aria-hidden="true">{initials(name)}</span>
  return <>
    <span className="recap-picture__frame">
      {/* Five frames across, ten down. */}
      <img loading="lazy" decoding="async" src={frame.sheet} alt="" style={{ left: `${(frame.tile % 5) * -100}%`, top: `${Math.floor(frame.tile / 5) * -100}%` }} onError={() => setFrameFailed(true)} />
    </span>
    {emote}
  </>
}

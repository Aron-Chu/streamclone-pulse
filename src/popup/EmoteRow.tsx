import { useState } from 'react'
import type { HubSnapshot } from '../shared/hubSnapshot.ts'
import { emoteImage, formatCount } from './popupModel.ts'

/** An emote's still picture, or its name where the CDN has no still one or it fails to load. */
export function StillEmote({ name, imageUrl, className }: { name?: string; imageUrl: string | null | undefined; className: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const still = emoteImage(imageUrl)?.still
  if (still && failed !== still) return <img className={className} src={still} alt="" onError={() => setFailed(still)} />
  return name ? <span className={`${className} pp-emote-name`}>{name}</span> : null
}

/** How many of the top emotes fit the popup's width as pictures. */
const SHOWN = 6

/**
 * The most-used emotes across those chats, as one still row (MO8): nothing
 * scrolls or loops. An emote with no still picture (BTTV, anything else) shows
 * its name in the picture's place, so no animation plays at rest.
 */
export function EmoteRow({ emotes }: { emotes: HubSnapshot['topEmotes'] }) {
  const shown = emotes.slice(0, SHOWN)
  return (
    <>
      <p className="pp-sr">Top emotes in the last 30 minutes: {shown.map(emote => `${emote.name}, ${formatCount(emote.count)} uses`).join('; ')}.</p>
      <ul className="pp-emotes" aria-hidden="true">
        {shown.map((emote, index) => (
          <li key={`${emote.name}-${index}`} title={emote.name}>
            <StillEmote name={emote.name} imageUrl={emote.imageUrl} className="pp-emotes-pic" />
            <small>{formatCount(emote.count)}</small>
          </li>
        ))}
      </ul>
    </>
  )
}

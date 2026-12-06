import type { HubSnapshot } from '../shared/hubSnapshot.ts'
import { emoteImage, formatCount } from './popupModel.ts'

/**
 * The most-used emotes across those chats, as one still row (MO8): nothing
 * scrolls or loops. An emote shows its still picture where the CDN has one
 * (7TV, Twitch, FFZ's plain picture); one without (BTTV, anything else) shows
 * its name alone, so no animation plays at rest or under reduced motion. A
 * picture that fails to load hides and leaves the name.
 * The row fades out at its right edge where it runs past the card.
 */
/** An emote's still picture, or nothing when it has none (the name beside it stays); hides itself if it fails to load. */
export function StillEmote({ imageUrl, className }: { imageUrl: string | null | undefined; className: string }) {
  const still = emoteImage(imageUrl)?.still
  return still ? <img className={className} src={still} alt="" onError={event => { event.currentTarget.style.display = 'none' }} /> : null
}

export function EmoteTicker({ emotes }: { emotes: HubSnapshot['topEmotes'] }) {
  return (
    <div className="pp-ticker">
      <p className="pp-sr">Top emotes in the last 30 minutes: {emotes.map(emote => `${emote.name}, ${formatCount(emote.count)} uses`).join('; ')}.</p>
      <div className="pp-ticker-track" aria-hidden="true">
        {emotes.map((emote, index) => (
          <span className="pp-tick" key={`${emote.name}-${index}`}>
            <StillEmote imageUrl={emote.imageUrl} className="pp-tick-emote" />
            {emote.name}<small>×{formatCount(emote.count)}</small>
          </span>
        ))}
      </div>
    </div>
  )
}

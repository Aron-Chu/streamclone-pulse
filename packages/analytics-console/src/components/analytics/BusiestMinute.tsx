import { getEmoteImageUrl } from '../../utils/consoleFormat.ts'
import type { SessionBusiestMinute } from '../../utils/sessionBusiestMinute.ts'
import { ConsoleEmoteImg } from './ConsoleEmoteImg.tsx'

const figure = (value: number) => Math.round(value).toLocaleString('en-US')

/**
 * The stream page's first figure (choices board, 31 Dec, 2A): when chat was busiest, what it used most, and the
 * replay from there. `onWatch` is there only when a moment card would offer Play too.
 */
export function BusiestMinute({ minute, onWatch, plain = false }: {
  minute: SessionBusiestMinute | null
  onWatch?: () => void
  /** Over the minute's own picture (SessionTop): the words carry the emote, so its image is left out. */
  plain?: boolean
}) {
  const emote = minute?.emote ?? null
  return (
    <div className="ssl-busy" data-busiest-minute={minute ? minute.offsetSeconds : ''}>
      {emote && !plain ? (
        <ConsoleEmoteImg
          src={getEmoteImageUrl(emote)}
          name={emote.name}
          className="ssl-busy-e"
          fallbackClassName="ssl-busy-e ssl-busy-ini"
          width={52}
          height={52}
        />
      ) : null}
      <div className="ssl-busy-t">
        <span className="ssl-busy-l">Busiest minute</span>
        <span className="ssl-busy-v">{minute ? minute.when : '-'}</span>
        <span className="ssl-busy-s">
          {minute ? `${figure(minute.chat)} chat${emote ? ` · ${figure(emote.count)} ${emote.name}` : ''}` : null}
        </span>
      </div>
      {minute && onWatch ? (
        <button type="button" className="ssl-busy-go" onClick={onWatch} aria-label={`Watch it: the busiest minute, ${minute.when}`}>
          <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.6 1.3v9.4L10.6 6z" /></svg>
          Watch it
        </button>
      ) : null}
    </div>
  )
}

import { useState, type ReactElement } from 'react'
import type { KeptGame } from '../shared/keptGame.ts'
import { rememberMomentArrival } from '../shared/momentArrival.ts'
import { rowReplay, timestamp, videoUrl, vodReplaySecond, type MomentReference } from './library/model.ts'
import type { MomentContext } from './library/MomentPreview.tsx'
import { safeEmoteArtUrl } from './library/MomentMedia.tsx'
import { resolveGameArtCandidates } from './gameArt.ts'

/**
 * My Moments' ★E cards and History rows, shared by the panel's My Moments
 * (MyMomentsPanel) and the Settings window's framed page (src/windowFrame/).
 */

/** A save or a History entry (`at` = saved or watched), with the game kept beside it. */
export type MomentRow = MomentReference & { at?: number; game?: KeptGame }

/** The panel and framed Settings both let the new VOD tab identify this moment. */
export function openPanelMomentReplay(row: MomentRow): void {
  void rememberMomentArrival({ vodId: row.vodId, offsetSeconds: row.offsetSeconds, source: 'panel', login: row.channel,
    streamId: row.streamId, title: row.title, vodSecond: vodReplaySecond(row), vodOriginDeltaSeconds: row.vodOriginDeltaSeconds })
}
/** A row's minute: read, none on the server (null), or the read failed (false). */
export type Minute = MomentContext | null | false
type Emote = MomentContext['topEmotes'][number]
export type MoreButton<R extends MomentRow> = (row: R, saved: boolean, stop?: boolean) => ReactElement | null

/** The minute a row reads: its stream and whole-second offset, in the range the worker accepts. */
export const minuteKey = (row: MomentRow) => row.streamId && /^\d{1,20}$/.test(row.streamId) && row.offsetSeconds !== null && row.offsetSeconds >= 0 && row.offsetSeconds <= 604_800
  ? `${row.streamId}|${Math.floor(row.offsetSeconds)}` : null
/** A row's kept picture: its stream or VOD and whole second, as the worker takes them (the channel is the panel's). */
export const shotKey = (row: MomentRow) => row.offsetSeconds !== null && row.offsetSeconds >= 0 && row.offsetSeconds <= 604_800 && (row.streamId || row.vodId)
  && [row.streamId, row.vodId].every(id => !id || /^\d{1,20}$/.test(id)) ? `${row.streamId || row.vodId}|${Math.floor(row.offsetSeconds)}` : null
/** A kept JPEG as this tab's object URL, as the frames script shows its pictures; null for anything else. */
export function objectUrl(image: unknown): string | null {
  if (typeof image !== 'string' || !image.startsWith('data:image/jpeg;base64,')) return null
  try {
    const text = atob(image.slice(23)), bytes = new Uint8Array(text.length)
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
    return URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
  } catch { return null }
}
const counted = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
/** The same moment saved and watched: one stream or VOD, one second. */
export const spots = (row: MomentRow) => row.offsetSeconds === null ? [] : [row.streamId && `s${row.streamId}`, row.vodId && `v${row.vodId}`]
  .filter(Boolean).map(at => `${at}|${Math.floor(row.offsetSeconds!)}`)

export const minuteOf = (row: MomentRow, minutes: Record<string, Minute>): Minute | undefined => {
  const key = minuteKey(row)
  return key ? minutes[key] : false
}
/** A row's kept frame: its object URL, '' when there is none to show, undefined while the answer is out. */
export const shotOf = (row: MomentRow, pictures: Record<string, string>): string | undefined => {
  const key = shotKey(row)
  return key ? pictures[key] : ''
}

/** What a row links to: its replay where one is linked (one that may be gone can still be tried), as on the full page. */
function rowLink(row: MomentRow): { href: string; label: string } | null {
  const replay = rowReplay(row)
  const href = videoUrl(row)
  return href && replay.main !== 'preview' ? { href, label: `${replay.main === 'watch' ? 'Watch' : 'Try the replay'}: ${row.title} (new tab)` } : null
}

/** The whole card or row opens the replay; its ··· sits above the link. */
const Cover = ({ link, stop, onOpen }: { link: { href: string; label: string }; stop?: boolean; onOpen?: (() => void) | undefined }) =>
  <a className="pulse-mm-open" href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label} data-stop={stop || undefined} onClick={onOpen} />

interface RowProps<R extends MomentRow> {
  row: R
  minute: Minute | undefined
  shot?: string | undefined
  more: MoreButton<R>
  /** Every channel at once: the row names its channel. */
  channel?: boolean
  /** The replay was opened from this card or row (the StreamPulse page leaves a note for the panel there). */
  onOpen?: ((row: R) => void) | undefined
}

/**
 * One save, ★ N1: the frame kept with it (★E) with the game's box art, the
 * time and chat's top emote; then its title and ···, how much chat there was a
 * minute (and the channel, listing every channel), and its game, or a replay
 * note, which wins.
 */
export function Card<R extends MomentRow>({ row, minute, shot, more, channel, onOpen }: RowProps<R>) {
  const link = rowLink(row)
  const { chip, tone } = rowReplay(row)
  const count = minute && counted(minute.selectedMessages) ? minute.selectedMessages : null
  const where = channel ? row.channel : ''
  return (
    <li className="pulse-mm-card" data-minute={minuteKey(row) ?? undefined}>
      {link ? <Cover link={link} stop onOpen={onOpen && (() => onOpen(row))} /> : null}
      <Picture row={row} minute={minute} shot={shot} card />
      <div className="pulse-mm-tl"><b>{row.title}</b>{more(row, true, !link)}</div>
      {count !== null ? <span className="pulse-mm-m"><b>{count.toLocaleString()}</b> chat a minute{where ? ` · ${where}` : ''}</span>
        : minute === undefined ? <i className="pulse-mm-line-wait" aria-hidden="true" /> : where ? <span className="pulse-mm-m">{where}</span> : null}
      {chip ? <span className="pulse-mm-m"><span className="pulse-mm-chip" data-tone={tone}>{chip}</span></span> : row.game ? <span className="pulse-mm-m">{row.game.name}</span> : null}
    </li>
  )
}

/** One History entry, ★ N1: its kept frame and time, how much chat there was, the game (after the channel, listing every channel), two top emotes, then ···. */
export function PastRow<R extends MomentRow>({ row, minute, shot, more, channel, onOpen }: RowProps<R>) {
  const link = rowLink(row)
  const { chip, tone } = rowReplay(row)
  const count = minute && counted(minute.selectedMessages) ? minute.selectedMessages : null
  const faces = minute ? minute.topEmotes.filter(emote => counted(emote.count) && safeEmoteArtUrl(emote.staticImageUrl)).slice(0, 2) : []
  const where = channel ? row.channel : ''
  return (
    <li className="pulse-mm-row" data-minute={minuteKey(row) ?? undefined}>
      {link ? <Cover link={link} onOpen={onOpen && (() => onOpen(row))} /> : null}
      <Picture row={row} minute={minute} shot={shot} />
      <div className="pulse-mm-cp">
        {count !== null ? <b className="pulse-mm-n">{count.toLocaleString()}<small> chat a minute</small></b> : null}
        {chip ? <span className="pulse-mm-hm"><span className="pulse-mm-chip" data-tone={tone}>{chip}</span>{where ? <span>{where}</span> : null}</span>
          : row.game ? <span className="pulse-mm-hm"><GameArt game={row.game} /><span>{where ? `${where} · ` : ''}{row.game.name}</span></span>
            : where ? <span className="pulse-mm-hm"><span>{where}</span></span> : null}
      </div>
      {faces.length ? <span className="pulse-mm-faces">{faces.map((emote, index) => <EmoteImage key={index} emote={emote} />)}</span> : null}
      {more(row, false)}
    </li>
  )
}

/**
 * The moment's picture, 16:9: the frame this device kept with it (★E),
 * darkened a little at the top and more at the bottom as on the analytics
 * site's cards, with its time in the corner. A Saved card also carries the
 * game's box art and chat's top emote that minute. With no frame kept, a card
 * shows that emote in the middle instead, as the full page does; failing that,
 * once the answers are in, the tile says No picture (a History row lists its
 * emotes beside it, so its tile goes straight to the words).
 */
function Picture({ row, minute, shot, card }: { row: MomentRow; minute: Minute | undefined; shot?: string | undefined; card?: boolean }) {
  const time = timestamp(row.offsetSeconds)
  const count = minute && counted(minute.selectedMessages) ? minute.selectedMessages : null
  const top = card && minute ? minute.topEmotes.find(emote => counted(emote.count)) : undefined
  const art = top ? safeEmoteArtUrl(top.staticImageUrl) : undefined
  // A picture that failed to load: the corner chip names the emote instead.
  const [broken, setBroken] = useState<string>()
  const shown = art && art !== broken ? art : undefined
  const stand = shot === '' && top && shown ? top : undefined
  const none = shot === '' && !stand && (!card || minute !== undefined)
  return (
    <div className="pulse-mm-ch" data-shot={shot ? '' : undefined} {...(count === null ? {} : { role: 'img', 'aria-label': `${count.toLocaleString()} chat messages a minute at ${time}` })}>
      {shot ? <span className="pulse-mm-shot"><img src={shot} alt="" decoding="async" loading="lazy" /></span> : null}
      {stand ? <span className="pulse-mm-stand" title={`${stand.name}: ${stand.count.toLocaleString()} uses that minute`}>
        <EmoteImage emote={stand} onFail={() => setBroken(art)} /></span> : null}
      {none ? <span className="pulse-mm-none">No picture</span> : null}
      {card && row.game ? <GameArt game={row.game} /> : null}
      <span className="pulse-mm-t">{time}</span>
      {top && !stand ? <span className="pulse-mm-e" title={`${top.name}: ${top.count.toLocaleString()} uses that minute`}>
        {shown ? <EmoteImage emote={top} onFail={() => setBroken(art)} /> : <b>{top.name}</b>}{top.count.toLocaleString()}</span> : null}
    </div>
  )
}

/** The game's box art from its Twitch category, trying each size Twitch serves; nothing when none loads. */
function GameArt({ game }: { game: KeptGame }) {
  const art = resolveGameArtCandidates(undefined, game.categoryId)
  const [tried, setTried] = useState(0)
  return art[tried] ? <img className="pulse-mm-g" src={art[tried]} alt="" title={game.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setTried(tried + 1)} /> : null
}

function EmoteImage({ emote, onFail }: { emote: Emote; onFail?: (() => void) | undefined }) {
  const [failed, setFailed] = useState(false)
  const src = safeEmoteArtUrl(emote.staticImageUrl)
  return src && !failed ? <img src={src} alt={emote.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => { setFailed(true); onFail?.() }} /> : null
}

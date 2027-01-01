import { useEffect, useId, useRef, useState } from 'react'
import {
  displayMomentReasonLabel,
  formatMomentClock,
  reactionAnalyticalOffset,
  type LiveHeatPoint,
} from '@streampulse/pulse-core'
import type { AwayCardProps } from '../shared/awayCardContract.ts'
import { awayDurationText } from './awayNote.ts'
import { BrandMark, HideIcon, PlayIcon } from './dockIcons.tsx'
import type { JumpNote, JumpPromise } from './jumpMomentAction.ts'
import { momentReasonLabelStyle } from './momentReasonStyles.ts'
import { formatCount } from './mostReacted.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'
import { ago } from './topSlot/topSlotModel.ts'
import { t } from './uiText.ts'

/** Moments the open list shows; Pulse lists the rest. */
const ROWS = 4

/** "6m ago" from where the stream is now. Whole minutes, so it needs no 'about': that is as close as a moment's minute is known. */
function When({ point, now }: { point: LiveHeatPoint; now: number }) {
  return <span className="pulse-mini-moment-time">{ago(now - reactionAnalyticalOffset(point))}</span>
}

/** '312 chat/min' as the moment's minute card writes it; nothing when the count is unknown or 0. */
function chatRate(point: LiveHeatPoint): string {
  const chat = point.chatCountUnknown ? 0 : point.chatCount ?? 0
  return chat > 0 ? `${formatCount(chat)} chat/min` : ''
}

/** After the time: the moment's kind in its colour, as the dock writes it, when it has no emote to show (Aron: the emote, not its name), then the chat rate. */
function Rest({ point }: { point: LiveHeatPoint }) {
  const kind = point.topEmotes[0] ? '' : displayMomentReasonLabel(point.reason, point.reasonLabel)
  const rate = chatRate(point)
  return (
    <>
      {kind ? <>{' · '}<span style={momentReasonLabelStyle(point.reason, point.reasonLabel)}>{kind}</span></> : null}
      {rate ? ` · ${rate}` : ''}
    </>
  )
}

/** The moment's top emote as a picture, or the dock's logo square when it has none. */
function Face({ point, backendUrl, tile = false }: { point: LiveHeatPoint; backendUrl: string; tile?: boolean }) {
  const emote = point.topEmotes[0]
  if (!emote) return <BrandMark compact />
  const img = <PulseEmoteImg emote={emote} backendUrl={backendUrl} width={22} height={22} eager />
  return tile ? <span className="pulse-awaycard-face">{img}</span> : img
}

/**
 * While you were away (away card board ★E1, 11 Dec), in content/away-card.js:
 * the moments a live stream had while its tab was hidden, where the mini dock
 * sits above Twitch's chat box. With one, the card opens Pulse and its play
 * button plays it. With more, the card opens into the biggest few in the order
 * they happened, the biggest one marked, and each row plays its moment with the panel's own Jump; See them in Pulse opens
 * the Pulse tab. × only closes it.
 */
export function AwayCard({
  note,
  nowOffset,
  backendUrl,
  jumpLabel = 'Jump in player',
  onJump,
  onAnalytics,
  onOpen,
  onDismiss,
  onHeight,
}: AwayCardProps) {
  const [open, setOpen] = useState(false)
  // What the last play did, under its moment for a few seconds, as the mini dock's Jump says it.
  const [played, setPlayed] = useState<{ point: LiveHeatPoint; note: JumpNote } | null>(null)
  const [said, setSaid] = useState('')
  const card = useRef<HTMLElement>(null)
  const head = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const heightTo = useRef(onHeight)
  heightTo.current = onHeight
  const listId = useId()
  const { top } = note
  const many = note.count > 1
  const now = nowOffset ?? top.offsetSeconds
  // The biggest few, oldest first: by size alone the times jump about and read as no order at all.
  const listed = note.moments.slice(0, ROWS).sort((a, b) => a.offsetSeconds - b.offsetSeconds)
  // Screen readers hear the emote's name; the tooltips leave it out, as the card shows the emote, not its name (Aron).
  const led = (point: LiveHeatPoint, named: boolean) => (named && point.topEmotes[0] ? `, led by ${point.topEmotes[0].name}` : '')
  const sentenceOf = (named: boolean) => `While you were away, ${awayDurationText(note.awayMinutes)}: ${many ? `${note.count} moments, biggest at` : '1 moment, at'} ${formatMomentClock(top)}${led(top, named)}.`
  const sentence = sentenceOf(true)
  const headName = (named: boolean) => (many ? sentenceOf(named) : `Open in Pulse. ${sentenceOf(named)}`)
  const jumpName = (point: LiveHeatPoint, named = true) => {
    const rate = chatRate(point)
    return `${jumpLabel} to the moment at ${formatMomentClock(point)}${led(point, named)}${rate ? `, ${rate}` : ''}`
  }

  // Filled once the card is on screen: its host is hidden from screen readers until then, and a
  // status that arrives already filled is not read out. The dock's own status fills the same way.
  useEffect(() => {
    const timer = setTimeout(() => setSaid(sentence), 250)
    return () => clearTimeout(timer)
  }, [sentence])
  useEffect(() => {
    if (!played) return
    const timer = setTimeout(() => {
      // Open in the Hub goes with the note: focus on it moves to the moment's play, the control that stays (as the dock's).
      const link = card.current?.querySelector('.pulse-mini-note-link:focus')
      if (link) (link.closest('li')?.querySelector<HTMLElement>('.pulse-awaycard-row') ?? card.current?.querySelector<HTMLElement>('.pulse-mini-jump'))?.focus()
      setPlayed(null)
    }, 5000)
    return () => clearTimeout(timer)
  }, [played])
  // A closed list is out of reach: no focus, nothing read.
  useEffect(() => { list.current?.toggleAttribute('inert', !open) }, [open, many])
  // The host is sized to the card, so the open list never ends cut off.
  useEffect(() => {
    const el = card.current
    if (!el || typeof ResizeObserver === 'undefined') return
    // Include the 10 px gap below the tabs and 6 px below the card.
    const observer = new ResizeObserver(() => heightTo.current?.(el.offsetHeight + 16))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const play = (point: LiveHeatPoint) => void (onJump?.(point) as JumpPromise)?.then(next => next && setPlayed({ point, note: next }))
  // The mini dock's note line: a failed Jump offers Open in the Hub after its text (U1).
  const noteRow = (point: LiveHeatPoint) => (played?.point === point ? (
    <div className="pulse-mini-note-row">
      <span className={`pulse-mini-note${played.note.ok ? '' : ' pulse-note-warn'}`} aria-hidden="true">{played.note.text}</span>
      {!played.note.ok && onAnalytics ? (
        <button type="button" className="pulse-mini-note-link" onClick={() => onAnalytics(point)}>{t('Open in the Hub')}</button>
      ) : null}
    </div>
  ) : null)

  return (
    <section
      ref={card}
      className={`pulse-mini-dock pulse-mini-dock-sidebar pulse-awaycard${open ? ' pulse-awaycard-open' : ''}${!many && played ? ' pulse-mini-dock-noted' : ''}`}
      aria-label="While you were away"
      onKeyDown={event => {
        if (event.key !== 'Escape' || !open) return
        event.stopPropagation()
        setOpen(false)
        head.current?.focus()
      }}
    >
      <button
        ref={head}
        type="button"
        className="pulse-mini-dock-main"
        onClick={many ? () => setOpen(!open) : onOpen}
        title={headName(false)}
        aria-label={headName(true)}
        aria-expanded={many ? open : undefined}
        aria-controls={many ? listId : undefined}
      >
        <Face point={top} backendUrl={backendUrl} tile />
        <span className="pulse-mini-moment" data-away-note="true">
          {/* Time first, so a narrow chat cuts what follows, never the time. */}
          <span className="pulse-mini-moment-detail">
            {many ? (
              <>
                {/* Open, the rows give the times. */}
                {open ? null : <><When point={top} now={now} />{' · '}</>}
                <span className="pulse-awaycard-count">
                  {note.count} moments
                  <svg className="pulse-awaycard-caret" width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden>
                    <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </>
            ) : (
              <>
                <When point={top} now={now} />
                <Rest point={top} />
              </>
            )}
          </span>
          <span className="pulse-mini-moment-label">While you were away · {awayDurationText(note.awayMinutes)}</span>
        </span>
      </button>
      <span className="pulse-sr-only" role="status">{said}</span>
      <span className="pulse-sr-only" role="status">{played?.note.text}</span>
      <div className="pulse-mini-dock-actions" role="group" aria-label="While you were away controls">
        {!many && onJump ? (
          <button type="button" className="pulse-mini-chip pulse-mini-jump" onClick={() => play(top)} title={jumpName(top, false)} aria-label={jumpName(top)}>
            <PlayIcon />
          </button>
        ) : null}
        <button type="button" className="pulse-mini-icon" onClick={onDismiss} title="Dismiss" aria-label="Dismiss">
          <HideIcon />
        </button>
      </div>
      {many ? (
        <div ref={list} className="pulse-awaycard-list" id={listId}>
          <div>
            <ul className="pulse-awaycard-rows" aria-label="Moments while you were away">
              {listed.map(point => (
                <li key={point.offsetSeconds}>
                  <button type="button" className="pulse-awaycard-row" onClick={() => play(point)} title={jumpName(point, false)} aria-label={jumpName(point)}>
                    <Face point={point} backendUrl={backendUrl} />
                    <span className="pulse-mini-moment-detail">
                      <When point={point} now={now} />
                      <Rest point={point} />
                      {point === top ? <span className="pulse-awaycard-top"> · biggest</span> : null}
                    </span>
                    <span className="pulse-awaycard-play" aria-hidden="true"><PlayIcon /></span>
                  </button>
                  {noteRow(point)}
                </li>
              ))}
            </ul>
            <button type="button" className="pulse-awaycard-more" onClick={onOpen}>
              <span>{note.count > ROWS ? `See all ${note.count} in Pulse` : 'See them in Pulse'} ›</span>
              {note.count > ROWS ? <span className="pulse-awaycard-more-count">{note.count - ROWS} more</span> : null}
            </button>
          </div>
        </div>
      ) : noteRow(top)}
    </section>
  )
}

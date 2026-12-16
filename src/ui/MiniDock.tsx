import { useEffect, useRef, useState } from 'react'
import { displayMomentReasonLabel, formatMomentClock, momentClockDisplay, type LiveHeatPoint } from '@streampulse/pulse-core'
import { chatSeriesFromRollups, chartRollupSeries } from './chatActivityEmotes.ts'
import type { PulsePayload } from '../shared/messages.ts'
import { momentReasonLabelStyle } from './momentReasonStyles.ts'
import { theme } from './theme.ts'
import { MomentTime } from './MomentTime.tsx'
import type { JumpNote, JumpPromise, JumpResult } from './jumpMomentAction.ts'
import { BrandMark, HideIcon, PlayIcon } from './dockIcons.tsx'
import { t } from './uiText.ts'

const MINI_HEAT_BARS = 12

export interface MiniDockProps {
  login: string
  payload: PulsePayload | null | undefined
  tracking: boolean
  trackBusy: boolean
  sidebarFill?: boolean
  onExpand: () => void
  onHide: () => void
  /** Only where tracking can start from here. */
  onTrack?: () => void
  /** The first row of the panel's Top moments list, when the panel would show it. */
  topMoment?: LiveHeatPoint | null
  /** Does what the Top moments card's Jump does, and answers with what happened. */
  onJumpTopMoment?: (point: LiveHeatPoint) => JumpResult
  /** Opens Analytics at the top moment: the note's button after a Jump that failed (U1). */
  onAnalyticsTopMoment?: (point: LiveHeatPoint) => void
  /** Where Jump goes, as the card's Jump says it: 'Jump in player' or 'Jump in VOD'. */
  jumpLabel?: string
  /** Moments new since Pulse was last open; none shown when absent or 0. */
  newCount?: number | null
}

export function MiniDock({
  login,
  payload,
  tracking,
  trackBusy,
  sidebarFill = false,
  onExpand,
  onHide,
  onTrack,
  topMoment = null,
  onJumpTopMoment,
  onAnalyticsTopMoment,
  jumpLabel = 'Jump in player',
  newCount,
}: MiniDockProps) {
  // What Jump did, read on the second line for a few seconds (U).
  const [note, setNote] = useState<JumpNote | null>(null)
  const dockRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => {
      // Open in the Hub goes with the note: focus on it moves to Jump, the control that stays.
      if (dockRef.current!.querySelector('.pulse-mini-note-link:focus')) dockRef.current!.querySelector<HTMLElement>('.pulse-mini-jump')?.focus()
      setNote(null)
    }, 5000)
    return () => clearTimeout(timer)
  }, [note])
  const rollups = payload ? chartRollupSeries(payload) : []
  const heatValues = chatSeriesFromRollups(rollups).slice(-MINI_HEAT_BARS)
  // The dock sits on the channel's own page, so the name only goes in the tooltip.
  const statusLabel = tracking ? 'Tracking' : 'Not tracking'
  const statusTitle = tracking ? `Tracking ${login}` : `Not tracking ${login}`
  // The list row's reason line; a row without one shows none here either.
  const topDetail = topMoment ? displayMomentReasonLabel(topMoment.reason, topMoment.reasonLabel) : ''
  const clock = topMoment && momentClockDisplay(topMoment)
  const jumpName = topMoment ? `${jumpLabel} to the top moment at ${formatMomentClock(topMoment)}` : ''
  const shownNote = topMoment && note
  const openName = `Expand Pulse panel${newMomentsLabel(newCount)}`
  const count = <NewCount count={newCount} />

  return (
    <section
      ref={dockRef}
      className={`pulse-mini-dock${sidebarFill ? ' pulse-mini-dock-sidebar' : ''}${shownNote ? ' pulse-mini-dock-noted' : ''}`}
      aria-label="StreamPulse mini dock"
    >
      <button
        type="button"
        className="pulse-mini-dock-main"
        onClick={onExpand}
        title={openName}
        aria-label={openName}
      >
        <BrandMark compact />
        {topMoment ? (
          // Two lines, so the time never ellipses away in the narrow sidebar dock.
          <span className="pulse-mini-moment" data-mini-top-moment="true">
            <span className="pulse-mini-moment-label">Top moment{count}</span>
            <span className="pulse-mini-moment-detail">
              <span className="pulse-mini-moment-time"><MomentTime text={clock!.text} about={clock!.approximate} /></span>
              {topDetail ? (
                <>
                  {' · '}
                  <span style={momentReasonLabelStyle(topMoment.reason, topMoment.reasonLabel)}>{topDetail}</span>
                </>
              ) : null}
            </span>
          </span>
        ) : (
          <>
            <span className="pulse-mini-brand">Pulse{count}</span>
            <span className={tracking ? 'pulse-mini-status pulse-mini-status-live' : 'pulse-mini-status'}>
              <span
                className={tracking ? 'pulse-mini-dot pulse-mini-dot-live' : 'pulse-mini-dot'}
                aria-hidden
              />
              <span className="pulse-mini-status-text" title={statusTitle}>{statusLabel}</span>
            </span>
            <MiniHeatStrip values={heatValues} />
          </>
        )}
      </button>

      {/* Jump, Track and Hide sit beside the open button, never inside it, above the card it covers.
          The status is outside the buttons, whose text is not read out; always present, so a new note is announced in full. */}
      <span className="pulse-sr-only" role="status">{shownNote?.text}</span>
      <div className="pulse-mini-dock-actions" role="group" aria-label="Mini dock controls">
        {topMoment && onJumpTopMoment ? (
          // Icon only, so the strip's two lines keep their words beside Open Pulse; the name and tooltip say it.
          <button
            type="button"
            className="pulse-mini-chip pulse-mini-jump"
            data-mini-top-moment-jump="true"
            onClick={() => void (onJumpTopMoment(topMoment) as JumpPromise)?.then(next => next && setNote(next))}
            title={jumpName}
            aria-label={jumpName}
          >
            <PlayIcon />
          </button>
        ) : null}
        {onTrack ? (
          <button
            type="button"
            className="pulse-mini-chip"
            disabled={trackBusy}
            onClick={onTrack}
            title="Track this channel"
            aria-label="Track this channel"
          >
            {trackBusy ? '…' : 'Track'}
          </button>
        ) : null}
        {/* Says how to get the panel back: Mini folds it up, it never goes. */}
        <button type="button" className="pulse-mini-chip pulse-mini-open" onClick={onExpand}>
          Open Pulse <span aria-hidden="true">˄</span>
        </button>
        <button
          type="button"
          className="pulse-mini-icon"
          onClick={onHide}
          title="Hide overlay"
          aria-label="Hide overlay"
        >
          <HideIcon />
        </button>
      </div>
      {shownNote ? (
        // What Jump did, across the dock's whole second line for a few seconds (U1); a '·' joins it to Open in the Hub.
        <div className="pulse-mini-note-row">
          <span className={`pulse-mini-note${shownNote.ok ? '' : ' pulse-note-warn'}`} aria-hidden="true">{shownNote.text}</span>
          {!shownNote.ok && onAnalyticsTopMoment ? (
            <button type="button" className="pulse-mini-note-link" onClick={() => onAnalyticsTopMoment(topMoment)}>{t('Open in the Hub')}</button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

/** ', 2 new moments' for a control's name; empty with nothing new. */
export function newMomentsLabel(count?: number | null): string {
  return count ? `, ${count} new moment${count === 1 ? '' : 's'}` : ''
}

/** The small "2 new" beside the dock's title and the pill's name. Keyed by the count, so each new count fades in once. */
export function NewCount({ count }: { count?: number | null }) {
  return count ? <span key={count} className="pulse-new-count">{count} new</span> : null
}

function MiniHeatStrip({ values }: { values: number[] }) {
  const display = values.length > 0 ? values : Array.from({ length: MINI_HEAT_BARS }, () => 0)
  const max = Math.max(1, ...display)

  if (display.every(value => value <= 0)) {
    return (
      <div className="pulse-mini-heat" aria-hidden>
        {Array.from({ length: MINI_HEAT_BARS }, (_, index) => (
          <span key={index} className="pulse-mini-heat-ghost" />
        ))}
      </div>
    )
  }

  return (
    <div className="pulse-mini-heat" aria-hidden>
      {display.map((value, index) => {
        const hot = value >= max * 0.88 && max > 0
        return (
          <span
            key={`${index}-${value}`}
            className="pulse-bar-grow pulse-mini-heat-bar"
            style={{
              height: `${Math.max(18, Math.round((value / max) * 100))}%`,
              background: hot
                ? `linear-gradient(180deg, ${theme.rank1}, #fb7185)`
                : `linear-gradient(180deg, ${theme.accentSoft}, ${theme.accent})`,
              animationDelay: `${index * 16}ms`,
            }}
          />
        )
      })}
    </div>
  )
}

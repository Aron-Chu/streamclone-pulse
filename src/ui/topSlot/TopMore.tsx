import { t } from '../uiText.ts'
import { useEffect, useRef, useState } from 'react'
import { subscribeChatSeconds } from '../../content/chatSpeed.ts'
import { useVodPlayhead, vodPlayheadOffset } from '../../hooks/useVodPlayhead.ts'
import { getAwayLineEnabled } from '../../shared/awayLine.ts'
import { watchChantLine } from '../../shared/chantLine.ts'
import type { TopMoreProps } from '../../shared/topMoreContract.ts'
import { AWAY_MS, awayLine, CHANT_MIN, chantRun, chantText, clock, nextMoment, type AwayLine as Said, type Chant as ChantRun } from './topMoreModel.ts'

/**
 * The lines above the top's widgets (★T1, content/top-more.js): While you
 * were away (★N1), Chat's chanting (★N3) and, in a replay, Next moment (★N4).
 * Each shows figures the panel already has, and only when it has something to
 * say; otherwise the line isn't there at all.
 */

/** Chat's chanting stays this long after its run breaks, then goes. */
const CHANT_HOLD_MS = 10_000
/** While you were away leaves by itself after this long. */
const AWAY_SHOW_MS = 30_000
/** While you were away: how long it waits for the panel's figures to reach the return before it says the tab was asleep. */
const AWAY_WAIT_MS = 60_000

/**
 * Chat's chanting (★N3): what chat is repeating right now, and how many times
 * in a row, from the chat on screen. Three or more identical lines in a row are
 * a chant. It reads chat itself, so it works with chat effects off. With no
 * chant, chat hidden, or its switch off (★H1), the line isn't there and chat isn't read.
 */
export function Chant({ chat }: TopMoreProps) {
  const [chant, setChant] = useState<ChantRun | null>(null)
  const [gone, setGone] = useState(false)
  const [enabled, setEnabled] = useState(false)

  useEffect(() => watchChantLine(setEnabled), [])

  useEffect(() => {
    if (!chat || !enabled) return
    const run = chantRun()
    let kept: ChantRun | null = null
    let until = 0
    let hidden = 0
    // Chat's list was not read for 3 s: chat is hidden or popped out.
    const arm = (): void => {
      clearTimeout(hidden)
      hidden = window.setTimeout(() => { if (!document.hidden) setGone(true) }, 3000)
    }
    const visible = (): void => { if (!document.hidden) arm() }
    arm()
    document.addEventListener('visibilitychange', visible)
    const off = subscribeChatSeconds(chat, second => {
      arm()
      setGone(false)
      for (const node of second.added ?? []) {
        const next = run(chantText(node))
        if (next.n >= CHANT_MIN) {
          kept = next
          until = Date.now() + CHANT_HOLD_MS
        }
      }
      const shown = kept && Date.now() < until ? kept : null
      setChant(prev => (prev?.text === shown?.text && prev?.n === shown?.n ? prev : shown))
    })
    return () => {
      off()
      clearTimeout(hidden)
      document.removeEventListener('visibilitychange', visible)
      setChant(null)
    }
  }, [chat, enabled])

  if (gone || !chant) return null
  return (
    <div className="pulse-away pulse-chant">
      <b>Chat&apos;s chanting</b>
      <span className="pulse-away-t" title={chant.text}>{chant.text}</span>
      <span className="pulse-away-t pulse-top-fix">· {chant.n} in a row</span>
    </div>
  )
}

/**
 * While you were away (★N1): back on the tab after 5 minutes or more, how
 * many spikes the panel caught meanwhile, with Show for the biggest. It
 * leaves after 30 s or on ×, and shows nothing when nothing happened.
 */
export function Away(props: TopMoreProps) {
  const [trip, setTrip] = useState<{ left: number; back: number } | null>(null)
  useEffect(() => {
    let gone = document.hidden ? Date.now() : 0
    const seen = (): void => {
      if (document.hidden) gone = Date.now()
      else if (gone) {
        const back = Date.now()
        if (back - gone >= AWAY_MS) setTrip({ left: gone, back })
        gone = 0
      }
    }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [])
  return trip ? <AwayLine key={trip.back} {...props} left={trip.left} back={trip.back} /> : null
}

function AwayLine({ left, back, payload, spikes = [], onJump }: TopMoreProps & { left: number; back: number }) {
  const [enabled, setEnabled] = useState(false)
  const [late, setLate] = useState(false)
  const [done, setDone] = useState(false)
  const said = useRef<Said | null | undefined>(undefined)

  useEffect(() => {
    let on = true
    getAwayLineEnabled().then(next => { if (on) setEnabled(next) }, () => undefined)
    const timer = setTimeout(() => setLate(true), AWAY_WAIT_MS)
    return () => {
      on = false
      clearTimeout(timer)
    }
  }, [])

  // The line is read once, when the panel's figures reach the return; a later poll does not change it.
  const now = awayLine(left, back, payload, spikes, late)
  if (said.current === undefined && now !== 'wait') said.current = now
  const line = said.current
  const showing = enabled && !done && !!line

  useEffect(() => {
    if (!showing) return
    const timer = setTimeout(() => setDone(true), AWAY_SHOW_MS)
    return () => clearTimeout(timer)
  }, [showing])

  if (!showing || !line) return null
  return (
    <div className="pulse-away" role="status">
      {'asleep' in line
        ? <span className="pulse-away-t">The tab was asleep for {line.asleep} min</span>
        : <>
          <b>{line.n} {line.n === 1 ? 'spike' : 'spikes'}</b>
          <span className="pulse-away-t">while you were away</span>
          {line.best && onJump ? <button type="button" className="pulse-top-link" onClick={() => { void onJump(line.best!); setDone(true) }}>Show</button> : null}
        </>}
      <button type="button" className="pulse-away-x" aria-label="Dismiss" onClick={() => setDone(true)}>×</button>
    </div>
  )
}

/**
 * Next moment, in replay (★N4): one line above the widgets with the next
 * moment ahead of the player and its replay start time. Jump seeks to it.
 * With none ahead, the line goes away.
 */
export function Next({ payload, spikes = [], onJump, faces }: TopMoreProps) {
  const playhead = useVodPlayhead(true)
  const at = playhead && payload ? vodPlayheadOffset(playhead.seconds, payload.vodOriginDeltaSeconds) : null
  const next = at == null ? null : nextMoment(spikes, at)
  if (!next || !playhead) return null
  // Display a stable VOD position, including the VOD origin shift. Jump still
  // uses the same lead-in and selection behavior as Top moments.
  const time = clock(Math.floor(playhead.seconds) + next.in)
  return (
    <div className="pulse-next" title={next.label}>
      <span className="pulse-next-t">{t('Next moment') + ' '}<b>{time}</b></span>
      {faces?.(next.point)}
      {onJump ? <button type="button" className="pulse-top-link pulse-top-end" aria-label={'Jump to the ' + next.label + ' at ' + time} onClick={() => void onJump(next.point)}>{t('Jump')}</button> : null}
    </div>
  )
}

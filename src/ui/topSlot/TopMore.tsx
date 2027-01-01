import { t } from '../uiText.ts'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { subscribeChatSeconds } from '../../content/chatSpeed.ts'
import type { ChatEmote } from '../../content/readEmote.ts'
import { useVodPlayhead, vodPlayheadOffset } from '../../hooks/useVodPlayhead.ts'
import { getAwayLineEnabled } from '../../shared/awayLine.ts'
import { CHANT_LINE_KEY, CHAT_VOTE_KEY, watchChatSwitch } from '../../shared/chantLine.ts'
import type { TopMoreProps } from '../../shared/topMoreContract.ts'
import { AWAY_MS, awayLine, CHANT_MIN, chantEmotes, chantParts, chantRun, chantText, chatVote, clock, nextMoment, type AwayLine as Said, type Chant as ChantRun, type ChantPart } from './topMoreModel.ts'

/**
 * What shows for a while on the top of the panel (★T1, content/top-more.js).
 * Above it: While you were away (★N1) and, in a replay, Next moment (★N4).
 * Over its tiles, so nothing moves: Chat's chanting (★N3) and Chat's voting.
 * Each is there only when it has something to say.
 */

/** Chat's chanting stays this long after its run breaks, then goes. */
const CHANT_HOLD_MS = 10_000
/** While you were away leaves by itself after this long. */
const AWAY_SHOW_MS = 30_000
/** While you were away: how long it waits for the panel's figures to reach the return before it says the tab was asleep. */
const AWAY_WAIT_MS = 60_000

/**
 * Reads chat on this screen a second at a time for Chant and Vote, while the
 * switch at `key` is on: `start` makes the rule that turns each second's new
 * lines into what to show. Null with nothing to show, the switch off, or chat
 * hidden (its list was not read for 3 s).
 */
function useChatLines<T>(
  chat: string | undefined,
  key: Parameters<typeof watchChatSwitch>[0],
  start: () => (lines: readonly Element[], now: number) => T | null,
  same: (a: T, b: T) => boolean,
): T | null {
  const [shown, setShown] = useState<T | null>(null)
  const [gone, setGone] = useState(false)
  const [enabled, setEnabled] = useState(false)

  useEffect(() => watchChatSwitch(key, setEnabled), [key])

  useEffect(() => {
    if (!chat || !enabled) return
    const read = start()
    let hidden = 0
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
      const next = read(second.added ?? [], Date.now())
      setShown(prev => (prev && next && same(prev, next) ? prev : next))
    })
    return () => {
      off()
      clearTimeout(hidden)
      document.removeEventListener('visibilitychange', visible)
      setShown(null)
    }
  }, [chat, enabled])

  return gone ? null : shown
}

type Chanting = ChantRun & { parts: ChantPart[] }

/** Chat's chanting: the run on now, kept `CHANT_HOLD_MS` after it breaks. */
function chanting() {
  const run = chantRun()
  let kept: Chanting | null = null
  let until = 0
  return (lines: readonly Element[], now: number): Chanting | null => {
    for (const node of lines) {
      const parts = chantParts(node)
      const next = run(chantText(parts))
      if (next.n >= CHANT_MIN) {
        kept = { ...next, parts }
        until = now + CHANT_HOLD_MS
      }
    }
    return now < until ? kept : null
  }
}

/** The top's emote widgets: a chant takes over these and no other. */
const EMOTE_TILES = ['tube', 'top', 'topnow']

/**
 * Chat's chanting (★N3): what chat is repeating right now, and how many times
 * in a row, from the chat on screen. Three or more identical lines in a row are
 * a chant. It covers the emote tile it is drawn in, so nothing on the panel
 * moves: the emotes themselves, or the words in a chat bubble. It reads chat
 * itself, so it works with chat effects off.
 */
export function Chant({ chat, at, Emote }: TopMoreProps) {
  const chant = useChatLines(!at || EMOTE_TILES.includes(at) ? chat : undefined, CHANT_LINE_KEY, chanting, (a, b) => a.text === b.text && a.n === b.n)
  if (!chant) return null
  const emotes = chantEmotes(chant.parts)
  const picture = (emote: ChatEmote, i: number, size: number) => Emote && emote.src
    ? <Emote key={i} emote={{ ...emote, n: 0 }} size={size} play />
    : ` ${emote.name} `
  return (
    <div className="pulse-chant" title={chant.text}>
      <span className="pulse-sr-only">{`${t('Chat is chanting')} ${chant.text} `}</span>
      {emotes
        ? emotes.map((emote, i) => picture(emote, i, 24))
        : <span className="pulse-chant-say" aria-hidden="true">{chant.parts.map((part, i) => typeof part === 'string' ? part : picture(part, i, 16))}</span>}
      <b key={chant.n} className="pulse-top-swap">×{chant.n}</b>
      {emotes ? <span className="pulse-top-fit"><span>{t('in a row')}</span></span> : null}
    </div>
  )
}

/**
 * Chat's voting: "1 for yes, 2 for no". While chat fills with 1s and 2s, two
 * bars cover the whole strip with each side's share; the rule is chatVote
 * (topMoreModel.ts). It counts the chat on this screen, like the chant.
 */
export function Vote({ chat }: TopMoreProps) {
  const vote = useChatLines(chat, CHAT_VOTE_KEY, chatVote, (a, b) => a.ones === b.ones && a.twos === b.twos)
  if (!vote) return null
  const ones = Math.round((vote.ones / (vote.ones + vote.twos)) * 100)
  const sides = [ones, 100 - ones]
  return (
    <div className="pulse-vote" role="img" title={t('Votes in the chat on your screen')} aria-label={`${t('Chat is voting')}: 1, ${sides[0]}%. 2, ${sides[1]}%.`}>
      {sides.map((share, i) => (
        <div key={i}><b>{i + 1}</b><i style={{ '--w': `${share}%` } as CSSProperties} /><b>{share}%</b></div>
      ))}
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
export function Next({ payload, spikes = [], onJump, faces, Emote, still }: TopMoreProps) {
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
      {Emote && faces?.(next.point).filter(e => e.src).slice(0, 3).map(e => <Emote key={e.name} emote={e} title={e.name} size={19} play={!still} />)}
      {onJump ? <button type="button" className="pulse-top-link pulse-top-end" aria-label={'Jump to the ' + next.label + ' at ' + time} onClick={() => void onJump(next.point)}>{t('Jump')}</button> : null}
    </div>
  )
}

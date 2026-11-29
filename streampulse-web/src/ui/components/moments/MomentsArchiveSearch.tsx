import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { archiveStreamerPrefix, type MomentArchiveStreamer } from '../../../lib/discoveryArchive'
import { useArchiveStreamers } from '../../../hooks/useArchiveStreamers'

/** The hub search box's pause before a blur closes the list, so a press on a row lands first (HubV5SearchBox). */
const BLUR_CLOSE_MS = 150
/** How long after a pick or a clear a remounted box takes focus back (the archive's date check runs in between). */
const REFOCUS_MS = 5000
const NUMBER = new Intl.NumberFormat()
const MONTH_SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
const monthShort = (month: string) => MONTH_SHORT.format(new Date(`${month}-01T00:00:00Z`))

/** "142 moments, Sep to Nov", "9 moments in Nov"; a year only where the two differ or it isn't this one. */
export function archiveStreamerLine(streamer: Pick<MomentArchiveStreamer, 'moments' | 'firstMonth' | 'lastMonth'>, year: string): string {
  const count = `${NUMBER.format(streamer.moments)} ${streamer.moments === 1 ? 'moment' : 'moments'}`
  const firstYear = streamer.firstMonth.slice(0, 4), lastYear = streamer.lastMonth.slice(0, 4)
  if (streamer.firstMonth === streamer.lastMonth) return `${count} in ${monthShort(streamer.lastMonth)}${lastYear === year ? '' : ` ${lastYear}`}`
  if (firstYear !== lastYear) return `${count}, ${monthShort(streamer.firstMonth)} ${firstYear} to ${monthShort(streamer.lastMonth)} ${lastYear}`
  return `${count}, ${monthShort(streamer.firstMonth)} to ${monthShort(streamer.lastMonth)}${lastYear === year ? '' : ` ${lastYear}`}`
}

type Option =
  | { kind: 'streamer'; key: string; streamer: MomentArchiveStreamer }
  /** The streamers route isn't on this server yet: the typed text, as an exact login. */
  | { kind: 'login'; key: string; login: string }
  /** Today's search: the loaded moments of the month on screen, by game or emote. */
  | { kind: 'month'; key: string }

/**
 * History's search box (round 3 board, search option 1 "Archive box", 27 Nov).
 * Typing lists Streamers first: channels in the archive whose login starts
 * with the text, each with its moments over every month (the server's count).
 * Under them, "In <month>" searches the loaded moments, as the box always has.
 * A picked streamer is a chip in the box; the box then searches their moments
 * by game or emote. Arrows move, Enter picks, Escape closes, Backspace in an
 * empty box removes the chip. The pick lives in the URL (scope=creator).
 */
export function MomentsArchiveSearch({ query, onQuery, scopeLabel, creator, lookup, year, onPickStreamer, onClearStreamer, refocus }: {
  query: string
  onQuery: (value: string) => void
  /** The month or day on screen: "November", "Nov 12". */
  scopeLabel: string
  /** The picked streamer's login, from the URL. */
  creator: string | null
  /** v2 asks the archive for streamers; v1 keeps the plain search. */
  lookup: boolean
  /** The server's year, to leave it out of the months. */
  year: string
  onPickStreamer: (login: string, lastMonth: string | null) => void
  onClearStreamer: () => void
  /** When the last pick or clear happened (ms): a box mounted soon after it takes focus. */
  refocus?: { current: number }
}) {
  const uid = useId()
  const listId = `${uid}list`
  const optionId = (index: number) => `${uid}o${index}`
  const inputRef = useRef<HTMLInputElement>(null)
  const blurTimer = useRef<number | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const answer = useArchiveStreamers(query, lookup && !creator && open)
  const typed = query.trim()

  const options: Option[] = []
  if (answer.status === 'ready') for (const streamer of answer.streamers) options.push({ kind: 'streamer', key: `s:${streamer.login}`, streamer })
  if (answer.status === 'missing') options.push({ kind: 'login', key: `l:${answer.prefix}`, login: answer.prefix })
  if (typed) options.push({ kind: 'month', key: 'month' })
  const streamersShown = lookup && !creator && archiveStreamerPrefix(query) != null
  const expanded = open && Boolean(typed)

  useEffect(() => () => window.clearTimeout(blurTimer.current), [])
  // The archive re-checks its dates after a pick or a clear and remounts this box; keyboard focus comes back with it.
  useEffect(() => {
    if (!refocus || Date.now() - refocus.current > REFOCUS_MS) return
    refocus.current = 0
    inputRef.current?.focus({ preventScroll: true })
  }, [refocus])
  // A pick or a clear that lands while this box stays mounted kept its focus: the stamp must not pull focus later.
  const seenCreator = useRef(creator)
  useEffect(() => {
    if (seenCreator.current === creator) return
    seenCreator.current = creator
    if (refocus) refocus.current = 0
  }, [creator, refocus])
  // A new answer or new text starts the arrows over.
  const optionKeys = options.map(option => option.key).join('|')
  useEffect(() => { setActive(-1) }, [optionKeys])

  const close = () => { setOpen(false); setActive(-1) }
  const pick = (option: Option) => {
    close()
    if (option.kind === 'month') return
    onQuery('')
    onPickStreamer(option.kind === 'streamer' ? option.streamer.login : option.login, option.kind === 'streamer' ? option.streamer.lastMonth : null)
    inputRef.current?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!typed || !options.length) return
      event.preventDefault()
      setOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive(index => ((expanded ? index : -1) + step + options.length) % options.length)
    } else if (event.key === 'Enter') {
      if (!expanded) return
      event.preventDefault()
      // The highlighted row, else a streamer whose login is exactly the text, else the month's search.
      const exact = answer.status === 'ready' ? options.find(option => option.kind === 'streamer' && option.streamer.login === answer.prefix) : undefined
      pick(options[active] ?? exact ?? { kind: 'month', key: 'month' })
    } else if (event.key === 'Escape') {
      // As the hub's search: close the list, then clear the text, then leave the box.
      event.preventDefault()
      if (expanded) close()
      else if (query) onQuery('')
      else inputRef.current?.blur()
    } else if (event.key === 'Backspace' && !query && creator) {
      event.preventDefault()
      onClearStreamer()
    }
  }

  const note = !streamersShown ? null
    : answer.status === 'loading' ? 'Looking for streamers…'
    : answer.status === 'busy' ? 'Streamer search is busy. Try again in a moment.'
    : answer.status === 'unavailable' ? 'Streamer search is unavailable right now.'
    : answer.status === 'failed' ? 'Couldn’t search streamers.'
    : answer.status === 'ready' && !answer.streamers.length ? `No channel in the archive starts with “${answer.prefix}”.`
    : answer.status === 'ready' && answer.more ? 'More channels match. Keep typing.'
    : null

  return <div className="maa-search" role="search">
    <div className="maa-search-box" data-chip={creator ? '' : undefined} onPointerDown={event => { if (event.target === event.currentTarget) { event.preventDefault(); inputRef.current?.focus() } }}>
      <svg className="maa-search-glass" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>
      {creator ? <span className="maa-chip"><span className="maa-chip-name">{creator}</span><button type="button" aria-label="Show every channel" onClick={onClearStreamer}>×</button></span> : null}
      <input ref={inputRef} type="search" role="combobox" aria-expanded={expanded} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        aria-label={creator ? `Search ${creator}’s moments in ${scopeLabel} by game or emote` : `Search ${scopeLabel}`}
        placeholder={creator ? 'Game or emote' : `Search ${scopeLabel}`} maxLength={200} spellCheck={false} autoComplete="off" value={query}
        onChange={event => { onQuery(event.target.value); setOpen(true) }}
        onFocus={() => { window.clearTimeout(blurTimer.current); setOpen(true) }}
        onBlur={() => { window.clearTimeout(blurTimer.current); blurTimer.current = window.setTimeout(close, BLUR_CLOSE_MS) }}
        onKeyDown={onKeyDown} />
    </div>
    <div className="maa-sugg" id={listId} role="listbox" aria-label="Search suggestions" hidden={!expanded}>
      {streamersShown ? <div className="maa-sugg-h" aria-hidden="true">Streamers</div> : null}
      {options.map((option, index) => option.kind === 'month' ? null : <Row key={option.key} id={optionId(index)} option={option} active={index === active} year={year} scopeLabel={scopeLabel} typed={typed} onPick={pick} />)}
      {streamersShown && note ? <div className="maa-sugg-note" aria-hidden="true">{note}</div> : null}
      {typed ? <div className="maa-sugg-h" aria-hidden="true">In {scopeLabel}</div> : null}
      {typed ? <Row id={optionId(options.length - 1)} option={options[options.length - 1]!} active={active === options.length - 1} year={year} scopeLabel={scopeLabel} typed={typed} onPick={pick} /> : null}
    </div>
    <span className="sr-only" role="status" aria-live="polite">{expanded && streamersShown ? answer.status === 'ready' && answer.streamers.length ? `${answer.streamers.length} ${answer.streamers.length === 1 ? 'streamer' : 'streamers'}${answer.more ? ', more match' : ''}.` : note ?? '' : ''}</span>
  </div>
}

function Row({ id, option, active, year, scopeLabel, typed, onPick }: { id: string; option: Option; active: boolean; year: string; scopeLabel: string; typed: string; onPick: (option: Option) => void }) {
  return <div id={id} role="option" aria-selected={active} className="maa-sugg-r" data-kind={option.kind}
    onPointerDown={event => event.preventDefault()} onClick={() => onPick(option)}>
    {option.kind === 'streamer' ? <>
      <span className="moments-avatar" aria-hidden="true">{(option.streamer.displayName || option.streamer.login).slice(0, 1).toUpperCase()}</span>
      <span className="maa-sugg-t"><b>{option.streamer.displayName || option.streamer.login}</b><span>{archiveStreamerLine(option.streamer, year)}</span></span>
    </> : option.kind === 'login' ? <>
      <span className="moments-avatar" aria-hidden="true">{option.login.slice(0, 1).toUpperCase()}</span>
      <span className="maa-sugg-t"><b>{option.login}</b><span>Show this channel’s moments</span></span>
    </> : <span className="maa-sugg-q">Search {scopeLabel} for “{typed}”</span>}
  </div>
}

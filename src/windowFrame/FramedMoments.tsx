import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import { ButtonIcon } from '../ui/ButtonIcon.tsx'
import { ChoicePicker, type ChoiceOption } from '../ui/ChoicePicker.tsx'
import { dayHeaders } from '../ui/library/momentDays.ts'
import { NOTE_LIMIT, validateNote, videoUrl, type LibraryCommand, type LibraryMoment } from '../ui/library/model.ts'
import { resolveGamesPlayedKeyboardTarget } from '../ui/gameArt.ts'
import { prefersReducedMotion } from '../ui/motion/useReducedMotion.ts'
import { Card, minuteKey, PastRow, spots, type Minute } from '../ui/myMomentsCards.tsx'
import type { MyMomentsSnapshot } from '../shared/myMoments.ts'
import type { SettingsHostTarget } from '../shared/messages.ts'
import { WINDOW_FRAME_REFUSED } from '../background/windowFrameRules.ts'
import { createMyMomentsRepository, useMomentMinutes, useSavedPictures } from '../options/myMomentsData.ts'
import { WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN, type FrameView } from './frameProtocol.ts'

/** A save (`at` = saved) or a History entry (`at` = watched). */
type Row = LibraryMoment & { at?: number }
type Menu = { key: string; row: Row; saved: boolean; opener: HTMLElement; style: CSSProperties }
type Note = { text: string; action?: { label: string; run: () => void } }
type Keep = '7' | '30' | '90'

const KEEP: ReadonlyArray<ChoiceOption<Keep>> = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]
const VIEWS: ReadonlyArray<ChoiceOption<'this' | 'all'>> = [{ value: 'this', label: 'This channel' }, { value: 'all', label: 'All channels' }]
/** A Saved card's width and the gap after it: the arrows move by whole cards. */
const CARD = 178
/** The repository's calls run to the end here; nothing cancels them. */
const NEVER = new AbortController().signal
const newest = (a: Row, b: Row) => (b.at ?? 0) - (a.at ?? 0) || a.id.localeCompare(b.id)
const moments = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'moment' : 'moments'}`

/**
 * Twitch's page keeps the async clipboard from frames inside it, whatever the iframe's `allow` says, so
 * here a link is copied from a selected field in the frame itself (the click is the user's gesture).
 * The link never goes to Twitch's page. Where the clipboard is allowed (outside Twitch), it is used.
 */
async function copyLink(text: string): Promise<void> {
  const policy = (document as Document & { featurePolicy?: { allowsFeature(name: string): boolean } }).featurePolicy
  if (policy?.allowsFeature('clipboard-write') !== false) {
    try { await navigator.clipboard.writeText(text); return } catch { /* copy a selection instead */ }
  }
  const back = document.activeElement as HTMLElement | null
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none'
  document.body.append(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    if (!document.execCommand('copy')) throw new Error('copy refused')
  } finally {
    field.remove()
    back?.focus({ preventScroll: true })
  }
}

/**
 * My Moments in the Settings window over Twitch (board settings-roomy, A-lite):
 * our own page, framed in the window's My Moments tab, so it reads every
 * channel's saves and History from the worker as the StreamPulse page does.
 * Because it sits inside a Twitch tab, the worker lets it browse, write a
 * note, remove one save or one History entry with Undo, and keep History
 * longer (windowFrameRules.ts); clearing, a shorter keep, sync and imports
 * open the StreamPulse page. Twitch's page never sees what is typed here.
 */
export function FramedMoments({ view }: { view: FrameView }) {
  const repository = useMemo(createMyMomentsRepository, [])
  const [snapshot, setSnapshot] = useState<MyMomentsSnapshot | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [all, setAll] = useState(view.all)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const [editing, setEditing] = useState<{ row: Row; text: string; error: string | null } | null>(null)
  const [ends, setEnds] = useState([false, false])
  const page = useRef<HTMLElement>(null)
  const strip = useRef<HTMLUListElement>(null)
  // An answer for an older load, or one that lands after a change, is dropped.
  const loads = useRef(0)
  const minutes = useMomentMinutes()
  const pictures = useSavedPictures()
  const login = view.login

  const refresh = useCallback(() => {
    const ask = ++loads.current
    repository.load(NEVER).then(next => {
      if (ask === loads.current) { setSnapshot(next as MyMomentsSnapshot); setProblem(null) }
    }, (error: unknown) => {
      if (ask === loads.current) setProblem(error instanceof Error ? error.message : 'Couldn’t load your moments. Try again.')
    })
  }, [repository])
  useEffect(() => { refresh(); return repository.subscribe?.(refresh) }, [repository, refresh])

  /** One change through the worker: the fresh list, or null with what went wrong in the status line. */
  async function run(command: LibraryCommand, failed: string): Promise<MyMomentsSnapshot | null> {
    try {
      const next = await repository.execute(command, NEVER) as MyMomentsSnapshot
      loads.current++
      setSnapshot(next)
      return next
    } catch (error) {
      const text = error instanceof Error ? error.message : ''
      setNote(text === WINDOW_FRAME_REFUSED ? { text, action: { label: 'Open page', run: () => void openPage('moments') } }
        : { text: !text || text.startsWith('Couldn’t save that') ? failed : text })
      return null
    }
  }

  async function openPage(section: SettingsHostTarget) {
    try {
      const result = await chrome.runtime.sendMessage({ type: 'OPEN_SETTINGS_HOST', section }) as { type?: unknown; ok?: unknown } | undefined
      if (result?.type === 'OPEN_SETTINGS_HOST' && result.ok) return
    } catch { /* said below */ }
    setNote({ text: 'Couldn’t open the StreamPulse page. Try again.' })
  }

  const list = snapshot?.moments
  const mine = useCallback((moment: LibraryMoment) => all || moment.channel === login, [all, login])
  const saved = useMemo<Row[]>(() => (list ?? []).filter(m => m.savedAt !== undefined && mine(m)).map(m => ({ ...m, at: m.savedAt })).sort(newest), [list, mine])
  const watched = useMemo<Row[]>(() => (list ?? []).filter(m => m.jumpedAt !== undefined && mine(m)).map(m => ({ ...m, at: m.jumpedAt })).sort(newest), [list, mine])
  const days = dayHeaders(watched, row => row.at, Date.now())
  const deviceOnly = (snapshot?.deviceBookmarks ?? []).filter(bookmark => all || bookmark.login === login).length
  const syncing = snapshot?.historySync?.state === 'on'
  const prefs = snapshot?.preferences

  // Pictures kept on this browser come from its own storage, all at once; each minute is read as its row comes near view.
  useEffect(() => { pictures.show([...saved, ...watched]) }, [saved, watched, pictures.show])
  const byMinute = useMemo(() => {
    const rows = new Map<string, Row[]>()
    for (const row of [...saved, ...watched]) {
      const key = minuteKey(row)
      if (key) rows.set(key, [...(rows.get(key) ?? []), row])
    }
    return rows
  }, [saved, watched])
  useEffect(() => {
    const box = page.current
    if (!box) return
    const shown = box.querySelectorAll<HTMLElement>('[data-minute]')
    const ask = (el: Element) => minutes.show(byMinute.get((el as HTMLElement).dataset.minute!) ?? [])
    if (typeof IntersectionObserver !== 'function') { shown.forEach(ask); return }
    const near = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { ask(entry.target); near.unobserve(entry.target) }
    }, { root: box, rootMargin: '160px 0px' })
    shown.forEach(el => near.observe(el))
    return () => near.disconnect()
  }, [byMinute, minutes.show])

  const minuteFor = (row: Row): Minute | undefined => {
    if (!minuteKey(row)) return false
    const context = minutes.contexts[row.id]
    return !context || context.kind === 'loading' ? undefined : context.kind === 'ready' ? context.value : context.failed ? false : null
  }
  const shotFor = (row: Row): string | undefined => row.offsetSeconds === null ? ''
    : pictures.presentations[row.id]?.image?.url ?? (pictures.looked.has(row.id) ? '' : undefined)

  // A note being written for a save that went (removed elsewhere, or the view changed) closes.
  useEffect(() => { if (editing && !saved.some(row => row.id === editing.row.id)) setEditing(null) }, [saved, editing])

  // Escape closes an open ··· menu, then the note, then the window around the frame. A press outside a menu closes it.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      event.preventDefault()
      if (menu) { menu.opener.focus({ preventScroll: true }); setMenu(null) }
      else if (editing) closeEditor()
      else window.parent.postMessage(WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN)
    }
    function onDown(event: Event) {
      if (menu && !(event.target as Element).closest?.('.pulse-mm-menu') && event.target !== menu.opener) setMenu(null)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown, true)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown, true) }
  }, [menu, editing])

  // The wheel over a Saved card moves the strip sideways while it can; at its end, after a 300 ms pause,
  // or begun anywhere else, the wheel scrolls the page. Any scroll closes a ··· menu.
  useEffect(() => {
    const box = page.current
    if (!box) return
    const gesture = { at: -1e9, strip: false }
    const onWheel = (event: WheelEvent) => {
      const target = event.target as Element
      const track = target.closest?.<HTMLElement>('.pulse-mm-strip')
      if (event.timeStamp - gesture.at > 300) gesture.strip = !!(track && target.closest('.pulse-mm-card'))
      gesture.at = event.timeStamp
      if (!gesture.strip || !track || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
      const max = track.scrollWidth - track.clientWidth
      if (event.deltaY > 0 ? track.scrollLeft >= max - 1 : track.scrollLeft <= 1) { gesture.strip = false; return }
      event.preventDefault()
      track.scrollLeft = Math.max(0, Math.min(max, track.scrollLeft + event.deltaY))
    }
    const onScroll = () => setMenu(null)
    box.addEventListener('wheel', onWheel, { passive: false })
    box.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => { box.removeEventListener('wheel', onWheel); box.removeEventListener('scroll', onScroll, { capture: true }) }
  }, [])

  // The arrows and the right-edge fade follow where the strip is.
  useEffect(() => {
    const track = strip.current
    if (!track) return
    const sync = () => {
      const max = track.scrollWidth - track.clientWidth
      const next = [track.scrollLeft > 1, track.scrollLeft < max - 1]
      setEnds(current => current[0] === next[0] && current[1] === next[1] ? current : next)
    }
    sync()
    track.addEventListener('scroll', sync, { passive: true })
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(sync) : null
    observer?.observe(track)
    return () => { track.removeEventListener('scroll', sync); observer?.disconnect() }
  }, [saved.length])

  // Focus goes into a ··· menu as it opens, and into the note as it opens.
  useEffect(() => { if (menu) document.querySelector<HTMLElement>('.pulse-mm-menu button')?.focus({ preventScroll: true }) }, [menu?.key])
  useEffect(() => { if (editing) document.getElementById('pulse-wf-note-text')?.focus({ preventScroll: true }) }, [editing?.row.id])

  function slide(direction: number) {
    const track = strip.current
    track?.scrollBy?.({ left: direction * Math.max(CARD, Math.floor(track.clientWidth / CARD) * CARD), behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  // ← → Home End move between cards, as in the panel.
  function onStripKey(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') return
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-stop]')]
    const index = stops.indexOf(event.target as HTMLElement)
    const next = index < 0 ? null : resolveGamesPlayedKeyboardTarget(event.key, index, stops.length)
    if (next === null) return
    event.preventDefault()
    stops[next]!.focus()
  }

  function toggleMenu(event: MouseEvent<HTMLButtonElement>, row: Row, isSaved: boolean) {
    const opener = event.currentTarget
    const key = `${isSaved ? 's' : 'h'}${row.id}`
    if (menu?.key === key) { setMenu(null); return }
    const at = opener.getBoundingClientRect()
    const right = window.innerWidth - at.right
    setMenu({ key, row, saved: isSaved, opener, style: at.bottom + 112 > window.innerHeight ? { bottom: window.innerHeight - at.top + 4, right } : { top: at.bottom + 4, right } })
  }

  /** A menu item: the menu closes, focus goes back to its ···, then the item runs. */
  function pick(item: () => unknown) {
    menu?.opener.focus({ preventScroll: true })
    setMenu(null)
    void item()
  }

  /** Focus to a row's ··· (`key`: s or h, then the moment's id), once it is drawn. */
  function focusMore(key: string) {
    requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>('[data-more-for]')].find(el => el.dataset.moreFor === key)?.focus({ preventScroll: true }))
  }
  /** Focus to Undo, once it is drawn: the row and its ··· are gone. */
  const focusUndo = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('.pulse-mm-status button')?.focus({ preventScroll: true }))

  async function copy(row: Row) {
    try { await copyLink(videoUrl(row)!); setNote({ text: 'Link copied.' }) } catch { setNote({ text: 'Couldn’t copy the link.' }) }
  }

  async function removeSave(row: Row) {
    if (!await run({ kind: 'unsave', id: row.id }, 'Couldn’t remove it.')) return
    setNote({ text: 'Removed from Saved.', action: { label: 'Undo', run: () => void undoRemove(row) } })
    focusUndo()
  }
  /** Back with the time it was saved, then its note, as the StreamPulse page's Undo does. */
  async function undoRemove(row: Row) {
    const next = await run({ kind: 'save', reference: row, savedAt: row.savedAt }, 'Couldn’t put it back.')
    if (!next) return
    // Signed in, the account makes it again under a new id: find it by channel and spot.
    const back = next.moments.find(m => m.id === row.id && m.savedAt !== undefined)
      ?? next.moments.find(m => m.savedAt !== undefined && m.channel === row.channel && spots(m).some(at => spots(row).includes(at)))
    if (row.note && back && back.note !== row.note && !await run({ kind: 'edit', id: back.id, note: row.note }, 'Back in Saved, without its note.')) return
    setNote({ text: 'Back in Saved.' })
    if (back) focusMore(`s${back.id}`)
  }

  async function removeVisit(row: Row) {
    const jumpedAt = row.jumpedAt
    if (jumpedAt === undefined || !await run({ kind: 'remove-visit', reference: row }, 'Couldn’t remove it.')) return
    setNote({ text: 'Removed from History.', action: { label: 'Undo', run: () => void undoRemoveVisit(row, jumpedAt) } })
    focusUndo()
  }
  async function undoRemoveVisit(row: Row, jumpedAt: number) {
    if (!await run({ kind: 'restore-visit', reference: row, jumpedAt }, 'Couldn’t put it back.')) return
    setNote({ text: 'Back in History.' })
    focusMore(`h${row.id}`)
  }

  function closeEditor() {
    const id = editing?.row.id
    setEditing(null)
    if (id) focusMore(`s${id}`)
  }
  async function saveNote() {
    if (!editing) return
    const error = validateNote(editing.text)
    if (error) { setEditing({ ...editing, error }); return }
    if (!await run({ kind: 'edit', id: editing.row.id, note: editing.text }, 'Couldn’t save the note.')) return
    setNote({ text: editing.text ? 'Note saved.' : 'Note removed.' })
    closeEditor()
  }

  /** Longer here; a shorter keep drops History, so it is the StreamPulse page's. */
  function keep(value: Keep) {
    if (!prefs) return
    const days = Number(value) as 7 | 30 | 90
    if (days === prefs.retentionDays) return
    if (days < prefs.retentionDays) {
      setNote({ text: 'Keeping History for less time drops older moments. Change it on the StreamPulse page.', action: { label: 'Open page', run: () => void openPage('moments-storage') } })
      return
    }
    void run({ kind: 'preferences', value: { captureHistory: prefs.captureHistory, retentionDays: days } }, 'Couldn’t change that. Try again.')
      .then(next => { if (next) setNote({ text: `History is kept for ${days} days.` }) })
  }

  const more = (row: Row, isSaved: boolean, stop?: boolean) => {
    const key = `${isSaved ? 's' : 'h'}${row.id}`
    // A History entry with no link to copy and nothing it may do has no menu.
    if (!isSaved && !videoUrl(row) && syncing) return null
    return <button type="button" className="pulse-mm-more" aria-label={`More for ${row.title}`} title="More actions" aria-expanded={menu?.key === key}
      aria-controls={menu?.key === key ? 'pulse-mm-menu' : undefined} data-stop={stop || undefined} data-more-for={key} onClick={event => toggleMenu(event, row, isSaved)}>···</button>
  }

  const loading = !snapshot && !problem
  return (
    <div className="pulse-wf">
      <main ref={page} className="pulse-sw-page" aria-busy={loading || undefined}>
        <div className="pulse-sw-head">
          <div><h3 className="pulse-sw-h">My Moments</h3><p className="pulse-sw-intro">What you saved and what you watched.</p></div>
          {login ? <ChoicePicker kind="density" groupLabel="Channels" options={VIEWS} value={all ? 'all' : 'this'}
            onChange={next => { setAll(next === 'all'); setMenu(null) }} /> : null}
        </div>
        {!snapshot && problem ? <div className="pulse-mm-note" role="alert"><p>{problem}</p>
          <button type="button" className="pulse-quiet-btn" onClick={refresh}>Retry</button></div> : <>
          <div className="pulse-mm-h"><h4>Saved</h4>{saved.length ? <>
            <span>{moments(saved.length)}</span>
            <button type="button" className="pulse-games-arrow" aria-label="Previous saves" title="Previous saves" disabled={!ends[0]} onClick={() => slide(-1)}>‹</button>
            <button type="button" className="pulse-games-arrow" aria-label="Next saves" title="Next saves" disabled={!ends[1]} onClick={() => slide(1)}>›</button>
          </> : null}</div>
          {loading ? <ul className="pulse-mm-strip" aria-hidden="true">{[0, 1, 2].map(n => <li key={n} className="pulse-mm-card pulse-mm-wait"><i /><span /></li>)}</ul>
            : saved.length ? <ul ref={strip} className="pulse-mm-strip" data-more={ends[1] || undefined} onKeyDown={onStripKey}>
              {saved.map(row => <Card key={row.id} row={row} minute={minuteFor(row)} shot={shotFor(row)} more={more} channel={all} />)}</ul>
              : <div className="pulse-mm-note"><p>{all ? 'Nothing saved yet.' : 'Nothing saved on this channel yet.'}</p>
                <p className="pulse-mm-hint">Press the bookmark on a moment and it shows here.</p></div>}
          {deviceOnly ? <p className="pulse-mm-hint">{moments(deviceOnly)} saved on this browser only {deviceOnly === 1 ? 'is' : 'are'} on the StreamPulse page.</p> : null}
          {editing ? <div className="pulse-wf-note">
            <label htmlFor="pulse-wf-note-text">Note · {editing.row.title}</label>
            <textarea id="pulse-wf-note-text" className="pulse-settings-title-input" rows={3} maxLength={NOTE_LIMIT} value={editing.text}
              aria-invalid={editing.error ? true : undefined} aria-describedby={editing.error ? 'pulse-wf-note-error' : undefined}
              onChange={event => setEditing({ ...editing, text: event.target.value, error: null })} />
            {editing.error ? <p id="pulse-wf-note-error" role="alert">{editing.error}</p> : null}
            <div className="pulse-sw-buttons">
              <button type="button" className="pulse-secondary-btn" disabled={editing.text === editing.row.note} onClick={() => void saveNote()}>Save note</button>
              <button type="button" className="pulse-quiet-btn" onClick={closeEditor}>Cancel</button>
            </div>
          </div> : null}
          {loading ? null : <>
            <div className="pulse-mm-h pulse-mm-h-past"><h4>History</h4><span>{all ? 'every channel' : 'on this channel'}, played 10 s or more</span></div>
            {watched.length ? <ul className="pulse-mm-past">{watched.flatMap((row, index) => [
              days[index] ? <li key={`day-${days[index]!.key}`} className="pulse-mm-day"><h5>{days[index]!.label}</h5></li> : null,
              <PastRow key={row.id} row={row} minute={minuteFor(row)} shot={shotFor(row)} more={more} channel={all} />,
            ])}</ul> : <div className="pulse-mm-note"><p>{prefs?.captureHistory === false ? 'History is paused.' : all ? 'Nothing watched yet.' : 'Nothing watched on this channel yet.'}</p></div>}
          </>}
          {prefs ? <div className="pulse-mm-keep"><div className="pulse-sw-card">
            <div className="pulse-sw-row">
              <span>Keep history for<span className="pulse-sw-hint">{prefs.captureHistory ? 'Bookmarks don’t expire with history.' : 'History is paused; the StreamPulse page turns it back on.'}</span></span>
              <fieldset className="pulse-sw-three" disabled={!prefs.captureHistory}><ChoicePicker kind="density" groupLabel="Keep history for" options={KEEP} value={String(prefs.retentionDays) as Keep} onChange={keep} /></fieldset>
            </div>
            <div className="pulse-sw-row">
              <span>Clear history<span className="pulse-sw-hint">On the StreamPulse page, with sync and backup.</span></span>
              <button type="button" className="pulse-secondary-btn" onClick={() => void openPage('moments-storage')}>Clear history<ButtonIcon to="away" /></button>
            </div>
          </div></div> : null}
        </>}
      </main>
      <p className="pulse-mm-status" role="status">{note ? <>{note.text}{note.action ? <button type="button" className="pulse-quiet-btn" onClick={note.action.run}>{note.action.label}</button> : null}</> : null}</p>
      {menu ? <div id="pulse-mm-menu" className="pulse-mm-menu" style={menu.style}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node) && event.relatedTarget !== menu.opener) setMenu(null) }}>
        {videoUrl(menu.row) ? <button type="button" onClick={() => pick(() => copy(menu.row))}>Copy link</button> : null}
        {menu.saved ? <>
          <button type="button" onClick={() => pick(() => setEditing({ row: menu.row, text: menu.row.note, error: null }))}>{menu.row.note ? 'Edit note' : 'Note'}</button>
          <button type="button" onClick={() => pick(() => removeSave(menu.row))}>Remove</button>
        </> : syncing ? null : <button type="button" onClick={() => pick(() => removeVisit(menu.row))}>Remove from History</button>}
      </div> : null}
    </div>
  )
}

/** Opened on its own, not in the window: the StreamPulse page has My Moments. */
export function FramedAlone() {
  return (
    <main className="pulse-wf-alone">
      <h3 className="pulse-sw-h">My Moments</h3>
      <p>This page opens inside StreamPulse’s settings on Twitch. The StreamPulse page has all of My Moments.</p>
      <a className="pulse-secondary-btn" href={chrome.runtime.getURL('options/index.html#moments')}>Open the StreamPulse page<ButtonIcon to="stay" /></a>
    </main>
  )
}

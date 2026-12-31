import { t } from './uiText.ts'
import { FeedbackButton } from './FeedbackButton.tsx'
import { ButtonIcon } from './ButtonIcon.tsx'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import type { PulseBookmark } from '../shared/messages.ts'
import type { ChannelHistoryItem } from '../shared/myMoments.ts'
import { keptVodOriginDelta } from '../shared/vodOriginAlignment.ts'
import { replayAvailability, videoUrl } from './library/model.ts'
import { dayHeaders } from './library/momentDays.ts'
import { resolveGamesPlayedKeyboardTarget } from './gameArt.ts'
import { Card, minuteKey, minuteOf, objectUrl, openPanelMomentReplay, PastRow, shotKey, shotOf, spots, type Minute, type MomentRow } from './myMomentsCards.tsx'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'
import { EXIT_MS } from './useExitPresence.ts'

export interface MyMomentsPanelProps {
  open: boolean
  /** Back, Escape and the bar's bookmark close it; the overlay owns the state. */
  onClose: () => void
  login: string
  displayName?: string
  /** The VOD this page plays: the worker checks a VOD page's ask against it. */
  contextVodId?: string
  /** That VOD and how far its archive starts after the stream, from the panel's payload, for a save on it. */
  vodId?: string
  vodOriginDeltaSeconds?: number
  /** Opens the Settings window's My Moments on every channel; without it, All channels opens the StreamPulse page. */
  onAllChannels?: () => void
}

/** A save (`item`, `at` = saved) or a History entry (`at` = watched), with the game kept beside it. */
type Row = MomentRow & { item?: PulseBookmark }
type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; login: string; items: PulseBookmark[]; more: boolean }
type Menu = { key: string; row: Row; saved: boolean; opener: HTMLElement; style: CSSProperties }

const LIMIT = 100
/** At most this many minute reads at once, as on the full page (F1). */
const ASKS = 4
/** A Saved card's width and the gap after it: the arrows move by whole cards. */
const CARD = 156

/** The bridge's answer once this tab has lost the extension (it updated or reloaded): only a reload helps. */
const cut = (result: unknown): boolean => (result as { error?: unknown } | null)?.error === 'extension_context_invalidated'
/** ★D1: what the panel's own card says, with the one thing that works. */
const Disconnected = () => <><span>{t('Extension disconnected')}</span><button type="button" className="pulse-quiet-btn" onClick={() => window.location.reload()}>{t('Reload page')}</button></>

/**
 * ★ N1: this channel's saves as a sideways strip and its History as a list,
 * inside the panel, with ← Back. It slides in over the panel from the bar's
 * bookmark and lists only what the panel may already read: the channel it
 * shows (LIST_BOOKMARKS and CHANNEL_HISTORY, 'twitch-channel-or-vod') and the
 * frames this device kept with them (KEPT_PICTURES, the same check). Every
 * channel, notes and clearing stay on the full My Moments page, which the
 * foot link opens. Loaded from its own file (content/my-moments.js).
 */
export function MyMomentsPanel(props: MyMomentsPanelProps) {
  const [seen, setSeen] = useState(props.open)
  if (props.open && !seen) setSeen(true)
  return <MomentsView {...props} seen={seen} />
}

function MomentsView({ open, onClose, login, contextVodId, vodId, vodOriginDeltaSeconds, onAllChannels, seen }: MyMomentsPanelProps & { seen: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const [past, setPast] = useState<{ login: string; items: ChannelHistoryItem[] } | null>(null)
  const [asks, setAsks] = useState(0)
  const [openError, setOpenError] = useState(false)
  // This tab lost the extension: Retry and the page link would fail the same way.
  const [gone, setGone] = useState(false)
  const [note, setNote] = useState<{ text: string; undo?: () => void } | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [ends, setEnds] = useState([false, false])
  const list = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLUListElement>(null)
  const [minutes, setMinutes] = useState<Record<string, Minute>>({})
  const reads = useRef({ asked: new Set<string>(), waiting: [] as Array<{ key: string; run: () => void }>, running: 0 })

  /**
   * One row's minute (L1), read by the worker from the public minutes API, as
   * the full page reads it: the panel asks only on its own channel or VOD page,
   * a few at a time, once per minute. A failed read is asked again at the next
   * opening.
   */
  function ask(key: string) {
    const r = reads.current
    if (r.asked.has(key)) return
    r.asked.add(key)
    const [streamId, offset] = key.split('|')
    const run = () => {
      r.running += 1
      void Promise.resolve(sendBackgroundMessage({ type: 'MOMENT_MINUTE', streamId: streamId!, offsetSeconds: Number(offset), login, ...(contextVodId ? { contextVodId } : {}) }))
        .then(result => 'type' in result && result.type === 'MOMENT_MINUTE' && !result.error ? result.context : false, () => false as const)
        .then(minute => {
          if (minute === false) r.asked.delete(key)
          setMinutes(current => ({ ...current, [key]: minute }))
        })
        .finally(() => { r.running -= 1; r.waiting.shift()?.run() })
    }
    if (r.running < ASKS) run()
    else r.waiting.push({ key, run })
  }

  /** Reads not started yet are dropped when the view closes or its rows change; the rows still shown ask again. */
  function dropWaiting() {
    const r = reads.current
    for (const { key } of r.waiting.splice(0)) r.asked.delete(key)
  }

  // A fresh list and History on each opening, or Retry; an answer for an older ask, or another channel, is dropped.
  useEffect(() => {
    if (!open) { setMenu(null); setNote(null); return }
    let current = true
    // Reopened on the same channel, the last list stays while the fresh one comes; another channel, or Retry, shows loading.
    setLoad(previous => previous.kind === 'ready' && previous.login === login ? previous : { kind: 'loading' })
    const page = contextVodId ? { contextVodId } : {}
    void Promise.resolve(sendBackgroundMessage({ type: 'LIST_BOOKMARKS', login, ...page, limit: LIMIT }))
      .then(result => {
        if (!current) return
        if (cut(result)) setGone(true)
        if (!('type' in result) || result.type !== 'BOOKMARKS' || result.error) { setLoad({ kind: 'failed' }); return }
        setLoad({ kind: 'ready', login, items: result.items.filter(item => item.login === login), more: !!result.nextCursor })
      })
      .catch(() => { if (current) setLoad({ kind: 'failed' }) })
    // History shows only when it has entries, so a failed read leaves it out.
    void Promise.resolve(sendBackgroundMessage({ type: 'CHANNEL_HISTORY', login, ...page }))
      .then(result => { if (current && 'type' in result && result.type === 'CHANNEL_HISTORY' && !result.error) setPast({ login, items: result.items.filter(item => item.channel === login) }) })
      .catch(() => undefined)
    return () => { current = false }
  }, [open, asks, login, contextVodId])

  // On each opening: the view fills the panel above the bar, under its top, and follows a resize;
  // focus moves to Back, as it does on the board.
  useEffect(() => {
    const view = root.current
    const bar = view?.parentElement
    const shell = view?.closest('.pulse-shell')
    if (!open || !view || !bar || !shell) return
    const fit = () => {
      const top = shell.querySelector('.pulse-panel-body')?.getBoundingClientRect().top ?? shell.getBoundingClientRect().top
      view.style.height = `${Math.max(120, bar.getBoundingClientRect().bottom + 14 - top)}px`
    }
    fit()
    view.querySelector<HTMLElement>('.pulse-mm-back')?.focus({ preventScroll: true })
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
    observer?.observe(shell)
    return () => observer?.disconnect()
  }, [open])

  // Escape, from the view or the bar, closes an open ··· menu first, then the view, putting focus back on the bookmark.
  useEffect(() => {
    const view = root.current
    const bar = view?.parentElement
    if (!open || !bar) return
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (menu) { menu.opener.focus({ preventScroll: true }); setMenu(null) } else back()
    }
    // A press outside an open menu, or any scroll, closes it.
    function onDown(event: Event) {
      if (menu && !(event.target as Element).closest?.('.pulse-mm-menu') && event.target !== menu.opener) setMenu(null)
    }
    bar.addEventListener('keydown', onKey)
    view!.addEventListener('pointerdown', onDown, true)
    return () => { bar.removeEventListener('keydown', onKey); view!.removeEventListener('pointerdown', onDown, true) }
  }, [open, onClose, menu])

  // The wheel over a Saved card moves the strip sideways while it can; at its end, after a 300 ms pause,
  // or begun anywhere else, the wheel scrolls the panel. Any scroll closes a ··· menu.
  useEffect(() => {
    const box = list.current
    if (!open || !box) return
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
  }, [open])

  // Focus goes into a ··· menu as it opens.
  // A removed card takes its ··· with it, so focus waits on Undo.
  useEffect(() => { if (note?.undo) root.current?.querySelector<HTMLElement>('.pulse-mm-status button')?.focus({ preventScroll: true }) }, [note])
  useEffect(() => { if (menu) root.current?.querySelector<HTMLElement>('.pulse-mm-menu button')?.focus({ preventScroll: true }) }, [menu?.key])

  function back() {
    onClose()
    root.current?.parentElement?.querySelector<HTMLElement>('.pulse-bar-moments')?.focus({ preventScroll: true })
  }

  async function openPage() {
    setOpenError(false)
    try {
      const result = await sendBackgroundMessage({ type: 'OPEN_SETTINGS_HOST', section: 'moments' })
      if (cut(result)) setGone(true)
      else if (('error' in result && result.error) || !('type' in result) || result.type !== 'OPEN_SETTINGS_HOST') setOpenError(true)
    } catch { setOpenError(true) }
  }

  // Another channel's list never shows under this one's name; the payload's VOD reshapes rows without a new ask.
  const ready = load.kind === 'ready' && load.login === login ? load : null
  const state = ready ? 'ready' : load.kind === 'failed' ? 'failed' : 'loading'
  const saved = useMemo(() => (ready?.items ?? []).map(item => toRow(item, vodId, vodOriginDeltaSeconds))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || a.id.localeCompare(b.id)), [ready, vodId, vodOriginDeltaSeconds])
  const watched = useMemo<Row[]>(() => past?.login === login ? past.items.map(item => ({ ...item, at: item.jumpedAt })) : [], [past, login])
  const days = dayHeaders(watched, row => row.at, Date.now())
  const savedSpots = new Set(saved.flatMap(spots))

  // Each row's minute is read when the row comes near view, so a long list never asks for all of them at once.
  useEffect(() => {
    const box = list.current
    if (!open || !box) return
    const rowsShown = box.querySelectorAll<HTMLElement>('[data-minute]')
    if (typeof IntersectionObserver !== 'function') { rowsShown.forEach(el => ask(el.dataset.minute!)); return dropWaiting }
    const near = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { ask((entry.target as HTMLElement).dataset.minute!); near.unobserve(entry.target) }
    }, { root: box, rootMargin: '160px 0px' })
    rowsShown.forEach(el => near.observe(el))
    return () => { near.disconnect(); dropWaiting() }
  }, [open, saved, watched])

  // ★E (4 Dec): each row's kept picture, the frame saved with it on this device, as on the full page. Asked once per
  // opening; the worker answers for this channel only, and nothing while pictures are off. Closing drops them all, so a
  // picture turned off, cleared or signed out of never shows again, and an answer that comes after is dropped too.
  // A row asked and answered with no frame holds '', so its tile can say No picture without guessing early.
  const shots = useRef({ asked: new Set<string>(), urls: [] as string[], round: 0 })
  const [pictures, setPictures] = useState<Record<string, string>>({})
  const forget = () => { const s = shots.current; s.round++; s.asked.clear(); return s.urls.splice(0) }
  useEffect(() => () => forget().forEach(url => URL.revokeObjectURL(url)), [])
  useEffect(() => {
    if (open) return
    // The frames stay through the view's exit slide, then go; opening again sooner drops them at once and asks afresh.
    const urls = forget()
    let done = false
    const drop = () => {
      if (done) return
      done = true
      urls.forEach(url => URL.revokeObjectURL(url))
      setPictures(current => Object.keys(current).length ? {} : current)
    }
    const timer = setTimeout(drop, prefersReducedMotion() ? 0 : EXIT_MS)
    return () => { clearTimeout(timer); drop() }
  }, [open])
  useEffect(() => {
    const s = shots.current, round = s.round
    if (!open) return
    const rows = new Map<string, Row>()
    for (const row of [...saved, ...watched]) {
      const key = shotKey(row)
      if (key && rows.size < 150 && !s.asked.has(key)) { s.asked.add(key); rows.set(key, row) }
    }
    if (!rows.size) return
    const asked = [...rows]
    void call({ type: 'KEPT_PICTURES', login, ...(contextVodId ? { contextVodId } : {}), moments: asked.map(([, row]) => ({
      ...(row.streamId ? { streamId: row.streamId } : {}), ...(row.vodId ? { vodId: row.vodId } : {}), offsetSeconds: Math.floor(row.offsetSeconds!) })) }, 'KEPT_PICTURES')
      .then(result => {
        if (round !== s.round) return
        const found: Record<string, string> = {}
        const kept = result?.pictures as ({ image?: unknown } | null)[] | undefined
        asked.forEach(([key], index) => {
          const url = objectUrl(kept?.[index]?.image)
          if (url) s.urls.push(url)
          found[key] = url ?? ''
        })
        setPictures(current => ({ ...current, ...found }))
      })
  }, [open, saved, watched])

  // The arrows and the right-edge fade follow where the strip is.
  useEffect(() => {
    const track = strip.current
    if (!open || !track) return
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
  }, [open, saved.length])

  function slide(direction: number) {
    const track = strip.current
    track?.scrollBy?.({ left: direction * Math.max(CARD, Math.floor(track.clientWidth / CARD) * CARD), behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  // ← → Home End move between cards, as in the panel's Games played strip.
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
    const view = root.current
    if (menu?.key === key || !view) { setMenu(null); return }
    const box = view.getBoundingClientRect(), at = opener.getBoundingClientRect()
    const right = box.right - at.right
    setMenu({ key, row, saved: isSaved, opener, style: at.bottom + 190 > box.bottom ? { bottom: box.bottom - at.top + 4, right } : { top: at.bottom - box.top + 4, right } })
  }

  /** A menu item: the menu closes, focus goes back to its ···, then the item runs. */
  function pick(run: () => unknown) {
    menu?.opener.focus({ preventScroll: true })
    setMenu(null)
    void run()
  }

  /** The worker's answer of that type, or null for a failure (a lost extension also says so in the foot). */
  async function call(message: Parameters<typeof sendBackgroundMessage>[0], type: string): Promise<Record<string, unknown> | null> {
    try {
      const result = await sendBackgroundMessage(message) as unknown as Record<string, unknown>
      if (cut(result)) setGone(true)
      return result?.type === type && !result.error && result.ok !== false ? result : null
    } catch { return null }
  }

  const keep = (item: PulseBookmark | null, drop?: string) => setLoad(current => current.kind === 'ready'
    ? { ...current, items: [...(item ? [item] : []), ...current.items.filter(other => other.id !== (item?.id ?? drop))] } : current)

  async function copy(row: Row) {
    try { await navigator.clipboard.writeText(videoUrl(row)!); setNote({ text: 'Link copied.' }) } catch { setNote({ text: 'Couldn’t copy the link.' }) }
  }

  async function remove(row: Row) {
    const item = row.item!
    const done = await call({ type: 'REMOVE_BOOKMARK', id: item.id, login: item.login, ...(item.streamId ? { streamId: item.streamId } : {}),
      ...(item.vodId ? { vodId: item.vodId } : {}), ...(contextVodId ? { contextVodId } : {}) }, 'REMOVE_BOOKMARK')
    if (!done) { setNote({ text: 'Couldn’t remove it.' }); return }
    keep(null, item.id)
    setNote({ text: 'Removed.', undo: () => void save(row, item.id) })
  }

  /** History's Save, and Undo of a remove (`restoreOf`: the worker puts back the note it kept on this device). */
  async function save(row: Row, restoreOf?: string) {
    const label = row.item ? row.item.label : row.title
    const delta = row.vodId ? keptVodOriginDelta(row.vodOriginDeltaSeconds) : undefined
    const result = await call({ type: 'SAVE_BOOKMARK', bookmark: { login, ...(row.streamId ? { streamId: row.streamId } : {}), ...(row.vodId ? { vodId: row.vodId } : {}),
      offsetSeconds: Math.floor(row.offsetSeconds!), ...(label ? { label } : {}), ...(row.item?.notes ? { notes: row.item.notes } : {}), source: 'extension' },
    ...(restoreOf ? { restoreOf } : {}), ...(delta === undefined ? {} : { vodOriginDeltaSeconds: delta }), ...(row.game ? { game: row.game } : {}) }, 'BOOKMARK')
    if (!result) { setNote({ text: restoreOf ? 'Couldn’t put it back.' : 'Couldn’t save it.' }); return }
    const item = result.item as PulseBookmark
    keep(row.game && !item.game ? { ...item, game: row.game } : item)
    setNote(restoreOf ? null : { text: 'Saved.' })
  }

  /** History's Save: a moment with a position that isn't saved already. */
  const savable = (row: Row) => row.offsetSeconds !== null && !spots(row).some(at => savedSpots.has(at))
  const more = (row: Row, isSaved: boolean, stop?: boolean) => {
    const key = `${isSaved ? 's' : 'h'}${row.id}`
    // A History entry with no link to copy and nothing to save has no menu.
    if (!isSaved && !videoUrl(row) && !savable(row)) return null
    return <button type="button" className="pulse-mm-more" aria-label={`More for ${row.title}`} title="More actions" aria-expanded={menu?.key === key}
      aria-controls={menu?.key === key ? 'pulse-mm-menu' : undefined} data-stop={stop || undefined} onClick={event => toggleMenu(event, row, isSaved)}>···</button>
  }

  return (
    <div ref={root} className="pulse-mm" role="region" aria-label={t('My Moments')} data-open={open || undefined} {...(open ? null : { inert: '' })}>
      {seen ? <>
        <div className="pulse-mm-nav">
          <button type="button" className="pulse-mm-back" onClick={back}>← Back</button>
          <h3>{t('My Moments')}</h3>
        </div>
        <div ref={list} className="pulse-mm-list" aria-busy={state === 'loading' || undefined}>
          {state === 'failed' ? gone ? <div className="pulse-mm-note pulse-mm-gone" role="alert"><Disconnected /></div>
            : <div className="pulse-mm-note" role="alert"><p>Couldn’t load this channel’s saves.</p>
              <button type="button" className="pulse-quiet-btn" onClick={() => setAsks(n => n + 1)}>{t('Retry')}</button><FeedbackButton area="moments" /></div> : <>
            <div className="pulse-mm-h"><h4>{t('Saved')}</h4>{saved.length ? <>
              <span>{saved.length}{ready?.more ? '+' : ''} on this channel</span>
              <button type="button" className="pulse-games-arrow" aria-label="Previous saves" title="Previous saves" disabled={!ends[0]} onClick={() => slide(-1)}>‹</button>
              <button type="button" className="pulse-games-arrow" aria-label="Next saves" title="Next saves" disabled={!ends[1]} onClick={() => slide(1)}>›</button>
            </> : null}</div>
            {state === 'loading' ? <ul className="pulse-mm-strip" aria-hidden="true">{[0, 1, 2].map(n => <li key={n} className="pulse-mm-card pulse-mm-wait"><i /><span /></li>)}</ul>
              : saved.length ? <ul ref={strip} className="pulse-mm-strip" data-more={ends[1] || undefined} onKeyDown={onStripKey}>
                {saved.map(row => <Card key={row.id} row={row} minute={minuteOf(row, minutes)} shot={shotOf(row, pictures)} more={more} onOpen={openPanelMomentReplay} />)}</ul>
                : <div className="pulse-mm-note"><p>Nothing saved on this channel yet.</p><p className="pulse-mm-hint">Press the bookmark on a moment and it shows here.</p></div>}
            {ready?.more ? <p className="pulse-mm-hint pulse-mm-more-hint">The newest {LIMIT} are here; the full page has the rest.</p> : null}
          </>}
          {watched.length ? <>
            <div className="pulse-mm-h pulse-mm-h-past"><h4>{t('History')}</h4><span>on this channel, played 10 s or more</span></div>
            <ul className="pulse-mm-past">{watched.flatMap((row, index) => [
              days[index] ? <li key={`day-${days[index]!.key}`} className="pulse-mm-day"><h5>{days[index]!.label}</h5></li> : null,
              <PastRow key={row.id} row={row} minute={minuteOf(row, minutes)} shot={shotOf(row, pictures)} more={more} onOpen={openPanelMomentReplay} />,
            ])}</ul>
          </> : null}
        </div>
        <p className="pulse-mm-status" role="status">{note ? <>{note.text}{note.undo ? <button type="button" className="pulse-quiet-btn" onClick={note.undo}>{t('Undo')}</button> : null}</> : null}</p>
        {/* Disconnected: the foot says so and offers Reload page, unless the list above already does. */}
        {gone && state === 'failed' ? null : <div className="pulse-mm-foot" role={gone ? 'alert' : undefined}>
          {gone ? <Disconnected /> : <>
            {onAllChannels
              ? <button type="button" className="pulse-quiet-btn pulse-mm-page" onClick={onAllChannels}>{t('All channels')}<ButtonIcon to="stay" /></button>
              : <button type="button" className="pulse-quiet-btn pulse-mm-page" onClick={() => void openPage()}>{t('All channels')}<ButtonIcon to="away" /></button>}
            {openError ? <span>Couldn’t open it. Try again.</span> : null}
          </>}
        </div>}
        {menu ? <div id="pulse-mm-menu" className="pulse-mm-menu" style={menu.style}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node) && event.relatedTarget !== menu.opener) setMenu(null) }}>
          {videoUrl(menu.row) ? <button type="button" onClick={() => pick(() => copy(menu.row))}>Copy link</button> : null}
          {menu.saved ? <>
            <button type="button" onClick={() => pick(openPage)}>Note</button>
            <button type="button" onClick={() => pick(() => remove(menu.row))}>{t('Remove')}</button>
          </> : savable(menu.row) ? <button type="button" onClick={() => pick(() => save(menu.row))}>{t('Save')}</button> : null}
        </div> : null}
      </> : null}
    </div>
  )
}

/** The full page's mapping (deviceSaveMoments): a save on the VOD this page plays takes that VOD's start delta from the payload. */
function toRow(item: PulseBookmark, vodId: string | undefined, vodOriginDeltaSeconds: number | undefined): Row {
  const savedAt = Date.parse(item.createdAt)
  const offsetSeconds = Number.isFinite(item.offsetSeconds) ? item.offsetSeconds : null
  const itemVod = item.vodId ?? null
  // A save kept on this device carries its own delta; an account's has none, so the payload's applies to its VOD.
  const own = (item as { vodOriginDeltaSeconds?: number }).vodOriginDeltaSeconds
  const delta = itemVod ? keptVodOriginDelta(own ?? (itemVod === vodId ? vodOriginDeltaSeconds : undefined)) : undefined
  return {
    id: item.id, channel: item.login, title: item.label || 'Saved moment', vodId: itemVod, streamId: item.streamId, offsetSeconds, item,
    ...(delta === undefined ? {} : { vodOriginDeltaSeconds: delta }),
    availability: replayAvailability({ vodId: itemVod, offsetSeconds }, Number.isFinite(savedAt) ? savedAt : undefined),
    ...(Number.isFinite(savedAt) ? { at: savedAt } : {}),
    ...(item.game ? { game: item.game } : {}),
  }
}

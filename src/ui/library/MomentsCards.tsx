import { t } from '../uiText.ts'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PulseThemedSelect } from '../PulseThemedSelect.tsx'
import { Card, minuteKey, PastRow, type Minute } from '../myMomentsCards.tsx'
import { buildAnalyticsUrl, DEFAULT_WEB_ANALYTICS_BASE_URL } from '../../shared/analyticsLinks.ts'
import { videoUrl, visibleMoments, type LibraryMoment, type LibrarySnapshot, type MomentReference } from './model.ts'
import { safePresentationUrl, type MomentPresentation } from './MomentMedia.tsx'
import type { MomentContextState } from './MomentPreview.tsx'
import { dayHeaders } from './momentDays.ts'

/** A save (`at` = saved) or a History entry (`at` = watched), as the Settings window lists them. */
type Row = LibraryMoment & { at?: number }
type Menu = { key: string; row: Row; saved: boolean; opener: HTMLElement; style: CSSProperties }

/** Cards or rows shown at first, and added by each Show more. */
const STEP = 12
const moments = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'moment' : 'moments'}`

export interface MomentsCardsProps {
  snapshot: LibrarySnapshot
  clock: number
  busy: boolean
  contexts?: Readonly<Record<string, MomentContextState>> | undefined
  presentations?: Readonly<Record<string, MomentPresentation>> | undefined
  /** Moments whose kept picture was looked for: one with none shows No picture rather than waiting. */
  looked?: ReadonlySet<string> | undefined
  analyticsOrigin?: string | undefined
  /** The account list did not load: Saved stays empty under its notice rather than claiming there are none. */
  accountListUnknown: boolean
  /** Saves kept on this device from before an account was linked, listed below the cards. */
  deviceSaves: number
  deviceSection?: ReactNode
  syncing: boolean
  /** Opened from the panel's View after a jump that joined History: History is brought into view. */
  startOnHistory: boolean
  onShowMoments?: ((moments: readonly LibraryMoment[]) => void) | undefined
  onOpenLink: (moment: MomentReference) => void
  onSave: (reference: MomentReference) => void
  onEdit: (moment: LibraryMoment) => void
  onRemoveSave: (moment: LibraryMoment) => void
  /** Absent while History syncs: synced History clears only as a whole. */
  onRemoveVisit?: ((moment: LibraryMoment) => void) | undefined
  onHistorySwitch: () => void
  onNotice: (text: string) => void
}

/**
 * My Moments on the StreamPulse page, ★M1 (Aron, 6 Dec): the Settings
 * window's cards and History rows (myMomentsCards.tsx), laid out wider. Saved
 * is a grid, History is rows under day headers, with one slim search line and
 * a channel switch set to All channels. Each card or row opens its replay;
 * the rest is in its ··· menu.
 */
export function MomentsCards({ snapshot, clock, busy, contexts, presentations, looked, analyticsOrigin, accountListUnknown, deviceSaves, deviceSection, syncing, startOnHistory,
  onShowMoments, onOpenLink, onSave, onEdit, onRemoveSave, onRemoveVisit, onHistorySwitch, onNotice }: MomentsCardsProps) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [channel, setChannel] = useState('')
  const [savedShown, setSavedShown] = useState(STEP)
  const [pastShown, setPastShown] = useState(STEP)
  const [menu, setMenu] = useState<Menu | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const historyHead = useRef<HTMLDivElement>(null)
  const menuBox = useRef<HTMLDivElement>(null)

  const savedAll = visibleMoments(snapshot, 'saved', '', '', clock)
  const pastAll = visibleMoments(snapshot, 'recent', '', '', clock)
  const channels = [...new Set([...savedAll, ...pastAll].map(moment => moment.channel))].sort()
  // A channel with nothing left listed goes back to All channels.
  const shownChannel = channels.includes(channel) ? channel : ''
  const mine = (moment: LibraryMoment) => !shownChannel || moment.channel === shownChannel
  const saved: Row[] = visibleMoments(snapshot, 'saved', query, '', clock).filter(mine).map(moment => ({ ...moment, at: moment.savedAt }))
  const past: Row[] = visibleMoments(snapshot, 'recent', query, '', clock).filter(mine).map(moment => ({ ...moment, at: moment.jumpedAt }))
  const savedRows = saved.slice(0, savedShown)
  const pastRows = past.slice(0, pastShown)
  const days = dayHeaders(pastRows, row => row.at, clock)
  const filtered = Boolean(query.trim() || shownChannel)
  const capture = snapshot.preferences.captureHistory
  useEffect(() => { setSavedShown(STEP); setPastShown(STEP) }, [query, shownChannel])

  // Minutes and kept pictures are asked for the cards and rows on screen, once per change.
  const listed = [...savedRows, ...pastRows.filter(row => !savedRows.some(save => save.id === row.id))]
  const shown = useRef({ listed, notify: onShowMoments })
  shown.current = { listed, notify: onShowMoments }
  const listedKey = listed.map(row => row.id).join(',')
  useEffect(() => { if (listedKey) shown.current.notify?.(shown.current.listed) }, [listedKey])

  useEffect(() => { if (startOnHistory) historyHead.current?.scrollIntoView?.({ block: 'start' }) }, [startOnHistory])

  const minuteFor = (row: Row): Minute | undefined => {
    if (!minuteKey(row)) return false
    if (!contexts) return null
    const context = contexts[row.id]
    return !context || context.kind === 'loading' ? undefined : context.kind === 'ready' ? context.value : context.failed ? false : null
  }
  const shotFor = (row: Row): string | undefined => {
    if (row.offsetSeconds === null) return ''
    return safePresentationUrl(presentations?.[row.id]?.image?.url) ?? (!looked || looked.has(row.id) ? '' : undefined)
  }
  const analyticsFor = (row: Row) => row.streamId ? buildAnalyticsUrl({ webAnalyticsBaseUrl: analyticsOrigin ?? DEFAULT_WEB_ANALYTICS_BASE_URL,
    channelLogin: row.channel, streamId: row.streamId, offsetSeconds: row.offsetSeconds ?? undefined }) ?? null : null
  /** What a ··· menu offers for a save or a History entry. */
  const actions = (row: Row, isSaved: boolean) => ({
    copy: !!videoUrl(row),
    note: isSaved,
    save: !isSaved && row.savedAt === undefined,
    analytics: analyticsFor(row),
    remove: isSaved || !!onRemoveVisit,
  })

  // Escape closes an open ··· menu and hands focus back to it; so does a Tab that would leave it (the menu
  // sits at the end of the page, so leaving it would land on the footer or out of the page). A press
  // outside, a scroll or a resize closes it.
  useEffect(() => {
    if (!menu) return
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return
      if (event.key === 'Tab') {
        // Document order, enabled items only (a selector list with :not() can come back grouped per selector).
        const items = [...(menuBox.current?.querySelectorAll<HTMLElement>('button, a') ?? [])]
          .filter(element => element instanceof HTMLAnchorElement ? element.hasAttribute('href') : !(element as HTMLButtonElement).disabled)
        const at = items.indexOf(document.activeElement as HTMLElement)
        if (at < 0 || (event.shiftKey ? at > 0 : at < items.length - 1)) return
        event.preventDefault()
        menu.opener.focus({ preventScroll: true })
        setMenu(null)
        return
      }
      if (event.key !== 'Escape') return
      event.preventDefault()
      menu.opener.focus({ preventScroll: true })
      setMenu(null)
    }
    const onDown = (event: Event) => {
      if (!(event.target as Element).closest?.('.pulse-mm-menu') && event.target !== menu.opener) setMenu(null)
    }
    const close = () => setMenu(null)
    // A scroll closes the menu only once it has moved its ···, so the menu would float away from it.
    // A scroll event that lands just after opening (the scroll that brought the ··· into view,
    // or the page keeping its place) leaves the ··· where it was, and the menu stays.
    const at = menu.opener.getBoundingClientRect()
    const onScroll = () => {
      const now = menu.opener.getBoundingClientRect()
      if (Math.abs(now.top - at.top) > 1 || Math.abs(now.left - at.left) > 1) setMenu(null)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('resize', close)
    }
  }, [menu])
  // Opened under its ··· but running past the bottom, the menu goes above it when there is more
  // room there: its last item can't be reached by scrolling. Its real height decides, not the guess in toggleMenu.
  useLayoutEffect(() => {
    const box = menuBox.current
    if (!menu || !box || menu.style.top == null) return
    const view = document.documentElement
    const placed = box.getBoundingClientRect()
    if (placed.bottom <= view.clientHeight) return
    const opener = menu.opener.getBoundingClientRect()
    const above = opener.top - 4
    if (above < placed.height && above <= view.clientHeight - opener.bottom - 4) return
    const bottom = view.clientHeight - opener.top + 4
    setMenu(current => current?.key === menu.key ? { ...current, style: { bottom, right: current.style.right } } : current)
  }, [menu?.key])
  // Focus goes into a ··· menu as it opens.
  useEffect(() => { if (menu) menuBox.current?.querySelector<HTMLElement>('button, a')?.focus({ preventScroll: true }) }, [menu?.key])

  function toggleMenu(event: MouseEvent<HTMLButtonElement>, row: Row, isSaved: boolean) {
    const opener = event.currentTarget
    const key = `${isSaved ? 's' : 'h'}${row.id}`
    if (menu?.key === key) { setMenu(null); return }
    // Fixed to the page's viewport, under the ··· (above it near the bottom), its right edge on the ···'s.
    const at = opener.getBoundingClientRect()
    const view = document.documentElement
    const right = view.clientWidth - at.right
    setMenu({ key, row, saved: isSaved, opener, style: at.bottom + 140 > view.clientHeight ? { bottom: view.clientHeight - at.top + 4, right } : { top: at.bottom + 4, right } })
  }

  /** A menu item: the menu closes, focus goes back to its ···, then the item runs. */
  function choose(item: () => unknown) {
    menu?.opener.focus({ preventScroll: true })
    setMenu(null)
    void item()
  }

  async function copy(row: Row) {
    try { await navigator.clipboard.writeText(videoUrl(row)!); onNotice('Link copied.') } catch { onNotice('Couldn’t copy the link.') }
  }

  const more = (row: Row, isSaved: boolean, stop?: boolean) => {
    const can = actions(row, isSaved)
    if (!can.copy && !can.note && !can.save && !can.analytics && !can.remove) return null
    const key = `${isSaved ? 's' : 'h'}${row.id}`
    const menuId = `${id}-menu`
    return <button type="button" className="pulse-mm-more" aria-label={`More for ${row.title}`} title="More actions" aria-expanded={menu?.key === key}
      aria-controls={menu?.key === key ? menuId : undefined} data-stop={stop || undefined} onClick={event => toggleMenu(event, row, isSaved)}>···</button>
  }

  const open = menu ? actions(menu.row, menu.saved) : null
  return <>
    {savedAll.length + pastAll.length ? <div className="pl-mm-bar">
      <label className="pl-mm-search">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="7" cy="7" r="5" /><path d="M11 11l3.5 3.5" /></svg>
        <input ref={search} type="search" aria-label="Search moments" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search channel, title or note" />
      </label>
      {channels.length > 1 ? <PulseThemedSelect ariaLabel={t('Channel')} value={shownChannel} onChange={setChannel}
        options={[{ value: '', label: 'All channels' }, ...channels.map(value => ({ value, label: value }))]} /> : null}
    </div> : null}

    {filtered && !saved.length && !past.length ? <div className="pl-empty"><h3>No matching moments</h3>
      <p>Try a channel name, a word from your note, or clear the filters.</p>
      <button type="button" className="pl-button" onClick={() => { setQuery(''); setChannel(''); search.current?.focus() }}>Clear filters</button></div> : <>
      <section className="pl-mm-section" aria-labelledby={`${id}-saved`}>
        <div className="pulse-mm-h"><h3 id={`${id}-saved`}>{t('Saved')}</h3>{saved.length ? <span role="status">{moments(saved.length)}{query.trim() ? ' matching your search' : ''}</span> : null}</div>
        {saved.length ? <ul className="pl-mm-grid">{savedRows.map(row =>
          <Card key={row.id} row={row} minute={minuteFor(row)} shot={shotFor(row)} more={more} channel={!shownChannel} onOpen={onOpenLink} />)}</ul>
          : filtered ? <p className="pulse-mm-hint">No saves match.</p>
            : accountListUnknown ? null
              : <div className="pulse-mm-note"><p>{deviceSaves ? 'No account saves yet.' : 'No saves yet.'}</p><p className="pulse-mm-hint">Choose Save on a Pulse moment. No replay is needed.</p></div>}
        {saved.length > savedShown ? <button type="button" className="pl-button pl-mm-show" onClick={() => setSavedShown(count => count + STEP)}>{t('Show more')}</button> : null}
        {deviceSection}
      </section>

      <section className="pl-mm-section" aria-labelledby={`${id}-history`}>
        <div ref={historyHead} className="pulse-mm-h pl-mm-history-head"><h3 id={`${id}-history`}>{t('History')}</h3>
          <span id={`${id}-history-help`}>played 10 s or more, {syncing ? 'synced to your account' : 'on this browser only'}</span>
          {/* History's only on/off switch (★H1); My Moments history, below, has how long it is kept, and sync. */}
          <button type="button" role="switch" className="pl-switch" aria-checked={capture} aria-labelledby={`${id}-history`} aria-describedby={`${id}-history-help`}
            disabled={busy} onClick={onHistorySwitch} /></div>
        {!capture && pastAll.length ? <p className="pulse-mm-hint pl-mm-paused">History is off. What it kept stays until it expires.</p> : null}
        {past.length ? <ul className="pulse-mm-past">{pastRows.flatMap((row, index) => [
          days[index] ? <li key={`day-${days[index]!.key}`} className="pulse-mm-day"><h4>{days[index]!.label}</h4></li> : null,
          <PastRow key={row.id} row={row} minute={minuteFor(row)} shot={shotFor(row)} more={more} channel={!shownChannel} onOpen={onOpenLink} />,
        ])}</ul>
          : filtered ? <p className="pulse-mm-hint">Nothing in History matches.</p>
            : <div className="pulse-mm-note"><p>{capture ? 'Nothing yet.' : 'History is off.'}</p>
              <p className="pulse-mm-hint">{capture ? 'Jump to a moment and watch it for 10 seconds.' : 'Turn it on to find streams you watched again.'}</p></div>}
        {past.length > pastShown ? <button type="button" className="pl-button pl-mm-show" onClick={() => setPastShown(count => count + STEP)}>{t('Show more')}</button> : null}
      </section>
    </>}

    {/* Over the page, not inside the list: the list's entrance moves it, which would carry a fixed menu along. */}
    {menu && open ? createPortal(<div ref={menuBox} id={`${id}-menu`} className="pulse-mm-menu pl-mm-menu" style={menu.style}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node) && event.relatedTarget !== menu.opener) setMenu(null) }}>
      {open.copy ? <button type="button" onClick={() => choose(() => copy(menu.row))}>Copy link</button> : null}
      {open.note ? <button type="button" disabled={busy} onClick={() => choose(() => onEdit(menu.row))}>{menu.row.note ? 'Edit note' : 'Note'}</button> : null}
      {open.save ? <button type="button" disabled={busy} onClick={() => choose(() => onSave(menu.row))}>{t('Save')}</button> : null}
      {open.analytics ? <a href={open.analytics} target="_blank" rel="noopener noreferrer" aria-label={`Open in the Hub: ${menu.row.title} (new tab)`}
        onClick={() => choose(() => undefined)}>Hub</a> : null}
      {open.remove ? <button type="button" disabled={busy} onClick={() => choose(() => menu.saved ? onRemoveSave(menu.row) : onRemoveVisit?.(menu.row))}>
        {menu.saved ? 'Remove' : 'Remove from History'}</button> : null}
    </div>, document.body) : null}
  </>
}

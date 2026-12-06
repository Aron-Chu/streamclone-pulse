import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { sendBackgroundMessage } from '../../content/bridge.ts'
import { normalizeLogin } from '../../shared/login.ts'
import type { StreamersProps } from '../../shared/streamersContract.ts'
import { changeYourStreamers, getYourStreamers, normalizeYourStreamers, YOUR_STREAMERS_KEY, type StreamerRow } from '../../shared/yourStreamers.ts'
import { ago } from './topSlotModel.ts'

/** How often the face asks who is live while it is on screen and the tab is in front. The worker reads each feed at most every 2 minutes. */
const POLL_MS = 60_000

/** The worker's answer: `live` is null when who is live could not be checked. `here`: the display name of `of`, the channel it was asked about. */
type Answer = { live: StreamerRow[] | null; of: string | null; here?: string }

const NEW_TAB = ' (new tab)'
const letter = (name: string): string => name.charAt(0).toUpperCase()
const Letter = ({ name }: { name: string }) => <span className="pulse-st-f" aria-hidden="true">{letter(name)}</span>
/** The list from storage, keeping the old array when nothing changed so nothing asks twice. */
const same = (a: string[] | null, b: string[]): string[] => (a && a.join() === b.join() ? a : b)

/**
 * Your streamers (★S2 with ★L1): who of the channels a viewer added is live,
 * with each one's latest StreamPulse moment, on the top of the live panel. A
 * click on the face opens a card under it, where the channel being watched can
 * be added and each row removed. The list stays in this browser; the worker
 * reads it and asks StreamPulse only for the public charts of the ones live.
 */
export function Streamers({ chat, editing, box }: StreamersProps) {
  const here = chat ? normalizeLogin(chat) : null
  const [list, setList] = useState<string[] | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(false)
  const face = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const id = useId()
  if (editing && open) setOpen(false)

  // The list, and a change to it from this tab or another.
  useEffect(() => {
    let on = true
    getYourStreamers().then(next => { if (on) setList(prev => same(prev, next)) }, () => { if (on) setList([]) })
    const changed = globalThis.chrome?.storage?.onChanged
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'sync' && changes[YOUR_STREAMERS_KEY]) setList(prev => same(prev, normalizeYourStreamers(changes[YOUR_STREAMERS_KEY].newValue)))
    }
    changed?.addListener?.(listener)
    return () => {
      on = false
      changed?.removeListener?.(listener)
    }
  }, [])

  // Asked only while the widget is on screen: its face, or its open card.
  useEffect(() => {
    const els = [face.current, card.current].filter((el): el is HTMLDivElement => !!el)
    if (!els.length || typeof IntersectionObserver !== 'function') return setSeen(true)
    const shown = new Set<Element>()
    const watch = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) shown.add(entry.target)
        else shown.delete(entry.target)
      }
      setSeen(shown.size > 0)
    })
    for (const el of els) watch.observe(el)
    return () => watch.disconnect()
  }, [editing, open])

  // Who is live: at once, then every minute while the tab is in front; at once again after a change to the list.
  // With nobody added yet, the open card asks once per channel, for its display name on the Add line.
  const wanted = !!list?.length || (open && !!here && answer?.of !== here)
  useEffect(() => {
    if (!seen || !wanted) return
    let on = true
    let timer = 0
    const ask = (): void => {
      clearTimeout(timer)
      if (document.hidden) return
      sendBackgroundMessage(here ? { type: 'YOUR_STREAMERS', login: here } : { type: 'YOUR_STREAMERS' }).then(
        res => { if (on) setAnswer('type' in res && res.type === 'YOUR_STREAMERS' ? { live: res.live, of: here, here: res.here } : { live: null, of: here }) },
        () => { if (on) setAnswer({ live: null, of: here }) },
      )
      timer = window.setTimeout(ask, POLL_MS)
    }
    const back = (): void => { if (!document.hidden) ask() }
    ask()
    document.addEventListener('visibilitychange', back)
    return () => {
      on = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [seen, wanted, list, here])

  const now = Date.now()
  // Only who is still on the list: a Remove shows at once, before the next answer.
  const live = list?.length ? answer?.live : undefined
  const rows = live ? live.filter(row => list!.includes(row.login)) : live
  const ready = list !== null && (!list.length || !!answer)
  const name = (answer?.of === here ? answer?.here : undefined) ?? here
  const added = !!here && !!list?.includes(here)
  const change = (login: string, add: boolean): void => {
    void changeYourStreamers(login, add).then(next => setList(prev => same(prev, next)), () => undefined)
  }
  const close = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    setOpen(false)
    face.current?.focus()
  }
  const toggle = (event: KeyboardEvent): void => {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return close(event)
    event.preventDefault()
    setOpen(!open)
  }

  // The face: what the top shows.
  let text = ''
  let line: ReactNode = null
  if (!list?.length) {
    if (list) {
      text = 'No streamers yet'
      line = <>No streamers yet · <b>Add ›</b></>
    }
  } else if (rows === null) {
    text = line = 'Can\'t check who\'s live right now'
  } else if (rows && !rows.length) {
    text = line = 'None of your streamers are live'
  } else if (rows) {
    const latest = rows.filter(row => row.moment).sort((a, b) => b.moment!.at - a.moment!.at)[0]
    const said = latest && `${latest.moment!.label.toLowerCase()} ${ago((now - latest.moment!.at) / 1000)}`
    text = `${rows.length} live${latest ? `, ${latest.name} ${said}` : ''}`
    line = latest ? <>live · <b>{latest.name}</b> {said}</> : 'live'
  }
  const top = (
    <div className="pulse-tube">
      <div
        ref={face}
        className="pulse-top-face pulse-st-face"
        {...(ready && !editing ? {
          role: 'button', tabIndex: 0, 'aria-expanded': open, 'aria-controls': id, 'aria-label': `Your streamers: ${text}`,
          onClick: () => setOpen(!open), onKeyDown: toggle,
        } : {})}
      >
        {rows?.length ? <span className="pulse-st-fs">{rows.slice(0, 3).map(row => <Letter key={row.login} name={row.name} />)}</span> : null}
        {rows?.length ? <span className="pulse-top-big">{rows.length}</span> : null}
        {line ? <span className="pulse-top-mut">{line}</span> : null}
      </div>
    </div>
  )

  // The card: the live ones, then who is not live and the channel being watched.
  const addHere = (block?: boolean) => here && name
    ? <button type="button" className="pulse-st-add" data-block={block ? '' : undefined} onClick={() => change(here, !added)}>{added ? `Remove ${name}` : `＋ Add ${name}`}</button>
    : null
  const away = rows && list ? Math.max(0, list.length - rows.length) : 0
  const row = ({ login, name: who, category, viewers, moment }: StreamerRow) => {
    const chip = moment && `${moment.label} · ${ago((now - moment.at) / 1000).replace(' ago', '')}`
    return (
      <div key={login} className="pulse-st-row">
        <Letter name={who} />
        <span className="pulse-st-who">
          <a className="pulse-st-nm" href={`https://www.twitch.tv/${login}`} target="_blank" rel="noopener noreferrer" aria-label={who + NEW_TAB}>{who}</a>
          {category ? <span className="pulse-st-sub">{category}</span> : null}
        </span>
        <span className="pulse-st-r">
          <span className="pulse-st-v">{viewers.toLocaleString('en-US')}</span>
          <button type="button" className="pulse-st-rm" aria-label={`Remove ${who} from Your streamers`} onClick={() => { change(login, false); card.current?.focus() }}>Remove</button>
          {!moment ? null : moment.href
            ? <a className="pulse-top-tag pulse-st-chip" href={moment.href} target="_blank" rel="noopener noreferrer" aria-label={`${who}'s ${chip}, its replay${NEW_TAB}`}>{chip}</a>
            : <span className="pulse-top-tag pulse-st-chip">{chip}</span>}
        </span>
      </div>
    )
  }
  const opened = open && !editing && list
    ? (
      <div ref={card} id={id} className="pulse-st-card" role="group" aria-label="Your streamers" tabIndex={-1} onKeyDown={close}>
        <div className="pulse-st-h">Your streamers{rows ? <span>· {rows.length} of {list.length} live</span> : null}</div>
        {!list.length
          ? <div className="pulse-st-empty">No streamers yet<small>Add the channel you&apos;re watching, and it shows here whenever it&apos;s live.</small>{addHere(true)}</div>
          : rows === null ? <div className="pulse-st-empty">Can&apos;t check who&apos;s live right now</div> : rows?.map(row)}
        {list.length && (away || here) ? <div className="pulse-st-foot">{away ? `${away} not live right now` : null}{away && here ? ' · ' : null}{addHere()}</div> : null}
      </div>
    )
    : null

  return <>{box(top)}{opened}</>
}

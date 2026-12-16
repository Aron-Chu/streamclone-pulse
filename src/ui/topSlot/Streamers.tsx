import { t } from '../uiText.ts'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type MutableRefObject, type ReactNode, type RefObject } from 'react'
import { sendBackgroundMessage } from '../../content/bridge.ts'
import type { HubChannel, HubLive, HubSnapshot } from '../../shared/hubSnapshot.ts'
import { normalizeLogin } from '../../shared/login.ts'
import type { StreamersProps } from '../../shared/streamersContract.ts'
import { ACROSS_TABS, type AcrossTab } from '../../shared/topSlotContract.ts'
import { followsFlag, getFollowsFlag, TWITCH_FOLLOWS_STATE_KEY, type FollowsFlag, type FollowsSummary } from '../../shared/twitchFollows.ts'
import {
  changeHiddenFollows, changeYourStreamers, getHiddenFollows, getYourStreamers, normalizeYourStreamers, YOUR_STREAMERS_HIDDEN_KEY, YOUR_STREAMERS_KEY,
  type StreamerRow,
} from '../../shared/yourStreamers.ts'
import { gameOf } from './topMoreModel.ts'
import { ago, streamLength } from './topSlotModel.ts'

/**
 * Across Twitch (★T1): who else is live, in the top slot, as three tabs.
 * Following is Your streamers (★S2 with ★L1, ★T1 with ★U1), This game is Also
 * in this game (★N2), and Busiest is the hub's three busiest chats. Only the
 * tab on show is mounted, so only it asks the worker, and only while the
 * widget is on screen and the tab is in front.
 */

/** How often a tab asks while it is on screen and the tab is in front. The worker keeps each feed for a while. */
const POLL_MS = 60_000

/**
 * The worker's answer: `live` is null when who is live could not be checked. `here`: the display name of `of`,
 * the channel it was asked about. `follows`: Twitch's side (★T1), for the card's connect line and footer.
 */
type Answer = { live: StreamerRow[] | null; of: string | null; here?: string; follows?: FollowsSummary }
type TabProps = StreamersProps & { focus: MutableRefObject<boolean> }

const NEW_TAB = ' (new tab)'
const LABEL: Record<AcrossTab, string> = { following: 'Following', game: 'This game', busiest: 'Busiest' }
const Letter = ({ name }: { name: string }) => <span className="pulse-st-f" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
/** "18.4K" from 10,000 up, "6,210" below. */
const figure = (n: number): string => (n >= 10_000 ? compact.format(n) : n.toLocaleString('en-US'))
/** The list from storage, keeping the old array when nothing changed so nothing asks twice. */
const same = (a: string[] | null, b: string[]): string[] => (a && a.join() === b.join() ? a : b)

/** True while any of `refs` is on screen. */
function useSeen(refs: ReadonlyArray<RefObject<HTMLElement | null>>, again: unknown): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const els = refs.map(ref => ref.current).filter((el): el is HTMLElement => !!el)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the refs are stable; `again` says when their elements change
  }, [again])
  return seen
}

/** Runs `ask` at once, then every minute while the tab is in front, and at once again when the tab comes back. */
function usePoll(on: boolean, ask: (live: () => boolean) => void, deps: readonly unknown[]): void {
  useEffect(() => {
    if (!on) return
    let alive = true
    let timer = 0
    const live = (): boolean => alive
    const run = (): void => {
      clearTimeout(timer)
      if (document.hidden) return
      ask(live)
      timer = window.setTimeout(run, POLL_MS)
    }
    const back = (): void => { if (!document.hidden) run() }
    run()
    document.addEventListener('visibilitychange', back)
    return () => {
      alive = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deps` lists what `ask` reads
  }, [on, ...deps])
}

/** One live channel: its letter, its name (a link to it), a line under it, and a figure. */
function Row({ login, name, sub, value, unit, editing }: { login: string; name: string; sub?: string; value: number; unit: string; editing: boolean }) {
  return (
    <div className="pulse-ac-row">
      <Letter name={name} />
      <span className="pulse-ac-w">
        {editing
          ? <span className="pulse-ac-nm">{name}</span>
          : <a className="pulse-ac-nm" href={`https://www.twitch.tv/${login}`} target="_blank" rel="noopener noreferrer" aria-label={name + NEW_TAB}>{name}</a>}
        {sub ? <span className="pulse-ac-s">{sub}</span> : null}
      </span>
      <span className="pulse-ac-v">{figure(value)}<small>{unit}</small></span>
    </div>
  )
}

/**
 * The widget's frame, in the top's own box: the tabs, a figure on the right,
 * the tab's panel, and `after` (a card) under the box. In edit mode the box is
 * one button, so the tabs only look like tabs.
 */
function Frame({ tab, onTab, editing, box, focus, seen, right, after, children }: TabProps & { seen: RefObject<HTMLDivElement>; right?: ReactNode; after?: ReactNode; children?: ReactNode }) {
  const id = useId()
  const tabs = useRef<HTMLDivElement>(null)
  // A new tab mounts a new frame: the arrow keys keep focus on the tabs.
  useEffect(() => {
    if (!focus.current) return
    focus.current = false
    tabs.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
  }, [focus])
  const arrow = (event: KeyboardEvent, i: number): void => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    focus.current = true
    onTab(ACROSS_TABS[(i + (event.key === 'ArrowRight' ? 1 : ACROSS_TABS.length - 1)) % ACROSS_TABS.length])
  }
  return (
    <>
      {box(
        <div ref={seen} className="pulse-ac">
          <div className="pulse-ac-h">
            <div ref={tabs} className="pulse-ac-tabs" role={editing ? undefined : 'tablist'} aria-label={editing ? undefined : 'Across Twitch'}>
              {ACROSS_TABS.map((t, i) => editing
                ? <span key={t} className="pulse-ac-tab" data-on={t === tab ? '' : undefined}>{LABEL[t]}</span>
                : (
                  <button
                    key={t} type="button" role="tab" id={id + t} className="pulse-ac-tab" aria-selected={t === tab} aria-controls={id + 'p'}
                    tabIndex={t === tab ? 0 : -1} onClick={() => onTab(t)} onKeyDown={event => arrow(event, i)}
                  >{LABEL[t]}</button>
                ))}
            </div>
            {right ? <span className="pulse-ac-r">{right}</span> : null}
          </div>
          <div id={id + 'p'} className="pulse-ac-p" role={editing ? undefined : 'tabpanel'} aria-labelledby={editing ? undefined : id + tab}>{children}</div>
        </div>,
      )}
      {after}
    </>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <div className="pulse-ac-e">{children}</div>

/** This game (★N2): the channels in StreamPulse's top 250 live list playing the same game, busiest first, this one left out. */
function GameTab(props: TabProps) {
  const { payload, chat, editing } = props
  const game = gameOf(payload)
  const here = chat ? normalizeLogin(chat) : null
  const seen = useRef<HTMLDivElement>(null)
  const [answer, setAnswer] = useState<{ game: string; live: HubLive[] | null } | null>(null)
  const shown = useSeen([seen], editing)
  usePoll(shown && !!game, live => {
    sendBackgroundMessage(here ? { type: 'GAME_LIVE', category: game!, login: here } : { type: 'GAME_LIVE', category: game! }).then(
      res => { if (live()) setAnswer({ game: game!, live: 'type' in res && res.type === 'GAME_LIVE' ? res.live : null }) },
      () => { if (live()) setAnswer({ game: game!, live: null }) },
    )
  }, [game, here])
  const rows = answer && answer.game === game ? answer.live : undefined
  return (
    <Frame {...props} seen={seen} right={rows ? `${rows.length} live` : null}>
      {!game ? <Empty>No game yet</Empty>
        : rows === null ? <Empty>Can&apos;t check right now</Empty>
          : rows && !rows.length ? <Empty>No other channel in the top 250 is playing it right now</Empty>
            : rows?.slice(0, 3).map(row => <Row key={row.login} login={row.login} name={row.displayName} sub={row.category ?? undefined} value={row.viewers} unit="viewers" editing={editing} />)}
    </Frame>
  )
}

/** Busiest: the hub's three busiest chats right now, by chat per minute. */
function BusiestTab(props: TabProps) {
  const seen = useRef<HTMLDivElement>(null)
  const [answer, setAnswer] = useState<{ rows: HubChannel[] | null; asOf?: number } | null>(null)
  const shown = useSeen([seen], props.editing)
  usePoll(shown, live => {
    sendBackgroundMessage({ type: 'HUB_SNAPSHOT' }).then(
      res => {
        const snapshot = 'type' in res && res.type === 'HUB_SNAPSHOT' ? res.snapshot as (HubSnapshot & { asOf?: number }) | null : null
        if (live()) setAnswer(snapshot ? { rows: snapshot.channels, asOf: snapshot.asOf } : { rows: null })
      },
      () => { if (live()) setAnswer({ rows: null }) },
    )
  }, [])
  const rows = answer?.rows
  // An older copy of the hub says how old it is.
  return (
    <Frame {...props} seen={seen} right={answer?.asOf ? ago((Date.now() - answer.asOf) / 1000) : null}>
      {rows === null ? <Empty>Can&apos;t check right now</Empty>
        : rows && !rows.length ? <Empty>No chats to show right now</Empty>
          : rows?.slice(0, 3).map(row => <Row key={row.login} login={row.login} name={row.displayName} sub={row.category ?? undefined} value={row.chatPerMin} unit="chat /min" editing={props.editing} />)}
    </Frame>
  )
}

/**
 * Following: Your streamers (★S2 with ★L1). Who of the channels a viewer
 * added is live, busiest first, with each one's latest StreamPulse moment. The
 * figure on the right opens a card under the widget, where the channel being
 * watched can be added and each row removed. The list stays in this browser;
 * the worker reads it and asks StreamPulse only for the public charts of the
 * ones live.
 *
 * With Twitch connected (★T1 with ★U1) the list takes every live follow too,
 * the names added tagged "added". Hide drops a follow from this widget only;
 * Twitch is never told. Only the worker talks to Twitch: this view reads
 * whether Twitch is connected from a flag beside the token, never the token
 * itself, and asks the worker to connect or disconnect.
 */
function FollowingTab(props: TabProps) {
  const { chat, editing } = props
  const here = chat ? normalizeLogin(chat) : null
  const [list, setList] = useState<string[] | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [open, setOpen] = useState(false)
  const [flag, setFlag] = useState<FollowsFlag>()
  const [hid, setHid] = useState<string[]>([])
  const [showHid, setShowHid] = useState(false)
  const [failed, setFailed] = useState(false)
  const seen = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const id = useId()
  if (editing && open) setOpen(false)

  // The list, the hidden follows and whether Twitch is connected, and a change to any from this tab or another.
  useEffect(() => {
    let on = true
    getYourStreamers().then(next => { if (on) setList(prev => same(prev, next)) }, () => { if (on) setList([]) })
    getFollowsFlag().then(next => { if (on) setFlag(next) }, () => undefined)
    getHiddenFollows().then(next => { if (on) setHid(next) }, () => undefined)
    const changed = globalThis.chrome?.storage?.onChanged
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'sync' && changes[YOUR_STREAMERS_KEY]) setList(prev => same(prev, normalizeYourStreamers(changes[YOUR_STREAMERS_KEY].newValue)))
      if (area !== 'local') return
      if (changes[TWITCH_FOLLOWS_STATE_KEY]) setFlag(followsFlag(changes[TWITCH_FOLLOWS_STATE_KEY].newValue))
      if (changes[YOUR_STREAMERS_HIDDEN_KEY]) getHiddenFollows().then(next => { if (on) setHid(next) }, () => undefined)
    }
    changed?.addListener?.(listener)
    return () => {
      on = false
      changed?.removeListener?.(listener)
    }
  }, [])

  // Who is live: asked only while the widget or its open card is on screen; at once again after a change to the list or to Twitch.
  // With nobody added yet and Twitch not connected, the open card asks once per channel, for its display name on the Add line.
  const shown = useSeen([seen, card], `${editing}${open}`)
  const connected = flag === 'on'
  const ended = flag === 'ended'
  const wanted = !!list?.length || connected || (open && !!here && answer?.of !== here)
  usePoll(shown && wanted, live => {
    sendBackgroundMessage(here ? { type: 'YOUR_STREAMERS', login: here } : { type: 'YOUR_STREAMERS' }).then(
      res => { if (live()) setAnswer('type' in res && res.type === 'YOUR_STREAMERS' ? { live: res.live, of: here, here: res.here, follows: res.follows } : { live: null, of: here }) },
      () => { if (live()) setAnswer({ live: null, of: here }) },
    )
  }, [list, here, flag])

  const now = Date.now()
  // An answer from before Twitch was connected or disconnected is not shown as the other.
  const fresh = answer && (answer.follows?.state === 'on') === connected ? answer : null
  // Only who is still on the list, or a follow: a Remove shows at once, before the next answer.
  const live = list?.length || connected ? fresh?.live : undefined
  const all = live ? live.filter(row => (connected && !row.added) || !!list?.includes(row.login)) : live
  const hidden = (row: StreamerRow): boolean => connected && !row.added && hid.includes(row.login)
  const rows = all && all.filter(row => !hidden(row))
  const hiddenCount = all ? all.length - rows!.length : 0
  const ready = list !== null && ((!list.length && !connected) || !!fresh)
  const name = (answer?.of === here ? answer?.here : undefined) ?? here
  const added = !!here && !!list?.includes(here)
  // Twitch's side: whether this build can connect at all ('none' without a Twitch app) comes with the worker's answer.
  const canConnect = !connected && !ended && answer?.follows?.state === 'off'
  const change = (login: string, add: boolean): void => {
    void changeYourStreamers(login, add).then(next => setList(prev => same(prev, next)), () => undefined)
  }
  const hide = (login: string, on: boolean): void => {
    void changeHiddenFollows(login, on).then(setHid, () => undefined)
  }
  const twitch = (action: 'connect' | 'disconnect'): void => {
    setFailed(false)
    void Promise.resolve().then(() => sendBackgroundMessage({ type: 'TWITCH_FOLLOWS', action })).then(res => {
      if ('type' in res && res.type === 'TWITCH_FOLLOWS' && res.error && res.error !== 'cancelled') setFailed(true)
    }, () => setFailed(true))
  }
  const close = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    setOpen(false)
    opener.current?.focus()
  }
  const toggle = (label: ReactNode, text: string, className = 'pulse-ac-r-btn') => ready && !editing
    ? <button ref={opener} type="button" className={className} aria-expanded={open} aria-controls={id} aria-label={text} onClick={() => setOpen(!open)}>{label}</button>
    : label

  // The panel: the first three live, or why there are none.
  let panel: ReactNode = null
  let right: ReactNode = null
  if (!list?.length && !connected) {
    if (list) panel = <Empty>No streamers yet{ended ? null : <> · {toggle(<b>Add ›</b>, 'No streamers yet. Add one', 'pulse-ac-add')}</>}</Empty>
  } else if (rows === null) {
    panel = <Empty>Can&apos;t check who&apos;s live right now</Empty>
  } else if (rows) {
    right = toggle(`${rows.length} live`, `Your streamers: ${rows.length} live. Open the list`)
    panel = rows.length
      ? rows.slice(0, 3).map(row => {
        const said = row.moment && `${row.moment.label.toLowerCase()} ${ago((now - row.moment.at) / 1000)}`
        return <Row key={row.login} login={row.login} name={row.name} sub={[row.category, said].filter(Boolean).join(' · ')} value={row.viewers} unit="viewers" editing={editing} />
      })
      : <Empty>{connected ? 'None of your follows are live' : 'None of your streamers are live'}</Empty>
  }
  if (ended && ready) {
    panel = <>{panel}<Empty>Twitch ended the connection{editing ? null : <> · <button type="button" className="pulse-ac-add" onClick={() => twitch('connect')}><b>Reconnect</b></button></>}</Empty></>
  }

  // The card: the live ones, then who is not live and the channel being watched.
  const addHere = (block?: boolean) => here && name
    ? <button type="button" className="pulse-st-add" data-block={block ? '' : undefined} onClick={() => change(here, !added)}>{added ? `Remove ${name}` : `＋ Add ${name}`}</button>
    : null
  const away = rows && list ? Math.max(0, list.length - rows.length) : 0
  const row = (item: StreamerRow) => {
    const { login, name: who, category, viewers, moment, startedAt } = item
    const chip = moment && `${moment.label} · ${ago((now - moment.at) / 1000).replace(' ago', '')}`
    const sub = [category, startedAt ? streamLength((now - startedAt) / 1000) : ''].filter(Boolean).join(' · ')
    const off = hidden(item)
    return (
      <div key={login} className="pulse-st-row" data-hidden={off ? '' : undefined}>
        <Letter name={who} />
        <span className="pulse-st-who">
          <span className="pulse-st-nl">
            <a className="pulse-st-nm" href={`https://www.twitch.tv/${login}`} target="_blank" rel="noopener noreferrer" aria-label={who + NEW_TAB}>{who}</a>
            {connected && item.added ? <span className="pulse-st-q">added</span> : null}
          </span>
          {sub ? <span className="pulse-st-sub">{sub}</span> : null}
        </span>
        <span className="pulse-st-r">
          <span className="pulse-st-v">{viewers.toLocaleString('en-US')}</span>
          {connected && !item.added
            ? <button type="button" className="pulse-st-rm" aria-label={off ? `Show ${who} in Your streamers again` : `Hide ${who} from Your streamers. You stay following on Twitch`} onClick={() => { hide(login, !off); card.current?.focus() }}>{off ? 'Unhide' : 'Hide'}</button>
            : <button type="button" className="pulse-st-rm" aria-label={`Remove ${who} from Your streamers`} onClick={() => { change(login, false); card.current?.focus() }}>{t('Remove')}</button>}
          {!moment ? null : moment.href
            ? <a className="pulse-top-tag pulse-st-chip" href={moment.href} target="_blank" rel="noopener noreferrer" aria-label={`${who}'s ${chip}, its replay${NEW_TAB}`}>{chip}</a>
            : <span className="pulse-top-tag pulse-st-chip">{chip}</span>}
        </span>
      </div>
    )
  }
  const connect = (title: string, note: string, label: string) => (
    <div className="pulse-st-con">
      <span><b>{title}</b>{failed ? 'Twitch didn\'t connect. Try again.' : note}</span>
      <button type="button" className="pulse-quiet-btn" onClick={() => twitch('connect')}>{label}</button>
    </div>
  )
  const listed = all && (showHid ? all : rows)
  const notLive = fresh?.follows?.notLive
  const opened = open && !editing && list
    ? (
      <div ref={card} id={id} className="pulse-st-card" role="group" aria-label="Your streamers" tabIndex={-1} onKeyDown={close}>
        <div className="pulse-st-h">Your streamers{rows ? <span>· {connected ? rows.length : `${rows.length} of ${list.length}`} live</span> : null}</div>
        {!list.length && !connected
          ? <div className="pulse-st-empty">No streamers yet<small>Add the channel you&apos;re watching, and it shows here whenever it&apos;s live.</small>{addHere(true)}</div>
          : all === null ? <div className="pulse-st-empty">Can&apos;t check who&apos;s live right now</div>
            : connected ? <div className="pulse-st-list">{listed?.map(row)}</div> : listed?.map(row)}
        {canConnect ? connect('Use my Twitch follows', 'Every live channel you follow, not just the top 250.', 'Connect Twitch') : null}
        {canConnect ? <div className="pulse-st-note">Connect Twitch opens Twitch&apos;s own sign-in window. You sign in there, never inside StreamPulse.</div> : null}
        {ended ? connect('Twitch ended the connection', 'Showing the names you added until you reconnect.', 'Reconnect') : null}
        {connected
          ? (
            <div className="pulse-st-foot pulse-st-fl">
              <span>{notLive != null ? `${notLive} follows not live · ` : ''}{hiddenCount ? `${hiddenCount} hidden` : 'Twitch connected'}</span>
              {hiddenCount ? <button type="button" className="pulse-st-add pulse-top-end" aria-pressed={showHid} onClick={() => setShowHid(!showHid)}>Show hidden</button> : null}
              <button type="button" className={hiddenCount ? 'pulse-st-add' : 'pulse-st-add pulse-top-end'} onClick={() => twitch('disconnect')}>Disconnect</button>
            </div>
          )
          : list.length && (away || here) ? <div className="pulse-st-foot">{away ? `${away} not live right now` : null}{away && here ? ' · ' : null}{addHere()}</div> : null}
        {connected && here && name && all && !all.some(item => item.login === here) ? <div className="pulse-st-foot">{addHere()}</div> : null}
      </div>
    )
    : null

  return <Frame {...props} seen={seen} right={right} after={opened}>{panel}</Frame>
}

const TABS: Record<AcrossTab, (props: TabProps) => ReactNode> = { following: FollowingTab, game: GameTab, busiest: BusiestTab }

/** Across Twitch: the tab on show, by itself. Registered as content/streamers.js. */
export function Streamers(props: StreamersProps) {
  const focus = useRef(false)
  const Tab = TABS[props.tab] ?? FollowingTab
  return <Tab {...props} focus={focus} />
}

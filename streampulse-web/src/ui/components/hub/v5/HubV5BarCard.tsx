/**
 * The panel under a picked bar (L1, picked 30 Dec): a click on an activity bar
 * opens it right under the graph, with a notch at the bar. Its header names the
 * time and holds copy link, ‹ ›, Zoom in and close. Below: the bar's busiest
 * chat with its game's art, the next five with a share bar each, everyone else,
 * and the bar's top emotes.
 *
 * One store holds the selection (hubBucketSelection): the graph lights the bar
 * and this panel reads the same snapshot. ‹ › step bars at the graph's level,
 * Esc, close or a click off it closes, and focus goes back to the plot when it
 * was in the panel. The busiest chats are one hub/moments read per server bucket
 * (≤5, 2 at a time, cached for the tab); a bar stepped past drops its queued
 * reads and any late answer. Each row opens its minute in Moments.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { BUCKET_MOMENTS_CACHE_EMPTY_MS } from '../../../../lib/bucketMomentsCache'
import { emoteDisplaySrc } from '../../../../lib/emoteAssetUrl'
import { loadHubIntervalMoments, planHubInterval, readHubIntervalMoments, type HubIntervalMomentsState, type HubIntervalRequest } from '../../../../lib/hubIntervalMoments'
import type { HubApiWindow } from '../../../../lib/hubWindows'
import type { HubActivityPoint, HubLivePulseMoment } from '../../../../lib/publicHub'
import { clearHubBucketSelection, getHubChartBridge, hubBucketSelectionStore, selectHubBucket } from '../../../../lib/hubBucketSelection'
import { listenClickOff } from '../../../../lib/clickOff'
import { momentComparisonBadge } from '../../../../lib/momentComparison'
import { HubV5Avatar } from './HubV5Avatar'
import { HubV5Icon } from './HubV5Icon'
import { GameArt } from './HubV5Rack'
import { hubBarLink } from './hubBarLink'
import { buildHubV5BarCard, hubV5BarChats, hubV5BarClock, hubV5BarRest, HUB_V5_BAR_CHATS, type HubV5BarCardModel, type HubV5BarEmote } from './hubV5BarCardModel'
import { formatHubInt, momentHref, momentRowKey } from './hubV5Model'
import './hub-v5-bar-card.css'

const SHORT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
/** "3.5K": the panel's figures are for comparing; the row's own words give the full number. */
const shortCount = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '—' : SHORT.format(n))

/** The mockup's leave transition (bucket-card.js close). */
const LEAVE_MS = 140

const reducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A fresh lock that runs past the bottom of the window scrolls up just enough to show it, never past the readout above the plot. */
function reveal(card: HTMLElement) {
  const r = card.getBoundingClientRect()
  if (r.bottom <= window.innerHeight) return
  const stop = (document.querySelector('[data-hub-readout]') ?? getHubChartBridge()?.plotElement())?.getBoundingClientRect()
  const dy = Math.min(r.bottom - window.innerHeight + 16, stop ? stop.top - 64 : Number.POSITIVE_INFINITY)
  if (dy > 0) window.scrollBy({ top: dy, behavior: reducedMotion() ? 'auto' : 'smooth' })
}

/** An emote picture that fails to load, or whose URL is not an allowlisted https one, becomes the quiet two-letter placeholder. */
function EmoteImage({ emote }: { emote: HubV5BarEmote }) {
  const [failed, setFailed] = useState(false)
  const src = emoteDisplaySrc(emote.imageUrl ?? undefined, 28)
  if (!src || failed) return <span className="hbk-noimg" aria-hidden="true">{emote.name.slice(0, 2) || '?'}</span>
  return <img src={src} alt="" width={24} height={24} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}

function step(dir: -1 | 1) {
  const selection = hubBucketSelectionStore.getSnapshot().selection
  const next = selection ? getHubChartBridge()?.stepBar?.(selection.t, dir) : null
  if (next) selectHubBucket({ ...next, source: selection!.source })
}

/** Whether ‹ or › has a bar to go to; at either end of the chart the button says it is off. */
function canStep(t: number, dir: -1 | 1): boolean {
  return getHubChartBridge()?.stepBar?.(t, dir) != null
}

function zoom(model: HubV5BarCardModel) {
  getHubChartBridge()?.zoomToMs?.(model.t, model.end)
}

const onChartFrame = (listener: () => void) => getHubChartBridge()?.subscribeFrame(listener) ?? (() => {})

/** Zoom in, off once the graph shows the bar as close as it goes. */
function ZoomButton({ model }: { model: HubV5BarCardModel }) {
  const can = () => getHubChartBridge()?.canZoomToMs?.(model.t, model.end) ?? true
  const on = useSyncExternalStore(onChartFrame, can, () => true)
  return <button type="button" className="hbk-btn hbk-zoom" data-act="zoom" aria-disabled={!on} onClick={() => { if (on) zoom(model) }}>Zoom in</button>
}

/* ---------- the busiest chats read ---------- */

const LOADING: HubIntervalMomentsState = { status: 'loading', bucketsRead: 0, bucketsTotal: 1 }

interface BarRead {
  state: HubIntervalMomentsState | null
  /** The bar was still filling in (the newest bar, or history behind) while this answer was on screen. */
  early: boolean
  retry: () => void
}

/** An answer that names no stream. */
const listsNone = (s: HubIntervalMomentsState | null) => s != null && (s.status === 'empty' || (s.status === 'ready' && !hubV5BarChats(s.rows).length))

/**
 * The bar's hub/moments read: the tab cache first (no loading flash), else one
 * load whose queued reads and answers are dropped when the bar changes. An
 * answer belongs to its request, so a bar locked again or stepped back to reads
 * the tab cache afresh. A bar a poll grew keeps its rows while the new bucket
 * reads. An empty answer read while the bar was still filling in stays "not in
 * yet", and is read again once the bar is done and that answer has left the tab
 * cache. Retry waits out the server's Retry-After before it reads again.
 */
function useBarRead(request: HubIntervalRequest | null, slot: string, pending: boolean): BarRead {
  const cached = useMemo(() => (request ? readHubIntervalMoments(request) : null), [request])
  const [got, setGot] = useState<{ req: HubIntervalRequest; s: HubIntervalMomentsState; at: number } | null>(null)
  const [again, setAgain] = useState<{ req: HubIntervalRequest; n: number; notBefore: number } | null>(null)
  const attempt = again?.req === request ? again : null
  const n = attempt?.n ?? 0
  const notBefore = attempt?.notBefore ?? 0
  useEffect(() => {
    if (!request || (n === 0 && readHubIntervalMoments(request))) return undefined
    const ctrl = new AbortController()
    const put = (s: HubIntervalMomentsState) => { if (!ctrl.signal.aborted) setGot({ req: request, s, at: Date.now() }) }
    const timer = window.setTimeout(() => {
      loadHubIntervalMoments(request, { signal: ctrl.signal, onProgress: put })
        .then(put, (error: unknown) => put({ status: 'error', error, retryAfterMs: null, bucketsRead: 0, bucketsTotal: 1 }))
    }, Math.max(0, notBefore - Date.now()))
    return () => {
      window.clearTimeout(timer)
      ctrl.abort()
    }
  }, [request, n, notBefore])

  const current = got?.req === request ? got : null
  const fresh = current ? current.s : cached
  const kept = useRef<{ slot: string; s: HubIntervalMomentsState } | null>(null)
  const waiting = !fresh || fresh.status === 'loading' || (fresh.status === 'ready' && fresh.missing === 'reading')
  if (!waiting) kept.current = fresh.status === 'ready' && !listsNone(fresh) ? { slot, s: fresh } : null
  const held = waiting && kept.current?.slot === slot ? kept.current.s : null
  // rows kept through a Retry say the missing minutes are being read
  const state: HubIntervalMomentsState | null = held?.status === 'ready' && held.missing ? { ...held, missing: 'reading' } : held ?? fresh

  const early = useRef<{ req: HubIntervalRequest | null; on: boolean; at: number }>({ req: null, on: false, at: 0 })
  if (early.current.req !== request) early.current = { req: request, on: pending, at: Date.now() }
  else if (pending && !early.current.on) early.current = { req: request, on: true, at: Date.now() }
  const emptyEarly = early.current.on && listsNone(state)
  const due = emptyEarly && !pending ? Math.max(current?.at ?? 0, early.current.at) + BUCKET_MOMENTS_CACHE_EMPTY_MS : null
  useEffect(() => {
    if (due == null || !request) return undefined
    const timer = window.setTimeout(() => {
      early.current = { req: request, on: false, at: Date.now() }
      setGot({ req: request, s: LOADING, at: Date.now() })
      setAgain({ req: request, n: n + 1, notBefore: 0 })
    }, Math.max(0, due - Date.now()))
    return () => window.clearTimeout(timer)
  }, [due, request, n])

  const retry = () => {
    if (!request) return
    const wait = (current?.s.status === 'error' || current?.s.status === 'ready') && current.s.retryAfterMs != null ? current.at + current.s.retryAfterMs : 0
    setGot({ req: request, s: LOADING, at: Date.now() })
    setAgain({ req: request, n: n + 1, notBefore: wait })
  }
  return { state, early: emptyEarly, retry }
}

type ChatsView =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'rows'; rows: HubLivePulseMoment[]; missing?: 'reading' | 'failed' }
  | { kind: 'note'; note: string; retry?: boolean; zoom?: boolean }

function chatsView(model: HubV5BarCardModel, request: HubIntervalRequest | null, state: HubIntervalMomentsState | null, early: boolean): ChatsView {
  if (!request) return { kind: 'none' }
  const plan = planHubInterval(request)
  if (plan.kind === 'zoom-in') {
    return plan.reason === 'long-window'
      ? { kind: 'note', note: 'Set the time window to 7 days or less to see streams.' }
      : { kind: 'note', note: 'Zoom in to list streams.', zoom: true }
  }
  if (!state || state.status === 'loading') return { kind: 'loading' }
  if (state.status === 'error') return { kind: 'note', note: 'Couldn’t load the streams for this bar.', retry: true }
  if (state.status === 'unavailable') return { kind: 'note', note: 'Couldn’t load the streams for this bar.' }
  const rows = state.status === 'ready' ? hubV5BarChats(state.rows) : []
  const missing = state.status === 'ready' ? state.missing : undefined
  if (rows.length) return { kind: 'rows', rows, missing }
  if (missing === 'reading') return { kind: 'loading' }
  return { kind: 'note', note: early ? 'The streams for this bar aren’t in yet.' : 'No streams were listed for this bar.' }
}

/** What the status line adds after "… locked." */
function chatsSay(view: ChatsView): string {
  // rows still arriving are announced once, when the last ones are in
  if (view.kind === 'loading' || (view.kind === 'rows' && view.missing === 'reading')) return 'Loading the streams for this bar.'
  if (view.kind === 'note') return view.note
  if (view.kind === 'rows') return `${view.rows.length} busiest ${view.rows.length === 1 ? 'chat' : 'chats'} listed.${view.missing === 'failed' ? ' Some minutes are missing.' : ''}`
  return ''
}

function chatAria(m: HubLivePulseMoment, top: boolean): string {
  const name = m.displayName || m.login
  const when = m.at != null ? ` at ${hubV5BarClock(m.at)}` : ''
  return `${name}, ${m.category || 'No category'}, ${formatHubInt(m.chatPerMin)} chat a minute${when}${top ? ', one of the hub’s top moments' : ''}. Opens that minute in Moments.`
}

const chatSrc = (m: HubLivePulseMoment, avatars?: ReadonlyMap<string, string>) => {
  const login = m.login as string
  return m.profileImageUrl || avatars?.get(login) || avatars?.get(login.toLowerCase())
}

function TopEmote({ m, size, count = true }: { m: HubLivePulseMoment; size: number; count?: boolean }) {
  const te = m.topEmotes?.[0]
  const [failed, setFailed] = useState<string | null>(null)
  if (!te || typeof te.name !== 'string') return null
  const src = emoteDisplaySrc(te.imageUrl ?? undefined, size)
  return (
    <span className="hbk-te" title={te.name}>
      {src && src !== failed
        ? <img src={src} alt="" width={size} height={size} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
        : <span className="hbk-tn">{te.name}</span>}
      {count ? <span>{`×${formatHubInt(te.count)}`}</span> : null}
    </span>
  )
}

/** The bar's busiest chat: its game's art, who it is, how far over usual, and the way into that minute. */
function Hero({ m, model, art, avatars }: { m: HubLivePulseMoment; model: HubV5BarCardModel; art?: ReadonlyMap<string, string>; avatars?: ReadonlyMap<string, string> }) {
  const login = m.login as string
  const name = m.displayName || login
  const own = m.categoryMetadataRejected ? undefined : m.boxArtUrl
  const badge = momentComparisonBadge(m.comparison ?? model.hubMoments.get(login.toLowerCase())?.comparison, 'chat')
  const usual = badge?.series === 'chat' && badge.lift != null ? `${badge.short} its usual` : null
  return (
    <div className="hbk-hero">
      {m.category ? <GameArt url={own || art?.get(m.category)} name={m.category} w={84} h={112} /> : null}
      <div className="hbk-who">
        <p className="hbk-name"><HubV5Avatar login={login} name={name} src={chatSrc(m, avatars)} size={28} /><b>{name}</b></p>
        <p className="hbk-game">{m.category || 'No category'}</p>
        <p className="hbk-lead"><span>{shortCount(m.chatPerMin)} a minute{usual ? <>, <b>{usual}</b></> : null}</span><TopEmote m={m} size={20} count={false} /></p>
        <Link to={momentHref(m)} state={{ from: 'hub' }} className="hbk-open" aria-label={`Open ${name}${m.at != null ? ` at ${hubV5BarClock(m.at)}` : ''} in Moments`}>
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.2v9.6L10.5 6z" /></svg>Open {m.at != null ? hubV5BarClock(m.at) : 'the moment'}
        </Link>
      </div>
    </div>
  )
}

function ChatRow({ m, i, top, most, avatars }: { m: HubLivePulseMoment; i: number; top: boolean; most: number; avatars?: ReadonlyMap<string, string> }) {
  const login = m.login as string
  const name = m.displayName || login
  return (
    <li style={{ '--i': i } as CSSProperties}>
      <Link to={momentHref(m)} state={{ from: 'hub' }} className="hbk-r">
        <HubV5Avatar login={login} name={name} src={chatSrc(m, avatars)} size={34} />
        <span className="hbk-rb" aria-hidden="true">
          <span className="hbk-l1"><b className="hbk-n">{name}</b><b className="hbk-v">{shortCount(m.chatPerMin)}</b></span>
          <span className="hbk-share"><i style={{ width: `${Math.max(1, Math.min(100, ((m.chatPerMin ?? 0) / most) * 100))}%` }} /></span>
          <span className="hbk-l2"><span className="hbk-n">{m.category || 'No category'}</span><TopEmote m={m} size={16} /></span>
        </span>
        {/* What screen readers hear: the visible parts are hidden from them, so the name never disagrees with them (WCAG 2.5.3). */}
        <span className="hv5-vh">{chatAria(m, top)}</span>
      </Link>
    </li>
  )
}

/** Places held for chats still being read, after the `from` that are in, so nothing under the list moves when they land. */
const heldPlaces = (from: number) => Array.from({ length: Math.max(0, HUB_V5_BAR_CHATS - 1 - from) }, (_, i) => <li key={`wait-${i}`} className="hbk-ph" aria-hidden="true" />)

function Chats({ model, view, onRetry, art, avatars }: { model: HubV5BarCardModel; view: ChatsView; onRetry: () => void; art?: ReadonlyMap<string, string>; avatars?: ReadonlyMap<string, string> }) {
  const subRef = useRef<HTMLHeadingElement>(null)
  if (view.kind === 'none') return null
  // Retry and the note's Zoom in leave with the note: focus stays on the list's heading.
  const keepFocus = (act: () => void) => () => {
    subRef.current?.focus({ preventScroll: true })
    act()
  }
  const [first, ...others] = view.kind === 'rows' ? view.rows : []
  const rest = view.kind === 'rows' ? hubV5BarRest(model.chatPerMin, view.rows) : null
  return (
    <div className="hbk-chats" aria-busy={view.kind === 'loading' || (view.kind === 'rows' && view.missing === 'reading') || undefined}>
      <h3 className="hv5-vh" ref={subRef} tabIndex={-1}>Busiest chats in this bar</h3>
      {view.kind === 'loading' ? (
        <div className="hbk-g" aria-hidden="true">
          <div className="hbk-hero hbk-hero--wait"><i /></div>
          <ol className="hbk-rows">
            {heldPlaces(0)}
            <li />
          </ol>
        </div>
      ) : first ? (
        <div className="hbk-g" key={model.key}>
          <Hero m={first} model={model} art={art} avatars={avatars} />
          <ol className="hbk-rows">
            {others.map((m, i) => <ChatRow key={momentRowKey(m)} m={m} i={i} top={model.hubMoments.has((m.login as string).toLowerCase())} most={Math.max(1, first.chatPerMin ?? 0)} avatars={avatars} />)}
            {view.kind === 'rows' && view.missing ? (
              <>
                {view.missing === 'reading' ? heldPlaces(others.length) : null}
                <li className="hbk-rest hbk-miss">
                  <span>{view.missing === 'reading' ? 'Loading the missing minutes…' : 'Some minutes are missing.'}</span>
                  {view.missing === 'failed' ? <button type="button" className="hbk-lk" onClick={keepFocus(onRetry)}>Retry</button> : null}
                </li>
              </>
            ) : rest != null ? (
              <li className="hbk-rest" style={{ '--i': others.length } as CSSProperties}>
                <span>All other Twitch chats</span><b className="hbk-v" title="At least this much chat a minute">{model.minutes > 1 ? '≥' : ''}{shortCount(rest)}</b>
              </li>
            ) : null}
          </ol>
        </div>
      ) : view.kind === 'note' ? (
        <p className="hbk-none">
          {view.note}
          {view.retry ? <button type="button" className="hbk-lk" onClick={keepFocus(onRetry)}>Retry</button> : null}
          {view.zoom ? <button type="button" className="hbk-lk" onClick={keepFocus(() => zoom(model))}><HubV5Icon name="zoom" />Zoom in</button> : null}
        </p>
      ) : null}
    </div>
  )
}

function Emotes({ model }: { model: HubV5BarCardModel }) {
  const p = model.providers
  return (
    <div className="hbk-emo">
      <h3 className="hbk-sub">Top emotes{model.topEmotes.length ? null : <span>: {model.topEmotesNote}</span>}</h3>
      {model.topEmotes.length ? (
        <ol className="hbk-erows">
          {model.topEmotes.map((emote, i) => (
            <li key={emote.key} className="hbk-e" title={emote.title} style={{ '--i': i } as CSSProperties}>
              <EmoteImage emote={emote} />
              <span className="hbk-en">{emote.name}</span>
              <span className="hbk-ev"><b>{emote.rateText}</b> a minute</span>
            </li>
          ))}
        </ol>
      ) : null}
      {p ? (
        <p className="hbk-prov" title="The minutes data splits out 7TV only. Twitch, BTTV and FFZ are in other.">
          7TV <b>{shortCount(p.sevenTv)}</b>, other <b>{shortCount(p.other)}</b>
        </p>
      ) : null}
    </div>
  )
}

/** Copies a link to this bar. Where the browser refuses the clipboard, the link itself is shown to copy by hand. */
function CopyLink({ model }: { model: HubV5BarCardModel }) {
  const [state, setState] = useState<{ key: string; url: string | null } | null>(null)
  const shown = state?.key === model.key ? state : null
  useEffect(() => {
    if (!state || state.url) return undefined
    const id = window.setTimeout(() => setState(null), 2000)
    return () => window.clearTimeout(id)
  }, [state])
  const copy = async () => {
    const url = hubBarLink(window.location.href, model.t)
    try {
      await navigator.clipboard.writeText(url)
      setState({ key: model.key, url: null })
    } catch {
      setState({ key: model.key, url })
    }
  }
  const done = shown != null && !shown.url
  return (
    <>
      <button type="button" className="hbk-btn hbk-ib" data-act="link" data-done={done ? '' : undefined} aria-label="Copy a link to this bar" title="Copy a link to this bar" onClick={() => void copy()}>
        <HubV5Icon name={done ? 'check' : 'link'} />
      </button>
      <span className={done ? 'hbk-said' : 'hv5-vh'} role="status">{done ? 'Link copied' : ''}</span>
      {shown?.url ? <input className="hbk-url" readOnly aria-label="Link to this bar" value={shown.url} autoFocus onFocus={(event) => event.currentTarget.select()} /> : null}
    </>
  )
}

function Lock({ model, view, onRetry, titleId, art, avatars }: { model: HubV5BarCardModel; view: ChatsView; onRetry: () => void; titleId: string; art?: ReadonlyMap<string, string>; avatars?: ReadonlyMap<string, string> }) {
  return (
    <>
      <div className="hbk-h">
        <h2 className="hbk-t" id={titleId}><span className="hv5-vh">Picked bar,</span> {model.title}</h2>
        <span className="hbk-day">{model.day}, {model.minutes < 60 ? `${model.minutes}-min` : `${Math.round(model.minutes / 6) / 10}-hour`} bar{model.soFar ? ' so far' : ''}</span>
        <span className="hbk-act">
          <CopyLink model={model} />
          <button type="button" className="hbk-btn hbk-ib" data-act="prev" aria-label="Previous bar" title="Previous bar" aria-disabled={!canStep(model.t, -1)} onClick={() => step(-1)}><HubV5Icon name="left" /></button>
          <button type="button" className="hbk-btn hbk-ib" data-act="next" aria-label="Next bar" title="Next bar" aria-disabled={!canStep(model.t, 1)} onClick={() => step(1)}><HubV5Icon name="right" /></button>
          <ZoomButton model={model} />
          <button type="button" className="hbk-btn hbk-ib" data-act="close" aria-label="Close" title="Close (Esc)" onClick={clearHubBucketSelection}><HubV5Icon name="x" /></button>
        </span>
      </div>
      {model.gap ? (
        <div className="hbk-gap">
          <div className="hbk-hatch" aria-hidden="true" />
          {model.reason ? <p className="hbk-none">{model.reason}</p> : null}
        </div>
      ) : (
        <>
          <Chats model={model} view={view} onRetry={onRetry} art={art} avatars={avatars} />
          <Emotes model={model} />
          {model.notes.length ? <ul className="hbk-notes">{model.notes.map((note) => <li key={note}>{note}</li>)}</ul> : null}
        </>
      )}
    </>
  )
}

export interface HubV5BarCardProps {
  /** The points the chart draws (`selectHubChartActivityInputs(hub).points`). */
  points: readonly HubActivityPoint[]
  bucketMinutes: number
  /** The hub's detected moments (`livePulseMoments`): they mark their channel's row. */
  moments: readonly HubLivePulseMoment[]
  avatars?: ReadonlyMap<string, string>
  /** The hub/moments window and its server bucket (the emote lock's); without a window the lock lists no streams. */
  intervalWindow?: HubApiWindow
  intervalBucketMinutes?: number
  /** "24-hour history is behind right now": an empty read means the bar isn't in yet. */
  historyBehind?: string | null
  /** Box art by game, for a listed moment that carries none. */
  art?: ReadonlyMap<string, string>
  /** The place under the graph's times; until the graph is drawn the panel stays where it is mounted. */
  slot?: HTMLElement | null
}

export function HubV5BarCard({ points, bucketMinutes, moments, avatars, intervalWindow, intervalBucketMinutes, historyBehind, art, slot }: HubV5BarCardProps) {
  const selection = useSyncExternalStore(
    hubBucketSelectionStore.subscribe,
    hubBucketSelectionStore.getSnapshot,
    hubBucketSelectionStore.getServerSnapshot,
  ).selection
  const model = useMemo(
    () => (selection ? buildHubV5BarCard({ points, bucketMinutes, t: selection.t, endT: selection.endT, barMinutes: selection.barMinutes, moments }) : null),
    [selection, points, bucketMinutes, moments],
  )

  // A selection the points no longer hold (a new window) unlocks, band and all.
  useEffect(() => {
    if (selection && !model) clearHubBucketSelection()
  }, [selection, model])

  // The enter/leave state lives in a child: React 18 loses a store snapshot when a
  // component that reads the store also sets state while it renders.
  return (
    <BarCardView
      model={model}
      avatars={avatars}
      intervalWindow={intervalWindow}
      intervalBucketMinutes={intervalBucketMinutes ?? bucketMinutes}
      behind={Boolean(historyBehind)}
      art={art}
      slot={slot ?? null}
    />
  )
}

function BarCardView({ model, avatars, intervalWindow, intervalBucketMinutes, behind, art, slot }: {
  model: HubV5BarCardModel | null
  avatars?: ReadonlyMap<string, string>
  intervalWindow?: HubApiWindow
  intervalBucketMinutes: number
  behind: boolean
  art?: ReadonlyMap<string, string>
  slot: HTMLElement | null
}) {
  // The unlocked lock stays for its 140 ms fade (0 under reduced motion), so focus can go back to the plot.
  const [prevModel, setPrevModel] = useState(model)
  const [leaving, setLeaving] = useState<HubV5BarCardModel | null>(null)
  const [entering, setEntering] = useState(false)
  if (model !== prevModel) {
    setPrevModel(model)
    if (model) {
      setLeaving(null)
      if (!prevModel && !reducedMotion()) setEntering(true)
    } else if (prevModel) {
      setLeaving(prevModel)
      setEntering(false)
    }
  }
  const shown = model ?? leaving

  // The busiest chats read for the locked bar; a gap bar reads nothing. The newest bar, and every bar while history
  // is behind, is still filling in.
  const t = model?.t
  const end = model?.end
  const readable = model != null && !model.gap && intervalWindow != null
  const request = useMemo<HubIntervalRequest | null>(
    () => (readable && t != null && end != null ? { t, endT: end, activityWindow: intervalWindow!, bucketMinutes: intervalBucketMinutes } : null),
    [readable, t, end, intervalWindow, intervalBucketMinutes],
  )
  const read = useBarRead(request, model?.key ?? '', Boolean(model?.newest) || behind)
  const liveView = model ? chatsView(model, request, read.state, read.early) : null
  // The leaving lock keeps the rows it showed while it fades.
  const lastView = useRef<ChatsView>({ kind: 'none' })
  if (liveView) lastView.current = liveView
  const view = liveView ?? lastView.current

  const cardRef = useRef<HTMLElement>(null)
  const openRef = useRef(false)
  useLayoutEffect(() => {
    const wasOpen = openRef.current
    openRef.current = model != null
    const card = cardRef.current
    if (model && !wasOpen && card) reveal(card)
    if (!model && wasOpen && card?.contains(document.activeElement)) getHubChartBridge()?.focusPlot?.()
  }, [model])

  // The notch stands under its bar: it slides to a new bar, and keeps to it while the graph moves.
  useLayoutEffect(() => {
    const card = cardRef.current
    const bridge = getHubChartBridge()
    if (!card || !bridge || t == null || end == null) return undefined
    const place = (slide: boolean) => {
      const x = bridge.xOfMs((t + end) / 2)
      card.toggleAttribute('data-notch', x != null)
      card.toggleAttribute('data-slide', slide)
      if (x != null) card.style.setProperty('--hbk-x', `${x}px`)
    }
    place(true)
    return bridge.subscribeFrame(() => place(false))
  }, [t, end, slot])

  useEffect(() => {
    if (!entering) return undefined
    const id = window.requestAnimationFrame(() => setEntering(false))
    return () => window.cancelAnimationFrame(id)
  }, [entering])
  useEffect(() => {
    if (!leaving) return undefined
    const id = window.setTimeout(() => setLeaving(null), reducedMotion() ? 0 : LEAVE_MS)
    return () => window.clearTimeout(id)
  }, [leaving])

  // Esc unlocks from anywhere but a text field; an open Top moments row closes first.
  const isOpen = model != null
  useEffect(() => {
    if (!isOpen) return undefined
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target as Element | null
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      clearHubBucketSelection()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isOpen])

  // A click off the chart and this card unlocks too (Aron 1 Dec: "unlock bucket when clicking off"); scrolling the
  // page does not. A click on another bar moves the lock; the chart's own controls keep it.
  useEffect(() => {
    if (!isOpen) return undefined
    return listenClickOff((target) => target.closest('#activity, [data-hub-bar-card-host]') != null, clearHubBucketSelection)
  }, [isOpen])

  // One status line says each change, after the swap: "9:30 to 9:36 PM locked. 6 busiest chats listed."
  // A bar already said says only what its list did since; a poll that grows or trims it says nothing new.
  const key = model?.key ?? null
  const range = model?.range ?? ''
  const gap = model?.gap ?? false
  const listSay = liveView ? (gap ? 'Not measured.' : chatsSay(liveView)) : ''
  const [said, setSaid] = useState('')
  const saidRef = useRef<{ key: string | null; list: string }>({ key: null, list: '' })
  useEffect(() => {
    if (!key) {
      saidRef.current = { key: null, list: '' }
      setSaid('')
      return undefined
    }
    const first = saidRef.current.key !== key
    if (!first && listSay === saidRef.current.list) return undefined
    const text = first ? `${range} locked.${listSay ? ` ${listSay}` : ''}` : listSay
    const id = window.setTimeout(() => {
      saidRef.current = { key, list: listSay }
      setSaid(text)
    }, 30)
    return () => window.clearTimeout(id)
  }, [key, range, listSay])

  const state = model ? (entering ? 'enter' : 'open') : 'leave'
  const titleId = 'hv5-hbk-t'
  const panel = (
    <div id="bk" className="hv5-bk" data-hub-bar-card-host="">
      <div className="hv5-vh" aria-live="polite" aria-atomic="true" data-hub-bar-card-live="">{said}</div>
      {shown ? (
        <section
          ref={cardRef}
          className={`hbk${state === 'enter' ? ' hbk-enter' : state === 'leave' ? ' hbk-leave' : ''}`}
          role="region"
          aria-labelledby={titleId}
          data-scope="hub"
          data-hub-bar-card={state}
          data-hub-bar-chats={shown.gap ? 'gap' : view.kind === 'note' ? 'note' : view.kind}
          data-gap={shown.gap ? '' : undefined}
        >
          <Lock model={shown} view={view} onRetry={read.retry} titleId={titleId} art={art} avatars={avatars} />
        </section>
      ) : null}
    </div>
  )
  return slot ? createPortal(panel, slot) : panel
}

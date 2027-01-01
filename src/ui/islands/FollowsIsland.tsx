import { t } from '../uiText.ts'
import { useEffect, useRef, useState } from 'react'
import { sendBackgroundMessage } from '../../content/bridge.ts'
import { followsFlag, getFollowsFlag, TWITCH_FOLLOWS_STATE_KEY, type FollowsFlag, type FollowsSummary } from '../../shared/twitchFollows.ts'
import { YOUR_STREAMERS_HIDDEN_KEY, YOUR_STREAMERS_KEY, type StreamerRow } from '../../shared/yourStreamers.ts'
import { PulseSectionCard } from '../PulseSectionCard.tsx'
import { usePoll, useSeen } from '../topSlot/pollWhileSeen.ts'

/**
 * Following: who the viewer follows on Twitch and is live now, above the chart.
 * Faces first, the busiest five; "Show all" opens the list. A face gets an amber
 * ring when its chat runs well above its own usual (StreamerRow.ratio).
 *
 * Only the worker talks to Twitch and holds the token. This card reads the flag
 * beside it, asks the worker to connect or disconnect, and shows its answer.
 * Follows hidden from Your streamers stay hidden here.
 */

const FACES = 5
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const figure = (n: number): string => (n >= 10_000 ? compact.format(n) : n.toLocaleString('en-US'))
const channel = (login: string): string => `https://www.twitch.tv/${login}`
const times = (ratio: number): string => `${ratio >= 3 ? Math.round(ratio) : ratio}×`

/** The picture, or the first letter when Twitch gave none or it fails to load. */
function Face({ row, size }: { row: StreamerRow; size: number }) {
  const [failed, setFailed] = useState('')
  const hot = row.ratio ? '' : undefined
  return row.pic && failed !== row.pic
    ? <img className="xff" src={row.pic} alt="" width={size} height={size} data-hot={hot} onError={() => setFailed(row.pic!)} />
    : <span className="xff" style={{ width: size, height: size }} data-hot={hot} aria-hidden="true">{row.name.charAt(0).toUpperCase()}</span>
}

function Spark({ values, hot }: { values: number[]; hot: boolean }) {
  const top = Math.max(...values, 1)
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(i * 60 / (values.length - 1) + 2).toFixed(1)} ${(21 - v / top * 18).toFixed(1)}`).join('')
  return <svg viewBox="0 0 64 24" width="64" height="24" aria-hidden="true"><path d={d} data-hot={hot ? '' : undefined} /></svg>
}

export function FollowsIsland({ onHide }: { onHide?: () => void }) {
  // Read once from storage first: undefined is "not known yet", null is "not connected".
  const [flag, setFlag] = useState<FollowsFlag | null>()
  const [answer, setAnswer] = useState<{ live: StreamerRow[] | null; follows?: FollowsSummary }>()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  /** The list or the hidden follows changed: ask again. */
  const [turn, setTurn] = useState(0)
  const card = useRef<HTMLDivElement>(null)
  /** "+4 more" is gone once the list is open, so focus goes on to its first row. */
  const toFirst = useRef(false)
  useEffect(() => {
    if (open && toFirst.current) card.current?.querySelector<HTMLElement>('.xfl a')?.focus()
    toFirst.current = false
  }, [open])

  useEffect(() => {
    let on = true
    getFollowsFlag().then(next => { if (on) setFlag(next ?? null) }, () => { if (on) setFlag(null) })
    const changed = globalThis.chrome?.storage?.onChanged
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'local' && changes[TWITCH_FOLLOWS_STATE_KEY]) {
        setFlag(followsFlag(changes[TWITCH_FOLLOWS_STATE_KEY].newValue) ?? null)
        setAnswer(undefined)
        setOpen(false)
      }
      if (area === 'local' ? changes[YOUR_STREAMERS_HIDDEN_KEY] : area === 'sync' && changes[YOUR_STREAMERS_KEY]) setTurn(n => n + 1)
    }
    changed?.addListener?.(listener)
    return () => {
      on = false
      changed?.removeListener?.(listener)
    }
  }, [])

  // 'off' with the flag still on: the worker has no token any more, and its answer is only the names added.
  const connected = flag === 'on' && answer?.follows?.state !== 'off'
  const seen = useSeen([card], flag)
  usePoll(seen && connected, live => {
    sendBackgroundMessage({ type: 'YOUR_STREAMERS' }).then(
      res => { if (live()) setAnswer('type' in res && res.type === 'YOUR_STREAMERS' ? { live: res.live, follows: res.follows } : { live: null }) },
      () => { if (live()) setAnswer({ live: null }) },
    )
  }, [flag, turn])

  const twitch = (action: 'connect' | 'disconnect'): void => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    void Promise.resolve().then(() => sendBackgroundMessage({ type: 'TWITCH_FOLLOWS', action })).then(res => {
      if ('type' in res && res.type === 'TWITCH_FOLLOWS' && res.error && res.error !== 'cancelled') setFailed(true)
      else if (action === 'connect') setAnswer(undefined)
    }, () => setFailed(true)).finally(() => setBusy(false))
  }

  /** The card goes with its button, so focus moves on to the chart below it. */
  const notNow = (): void => {
    card.current?.closest('.pulse-workspace')?.querySelector<HTMLElement>('.pulse-chart-island :is([role="combobox"], .ol-chips [aria-pressed="true"])')?.focus({ preventScroll: true })
    onHide?.()
  }

  const classes = 'pulse-x-island pulse-follows-island'
  if (!connected) {
    return (
      <PulseSectionCard
        className={classes}
        title={flag === undefined ? undefined : t(flag === 'ended' ? 'Twitch signed you out' : 'See who you follow is live')}
        meta={flag !== undefined && onHide ? <button type="button" className="xfq" title={t('Add it back in Arrange the panel')} onClick={notNow}>{t('Not now')}</button> : null}
      >
        <div ref={card}>
          {flag === undefined ? null : <>
            <button type="button" className="xfin" aria-disabled={busy || undefined} onClick={() => twitch('connect')}>{t(busy ? 'Waiting for Twitch…' : 'Sign in with Twitch')}</button>
            <p className="xft" role="status">{t(failed ? 'Twitch didn’t connect. Try again.' : 'Your list stays in this browser. We look up chat for up to 5 live channels.')}</p>
          </>}
        </div>
      </PulseSectionCard>
    )
  }

  const live = answer?.live?.filter(row => !row.hidden)
  const more = live && live.length > FACES ? live.length - FACES + 1 : 0
  const away = answer?.follows?.notLive
  return (
    <PulseSectionCard
      className={classes}
      title={t('Following')}
      meta={live?.length ? <>
        <span className="xmeta">{live.length} {t('live')}</span>
        <button type="button" className="xfq" aria-expanded={open} onClick={() => setOpen(!open)}>{t(open ? 'Show less' : 'Show all')}</button>
      </> : null}
    >
      <div ref={card}>
        {!answer ? <div className="xfs" aria-hidden="true">{Array.from({ length: FACES }, (_, i) => <span key={i}><span className="xff" /></span>)}</div>
          : !live ? <p className="xs">{t('Can’t check who’s live right now.')}</p>
            : !live.length ? <p className="xs">{t('Nobody you follow is live. They show up here when they are.')}</p>
              : open ? (
                <ul className="xfl">
                  {live.map(row => (
                    <li key={row.login}>
                      <a href={channel(row.login)} target="_blank" rel="noopener noreferrer">
                        <Face row={row} size={34} />
                        <span className="xfw"><b>{row.name}</b><small>{row.ratio ? <em>{times(row.ratio)} {t('usual chat')}</em> : row.category}</small></span>
                        {row.spark ? <Spark values={row.spark} hot={!!row.ratio} /> : null}
                        <span className="xfv">{figure(row.viewers)}<span className="pulse-sr-only"> {t('viewers')}</span></span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="xfs">
                  {live.slice(0, more ? FACES - 1 : FACES).map(row => (
                    <a key={row.login} href={channel(row.login)} target="_blank" rel="noopener noreferrer" title={row.category ? `${row.name} · ${row.category}` : row.name}>
                      <Face row={row} size={40} />
                      <b>{row.name}</b>
                      {row.ratio
                        ? <small data-hot="">{times(row.ratio)}<span className="xfu"> {t('chat')}</span></small>
                        : <small><i aria-hidden="true" />{figure(row.viewers)}<span className="pulse-sr-only"> {t('viewers')}</span></small>}
                    </a>
                  ))}
                  {more ? <button type="button" aria-label={`${t('Show all')} (${live.length})`} onClick={() => { toFirst.current = true; setOpen(true) }}><span className="xff">+{more}</span><b>{t('more')}</b></button> : null}
                </div>
              )}
        {open || (answer && !live?.length) ? (
          <div className="xfo">
            <span>{away != null ? `${away} ${t('not live')}` : t('Twitch connected')}</span>
            <button type="button" className="xfq" aria-disabled={busy || undefined} onClick={() => twitch('disconnect')}>{t('Disconnect Twitch')}</button>
          </div>
        ) : null}
      </div>
    </PulseSectionCard>
  )
}

export const FOLLOWS_CSS = `
.pulse-follows-island { container-type: inline-size; }
.pulse-follows-island [data-pulse-section-heading] { align-items: center !important; min-height: 26px; }
.pulse-follows-island [data-pulse-section-meta] { flex-wrap: nowrap !important; margin-right: -8px; overflow: visible !important; }
.pulse-follows-island button { background: none; border: 0; color: inherit; cursor: pointer; font-family: inherit; }
.pulse-follows-island .xfq { border-radius: 7px; color: #d7d7d8; font-size: 12.5px; font-weight: 650; height: 26px; padding: 0 8px; white-space: nowrap; }
.pulse-follows-island .xfq:hover { background: rgb(255 255 255 / .08); color: #fff; }
.pulse-follows-island .xfin { background: #efeff1; border-radius: 9px; color: #0b0b0c; font-size: 13px; font-weight: 700; height: 36px; width: 100%; }
.pulse-follows-island .xfin:hover { background: #fff; }
.pulse-follows-island .xfin[aria-disabled] { background: #3b3b3c; color: #d7d7d8; cursor: default; }
.pulse-follows-island .xff { background: #2b2b2c; border-radius: 50%; color: #fafafc; display: grid; flex: none; font-size: 14px; font-weight: 700; object-fit: cover; place-items: center; }
.pulse-follows-island .xff[data-hot] { box-shadow: 0 0 0 2px #141415, 0 0 0 4px #fbbf24; }
.pulse-follows-island .xfs { display: grid; gap: 2px; grid-template-columns: repeat(5, minmax(0, 1fr)); margin: -4px -8px 0; }
.pulse-follows-island .xfs > * { align-content: start; border-radius: 10px; color: #fafafc; display: grid; gap: 1px; justify-items: center; min-width: 0; min-height: 81px; padding: 4px 2px 2px; text-decoration: none; }
.pulse-follows-island .xfs > :is(a, button):hover { background: rgb(255 255 255 / .07); }
.pulse-follows-island .xfs .xff { height: 40px; margin-bottom: 4px; width: 40px; }
.pulse-follows-island .xfs b { font-size: 11.5px; font-weight: 600; line-height: 15px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pulse-follows-island .xfs small { align-items: center; color: #b9b9c8; display: flex; font-size: 11px; font-variant-numeric: tabular-nums; gap: 4px; line-height: 14px; }
.pulse-follows-island .xfs small i { background: #ff4b4b; border-radius: 50%; height: 6px; width: 6px; }
.pulse-follows-island :is(small[data-hot], em) { color: #fcd34d; font-style: normal; font-weight: 700; }
.pulse-follows-island .xfl { display: grid; list-style: none; margin: 0 -8px; max-height: 312px; overflow-y: auto; padding: 0; scrollbar-width: none; }
.pulse-follows-island .xfl a { align-items: center; border-radius: 10px; color: #fafafc; display: flex; gap: 10px; min-width: 0; padding: 6px 8px; text-decoration: none; }
.pulse-follows-island .xfl a:hover { background: rgb(255 255 255 / .07); }
.pulse-follows-island .xfl a:focus-visible { outline-offset: -2px; }
.pulse-follows-island .xfw { display: grid; flex: 1; min-width: 0; }
.pulse-follows-island .xfw > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pulse-follows-island .xfw b { font-size: 13px; font-weight: 700; line-height: 18px; }
.pulse-follows-island .xfw small { color: #b9b9c8; font-size: 11.5px; line-height: 15px; }
.pulse-follows-island .xfl svg { flex: none; }
.pulse-follows-island .xfl path { fill: none; stroke: #b79bff; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.75; }
.pulse-follows-island .xfl path[data-hot] { stroke: #fbbf24; }
.pulse-follows-island .xfv { flex: none; font-size: 12.5px; font-variant-numeric: tabular-nums; font-weight: 650; min-width: 40px; text-align: right; }
.pulse-follows-island .xfo { align-items: center; color: #b9b9c8; display: flex; font-size: 12px; justify-content: space-between; margin: 4px -8px 0 0; }
.pulse-follows-island .xfo .xfq { color: #b9b9c8; font-size: 12px; }
.pulse-follows-island .xs { min-height: 38px; }
@container (max-width: 280px) {
  .pulse-follows-island .xfl svg { display: none; }
  .pulse-follows-island .xfs .xff { font-size: 12px; height: 30px; width: 30px; }
  .pulse-follows-island .xfs small :is(i, .xfu) { display: none; }
}
`

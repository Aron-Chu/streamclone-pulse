/**
 * The VOD panel of the bar strip and the moment player (mockup `.mpl`): the
 * preview tile, Play, and the "On the VOD's clock" caption.
 *
 * Nothing loads from Twitch until the viewer presses Play. Play swaps Twitch's
 * player into the box at `playAt` (seconds on the VOD's clock) with
 * `parent=location.hostname` (MomentVodPreview.tsx:52) and moves focus to it.
 * Without a hostname (file://) Play opens the VOD in a new tab instead. A new
 * VOD or Play time puts the picture back.
 *
 * `preview` (11-21, Aron: "why cant we just load the preview instead of having
 * to click a button"): the selected-minute card on a desktop pointer loads
 * Twitch's player paused at `playAt` once the pick holds still for
 * VOD_PREVIEW_SETTLE_MS, so arrowing through bars loads nothing. Phones, data
 * saver and the moment rows keep Play.
 *
 * `pictureFirst` (L1, session motion board 11 Dec, layout v2): the minute's
 * preview picture is in the 16:9 box at once, with a chip and a centred Play,
 * never a black box. The paused player is prepared behind it once the pick
 * holds still for VOD_PICTURE_SETTLE_MS (only where `preview` allows) and fades
 * in when Twitch's player says it is ready; then Twitch's own controls take
 * over. Play prepares the playing player at once, with the spinner in the
 * middle. A player that doesn't say it's ready in VOD_PLAYER_FAIL_MS leaves the
 * picture with "The player didn't load" and Retry; if Play had focus as it
 * goes, focus moves to the box (or Retry). A move to another minute fades the
 * player out (80 ms) and keeps the old picture, dimmed after 60 ms, until the
 * new one has decoded. Styles: WEB/src/ui/charts/sp-session-player-v2.css (`.mpl-pf*`).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { formatStripClock } from '../../utils/sessionBarStrip.ts'
import { buildTwitchVodUrl, formatTwitchVodTimeParam } from '../../utils/twitchVodUrl.ts'
import { frameBackgroundStyle, type VodFrame } from '../../utils/vodFrames.ts'
import { MomentPreviewTile, previewMissLine, type MomentPreviewTileProps } from './MomentPreviewTile.tsx'

const VOD_ID = /^\d{6,20}$/

/** Unpadded stream-clock time, the mockup's h:mm:ss ("0:50:39"). */
export const formatClock = formatStripClock

/** Twitch's embedded player at a VOD time; parent must be the page's own host. `autoplay` false loads it paused. */
export function twitchPlayerSrc(vodId: string, playAt: number, parentHost: string, autoplay = true): string {
  return `https://player.twitch.tv/?video=v${vodId}&time=${formatTwitchVodTimeParam(playAt)}`
    + `&parent=${encodeURIComponent(parentHost)}&autoplay=${autoplay ? 'true' : 'false'}`
}

/** How long a pick holds still before the paused player loads. */
export const VOD_PREVIEW_SETTLE_MS = 300
/** A mouse or trackpad on a window 768 px or wider (the inverse of the strip's touch rule, sp-session-strip.css). */
const VOD_PREVIEW_QUERY = '(min-width: 768px) and (pointer: fine)'

/** The paused player may load: a desktop pointer, and no data saver (Save-Data, or prefers-reduced-data). */
export function vodAutoPreviewAllowed(win: Window | undefined = typeof window === 'undefined' ? undefined : window): boolean {
  if (!win || typeof win.matchMedia !== 'function') return false
  const connection = (win.navigator as Navigator & { connection?: { saveData?: boolean } } | undefined)?.connection
  if (connection?.saveData) return false
  if (win.matchMedia('(prefers-reduced-data: reduce)')?.matches) return false
  return Boolean(win.matchMedia(VOD_PREVIEW_QUERY)?.matches)
}

function subscribePreview(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(VOD_PREVIEW_QUERY)
  mq.addEventListener?.('change', cb)
  return () => mq.removeEventListener?.('change', cb)
}

/** Whether this window may load the paused player (follows the pointer and the window's width). */
export function useVodAutoPreview(): boolean {
  return useSyncExternalStore(subscribePreview, () => vodAutoPreviewAllowed(), () => false)
}

/** pictureFirst: how long a pick holds still before the paused player is prepared behind the picture. */
export const VOD_PICTURE_SETTLE_MS = 500
/**
 * pictureFirst: how long the player may take to say it's ready before the box says it didn't load. A blocked or
 * offline player still fires the frame's load event (the browser's error page), so only Twitch's own message counts;
 * a ready that comes later still brings the player in.
 */
export const VOD_PLAYER_FAIL_MS = 10_000
const TWITCH_PLAYER_ORIGIN = 'https://player.twitch.tv'

/** A message from Twitch's player that says it is up: its embed `ready` events, or a playback state past Idle. */
export function twitchPlayerReady(data: unknown): boolean {
  let message = data
  if (typeof message === 'string') {
    try {
      message = JSON.parse(message)
    } catch {
      return false
    }
  }
  if (!message || typeof message !== 'object') return false
  const { eventName, params } = message as { eventName?: unknown; params?: { playback?: unknown } | null }
  if (eventName === 'ready' || eventName === 'video.ready' || eventName === 'play' || eventName === 'playing') return true
  return eventName === 'UPDATE_STATE' && typeof params?.playback === 'string' && params.playback !== 'Idle'
}

/** The picture's chip: the frame's own time on the VOD's clock (Play's clock) when the answer says it. */
export function frameChip(frame: VodFrame): string {
  return frame.fromSec != null && Number.isFinite(frame.fromSec)
    ? `Preview frame · ${formatClock(Math.max(0, Math.floor(frame.fromSec)))}`
    : 'Preview frame'
}

const decodedSheets = new Map<string, Promise<void>>()
/** Settles once a sheet is decoded (or failed, or can't be checked), so a swap never shows a half-drawn picture. */
function sheetDecoded(url: string): Promise<void> {
  let done = decodedSheets.get(url)
  if (!done) {
    done = Promise.resolve()
    if (typeof Image === 'function') {
      const image = new Image()
      image.src = url
      if (typeof image.decode === 'function') done = image.decode().catch(() => {})
    }
    decodedSheets.set(url, done)
  }
  return done
}

type PlayerStatus = 'loading' | 'ready' | 'failed'
/** One player load for one VOD time: paused (prepared) or playing (Play), numbered so a retry is a new frame. */
interface PlayerRun {
  key: string
  mode: 'paused' | 'playing'
  attempt: number
  status: PlayerStatus
  /** Its own VOD second and src, so a player fading out after a move keeps its frame as it was. */
  at: number
  src: string
}
const runId = (run: PlayerRun) => `${run.key}:${run.mode}:${run.attempt}`
/** A showing player stays mounted this long after a move, for its 80 ms fade-out (sp-session-player-v2.css). */
const VOD_PLAYER_LEAVE_MS = 120

/**
 * Focus that may need a frame or two (an ancestor can still be `visibility: hidden` under reduced motion), tried
 * once per animation frame, a few times at most, and never taken back from somewhere else focus has gone meanwhile.
 */
function focusSoon(el: HTMLElement, tries = 8) {
  const go = (left: number) => {
    if (!el.isConnected) return
    const now = document.activeElement
    if (left < tries && now && now !== document.body && now !== el) return
    el.focus({ preventScroll: true })
    if (document.activeElement !== el && left > 1 && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => go(left - 1))
    }
  }
  go(tries)
}

function PlayGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
    </svg>
  )
}

/** The caption's tooltip: how the VOD's clock relates to the stream's (moment-rows.js vodNote). */
export function vodClockNote(alignSeconds: number, leadSeconds: number): string {
  const al = Math.round(alignSeconds)
  const shift = al < 0 ? `− ${-al}` : `+ ${al}`
  const why = al < 0
    ? ` (the VOD starts ${-al} s after the stream went live)`
    : al > 0 ? ` (the VOD starts ${al} s before the stream clock's 0:00:00)` : ''
  return `VOD time = stream time ${shift} s${why}, then ${leadSeconds} s earlier so the moment plays in`
}

export interface MomentVodPanelProps extends Omit<MomentPreviewTileProps, 'player' | 'onPlay' | 'playLabel'> {
  vodId: string | null
  /** VOD second Play starts at; null = no Play (`message` says why). */
  playAt: number | null
  /** e.g. "Play VOD from" (a moment, with lead-in) or "Play from" (a bar). */
  playVerb: string
  /** The lead-in caption under the box, for a moment: "On the VOD's clock · 10 s before the moment". */
  leadCaption?: { leadSeconds: number; alignSeconds: number } | null
  /** Test hook: the page's hostname. */
  hostname?: () => string
  /**
   * G1 (11-13): a new token starts the player as Play would (a moment card's Play). The same token on a new
   * VOD time plays again, so a lock that settles a moment later still lands on the moment's lead-in.
   */
  autoPlayToken?: number | null
  /** The VOD's Twitch link (the strip's): it sits with Play, so the two read as one pair (in the page, on Twitch). */
  link?: ReactNode
  /**
   * 11-21: load Twitch's player paused at `playAt` once the pick holds still (a 16:9 box holds its place until
   * then), in place of the picture and Play. Play from a moment (`autoPlayToken`) still starts it playing. Needs
   * the page's hostname; the caller decides when it may (useVodAutoPreview).
   */
  preview?: boolean
  /**
   * L1 (11 Dec, layout v2): the picture first, in a 16:9 box with a chip and a centred Play; the paused player
   * (where `preview` allows) is prepared behind it after VOD_PICTURE_SETTLE_MS and fades in when ready. Off by
   * default: today's box exactly.
   */
  pictureFirst?: boolean
}

export function MomentVodPanel({
  vodId,
  playAt,
  playVerb,
  leadCaption,
  hostname = () => (typeof window === 'undefined' ? '' : window.location.hostname),
  autoPlayToken,
  link,
  preview = false,
  pictureFirst = false,
  ...tile
}: MomentVodPanelProps) {
  const validVod = vodId && VOD_ID.test(vodId) ? vodId : null
  const playable = validVod != null && playAt != null && Number.isFinite(playAt) && playAt >= 0
  const at = playable ? Math.max(0, Math.floor(playAt)) : null
  const key = validVod && at != null ? `${validVod}:${at}` : null
  const [playingKey, setPlayingKey] = useState<string | null>(null)
  const playing = key != null && playingKey === key
  const boxRef = useRef<HTMLDivElement>(null)
  const focusOnPlay = useRef(false)
  const host = hostname()
  // pictureFirst replaces the 300 ms black wait and the swapped-in player below
  const pf = pictureFirst && playable
  const canPreview = preview && !pf && key != null && host !== ''
  const [previewKey, setPreviewKey] = useState<string | null>(null)
  const previewing = canPreview && !playing && previewKey === key
  const waiting = canPreview && !playing && previewKey !== key
  const [run, setRun] = useState<PlayerRun | null>(null)

  // A different VOD or time puts the picture back (the player never carries over). pictureFirst keeps a showing
  // player mounted for its fade-out (below); it never plays on for the new time.
  useEffect(() => {
    setPlayingKey((current) => (current === key ? current : null))
    setRun((current) => (!current || current.key === key || current.status === 'ready' ? current : null))
  }, [key])

  // ---- pictureFirst: the picture, then the player behind it ----
  const { frame, loading: frameLoading, recording } = tile
  const [shown, setShown] = useState<{ style: CSSProperties | null; chip: string | null; id: string } | null>(null)
  const frameId = frame ? `${frame.sheetUrl}|${frame.cropX}|${frame.cropY}|${frame.cropW}|${frame.cropH}|${frame.fromSec ?? ''}` : null
  // the picture this minute wants: its frame, the plain box once the answer is "none", or not known yet
  const wantedPicture = frame ? frameId : frameLoading ? null : 'none'
  // the last minute's picture, held while this one's is asked for and decoded: dimmed, so it never reads as this minute
  const held = pf && shown != null && shown.id !== wantedPicture
  // the old picture (and its chip) stays until the new one has decoded; while the frame is still asked for, too
  useEffect(() => {
    if (!pf) return
    if (!frame) {
      if (!frameLoading) setShown({ style: null, chip: previewMissLine({ recording }), id: 'none' })
      return
    }
    let alive = true
    const next = { style: frameBackgroundStyle(frame), chip: frameChip(frame), id: frameId ?? '' }
    void sheetDecoded(frame.sheetUrl).then(() => {
      if (alive) setShown(next)
    })
    return () => {
      alive = false
    }
    // frameId stands for the frame
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pf, frameId, frameLoading, recording])

  const live = pf && run && run.key === key ? run : null
  // the last minute's player, still mounted while it fades out over the picture (a move never cuts it)
  const leaving = pf && run && run.key !== key && run.status === 'ready' ? run : null
  const leavingId = leaving ? runId(leaving) : null
  useEffect(() => {
    if (!leavingId) return
    const id = window.setTimeout(() => {
      setRun((current) => (current && runId(current) === leavingId ? null : current))
    }, VOD_PLAYER_LEAVE_MS)
    return () => window.clearTimeout(id)
  }, [leavingId])
  const frameRef = useRef<HTMLIFrameElement>(null)
  const autoPrepare = pf && preview && key != null && host !== ''

  // the paused player is prepared once the pick holds still; a newer pick clears the timer (and drops any player)
  useEffect(() => {
    if (!autoPrepare || !key || !validVod || at == null) return
    const id = window.setTimeout(() => {
      setRun((current) => (current && current.key === key
        ? current
        : { key, mode: 'paused', attempt: 0, status: 'loading', at, src: twitchPlayerSrc(validVod, at, host, false) }))
    }, VOD_PICTURE_SETTLE_MS)
    return () => window.clearTimeout(id)
  }, [autoPrepare, key, validVod, at, host])

  // ready when Twitch's player says so (its load event fires for an error page too)
  const waitingRun = live && live.status !== 'ready' ? runId(live) : null
  useEffect(() => {
    if (!waitingRun) return
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== TWITCH_PLAYER_ORIGIN) return
      const win = frameRef.current?.contentWindow
      if (!win || event.source !== win || !twitchPlayerReady(event.data)) return
      setRun((current) => (current && runId(current) === waitingRun ? { ...current, status: 'ready' } : current))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [waitingRun])

  const loadingRun = live && live.status === 'loading' ? runId(live) : null
  useEffect(() => {
    if (!loadingRun) return
    const id = window.setTimeout(() => {
      setRun((current) => (current && runId(current) === loadingRun && current.status === 'loading' ? { ...current, status: 'failed' } : current))
    }, VOD_PLAYER_FAIL_MS)
    return () => window.clearTimeout(id)
  }, [loadingRun])

  // the player layer takes no clicks or keys until it shows (React 18 has no `inert` prop)
  const plyRef = useRef<HTMLDivElement>(null)
  const playerShown = live?.status === 'ready'
  useEffect(() => {
    if (plyRef.current) plyRef.current.inert = !playerShown
  }, [playerShown, pf])

  // Play's button (or Retry) goes away as it is pressed: the box takes focus, as the player does today
  const playRun = live && live.mode === 'playing' ? runId(live) : null
  useLayoutEffect(() => {
    if (!playRun || !focusOnPlay.current) return
    focusOnPlay.current = false
    boxRef.current?.focus({ preventScroll: true })
  }, [playRun])

  // Play also goes away on its own (the prepared player is ready, or didn't load): if it had focus, focus moves to
  // the box, or to Retry, never to the page. React lets go of a ref before it removes the node, so focus is still on it.
  const playEl = useRef<HTMLButtonElement | null>(null)
  const playLostFocus = useRef(false)
  const retryRef = useRef<HTMLButtonElement | null>(null)
  const retryEl = useCallback((el: HTMLButtonElement | null) => {
    if (!el && retryRef.current && document.activeElement === retryRef.current) playLostFocus.current = true
    retryRef.current = el
  }, [])
  const playRef = useCallback((el: HTMLButtonElement | null) => {
    if (!el && playEl.current && typeof document !== 'undefined' && document.activeElement === playEl.current) {
      playLostFocus.current = true
    }
    playEl.current = el
  }, [])
  useLayoutEffect(() => {
    if (!playLostFocus.current) return
    playLostFocus.current = false
    const target = retryRef.current ?? boxRef.current
    if (target) focusSoon(target)
  })

  /** Play (and Retry): the playing player now, with no settling wait; a paused one reloads with autoplay on. */
  const playNow = () => {
    if (!validVod || at == null || !key) return
    if (!host) {
      window.open(buildTwitchVodUrl(validVod, at), '_blank', 'noopener')
      return
    }
    focusOnPlay.current = true
    setRun((current) => {
      const same = current && current.key === key ? current : null
      if (same && same.mode === 'playing' && same.status !== 'failed') return same
      return { key, mode: 'playing', attempt: (same?.attempt ?? 0) + 1, status: 'loading', at, src: twitchPlayerSrc(validVod, at, host, true) }
    })
  }

  // The paused player loads once the pick has held still, so arrowing through bars loads nothing from Twitch.
  useEffect(() => {
    if (!canPreview || !key) return
    const id = window.setTimeout(() => setPreviewKey(key), VOD_PREVIEW_SETTLE_MS)
    return () => window.clearTimeout(id)
  }, [canPreview, key])

  useLayoutEffect(() => {
    if (!playing || !focusOnPlay.current) return
    focusOnPlay.current = false
    boxRef.current?.focus({ preventScroll: true })
  }, [playing])

  const onPlay = () => {
    if (pf) {
      playNow()
      return
    }
    if (!validVod || at == null || !key) return
    if (!host) {
      // file:// has no host for Twitch's parent check
      window.open(buildTwitchVodUrl(validVod, at), '_blank', 'noopener')
      return
    }
    focusOnPlay.current = true
    setPlayingKey(key)
  }

  // After the reset above, so a card's Play on a fresh lock still starts the player.
  const autoPlay = autoPlayToken != null && key ? `${autoPlayToken}:${key}` : null
  const autoPlayed = useRef<string | null>(null)
  useEffect(() => {
    if (!autoPlay || autoPlayed.current === autoPlay) return
    autoPlayed.current = autoPlay
    onPlay()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay])

  // the same frame either way: Play on a paused preview reloads it with autoplay on, at the Play time
  const player = (playing || previewing) && validVod && at != null ? (
    <iframe
      className="mpl-if"
      title={`Twitch VOD from ${formatClock(at)}`}
      src={twitchPlayerSrc(validVod, at, host, playing)}
      allow="autoplay; fullscreen"
      allowFullScreen
      data-vod-player-mounted="true"
      data-vod-player={playing ? 'playing' : 'preview'}
    />
  ) : undefined

  let box: ReactNode
  if (pf && validVod && at != null) {
    const ready = live?.status === 'ready'
    const failed = live?.status === 'failed'
    const busy = live?.mode === 'playing' && live.status === 'loading'
    // Play shows on the picture until a player shows; then Twitch's own controls take over
    const canPlay = !live || (live.mode === 'paused' && live.status === 'loading')
    const expecting = live ? live.status === 'loading' : autoPrepare
    const said = failed
      ? `The player didn't load. ${link ? 'Retry, or use Open on Twitch.' : 'Retry.'}`
      : ready && live?.mode === 'playing' ? `Playing from ${formatClock(at)}.` : ''
    box = (
      <>
        <div
          ref={boxRef}
          className={`mpl-box on mpl-pf${busy ? ' busy' : ''}${ready ? ' ready' : ''}${failed ? ' fail' : ''}`}
          tabIndex={-1}
          role="group"
          aria-label={`Twitch VOD from ${formatClock(at)}`}
          aria-busy={expecting ? 'true' : 'false'}
          data-preview-tile={failed ? 'failed' : ready ? (live?.mode === 'playing' ? 'playing' : 'preview') : 'picture'}
          data-player-state={live ? live.status : 'idle'}
        >
          <span
            className={`mpl-pf-pic${shown ? ' on' : ''}${shown && !shown.style ? ' none' : ''}${held ? ' held' : ''}`}
            style={shown?.style ?? undefined}
            aria-hidden="true"
            data-preview-frame={shown?.style ? 'true' : undefined}
          />
          {shown?.chip ? <span className="mpl-pf-chip" data-preview-chip>{shown.chip}</span> : null}
          <div ref={plyRef} className={`mpl-pf-ply${ready ? ' on' : ''}`}>
            {live ? (
              <iframe
                key={runId(live)}
                ref={frameRef}
                className="mpl-if"
                title={`Twitch VOD from ${formatClock(live.at)}`}
                src={live.src}
                allow="autoplay; fullscreen"
                allowFullScreen
                data-vod-player-mounted="true"
                data-vod-player={live.mode === 'playing' ? 'playing' : 'preview'}
              />
            ) : leaving ? (
              <iframe
                key={runId(leaving)}
                className="mpl-if"
                title={`Twitch VOD from ${formatClock(leaving.at)}`}
                src={leaving.src}
                allow="autoplay; fullscreen"
                allowFullScreen
                data-vod-player="leaving"
              />
            ) : null}
          </div>
          {live?.status === 'loading' ? (
            <span className={`mpl-pf-spin${busy ? '' : ' small'}`} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" focusable="false">
                <path d="M12 3a9 9 0 1 0 9 9" />
              </svg>
            </span>
          ) : null}
          {canPlay ? (
            <button ref={playRef} type="button" className="mpl-pfp" onClick={onPlay} data-preview-play>
              <PlayGlyph />
              <span>{`${playVerb} ${formatClock(at)}`}</span>
            </button>
          ) : null}
          {failed ? (
            <div className="mpl-pff" data-player-failed>
              <span>The player didn&apos;t load</span>
              <button ref={retryEl} type="button" onClick={playNow}>Retry</button>
            </div>
          ) : null}
        </div>
        <p className="sr-only" aria-live="polite" aria-atomic="true">{said}</p>
      </>
    )
  } else {
    box = (
      <MomentPreviewTile
        ref={boxRef}
        {...tile}
        playLabel={playable && at != null ? `${playVerb} ${formatClock(at)}` : null}
        onPlay={playable ? onPlay : undefined}
        player={player}
        paused={previewing}
        waiting={waiting}
      />
    )
  }

  return (
    <div className="mpl" data-moment-vod-panel>
      {box}
      {link ? <div className="mpl-link">{link}</div> : null}
      {leadCaption && playable ? (
        <p className="mpl-cap">
          <span title={vodClockNote(leadCaption.alignSeconds, leadCaption.leadSeconds)}>
            On the VOD&apos;s clock<span aria-hidden="true"> · </span><span className="sr-only">, </span>
            {leadCaption.leadSeconds} s before the moment
          </span>
        </p>
      ) : null}
    </div>
  )
}

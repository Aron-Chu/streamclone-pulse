/**
 * The session page's highlight reel (recap-r1 concept C1; Aron 2026-10-16: "i like the highlight wheel quite a
 * bit"): the top three moments as cards, #1 large and #2, #3 side by side, on the strip's own ranking (pin N is
 * card N). Session rail round 3 (Aron 2026-11-27: "we can combine a and b", then "Go with 1 ★"; board
 * session-rail-round3 `#ab` 1): each card leads with the moment's chat a minute (the recap's `chatCount`, else the
 * measured minute its line marks), the
 * reaction score moves to the tooltip and the accessible name, #1 gets a ten-minute spark, and the biggest emote
 * burst is tagged on the card it falls in. #2 and #3 carry the same spark at two-thirds the height, without the
 * emote over the dot, so all three cards read the same way (Aron 2026-11-30: "Build A1 + B1", board
 * session-moments-cards-20261130 ★ B1). The whole stream in order is SessionRecapMomentsStrip's list.
 *
 * Each picture is the moment's VOD preview frame (a Twitch storyboard tile, AC/utils/vodFrames.ts) from the tile
 * that holds the moment's minute, so it is near the moment, never the exact second. The card shows it behind the
 * whole card under a dark veil, cropped to cover, and keeps the same layout as a card without one (Aron
 * 2026-11-29: "Build B", board moment-pictures-board-20261129 ★ B; it replaced round 3's strip on top). Moving the
 * pointer across a card steps through the tiles either side (when the answer says how far apart they are).
 * Without a frame: a clip viewers made near the moment, the way the Moments section shows one (Aron 2026-12-01:
 * "where is the actual preview of the moment like moments section"), behind the card the same way and named as a
 * clip, never as the moment (on the hover chip, in the accessible name and in the note under the reel). Without a
 * clip either: the game's cover whole and sharp in the corner, never a stand-in or a live frame (candidate, 10-30,
 * PIC-2). The small cards show their emote once, on the emote line, with the burst joined under it when the burst is
 * that emote (Aron 2026-12-01, board site-polish-1dec ★ R2).
 *
 * Since 5 Dec each card is the Moments page's card (Aron 2026-12-05: "Build C1 + R1", board stream-moment-cards
 * ★ C1): the picture on top, not darkened, the stream's minutes across it and the words under it. It replaced the
 * veil (★ B) and the purple spark (★ B1) described above; the pictures' order and the scrub stay.
 *
 * Evidence follows F8: every number is one the page already has (the recap's counts and score, the measured
 * minutes); no client scoring, no client "× usual".
 * A card is the row's toggle (`aria-pressed`, `data-moment-row`): a click locks the moment on the chart, the
 * same card again releases it, and the round play button locks it and asks the page to play.
 * Styles: WEB/src/ui/charts/sp-session-rows.css (`.ssr-reel`, `.ssr-rc*`); the session layout v2's pick motion
 * (board session-motion ★B, 11 Dec: the ring settles, the rank pops, the minute replays) in sp-session-pick-v2.css.
 */
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useConsoleMotion } from '../../hooks/useConsoleMotion.ts'
import { boxArtAtSize } from '../../utils/boxArtSize.ts'
import { getEmoteImageUrl } from '../../utils/consoleFormat.ts'
import { sanitizeConsoleEmoteUrl } from '../../utils/emoteImageUrl.ts'
import {
  ACTIVITY_FRAME_FULL,
  ACTIVITY_FRAME_PHOTO,
  ACTIVITY_HEIGHT,
  ACTIVITY_WIDTH,
  momentActivityGeometry,
  type ActivityGeometry,
  type ActivityWindow,
} from '../../utils/momentActivityGeometry.ts'
import { momentRowHms, momentRowInt } from '../../utils/momentRowDisplay.ts'
import {
  frameBackgroundStyle,
  frameTimingPhrase,
  isVodSheetFailed,
  loadVodFrame,
  peekVodFrame,
  useVodFrame,
  type VodFrame,
} from '../../utils/vodFrames.ts'
import type { NearbyClip } from '../../moment-previews.ts'
import { ConsoleEmoteImg } from './ConsoleEmoteImg.tsx'
import { PREVIEW_UNAVAILABLE_COPY, previewMissLine } from './MomentPreviewTile.tsx'
import {
  MomentPlayIcon,
  SessionMomentEdgeTag,
  type SessionMomentRowModel,
} from './MomentRow.tsx'

/** How many tiles a scrub reaches either side of the moment's own. */
export const REEL_SCRUB_TILES = 3
/** The reel holds the top three moments (Aron 2026-10-15: "show at most the top 3 moments"). */
export const REEL_SIZE = 3
/**
 * How far (seconds) a clip's middle may sit from the middle of the moment's minute and still be a card's picture.
 * Wider than the Moment page's 45 s: a card only needs a picture of the stream around then, and says how far it is
 * on its hover chip, as the Moments section's cards take a clip made from a minute before to five after.
 */
export const REEL_CLIP_WINDOW_SECONDS = 180

const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value))

/** "1 min before the moment", "2 min after it", "at the moment": where a clip's middle falls against the moment's. */
export function reelClipWhen(clipMiddleSec: number, momentMiddleSec: number): string {
  const minutes = Math.round((clipMiddleSec - momentMiddleSec) / 60)
  if (minutes === 0) return 'at the moment'
  return minutes < 0 ? `${-minutes} min before the moment` : `${minutes} min after it`
}

/** "4 min 9 s", "1 min", "30 s". */
export function reelIntervalLabel(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  if (!m) return `${s} s`
  return s ? `${m} min ${s} s` : `${m} min`
}

/** The VOD tile offsets a scrub can reach, nearest first (the moment's own tile excluded). */
export function reelScrubOffsets(baseVodOffset: number, intervalSec: number): number[] {
  const out: number[] = []
  for (let k = 1; k <= REEL_SCRUB_TILES; k += 1) {
    out.push(baseVodOffset + k * intervalSec)
    if (baseVodOffset - k * intervalSec >= 0) out.push(baseVodOffset - k * intervalSec)
  }
  return out
}

/** The tile step under a pointer position (0 = left edge, 1 = right edge): −3 … +3. */
export function reelScrubStep(position: number): number {
  return Math.round((clamp(position, 0, 1) - 0.5) * 2 * REEL_SCRUB_TILES)
}

/**
 * The session layout v2's pick (session motion board ★B, Aron 11 Dec): the CSS in sp-session-pick-v2.css keys its
 * one-shot motion on these attributes. `data-pick-fx`: a new lock (the ring settles, the rank pops). `data-pick-replay`:
 * a pick in the rail (the card replays its minute, a row's emote bumps).
 */
export type PickMotionAttr = 'data-pick-fx' | 'data-pick-replay'

/**
 * Plays the pick's CSS motion again on `el`: drops the attributes, reads layout once so the browser sees them gone,
 * and sets them again. The attributes stay afterwards, so a later render never falls back to the card's first-load
 * motion.
 */
export function restartPickMotion(el: HTMLElement, attrs: readonly PickMotionAttr[]): void {
  for (const attr of attrs) el.removeAttribute(attr)
  void el.offsetWidth
  for (const attr of attrs) el.setAttribute(attr, '')
}

/** The biggest emote burst (recap `funniestEmoteBurst`), tagged on the card of the moment it falls in. */
export interface MomentBurst {
  offsetSeconds: number
  count: number
  /** The emote's code; null when the recap names none. */
  code: string | null
  /** The emote's picture (an untrusted payload URL; ConsoleEmoteImg sanitises it); null without one. */
  src: string | null
}

/** "264 chat a minute", or the words for a moment with no count. */
export function momentChatWords(model: Pick<SessionMomentRowModel, 'chat'>): string {
  return model.chat != null ? `${momentRowInt(model.chat)} chat a minute` : 'no chat count for that minute'
}

/** "Burst 412 at 2:41:07". */
export function momentBurstWords(burst: MomentBurst): string {
  return `Burst ${momentRowInt(burst.count)} at ${momentRowHms(burst.offsetSeconds)}`
}

/**
 * The words a card or an in-order row is read as (its accessible name): the moment's time, game, chat a minute,
 * reaction score and top emotes. The score is only here and in the tooltip; the count leads what is drawn.
 */
export function momentAriaLabel(model: SessionMomentRowModel, burst?: MomentBurst | null): string {
  const emotes = model.namesNotCaptured
    ? 'emote names not in this update'
    : model.emotes.length
      ? `top emotes ${model.emotes.slice(0, 3).map((emote) => `${emote.name} ${momentRowInt(emote.count)}`).join(', ')}`
      : null
  return [
    `Moment ${model.rank}`,
    `${model.approximate ? 'about ' : ''}${model.offsetLabel}`,
    model.game?.name || null,
    momentChatWords(model),
    model.score != null ? `reaction score ${model.score}` : null,
    emotes,
    burst ? `biggest emote burst ${burst.code ? `${burst.code} ` : ''}${momentRowInt(burst.count)} at ${momentRowHms(burst.offsetSeconds)}` : null,
    model.edgeLabel || null,
  ].filter(Boolean).join(', ')
}

/** The big number: chat in the moment's minute; without one, the server's score, greyed. */
export function MomentCount({ model }: { model: Pick<SessionMomentRowModel, 'chat' | 'score'> }) {
  if (model.chat != null) {
    return (
      <span className="ssr-num" data-moment-count="chat">
        <b>{momentRowInt(model.chat)}</b> <span>chat a minute</span>
      </span>
    )
  }
  return (
    <span className="ssr-num nc" data-moment-count="score">
      <b>{model.score ?? '—'}</b> <span>score, no count</span>
    </span>
  )
}

/** The line draws in over this long; the dot and the emote land when it reaches the moment (the Moments card's timing). */
const DRAW_MS = 900

/**
 * The card's twenty minutes (board stream-moment-cards ★ C1), drawn by the Moments card's own geometry: chat a
 * minute as the line, emotes a minute as the bars, a dot on the moment's minute and its top emote on the dot (above
 * it on #1, beside it on #2 and #3). No usual line and no surge band: this page has no measured comparison for its
 * moments, and the page may not work one out (F8, no client "× usual").
 */
function ReelActivity({ geometry, emote, small }: {
  geometry: ActivityGeometry
  emote: SessionMomentRowModel['emotes'][number] | null
  small: boolean
}) {
  const at = Math.round(geometry.momentAt * DRAW_MS * 0.8)
  // only an allowlisted emote CDN picture goes on the dot; any other payload URL leaves the dot bare
  const src = emote ? sanitizeConsoleEmoteUrl(getEmoteImageUrl(emote)) : undefined
  const size = small ? 22 : 32
  return (
    <span className="msc-activity" style={{ '--msc-at': `${at}ms` } as CSSProperties} data-moment-card-line>
      <svg viewBox={`0 0 ${ACTIVITY_WIDTH} ${ACTIVITY_HEIGHT}`} aria-hidden="true" focusable="false">
        <g className="msc-bars">
          {geometry.bars.map((bar) => (
            <rect
              key={bar.relative}
              x={bar.x}
              y={bar.y}
              width="6"
              height={bar.height}
              rx="1.5"
              style={{ '--msc-delay': `${Math.min(400, Math.abs(bar.relative) * 36)}ms` } as CSSProperties}
            />
          ))}
        </g>
        <g className="msc-draw">
          <path className="msc-area" d={geometry.area} />
          <path className="msc-line" d={geometry.line} />
        </g>
        {geometry.moment ? (
          <>
            <line className="msc-mark" x1={geometry.moment.x} x2={geometry.moment.x} y1={geometry.top - 10} y2={geometry.floor} />
            <circle className="msc-ping" cx={geometry.moment.x} cy={geometry.moment.y} r="4" />
            <circle className="msc-dot" cx={geometry.moment.x} cy={geometry.moment.y} r="4" />
          </>
        ) : null}
      </svg>
      {geometry.moment && emote && src ? (
        <span
          className="msc-emote"
          style={{ left: `${((geometry.moment.x / ACTIVITY_WIDTH) * 100).toFixed(2)}%`, top: `${((geometry.moment.y / ACTIVITY_HEIGHT) * 100).toFixed(2)}%` }}
          data-moment-card-emote={emote.name}
        >
          {/* a picture that fails twice leaves the dot bare, never a letter floating over the line */}
          <ConsoleEmoteImg src={src} name={emote.name} width={size} height={size} fallbackClassName="msc-emote-gone" />
        </span>
      ) : null}
    </span>
  )
}

/** With no minutes to draw: the moment's top emotes, the first one large, over the cover's wash (the Moments card's fallback). */
function ReelEmotes({ emotes, small }: { emotes: SessionMomentRowModel['emotes']; small: boolean }) {
  return (
    <span className="msc-emotes" data-moment-card-emotes>
      {emotes.slice(0, small ? 2 : 3).map((emote, index) => {
        const size = index ? (small ? 24 : 36) : (small ? 36 : 60)
        return (
          <span key={`${emote.key ?? emote.name}-${index}`} style={{ '--msc-i': index } as CSSProperties}>
            <ConsoleEmoteImg src={getEmoteImageUrl(emote)} name={emote.name} width={size} height={size} fallbackClassName="msc-emote-name" />
          </span>
        )
      })}
    </span>
  )
}

export interface MomentReelCardProps {
  model: SessionMomentRowModel
  size: 'hero' | 'small'
  /** The game's box art: blurred far back behind the line when there is no clip or frame (the Moments card's wash). */
  artUrl: string | null
  locked: boolean
  /** This moment is under the pointer elsewhere: a chart pin, its in-order row. */
  ghost?: boolean
  showPlay: boolean
  /** Changes each time this card becomes the locked one: plays the lock glow once (not with `pickMotion`). */
  pop?: number
  /**
   * The session layout v2's pick (board ★B, 11 Dec): the ring is a layer of its own that settles (opacity and scale)
   * and the rank pops on each new lock, with no glow flash; `pick` replays the card's minute. Off: as shipped.
   */
  pickMotion?: boolean
  /**
   * ★4A (session motion board 14 Dec), today's layout: `pick` replays the card's minute (data-pick-replay only), on top
   * of today's ring, lift and glow; `pickMotion` (v2) takes precedence. Off: as shipped.
   */
  replayOnPick?: boolean
  /** With `pickMotion` or `replayOnPick`: changes each time a pick in the rail (this card or its row) locks this moment. 0 = none. */
  pick?: number
  vodId: string | null
  /** The VOD second whose tile is the picture (the middle of the moment's minute); null = no frame to ask for. */
  frameVodOffset: number | null
  /** A clip viewers made near the moment (REEL_CLIP_WINDOW_SECONDS): the picture when there is no frame. */
  clip?: NearbyClip | null
  /** The moment's own start on the VOD's clock (the frame note's "from about N s before the moment"). */
  momentVodStart: number | null
  /** VOD time = stream time + this; while you move across a frame, the time chip shows the tile's start on the stream's clock. */
  alignSeconds: number | null
  /** The biggest emote burst, when it falls in this moment. */
  burst?: MomentBurst | null
  /** The stream's measured minutes ten either side of the moment (momentActivityWindow): the line and the bars. */
  activity?: ActivityWindow | null
  onActivate: (play: boolean) => void
  onHover?: (hovering: boolean) => void
  onArtError?: (url: string) => void
}

/**
 * One reel card, the Moments card's look (board stream-moment-cards ★ C1, Aron 2026-12-05: "Build C1 + R1"; it
 * replaced 29 Nov's darkened picture and 30 Nov's purple spark). The picture is on top, 16:9 and not darkened: the
 * VOD frame, else a clip viewers made near the moment, else the game's cover blurred far back. The stream's
 * minutes run across it (ActivityPicture's geometry, along the bottom over a photo, filling the frame without one),
 * with the top emote on the moment's dot. Chips top left: the rank (the chart's pin), the time and, on #1, where
 * the photo came from; play top right. Under the picture: chat a minute, then the top emotes, then the burst when
 * it falls in this moment. The reaction score is in the tooltip and the accessible name only.
 */
export function MomentReelCard({
  model,
  size,
  artUrl,
  locked,
  ghost = false,
  showPlay,
  pop = 0,
  pickMotion = false,
  replayOnPick = false,
  pick = 0,
  vodId,
  frameVodOffset,
  clip = null,
  momentVodStart,
  alignSeconds,
  burst = null,
  activity = null,
  onActivate,
  onHover,
  onArtError,
}: MomentReelCardProps) {
  const hero = size === 'hero'
  const ref = useRef<HTMLButtonElement | null>(null)
  const picRef = useRef<HTMLSpanElement | null>(null)
  const { motionEnabled } = useConsoleMotion()
  const base = useVodFrame(vodId, frameVodOffset)
  const frame = base.result?.frame ?? null
  const step = frame?.intervalSec ?? null
  const canScrub = Boolean(vodId && frame && step && frameVodOffset != null)
  const [scrub, setScrub] = useState<{ position: number; frame: VodFrame } | null>(null)
  const want = useRef<number | null>(null)
  const [popDone, setPopDone] = useState(0)
  // A clip picture that fails to load is dropped: the card falls to its line over the cover.
  const [failedClipSrc, setFailedClipSrc] = useState<string | null>(null)
  const [clipReady, setClipReady] = useState<string | null>(null)

  // A new moment (or VOD) under this card drops a scrub in progress.
  useEffect(() => {
    want.current = null
    setScrub(null)
  }, [vodId, frameVodOffset])

  // a scrub tile on a sheet that failed to load gives way to the moment's own picture (or its fallback)
  const scrubFrame = scrub && !isVodSheetFailed(scrub.frame.sheetUrl) ? scrub.frame : null
  const shown = scrubFrame ?? frame
  const frameNote = frame ? frameTimingPhrase(frame, momentVodStart, 'moment') : null
  // no frame: a clip made near the moment, named as a clip and how far it is from the moment
  const clipShown = !shown && clip && clip.thumbnailUrl !== failedClipSrc ? clip : null
  const clipMiddle = clipShown ? clipShown.vodOffsetSeconds + clipShown.durationSeconds / 2 : null
  const clipWhen = clipShown && clipMiddle != null && frameVodOffset != null ? reelClipWhen(clipMiddle, frameVodOffset) : null
  const photo = Boolean(shown || clipShown)
  const geometry = useMemo(
    () => (activity ? momentActivityGeometry(activity, null, { series: 'chat', frame: photo ? ACTIVITY_FRAME_PHOTO : ACTIVITY_FRAME_FULL }) : null),
    [activity, photo],
  )
  const named = model.namesNotCaptured ? [] : model.emotes
  const picture = photo ? 'photo' : geometry ? 'line' : named.length ? 'emotes' : artUrl ? 'art' : 'none'
  // While you move across a frame, the chip shows that tile's start on the stream's clock.
  const tileTime = scrubFrame && scrubFrame.fromSec != null && alignSeconds != null
    ? momentRowHms(Math.max(0, scrubFrame.fromSec - alignSeconds))
    : null
  const about = tileTime != null || Boolean(model.approximate)
  const source = shown ? 'Preview frame' : clipShown ? 'Nearby clip' : null
  const sourceTitle = shown
    ? (frameNote ? `Twitch's VOD preview frame ${frameNote}` : undefined)
    : clipShown && alignSeconds != null
      ? `A clip viewers made at ${momentRowHms(Math.max(0, clipShown.vodOffsetSeconds - alignSeconds))}${clipWhen ? `, ${clipWhen}` : ''}`
      : undefined
  const showPop = !pickMotion && pop > 0 && pop !== popDone && locked && motionEnabled

  // v2 pick (board ★B): the ring settles and the rank pops when this card becomes the locked one (from anywhere: a
  // card, a row, the chart), before that frame paints; a pick in the rail also replays the card's minute. Not on the
  // first render (a lock the page opened with), and not with reduced motion, which keeps only the selected state.
  const wasLocked = useRef(locked)
  const lastPick = useRef(pick)
  useLayoutEffect(() => {
    const became = locked && !wasLocked.current
    const fresh = pick !== 0 && pick !== lastPick.current
    wasLocked.current = locked
    lastPick.current = pick
    const el = ref.current
    if (!motionEnabled || !locked || !el) return
    if (pickMotion) {
      if (became || fresh) restartPickMotion(el, fresh ? ['data-pick-fx', 'data-pick-replay'] : ['data-pick-fx'])
    } else if (replayOnPick && fresh) {
      // ★4A: only the minute's replay; today's ring, lift and glow play as they always have
      restartPickMotion(el, ['data-pick-replay'])
    }
  }, [locked, pick, pickMotion, replayOnPick, motionEnabled])

  function scrubAt(clientX: number) {
    const box = (picRef.current ?? ref.current)?.getBoundingClientRect()
    if (!canScrub || !vodId || frameVodOffset == null || !step || !frame || !box?.width) return
    const position = clamp((clientX - box.left) / box.width, 0, 1)
    const target = Math.max(0, frameVodOffset + reelScrubStep(position) * step)
    want.current = target
    const hit = peekVodFrame(vodId, target)?.frame
    if (hit) {
      setScrub({ position, frame: hit })
      return
    }
    // Keep the last picture until the tile is in; a tile past the VOD's end keeps it.
    setScrub((current) => ({ position, frame: current?.frame ?? frame }))
    void loadVodFrame(vodId, target).then((result) => {
      const next = result.frame
      if (want.current !== target || !next) return
      setScrub((current) => (current ? { position: current.position, frame: next } : current))
    })
  }

  const className = [
    'ssr-rc',
    hero ? 'ssr-rc--hero' : 'ssr-rc--sm',
    'moments-stream-card',
    locked ? 'lk sc-moment-row-selected' : '',
    ghost ? 'ghost' : '',
    scrub ? 'scrubbing' : '',
  ].filter(Boolean).join(' ')
  const label = `${momentAriaLabel(model, burst)}${frameNote ? `. Preview frame ${frameNote}.` : clipWhen ? `. Picture: a clip viewers made, ${clipWhen}.` : ''}`
  const title = [
    model.score != null ? `Reaction score ${model.score} in this stream.` : null,
    geometry ? (geometry.bars.length ? 'Line: chat per minute. Bars: emotes per minute.' : 'Line: chat per minute.') : null,
  ].filter(Boolean).join(' ') || undefined
  const emotes = named.slice(0, hero ? 3 : 2)
  // A burst of the card's top emote reads with it ("burst of 412 at 2:41:07"); a burst of another names its emote.
  const ownBurst = burst && emotes[0] && burst.code != null && burst.code === emotes[0].name ? burst : null
  const burstSrc = burst && !ownBurst && burst.src ? burst.src : null

  return (
    <button
      ref={ref}
      type="button"
      className={className}
      data-moment-row
      data-moment-card={size}
      data-moment-rank={model.rank}
      data-moment-offset={model.offsetSeconds}
      data-moment-frame={shown ? 'frame' : clipShown ? 'clip' : base.loading ? 'loading' : 'fallback'}
      aria-pressed={locked}
      aria-label={label}
      title={title}
      onClick={(event) => {
        const target = event.target as Element | null
        onActivate(Boolean(target?.closest?.('[data-moment-row-play]')))
      }}
      onPointerEnter={(event) => {
        onHover?.(true)
        if (event.pointerType === 'touch' || !canScrub || !vodId || frameVodOffset == null || !step) return
        for (const offset of reelScrubOffsets(frameVodOffset, step)) void loadVodFrame(vodId, offset)
      }}
      onPointerMove={(event) => {
        if (event.pointerType !== 'touch') scrubAt(event.clientX)
      }}
      onPointerLeave={() => {
        want.current = null
        setScrub(null)
        onHover?.(false)
      }}
      onFocus={() => onHover?.(true)}
      onBlur={() => onHover?.(false)}
    >
      <span
        ref={picRef}
        className="msc-picture"
        data-picture={picture}
        data-animate={motionEnabled ? '' : undefined}
        style={{ '--msc-d': `${(model.rank - 1) * 110}ms` } as CSSProperties}
        aria-hidden="true"
      >
        {/* the cover's wash stays under a photo, so the frame is never blank while it loads; asked at ~2x the
            Moments card's cover; a failed load still reports the games answer's URL */}
        {artUrl ? (
          <span className="msc-wash">
            <img
              src={boxArtAtSize(artUrl, 84, 112)}
              alt=""
              decoding="async"
              referrerPolicy="no-referrer"
              data-moment-card-art
              onError={() => onArtError?.(artUrl)}
            />
          </span>
        ) : null}
        {shown ? <span className="msc-photo" data-ready="" style={frameBackgroundStyle(shown)} data-moment-card-frame /> : null}
        {clipShown ? (
          <img
            key={clipShown.thumbnailUrl}
            className="msc-photo"
            src={clipShown.thumbnailUrl}
            alt=""
            width={480}
            height={270}
            decoding="async"
            referrerPolicy="no-referrer"
            data-ready={clipReady === clipShown.thumbnailUrl ? '' : undefined}
            data-moment-card-clip
            onLoad={() => setClipReady(clipShown.thumbnailUrl)}
            onError={() => setFailedClipSrc(clipShown.thumbnailUrl)}
          />
        ) : null}
        {photo ? <span className="msc-scrim" /> : <span className="msc-fade" />}
        {geometry ? <ReelActivity geometry={geometry} emote={named[0] ?? null} small={!hero} />
          : picture === 'emotes' ? <ReelEmotes emotes={named} small={!hero} /> : null}
        <span className="msc-chips">
          <span className="ssr-rk">{model.rank}</span>
          <span className="msc-at" data-moment-card-time>
            {about ? <><span className="msc-about">about</span>{' '}</> : null}
            {tileTime ?? model.offsetLabel}
          </span>
          {source ? <span className="msc-source" title={sourceTitle}>{source}</span> : null}
        </span>
        {canScrub ? (
          <span className="ssr-rc-bar">
            <i style={{ left: `${((scrub?.position ?? 0.5) * 100).toFixed(1)}%` }} />
          </span>
        ) : null}
        {showPop ? (
          <span
            key={pop}
            className="ssr-mpop"
            data-moment-row-pop
            onAnimationEnd={() => setPopDone(pop)}
          />
        ) : null}
      </span>
      {/* v2: the selection ring as its own layer over the picture's edge (sp-session-pick-v2.css), so it can settle
          without repainting the picture */}
      {pickMotion ? <span className="sspk-ring" aria-hidden="true" data-moment-pick-ring /> : null}
      {showPlay ? (
        <span className="ssr-go" aria-hidden="true" data-moment-row-play>
          <MomentPlayIcon />
        </span>
      ) : null}
      <span className={model.chat != null ? 'ssr-rc-hl' : 'ssr-rc-hl nc'} aria-hidden="true" data-moment-count={model.chat != null ? 'chat' : 'score'}>
        {model.chat != null ? momentChatWords(model) : `${model.score ?? '—'} score, no count`}
      </span>
      {model.namesNotCaptured || emotes.length > 0 || model.edgeLabel ? (
        <span
          className="ssr-rc-sub"
          aria-hidden="true"
          data-moment-card-emotes-line
          title={model.snapshotOnly && emotes.length
            ? 'No measured minute lines up with this detection, so the emotes come from the detection window itself.'
            : undefined}
        >
          {model.namesNotCaptured ? <span className="ssr-nn" title={model.namesNotCaptured}>names not in this update</span> : null}
          {emotes.map((emote, index) => (
            <Fragment key={`${emote.key ?? emote.name}-${index}`}>
              {index > 0 ? <span className="ssr-rc-sep"> · </span> : null}
              <span className="ssr-rc-em">
                {index === 0 ? <b className="ssr-rc-em-n">{emote.name}</b> : <span className="ssr-rc-em-n">{emote.name}</span>}
                {' '}{momentRowInt(emote.count)}
              </span>
            </Fragment>
          ))}
          {model.edgeLabel ? <>{model.namesNotCaptured || emotes.length ? <span className="ssr-rc-sep"> · </span> : null}<SessionMomentEdgeTag label={model.edgeLabel} /></> : null}
        </span>
      ) : null}
      {burst ? (
        <span className="ssr-rc-burst" aria-hidden="true" data-moment-burst>
          {ownBurst ? (
            ownBurst.count === emotes[0]?.count ? `burst at ${momentRowHms(ownBurst.offsetSeconds)}` : `burst of ${momentRowInt(ownBurst.count)} at ${momentRowHms(ownBurst.offsetSeconds)}`
          ) : (
            <>
              {burstSrc ? (
                <ConsoleEmoteImg src={burstSrc} name={burst.code ?? ''} width={14} height={14} className="ssr-rc-burst-img" fallbackClassName="msc-emote-gone" />
              ) : null}
              {burst.code ? `${burst.code} burst` : 'Burst'} of {momentRowInt(burst.count)} at {momentRowHms(burst.offsetSeconds)}
            </>
          )}
        </span>
      ) : null}
    </button>
  )
}

/** The line under the reel: what the pictures are (null while the answer is out). */
export function reelNote(args: {
  frame: VodFrame | null
  reason: string | null
  loading: boolean
  /** A card shows the game's box art. */
  hasArt: boolean
  /** A card shows the moment's top emote instead. */
  hasEmote?: boolean
  /** The page's flag (the channel's current live stream). Without it, the frame answer's own reason. */
  recording?: boolean
  /**
   * Cards whose picture is a nearby clip, of `cards`. With any, `hasArt` and `hasEmote` describe only the cards
   * without one.
   */
  clipCards?: number
  cards?: number
}): string | null {
  const { frame, reason, loading, hasArt, hasEmote, recording, clipCards = 0, cards = clipCards } = args
  if (loading) return null
  if (frame) {
    return frame.intervalSec
      ? `Pictures are Twitch's VOD preview frames, one every ${reelIntervalLabel(frame.intervalSec)}. Move across one to step through them.`
      : "Pictures are Twitch's VOD preview frames from near each moment, not the exact second."
  }
  if (clipCards > 0) {
    const lead = 'Pictures are clips viewers made near each moment, not the moment itself.'
    const rest = clipCards >= cards ? null
      : hasArt && hasEmote ? "the game's box art or the moment's top emote" : hasArt ? "the game's box art" : hasEmote ? "the moment's top emote" : null
    return rest ? `${lead} The others show ${rest}.` : lead
  }
  // (fix, 10-30, PIC-3) the bar picture's line, from the same flag. Until 10-30 this read only the backend's
  // reason, which is no_storyboard for every VOD (F6, live ones too), so a live stream's reel said "no VOD
  // preview frames for this stream" while the bar said frames come when the VOD finishes.
  const live = recording ?? reason === 'recording'
  // Cards that mix covers and emotes (xQc, 25 Nov: ROB RUN, then two Just Chatting) name both, never box art alone.
  if (!live && hasArt && hasEmote) return `${PREVIEW_UNAVAILABLE_COPY} Pictures are the game's box art or the moment's top emote.`
  if (!live && hasEmote) return `${PREVIEW_UNAVAILABLE_COPY} Pictures are the moment's top emote.`
  return previewMissLine({ recording: live, hasArt })
}

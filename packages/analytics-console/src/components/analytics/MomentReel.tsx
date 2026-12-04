/**
 * The session page's highlight reel (recap-r1 concept C1; Aron 2026-10-16: "i like the highlight wheel quite a
 * bit"): the top three moments as cards, #1 large and #2, #3 side by side, on the strip's own ranking (pin N is
 * card N). Session rail round 3 (Aron 2026-11-27: "we can combine a and b", then "Go with 1 ★"; board
 * session-rail-round3 `#ab` 1): each card leads with the moment's chat a minute (the recap's `chatCount`), the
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
 * Evidence follows F8: every number is one the page already has (the recap's counts and score, the measured
 * minutes); no client scoring, no client "× usual".
 * A card is the row's toggle (`aria-pressed`, `data-moment-row`): a click locks the moment on the chart, the
 * same card again releases it, and the round play button locks it and asks the page to play.
 * Styles: WEB/src/ui/charts/sp-session-rows.css (`.ssr-reel`, `.ssr-rc*`).
 */
import { Fragment, useEffect, useRef, useState } from 'react'
import { boxArtAtSize } from '../../utils/boxArtSize.ts'
import { getEmoteImageUrl } from '../../utils/consoleFormat.ts'
import { sanitizeConsoleEmoteUrl } from '../../utils/emoteImageUrl.ts'
import { isChattingCategory } from '../../utils/streamSidebarGames.ts'
import { sessionHasFrame } from '../../utils/sessionState.ts'
import {
  MOMENT_CARD_SPARK_HALF_SECONDS,
  momentRowHms,
  momentRowInt,
  type MomentRowSparkBar,
} from '../../utils/momentRowDisplay.ts'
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
  SessionMomentClock,
  SessionMomentEdgeTag,
  SessionMomentToken,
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

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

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

/** The burst tag: the emote, then "Burst N at h:mm:ss". */
export function MomentBurstTag({ burst }: { burst: MomentBurst }) {
  return (
    <span className="ssr-tag" data-moment-burst>
      {burst.src ? (
        <ConsoleEmoteImg
          src={burst.src}
          name={burst.code ?? ''}
          width={14}
          height={14}
          className="ssr-tag-img"
          fallbackClassName="ssr-tag-img ssr-tok-ini"
        />
      ) : null}
      {burst.code ? <span className={burst.src ? 'ssr-vh' : 'ssr-tag-c'}>{burst.code}</span> : null}
      {' '}{momentBurstWords(burst)}
    </span>
  )
}

const SPARK_W = 300
const SPARK_H = 36

/**
 * A card's spark (board session-rail-round3 `#ab` 1; #2 and #3 from board session-moments-cards-20261130 ★ B1): chat
 * a minute ten minutes either side, as a line that breaks where a minute was not measured, a dot on the moment's
 * minute and, on #1 only, its top emote over the moment. The small cards' height is CSS (24 px, `.ssr-rc--sm`).
 */
export function MomentCardSpark({ bars, emote }: { bars: MomentRowSparkBar[]; emote: SessionMomentRowModel['emotes'][number] | null }) {
  if (bars.length < 2) return null
  const lastSlot = Math.round((2 * MOMENT_CARD_SPARK_HALF_SECONDS) / 60)
  const max = Math.max(1, ...bars.map((bar) => bar.value))
  const x = (slot: number) => (slot / lastSlot) * SPARK_W
  const y = (value: number) => SPARK_H - 2 - (value / max) * (SPARK_H - 8)
  const runs: MomentRowSparkBar[][] = []
  for (const bar of bars) {
    const run = runs[runs.length - 1]
    if (run && bar.slot === run[run.length - 1]!.slot + 1) run.push(bar)
    else runs.push([bar])
  }
  const line = runs
    .map((run) => run.map((bar, index) => `${index ? 'L' : 'M'}${x(bar.slot).toFixed(1)} ${y(bar.value).toFixed(1)}`).join(''))
    .join('')
  const area = runs
    .filter((run) => run.length > 1)
    .map((run) => `M${x(run[0]!.slot).toFixed(1)} ${SPARK_H}${run.map((bar) => `L${x(bar.slot).toFixed(1)} ${y(bar.value).toFixed(1)}`).join('')}L${x(run[run.length - 1]!.slot).toFixed(1)} ${SPARK_H}Z`)
    .join('')
  const at = bars.find((bar) => bar.at) ?? null
  const src = emote ? getEmoteImageUrl(emote) : undefined
  return (
    <span className="ssr-spk" aria-hidden="true" data-moment-card-spark>
      <svg viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} preserveAspectRatio="none" focusable="false">
        {area ? <path className="ssr-spk-a" d={area} /> : null}
        <path className="ssr-spk-l" d={line} vectorEffect="non-scaling-stroke" />
      </svg>
      {at ? (
        <i
          className="ssr-spk-dot"
          style={{ left: `${((x(at.slot) / SPARK_W) * 100).toFixed(2)}%`, top: `${((y(at.value) / SPARK_H) * 100).toFixed(2)}%` }}
        />
      ) : null}
      {emote && src ? (
        <span className="ssr-spk-pk" style={{ left: `${(((at ? x(at.slot) : SPARK_W / 2) / SPARK_W) * 100).toFixed(2)}%` }}>
          <ConsoleEmoteImg src={src} name={emote.name} width={22} height={22} className="ssr-spk-img" fallbackClassName="ssr-spk-img ssr-tok-ini" />
        </span>
      ) : null}
    </span>
  )
}

export interface MomentReelCardProps {
  model: SessionMomentRowModel
  size: 'hero' | 'small'
  /** The game's box art: a sharp cover in the corner when there is no frame. */
  artUrl: string | null
  locked: boolean
  /** This moment is under the pointer elsewhere: a chart pin, a ribbon pin, its in-order row. */
  ghost?: boolean
  showPlay: boolean
  /** Changes each time this card becomes the locked one: plays the lock glow once. */
  pop?: number
  vodId: string | null
  /** The VOD second whose tile is the picture (the middle of the moment's minute); null = no frame to ask for. */
  frameVodOffset: number | null
  /** A clip viewers made near the moment (REEL_CLIP_WINDOW_SECONDS): the picture when there is no frame. */
  clip?: NearbyClip | null
  /** The moment's own start on the VOD's clock (the frame note's "from about N s before the moment"). */
  momentVodStart: number | null
  /** VOD time = stream time + this; the hover chip shows the tile's start on the stream's clock. */
  alignSeconds: number | null
  /** The biggest emote burst, when it falls in this moment. */
  burst?: MomentBurst | null
  /** Chat a minute ten minutes either side: every card (#1 with its top emote over the dot, #2 and #3 without). */
  spark?: MomentRowSparkBar[]
  onActivate: (play: boolean) => void
  onHover?: (hovering: boolean) => void
  onArtError?: (url: string) => void
}

/**
 * Just Chatting / IRL has no gameplay to picture (Aron's pick 4): the card shows the moment's top emote,
 * large, in the cover's place. Null for a game, or when no emote has a picture. Payload URLs are untrusted:
 * only an https allowlisted CDN/proxy URL is returned for the <img>, as in ConsoleEmoteImg.
 */
export function reelCardEmote(model: Pick<SessionMomentRowModel, 'game' | 'emotes'>): { emote: SessionMomentRowModel['emotes'][number]; src: string } | null {
  if (!isChattingCategory(model.game?.name)) return null
  for (const emote of model.emotes) {
    const src = sanitizeConsoleEmoteUrl(getEmoteImageUrl(emote))
    if (src) return { emote, src }
  }
  return null
}

/**
 * One reel card (session rail round 3, board `#ab` 1): the rank, the time and, on #1, the burst tag; under them the
 * count first ("264 chat a minute"), #1's spark, the emotes and #1's game and reason. With a frame, the VOD tile
 * fills the card behind all of it under a veil (cropped to cover, never stretched; board moment-pictures ★ B), so
 * the card is the same height either way. No frame: the cover (or the top emote) small in its corner. The reaction
 * score is in the tooltip and the accessible name only.
 */
export function MomentReelCard({
  model,
  size,
  artUrl,
  locked,
  ghost = false,
  showPlay,
  pop = 0,
  vodId,
  frameVodOffset,
  clip = null,
  momentVodStart,
  alignSeconds,
  burst = null,
  spark,
  onActivate,
  onHover,
  onArtError,
}: MomentReelCardProps) {
  const hero = size === 'hero'
  const ref = useRef<HTMLButtonElement | null>(null)
  const picRef = useRef<HTMLSpanElement | null>(null)
  const base = useVodFrame(vodId, frameVodOffset)
  const frame = base.result?.frame ?? null
  const step = frame?.intervalSec ?? null
  const canScrub = Boolean(vodId && frame && step && frameVodOffset != null)
  const [scrub, setScrub] = useState<{ position: number; frame: VodFrame } | null>(null)
  const want = useRef<number | null>(null)
  const [popDone, setPopDone] = useState(0)
  // A top-emote picture that fails to load is dropped (SESSION-MOMENTS-6): the card falls back to the cover or
  // the plain card, never a broken-image icon.
  const [failedEmoteSrc, setFailedEmoteSrc] = useState<string | null>(null)
  // A clip picture that fails to load is dropped the same way: the card falls to its emote or cover.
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
  const chip = shown && shown.fromSec != null && alignSeconds != null
    ? `about ${momentRowHms(Math.max(0, shown.fromSec - alignSeconds))}`
    : null
  const frameNote = frame ? frameTimingPhrase(frame, momentVodStart, 'moment') : null
  // no frame: a clip made near the moment, named as a clip and how far it is from the moment
  const clipShown = !shown && clip && clip.thumbnailUrl !== failedClipSrc ? clip : null
  const clipMiddle = clipShown ? clipShown.vodOffsetSeconds + clipShown.durationSeconds / 2 : null
  const clipWhen = clipShown && clipMiddle != null && frameVodOffset != null ? reelClipWhen(clipMiddle, frameVodOffset) : null
  const atChip = chip ?? (clipShown && alignSeconds != null
    ? `clip at ${momentRowHms(Math.max(0, clipShown.vodOffsetSeconds - alignSeconds))}`
    : null)
  const showPop = pop > 0 && pop !== popDone && locked && !prefersReducedMotion()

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

  // #2 and #3 show their emote once, on the emote line (★ R2): only #1 keeps it in the corner
  const cornerEmote = reelCardEmote(model)
  const emotePick = shown || clipShown || !hero ? null : cornerEmote
  const bigEmote = emotePick && emotePick.src !== failedEmoteSrc ? emotePick : null
  // One layout with or without a frame (rank, time, the words). A frame goes behind the whole card (`pb`) once it
  // loads; without one, the cover or top emote sits in the corner.
  const className = [
    'ssr-rc',
    hero ? 'ssr-rc--hero' : 'ssr-rc--sm',
    shown || clipShown ? 'has-fr' : bigEmote ? 'has-emote' : artUrl ? 'has-art' : '',
    sessionHasFrame(shown) || clipShown ? 'pb' : '',
    locked ? 'lk sc-moment-row-selected' : '',
    ghost ? 'ghost' : '',
    scrub ? 'scrubbing' : '',
  ].filter(Boolean).join(' ')
  const label = `${momentAriaLabel(model, burst)}${frameNote ? `. Preview frame ${frameNote}.` : clipWhen ? `. Picture: a clip viewers made, ${clipWhen}.` : ''}`
  const emotes = hero ? model.emotes.slice(0, 3) : model.emotes.slice(0, 1)
  // ★ R2: on #2 and #3 a burst of the card's own emote joins its emote line; a burst of another emote keeps its tag
  const joinedBurst = !hero && burst && !model.namesNotCaptured && emotes[0] && burst.code != null && burst.code === emotes[0].name
    ? burst : null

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
      title={model.score != null ? `Reaction score ${model.score} in this stream` : undefined}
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
      <span ref={picRef} className="ssr-rc-pic" aria-hidden="true">
        {shown ? <span className="ssr-rc-fr" style={frameBackgroundStyle(shown)} data-moment-card-frame /> : null}
        {clipShown ? (
          <img
            key={clipShown.thumbnailUrl}
            className="ssr-rc-fr ssr-rc-clip"
            src={clipShown.thumbnailUrl}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            data-ready={clipReady === clipShown.thumbnailUrl ? '' : undefined}
            data-moment-card-clip
            onLoad={() => setClipReady(clipShown.thumbnailUrl)}
            onError={() => setFailedClipSrc(clipShown.thumbnailUrl)}
          />
        ) : null}
        {canScrub ? (
          <span className="ssr-rc-bar">
            <i style={{ left: `${((scrub?.position ?? 0.5) * 100).toFixed(1)}%` }} />
          </span>
        ) : null}
        {atChip && hero ? <span className="ssr-rc-at">{atChip}</span> : null}
      </span>
      {/* the cover whole and sharp in the corner, no blur, no zoom (candidate, 10-30, PIC-2); asked at ~2x the
          drawn size; a failed load still reports the games answer's URL */}
      {bigEmote ? (
        <img
          className="ssr-rc-emote"
          src={bigEmote.src}
          alt=""
          aria-hidden="true"
          decoding="async"
          loading="lazy"
          referrerPolicy="no-referrer"
          data-moment-card-emote={bigEmote.emote.name}
          onError={() => setFailedEmoteSrc(bigEmote.src)}
        />
      ) : null}
      {!shown && !clipShown && !bigEmote && artUrl && !(cornerEmote && !hero) ? (
        <img
          className="ssr-rc-cover"
          src={boxArtAtSize(artUrl, hero ? 84 : 40, hero ? 112 : 52)}
          alt=""
          aria-hidden="true"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => onArtError?.(artUrl)}
        />
      ) : null}
      <span className="ssr-rc-top" aria-hidden="true">
        <span className="ssr-rk">{model.rank}</span>
        {/* #2 and #3 have no free corner (the play button top right, the words below): the tile's time shows
            inside the time pill, over the moment's own, while you move across the card */}
        <span className="ssr-rc-tp">
          <SessionMomentClock model={model} />
          {atChip && !hero ? <span className="ssr-rc-at">{atChip}</span> : null}
        </span>
        {hero && burst ? <MomentBurstTag burst={burst} /> : null}
      </span>
      <span className="ssr-rc-bd" aria-hidden="true">
        <MomentCount model={model} />
        {!hero && burst && !joinedBurst ? <MomentBurstTag burst={burst} /> : null}
        {spark ? <MomentCardSpark bars={spark} emote={hero && !model.namesNotCaptured ? model.emotes[0] ?? null : null} /> : null}
        {model.namesNotCaptured ? (
          <span className="ssr-rc-ems"><span className="ssr-nn" title={model.namesNotCaptured}>names not in this update</span></span>
        ) : emotes.length > 0 || (!hero && model.edgeLabel) ? (
          <span className="ssr-rc-ems" data-moment-card-top-emote={hero ? undefined : ''}>
            {emotes.length > 0 ? (
              <span
                className="ssr-toks"
                title={model.snapshotOnly
                  ? 'No measured minute lines up with this detection, so the emotes come from the detection window itself.'
                  : undefined}
              >
                {emotes.map((emote, index) => (
                  <Fragment key={`${emote.key ?? emote.name}-${index}`}>
                    {index > 0 ? ' ' : null}
                    <SessionMomentToken emote={emote} />
                  </Fragment>
                ))}
              </span>
            ) : null}
            {!hero ? <SessionMomentEdgeTag label={model.edgeLabel} /> : null}
          </span>
        ) : null}
        {joinedBurst ? (
          <span className="ssr-rc-burst" data-moment-burst>
            {joinedBurst.count === emotes[0]?.count ? 'burst' : `burst of ${momentRowInt(joinedBurst.count)}`} at {momentRowHms(joinedBurst.offsetSeconds)}
          </span>
        ) : null}
        {/* #1 names its game and the backend's reason; the two small cards leave the line out, as the board's m-ab1
            draws them (Aron's pick). Their game stays in the accessible name; their edge tag sits on the emote line. */}
        {hero ? (
          <span className="ssr-rc-meta">
            {model.game ? <span className="ssr-rc-gm">{model.game.name}</span> : null}
            {model.game ? <span aria-hidden="true">·</span> : null}
            <span className={`ssr-why ${model.reasonTone}`}>
              <i />
              {model.reasonLabel}
            </span>
            <SessionMomentEdgeTag label={model.edgeLabel} />
          </span>
        ) : null}
      </span>
      {showPlay ? (
        <span className="ssr-go" aria-hidden="true" data-moment-row-play>
          <MomentPlayIcon />
        </span>
      ) : null}
      {showPop ? (
        <span
          key={pop}
          className="ssr-mpop"
          aria-hidden="true"
          data-moment-row-pop
          onAnimationEnd={() => setPopDone(pop)}
        />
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
  /** A Just Chatting / IRL card shows its top emote instead (reelCardEmote). */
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

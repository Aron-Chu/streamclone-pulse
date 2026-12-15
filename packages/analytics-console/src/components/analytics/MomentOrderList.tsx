/**
 * Every moment of the stream in the order it happened (session rail round 3, Aron 2026-11-27: "we can combine a
 * and b", then "Go with 1 ★"; board session-rail-round3 `#ab` 1, B's list). It always shows under the top three
 * (SessionRecapMomentsStrip; "Show all N in order" went 2026-11-28).
 *
 * A chapter line at each game change (its cover, its name, "from h:mm"), then one row per moment: a dot whose area
 * follows the moment's chat a minute from zero (hollow when the moment has no count), the time, the count and the
 * top emote, and the rank at the end, filled for the three cards above. A row is the moment's toggle, as its card
 * is: a click locks it on the chart, the same row again releases it; a lock shows on every copy at once.
 * Styles: WEB/src/ui/charts/sp-session-rows.css (`.ssr-ord*`); the session layout v2's pick motion (board
 * session-motion ★B, 11 Dec: the row's ring settles, its dot swells, its rank pops, its emote bumps) in
 * sp-session-pick-v2.css.
 */
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { useConsoleMotion } from '../../hooks/useConsoleMotion.ts'
import { boxArtAtSize } from '../../utils/boxArtSize.ts'
import { momentRowGameAt, type MomentRowGameSegment } from '../../utils/momentRowDisplay.ts'
import { gameArtCandidates, isKnownGenericTwitchArtwork } from './GamesPlayedStrip.tsx'
import { MomentCount, REEL_SIZE, momentAriaLabel, restartPickMotion, type MomentBurst } from './MomentReel.tsx'
import { SessionMomentToken, type SessionMomentRowModel } from './MomentRow.tsx'

/** The dot's radius for the busiest moment (board `#ab` 1: r = 8·√(chat / peak)). */
const DOT_MAX_RADIUS = 8
/** A moment with no count: a hollow dot of this radius. */
const DOT_NO_COUNT_RADIUS = 3

/** "1:05" (hours and minutes into the stream). */
export function momentOrderHm(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** The dot's radius: its area follows chat a minute from zero; null when the moment has no count. */
export function momentOrderDotRadius(chat: number | null | undefined, peak: number): number | null {
  if (chat == null || !(peak > 0)) return null
  return DOT_MAX_RADIUS * Math.sqrt(Math.max(0, Math.min(1, chat / peak)))
}

interface Chapter {
  name: string
  fromSeconds: number
  artUrls: string[]
}

export function MomentOrderList({
  rows,
  games,
  peak,
  lockedOffset,
  hotOffset,
  burst,
  failedArt,
  onActivate,
  onHover,
  onArtError,
  pickMotion = false,
  pick = null,
}: {
  /** Every moment, in the strip's rank order (rank N is card N). */
  rows: SessionMomentRowModel[]
  games?: MomentRowGameSegment[] | null
  /** The largest chat a minute the page has (the recap's peak, or the biggest moment): the full dot. */
  peak: number
  lockedOffset: number | null
  hotOffset: number | null
  burst: { offsetSeconds: number; burst: MomentBurst } | null
  failedArt: ReadonlySet<string>
  onActivate: (offsetSeconds: number) => void
  onHover: (offsetSeconds: number | null) => void
  onArtError: (url: string) => void
  /**
   * The session layout v2's pick (board ★B, 11 Dec): each row's ring is a layer of its own that settles on a new
   * lock, with the dot and rank popping once; `pick` adds the emote's bump. Off: as shipped.
   */
  pickMotion?: boolean
  /** With `pickMotion`: the latest pick in the rail (a card or a row); its token changes with each pick. */
  pick?: { offset: number; token: number } | null
}) {
  const listRef = useRef<HTMLOListElement | null>(null)
  const { motionEnabled } = useConsoleMotion()
  // v2 pick: the locked row's motion plays when a new moment locks (from anywhere), before that frame paints, and a
  // pick in the rail adds the emote's bump. Not on the first render, and not with reduced motion.
  const prevLocked = useRef(lockedOffset)
  const lastPick = useRef(pick?.token ?? 0)
  useLayoutEffect(() => {
    const became = lockedOffset != null && lockedOffset !== prevLocked.current
    const token = pick?.token ?? 0
    const fresh = token !== 0 && token !== lastPick.current && pick?.offset === lockedOffset
    prevLocked.current = lockedOffset
    lastPick.current = token
    if (!pickMotion || !motionEnabled || lockedOffset == null || !(became || fresh)) return
    const row = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-moment-order-row]') ?? [])
      .find((el) => Number(el.dataset.momentOffset) === lockedOffset)
    if (row) restartPickMotion(row, fresh ? ['data-pick-fx', 'data-pick-replay'] : ['data-pick-fx'])
  }, [lockedOffset, pick, pickMotion, motionEnabled])

  const ordered = rows.slice().sort((a, b) => a.offsetSeconds - b.offsetSeconds || a.rank - b.rank)
  const items: Array<{ chapter: Chapter } | { row: SessionMomentRowModel }> = []
  let chapterName: string | null = null
  for (const row of ordered) {
    const game = momentRowGameAt(games, row.offsetSeconds)
    const name = game?.gameName.trim() ?? ''
    if (game && name && name !== chapterName) {
      chapterName = name
      items.push({
        chapter: {
          name,
          fromSeconds: game.offsetSeconds,
          artUrls: gameArtCandidates(game.boxArtUrl, game.categoryId, game.gameName)
            .filter((url) => !isKnownGenericTwitchArtwork(url, game.categoryId)),
        },
      })
    }
    items.push({ row })
  }

  return (
    <div className="ssr-ord" data-moment-order>
      <p className="ssr-ord-h">
        <span><b>All {rows.length}</b> in the order they happened</span>
        <span aria-hidden="true">rank</span>
      </p>
      <ol ref={listRef} className="ssr-ord-l">
        {items.map((item) => {
          if ('chapter' in item) {
            const art = item.chapter.artUrls.find((url) => !failedArt.has(url)) ?? null
            return (
              <li key={`c${item.chapter.fromSeconds}:${item.chapter.name}`} className="ssr-ord-ch" data-moment-order-chapter>
                {art ? (
                  <img
                    src={boxArtAtSize(art, 30, 40)}
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => onArtError(art)}
                  />
                ) : <i aria-hidden="true" />}
                <span className="ssr-ord-gm">{item.chapter.name}</span>
                <span className="ssr-ord-from">from {momentOrderHm(item.chapter.fromSeconds)}</span>
              </li>
            )
          }
          const { row } = item
          const radius = momentOrderDotRadius(row.chat, peak)
          const size = 2 * (radius ?? DOT_NO_COUNT_RADIUS)
          const locked = lockedOffset === row.offsetSeconds
          const rowBurst = burst && burst.offsetSeconds === row.offsetSeconds ? burst.burst : null
          const className = [
            'ssr-ord-r',
            row.rank <= REEL_SIZE ? 't3' : '',
            locked ? 'lk' : '',
            hotOffset === row.offsetSeconds ? 'ghost' : '',
          ].filter(Boolean).join(' ')
          return (
            <li key={row.key}>
              <button
                type="button"
                className={className}
                aria-pressed={locked}
                aria-label={momentAriaLabel(row, rowBurst)}
                title={row.score != null ? `Reaction score ${row.score} in this stream` : undefined}
                data-moment-row
                data-moment-order-row
                data-moment-rank={row.rank}
                data-moment-offset={row.offsetSeconds}
                onClick={() => onActivate(row.offsetSeconds)}
                onPointerEnter={() => onHover(row.offsetSeconds)}
                onPointerLeave={() => onHover(null)}
                onFocus={() => onHover(row.offsetSeconds)}
                onBlur={() => onHover(null)}
              >
                {/* v2: the selection ring as its own layer (sp-session-pick-v2.css), placed on the row's item */}
                {pickMotion ? <span className="sspk-ring" aria-hidden="true" data-moment-pick-ring /> : null}
                <span
                  className={`ssr-ord-dot${radius == null ? ' nc' : ''}`}
                  style={{ width: `${size.toFixed(1)}px`, height: `${size.toFixed(1)}px` } as CSSProperties}
                  aria-hidden="true"
                />
                <span className="ssr-ord-t" aria-hidden="true">{row.offsetLabel}</span>
                <span className="ssr-ord-m" aria-hidden="true">
                  <MomentCount model={row} />
                  {!row.namesNotCaptured && row.emotes[0] ? <SessionMomentToken emote={row.emotes[0]} /> : null}
                </span>
                <span className="ssr-ord-rk" aria-hidden="true">{row.rank}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

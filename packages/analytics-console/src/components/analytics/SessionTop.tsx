import { createContext, useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { useConsoleMotion } from '../../hooks/useConsoleMotion.ts'
import { momentMiddleVodSecond } from '../../moment-previews.ts'
import type { SessionBusiestMinute } from '../../utils/sessionBusiestMinute.ts'
import { flyPicture } from '../../utils/flyPicture.ts'
import { frameBackgroundStyle, loadVodFrame, peekVodFrame, useVodFrame, type VodFrame } from '../../utils/vodFrames.ts'
import { BusiestMinute } from './BusiestMinute.tsx'
import { reelScrubOffsets, reelScrubStep } from './MomentReel.tsx'

/** True while the top box's picture carries the busiest minute, so the numbers row leaves it out. */
const PictureLeads = createContext(false)

/** The busiest minute as the numbers row's first figure: every stream without a picture to lead with. */
export function BusiestInRow(props: { minute: SessionBusiestMinute | null; onWatch?: () => void }) {
  return useContext(PictureLeads) ? null : <BusiestMinute {...props} />
}

/** The sheet, once it can be drawn: the picture comes in whole, never as a box that fills later. */
function useDrawn(frame: VodFrame | null): VodFrame | null {
  const [drawn, setDrawn] = useState<VodFrame | null>(null)
  useEffect(() => {
    if (!frame) return
    const image = typeof Image === 'function' ? new Image() : null
    if (!image || typeof image.decode !== 'function') {
      setDrawn(frame)
      return
    }
    let alive = true
    image.src = frame.sheetUrl
    // a sheet that never draws is taken away by the frame store's own check, and the row's version shows
    image.decode().then(() => { if (alive) setDrawn(frame) }, () => undefined)
    return () => { alive = false }
  }, [frame])
  return frame ? drawn : null
}

function TopPicture({ boxRef, frame, vodId, second, children }: { boxRef: RefObject<HTMLDivElement>; frame: VodFrame | null; vodId: string | null; second: number | null; children: ReactNode }) {
  const { motionEnabled } = useConsoleMotion()
  const drawn = useDrawn(frame)
  const [scrub, setScrub] = useState<{ position: number; frame: VodFrame } | null>(null)
  const want = useRef<number | null>(null)
  const step = frame?.intervalSec ?? null
  const canScrub = Boolean(motionEnabled && drawn && vodId && second != null && step)

  // The pictures just before and after the minute, left to right under the pointer, as a moment card's are.
  const onPointerEnter = (event: PointerEvent) => {
    if (!canScrub || event.pointerType === 'touch') return
    for (const offset of reelScrubOffsets(second!, step!)) void loadVodFrame(vodId!, offset)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!canScrub || !drawn || event.pointerType === 'touch') return
    // on Watch it the picture is the minute it opens
    if ((event.target as Element).closest('button')) return onPointerLeave()
    const box = event.currentTarget.getBoundingClientRect()
    if (!box.width) return
    const position = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
    const target = Math.max(0, second! + reelScrubStep(position) * step!)
    want.current = target
    const hit = peekVodFrame(vodId, target)?.frame
    setScrub(current => ({ position, frame: hit ?? current?.frame ?? drawn }))
    if (hit) return
    void loadVodFrame(vodId!, target).then(result => {
      if (want.current !== target || !result.frame) return
      const next = result.frame
      setScrub(current => (current ? { ...current, frame: next } : current))
    })
  }
  const onPointerLeave = () => {
    want.current = null
    setScrub(null)
  }

  return (
    <div
      ref={boxRef}
      className="ssp-pic"
      data-session-top-picture={drawn ? 'on' : 'loading'}
      onPointerEnter={onPointerEnter}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      {drawn ? (
        <span
          // a new minute's picture settles in again; a scrub only swaps the tile in place
          key={`${drawn.sheetUrl}:${drawn.cropX}:${drawn.cropY}`}
          className="ssp-pic-img"
          style={frameBackgroundStyle(scrub?.frame ?? drawn)}
          aria-hidden="true"
        />
      ) : null}
      {scrub ? <i className="ssp-pic-at" style={{ transform: `translateX(${(scrub.position * 100).toFixed(1)}%)` }} aria-hidden="true" /> : null}
      {children}
    </div>
  )
}

/**
 * The top of a finished stream's page (Aron, 1 Jan, "A and 2"): the picture of its busiest minute beside the name and
 * the numbers, in one box. `lead` is false for a live stream, a failed read and a stream with no busiest minute; a
 * stream Twitch keeps no picture for ends up the same way, with the busiest minute in the numbers row.
 *
 * It holds the picture's own state, so a picture landing or a scrub draws this box again and not the whole page.
 */
export function SessionTop({
  lead,
  pending,
  minute,
  vodId,
  vodAlignSeconds,
  onWatch,
  children,
}: {
  lead: boolean
  /** The stream's read is still out: the picture's place is held. */
  pending: boolean
  minute: SessionBusiestMinute | null
  vodId: string | null | undefined
  vodAlignSeconds: number | null | undefined
  onWatch?: () => void
  children: ReactNode
}) {
  const second = lead && !pending && minute && vodId ? momentMiddleVodSecond(minute.offsetSeconds, vodAlignSeconds) : null
  const { loading, result } = useVodFrame(second == null ? null : vodId, second)
  // The ranked moments can land after the minutes and move the minute: the picture stays until the next one is in.
  const shown = useRef<{ vodId: string | null | undefined; frame: VodFrame } | null>(null)
  if (result?.frame) shown.current = { vodId, frame: result.frame }
  const frame = pending ? null : result?.frame ?? (loading && shown.current && shown.current.vodId === vodId ? shown.current.frame : null)
  const { motionEnabled } = useConsoleMotion()
  const boxRef = useRef<HTMLDivElement>(null)
  const endFlight = useRef<(() => void) | null>(null)
  useEffect(() => () => endFlight.current?.(), [])
  // Watch it opens the player below on this same picture: the picture goes there itself.
  const watch = () => {
    endFlight.current?.()
    if (motionEnabled) {
      endFlight.current = flyPicture(
        boxRef.current?.querySelector<HTMLElement>('.ssp-pic-img') ?? null,
        boxRef.current,
        () => document.querySelector<HTMLElement>('.analytics-console .mpl-pf-pic.on'),
        frame ? frameBackgroundStyle(frame) as Partial<CSSStyleDeclaration> : undefined,
      )
    }
    onWatch?.()
  }
  const picture = lead && (pending || loading || Boolean(frame))
  return (
    <PictureLeads.Provider value={picture}>
      <div className="ssp-top" data-session-top={picture ? 'picture' : 'plain'}>
        {picture ? (
          <TopPicture boxRef={boxRef} frame={frame} vodId={vodId ?? null} second={second}>
            <BusiestMinute minute={pending ? null : minute} onWatch={onWatch ? watch : undefined} plain />
          </TopPicture>
        ) : null}
        {/* the page column's own gap, in both layouts */}
        <div className="ssp-top-in flex min-w-0 flex-col gap-4">{children}</div>
      </div>
    </PictureLeads.Provider>
  )
}

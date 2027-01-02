/**
 * The wall behind the Hub's search (sides 2, 1 Jan 2027): live pictures of Twitch streams, tilted, in columns that
 * drift slowly up and down. It is decoration, so it is hidden from screen readers and out of the tab order; each
 * picture still opens its stream for a pointer, and the same streams are in Channels below.
 *
 * It moves by CSS alone and stops on hover, off screen, with Still pictures on (the footer's switch) and for reduced
 * motion; a weak device gets it still. The places are in the served page, dark, so nothing moves when pictures land.
 * Each picture is checked before it shows: Twitch answers an ended stream with its "offline" card.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { liveNowPreviewUrl } from '../../../../../../packages/analytics-console/src/components/analytics/LiveNowTile.tsx'
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { weakDevice } from '../../../../lib/weakDevice'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import { provePicture, savesData } from './hubV5Pictures'
import { WALL_COLUMNS, WALL_ROWS, wallColumn, wallKeep, wallPool, type WallStream } from './hubV5WallModel'

/** Twitch draws a new live picture about every 5 minutes. */
const REFRESH_MS = 5 * 60_000
/** Pictures read at once. */
const AT_ONCE = 8
const IDLE_WAIT_MS = 2_500
const COLUMNS = Array.from({ length: WALL_COLUMNS }, (_, i) => i)
const ROWS = Array.from({ length: WALL_ROWS }, (_, i) => i)

function whenIdle(fn: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout: IDLE_WAIT_MS })
    return () => window.cancelIdleCallback(id)
  }
  const id = window.setTimeout(fn, 600)
  return () => window.clearTimeout(id)
}

const Tile = memo(function Tile({ stream, src }: { stream: WallStream | undefined; src: string | undefined }) {
  return (
    <span className="hwl-t">
      {stream && src ? (
        <Link to={stream.href} tabIndex={-1} title={stream.name}>
          <img className="hwl-pic" width={440} height={248} alt="" decoding="async" crossOrigin="anonymous" referrerPolicy="no-referrer" src={src} />
        </Link>
      ) : null}
    </span>
  )
})

/** `skip`: the channel Live wire leads with, left off when the wall is first hung. */
export function HubV5Wall({ live, windowKey, skip }: { live: readonly HubLiveChannel[]; windowKey?: string; skip?: string | null }) {
  const clipRef = useRef<HTMLDivElement>(null)
  const [slots, setSlots] = useState<WallStream[]>([])
  const [pictures, setPictures] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [still, setStill] = useState(false)
  // on screen and the tab in front: when new pictures are worth reading
  const [seen, setSeen] = useState(true)
  const [now, setNow] = useState(0)
  const skipRef = useRef(skip)
  skipRef.current = skip

  useEffect(() => setStill(weakDevice()), [])

  useEffect(() => {
    // nobody live: the wall comes down, so it never links to streams that ended
    if (!live.length) {
      setSlots((prev) => (prev.length ? [] : prev))
      return
    }
    const on = new Set(live.map((c) => c.login.toLowerCase()))
    setSlots((prev) => wallKeep(prev, wallPool(live, windowKey, prev.length ? null : skipRef.current), on))
  }, [live, windowKey])

  useEffect(() => {
    const clip = clipRef.current
    if (!clip) return undefined
    let onScreen = true
    const say = () => setSeen(onScreen && !document.hidden)
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      if (!entry) return
      onScreen = entry.isIntersecting
      say()
    })
    io?.observe(clip)
    document.addEventListener('visibilitychange', say)
    return () => {
      io?.disconnect()
      document.removeEventListener('visibilitychange', say)
    }
  }, [])

  useEffect(() => {
    if (!seen) return undefined
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [seen])

  // a wider window shows more columns (hub-wall.css), so their pictures are read at once
  const mid = useMatchMedia('(min-width: 801px)')
  const wideWall = useMatchMedia('(min-width: 1320px)')

  // One read per stream and 5 minutes; the old picture stays up until the new one is proven.
  const reads = useRef(new Map<string, string>())
  useEffect(() => {
    if (!seen || !now || !slots.length || savesData()) return undefined
    let dead = false
    const stopIdle = whenIdle(async () => {
      const columns = [...(clipRef.current?.querySelectorAll<HTMLElement>('.hwl-co') ?? [])]
      const shown = COLUMNS.filter((i) => columns[i]?.getClientRects().length)
      const wide = (columns[0]?.clientWidth ?? 0) > 320
      const wanted = new Map<string, string>()
      for (const row of ROWS) {
        for (const column of shown) {
          const login = slots[row * WALL_COLUMNS + column]?.login
          const url = login ? liveNowPreviewUrl(login, now, wide ? 440 : 320, wide ? 248 : 180) : null
          if (login && url && reads.current.get(login) !== url) wanted.set(login, url)
        }
      }
      const list = [...wanted]
      for (let i = 0; i < list.length && !dead; i += AT_ONCE) {
        const batch = list.slice(i, i + AT_ONCE)
        const proven = await Promise.all(batch.map(([, url]) => provePicture(url)))
        if (dead) return
        batch.forEach(([login, url]) => reads.current.set(login, url))
        setPictures((prev) => {
          const next = new Map(prev)
          batch.forEach(([login, url], k) => { if (proven[k]) next.set(login, url); else next.delete(login) })
          return next
        })
      }
    })
    return () => {
      dead = true
      stopIdle()
    }
  }, [seen, now, slots, mid, wideWall])

  const columns = useMemo(() => COLUMNS.map((i) => wallColumn(slots, i)), [slots])

  return (
    <div className="hwl-clip" ref={clipRef} aria-hidden="true" data-still={still ? '' : undefined} data-off={seen ? undefined : ''}>
      <div className="hwl-wall">
        {columns.map((column, i) => (
          <div className="hwl-co" key={i}>
            {/* twice over, so the drift has no end to come to */}
            {[...column, ...column].map((stream, row) => (
              <Tile key={row} stream={stream} src={stream && pictures.get(stream.login)} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

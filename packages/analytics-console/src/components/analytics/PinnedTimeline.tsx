/**
 * The session layout v2's pinned timeline (site playground, 25 Dec): once the graph has scrolled away, a 44 px strip
 * stays under the site header with the stream's chat, a mark per moment and the picked minute. A press or a drag picks
 * a minute through the plot's own click, a mark picks its moment as the plot's pin does.
 *
 * It repeats the graph and the Moments list, which take the keyboard, so it is hidden from assistive technology and
 * holds nothing that takes focus. An IntersectionObserver shows it; no scroll listener runs. A drag moves only this
 * strip and picks once, on release. It is fixed, so nothing on the page moves when it comes or goes.
 */
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { navOverview } from '@streampulse/pulse-charts/spchart'
import { sessionHm } from '../../utils/sessionLayout.ts'
import { selectedPinIndex, type SessionPin } from './SessionChartPins.tsx'
import type { SessionChartModel } from './sessionSpChartModel.ts'

export const PINNED_TIMELINE_PX = 44
/** The site header sticks at every width and is 56 px tall (site-header.css). */
const SITE_HEADER_PX = 56
/** A press this near a moment's mark picks the moment. */
const MARK_REACH_PX = 9
/** A press that travels less than this is a click, not a drag. */
const DRAG_PX = 4

/** True once the plot inside `ref` is wholly under the site header (`inset` px) or above the window. The axis and the
 *  zoom row under the plot do not count: in a short window the page can end with them still in sight. */
function useScrolledPast(ref: RefObject<HTMLElement | null>, inset: number): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const el = ref.current?.querySelector('.spc-plot') ?? ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const seen = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1]!
      setPast(!entry.isIntersecting && entry.boundingClientRect.height > 0 && entry.boundingClientRect.bottom <= inset)
      // the window counts as endless below, so a jump from above the graph to past it is seen too
    }, { rootMargin: `-${inset}px 0px 100000px 0px` })
    seen.observe(el)
    return () => seen.disconnect()
  }, [inset, ref])
  return past
}

export const PinnedTimeline = memo(function PinnedTimeline({ chartRef, model, moments, selectedIndex, selectedOffsetSeconds, onPickIndex, onPickMoment }: {
  /** Holds the plot: the strip shows while the plot is out of sight above. */
  chartRef: RefObject<HTMLElement | null>
  model: SessionChartModel
  moments: readonly SessionPin[]
  selectedIndex: number | null
  selectedOffsetSeconds?: number | null
  onPickIndex: (index: number) => void
  onPickMoment: (moment: SessionPin) => void
}) {
  const on = useScrolledPast(chartRef, SITE_HEADER_PX)
  const [drawn, setDrawn] = useState(false)
  if (on && !drawn) setDrawn(true)

  // What the keyboard lands on scrolls clear of the strip.
  useEffect(() => {
    if (!on) return
    const root = document.documentElement
    const was = root.style.scrollPaddingTop
    root.style.scrollPaddingTop = `${SITE_HEADER_PX + PINNED_TIMELINE_PX + 12}px`
    return () => { root.style.scrollPaddingTop = was }
  }, [on])

  if (!drawn || typeof document === 'undefined') return null
  return createPortal(
    <div className="ssl-pin" data-pinned-timeline={on ? 'on' : 'off'} data-chart-action="true" aria-hidden="true">
      <Track
        model={model}
        moments={moments}
        selectedIndex={selectedIndex}
        selectedOffsetSeconds={selectedOffsetSeconds}
        onPickIndex={onPickIndex}
        onPickMoment={onPickMoment}
      />
    </div>,
    document.body,
  )
})

interface Aim { index: number; moment: SessionPin | null }

function Track({ model, moments, selectedIndex, selectedOffsetSeconds, onPickIndex, onPickMoment }: {
  model: SessionChartModel
  moments: readonly SessionPin[]
  selectedIndex: number | null
  selectedOffsetSeconds?: number | null
  onPickIndex: (index: number) => void
  onPickMoment: (moment: SessionPin) => void
}) {
  const { data, n, originMs } = model
  const chat = useMemo(() => navOverview(data, 240), [data])
  const marks = useMemo(
    () => moments
      .map(moment => ({ moment, at: (moment.pinMs - data.startMs) / (n * data.stepMs) }))
      .filter(mark => mark.at >= 0 && mark.at <= 1),
    [data, moments, n],
  )
  const [aim, setAim] = useState<Aim | null>(null)
  const press = useRef<{ x: number; moved: boolean } | null>(null)

  const aimAt = (event: ReactPointerEvent<HTMLElement>, minuteOnly: boolean): Aim => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(box.width, event.clientX - box.left))
    const index = Math.min(n - 1, Math.floor((x / Math.max(1, box.width)) * n))
    let near: { moment: SessionPin; far: number } | null = null
    if (!minuteOnly) {
      for (const mark of marks) {
        const far = Math.abs(mark.at * box.width - x)
        if (far <= MARK_REACH_PX && (!near || far < near.far)) near = { moment: mark.moment, far }
      }
    }
    return { index, moment: near?.moment ?? null }
  }

  const lockedMoment = selectedPinIndex(moments, selectedOffsetSeconds, true)
  const shownIndex = aim ? (aim.moment ? null : aim.index) : selectedIndex
  const seconds = aim?.moment
    ? aim.moment.offsetSeconds
    : shownIndex != null ? (data.startMs + shownIndex * data.stepMs - originMs) / 1000 : null
  const cursor = aim?.moment
    ? (aim.moment.pinMs - data.startMs) / (n * data.stepMs)
    : shownIndex != null ? (shownIndex + 0.5) / n : null

  return (
    <div className="ssl-pin-in">
      <span className="ssl-pin-t" data-pinned-time data-picked={seconds != null || undefined}>
        {seconds != null ? sessionHm(seconds) : 'Pick a minute'}
      </span>
      <div
        className="ssl-pin-track"
        data-pinned-track
        onPointerDown={event => {
          if (event.button !== 0) return
          event.preventDefault() // focus stays where it was
          event.currentTarget.setPointerCapture?.(event.pointerId)
          press.current = { x: event.clientX, moved: false }
          setAim(aimAt(event, false))
        }}
        onPointerMove={event => {
          const held = press.current
          if (held && Math.abs(event.clientX - held.x) >= DRAG_PX) held.moved = true
          const next = aimAt(event, Boolean(held?.moved))
          setAim(was => (was && was.index === next.index && was.moment === next.moment ? was : next))
        }}
        onPointerUp={event => {
          const held = press.current
          press.current = null
          if (!held) return
          const next = aimAt(event, held.moved)
          setAim(null)
          if (next.moment) onPickMoment(next.moment)
          // a drag that ends on the picked minute keeps it; a click on it releases it, as on the plot
          else if (!(held.moved && next.index === selectedIndex)) onPickIndex(next.index)
        }}
        onPointerCancel={() => { press.current = null; setAim(null) }}
        onPointerLeave={() => { if (!press.current) setAim(null) }}
      >
        <svg viewBox={`0 0 ${chat.width} ${chat.height}`} preserveAspectRatio="none" focusable="false"><path d={chat.d} /></svg>
        {marks.map(({ moment, at }) => (
          <i
            key={moment.offsetSeconds}
            className="ssl-pin-m"
            style={{ left: `${at * 100}%` }}
            data-pinned-moment={moment.rank}
            data-on={moment === aim?.moment || (!aim && moment === moments[lockedMoment]) || undefined}
          />
        ))}
        {cursor != null ? <i className="ssl-pin-c" style={{ left: `${cursor * 100}%` }} data-pinned-cursor /> : null}
      </div>
      <span className="ssl-pin-e">{sessionHm((data.startMs + n * data.stepMs - originMs) / 1000)}</span>
    </div>
  )
}

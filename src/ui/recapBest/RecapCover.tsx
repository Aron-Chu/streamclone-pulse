import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { displayMomentReasonLabel, formatMomentClock, momentClockDisplay, reactionAnalyticalOffset, reactionLeadInOffset, type LiveHeatPoint } from '@streampulse/pulse-core'
import type { RecapCoverProps, RecapMomentItem } from '../../shared/recapBestContract.ts'
import { buildTwitchVodUrl } from '../../shared/pastVods.ts'
import { formatMomentMetricsLine } from '../momentActivity.ts'
import { BookmarkGlyph, useMomentBookmarks } from '../momentBookmarks.tsx'
import { momentEdgeLabel } from '../MomentTime.tsx'
import { momentTimesUsual, sortLiveHeatPoints, type MomentSortMode, type UsualMinute } from '../mostReacted.ts'
import { useFoldHeight } from '../motion/panelMotion.ts'
import { PulseThemedSelect } from '../PulseThemedSelect.tsx'
import { TopMomentCard } from '../TopMomentCard.tsx'
import { t } from '../uiText.ts'
import { figureOf, fill, lastLive, minuteOf, sawMinute, strongestPoints, tourMinutes, tourStops, type Figure } from './bestMoments.ts'
import { endTour, toggleTour } from './bestTour.ts'
import { RECAP_CSS } from './recapBestCss.ts'
import { Emote, emoteUrl, Picture, pictureAt, PlayMark, playStops, usePicturesOn, useTour, useVodId } from './shared.tsx'
import { leaveTourNote, takeTourNote } from './tourNote.ts'
import { useBrief, useWatched } from './watchedBrief.ts'

type Sort = 'time' | MomentSortMode

const SORTS: ReadonlyArray<{ value: Sort; label: string; short?: string }> = [
  { value: 'time', label: 'In order' },
  { value: 'reaction', label: 'Strongest reaction', short: 'Strongest' },
  { value: 'chat', label: 'Chat activity', short: 'Chat' },
  { value: 'emotes', label: 'Emote activity', short: 'Emotes' },
]

/** Why the moment ranked: "3.3× usual emotes". Chat's busiest minute, which the ranking may have left out, goes by its chat. */
function reasonOf(point: LiveHeatPoint, figure: Figure, usual: UsualMinute | null): string {
  const unranked = point.reason === 'manual'
  const times = momentTimesUsual(unranked ? { ...point, reason: 'chat_spike' } : point, usual)
  if (times) return `${times.text} ${t(times.kind === 'emotes' ? 'usual emotes' : 'usual chat')}`
  return unranked ? figure.label : t(displayMomentReasonLabel(point.reason, point.reasonLabel))
}

/** One moment: its picture, time, why it ranked and its top emote. A click opens its card above the list. */
function MomentRow({ item, at, pictures, standIn, figure, reason, tag, backendUrl, playing, selected, controls, onPick, onHighlight, onGone }: {
  item: RecapMomentItem
  at: ReturnType<typeof pictureAt>
  pictures: boolean
  /** The stream's VOD is known, or known to be missing: a moment without a picture may show its emote instead. */
  standIn: boolean
  figure: Figure
  reason: string
  tag: string
  backendUrl: string
  /** Watch plays this one now. */
  playing: boolean
  selected: boolean
  controls?: string
  onPick: (byKeyboard: boolean) => void
  onHighlight: (offsetSeconds: number | null) => void
  /** It left the list with the focus on it. */
  onGone: () => void
}) {
  const { point } = item
  const ref = useRef<HTMLButtonElement>(null)
  const offset = reactionAnalyticalOffset(point)
  const bookmarks = useMomentBookmarks()
  const saved = bookmarks?.canSave === true && bookmarks.savedFor({ kind: 'moment', offsetSeconds: offset }) != null
  useLayoutEffect(() => {
    const button = ref.current
    return () => { if (button && (button.getRootNode() as Document).activeElement === button) onGone() }
  }, [])
  return (
    <li>
      <button
        ref={ref}
        type="button"
        className="prb-li"
        // The chart clears its pick on a press outside it; a row picks for it (PulseMomentRow).
        data-chart-action="true"
        aria-current={playing || undefined}
        aria-pressed={selected}
        aria-controls={controls}
        aria-label={[formatMomentClock(point), tag, reason, formatMomentMetricsLine(point), saved ? t('bookmarked') : ''].filter(Boolean).join(', ')}
        onClick={event => onPick(!event.detail)}
        onMouseEnter={() => onHighlight(offset)}
        onMouseLeave={() => onHighlight(null)}
        onFocus={() => onHighlight(offset)}
        onBlur={() => onHighlight(null)}
      >
        {pictures ? <Picture point={point} at={at} kind="thumb" exact emote={standIn ? emoteUrl(figure.emote, backendUrl) : undefined} className="prb-shot" /> : null}
        <span className="prb-tx"><b>{momentClockDisplay(point).text}{tag ? <> <span className="prb-tag">{tag}</span></> : null}</b><span className="prb-mut">{reason}</span></span>
        {saved ? <span className="pulse-row-bookmark" data-moment-row-saved="true"><BookmarkGlyph filled size={14} /></span> : null}
        {figure.emote ? <Emote emote={figure.emote} backendUrl={backendUrl} size={26} /> : null}
      </button>
    </li>
  )
}

/**
 * Top moments, at the top of a finished stream's recap: its five strongest
 * minutes as a list, one button that plays them back to back, and the rest
 * behind Show more. A row opens the moment's card above the list, where Jump
 * is. On a channel page that is offline it also says when the channel was last
 * live, and Watch opens the VOD and plays there. For someone who keeps
 * History, its heading first says how many of the five they saw and offers the
 * rest, then makes way by itself.
 */
export function RecapCover(props: RecapCoverProps) {
  const { payload, backendUrl, items, points, rollups, usual, vodPage, followVod, selectedKey, card, arrivalNote, onSelect, onHighlight } = props
  const [best, all] = useMemo(() => {
    const strongest = strongestPoints(points, rollups)
    const keys = new Map(items.map(item => [item.point, item.key]))
    return [
      [...strongest].sort((a, b) => a.offsetSeconds - b.offsetSeconds),
      // A minute the recap did not rank is picked as the chart picks it.
      [...new Set([...strongest, ...points])].map(point => ({ key: keys.get(point) ?? `bucket:${point.offsetSeconds}`, point })),
    ] as const
  }, [items, points, rollups])
  const [sort, setSort] = useState<Sort>('time')
  const [expanded, setExpanded] = useState(false)
  const fold = useFoldHeight<HTMLOListElement>(expanded)
  const head = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const more = useRef<HTMLButtonElement>(null)
  const pictures = usePicturesOn()
  const vodId = useVodId(payload)
  const watched = useWatched(payload.streamId)
  const tour = useTour()
  const keys = { best: `best ${payload.streamId ?? payload.vodId}`, missed: `missed ${payload.streamId}` }
  const touring = tour?.key === keys.best || tour?.key === keys.missed ? tour : null
  const delta = payload.vodOriginDeltaSeconds
  const stops = useMemo(() => tourStops(best, delta), [best, delta])
  const watch = stops.length >= 2 && (followVod || (!vodPage && vodId != null))
  const title = fill('The best {n}', { n: stops.length })

  const saw = (point: LiveHeatPoint): boolean => sawMinute(watched, minuteOf(point))
  const missed = watched.length ? best.filter(point => !saw(point)) : []
  const missedStops = followVod ? tourStops(missed, delta) : []
  const brief = useBrief(payload.streamId, missedStops.length > 0 && missed.length < best.length && !touring, head)

  // A recap that goes away (another stream, a page change) takes its tour along.
  useEffect(() => () => endTour(), [keys.best])
  // Watch pressed on the channel's page opened this VOD: play them here.
  useEffect(() => {
    if (!followVod || !payload.vodId || stops.length < 2) return
    let current = true
    void takeTourNote(payload.vodId).then(wanted => { if (current && wanted) playStops(props, keys.best, title, stops) })
    return () => { current = false }
  }, [followVod, payload.vodId, stops.length])

  const header = vodPage ? '' : lastLive(payload)
  if (!best.length) return header ? <><style>{RECAP_CSS}</style><p className="pulse-section-card prb-h">{header}</p></> : null

  const at = pictureAt(payload, backendUrl, vodId)
  const openVod = (id: string, offset: number): void => {
    window.open(buildTwitchVodUrl(id, Math.max(0, offset - (delta ?? 0))), '_blank', 'noopener,noreferrer')
  }
  // The panel's own Jump doesn't know a VOD that only the channel's past streams name.
  const foundVod = !vodPage && !payload.vodId ? vodId : null
  const watchBest = (): void => {
    if (touring) return toggleTour()
    if (followVod) return playStops(props, keys.best, title, stops)
    if (!vodId) return
    // Written first, so the new tab finds it; the open stays inside the click.
    void leaveTourNote(vodId)
    openVod(vodId, reactionLeadInOffset(stops[0]!.point, 5))
  }
  const shown = expanded ? all : all.filter(({ key }, index) => index < best.length || (card.point && key === selectedKey))
  const byPoint = new Map(shown.map(item => [item.point, item]))
  const rows = sort === 'reaction' ? shown
    : sort === 'time' ? [...shown].sort((a, b) => a.point.offsetSeconds - b.point.offsetSeconds)
      : sortLiveHeatPoints(shown.map(item => item.point), sort).map(point => byPoint.get(point)!)
  const hidden = all.length - shown.length
  const extra = all.length - best.length
  // Open by Show more, or because the only moment below the first ones is the pick.
  const open = extra > 0 && !hidden
  const toggle = (): void => {
    fold.measure()
    // That one stays listed while it is picked, so closing the list lets it go.
    if (open && extra === 1 && card.point && all[best.length]!.key === selectedKey) card.onClear()
    setExpanded(!open)
  }

  return (
    <section className="pulse-section-card prb" data-recap-cover="" aria-label={t('Top moments')}>
      <style>{RECAP_CSS}</style>
      {header ? <p className="prb-mut">{header}</p> : null}
      <div className="prb-head" ref={head}>
        {brief ? (
          <div className="prb-swap" key="brief" data-recap-brief="">
            <p className="prb-seen"><b>{fill('{n} of {count}', { n: best.length - missed.length, count: best.length })}</b><span className="prb-mut">{t('big minutes seen')}</span></p>
            <button type="button" className="prb-pill prb-go" onClick={() => playStops(props, keys.missed, t('What you missed'), missedStops)}>
              <PlayMark />{fill('Catch up · {time}', { time: `${tourMinutes(missedStops)} min` })}
            </button>
          </div>
        ) : (
          <div className="prb-swap" key="best">
            <div>
              <h3 className="prb-h">{t('Top moments')}</h3>
              {watch ? <p className="prb-mut">{fill('The best {n} take {time}', { n: stops.length, time: `${tourMinutes(stops)} min` })}</p> : null}
            </div>
            {watch ? (
              <button type="button" className="prb-pill prb-go" onClick={watchBest}>
                {touring?.playing ? null : <PlayMark />}
                {touring?.playing ? t('Pause') : touring && !touring.done ? t('Keep watching') : fill('Watch best {n}', { n: stops.length })}
              </button>
            ) : null}
          </div>
        )}
      </div>
      {/* The card, the list and its Show more share one grid child, so the card's slot never adds or drops a gap (TopMomentCard). */}
      <div ref={body}>
        {arrivalNote}
        <TopMomentCard
          {...card}
          moments={points}
          {...(foundVod ? { jumpLabel: 'Jump in VOD', onJump: (point: LiveHeatPoint) => openVod(foundVod, reactionLeadInOffset(point, 5)) } : {})}
        />
        <ol ref={fold.ref} className="prb-list" data-pmf-list="" onKeyDown={event => { if (event.key === 'Escape' && card.point) card.onClear() }}>
          {rows.map(item => {
            const { key, point } = item
            const figure = figureOf(point, rollups)
            const selected = key === selectedKey && card.point != null
            return (
              <MomentRow
                key={key}
                item={item}
                at={at}
                pictures={pictures}
                standIn={vodId !== undefined}
                figure={figure}
                reason={reasonOf(point, figure, usual)}
                tag={momentEdgeLabel(point) || (saw(point) ? t('seen') : figure.busiest ? t('busiest') : '')}
                backendUrl={backendUrl}
                playing={touring?.minute === minuteOf(point)}
                selected={selected}
                controls={card.point ? card.id : undefined}
                onHighlight={onHighlight}
                onGone={() => more.current?.focus()}
                onPick={byKeyboard => {
                  if (selected) return card.onClear()
                  onSelect(key, point)
                  // A pick by keyboard moves on to the card's Jump; Escape there comes back to the row.
                  if (byKeyboard) requestAnimationFrame(() => body.current?.querySelector<HTMLElement>('[data-moment-inspector-action="jump"]')?.focus({ preventScroll: true }))
                }}
              />
            )
          })}
        </ol>
        {all.length > 1 ? (
          <div className="prb-foot">
            {extra > 0 ? (
              <button ref={more} type="button" className="pulse-tm-more" data-chart-action="true" aria-expanded={open} onClick={toggle}>
                <span>{open ? t('Show less') : fill(hidden === 1 ? 'Show {n} more moment' : 'Show {n} more moments', { n: hidden })}</span>
                <span className="pulse-tm-chevron" aria-hidden="true">›</span>
              </button>
            ) : <span />}
            <PulseThemedSelect value={sort} options={SORTS} translateOptions ariaLabel={t('Sort top moments')} onChange={setSort} />
          </div>
        ) : null}
      </div>
    </section>
  )
}

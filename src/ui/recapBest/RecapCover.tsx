import { useEffect, useMemo, useRef, useState } from 'react'
import { momentClockDisplay, reactionLeadInOffset, type LiveHeatPoint } from '@streampulse/pulse-core'
import type { RecapBestProps } from '../../shared/recapBestContract.ts'
import { buildTwitchVodUrl } from '../../shared/pastVods.ts'
import type { JumpNote } from '../jumpMomentAction.ts'
import { recapStreamDurationSeconds } from '../recapChartPeaks.ts'
import { t } from '../uiText.ts'
import { bestPoints, figureOf, fill, formatSpan, lastLive, minuteOf, sawMinute, tourMinutes, tourStops } from './bestMoments.ts'
import { endTour, toggleTour } from './bestTour.ts'
import { RECAP_CSS } from './recapBestCss.ts'
import { Emote, Picture, pictureAt, PlayMark, playStops, usePicturesOn, useTour, useVodId } from './shared.tsx'
import { leaveTourNote, takeTourNote } from './tourNote.ts'
import { useBrief, useWatched } from './watchedBrief.ts'

/**
 * The top of a finished stream's recap: its five strongest minutes as a list,
 * and one button that plays them back to back. On a channel page that is
 * offline it also says when the channel was last live, and Watch opens the VOD
 * and plays there. For someone who keeps History, its heading first says how
 * many of the five they saw and offers the rest, then makes way by itself.
 */
export function RecapCover(props: RecapBestProps) {
  const { payload, backendUrl, points, rollups, vodPage, followVod, onJump } = props
  const best = useMemo(() => bestPoints(points, rollups), [points, rollups])
  const [note, setNote] = useState<JumpNote | null>(null)
  const head = useRef<HTMLDivElement>(null)
  const pictures = usePicturesOn()
  const vodId = useVodId(payload)
  const watched = useWatched(payload.streamId)
  const tour = useTour()
  const keys = { best: `best ${payload.streamId ?? payload.vodId}`, missed: `missed ${payload.streamId}` }
  const touring = tour?.key === keys.best || tour?.key === keys.missed ? tour : null
  const delta = payload.vodOriginDeltaSeconds
  const stops = useMemo(() => tourStops(best, delta), [best, delta])
  const watch = stops.length >= 2 && (followVod || (!vodPage && vodId != null))
  const title = fill('The best {n}', { n: stops.length || best.length })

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
  const jump = (point: LiveHeatPoint): void => {
    setNote(null)
    if (!vodPage && !payload.vodId && vodId) return openVod(vodId, reactionLeadInOffset(point, 5))
    void Promise.resolve(onJump(point)).then(answer => { if (answer && !answer.ok) setNote(answer) }, () => undefined)
  }
  const watchBest = (): void => {
    if (touring) return toggleTour()
    if (followVod) return playStops(props, keys.best, title, stops)
    if (!vodId) return
    // Written first, so the new tab finds it; the open stays inside the click.
    void leaveTourNote(vodId)
    openVod(vodId, reactionLeadInOffset(stops[0]!.point, 5))
  }

  return (
    <section className="pulse-section-card prb" data-recap-cover="" aria-label={title}>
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
              <h3 className="prb-h">{title}</h3>
              {watch ? <p className="prb-mut">{fill('{part} out of {whole}', { part: `${tourMinutes(stops)} min`, whole: formatSpan(recapStreamDurationSeconds(payload)) })}</p> : null}
            </div>
            {watch ? (
              <button type="button" className="prb-pill prb-go" aria-label={touring ? undefined : fill('Watch the best {n}', { n: stops.length })} onClick={watchBest}>
                {touring?.playing ? null : <PlayMark />}
                {touring?.playing ? t('Pause') : touring && !touring.done ? t('Keep watching') : t('Watch')}
              </button>
            ) : null}
          </div>
        )}
      </div>
      {note ? <p className="prb-mut" role="status">{t(note.text)}</p> : null}
      <ol className="prb-list" data-pmf-list="">
        {best.map(point => {
          const figure = figureOf(point, rollups)
          const clock = momentClockDisplay(point).text
          const row = <>
            {pictures ? <Picture point={point} at={at} kind="thumb" exact className="prb-shot" /> : null}
            <span className="prb-tx"><b>{clock}{saw(point) || figure.busiest ? <> <span className="prb-tag">{saw(point) ? t('seen') : t('busiest')}</span></> : null}</b><span className="prb-mut">{figure.label}</span></span>
            {figure.emote ? <Emote emote={figure.emote} backendUrl={backendUrl} size={26} /> : null}
          </>
          return (
            <li key={point.offsetSeconds}>
              {vodPage || vodId
                ? <button type="button" className="prb-li" aria-current={touring?.minute === minuteOf(point) || undefined} title={fill('Jump to {time} in the VOD', { time: clock })} onClick={() => jump(point)}>{row}</button>
                : <div className="prb-li">{row}</div>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

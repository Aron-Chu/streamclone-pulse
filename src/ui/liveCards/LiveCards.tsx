import { useEffect, useMemo, useRef, useState } from 'react'
import { momentClockDisplay, type LiveHeatPoint } from '@streampulse/pulse-core'
import { adShowing } from '../../content/adShowing.ts'
import { getPrimaryVideo } from '../../content/twitch.ts'
import type { LiveCardsProps } from '../../shared/liveCardsContract.ts'
import { AWAY_LINE_KEY, CATCH_UP_KEY, getCatchUp, getReactCard, REACT_CARD_KEY } from '../../shared/liveExtras.ts'
import { buildTwitchVodUrl } from '../../shared/pastVods.ts'
import { figureOf, fill, formatSpan, minuteOf, tourMinutes, tourStops, type TourStop } from '../recapBest/bestMoments.ts'
import { endTour } from '../recapBest/bestTour.ts'
import { Emote, emoteUrl, Picture, pictureAt, PlayMark, playStops, usePicturesOn, useTour } from '../recapBest/shared.tsx'
import { leaveTourNote, takeTourNote } from '../recapBest/tourNote.ts'
import { useBrief } from '../recapBest/watchedBrief.ts'
import { t } from '../uiText.ts'
import { catchUpRollups, joinedAt, liveOriginDelta, markJoined, missedBest, type Joined } from './catchUp.ts'
import { showCatchUpBar } from './catchUpBar.ts'
import { LIVE_CARDS_CSS } from './liveCardsCss.ts'
import { NowCard } from './NowCard.tsx'
import { useExtra } from './useExtra.ts'

const useCatchUpPlace = () => useExtra(getCatchUp, CATCH_UP_KEY, AWAY_LINE_KEY)

interface CatchUp {
  joined: Joined
  best: LiveHeatPoint[]
  stops: TourStop[]
  /** Seconds from the replay's clock to Pulse's. */
  delta: number | undefined
}

/** What this viewer missed. On the replay it reads the row the live page wrote, and never writes one. */
function useCatchUp({ payload, points, vodId, onReplay }: LiveCardsProps, enabled = true): CatchUp | null {
  const { streamId, currentOffsetSeconds } = payload
  const [joined, setJoined] = useState<Joined>()
  const known = enabled && joined?.stream === streamId ? joined : undefined
  // A stream's first payload can say 0 seconds: that is not when they joined.
  const ready = enabled && Boolean(streamId) && (onReplay || currentOffsetSeconds > 0)
  useEffect(() => {
    if (!ready || !streamId) return
    let current = true
    void joinedAt(streamId, onReplay ? undefined : currentOffsetSeconds, () => current)
      .then(row => { if (current) setJoined(row) }, () => undefined)
    return () => { current = false }
  }, [streamId, ready, onReplay])
  const best = useMemo(() => known ? missedBest(points, payload, known.at) : [], [points, payload, known])
  const live = useMemo(() => known && !onReplay ? liveOriginDelta(payload) : undefined, [known, onReplay])
  const delta = payload.vodOriginDeltaSeconds ?? live
  const stops = useMemo(() => tourStops(best, delta), [best, delta])
  return known && vodId && stops.length >= 2 ? { joined: known, best, stops, delta } : null
}

/** Opens the replay in this tab at the first of them, where the panel plays them. In this tab, so the stream isn't heard twice. */
function openReplay(vodId: string, first: TourStop): void {
  void leaveTourNote(vodId).then(() => location.assign(buildTwitchVodUrl(vodId, Math.floor(first.from))))
}

/** What sits above the live graph: the card that reacts to a spike, for the people who turn it on, and Catch up. */
export function LiveCards(props: LiveCardsProps) {
  const now = useCatchUpPlace()
  // The setting is unknown for a moment while it is read again. The card hides
  // then, and stays mounted, so a tour it plays carries on.
  const last = useRef(now)
  if (now) last.current = now
  const place = last.current
  const reacts = useExtra(getReactCard, REACT_CARD_KEY)
  const catches = place === 'both' || place === 'panel' || (props.onReplay && place === 'player')
  if (!reacts && !catches) return null
  return <>
    <style>{LIVE_CARDS_CSS}</style>
    {reacts && !props.onReplay ? <NowCard login={props.login} payload={props.payload} backendUrl={props.backendUrl} /> : null}
    {catches ? <CatchUpCard {...props} known={now !== undefined} /> : null}
  </>
}

function CatchUpCard({ known, ...props }: LiveCardsProps & { known: boolean }) {
  const { login, payload, backendUrl, vodId, onReplay, onJump } = props
  const found = useCatchUp(props, known)
  const pictures = usePicturesOn()
  const tour = useTour()
  const box = useRef<HTMLElement>(null)
  const [closed, setClosed] = useState<string | null>(null)
  const [arrived, setArrived] = useState<string | null>(null)
  const [pressed, setPressed] = useState<boolean | null>(null)
  const stream = payload.streamId
  const key = `catch ${stream}`
  const touring = tour?.key === key ? tour : null
  const rollups = catchUpRollups(payload)
  const goLive = (): void => {
    if (stream) void markJoined(stream, { closed: true }).then(() => location.assign(`https://www.twitch.tv/${login}`))
  }
  const play = (): void => { if (found) playStops({ backendUrl, rollups, onJump }, key, t('Catch up'), found.stops, goLive) }
  const latest = useRef(play)
  latest.current = play

  // Catch up pressed on the live page opened this replay: play them once Twitch's player is ready.
  const waiting = onReplay && found !== null
  useEffect(() => {
    if (!waiting || !vodId) return
    let timer = 0
    let current = true
    void takeTourNote(vodId).then(wanted => {
      if (!current || !wanted) return
      setArrived(vodId)
      let tries = 0
      timer = window.setInterval(() => {
        const ready = (getPrimaryVideo()?.readyState ?? 0) >= 2
        if (adShowing() || (!ready && ++tries < 40)) return
        window.clearInterval(timer)
        if (ready) latest.current()
      }, 500)
    })
    return () => { current = false; window.clearInterval(timer) }
  }, [waiting, vodId])
  // The panel going to another stream or page takes its tour along.
  useEffect(() => () => endTour(), [key])

  const brief = useBrief(stream, Boolean(found && !onReplay && !found.joined.folded && !found.joined.closed), box)
  const wasBrief = useRef(false)
  useEffect(() => {
    if (wasBrief.current && !brief && stream) void markJoined(stream, { folded: true })
    wasBrief.current = brief
  }, [brief, stream])

  if (!found || !vodId || (onReplay ? arrived !== vodId : found.joined.closed || closed === stream)) return null
  const { best, stops, joined, delta } = found
  const open = pressed ?? (onReplay || brief)
  const at = { ...pictureAt(payload, backendUrl, vodId), vodOriginDeltaSeconds: delta }
  const close = (): void => { setClosed(stream ?? null); if (stream) void markJoined(stream, { closed: true }) }
  const count = best.length

  return (
    <section ref={box} className="pulse-section-card prb plc" data-catch-up="" aria-label={t('Catch up')}>
      <div className="prb-swap" style={{ animation: 'none', gap: 10 }}>
        <div className="plc-w">
          <h3 className="prb-h">{onReplay ? t('Catching up') : fill('You joined {time} in', { time: formatSpan(joined.at) })}</h3>
          <button type="button" className="plc-t" aria-expanded={open} onClick={() => setPressed(!open)}>
            {touring && !touring.done ? fill('{n} of {count}', { n: touring.index + 1, count: stops.length }) : fill('{n} big minutes so far', { n: count })}
            <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 4.2 6 8l4-3.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
        {onReplay ? <button type="button" className="prb-pill prb-go" onClick={goLive}>{t('Back to live')}</button> : <>
          <button type="button" className="prb-pill prb-go" title={fill('Plays {time} of the replay, then goes back to live', { time: `${tourMinutes(stops)} min` })} onClick={() => openReplay(vodId, stops[0]!)}><PlayMark />{t('Catch up')}</button>
          <button type="button" className="plc-x" aria-label={t('Close')} title={t('Close')} onClick={close}><svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="m2 2 8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg></button>
        </>}
      </div>
      <div className="plc-f" data-open={open || undefined}><div>
        <ol className="prb-list" data-pmf-list="">
          {best.map(point => {
            const figure = figureOf(point, rollups)
            const clock = momentClockDisplay(point).text
            return (
              <li key={point.offsetSeconds}>
                <button type="button" className="prb-li" aria-current={touring?.minute === minuteOf(point) || undefined} title={fill('Jump to {time} in the VOD', { time: clock })} onClick={() => void onJump(point)}>
                  {pictures ? <Picture point={point} at={at} kind="thumb" exact emote={emoteUrl(figure.emote, backendUrl)} className="prb-shot" /> : null}
                  <span className="prb-tx"><b>{clock}</b><span className="prb-mut">{figure.label}</span></span>
                  {figure.emote ? <Emote emote={figure.emote} backendUrl={backendUrl} size={26} /> : null}
                </button>
              </li>
            )
          })}
        </ol>
      </div></div>
    </section>
  )
}

/** The same offer once on Twitch's player, for a viewer who has the panel on Chat. */
export function PlayerCatchUp(props: LiveCardsProps) {
  const place = useCatchUpPlace()
  // Panel-only still needs the original join time when the viewer starts on Chat.
  const found = useCatchUp(props, place !== undefined && place !== 'off')
  const { payload: { streamId }, vodId, onReplay } = props
  const wanted = Boolean(found && vodId && !onReplay && (place === 'both' || place === 'player') && !found.joined.told && !found.joined.closed)
  const latest = useRef(found)
  latest.current = found
  useEffect(() => {
    if (!wanted || !streamId || !vodId) return
    let bar: (() => void) | undefined
    const timer = window.setInterval(() => {
      const video = getPrimaryVideo()
      const now = latest.current
      if (!now || !video || video.readyState < 2 || document.hidden || adShowing()) return
      window.clearInterval(timer)
      void markJoined(streamId, { told: true })
      bar = showCatchUpBar(video, {
        title: fill('You joined {time} in', { time: formatSpan(now.joined.at) }),
        note: fill('{n} big minutes so far', { n: now.best.length }),
        go: fill('Catch up · {time}', { time: `${tourMinutes(now.stops)} min` }),
        onGo: () => openReplay(vodId, now.stops[0]!),
      })
    }, 1000)
    return () => { window.clearInterval(timer); bar?.() }
  }, [wanted, streamId, vodId])
  return null
}

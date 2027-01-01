import { useMemo, type CSSProperties } from 'react'
import { formatMomentOffset } from '@streampulse/pulse-core'
import type { RecapBestProps } from '../../shared/recapBestContract.ts'
import { t } from '../uiText.ts'
import { fill, storyRows, storyTitle } from './bestMoments.ts'
import { RECAP_CSS } from './recapBestCss.ts'
import { Emote, emoteUrl, Picture, pictureAt, usePicturesOn, useVodId } from './shared.tsx'

/**
 * The stream from start to end in a few lines: when chat, emotes and viewers
 * were at their highest. Only what was measured. The loudest minute gets the
 * big picture, and the space between two rows grows with the time between them.
 */
export function RecapStory({ payload, backendUrl, points, rollups, vodPage, onJump }: RecapBestProps) {
  const rows = useMemo(() => storyRows(payload, points, rollups), [payload, points, rollups])
  const pictures = usePicturesOn()
  const vodId = useVodId(payload)
  if (rows.length === 0) return null
  const at = pictureAt(payload, backendUrl, vodId)
  const canJump = Boolean(vodPage || payload.vodId)
  const end = rows[rows.length - 1]!.offsetSeconds || 1
  return (
    <section className="pulse-section-card prb" data-recap-story="" aria-label={t('Story of the stream')}>
      <style>{RECAP_CSS}</style>
      <h3 className="prb-h">{storyTitle(payload)}</h3>
      <ol className="prb-tl">
        {rows.map((row, index) => {
          const time = formatMomentOffset(row.offsetSeconds)
          const gap = index ? 14 + Math.round(40 * (row.offsetSeconds - rows[index - 1]!.offsetSeconds) / end) : 0
          const inside = <>
            <span className="prb-tx">
              <time>{time}</time>
              <b>{row.title}</b>
              {row.detail ? <span className="prb-mut">{row.emote ? <Emote emote={row.emote} backendUrl={backendUrl} size={18} /> : null}{row.detail}</span> : null}
            </span>
            {pictures && row.picture && row.point
              ? <Picture point={row.point} at={at} kind={row.lead ? 'card' : 'thumb'} exact={!row.lead} lazy emote={row.lead || vodId !== undefined ? emoteUrl(row.emote, backendUrl) : undefined} className="prb-shot" /> : null}
          </>
          return (
            <li key={row.title} data-lead={row.lead ? '' : undefined} style={{ '--gap': `${gap}px` } as CSSProperties}>
              {row.point && canJump
                ? <button type="button" className="prb-ev" title={fill('Jump to {time} in the VOD', { time })} onClick={() => void onJump(row.point!)}>{inside}</button>
                : <div className="prb-ev">{inside}</div>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

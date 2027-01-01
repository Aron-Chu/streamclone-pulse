/**
 * The session layout v2's Top rated tab: the stream's moments by viewers' "Real moment?" answers, best share first.
 *
 * The answers come with the recap (`topMoments[].rating`). A moment is listed, with its percentage, from
 * MOMENT_RATINGS_MIN answers. A moment that came without a count is unknown, not unrated: only a count we were given
 * can be called low. Nothing here estimates or fills in a rating.
 */
import { formatMomentOffset, recapMomentAnalyticalOffset } from '@streampulse/pulse-core'
import type { AnalyticsMinuteRollup, AnalyticsTopEmote, PulseRecapMoment } from '../../apiTypes.ts'
import { getEmoteImageUrl } from '../../utils/consoleFormat.ts'
import { stripMomentEmotes } from '../../utils/sessionStripMoments.ts'
import { ConsoleEmoteImg } from './ConsoleEmoteImg.tsx'
import { pinMinuteClock } from './SessionChartPins.tsx'

/** A share needs this many answers before it says anything. */
export const MOMENT_RATINGS_MIN = 10

export interface RatedMoment { moment: PulseRecapMoment; offsetSeconds: number; real: number; total: number; percent: number }

const answers = (moment: PulseRecapMoment): { real: number; total: number } | null => {
  const { real, total } = moment.rating ?? {}
  return Number.isInteger(real) && Number.isInteger(total) && real! >= 0 && total! >= real! ? { real: real!, total: total! } : null
}

/** The moments with enough answers, best share first (then more answers, then the earlier one). `few` had a count below the limit, `unknown` had none. */
export function topRatedMoments(moments: readonly PulseRecapMoment[] | null | undefined): { rated: RatedMoment[]; few: number; unknown: number } {
  const rated: RatedMoment[] = []
  let few = 0, unknown = 0
  for (const moment of moments ?? []) {
    const got = answers(moment)
    if (!got) unknown += 1
    else if (got.total < MOMENT_RATINGS_MIN) few += 1
    else rated.push({ moment, offsetSeconds: recapMomentAnalyticalOffset(moment), ...got, percent: Math.round((got.real / got.total) * 100) })
  }
  rated.sort((a, b) => b.real / b.total - a.real / a.total || b.total - a.total || a.offsetSeconds - b.offsetSeconds)
  return { rated, few, unknown }
}

export function TopRatedMoments({ moments, rollups, streamStartedAt, topEmotesCatalog, selectedOffsetSeconds, onSelectOffset, onReleaseOffset }: {
  moments: readonly PulseRecapMoment[] | null | undefined
  rollups?: AnalyticsMinuteRollup[]
  streamStartedAt?: string
  topEmotesCatalog?: AnalyticsTopEmote[]
  selectedOffsetSeconds?: number | null
  /** The Moments list's own handlers: a row picks its moment, the same row again releases it. */
  onSelectOffset: (offsetSeconds: number) => void
  onReleaseOffset: () => void
}) {
  const { rated, few, unknown } = topRatedMoments(moments)
  if (!rated.length) {
    return (
      <p className="ssl-rt-0" data-top-rated-empty>
        {!few ? 'Ratings aren’t available for this stream.'
          : !unknown ? `No moment here has ${MOMENT_RATINGS_MIN} ratings yet.`
            : `${few === 1 ? 'One moment has' : `${few} moments have`} fewer than ${MOMENT_RATINGS_MIN} ratings. ${unknown === 1 ? 'The other count is' : `The other ${unknown} counts are`} unavailable.`}
      </p>
    )
  }
  return (
    <div className="ssl-rt" data-top-rated>
      <ol>
        {rated.map(({ moment, offsetSeconds, real, total, percent }, index) => {
          const emote = stripMomentEmotes({ moment, rollups, streamStartedAt, topEmotesCatalog }).emotes[0]
          const clock = pinMinuteClock(moment)
          const picked = selectedOffsetSeconds === offsetSeconds
          const line = emote ? emote.name : 'Emote names not recorded'
          return (
            <li key={offsetSeconds}>
              <button
                type="button"
                className="ssl-rt-r"
                aria-pressed={picked}
                aria-label={`Number ${index + 1}, moment at ${clock}, ${emote ? `top emote ${emote.name}` : line}. ${percent}% said it was real, ${total} ratings`}
                data-moment-offset={offsetSeconds}
                title={`${real} of ${total} said this was a real moment, ${formatMomentOffset(offsetSeconds)} in`}
                onClick={() => (picked ? onReleaseOffset() : onSelectOffset(offsetSeconds))}
              >
                <span className="ssl-rt-n">{index + 1}</span>
                <span className="ssl-rt-p">
                  {emote ? <ConsoleEmoteImg src={getEmoteImageUrl(emote)} name={emote.name} width={28} height={28} /> : null}
                </span>
                <span className="ssl-rt-m"><b>{clock}</b><span>{line}</span></span>
                <span className="ssl-rt-v"><b>{percent}%</b><span>{total} ratings</span></span>
              </button>
            </li>
          )
        })}
      </ol>
      {few > 0 ? <p className="ssl-rt-f">{few === 1 ? '1 more moment has' : `${few} more moments have`} fewer than {MOMENT_RATINGS_MIN} ratings.</p> : null}
      {unknown > 0 ? <p className="ssl-rt-f">Ratings aren’t available for {unknown === 1 ? '1 more moment' : `${unknown} more moments`}.</p> : null}
    </div>
  )
}

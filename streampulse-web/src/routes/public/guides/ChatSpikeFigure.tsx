import list from '../../../generated/recap-page-list.json'
import { formatStreamOffset as clock } from '../../../lib/formatStreamOffset'

type Entry = {
  path: string; name: string; startedAt: string
  strip: { measuredFromSeconds: number; measuredToSeconds: number; bins?: number[] }
  moments: { offsetSeconds: number }[]
  replay?: unknown
}
const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

/** One reviewed stream's chat from start to end, its three moments marked. Nothing when no recap kept its chat rate. */
export function ChatSpikeFigure() {
  const charted = (list as Entry[]).filter((recap) => (recap.strip.bins?.length ?? 0) > 1 && recap.moments.length > 0)
  const recap = charted.find((entry) => entry.replay) ?? charted[0]
  if (!recap) return null
  const bins = recap.strip.bins!
  const { measuredFromSeconds: from, measuredToSeconds: to } = recap.strip
  const peak = Math.max(...bins) || 1
  const slot = (seconds: number) => Math.max(0, Math.min(bins.length - 1, Math.floor(((seconds - from) / (to - from)) * bins.length)))
  const marks = recap.moments.map((moment, index) => ({ seconds: moment.offsetSeconds, bin: slot(moment.offsetSeconds), first: index === 0 }))
  const day = DAY.format(new Date(recap.startedAt))
  return (
    <figure className="spike-figure">
      <div className="spike-figure__plot" role="img" aria-label={`Chat in ${recap.name}’s stream on ${day}. It stood out most at ${marks.map((mark) => clock(mark.seconds)).join(', ')}.`}>
        <div className="spike-figure__bars">{bins.map((bin, index) => <i key={index} className={marks.some((mark) => mark.bin === index) ? 'is-marked' : undefined} style={{ height: `${Math.max(4, (bin / peak) * 100)}%` }} />)}</div>
        {marks.filter((mark) => mark.first).map((mark) => {
          const left = ((mark.bin + 0.5) / bins.length) * 100
          return <span key={mark.seconds} className="spike-figure__pin" style={{ left: `clamp(28px, ${left}%, calc(100% - 28px))` }}>
            <b>{clock(mark.seconds)}</b>
          </span>
        })}
      </div>
      <figcaption><a href={recap.path}>{recap.name}’s chat on {day}</a>. The bright bars hold the three minutes that stood out most.</figcaption>
    </figure>
  )
}

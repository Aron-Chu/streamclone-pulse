import { useState } from 'react'
import type { MomentContext } from './MomentPreview.tsx'
import { safeEmoteArtUrl } from './MomentMedia.tsx'

/** The spark's drawing box: 21 bars 7 wide on a 10 step, 24 tall; the moment's own minute is the middle one. */
const STEP = 10, BAR = 7, HEIGHT = 24, MIDDLE = 10

/**
 * Chat per minute for the 21 minutes around the moment (Preview's chart and the
 * row's spark), from the context's consecutive samples. Offsets before the
 * stream start clamp to 0, so the minutes are counted back from the last
 * sample. A gap stays null, never zero.
 */
export function minutesAround(context: MomentContext, seconds: number): (number | null)[] {
  const values: (number | null)[] = Array.from({ length: 2 * MIDDLE + 1 }, () => null)
  const samples = context.samples
  const last = samples[samples.length - 1]
  if (!last) return values
  const lastMinute = Math.round((last.offsetSeconds - seconds) / 60)
  samples.forEach((sample, index) => {
    const minute = lastMinute - (samples.length - 1 - index)
    if (Math.abs(minute) <= MIDDLE && sample.messages !== null && Number.isFinite(sample.messages) && sample.messages >= 0) values[minute + MIDDLE] = sample.messages
  })
  return values
}

const minuteName = (offset: number) => offset === 0 ? 'This minute' : `${offset < 0 ? '−' : '+'}${Math.abs(offset)} min`
const counted = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

/**
 * L1: chat per minute, 10 minutes either side of the moment, its own minute in
 * the accent. Measured numbers only: a minute with none is a flat gap, never a
 * zero. Nothing when no minute has a number. Hover names each minute.
 */
export function MomentSpark({ context, seconds }: { context: MomentContext; seconds: number }) {
  const values = minutesAround(context, seconds)
  const known = values.filter((value): value is number => value !== null)
  if (!known.length) return null
  const max = Math.max(1, ...known)
  const own = values[MIDDLE]
  return <svg className="pl-spark" viewBox={`0 0 ${(values.length - 1) * STEP + BAR} ${HEIGHT}`} preserveAspectRatio="none" role="img"
    aria-label={`Chat per minute, 10 minutes either side; this minute ${own === null ? 'has no numbers' : `${own.toLocaleString()} messages`}`}>
    {values.map((value, index) => {
      const name = minuteName(index - MIDDLE)
      if (value === null) return <rect key={index} className="pl-spark-gap" x={index * STEP} y={HEIGHT - 1} width={BAR} height={1}><title>{`${name}: no numbers`}</title></rect>
      const height = Math.max(2, Math.round(value / max * (HEIGHT - 2)))
      return <rect key={index} className={index === MIDDLE ? 'pl-spark-on' : undefined} x={index * STEP} y={HEIGHT - height} width={BAR} height={height} rx={1.5}>
        <title>{`${name}: ${value.toLocaleString()} messages`}</title></rect>
    })}
  </svg>
}

/** True when the spark has a minute to draw. */
export function hasSpark(context: MomentContext, seconds: number): boolean {
  return minutesAround(context, seconds).some(value => value !== null)
}

function EmoteChip({ emote }: { emote: MomentContext['topEmotes'][number] }) {
  const [failed, setFailed] = useState<string | null>(null)
  const src = safeEmoteArtUrl(emote.staticImageUrl)
  const art = src && failed !== src ? src : undefined
  return <li title={`${emote.name}: ${emote.count.toLocaleString()} uses that minute`}>
    {art ? <img src={art} alt={emote.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(art)} /> : <b>{emote.name}</b>}
    {emote.count.toLocaleString()}
  </li>
}

/** Chat's top three emotes that minute with their uses; the name stands in when the art is missing or fails. "Example" on sample numbers. */
export function MomentEmoteChips({ context }: { context: MomentContext }) {
  const top = context.topEmotes.filter(emote => counted(emote.count)).slice(0, 3)
  if (!top.length && context.provenance !== 'fixture') return null
  return <div className="pl-emotes-line">
    {context.provenance === 'fixture' ? <span className="pl-row-sample">Example</span> : null}
    {top.length ? <ul className="pl-emotes" aria-label="Chat’s top emotes that minute">
      {top.map((emote, index) => <EmoteChip key={`${emote.provider ?? ''}-${emote.name}-${index}`} emote={emote} />)}
    </ul> : null}
  </div>
}

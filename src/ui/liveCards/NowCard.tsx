import { useEffect, useRef, useState } from 'react'
import type { LiveHeatEmote } from '@streampulse/pulse-core'
import { subscribeChatSeconds, type ChatEmote } from '../../content/chatSpeed.ts'
import { getPrimaryVideo } from '../../content/twitch.ts'
import type { LiveCardsProps } from '../../shared/liveCardsContract.ts'
import { emoteUrl } from '../recapBest/shared.tsx'
import { t } from '../uiText.ts'
import { catchUpRollups } from './catchUp.ts'

/** A spike stays up at least this long, so it never blinks. */
const HOT_SECONDS = 5
const WIDE = 640

/**
 * "Right now": chat's speed, calm most of the time. When chat spikes, the
 * picture on screen that second and the emote chat is using fade in, then it
 * settles. One picture and one emote. The picture is drawn in this tab and
 * never kept or sent. Off until someone turns it on (Settings > Panel).
 */
export function NowCard({ login, payload, backendUrl }: Pick<LiveCardsProps, 'login' | 'payload' | 'backendUrl'>) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [speed, setSpeed] = useState<number | null>(null)
  const [hot, setHot] = useState(false)
  const [emote, setEmote] = useState<{ name: string; src: string } | null>(null)
  useEffect(() => {
    let until = 0
    const face = (from: ChatEmote | undefined): void => { if (from?.src) setEmote({ name: from.name, src: from.src }) }
    const stop = subscribeChatSeconds(login, second => {
      setSpeed(second.perMinute)
      if (second.started) {
        until = Date.now() + HOT_SECONDS * 1000
        draw(canvas.current)
        setEmote(null)
        face(second.started.leader ?? second.emotes[0])
      } else if (second.spike) face(second.spike.leader)
      setHot(Boolean(second.spike) || Date.now() < until)
    })
    return () => { stop(); setSpeed(null); setHot(false) }
  }, [login])

  // Until a second of chat has been read here, Pulse's own last full minute stands in.
  const read = catchUpRollups(payload).filter(row => !row.missing && !row.unrecorded && row.chatCount > 0)
  const rollup = read[read.length - 1]
  const shown = speed ?? rollup?.chatCount
  if (shown == null) return null
  const top = rollup?.topEmotes?.[0] as unknown as LiveHeatEmote | undefined
  const src = emote?.src ?? emoteUrl(top, backendUrl)
  return (
    <section className="pln" data-now-card="" data-hot={hot || undefined} aria-label={t('Right now')}>
      <canvas ref={canvas} aria-hidden="true" />
      <p className="pln-l">{hot ? t('Chat is spiking') : t('Right now')} · {t('chat/min')}</p>
      <p className="pln-n">{shown.toLocaleString('en-US')}</p>
      <span className="pln-e" aria-hidden="true">{src ? <img src={src} alt="" style={{ height: 56, maxWidth: 90, objectFit: 'contain' }} /> : null}</span>
    </section>
  )
}

function draw(canvas: HTMLCanvasElement | null): void {
  const video = getPrimaryVideo()
  const context = canvas?.getContext('2d')
  if (!canvas || !context) return
  canvas.width = WIDE
  canvas.height = Math.round(WIDE * 9 / 16)
  // No picture to draw leaves the card dark, with the emote and the number.
  if (video && video.readyState >= 2 && video.videoWidth) context.drawImage(video, 0, 0, canvas.width, canvas.height)
}

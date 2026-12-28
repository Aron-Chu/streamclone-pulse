import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import av1 from '../../../demo/film/beside-chat-1280.webm'
import h264 from '../../../demo/film/beside-chat-1280.mp4'
import small from '../../../demo/film/beside-chat-720.mp4'
import poster from '../../../demo/film/beside-chat-poster.webp'
import { useSiteChrome } from '../../../lib/siteChrome'
import { useMatchMedia } from '../../hooks/useMatchMedia'
import { DEMO_PLAY_EVENT, takeDemoPlayRequest } from './demoPlayEvent'
import './landingDemoFilm.css'

/** It starts by itself once this much of it shows, and rests again when less does. */
const SEEN = 0.4

const ENGLISH = {
  label: 'The StreamPulse panel beside Twitch chat: it takes new backgrounds, marks the minute chat spikes, and that moment becomes a clip.',
  play: 'Play video',
  pause: 'Pause video',
}

/** The visitor asked the browser to save data: the picture stays until they press Play. */
const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true

/** A browser that refuses (low power mode), or a file that fails to load, leaves the picture and the Play button. */
const start = (el: HTMLVideoElement) => { void el.play()?.catch((error: unknown) => { if ((error as Error)?.name === 'NotSupportedError') el.pause() }) }

/**
 * The front page's demo: a silent 20-second loop beside its Pause button (WCAG 2.2.2). It plays while it is on screen,
 * and stays paused once the visitor pauses it. Reduced motion shows the first picture until Play is pressed; nothing
 * but that picture is downloaded before the first play. The hero's cue starts it from the top.
 */
export function LandingDemoFilm() {
  const words = useSiteChrome().demo?.video ?? ENGLISH
  const reduced = useMatchMedia('(prefers-reduced-motion: reduce)')
  const video = useRef<HTMLVideoElement>(null)
  /** The visitor's own choice, which scrolling never overrides; null until they press the button. */
  const wants = useRef<boolean | null>(null)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const el = video.current
    if (!el) return undefined
    let seen = false
    // Asking for calm (the footer's Calm backgrounds, or the system setting) ends an earlier Play.
    if (reduced && wants.current) wants.current = null
    const allowed = () => wants.current ?? !(reduced || savesData())
    const settle = () => { if (seen && allowed()) start(el); else el.pause() }

    const watch = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
      seen = entries[entries.length - 1]!.intersectionRatio >= SEEN
      settle()
    }, { threshold: [0, SEEN] })
    watch?.observe(el)

    const onCue = () => {
      takeDemoPlayRequest()
      if (reduced || savesData()) return
      wants.current = null
      el.currentTime = 0
      settle()
    }
    // A cue pressed while this code was still loading: the video is at its start already.
    takeDemoPlayRequest()
    window.addEventListener(DEMO_PLAY_EVENT, onCue)
    return () => {
      watch?.disconnect()
      window.removeEventListener(DEMO_PLAY_EVENT, onCue)
    }
  }, [reduced])

  const toggle = () => {
    const el = video.current
    if (!el) return
    wants.current = el.paused
    if (el.paused) start(el)
    else el.pause()
  }

  return (
    <div className="sl-film">
      <video
        ref={video}
        className="sl-film__video"
        width={1280}
        height={720}
        poster={poster}
        aria-label={words.label}
        muted
        loop
        playsInline
        disablePictureInPicture
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      >
        <source src={small} type="video/mp4" media="(max-width: 647px)" />
        <source src={av1} type='video/webm; codecs="av01.0.05M.10"' />
        <source src={h264} type="video/mp4" />
      </video>
      <button type="button" className="sl-film__btn" onClick={toggle}>
        {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
        {playing ? words.pause : words.play}
      </button>
    </div>
  )
}

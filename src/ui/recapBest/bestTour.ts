import { formatMomentOffset, momentClockDisplay, type LiveHeatPoint } from '@streampulse/pulse-core'
import { adShowing } from '../../content/adShowing.ts'
import { getPrimaryVideo } from '../../content/twitch.ts'
import type { JumpResult } from '../jumpMomentAction.ts'
import { t } from '../uiText.ts'
import { fill, type TourStop } from './bestMoments.ts'
import { createDock, type Dock } from './tourDock.ts'

/**
 * Plays a few moments of this VOD back to back in Twitch's own player: each
 * from just before chat reacted to just after, then the next. It only ever
 * seeks, plays and pauses. A viewer who seeks somewhere else has left the
 * tour, so it ends and leaves them there. One tour runs in a tab at a time.
 */
export interface TourInput {
  /** The VOD and which list of its moments, so a card knows its own tour. */
  key: string
  stops: TourStop[]
  /** What the bar and a screen reader call it. */
  title: string
  figure: (point: LiveHeatPoint) => { value: string; note: string; name?: string; image?: string }
  /** The panel's own jump: a checked seek that also picks the minute on the graph. */
  jump: (point: LiveHeatPoint) => JumpResult
  /** Catch up plays a stream that is still live: how to go back to it. After the last moment it goes by itself. */
  backToLive?: () => void
}

export interface TourState {
  key: string
  index: number
  minute: number
  playing: boolean
  done: boolean
}

const TICK_MS = 250
/** How far outside its moment the player may be before it counts as the viewer's own seek. */
const STRAY_SECONDS = 3
const STRAY_TICKS = 4
/** Shorter starts have no place worth going back to. */
const RETURN_AFTER_SECONDS = 30
/** How long the last screen says so before a Catch up goes back to the stream. */
const LIVE_AFTER_TICKS = 16

let state: TourState | null = null
let stop: (() => void) | undefined
let toggle: (() => void) | undefined
const listeners = new Set<() => void>()

function publish(next: TourState | null): void {
  if (JSON.stringify(next) === JSON.stringify(state)) return
  state = next
  listeners.forEach(listener => listener())
}

export const tourState = (): TourState | null => state
export function subscribeToTour(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const endTour = (): void => stop?.()
export const toggleTour = (): void => toggle?.()

export function startTour(input: TourInput): void {
  endTour()
  const { stops, figure } = input
  const opened = getPrimaryVideo()
  if (!opened || stops.length === 0) return
  const path = location.pathname
  const cameFrom = opened.currentTime
  let index = 0
  let wanted = 0
  let moving = false
  let stray = 0
  let done = false
  let waited = 0
  let over = false
  let problem = ''

  const finish = (): void => {
    if (over) return
    over = true
    window.clearInterval(timer)
    dock.remove()
    stop = toggle = undefined
    publish(null)
  }
  const video = (): HTMLVideoElement | null => getPrimaryVideo()
  const play = (): void => { void video()?.play()?.catch(() => undefined) }

  /** One seek at a time: presses made during one go straight to the last one asked for. */
  const go = async (next: number): Promise<void> => {
    wanted = Math.min(stops.length - 1, Math.max(0, next))
    done = false
    waited = 0
    problem = ''
    draw()
    if (moving) return
    moving = true
    try {
      do {
        index = wanted
        draw()
        const target = stops[index]!
        const answer = await Promise.resolve(input.jump(target.point)).catch(() => null)
        if (over) return
        // No answer: the panel was hidden or busy, so the player is moved directly.
        const player = video()
        if (!answer && player) player.currentTime = target.from
        problem = answer && !answer.ok ? answer.text : ''
      } while (index !== wanted)
    } finally {
      moving = false
      stray = 0
    }
    if (!problem) play()
    draw()
  }

  const togglePlay = (): void => {
    if (done) { void go(0); return }
    const player = video()
    if (!player) return
    if (player.paused) play()
    else player.pause()
  }
  const back = (): void => {
    const player = video()
    finish()
    if (!player) return
    player.currentTime = cameFrom
    void player.play()?.catch(() => undefined)
  }
  const live = input.backToLive && (() => { finish(); input.backToLive!() })
  const dock: Dock = createDock(opened, {
    title: input.title,
    count: stops.length,
    onPrevious: () => void go((moving ? wanted : index) - 1),
    onNext: () => void go((moving ? wanted : index) + 1),
    onToggle: togglePlay,
    onBack: live ? { text: t('Back to live'), run: live, live: true } : cameFrom > RETURN_AFTER_SECONDS ? { text: fill('Back to {time}', { time: formatMomentOffset(cameFrom) }), run: back } : undefined,
    onClose: finish,
  })

  function draw(): void {
    if (over) return
    const at = stops[wanted]!
    const player = video()
    const shown = figure(at.point)
    const playing = !done && player != null && !player.paused
    dock.show({
      index: wanted,
      progress: moving || !player ? 0 : Math.min(1, Math.max(0, (player.currentTime - at.from) / (at.to - at.from))),
      playing,
      done,
      time: momentClockDisplay(at.point).text,
      figure: shown,
      problem,
    })
    publish({ key: input.key, index: wanted, minute: Math.floor(at.point.offsetSeconds / 60), playing, done })
  }

  const tick = (): void => {
    const player = video()
    if (location.pathname !== path || (!player && ++stray > STRAY_TICKS * 5)) return finish()
    // Pressing play on Twitch's own player after the last one is moving on.
    if (done && player && !player.paused) return finish()
    if (done && live && ++waited > LIVE_AFTER_TICKS) return live()
    if (!player || moving || done || problem || player.seeking || adShowing()) return draw()
    const at = stops[index]!
    const now = player.currentTime
    if (now < at.from - STRAY_SECONDS || now > at.to + STRAY_SECONDS) {
      // A few ticks in a row: Twitch swaps players around an ad.
      if (++stray >= STRAY_TICKS) finish()
      return
    }
    stray = 0
    if (now >= at.to || player.ended) {
      if (index < stops.length - 1) { void go(index + 1); return }
      done = true
      player.pause()
    }
    draw()
  }
  const timer = window.setInterval(tick, TICK_MS)
  stop = finish
  toggle = togglePlay
  void go(0)
}

import { useEffect, useState, type RefObject } from 'react'
import { sendBackgroundMessage } from '../../content/bridge.ts'
import type { MinuteRange } from './bestMoments.ts'

const NONE: MinuteRange[] = []
/** Long enough to read twice; pointing at it or tabbing into it holds it. */
export const BRIEF_SECONDS = 12
const told = new Set<string>()

/** The minutes of this stream watched here. Empty unless History is on; they never leave this computer (src/background/watchedMinutes.ts). */
export function useWatched(stream: string | undefined): MinuteRange[] {
  const [seen, setSeen] = useState<{ stream: string; ranges: MinuteRange[] } | null>(null)
  useEffect(() => {
    if (!stream) return
    let current = true
    const ask = (): void => {
      void sendBackgroundMessage({ type: 'MOMENT_CAPTURE', action: 'watched', stream }).then(raw => {
        const reply = raw as { enabled?: boolean; watched?: MinuteRange[] } | undefined
        if (current && typeof reply?.enabled === 'boolean') setSeen({ stream, ranges: reply.enabled ? reply.watched ?? [] : [] })
      }, () => undefined)
    }
    ask()
    // Rows turn to "seen" while they watch.
    const timer = window.setInterval(() => { if (!document.hidden) ask() }, 60_000)
    return () => { current = false; window.clearInterval(timer) }
  }, [stream])
  return seen && seen.stream === stream ? seen.ranges : NONE
}

/** Wait while the heading is scrolled away or covered, pointed at, or holds the focus. */
const waits = (box: HTMLElement | null): boolean => {
  if (!box) return true
  const root = box.getRootNode() as Document | ShadowRoot
  const { x, y, width, height } = box.getBoundingClientRect()
  const top = root.elementFromPoint?.(x + width / 2, y + height / 2)
  return top !== undefined && !box.contains(top) || box.matches(':hover') || box.contains(root.activeElement)
}

/** Shows once a stream per page, for a few seconds the viewer could actually see it. Each row keeps saying "seen" after it goes. */
export function useBrief(stream: string | undefined, wanted: boolean, box: RefObject<HTMLElement | null>): boolean {
  const [gone, setGone] = useState<string | null>(null)
  const show = Boolean(stream && wanted && gone !== stream && !told.has(stream))
  useEffect(() => {
    if (!show || !stream) return
    let left = BRIEF_SECONDS
    const timer = window.setInterval(() => {
      if (document.hidden || waits(box.current)) return
      left -= 1
      if (left > 0) return
      told.add(stream)
      setGone(stream)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [show, stream])
  return show
}

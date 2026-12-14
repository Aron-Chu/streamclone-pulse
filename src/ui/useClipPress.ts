import { resolveTwitchClipTarget } from '../content/clipPressCore.ts'
import { useEffect, useState } from 'react'
import { buildChange } from '../shared/backgroundResponse.ts'
import type { ClipPresser, ClipPressNote } from '../shared/clipPressContract.ts'
import { hostedChunkLoader } from './hostedChunk.ts'

/**
 * The press of Twitch's own Clip control, from content/clip-press.js: at once
 * when the worker has already injected it, else after one ask. Null when it
 * cannot load; a later call asks again.
 */
export const loadClipPress = hostedChunkLoader(
  'CLIP_PRESS_SCRIPT',
  // Checked by shape: a page element named __pulseClipPress can show through window's named access.
  () => typeof globalThis.__pulseClipPress === 'function' ? globalThis.__pulseClipPress : undefined,
)

/**
 * The bar's Clip button (Clip button board, 10 Dec 2026): `intent` loads the
 * press on hover or focus, `press` runs it on the viewer's click, and its one
 * line is `note`. The injected script owns the five-second rule.
 */
export function useClipPress(load: () => Promise<ClipPresser | null> = loadClipPress) {
  const [note, setNote] = useState<ClipPressNote | null>(null)
  // Twitch updates its drag transform during viewport layout. Correct it
  // once resizing settles. No new script request and no native Clip hooks.
  useEffect(() => {
    let timer: number
    const resize = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (typeof globalThis.__pulseClipPress === 'function') globalThis.__pulseClipPress()
      }, 150)
    }
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      clearTimeout(timer)
    }
  }, [])
  return {
    note,
    intent: load,
    press: () => {
      const path = location.pathname
      void load().then(run => {
        if (path !== location.pathname) return
        if (run) run(setNote, resolveTwitchClipTarget(document))
        else setNote({ text: buildChange.note ?? 'Press Alt+X to clip', warn: true })
      })
    },
  }
}

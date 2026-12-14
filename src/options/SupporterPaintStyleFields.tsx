import { useEffect, useId, useState } from 'react'
import {
  DEFAULT_SUPPORTER_PAINT,
  SUPPORTER_PAINT_KEY,
  normalizeSupporterPaintStyle,
  type SupporterPaintStyle,
} from '../shared/supporterPaint.ts'
import { SUPPORTER_LOOKS_KEY, SUPPORTER_MOTIONS, normalizeSupporterLooks, type SupporterLook, type SupporterMotion } from '../shared/supporterLook.ts'
import { getSupporterLooks, getSupporterPaintStyle, normalizePulseWallpaper, setSupporterLooks } from '../shared/storage.ts'
import type { WallpaperRecipe } from '../shared/wallpaperContract.ts'
import type { SupporterFinishId } from '../ui/supporterFinish.ts'
import { SupporterLock } from './SupporterCardTag.tsx'

/**
 * The profile's paint motion (stored as wave and sheen), as saved. Your look
 * writes it with the backdrop when a look is equipped; this follows the stored
 * value only, so a write that failed never shows as saved.
 *
 * Unlike the finish, it is not checked by the server: it only describes how a
 * verified finish moves, so choosing it unlocks nothing.
 */
export function useSupporterPaintStyle() {
  const [style, setStyle] = useState<SupporterPaintStyle>(DEFAULT_SUPPORTER_PAINT)
  useEffect(() => {
    let alive = true
    void getSupporterPaintStyle().then(next => { if (alive) setStyle(next) }).catch(() => { /* Keep the default. */ })
    const changes = globalThis.chrome?.storage?.onChanged
    const listener = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'sync' && items[SUPPORTER_PAINT_KEY]) setStyle(normalizeSupporterPaintStyle(items[SUPPORTER_PAINT_KEY].newValue))
    }
    changes?.addListener(listener)
    return () => { alive = false; changes?.removeListener(listener) }
  }, [])
  return { style }
}

/** A Supporter's saved looks, synced with their other settings. `write` throws when the write fails. */
export function useSavedLooks() {
  const [looks, setLooks] = useState<SupporterLook[]>([])
  useEffect(() => {
    let alive = true
    void getSupporterLooks().then(next => { if (alive) setLooks(next) }).catch(() => { /* None shown. */ })
    const changes = globalThis.chrome?.storage?.onChanged
    const listener = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'sync' && items[SUPPORTER_LOOKS_KEY]) setLooks(normalizeSupporterLooks(items[SUPPORTER_LOOKS_KEY].newValue, normalizePulseWallpaper))
    }
    changes?.addListener(listener)
    return () => { alive = false; changes?.removeListener(listener) }
  }, [])
  async function write(next: SupporterLook[]) {
    const previous = looks
    setLooks(normalizeSupporterLooks(next, normalizePulseWallpaper))
    try {
      await setSupporterLooks(next)
    } catch (error) {
      setLooks(previous)
      throw error
    }
  }
  return { looks, write }
}

/**
 * What each Motion does today, said for the wallpaper being tried (call 5 ★B,
 * 11 Dec). Only the five wallpapers that move (the four from the Moving shelf
 * and Emote City) have motion of their own; Calm and Lively differ in the
 * title only until every wallpaper drifts (call 1, held for research).
 */
function motionHint(motion: SupporterMotion, moving: WallpaperRecipe | null): string {
  if (motion === 'still') return moving ? `Nothing moves: the title holds still and ${moving.name} shows its still frame.` : 'Nothing moves: the title holds still, and so does a wallpaper that moves.'
  const title = motion === 'shimmer' ? 'A light sweeps across the title now and then' : 'The title’s colours drift slowly'
  return moving ? `${title}, and ${moving.name} moves with chat and settles when it’s quiet.` : `${title}. A wallpaper that moves follows chat.`
}

/**
 * Motion, one row for the whole look (call 5 ★B, 11 Dec): Still · Calm ·
 * Lively. It sets the title's motion (stored as wave and sheen, under its old
 * ids, so nothing stored changes until a pick) and, for a wallpaper that
 * moves, whether it follows chat or shows its still frame. Calm is the
 * default. A wallpaper set to its still frame before this row while the
 * title moves (or the other way round) is said once, and any pick sets both.
 * Under reduced motion everything shows still, and the row says so.
 */
export function SupporterMotionField({ motion, finish, moving, wallpaperStill, onChoose, onPlaySample, disabled = false, locked = false }: {
  motion: SupporterMotion
  finish: SupporterFinishId | null
  /** The wallpaper being tried, when it is one that moves. */
  moving: WallpaperRecipe | null
  /** That wallpaper is set to its still frame. */
  wallpaperStill: boolean
  onChoose: (next: SupporterMotion) => void
  /** Plays the sample stage's moving wallpaper again. */
  onPlaySample?: () => void
  disabled?: boolean
  /** Known not to be a Supporter: the row's name wears the lock. */
  locked?: boolean
}) {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const query = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!query) return
    const update = () => setReduced(query.matches)
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])
  const hint = useId()
  // Set apart before Motion was one row: the title and the wallpaper disagree.
  const split = moving && (motion === 'still') !== wallpaperStill ? moving : null
  const plays = moving !== null && !wallpaperStill && !reduced && onPlaySample
  // A row as on the board (S1, 29 Nov): its name and what it does, the choices as one segmented control.
  return <fieldset className="pulse-supporter-look-row pulse-supporter-seg-row" disabled={disabled} aria-describedby={hint} data-finish={finish ?? undefined} data-supporter-motion={motion}><legend>Motion{locked ? <SupporterLock /> : null}</legend>
    <span className="pulse-supporter-row-hint" id={hint}>{split
      ? `Set apart earlier: the title ${motion === 'still' ? 'holds still' : 'moves'} and ${split.name} ${wallpaperStill ? 'shows its still frame' : 'moves with chat'}. Pick one to set both.`
      : motionHint(motion, moving)}{plays ? <> <button type="button" className="pulse-link-btn pulse-wallpaper-replay" onClick={onPlaySample}>Play sample</button></> : null}</span>
    <div className="pulse-supporter-tiles pulse-supporter-seg">
      {SUPPORTER_MOTIONS.map(option => <label key={option.id} className="pulse-supporter-tile" title={option.description}>
        <input
          type="radio"
          name="supporter-motion"
          value={`motion-${option.id}`}
          aria-label={`${option.label} motion`}
          checked={split === null && motion === option.id}
          onChange={() => onChoose(option.id)}
        />
        <small>{option.label}</small>
      </label>)}
    </div>
    {reduced ? <p className="pulse-supporter-detail pulse-supporter-row-note" data-supporter-reduced-motion>Your system asks for less motion, so every look shows still here.</p> : null}
  </fieldset>
}

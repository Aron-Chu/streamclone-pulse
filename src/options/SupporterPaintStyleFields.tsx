import { useEffect, useId, useState } from 'react'
import {
  DEFAULT_SUPPORTER_PAINT,
  SUPPORTER_PAINT_KEY,
  normalizeSupporterPaintStyle,
  type SupporterPaintStyle,
} from '../shared/supporterPaint.ts'
import { SUPPORTER_LOOKS_KEY, SUPPORTER_MOTIONS, normalizeSupporterLooks, type SupporterLook, type SupporterMotion } from '../shared/supporterLook.ts'
import { getSupporterLooks, getSupporterPaintStyle, setSupporterLooks } from '../shared/storage.ts'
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
      if (area === 'sync' && items[SUPPORTER_LOOKS_KEY]) setLooks(normalizeSupporterLooks(items[SUPPORTER_LOOKS_KEY].newValue))
    }
    changes?.addListener(listener)
    return () => { alive = false; changes?.removeListener(listener) }
  }, [])
  async function write(next: SupporterLook[]) {
    const previous = looks
    setLooks(normalizeSupporterLooks(next))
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
 * Motion: one choice for how the paint moves (and whether the backdrop
 * drifts). Each pill carries a live sample in the paint being tried; under
 * reduced motion everything shows still, and the row says so.
 */
export function SupporterMotionField({ motion, finish, onChoose, disabled = false, locked = false }: {
  motion: SupporterMotion
  finish: SupporterFinishId | null
  onChoose: (next: SupporterMotion) => void
  disabled?: boolean
  /** Known not to be a Supporter: the row's name wears the lock, as Paint's does. */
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
  // A row as on the board (S1, 29 Nov): its name and what it does, the choices as one segmented control.
  return <fieldset className="pulse-supporter-look-row pulse-supporter-seg-row" disabled={disabled} aria-describedby={hint} data-finish={finish ?? undefined}><legend>Motion{locked ? <SupporterLock /> : null}</legend>
    <span className="pulse-supporter-row-hint" id={hint}>Still while you watch unless you pick one</span>
    <div className="pulse-supporter-tiles pulse-supporter-seg">
      {SUPPORTER_MOTIONS.map(option => <label key={option.id} className="pulse-supporter-tile" title={option.description}>
        <input
          type="radio"
          name="supporter-motion"
          value={`motion-${option.id}`}
          aria-label={`${option.label} motion`}
          checked={motion === option.id}
          onChange={() => onChoose(option.id)}
        />
        <small>{option.label}</small>
      </label>)}
    </div>
    {reduced ? <p className="pulse-supporter-detail pulse-supporter-row-note" data-supporter-reduced-motion>Your system asks for less motion, so every look shows still here.</p> : null}
  </fieldset>
}

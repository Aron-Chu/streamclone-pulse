import { t } from '../ui/uiText.ts'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { setPulseWallpaper, type PulseWallpaperPreference } from '../shared/storage.ts'
import { ChoicePicker } from '../ui/ChoicePicker.tsx'
import { useReducedMotion } from '../ui/motion/useReducedMotion.ts'
import { usePulseWallpaper } from '../ui/PulseWallpaper.tsx'
import { SAVE_FAILED } from '../ui/SaveStatus.tsx'
import { ISLAND_OPTIONS, readIslands, useStoredSetting, writeIslands } from '../ui/settingsWindow/sections.tsx'
import { ROWS } from '../ui/settingsWindow/settingsIndex.ts'
import { PillRange } from './PillRange.tsx'
import { SOLID_CARDS_NOTE, onWindows, useReducedTransparency } from './reducedTransparency.ts'
import { WallpaperCanvas, wallpaperRecipe } from './SupporterWallpaperField.tsx'

/** Card darkness (was Island shade): the wallpaper's card shade (`scrim`), the floor under the glass, as Shade was. */
const SHADE = { label: 'Card darkness', min: 40, max: 95, step: 5 } as const
const shadeLabel = (scrim: number) => `Card darkness, at least ${scrim}%`
const SHADE_HINT = 'How dark the cards get over your wallpaper, so text stays readable.'

/**
 * The live strip under Card darkness: a Right now and a Rising emotes look-alike over the wallpaper being
 * tried, as dark as the slider says. It sweeps the darkness up and down on its own (the stored value
 * is never touched) until the viewer moves the slider, and does not sweep under reduced motion.
 * Decoration only, so hidden from assistive tech.
 */
function CardDarknessStrip({ wallpaper, scrim }: { wallpaper: PulseWallpaperPreference; scrim: number }) {
  const recipe = wallpaperRecipe(wallpaper.key)
  const reduced = useReducedMotion()
  const first = useRef(scrim)
  const [touched, setTouched] = useState(false)
  const [swept, setSwept] = useState<number | null>(null)
  useEffect(() => { if (scrim !== first.current) setTouched(true) }, [scrim])
  useEffect(() => {
    if (reduced || touched) { setSwept(null); return }
    let value = scrim
    let dir = value <= SHADE.min ? 1 : -1
    const timer = setInterval(() => {
      if (document.hidden) return
      value = Math.max(SHADE.min, Math.min(SHADE.max, value + dir * SHADE.step))
      if (value <= SHADE.min || value >= SHADE.max) dir = -dir
      setSwept(value)
    }, 650)
    return () => clearInterval(timer)
    // The sweep starts from the value the viewer arrived with; it restarts only if motion is allowed again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, touched])
  const shown = swept ?? scrim
  return <div className="pulse-card-dark-strip" aria-hidden="true" data-card-darkness-strip="" data-sweeping={swept !== null ? '' : undefined} style={{ '--pulse-card-a': (shown / 100).toFixed(2) } as CSSProperties}>
    {recipe ? <WallpaperCanvas recipe={recipe} paint="none" seed={wallpaper.seed} winter={wallpaper.winter === true} /> : null}
    <div className="pulse-card-dark-cards">
      <div className="pulse-card-dark-card"><b>{t('Right now')}</b><span className="pulse-card-dark-num">17,054</span><small>viewers · 1.4× usual</small></div>
      <div className="pulse-card-dark-card"><b>{t('Rising emotes')}</b><span>glorp <em>+47</em></span><span>kittyJam <em>+21</em></span></div>
    </div>
  </div>
}

/**
 * Call 4 ★B (wallpaper rehaul, 11 Dec): while the computer asks for no
 * transparency, the one sentence for it (SOLID_CARDS_NOTE), at the top of
 * Looks and under Islands in Settings › Panel; on Windows the path to its
 * switch follows. Elsewhere the sentence stands alone (SEARCH-PROMPT.md Q5
 * asks for the macOS and ChromeOS paths). Nothing shows while transparency is on.
 * Under a row whose hint already says it (`pathOnly`), only the path shows,
 * so the fact is never said twice.
 */
export function TransparencyNote({ pathOnly = false }: { pathOnly?: boolean }) {
  const solid = useReducedTransparency()
  if (!solid) return null
  const windows = onWindows()
  if (pathOnly && !windows) return null
  return <p className="pulse-supporter-detail" data-supporter-transparency-note={windows ? 'windows' : 'other'}>
    {pathOnly ? `${t('Turn transparency on in')} ${t(WINDOWS_SWITCH)}.` : <>{t(SOLID_CARDS_NOTE)}{windows ? ` ${t('Turn them on in')} ${t(WINDOWS_SWITCH)}.` : null}</>}
  </p>
}

const WINDOWS_SWITCH = 'Windows Settings › Accessibility › Visual effects › Transparency effects'

/**
 * Hold to see glass (call 4 ★B): while it is held (pointer, or Space or Enter
 * from the keyboard), the preview shows its islands as glass; letting go puts
 * them back. A press-and-hold, not a switch. Only the preview: the panel
 * keeps following the computer's setting.
 */
function HoldToSeeGlass({ onPeek }: { onPeek: (held: boolean) => void }) {
  const [held, setHeld] = useState(false)
  const peek = useRef(onPeek)
  peek.current = onPeek
  const hold = (next: boolean) => { setHeld(next); peek.current(next) }
  // Leaving the page section while held lets go too.
  useEffect(() => () => peek.current(false), [])
  return <button
    type="button"
    className="pulse-secondary-btn pulse-supporter-peek"
    data-held={held ? '' : undefined}
    onPointerDown={event => { if (event.button === 0) hold(true) }}
    onPointerUp={() => hold(false)}
    onPointerLeave={() => { if (held) hold(false) }}
    onPointerCancel={() => hold(false)}
    onKeyDown={event => { if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) { event.preventDefault(); hold(true) } }}
    onKeyUp={event => { if (event.key === ' ' || event.key === 'Enter') hold(false) }}
    onBlur={() => { if (held) hold(false) }}
    onContextMenu={event => event.preventDefault()}
  >Hold to see glass</button>
}

/**
 * Islands in Looks (call 3 ★B, 11 Dec): Solid · Glass, the same setting,
 * picker and save as Settings › Panel (useStoredSetting), saved at once: it
 * is free, so it never waits for Equip look. With a wallpaper on, Island
 * shade under it (the wallpaper's card shade, tried with the rest of the look
 * until Equip look). Glass always adapts to the picture behind each island:
 * Steady is no longer offered, and one saved earlier is kept, said here, with
 * a way back.
 */
export function SupporterIslandsField({ wallpaper, worn, disabled, onShade, onAdapt, onPeek }: {
  /** The wallpaper being tried. */
  wallpaper: PulseWallpaperPreference
  /** A wallpaper is on (a key this build draws): Card darkness shows. */
  worn: boolean
  /** Busy or unknown: Card darkness waits; Islands itself is free and never does. */
  disabled: boolean
  onShade: (scrim: number) => void
  /** Drops a Steady saved before this row, so the islands adapt again. */
  onAdapt: () => void
  /** The sample shows glass while Hold to see glass is held. */
  onPeek?: (held: boolean) => void
}) {
  const [value, setValue, note] = useStoredSetting(readIslands, writeIslands)
  const solidSystem = useReducedTransparency()
  const hint = useId()
  const text = solidSystem ? SOLID_CARDS_NOTE
    : worn ? value === 'solid'
      ? 'A wallpaper always uses glass. Solid shows when no wallpaper is on.'
      : SHADE_HINT
      : value === 'glass'
        ? 'See-through islands on a soft violet light. Free, and saved at once, as in Settings › Panel.'
        : 'Free, and saved at once, as in Settings › Panel.'
  return <fieldset className="pulse-supporter-look-row pulse-supporter-seg-row pulse-supporter-islands" aria-describedby={hint} data-islands={value ?? 'pending'}>
    <legend>{ROWS.glass.label}</legend>
    <span className="pulse-supporter-row-hint" id={hint}>{text}</span>
    <ChoicePicker kind="density" groupLabel={ROWS.glass.label} options={ISLAND_OPTIONS} value={value} onChange={setValue} />
    {note}
    {worn ? <PillRange className="pulse-wallpaper-shade pulse-supporter-island-shade" label={SHADE.label} min={SHADE.min} max={SHADE.max} step={SHADE.step} value={wallpaper.scrim} disabled={disabled || solidSystem} ariaLabel={shadeLabel(wallpaper.scrim)} onChange={onShade} /> : null}
    {worn && !solidSystem ? <CardDarknessStrip wallpaper={wallpaper} scrim={wallpaper.scrim} /> : null}
    {worn && solidSystem && onPeek ? <div className="pulse-supporter-peek-hold"><HoldToSeeGlass onPeek={onPeek} /></div> : null}
    {worn && wallpaper.frost === 'steady' ? <p className="pulse-supporter-detail pulse-supporter-row-note" data-supporter-steady="">
      Your islands keep one shade for this wallpaper (Steady, set earlier).{' '}
      <button type="button" className="pulse-link-btn" disabled={disabled} onClick={onAdapt}>Let them adapt</button>
    </p> : null}
  </fieldset>
}

/**
 * The StreamPulse page's part of Settings › Panel's Islands row (call 3 ★B),
 * inside that row so a search for shade lands on it: Card darkness while a
 * wallpaper is saved, written at once like the rows around it, and the
 * transparency note. The Twitch tab's settings window has no room for it
 * under its size cap, so there Islands stands alone and Looks keeps the shade.
 */
export function IslandShadeSetting() {
  const stored = usePulseWallpaper()
  const solidSystem = useReducedTransparency()
  const [failed, setFailed] = useState(false)
  // The value being saved, shown until storage reports it.
  const [draft, setDraft] = useState<number | null>(null)
  useEffect(() => { setDraft(null) }, [stored.scrim])
  const scrim = draft ?? stored.scrim
  function save(next: number) {
    setDraft(next)
    setFailed(false)
    void setPulseWallpaper({ ...stored, scrim: next }).catch(() => { setDraft(null); setFailed(true) })
  }
  return <>
    {stored.key ? <div className="pulse-island-shade-field" data-island-shade="">
      <PillRange className="pulse-wallpaper-shade pulse-supporter-island-shade" label={SHADE.label} min={SHADE.min} max={SHADE.max} step={SHADE.step} value={scrim} disabled={solidSystem} ariaLabel={shadeLabel(scrim)} onChange={save} />
      <span className="pulse-sw-hint">{SHADE_HINT}</span>
      {solidSystem ? null : <CardDarknessStrip wallpaper={stored} scrim={scrim} />}
      {failed ? <span className="pulse-sw-hint pulse-save-failure" role="alert">{SAVE_FAILED}</span> : null}
    </div> : null}
    <TransparencyNote pathOnly />
  </>
}

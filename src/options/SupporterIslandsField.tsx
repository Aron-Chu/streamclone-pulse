import { t } from '../ui/uiText.ts'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import type { PulseWallpaperPreference } from '../shared/storage.ts'
import { useReducedMotion } from '../ui/motion/useReducedMotion.ts'
import { ROWS } from '../ui/settingsWindow/settingsIndex.ts'
import { PillRange } from './PillRange.tsx'
import { SOLID_CARDS_NOTE, onWindows, useReducedTransparency } from './reducedTransparency.ts'
import { WallpaperCanvas, wallpaperRecipe } from './SupporterWallpaperField.tsx'

/** Card darkness (was Island shade): the wallpaper's card shade (`scrim`), the floor under the glass, as Shade was. */
const SHADE = { label: 'Card darkness', min: 40, max: 95, step: 5 } as const
const shadeLabel = (scrim: number) => `Card darkness, at least ${scrim}%`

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

const WINDOWS_SWITCH = 'Windows Settings › Accessibility › Visual effects › Transparency effects'

/**
 * Cards in Fine-tune (Islands until 27 Dec; call 3 ★B, 11 Dec), only with a
 * wallpaper: Card darkness, the wallpaper's card shade, tried with the rest of
 * the look until Use on Twitch. The cards are glass over a wallpaper and plain
 * black without one, so there is no Solid · Glass choice (27 Dec). Glass always
 * adapts to the picture behind each island: Steady is no longer offered, and
 * one saved earlier is kept, said here, with a way back. While the computer asks
 * for no transparency the shade changes nothing, so one sentence stands in for
 * it, with the path to the switch on Windows (SEARCH-PROMPT.md Q5 asks for the
 * macOS and ChromeOS paths).
 */
export function SupporterIslandsField({ wallpaper, worn, disabled, onShade, onAdapt }: {
  /** The wallpaper being tried. */
  wallpaper: PulseWallpaperPreference
  /** A wallpaper is on (a key this build draws); without one there is nothing to darken and no row. */
  worn: boolean
  /** Busy or unknown: Card darkness waits. */
  disabled: boolean
  onShade: (scrim: number) => void
  /** Drops a Steady saved before this row, so the islands adapt again. */
  onAdapt: () => void
}) {
  const solidSystem = useReducedTransparency()
  const hint = useId()
  if (!worn) return null
  return <fieldset className="pulse-supporter-look-row pulse-supporter-seg-row pulse-supporter-islands" aria-describedby={hint}>
    <legend>{t(ROWS.cards.label)}</legend>
    {solidSystem ? (
      <p className="pulse-supporter-row-hint pulse-supporter-solid-note" id={hint}>{t(SOLID_CARDS_NOTE)}{onWindows() ? ` ${t('Turn them on in')} ${t(WINDOWS_SWITCH)}.` : null}</p>
    ) : <>
      <span className="pulse-supporter-row-hint" id={hint}>{t(ROWS.cards.hint)}</span>
      <PillRange className="pulse-wallpaper-shade pulse-supporter-island-shade" label={SHADE.label} min={SHADE.min} max={SHADE.max} step={SHADE.step} value={wallpaper.scrim} disabled={disabled} ariaLabel={shadeLabel(wallpaper.scrim)} onChange={onShade} />
      <CardDarknessStrip wallpaper={wallpaper} scrim={wallpaper.scrim} />
    </>}
    {wallpaper.frost === 'steady' ? <p className="pulse-supporter-detail pulse-supporter-row-note" data-supporter-steady="">
      Your cards keep one shade for this wallpaper (Steady, set earlier).{' '}
      <button type="button" className="pulse-link-btn" disabled={disabled} onClick={onAdapt}>Let them adapt</button>
    </p> : null}
  </fieldset>
}

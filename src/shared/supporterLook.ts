import type { PulseBannerMode, PulseBannerPreference } from './storage.ts'
import type { SupporterPaintStyle } from './supporterPaint.ts'

/**
 * A Supporter look: paint, motion and backdrop, chosen and equipped together.
 *
 * Motion is one choice over the stored wave and sheen, so the chat badge and
 * older builds keep reading the values they know. The backdrop has a style
 * (Afterglow, Emote rain or Drift) picked the way Quick settings picks it; Still
 * motion keeps Drift's marks still. A look without a style (an older record or
 * message) keeps the moving style already chosen, and Still motion stills it.
 * The crest is earned, never part of a look.
 */
export type SupporterMotion = 'still' | 'shimmer' | 'drift'
/** The header looks a Supporter can wear, in the order every picker shows them. */
export const LOOK_STYLES = [{ value: 'afterglow', label: 'Afterglow' }, { value: 'rain', label: 'Emote rain' }, { value: 'drift', label: 'Drift' }] as const
export type LookStyle = typeof LOOK_STYLES[number]['value']
export type SupporterLookFinish = 'glass' | 'etched' | 'halo' | null
/** `style` names the backdrop's style while it is on; a look without one keeps the stored style. */
export type SupporterLookExtras = { motion: SupporterMotion; backdrop: boolean; intensity: number; style?: LookStyle }
export type SupporterLook = SupporterLookExtras & { finish: SupporterLookFinish }

export const SUPPORTER_MOTIONS: ReadonlyArray<{ id: SupporterMotion; label: string; description: string; paint: SupporterPaintStyle }> = [
  { id: 'still', label: 'Still', description: 'Nothing moves', paint: { wave: 'smooth', sheen: 'none' } },
  { id: 'shimmer', label: 'Shimmer', description: 'A light sweeps across now and then', paint: { wave: 'smooth', sheen: 'sweep' } },
  { id: 'drift', label: 'Drift', description: 'The colours drift slowly', paint: { wave: 'aurora', sheen: 'glint' } },
]

/** Older wave and sheen pairs read as the nearest motion. */
export function motionOf(style: SupporterPaintStyle): SupporterMotion {
  return style.sheen === 'none' ? 'still' : style.wave === 'aurora' ? 'drift' : 'shimmer'
}

export function motionPaint(motion: SupporterMotion): SupporterPaintStyle {
  return (SUPPORTER_MOTIONS.find(option => option.id === motion) ?? SUPPORTER_MOTIONS[1]).paint
}

const isLookStyle = (value: unknown): value is LookStyle => value === 'afterglow' || value === 'rain' || value === 'drift'

/** The style a stored backdrop shows, as Quick settings names it: Still is Drift held still. */
export function lookStyleOf(mode: PulseBannerMode): LookStyle | null {
  return mode === 'off' ? null : mode === 'still' ? 'drift' : mode
}

/** The stored backdrop for a look, keeping the panel title and, without a style, the moving style already chosen. */
export function lookBanner(extras: SupporterLookExtras, title: string, current?: PulseBannerMode): PulseBannerPreference {
  const base = { intensity: extras.intensity, title }
  if (!extras.backdrop) return { mode: 'off', ...base }
  // The same rule as Quick settings: only Drift has marks for Still motion to hold.
  if (extras.style) return { mode: extras.style === 'drift' && extras.motion === 'still' ? 'still' : extras.style, ...base }
  const moving = isLookStyle(current) ? current : 'afterglow'
  return { mode: extras.motion === 'still' ? 'still' : moving, ...base }
}

/**
 * What equipping a look stores, given what this profile stores now. A motion
 * left as it was keeps its stored wave, sheen and backdrop movement, so an
 * older pair (Ripple and Glint, say) survives a backdrop-only change and the
 * chat badge's wave is not rewritten. The panel title is always kept. The
 * studio previews the same values it would store.
 */
export function lookStorage(extras: SupporterLookExtras, paint: SupporterPaintStyle, banner: PulseBannerPreference): { paint: SupporterPaintStyle; banner: PulseBannerPreference } {
  const next = lookBanner(extras, banner.title, banner.mode)
  if (motionOf(paint) !== extras.motion) return { paint: motionPaint(extras.motion), banner: next }
  const keepMode = extras.backdrop && banner.mode !== 'off' && (!extras.style || lookStyleOf(banner.mode) === extras.style)
  return { paint, banner: keepMode ? { ...next, mode: banner.mode } : next }
}

/** A look's motion and backdrop exactly as a message or stored record carries them (a style only with the backdrop on), or null. */
export function lookExtrasOf(value: unknown): SupporterLookExtras | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const styled = 'style' in raw
  if (Object.keys(raw).length !== (styled ? 4 : 3) || !SUPPORTER_MOTIONS.some(option => option.id === raw.motion) || typeof raw.backdrop !== 'boolean') return null
  if (typeof raw.intensity !== 'number' || !Number.isInteger(raw.intensity) || raw.intensity < 10 || raw.intensity > 70) return null
  if (styled && (!raw.backdrop || !isLookStyle(raw.style))) return null
  const extras: SupporterLookExtras = { motion: raw.motion as SupporterMotion, backdrop: raw.backdrop, intensity: raw.intensity }
  return styled ? { ...extras, style: raw.style as LookStyle } : extras
}

export function lookExtras(paint: SupporterPaintStyle, banner: PulseBannerPreference): SupporterLookExtras {
  const style = lookStyleOf(banner.mode)
  const extras: SupporterLookExtras = { motion: motionOf(paint), backdrop: style !== null, intensity: banner.intensity }
  return style ? { ...extras, style } : extras
}

/** Same motion and backdrop; a style is compared only when both looks name one. */
export function sameExtras(a: SupporterLookExtras, b: SupporterLookExtras): boolean {
  if (a.motion !== b.motion || a.backdrop !== b.backdrop) return false
  return !a.backdrop || (a.intensity === b.intensity && (!a.style || !b.style || a.style === b.style))
}

export function sameLook(a: SupporterLook, b: SupporterLook): boolean {
  return a.finish === b.finish && sameExtras(a, b)
}

/** Ready-made looks anyone can try. */
export const STARTER_LOOKS: ReadonlyArray<{ name: string; look: SupporterLook }> = [
  { name: 'Gold leaf', look: { finish: 'etched', motion: 'drift', backdrop: true, intensity: 40, style: 'afterglow' } },
  { name: 'Signal', look: { finish: 'glass', motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' } },
  { name: 'Bloom', look: { finish: 'halo', motion: 'still', backdrop: true, intensity: 30, style: 'afterglow' } },
  { name: 'Quiet', look: { finish: null, motion: 'still', backdrop: false, intensity: 35 } },
]
/**
 * The look a visitor starts on: the Supporter card's own header, Afterglow at
 * the panel's default strength with the default paint and motion, so the card
 * and the try-on show the same thing.
 */
export const SAMPLE_LOOK: SupporterLook = { finish: null, motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' }

const FINISH_LABELS = { glass: 'Glass', etched: 'Etched', halo: 'Halo' } as const

/** A starter's name, or undefined for a look of your own. */
export function starterName(look: SupporterLook): string | undefined {
  return STARTER_LOOKS.find(option => sameLook(option.look, look))?.name
}

/**
 * A starter's name, or the look described by its paint, motion and backdrop.
 * Two looks that differ anywhere get different names, so the shelf, its
 * Remove buttons and the notices can tell them apart.
 */
export function lookName(look: SupporterLook): string {
  const starter = starterName(look)
  if (starter) return starter
  const motion = SUPPORTER_MOTIONS.find(option => option.id === look.motion)?.label ?? 'Shimmer'
  // An older saved look names no style; its name stays the one it was saved under.
  const style = LOOK_STYLES.find(option => option.value === look.style)?.label ?? 'backdrop'
  return `${look.finish ? FINISH_LABELS[look.finish] : 'Default'} · ${motion} · ${look.backdrop ? `${style} ${look.intensity}%` : 'no backdrop'}`
}

export const SUPPORTER_LOOKS_KEY = 'supporterLooks'
export const MAX_SAVED_LOOKS = 4

export function normalizeSupporterLooks(value: unknown): SupporterLook[] {
  if (!Array.isArray(value)) return []
  const looks: SupporterLook[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const finish = item.finish === 'glass' || item.finish === 'etched' || item.finish === 'halo' ? item.finish : null
    const motion = item.motion === 'still' || item.motion === 'shimmer' || item.motion === 'drift' ? item.motion : 'shimmer'
    const intensity = typeof item.intensity === 'number' && Number.isFinite(item.intensity) ? Math.min(70, Math.max(10, Math.round(item.intensity / 5) * 5)) : 35
    const backdrop = item.backdrop === true
    // A style is kept only with the backdrop on; an older look without one keeps the style worn when it is equipped.
    const look: SupporterLook = backdrop && isLookStyle(item.style) ? { finish, motion, backdrop, intensity, style: item.style } : { finish, motion, backdrop, intensity }
    // A starter is always on the shelf already.
    if (!looks.some(existing => sameLook(existing, look)) && !STARTER_LOOKS.some(option => sameLook(option.look, look))) looks.push(look)
    if (looks.length === MAX_SAVED_LOOKS) break
  }
  return looks
}

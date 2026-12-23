import type { PulseBannerMode, PulseBannerPreference, PulseWallpaperPreference } from './storage.ts'
import type { SupporterPaintStyle } from './supporterPaint.ts'

/**
 * A Supporter look: paint, motion and backdrop, chosen and equipped together.
 *
 * Motion is one choice over the stored wave and sheen, so the chat badge and
 * older builds keep reading the values they know. The backdrop has a style:
 * Afterglow, or Still (its line held still). A look without a style (an older
 * record or message) wears Afterglow, and Still motion stills it. Emote rain
 * and Drift were retired on 8 Dec (H1) and read as Afterglow.
 * The crest is earned, never part of a look.
 *
 * Since the wallpaper rehaul (call 7 ★B, 11 Dec) a look holds its wallpaper
 * too, in Settings only: `wallpaper` is the whole stored wallpaper setting,
 * with `key: null` for a look with none. A look saved before then has no
 * `wallpaper` and keeps the one being worn. The server and the chat badge
 * never see it: the extras below are all they read.
 */
export type SupporterMotion = 'still' | 'shimmer' | 'drift'
/** The header looks a Supporter can wear, in the order every picker shows them. */
export const LOOK_STYLES = [{ value: 'afterglow', label: 'Afterglow' }, { value: 'still', label: 'Still' }] as const
export type LookStyle = typeof LOOK_STYLES[number]['value']
export type SupporterLookFinish = 'glass' | 'etched' | 'halo' | null
/** `style` names the backdrop's style while it is on; a look without one keeps the stored style. */
export type SupporterLookExtras = { motion: SupporterMotion; backdrop: boolean; intensity: number; style?: LookStyle }
export type SupporterLook = SupporterLookExtras & { finish: SupporterLookFinish; wallpaper?: PulseWallpaperPreference }

/**
 * Motion, one row for the whole look (call 5 ★B, 11 Dec): Still, Calm and
 * Lively. The ids are the stored ones from before (still, shimmer, drift), so
 * nobody's saved motion changes: Shimmer reads as Calm and Drift as Lively.
 * Settings also sets the wallpaper's own `still` with it (Still: its still
 * frame; Calm or Lively: it follows chat).
 */
export const SUPPORTER_MOTIONS: ReadonlyArray<{ id: SupporterMotion; label: string; description: string; paint: SupporterPaintStyle }> = [
  { id: 'still', label: 'Still', description: 'Nothing moves', paint: { wave: 'smooth', sheen: 'none' } },
  { id: 'shimmer', label: 'Calm', description: 'A light sweeps across the title now and then', paint: { wave: 'smooth', sheen: 'sweep' } },
  { id: 'drift', label: 'Lively', description: 'The title’s colours drift slowly', paint: { wave: 'aurora', sheen: 'glint' } },
]

/** Older wave and sheen pairs read as the nearest motion. */
export function motionOf(style: SupporterPaintStyle): SupporterMotion {
  return style.sheen === 'none' ? 'still' : style.wave === 'aurora' ? 'drift' : 'shimmer'
}

export function motionPaint(motion: SupporterMotion): SupporterPaintStyle {
  return (SUPPORTER_MOTIONS.find(option => option.id === motion) ?? SUPPORTER_MOTIONS[1]).paint
}

/** A style as a record or message carries it; the retired Emote rain and Drift read as Afterglow. */
const lookStyleIn = (value: unknown): LookStyle | undefined => value === 'afterglow' || value === 'rain' || value === 'drift' ? 'afterglow' : value === 'still' ? value : undefined

/** The style a stored backdrop shows, or null when it is off. */
export function lookStyleOf(mode: PulseBannerMode): LookStyle | null {
  return mode === 'off' ? null : mode
}

/** The stored backdrop for a look, keeping the panel title; without a style, Afterglow, or Still with Still motion. */
export function lookBanner(extras: SupporterLookExtras, title: string): PulseBannerPreference {
  const base = { intensity: extras.intensity, title }
  if (!extras.backdrop) return { mode: 'off', ...base }
  if (extras.style) return { mode: extras.style, ...base }
  return { mode: extras.motion === 'still' ? 'still' : 'afterglow', ...base }
}

/**
 * What equipping a look stores, given what this profile stores now. A motion
 * left as it was keeps its stored wave, sheen and backdrop movement, so an
 * older pair (Ripple and Glint, say) survives a backdrop-only change and the
 * chat badge's wave is not rewritten. The panel title is always kept. The
 * studio previews the same values it would store.
 */
export function lookStorage(extras: SupporterLookExtras, paint: SupporterPaintStyle, banner: PulseBannerPreference): { paint: SupporterPaintStyle; banner: PulseBannerPreference } {
  const next = lookBanner(extras, banner.title)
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
  const style = lookStyleIn(raw.style)
  if (styled && (!raw.backdrop || !style)) return null
  const extras: SupporterLookExtras = { motion: raw.motion as SupporterMotion, backdrop: raw.backdrop, intensity: raw.intensity }
  return style ? { ...extras, style } : extras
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

/** Two wallpaper settings that look the same: with none worn, its pattern and shade do not matter. */
export function sameWallpaper(a: PulseWallpaperPreference, b: PulseWallpaperPreference): boolean {
  return a.key === b.key && (a.key === null || (a.seed === b.seed && a.scrim === b.scrim && (a.frost ?? 'adapt') === (b.frost ?? 'adapt') && !a.still === !b.still && !a.winter === !b.winter))
}

/** Same paint, motion and backdrop; a wallpaper is compared only when both looks hold one (an older look keeps the one worn). */
export function sameLook(a: SupporterLook, b: SupporterLook): boolean {
  return a.finish === b.finish && sameExtras(a, b) && (!a.wallpaper || !b.wallpaper || sameWallpaper(a.wallpaper, b.wallpaper))
}

/**
 * Ready-made looks anyone can try, each with its wallpaper (call 7 ★B, 11 Dec);
 * Quiet wears none. Each wallpaper is its default pattern and shade (seed 1,
 * scrim 40), and none of the four moves, so Motion leaves them as they are.
 * Written out as plain objects (no helper call), so a bundle that never shows
 * the starters drops them whole (twitch.js gets no bytes from them).
 */
export const STARTER_LOOKS: ReadonlyArray<{ name: string; look: SupporterLook }> = [
  { name: 'Gold leaf', look: { finish: 'etched', motion: 'drift', backdrop: true, intensity: 40, style: 'afterglow', wallpaper: { key: 'sunrise', seed: 1, scrim: 40 } } },
  { name: 'Signal', look: { finish: 'glass', motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow', wallpaper: { key: 'aurora', seed: 1, scrim: 40 } } },
  { name: 'Bloom', look: { finish: 'halo', motion: 'still', backdrop: true, intensity: 30, style: 'afterglow', wallpaper: { key: 'terrazzo', seed: 1, scrim: 40 } } },
  { name: 'Quiet', look: { finish: null, motion: 'still', backdrop: false, intensity: 35, wallpaper: { key: null, seed: 1, scrim: 40 } } },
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
  const motion = SUPPORTER_MOTIONS.find(option => option.id === look.motion)?.label ?? 'Calm'
  // An older saved look names no style; its name stays the one it was saved under.
  const style = LOOK_STYLES.find(option => option.value === look.style)?.label ?? 'backdrop'
  return `${look.finish ? FINISH_LABELS[look.finish] : 'Default'} · ${motion} · ${look.backdrop ? `${style} ${look.intensity}%` : 'no backdrop'}`
}

export const SUPPORTER_LOOKS_KEY = 'supporterLooks'
export const MAX_SAVED_LOOKS = 4

/**
 * `wallpaper` reads a look's stored wallpaper (storage.ts' normalizePulseWallpaper);
 * without it, or for a look saved before looks held one, the look has none and keeps the worn one.
 */
export function normalizeSupporterLooks(value: unknown, wallpaper?: (value: unknown) => PulseWallpaperPreference): SupporterLook[] {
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
    const style = backdrop ? lookStyleIn(item.style) : undefined
    const base: SupporterLook = style ? { finish, motion, backdrop, intensity, style } : { finish, motion, backdrop, intensity }
    const look: SupporterLook = wallpaper && item.wallpaper && typeof item.wallpaper === 'object' ? { ...base, wallpaper: wallpaper(item.wallpaper) } : base
    // A starter is always on the shelf already.
    if (!looks.some(existing => sameLook(existing, look)) && !STARTER_LOOKS.some(option => sameLook(option.look, look))) looks.push(look)
    if (looks.length === MAX_SAVED_LOOKS) break
  }
  return looks
}

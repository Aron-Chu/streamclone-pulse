import type { UiCopy, UiLanguage } from '../shared/uiLanguage.ts'

declare global {
  // The overlay and its on-demand React chunks share one isolated world.
  // This is extension-owned copy only. Never translate Twitch or user data.
  var __pulseUiText: { language: UiLanguage; strings?: UiCopy } | undefined
}

/** English source strings are the fallback if the locale or a key is missing. */
export function t(english: string): string {
  const value = globalThis.__pulseUiText?.strings?.[english]
  return typeof value === 'string' ? value : english
}

export function uiLanguage(): UiLanguage {
  return globalThis.__pulseUiText?.language ?? 'en'
}

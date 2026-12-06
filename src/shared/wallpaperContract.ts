/**
 * The Supporter wallpaper engine ships in its own injected script
 * (content/wallpaper.js), so twitch.js carries only the small layer that asks
 * for it. Settings pages import the engine directly.
 *
 * Every wallpaper is drawn on the device from a recipe, a Paint and a seed:
 * nothing is downloaded. The Emotes shelf (and Emote rain) draws with emote
 * pictures the caller hands over; with none, it draws only its sky. The Moving
 * shelf's picture is its still frame; drawn bare, motion() moves it with chat.
 */
export type WallpaperPaint = 'none' | 'glass' | 'etched' | 'halo'

export type WallpaperShelf = { key: string; name: string; description: string }

export type WallpaperRecipe = {
  key: string
  name: string
  /** Can change while the page is open (Tonight's moon names tonight's phase). */
  description: string
  shelf: string
  /** The Paint this wallpaper was drawn for. Picking it suggests that Paint. */
  paint: WallpaperPaint
  /** Drawn with the chat's emote pictures. */
  emotes: boolean
  /** On the Moving shelf: it can move with the chat (motion), or show its still frame. */
  moving: boolean
  /** Pixel art keeps hard edges when scaled. */
  pixelArt: boolean
}

/** One moving background running over its canvas, on a layer of its own. */
export type WallpaperMotion = {
  /**
   * `level`: chat/min against the stream's usual pace (1 is usual; 0.25 or less is quiet, and it settles).
   * `spike`: any new value starts a 4 s burst (one meteor on Meteor on a spike).
   */
  pace: (level: number, spike?: number) => void
  /** The panel's form of pace: its minutes (the last ten finished ones make the usual pace) and chat/min now, if known. */
  follow: (minutes: ReadonlyArray<{ chatCount: number; finalized?: boolean; missing?: boolean }> | undefined, rate?: number, spike?: number) => void
  /** Ends the loop and removes the layer. */
  stop: () => void
}

export type WallpaperApi = {
  shelves: () => WallpaperShelf[]
  recipes: () => WallpaperRecipe[]
  /**
   * Draws into the canvas at its laid-out size. False when the key is unknown or drawing failed.
   * A retired key draws its nearest kept one. `bare`: a moving one's sky without its still frame, for motion().
   */
  paint: (canvas: HTMLCanvasElement, key: string, paint: WallpaperPaint, seed: number, bare?: boolean) => boolean
  /**
   * The pictures emote wallpapers draw with, most used first, and the emotes
   * they came from (address and use count): a picture that failed to load is
   * left out, so each one finds its count by its address.
   */
  setSprites: (sprites: readonly HTMLCanvasElement[], emotes?: ReadonlyArray<{ url: string; n: number }>) => void
  /** Loads emote pictures for setSprites; a picture that fails or is not CORS-clean is skipped. */
  loadSprites: (urls: readonly string[]) => Promise<HTMLCanvasElement[]>
  /** Plain drawn faces for the Settings header-style preview, labelled there as stand-ins. */
  standInSprites: () => HTMLCanvasElement[]
  /** The kept wallpaper a saved key draws (itself, or the nearest one for a retired key), or null. */
  canonical: (key: string | null | undefined) => string | null
  /** Starts a moving background over a canvas painted bare. Null for a still one, or when reduced motion is asked for. */
  motion: (canvas: HTMLCanvasElement, key: string) => WallpaperMotion | null
}

declare global {
  /** Registered by content/wallpaper.js, or by an extension page that imports it. */
  var __pulseWallpaper: WallpaperApi | undefined
}

export {}

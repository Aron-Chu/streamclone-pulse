/**
 * The Supporter wallpaper engine ships in its own injected script
 * (content/wallpaper.js), so twitch.js carries only the small layer that asks
 * for it. Settings pages import the engine directly.
 *
 * Every wallpaper is drawn on the device from a recipe, a Paint and a seed:
 * nothing is downloaded. The Emotes shelf (and Emote rain) draws with emote
 * pictures the caller hands over; with none, it draws only its sky. The Moving
 * shelf's picture is its still frame; drawn bare, motion() moves it with chat.
 * Emote City (Pixel & retro) is built from the chat the caller hands to
 * setChat; with none, it draws a made-up skyline.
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
  /** It can move with the chat (motion), or show its still frame: the Moving shelf, and Emote City. */
  moving: boolean
  /** Pixel art keeps hard edges when scaled. */
  pixelArt: boolean
  /** Built from the stream's chat per minute (setChat). */
  chat?: boolean
  /** Has a Winter mood, drawn only when picked (paint's `winter`), never by date. */
  winter?: boolean
}

/** One moving background running over its canvas, on a layer of its own. */
export type WallpaperMotion = {
  /**
   * `level`: chat/min against the stream's usual pace (1 is usual; 0.25 or less is quiet, and it settles).
   * `spike`: any new value starts a 4 s burst.
   */
  pace: (level: number, spike?: number) => void
  /** The panel's form of pace: its minutes (the last ten finished ones make the usual pace) and chat/min now, if known. */
  follow: (minutes: ReadonlyArray<{ chatCount: number; finalized?: boolean; missing?: boolean }> | undefined, rate?: number, spike?: number) => void
  /** Ends the loop and removes the layer. */
  stop: () => void
}

export type WallpaperApi = {
  spotlight?: (root: HTMLElement, close: (() => void) | null, open: (page: 'wallpapers' | 'updates') => void) => void
  shelves: () => WallpaperShelf[]
  recipes: () => WallpaperRecipe[]
  /**
   * Draws into the canvas at its laid-out size. False when the key is unknown or drawing failed.
   * A retired key draws its nearest kept one. `bare`: a moving one's sky without its still frame, for motion().
   * `winter`: the Winter mood, for a recipe that has one.
   */
  paint: (canvas: HTMLCanvasElement, key: string, paint: WallpaperPaint, seed: number, bare?: boolean, winter?: boolean) => boolean
  /**
   * The pictures emote wallpapers draw with, most used first, and the emotes
   * they came from (address and use count): a picture that failed to load is
   * left out, so each one finds its count by its address.
   */
  setSprites: (sprites: readonly HTMLCanvasElement[], emotes?: ReadonlyArray<{ url: string; n: number }>) => void
  /** Loads emote pictures for setSprites; a picture that fails or is not CORS-clean is skipped. */
  loadSprites: (urls: readonly string[]) => Promise<HTMLCanvasElement[]>
  /**
   * The stream's minutes, oldest first, as motion's follow takes them (a missing minute has no data), or none.
   * Chat wallpapers draw with them on their next paint; without them they draw a made-up skyline.
   */
  setChat?: (minutes: ReadonlyArray<{ chatCount: number; missing?: boolean }> | null | undefined) => void
  /** Plain drawn faces for the Settings header-style preview, labelled there as stand-ins. */
  standInSprites: () => HTMLCanvasElement[]
  /** The kept wallpaper a saved key draws (itself, or the nearest one for a retired key), or null. */
  canonical: (key: string | null | undefined) => string | null
  /** Starts a moving background over a canvas painted bare. Null for a still one, or when reduced motion is asked for. */
  motion: (canvas: HTMLCanvasElement, key: string) => WallpaperMotion | null
  /**
   * Hands the engine Emote City's drawing (src/supporter/wallpaper/city.ts' emoteCity): content/wallpaper-city.js
   * calls it when the worker injects it, extension pages at once. Until then Emote City draws its sky alone.
   */
  city?: (make: (...parts: never[]) => unknown) => void
  /** The same for the six redrawn wallpapers (src/supporter/wallpaper/scenes.ts), from content/wallpaper-scenes.js. */
  scenes?: (make: (...parts: never[]) => unknown) => void
  /** The painted wallpaper as the panel's glass islands read it for their frost (src/ui/panelFrost.ts), or null when it can't be read. */
  grid?: (canvas: HTMLCanvasElement) => WallpaperGrid | null
}

/** A painted wallpaper read at one sixth of its size. Colours are `[r, g, b]`. */
export type WallpaperGrid = {
  /** The brightest colour anywhere on it. */
  hi: number[]
  /** The brightest colour under `rect`, given the canvas' own box (both in CSS pixels). */
  under: (box: DOMRect, rect: DOMRect) => number[]
}

/** Fired on a canvas the engine paints again on its own (Emote City's drawing arriving), so the panel reads its frost again. */
export const WALLPAPER_REPAINT_EVENT = 'pulse-wallpaper-repaint'

declare global {
  /** Registered by content/wallpaper.js, or by an extension page that imports it. */
  var __pulseWallpaper: WallpaperApi | undefined
}

export {}

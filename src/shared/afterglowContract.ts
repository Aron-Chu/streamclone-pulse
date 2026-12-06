/**
 * Contract between the Twitch content script and `content/afterglow.js`, the
 * lazily injected script that draws the Afterglow header look
 * (src/supporter/afterglow.ts). The content script asks the worker for the
 * script the first time a header shows Afterglow; the script registers one
 * function in the extension's isolated world and draws nothing by itself.
 * Extension pages (settings) import the same module directly, so they
 * register it at load and never ask the worker.
 */
export interface AfterglowOptions {
  /** The line's colour and the colour a spike heats it to, as #rrggbb. */
  color?: string
  hot?: string
  /** 0 to 1; the backdrop's intensity setting. */
  intensity?: number
  /** CSS pixels from the canvas's bottom edge to the resting line. */
  lineFromBottom?: number
  /** The header title: it brightens while the pulse passes under it, and is left as it was after. */
  title?: HTMLElement | null
  /** A sample header with no live chat: the resting line stays still and only a spike moves it. */
  still?: boolean
  /** Where a travelling pulse is (0 = left edge, 1 = right; -1 when none) and how strong it still is. */
  onFront?: (x: number, strength: number) => void
  /** The shaders failed after all (they compile after the first paint, so creation cannot report it); keep the plain line. */
  onUnavailable?: () => void
}

export interface AfterglowApi {
  /** Chat messages per minute, from the panel's own live numbers. */
  setRate(perMinute: number): void
  /** A spike on the chart, or the try-on's Replay. It only plays light. */
  spike(): void
  setColor(color: string, hot: string): void
  setIntensity(value: number): void
  destroy(): void
}

/** Null when this browser has no WebGL2; the header then keeps its plain line. */
export type AfterglowCreate = (canvas: HTMLCanvasElement, options?: AfterglowOptions) => AfterglowApi | null

declare global {
  /** Registered by content/afterglow.js, or by an extension page that imports it. */
  var __pulseAfterglow: AfterglowCreate | undefined
}

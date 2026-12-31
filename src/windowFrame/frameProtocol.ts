/*
 * What the Settings window (a Twitch tab's content script) and its framed My
 * Moments page (src/windowFrame/) agree on. The window picks the view in the
 * frame's address when it opens it; the frame posts one thing back, a bare
 * close, when Escape is pressed inside it. Nothing private crosses, and the
 * frame reads no message. A look being tried goes through the extension's own
 * storage on this device, never through Twitch's page (panelTryOn.ts).
 */

/** The framed page, as web_accessible_resources lists it. */
export const WINDOW_FRAME_DOCUMENT = 'window-frame/index.html'
/** The framed Supporter page (board supporter-door ★2A): the same rules; its address says Account, or which window it sits in beside the panel (panelTryOn.ts). */
export const WINDOW_FRAME_SUPPORTER_DOCUMENT = 'window-frame/supporter.html'
/** The frame's only message to the tab around it: close the window. */
export const WINDOW_FRAME_CLOSE = 'streampulse-window-frame-close'
/** The only page the window sits on (the manifest's match for the frame). */
export const WINDOW_FRAME_PARENT_ORIGIN = 'https://www.twitch.tv'

/**
 * Whether this build lets Twitch's tabs frame the page: the manifest lists it
 * (Chrome and Edge). Without it (Firefox) My Moments and Supporter stay StreamPulse page links.
 */
export function windowFrameAvailable(document: string = WINDOW_FRAME_DOCUMENT): boolean {
  try {
    const listed = chrome.runtime.getManifest().web_accessible_resources ?? []
    return (listed as ReadonlyArray<string | { resources?: string[] }>).some(entry => typeof entry === 'object' && !!entry.resources?.includes(document))
  } catch {
    return false
  }
}

export interface FrameView {
  /** The channel the window opened over, when there is one. */
  login: string | null
  /** Every channel; always so without a channel. */
  all: boolean
}

/** The view in the frame's address: `#this:<login>`, `#all:<login>` or `#all`. */
export function windowFrameHash(view: FrameView): string {
  return view.login ? `#${view.all ? 'all' : 'this'}:${view.login}` : '#all'
}

/** The address's view; anything else lists every channel. */
export function frameView(hash: string): FrameView {
  const match = /^#(this|all)(?::([a-z0-9_]{1,25}))?$/.exec(hash)
  const login = match?.[2] ?? null
  return { login, all: match?.[1] !== 'this' || !login }
}

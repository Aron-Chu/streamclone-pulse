/**
 * The served streamer summary's own clock, kept out of the shared entry: only a page served with one needs
 * usualLocalTime.ts. `main.tsx` loads it before the app draws, so the reader never sees the reference clock change.
 */
let clock: typeof import('./usualLocalTime') | null = null

export const loadUsualClock = async (): Promise<void> => { clock = await import('./usualLocalTime') }

/** Keeps a summary in `root` on the reader's clock while it is on screen. Returns its cleanup. */
export function keepUsualSummaryLocal(root: ParentNode): () => void {
  if (!root.querySelector('[data-usual]')) return () => {}
  if (clock) return clock.keepUsualSummaryLocal(root)
  let stop: (() => void) | null = () => {}
  loadUsualClock().then(() => { if (stop) stop = clock!.keepUsualSummaryLocal(root) }, () => undefined)
  return () => { stop?.(); stop = null }
}

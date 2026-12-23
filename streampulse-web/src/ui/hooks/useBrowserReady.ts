import { useSyncExternalStore } from 'react'

const noSubscription = () => () => {}

/**
 * False in the prerender and while React hydrates served markup, true afterwards
 * (and from the first render of a page that is not hydrated). Read browser-only
 * values (privacy signals, window.location) behind it, so the first client render
 * matches the served page and React then shows the browser's real values.
 */
export function useBrowserReady(): boolean {
  return useSyncExternalStore(noSubscription, () => true, () => false)
}

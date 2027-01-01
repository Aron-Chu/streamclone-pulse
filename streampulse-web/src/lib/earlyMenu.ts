/**
 * The phone Menu before the app starts: in the served page the button opens the bar's own links as a
 * native popover, no script needed. This remembers that they were open, so the app's drawer opens in
 * their place instead of asking for a second tap.
 */
export const HEADER_LINKS_ID = 'site-links'

let open = false

/** Call as the entry script starts, while the served page is still on screen. */
export function watchEarlyMenu(): void {
  const links = document.getElementById(HEADER_LINKS_ID)
  open = false
  if (!links) return
  try {
    open = links.matches(':popover-open')
  } catch {
    return // A browser without popovers: the served button does nothing, so there is nothing to keep.
  }
  // Closing it again (a tap beside it, Escape) counts too. The app removing the links reports nothing.
  links.addEventListener('beforetoggle', (event) => { open = (event as ToggleEvent).newState === 'open' })
}

/** Whether the served Menu was open when the app took the page over, for the first header that mounts. */
export function takeEarlyMenu(): boolean {
  const was = open
  open = false
  return was
}

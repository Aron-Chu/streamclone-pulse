import { PULSE_HOST_Z_INDEX } from '../ui/overlayStyles.ts'

/** Non-destructive Twitch DOM tweaks while Pulse sidebar snap is active. */



export const TWITCH_SIDEBAR_HIDE_STYLE_ID = 'streamclone-pulse-sidebar-hide'



const HIDE_RULES = `

  [data-a-target="chat-room-header"] h2,

  [data-test-selector="chat-room-header"] h2,

  [data-a-target="chat-room-header"] [class*="stream-chat-header"] {

    visibility: hidden !important;

  }

  [data-a-target="right-column__toggle-collapse-btn"],

  [data-a-target="collapse-chat"],

  [data-a-target="chat-viewers"],

  [data-a-target="community-tab"],

  [data-test-selector="chat-viewer-list"],

  button[aria-label*="Collapse" i][data-a-target="right-column__toggle-collapse-btn"],

  button[aria-label*="Expand" i][data-a-target="right-column__toggle-collapse-btn"],

  button[aria-label*="Community" i],

  button[aria-label*="Users in chat" i],

  button[aria-label*="Go back to Chat" i] {

    visibility: hidden !important;

    pointer-events: none !important;

  }

`



/** Pulse-only body chrome; Chat mode must leave native scrolling affordances intact. */
const PULSE_BODY_HIDE_RULES = `

  [data-a-target="chat-scrollable-area__scroll-button"],

  button[aria-label*="Scroll to bottom" i],

  button[aria-label*="scroll to recent" i],

  button[aria-label*="New messages" i] {

    display: none !important;

    pointer-events: none !important;

  }

  [data-a-target="chat-scrollable-area"],

  [data-test-selector="chat-scrollable-area"],

  .chat-scrollable-area__message-container,

  [data-a-target="chat-scrollable-area"] [role="log"] {

    scrollbar-width: none !important;

    -ms-overflow-style: none !important;

  }

  [data-a-target="chat-scrollable-area"]::-webkit-scrollbar,

  [data-test-selector="chat-scrollable-area"]::-webkit-scrollbar,

  .chat-scrollable-area__message-container::-webkit-scrollbar,

  [data-a-target="chat-scrollable-area"] [role="log"]::-webkit-scrollbar {

    display: none !important;

    height: 0 !important;

    width: 0 !important;

  }

`

/** Hide native chat messages while Pulse tab owns the sidebar body. */

const MESSAGES_HIDE_RULES = `

  [data-a-target="chat-scrollable-area"],

  [data-test-selector="chat-scrollable-area"],

  .chat-scrollable-area__message-container,

  [data-test-selector="chat-room-component-layout"] [role="log"],

  .channel-root__right-column [role="log"],

  [data-a-target="video-chat"] [role="log"],

  [data-a-target="video-chat"] .chat-scrollable-area__message-container,

  [data-a-target="video-chat"] [data-a-target="chat-scrollable-area"] {

    visibility: hidden !important;

  }

`



function sidebarHideStyleContent(hideMessages: boolean): string {

  return HIDE_RULES + (hideMessages ? PULSE_BODY_HIDE_RULES + MESSAGES_HIDE_RULES : '')

}



export function applyTwitchSidebarChromeHides(active: boolean, hideMessages = false): void {

  if (typeof document === 'undefined') return

  const existing = document.getElementById(TWITCH_SIDEBAR_HIDE_STYLE_ID)

  if (!active) {

    existing?.remove()

    return

  }

  const styleContent = sidebarHideStyleContent(hideMessages)

  if (existing) {

    if (existing.textContent === styleContent) return

    existing.textContent = styleContent

    return

  }

  const style = document.createElement('style')

  style.id = TWITCH_SIDEBAR_HIDE_STYLE_ID

  style.textContent = styleContent

  document.head.appendChild(style)

}

/**
 * Twitch draws its live-now toast, like its other onsite notifications, inside the top nav: a flex item at z-index
 * 1000, so the Pulse hosts above it covered the toast where it hangs over the chat header. While a toast shows, the
 * nav goes above the hosts and stays under Twitch's menus and dialogs (5000). The nav band never overlaps a host,
 * and theatre mode hides it.
 */
export const TWITCH_NOTIFICATION_LIFT_STYLE_ID = 'streamclone-pulse-notification-lift'
export const TWITCH_TOAST_NAV_SELECTOR = '.top-nav:has(.onsite-notifications-toast-manager > *)'

export function liftTwitchNotifications(on: boolean): void {
  if (typeof document === 'undefined') return
  const existing = document.getElementById(TWITCH_NOTIFICATION_LIFT_STYLE_ID)
  if (!on) { existing?.remove(); return }
  if (existing) return
  const style = document.createElement('style')
  style.id = TWITCH_NOTIFICATION_LIFT_STYLE_ID
  style.textContent = `${TWITCH_TOAST_NAV_SELECTOR} { z-index: ${PULSE_HOST_Z_INDEX + 2} !important; }`
  document.head.appendChild(style)
}

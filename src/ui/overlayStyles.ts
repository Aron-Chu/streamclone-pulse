import { theme } from './theme.ts'

/**
 * Above Twitch's page, theatre mode included (player 3000, chat column 3001), and below
 * Twitch's notification layer (--z-index-notification, 4000: the red banner and the cookie
 * banner) and its menu and dialog layer (.tw-dialog-layer, 5000), so those show over Pulse
 * instead of under it. At 4000 the hosts tied with the notification layer and won it, as they
 * come after Twitch's body. The live-now toast sits in the top nav instead (z 1000): see
 * liftTwitchNotifications in src/content/twitchSidebarChrome.ts.
 */
export const PULSE_HOST_Z_INDEX = 3999

export const overlayBaseStyles = `
  :host {
    display: block;
    /* Twitch resets every div to 'font: inherit', and a page's rule beats :host. */
    font-family: ${theme.font} !important;
    color: ${theme.textPrimary};
    pointer-events: none;
    position: fixed;
    z-index: ${PULSE_HOST_Z_INDEX};
    isolation: isolate;
    box-sizing: border-box;
  }
  * { box-sizing: border-box; }
  /* The component sheet loads after the first paint. Until the host is ready,
     its colours apply at once instead of fading in from browser-default grey. */
  :host(:not([data-pulse-ready])) *, :host(:not([data-pulse-ready])) *::before,
  :host(:not([data-pulse-ready])) *::after { transition: none !important; }
  button, input, select, textarea { font: inherit; }
  /* Keep mouse focus quiet while preserving the browser keyboard indicator. */
  button:focus:not(:focus-visible), input:focus:not(:focus-visible),
  select:focus:not(:focus-visible), textarea:focus:not(:focus-visible) { outline: none; }
  /* Placement animation is decided before shadow.css arrives. */
  .placement-right:not(.mode-mini):not(.mode-collapsed) { animation-name: pulse-in-right; }
  .pulse-hidden { display: none !important; }
  .pulse-sidebar-panel.pulse-shell { animation: none; }

`

// The shared component stylesheet is emitted as content/shadow.css and linked
// inside each shadow root. Only the host, input reset and first-paint rules
// need to run before that sheet is ready and the panel is revealed.
export const overlayStyles = overlayBaseStyles

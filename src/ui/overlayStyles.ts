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
    font-family: ${theme.font};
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
  .pulse-no-scrollbar { scrollbar-width: none; -ms-overflow-style: none; }
  .pulse-no-scrollbar::-webkit-scrollbar { display: none; }
  .pulse-root {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    pointer-events: none;
    font-family: ${theme.font};
    color: ${theme.textPrimary};
  }
  .pulse-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    pointer-events: auto;
    width: 100%;
    min-height: 0;
    overflow: auto;
    background: ${theme.panelShell};
    border: 1px solid ${theme.borderAccent};
    border-radius: ${theme.radiusPanel}px;
    box-shadow: 0 22px 60px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
    color: ${theme.textPrimary};
    font-family: ${theme.font};
    animation: pulse-in var(--pulse-motion-data) var(--pulse-ease-out) both;
  }
  .placement-right {
    position: fixed;
    top: 50%;
    right: 12px;
    transform: translateY(-50%);
    width: min(392px, calc(100vw - 24px));
    max-height: min(82vh, 760px);
    height: auto;
    flex: 0 0 auto;
  }
  .placement-sidebar.pulse-shell {
    height: 100%;
    min-height: 100%;
  }
  .placement-right:not(.mode-mini):not(.mode-collapsed) { animation-name: pulse-in-right; }
  .pulse-hidden { display: none !important; }
  .pulse-sidebar-panel.pulse-shell {
    animation: none;
    background: ${theme.bgCanvas};
    border: 0;
    border-radius: 0;
    box-shadow: none;
    backdrop-filter: none;
  }
`

// The shared component stylesheet is emitted as content/shadow.css and linked
// inside each shadow root. Keeping only the overlay shell inline avoids paying
// for the full stylesheet in the size-gated content-script IIFE.
export const overlayStyles = overlayBaseStyles

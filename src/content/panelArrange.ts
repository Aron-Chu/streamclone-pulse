import { PanelArrange } from '../ui/PanelArrange.tsx'

/**
 * Entry of `content/panel-arrange.js`: the live panel's edit mode. The worker
 * injects it into a Twitch tab (src/background/injectChunk.ts) on the
 * first hold or Arrange press, so it never counts against the content script's
 * size budget. It registers the view in the extension's isolated world and
 * draws nothing by itself; the overlay renders it in its own React tree
 * (src/shared/panelArrangeContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseArrange !== 'function') globalThis.__pulseArrange = PanelArrange

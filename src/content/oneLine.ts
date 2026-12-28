import { OneLine } from '../ui/OneLineChart.tsx'

/**
 * Entry of `content/one-line.js`: the panel's single graph. The worker injects
 * it into a Twitch tab (src/background/injectChunk.ts) the first time the chart
 * is set to one line, so it never counts against the content script's size
 * budget. It registers the view in the extension's isolated world and draws
 * nothing by itself; the overlay renders it in its own React tree
 * (src/shared/oneLineContract.ts).
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseOneLine !== 'function') globalThis.__pulseOneLine = OneLine

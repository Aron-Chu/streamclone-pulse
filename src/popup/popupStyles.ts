/**
 * Toolbar popup stylesheet. The popup is its own page, so it carries its own
 * small sheet instead of the overlay's shadow styles. Accent colours come from
 * the `--pulse-*` properties applyAccentTheme writes on <html>; the popup
 * follows the browser's light or dark scheme like other browser UI. Its
 * buttons are the shared set (buttonSet.ts) in the popup's own colours.
 */
import { buttonSetCss } from '../ui/buttonSet.ts'

export const popupStyles = `
:root {
  color-scheme: dark;
  --pp-page: #050505;
  --pp-card: #141415;
  --pp-well: #1f1f21;
  --pp-line: rgba(255, 255, 255, 0.08);
  --pp-line-strong: rgba(255, 255, 255, 0.16);
  --pp-hover: #1a1a1c;
  --pp-text: #f5f5f6;
  --pp-text-2: #dcdcde;
  --pp-text-3: #a8a8ac;
  --pp-ink: var(--pulse-accent-soft, #fff);
  --pp-chart: #a78bfa;
  --pp-chart-fill: color-mix(in srgb, var(--pp-chart) 16%, transparent);
  /* The picture melts into the dark page; on the light one it ends as a picture does. */
  --pp-shade-end: #050505;
  --pp-solid: #f5f5f6;
  --pp-solid-hover: #fff;
  --pp-on-solid: #0b0b0c;
  --pp-live: #f0322e;
  /* The bar is glass: what scrolls under it shows through. */
  --pp-glass: rgb(44 44 47 / 0.62);
  --pp-glass-solid: #2c2c2f;
  --pp-glass-hover: rgb(255 255 255 / 0.09);
  --pp-glass-edge: inset 0 1px 0.5px -0.5px rgb(255 255 255 / 0.32), 0 8px 22px rgb(0 0 0 / 0.4);
  /* The shared motion tokens: the press (T1) and the button set. */
  --pulse-motion-fast: 100ms;
  --pulse-motion-interactive: 140ms;
  --pulse-motion-data: 180ms;
  --pulse-motion-exit: 140ms;
  --pulse-ease-out: cubic-bezier(0.2, 0, 0, 1);
  --pulse-ease-standard: cubic-bezier(0.4, 0, 0.2, 1);
  --pulse-ease-in: cubic-bezier(0.4, 0, 1, 1);
  --pulse-ease-settle: linear(0, 0.42 9%, 0.78 20%, 0.97 32%, 1.06 44%, 1.04 56%, 1.01 72%, 1);
  /* MO8: the live dot's single ring when the popup opens, the one move longer than 240 ms. */
  --pulse-motion-ring: 900ms;
}
@media (prefers-color-scheme: light) {
  :root {
    color-scheme: light;
    --pp-page: #fff;
    --pp-card: #f4f4f5;
    --pp-well: #ededef;
    --pp-line: rgba(14, 14, 16, 0.1);
    --pp-line-strong: rgba(14, 14, 16, 0.2);
    --pp-hover: #f4f4f5;
    --pp-text: #0e0e10;
    --pp-text-2: #3a3a3e;
    --pp-text-3: #5c5c62;
    --pp-ink: #1f1f23;
    --pp-chart: #7c3aed;
    --pp-shade-end: rgb(5 5 5 / 0.86);
    --pp-solid: #111113;
    --pp-solid-hover: #2a2a2e;
    --pp-on-solid: #fff;
    --pp-glass: rgb(250 250 251 / 0.66);
    --pp-glass-solid: #f4f4f5;
    --pp-glass-hover: rgb(14 14 16 / 0.07);
    --pp-glass-edge: inset 0 1px 0.5px -0.5px #fff, 0 0 1px rgb(14 14 16 / 0.28), 0 6px 18px rgb(14 14 16 / 0.16);
  }
}

*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; background: var(--pp-page); }
body {
  width: 320px;
  color: var(--pp-text);
  font: 400 13px/1.4 Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  -webkit-font-smoothing: antialiased;
}
button { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--pp-ink); outline-offset: 2px; }
.pp-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

h2 { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: -0.005em; }

.pp-mark { width: 22px; height: 22px; border-radius: 6px; display: block; }
.pp-word { margin: 0; font-size: 14px; font-weight: 700; letter-spacing: -0.01em; }
.pp-bar { position: relative; z-index: 2; display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 0 14px; }
.pp-top { position: relative; padding-top: 10px; }
${buttonSetCss({ fg: 'var(--pp-text-2)', fgHi: 'var(--pp-text)', wash: 'var(--pp-line)', hover: 'var(--pp-line-strong)', ink: 'var(--pp-ink)', link: 'var(--pp-ink)', linkHi: 'var(--pp-text)', track: 'var(--pp-line-strong)' })}

/* The picture top. Its words sit on a picture nobody chose, so the shade under them is dark in both themes. */
.pp-hero { height: 132px; background: #141415; color: #f5f5f6; overflow: hidden; }
.pp-hero[data-live], [aria-busy] > .pp-hero { height: 188px; }
.pp-hero .pp-bar { pointer-events: none; }
.pp-scene { position: absolute; inset: 0; }
.pp-scene::after { content: ""; position: absolute; inset: 0; background: linear-gradient(rgb(5 5 5 / 0.72), rgb(5 5 5 / 0.62) 36px, transparent 44%, rgb(5 5 5 / 0.72) 74%, var(--pp-shade-end)); }
.pp-pic { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; animation: pp-fade 240ms ease backwards; transition: scale 500ms cubic-bezier(0.2, 0.8, 0.2, 1); }
.pp-hero:has(.pp-cap-link:hover) .pp-pic { scale: 1.035; }
/* No live picture: the streamer's photo, far out of focus. */
.pp-backdrop { position: absolute; inset: -20%; width: 140%; height: 140%; object-fit: cover; filter: blur(26px) saturate(1.2); opacity: 0.7; }
.pp-cap { position: absolute; z-index: 1; left: 0; right: 0; bottom: 0; padding: 0 14px 8px; display: flex; align-items: center; gap: 10px; color: inherit; text-decoration: none; }
.pp-cap-link { top: 0; align-items: flex-end; }
.pp-cap-link .pp-rate { padding-bottom: 8px; }
.pp-cap-link:focus-visible { outline: 2px solid #fff; outline-offset: -4px; border-radius: 12px; }
.pp-hero .pp-face { width: 36px; height: 36px; }
.pp-face { width: 30px; height: 30px; flex: none; border-radius: 50%; display: grid; place-items: center; object-fit: cover; background: #2c2c2f; color: #f5f5f6; font-size: 14px; font-weight: 700; }
.pp-who { flex: 1; min-width: 0; display: grid; gap: 1px; }
.pp-name { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.015em; line-height: 1.25; }
.pp-meta { margin: 0; font-size: 11.5px; color: #d6d6d8; }
.pp-name, .pp-meta, .pp-chan-row > :is(b, small) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-rate { font-size: 11.5px; color: var(--pp-text-3); white-space: nowrap; font-variant-numeric: tabular-nums; }
.pp-rate b { font-size: 14px; font-weight: 700; color: var(--pp-text); }
.pp-cap .pp-rate { color: #d6d6d8; line-height: 1.1; }
.pp-cap .pp-rate b { font-size: 20px; letter-spacing: -0.02em; color: #f5f5f6; }

/* Live, Offline and the live count: a small glass label at the end of the bar. */
.pp-pill { position: relative; margin: 0 -4px 0 auto; display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 14px; font-size: 12px; font-weight: 650; line-height: 1.35; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pp-hero .pp-pill { background: rgb(20 20 22 / 0.62); -webkit-backdrop-filter: blur(14px) saturate(1.5); backdrop-filter: blur(14px) saturate(1.5); }
.pp-pill::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--pp-live); }
.pp-pill:is([data-stale], [data-tone="offline"])::before { background: #a8a8ac; }
/* MO8: one ring around the live dot when the popup opens, then still. */
.pp-live-count::after { content: ""; position: absolute; left: 10px; top: 50%; width: 7px; height: 7px; margin-top: -3.5px; border-radius: 50%; border: 1.5px solid var(--pp-live); opacity: 0; animation: pp-ring var(--pulse-motion-ring) var(--pulse-ease-out) 1 both; }
.pp-live-count[data-stale]::after { display: none; }

.pp-pad { padding: 14px 14px 0; animation: pp-rise 240ms cubic-bezier(0.2, 0.8, 0.2, 1) backwards; }
.pp-pad :is(.pp-list, .pp-jumps) + h2, .pp-jumps + h2 { margin-top: 14px; }
.pp-list { list-style: none; margin: 6px -8px 0; padding: 0; }
:is(.pp-chan-row, .pp-jump) {
  display: grid; align-items: center; column-gap: 11px; min-height: 52px; padding: 5px 8px;
  border-radius: 12px; color: inherit; text-decoration: none;
  transition: background-color 120ms ease, transform var(--pulse-press-ms, var(--pulse-motion-interactive)) var(--pulse-ease-out);
}
:is(a.pp-chan-row, .pp-jump):hover { background: var(--pp-hover); }
/* The line under the name also runs under the rate, so a long game name still fits. */
.pp-chan-row { grid-template-columns: auto minmax(0, 1fr) auto; row-gap: 1px; }
.pp-chan-row > :is(b, .pp-rate) { line-height: 18px; }
.pp-chan-row > b { align-self: last baseline; font-size: 13.5px; font-weight: 700; }
.pp-chan-row > .pp-rate { align-self: last baseline; }
.pp-chan-row > small { grid-column: 2 / 4; align-self: start; font-size: 11.5px; color: var(--pp-text-3); font-variant-numeric: tabular-nums; }
.pp-thumb { position: relative; grid-row: 1 / 3; width: 75px; height: 42px; border-radius: 8px; overflow: hidden; display: grid; place-items: center; background: var(--pp-well); }
span.pp-chan-row > .pp-skel:not(.pp-thumb) { grid-row: 1 / 3; }

.pp-emotes { list-style: none; margin: 9px 0 0; padding: 0; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); }
.pp-emotes li { display: grid; justify-items: center; gap: 3px; min-width: 0; }
.pp-emotes small { font-size: 11px; color: var(--pp-text-3); font-variant-numeric: tabular-nums; }
.pp-emotes-pic { width: 32px; height: 32px; object-fit: contain; }
.pp-emotes-pic.pp-emote-name { width: 100%; padding: 0 2px; font-size: 11px; font-weight: 650; line-height: 32px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.pp-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.pp-label { margin: 0; font-size: 12px; color: var(--pp-text-3); }
.pp-row .pp-rate b { font-size: 17px; }
.pp-spark { display: block; width: 100%; height: 52px; margin-top: 8px; overflow: visible; }
.pp-spark-area { fill: var(--pp-chart-fill); animation: pp-fade 240ms ease both; }
.pp-spark-line {
  fill: none; stroke: var(--pp-chart); stroke-width: 2;
  stroke-linecap: round; stroke-linejoin: round;
  stroke-dasharray: 1; stroke-dashoffset: 0;
  animation: pp-draw 240ms cubic-bezier(0.45, 0, 0.2, 1) both;
}
.pp-spark-dot { fill: var(--pp-chart); }
/* MO8: the live point rings once after the line draws, then rests. */
.pp-spark-halo { fill: none; stroke: var(--pp-chart); stroke-width: 2; vector-effect: non-scaling-stroke; transform-box: fill-box; transform-origin: center; opacity: 0; animation: pp-ring var(--pulse-motion-ring) var(--pulse-ease-out) 240ms 1 both; }

/* One line of facts; only a long emote name gives way. */
.pp-facts { display: flex; justify-content: space-between; gap: 12px; margin: 14px 0 0; }
.pp-facts:not(:has(> :nth-child(3))) { justify-content: flex-start; gap: 36px; }
.pp-fact { flex: none; }
.pp-fact-emote { flex: 0 1 auto; min-width: 0; }
.pp-fact dt { font-size: 11.5px; color: var(--pp-text-3); white-space: nowrap; }
.pp-fact dd { margin: 2px 0 0; display: flex; align-items: center; gap: 5px; height: 22px; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pp-fact dd > span:not(.pp-sr) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.pp-emote { width: 22px; height: 22px; flex: none; object-fit: contain; }

.pp-note { margin: 0; font-size: 12px; color: var(--pp-text-2); }
.pp-row + .pp-note { margin-top: 8px; }
.pp-pad > .pp-note + :is(h2, .pp-jumps) { margin-top: 12px; }
.pp-note strong { display: block; color: var(--pp-text); font-size: 13px; font-weight: 650; }
.pp-problem { margin: 12px 14px 0; font-size: 12px; color: var(--pp-text-2); }
.pp-inline {
  border: 0; padding: 0; background: none;
  color: var(--pp-ink); font-weight: 650; text-decoration: underline; text-underline-offset: 2px;
  cursor: pointer;
}
.pp-say h1 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.015em; }
.pp-say p { margin: 4px 0 0; color: var(--pp-text-2); }
.pp-say + h2, .pp-say + .pp-jumps { margin-top: 14px; }

/* The one main button of a view: solid, in the page's own ink. */
.pp-primary.pulse-primary-btn { --pulse-btn-h: 42px; display: flex; width: 100%; margin-top: 14px; border-radius: 21px; font-weight: 700; background: var(--pp-solid); color: var(--pp-on-solid); }
.pp-primary.pulse-primary-btn:hover { background: var(--pp-solid-hover); filter: none; }
.pp-primary svg { width: 17px; height: 17px; }

.pp-jump { grid-template-columns: 36px minmax(0, 1fr); min-height: 46px; }
.pp-jump-icon { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--pp-well); color: var(--pp-ink); }
.pp-jump-icon svg { width: 17px; height: 17px; }
.pp-jump-text { display: grid; gap: 1px; min-width: 0; }
.pp-jump-text > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-jump-text b { font-size: 13.5px; font-weight: 700; }
.pp-jump-text small { font-size: 11.5px; color: var(--pp-text-3); }

.pp-skel { border-radius: 6px; background: var(--pp-well); animation: pp-pulse 1.2s ease-in-out infinite alternate; }
.pp-hero .pp-skel { background: #2c2c2f; }
.pp-who > .pp-skel + .pp-skel { margin-top: 5px; }
.pp-face.pp-skel { border-radius: 50%; }

/* The glass bar: it floats over the page and stays put when a tall view scrolls under it. */
.pp-dock {
  position: sticky; bottom: 10px; z-index: 3;
  display: flex; height: 54px; margin: 14px 10px 10px; padding: 0 5px;
  border-radius: 27px; background: var(--pp-glass); box-shadow: var(--pp-glass-edge);
  -webkit-backdrop-filter: blur(18px) saturate(1.6); backdrop-filter: blur(18px) saturate(1.6);
}
.pp-dock-item {
  flex: 1 1 auto; min-width: 44px; margin: 4px 0; padding: 0 4px;
  display: grid; justify-items: center; align-content: center; gap: 3px;
  border: 0; border-radius: 23px; background: none; color: var(--pp-text-2);
  font-size: 11px; font-weight: 600; line-height: 1.35; text-decoration: none; cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, transform var(--pulse-press-ms, var(--pulse-motion-interactive)) var(--pulse-ease-out);
}
.pp-dock-item:hover { background: var(--pp-glass-hover); color: var(--pp-text); }
.pp-dock-item > span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-dock-item svg { width: 20px; height: 20px; flex: none; }

@keyframes pp-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes pp-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes pp-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
/* MO8: the board's ring, once: it grows from the dot to 3.2 times and fades out. */
@keyframes pp-ring { from { opacity: 0.9; transform: scale(1); } to { opacity: 0; transform: scale(3.2); } }
@keyframes pp-pulse { from { opacity: 0.55; } to { opacity: 1; } }

/* T1: one press for the popup's rows and bar, in at the fast length, back at the interactive one. */
:is(a.pp-chan-row, .pp-jump, .pp-dock-item):active:not(:disabled, [aria-disabled="true"]) { --pulse-press-ms: var(--pulse-motion-fast); transform: scale(0.97); }

/* Reduced motion: no ring, no rise, no draw (MO8 included). */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  :is(a.pp-chan-row, .pp-jump, .pp-dock-item):active:not(:disabled, [aria-disabled="true"]) { transform: none; }
}
/* Windows' transparency switch: the glass turns solid. */
@media (prefers-reduced-transparency: reduce) {
  .pp-dock { background: var(--pp-glass-solid); -webkit-backdrop-filter: none; backdrop-filter: none; }
  .pp-hero .pp-pill { background: #141416; -webkit-backdrop-filter: none; backdrop-filter: none; }
}
@media (forced-colors: active) {
  .pp-dock, .pp-pill, .pp-primary, .pp-thumb { border: 1px solid CanvasText; }
}
`

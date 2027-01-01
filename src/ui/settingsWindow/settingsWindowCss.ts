import { brandLogoCssUrl } from '../../shared/brandPeak.ts'
import { theme } from '../theme.ts'

/**
 * The Settings window's styles (board settings-window, ★B). They ship inside
 * content/settings-window.js and render as a <style> beside the window, so
 * content/shadow.css and twitch.js carry none of them. The shared controls
 * (switches, choice cards, buttons) keep their styles from shadow.css.
 *
 * The StreamPulse page is the same window (Phase 2) and this is its shared sheet
 * for it: the panel title field, save tick and Undo pill live
 * here alone. The page's own sheet (src/options/hostStyles.ts) keeps what
 * the window lacks. On the page this sheet reaches the whole document, so rules
 * that would change Supporter, Account or Developer are scoped to .pulse-sw-card.
 *
 * Over Twitch the dialog is a full-viewport layer: the dim is its spot's
 * shadow, with a hole where the panel is (board settings-roomy, ★2A), and the
 * window sits beside the panel at the board's roomy sizes (★1B).
 *
 * Motion: the layer fades in at the data token while the window grows 0.98 →
 * 1, and both leave at the exit token; the lit hole takes 180 ms. The page does
 * not animate in. Nothing moves with reduced motion.
 *
 * Look (iOS glass, 30 Dec): one sheet of thick glass over Twitch, soft filled
 * groups, no outlines. The accent is white in here, so the only colours are the
 * reader's own picks and a switch that is on.
 */
const HAIR = 'rgb(255 255 255 / 0.1)'
const HOVER = 'rgb(255 255 255 / 0.08)'
/** A soft filled control (search, buttons, fields, pickers), and the same under the pointer. */
const FILL = 'rgb(255 255 255 / 0.12)'
const FILL_HI = 'rgb(255 255 255 / 0.2)'
/** Quiet text: white on glass, so it holds over any picture behind the window. */
const SOFT = 'rgb(255 255 255 / 0.72)'
/** An option you can pick sits on a second layer of glass, which over a white page is too pale for SOFT (4.02:1). */
const CHOICE = 'rgb(255 255 255 / 0.86)'
const SQUIRCLE = 'corner-shape: superellipse(1.4);'
const LIVE = ':not(:disabled, [aria-disabled="true"], [aria-busy="true"])'
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace'
const FOCUS = `outline: 2px solid ${theme.accentSoft}; outline-offset: 2px;`
const DIM = 'rgb(0 0 0 / 0.5)'
// Around the lit panel the dim is a touch deeper, as on the board.
const DIM_LIT = 'rgb(0 0 0 / 0.55)'
const ROOMY = '.pulse-sw'

/** The window's neutral accent, white quiet text and faint lines; its framed pages (src/windowFrame/) take them too. */
export const NEUTRAL_ACCENT = '--pulse-accent-rgb: 255, 255, 255; --pulse-accent-soft-rgb: 255, 255, 255; --pulse-accent-soft: #fff; --pulse-accent-light: #fff; --pulse-accent-ink: #fff; --pulse-accent-strong: #fff; --pulse-accent-border: transparent; --pulse-on-accent: #0b0b0c; --pulse-ink-929293: rgb(255 255 255 / 0.72); --pulse-ink-a3a3a4: rgb(255 255 255 / 0.72); --pulse-tone-414142: rgb(255 255 255 / 0.1); --pulse-tone-0b0b0c: rgb(255 255 255 / 0.06);'

/** Groups, rows and controls under `scope`: the window and its framed pages draw the same ones. */
export const softControlRules = (scope: string) => `
${scope} :is(.pulse-quiet-btn, .pulse-secondary-btn, .pulse-icon-btn) { background: ${FILL}; border-color: transparent; color: #fff; }
${scope} :is(.pulse-quiet-btn, .pulse-secondary-btn, .pulse-icon-btn):hover${LIVE} { background: ${FILL_HI}; border-color: transparent; color: #fff; }
${scope} :is(.pulse-primary-btn, .pulse-quiet-btn, .pulse-secondary-btn, .pulse-icon-btn) { border-radius: 99px; }
${scope} .pulse-btn-i { opacity: 1; }
${scope} .pulse-settings-toggle { background: rgb(255 255 255 / 0.24); height: 29px; width: 48px; }
${scope} .pulse-settings-toggle:checked { background: #30b855; }
${scope} .pulse-settings-toggle::after { height: 25px; left: 2px; top: 2px; width: 25px; }
${scope} .pulse-settings-toggle:checked::after { background: #fff; transform: translateX(19px); }
${scope} .pulse-settings-choice-card { background: ${HOVER}; border-color: transparent; border-radius: 14px; color: ${CHOICE}; }
${scope} .pulse-settings-choice-card:hover { background: ${FILL}; border-color: transparent; }
${scope} .pulse-settings-choice-grid:not([data-kind="accent"], [data-kind="density"], [data-kind="placement"], [data-kind="tile"]) .pulse-settings-choice-card-active.pulse-settings-choice-card-active { background: ${FILL_HI}; border-color: transparent; color: #fff; }
/* Pictures to pick from (★ Lift, 30 Dec): the others sit back, the one picked comes forward with a white tick. */
${scope} .pulse-settings-choice-grid:is([data-kind="placement"], [data-kind="tile"]) { gap: 14px 16px; padding: 4px 2px; }
${scope} .pulse-settings-choice-grid:is([data-kind="placement"], [data-kind="tile"]) .pulse-settings-choice-card { align-items: stretch; background: none; border: 0; border-radius: 16px; color: ${SOFT}; flex-direction: column; gap: 8px; padding: 0; position: relative; text-align: left; }
${scope} .pulse-settings-choice-grid:is([data-kind="placement"], [data-kind="tile"]) .pulse-settings-choice-card:is(:hover, .pulse-settings-choice-card-active) { background: none; color: #fff; }
${scope} .pulse-settings-choice-grid:is([data-kind="placement"], [data-kind="tile"]) strong { font-size: 14px; font-weight: 600; }
${scope} :is(.pulse-placement-mini, .pulse-look-mini) { border-radius: 16px; filter: brightness(.7); transition: filter var(--pulse-motion-data) var(--pulse-ease-out), scale var(--pulse-motion-data) var(--pulse-ease-out); }
${scope} .pulse-settings-choice-card:hover > :is(.pulse-placement-mini, .pulse-look-mini) { filter: brightness(1.1); }
${scope} .pulse-settings-choice-card.pulse-settings-choice-card-active > :is(.pulse-placement-mini, .pulse-look-mini) { box-shadow: 0 8px 30px rgb(255 255 255 / 0.13); filter: none; scale: 1.02; }
${scope} .pulse-settings-choice-grid[data-kind="accent"] { flex-wrap: wrap; gap: 8px; }
${scope} .pulse-settings-choice-grid[data-kind="accent"] .pulse-settings-choice-card.pulse-settings-choice-card { background: ${HOVER}; border: 0; border-radius: 99px; color: ${CHOICE}; gap: 9px; height: 40px; padding: 0 16px 0 10px; transform: none; width: auto; }
${scope} .pulse-settings-choice-grid[data-kind="accent"] .pulse-settings-choice-card.pulse-settings-choice-card:hover { background: ${FILL}; color: #fff; }
${scope} .pulse-settings-choice-grid[data-kind="accent"] .pulse-settings-choice-card.pulse-settings-choice-card-active { background: #fff; color: #0b0b0c; }
${scope} .pulse-settings-choice-grid[data-kind="accent"] strong { clip: auto; font-weight: 600; height: auto; overflow: visible; position: static; width: auto; }
${scope} .pulse-settings-choice-grid[data-kind="accent"] .pulse-settings-choice-swatch { border: 0; height: 20px; width: 20px; }
${scope} .pulse-settings-choice-card[aria-checked="true"] > .pulse-settings-choice-swatch { box-shadow: 0 0 0 1px rgb(0 0 0 / 0.25); }
${scope} .pulse-settings-choice-grid[data-kind="density"] { background: ${HOVER}; border: 0; border-radius: 99px; }
${scope} .pulse-settings-choice-grid[data-kind="density"]::before { background: ${FILL_HI}; border: 0; border-radius: 99px; }
${scope} .pulse-settings-choice-grid[data-kind="density"] .pulse-settings-choice-card { background: none; border-radius: 99px; color: ${CHOICE}; }
${scope} .pulse-settings-choice-grid[data-kind="density"] .pulse-settings-choice-card-active { color: #fff; }
${scope} .pulse-settings-toggle-row > .pulse-settings-choice-grid { flex: none; }
${scope} .pulse-settings-title-input { background-color: ${FILL}; border: 0; border-radius: 99px; color: #fff; min-height: 36px; padding: 0 14px; }
${scope} .pulse-settings-title-input::placeholder { color: ${SOFT}; }`

/**
 * ★1B's roomy sizes for a section's page under `scope`: the window over Twitch
 * takes them past 640 px wide, and its framed My Moments (src/windowFrame/,
 * a page the width of the window's pane) always does.
 */
export const roomyPageRules = (scope: string) => `
  ${scope} .pulse-sw-page { padding: 8px 24px 28px 18px; }
  ${scope} .pulse-sw-h { font-size: 28px; }
  ${scope} .pulse-sw-intro { font-size: 14px; margin: 3px 0 16px; }
  ${scope} .pulse-sw-onpanel { margin-bottom: 16px; }
  ${scope} .pulse-sw-card { margin-bottom: 16px; padding: 6px 18px; }
  ${scope} .pulse-sw-ct { font-size: 13px; padding-top: 8px; }
  ${scope} :is(.pulse-sw-row, .pulse-sw-card .pulse-settings-toggle-row) { min-height: 54px; padding: 10px 0; }
  ${scope} :is(.pulse-sw-row, .pulse-sw-card .pulse-settings-toggle-row .pulse-settings-label) { font-size: 15px; }
  ${scope} :is(.pulse-sw-hint, .pulse-sw-card .pulse-settings-hint) { font-size: 13px; }
  ${scope} .pulse-sw-field > :is(span, label):first-child { font-size: 13px; }`

export const SETTINGS_WINDOW_CSS = `
/* Pulse's host and root pass presses through to Twitch (pointer-events: none), and the window inherits that: take presses back. */
.pulse-sw { ${NEUTRAL_ACCENT} --pulse-btn-h: 32px; pointer-events: auto; background: #141416; border: 0; border-radius: 28px; ${SQUIRCLE} box-shadow: 0 30px 80px rgb(0 0 0 / 0.6); box-sizing: border-box; color: ${theme.textPrimary}; font-family: ${theme.font}; font-size: 13px; line-height: 1.4; max-height: none; max-width: none; overflow: hidden; padding: 0; }
dialog.pulse-sw-layer { background: none; border: 0; box-sizing: border-box; color: ${theme.textPrimary}; height: 100%; inset: 0; margin: 0; max-height: none; max-width: none; overflow: hidden; padding: 0; pointer-events: auto; position: fixed; width: 100%; }
dialog.pulse-sw-layer[open] { display: block; }
.pulse-sw-layer:not([data-sw-side]) { background: ${DIM}; }
.pulse-sw-layer:focus { outline: none; }
.pulse-sw-layer::backdrop { background: none; }
/* Centred until measured, and when there is no room beside the panel. */
.pulse-sw-layer > .pulse-sw { display: grid; grid-template-rows: 46px minmax(0, 1fr); height: min(646px, calc(100vh - 32px)); inset: 0; margin: auto; position: absolute; width: min(820px, calc(100vw - 32px)); }
/* Over Twitch the stream shows through, thick and dim. */
.pulse-sw[data-sw-surface="twitch"] { -webkit-backdrop-filter: blur(44px) saturate(1.8); backdrop-filter: blur(44px) saturate(1.8); background: rgb(20 20 22 / 0.78); box-shadow: inset 0 1px 0.5px -0.5px rgb(255 255 255 / 0.22), 0 30px 80px rgb(0 0 0 / 0.6); }
@media (prefers-reduced-transparency: reduce) { .pulse-sw[data-sw-surface="twitch"] { -webkit-backdrop-filter: none; backdrop-filter: none; background: #141416; } }
.pulse-sw-spot { background: ${DIM}; box-shadow: 0 0 0 100vmax ${DIM}; pointer-events: none; position: absolute; }
/* Lit, the panel is a preview: a press on it does nothing (on the dim around it, it closes). */
.pulse-sw-spot[data-lit] { background: rgb(0 0 0 / 0); box-shadow: 0 0 0 100vmax ${DIM_LIT}; pointer-events: auto; }
.pulse-sw-sr { clip: rect(0 0 0 0); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
.pulse-sw :is(button, input, a) { font-family: inherit; }
.pulse-sw svg.pulse-sw-i { fill: none; flex: none; height: 14px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 14px; }
.pulse-sw-bar { align-items: center; display: flex; gap: 10px; min-width: 0; padding: 0 12px 0 16px; }
.pulse-sw-mark { background: ${brandLogoCssUrl()} center / contain no-repeat; display: inline-flex; flex: none; height: 22px; width: 22px; }
.pulse-sw-title { flex: none; font-size: 13.5px; font-weight: 600; margin: 0; }
.pulse-sw-status { align-items: center; color: ${SOFT}; display: flex; flex: 1 1 auto; font-size: 12px; gap: 7px; justify-content: flex-end; min-width: 0; }
.pulse-sw-status > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pulse-sw-status b { color: ${theme.textPrimary}; font-weight: 600; }
.pulse-sw-bar .pulse-quiet-btn, .pulse-sw-bar .pulse-icon-btn { --pulse-btn-h: 28px; flex: none; }
.pulse-sw-bar .pulse-quiet-btn { font-size: 12px; gap: 5px; padding: 0 10px; }
.pulse-sw-body { display: grid; grid-template-columns: 186px minmax(0, 1fr); min-height: 0; }
.pulse-sw-side { display: flex; flex-direction: column; gap: 2px; min-height: 0; overflow: hidden auto; padding: 10px 8px; scrollbar-width: none; }
.pulse-sw-find { margin-bottom: 8px; position: relative; }
.pulse-sw-find svg.pulse-sw-i { color: ${SOFT}; left: 12px; pointer-events: none; position: absolute; top: 8px; }
.pulse-sw-find input { appearance: none; background: ${FILL}; border: 0; border-radius: 99px; box-sizing: border-box; color: #fff; font-size: 13px; height: 32px; padding: 0 12px 0 34px; width: 100%; }
.pulse-sw-find input::placeholder { color: ${SOFT}; }
.pulse-sw-find input::-webkit-search-cancel-button { display: none; }
.pulse-sw-find input:focus-visible { ${FOCUS} }
.pulse-sw-tabs { display: contents; }
.pulse-sw-nav { align-items: center; appearance: none; background: none; border: 0; border-radius: 14px; box-sizing: border-box; color: rgb(255 255 255 / 0.86); cursor: pointer; display: flex; flex: none; font-size: 13px; font-weight: 500; gap: 8px; min-height: 32px; padding: 4px 11px; text-align: left; transition: background-color var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard); width: 100%; }
.pulse-sw-nav:hover { background: ${HOVER}; color: ${theme.textPrimary}; }
.pulse-sw-nav[aria-selected="true"] { background: rgb(255 255 255 / 0.17); color: #fff; font-weight: 600; }
.pulse-sw-nav:focus-visible { ${FOCUS} outline-offset: -2px; }
.pulse-sw-nav:disabled { cursor: default; opacity: 0.5; }
.pulse-sw-nav > .pulse-sw-i, .pulse-sw-nav > small { color: ${SOFT}; margin-left: auto; }
.pulse-sw-nav > small { font-size: 11px; font-weight: 400; white-space: nowrap; }
.pulse-sw-sep { background: ${HAIR}; border: 0; flex: none; height: 1px; margin: 6px 4px; }
.pulse-sw-grp { color: ${SOFT}; font-size: 11.5px; font-weight: 600; margin: 0; padding: 2px 9px; }
.pulse-sw-nav > .pulse-crest { fill: rgba(var(--pulse-accent-rgb, 255, 255, 255), 0.18); flex: none; stroke: ${theme.accentSoft}; }
.pulse-sw-none { color: ${SOFT}; font-size: 12px; margin: 0; padding: 4px 9px; }
.pulse-sw-main { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.pulse-sw-page { flex: 1 1 auto; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; padding: 14px 18px; scrollbar-width: none; }
.pulse-sw-page::-webkit-scrollbar, .pulse-sw-side::-webkit-scrollbar { display: none; }
.pulse-sw-page:focus-visible { ${FOCUS} outline-offset: -2px; }
/* A framed page fills the pane edge to edge, brings its own padding and scroll, and has no ground of its own: the window's shows through. */
.pulse-sw[data-sw-surface] .pulse-sw-page[data-sw-framed] { display: flex; overflow: hidden; padding: 0; }
.pulse-sw-frame { background: none; border: 0; color-scheme: dark; display: block; flex: 1 1 auto; min-height: 0; width: 100%; }
.pulse-sw-h { font-size: 19px; font-weight: 700; letter-spacing: -0.015em; margin: 0 0 2px; }
.pulse-sw-intro { color: ${SOFT}; font-size: 13px; margin: 0 0 10px; }
.pulse-sw-head { align-items: flex-end; display: flex; gap: 12px; justify-content: space-between; }
.pulse-sw-head > div { min-width: 0; }
.pulse-sw-onpanel { align-items: center; background: ${FILL}; border-radius: 99px; box-sizing: border-box; color: #fff; display: inline-flex; flex: none; font-size: 12.5px; font-weight: 500; gap: 4px; height: 26px; margin-bottom: 10px; padding: 0 8px 0 10px; white-space: nowrap; }
/* The chevron points at the panel. */
[data-sw-side="right"] .pulse-sw-onpanel svg { rotate: 180deg; }
.pulse-sw-card { background: rgb(255 255 255 / 0.075); border-radius: 20px; ${SQUIRCLE} margin: 0 0 12px; padding: 6px 14px; }
.pulse-sw-ct { color: rgb(255 255 255 / .82); font-size: 12.5px; font-weight: 600; margin: 0 0 6px; }
.pulse-sw-row { align-items: center; appearance: none; background: none; border: 0; border-radius: 6px; box-sizing: border-box; color: ${theme.textPrimary}; cursor: pointer; display: grid; font-size: 14px; gap: 10px; grid-template-columns: minmax(0, 1fr) auto; min-height: 34px; padding: 3px 0; text-align: left; text-decoration: none; transition: background-color var(--pulse-motion-draw) var(--pulse-ease-out); width: 100%; }
.pulse-sw-card > :not(.pulse-sw-ct, .pulse-sw-field) + * { border-top: 1px solid ${HAIR}; }
.pulse-sw-card .pulse-settings-toggle-row { min-height: 34px; padding: 3px 0; }
.pulse-sw-row[data-disabled] { color: ${theme.textSecondary}; cursor: default; }
/* A picker that can't be used now sits in a disabled fieldset, as the Supporter pickers do (hostStyles.ts), dimmed as the window's other locked controls are. */
fieldset.pulse-sw-three { border: 0; margin: 0; min-width: 0; padding: 0; }
.pulse-sw-three:disabled .pulse-settings-choice-grid { opacity: 0.5; }
.pulse-sw-three:disabled button { cursor: default; }
div.pulse-sw-row { cursor: default; }
.pulse-sw-row .pulse-secondary-btn { --pulse-btn-h: 30px; font-size: 12.5px; }
.pulse-sw-buttons { display: inline-flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.pulse-sw-row:is(button, a):hover { color: ${theme.accentInk}; }
.pulse-sw-row:is(button, a):focus-visible { ${FOCUS} }
.pulse-sw-row > .pulse-sw-i { color: ${SOFT}; }
.pulse-sw-hint { color: ${SOFT}; display: block; font-size: 12.5px; font-weight: 400; line-height: 1.3; margin-top: 1px; }
.pulse-sw-field { display: grid; gap: 7px; padding: 4px 0 8px; }
.pulse-sw-field > :is(span, label):first-child { color: ${SOFT}; font-size: 12px; font-weight: 600; }
.pulse-sw meter { appearance: none; background: ${HOVER}; border: 0; border-radius: 999px; height: 6px; width: 100%; }
.pulse-sw meter::-webkit-meter-bar { background: ${HOVER}; border: 0; border-radius: 999px; height: 6px; }
.pulse-sw meter::-webkit-meter-optimum-value { background: ${theme.accentStrong}; border-radius: 999px; }
/* Firefox draws its own green fill unless told; a separate rule, since one unknown pseudo-element drops a whole selector list. */
.pulse-sw meter::-moz-meter-bar { background: ${theme.accentStrong}; border-radius: 999px; }
.pulse-sw-more > summary { border-radius: 6px; color: ${theme.textSecondary}; cursor: pointer; font-size: 12px; padding: 4px 0 8px; width: fit-content; }
/* Opened by a click: our own chevron, never the browser's black triangle. */
:is(.pulse-sw-more, .pulse-supporter-help, .pulse-journey-devices, .pulse-account-other-ways) > summary { align-items: center; display: flex; gap: 8px; list-style: none; width: fit-content; }
:is(.pulse-sw-more, .pulse-supporter-help, .pulse-journey-devices, .pulse-account-other-ways) > summary::-webkit-details-marker { display: none; }
:is(.pulse-sw-more, .pulse-supporter-help, .pulse-journey-devices, .pulse-account-other-ways) > summary::after { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 5px; margin-top: -3px; transform: rotate(45deg); transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard); width: 5px; }
:is(.pulse-sw-more, .pulse-supporter-help, .pulse-journey-devices, .pulse-account-other-ways)[open] > summary::after { margin-top: 3px; transform: rotate(-135deg); }
.pulse-sw-more > summary:hover { color: ${theme.textPrimary}; }
.pulse-sw-more > summary:focus-visible { ${FOCUS} }
.pulse-sw-more > p { color: ${theme.textMuted}; font-size: 11.5px; line-height: 1.45; margin: 0 0 8px; }
.pulse-sw-field .pulse-settings-choice-name { font-size: inherit; }
.pulse-sw-field .pulse-settings-choice-grid[data-kind="density"] { justify-self: start; }
/* The panel's three backgrounds, drawn: its graph, two cards and the glass bar. */
.pulse-look-mini { background: #050506; display: block; height: 96px; overflow: hidden; position: relative; }
.pulse-look-mini[data-look="light"] { background: radial-gradient(60% 90% at 18% 22%, #6d3fb8, transparent 72%), radial-gradient(62% 90% at 86% 78%, #b8632c, transparent 74%), #17121d; }
.pulse-look-mini[data-look="wallpaper"] { background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 250 96'%3E%3CradialGradient id='g'%3E%3Cstop stop-color='%23e8b93c' stop-opacity='.8'/%3E%3Cstop offset='1' stop-color='%23e8b93c' stop-opacity='0'/%3E%3C/radialGradient%3E%3Cpath fill='%230f2b33' d='M0 0h250v96H0z'/%3E%3Cpath fill='%23154246' d='M0 32 28 25l34 7 34-8 44 6 50-8 60 3v27H0z'/%3E%3Cpath fill='%230a2c3a' d='M0 50h250v46H0z'/%3E%3Cpath fill='none' stroke='%2317495b' d='M0 58q31-5 62 0t63 0 62 0 63 0M0 68q31-5 62 0t63 0 62 0 63 0M0 78q31-5 62 0t63 0 62 0 63 0M0 87q31-5 62 0t63 0 62 0 63 0'/%3E%3Cpath fill='%23eee3c4' d='M29 2a7 7 0 1 0 9 8 8 8 0 0 1-9-8zM66 7h1v1h-1zm48 6h1v1h-1zM82 21h1v1h-1zm91-19h1v1h-1zm31 1h1v1h-1zM176 15h1v1h-1zm49-5h1v1h-1zM40 16h8l3 35H37zM4 53v14h9z'/%3E%3Cpath fill='%23b9402f' d='M39 9h10v6H39zm0 16h10l1 9H38zm-1 18h12l1 5H37zM0 68h15l-3 5H0z'/%3E%3Ccircle cx='125' cy='42' r='50' fill='url(%23g)'/%3E%3Cpath fill='%23f0bf45' d='M117 33h16v19h-16z'/%3E%3Cpath fill='%237d3427' d='M115 29h20v5h-20zm0 22h20v5h-20z'/%3E%3Cpath fill='%232b1f1b' d='M0 92h250v4H0zM7 76h2v18H7zm30 0h2v18h-2zm30 0h2v18h-2zm29 0h2v18h-2zm60 0h2v18h-2zm30 0h2v18h-2zm30 0h2v18h-2z'/%3E%3C/svg%3E") center / cover; }
.pulse-look-mini svg { fill: none; height: 34px; left: 14%; position: absolute; stroke: #fff; stroke-linejoin: round; stroke-width: 1.6; top: 12px; width: 72%; }
.pulse-look-mini :is(i, b) { background: rgb(255 255 255 / 0.1); border-radius: 7px; height: 22px; position: absolute; top: 52px; width: 34.5%; }
.pulse-look-mini i { left: 14%; }
.pulse-look-mini i + i { left: 51.5%; }
.pulse-look-mini b { background: rgb(255 255 255 / 0.24); border-radius: 99px; bottom: 9px; box-shadow: inset 0 1px 0.5px -0.5px rgb(255 255 255 / 0.6); height: 13px; left: 30%; top: auto; width: 40%; }
.pulse-sw-field .pulse-settings-choice-grid[data-kind="tile"]:has(> :nth-child(3)) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.pulse-over-mini { background: radial-gradient(70% 100% at 30% 30%, #6d3fb8, transparent 75%), radial-gradient(70% 90% at 80% 80%, #b8632c, transparent 75%), #17121d; }
.pulse-over-mini b, .pulse-over-mini b:first-child { background: none; border-radius: 0; box-shadow: none; bottom: 0; display: grid; gap: 7px; height: auto; left: auto; padding: 14px 9px; right: 0; top: 0; width: 34%; }
.pulse-over-mini b i { background: rgb(255 255 255 / .62); border-radius: 9px; height: 4px; left: 0; position: static; width: 100%; }
.pulse-over-mini b i:nth-child(even) { width: 68%; }
.pulse-over-mini[data-chat="beside"] b { background: #0a0a0b; }
.pulse-over-mini[data-chat="glass"] b { background: rgb(14 14 16 / .5); border-radius: 11px; bottom: 7px; padding: 10px 9px; right: 7px; top: 7px; }
.pulse-over-mini[data-chat="clear"] b { background: linear-gradient(90deg, transparent, rgb(0 0 0 / .6)); }
.pulse-sw .pulse-placement-mini { height: 82px; }
.pulse-sw .pulse-placement-tick { background: #fff; border-radius: 99px; box-sizing: border-box; color: #0b0b0c; height: 24px; opacity: 0; padding: 5px; right: 8px; top: 8px; width: 24px; }
.pulse-sw [aria-checked="true"] > .pulse-placement-tick { opacity: 1; }
.pulse-sw-field [data-kind="look"]:has(> :nth-child(6)) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.pulse-sw-field [data-kind="look"] .pulse-settings-choice-card { padding: 9px 10px; }
.pulse-sw-field [data-kind="look"] strong { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pulse-sw-three .pulse-settings-choice-grid[data-kind="density"]::before { width: calc((100% - 6px) / 3); }
.pulse-sw-three .pulse-settings-choice-grid[data-kind="density"]:has(> :nth-child(3)[aria-checked="true"])::before { transform: translateX(200%); }
.pulse-sw-four .pulse-settings-choice-grid[data-kind="density"]::before { width: calc((100% - 6px) / 4); }
.pulse-sw-four .pulse-settings-choice-grid[data-kind="density"]:has(> :nth-child(3)[aria-checked="true"])::before { transform: translateX(200%); }
.pulse-sw-four .pulse-settings-choice-grid[data-kind="density"]:has(> :nth-child(4)[aria-checked="true"])::before { transform: translateX(300%); }
.pulse-sw-four > span:first-child { color: inherit; font-size: 14px; font-weight: 400; }
/* A setting's name on the left, its choices on the right (Settings > Chat). */
.pulse-sw-set { align-items: center; display: flex; font-size: 14px; gap: 16px; justify-content: space-between; min-height: 58px; }
.pulse-sw-set .pulse-sw-hint { margin-top: 2px; }
.pulse-sw-set .pulse-settings-choice-grid { flex: none; min-width: 270px; }
.pulse-sw-stripes { display: inline-flex; flex: none; gap: 2px; }
.pulse-sw-stripes i { border-radius: 2px; display: block; height: 14px; width: 5px; }
.pulse-sw-color { appearance: none; background: none; border: 0; border-radius: 999px; cursor: pointer; height: 26px; padding: 0; width: 44px; }
.pulse-sw-color::-webkit-color-swatch-wrapper { padding: 0; }
.pulse-sw-color::-webkit-color-swatch { border: 0; border-radius: 999px; }
.pulse-sw-color::-moz-color-swatch { border: 0; border-radius: 999px; }
.pulse-sw-color:focus-visible { ${FOCUS} }
[data-sw-row]:not(.pulse-sw-card) { border-radius: 6px; }
[data-sw-row] { transition: background-color var(--pulse-motion-draw) var(--pulse-ease-out); }
[data-sw-row][data-found] { background: ${FILL}; }
.pulse-sw-foot { align-items: center; display: flex; flex-wrap: wrap; gap: 10px; margin: 4px 0 2px; }
.pulse-sw-foot .pulse-quiet-btn { --pulse-btn-h: 30px; font-size: 12.5px; }
.pulse-sw-note { color: ${SOFT}; flex: none; font-size: 12px; margin: 0; padding: 7px 18px; }
.pulse-sw-gone { align-content: center; color: ${theme.textSecondary}; display: grid; gap: 12px; justify-items: start; padding: 24px 18px; }
.pulse-sw-gone p { margin: 0; }
.pulse-sw-version { align-items: center; display: grid; gap: 2px 12px; grid-template-columns: minmax(0, 1fr) auto; padding: 4px 0 6px; }
.pulse-sw-version strong { font-size: 14px; }
.pulse-sw-version .pulse-sw-hint { grid-column: 1; }
.pulse-sw-version .pulse-secondary-btn { --pulse-btn-h: 30px; font-size: 12.5px; grid-column: 2; grid-row: 1 / span 2; }
.pulse-sw-news h4 { font-size: 13px; margin: 2px 0 4px; }
.pulse-sw-news ul { color: ${theme.textSecondary}; display: grid; font-size: 12px; gap: 3px; margin: 0 0 6px; padding-left: 16px; }
.pulse-sw-card .pulse-settings-toggle-row .pulse-settings-label { font-size: 14px; }
.pulse-sw-card .pulse-settings-hint { color: ${SOFT}; font-size: 12.5px; }
.pulse-sw .pulse-settings-choice-name { color: ${SOFT}; }
.pulse-settings-title-form { margin: 0; padding: 4px 0; }
.pulse-settings-title-input { box-sizing: border-box; flex: 0 1 180px; font-size: 13px; min-width: 0; }
.pulse-settings-title-input:focus-visible { ${FOCUS} }
.pulse-settings-title-input:disabled { opacity: 0.5; }
.pulse-save-status { align-items: center; color: ${theme.liveSoft}; display: inline-flex; flex: 0 1 auto; font-size: 12px; font-weight: 700; gap: 4px; margin-left: auto; opacity: 0; transition: opacity var(--pulse-motion-exit) var(--pulse-ease-in); white-space: nowrap; }
.pulse-save-status[data-save-state="saved"] { opacity: 1; transition: opacity var(--pulse-motion-fast) var(--pulse-ease-out); }
.pulse-save-tick { flex: none; height: 14px; width: 14px; }
.pulse-save-tick path { fill: none; stroke: currentColor; stroke-dasharray: 16; stroke-dashoffset: 16; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; }
.pulse-save-status:is([data-save-state="saved"], [data-save-state="leaving"]) .pulse-save-tick path { stroke-dashoffset: 0; transition: stroke-dashoffset var(--pulse-motion-draw) var(--pulse-ease-out); }
.pulse-save-failure { color: ${theme.warning}; flex: 1 0 100%; font-size: 12px; font-weight: 600; line-height: 1.4; }
.pulse-settings-toggle-row:has(> .pulse-save-failure) { flex-wrap: wrap; }
.pulse-settings-toggle-row > .pulse-save-failure { order: 1; }
.pulse-settings-toggle-row:has(> .pulse-save-failure) > div:first-child { flex: 1 1 0; }
.pulse-settings-undo-pill { align-items: center; animation: pulse-in var(--pulse-motion-data) var(--pulse-ease-out) backwards; background: ${FILL}; border-radius: 999px; color: ${theme.textPrimary}; display: inline-flex; font-size: 12px; padding: 4px 6px 4px 11px; white-space: nowrap; }
.pulse-settings-undo { background: ${FILL_HI}; border: 0; border-radius: 999px; color: #fff; cursor: pointer; font-weight: 600; height: 24px; margin-left: 8px; padding: 0 9px; }
.pulse-settings-undo:hover:not(:disabled) { background: rgb(255 255 255 / 0.3); }
.pulse-settings-undo:disabled { cursor: default; opacity: 0.6; }
${softControlRules('.pulse-sw')}
/* ★1B: the board's roomy sizes. */
@media (min-width: 641px) {
  ${ROOMY} { grid-template-rows: 56px minmax(0, 1fr); }
  ${ROOMY} .pulse-sw-bar { gap: 12px; padding: 0 16px 0 22px; }
  ${ROOMY} .pulse-sw-title { font-size: 16px; }
  ${ROOMY} .pulse-sw-status { font-size: 12.5px; }
  ${ROOMY} .pulse-sw-bar :is(.pulse-quiet-btn, .pulse-icon-btn) { --pulse-btn-h: 32px; }
  ${ROOMY} :is(.pulse-sw-bar, .pulse-sw-foot) .pulse-quiet-btn { font-size: 12.5px; }
  ${ROOMY} .pulse-sw-body { grid-template-columns: 212px minmax(0, 1fr); }
  ${ROOMY} .pulse-sw-side { padding: 4px 6px 16px 16px; }
  ${ROOMY} .pulse-sw-find input { font-size: 14px; height: 36px; }
  ${ROOMY} .pulse-sw-find svg.pulse-sw-i { top: 11px; }
  ${ROOMY} .pulse-sw-nav { font-size: 15px; min-height: 40px; padding: 4px 14px; }
  ${ROOMY} .pulse-sw-grp { padding: 2px 14px; }
${roomyPageRules(ROOMY)}
  ${ROOMY} .pulse-sw-note { font-size: 13px; padding: 8px 24px 12px 18px; }
}
@media (max-width: 640px) {
  .pulse-sw-set { flex-wrap: wrap; gap: 6px; padding: 10px 0; }
  .pulse-sw-set .pulse-settings-choice-grid { flex: 1 1 100%; min-width: 0; }
  .pulse-sw .pulse-settings-toggle-row:has(> [data-kind="density"]) { flex-wrap: wrap; padding: 8px 0; }
  .pulse-sw-title { display: none; }
  .pulse-sw-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .pulse-sw-side { align-items: center; flex-direction: row; flex-wrap: wrap; gap: 4px; overflow: visible; padding: 8px; }
  .pulse-sw-find { flex: 1 0 100%; margin: 0 0 4px; }
  .pulse-sw-nav { width: auto; white-space: nowrap; }
  .pulse-sw-sep { display: none; }
  .pulse-sw-grp { display: none; }
}
/* Three across cuts "Colorblind" on a phone-width page. */
@media (max-width: 480px) {
  .pulse-sw-field [data-kind="look"]:has(> :nth-child(6)) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pulse-sw-field .pulse-settings-choice-grid[data-kind="tile"]:has(> :nth-child(3)) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  /* Each part is as wide as its words and moves to a second row when it must; the picked one carries the fill the sliding thumb had. */
  .pulse-sw-page [data-kind="density"][data-kind] { border-radius: 21px; display: flex; flex-wrap: wrap; max-width: 100%; }
  .pulse-sw-page [data-kind="density"][data-kind]::before { content: none; }
  .pulse-sw-page [data-kind="density"][data-kind] > button { flex: 1 1 auto; padding-inline: 10px; white-space: nowrap; width: auto; }
  .pulse-sw-page [data-kind="density"][data-kind] > [aria-checked="true"] { background: ${FILL_HI}; }
}
@media (prefers-reduced-motion: no-preference) {
  /* The parts fade, not the layer: a see-through layer would cut the glass off from the stream until it ended. */
  dialog.pulse-sw-layer { transition: background-color var(--pulse-motion-exit) var(--pulse-ease-in), overlay var(--pulse-motion-exit) var(--pulse-ease-in) allow-discrete, display var(--pulse-motion-exit) var(--pulse-ease-in) allow-discrete; }
  dialog.pulse-sw-layer:not([open]) { background-color: transparent; }
  dialog.pulse-sw-layer[open] { transition-duration: var(--pulse-motion-data); transition-timing-function: var(--pulse-ease-out); }
  @starting-style { dialog.pulse-sw-layer[open] { background-color: transparent; } }
  .pulse-sw-layer > * { opacity: 0; transition: opacity var(--pulse-motion-exit) var(--pulse-ease-in); }
  .pulse-sw-layer[open] > * { opacity: 1; transition-duration: var(--pulse-motion-data); transition-timing-function: var(--pulse-ease-out); }
  @starting-style { .pulse-sw-layer[open] > * { opacity: 0; } }
  .pulse-sw-layer > .pulse-sw { scale: 0.98; transition: opacity var(--pulse-motion-exit) var(--pulse-ease-in), scale var(--pulse-motion-exit) var(--pulse-ease-in); }
  .pulse-sw-layer[open] > .pulse-sw { scale: 1; transition-duration: var(--pulse-motion-data); transition-timing-function: var(--pulse-ease-out); }
  @starting-style { .pulse-sw-layer[open] > .pulse-sw { scale: 0.98; } }
  .pulse-sw-layer[open] > .pulse-sw-spot { transition: background-color var(--pulse-motion-data) var(--pulse-ease-out), box-shadow var(--pulse-motion-data) var(--pulse-ease-out), opacity var(--pulse-motion-data) var(--pulse-ease-out); }
}
@media (prefers-reduced-motion: reduce) {
  .pulse-sw-nav, .pulse-sw-row, .pulse-save-status, .pulse-save-status .pulse-save-tick path { transition: none; }
  .pulse-settings-undo-pill { animation: none; }
  :is(.pulse-placement-mini, .pulse-look-mini) { transition: none; }
}
`

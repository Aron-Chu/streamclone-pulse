import { theme } from '../theme.ts'

/**
 * The Settings window's styles (board settings-window, ★B). They ship inside
 * content/settings-window.js and render as a <style> beside the window, so
 * content/shadow.css and twitch.js carry none of them. The shared controls
 * (switches, choice cards, buttons) keep their styles from shadow.css.
 *
 * The StreamPulse page is the same window (Phase 2) and this is its only sheet
 * for it: the panel title field, save tick, Undo pill and chat effects lesson
 * live here alone. The page's own sheet (src/options/hostStyles.ts) keeps what
 * the window lacks. On the page this sheet reaches the whole document, so rules
 * that would change Account & sign-in or Developer are scoped to .pulse-sw-card.
 *
 * Over Twitch the dialog is a full-viewport layer: the dim is its spot's
 * shadow, with a hole where the panel is (board settings-roomy, ★2A), and the
 * window sits beside the panel at the board's roomy sizes (★1B).
 *
 * Motion: the layer fades in at the data token while the window grows 0.98 →
 * 1, and both leave at the exit token; the lit hole and its ring take 180 ms,
 * the ring's brightening 240 ms. The page does not animate in. Nothing moves
 * with reduced motion.
 */
const HAIR = 'rgba(255, 255, 255, 0.08)'
const HOVER = 'rgba(255, 255, 255, 0.06)'
const TINT = 'rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.14)'
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace'
const FOCUS = `outline: 2px solid ${theme.accentSoft}; outline-offset: 2px;`
const DIM = 'rgb(0 0 0 / 0.5)'
// Around the lit panel the dim is a touch deeper, as on the board.
const DIM_LIT = 'rgb(0 0 0 / 0.55)'
const ROOMY = '.pulse-sw[data-sw-surface="twitch"]'

/**
 * ★1B's roomy sizes for a section's page under `scope`: the window over Twitch
 * takes them past 640 px wide, and its framed My Moments (src/windowFrame/,
 * a page the width of the window's pane) always does.
 */
export const roomyPageRules = (scope: string) => `
  ${scope} .pulse-sw-page { padding: 24px 28px 28px; }
  ${scope} .pulse-sw-h { font-size: 18px; letter-spacing: -0.005em; }
  ${scope} .pulse-sw-intro { font-size: 13px; margin: 3px 0 16px; }
  ${scope} .pulse-sw-onpanel { margin-bottom: 16px; }
  ${scope} .pulse-sw-card { margin-bottom: 14px; padding: 10px 16px 6px; }
  ${scope} .pulse-sw-ct { font-size: 12.5px; margin-bottom: 4px; }
  ${scope} :is(.pulse-sw-row, .pulse-sw-card .pulse-settings-toggle-row) { min-height: 54px; padding: 10px 0; }
  ${scope} :is(.pulse-sw-row, .pulse-sw-card .pulse-settings-toggle-row .pulse-settings-label) { font-size: 14px; }
  ${scope} :is(.pulse-sw-hint, .pulse-sw-card .pulse-settings-hint) { font-size: 12.5px; }
  ${scope} .pulse-sw-field > :is(span, label):first-child { font-size: 13px; }`

export const SETTINGS_WINDOW_CSS = `
/* Pulse's host and root pass presses through to Twitch (pointer-events: none), and the window inherits that: take presses back. */
.pulse-sw { --pulse-btn-h: 30px; pointer-events: auto; background: ${theme.bgCanvas}; border: 1px solid ${theme.border}; border-radius: ${theme.radiusPanel}px; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55); box-sizing: border-box; color: ${theme.textPrimary}; font-family: ${theme.font}; font-size: 13px; line-height: 1.4; max-height: none; max-width: none; overflow: hidden; padding: 0; }
dialog.pulse-sw-layer { background: none; border: 0; box-sizing: border-box; color: ${theme.textPrimary}; height: 100%; inset: 0; margin: 0; max-height: none; max-width: none; overflow: hidden; padding: 0; pointer-events: auto; position: fixed; width: 100%; }
dialog.pulse-sw-layer[open] { display: block; }
.pulse-sw-layer:not([data-sw-side]) { background: ${DIM}; }
.pulse-sw-layer:focus { outline: none; }
.pulse-sw-layer::backdrop { background: none; }
/* Centred until measured, and when there is no room beside the panel. */
.pulse-sw-layer > .pulse-sw { display: grid; grid-template-rows: 46px minmax(0, 1fr); height: min(646px, calc(100vh - 32px)); inset: 0; margin: auto; position: absolute; width: min(820px, calc(100vw - 32px)); }
.pulse-sw-spot { background: ${DIM}; box-shadow: 0 0 0 100vmax ${DIM}; outline: 2px solid rgba(var(--pulse-accent-rgb, 139, 92, 246), 0); outline-offset: -2px; pointer-events: none; position: absolute; }
/* Lit, the panel is a preview: a press on it does nothing (on the dim around it, it closes). */
.pulse-sw-spot[data-lit] { background: rgb(0 0 0 / 0); box-shadow: 0 0 0 100vmax ${DIM_LIT}; outline-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.75); pointer-events: auto; }
/* The StreamPulse page: the same window, centred and taller, wide enough for Account & sign-in's five shelves. */
.pulse-sw[data-sw-surface="page"] { display: grid; grid-template-rows: 52px minmax(0, 1fr); height: min(900px, calc(100dvh - 48px)); margin: 0; width: min(1140px, 100%); }
.pulse-sw[data-sw-surface="page"] .pulse-sw-bar { padding: 0 14px 0 18px; }
.pulse-sw[data-sw-surface="page"] .pulse-sw-title { font-size: 14px; }
/* Section headings at the page's size, like Account & sign-in's and My Moments'. */
.pulse-sw[data-sw-surface="page"] .pulse-sw-h { font-size: 22px; letter-spacing: -0.025em; line-height: 1.15; margin-bottom: 4px; }
.pulse-sw[data-sw-surface="page"] .pulse-sw-intro { font-size: 13px; margin-bottom: 14px; }
@media (min-width: 641px) {
  .pulse-sw[data-sw-surface="page"] .pulse-sw-body { grid-template-columns: 208px minmax(0, 1fr); }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-side { padding: 12px 10px; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-page { padding: 20px 28px 28px; }
}
.pulse-sw-sr { clip: rect(0 0 0 0); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
.pulse-sw :is(button, input, a) { font-family: inherit; }
.pulse-sw svg.pulse-sw-i { fill: none; flex: none; height: 14px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 14px; }
.pulse-sw-bar { align-items: center; background: ${theme.bg}; border-bottom: 1px solid ${HAIR}; display: flex; gap: 10px; min-width: 0; padding: 0 10px 0 14px; }
.pulse-sw-mark { display: inline-flex; flex: none; height: 22px; width: 22px; }
.pulse-sw-mark svg { display: block; height: 22px; width: 22px; }
.pulse-sw-mark rect { fill: #050608; }
.pulse-sw-mark path { fill: none; stroke: #2dd4bf; stroke-linecap: butt; stroke-linejoin: miter; stroke-miterlimit: 12; stroke-width: 5; }
.pulse-sw-title { flex: none; font-size: 13.5px; font-weight: 600; margin: 0; }
.pulse-sw-status { align-items: center; color: ${theme.textSecondary}; display: flex; flex: 1 1 auto; font-size: 12px; gap: 7px; justify-content: flex-end; min-width: 0; }
.pulse-sw-status > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pulse-sw-status b { color: ${theme.textPrimary}; font-weight: 600; }
.pulse-sw-bar .pulse-quiet-btn, .pulse-sw-bar .pulse-icon-btn { --pulse-btn-h: 28px; flex: none; }
.pulse-sw-bar .pulse-quiet-btn { font-size: 12px; gap: 5px; padding: 0 10px; }
.pulse-sw-body { display: grid; grid-template-columns: 186px minmax(0, 1fr); min-height: 0; }
.pulse-sw-side { background: ${theme.bg}; border-right: 1px solid ${HAIR}; display: flex; flex-direction: column; gap: 2px; min-height: 0; overflow: hidden auto; padding: 10px 8px; scrollbar-width: none; }
.pulse-sw-find { margin-bottom: 8px; position: relative; }
.pulse-sw-find svg.pulse-sw-i { color: ${theme.textMuted}; left: 9px; pointer-events: none; position: absolute; top: 8px; }
.pulse-sw-find input { appearance: none; background: ${theme.bgCanvas}; border: 1px solid ${theme.border}; border-radius: ${theme.radiusButton}px; box-sizing: border-box; color: ${theme.textPrimary}; font-size: 12.5px; height: 30px; padding: 0 9px 0 28px; width: 100%; }
.pulse-sw-find input::placeholder { color: ${theme.textMuted}; }
.pulse-sw-find input::-webkit-search-cancel-button { display: none; }
.pulse-sw-find input:focus-visible { ${FOCUS} }
.pulse-sw-tabs { display: contents; }
.pulse-sw-nav { align-items: center; appearance: none; background: none; border: 0; border-radius: 8px; box-sizing: border-box; color: ${theme.textSecondary}; cursor: pointer; display: flex; flex: none; font-size: 12.5px; gap: 8px; min-height: 30px; padding: 4px 9px; text-align: left; transition: background-color var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard); width: 100%; }
.pulse-sw-nav:hover { background: ${HOVER}; color: ${theme.textPrimary}; }
.pulse-sw-nav[aria-selected="true"] { background: ${TINT}; color: ${theme.accentInk}; font-weight: 600; }
.pulse-sw-nav:focus-visible { ${FOCUS} outline-offset: -2px; }
.pulse-sw-nav:disabled { cursor: default; opacity: 0.5; }
.pulse-sw-nav > .pulse-sw-i, .pulse-sw-nav > small { color: ${theme.textMuted}; margin-left: auto; }
.pulse-sw-nav > small { font-size: 11px; font-weight: 400; white-space: nowrap; }
.pulse-sw-sep { background: ${HAIR}; border: 0; flex: none; height: 1px; margin: 6px 4px; }
.pulse-sw-nav-gap { margin-top: 13px; position: relative; }
.pulse-sw-nav-gap::before { background: ${HAIR}; content: ""; height: 1px; left: 4px; pointer-events: none; position: absolute; right: 4px; top: -8px; }
.pulse-sw-grp { color: ${theme.textMuted}; font-size: 10.5px; font-weight: 600; margin: 0; padding: 2px 9px; }
.pulse-sw-nav > .pulse-crest { fill: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.18); flex: none; stroke: ${theme.accentSoft}; }
.pulse-sw-none { color: ${theme.textMuted}; font-size: 12px; margin: 0; padding: 4px 9px; }
.pulse-sw-main { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.pulse-sw-page { flex: 1 1 auto; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; padding: 14px 18px; scrollbar-width: none; }
.pulse-sw-page::-webkit-scrollbar, .pulse-sw-side::-webkit-scrollbar { display: none; }
.pulse-sw-page:focus-visible { ${FOCUS} outline-offset: -2px; }
/* My Moments' framed page fills the pane edge to edge and brings its own padding and scroll. */
.pulse-sw[data-sw-surface] .pulse-sw-page[data-sw-framed] { display: flex; overflow: hidden; padding: 0; }
.pulse-sw-frame { background: ${theme.bgCanvas}; border: 0; color-scheme: dark; display: block; flex: 1 1 auto; min-height: 0; width: 100%; }
.pulse-sw-h { font-size: 15px; margin: 0 0 2px; }
.pulse-sw-intro { color: ${theme.textMuted}; font-size: 11.5px; margin: 0 0 10px; }
.pulse-sw-head { align-items: flex-end; display: flex; gap: 12px; justify-content: space-between; }
.pulse-sw-head > div { min-width: 0; }
.pulse-sw-onpanel { align-items: center; background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.1); border: 1px solid rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.35); border-radius: 13px; box-sizing: border-box; color: ${theme.accentInk}; display: inline-flex; flex: none; font-size: 12.5px; font-weight: 500; gap: 4px; height: 26px; margin-bottom: 10px; padding: 0 8px 0 10px; white-space: nowrap; }
/* The chevron points at the panel. */
[data-sw-side="right"] .pulse-sw-onpanel svg { rotate: 180deg; }
.pulse-sw-card { background: ${theme.bg}; border: 1px solid ${HAIR}; border-radius: 12px; margin: 0 0 9px; padding: 8px 10px 6px; }
.pulse-sw-ct { color: ${theme.textSecondary}; font-size: 11.5px; font-weight: 600; margin: 0 0 6px; }
.pulse-sw-row { align-items: center; appearance: none; background: none; border: 0; border-radius: 6px; box-sizing: border-box; color: ${theme.textPrimary}; cursor: pointer; display: grid; font-size: 12.5px; gap: 10px; grid-template-columns: minmax(0, 1fr) auto; min-height: 34px; padding: 3px 0; text-align: left; text-decoration: none; transition: background-color var(--pulse-motion-draw) var(--pulse-ease-out); width: 100%; }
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
.pulse-sw-row > .pulse-sw-i { color: ${theme.textMuted}; }
.pulse-sw-indent { padding-left: 14px; }
.pulse-sw-hint { color: ${theme.textMuted}; display: block; font-size: 11px; font-weight: 400; line-height: 1.3; margin-top: 1px; }
.pulse-sw-field { display: grid; gap: 7px; padding: 4px 0 8px; }
.pulse-sw-field > :is(span, label):first-child { color: ${theme.textSecondary}; font-size: 12px; font-weight: 600; }
.pulse-sw meter { appearance: none; background: ${HOVER}; border: 0; border-radius: 999px; height: 6px; width: 100%; }
.pulse-sw meter::-webkit-meter-bar { background: ${HOVER}; border: 0; border-radius: 999px; height: 6px; }
.pulse-sw meter::-webkit-meter-optimum-value { background: ${theme.accentStrong}; border-radius: 999px; }
/* Firefox draws its own green fill unless told; a separate rule, since one unknown pseudo-element drops a whole selector list. */
.pulse-sw meter::-moz-meter-bar { background: ${theme.accentStrong}; border-radius: 999px; }
.pulse-sw-more > summary { border-radius: 6px; color: ${theme.textSecondary}; cursor: pointer; font-size: 12px; padding: 4px 0 8px; width: fit-content; }
.pulse-sw-more > summary:hover { color: ${theme.textPrimary}; }
.pulse-sw-more > summary:focus-visible { ${FOCUS} }
.pulse-sw-more > p { color: ${theme.textMuted}; font-size: 11.5px; line-height: 1.45; margin: 0 0 8px; }
.pulse-sw-field .pulse-settings-choice-name { font-size: inherit; }
.pulse-sw-field .pulse-settings-choice-grid[data-kind="density"] { justify-self: start; }
.pulse-sw-field [data-kind="look"]:has(> :nth-child(6)) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.pulse-sw-field [data-kind="look"] .pulse-settings-choice-card { padding: 9px 10px; }
.pulse-sw-field [data-kind="look"] strong { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pulse-sw-three .pulse-settings-choice-grid[data-kind="density"]::before { width: calc((100% - 6px) / 3); }
.pulse-sw-three .pulse-settings-choice-grid[data-kind="density"]:has(> :nth-child(3)[aria-checked="true"])::before { transform: translateX(200%); }
.pulse-sw-stripes { display: inline-flex; flex: none; gap: 2px; }
.pulse-sw-stripes i { border-radius: 2px; display: block; height: 14px; width: 5px; }
.pulse-sw-color { appearance: none; background: none; border: 1px solid rgba(255, 255, 255, 0.22); border-radius: 7px; cursor: pointer; height: 22px; padding: 0; width: 34px; }
.pulse-sw-color::-webkit-color-swatch-wrapper { padding: 2px; }
.pulse-sw-color::-webkit-color-swatch { border: 0; border-radius: 4px; }
.pulse-sw-color:focus-visible { ${FOCUS} }
[data-sw-row] { border-radius: 6px; transition: background-color var(--pulse-motion-draw) var(--pulse-ease-out); }
[data-sw-row][data-found] { background: ${TINT}; }
/* A row that holds whole cards (on the page, as is or in My Moments' wrapper) lights its first card (a status line may come first), not the gaps between cards. */
[data-sw-row][data-found]:has(> .pulse-sw-card, > * > .pulse-sw-card) { background: none; }
:is([data-sw-row], [data-sw-row] > *) > .pulse-sw-card:not(.pulse-sw-card ~ *) { transition: box-shadow var(--pulse-motion-draw) var(--pulse-ease-out); }
:is([data-sw-row][data-found], [data-sw-row][data-found] > *) > .pulse-sw-card:not(.pulse-sw-card ~ *) { box-shadow: inset 0 0 0 100vmax ${TINT}; }
.pulse-sw-foot { align-items: center; display: flex; flex-wrap: wrap; gap: 10px; margin: 4px 0 2px; }
.pulse-sw-foot .pulse-quiet-btn { --pulse-btn-h: 30px; font-size: 12.5px; }
.pulse-sw-note { border-top: 1px solid ${HAIR}; color: ${theme.textSecondary}; flex: none; font-size: 12px; margin: 0; padding: 7px 18px; }
.pulse-sw-gone { align-content: center; color: ${theme.textSecondary}; display: grid; gap: 12px; justify-items: start; padding: 24px 18px; }
.pulse-sw-gone p { margin: 0; }
.pulse-sw-version { align-items: center; display: grid; gap: 2px 12px; grid-template-columns: minmax(0, 1fr) auto; padding: 4px 0 6px; }
.pulse-sw-version strong { font-size: 14px; }
.pulse-sw-version .pulse-secondary-btn { --pulse-btn-h: 30px; font-size: 12.5px; grid-column: 2; grid-row: 1 / span 2; }
.pulse-sw-news h4 { font-size: 13px; margin: 2px 0 4px; }
.pulse-sw-news ul { color: ${theme.textSecondary}; display: grid; font-size: 12px; gap: 3px; margin: 0 0 6px; padding-left: 16px; }
.pulse-sw-notes { display: grid; gap: 4px; margin: 0 0 9px; }
.pulse-sw-card .pulse-settings-toggle-row .pulse-settings-label { font-size: 12.5px; }
.pulse-sw-card .pulse-settings-hint { font-size: 11px; }
.pulse-settings-title-form { margin: 0; padding: 4px 0; }
.pulse-settings-title-input { background: rgba(255, 255, 255, 0.04); border: 1px solid ${theme.border}; border-radius: 8px; box-sizing: border-box; color: ${theme.textPrimary}; flex: 0 1 180px; font-size: 13px; height: 30px; min-width: 0; padding: 0 10px; }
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
.pulse-settings-undo-pill { align-items: center; animation: pulse-in var(--pulse-motion-data) var(--pulse-ease-out) backwards; background: rgb(20 18 28 / 0.86); border: 1px solid rgb(255 255 255 / 0.14); border-radius: 999px; color: ${theme.textPrimary}; display: inline-flex; font-size: 12px; padding: 4px 6px 4px 11px; white-space: nowrap; }
.pulse-settings-undo { background: none; border: 1px solid rgb(196 181 253 / 0.45); border-radius: 999px; color: ${theme.accentSoft}; cursor: pointer; font-weight: 600; height: 24px; margin-left: 8px; padding: 0 9px; }
.pulse-settings-undo:hover:not(:disabled) { background: ${TINT}; }
.pulse-settings-undo:disabled { cursor: default; opacity: 0.6; }
.pulse-settings-fx-disclosure { border: 1px solid ${HAIR}; border-radius: 10px; margin: 2px 0 6px; min-width: 0; }
.pulse-settings-fx-disclosure > summary { align-items: center; border-radius: 10px; box-sizing: border-box; color: ${theme.textSecondary}; cursor: pointer; display: flex; font-size: 12px; gap: 8px; list-style: none; min-height: 36px; padding: 7px 10px; }
.pulse-settings-fx-disclosure > summary::-webkit-details-marker { display: none; }
.pulse-settings-fx-disclosure > summary:focus-visible { ${FOCUS} }
.pulse-settings-fx-disclosure code, .pulse-fx-how code { background: ${HOVER}; border-radius: 5px; color: ${theme.textPrimary}; font-family: ${MONO}; font-size: 11.5px; padding: 1px 5px; white-space: nowrap; }
.pulse-settings-fx-disclosure-open { align-items: center; color: ${theme.accentSoft}; display: inline-flex; flex: none; font-weight: 600; gap: 4px; margin-left: auto; white-space: nowrap; }
.pulse-settings-fx-disclosure-chevron { display: inline-block; transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard); }
.pulse-settings-fx-disclosure[open] .pulse-settings-fx-disclosure-chevron { transform: rotate(90deg); }
.pulse-settings-tutorial-slot { border-top: 1px solid ${HAIR}; padding: 10px; }
.pulse-settings-tutorial-slot:empty { display: none; }
.pulse-settings-fx-disclosure .pulse-fx-how { display: none; }
.pulse-fx-demo { display: grid; gap: 10px; min-width: 0; }
.pulse-fx-demo p { margin: 0; }
.pulse-fx-how, .pulse-fx-note { color: ${theme.textSecondary}; font-size: 12px; line-height: 1.45; }
.pulse-fx-chips, .pulse-fx-type { align-items: center; display: grid; gap: 8px; grid-template-columns: 64px minmax(0, 1fr); }
.pulse-fx-type { grid-template-columns: 64px minmax(0, 1fr) auto; }
.pulse-fx-chips-label, .pulse-fx-type-label { color: ${theme.textMuted}; font-size: 12px; font-weight: 600; white-space: nowrap; }
.pulse-fx-chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
.pulse-fx-chip-dot { border-radius: 50%; flex: none; height: 9px; width: 9px; }
.pulse-fx-chip { align-items: center; appearance: none; background: rgba(255, 255, 255, 0.04); border: 1px solid ${theme.border}; border-radius: 999px; color: ${theme.textSecondary}; cursor: pointer; display: inline-flex; font-size: 12px; font-weight: 600; gap: 6px; min-height: 26px; padding: 0 10px; transition: background-color var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard); }
.pulse-fx-chip:hover { border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.5); color: ${theme.textPrimary}; }
.pulse-fx-chip[aria-pressed="true"] { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.18); border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.6); color: ${theme.accentInk}; }
.pulse-fx-chip:focus-visible { ${FOCUS} }
.pulse-fx-sample { background: ${theme.bgCanvas}; border: 1px solid ${theme.border}; border-radius: 10px; display: grid; gap: 4px; min-width: 0; padding: 8px 12px 10px; }
.pulse-fx-sample-label { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 600; }
.pulse-fx-sample-line { color: #efeff1; font-size: 13px; line-height: 1.8; min-height: 23px; overflow-wrap: anywhere; }
.pulse-fx-name { color: ${theme.textPrimary}; font-weight: 700; }
.pulse-fx-plain { color: ${theme.textMuted}; font-size: 12px; line-height: 1.45; overflow-wrap: anywhere; }
.pulse-fx-plain-line { color: ${theme.textSecondary}; font-family: ${MONO}; font-size: 11.5px; }
.pulse-fx-type-field.pulse-settings-title-input { font-family: ${MONO}; font-size: 12px; width: 100%; }
.pulse-fx-copy { min-width: 86px; }
.pulse-fx-copy > span { align-items: center; display: inline-flex; gap: 6px; }
.pulse-fx-copied { animation: pulse-fx-copied var(--pulse-motion-fast) var(--pulse-ease-out) both; }
@keyframes pulse-fx-copied { from { opacity: 0; } }
/* ★1B: the board's roomy sizes over Twitch. */
@media (min-width: 641px) {
  ${ROOMY} { grid-template-rows: 56px minmax(0, 1fr); }
  ${ROOMY} .pulse-sw-bar { gap: 12px; padding: 0 12px 0 20px; }
  ${ROOMY} .pulse-sw-title { font-size: 15px; }
  ${ROOMY} .pulse-sw-status { font-size: 12.5px; }
  ${ROOMY} .pulse-sw-bar :is(.pulse-quiet-btn, .pulse-icon-btn) { --pulse-btn-h: 32px; }
  ${ROOMY} :is(.pulse-sw-bar, .pulse-sw-foot) .pulse-quiet-btn { font-size: 12.5px; }
  ${ROOMY} .pulse-sw-body { grid-template-columns: 212px minmax(0, 1fr); }
  ${ROOMY} .pulse-sw-side { padding: 12px; }
  ${ROOMY} .pulse-sw-find input { font-size: 13px; height: 32px; }
  ${ROOMY} .pulse-sw-find svg.pulse-sw-i { top: 9px; }
  ${ROOMY} .pulse-sw-nav { border-radius: 9px; font-size: 13.5px; min-height: 36px; padding: 4px 12px; }
  ${ROOMY} .pulse-sw-grp { font-size: 11.5px; padding: 2px 12px; }
${roomyPageRules(ROOMY)}
  ${ROOMY} .pulse-sw-note { font-size: 12.5px; padding: 8px 28px; }
}
@media (max-width: 640px) {
  .pulse-sw-title { display: none; }
  .pulse-sw-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .pulse-sw-side { align-items: center; border-bottom: 1px solid ${HAIR}; border-right: 0; flex-direction: row; flex-wrap: wrap; gap: 4px; overflow: visible; padding: 8px; }
  .pulse-sw-find { flex: 1 0 100%; margin: 0 0 4px; }
  .pulse-sw-nav { width: auto; white-space: nowrap; }
  .pulse-sw-sep { display: none; }
  .pulse-sw-grp { display: none; }
  .pulse-sw-nav-gap { margin: 0 0 0 9px; }
  .pulse-sw-nav-gap::before { height: 18px; left: -5px; right: auto; top: 50%; translate: 0 -50%; width: 1px; }
  /* The page fills a phone: no frame, and its h1 stays. */
  .pulse-sw[data-sw-surface="page"] { border: 0; border-radius: 0; height: 100dvh; width: 100%; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-title { display: block; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-page { padding: 14px 14px 24px; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-h { font-size: 19px; }
}
@media (prefers-reduced-motion: no-preference) {
  dialog.pulse-sw-layer { opacity: 0; transition: opacity var(--pulse-motion-exit) var(--pulse-ease-in), overlay var(--pulse-motion-exit) var(--pulse-ease-in) allow-discrete, display var(--pulse-motion-exit) var(--pulse-ease-in) allow-discrete; }
  dialog.pulse-sw-layer[open] { opacity: 1; transition-duration: var(--pulse-motion-data); transition-timing-function: var(--pulse-ease-out); }
  @starting-style { dialog.pulse-sw-layer[open] { opacity: 0; } }
  .pulse-sw-layer > .pulse-sw { scale: 0.98; transition: scale var(--pulse-motion-exit) var(--pulse-ease-in); }
  .pulse-sw-layer[open] > .pulse-sw { scale: 1; transition-duration: var(--pulse-motion-data); transition-timing-function: var(--pulse-ease-out); }
  @starting-style { .pulse-sw-layer[open] > .pulse-sw { scale: 0.98; } }
  .pulse-sw-spot { transition: background-color var(--pulse-motion-data) var(--pulse-ease-out), box-shadow var(--pulse-motion-data) var(--pulse-ease-out), outline-color var(--pulse-motion-data) var(--pulse-ease-out); }
}
@media (prefers-reduced-motion: reduce) {
  .pulse-sw-nav, .pulse-sw-row, .pulse-save-status, .pulse-save-status .pulse-save-tick path, .pulse-fx-chip, .pulse-settings-fx-disclosure-chevron { transition: none; }
  .pulse-fx-copied, .pulse-settings-undo-pill { animation: none; }
}
`

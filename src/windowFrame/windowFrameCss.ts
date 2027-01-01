import { theme } from '../ui/theme.ts'
import { NEUTRAL_ACCENT, roomyPageRules, softControlRules } from '../ui/settingsWindow/settingsWindowCss.ts'

/**
 * The framed My Moments page's own sheet (board settings-roomy, My Moments in
 * the window). The page also takes shadow.css's shared styles (injectStyles:
 * the panel's ★E cards and rows, buttons, choice cards) and the window's sheet
 * (SETTINGS_WINDOW_CSS: section head, cards, rows); this adds the window's
 * roomy sizes and the board's wider cards and rows. It paints no ground: the
 * window's glass shows through.
 */
export const WINDOW_FRAME_CSS = `
html, body { background: none; color: ${theme.textPrimary}; font-family: ${theme.font}; font-size: 13px; height: 100%; line-height: 1.4; margin: 0; }
#root { height: 100%; }
.pulse-wf { ${NEUTRAL_ACCENT} display: flex; flex-direction: column; height: 100%; }
${roomyPageRules('.pulse-wf')}
${softControlRules('.pulse-wf')}
.pulse-wf .pulse-sw-page { flex: 1 1 auto; }
@media (max-width: 420px) { .pulse-wf .pulse-sw-head { flex-wrap: wrap; } }
.pulse-wf .pulse-sw-head .pulse-settings-choice-grid { flex: none; margin-bottom: 16px; }
.pulse-wf ul { list-style: none; margin: 0; padding: 0; }
.pulse-wf .pulse-mm-h { margin: 2px 0 10px; }
.pulse-wf .pulse-mm-h h4 { font-size: 14px; }
.pulse-wf .pulse-mm-h span { font-size: 12.5px; }
.pulse-wf .pulse-mm-h-past { margin-top: 22px; }
/* The strip runs to the page's right edge, fading there while more cards wait; 3 px of room keeps a card's focus ring whole. */
.pulse-wf .pulse-mm-strip { display: flex; gap: 10px; margin: -3px -24px 0 -3px; overflow: auto hidden; padding: 3px 24px 3px 3px; scrollbar-width: none; }
.pulse-wf .pulse-mm-strip::-webkit-scrollbar { display: none; }
.pulse-wf .pulse-mm-strip[data-more] { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 56px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 56px), transparent); }
.pulse-wf .pulse-mm-card { width: 168px; }
.pulse-wf .pulse-mm-tl { margin-top: 6px; }
.pulse-wf .pulse-mm-day h5 { margin: 12px 0 4px; }
.pulse-wf .pulse-mm-day:first-child h5 { margin-top: 0; }
.pulse-wf .pulse-mm-row { gap: 12px; padding: 7px 0; }
.pulse-wf .pulse-mm-row .pulse-mm-ch { width: 88px; }
.pulse-wf .pulse-mm-keep { margin-top: 22px; }
.pulse-wf .pulse-mm-menu { position: fixed; }
/* A note, under the strip: the window's text field, wider and taller. */
.pulse-wf-note { display: grid; gap: 8px; margin: 12px 0 0; }
.pulse-wf-note label { color: ${theme.textSecondary}; font-size: 13px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pulse-wf-note textarea.pulse-settings-title-input { font: inherit; font-size: 13px; border-radius: 16px; height: auto; line-height: 1.45; padding: 10px 14px; resize: vertical; width: 100%; }
.pulse-wf-note .pulse-sw-buttons { align-items: center; justify-content: flex-start; }
.pulse-wf-note [role="alert"] { color: ${theme.textSecondary}; font-size: 12.5px; margin: 0; }
/* What a ··· item did, with Undo: a line under the page, with no height while it says nothing. */
.pulse-wf > .pulse-mm-status { flex: none; font-size: 13px; min-height: 40px; padding: 6px 24px 6px 18px; box-sizing: border-box; align-items: center; }
.pulse-wf > .pulse-mm-status:empty { min-height: 0; padding: 0; }
.pulse-wf-alone { align-items: flex-start; display: grid; gap: 12px; padding: 28px; }
.pulse-wf-alone p { color: ${theme.textSecondary}; margin: 0; }
`

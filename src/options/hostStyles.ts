import { theme } from '../ui/theme.ts'

/**
 * Styles for the extension's own settings page.
 *
 * Kept out of `src/ui/theme.ts` on purpose: that stylesheet is inlined into the
 * Twitch content script, so page-only chrome (app shell, section nav, wide
 * layouts, and the settings controls that only the host page renders) would ship
 * to every Twitch tab for nothing.
 *
 * Viewport media queries are legitimate here because this file styles a real
 * top-level page, not a ~320px panel embedded in someone else's layout.
 */

const hostStyles = `
/* A row that holds whole cards (on the page, as is or in My Moments' wrapper) lights its first card (a status line may come first), not the gaps between cards. */
[data-sw-row][data-found]:has(> .pulse-sw-card, > * > .pulse-sw-card) { background: none; }
:is([data-sw-row], [data-sw-row] > *) > .pulse-sw-card:not(.pulse-sw-card ~ *) { transition: box-shadow var(--pulse-motion-draw) var(--pulse-ease-out); }
:is([data-sw-row][data-found], [data-sw-row][data-found] > *) > .pulse-sw-card:not(.pulse-sw-card ~ *) { box-shadow: inset 0 0 0 100vmax rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.14); }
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
@media (max-width: 640px) {
  /* The page fills a phone: no frame, and its h1 stays. */
  .pulse-sw[data-sw-surface="page"] { border: 0; border-radius: 0; height: 100dvh; width: 100%; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-title { display: block; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-page { padding: 14px 14px 24px; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-h { font-size: 19px; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-status > span { white-space: normal; }
}
@media (max-width: 580px) {
  /* On a phone the connection and sampling message needs its own line. */
  .pulse-sw[data-sw-surface="page"] { grid-template-rows: auto minmax(0, 1fr); }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-bar { flex-wrap: wrap; gap: 6px 10px; padding: 9px 14px; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .pulse-sw[data-sw-surface="page"] .pulse-sw-status { flex: 0 0 100%; justify-content: start; order: 1; }
}
  /* Supporter while sales are open: one quiet row under the section's last
     card. Its rule replaces the footer's, so the page foot has one. Still,
     original art only. */
  .pulse-settings-supporter-row + .pulse-host-footer { border-top: 0; }
  .pulse-settings-supporter-row { align-items: center; background: transparent; border: 0; border-top: 1px solid ${theme.border}; box-sizing: border-box; color: ${theme.textPrimary}; cursor: pointer; display: flex; font: inherit; gap: 12px; margin: 0; min-height: 56px; padding: 12px 0; text-align: left; width: 100%; }
  .pulse-settings-supporter-row > span:not([aria-hidden]) { display: grid; flex: 1 1 auto; gap: 1px; min-width: 0; }
  .pulse-settings-supporter-row strong { font-size: 13px; font-weight: 700; }
  .pulse-settings-supporter-row small, .pulse-settings-supporter-row > span[aria-hidden] { color: ${theme.textSecondary}; font-size: 12px; }
  .pulse-settings-supporter-row:hover strong { color: var(--pulse-accent-soft, #c4b5fd); }
  .pulse-account-link-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .pulse-account-link-actions button, .pulse-account-link-actions a { min-height: 44px; display: inline-flex; align-items: center; justify-content: center; padding: 8px 14px; border: 1px solid ${theme.border}; border-radius: 9px; background: ${theme.panel}; color: ${theme.textPrimary}; font: inherit; font-weight: 700; cursor: pointer; transition: border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), background-color var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-press-ms, var(--pulse-motion-interactive)) var(--pulse-ease-out); }
  .pulse-account-link-actions button:hover:not(:disabled, [aria-disabled="true"]), .pulse-account-link-actions a:hover { border-color: ${theme.accentSoft}; background: ${theme.panelElevated}; color: ${theme.textPrimary}; transform: translateY(-1px); }
  .pulse-account-link-actions button:active:not(:disabled, [aria-disabled="true"]), .pulse-account-link-actions a:active { --pulse-press-ms: var(--pulse-motion-fast); transform: scale(0.97); }
  .pulse-account-link-actions button:is(:disabled, [aria-disabled="true"]) { opacity: .6; cursor: not-allowed; }
  .pulse-account-link-actions button[aria-busy="true"] { cursor: wait; }
  .pulse-supporter-remove-intent { display: inline-flex; align-items: center; min-height: 44px; margin-left: 4px; padding: 6px 12px; border: 1px solid ${theme.border}; border-radius: 9px; background: ${theme.panel}; color: ${theme.textPrimary}; font: inherit; font-weight: 700; cursor: pointer; }
  .pulse-supporter-remove-intent:hover:not(:disabled, [aria-disabled="true"]) { border-color: ${theme.accentSoft}; background: ${theme.panelElevated}; }
  .pulse-supporter-remove-intent:is(:disabled, [aria-disabled="true"]) { opacity: .6; cursor: not-allowed; }
  /* Sign in with Twitch: Twitch brand purple with the white glitch mark. */
  .pulse-account-link-actions .pulse-twitch-signin { gap: 8px; border-color: #9146FF; background: #9146FF; color: #FFFFFF; }
  .pulse-account-link-actions .pulse-twitch-signin:hover:not(:disabled, [aria-disabled="true"]) { border-color: #772CE8; background: #772CE8; color: #FFFFFF; }
  .pulse-twitch-glitch { flex: none; }
  .pulse-account-link-actions .pulse-account-quiet-button { border-color: transparent; background: transparent; color: ${theme.textSecondary}; font-weight: 600; }
  /* Delete account: the error tone as an outline, so the page keeps its one filled button. */
  .pulse-account-link-actions .pulse-account-danger { border-color: rgba(${theme.errorRgb}, 0.55); color: ${theme.error}; }
  .pulse-account-link-actions .pulse-account-danger:hover:not(:disabled, [aria-disabled="true"]) { border-color: ${theme.error}; background: rgba(${theme.errorRgb}, 0.1); color: ${theme.error}; }
  .pulse-account-delete-phrase { color: ${theme.textSecondary}; font-size: 12px; }
  .pulse-account-delete-phrase strong { color: ${theme.textPrimary}; }
  .pulse-account-delete-phrase .pulse-settings-input { box-sizing: border-box; max-width: 320px; min-height: 44px; width: 100%; }
  .pulse-account-delete-phrase .pulse-settings-input:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-account-identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .pulse-account-identity > div { display: grid; gap: 2px; min-width: 0; }
  .pulse-account-avatar { flex: none; width: 40px; height: 40px; border-radius: 50%; border: 1px solid ${theme.border}; object-fit: cover; }
  .pulse-account-name { font-weight: 700; overflow-wrap: anywhere; }
  .pulse-account-other-ways { display: grid; gap: 10px; border-top: 1px solid ${theme.border}; padding-top: 12px; }
  .pulse-account-other-ways > summary { width: fit-content; min-height: 32px; display: flex; align-items: center; gap: 6px; color: ${theme.textSecondary}; font-size: 13px; font-weight: 700; cursor: pointer; }
  .pulse-account-other-ways[open] > summary { color: ${theme.textPrimary}; }
  .pulse-account-other-ways > summary:focus-visible {   border-radius: 4px; }
  .pulse-supporter-settings { container: pulse-supporter / inline-size; max-width: 880px; }
  .pulse-supporter-settings .pulse-section-card { grid-template-columns: minmax(0, 1fr); }
  .pulse-supporter-settings p { margin: 0; line-height: 1.6; }
  /* One Supporter journey card: progress, status, facts, one primary action. */
  .pulse-journey { display: grid; gap: 12px; min-width: 0; min-height: 72px; overflow-wrap: anywhere; }
  .pulse-journey-status { display: grid; gap: 6px; min-width: 0; }
  .pulse-journey-title { font-size: 15px; }
  .pulse-journey-notice { padding: 8px 10px; border: 1px solid ${theme.border}; border-radius: 8px; background: ${theme.bgCanvas}; color: ${theme.textSecondary}; font-size: 12px; }
  .pulse-journey-confirm { display: grid; gap: 10px; padding: 12px; border: 1px solid ${theme.border}; border-radius: 8px; background: ${theme.bgCanvas}; color: ${theme.textSecondary}; font-size: 12px; }
  .pulse-journey-confirm p { margin: 0; line-height: 1.5; }
  .pulse-chat-badge { display: grid; gap: 10px; }
  .pulse-chat-badge-consent { display: grid; gap: 6px; line-height: 1.5; margin: 0; padding-left: 18px; }
  /* Who sees a card, beside its heading; it wraps under the heading when there is no room. */
  .pulse-supporter-settings .pulse-section-title-row { align-items: center; flex-wrap: wrap; justify-content: flex-start; row-gap: 6px; }
  .pulse-supporter-tag { align-items: center; border: 1px solid ${theme.border}; border-radius: 999px; color: ${theme.textSecondary}; display: inline-flex; font-size: 12px; font-weight: 800; gap: 5px; letter-spacing: 0; line-height: 18px; padding: 1px 8px; text-transform: none; white-space: nowrap; }
  .pulse-supporter-tag svg { flex: none; height: 12px; width: 12px; }
  .pulse-supporter-tag[data-audience="public"] { border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.55); color: var(--pulse-accent-soft, #c4b5fd); }
  .pulse-supporter-tag[data-tone="on"] { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.2); }
  .pulse-supporter-tag[data-tone="pending"] { border-color: rgba(253, 186, 116, 0.5); color: #fdba74; }
  .pulse-supporter-tag[data-tone="unknown"] { border-style: dashed; color: ${theme.textMuted}; }
  /* Seen in chat's two chat lines: one line each, the message ends in an ellipsis. */
  .pulse-chat-badge-preview { align-items: center; background: ${theme.bgCanvas}; border: 1px solid ${theme.border}; border-radius: 10px; display: grid; gap: 6px 10px; grid-template-columns: auto minmax(0, 1fr); margin: 0; padding: 10px; }
  .pulse-chat-badge-preview dt { color: ${theme.textSecondary}; font-size: 12px; font-weight: 700; white-space: nowrap; }
  .pulse-supporter-settings .pulse-chat-badge-preview .pulse-supporter-chat-line { margin: 0; min-width: 0; overflow: hidden; overflow-wrap: normal; padding: 4px 8px; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-chat-badge-plain-name { color: #ff7f50; }
  @media (max-width: 420px) {
    .pulse-chat-badge-preview { grid-template-columns: minmax(0, 1fr); }
  }
  .pulse-journey-facts { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; font-size: 13px; }
  .pulse-journey-facts div { display: grid; gap: 1px; min-width: 0; }
  .pulse-journey-facts dt { color: ${theme.textMuted}; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
  .pulse-journey-facts dd { margin: 0; color: ${theme.textPrimary}; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .pulse-account-link-actions .pulse-journey-primary { border-color: var(--pulse-accent-strong, #7c3aed); background: var(--pulse-accent-strong, #7c3aed); color: var(--pulse-on-accent, #fff); text-decoration: none; }
  .pulse-account-link-actions .pulse-journey-primary:hover:not(:disabled, [aria-disabled="true"]) { border-color: var(--pulse-accent-strong, #7c3aed); background: var(--pulse-accent-strong, #7c3aed); color: var(--pulse-on-accent, #fff); filter: brightness(0.9); }
  .pulse-account-link-code { font-variant-numeric: tabular-nums; font-weight: 700; letter-spacing: .08em; color: ${theme.textPrimary}; user-select: all; }
  .pulse-visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .pulse-journey-devices { border-top: 1px solid ${theme.border}; padding-top: 8px; min-width: 0; }
  .pulse-journey-devices summary { box-sizing: border-box; min-height: 44px; padding: 10px 0; cursor: pointer; color: ${theme.textSecondary}; }
  .pulse-journey-devices summary:focus-visible {   border-radius: 4px; }
  .pulse-journey-devices ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .pulse-journey-devices li { display: grid; gap: 6px; min-width: 0; padding: 10px; border: 1px solid ${theme.border}; border-radius: 8px; overflow-wrap: anywhere; }
  @media (max-width: 420px) {
    .pulse-journey-actions > * { flex: 1 1 100%; }
  }
  .pulse-supporter-settings .pulse-settings-workspace-heading { margin-bottom: 20px; }
  .pulse-supporter-settings h2 { font-size: 20px; margin: 0 0 6px; }
  .pulse-supporter-detail { color: ${theme.textSecondary}; font-size: 12px; }
  /* The one perk list, under the offer's price line. */
  .pulse-supporter-help { min-width: 0; }
  .pulse-supporter-help > summary { box-sizing: border-box; color: ${theme.textPrimary}; cursor: pointer; font-size: 13px; font-weight: 700; min-height: 44px; padding: 12px 0; }
  .pulse-supporter-help > summary:focus-visible { border-radius: 4px;   }
  /* The crest drawn large with a foil sheen (2026-11-22 pick 5): CSS tilt and sweep, no WebGL. */
  .pulse-foil-crest { --rx: 0deg; --ry: 0deg; --mx: 50%; --my: 35%; flex: none; height: 96px; perspective: 640px; touch-action: none; width: 96px; }
  .pulse-foil-crest-tilt { height: 100%; position: relative; transform: rotateX(var(--rx)) rotateY(var(--ry)); transition: transform 0.2s ease-out; width: 100%; }
  .pulse-foil-crest-gem { display: block; filter: drop-shadow(0 8px 14px rgba(0, 0, 0, 0.55)); height: 100%; overflow: visible; width: 100%; }
  .pulse-foil-crest-sheen {
    background:
      radial-gradient(circle at var(--mx) var(--my), rgba(255, 255, 255, 0.5), transparent 40%),
      linear-gradient(115deg, transparent 38%, color-mix(in srgb, var(--edge) 60%, transparent) 47%, rgba(255, 255, 255, 0.45) 50%, color-mix(in srgb, var(--edge) 60%, transparent) 53%, transparent 62%);
    background-position: 0 0, var(--mx) var(--my);
    background-size: 100% 100%, 260% 260%;
    clip-path: var(--clip);
    inset: 0;
    mix-blend-mode: screen;
    opacity: 0.8;
    pointer-events: none;
    position: absolute;
  }
  .pulse-foil-crest.is-sweeping .pulse-foil-crest-tilt { animation: pulse-foil-pop 0.9s ease-out; }
  .pulse-foil-crest.is-sweeping .pulse-foil-crest-sheen { animation: pulse-foil-sweep 0.9s ease-out; }
  @keyframes pulse-foil-sweep { from { background-position: 0 0, 120% 120%; } to { background-position: 0 0, -20% -20%; } }
  @keyframes pulse-foil-pop { 40% { transform: rotateX(var(--rx)) rotateY(var(--ry)) scale(1.06); } }
  @media (prefers-reduced-motion: reduce) {
    .pulse-foil-crest-tilt { transform: none; transition: none; }
    .pulse-foil-crest.is-sweeping .pulse-foil-crest-tilt, .pulse-foil-crest.is-sweeping .pulse-foil-crest-sheen { animation: none; }
  }
  .pulse-supporter-help > .pulse-supporter-rows { margin: 0 0 10px; }
  /* Policy destinations sit below the offer as a quiet row, not three CTAs. */
  .pulse-supporter-policies {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid ${theme.border};
  }
  .pulse-supporter-policies a, .pulse-supporter-withdrawal-link { display: inline-flex; align-items: center; box-sizing: border-box; min-width: 44px; min-height: 44px; padding: 0 4px; color: ${theme.textSecondary}; font-weight: 600; }
  .pulse-supporter-policies a:hover, .pulse-supporter-withdrawal-link:hover { color: var(--pulse-accent-soft, #c4b5fd); }
  .pulse-journey-inline-link { display: inline-flex; align-items: center; box-sizing: border-box; min-height: 44px; padding: 0 4px; border: 0; background: transparent; color: ${theme.textPrimary}; font: inherit; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .pulse-journey-inline-link:hover:not(:disabled, [aria-disabled="true"]) { color: var(--pulse-accent-soft, #c4b5fd); }
  .pulse-journey-inline-link:is(:disabled, [aria-disabled="true"]) { opacity: .6; cursor: not-allowed; }
  .pulse-supporter-save-status { min-height: 20px; }
  /* Empty, the Looks card's save line takes no room; it stays in the page so what it says later is announced. */
  .pulse-supporter-studio > .pulse-supporter-save-status:empty { min-height: 0; position: absolute; }

  /* ---------- Account & Supporter: one column, the Supporter banner first (S1, 29 Nov) ----------
     The banner is the preview: on the left what Supporter adds, or who the
     member is, and the membership journey (one filled button at most, the price
     terms once under it, and text links); on the right a small panel in the
     look being tried, over the wallpaper being tried, which fills the banner. */
  .pulse-supporter-card {
    align-items: center;
    background: linear-gradient(180deg, #16161d 0%, #0d0d12 100%);
    border: 1px solid rgba(167, 139, 250, .22);
    border-radius: 16px;
    box-shadow: inset 0 1px rgba(255, 255, 255, 0.04);
    display: grid;
    gap: 22px;
    grid-template-columns: minmax(0, 1fr) 256px;
    isolation: isolate;
    margin-bottom: 14px;
    min-height: 312px;
    min-width: 0;
    overflow: clip;
    padding: 28px 26px 22px 30px;
    position: relative;
  }
  .pulse-supporter-card[data-supporter-wallpaper] { background: #0c0a14; }
  .pulse-supporter-stage-art, .pulse-supporter-stage-art > div { inset: 0; position: absolute; z-index: -2; }
  .pulse-supporter-stage-wallpaper { display: block; height: 100%; pointer-events: none; width: 100%; }
  /* Dark under the words, clear over the picture on the right. */
  .pulse-supporter-card[data-supporter-wallpaper]::before { background: linear-gradient(90deg, rgba(8, 7, 13, .92) 0%, rgba(8, 7, 13, .74) 38%, rgba(8, 7, 13, .12) 72%); content: ""; inset: 0; pointer-events: none; position: absolute; z-index: -1; }
  .pulse-supporter-stage-panel { align-self: center; min-width: 0; }
  /* The banner's words for anyone who isn't a Supporter (A, 1 Dec), as on the board; the label is 12 px, the page's smallest text. */
  .pulse-supporter-stage-label { align-items: center; background: rgba(139, 92, 246, .16); border: 1px solid rgba(167, 139, 250, .32); border-radius: 999px; color: #ddd6fe; display: inline-flex; font-size: 12px; font-weight: 700; height: 22px; justify-self: start; padding: 0 9px; }
  .pulse-supporter-stage-title { color: ${theme.textPrimary}; font-size: 34px; font-weight: 700; letter-spacing: -.02em; line-height: 1.06; margin: 0; text-wrap: balance; }
  .pulse-supporter-stage-lead { color: #cfcfdb; font-size: 13.5px; line-height: 1.5; margin: 0; text-wrap: pretty; }
  .pulse-supporter-stage-status { color: #b9b9c9; font-size: 12.5px; line-height: 1.5; margin: 0; }
  .pulse-supporter-stage-acts { margin-top: 4px; }
  @container pulse-supporter (max-width: 560px) {
    .pulse-supporter-card { gap: 18px; grid-template-columns: minmax(0, 1fr); min-height: 0; padding: 20px 18px 18px; }
    .pulse-supporter-card[data-supporter-wallpaper]::before { background: linear-gradient(180deg, rgba(8, 7, 13, .9) 0%, rgba(8, 7, 13, .6) 52%, rgba(8, 7, 13, .2) 100%); }
    .pulse-supporter-stage-title { font-size: 26px; }
  }
  .pulse-supporter-card-banner { border-radius: 10px; height: 92px; isolation: isolate; overflow: hidden; position: relative; }
  .pulse-supporter-card-title { display: grid; gap: 2px; left: 16px; max-width: calc(100% - 96px); position: absolute; top: 18px; z-index: 2; }
  .pulse-supporter-card-title strong { color: ${theme.textPrimary}; font-size: 15px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-supporter-card-title span { color: ${theme.textSecondary}; font-size: 12px; }
  .pulse-supporter-card-sample { color: ${theme.textMuted}; font-size: 12px; pointer-events: none; position: absolute; right: 12px; top: 12px; z-index: 2; }
  /* One column: the banner, the library, Seen in chat, then the account. */
  .pulse-supporter-column { display: grid; gap: 14px; margin-bottom: 14px; min-width: 0; }
  .pulse-supporter-column > :is(.pulse-supporter-card, .pulse-section-card) { margin-bottom: 0; }
  /* On a narrow window each row's name sits above its choices. */
  .pulse-supporter-studio { container: pulse-supporter-studio / inline-size; }
  @container pulse-supporter-studio (max-width: 480px) {
    .pulse-supporter-studio .pulse-supporter-look-row { grid-template-columns: minmax(0, 1fr); }
    .pulse-supporter-studio .pulse-supporter-look-row > legend { float: none; padding: 0; }
  }
  @container pulse-supporter-studio (max-width: 520px) {
    .pulse-supporter-studio .pulse-supporter-look-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  /* Looks (S1, 29 Nov): its name, the count and the lock note; one page under it since the wallpaper rehaul (11 Dec), no tabs. */
  .pulse-supporter-library-head { align-items: center; display: flex; flex-wrap: wrap; gap: 8px 12px; margin: 0 0 2px; }
  .pulse-supporter-library-title { color: ${theme.textPrimary}; font-size: 15px; font-weight: 700; line-height: 1.3; margin: 0; }
  .pulse-supporter-library-count { color: ${theme.textMuted}; font-size: 12.5px; }
  .pulse-supporter-lock-note, .pulse-supporter-library-note { align-items: center; color: ${theme.textSecondary}; display: inline-flex; font-size: 12.5px; gap: 6px; line-height: 1.4; }
  /* Each part of Looks is named as the Motion and Islands rows are (13 px, 600). */
  .pulse-supporter-look-label { color: ${theme.textPrimary}; font-size: 13px; font-weight: 600; line-height: 1.3; margin: 0; padding: 0; }
  legend.pulse-supporter-look-label, .pulse-supporter-look-row > legend.pulse-supporter-look-label { color: ${theme.textPrimary}; float: none; font-size: 13px; font-weight: 600; padding: 0 0 8px; }
  .pulse-supporter-look-group { border: 0; display: grid; gap: 8px; margin: 0; min-width: 0; padding: 0; }
  /* A lock marks a Supporter look; it never blocks trying it. */
  .pulse-supporter-lock { color: var(--pulse-accent-soft, #c4b5fd); display: inline-grid; flex: none; place-items: center; }
  .pulse-supporter-lock svg { height: 11px; width: 11px; }
  .pulse-supporter-look-row > legend .pulse-supporter-lock { margin-left: 6px; vertical-align: -1px; }
  .pulse-supporter-look-tile .pulse-supporter-lock { background: rgba(8, 8, 12, .7); border: 1px solid rgba(255, 255, 255, .14); border-radius: 7px; color: #e9e5ff; height: 22px; position: absolute; right: 6px; top: 6px; width: 22px; }
  .pulse-supporter-look-tile .pulse-supporter-lock svg { height: 12px; width: 12px; }
  /* Looks as tiles: the panel title in the look's paint over its edge, then the name. */
  .pulse-supporter-look-set { border: 0; display: grid; gap: 8px; margin: 0 0 6px; min-width: 0; padding: 0; }
  .pulse-supporter-look-tiles { display: grid; gap: 10px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .pulse-supporter-look-tile { background: #111118; border: 1px solid #262632; border-radius: 10px; color: ${theme.textPrimary}; cursor: pointer; display: grid; gap: 8px; min-width: 0; padding: 12px; position: relative; transition: border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard); }
  .pulse-supporter-look-tile:hover { border-color: #3d3d4c; }
  .pulse-supporter-look-tile:has(:checked) { border-color: transparent; box-shadow: 0 0 0 2px var(--pulse-accent, #8b5cf6); }
  .pulse-supporter-look-tile:has(:focus-visible) { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-supporter-look-tile input { height: 1px; opacity: 0; position: absolute; width: 1px; }
  .pulse-supporter-look-tile-art { border-bottom: 1px solid #262632; border-radius: 9px 9px 0 0; display: block; margin: -12px -12px 0; overflow: hidden; }
  .pulse-supporter-look-tile-art canvas { background: ${theme.bgCanvas}; display: block; height: 56px; width: 100%; }
  .pulse-supporter-look-tile-head { border-bottom: 1.5px solid var(--spk-fin, ${theme.border}); min-width: 0; padding: 0 26px 7px 0; }
  .pulse-supporter-look-tile-head b { display: block; font-size: 13px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-supporter-look-tile small { align-items: center; display: flex; flex-wrap: wrap; font-size: 12.5px; font-weight: 600; gap: 4px 6px; overflow-wrap: anywhere; }  .pulse-supporter-look-set:disabled .pulse-supporter-look-tile { cursor: wait; }
  .pulse-supporter-look-tiles > .pulse-supporter-saved-look { align-items: stretch; display: flex; min-width: 0; }
  .pulse-supporter-look-tiles > .pulse-supporter-saved-look > .pulse-supporter-look-tile { flex: 1 1 auto; }
  .pulse-supporter-look-tiles > .pulse-supporter-save-look { min-height: 64px; }
  /* Under both while there is no Account box: who handles payments, then the policies, as wide as the pair.
     Its links drop their side padding so a wrapped row starts in line with the sentence; each stays a 44 px target.
     It sits just above the settings footer, so it takes that footer's size and links. */
  /* The footer line spans the column, as wide as the cards above it. */
  .pulse-supporter-policies[data-supporter-footline] { column-gap: 24px; font-size: 13px; max-width: none; }
  .pulse-supporter-policies[data-supporter-footline] a { color: var(--pulse-accent-soft, #c4b5fd); font-weight: 400; padding: 0; }
  .pulse-supporter-policies > span { align-self: center; color: ${theme.textMuted}; }
  .pulse-supporter-card-body { display: grid; min-width: 0; padding: 0; }
  .pulse-supporter-card[data-supporter-card="offer"] .pulse-supporter-card-body { align-content: center; gap: 10px; max-width: 410px; }
  .pulse-supporter-card-who { align-items: center; display: flex; gap: 10px; min-width: 0; }
  .pulse-supporter-card-who > div { display: grid; gap: 2px; min-width: 0; }
  .pulse-supporter-card-who strong { color: ${theme.textPrimary}; font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
  .pulse-supporter-card-who span { align-items: center; color: ${theme.textSecondary}; display: flex; font-size: 12px; gap: 6px; }
  .pulse-supporter-card-avatar { align-items: center; background: ${theme.panel}; border-radius: 50%; color: var(--pulse-accent-ink, #ddd6fe); display: inline-flex; flex: 0 0 36px; font-weight: 700; height: 36px; justify-content: center; overflow: hidden; width: 36px; }
  .pulse-supporter-card-avatar img { height: 100%; object-fit: cover; width: 100%; }
  .pulse-supporter-card-crest { fill: ${theme.panelElevated}; flex: none; stroke: var(--pulse-accent-soft, #c4b5fd); }
  /* The foot: a rule under the perks or the member, then status, price, button, terms and links. */
  .pulse-supporter-card .pulse-journey { gap: 12px; min-height: 0; }
  .pulse-supporter-card-body > * + .pulse-journey { border-top: 1px solid rgba(255, 255, 255, 0.07); margin-top: 18px; padding-top: 16px; }
  .pulse-supporter-card-body > * + .pulse-journey[data-journey-state="active"] { border-top: 0; margin-top: 2px; padding-top: 0; }
  /* On the offer the status and the button follow the sentence, as on the board: no rule between them. */
  .pulse-supporter-card[data-supporter-card="offer"] .pulse-supporter-card-body > * + .pulse-journey { border-top: 0; margin-top: 0; padding-top: 0; }
  .pulse-supporter-card[data-supporter-card="offer"] .pulse-journey { gap: 14px; }
  .pulse-supporter-card[data-supporter-card="offer"] .pulse-journey-status p:not(.pulse-journey-title, .pulse-journey-notice) { color: #b9b9c9; font-size: 12.5px; line-height: 1.5; }
  /* An empty status leaves no gap; it stays in the page so what it says later is announced. */
  .pulse-supporter-card .pulse-journey-status:empty { position: absolute; }
  .pulse-supporter-card .pulse-journey-status p:not(.pulse-journey-title, .pulse-journey-notice) { color: ${theme.textSecondary}; font-size: 13px; }
  .pulse-supporter-card .pulse-journey[data-tone="warn"] .pulse-journey-title { color: #fed7aa; }
  .pulse-supporter-card .pulse-journey-actions > * { flex: 1 1 100%; }
  .pulse-supporter-price { align-items: baseline; display: flex; gap: 6px; }
  .pulse-supporter-price b { color: ${theme.textPrimary}; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
  .pulse-supporter-price span { color: ${theme.textSecondary}; }
  .pulse-supporter-settings .pulse-supporter-fine { color: ${theme.textMuted}; font-size: 12px; line-height: 1.5; }
  .pulse-journey-links { align-items: center; display: flex; flex-wrap: wrap; gap: 0 12px; }
  .pulse-journey-links > .pulse-journey-inline-link:first-child { margin-left: -4px; }
  .pulse-supporter-rowline { border-top: 1px solid rgba(255, 255, 255, 0.07); display: grid; gap: 2px; padding-top: 14px; }
  .pulse-supporter-settings .pulse-supporter-rowline-key { color: ${theme.textMuted}; font-size: 12px; }
  .pulse-supporter-line { align-items: center; display: flex; flex-wrap: wrap; gap: 0 12px; justify-content: space-between; }
  .pulse-supporter-line > .pulse-journey-inline-link:first-child { margin-left: -4px; }
  .pulse-supporter-line [data-journey-renewal] { color: ${theme.textSecondary}; font-size: 12px; }
  .pulse-supporter-ext { font-size: 0.9em; margin-left: 5px; opacity: 0.8; }

  /* Your look's live preview: the small panel on the banner (S1, 29 Nov), frosted over the wallpaper as much as the card shade says. */
  .pulse-supporter-preview { display: grid; gap: 8px; margin: 0; min-width: 0; position: relative; }
  /* Since 9 Dec the sample is the panel's own two islands, the header card and then Right now, in the islands' own look (#0d0d12, radius 16). */
  .pulse-supporter-sample-panel { display: grid; gap: 8px; min-width: 0; }
  .pulse-supporter-sample { background: #0d0d12; border: 1px solid #25252f; border-radius: 16px; box-shadow: 0 10px 22px -18px rgb(0 0 0 / .9); min-width: 0; padding: 12px; position: relative; }
  /* The sample's header card takes its own --pulse-frost (Adapts or Steady) like the sample's other cards, as the panel's header island does; until the wallpaper is read, the card shade less 12%. */
  :is(.pulse-supporter-card, .pulse-wallpaper-preview)[data-supporter-wallpaper] .pulse-supporter-sample { -webkit-backdrop-filter: blur(4px) saturate(1.15); backdrop-filter: blur(4px) saturate(1.15); background: rgba(14, 13, 20, var(--pulse-frost, calc(var(--pulse-scrim, .78) - .12))); border-color: rgba(255, 255, 255, .12); }
  /* The header card is the panel's header island: title, Live, the time line and the Sample chip, with no line of light and no rule under it (9 Dec, "looks tacky"). */
  .pulse-supporter-mini-head { isolation: isolate; overflow: hidden; padding: 10px 12px 9px; }
  .pulse-supporter-sample-head { align-items: flex-start; display: flex; gap: 8px; min-width: 0; }
  .pulse-supporter-sample-copy { flex: 1 1 auto; min-width: 0; }
  .pulse-supporter-sample-copy > div:first-child { min-width: 0; }
  .pulse-supporter-sample-head h2 { white-space: nowrap; font-size: 15px !important; letter-spacing: -.01em !important; }
  .pulse-supporter-sample-head h2 + span { align-self: center; white-space: nowrap; }
  .pulse-supporter-sample-head .pulse-supporter-preview-state { border: 1px solid rgba(255, 255, 255, .14); border-radius: 999px; color: #b9b9c9; flex: none; font-size: 12px; font-weight: 600; line-height: 1.4; margin-left: auto; padding: 0 7px; }
  /* Right now draws with the panel's own metric classes; only the list's default margins are reset here. */
  .pulse-supporter-sample-metrics { margin: 0; }
  .pulse-supporter-sample-metrics dd { margin: 0; }
  .pulse-supporter-preview-foot { align-items: center; display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; }
  .pulse-supporter-stage-now { background: rgba(10, 10, 15, .62); border: 1px solid rgba(255, 255, 255, .1); border-radius: 999px; color: #d6d6e2; font-size: 12px; line-height: 1.5; padding: 3px 9px; }
  .pulse-supporter-stage-now b { font-weight: 600; }
  .pulse-supporter-settings .pulse-supporter-chat-line { background: #18181b; border: 1px solid #2f2f35; border-radius: 8px; color: #efeff1; font: 13px/20px Inter, ui-sans-serif, system-ui, sans-serif; overflow-wrap: anywhere; padding: 6px 10px; }
  .pulse-supporter-chat-line b { font-weight: 700; }
  .pulse-supporter-chat-line .pulse-crest, .pulse-supporter-chat-line svg { display: inline-block; height: 18px; margin: 0 3px -4px 0; width: 18px; }

  /* "Your look": looks, paint, motion and backdrop as rows of pills. */
  .pulse-supporter-look { display: grid; gap: 12px; }
  .pulse-supporter-look-row { align-items: start; border: 0; display: grid; gap: 6px 14px; grid-template-columns: minmax(0, 120px) minmax(0, 1fr); margin: 0; min-width: 0; padding: 0; }
  .pulse-supporter-look-row > legend { color: ${theme.textSecondary}; float: left; font-size: 12px; font-weight: 700; padding: 8px 0 0; }
  .pulse-supporter-tiles { display: flex; flex-wrap: wrap; gap: 6px; }
  .pulse-supporter-tile { align-items: center; background: rgba(255, 255, 255, 0.024); border: 1px solid ${theme.border}; border-radius: 999px; color: ${theme.textSecondary}; cursor: pointer; display: inline-flex; gap: 6px; min-height: 34px; min-width: 0; padding: 4px 12px; position: relative; transition: border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), background-color var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-press-ms, var(--pulse-motion-interactive)) var(--pulse-ease-out); }
  .pulse-supporter-tile:hover { border-color: ${theme.accentSoft}; color: ${theme.textPrimary}; }
  .pulse-supporter-tile:has(:checked) { background: ${theme.panelElevated}; border-color: ${theme.accentSoft}; box-shadow: inset 0 0 0 1px rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.14); color: ${theme.textPrimary}; }
  /* Keyboard focus only: a click on a tile, wallpaper, cover or Off leaves no ring. */
  .pulse-supporter-tile:is(:focus-visible, :has(:focus-visible)) { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-supporter-tile input { height: 1px; opacity: 0; position: absolute; width: 1px; }
  /* A paint's colour, from the kit's finish variables; Default shows your theme accent. */
  .pulse-supporter-swatch { background: var(--spk-fin, ${theme.accentSoft}); border-radius: 50%; box-shadow: 0 0 8px rgba(var(--spk-fin-rgb, 167, 139, 250), 0.55); flex: none; height: 10px; width: 10px; }
  /* Default is no paint: an empty ring, never a paint's colour inherited from the card. */
  .pulse-supporter-swatch[data-swatch="default"] { background: transparent; border: 1.5px solid ${theme.textSecondary}; box-shadow: none; box-sizing: border-box; }
  .pulse-supporter-motion-sample { font-size: 15px; font-weight: 800; line-height: 1; pointer-events: none; }
  .pulse-supporter-saved-look { align-items: center; display: inline-flex; gap: 2px; }
  .pulse-supporter-look-remove { background: transparent; border: 0; border-radius: 999px; color: ${theme.textSecondary}; cursor: pointer; font: inherit; font-size: 16px; height: 30px; line-height: 1; padding: 0; width: 30px; }
  .pulse-supporter-look-remove:hover { background: rgba(255, 255, 255, 0.06); color: ${theme.textPrimary}; }
  .pulse-supporter-look-remove:disabled, .pulse-supporter-save-look:disabled { cursor: not-allowed; opacity: .6; }
  .pulse-supporter-look-remove:focus-visible, .pulse-supporter-save-look:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  /* The Save look tile takes the look tiles' 10 px corner (a 999 px pill drew it as an oval in the tile grid). */
  .pulse-supporter-save-look { background: transparent; border: 1px dashed ${theme.border}; border-radius: 10px; color: ${theme.textSecondary}; cursor: pointer; font: inherit; font-size: 12px; font-weight: 700; min-height: 34px; padding: 4px 12px; }
  .pulse-supporter-save-look:hover { border-color: ${theme.accentSoft}; color: ${theme.textPrimary}; }
  .pulse-supporter-backdrop { border: 0; margin: 0; min-width: 0; padding: 0; }
  /* Intensity: a full row under Header light, laid out like Shade (the shared slider rules are under the wallpaper bar). */
  /* Inset by the wallpaper bar's padding and border (12px + 1px), so the Intensity bar lines up with the Shade bar (S1 Pill). */
  .pulse-supporter-intensity { margin: 8px 13px 0; }
  .pulse-supporter-tile small { font-size: 12px; font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-supporter-tile-chip { background: ${theme.panel}; border: 1px solid ${theme.border}; border-radius: 999px; box-sizing: border-box; color: ${theme.textPrimary}; font-size: 12px; font-weight: 700; line-height: 16px; max-width: 100%; overflow: hidden; padding: 0 6px; pointer-events: none; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-supporter-tile-chip[data-chip="previewing"] { border-color: ${theme.accentSoft}; border-style: dashed; }
  .pulse-supporter-look-row:disabled .pulse-supporter-tile { cursor: wait; }
  /* Browsing ★A (22 Dec): family tabs that only filter, then every wallpaper as a picture with its name. */
  .pulse-wallpaper-tabs { border-bottom: 1px solid #26262e; display: flex; flex-wrap: wrap; gap: 0 2px; }
  .pulse-wallpaper-tab { align-items: center; background: transparent; border: 0; border-bottom: 2px solid transparent; color: ${theme.textSecondary}; cursor: pointer; display: inline-flex; font: inherit; font-size: 13px; font-weight: 600; gap: 6px; margin-bottom: -1px; min-height: 38px; padding: 0 9px; transition: color var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard); }
  .pulse-wallpaper-tab:hover { color: ${theme.textPrimary}; }
  .pulse-wallpaper-tab[aria-selected="true"] { border-bottom-color: ${theme.accentSoft}; color: ${theme.textPrimary}; }
  .pulse-wallpaper-tab:focus-visible { border-radius: 6px; outline: 2px solid ${theme.accentSoft}; outline-offset: -2px; }
  .pulse-wallpaper-tab-count { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .22); border-radius: 6px; color: ${theme.textPrimary}; font-size: 12px; font-variant-numeric: tabular-nums; line-height: 18px; padding: 0 6px; }
  .pulse-wallpaper-grid { display: grid; gap: 14px 12px; grid-template-columns: repeat(3, minmax(0, 1fr)); padding-top: 4px; }
  .pulse-wallpaper-pic { color: ${theme.textSecondary}; cursor: pointer; display: grid; gap: 7px; min-width: 0; position: relative; }
  .pulse-wallpaper-pic input { height: 1px; opacity: 0; position: absolute; width: 1px; }
  .pulse-wallpaper-pic-art { aspect-ratio: 16 / 10; background: ${theme.bgCanvas}; border: 1px solid #262632; border-radius: 10px; display: grid; overflow: hidden; position: relative; transition: border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard); }
  .pulse-wallpaper-pic-art > canvas { display: block; grid-area: 1 / 1; height: 100%; width: 100%; }
  .pulse-wallpaper-pic:hover { color: ${theme.textPrimary}; }
  .pulse-wallpaper-pic:hover .pulse-wallpaper-pic-art { border-color: #4a4a5a; }
  .pulse-wallpaper-pic:has(:checked) { color: ${theme.accentSoft}; }
  .pulse-wallpaper-pic:has(:checked) .pulse-wallpaper-pic-art { border-color: transparent; box-shadow: 0 0 0 2px var(--pulse-accent, #8b5cf6); }
  /* Keyboard focus only: a click on a picture leaves no ring. */
  .pulse-wallpaper-pic:has(:focus-visible) .pulse-wallpaper-pic-art { outline: 2px solid ${theme.accentSoft}; outline-offset: 3px; }
  .pulse-wallpaper-pic-check { bottom: 7px; display: none; position: absolute; right: 7px; }
  .pulse-wallpaper-pic-check circle { fill: var(--pulse-accent, #8b5cf6); }
  .pulse-wallpaper-pic-check path { stroke: #fff; }
  .pulse-wallpaper-pic:has(:checked) .pulse-wallpaper-pic-check { display: block; }
  .pulse-wallpaper-pic-name { align-items: center; display: flex; font-size: 12.5px; font-weight: 600; gap: 5px; line-height: 1.3; min-width: 0; }
  .pulse-wallpaper-pic-name > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-wallpaper-moves { color: ${theme.textSecondary}; flex: none; }
  .pulse-wallpaper-pic .pulse-supporter-lock { background: rgba(8, 8, 12, .7); border: 1px solid rgba(255, 255, 255, .14); border-radius: 7px; color: #e9e5ff; height: 22px; position: absolute; right: 6px; top: 6px; width: 22px; }
  .pulse-wallpaper-set:disabled .pulse-wallpaper-pic { cursor: wait; }
  .pulse-wallpaper-icon { flex: none; }
  /* The bar under the styles (S1, 29 Nov): the pick and its line, ghost Shuffle (or One layout), Back and Off. */
  .pulse-wallpaper-caption { align-items: center; background: #0b0b10; border: 1px solid #22222c; border-radius: 10px; color: ${theme.textSecondary}; display: grid; font-size: 12.5px; gap: 6px 16px; grid-template-columns: minmax(0, 1fr) auto; line-height: 1.45; margin-top: 6px; padding: 12px; }
  .pulse-wallpaper-caption p { margin: 0; min-width: 0; }
  .pulse-wallpaper-caption p b { color: ${theme.textPrimary}; display: block; font-size: 13px; font-weight: 600; }
  .pulse-wallpaper-caption p span { display: block; }
  .pulse-wallpaper-caption-acts { align-items: center; display: flex; flex-wrap: wrap; gap: 4px; }
  .pulse-wallpaper-caption-acts .pulse-wallpaper-ghost { --pulse-btn-h: 36px; background: transparent; border-color: transparent; color: ${theme.textSecondary}; padding: 0 8px; }
  .pulse-wallpaper-caption-acts .pulse-wallpaper-ghost:hover:not(:disabled, [aria-disabled="true"]) { background: rgba(255, 255, 255, .05); border-color: transparent; color: ${theme.textPrimary}; }
  .pulse-wallpaper-caption-acts .pulse-wallpaper-ghost:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-wallpaper-caption-acts .pulse-wallpaper-off[aria-pressed="true"] { color: ${theme.textPrimary}; }
  /* The two sliders, Shade and Intensity, as one Pill (slider board S1, Aron's pick 30 Nov; PillRange.tsx): a 32 px bar with the name and
     number inside, a soft violet fill and a slim light edge at the value, which fades where it would cross the name or the number. Hover
     adds fill, lightens the rim and thickens the edge; a drag keeps that, deepens the fill and turns the number bold; keyboard focus rings
     the bar. Keys glide 120 ms, a click 160 ms, a drag follows at once. A real range input lies invisibly over the bar. */
  label.pulse-pill-range { align-items: center; background: #17171f; border-radius: 10px; box-shadow: inset 0 0 0 1px #2a2a35; box-sizing: border-box; color: ${theme.textSecondary}; cursor: ew-resize; display: flex; font-size: 12.5px; font-weight: 600; gap: 10px; height: 32px; justify-content: space-between; min-width: 0; overflow: hidden; padding: 0 12px; position: relative; transition: box-shadow 120ms ease; }
  .pulse-pill-range::before { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .30); bottom: 0; content: ''; left: 0; position: absolute; top: 0; transition: width 120ms ease, background-color 120ms ease; width: calc(var(--pulse-pill, 0) * 100%); }
  .pulse-pill-range::after { background: ${theme.accentSoft}; border-radius: 2px; bottom: 7px; content: ''; left: clamp(6px, calc(var(--pulse-pill, 0) * 100%), calc(100% - 6px)); position: absolute; top: 7px; transform: translateX(-50%); transition: left 120ms ease, width 120ms ease, opacity 120ms ease; width: 2px; }
  .pulse-pill-range[data-aside]::after { opacity: 0; }
  .pulse-pill-range > :is(.pulse-pill-range-name, output, .pulse-pill-range-lit) { pointer-events: none; position: relative; text-shadow: 0 0 1px #17171f, 0 0 4px rgb(23 23 31 / .9); white-space: nowrap; z-index: 1; }
  .pulse-pill-range > output { color: ${theme.textPrimary}; font-variant-numeric: tabular-nums; }
  .pulse-pill-range > .pulse-pill-range-lit { align-items: center; bottom: 0; box-sizing: border-box; clip-path: inset(0 calc((1 - var(--pulse-pill, 0)) * 100%) 0 0); color: #fff; display: flex; left: 0; padding: 0 12px; position: absolute; right: 0; top: 0; transition: clip-path 120ms ease; }
  .pulse-pill-range > input[type="range"] { -webkit-appearance: none; appearance: none; background: transparent; cursor: inherit; height: 100%; inset: 0; margin: 0; min-height: 0; opacity: 0; position: absolute; width: 100%; z-index: 2; }
  .pulse-pill-range > input[type="range"]::-webkit-slider-runnable-track { background: transparent; height: 100%; }
  /* The invisible thumb is 2 px wide, so a click lands where the edge is drawn. */
  .pulse-pill-range > input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; height: 100%; width: 2px; }
  .pulse-pill-range > input[type="range"]::-moz-range-thumb { border: 0; height: 100%; width: 2px; }
  .pulse-pill-range:not([data-disabled]):hover, .pulse-pill-range[data-down] { box-shadow: inset 0 0 0 1px #4a4a5a; }
  .pulse-pill-range:not([data-disabled]):hover::before { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .38); }
  .pulse-pill-range[data-down]::before { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .40); }
  .pulse-pill-range:not([data-disabled]):hover::after, .pulse-pill-range[data-down]::after { width: 4px; }
  .pulse-pill-range[data-down] > output { font-weight: 700; }
  .pulse-pill-range:has(> input:focus-visible) { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-pill-range[data-disabled] { cursor: not-allowed; opacity: .45; }
  .pulse-pill-range[data-down]::before, .pulse-pill-range[data-down]::after, .pulse-pill-range[data-down] > .pulse-pill-range-lit { transition-duration: 160ms; }
  .pulse-pill-range[data-moving]::before, .pulse-pill-range[data-moving]::after, .pulse-pill-range[data-moving] > .pulse-pill-range-lit { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .pulse-pill-range, .pulse-pill-range::before, .pulse-pill-range::after, .pulse-pill-range > .pulse-pill-range-lit { transition: none; }
  }
  .pulse-wallpaper-one { align-items: center; border: 1px dashed ${theme.border}; border-radius: 8px; color: ${theme.textMuted}; display: inline-flex; font-size: 12px; font-weight: 600; min-height: 30px; padding: 0 9px; white-space: nowrap; }

  /* Wallpaper: the tabs and pictures, with the live preview pinned beside them (Sample ★A, 22 Dec). */
  .pulse-wallpaper-library { container: pulse-wallpaper / inline-size; display: grid; min-width: 0; }
  .pulse-wallpaper-browse { align-items: start; display: grid; gap: 14px 20px; min-width: 0; }
  .pulse-wallpaper-browse[data-preview] { grid-template-columns: minmax(0, 1fr) 300px; }
  .pulse-wallpaper-controls { container: pulse-wallpaper-pics / inline-size; display: grid; gap: 12px; min-width: 0; }
  .pulse-wallpaper-aside { align-self: start; display: grid; gap: 8px; min-width: 0; position: sticky; top: 12px; }
  .pulse-wallpaper-aside-title { color: ${theme.textPrimary}; font-size: 13px; font-weight: 600; line-height: 1.3; margin: 0; }
  .pulse-wallpaper-aside-head { align-items: center; display: flex; gap: 8px; justify-content: space-between; min-height: 38px; }
  .pulse-wallpaper-aside-foot { display: flex; justify-content: flex-end; }
  .pulse-wallpaper-aside .pulse-wallpaper-ghost { --pulse-btn-h: 32px; background: transparent; border-color: transparent; color: ${theme.textSecondary}; gap: 6px; padding: 0 8px; }
  .pulse-wallpaper-aside .pulse-wallpaper-ghost:hover:not(:disabled) { background: rgba(255, 255, 255, .05); border-color: transparent; color: ${theme.textPrimary}; }
  .pulse-wallpaper-aside .pulse-wallpaper-ghost:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-wallpaper-aside .pulse-wallpaper-ghost[aria-pressed="true"] { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .16); color: ${theme.textPrimary}; }
  .pulse-wallpaper-spike { border-color: #2f2f3b; }
  /* The panel at its width, the 32 px strip Twitch leaves open, then its cards; the wallpaper is drawn at the panel's own height and the frame shows its top. */
  .pulse-wallpaper-preview { background: #0e0e10; border: 1px solid #26262e; border-radius: 14px; height: 340px; isolation: isolate; overflow: hidden; position: relative; }
  .pulse-wallpaper-preview-art { display: block; height: var(--pulse-preview-panel, 640px); left: 0; pointer-events: none; position: absolute; top: 0; width: 100%; z-index: -1; }
  .pulse-wallpaper-preview-cards { padding: 32px 8px 8px; transition: opacity 160ms var(--pulse-ease-standard, ease); }
  .pulse-wallpaper-preview[data-cards="hidden"] .pulse-wallpaper-preview-cards { opacity: 0; }
  .pulse-wallpaper-preview-open { display: none; }
  .pulse-wallpaper-set { border: 0; display: grid; gap: 8px; margin: 0; min-width: 0; padding: 0; }
  .pulse-wallpaper-follows { border-top: 1px solid ${theme.border}; padding-top: 12px; }
  .pulse-wallpaper-shade { align-items: center; color: ${theme.textSecondary}; display: grid; font-size: 12px; font-weight: 700; gap: 4px 10px; grid-template-columns: minmax(0, 1fr) auto; }
  .pulse-wallpaper-frost > .pulse-settings-choice-grid, .pulse-wallpaper-frost > .pulse-settings-hint { grid-column: 1 / -1; }
  .pulse-wallpaper-frost > .pulse-settings-hint { font-weight: 400; }
  .pulse-wallpaper-frost { border: 0; margin: 0; min-width: 0; padding: 0; }
  .pulse-wallpaper-frost > .pulse-settings-choice-grid { justify-self: start; }
  .pulse-wallpaper-source { align-items: center; background: ${theme.bgCanvas}; border: 1px solid ${theme.border}; border-radius: 10px; color: ${theme.textSecondary}; display: flex; flex-wrap: wrap; font-size: 13px; gap: 8px 12px; margin: 0; padding: 10px 12px; }
  .pulse-wallpaper-source[data-empty] { color: ${theme.textMuted}; }
  .pulse-wallpaper-source b { color: ${theme.textPrimary}; }
  .pulse-wallpaper-source-faces { display: inline-flex; gap: 3px; }
  .pulse-wallpaper-source-faces img { height: 20px; object-fit: contain; width: 20px; }
  .pulse-wallpaper-source > .pulse-link-btn { margin-left: auto; }
  /* An Emotes wallpaper with none saved: a quiet word over its sky on its picture, one line under the sample. */
  .pulse-wallpaper-pic-art > .pulse-wallpaper-empty { align-self: center; color: ${theme.textSecondary}; font-size: 12px; font-weight: 500; grid-area: 1 / 1; justify-self: center; line-height: 1.3; padding: 0 8px; pointer-events: none; text-align: center; }
  .pulse-wallpaper-sample-empty { background: rgba(10, 10, 15, .62); border: 1px solid rgba(255, 255, 255, .1); border-radius: 10px; color: #b4b4c4; font-size: 12.5px; line-height: 1.4; margin: 0 0 8px; order: 3; padding: 8px 10px; }
  /* The banner's small panel (A, 1 Dec): the look's mini panel, then what it shows. */
  .pulse-supporter-sample-stage { display: grid; gap: 8px; min-width: 0; }
  /* The Trying line (A1): one line under the banner, what is being tried and Reset. */
  .pulse-supporter-trying { align-items: center; background: #0e0e13; border: 1px solid #26262e; border-radius: 12px; box-sizing: border-box; display: flex; gap: 10px; justify-self: stretch; min-width: 0; padding: 8px 8px 8px 12px; }
  .pulse-supporter-trying-text { display: grid; flex: 1; gap: 1px; min-width: 0; }
  .pulse-supporter-trying-text b { color: ${theme.textPrimary}; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-supporter-trying-text span { color: ${theme.textMuted}; font-size: 12px; }
  .pulse-supporter-trying .pulse-supporter-trying-reset { --pulse-btn-h: 32px; flex: none; }
  .pulse-wallpaper-controls > .pulse-supporter-detail { margin: 0; }
  /* Two pictures a row once three would be small. */
  @container pulse-wallpaper-pics (max-width: 400px) {
    .pulse-wallpaper-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  /* Too narrow to read beside its buttons: the line takes the full width and the buttons go under it. */
  @container pulse-wallpaper-pics (max-width: 520px) {
    .pulse-wallpaper-caption { grid-template-columns: minmax(0, 1fr); }
    .pulse-wallpaper-caption-acts { margin-left: -8px; }
  }
  /* Too narrow for the preview beside the pictures: it is a strip over them, the strip and the header card, and pressing it opens the whole preview. */
  @container pulse-wallpaper (max-width: 600px) {
    .pulse-wallpaper-browse[data-preview] { grid-template-columns: minmax(0, 1fr); }
    /* Pinned flush with the top of the scrolling page: sticky counts from inside the page's top padding (20 px, 14 on a phone), which would leave a sliver of pictures showing above the strip. */
    .pulse-wallpaper-aside { background: #111117; margin: 0 -4px; order: -1; padding: 4px 4px 10px; top: -20px; z-index: 3; }
    /* Keep the deep link, family tabs and radio focus below the sticky sample. */
    .pulse-wallpaper-browse[data-preview] { --preview-clearance: 180px; }
    .pulse-wallpaper-browse[data-preview]:has(.pulse-wallpaper-aside[data-open]) { --preview-clearance: 448px; }
    .pulse-wallpaper-browse[data-preview] :is(.pulse-wallpaper-controls, .pulse-wallpaper-tab, .pulse-wallpaper-pic input) { scroll-margin-top: var(--preview-clearance); }
    .pulse-wallpaper-pic input { scroll-margin-bottom: 128px; }
    .pulse-wallpaper-preview { height: 112px; transition: height 200ms var(--pulse-ease-standard, ease); }
    .pulse-wallpaper-aside[data-open] .pulse-wallpaper-preview { height: 340px; }
    .pulse-wallpaper-aside:not([data-open]) .pulse-wallpaper-aside-foot { display: none; }
    .pulse-wallpaper-preview-open { background: transparent; border: 0; border-radius: 14px; cursor: pointer; display: block; inset: 0; position: absolute; z-index: 1; }
    .pulse-wallpaper-preview-open:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: -2px; }
  }
  @media (max-width: 640px) {
    @container pulse-wallpaper (max-width: 600px) { .pulse-wallpaper-aside { top: -14px; } }
  }
  @media (prefers-reduced-motion: reduce) {
    .pulse-wallpaper-preview, .pulse-wallpaper-preview-cards { transition: none; }
  }
  /* Transparency effects off: solid cards, the same shade and edge the panel's islands take then (theme.ts), so the preview stays honest.
     Hold to see glass (call 4 ★B) lets the sample show its glass while held. */
  @media (prefers-reduced-transparency: reduce) {
    :is(.pulse-supporter-card, .pulse-wallpaper-preview)[data-supporter-wallpaper] .pulse-supporter-sample-stage:not([data-peek-glass]) .pulse-supporter-sample { -webkit-backdrop-filter: none; backdrop-filter: none; background: rgba(16, 14, 24, .96); border-color: rgba(255, 255, 255, .1); }
  }
  @media (max-width: 620px) {
    .pulse-supporter-look-row { grid-template-columns: minmax(0, 1fr); }
    .pulse-supporter-look-row > legend { float: none; padding: 0; }
  }

  /* Paint and Motion (S1, 29 Nov): the row's name and what it does, the choices as one segmented control. */
  .pulse-supporter-look-row.pulse-supporter-seg-row { align-items: center; gap: 0 14px; grid-template-areas: "name seg" "hint seg"; grid-template-columns: minmax(0, 1fr) auto; padding: 6px 0; }
  .pulse-supporter-look-row.pulse-supporter-seg-row > legend { color: ${theme.textPrimary}; float: left; font-size: 13px; font-weight: 600; grid-area: name; padding: 0; }
  .pulse-supporter-seg-row > .pulse-supporter-row-hint { color: ${theme.textSecondary}; font-size: 12.5px; grid-area: hint; line-height: 1.45; }
  .pulse-supporter-seg-row > :is(.pulse-supporter-seg, .pulse-settings-choice-grid) { grid-area: seg; }
  .pulse-supporter-seg-row > .pulse-settings-choice-grid { justify-self: end; }
  .pulse-supporter-seg-row > :is(.pulse-supporter-row-note, .pulse-supporter-peek-hold, .pulse-save-failure) { grid-column: 1 / -1; margin-top: 6px; }
  /* Card darkness under Islands (call 3 ★B), the full row, laid out like Intensity. */
  .pulse-supporter-seg-row > :is(.pulse-supporter-island-shade, .pulse-card-dark-strip) { grid-column: 1 / -1; margin-top: 8px; }
  .pulse-supporter-peek { --pulse-btn-h: 32px; touch-action: none; user-select: none; }
  .pulse-supporter-peek[data-held] { border-color: ${theme.accentSoft}; color: ${theme.textPrimary}; }
  /* Settings › Panel on the StreamPulse page: Card darkness in the Islands row while a wallpaper is saved, then the transparency note. */
  .pulse-island-shade-field { display: grid; gap: 6px; }
  /* Card darkness strip: two look-alike cards over the wallpaper, as dark as the slider says (aria-hidden decoration). Its green is the panel cards' (Islands.tsx); text keeps the 12px settings floor. */
  .pulse-card-dark-strip { background: #1c1636; border-radius: 12px; height: 132px; isolation: isolate; overflow: hidden; position: relative; }
  .pulse-card-dark-strip > canvas { height: 100%; inset: 0; position: absolute; width: 100%; }
  .pulse-card-dark-cards { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; inset: 12px; position: absolute; }
  .pulse-card-dark-card { backdrop-filter: blur(8px) saturate(1.05); background: rgb(13 13 18 / var(--pulse-card-a, .7)); border: 1px solid rgba(255, 255, 255, .1); border-radius: 12px; color: ${theme.textPrimary}; display: grid; align-content: start; font-size: 12px; gap: 4px; padding: 9px 10px; transition: background-color 250ms ease; }
  .pulse-card-dark-card small { color: ${theme.textSecondary}; font-size: 12px; }
  .pulse-card-dark-card em { color: #34d399; font-style: normal; font-weight: 700; margin-left: 6px; }
  .pulse-card-dark-num { font-size: 17px; font-variant-numeric: tabular-nums; font-weight: 700; }
  @media (prefers-reduced-motion: reduce) { .pulse-card-dark-card { transition: none; } }
  .pulse-sw-field > .pulse-supporter-detail { margin: 0; }
  .pulse-supporter-seg { background: #0d0d12; border: 1px solid #22222b; border-radius: 9px; display: inline-flex; flex-wrap: wrap; gap: 0; justify-self: end; padding: 2px; }
  .pulse-supporter-seg .pulse-supporter-tile { background: none; border: 0; border-radius: 7px; box-shadow: none; color: ${theme.textSecondary}; min-height: 30px; padding: 5px 10px; }
  .pulse-supporter-seg .pulse-supporter-tile:hover { color: ${theme.textPrimary}; }
  .pulse-supporter-seg .pulse-supporter-tile small { font-size: 13px; font-weight: 400; }
  .pulse-supporter-seg .pulse-supporter-tile:has(:checked) { background: #1f1b2e; box-shadow: inset 0 0 0 1px rgba(167, 139, 250, .3); color: ${theme.textPrimary}; }
  @container pulse-supporter-studio (max-width: 520px) {
    .pulse-supporter-look-row.pulse-supporter-seg-row { grid-template-areas: "name" "hint" "seg"; grid-template-columns: minmax(0, 1fr); }
    :is(.pulse-supporter-seg, .pulse-supporter-seg-row > .pulse-settings-choice-grid) { justify-self: start; margin-top: 8px; }
  }
  /* Seen in chat folded into one row: its name, what it is about and its state, a chevron to open it. */
  .pulse-chat-badge-fold-title { margin: 0; }
  .pulse-chat-badge-fold-title button { align-items: center; appearance: none; background: none; border: 0; border-radius: 8px; color: inherit; cursor: pointer; display: flex; font: inherit; gap: 12px; margin: -4px; padding: 4px; text-align: left; width: calc(100% + 8px); }
  .pulse-chat-badge-fold-title button:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-chat-badge-fold-text { display: grid; flex: 1 1 auto; gap: 2px; min-width: 0; }
  .pulse-chat-badge-fold-text b { color: ${theme.textPrimary}; font-size: 13.5px; font-weight: 700; }
  .pulse-chat-badge-fold-text span { color: ${theme.textSecondary}; font-size: 12.5px; font-weight: 400; line-height: 1.45; }
  .pulse-chat-badge-fold-chev { color: ${theme.textMuted}; flex: none; transform: rotate(-90deg); transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard); }
  .pulse-chat-badge-fold.is-open .pulse-chat-badge-fold-chev { transform: none; }
  .pulse-chat-badge-fold-body { display: grid; gap: 12px; }
  .pulse-chat-badge-fold-body[hidden] { display: none; }
  .pulse-chat-badge-fold-tag { display: flex; }
  /* Keep the Twitch action ahead of the banner and every appearance control. */
  .pulse-supporter-identity { color: ${theme.textSecondary}; font-size: 13px; overflow-wrap: anywhere; }
  .pulse-supporter-column > .pulse-supporter-account-rows { min-width: 0; }
  .pulse-supporter-column .pulse-supporter-rows > div[data-row="sign-in"] { padding: 0; gap: 10px 16px; }
  .pulse-supporter-rows > div[data-row="sign-in"] { grid-template-columns: minmax(0, 1fr) auto; }
  .pulse-supporter-rows [data-row="sign-in"] dd strong { display: block; font-size: 13px; font-weight: 600; }
  .pulse-supporter-rows [data-row="sign-in"] dd small { font-size: 12.5px; }

  /* The Account card: plain label / value / action rows. */
  .pulse-supporter-rows { display: grid; gap: 0; margin: 0; }
  .pulse-supporter-rows > div { align-items: center; border-top: 1px solid rgba(255, 255, 255, 0.06); display: grid; gap: 4px 14px; grid-template-columns: minmax(0, 120px) minmax(0, 1fr) auto; padding: 10px 0; }
  .pulse-supporter-rows > div:first-child { border-top: 0; padding-top: 2px; }
  .pulse-supporter-rows dt { color: ${theme.textSecondary}; font-size: 12.5px; font-weight: 600; }
  .pulse-supporter-rows dd { color: ${theme.textPrimary}; font-size: 13px; margin: 0; min-width: 0; }
  .pulse-supporter-rows dd small { color: ${theme.textSecondary}; display: block; font-size: 12px; }
  .pulse-supporter-rows .pulse-account-link-actions { gap: 6px; }
  .pulse-supporter-rows .pulse-account-link-actions button { min-height: 44px; padding: 6px 12px; }
  .pulse-supporter-rows [data-row="your-data"] .pulse-account-link-actions a { padding: 6px 12px; text-decoration: none; }
  /* The outcome of an Account action, under its rows; empty, it takes no room. */
  .pulse-supporter-account-status:not(:empty) { margin-top: 10px; }
  @media (max-width: 620px) {
    .pulse-supporter-rows > div, .pulse-supporter-rows > div[data-row="sign-in"] { grid-template-columns: minmax(0, 1fr); }
  }
  @media (prefers-reduced-motion: reduce) {
    .pulse-account-link-actions button, .pulse-account-link-actions a, .pulse-supporter-tile, .pulse-wallpaper-pic-art, .pulse-wallpaper-tab { transition: none; transform: none !important; }
    .pulse-chat-badge-fold-chev { transition: none; }
  }
  :root {
    color-scheme: dark;
    /* The motion tokens and the pulse-in / pulse-exit keyframes come from
       theme.ts (injectStyles runs first on both settings pages). */
  }
  /* T1: one press for the page's buttons and pills, in place of the 1px translate.
     Not inputs, sliders, prose links or the changelog's full-width rows. */
  .pulse-supporter-remove-intent, .pulse-supporter-save-look, .pulse-supporter-look-remove { transition: transform var(--pulse-press-ms, var(--pulse-motion-interactive)) var(--pulse-ease-out); }
  :is(.pulse-supporter-remove-intent, .pulse-supporter-save-look, .pulse-supporter-look-remove, .pulse-settings-choice-card):active:not(:disabled, [aria-disabled="true"]),
  .pulse-supporter-tile:active:not(:has(:disabled)) { --pulse-press-ms: var(--pulse-motion-fast); transform: scale(0.97); }
  @media (prefers-reduced-motion: reduce) {
    .pulse-supporter-remove-intent, .pulse-supporter-save-look, .pulse-supporter-look-remove { transition: none; }
    :is(.pulse-supporter-remove-intent, .pulse-supporter-save-look, .pulse-supporter-look-remove, .pulse-settings-choice-card):active:not(:disabled, [aria-disabled="true"]),
    .pulse-supporter-tile:active:not(:has(:disabled)),
    .pulse-account-link-actions button:active:not(:disabled, [aria-disabled="true"]), .pulse-account-link-actions a:active { transform: none; }
  }
  * { box-sizing: border-box; }
  /* Scrollbars stay hidden; the page still scrolls by wheel, touch and keys. */
  html, body {
    background: #0b0b0f;
    margin: 0;
    padding: 0;
    scrollbar-width: none;
  }
  html::-webkit-scrollbar { display: none; }
  body {
    color: ${theme.textPrimary};
    font-family: Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
    font-size: 13px;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  a { color: var(--pulse-accent-soft, #c4b5fd); }

  /* The page is the Settings window, centred (board settings-window, Phase 2). */
  /* Widths follow the page box, not 100vw: vw can lag a resize by a frame, and the page box never does. */
  .pulse-host {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-height: 100dvh;
    padding: 24px;
    place-items: center;
  }
  /* Text sections read at 720 px. Account & sign-in is wider (Aron, 2 Dec: "make it wider so the library doesn't have one just hanging"): the five shelves sit in one row. */
  .pulse-host .pulse-sw-page > * { max-width: 720px; }
  .pulse-host[data-host-active-section="supporter"] .pulse-sw-page > * { max-width: 880px; }
  @media (max-width: 640px) {
    .pulse-host { padding: 0; }
  }

  .pulse-host-footer {
    align-items: center;
    border-top: 1px solid ${theme.border};
    color: ${theme.textMuted};
    display: flex;
    flex-wrap: wrap;
    font-size: 13px;
    gap: 10px;
    margin-top: 6px;
    padding-top: 12px;
  }
  .pulse-host-footer a { align-items: center; display: inline-flex; min-height: 24px; }

  /* ---------- host-only settings controls ---------- */
  .pulse-settings-flat-section {
    min-width: 0;
    scroll-margin-top: 16px;
  }
  .pulse-settings-page-section {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  /* A section whose code could not load (lazySection.tsx). */
  .pulse-settings-host-connection {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
    min-width: 0;
  }
  /* Account & sign-in's look previews (SupporterCosmeticControls.tsx): drawn at the panel's own width and shown at 82%, at its full height. */
  .pulse-settings-preview-frame { zoom: 0.82; }
  /* Top moments: no sort menu, and each row keeps the empty picture slot the panel shows before a frame arrives. */
  .pulse-settings-preview-frame .pulse-tm-controls { display: none !important; }
  .pulse-settings-preview-frame .pulse-mr-thumb { align-self: center; background: repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.07) 0 3px, rgba(255, 255, 255, 0.02) 3px 7px); border-radius: 4px; display: block; flex: none; height: 27px; width: 48px; }
  /* The sample is a picture of the panel, cropped as the board draws it: numbers, legend, chart, Top moments.
     The chart's working controls (status lane, games, range, readout, rail) stay on Twitch. The Right now
     island's numbers are a readout too (.pulse-now) and stay, or the island would show as an empty card. */
  .pulse-settings-preview-frame :is([data-chart-status-lane], [data-games-played], [data-chart-toolbar], [data-chart-readout]:not(.pulse-now), [data-chart-viewport-controls], [data-viewer-sample-marker]) { display: none !important; }
  /* Arrivals (2 Dec): the picked "in the works" tool and opened folds come in with the page's fade instead of popping. Entry only. */
  .pulse-itw-more, .pulse-itw-figure img, .pulse-chat-badge-fold-body:not([hidden]),
  :is(.pulse-settings-fx-disclosure, .pulse-account-other-ways, .pulse-journey-devices, .pulse-supporter-help)[open] > :not(summary) { animation: pulse-in var(--pulse-motion-data) var(--pulse-ease-out) backwards; }
  .pulse-itw-picks li { transition: background-color var(--pulse-motion-interactive) var(--pulse-ease-standard), box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard); }
  @media (prefers-reduced-motion: reduce) {
    .pulse-itw-more, .pulse-itw-figure img, .pulse-chat-badge-fold-body:not([hidden]),
    :is(.pulse-settings-fx-disclosure, .pulse-account-other-ways, .pulse-journey-devices, .pulse-supporter-help)[open] > :not(summary) { animation: none; }
    .pulse-itw-picks li { transition: none; }
  }

  /* A setting that depends on the one above it sits indented under it. */
  .pulse-settings-dependent { padding-left: 16px; }
  /* Its two hints differ in length: two lines' room, so changing placement never moves the card. */
  .pulse-settings-dependent .pulse-settings-hint { min-height: 2lh; }
  .pulse-settings-debug-log {
    background: rgba(0, 0, 0, 0.28);
    border: 1px solid ${theme.border};
    border-radius: 8px;
    color: ${theme.textSecondary};
    font-size: 12px;
    line-height: 1.45;
    margin: 0;
    max-height: 220px;
    overflow: auto;
    padding: 9px;
    white-space: pre-wrap;
  }
  .pulse-settings-saved {
    color: ${theme.liveSoft};
    font-size: 13px;
    font-weight: 700;
  }
  .pulse-settings-input-row {
    align-items: center;
    display: flex;
    gap: 7px;
    justify-content: space-between;
    min-width: 0;
  }
  .pulse-settings-input-row .pulse-settings-input {
    flex: 1 1 auto;
    min-width: 0;
  }
  .pulse-settings-skip-link {
    background: var(--pulse-accent-strong, #7c3aed);
    border-radius: 6px;
    color: var(--pulse-on-accent, #fff);
    font-size: 14px;
    font-weight: 800;
    left: 10px;
    padding: 7px 11px;
    position: absolute;
    top: -100px;
    transition: top var(--pulse-motion-interactive) var(--pulse-ease-standard);
    z-index: 40;
  }
  .pulse-settings-skip-link:focus, .pulse-settings-skip-link:focus-visible { top: 10px; }
  .pulse-settings-field {
    display: grid;
    gap: 5px;
    min-width: 0;
  }
  .pulse-settings-field + .pulse-settings-field {
    margin-top: 9px;
  }
  .pulse-settings-input {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid ${theme.border};
    border-radius: 7px;
    color: ${theme.textPrimary};
    font-family: inherit;
    font-size: 14px;
    padding: 7px 8px;
  }

  /* Account & sign-in and Developer read at page size: setting names 14 px semibold, hints 13 px (the window's cards keep theirs). */
  .pulse-host .pulse-settings-label { font-size: 14px; font-weight: 600; }
  .pulse-host .pulse-settings-hint { font-size: 13px; }
  /* Card titles in sentence case; the shared card sets capitals inline, so this needs !important. */
  .pulse-host [data-pulse-section-heading] :is(h2, h3) { letter-spacing: 0 !important; text-transform: none !important; }
  .pulse-host .pulse-link-btn:disabled { cursor: not-allowed; opacity: 0.45; }
  /* The small text buttons keep their look but get a 24 px target. */
  .pulse-host .pulse-link-btn { position: relative; }
  .pulse-host .pulse-link-btn::before { content: ""; height: max(100%, 24px); left: 50%; position: absolute; top: 50%; transform: translate(-50%, -50%); width: max(100%, 24px); }

  /* ---------- changelog ---------- */
  .pulse-changelog {
    display: grid;
    gap: 9px;
  }
  .pulse-changelog-release {
    background: rgba(255, 255, 255, 0.025);
    border: 1px solid rgba(255, 255, 255, 0.075);
    border-radius: 10px;
    min-width: 0;
    overflow: hidden;
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-changelog-release[data-changelog-open="true"] {
    background: rgba(255, 255, 255, 0.035);
    border-color: rgba(255, 255, 255, 0.14);
  }
  .pulse-changelog-toggle {
    align-items: center;
    display: grid;
    gap: 9px;
    grid-template-columns: auto minmax(0, 1fr) auto;
    padding: 11px 12px;
    width: 100%;
  }
  .pulse-changelog-heading-copy { display: grid; min-width: 0; }
  .pulse-changelog-heading-copy time { color: ${theme.textMuted}; font-size: 12px; margin-top: 2px; }
  .pulse-changelog-toggle {
    appearance: none;
    background: transparent;
    border: 0;
    color: inherit;
    cursor: pointer;
    font-family: inherit;
    text-align: left;
  }
  .pulse-changelog-toggle:hover { background: rgba(255, 255, 255, 0.025); }
  .pulse-changelog-badges {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .pulse-changelog-version,
  .pulse-changelog-lifecycle {
    border-radius: 999px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.04em;
    line-height: 1;
    padding: 4px 8px;
    white-space: nowrap;
  }
  .pulse-changelog-version {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.17);
    border: 1px solid rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.32);
    color: var(--pulse-accent-ink, #ddd6fe);
  }
  .pulse-changelog-lifecycle {
    background: rgba(34, 197, 94, 0.1);
    border: 1px solid rgba(34, 197, 94, 0.28);
    color: rgba(187, 247, 208, 0.95);
    letter-spacing: 0;
  }
  .pulse-changelog-lifecycle[data-release-status="unreleased"] {
    background: rgba(251, 191, 36, 0.1);
    border-color: rgba(251, 191, 36, 0.28);
    color: #fde68a;
  }
  .pulse-changelog-title {
    color: ${theme.textPrimary};
    font-size: 13px;
    font-weight: 800;
    line-height: 1.3;
    min-width: 0;
  }
  .pulse-changelog-chevron {
    color: ${theme.textMuted};
    font-size: 20px;
    line-height: 1;
    transform: rotate(0deg);
    /* Closing: the exit's length and curve. Opening (below): the data length, ease-out. */
    transition: color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-exit) var(--pulse-ease-in);
  }
  .pulse-changelog-release[data-changelog-open="true"] .pulse-changelog-chevron {
    color: var(--pulse-accent-soft, #c4b5fd);
    transform: rotate(90deg);
  }
  .pulse-changelog-reveal {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    /* Closing: the rows fold at the data length while the text fades out on the
       exit, and it stays visible until that fade has run. */
    transition: grid-template-rows var(--pulse-motion-data) var(--pulse-ease-standard), opacity var(--pulse-motion-exit) var(--pulse-ease-in), visibility 0s linear var(--pulse-motion-exit);
    visibility: hidden;
  }
  .pulse-changelog-release[data-changelog-open="true"] .pulse-changelog-reveal {
    grid-template-rows: 1fr;
    opacity: 1;
    visibility: visible;
  }
  .pulse-changelog-reveal-clip {
    min-height: 0;
    overflow: hidden;
  }
  .pulse-changelog-body {
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    display: grid;
    gap: 11px;
    margin: 0 12px;
    padding: 11px 0 12px;
  }
  .pulse-changelog-summary-copy {
    color: ${theme.textSecondary};
    font-size: 14px;
    line-height: 1.5;
    margin: 0;
    max-width: 72ch;
  }
  .pulse-changelog-list {
    color: ${theme.textSecondary};
    display: grid;
    font-size: 13px;
    gap: 5px;
    line-height: 1.45;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .pulse-changelog-list li {
    display: grid;
    gap: 7px;
    grid-template-columns: 5px minmax(0, 1fr);
  }
  .pulse-changelog-list li::before {
    background: var(--pulse-accent-soft, #c4b5fd);
    border-radius: 999px;
    content: '';
    height: 4px;
    margin-top: 5px;
    width: 4px;
  }
  /* Each group folds to its count: New, Improved and Fixed start closed; Changed and Known limitations open. */
  .pulse-changelog-category { border-top: 1px solid rgba(255, 255, 255, 0.055); }
  .pulse-changelog-category > summary {
    align-items: center;
    cursor: pointer;
    display: flex;
    gap: 8px;
    list-style: none;
    padding: 9px 0;
  }
  .pulse-changelog-category > summary::-webkit-details-marker { display: none; }
  .pulse-changelog-category > summary:hover h3 { filter: brightness(1.2); }
  .pulse-changelog-category[open] > .pulse-changelog-list { padding-bottom: 8px; }
  .pulse-changelog-count {
    background: rgba(255, 255, 255, 0.06);
    border-radius: 999px;
    color: ${theme.textMuted};
    font-size: 12px;
    font-weight: 800;
    line-height: 1;
    padding: 3px 7px;
  }
  .pulse-changelog-group-chevron {
    color: ${theme.textMuted};
    font-size: 18px;
    line-height: 1;
    margin-left: auto;
    transition: transform var(--pulse-motion-exit) var(--pulse-ease-in);
  }
  .pulse-changelog-category[open] .pulse-changelog-group-chevron { transform: rotate(90deg); }
  /* Opening plays the entrance timing; closing keeps the exit set above. */
  @media (prefers-reduced-motion: no-preference) {
    .pulse-changelog-release[data-changelog-open="true"] .pulse-changelog-chevron { transition: color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-data) var(--pulse-ease-out); }
    .pulse-changelog-release[data-changelog-open="true"] .pulse-changelog-reveal { transition: grid-template-rows var(--pulse-motion-data) var(--pulse-ease-standard), opacity var(--pulse-motion-data) var(--pulse-ease-out), visibility 0s; }
    .pulse-changelog-category[open] .pulse-changelog-group-chevron { transition: transform var(--pulse-motion-data) var(--pulse-ease-out); }
  }
  .pulse-changelog-category h3 {
    color: var(--pulse-accent-soft, #c4b5fd);
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.07em;
    margin: 0;
    text-transform: uppercase;
  }
  .pulse-changelog-category[data-release-category="knownIssues"] h3 { color: #fbbf24; }
  .pulse-changelog-links { align-items: center; display: flex; flex-wrap: wrap; gap: 8px; }
  /* Updates & Changelog leads with this version's title and three highlights. */
  .pulse-whatsnew {
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid ${theme.border};
    border-radius: 12px;
    display: grid;
    gap: 10px;
    padding: 16px 18px;
  }
  .pulse-whatsnew-title { color: ${theme.textPrimary}; font-size: 18px; font-weight: 800; line-height: 1.25; margin: 0; }
  .pulse-whatsnew .pulse-changelog-list { font-size: 14px; gap: 6px; }
  .pulse-whatsnew .pulse-changelog-list li::before { margin-top: 8px; }
  .pulse-whatsnew-all {
    appearance: none;
    background: none;
    border: 0;
    color: var(--pulse-accent-soft, #c4b5fd);
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    justify-self: start;
    padding: 2px 0;
  }
  .pulse-whatsnew-all:hover { text-decoration: underline; }
  /* Also in the works (BrainChat, ReplayForge): not launched, a quiet, neutral card under What's new. */
  .pulse-itw {
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid ${theme.border};
    border-radius: 12px;
    container: pulse-itw / inline-size;
    display: grid;
    gap: 10px;
    padding: 16px 18px;
  }
  .pulse-itw header { align-items: center; display: flex; flex-wrap: wrap; gap: 8px; }
  .pulse-itw-title { color: ${theme.textPrimary}; font-size: 15px; font-weight: 800; line-height: 1.25; margin: 0; }
  /* The neutral pill the changelog counts use. */
  .pulse-itw-chip {
    background: rgba(255, 255, 255, 0.06);
    border-radius: 999px;
    color: ${theme.textMuted};
    font-size: 12px;
    font-weight: 800;
    line-height: 1;
    padding: 3px 7px;
    white-space: nowrap;
  }
  /* Like the site: the names on the left, the picked one boxed with its note; the picture on the right. */
  .pulse-itw-body { align-items: start; display: grid; gap: 16px; grid-template-columns: 232px minmax(0, 1fr); }
  .pulse-itw-picks { display: grid; gap: 4px; list-style: none; margin: 0; padding: 0; }
  .pulse-itw-picks li { border-radius: 10px; display: grid; gap: 8px; padding: 10px 12px; }
  .pulse-itw-picks li:not([data-on]):hover { background: rgba(255, 255, 255, 0.03); }
  .pulse-itw-picks li[data-on] { background: #1a1726; box-shadow: inset 0 0 0 1px rgba(167, 139, 250, 0.28); }
  .pulse-itw-picks button {
    appearance: none;
    background: none;
    border: 0;
    border-radius: 6px;
    color: ${theme.textSecondary};
    cursor: pointer;
    display: grid;
    font: inherit;
    gap: 4px;
    padding: 0;
    text-align: left;
  }
  .pulse-itw-picks button:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 4px; }
  .pulse-itw-picks strong { color: ${theme.textPrimary}; font-size: 14px; font-weight: 700; line-height: 1.3; }
  .pulse-itw-picks button > span { font-size: 13px; line-height: 1.45; }
  .pulse-itw-more { display: grid; gap: 8px; }
  .pulse-itw-more p { color: ${theme.textMuted}; font-size: 12px; line-height: 1.45; margin: 0; }
  .pulse-itw-figure { display: grid; gap: 8px; margin: 0; min-width: 0; }
  .pulse-itw-figure img {
    background: ${theme.bgCanvas};
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 10px;
    display: block;
    height: auto;
    width: 100%;
  }
  .pulse-itw-figure figcaption { color: ${theme.textMuted}; font-size: 12px; }
  .pulse-itw-narrow { display: none; }
  /* Narrow: the names become a switch above the picture, with the Looks tabs' values (.pulse-supporter-tabs). */
  @container pulse-itw (max-width: 599px) {
    .pulse-itw-body { gap: 10px; grid-template-columns: minmax(0, 1fr); }
    .pulse-itw-picks { background: #0b0b10; border: 1px solid #262632; border-radius: 10px; display: flex; gap: 0; padding: 3px; }
    .pulse-itw-picks li { flex: 1 1 0; padding: 0; }
    .pulse-itw-picks li[data-on] { background: none; box-shadow: none; }
    .pulse-itw-picks li:not([data-on]):hover { background: none; }
    .pulse-itw-picks button { border-radius: 8px; font-size: 12.5px; font-weight: 600; line-height: 1.3; min-height: 32px; padding: 6px 8px; place-content: center; text-align: center; }
    .pulse-itw-picks button:hover { color: ${theme.textPrimary}; }
    .pulse-itw-picks button[aria-pressed="true"] { background: #211c33; color: var(--pulse-accent-ink, #ddd6fe); }
    .pulse-itw-picks button:focus-visible { outline-offset: 2px; }
    .pulse-itw-picks strong { color: inherit; font-size: inherit; font-weight: inherit; }
    .pulse-itw-picks button > span, .pulse-itw-picks .pulse-itw-more { display: none; }
    .pulse-itw-narrow { display: grid; }
    p.pulse-itw-narrow { display: block; margin: 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .pulse-settings-skip-link,
    .pulse-changelog-release,
    .pulse-changelog-chevron,
    .pulse-changelog-group-chevron,
    .pulse-changelog-reveal,
    .pulse-settings-choice-card { transition: none; }
  }
  @media (max-width: 620px) {
    .pulse-changelog-toggle {
      align-items: start;
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .pulse-changelog-badges { grid-column: 1; }
    .pulse-changelog-heading-copy { grid-column: 1 / -1; grid-row: 2; }
    .pulse-changelog-chevron { grid-column: 2; grid-row: 1; }
    /* Account & sign-in's pickers stack; the window's segmented pickers stay one row. */
    .pulse-settings-choice-grid:not(.pulse-sw-card *) { grid-template-columns: minmax(0, 1fr); }
  }
  /* The Supporter crest switches (parked) keep the page's old save tick: a fixed
     slot, so "Saved" appearing never moves the row, in the row's own colour. */
  [data-settings-chat-crests] .pulse-save-status { color: inherit; font-size: 13px; justify-content: flex-end; min-width: 5em; pointer-events: none; text-align: right; white-space: normal; }
  [data-settings-chat-crests] .pulse-save-tick path { stroke-width: 2.4; }
`

let hostStylesInjected = false

/** Inject the settings-page stylesheet once per document. */
export function injectHostStyles(): void {
  if (hostStylesInjected || typeof document === 'undefined') return
  const id = 'streampulse-settings-host-styles'
  if (document.getElementById(id)) {
    hostStylesInjected = true
    return
  }
  const style = document.createElement('style')
  style.id = id
  style.textContent = hostStyles
  document.head.appendChild(style)
  hostStylesInjected = true
}

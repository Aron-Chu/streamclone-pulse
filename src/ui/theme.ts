import { discordPath } from './discordMark.tsx'
import { panelComponentCss } from './panelComponentStyles.ts'
import { supporterPaintCss } from './supporterPaintStyles.ts'
import { buttonSetCss, choiceCss } from './buttonSet.ts'

/**
 * A dark-panel colour with a light-mode variable. Since L1 (1 Dec) the panel
 * stays dark on light Twitch, as 0.2.7 did, so the build defines no variable
 * and the dark literal draws everywhere. twitchLightTheme.ts can still build
 * the light twins from these calls. `tone` is for grounds, borders and lines;
 * `ink` is for text. Pass a literal: the light build finds the calls by their
 * source text.
 */
const lightVar = (kind: string) => (colour: string): string => `var(--pulse-${kind}-${colour.replace(/\W/g, '')}, ${colour})`
export const tone = lightVar('tone')
export const ink = lightVar('ink')

/** Streamclone obsidian theme tokens (matches web app + Figma handoff). */
export const accentTokens = {
  accent: 'var(--pulse-accent, #8b5cf6)',
  accentStrong: 'var(--pulse-accent-strong, #7c3aed)',
  accentSoft: 'var(--pulse-accent-soft, #c4b5fd)',
  accentInk: 'var(--pulse-accent-ink, #ddd6fe)',
  onAccent: 'var(--pulse-on-accent, #ffffff)',
  borderAccent: 'var(--pulse-accent-border, rgba(139, 92, 246, 0.35))',
} as const

export const theme = {
  bg: tone('#18181b'),
  /** The options page's black, so the Twitch panel matches full settings. */
  bgCanvas: tone('#0b0b0f'),
  panel: tone('#262633'),
  panelElevated: tone('#2a2440'),
  panelShell: tone('#111117'),
  textPrimary: ink('#fafafc'),
  textSecondary: ink('#a1a1b2'),
  textMuted: ink('#9090a5'),
  accent: accentTokens.accent,
  accentStrong: accentTokens.accentStrong,
  accentSoft: accentTokens.accentSoft,
  accent2: '#22d3ee',
  rank1: '#f97316',
  live: '#22c55e',
  liveSoft: '#86efac',
  border: tone('#3f3f50'),
  borderAccent: accentTokens.borderAccent,
  error: '#f87171',
  /** Channels of `error`, for token-derived rgba() tints. */
  errorRgb: '248, 113, 113',
  warning: '#fdba74',
  radiusPanel: 14,
  radiusButton: 9,
  radiusPill: 13,
  font: 'Inter, ui-sans-serif, system-ui, sans-serif',
  onAccent: accentTokens.onAccent,
  accentInk: accentTokens.accentInk,
} as const

// The Supporter sign lights up on hover or focus; reduced motion shows it lit
// without movement. Keep explanatory comments out of the shipped CSS.
/** Density is the two-part Choice (B1/B2). */
const DENSITY_CHOICE_CSS = choiceCss('.pulse-settings-choice-grid[data-kind="density"]', '.pulse-settings-choice-card-active', {
  ground: theme.bgCanvas,
  line: theme.border,
  thumb: 'rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.16)',
  fg: theme.textMuted,
  fgOn: theme.accentInk,
})

/** The shared button set (B1) in the panel's colours; also the settings page's, through injectStyles. */
const BUTTON_SET_CSS = buttonSetCss({
  fg: theme.textSecondary,
  fgHi: theme.textPrimary,
  line: theme.border,
  edge: 'rgba(255, 255, 255, 0.08)',
  lineHi: 'rgba(255, 255, 255, 0.2)',
  wash: 'rgba(255, 255, 255, 0.04)',
  hover: 'rgba(255, 255, 255, 0.08)',
  ink: theme.accentInk,
  link: theme.accentSoft,
  linkHi: theme.accentInk,
  track: theme.border,
})

export const shadowStyles = `
  /* Base panel geometry must precede the bottom, mini, and collapsed overrides. */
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
    /* Centred, but never over Twitch's Expand chat button: --pulse-right-clear (mount.tsx)
       is the line under it, and the panel's tallest half stays below that line. */
    --pulse-right-max: min(82vh, 760px, calc(100vh - var(--pulse-right-clear, 0px) - 12px));
    position: fixed;
    top: max(50%, calc(var(--pulse-right-clear, 0px) + var(--pulse-right-max) / 2));
    right: 12px;
    transform: translateY(-50%);
    width: min(392px, calc(100vw - 24px));
    max-height: var(--pulse-right-max);
    height: auto;
    flex: 0 0 auto;
  }
  .placement-sidebar.pulse-shell {
    height: 100%;
    min-height: 100%;
  }
  .pulse-sidebar-panel.pulse-shell {
    background: ${theme.bgCanvas};
    border: 0;
    border-radius: 0;
    box-shadow: none;
    backdrop-filter: none;
  }
  .pulse-sw .pulse-sw-row.pulse-sw-language { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
  .pulse-sw-language small { color: ${theme.textMuted}; font-size: .92em; }
  .pulse-sw-language select { color-scheme: dark; color: inherit; background: #1c1c23; font: inherit; min-height: 34px; border: 1px solid #494952; border-radius: 8px; max-width: 100%; padding: 4px 10px; cursor: pointer; }
  .pulse-sw-language select:focus-visible { outline: 2px solid #b193ff; outline-offset: 3px; }
  @media (max-width: 540px) { .pulse-sw-language select { width: 100%; } }
  :is(:host, .pulse-host, .pl-library) :is(button, a, input, select, textarea, summary, [tabindex]):focus-visible {
    outline: 2px solid rgba(var(--pulse-accent-light-rgb, 196, 181, 253), 0.95);
    outline-offset: 2px;
  }

  .placement-bottom {
    position: fixed;
    left: var(--pulse-dock-x, 50%);
    bottom: 16px;
    transform: translateX(-50%);
    width: min(860px, var(--pulse-dock-w, calc(100vw - 32px)));
    max-width: var(--pulse-dock-w, calc(100vw - 32px));
    max-height: min(82vh, 760px);
    height: auto;
    flex: 0 0 auto;
  }
  .placement-bottom.mode-expanded .pulse-personal-banner { padding-block: 4px !important; margin-bottom: 4px !important; }
  .placement-bottom.mode-expanded .pulse-workspace .pulse-section-card { padding-block: 8px !important; row-gap: 4px !important; }
  .placement-bottom.mode-expanded .pulse-section-card > div:has(+ [data-chart-status-lane]) { margin-bottom: 0 !important; }
  .placement-bottom.mode-expanded .pulse-section-card > div:has(> [data-chart-surface]) { margin-top: 0 !important; row-gap: 4px !important; }
  /* Floating below the video the panel is wide and short: the numbers stand in a column
     beside the chart, so the plot keeps its 160 px (LiveStatsBand wideDock). */
  .placement-bottom.mode-expanded .pulse-chart-card { min-height: 296px; padding-left: 206px; position: relative; }
  .placement-bottom.mode-expanded .pulse-chart-card > .pulse-head { left: 0; position: absolute; top: 0; width: 190px; }
  .placement-bottom.mode-expanded .pulse-head-nums { grid-auto-flow: row; }
  /* The column is too narrow for the time and the buttons on one line, so the buttons go under it. */
  .placement-bottom.mode-expanded .pulse-head-top { flex-wrap: wrap; row-gap: 4px; }
  .placement-bottom.mode-expanded .pulse-head-top > .pulse-chart-actions { margin-left: 0; }
  /* Mini folds the floating panel up to where its top was (--pulse-fold-top, set on leaving
     for Mini; the panel's tallest top before that), never below the bottom of the window. */
  .mode-mini.placement-bottom {
    top: clamp(8px, var(--pulse-fold-top, calc(100vh - 16px - min(82vh, 760px))), calc(100vh - 80px));
    bottom: auto;
    width: max-content;
    max-width: min(440px, var(--pulse-dock-w, calc(100vw - 32px)));
    max-height: 72px;
    overflow: hidden;
  }
  .mode-mini.placement-right {
    top: clamp(max(8px, var(--pulse-right-clear, 0px)), var(--pulse-fold-top, calc(50vh - min(41vh, 380px))), calc(100vh - 80px));
    bottom: auto;
    right: 8px;
    transform: none;
    width: min(324px, calc(100vw - 16px));
    max-height: 72px;
    overflow: hidden;
  }
  .mode-collapsed.placement-right {
    top: auto;
    bottom: 24px;
    right: 12px;
    transform: none;
    width: auto;
    max-height: none;
    border-radius: 999px;
    overflow: visible;
  }
  .mode-collapsed.placement-bottom { bottom: 16px; width: auto; border-radius: 999px; overflow: visible; }
  .placement-bottom:not(.mode-mini) { animation-name: pulse-in-bottom; }
  /* Things arrive with a fade and a 4px rise (data, ease-out) and leave with a
     fade and a 2px drop (exit, ease-in). Both move by the translate property,
     so the docks keep their own placement transform throughout. */
  @keyframes pulse-in { from { opacity: 0; translate: 0 4px; } }
  @keyframes pulse-in-right { from { opacity: 0; translate: 0 4px; } }
  @keyframes pulse-in-bottom { from { opacity: 0; translate: 0 4px; } }
  @keyframes pulse-exit { to { opacity: 0; translate: 0 2px; } }
  .pulse-exit { animation: pulse-exit var(--pulse-motion-exit) var(--pulse-ease-in) forwards !important; pointer-events: none; }
  @keyframes bar-grow {
    from { transform: scaleY(0.2); opacity: 0.4; }
    to { transform: scaleY(1); opacity: 1; }
  }
  @keyframes shimmer {
    0%, 100% { opacity: 0.55; }
    50% { opacity: 1; }
  }
  @keyframes tab-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @keyframes pulse-select-menu-enter {
    from { opacity: 0; transform: translateY(-3px) scale(0.98); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  /* Keep chart hit targets stationary, even for a click during entry. */
  @keyframes pulse-view-enter-pulse {
    from { opacity: 0; } to { opacity: 1; }
  }
  @keyframes pulse-selection-band {
    from{opacity:0}to{opacity:1}
  }
  @keyframes pulse-moment-feedback {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
    .pulse-spike-fx[data-kind="still"] img { animation-duration: 2s !important; }
  }
  .pulse-animate-in { animation: pulse-in var(--pulse-motion-data) var(--pulse-ease-out) both; }
  /* Arrivals (2 Dec): what mounts after the panel is open comes in with the same fade and 4px rise instead of
     popping. Entry only. Zero specificity, so anything with its own motion keeps it, and the islands' rise
     (panelMotion.ts) plays over it when the panel opens. Rows a poll re-orders (Top moments, emote chips) are
     left out: a moved node would replay it. Reduced motion: the block above. */
  :where(.pulse-workspace) :where(.pulse-section-card,.pulse-clips-section,.pulse-state-block,.pulse-error-block,.pulse-track-prompt,.pulse-notice,.pulse-soft-stale-banner,.pulse-refresh-error,.pulse-vod-state),
  :where(.pulse-mr-collecting,.pulse-tm-status,.pulse-past-vod-shell,.pulse-pv-empty,.pulse-pv-row,.pulse-clips-rail>div,.pulse-ar-bar,.pulse-arrival,.pulse-mini-note-row,.pulse-cov){animation:pulse-in var(--pulse-motion-data) var(--pulse-ease-out) backwards}
  /* Reduced motion: no fade at all, so no blank first frame (the block above only shortens it). */
  @media (prefers-reduced-motion: no-preference) {
    :where(.pulse-top-face,.pulse-top-motion){animation:pulse-tube-in var(--pulse-motion-data) var(--pulse-ease-out)}
    .pulse-top-leaving { animation: pulse-top-out var(--pulse-motion-exit) var(--pulse-ease-in) forwards; }
  }
  @keyframes pulse-top-out { to { opacity: 0; } }
  /* The current top adds no box; the old one is pinned over it while it fades (TopSlot's SWAP_OUT_MS), under Change top. */
  .pulse-top-now { display: contents; }
  .pulse-top-leaving { pointer-events: none; position: absolute; z-index: 1; }
  .pulse-bar-grow { transform-origin: bottom center; animation: bar-grow 220ms cubic-bezier(0.22, 1, 0.36, 1) both; }
  /* Loading blocks breathe in opacity, which the compositor runs without repainting. */
  .pulse-shimmer {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.1);
    animation: shimmer 1.6s ease-in-out infinite;
  }
  .pulse-moment-row-button {
    -webkit-tap-highlight-color: transparent;
    appearance: none;
    border: none !important;
    box-shadow: none !important;
    transform: none !important;
  }
  .pulse-moment-row-button:hover {
    box-shadow: none !important;
    transform: none !important;
  }
  .pulse-moment-row-button:focus:not(:focus-visible),
  .pulse-moment-row-button:active {
    outline: none !important;
    box-shadow: none !important;
  }
  .pulse-moment-row-button:focus-visible {

    box-shadow: 0 0 0 1px rgba(17, 17, 23, 0.95) !important;
  }
  .pulse-moment-row-button .pulse-moment-row {
    border: none;
    box-shadow: inset 0 0 0 1px transparent;
    background: rgba(255, 255, 255, 0.03);
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard),
      box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-moment-accent{background:rgba(255,255,255,.12);transition:background var(--pulse-motion-interactive) var(--pulse-ease-standard)}
  .pulse-moment-row-button:hover .pulse-moment-row {
    box-shadow: inset 0 0 0 1px rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.35) !important;
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.08) !important;
  }
  .pulse-moment-row-button:hover .pulse-moment-accent{background:rgba(var(--pulse-accent-light-rgb,167,139,250),.75)}
  .pulse-moment-accent-selected{background:var(--pulse-accent-soft,#c4b5fd) !important}
  .pulse-moment-row-selected {
    box-shadow: inset 0 0 0 1px rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.45) !important;
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.14) !important;
  }
  .pulse-seven-tv-toggle:hover {
    background: rgba(255, 255, 255, 0.03);
  }
  .pulse-seven-tv-chip {
    transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard), box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), background var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-seven-tv-chip:hover:not(.pulse-seven-tv-chip-active) {
    background: rgba(255, 255, 255, 0.06) !important;
    border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.35) !important;
  }
  .pulse-seven-tv-chip-active:hover {
    background: rgba(139, 92, 246, 0.18);
  }
  .pulse-seven-tv-chip-disabled:hover {
    background: inherit !important;
    border-color: inherit !important;
    transform: none !important;
  }
  .pulse-overview-chart:focus-visible {
    outline: none !important;
  }
  /* Keyboard focus only (:focus-visible), so mouse users see no change. The
     plot is an SVG rect, so its ring is a stroke on the plot's edge. */
  .pulse-overview-chart [data-chart-scrubber]:focus-visible {
    outline: none !important;
    stroke: rgba(var(--pulse-accent-light-rgb, 196, 181, 253), 0.95);
    stroke-width: 2px;
  }
  .pulse-overview-chart [data-chart-moment-marker]:focus:not(:focus-visible) {
    outline: none;
  }
  .pulse-chart-legend-chip {
    transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard), background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard),
      color var(--pulse-motion-interactive) var(--pulse-ease-standard), box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard), opacity var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-chart-legend-chip:hover {
    background: rgba(255, 255, 255, 0.08) !important;
    border-color: rgba(255, 255, 255, 0.22) !important;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
    color: ${theme.textPrimary} !important;
    transform: translateY(-1px);
  }
  .pulse-chart-legend-chip-focused {
    background: rgba(255, 255, 255, 0.1) !important;
    border-color: rgba(255, 255, 255, 0.28) !important;
    color: ${theme.textPrimary} !important;
  }
  .pulse-chart-legend-chip-focused:hover {
    background: rgba(255, 255, 255, 0.14) !important;
    border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.45) !important;
  }
  .pulse-chart-legend-chip-dimmed {
    opacity: 0.4;
  }
  .pulse-chart-legend-chip-dimmed:hover {
    opacity: 0.72 !important;
  }
  .pulse-chart-overlay-legend-chip {
    transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard), background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), opacity var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-chart-overlay-legend-chip:hover {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.2);
  }
  .pulse-chart-expand-btn {
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-chart-expand-btn:hover {
    background: rgba(255, 255, 255, 0.1) !important;
    border-color: rgba(255, 255, 255, 0.22) !important;
    transform: translateY(-1px);
  }
  .pulse-chart-expand-btn-active:hover {
    background: rgba(139, 92, 246, 0.2) !important;
    border-color: rgba(167, 139, 250, 0.5) !important;
  }
  /* 6px either side of the hairline keeps every gap between sections at 12. */
  .pulse-workspace .pulse-section-card {
    background: transparent !important;
    border: 0 !important;
    border-top: 1px solid rgba(255,255,255,.09) !important;
    border-radius: 0 !important;
    padding: 6px 4px !important;
    margin-bottom: 0 !important;
    min-width: 0;
  }
  .pulse-workspace [data-pulse-section-heading] h2,
  .pulse-workspace [data-pulse-section-heading] h3 { font-size: 11px !important; letter-spacing: 0.05em !important; }
  .pulse-clips-section { min-width: 0; padding: 6px 4px; border-top: 1px solid rgba(255,255,255,.09); }
  .pulse-clips-count { color: ${theme.textMuted}; font-variant-numeric: tabular-nums; margin-left: 6px; }
  .pulse-clip-control {
    width: 28px; height: 28px; display: inline-grid; place-items: center;
    padding: 0; border: 0; border-radius: 4px;
    background: transparent; color: ${theme.textSecondary}; font-size: 16px;
    cursor: pointer; transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-clip-control:hover:not(:disabled) { background: rgba(255,255,255,.1); color: ${theme.textPrimary}; }
  .pulse-clip-control:disabled { opacity: .35; cursor: default; }
  .pulse-clips-rail { overscroll-behavior-x: contain; scroll-padding: 2px; }
  .pulse-clips-rail::-webkit-scrollbar { display: none; }
  .pulse-clips-rail > div { padding: 2px; box-sizing: border-box; }
  .pulse-clip-spike-card{transition:color var(--pulse-motion-interactive) var(--pulse-ease-standard),transform var(--pulse-motion-interactive) var(--pulse-ease-standard)}
  .pulse-clip-spike-card:hover,.pulse-clip-spike-card:focus-visible{color:var(--pulse-accent-ink,#ddd6fe)!important;transform:translateY(-2px)}
  .pulse-clip-thumb::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);pointer-events:none;transition:box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard)}
  .pulse-clip-spike-card:is(:hover,:focus-visible,:active) .pulse-clip-thumb::after{box-shadow:inset 0 0 0 1.5px rgba(var(--pulse-accent-light-rgb,167,139,250),.7),inset 0 0 16px rgba(var(--pulse-accent-rgb,139,92,246),.24)}
  .pulse-action-chip {
    -webkit-tap-highlight-color: transparent;
    min-height: 40px;
    transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard), background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard),
      box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-action-chip:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.08) !important;
    border-color: rgba(255, 255, 255, 0.22) !important;
    transform: translateY(-1px);
  }
  .pulse-action-chip-primary:hover:not(:disabled) {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.2) !important;
    border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.45) !important;
    box-shadow: 0 4px 12px rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.22);
  }
  .pulse-action-chip:disabled {
    cursor: not-allowed;
    opacity: 0.58;
    transform: none !important;
  }
  .pulse-sel-clip,
  .pulse-card-bookmark {
    align-items: center;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 9px;
    color: #a1a1b2;
    cursor: pointer;
    display: inline-flex;
    flex: 0 0 auto;
    height: 28px;
    justify-content: center;
    min-height: 28px;
    padding: 0 10px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 800;
    white-space: nowrap;
  }
  .pulse-card-bookmark[aria-pressed="true"],
  .pulse-card-bookmark[aria-pressed="true"]:hover:not(:disabled) {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.28) !important;
    border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.7) !important;
    color: #fff;
  }
  .pulse-row-bookmark {
    color: var(--pulse-accent-ink, #ddd6fe);
    display: inline-flex;
    line-height: 0;
  }
  .pulse-section-title-row {
    align-items: baseline;
    display: flex;
    gap: 8px;
    justify-content: space-between;
    min-width: 0;
  }
  /* Keep the actions together. Move the group below the title if the panel is narrow. */
  .pulse-section-title-row:has(> .pulse-tm-controls) { align-items: center; flex-wrap: wrap; row-gap: 4px; }
  .pulse-section-title-row:has(> .pulse-tm-controls) > :first-child { flex-shrink: 0; white-space: nowrap; }
  .pulse-tm-controls { align-items: center; display: inline-flex; flex-wrap: wrap; gap: 4px 8px; }
  .pulse-my-moments-link {
    align-items: center;
    background: transparent;
    border: 0;
    color: var(--pulse-accent-ink, #ddd6fe);
    cursor: pointer;
    display: inline-flex;
    flex-shrink: 0;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    gap: 4px;
    padding: 0;
    white-space: nowrap;
  }
  .pulse-my-moments-link:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .pulse-arrival {
    align-items: center;
    background: rgba(245, 196, 81, 0.08);
    border: 1px solid rgba(245, 196, 81, 0.45);
    border-radius: 999px;
    color: #fde68a;
    display: flex;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    gap: 6px;
    margin-bottom: 6px;
    max-width: 100%;
    padding: 2px 4px 2px 10px;
    width: max-content;
  }
  .pulse-arrival span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pulse-arrival button {
    background: transparent;
    border: 0;
    border-radius: 999px;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    line-height: 1;
    padding: 2px 6px;
  }
  .pulse-arrival button:hover {
    background: rgba(245, 196, 81, 0.16);
  }
  /* Sticks to the bottom while there is more below; at the end of the panel it
     takes its own room after the last item, so it never covers that item. */
  .pulse-bookmark-toast-anchor {
    bottom: 0;
    position: sticky;
    z-index: 30;
  }
  .pulse-bookmark-toast-anchor:has(> .pulse-bookmark-toast) {
    padding-bottom: 8px;
  }
  .pulse-bookmark-toast {
    align-items: center;
    animation: pulse-moment-feedback var(--pulse-motion-data) var(--pulse-ease-out) both;
    background: #1d1d27;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 10px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    color: #e4e4e7;
    display: flex;
    font-size: 11.5px;
    gap: 10px;
    padding: 8px 10px;
  }
  .pulse-bookmark-toast[data-bookmark-toast="error"] {
    border-color: rgba(248, 113, 113, 0.45);
  }
  .pulse-bookmark-toast-text {
    flex: 1;
    min-width: 0;
  }
  .pulse-bookmark-toast button {
    background: none;
    border: 0;
    color: var(--pulse-accent-ink, #ddd6fe);
    cursor: pointer;
    font: inherit;
    font-weight: 800;
    padding: 0;
    white-space: nowrap;
  }
  /* The Pulse view's pinned bar: a gear and community icons, then the Hub, its one filled button. */
  .pulse-action-bar { align-items: center; box-sizing: border-box; display: flex; gap: 8px; height: 50px; padding: 0 12px !important; }
  .pulse-action-bar { --pulse-btn-h: 36px; container-type: inline-size; }
  @container (max-width: 342px) {
    .pulse-action-bar:has(> .pulse-analytics-hub-cta) > .pulse-icon-btn { --pulse-btn-h: 32px; }
    .pulse-action-bar > .pulse-analytics-hub-cta { font-size: 12px; gap: 4px; padding: 0 8px; }
  }
  @container (max-width: 304px) {
    .pulse-action-bar > .pulse-icon-btn { --pulse-btn-h: 32px; }
    .pulse-action-bar > .pulse-icon-btn + .pulse-icon-btn { margin-left: -4px; }
  }
  @container (max-width: 286px) {
    .pulse-action-bar:has(> .pulse-analytics-hub-cta) > .pulse-icon-btn { --pulse-btn-h: 28px; }
    .pulse-action-bar > .pulse-analytics-hub-cta { margin-left: -4px; padding: 0 6px; }
  }
  @container (max-width: 252px) {
    .pulse-action-bar > .pulse-analytics-hub-cta svg { display: none; }
  }
  @container (max-width: 238px) {
    .pulse-action-bar:has(> .pulse-analytics-hub-cta) > .pulse-icon-btn { --pulse-btn-h: 24px; }
    .pulse-action-bar > .pulse-icon-btn + .pulse-icon-btn { margin-left: -6px; }
    .pulse-action-bar > .pulse-analytics-hub-cta { margin-left: -6px; padding: 0 3px; }
  }
  @container (max-width: 208px) {
    .pulse-action-bar > .pulse-icon-btn { --pulse-btn-h: 28px; }
  }
  .pulse-bar-github::before {
    background: currentColor; content: ""; flex: none; height: 17px; width: 17px;
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 3.86c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z'/%3E%3C/svg%3E") center / contain no-repeat;
  }
  .pulse-hub-discord { color: #5865f2; margin-right: auto; }
  .pulse-primary-btn.pulse-analytics-hub-cta { background: var(--pulse-user-accent, #7c3aed); color: var(--pulse-user-on-accent, #ffffff); }
  .pulse-hub-discord::before {
    background: currentColor; content: ""; flex: none; height: 16px; width: 16px;
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='${discordPath}'/%3E%3C/svg%3E") center / contain no-repeat;
  }
  /* My Moments opens over the panel from the bar, just above it. */
  .pulse-action-bar { position: relative; }
  /* ★ N1 My Moments: this channel's saves (a sideways strip) and its History (a list) slide in over the panel from the bar's bookmark (MyMomentsPanel.tsx); ← Back slides the panel back. */
  .pulse-action-bar:has(> .pulse-mm[data-open]) { z-index: 25; }
  .pulse-mm { background: ${theme.bgCanvas}; bottom: 100%; box-sizing: border-box; color: ${theme.textPrimary}; display: flex; flex-direction: column; left: 0; position: absolute; right: 0; z-index: 5; }
  .pulse-mm:not([data-open]) { opacity: 0; pointer-events: none; translate: 24px 0; visibility: hidden; }
  .pulse-panel-body[data-mm-away] { opacity: 0; pointer-events: none; }
  .pulse-mm-nav { align-items: center; display: flex; gap: 10px; padding: 12px 16px 8px; }
  .pulse-mm-nav h3 { font-size: 15px; font-weight: 700; margin: 0; }
  .pulse-mm-back { appearance: none; background: none; border: 0; border-radius: 6px; color: ${theme.accentSoft}; cursor: pointer; font: inherit; font-size: 13px; font-weight: 500; padding: 4px 2px; transform: none !important; }
  .pulse-mm-back:hover { text-decoration: underline; text-underline-offset: 3px; }
  .pulse-mm-list { flex: 1; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; padding: 0 16px 12px; scrollbar-width: none; }
  .pulse-mm-list::-webkit-scrollbar, .pulse-mm-strip::-webkit-scrollbar { display: none; }
  .pulse-mm-list ul { list-style: none; margin: 0; padding: 0; }
  .pulse-mm-h { align-items: center; display: flex; gap: 6px; margin: 2px 0 8px; min-width: 0; }
  .pulse-mm-h h4 { font-size: 13px; font-weight: 700; margin: 0; }
  .pulse-mm-h span { color: ${theme.textMuted}; font-size: 12px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-mm-h .pulse-games-arrow:first-of-type { margin-left: auto; }
  .pulse-mm-h-past { margin-top: 18px; }
  /* The strip runs to the panel's right edge, fading there while more cards wait; 3 px of room keeps a card's focus ring whole. */
  .pulse-mm-list .pulse-mm-strip { display: flex; gap: 8px; margin: -3px -16px 0 -3px; overflow: auto hidden; padding: 3px 16px 3px 3px; scrollbar-width: none; }
  .pulse-mm-strip[data-more] { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent); }
  .pulse-mm-card { flex: none; position: relative; width: 148px; }
  /* A moment's picture at the frame's own 16:9 (the full page's .pl-media-frame), on the panel's tile. */
  .pulse-mm-ch { aspect-ratio: 16 / 9; background: ${theme.panelShell}; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 8px; box-sizing: border-box; overflow: hidden; position: relative; transition: border-color var(--pulse-motion-interactive) var(--pulse-ease-standard); }
  /* ★E (4 Dec): the frame kept with the moment, under the analytics site's card scrim
     (moment-stream-cards.css .msc-scrim): a little darker at the top, more at the bottom, clear between. */
  .pulse-mm-shot { inset: 0; position: absolute; }
  .pulse-mm-shot img { display: block; height: 100%; object-fit: cover; width: 100%; }
  .pulse-mm-shot::after { background: linear-gradient(to bottom, color-mix(in srgb, ${theme.bgCanvas} 34%, transparent) 0%, transparent 26%, transparent 48%, color-mix(in srgb, ${theme.bgCanvas} 82%, transparent) 100%); content: ''; inset: 0; position: absolute; }
  /* No frame kept: chat's top emote in the middle, as on the full page (.pl-media-emote) but without its violet glow; else a quiet word. */
  .pulse-mm-stand { left: 50%; line-height: 0; position: absolute; top: 50%; translate: -50% -50%; }
  .pulse-mm-stand img { filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.5)); height: 28px; max-width: 56px; object-fit: contain; }
  .pulse-mm-none { color: ${theme.textMuted}; font-size: 11px; left: 0; position: absolute; right: 0; text-align: center; top: 50%; translate: 0 -50%; }
  .pulse-mm-g { border-radius: 3px; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.4); flex: none; height: 23px; object-fit: cover; width: 17px; }
  .pulse-mm-ch > .pulse-mm-g { left: 4px; position: absolute; top: 4px; }
  .pulse-mm-hm .pulse-mm-g { height: 17px; width: 13px; }
  .pulse-mm-t, .pulse-mm-e { background: rgba(0, 0, 0, 0.78); border-radius: 4px; color: #fff; font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 700; line-height: 16px; padding: 0 5px; position: absolute; }
  .pulse-mm-t { bottom: 4px; right: 4px; }
  .pulse-mm-e { align-items: center; display: flex; font-weight: 600; gap: 3px; padding-left: 3px; right: 4px; top: 4px; }
  .pulse-mm-e img { height: 12px; }
  .pulse-mm-e b { font-weight: 600; max-width: 8ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-mm-tl { align-items: center; display: flex; gap: 2px; margin-top: 5px; min-width: 0; }
  .pulse-mm-tl b { flex: 1; font-size: 13px; font-weight: 600; line-height: 1.3; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-mm-m { color: ${theme.textMuted}; display: block; font-size: 12px; line-height: 1.45; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-mm-m b { color: ${theme.textPrimary}; font-variant-numeric: tabular-nums; font-weight: 600; }
  /* The full page's replay notes (library.css .pl-chip): grey for one that may be gone, amber for one not linked yet. */
  .pulse-mm-chip { background: #18181f; border: 1px solid #3a3a48; border-radius: 4px; color: #a1a1b5; font-size: 11px; padding: 0 4px; }
  .pulse-mm-chip[data-tone="wait"] { background: #2a1a05; border-color: #78350f; color: #fcd34d; }
  .pulse-mm-more { appearance: none; background: none; border: 0; border-radius: 6px; color: ${theme.textMuted}; cursor: pointer; display: grid; flex: none; font: inherit; font-weight: 700; height: 22px; letter-spacing: 1px; padding: 0; place-items: center; position: relative; width: 22px; z-index: 2; }
  .pulse-mm-more:hover, .pulse-mm-more[aria-expanded="true"] { background: rgba(255, 255, 255, 0.06); color: ${theme.textPrimary}; }
  /* The whole card or row opens its replay; its ··· sits above the link. */
  .pulse-mm-open { border-radius: 8px; inset: 0; position: absolute; z-index: 1; }
  .pulse-mm-open:focus-visible { outline-offset: -2px; }
  .pulse-mm-card:has(> .pulse-mm-open:hover) .pulse-mm-ch { border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.6); }
  .pulse-mm-card:has(> .pulse-mm-open:hover) .pulse-mm-ch::after, .pulse-mm-row:has(> .pulse-mm-open:hover) .pulse-mm-ch::after { background: rgba(0, 0, 0, 0.3) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M7 5l8 5-8 5z' fill='white'/%3E%3C/svg%3E") center / 18px no-repeat; content: ''; inset: 0; position: absolute; }
  .pulse-mm-day h5 { color: ${theme.textMuted}; font-size: 12px; font-weight: 600; margin: 12px 0 6px; }
  .pulse-mm-day:first-child h5 { margin-top: 2px; }
  .pulse-mm-row { align-items: center; display: flex; gap: 10px; padding: 6px 0; position: relative; }
  .pulse-mm-row + .pulse-mm-row { border-top: 1px solid rgba(255, 255, 255, 0.05); }
  .pulse-mm-row .pulse-mm-ch { border-radius: 6px; flex: none; width: 72px; }
  .pulse-mm-row .pulse-mm-t { border-radius: 3px; bottom: 2px; line-height: 15px; padding: 0 4px; right: 2px; }
  .pulse-mm-row .pulse-mm-none { font-size: 10px; line-height: 14px; top: 3px; translate: none; }
  .pulse-mm-row .pulse-mm-more { height: 24px; width: 24px; }
  .pulse-mm-row:has(> .pulse-mm-open:hover) .pulse-mm-ch { border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.6); }
  .pulse-mm-row:has(> .pulse-mm-open:hover) .pulse-mm-ch::after { background-size: 14px; }
  .pulse-mm-cp { display: grid; flex: 1; gap: 3px; min-width: 0; }
  .pulse-mm-n { font-size: 13px; font-variant-numeric: tabular-nums; font-weight: 700; }
  .pulse-mm-n small { color: ${theme.textMuted}; font-size: 11px; font-weight: 500; }
  .pulse-mm-hm { align-items: center; color: ${theme.textMuted}; display: flex; font-size: 12px; gap: 5px; min-width: 0; white-space: nowrap; }
  .pulse-mm-hm > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pulse-mm-faces { display: flex; flex: none; gap: 3px; }
  .pulse-mm-faces img { height: 16px; }
  .pulse-mm-wait > i { aspect-ratio: 16 / 9; background: rgba(255, 255, 255, 0.06); border-radius: 8px; display: block; }
  .pulse-mm-wait > span, .pulse-mm-line-wait { background: rgba(255, 255, 255, 0.06); border-radius: 4px; display: block; height: 12px; margin-top: 8px; width: 70%; }
  .pulse-mm-line-wait { margin-top: 4px; width: 55%; }
  .pulse-mm-note { color: ${theme.textSecondary}; font-size: 13px; padding: 4px 0 12px; }
  .pulse-mm-note p { margin: 0 0 8px; }
  .pulse-mm-gone { align-items: baseline; display: flex; flex-wrap: wrap; gap: 4px 8px; }
  .pulse-mm-hint { color: ${theme.textMuted}; font-size: 12px; }
  .pulse-mm-more-hint { margin: 0; padding: 8px 0 0; }
  /* One line for what a ··· item did (Link copied, Removed with Undo); no height while it says nothing. */
  .pulse-mm-status { align-items: baseline; color: ${theme.textSecondary}; display: flex; font-size: 12px; gap: 8px; margin: 0; padding: 6px 16px; }
  .pulse-mm-status:empty { padding: 0; }
  .pulse-mm-foot { align-items: center; border-top: 1px solid ${theme.border}; color: ${theme.textMuted}; display: flex; flex-wrap: wrap; font-size: 12px; gap: 4px 8px; padding: 9px 16px; }
  .pulse-mm-menu { background: ${theme.panel}; border: 1px solid ${theme.border}; border-radius: 8px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); display: grid; min-width: 132px; padding: 4px; position: absolute; z-index: 6; }
  .pulse-mm-menu button { appearance: none; background: none; border: 0; border-radius: 6px; color: ${theme.textPrimary}; cursor: pointer; font: inherit; font-size: 13px; padding: 6px 10px; text-align: left; }
  .pulse-mm-menu button:hover { background: rgba(255, 255, 255, 0.06); }
  /* In 240 ms at the draw token, out at the exit token; the panel slides the other way. Reduced motion: a fade at the fast token. */
  @media (prefers-reduced-motion: no-preference) {
    .pulse-mm { transition: opacity var(--pulse-motion-exit) var(--pulse-ease-in), translate var(--pulse-motion-exit) var(--pulse-ease-in), visibility 0s linear var(--pulse-motion-exit); }
    .pulse-mm[data-open] { transition: opacity var(--pulse-motion-draw) var(--pulse-ease-out), translate var(--pulse-motion-draw) var(--pulse-ease-out), visibility 0s; }
    @starting-style { .pulse-mm[data-open] { opacity: 0; translate: 24px 0; } }
    .pulse-shell > .pulse-panel-body { transition: opacity var(--pulse-motion-draw) var(--pulse-ease-out), translate var(--pulse-motion-draw) var(--pulse-ease-out); }
    .pulse-panel-body[data-mm-away] { translate: -24px 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .pulse-mm { transition: opacity var(--pulse-motion-fast) linear, visibility var(--pulse-motion-fast) linear; transition-duration: var(--pulse-motion-fast) !important; }
    .pulse-mm:not([data-open]) { translate: none; }
    @starting-style { .pulse-mm[data-open] { opacity: 0; } }
    .pulse-shell > .pulse-panel-body { transition: opacity var(--pulse-motion-fast) linear; transition-duration: var(--pulse-motion-fast) !important; }
  }
  /* A frame or its stand-in emote fades in once as it arrives; reduced motion shows it at once. */
  @media (prefers-reduced-motion: no-preference) {
    .pulse-mm-shot, .pulse-mm-stand { animation: pulse-mm-fade var(--pulse-motion-draw) var(--pulse-ease-out) both; }
  }
  @keyframes pulse-mm-fade { from { opacity: 0; } }
  /* D1: the channel's name under the title, a quiet link to its page. */
  /* Following sits above the chart: its card keeps one height from the first frame, so nothing below it moves. */
  .pulse-workspace .pulse-follows-island { align-content: start; box-sizing: border-box; gap: 6px !important; min-height: 139px; }
  /* The logo and the panel's name open the Hub (24 Dec). The link reaches into the row's left gutter, so its highlight holds the logo too. */
  .pulse-brand-link { align-items: center; border-radius: 8px; color: inherit; display: inline-flex; gap: 5px; margin: -2px 0 -2px -30px; min-width: 0; padding: 2px 6px 2px 30px; text-decoration: none; transition: background 140ms ease-out; }
  .pulse-brand-link > .pulse-mark { left: 0; }
  .pulse-brand-link > svg { fill: none; flex: none; stroke: #a1a1b2; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.6; transition: transform 200ms var(--pulse-ease-out); }
  .pulse-brand-link:is(:hover, :focus-visible) { background: rgb(139 92 246 / .24); }
  .pulse-brand-link:focus-visible { outline-offset: -1px !important; }
  .pulse-brand-link:is(:hover, :focus-visible) > svg { stroke: ${theme.accentSoft}; transform: translate(1px, -1px); }
  @media (prefers-reduced-motion: reduce) { .pulse-brand-link, .pulse-brand-link > svg { transition: none; } }
  .pulse-channel-link { color: ${theme.textSecondary}; font-weight: 600; padding-bottom: 9px; text-decoration: none; text-underline-offset: 3px; }
  .pulse-channel-link:hover { color: ${theme.textPrimary}; text-decoration: underline; }
  .pulse-chart-zoom-button {
    -webkit-tap-highlight-color: transparent;
    min-height: 24px;
    min-width: 24px;
    transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard), background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard),
      box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard), opacity var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-chart-zoom-button:hover:not(:disabled) {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.24) !important;
    border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.58) !important;
    box-shadow: 0 3px 10px rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.2);
    transform: translateY(-1px);
  }
  .pulse-chart-zoom-reset {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    width: 44px;
    min-width: 44px;
    font-variant-numeric: tabular-nums;
  }
  .pulse-chart-zoom-controls { animation: pulse-zoom-arrive var(--pulse-motion-data) var(--pulse-ease-out); }
  @keyframes pulse-zoom-arrive { from { opacity: 0; transform: translateY(-3px); } to { opacity: 1; transform: translateY(0); } }
  .pulse-chart-zoom-button:disabled {
    cursor: default;
    opacity: 0.48;
  }
  .pulse-chart-zoom-reset:hover:not(:disabled) {
    color: ${theme.textSecondary} !important;
  }
  .pulse-chart-rail-track {
    transition: border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), background var(--pulse-motion-interactive) var(--pulse-ease-standard), box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-chart-rail-track:hover:not([aria-disabled="true"]) {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.06) !important;
    border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.5) !important;
  }
  .pulse-chart-rail-track:focus-visible {

    box-shadow: 0 0 0 3px rgba(17, 17, 23, 0.92);
  }
  .pulse-chart-rail-track[data-chart-interacting="true"] {
    border-color: rgba(var(--pulse-accent-light-rgb, 196, 181, 253), 0.72) !important;
    box-shadow: 0 0 0 2px rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.14);
  }
  .pulse-chart-rail-thumb {
    transition: filter var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-chart-rail-track:hover:not([aria-disabled="true"]) .pulse-chart-rail-thumb {
    filter: brightness(1.08);
  }
  .pulse-emote-hover-wrap {
    align-items: center;
    display: inline-flex;
    flex: 0 0 auto;
    position: relative;
    vertical-align: middle;
  }
  .pulse-emote-hover-wrap:focus-visible {

    border-radius: 4px;
  }
  .pulse-emote-hover-preview {
    align-items: center;
    background: rgba(17, 17, 23, 0.96);
    border: 1px solid rgba(167, 139, 250, 0.35);
    border-radius: 10px;
    box-sizing: border-box;
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45);
    /* Out of layout while closed: a hidden preview over an emote near the edge widened the panel's scroll by 3 px.
       Opening and closing still fade (@starting-style, discrete display). */
    display: none;
    gap: 2px;
    bottom: calc(100% + 8px);
    left: 50%;
    max-width: min(180px, calc(100vw - 16px));
    min-width: 88px;
    opacity: 0;
    padding: 8px;
    pointer-events: none;
    position: absolute;
    transform: translateX(-50%);
    transition: opacity var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-interactive) var(--pulse-ease-standard), visibility var(--pulse-motion-interactive) var(--pulse-ease-standard), display var(--pulse-motion-interactive) allow-discrete;
    visibility: hidden;
    white-space: normal;
    overflow-wrap: anywhere;
    z-index: 20;
  }
  .pulse-emote-hover-preview > img {
    max-width: 100%;
  }
  .pulse-emote-hover-preview > * {
    min-width: 0;
    max-width: 100%;
  }
  .pulse-emote-hover-wrap[data-tooltip-open="true"] .pulse-emote-hover-preview {
    display: grid;
    opacity: 1;
    justify-items: center;
    transform: translateX(-50%);
    visibility: visible;
  }
  .pulse-mr-emote .pulse-emote-hover-wrap .pulse-emote-hover-preview { left: auto; right: 0; transform: none; }
  @starting-style { .pulse-emote-hover-wrap[data-tooltip-open="true"] .pulse-emote-hover-preview { opacity: 0; visibility: hidden; } }
  .pulse-inspector-emote-row {
    border-radius: 8px;
    padding: 2px 4px;
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-inspector-emote-row:hover {
    background: rgba(255, 255, 255, 0.05);
  }
  .pulse-sparkline-wrap {
    position: relative;
  }
  .pulse-moment-selection-card{animation:tab-fade var(--pulse-motion-data) var(--pulse-ease-out) both}
  .pulse-moment-card-swap{animation:pulse-swap-fade var(--pulse-motion-data) var(--pulse-ease-out) both}
  /* L1 + L2 minute lock: the slot's one row grows from 0fr to the card's height on the one 280 ms curve the panel scrolls on (MomentCardSlot.tsx openSlot),
     and the card fades in once it has room. Closing is quicker: 200 ms after a 40 ms wait, the card gone in 120 ms (pinnedCardExit.ts waits these 240 ms).
     The inner box clips only while it moves; at rest the card's emote previews may extend past it, and backwards keeps no opacity layer on the card. */
  .pulse-moment-slot{display:grid;grid-template-rows:1fr;transition:grid-template-rows var(--pulse-motion-lock) var(--pulse-ease-out)}
  .pulse-moment-slot-inner{min-width:0;min-height:0}
  .pulse-moment-slot-inner>*{animation:pulse-slot-open 220ms var(--pulse-ease-out) 60ms backwards}
  .pulse-moment-slot:is([data-moving],.pulse-moment-slot-exit)>.pulse-moment-slot-inner{overflow:clip}
  .pulse-panel-body[data-keep-in-place]{overflow-anchor:none}
  .pulse-moment-slot-exit{pointer-events:none;grid-template-rows:0fr;transition-duration:200ms;transition-delay:40ms}
  .pulse-moment-slot-exit>.pulse-moment-slot-inner>*{animation:pulse-slot-close 120ms var(--pulse-ease-out) both}
  @keyframes pulse-swap-fade{from{opacity:.25}}
  @keyframes pulse-slot-open{from{opacity:0}}
  @keyframes pulse-slot-close{to{opacity:0}}
  [data-chart-selection-band="preview"]{animation:pulse-selection-band 90ms ease-out both}
  [data-chart-selection-band="locked"]{animation:pulse-selection-band var(--pulse-motion-data) var(--pulse-ease-out) both}
  [data-chart-selection-band="locked"][data-glide]{transition:x 240ms var(--pulse-ease-expo),width 240ms var(--pulse-ease-expo)}
  [data-chart-zooming] :is(path,line){vector-effect:non-scaling-stroke}
  [data-chart-zooming] [data-glide]{transition:none}
  [data-chart-zooming] [data-viewer-sample-marker] text{visibility:hidden}
  @media (prefers-reduced-motion: reduce) {
    .pulse-bookmark-toast {
      animation: none !important;
    }
    .pulse-clip-spike-card,.pulse-clip-control{transform:none!important;transition:none!important}
    .pulse-chart-zoom-button {
      transition: none !important;
    }
    .pulse-chart-zoom-controls { animation: none !important; }
    .pulse-moment-slot, .pulse-moment-slot-inner > * { animation: none !important; transition: none !important; }
    .pulse-chart-rail-track,
    .pulse-chart-rail-thumb {
      transition: none !important;
    }
    .pulse-emote-hover-preview {
      transition: none;
    }
  }
  .pulse-past-vod-shell {
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    overflow: hidden;
  }
  .pulse-past-vod-row {
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-past-vod-play {
    font-size: 9px;
    line-height: 1;
  }
  .pulse-past-vod-row:last-child {
    border-bottom: 0;
  }
  .pulse-past-vod-row:is(:hover, [data-open]) {
    background: rgba(255, 255, 255, 0.05);
  }
  .pulse-past-vod-row:hover .pulse-past-vod-title {
    color: #fff;
  }
  .pulse-past-vod-footer {
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    color: var(--pulse-accent-soft, #c4b5fd);
    cursor: pointer;
    display: block;
    font-size: 12px;
    font-weight: 900;
    padding: 10px 12px;
    text-align: center;
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-interactive) var(--pulse-ease-standard);
    width: 100%;
    background: transparent;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
  }
  .pulse-past-vod-footer:hover {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.08);
    color: var(--pulse-accent-ink, #ede9fe);
  }
  /* The history footer as a link: a button's box, no underline. */
  a.pulse-past-vod-footer {
    box-sizing: border-box;
    font-family: inherit;
    text-decoration: none;
  }
  .pulse-settings-panel {
    display: grid;
    gap: 9px;
    min-width: 0;
    padding: 2px 0 10px;
  }
  .pulse-settings-status-dot {
    background: ${theme.textMuted};
    border-radius: 999px;
    flex: none;
    height: 7px;
    width: 7px;
  }
  .pulse-settings-status-dot-connected { background: ${theme.liveSoft}; }
  .pulse-settings-status-dot-unreachable { background: ${theme.error}; }
  .pulse-settings-status-fail {
    color: ${theme.error};
  }
  .pulse-settings-field {
    display: grid;
    gap: 5px;
  }
  .pulse-settings-label {
    color: ${theme.textPrimary};
    font-size: 12px;
  }
  .pulse-settings-hint {
    color: ${theme.textMuted};
    font-size: 11px;
  }
  .pulse-settings-status-dot[data-tone="ok"] { background: ${theme.liveSoft}; }
  .pulse-settings-status-dot[data-tone="wait"] { background: ${theme.warning}; }
  .pulse-settings-status-dot[data-tone="bad"] { background: ${theme.error}; }
  ${/* @__PURE__ */ supporterPaintCss()}
  .pulse-settings-panel button:not(:disabled,[class*="-btn"],.pulse-settings-choice-card):hover{border-color:var(--pulse-accent-light,#a78bfa);filter:brightness(1.15)}
  .pulse-settings-toggle-row {
    align-items: center;
    display: flex;
    gap: 10px;
    justify-content: space-between;
  }
  .pulse-settings-toggle-row > div {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  ${BUTTON_SET_CSS}
  /* The detailed choice cards (ChoicePicker variant "detailed"): All settings and the Settings window draw the same ones. */
  .pulse-settings-choice-grid {
    display: grid;
    gap: 7px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pulse-settings-choice-grid[data-kind="placement"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pulse-settings-choice-card {
    align-items: center;
    appearance: none;
    background: rgba(255, 255, 255, 0.025);
    border: 1px solid ${theme.border};
    border-radius: 9px;
    color: ${theme.textSecondary};
    cursor: pointer;
    display: flex;
    font-family: inherit;
    gap: 9px;
    min-width: 0;
    padding: 10px;
    text-align: left;
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-press-ms, var(--pulse-motion-interactive)) var(--pulse-ease-out);
  }
  .pulse-settings-choice-card:hover { border-color: rgba(255, 255, 255, 0.2); }
  .pulse-settings-choice-card-active {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.16);
    border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.75);
    color: var(--pulse-accent-ink, #ddd6fe);
  }
  .pulse-settings-choice-card-active:hover { border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.75); }
  .pulse-settings-choice-card strong { color: inherit; font-size: 14px; }
  /* Accent: one row of round swatches; the chosen one is ringed, its name beside the row. */
  .pulse-settings-choice-grid[data-kind="accent"] { display: flex; gap: 6px; }
  .pulse-settings-choice-grid[data-kind="accent"] .pulse-settings-choice-card { background: none; border: 2px solid transparent; border-radius: 999px; height: 28px; justify-content: center; padding: 0; width: 28px; }
  .pulse-settings-choice-grid[data-kind="accent"] .pulse-settings-choice-card:hover:not(:active) { border-color: transparent; transform: scale(1.06); }
  .pulse-settings-choice-grid[data-kind="accent"] .pulse-settings-choice-card-active { border-color: ${theme.textPrimary}; }
  .pulse-settings-choice-grid[data-kind="accent"] .pulse-settings-choice-swatch { box-shadow: none; }
  .pulse-settings-choice-grid[data-kind="accent"] strong { clip: rect(0 0 0 0); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
  .pulse-settings-choice-name { color: ${theme.textSecondary}; font-size: 13px; font-weight: 600; min-width: 4.5em; }
  /* Density: the two-part Choice; its thumb slides to the chosen part. */
  ${DENSITY_CHOICE_CSS}
  .pulse-settings-choice-grid[data-kind="density"] strong { font: inherit; }
  /* After the active rule, so tabbing to the chosen density still shows the focus ring. */
  .pulse-settings-choice-grid[data-kind="density"] button:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-settings-choice-swatch {
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 999px;
    box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.18);
    flex: 0 0 auto;
    height: 14px;
    width: 14px;
  }
  /* Placement cards: a drawing of the page, the name, and a tick that draws on the chosen one. */
  .pulse-settings-choice-grid[data-kind="placement"] { gap: 6px; }
  .pulse-settings-choice-grid[data-kind="placement"] .pulse-settings-choice-card {
    align-items: stretch;
    flex-direction: column;
    gap: 6px;
    padding: 6px;
    position: relative;
    text-align: center;
  }
  .pulse-settings-choice-grid[data-kind="placement"] .pulse-settings-choice-card-active {
    background: rgba(139, 92, 246, 0.14);
    border-color: rgba(139, 92, 246, 0.75);
    color: #ddd6fe;
  }
  .pulse-settings-choice-grid[data-kind="placement"] strong { font-size: 13px; font-weight: 600; }
  .pulse-placement-mini {
    background: #0e0e12;
    border: 1px solid #24242c;
    border-radius: 5px;
    box-sizing: border-box;
    display: block;
    height: 46px;
    overflow: hidden;
    position: relative;
    width: 100%;
  }
  .pulse-placement-mini > span { border-radius: 3px; position: absolute; }
  .pulse-placement-mini-video { background: #1b1b22; bottom: 3px; left: 3px; right: 34%; top: 3px; }
  .pulse-placement-mini-chat { background: #17171d; bottom: 3px; right: 3px; top: 3px; width: calc(34% - 6px); }
  .pulse-placement-mini-panel { background: #6d4bd8; box-shadow: 0 0 0 1px rgba(196, 181, 253, 0.5); }
  .pulse-placement-mini[data-mini="in"] .pulse-placement-mini-panel { bottom: 3px; right: 3px; top: 3px; width: calc(34% - 6px); }
  .pulse-placement-mini[data-mini="fr"] .pulse-placement-mini-panel { height: 60%; right: 37%; top: 7px; width: 26%; }
  .pulse-placement-mini[data-mini="fb"] .pulse-placement-mini-panel { bottom: 6px; height: 26%; left: 7px; right: 37%; }
  .pulse-placement-mini[data-mini="off"] .pulse-placement-mini-panel { display: none; }
  .pulse-placement-tick { height: 14px; position: absolute; right: 5px; top: 5px; width: 14px; }
  .pulse-placement-tick path { fill: none; stroke: currentColor; stroke-dasharray: 16; stroke-dashoffset: 16; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.4; }
  .pulse-settings-choice-card[aria-checked="true"] .pulse-placement-tick path { stroke-dashoffset: 0; transition: stroke-dashoffset var(--pulse-motion-draw) var(--pulse-ease-out) var(--pulse-motion-fast); }

  @media (prefers-reduced-motion: reduce) {
    .pulse-placement-tick path { transition: none !important; }
  }
  .pulse-tab-fade { animation: tab-fade var(--pulse-motion-data) var(--pulse-ease-out) both; }
  .pulse-themed-select { align-items: center; display: inline-flex; flex-shrink: 0; gap: 6px; position: relative; z-index: 12; }
  .pulse-themed-select[data-full] { align-items: stretch; display: grid; gap: 6px; width: 100%; }
  .pulse-themed-select-label { color: ${theme.textMuted}; font-size: 11px; font-weight: 800; }
  .pulse-themed-select-trigger { font-family: ${theme.font}; align-items: center; background: ${theme.panel}; border-width: 1px; border-style: solid; border-color: ${theme.border}; border-radius: 8px; color: ${theme.textSecondary}; cursor: pointer; display: inline-flex; font-size: 11px; font-weight: 700; gap: 6px; line-height: 1.2; min-width: 92px; min-height: 30px; padding: 5px 9px; text-align: left; }
  .pulse-themed-select-trigger[aria-expanded="true"] { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.12); border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.45); color: var(--pulse-accent-ink, #ddd6fe); }
  .pulse-themed-select[data-full] .pulse-themed-select-trigger { justify-content: space-between; width: 100%; }
  .pulse-themed-select-trigger:disabled, .pulse-themed-select-option:disabled { cursor: default; opacity: 0.55; }
  .pulse-themed-select-value { flex: 1; font-variant-numeric: tabular-nums; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-themed-select-chevron { color: ${theme.textMuted}; flex-shrink: 0; font-size: 11px; line-height: 1; }
  .pulse-themed-select-menu { font-family: ${theme.font}; background: ${tone('#111117')}; border: 1px solid ${theme.border}; border-radius: 8px; box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45); display: grid; gap: 2px; list-style: none; margin: 0; max-height: 220px; min-width: 100%; overflow-y: auto; padding: 4px; pointer-events: auto; position: absolute; right: 0; top: calc(100% + 4px); z-index: 40; }
  .pulse-themed-select-option { font-family: ${theme.font}; display: flex; align-items: center; justify-content: space-between; gap: 12px; background: transparent; border: 0; border-radius: 6px; color: ${theme.textSecondary}; cursor: pointer; font-size: 11px; font-weight: 700; min-height: 30px; padding: 6px 9px; text-align: left; width: 100%; }
  .pulse-themed-select-option[aria-selected="true"] { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.18); color: var(--pulse-accent-ink, #ddd6fe); }
  .pulse-themed-select-menu {
    animation: pulse-select-menu-enter var(--pulse-motion-data) var(--pulse-ease-out) both;
    transform-origin: top right;
  }
  .pulse-themed-select-trigger {
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-themed-select-chevron{transition:transform var(--pulse-motion-interactive) var(--pulse-ease-standard)}
  .pulse-themed-select-chevron[data-open="true"]{transform:rotate(180deg)}
  .pulse-themed-select-trigger:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.06) !important;
    border-color: rgba(255, 255, 255, 0.16) !important;
    color: ${theme.textPrimary} !important;
  }
  .pulse-themed-select-trigger:focus-visible {

    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.1) !important;
    border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.55) !important;
    color: ${theme.accentInk} !important;
  }
  .pulse-themed-select-option {
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-themed-select-option:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.06) !important;
  }
  .pulse-themed-select-option[data-active="true"] {
    box-shadow: inset 0 0 0 1px rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.55);
  }
  .pulse-panel-view-enter {
    animation-duration: var(--pulse-motion-data);
    animation-fill-mode: both;
    animation-timing-function: var(--pulse-ease-out);
  }
  .pulse-panel-view-pulse { animation-name: pulse-view-enter-pulse; }
  .pulse-panel-view-stack {
    display: flex;
    flex-direction: column;
    width: 100%;
  }
  .placement-sidebar .pulse-panel-view-stack {
    flex: 1;
    min-height: 0;
  }
  .pulse-shell,
  .pulse-panel-body {
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  .pulse-shell::-webkit-scrollbar,
  .pulse-panel-body::-webkit-scrollbar {
    display: none;
    height: 0;
    width: 0;
  }
  .pulse-sidebar-tabs {
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: ${theme.radiusButton}px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: rgba(0, 0, 0, 0.25);
  }
  .pulse-sidebar-tab {
    flex: 1;
    border: 0;
    border-radius: 7px;
    padding: 8px 12px;
    font-size: 12px;
    font-weight: 800;
    min-height: 32px;
    cursor: pointer;
    color: ${theme.textSecondary};
    background: transparent;
    transition: background var(--pulse-motion-interactive) var(--pulse-ease-standard), color var(--pulse-motion-interactive) var(--pulse-ease-standard), box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard),
      transform var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  /* The reader's accent paints only this tab and the Hub button (overlayTheme.ts). */
  .pulse-sidebar-tab.active {
    background: var(--pulse-user-accent, #7c3aed);
    color: var(--pulse-user-on-accent, #ffffff);
  }
  .pulse-sidebar-tab:not(.active):hover:not(:disabled) {
    color: ${theme.textPrimary};
    background: rgba(255, 255, 255, 0.06);
  }
  .pulse-sidebar-tab:disabled {
    cursor: default;
    opacity: 0.55;
  }
  .pulse-sidebar-tabs-compact {
    background: rgba(255, 255, 255, 0.08);
    border: 0;
    gap: 2px;
    height: 34px;
    padding: 2px;
    width: 100%;
  }
  .pulse-sidebar-tabs-compact .pulse-sidebar-tab {
    font-size: 12px;
    font-weight: 800;
    min-height: 28px;
    padding: 4px 0;
  }
  .pulse-sidebar-header-tabs.pulse-shell {
    animation: none;
    backdrop-filter: none;
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    overflow: visible;
    pointer-events: none;
  }
  .pulse-sidebar-header-row {
    align-items: center;
    display: flex;
    gap: 4px;
    height: 100%;
    padding: 0 6px;
    pointer-events: none;
    width: 100%;
  }
  .pulse-collapse-icon { width: 18px; height: 18px; background: currentColor; mask: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18"%3E%3Cg fill="none" stroke="black" stroke-width="1.5"%3E%3Crect x="2.5" y="4" width="7.5" height="10" rx="1.5"/%3E%3Cpath d="M12.5 9H15.5M14.5 7 16.5 9 14.5 11" stroke-linecap="round" stroke-linejoin="round"/%3E%3C/g%3E%3C/svg%3E') center / contain no-repeat; }
  .pulse-chatters-icon { width: 16px; height: 16px; background: currentColor; mask: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"%3E%3Cpath d="M5.5 7a2.25 2.25 0 1 0 0-4.5A2.25 2.25 0 0 0 5.5 7Zm5 0a2.25 2.25 0 1 0 0-4.5A2.25 2.25 0 0 0 10.5 7ZM2 12.25c0-1.933 1.567-3.5 3.5-3.5s3.5 1.567 3.5 3.5H2Zm5 0c0-1.567 1.015-2.896 2.422-3.364A3.49 3.49 0 0 0 10.5 8c.96 0 1.83.388 2.458 1.014A3.49 3.49 0 0 0 10.5 12.25H7Z"/%3E%3C/svg%3E') center / contain no-repeat; }
  .pulse-sidebar-header-edge {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 4px;
    color: #efeff1;
    cursor: pointer;
    display: inline-flex;
    flex-shrink: 0;
    height: 32px;
    justify-content: center;
    pointer-events: auto;
    width: 32px;
  }
  .pulse-sidebar-header-edge-wide {
    width: 32px;
  }
  .pulse-sidebar-header-edge-active {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.35);
    color: ${theme.textPrimary};
  }
  .pulse-sidebar-header-edge:hover {
    background: rgba(255, 255, 255, 0.1);
  }
  .pulse-sidebar-header-tabs .pulse-sidebar-tabs {
    flex: 1;
    min-width: 0;
    pointer-events: auto;
  }
  .pulse-sidebar-header-tabs .pulse-sidebar-tabs-compact {
    background: rgba(255, 255, 255, 0.08);
    border: 0;
    gap: 2px;
    height: 34px;
    padding: 2px;
  }
  .pulse-sidebar-header-tabs .pulse-sidebar-tabs-compact .pulse-sidebar-tab {
    min-height: 28px;
    padding: 3px 0;
  }
  /* The tab row replaces Twitch's own chat header. In the sidebar placement it
     paints the dark canvas, which reads as a black slab in Twitch's light
     theme, so there it takes Twitch's white header instead. These overrides
     are measured against #f7f7f8, the darker of Twitch's light surfaces:
     labels 6.2:1 on the track, icons 7.1:1, the active pill ring >= 3.7:1 for
     every accent. Light mode for the panel itself is out of scope. */
  :host([data-twitch-theme="light"]) .pulse-sidebar-header-tabs.pulse-shell {
    background: #ffffff;
  }
  :host([data-twitch-theme="light"]) .pulse-sidebar-header-edge {
    color: #53535f;
  }
  :host([data-twitch-theme="light"]) .pulse-sidebar-header-edge:hover {
    background: rgba(0, 0, 0, 0.06);
    color: #0e0e10;
  }
  :host([data-twitch-theme="light"]) .pulse-sidebar-header-edge-active {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.18);
    box-shadow: inset 0 0 0 1px rgba(14, 14, 16, 0.5);
    color: #0e0e10;
  }
  :host([data-twitch-theme="light"]) .pulse-sidebar-header-tabs .pulse-sidebar-tabs-compact {
    background: rgba(0, 0, 0, 0.06);
  }
  :host([data-twitch-theme="light"]) .pulse-sidebar-header-tabs .pulse-sidebar-tab {
    color: #53535f;
  }
  :host([data-twitch-theme="light"]) .pulse-sidebar-header-tabs .pulse-sidebar-tab.active {
    box-shadow: inset 0 0 0 1px rgba(14, 14, 16, 0.32);
    color: var(--pulse-user-on-accent, #ffffff);
  }
  :host([data-twitch-theme="light"]) .pulse-sidebar-header-tabs .pulse-sidebar-tab:not(.active):hover:not(:disabled) {
    background: rgba(0, 0, 0, 0.06);
    color: #0e0e10;
  }
  .placement-sidebar.pulse-shell {
    background: ${theme.bgCanvas};
    border-radius: 0;
    border: 0;
    box-shadow: none;
  }
  .placement-sidebar.pulse-sidebar-panel.pulse-shell {
    animation: none;
    backdrop-filter: none;
    overflow: hidden;
  }
  .placement-sidebar.pulse-sidebar-panel .pulse-panel-body {
    flex: 1;
    height: auto;
    overflow: auto;
    min-height: 0;
    /* Keep chart/rail wheel gestures from chaining into the Twitch page. */
    overscroll-behavior: contain;
    /* A soft 10 px edge above the Settings bar, so a row cut mid-scroll reads as
       "more below" instead of covered. Short on purpose: a 28 px fade ghosted
       whole controls (the range bar, Plot on chart) and made them look disabled;
       10 px only touches a row the edge already cuts. It matches the body's
       10 px bottom padding, so at the end of the scroll the fade lies over empty
       space and the last row is fully clear. */
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 10px), transparent);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 10px), transparent);
  }
  /* A hairline between the scroll area and the pinned bar. */
  .placement-sidebar.pulse-sidebar-panel .pulse-settings-footer { border-top: 1px solid rgba(255, 255, 255, 0.08); }
  .placement-sidebar.pulse-sidebar-panel .pulse-settings-footer:not(.pulse-action-bar) { padding-top: 6px !important; }
  .sidebar-chat-only .pulse-panel-body {
    display: none !important;
  }
  .sidebar-chat-only.pulse-shell {
    background: transparent !important;
    backdrop-filter: none !important;
    border: none !important;
    box-shadow: none !important;
    overflow: visible !important;
    pointer-events: none;
  }
  .sidebar-chat-only .pulse-sidebar-tabs-wrap {
    pointer-events: auto;
  }
  .mode-mini.placement-sidebar.pulse-shell {
    animation: pulse-in var(--pulse-motion-data) var(--pulse-ease-out) both;
    backdrop-filter: none;
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    overflow: hidden;
  }
  .mode-mini.placement-right.pulse-shell,
  .mode-mini.placement-bottom.pulse-shell {
    backdrop-filter: none;
    background: transparent;
    border: 0;
    box-shadow: none;
    overflow: hidden;
  }
  .pulse-mini-dock:has(> .pulse-mini-dock-main:hover) {
    background: rgba(42, 36, 64, 0.92);
    border-color: rgba(167, 139, 250, 0.35);
  }
  /* The open button covers the card, so its keyboard ring is the card's; inset, as the mini shell clips outside it. */
  .pulse-mini-dock:has(> .pulse-mini-dock-main:focus-visible) {
    outline: 2px solid rgba(var(--pulse-accent-light-rgb, 196, 181, 253), 0.95);
    outline-offset: -2px;
  }
  .pulse-mini-dock > .pulse-mini-dock-main:focus-visible { outline: none; }
  .pulse-mini-dock .pulse-mini-chip:hover:not(:disabled) {
    background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.2);
    border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.45);
  }
  /* Open Pulse: an outlined chip (the board's), so it never reads as a second filled button. */
  .pulse-mini-dock .pulse-mini-open { background: transparent; border-color: rgba(167, 139, 250, 0.45); color: #ddd6fe; font-size: 11px; font-weight: 700; padding: 4px 8px; }
  .pulse-mini-dock .pulse-mini-icon:hover {
    background: rgba(255, 255, 255, 0.06);
    color: ${theme.textPrimary};
  }
  .pulse-collapsed-pill {
    transition: border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), background var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-interactive) var(--pulse-ease-standard);
  }
  .pulse-collapsed-pill:hover {
    background: rgba(42, 36, 64, 0.96) !important;
    border-color: rgba(167, 139, 250, 0.4) !important;
    transform: translateY(-1px);
  }
  .mode-collapsed.placement-sidebar.pulse-shell {
    animation: none;
    backdrop-filter: none;
    background: transparent;
    border: 0;
    box-shadow: none;
    overflow: visible;
  }
  /* :root carries the tokens to the extension pages that inject this sheet. */
  :host, :root {
    --pulse-motion-fast: 100ms;
    --pulse-motion-interactive: 140ms;
    --pulse-motion-data: 180ms;
    --pulse-motion-exit: 140ms;
    --pulse-motion-draw: 240ms;
    --pulse-ease-out: cubic-bezier(0.2, 0, 0, 1);
    --pulse-ease-standard: cubic-bezier(0.4, 0, 0.2, 1);
    --pulse-ease-in: cubic-bezier(0.4, 0, 1, 1);
    --pulse-ease-settle: linear(0, 0.42 9%, 0.78 20%, 0.97 32%, 1.06 44%, 1.04 56%, 1.01 72%, 1);
    /* Glass islands motion (src/ui/motion/curves.ts holds the same curves for scroll and the chart). */
    --pulse-motion-roll: 420ms;
    --pulse-motion-lock: 280ms;
    --pulse-ease-expo: cubic-bezier(0.16, 1, 0.3, 1);
    --pulse-ease-land: cubic-bezier(0.34, 1.32, 0.64, 1);
  }
  /* One press for every panel button: in at fast ease-out, back at the
     button's own interactive timing. Zero specificity, so a transform:none
     !important (rows, unavailable chips) still wins. */
  @media (prefers-reduced-motion: no-preference) {
    :where(.pulse-shell button) { transition: transform var(--pulse-motion-interactive) var(--pulse-ease-standard); }
    :where(.pulse-shell button:not(:disabled, [aria-disabled="true"], .pulse-games-card-active, .pulse-seven-tv-chip-disabled):active) {
      transform: scale(0.97) !important;
      transition-duration: var(--pulse-motion-fast) !important;
      transition-timing-function: var(--pulse-ease-out) !important;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pulse-chart-overview-path,
    .pulse-chart-detail-path {
      transition: none !important;
    }
  }
  /* Personal backdrop (PulseBanner). Lives here so it ships in shadow.css, not the script. */
  .pulse-personal-panel { isolation: isolate; }
  /* Previews need a containing block for the art layer. The overlay shell already has one:
     relative in the sidebar, fixed in right/bottom placement, which must stay fixed. */
  .pulse-personal-panel:not(.placement-right):not(.placement-bottom) { position: relative; }
  /* A Supporter's panel wallpaper (PulseWallpaper.tsx): a still picture behind the whole panel, Twitch dark theme only.
     Over it every card is a frosted island (G1 Frost), as dark as panelFrost.ts works out (--pulse-frost). */
  /* Dark theme only for now: hidden, the canvas has no size, so nothing draws and no card frosts. */
  /* M5: 120 px taller than the panel (clipped by it), so the picture can scroll an eighth as far as the islands (panelMotion.ts). */
  .pulse-wallpaper { display: none; height: calc(100% + 120px); left: 0; pointer-events: none; position: absolute; top: 0; width: 100%; z-index: -1; }
  :host(:not([data-twitch-theme="light"])) .pulse-wallpaper { display: block; }
  /* Floating, the panel grows with its content: the picture keeps the panel's tallest size, clipped, so it is not redrawn or rearranged. */
  :is(.placement-right, .placement-bottom) > .pulse-wallpaper { height: calc(min(82vh, 760px) + 120px); }
  /* G1: every card in the panel is an island, 10 px apart. Without a wallpaper, solid surfaces
     in 0.2.7's dark, on light Twitch too (L1, 1 Dec). */
  /* The first-run tip is an island too, so it reads over a wallpaper (wallpaper rehaul, 11 Dec). */
  .pulse-personal-panel .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, [data-pulse-first-run]) {
    background: #0d0d12 !important; border: 1px solid #25252f !important; border-radius: 16px !important;
    box-shadow: 0 10px 22px -18px rgb(0 0 0 / .9); gap: 10px !important; margin-bottom: 10px !important; margin-top: 0 !important; padding: 12px !important;
  }
  .pulse-personal-panel .pulse-workspace [data-pulse-section-heading] :is(h2, h3) { font-size: 13px !important; font-weight: 700 !important; letter-spacing: 0 !important; text-transform: none !important; }
  /* The nameplate: header B on its own island. */
  .pulse-personal-panel .pulse-workspace .pulse-personal-banner {
    background: #0d0d12; border: 1px solid #25252f; border-radius: 16px; box-shadow: 0 10px 22px -18px rgb(0 0 0 / .9);
    gap: 3px !important; margin-bottom: 10px !important; padding: 10px 12px 9px !important;
  }
  .pulse-banner-art { border-radius: inherit; }
  :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) {
    background: rgb(16 14 24 / var(--pulse-frost, .74)) !important; border: 1px solid rgb(255 255 255 / .1) !important;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / .09), 0 12px 26px -16px rgb(0 0 0 / .75);
  }
  /* Only a wallpaper needs a blur behind the cards. */
  :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) { -webkit-backdrop-filter: blur(18px) saturate(1.45); backdrop-filter: blur(18px) saturate(1.45); }
  /* Only the viewer's Glass choice uses this neutral light. Solid and custom wallpapers
     keep their own surfaces. No per-card blur on the plain panel. */
  @media (prefers-reduced-transparency: no-preference) {
    :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="dusk"] {
      background: radial-gradient(ellipse 100% 46% at 10% 0%, #38383c, transparent 86%), #101012 !important;
    }
    :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="dusk"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) {
      background: linear-gradient(135deg, rgb(255 255 255 / .055), transparent 58%), rgb(24 24 27 / .84) !important;
      border-color: rgb(255 255 255 / .15) !important;
      box-shadow: inset 0 1px 0 rgb(255 255 255 / .12), 0 6px 18px -12px rgb(0 0 0 / .75);
    }
  }
  /* Keep the Glass choice visible when the OS requests opaque surfaces. */
  @media (prefers-reduced-transparency: reduce) {
    :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="dusk"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) {
      background: #18181b !important;
      border-color: #404044 !important;
      box-shadow: inset 0 1px 0 #343438;
    }
  }
  /* Over the wallpaper the small grey text lifts to the board's #b9b9c8, the grey the frost is worked out for (panelFrost.ts). */
  :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] { --pulse-ink-9090a5: #b9b9c8; }
  /* The small words over the chart lift further: they are 11px and sit on the picture's brightest part as often as not. */
  :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] .pulse-head { --pulse-ink-9090a5: #dedee8; --pulse-ink-a1a1b2: #dedee8; }
  /* The header's time line and its channel link lift the same way; nothing else in #a1a1b2 moves (Aron's ★A, 22 Dec). */
  :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] .pulse-banner-copy > p { --pulse-ink-a1a1b2: #b9b9c8; }
  /* Steady: one shade per wallpaper, the chart island darker. Adapts sets each island's own value inline. */
  :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-frost="steady"] .pulse-workspace .pulse-chart-island { --pulse-frost: var(--pulse-frost-chart, .74); }
  :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] :is(.pulse-sidebar-tabs-wrap, .pulse-action-bar) {
    -webkit-backdrop-filter: blur(14px) saturate(1.3); backdrop-filter: blur(14px) saturate(1.3); background: rgb(12 11 18 / .62);
  }
  /* My Moments sits inside the bar, whose blur is its backdrop root: a deeper frost, no blur of its own. */
  :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] .pulse-mm { background: rgb(16 14 24 / .9); }
  @media (prefers-reduced-transparency: reduce) {
    :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] .pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, [data-pulse-first-run]) { -webkit-backdrop-filter: none; backdrop-filter: none; background: rgb(16 14 24 / .96) !important; }
    :host(:not([data-twitch-theme="light"])) .pulse-personal-panel[data-glass="wallpaper"] :is(.pulse-sidebar-tabs-wrap, .pulse-action-bar) { -webkit-backdrop-filter: none; backdrop-filter: none; background: rgb(11, 11, 15); }
  }
  /* W1 hold to move (usePanelArrange.tsx, PanelArrange.tsx). The bar: Arrange after Discord, the Hub still last and still the one filled button. */
  .pulse-hub-discord:has(+ .pulse-bar-arrange) { margin-right: 0; }
  .pulse-bar-arrange { margin-right: auto; }
  /* ★ P2: the My Moments bookmark comes after Arrange (after Discord without it), pressed while its view is open. */
  :is(.pulse-hub-discord, .pulse-bar-arrange):has(+ .pulse-bar-moments) { margin-right: 0; }
  .pulse-bar-moments { margin-right: auto; }
  .pulse-bar-moments[aria-pressed="true"] { background: rgba(139, 92, 246, 0.16); border-color: rgba(139, 92, 246, 0.45); color: ${theme.accentSoft}; }
  .pulse-bar-moments svg { height: 17px; width: 17px; }
  /* Clip button board (10 Dec): Twitch's own Clip, pressed from the bar. Without the Hub button beside it, it carries its word. */
  .pulse-bar-clip::before { background: currentColor; content: ""; flex: none; height: 17px; -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23000' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='2.2' y='6.6' width='11.6' height='7.2' rx='1.5'/%3E%3Cpath d='M2.2 6.6 13.3 3.7l-.6-2.1L1.6 4.5zM5.2 3.6l1.1 1.9M8.6 2.7l1.1 1.9'/%3E%3C/svg%3E") center / contain no-repeat; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23000' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='2.2' y='6.6' width='11.6' height='7.2' rx='1.5'/%3E%3Cpath d='M2.2 6.6 13.3 3.7l-.6-2.1L1.6 4.5zM5.2 3.6l1.1 1.9M8.6 2.7l1.1 1.9'/%3E%3C/svg%3E") center / contain no-repeat; width: 17px; }
  .pulse-clip-wrap { display: flex; position: relative; }
  .pulse-clip-wrap > .pulse-bar-clip { font-size: 13px; font-weight: 600; gap: 7px; padding: 0 12px; width: auto; }
  /* Beside the Hub button, and at the narrowest sidebars, it is the icon alone; its name stays "Clip the last moment on Twitch". */
  .pulse-clip-wrap:has(+ .pulse-analytics-hub-cta) > .pulse-bar-clip { padding: 0; width: var(--pulse-btn-h); }
  .pulse-clip-wrap:has(+ .pulse-analytics-hub-cta) > .pulse-bar-clip > span { display: none; }
  @container (max-width: 282px) {
    .pulse-clip-wrap > .pulse-bar-clip { padding: 0; width: var(--pulse-btn-h); }
    .pulse-bar-clip > span { display: none; }
  }
  /* Momentsnip above Clip (24 Dec): its own logo hops up once, and again when the link itself is pointed at. The padding keeps the pointer's way to it unbroken. */
  .pulse-snip { align-items: center; animation: pulse-clip-note-in 160ms ease-out; background: #1c1a24; border: 1px solid rgb(255 255 255 / .14); border-radius: 12px; bottom: calc(100% + 8px); box-shadow: 0 10px 24px -10px rgb(0 0 0 / .8); color: #a1a1b2; display: flex; font-size: 11.5px; gap: 10px; line-height: 15px; padding: 8px 14px 8px 8px; position: absolute; right: 0; text-decoration: none; white-space: nowrap; z-index: 4; }
  /* Passing over Clip does not raise it; the keyboard gets it at once. */
  .pulse-clip-wrap:not(:focus-within) > .pulse-snip, .pulse-clip-wrap:not(:focus-within) > .pulse-snip > i { animation-delay: 300ms; animation-fill-mode: both; }
  .pulse-snip:hover > i { animation-delay: 0s !important; }
  .pulse-snip b::after { color: #a1a1b2; content: " ↗"; content: " ↗" / ""; font-weight: 600; }
  .pulse-snip::after { content: ""; height: 10px; inset: 100% 0 auto; position: absolute; }
  .pulse-action-bar:has(.pulse-clip-note:not(:empty)) .pulse-snip { bottom: calc(100% + 48px); }
  .pulse-action-bar:has(.pulse-clip-note:not(:empty)) .pulse-snip::after { height: 50px; }
  .pulse-snip b { color: #fafafc; display: block; font-size: 13px; font-weight: 700; line-height: 17px; }
  .pulse-snip:is(:hover, :focus-visible) { background: #262331; }
  .pulse-snip i { animation: pulse-snip-hop 520ms var(--pulse-ease-expo) both; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 96'%3E%3Crect width='96' height='96' rx='21' fill='%23FF895E'/%3E%3Cpath transform='translate(9 9) scale(.8125)' fill='%23241C21' fill-rule='evenodd' d='M13 34L3 17Q0 7 12 10L38 19L55 6Q63 1 65 12L66 22Q90 24 93 45Q98 68 72 74L74 82Q75 91 62 87L46 78L34 78L21 89Q11 96 12 84L14 73Q2 68 3 54Q3 42 13 34ZM44 44a5 5 0 0 1 10 0v7a5 5 0 0 1-10 0z M64 44a5 5 0 0 1 10 0v7a5 5 0 0 1-10 0z'/%3E%3C/svg%3E") center / contain no-repeat; flex: none; height: 34px; transform-origin: 50% 100%; width: 34px; }
  .pulse-snip:hover i { animation-name: pulse-snip-again; }
  @keyframes pulse-snip-hop { 0% { opacity: 0; transform: translateY(18px) scale(.7, .8); } 45% { opacity: 1; transform: translateY(-5px) rotate(-9deg) scale(1.03, 1.06); } 72% { transform: rotate(5deg) scale(1.04, .95); } 100% { transform: none; } }
  @keyframes pulse-snip-again { 0%, 100% { transform: none; } 35% { transform: translateY(-4px) rotate(-10deg); } 70% { transform: rotate(6deg); } }
  @media (prefers-reduced-motion: reduce) { .pulse-snip, .pulse-snip i, .pulse-snip:hover i { animation: none; } }
  /* Its line, two at most in a narrow panel, just above the bar, in the minute card's note style (3A). */
  .pulse-clip-note { animation: pulse-clip-note-in 160ms ease-out; background: #0b0b0f; bottom: 100%; box-sizing: border-box; color: #a1a1b2; font-size: 11px; font-weight: 600; left: 0; line-height: 14px; margin: 0; padding: 5px 12px; position: absolute; right: 0; text-wrap: pretty; }
  .pulse-clip-note.pulse-note-warn { color: #fdba74; }
  .pulse-clip-note:empty { display: none; }
  @keyframes pulse-clip-note-in { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .pulse-clip-note { animation: none; } }
  .pulse-action-bar.pulse-arranging > :not(.pulse-ar-bar) { display: none !important; }
  .pulse-ar-bar { align-items: center; display: flex; flex: 1; gap: 8px; min-width: 0; }
  .pulse-ar-bar svg { flex: none; height: 14px; width: 14px; }
  .pulse-ar-reset { border-color: transparent; }
  .pulse-ar-done { margin-left: auto; }
  /* A wider font than planned must not push Done out of the bar: "Add to panel" gives way first, with an ellipsis. */
  .pulse-ar-bar > .pulse-ar-add-widget { flex: 0 1 auto; min-width: 0; }
  .pulse-ar-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* "Add to panel", Reset and Done fit from a 316 px sidebar (the bar is the container, inside its padding); narrower,
     down to the narrowest (218 px), the edit bar keeps one row: "Add", Reset without its icon, Done. */
  @container (max-width: 290px) {
    .pulse-ar-bar { gap: 6px; }
    .pulse-ar-bar > button { font-size: 12px; gap: 4px; padding: 0 8px; }
    .pulse-ar-more, .pulse-ar-reset svg { display: none; }
  }
  /* A hold presses the island in slightly. */
  .pulse-workspace .pulse-ar-press { scale: .985; transition: scale 450ms var(--pulse-ease-out); }
  /* Edit mode: the islands shrink a little, can be picked up anywhere, and show their controls. */
  .pulse-workspace[data-arranged="edit"] { padding-bottom: 44px; position: relative; -webkit-user-select: none; user-select: none; }
  .pulse-workspace[data-arranged="edit"] :is(.pulse-chart-island, .pulse-moments-island, .pulse-clips-section, .pulse-past-island, .pulse-x-island) { cursor: grab; position: relative; scale: .965; touch-action: none; transition: scale 220ms var(--pulse-ease-expo); }
  .pulse-workspace[data-arranged="edit"] :is(.pulse-chart-island, .pulse-moments-island, .pulse-clips-section, .pulse-past-island, .pulse-x-island) [data-pulse-section-heading] { padding-right: 58px; }
  /* As on the board: the arrows take the top right, so the chart's Spikes and Expand and the My Moments link step aside while islands are inert. */
  .pulse-workspace[data-arranged="edit"] .pulse-chart-island [data-chart-toolbar] { padding-right: 60px; }
  .pulse-workspace[data-arranged="edit"] :is(.pulse-chart-island .pulse-chart-actions, .pulse-moments-island .pulse-my-moments-link, .pulse-clips-section .pulse-clips-controls) { display: none; }
  .pulse-ar-ctl { display: contents; }
  .pulse-ar-rm { align-items: center; animation: pulse-ar-badge 240ms var(--pulse-ease-land) both; animation-delay: calc(var(--pulse-ar-i, 0) * 30ms); background: #2a2833; border: 1px solid rgb(255 255 255 / .25); border-radius: 50%; box-shadow: 0 2px 6px -2px rgb(0 0 0 / .6); color: #fff; cursor: pointer; display: flex; height: 24px; justify-content: center; left: -8px; padding: 0; position: absolute; top: -8px; width: 24px; z-index: 3; }
  .pulse-ar-rm:hover { background: #3a3745; }
  /* Each control takes presses a little past its edge, so it stays at least 24 px after edit mode's .965 shrink. */
  .pulse-ar-rm::before, .pulse-ar-mv button::before { content: ""; inset: -3px; position: absolute; }
  .pulse-ar-mv button::before { inset: -3px 0; }
  .pulse-ar-mv { display: flex; gap: 2px; position: absolute; right: 6px; top: 6px; z-index: 3; }
  .pulse-ar-mv button { background: rgb(20 18 28 / .85); border: 1px solid rgb(255 255 255 / .16); border-radius: 7px; color: #b9b9c8; cursor: pointer; display: grid; height: 24px; padding: 0; place-items: center; position: relative; width: 26px; }
  .pulse-ar-mv button:hover:not(:disabled) { color: #fff; }
  .pulse-ar-mv button:disabled { cursor: default; opacity: .35; }
  @keyframes pulse-ar-badge { from { opacity: 0; scale: .2; } to { opacity: 1; scale: 1; } }
  /* The island being dragged follows the pointer, lifted; its place in the column waits as a dashed outline. */
  .pulse-workspace .pulse-ar-ghost.pulse-ar-ghost.pulse-ar-ghost.pulse-ar-ghost.pulse-ar-ghost.pulse-ar-ghost { --pulse-frost: .9; box-shadow: inset 0 1px 0 rgb(255 255 255 / .12), 0 28px 44px -18px rgb(0 0 0 / .85), 0 6px 14px -8px rgb(0 0 0 / .6) !important; cursor: grabbing; margin: 0 !important; pointer-events: none; position: absolute !important; scale: 1.04; transition: none; z-index: 30; }
  :is(.pulse-ar-ghost, .pulse-ar-copy) :is(.pulse-ar-rm, .pulse-ar-mv) { display: none !important; }
  .pulse-workspace .pulse-ar-slot.pulse-ar-slot.pulse-ar-slot.pulse-ar-slot.pulse-ar-slot.pulse-ar-slot { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; background: transparent !important; border: 1.5px dashed rgb(196 181 253 / .45) !important; box-shadow: none !important; }
  .pulse-workspace .pulse-ar-slot > * { visibility: hidden; }
  /* The hint, then Undo, just above the bar. */
  .pulse-ar-pill { align-items: center; background: rgb(20 18 28 / .86); border: 1px solid rgb(255 255 255 / .14); border-radius: 999px; bottom: 62px; box-shadow: 0 6px 16px -8px rgb(0 0 0 / .7); color: ${theme.textPrimary}; display: flex; font-size: 12px; left: 50%; opacity: 0; padding: 6px 11px; pointer-events: none; position: absolute; transition: opacity 200ms var(--pulse-ease-out); translate: -50% 0; white-space: nowrap; z-index: 28; }
  .pulse-ar-pill[data-on] { opacity: 1; }
  .pulse-ar-pill[data-on]:has(.pulse-ar-undo) { pointer-events: auto; }
  .pulse-ar-undo { background: none; border: 1px solid rgb(196 181 253 / .45); border-radius: 999px; color: ${theme.accentSoft}; cursor: pointer; font: inherit; font-weight: 600; height: 24px; margin-left: 8px; padding: 0 9px; }
  .pulse-ar-undo:hover { background: rgb(139 92 246 / .14); }
  .pulse-ar-live { clip: rect(0 0 0 0); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
  /* Add to panel (★1B): a sheet from the bottom of the panel, the top's widgets (Top strip) above the cards. */
  .pulse-ar-scrim { animation: pulse-ar-fade 220ms var(--pulse-ease-out) both; background: rgb(4 4 8 / .42); inset: 0; position: absolute; z-index: 40; }
  .pulse-ar-sheet { -webkit-backdrop-filter: blur(22px) saturate(1.4); backdrop-filter: blur(22px) saturate(1.4); background: rgb(18 16 27 / .86); border: 1px solid rgb(255 255 255 / .12); border-bottom: 0; border-radius: 18px 18px 0 0; bottom: 0; box-shadow: 0 -18px 40px -20px rgb(0 0 0 / .8); color: ${theme.textPrimary}; display: grid; grid-template-rows: auto minmax(0, 1fr); left: 0; max-height: 78%; position: absolute; right: 0; z-index: 41; }
  .pulse-ar-sheet-h { align-items: center; display: flex; gap: 8px; padding: 16px 12px 8px; position: relative; }
  .pulse-ar-sheet-h::before { background: rgb(255 255 255 / .2); border-radius: 2px; content: ""; height: 4px; left: 50%; margin-left: -18px; position: absolute; top: 6px; width: 36px; }
  .pulse-ar-sheet-h h2 { font: inherit; font-size: 14px; font-weight: 700; margin: 0; }
  .pulse-ar-close { --pulse-btn-h: 30px; border-color: transparent; margin-left: auto; }
  .pulse-ar-sheet-g { align-content: start; display: grid; gap: 8px; grid-template-columns: 1fr 1fr; overflow-y: auto; padding: 2px 10px 14px; scrollbar-width: none; }
  .pulse-ar-sheet-g::-webkit-scrollbar { display: none; }
  .pulse-ar-shelf { align-items: baseline; display: flex; font-size: 12px; font-weight: 700; gap: 6px; grid-column: 1 / -1; margin: 6px 2px 0; }
  .pulse-ar-shelf span { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 600; }
  .pulse-ar-strip { grid-column: 1 / -1; min-width: 0; }
  .pulse-ar-strip .pulse-top-gal { margin: 0; }
  /* Without the top's widgets (not live), the shelf goes. */
  .pulse-ar-shelf:has(+ .pulse-ar-strip:empty), .pulse-ar-strip:empty { display: none; }
  .pulse-ar-card { align-content: start; background: rgb(255 255 255 / .04); border: 1px solid rgb(255 255 255 / .1); border-radius: 12px; display: grid; font-size: 12px; gap: 4px; min-width: 0; padding: 10px; }
  .pulse-ar-card:hover { border-color: rgb(196 181 253 / .32); }
  .pulse-ar-card[data-on-panel] > .pulse-ar-prev { opacity: .55; }
  .pulse-ar-card b { font-size: 12.5px; font-weight: 700; }
  .pulse-ar-card > span { color: ${theme.textMuted}; font-size: 11.5px; }
  .pulse-ar-prev { background: rgb(0 0 0 / .28); border-radius: 8px; height: 74px; margin-bottom: 4px; overflow: hidden; pointer-events: none; }
  .pulse-ar-copy { margin: 0 !important; scale: .41; transform-origin: 0 0; }
  .pulse-ar-foot { align-items: center; display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
  /* ★P1: a card whose island isn't drawn shows a sketch of it, in its own shapes and colours, with no figures. */
  .pulse-ar-sk { align-content: center; display: grid; gap: 6px; padding: 8px 12px; }
  .pulse-ar-sk i { display: block; }
  /* Round 2 (11 Dec): Versus usual's two bars with the usual's tick, Chat range's histogram with this minute's line,
     Rising emotes' rows with a spark and a green gain. */
  .pulse-ar-sk[data-k="follows"] { gap: 8px; grid-template-columns: repeat(5, 22px); place-content: center; }
  .pulse-ar-sk[data-k="follows"] i { background: rgb(255 255 255 / .16); border-radius: 50%; height: 22px; }
  .pulse-ar-sk[data-k="usual"] { gap: 16px; padding: 8px 20px; }
  .pulse-ar-sk[data-k="usual"] i { --c: #22d3ee; --p: 69%; background: linear-gradient(var(--c) 0 0) 0 / var(--p) 100% no-repeat, #1b1b24; border-radius: 4px; height: 8px; position: relative; }
  .pulse-ar-sk[data-k="usual"] i + i { --c: #a78bfa; --p: 35%; }
  .pulse-ar-sk[data-k="usual"] i::after { background: #fafafc; border-radius: 1px; bottom: -3px; content: ""; left: calc(50% - 1px); position: absolute; top: -3px; width: 2px; }
  .pulse-ar-sk[data-k="range"] { place-content: center; }
  .pulse-ar-sk[data-k="range"] i { align-self: end; background: repeating-linear-gradient(90deg, rgb(167 139 250 / .38) 0 7px, #0000 0 10px); clip-path: polygon(0 100%, 0 70%, 12% 30%, 24% 0, 36% 28%, 52% 62%, 70% 86%, 100% 96%, 100% 100%); grid-area: 1 / 1; height: 46px; width: 150px; }
  .pulse-ar-sk[data-k="range"] i + i { background: #fafafc; clip-path: none; height: 54px; justify-self: start; margin-left: 24px; width: 2px; }
  .pulse-ar-sk[data-k="last"] i { background: rgb(255 255 255 / .32); border-radius: 3px; height: 8px; width: 70%; }
  .pulse-ar-sk[data-k="last"] i + i { background: #34d399; width: 88%; }
  .pulse-ar-sk[data-k="rising"] i { align-items: center; background: linear-gradient(rgb(255 255 255 / .16) 0 0) 20px 50% / 32% 5px no-repeat, url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 12'%3E%3Cpath d='M1 10C12 10 18 9 24 7S31 3 33 3' fill='none' stroke='%238a8a9c' stroke-width='1.5'/%3E%3Ccircle cx='33' cy='3' r='1.8' fill='%2334d399'/%3E%3C/svg%3E") right 28px top 50% / 36px 12px no-repeat; display: flex; height: 14px; }
  .pulse-ar-sk[data-k="rising"] i::before { background: rgb(255 255 255 / .2); border-radius: 3px; content: ""; height: 12px; width: 12px; }
  .pulse-ar-sk[data-k="rising"] i::after { background: #34d399; border-radius: 3px; content: ""; height: 8px; margin-left: auto; width: 18px; }
  .pulse-ar-sk[data-k="calendar"] { gap: 3px; grid-template-columns: repeat(7, 1fr); }
  .pulse-ar-sk[data-k="calendar"] i { background: rgb(255 255 255 / .05); border-radius: 2px; height: 9px; }
  .pulse-ar-sk[data-k="calendar"] i:nth-child(3n + 2) { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .6); }
  .pulse-ar-add { --pulse-btn-h: 28px; font-size: 12px; gap: 5px; margin-left: auto; padding: 0 10px; }
  .pulse-ar-add svg { height: 12px; width: 12px; }
  .pulse-ar-tag { border: 1px solid rgb(255 255 255 / .16); border-radius: 999px; color: ${theme.textMuted}; font-size: 10.5px; font-weight: 600; justify-self: start; padding: 1px 7px; }
  @keyframes pulse-ar-fade { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) {
    .pulse-workspace .pulse-ar-press, .pulse-workspace[data-arranged="edit"] :is(.pulse-chart-island, .pulse-moments-island, .pulse-clips-section, .pulse-past-island, .pulse-x-island), .pulse-ar-pill { transition: none !important; }
    .pulse-workspace .pulse-ar-press, .pulse-workspace .pulse-ar-ghost { scale: none !important; }
    .pulse-ar-rm, .pulse-ar-scrim { animation: none !important; }
  }
  /* The backdrop draws behind the header only, never the rest of the panel. */
  .pulse-personal-banner { background: transparent; container-type: inline-size; isolation: isolate; position: relative; }
  .pulse-banner-art { position: absolute; inset: 0; z-index: -1; pointer-events: none; overflow: hidden; container-type: size; }
  /* Afterglow: a line of light along the header's foot; without WebGL2, a plain line. */
  .pulse-afterglow { display: block; height: 100%; width: 100%; }
  .pulse-afterglow[data-plain] { background: linear-gradient(90deg, transparent, var(--pulse-paint-base, ${theme.accentSoft}) 18% 82%, transparent) left bottom 6px / 100% 1px no-repeat; opacity: .6; }
  /* A spike's light rises behind the header text; a halo keeps the small lines readable. */
  .pulse-personal-banner:has(> .pulse-banner-art:not([data-mode="off"])) p { text-shadow: 0 0 2px ${theme.bgCanvas}, 0 0 7px ${theme.bgCanvas}; }
  .pulse-banner-copy { min-width: 0; overflow-wrap: anywhere; }
  /* A Supporter's spike emote celebrating, once per spike, with the spike demo's motion (2026-11-23). */
  .pulse-spike-fx { container-type: size; inset: 0; overflow: hidden; pointer-events: none; position: absolute; z-index: -1; }
  .pulse-spike-fx img { display: block; object-fit: contain; position: absolute; }
  .pulse-spike-fx[data-kind="rain"] img { animation: pulse-spike-fall var(--d) cubic-bezier(.4, 0, .9, .6) var(--delay) both; height: 22px; left: calc(var(--x) * (100% - 22px)); top: -30px; width: 22px; }
  .pulse-spike-fx[data-kind="burst"] img { animation: pulse-spike-burst 1.1s cubic-bezier(.2, .7, .3, 1) var(--delay) both; height: 22px; left: 11px; top: calc(50% - 11px); width: 22px; }
  .pulse-spike-fx:is([data-kind="glow"], [data-kind="still"]) img { animation: pulse-spike-glow 1.9s ease-out both; filter: drop-shadow(0 0 10px var(--pulse-paint-base, ${theme.accentSoft})); height: min(52px, 90cqh); right: 18px; top: 50%; translate: 0 -50%; width: min(52px, 90cqh); }
  .pulse-spike-fx[data-kind="still"] img { animation: pulse-spike-still 2s linear both; filter: none; }
  @keyframes pulse-spike-fall { 85% { opacity: 1; } to { opacity: 0; transform: translate(var(--dx), calc(100cqh + 40px)) rotate(var(--rot)); } }
  @keyframes pulse-spike-burst { from { opacity: 0; transform: translate(0, 0) scale(.4); } 15%, 70% { opacity: 1; } to { opacity: 0; transform: translate(var(--bx), var(--by)) scale(1); } }
  @keyframes pulse-spike-glow { from { opacity: 0; scale: .82; } 18% { opacity: 1; scale: 1; } 70% { opacity: 1; } to { opacity: 0; } }
  @keyframes pulse-spike-still { from, to { opacity: 0; } 10%, 85% { opacity: 1; } }
  /* ---- The top of the live panel (content/top-slot.js, src/ui/topSlot/): the emote tube, or the widgets picked in its place ---- */
  .pulse-top-slot { container-type: inline-size; flex: 1 0 100%; margin-top: 6px; min-height: 36px; min-width: 0; }
  .pulse-top-slot:has(.pulse-tube[style*="display: none"]):not(:has(.pulse-next)) { display: none; }
  .pulse-top-box { border-radius: 10px; position: relative; }
  .pulse-tube { background: ${tone('#0d0d12')}; border: 1px solid ${tone('#23232c')}; border-radius: 10px; box-sizing: border-box; height: 36px; overflow: hidden; position: relative; transition: border-color 200ms var(--pulse-ease-out); }
  .pulse-tube::before { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .17); content: ""; inset: 0; opacity: 0; pointer-events: none; position: absolute; transition: opacity 200ms var(--pulse-ease-out); }
  .pulse-tube[data-spike]::before { opacity: 1; }
  .pulse-tube[data-spike] { border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), .4); }
  .pulse-tube-track { -webkit-mask-image: linear-gradient(90deg, transparent, #000 14px, #000 calc(100% - 14px), transparent); inset: 0; mask-image: linear-gradient(90deg, transparent, #000 14px, #000 calc(100% - 14px), transparent); position: absolute; }
  .pulse-tube-fl { border-radius: 4px; display: flex; left: 0; position: absolute; top: 0; will-change: translate; }
  .pulse-tube-lead { outline: 1.5px solid ${theme.accentSoft}; outline-offset: 1px; }
  .pulse-tube-lab { align-items: center; background: linear-gradient(90deg, ${tone('#211a36')} calc(100% - 20px), transparent); bottom: 0; color: ${theme.accentInk}; display: flex; font-size: 12px; font-weight: 700; left: 0; opacity: 0; padding: 0 22px 0 10px; pointer-events: none; position: absolute; top: 0; transition: opacity 200ms var(--pulse-ease-out); white-space: nowrap; z-index: 2; }
  .pulse-tube[data-spike] .pulse-tube-lab:not(:empty) { opacity: 1; }
  /* A still row keeps only the spike's tint and its violet label at the right; the moving tube's label would cover its first faces. */
  .pulse-tube:has(.pulse-tube-row) .pulse-tube-lab { display: none; }
  .pulse-tube-row { align-items: center; display: flex; gap: 8px; inset: 0; padding: 0 10px; position: absolute; }
  .pulse-tube-row canvas { display: block; flex: none; }
  .pulse-tube-rlab { color: ${theme.textMuted}; font-size: 11.5px; font-variant-numeric: tabular-nums; font-weight: 600; margin-left: auto; padding-left: 6px; white-space: nowrap; }
  .pulse-tube[data-spike] .pulse-tube-rlab { color: ${theme.accentInk}; }
  .pulse-tube-in { animation: pulse-tube-in 200ms var(--pulse-ease-out); }
  @keyframes pulse-tube-in { from { opacity: 0; } }
  .pulse-tube-tip { background: ${theme.panel}; border: 1px solid ${theme.border}; border-radius: 6px; bottom: calc(100% + 4px); box-shadow: 0 6px 16px rgb(0 0 0 / .45); color: ${theme.textPrimary}; font-size: 12px; font-weight: 600; line-height: 1.5; padding: 2px 8px; pointer-events: none; position: absolute; translate: -50% 0; white-space: nowrap; z-index: 5; }
  .pulse-top-face { align-items: center; color: ${theme.textPrimary}; display: flex; font-size: 12px; gap: 8px; inset: 0; min-width: 0; padding: 0 10px; position: absolute; }
  .pulse-top-two { gap: 0; padding: 0; }
  .pulse-top-half { align-items: center; display: flex; flex: 1 1 0; gap: 6px; height: 100%; min-width: 0; padding: 0 10px; }
  .pulse-top-half + .pulse-top-half { border-left: 1px solid ${tone('#25252f')}; }
  .pulse-top-big { font-size: 15px; font-variant-numeric: tabular-nums; font-weight: 700; white-space: nowrap; }
  .pulse-top-name { font-size: 13px; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pulse-top-mut, .pulse-top-link { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-top-end { margin-left: auto; }
  /* Latest spike: the time, the age and Jump stay whole; only an emote name too wide for its room shortens, with "…". */
  .pulse-top-fix { flex: none; }
  .pulse-top-note { align-items: center; display: flex; min-width: 0; overflow: hidden; white-space: nowrap; }
  .pulse-top-face .pulse-top-note { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 600; }
  .pulse-top-rest { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: pre; }
  .pulse-top-face svg { flex: none; }
  .pulse-top-art { border-radius: 3px; display: block; flex: none; height: 24px; object-fit: cover; width: 18px; }
  .pulse-top-pair { align-items: center; display: inline-flex; flex: none; gap: 4px; }
  .pulse-top-pair b { font-variant-numeric: tabular-nums; font-weight: 700; }
  .pulse-top-emote { display: inline-flex; flex: none; }
  .pulse-top-emote canvas { display: block; }
  /* Top emote now's moving picture (the only emote picture that arrives with pulse-animate-in): drawn whole
     in its still frame's box (square until it loads, 0.5 to 3 wide), which it hides. */
  .pulse-top-emote.pulse-animate-in { background: center / contain no-repeat; }
  .pulse-top-emote.pulse-animate-in canvas { opacity: 0; }
  .pulse-top-swap { animation: pulse-swap-fade var(--pulse-motion-data) var(--pulse-ease-out) both; }
  .pulse-top-trend { font-size: 11px; font-weight: 900; }
  .pulse-top-trend[data-trend="up"] { color: ${ink('#34d399')}; }
  .pulse-top-trend[data-trend="down"] { color: ${ink('#f87171')}; }
  .pulse-top-link { background: none; border: 0; color: ${theme.accentSoft}; cursor: pointer; flex: none; font-family: inherit; padding: 0; }
  .pulse-top-link:hover { color: ${theme.accentInk}; }
  .pulse-top-add { align-items: center; border: 1px dashed ${theme.border}; border-radius: 8px; color: ${theme.textMuted}; display: inline-flex; font-size: 12px; font-weight: 600; height: 26px; padding: 0 8px; white-space: nowrap; }
  .pulse-top-glyph[data-kind="peak"] { color: ${ink('#22d3ee')}; }
  .pulse-top-glyph[data-kind="spike"] { color: ${theme.accentSoft}; }
  .pulse-top-gm { align-items: center; display: inline-flex; flex: none; font-variant-numeric: tabular-nums; font-weight: 700; gap: 5px; }
  .pulse-top-gm .pulse-top-art { height: 19px; width: 14px; }
  /* Games (★T1): the game on now, then up to two earlier ones at the right end, newest first. */
  .pulse-top-was { align-items: center; display: flex; flex: none; gap: 8px; }
  /* Top emotes' Now | So far switch (★T1). */
  .pulse-top-seg { background: rgba(255, 255, 255, .06); border-radius: 8px; display: inline-flex; flex: none; padding: 2px; }
  .pulse-top-seg > * { background: none; border: 0; border-radius: 6px; color: ${theme.textMuted}; font: inherit; font-size: 11px; font-weight: 600; line-height: 16px; padding: 2px 8px; }
  .pulse-top-seg button { cursor: pointer; }
  .pulse-top-seg button:hover { color: ${theme.textPrimary}; }
  .pulse-top-seg > :is([aria-pressed="true"], [data-on]) { background: rgba(255, 255, 255, .1); color: ${theme.textPrimary}; }
  .pulse-top-seg button:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: -1px; }
  /* Edit mode (★G1): the nameplate is ringed, Change top sits on its title line, and the top opens a gallery of one size of widgets under it. */
  .pulse-workspace[data-arranged="edit"] .pulse-personal-banner:has(.pulse-top[data-editing]) { box-shadow: inset 0 0 0 1px rgba(var(--pulse-accent-rgb, 139, 92, 246), .5), 0 10px 22px -18px rgb(0 0 0 / .9); }
  .pulse-personal-banner:has(.pulse-top-chg) .pulse-banner-copy > :first-child { padding-right: 112px; }
  .pulse-top-chg { --pulse-btn-h: 24px; border-radius: 8px; font-size: 12px; gap: 5px; padding: 0 8px 0 9px; position: absolute; right: 12px; top: 9px; z-index: 2; }
  .pulse-top-chg svg { transition: rotate 160ms var(--pulse-ease-out); }
  .pulse-top-chg[aria-expanded="true"] svg { rotate: 180deg; }
  /* Keep the status beside the title at the normal sidebar width. */
  .pulse-quiet-btn.pulse-news-chip { --pulse-btn-h: 24px; color: #e6dbff; background: #30234e; border: 1px solid #7856bc; border-radius: 14px; padding: 0 4px; font-size: 12px; }
  .pulse-quiet-btn.pulse-news-chip:hover { background: #483770; }
  .pulse-sup-chip { --pulse-btn-h: 26px; font-size: 12px; font-weight: 600; gap: 4px; padding: 0 3px; position: absolute; right: 9px; top: 9px; z-index: 2; }
  .pulse-quiet-btn.pulse-sup-chip { border-color: transparent; color: ${theme.textSecondary}; }
  .pulse-sup-chip .pulse-mark { width: 16px; height: 16px; }
  /* At the smallest widths put Supporter alongside the wrapped status.
     A second unlabeled copy of the logo looked like a decoration. */
  @container (max-width: 245px) {
    .pulse-quiet-btn.pulse-sup-chip { top: 34px; }
    .pulse-personal-banner:has(> .pulse-sup-chip) .pulse-banner-copy.pulse-header-main-sidebar > :first-child { padding-right: 0; }
    .pulse-banner-copy.pulse-header-main-sidebar h2 { flex-basis: 100%; }
    .pulse-banner-copy.pulse-header-main-sidebar .pulse-brand-link { flex: 0 0 calc(100% + 30px); }
    .pulse-banner-copy.pulse-header-main-sidebar :is(h2, .pulse-brand-link) + span { margin-left: -24px; }
  }
  @container (max-width: 220px) {
    .pulse-top-two .pulse-top-half { gap: 3px; padding: 0 5px; }
    .pulse-top-half .pulse-top-mut { font-size: 11px; }
    .pulse-top-two .pulse-top-half > .pulse-top-mut { line-height: 1.1; white-space: normal; }
    .pulse-top-two .pulse-top-half:has(> .pulse-top-mut:not(.pulse-top-rate)) > svg { display: none; }
    .pulse-top-two .pulse-top-half .pulse-top-big { font-size: 13px; }
    .pulse-top-two .pulse-top-half > .pulse-top-fit { height: auto; max-height: 30px; }
    .pulse-top-two .pulse-top-half > .pulse-top-fit .pulse-top-name { display: none; }
    .pulse-top-two .pulse-top-half > .pulse-top-fit .pulse-top-fix { white-space: normal; line-height: 1.1; flex-shrink: 1; }
  }
  .pulse-personal-banner:has(> .pulse-sup-chip) .pulse-banner-copy > :first-child { padding-right: 86px; }
  /* Where Mini and Hide hold the title line's right end, Change top sits above the top instead. */
  .pulse-personal-banner:has(> .pulse-header-actions:not([style*="none"])) .pulse-banner-copy > :first-child { padding-right: 0; }
  .pulse-personal-banner:has(> .pulse-header-actions:not([style*="none"])) :is(.pulse-top-chg, .pulse-sup-chip) { display: flex; margin: 0 0 6px auto; position: static; width: fit-content; }
  .pulse-top-box[role="button"] { cursor: pointer; }
  .pulse-top-box[role="button"] :is(.pulse-tube, .pulse-ac) { border-color: rgba(var(--pulse-accent-rgb, 139, 92, 246), .55); }
  .pulse-top-box[role="button"]:hover :is(.pulse-tube, .pulse-ac) { border-color: ${theme.accentSoft}; }
  .pulse-top-half[role="button"] { cursor: pointer; position: relative; }
  .pulse-top-half[data-at]::after { border: 1.5px dashed rgba(var(--pulse-accent-rgb, 139, 92, 246), .75); border-radius: 7px; content: ""; inset: 3px; pointer-events: none; position: absolute; }
  :is(.pulse-top-box, .pulse-top-tile):focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-top-half:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: -2px; }
  .pulse-top-gal { animation: pulse-top-in 160ms var(--pulse-ease-out); display: grid; gap: 6px; margin: 10px -6px 0; }
  @keyframes pulse-top-in { from { opacity: 0; translate: 0 -4px; } }
  .pulse-top-gtop { align-items: center; display: flex; gap: 8px; justify-content: space-between; margin: 0 4px 2px; }
  .pulse-top-gtop > span { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 600; white-space: nowrap; }
  .pulse-top-grid { display: grid; gap: 6px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pulse-top-tile { background: ${tone('#121218')}; border: 1px solid ${tone('#2c2c36')}; border-radius: 10px; color: ${theme.textPrimary}; cursor: pointer; display: grid; font: inherit; gap: 5px; min-width: 0; padding: 6px; text-align: left; }
  .pulse-top-tile:hover { border-color: ${tone('#4a4a5c')}; }
  .pulse-top-tile[aria-pressed="true"] { border-color: ${theme.accentSoft}; box-shadow: inset 0 0 0 1px ${theme.accentSoft}; }
  .pulse-top-gn { align-items: center; display: flex; gap: 6px; min-width: 0; }
  .pulse-top-gn b { flex: 1 1 auto; font-size: 12px; font-weight: 700; min-width: 0; white-space: nowrap; }
  .pulse-top-tag { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .2); border-radius: 99px; color: ${theme.accentInk}; flex: none; font-size: 11px; font-weight: 700; line-height: 16px; padding: 1px 7px; }
  .pulse-top-tile:hover .pulse-top-tag::before { content: "Remove"; }
  .pulse-top-tile:hover .pulse-top-tag span { display: none; }
  .pulse-top-mf { align-content: center; background: ${tone('#0d0d12')}; border: 1px solid ${tone('#23232c')}; border-radius: 7px; display: grid; gap: 1px; line-height: 1.35; min-height: 42px; min-width: 0; overflow: hidden; padding: 4px 6px; }
  .pulse-top-l1 { align-items: center; display: flex; font-size: 13px; font-variant-numeric: tabular-nums; font-weight: 700; gap: 5px; min-width: 0; overflow: hidden; white-space: nowrap; }
  .pulse-top-l1 svg { flex: none; height: 12px; width: 12px; }
  .pulse-top-l1 .pulse-top-art { border-radius: 2px; height: 15px; width: 11px; }
  .pulse-top-l2 { color: ${theme.textMuted}; font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-top-nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pulse-top-l1 .pulse-top-nm { font-size: 12px; }
  /* The spike's age is never cut: past ten letters the name is left out, and a wide one shortens before the age. */
  .pulse-top-note .pulse-top-fix { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pulse-top-note .pulse-top-rest { flex: none; }
  /* ★3B: words that don't fit leave whole, never with "…": each wraps to a line out of sight.
     Top emote now keeps its count and lets the name go. */
  .pulse-top-fit { align-items: center; display: flex; flex: 0 1 auto; flex-wrap: wrap; height: 20px; min-width: 0; overflow: hidden; }
  .pulse-top-fit > * { flex: none; line-height: 20px; }
  .pulse-top-fit:has(> .pulse-top-name) { align-content: flex-end; column-gap: 8px; flex-wrap: wrap-reverse; }
  /* Chat right now keeps the number and "/min", then the trace of its last 30 s (3 s a bar, at the row's end);
     on a short row "· 30 s" leaves first, then the trace's oldest bars. Hidden text keeps "last 30 s" for screen readers. */
  .pulse-top-rate { align-items: center; display: flex; flex: 1 1 auto; }
  .pulse-top-rate > :first-child { flex: none; }
  .pulse-top-rate .pulse-top-fit { flex-shrink: 10000; margin-right: 6px; }
  .pulse-top-rate .pulse-top-fit::before { content: ""; height: 20px; }
  .pulse-top-trace { align-items: flex-end; display: flex; flex: 0 1 29px; gap: 1px; height: 14px; justify-content: flex-end; margin-left: auto; min-width: 0; overflow: hidden; }
  .pulse-top-trace i { background: ${theme.accentSoft}; border-radius: 1px; flex: none; opacity: .75; width: 2px; }
  .pulse-top-trace i[style] { min-height: 1px; }
  .pulse-top-motion { align-items: center; color: ${theme.textSecondary}; display: flex; font-size: 12px; font-weight: 600; gap: 8px; justify-content: space-between; margin-top: 8px; }
  /* Across Twitch (★T1, content/streamers.js): Following | This game | Busiest, a figure on the right, up to three channels. Following's card opens under it. */
  .pulse-ac { background: ${tone('#0d0d12')}; border: 1px solid ${tone('#23232c')}; border-radius: 10px; box-sizing: border-box; padding: 6px 10px 4px; transition: border-color 200ms var(--pulse-ease-out); }
  .pulse-ac-h { align-items: center; display: flex; gap: 6px; margin: 0 0 2px -4px; }
  .pulse-ac-tabs { display: flex; gap: 2px; }
  .pulse-ac-tab { background: none; border: 0; border-radius: 7px; color: ${theme.textMuted}; font: inherit; font-size: 11.5px; font-weight: 600; line-height: 1; padding: 6px 8px; white-space: nowrap; }
  button.pulse-ac-tab { cursor: pointer; }
  button.pulse-ac-tab:hover { color: ${theme.textPrimary}; }
  .pulse-ac-tab:is([aria-selected="true"], [data-on]) { background: rgba(255, 255, 255, .08); color: ${theme.textPrimary}; }
  .pulse-ac-r { color: ${theme.textMuted}; font-size: 11px; font-weight: 500; margin-left: auto; white-space: nowrap; }
  .pulse-ac-r-btn, .pulse-ac-add { background: none; border: 0; border-radius: 4px; color: inherit; cursor: pointer; font: inherit; padding: 0; }
  .pulse-ac-r-btn:hover { color: ${theme.textPrimary}; }
  .pulse-ac-add b { color: ${theme.accentSoft}; font-weight: 600; }
  .pulse-ac-add:hover b { color: ${theme.accentInk}; }
  :is(.pulse-ac-tab, .pulse-ac-r-btn, .pulse-ac-add, .pulse-ac-nm):focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 1px; }
  .pulse-ac-row { align-items: center; display: grid; gap: 9px; grid-template-columns: 26px minmax(0, 1fr) auto; padding: 5px 0; }
  .pulse-ac-w { display: grid; min-width: 0; }
  .pulse-ac-nm { color: ${theme.textPrimary}; font-size: 12px; font-weight: 600; justify-self: start; max-width: 100%; overflow: hidden; text-decoration: none; text-overflow: ellipsis; white-space: nowrap; }
  a.pulse-ac-nm:hover { text-decoration: underline; }
  .pulse-ac-s { color: ${theme.textMuted}; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-ac-v { color: ${theme.textPrimary}; font-size: 11.5px; font-variant-numeric: tabular-nums; font-weight: 600; text-align: right; white-space: nowrap; }
  .pulse-ac-v small { color: ${theme.textMuted}; display: block; font-size: 11px; font-weight: 500; }
  .pulse-ac-e { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 600; padding: 6px 0 5px; }
  /* Following's card, under Across Twitch (Your streamers, ★S2 with ★L1). */
  .pulse-st-f { background: ${tone('#2a2a35')}; border-radius: 50%; box-sizing: border-box; color: ${theme.textPrimary}; display: grid; flex: none; font-size: 11px; font-weight: 700; height: 26px; place-items: center; width: 26px; }
  .pulse-st-card { animation: pulse-top-in 160ms var(--pulse-ease-out); background: ${theme.bg}; border: 1px solid ${tone('#2c2c36')}; border-radius: 12px; box-shadow: 0 14px 36px rgb(0 0 0 / .5); margin-top: 8px; overflow: hidden; }
  .pulse-st-card:focus { outline: none; }
  .pulse-st-h { align-items: baseline; display: flex; font-size: 13px; font-weight: 700; gap: 6px; padding: 10px 12px 8px; }
  .pulse-st-h span { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 600; }
  .pulse-st-row { align-items: center; border-top: 1px solid rgba(255, 255, 255, .06); display: grid; gap: 10px; grid-template-columns: 28px minmax(0, 1fr) auto; padding: 7px 12px; position: relative; }
  .pulse-st-row .pulse-st-f { height: 28px; width: 28px; }
  .pulse-st-who { display: grid; min-width: 0; }
  .pulse-st-nm { color: ${theme.textPrimary}; font-size: 13px; font-weight: 600; overflow: hidden; text-decoration: none; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-st-nm::after { content: ""; inset: 0; position: absolute; }
  .pulse-st-nm:focus-visible { outline: none; }
  .pulse-st-nm:focus-visible::after { border-radius: 4px; outline: 2px solid ${theme.accentSoft}; outline-offset: -2px; }
  .pulse-st-sub { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-st-r { color: ${theme.textPrimary}; display: grid; font-size: 12px; font-variant-numeric: tabular-nums; font-weight: 600; justify-items: end; position: relative; }
  .pulse-st-r .pulse-top-tag { margin-top: 3px; }
  a.pulse-top-tag { text-decoration: none; }
  .pulse-st-chip { position: relative; z-index: 1; }
  .pulse-st-rm, .pulse-st-add { background: none; border: 0; color: ${theme.accentSoft}; cursor: pointer; font: inherit; font-size: 12px; font-weight: 600; padding: 0; }
  .pulse-st-rm { opacity: 0; position: absolute; right: 0; top: 0; z-index: 1; }
  .pulse-st-row:is(:hover, :focus-within) .pulse-st-rm { opacity: 1; }
  .pulse-st-row:is(:hover, :focus-within) .pulse-st-v { opacity: 0; }
  :is(.pulse-st-rm, .pulse-st-add):hover { color: ${theme.accentInk}; }
  :is(.pulse-st-rm, .pulse-st-add, .pulse-st-chip):focus-visible { border-radius: 4px; outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-st-add[data-block] { display: block; margin-top: 8px; }
  .pulse-st-foot { border-top: 1px solid rgba(255, 255, 255, .06); color: ${theme.textMuted}; font-size: 11.5px; padding: 8px 12px; }
  .pulse-st-empty { border-top: 1px solid rgba(255, 255, 255, .06); color: ${theme.textSecondary}; font-size: 12.5px; padding: 12px; }
  .pulse-st-empty small { color: ${theme.textMuted}; display: block; font-size: 11.5px; margin-top: 2px; }
  /* Twitch follows in Your streamers (widget-ideas ★T1 with ★U1): the quiet "added" tag, hidden rows, the connect line; past 8 rows the list scrolls. */
  .pulse-st-nl { align-items: center; display: flex; gap: 6px; min-width: 0; }
  .pulse-st-q { background: rgba(255, 255, 255, .07); border-radius: 99px; color: ${theme.textSecondary}; flex: none; font-size: 11px; font-weight: 600; line-height: 16px; padding: 1px 7px; }
  .pulse-st-row[data-hidden] > :not(.pulse-st-r) { opacity: .5; }
  .pulse-st-list { max-height: 408px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }
  .pulse-st-list::-webkit-scrollbar { display: none; }
  .pulse-st-fl { align-items: center; display: flex; flex-wrap: wrap; gap: 4px 10px; }
  .pulse-st-con { align-items: center; border-top: 1px solid rgba(255, 255, 255, .06); display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr) auto; padding: 10px 12px; }
  .pulse-st-con > span { color: ${theme.textMuted}; font-size: 11.5px; font-weight: 500; }
  .pulse-st-con b { color: ${theme.textPrimary}; display: block; font-size: 12.5px; font-weight: 600; }
  .pulse-st-con .pulse-quiet-btn { --pulse-btn-h: 28px; font-size: 12px; }
  .pulse-st-note { background: rgba(255, 255, 255, .04); border-radius: 9px; color: ${theme.textSecondary}; font-size: 11.5px; line-height: 1.45; margin: 0 12px 10px; padding: 8px 10px; }
  /* The lines above the widgets (★T1): While you were away (★N1), Chat's chanting (★N3) and Next moment in replay (★N4).
     One at a time: Away hides the chant. A long chant shortens with "…". */
  .pulse-away, .pulse-next { align-items: center; animation: pulse-top-in 200ms var(--pulse-ease-out); background: rgba(var(--pulse-accent-rgb, 139, 92, 246), .12); border-radius: 9px; box-shadow: inset 0 0 0 1px rgba(var(--pulse-accent-rgb, 139, 92, 246), .32); color: ${theme.accentInk}; display: flex; font-size: 12px; font-weight: 600; gap: 8px; margin: 0 0 6px; min-height: 32px; padding: 0 6px 0 10px; }
  :is(.pulse-chant, .pulse-next) { padding-right: 10px; }
  .pulse-away ~ .pulse-chant { display: none; }
  :is(.pulse-away, .pulse-next) b { color: ${theme.textPrimary}; font-weight: 700; white-space: nowrap; }
  :is(.pulse-away, .pulse-next) > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-away-t { opacity: .82; }
  .pulse-away-x { background: none; border: 0; border-radius: 6px; color: ${theme.textMuted}; cursor: pointer; flex: none; font-size: 14px; height: 24px; line-height: 1; margin-left: auto; width: 24px; }
  .pulse-away-x:hover { background: rgba(255, 255, 255, .06); color: ${theme.textPrimary}; }
  .pulse-away-x:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: -2px; }
  .pulse-next { gap: 5px; margin-bottom: 0; }
  /* A replay target must stay readable even with wide fonts or a long translation. */
  .pulse-next > .pulse-next-t { padding-block: 3px; line-height: 1.2; white-space: normal; }
  .pulse-next b { font-variant-numeric: tabular-nums; display: inline-block; }
  .pulse-next:has(+ .pulse-top-now .pulse-tube:not([style*="display: none"])) { margin-bottom: 6px; }
  .pulse-next .pulse-top-emote { max-width: 21px; overflow: clip; }
  @container (max-width: 273px) {
    .pulse-next .pulse-top-emote:nth-of-type(n+3), .pulse-tube-row canvas:nth-child(n+4) { display: none; }
  }
  @container (max-width: 223px) {
    .pulse-next .pulse-top-emote, .pulse-tube-row canvas:nth-child(n+3) { display: none; }
    .pulse-next { padding-left: 6px; padding-right: 6px; font-size: 11px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .pulse-tube, .pulse-tube::before, .pulse-tube-lab { transition: none; }
    .pulse-tube-in, .pulse-top-gal, .pulse-st-card, .pulse-away, .pulse-next { animation: none; }
    .pulse-ac { transition: none; }
    .pulse-top-chg svg { transition: none; }
  }
  /* ---- end of the top of the live panel ---- */
  ${/* @__PURE__ */ panelComponentCss()}
`

let stylesInjected = false

export function injectStyles(): void {
  if (stylesInjected || typeof document === 'undefined') return
  const existing = document.getElementById('streamclone-pulse-styles')
  if (existing) {
    stylesInjected = true
    return
  }
  const style = document.createElement('style')
  style.id = 'streamclone-pulse-styles'
  style.textContent = shadowStyles
  document.head.appendChild(style)
  stylesInjected = true
}

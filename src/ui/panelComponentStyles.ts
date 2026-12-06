import {
  GAMES_PLAYED_ART_WIDTH_PX as ART_W,
  GAMES_PLAYED_CHIP_GAP_PX as CHIP_GAP,
  GAMES_PLAYED_HIT_TARGET_HEIGHT_PX as CHIP_H,
  GAMES_PLAYED_HIT_TARGET_PX as CHIP_W,
  GAMES_PLAYED_ICON_SIZE_PX as ART_H,
} from './gamesPlayedLayout.ts'
import { theme } from './theme.ts'
import { CHART_THEME } from './chartTheme.ts'
import { MOMENT_CARD_ACTIONS_HEIGHT } from './momentCardLayout.ts'

/**
 * Static styles of the overlay panel's components.
 *
 * These were inline React style objects. As CSS they ship in shadow.css, not
 * the size-gated content script, so an element only carries its class; inline
 * style stays for values that change at runtime. The rules come last in the
 * stylesheet and match the old inline values exactly, so nothing looks different.
 */
export function panelComponentCss(): string {
  return `
  .pulse-sidebar-tabs-wrap { flex-shrink: 0; padding: 8px; }
  .pulse-state-block { background: #1f1f27; border-radius: 12px; margin-top: 16px; padding: 16px; }
  .pulse-state-title { font-size: 18px; margin: 0 0 10px; }
  .pulse-state-text { color: #b7b7c6; font-size: 13px; line-height: 1.35; margin: 0 0 14px; }
  .pulse-warming-count { color: #9090a5; font-size: 12px; margin: 0; }
  .pulse-progress-track { background: #33333d; border-radius: 999px; height: 8px; margin-bottom: 10px; overflow: hidden; }
  .pulse-progress-fill { background: var(--pulse-accent-soft, #a78bfa); border-radius: 999px; display: block; height: 100%; }
  .pulse-track-prompt { background: #1f1f27; border: 1px solid rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.35); border-radius: 12px; margin-bottom: 14px; padding: 14px; }
  .pulse-footer-actions { display: grid; gap: 10px; grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 14px; }
  .pulse-primary-button { background: var(--pulse-accent-strong, #7c3aed); border: 0; border-radius: 10px; color: var(--pulse-on-accent, #fff); cursor: pointer; font-weight: 800; min-height: 44px; padding: 11px 14px; }
  .pulse-secondary-button { background: #2b2b32; border: 1px solid #3f3f50; border-radius: 10px; color: #fafafc; cursor: pointer; font-weight: 800; min-height: 44px; padding: 11px 14px; }
  .pulse-text-button-large { background: transparent; border: 0; color: var(--pulse-accent-soft, #c4b5fd); cursor: pointer; font-size: 14px; font-weight: 800; padding: 8px 0; }
  .pulse-soft-stale-banner { background: rgba(212, 160, 23, 0.12); border: 1px solid rgba(212, 160, 23, 0.35); border-radius: 8px; color: #e8d48a; font-size: 12px; line-height: 1.35; margin: 0 0 10px; padding: 8px 10px; }
  .pulse-error-block { background: #1f1f27; border-radius: 12px; padding: 16px; }
  .pulse-error-title { color: #f87171; font-size: 18px; margin: 0 0 10px; }
  .pulse-error-block .pulse-footer-actions > :only-child { grid-column: 1 / -1; }
  .pulse-refresh-error { align-items: center; background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.28); border-radius: 8px; color: #fcd34d; display: flex; flex-wrap: wrap; font-size: 11px; font-weight: 700; gap: 8px; justify-content: space-between; margin-bottom: 10px; padding: 7px 9px; }
  .pulse-notice { background: #2a2440; border: 1px solid #3f3f50; border-radius: 10px; color: var(--pulse-accent-soft, #c4b5fd); font-size: 12px; font-weight: 700; margin: 14px 0 0; padding: 10px 12px; }
  .pulse-notice-warn { background: rgba(249,115,22,0.12); border-color: rgba(249,115,22,0.35); color: #fdba74; }
  .pulse-notice-ok { background: rgba(34,197,94,0.12); border-color: rgba(34,197,94,0.35); color: #86efac; }
  .pulse-review-request { background: #1f1f27; border: 1px solid #3f3f50; border-radius: 10px; color: #b7b7c6; font-size: 12px; line-height: 1.4; margin-top: 12px; padding: 10px 12px; }
  .pulse-review-request p { margin: 0; }
  .pulse-review-actions { align-items: center; display: flex; flex-wrap: wrap; gap: 12px; margin-top: 8px; }
  .pulse-review-actions > button { background: none; border: 0; color: var(--pulse-accent-soft, #c4b5fd); cursor: pointer; font: inherit; min-height: 28px; padding: 4px 0; }
  .pulse-vod-state { background: #1f1f27; border: 1px solid #3f3f50; border-radius: 12px; padding: 14px; }
  .pulse-vod-state-warn { background: rgba(245, 158, 11, 0.08); border-color: rgba(251, 191, 36, 0.38); }
  .pulse-vod-state-title { font-size: 15px; font-weight: 700; line-height: 1.3; margin: 0 0 6px; }
  .pulse-vod-state-link { align-items: center; box-sizing: border-box; display: flex; font-size: 13px; justify-content: center; padding: 10px 6px; text-decoration: none; white-space: nowrap; }
  .pulse-vod-state-support { background: none; border: 0; color: #a1a1b5; cursor: pointer; font: inherit; font-size: 11px; margin: 10px 0 0; padding: 0; text-decoration: underline; }

  .pulse-header-main { flex: 1 1 180px; min-width: 0; width: 100%; }
  .pulse-header-main-sidebar { flex: 0 0 auto; min-width: 0; width: 100%; }
  .pulse-header-actions { align-items: flex-end; display: flex; flex-direction: column; flex-shrink: 0; gap: 8px; }
  .pulse-header-actions-sidebar { align-items: stretch; display: flex; flex-direction: column; gap: 10px; width: 100%; }
  .pulse-tracking-pill { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.22); border: 1px solid rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.45); border-radius: 999px; color: var(--pulse-accent-soft, #c4b5fd); display: inline-block; font-size: 12px; font-weight: 900; padding: 4px 10px; }
  .pulse-tracking-pill-full { align-self: flex-start; background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.16); border: 1px solid rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.35); border-radius: 999px; color: var(--pulse-accent-soft, #c4b5fd); display: inline-block; font-size: 12px; font-weight: 800; padding: 4px 10px; text-align: center; width: fit-content; }
  .pulse-track-streamer { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.1); border: 1px solid rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.3); border-radius: ${theme.radiusButton}px; color: var(--pulse-accent-ink, #ddd6fe); cursor: pointer; font-size: 12px; font-weight: 900; padding: 8px 12px; }
  .pulse-track-streamer-full { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.1); border: 1px solid rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.3); border-radius: ${theme.radiusButton}px; color: var(--pulse-accent-ink, #ddd6fe); cursor: pointer; font-size: 12px; font-weight: 900; padding: 10px 12px; text-align: center; width: 100%; }
  .pulse-auto-update-label { align-items: center; color: ${theme.textSecondary}; display: flex; font-size: 11px; font-weight: 600; gap: 8px; }
  .pulse-auto-update-label-full { align-items: center; color: ${theme.textSecondary}; display: flex; font-size: 11px; font-weight: 600; gap: 8px; justify-content: space-between; width: 100%; }
  .pulse-auto-update-switch { border: 0; border-radius: 999px; cursor: pointer; flex-shrink: 0; height: 22px; position: relative; width: 36px; }
  .pulse-auto-update-knob { background: #fff; border-radius: 999px; height: 18px; position: absolute; top: 2px; width: 18px; }
  .pulse-header-icons { display: flex; flex-wrap: wrap; gap: 6px; }
  .pulse-header-icons-full { display: grid; gap: 6px; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }
  .pulse-header-icon-button { align-items: center; background: transparent; border: 0; color: ${theme.textMuted}; cursor: pointer; display: inline-flex; font-size: 12px; font-weight: 700; justify-content: center; min-height: 32px; min-width: 44px; padding: 4px 8px; }
  .pulse-header-icon-button-full { align-items: center; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; color: ${theme.textMuted}; cursor: pointer; display: inline-flex; font-size: 12px; font-weight: 700; justify-content: center; min-height: 40px; padding: 8px 6px; text-align: center; width: 100%; }

  .pulse-clips-header { align-items: center; display: flex; gap: 8px; justify-content: space-between; }
  .pulse-clips-heading { color: ${theme.textSecondary}; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; margin: 0; text-transform: uppercase; }
  .pulse-clips-controls { display: flex; gap: 4px; }
  .pulse-clips-rail { display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; padding: 10px 0 2px; scrollbar-width: none; }
  .pulse-clips-rail > div { flex: 0 0 min(232px, 88%); min-width: 0; scroll-snap-align: start; }
  .pulse-clip-spike-card { color: ${theme.textPrimary}; display: block; border-radius: 6px; text-decoration: none; }
  .pulse-clip-thumb { aspect-ratio: 16 / 9; background: #18181b; position: relative; border-radius: 6px; overflow: hidden; }
  .pulse-clip-image { display: block; height: 100%; object-fit: cover; width: 100%; }
  .pulse-clip-image-fallback { background: #18181b; height: 100%; width: 100%; }
  .pulse-clip-duration { background: rgba(0,0,0,0.8); border-radius: 3px; bottom: 6px; color: #fafafc; font-size: 11px; font-weight: 600; padding: 2px 5px; position: absolute; right: 6px; }
  .pulse-clip-body { display: grid; gap: 4px; padding: 8px 2px 2px; }
  .pulse-clip-title { display: -webkit-box; font-size: 12px; font-weight: 600; line-height: 1.4; height: 2.8em; overflow-wrap: anywhere; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
  .pulse-clip-views { color: ${theme.textMuted}; font-size: 11px; font-weight: 500; }

  .pulse-games { display: grid; gap: 4px; margin-bottom: 2px; min-width: 0; width: 100%; }
  .pulse-games-header { align-items: center; display: flex; gap: 6px; min-width: 0; width: 100%; }
  .pulse-games-label-shell { align-items: baseline; display: flex; gap: 6px; flex: 1 1 auto; min-width: 0; overflow: hidden; }
  .pulse-games-name { color: ${theme.textPrimary}; flex: 0 1 auto; font-size: 11px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-games-meta { color: ${theme.textMuted}; flex-shrink: 0; font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .pulse-games-label { color: ${theme.textMuted}; font-size: 11px; font-weight: 800; }
  .pulse-games-trail { align-items: center; display: flex; gap: 6px; min-width: 0; flex-shrink: 0; margin-left: auto; }
  .pulse-games-count { color: ${theme.textSecondary}; font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 800; white-space: nowrap; }
  .pulse-games-empty-copy { color: ${theme.textMuted}; font-size: 11px; font-weight: 600; line-height: 1.35; margin: 0; min-height: ${CHIP_H + 8}px; }
  .pulse-games[data-games-settled] .pulse-games-empty-copy { min-height: 0; }
  .pulse-games-nav { display: flex; gap: 3px; }
  .pulse-games-arrow { align-items: center; background: ${theme.panel}; border: 1px solid ${theme.border}; border-radius: 6px; color: ${theme.textPrimary}; cursor: pointer; display: flex; font-size: 16px; height: 24px; justify-content: center; line-height: 1; padding: 0; width: 24px; }
  .pulse-games-arrow:disabled { cursor: default; opacity: 0.35; }
  .pulse-games-timeline { min-width: 0; overflow: hidden; }
  .pulse-games-track { align-items: center; display: flex; gap: ${CHIP_GAP}px; min-height: ${CHIP_H + 4}px; min-width: 0; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; padding: 2px 3px; scrollbar-width: none; width: 100%; }
  .pulse-games-item { flex: 0 0 ${CHIP_W}px; position: relative; }
  .pulse-games-card { align-items: center; background: ${theme.panel}; border: 1px solid ${theme.border}; border-radius: 8px; box-sizing: border-box; cursor: pointer; display: flex; height: ${CHIP_H}px; justify-content: center; overflow: hidden; padding: 2px; position: relative; text-align: center; transition: background-color var(--pulse-motion-interactive) var(--pulse-ease-standard), border-color var(--pulse-motion-interactive) var(--pulse-ease-standard), box-shadow var(--pulse-motion-interactive) var(--pulse-ease-standard), transform var(--pulse-motion-interactive) var(--pulse-ease-standard); width: ${CHIP_W}px; }
  .pulse-games-card-active { background: rgba(139, 92, 246, 0.14); border: 1px solid rgba(var(--pulse-accent-light-rgb, 196, 181, 253), 0.95); box-shadow: 0 0 0 2px rgba(139, 92, 246, 0.18), 0 5px 16px rgba(0,0,0,0.24); transform: translateY(-2px) scale(1.02); }
  /* After the active rule: a clipped game keeps its dashed edge while highlighted. */
  .pulse-games-card-clipped { border-style: dashed; }
  .pulse-games-art { border-radius: 7px; display: block; height: ${ART_H}px; overflow: hidden; position: relative; width: ${ART_W}px; }
  .pulse-games-art-image { border-radius: 7px; box-sizing: border-box; display: block; height: ${ART_H}px; inset: 0; object-fit: cover; position: absolute; width: ${ART_W}px; }
  .pulse-games-art-fallback { align-items: center; background: linear-gradient(155deg, rgba(139,92,246,0.20), rgba(15,23,42,0.94)); border: 1px dashed ${theme.borderAccent}; border-radius: 7px; box-sizing: border-box; color: ${theme.textPrimary}; display: flex; font-size: 14px; font-weight: 900; height: ${ART_H}px; inset: 0; justify-content: center; letter-spacing: 0.08em; position: absolute; width: ${ART_W}px; }
  /* Two lines at most; lang="en" on the caption lets a long word hyphenate (Mine-craft).
     The clamp sits on the inner text so a third line never shows in the padding. */
  .pulse-games-card-name { background: linear-gradient(180deg, transparent, rgba(0,0,0,0.92) 42%); bottom: 0; box-sizing: border-box; color: #fafafc; font-size: 11px; font-weight: 700; hyphens: auto; left: 0; line-height: 1.1; padding: 10px 2px 3px; pointer-events: none; position: absolute; right: 0; text-shadow: 0 1px 2px rgba(0,0,0,0.9); }
  .pulse-games-card-name-text { -webkit-box-orient: vertical; -webkit-line-clamp: 2; display: -webkit-box; overflow: hidden; text-overflow: ellipsis; }

  /* Coverage (O1): a dot and one line of words; the dot's colour is the state. */
  .pulse-cov { align-items: center; color: ${theme.textMuted}; display: flex; font-size: 11.5px; gap: 6px; line-height: 14px; margin-top: 2px; min-width: 0; }
  .pulse-cov > i { background: ${theme.live}; border-radius: 50%; flex: none; height: 6px; width: 6px; }
  .pulse-cov[data-tone="warn"] > i { background: ${theme.warning}; }
  .pulse-cov[data-tone="done"] > i { background: ${theme.textMuted}; }
  .pulse-cov-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-cov > button { flex: none; }
  /* In the chart island the Plot on chart row keeps to the island's own 6 px gap. */
  .pulse-chart-island .pulse-seven-tv-panel { margin-top: 0; }

  .pulse-seven-tv-panel { background: rgba(17, 17, 23, 0.72); border: 1px solid rgba(103, 232, 249, 0.1); border-radius: 10px; margin-top: 6px; overflow: hidden; }
  .pulse-seven-tv-header { align-items: center; display: flex; gap: 4px; min-width: 0; }
  .pulse-seven-tv-clear { background: rgba(139, 92, 246, 0.12); border: 1px solid rgba(167, 139, 250, 0.3); border-radius: 6px; color: #ddd6fe; cursor: pointer; flex: 0 0 auto; font-size: 12px; font-weight: 800; min-height: 25px; padding: 3px 7px; }
  .pulse-seven-tv-label { color: ${theme.textMuted}; flex-shrink: 0; font-size: 12px; font-weight: 800; }
  .pulse-seven-tv-preview { align-items: center; display: inline-flex; flex: 1; gap: 5px; min-width: 0; }
  .pulse-seven-tv-preview-emote { align-items: center; background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 5px; display: inline-flex; flex-shrink: 0; height: 22px; justify-content: center; width: 22px; }
  .pulse-seven-tv-chevron { color: ${theme.accentSoft}; flex-shrink: 0; font-size: 11px; font-weight: 900; margin-left: auto; transition: transform .18s cubic-bezier(.2,0,0,1); }
  .pulse-seven-tv-chevron.pulse-seven-tv-still { transition: none; }
  .pulse-emote-picker-grid { align-items: center; display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
  .pulse-seven-tv-chip { align-items: center; background: rgba(255, 255, 255, 0.045); border-color: rgba(255, 255, 255, 0.12); border-style: solid; border-width: 1px; border-radius: 999px; color: ${theme.textPrimary}; cursor: pointer; display: inline-flex; flex: 0 1 auto; gap: 5px; justify-content: center; min-height: 30px; min-width: 58px; padding: 3px 8px 3px 5px; }
  .pulse-seven-tv-chip-compact { min-height: 28px; min-width: 54px; padding: 3px 7px 3px 4px; }
  .pulse-seven-tv-chip-disabled { cursor: not-allowed; opacity: 0.48; }
  .pulse-seven-tv-chip-count { color: ${theme.textSecondary}; font-size: 12px; font-variant-numeric: tabular-nums; font-weight: 800; line-height: 1; }
  .pulse-seven-tv-swatch { border-radius: 999px; flex-shrink: 0; height: 7px; width: 7px; }
  .pulse-seven-tv-more { background: rgba(139, 92, 246, 0.1); border: 1px solid rgba(167, 139, 250, 0.35); border-radius: 999px; color: #c4b5fd; cursor: pointer; font-size: 12px; font-weight: 800; justify-self: center; padding: 5px 10px; }

  /* One card: the open button covers it (::after), and Jump, Track, Hide and Open Analytics sit above as its siblings. */
  .pulse-mini-dock { align-items: center; background: ${theme.panel}; border: 1px solid ${theme.border}; border-radius: ${theme.radiusPanel}px; display: flex; gap: 8px; height: 100%; min-height: 52px; padding: 6px 8px 6px 12px; position: relative; transition: border-color 0.15s ease, background 0.15s ease; width: 100%; }
  .pulse-mini-dock-sidebar { flex: 1; gap: 6px; height: auto; margin: 6px 10px; min-height: 0; width: auto; }
  /* No font: the old inline font (theme.font) had no size, so browsers dropped it. */
  .pulse-mini-dock-main { align-items: center; background: none; border: 0; color: ${theme.textPrimary}; cursor: pointer; display: flex; flex: 1; gap: 10px; min-width: 0; padding: 0; text-align: left; }
  .pulse-mini-dock-main::after { content: ''; inset: 0; position: absolute; }
  .pulse-mini-dock-actions, .pulse-mini-note-link { position: relative; z-index: 1; }
  .pulse-new-count { animation: tab-fade 200ms ease-out; background: ${theme.accentStrong}; border-radius: 999px; color: ${theme.onAccent}; display: inline-block; font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 700; line-height: 16px; margin-left: 6px; padding: 0 6px; vertical-align: 1px; }
  .pulse-mini-brand-mark { align-items: center; background: ${theme.accent}; border-radius: 10px; display: inline-flex; flex-shrink: 0; height: 34px; justify-content: center; min-width: 34px; }
  .pulse-mini-brand-mark-compact { border-radius: 8px; height: 28px; min-width: 28px; }
  .pulse-mini-brand-dot { background: ${theme.textPrimary}; border-radius: 999px; display: block; height: 12px; width: 12px; }
  .pulse-mini-brand-dot-compact { height: 10px; width: 10px; }
  .pulse-mini-brand { flex-shrink: 0; font-size: 13px; font-weight: 800; letter-spacing: -0.01em; }
  .pulse-mini-status { align-items: center; color: ${theme.textMuted}; display: inline-flex; flex-shrink: 1; font-size: 11px; font-weight: 600; gap: 6px; min-width: 0; }
  .pulse-mini-status-live { color: ${theme.liveSoft}; font-weight: 700; }
  .pulse-mini-status-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-mini-dot { background: ${theme.textMuted}; border-radius: 999px; display: inline-block; flex-shrink: 0; height: 7px; width: 7px; }
  .pulse-mini-dot-live { background: ${theme.live}; }
  /* The strip takes only the room left after the status (basis 0), dropping its oldest bars on the left, so "Tracking" never cuts to "Tr…". */
  .pulse-mini-heat { align-items: flex-end; display: flex; flex: 1 1 0; gap: 3px; height: 28px; justify-content: flex-end; margin-left: auto; max-width: 168px; min-width: 0; overflow: hidden; }
  .pulse-mini-heat-bar { border-radius: 3px; display: block; flex: 1 1 4px; max-width: 8px; min-width: 3px; transform-origin: bottom center; }
  .pulse-mini-heat-ghost { background: rgba(139, 92, 246, 0.14); border-radius: 3px; display: block; flex: 1 1 4px; height: 22%; max-width: 8px; min-width: 3px; }
  .pulse-mini-dock-actions { align-items: center; display: flex; flex-shrink: 0; gap: 2px; }
  .pulse-mini-dock .pulse-mini-chip { background: rgba(139, 92, 246, 0.16); border: 1px solid ${theme.borderAccent}; border-radius: ${theme.radiusButton}px; color: ${theme.accentSoft}; cursor: pointer; font-size: 12px; font-weight: 800; padding: 6px 8px; transition: border-color 0.15s ease, background 0.15s ease; white-space: nowrap; }
  .pulse-mini-dock .pulse-mini-jump { align-items: center; display: inline-flex; flex: none; height: 28px; justify-content: center; padding: 0; width: 28px; }
  .pulse-mini-dock .pulse-mini-icon { align-items: center; background: transparent; border: 0; border-radius: 7px; color: ${theme.textMuted}; cursor: pointer; display: inline-flex; height: 28px; justify-content: center; padding: 0; width: 28px; }
  .pulse-mini-moment { display: grid; gap: 1px; min-width: 0; }
  .pulse-mini-moment-label, .pulse-mini-moment-detail { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-mini-moment-label { font-size: 12px; font-weight: 800; }
  .pulse-mini-moment-detail { color: ${theme.textSecondary}; font-size: 11px; font-weight: 700; }
  .pulse-mini-moment-time { font-variant-numeric: tabular-nums; }
  /* A note takes the dock's whole second line for a few seconds; the dock keeps its height (U1). */
  .pulse-mini-dock-noted { display: grid; grid-template-columns: minmax(0, 1fr) auto; padding-bottom: 4px; padding-top: 4px; row-gap: 2px; }
  .pulse-mini-note-row { align-items: baseline; display: flex; gap: 3px; grid-column: 1 / -1; min-width: 0; }
  .pulse-mini-note { color: ${theme.textSecondary}; font-size: 11px; font-weight: 700; line-height: 14px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-mini-note-link { background: none; border: 0; color: ${theme.accentSoft}; cursor: pointer; flex-shrink: 0; font-size: 11px; font-weight: 800; line-height: 14px; padding: 0; text-decoration: underline; text-underline-offset: 2px; white-space: nowrap; }
  /* The star's '·' between the note and Open Analytics (U1). */
  .pulse-mini-note:has(+ .pulse-mini-note-link)::after { content: ' ·'; }

  .pulse-settings-footer { flex-shrink: 0; padding: 0 10px 10px; }

  .pulse-sel { background: rgba(255, 255, 255, 0.025); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 8px; box-sizing: border-box; min-width: 0; padding: 10px 12px; width: 100%; }
  .pulse-sel-header { align-items: baseline; display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; min-width: 0; }
  .pulse-sel-kicker { color: #9090a5; flex: 1 1 auto; font-size: 11px; font-weight: 800; min-width: 0; }
  .pulse-sel-offset { color: #fafafc; flex-shrink: 0; font-size: 12px; font-variant-numeric: tabular-nums; font-weight: 800; }
  .pulse-sel-close { background: transparent; border: 0; color: #9090a5; cursor: pointer; flex-shrink: 0; font-size: 16px; line-height: 1; margin: -2px -2px -2px 0; padding: 2px; }
  /* The label line (board A): what this is on the left, Analytics on the right, written as the header row.
     The label wraps rather than cuts, so a Stream start or Stream end tag is never hidden. */
  .pulse-sel-detail-row { align-items: baseline; display: flex; gap: 8px; justify-content: space-between; margin: 4px 0 0; min-width: 0; }
  .pulse-sel-detail { font-weight: 700; margin: 0; min-width: 0; }
  .pulse-sel-game { align-items: center; color: #a1a1b2; display: flex; font-size: 11px; font-weight: 700; gap: 6px; margin: 4px 0 0; min-width: 0; }
  .pulse-sel-game-art { border-radius: 2px; display: block; flex-shrink: 0; object-fit: cover; }
  .pulse-sel-game-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* One line, cut rather than wrapped: the card's height counts one. Numbers white, units grey (board A). */
  .pulse-sel-activity { color: #a1a1b2; font-size: 11px; font-weight: 600; margin: 2px 0 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-sel-fig { color: #fafafc; font-variant-numeric: tabular-nums; font-weight: 700; }
  .pulse-sel-list { display: grid; gap: 6px; list-style: none; margin: 0 0 12px; padding: 0; }
  [data-selected-moment-card] .pulse-sel-list { grid-template-rows: repeat(3, 18px); }
  /* No fabricated emote nodes: reserve the same 66 px rows + 12 px list margin
     after the 10 px activity margin when no emote list exists. */
  [data-selected-moment-card] .pulse-sel-activity:has(+ .pulse-sel-actions) { margin-bottom: 88px; }
  .pulse-sel-item { align-items: center; display: flex; gap: 8px; min-width: 0; }
  .pulse-sel-name { color: #fafafc; flex: 1; font-size: 12px; font-weight: 700; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-sel-uses { color: #9090a5; flex-shrink: 0; font-size: 11px; font-variant-numeric: tabular-nums; }
  .pulse-sel-actions { align-items: center; align-content: start; container-type: inline-size; display: flex; flex-wrap: wrap; gap: 4px 8px; min-height: ${MOMENT_CARD_ACTIONS_HEIGHT}px; justify-content: flex-start; min-width: 0; width: 100%; }
  .pulse-sel-primary { background: rgba(var(--pulse-accent-rgb, 139, 92, 246), 0.2); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 9px; color: var(--pulse-accent-ink, #ddd6fe); cursor: pointer; font-size: 12px; font-weight: 800; padding: 5px 10px; white-space: nowrap; align-items: center; border-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.46); display: inline-flex; flex-shrink: 0; gap: 5px; min-height: 28px; }
  .pulse-sel-play { font-size: 11px; line-height: 1; }
  .pulse-sel-link { background: transparent; border: 0; color: var(--pulse-accent-soft, #c4b5fd); cursor: pointer; font: inherit; font-weight: 700; padding: 4px 0; text-decoration: underline; text-decoration-color: rgba(var(--pulse-accent-light-rgb, 167, 139, 250), 0.35); text-underline-offset: 2px; align-items: center; display: inline-flex; flex-shrink: 0; font-size: 12px; gap: 3px; margin: -4px 0; white-space: nowrap; }
  .pulse-sel-link-text { min-width: 0; }
  .pulse-sel-link-icon { flex-shrink: 0; font-size: 11px; line-height: 1; }
  /* What Jump or Share did (U): one full-width line under the last row of buttons. The line is always kept, empty or not, so nothing moves when it shows, and a wrapped Share never sits under it. Cut with "…"; its title has the whole text. */
  .pulse-sel-note { color: #a1a1b2; flex: 0 0 100%; font-size: 11px; font-weight: 600; height: 14px; line-height: 14px; margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* The minute card keeps no empty note line, so its bottom edge matches the top (C1). A note grows the card downward; the live region stays in place. */
  [data-chart-minute-card] .pulse-sel-actions { min-height: 0; }
  [data-chart-minute-card] .pulse-sel-note:empty { height: 0; margin-top: -4px; }
  /* Jump in player, ✓ Saved and Share need about 264 px on one line. Narrower, Jump keeps only its verb on screen
     (its name keeps the rest), so the three buttons keep one row as long as they fit; a row that still wraps
     pushes the note line down rather than under it. */
  @container (max-width: 263px) {
    .pulse-sel-jump-where { display: none; }
  }
  .pulse-note-warn { color: #fdba74; }
  /* A time known only to its minute: a quiet 'about' before it (K1). */
  .pulse-about { color: #9090a5; font-weight: 500; }
  /* 'Stream start' / 'Stream end' after the reason (E1): a quiet tag, plain muted text as the site, the Hub and the session write it. */
  .pulse-edge-tag { color: #9090a5; font-size: 11px; font-weight: 400; white-space: nowrap; }


  /* Wraps when Retry full history or Load full history needs the room, so Spikes and Expand drop to a second row instead of off the edge. */
  .pulse-vp-toolbar { align-items: center; display: flex; flex-wrap: wrap; gap: 5px; min-height: 30px; min-width: 0; row-gap: 6px; width: 100%; }
  .pulse-vp-range { display: inline-flex; flex-shrink: 0; }
  .pulse-vp-aux { align-items: center; display: inline-flex; flex: 0 0 auto; gap: 4px; min-width: 0; overflow: visible; white-space: nowrap; }
  .pulse-vp-expand { display: inline-flex; flex: 0 0 auto; margin-left: auto; }
  .pulse-vp { display: grid; gap: 3px; min-width: 0; width: 100%; }
  /* The zoom row slides open and closed (A1): 200 ms, none under reduced motion. Closed, it takes no room (O1: no resting rail). */
  .pulse-zoom-fold { display: grid; grid-template-rows: 0fr; min-width: 0; transition: grid-template-rows 200ms cubic-bezier(.2, .7, .2, 1); }
  .pulse-zoom-fold[data-open] { grid-template-rows: 1fr; }
  /* Clipped while it slides; the 4 px margin keeps focus rings whole. */
  .pulse-zoom-fold > div { min-height: 0; min-width: 0; overflow: clip; overflow-clip-margin: 4px; }
  @media (prefers-reduced-motion: reduce) { .pulse-zoom-fold { transition: none; } }
  .pulse-vp-meta { display: grid; gap: 2px; min-height: 14px; min-width: 0; }
  .pulse-vp-range-row { align-items: center; display: flex; gap: 6px; min-width: 0; }
  .pulse-vp-range-label { color: #a1a1b2; font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 700; line-height: 14px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-vp-return { background: rgba(251, 191, 36, 0.1); border: 1px solid rgba(251, 191, 36, 0.3); border-radius: 5px; color: #fde68a; cursor: pointer; flex: 0 0 auto; font-size: 12px; font-weight: 900; line-height: 1; padding: 3px 5px; white-space: nowrap; }
  .pulse-vp-hint { color: #9090a5; display: block; font-size: 11px; font-weight: 600; line-height: 12px; min-height: 12px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-vp-row { align-items: stretch; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .pulse-vp-rail { flex: 1 1 auto; min-width: 0; width: 100%; }
  .pulse-vp-zoom-controls { align-items: center; display: inline-flex; flex: 0 0 auto; gap: 4px; justify-content: flex-end; }
  .pulse-vp-zoom { align-items: center; background: rgba(139, 92, 246, 0.12); border: 1px solid rgba(167, 139, 250, 0.32); border-radius: 6px; color: #ddd6fe; cursor: pointer; display: inline-flex; font-size: 14px; font-weight: 900; height: 24px; justify-content: center; line-height: 1; padding: 0; width: 24px; }
  .pulse-vp-reset { background: transparent; border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 6px; color: #9090a5; cursor: pointer; font-size: 12px; font-weight: 800; height: 24px; min-width: 44px; padding: 0 7px; white-space: nowrap; }
  .pulse-vp-zoom:disabled, .pulse-vp-reset:disabled { cursor: pointer; }

  .pulse-ch { display: grid; gap: 6px; min-width: 0; overflow: visible; }
  .pulse-ch-top { align-items: flex-start; display: flex; gap: 8px; justify-content: space-between; min-height: 16px; min-width: 0; }
  .pulse-ch-title-row { align-items: center; display: flex; flex: 1 1 auto; gap: 8px; min-width: 0; overflow: hidden; }
  .pulse-ch-title { color: #9090a5; font-size: 11px; font-weight: 800; letter-spacing: 0.05em; line-height: 12px; overflow: hidden; text-overflow: ellipsis; text-transform: uppercase; white-space: nowrap; }
  .pulse-ch-legend { align-items: center; display: flex; flex-wrap: wrap; gap: 4px; min-height: 14px; min-width: 0; }
  .pulse-ch-chip { align-items: center; background: transparent; border: 1px solid transparent; border-radius: 4px; color: #9090a5; cursor: pointer; display: inline-flex; font-family: inherit; font-size: 12px; font-weight: 700; gap: 4px; padding: 2px 6px; }
  .pulse-ch-static { align-items: center; color: #9090a5; display: inline-flex; font-size: 12px; font-weight: 700; gap: 4px; padding: 2px 6px; }
  .pulse-ch-chip-focused { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.28); color: #fafafc; }
  .pulse-ch-chip-dimmed { opacity: 0.4; }
  .pulse-ch-dot { border-radius: 999px; flex-shrink: 0; height: 6px; width: 6px; }
  .pulse-ch-stroke { background: transparent; border: 1.5px solid #a78bfa; border-radius: 1px; flex-shrink: 0; height: 0; width: 10px; }
  .pulse-ch-overlay-legend { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }

  /* Stream recap (StreamRecapSection). */
  .pulse-sr-stack { display: grid; gap: 10px; }
  .pulse-sr-slot { padding-top: 10px; }
  .pulse-sr-list { display: grid; gap: 4px; }
  /* Top moments' Show more and empty status, on Live and Replay alike. */
  .pulse-tm-more { align-items: center; background: transparent; border: 0; color: ${theme.accentSoft}; cursor: pointer; display: flex; font-size: 12px; font-weight: 700; gap: 4px; margin-top: 12px; padding: 4px 0; width: 100%; }
  .pulse-tm-chevron { font-size: 11px; line-height: 1; }
  .pulse-tm-status { background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 8px; display: grid; gap: 4px; padding: 10px 12px; }
  .pulse-tm-status-title { color: ${theme.textSecondary}; font-size: 11px; font-weight: 800; }
  .pulse-tm-status-text { color: ${theme.textMuted}; font-size: 11px; line-height: 1.4; }
  .pulse-sr-state { color: ${theme.textSecondary}; font-size: 12px; line-height: 1.45; margin: 0; }
  .pulse-secondary-btn.pulse-sr-retry { background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 10px; color: ${theme.textPrimary}; cursor: pointer; font-size: 12px; font-weight: 800; padding: 8px 12px; width: fit-content; }
  .pulse-sr-empty { color: ${theme.textMuted}; font-size: 12px; line-height: 1.5; margin: 0; }
  .pulse-sr-only { border: 0; clip: rect(0 0 0 0); height: 1px; margin: -1px; overflow: hidden; padding: 0; position: absolute; white-space: nowrap; width: 1px; }
  /* Recap chart (RecapTimelineChart): were inline styles, same values. Hover rules in theme.ts stay !important. */
  .pulse-rc { display: grid; gap: 6px; }
  .pulse-rc-surface { min-width: 0; width: 100%; }
  .pulse-rc-stack { display: grid; gap: 0; }
  /* Spikes and Expand, on live and replay alike. */
  .pulse-chart-actions { align-items: center; display: inline-flex; gap: 4px; }
  .pulse-chart-toggle-btn, .pulse-chart-expand-btn { background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 8px; color: ${theme.textSecondary}; cursor: pointer; font-size: 12px; font-weight: 800; padding: 5px 8px; white-space: nowrap; }
  .pulse-chart-expand-btn { display: inline-grid; }
  .pulse-chart-expand-btn > span { grid-area: 1 / 1; text-align: center; }
  .pulse-chart-expand-btn > [data-off] { visibility: hidden; }
  .pulse-chart-toggle-btn-active, .pulse-chart-expand-btn-active { background: rgba(139, 92, 246, 0.12); border: 1px solid rgba(167, 139, 250, 0.35); color: #ddd6fe; }
  .pulse-chart-overlay-legend-chip { align-items: center; cursor: pointer; background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 6px; display: inline-flex; flex-shrink: 0; gap: 5px; padding: 2px 6px 2px 5px; }
  .pulse-seven-tv-chip-active { background: rgba(139, 92, 246, 0.12); border-color: rgba(167, 139, 250, 0.35); color: #ddd6fe; }
  .pulse-chart-overlay-legend-chip[aria-pressed="true"] { background: rgba(255, 255, 255, 0.1); border-color: rgba(255, 255, 255, 0.28); }
  .pulse-chart-overlay-legend-chip[aria-pressed="true"]:hover { background: rgba(255, 255, 255, 0.14); }
  /* The plotted line's colour key. Solid: each line has its own dash, and lines turn solid when the chart grows. */
  .pulse-ch-plot-key { background: currentColor; border-radius: 1px; flex: none; height: 2px; width: 10px; }
  .pulse-rc-gap { color: ${theme.textMuted}; font-size: 11px; font-weight: 600; line-height: 1.4; margin: 0; }
  /* Overview chart (PulseOverviewChart): were inline styles, same values. */
  .pulse-skel { display: grid; min-height: 520px; padding-bottom: 8px; }
  .pulse-skel-card { border-top: 1px solid rgba(255,255,255,.09); display: grid; gap: 12px; padding: 6px 4px; }
  .pulse-skel-card:first-child { border-top: 0; }
  .pulse-skel-stack { display: grid; gap: 8px; }
  .pulse-skel-card > div, .pulse-skel-stack > div, .pulse-skel-metrics > div { border-radius: 6px; }
  .pulse-skel-title { height: 11px; width: 38%; }
  .pulse-skel-metrics { display: grid; gap: 6px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pulse-skel-metrics > div { height: 44px; }
  .pulse-skel-games { height: 40px; }
  .pulse-skel-chart { border-radius: 8px !important; height: 184px; }
  .pulse-skel-moment { border-radius: 8px !important; height: 88px; }
  .pulse-skel-row { height: 36px; }
  .pulse-skel-status { color: ${theme.textPrimary}; font-size: 12px; font-weight: 800; margin: 4px 4px 0; }
  .pulse-skel-detail { color: ${theme.textMuted}; font-size: 11px; font-weight: 600; line-height: 1.4; margin: 0 4px; }
  .pulse-metrics { align-items: start; display: grid; gap: 10px; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }
  .pulse-metrics-sidebar { gap: 6px; }
  .pulse-metrics-compact { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pulse-metric { display: grid; gap: 2px; min-width: 0; }
  .pulse-metric-label { color: ${theme.textMuted}; font-size: 11px; font-weight: 800; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-metric-row { align-items: flex-end; display: flex; gap: 5px; min-width: 0; overflow: hidden; }
  .pulse-metric-value { font-size: 22px; font-variant-numeric: tabular-nums; font-weight: 900; line-height: 1.1; }
  .pulse-metrics-sidebar .pulse-metric-value { font-size: 18px; line-height: 1.05; }
  /* M1: each digit rolls to its new value (RollingNumber.tsx); the digit's own text stays for reading, the rolling column is drawn here. */
  .pulse-roll { display: inline-flex; white-space: nowrap; }
  .pulse-roll-d { -webkit-text-fill-color: transparent; height: 1lh; overflow: hidden; position: relative; }
  .pulse-roll-d::after { content: "0 1 2 3 4 5 6 7 8 9" / ""; inset: 0 0 auto; position: absolute; text-align: center; transform: translateY(calc(var(--d) * -1lh)); transition: transform var(--pulse-motion-roll) var(--pulse-ease-expo); -webkit-text-fill-color: currentColor; white-space: normal; }
  .pulse-roll-now .pulse-roll-d::after { transition: none; }
  .pulse-metric-meta { -webkit-box-orient: vertical; -webkit-line-clamp: 2; color: ${theme.textSecondary}; display: -webkit-box; font-size: 11px; font-weight: 600; line-height: 14px; max-height: 28px; min-height: 14px; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pulse-oc { background: ${CHART_THEME.background}; border-radius: 8px; min-width: 0; overflow: hidden; position: relative; transition: height var(--pulse-motion-data, 180ms) var(--pulse-ease-out, cubic-bezier(0.2, 0, 0, 1)), min-height var(--pulse-motion-data, 180ms) var(--pulse-ease-out, cubic-bezier(0.2, 0, 0, 1)); width: 100%; }
  .pulse-oc-empty { align-items: center; color: rgba(161, 161, 170, 0.95); display: grid; font-size: 11px; font-weight: 700; height: 100%; min-height: 0; padding: 0 12px; place-items: center; text-align: center; }
  .pulse-overview-chart { display: block; width: 100%; }
  .pulse-chart-playhead { opacity: 0.85; stroke: ${theme.textPrimary}; stroke-width: 1.5; }
  /* Spike marks pop in; theme.ts turns every animation off under reduced motion. */
  .pulse-chart-spike-mark { animation: pulse-chart-spike-pop 220ms cubic-bezier(0.22, 1, 0.36, 1) both; transform-box: fill-box; transform-origin: center; }
  @keyframes pulse-chart-spike-pop { from { opacity: 0; transform: scale(0.6); } }
  /* A picked emote line draws in left to right; an unpicked one fades before it unmounts. */
  .pulse-chart-trace-enter { animation: pulse-chart-trace-draw 220ms cubic-bezier(0.22, 1, 0.36, 1) backwards; }
  .pulse-chart-trace-leave { animation: pulse-chart-trace-fade 150ms cubic-bezier(0.22, 1, 0.36, 1) both; }
  @keyframes pulse-chart-trace-draw { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
  @keyframes pulse-chart-trace-fade { to { opacity: 0; } }
  .pulse-rb { background: rgba(255, 255, 255, 0.025); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 8px; box-sizing: border-box; display: grid; gap: 4px; height: 60px; min-height: 60px; overflow: hidden; padding: 6px 8px; width: 100%; }
  .pulse-rb-content { display: grid; gap: 3px; grid-template-rows: 16px 27px; min-width: 0; }
  .pulse-rb-header { align-items: center; display: flex; gap: 6px; min-width: 0; white-space: nowrap; }
  .pulse-rb-kicker { color: #22d3ee; flex-shrink: 0; font-size: 11px; font-weight: 800; }
  .pulse-rb-time { color: #fafafc; flex-shrink: 0; font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 800; }
  .pulse-rb-emotes { align-items: center; display: inline-flex; gap: 4px; margin-left: auto; min-width: 0; overflow: hidden; }
  .pulse-rb-emote { align-items: center; display: inline-flex; flex-shrink: 0; height: 18px; justify-content: center; width: 18px; }
  .pulse-rb-idle { align-items: center; justify-items: center; }
  .pulse-rb-hint { color: #9090a5; font-size: 11px; font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-rb-metrics { align-items: center; display: grid; gap: 8px; grid-template-columns: repeat(3, minmax(0, 1fr)); min-width: 0; }
  .pulse-rb-metric { display: grid; gap: 1px; line-height: 1.1; min-width: 0; }
  .pulse-rb-label { color: #9090a5; flex-shrink: 0; font-size: 11px; font-weight: 700; }
  .pulse-rb-value { color: #a1a1b2; font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 800; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-rb-picked { cursor: pointer; }
  .pulse-now { display: grid; min-width: 0; }
  .pulse-now-h { align-items: center; container-type: inline-size; display: flex; flex-wrap: wrap; gap: 6px 8px; margin: 0 0 8px; min-height: 22px; min-width: 0; position: relative; }
  .pulse-now-l { color: ${theme.textPrimary}; font-size: 13px; font-variant-numeric: tabular-nums; font-weight: 700; margin: 0; white-space: nowrap; }
  .pulse-now-h > .pulse-rb-emotes { margin-left: 0; }
  .pulse-now .pulse-now-nr { color: ${theme.textMuted}; white-space: nowrap; }
  .pulse-now-badge { border-radius: 999px; font-size: 11px; font-weight: 700; padding: 1px 7px; white-space: nowrap; }
  /* Locked, the header is one line; the ellipsis is only a last resort, since a tight island shortens the button first. */
  .pulse-now-h:has(> .pulse-now-back[data-on]) { column-gap: 4px; flex-wrap: nowrap; }
  .pulse-now-h:has(> .pulse-now-back[data-on]) > .pulse-now-l { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  /* Hidden at once on unlock: a fade there would sit over the feed badge that comes back in its place. */
  .pulse-now-back { background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 999px; color: ${theme.textPrimary}; cursor: pointer; flex: none; font: inherit; font-size: 11.5px; font-weight: 600; height: 22px; margin-left: auto; opacity: 0; padding: 0 9px; visibility: hidden; white-space: nowrap; }
  .pulse-now-back:not([data-on]) { position: absolute; right: 0; top: 0; }
  .pulse-now-back[data-on] { opacity: 1; transition: opacity 160ms ease; visibility: visible; }
  /* A tight island (floating below at 1024, or zoomed in) can't hold the time and "Back to now" in Twitch's Inter:
     the button reads "Now" there and keeps its name. Above 180 px both fit with room in any face. */
  @container (max-width: 180px) { .pulse-now-back-lead { display: none; } .pulse-now-back-tail { text-transform: capitalize; } }
  /* Both states: the global reduced-motion rule would otherwise give the unlock a 0.01 ms transition (one frame of overlap). */
  @media (prefers-reduced-motion: reduce) { .pulse-now-back { transition: none !important; } }
  .pulse-now-back:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-now .pulse-metric-value { font-weight: 700; }
  .pulse-now .pulse-metric-meta { font-variant-numeric: tabular-nums; }
  .pulse-now-status { min-height: 0 !important; }
  .pulse-now-status:not(:empty) { margin-top: 6px; }
  /* Out of the grid while empty, so it takes no row gap and the island's bottom matches its top (C2). It stays a live region. */
  .pulse-now-status:empty { position: absolute; }
  .pulse-lg { align-items: center; display: flex; gap: 6px; height: 24px; justify-content: space-between; min-width: 0; }
  .pulse-lg-k { align-items: center; column-gap: 2px; display: flex; flex: 1 1 0; flex-wrap: wrap; height: 24px; margin-left: -5px; min-width: 0; overflow: clip; overflow-clip-margin: 4px; row-gap: 12px; }
  .pulse-lg-item { align-items: center; display: inline-flex; min-width: 0; }
  .pulse-lgk { align-items: center; background: none; border: 0; border-radius: 7px; color: ${theme.textSecondary}; cursor: pointer; display: inline-flex; font: inherit; font-size: 11.5px; font-weight: 600; gap: 5px; height: 24px; padding: 0 5px; white-space: nowrap; }
  .pulse-lgk:hover { background: rgba(255, 255, 255, 0.06); color: ${theme.textPrimary}; }
  .pulse-lgk:focus-visible { outline: 2px solid ${theme.accentSoft}; outline-offset: 0; }
  .pulse-lgk > i { border-radius: 1px; flex: none; height: 2px; width: 10px; }
  .pulse-lgk[data-lane="chat"] > i { background: ${CHART_THEME.chat.color}; border-radius: 2px; height: 9px; opacity: 0.78; width: 7px; }
  .pulse-lgk[data-lane="emotes"] > i { background: repeating-linear-gradient(90deg, ${CHART_THEME.emote.color} 0 2px, transparent 2px 5px); }
  .pulse-lgk[data-lane="viewers"] > i { background: ${CHART_THEME.viewer.color}; opacity: 0.6; }
  .pulse-lgk[aria-pressed="false"] { color: ${theme.textMuted}; }
  .pulse-lgk[aria-pressed="false"] > i { opacity: 0.25; }
  .pulse-lgk[aria-disabled="true"] { cursor: default; }
  .pulse-lg-r { color: ${theme.textMuted}; font-size: 11.5px; font-variant-numeric: tabular-nums; font-weight: 500; margin-left: 1px; white-space: nowrap; }
  .pulse-lg-top { color: ${theme.textMuted}; flex: none; font-size: 10.5px; font-variant-numeric: tabular-nums; font-weight: 500; white-space: nowrap; }
  .pulse-chart-island [data-lines-off~="chat"] [data-chart-series="chat"],
  .pulse-chart-island [data-lines-off~="emotes"] [data-chart-series="emotes"],
  .pulse-chart-island [data-lines-off~="viewers"] [data-chart-series="viewers"] { visibility: hidden; }
  .pulse-chart-island [data-chart-viewer-lane-label] { display: none; }
  /* Dark Twitch: the plot sits in its own dark well (29 Nov fix board, C2). Light Twitch: straight on the island. */
  .pulse-vp-toolbar { font-variant-numeric: tabular-nums; }
  .pulse-vp-aux:empty { display: none; }
  /* Z1: the live chart's zoom rail and its buttons share one row under the plot. The replay chart keeps its resting rail full width above the buttons, so zooming never shortens it. */
  .pulse-chart-island .pulse-vp-row { align-items: center; flex-direction: row; gap: 8px; }
  .pulse-chart-island { --pulse-chart-bg: transparent; }
  :host(:not([data-twitch-theme="light"])) .pulse-chart-island { --pulse-chart-bg: #0d0d12; }
  .pulse-personal-panel .pulse-clips-heading { color: ${theme.textPrimary}; font-size: 13px; letter-spacing: 0; text-transform: none; }
  .pulse-sky { padding-top: 10px; position: relative; }
  /* Twitch light mode hides the wallpaper, so the open sky closes up there. */
  :host(:not([data-twitch-theme="light"])) .pulse-sky[data-sky="open"] { padding-top: clamp(40px, calc(var(--pulse-panel-h, 741px) - 693px), 96px); }

  .pulse-mr-button { background: transparent; border: 0; color: inherit; cursor: pointer; display: block; outline: none; padding: 0; text-align: left; width: 100%; }
  .pulse-mr { align-items: stretch; border-radius: 6px; display: flex; gap: 8px; padding: 6px 8px; }
  .pulse-mr-collecting { background: rgba(255, 255, 255, 0.02); opacity: 0.6; }
  .pulse-mr-accent { border-radius: 999px; flex-shrink: 0; width: 2px; }
  .pulse-mr-thumb { display: none; }
  .pulse-mr-inner { align-items: center; display: flex; flex: 1; gap: 10px; justify-content: space-between; min-width: 0; }
  .pulse-mr-main { display: grid; flex: 1; gap: 2px; min-width: 0; }
  /* One line, so a row stays two lines in a narrow chat: the reason gives way (ellipsis) before the time or an edge tag; the row's name keeps it whole. */
  .pulse-mr-title-row { align-items: center; display: flex; gap: 6px; min-width: 0; white-space: nowrap; }
  .pulse-mr-title-row > * { flex-shrink: 0; }
  .pulse-mr-title-row > :nth-child(2) { flex-shrink: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pulse-mr-offset { color: #fafafc; font-size: 11px; font-weight: 800; font-variant-numeric: tabular-nums; }
  /* Laid out right to left, last figure first, so the first one is the first to wrap onto the hidden second line: viewers, then (inside the rates) chat/min. */
  .pulse-mr-counts, .pulse-mr-rates { display: flex; flex-flow: row-reverse wrap; gap: 0 4px; justify-content: flex-end; max-height: 1lh; min-width: 0; overflow: hidden; }
  .pulse-mr-counts { color: #9090a5; font-size: 11px; font-weight: 600; }
  .pulse-mr-counts span { white-space: nowrap; }
  .pulse-mr-counts > :empty { display: none; }
  .pulse-mr-counts :not(:last-child) { order: 1; }
  .pulse-mr-counts :not(:last-child)::after { content: ' ·'; }
  /* A chat spike keeps its chat/min: its rates run left to right, so emotes/min wraps away first, its '·' with it. */
  [data-reason='chat_spike'] .pulse-mr-rates { flex-direction: row; justify-content: flex-start; }
  [data-reason='chat_spike'] .pulse-mr-rates > * { order: 0; }
  [data-reason='chat_spike'] .pulse-mr-rates > ::after { content: none; }
  [data-reason='chat_spike'] .pulse-mr-rates > :not(:first-child)::before { content: '· '; }
  .pulse-mr-collecting-badge { background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 999px; color: #fde68a; font-size: 12px; font-weight: 900; padding: 2px 8px; }
  .pulse-mr-emotes { align-items: center; display: flex; flex-shrink: 0; gap: 4px; }
  .pulse-mr-emote { align-items: center; display: inline-flex; line-height: 0; }


  .pulse-pv-loading { background: #262633; border-radius: 10px; height: 88px; margin-top: 4px; }
  .pulse-pv-empty { background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 10px; display: grid; gap: 8px; padding: 14px; text-align: center; }
  .pulse-pv-empty-title { color: #fafafc; font-size: 13px; font-weight: 800; }
  .pulse-pv-empty-text { color: #a1a1b2; font-size: 12px; line-height: 1.4; margin: 0; }
  .pulse-pv-empty-action { border: 0; border-radius: 8px; margin-top: 4px; }
  .pulse-pv-list { display: grid; }
  /* My Moments ›: a 24 px tall target (G10) that takes no more room than its 16 px line. */
  button.pulse-my-moments-link { margin-block: -4px; padding-block: 4px; }
  /* Past streams folds to its header (D1 ★A): the header is the button, the subtitle and rows slide in 200 ms, none under reduced motion.
     The fold takes back the card's own row gap (10 px; 4 px floating below), so a folded card is one line with even edges. */
  .pulse-past-island { --pv-gap: 10px; }
  .placement-bottom.mode-expanded .pulse-past-island { --pv-gap: 4px; }
  .pulse-pv-head { align-items: center; all: unset; box-sizing: border-box; cursor: pointer; display: flex; gap: 6px; width: 100%; }
  .pulse-pv-head:focus-visible { border-radius: 6px; outline: 2px solid ${theme.accentSoft}; outline-offset: 2px; }
  .pulse-pv-n { color: ${theme.textMuted}; font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 700; }
  .pulse-pv-head .pulse-tm-chevron { color: #9090a5; margin-left: auto; transition: rotate 200ms cubic-bezier(.2, .7, .2, 1); }
  .pulse-pv-head[aria-expanded="true"] .pulse-tm-chevron { rotate: 90deg; }
  .pulse-pv-fold { display: grid; grid-template-rows: 0fr; margin-top: calc(-1 * var(--pv-gap)); min-width: 0; transition: grid-template-rows 200ms cubic-bezier(.2, .7, .2, 1); }
  .pulse-pv-fold[data-open] { grid-template-rows: 1fr; }
  /* Folded, the rows are hidden (out of the tab order) once the slide ends. */
  .pulse-pv-fold > div { display: grid; gap: var(--pv-gap); min-height: 0; min-width: 0; overflow: clip; overflow-clip-margin: 4px; padding-top: 2px; transition: visibility 0s 200ms; visibility: hidden; }
  .pulse-pv-fold[data-open] > div { transition-delay: 0s; visibility: visible; }
  .pulse-pv-sub { color: ${theme.textMuted}; font-size: 11px; font-weight: 600; line-height: 1.35; margin: 0; }
  @media (prefers-reduced-motion: reduce) { .pulse-pv-fold, .pulse-pv-fold > div, .pulse-pv-head .pulse-tm-chevron { transition: none; } }
  .pulse-pv-row { container-type: inline-size; min-width: 0; }
  .pulse-pv-main { align-items: center; background: transparent; border: 0; color: #fafafc; cursor: pointer; display: flex; font: inherit; gap: 10px; min-width: 0; padding: 7px 10px; text-align: left; transform: none !important; width: 100%; }
  .pulse-pv-row > .pulse-pv-main:focus-visible { outline-offset: -2px; }
  .pulse-pv-thumb-wrap { align-items: center; aspect-ratio: 16 / 9; background: #101014; border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 6px; display: flex; flex-shrink: 0; justify-content: center; overflow: hidden; width: 64px; }
  .pulse-pv-thumb { display: block; height: 100%; object-fit: cover; width: 100%; }
  /* No picture: a plain tile, the same quiet fill as an empty game card's box art. */
  .pulse-pv-thumb-wrap:empty { background: rgba(255, 255, 255, 0.06); border-color: transparent; }
  .pulse-pv-copy { display: grid; flex: 1; gap: 3px; min-width: 0; }
  .pulse-pv-title { display: -webkit-box; font-size: 12.5px; font-weight: 600; line-height: 1.3; overflow: hidden; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 1; }
  .pulse-pv-row[data-open] .pulse-pv-title { -webkit-line-clamp: unset; }
  .pulse-pv-meta { color: #9090a5; font-size: 11.5px; font-variant-numeric: tabular-nums; font-weight: 500; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-pv-meta[data-live] { color: ${theme.accentSoft}; }
  .pulse-pv-main .pulse-tm-chevron { color: #9090a5; }
  .pulse-pv-reveal { display: grid; grid-template-rows: 0fr; visibility: hidden; }
  .pulse-pv-row[data-open] .pulse-pv-reveal { grid-template-rows: 1fr; visibility: visible; }
  .pulse-pv-reveal > div { min-height: 0; overflow: hidden; }
  @media (prefers-reduced-motion: no-preference) {
    .pulse-pv-reveal { transition: grid-template-rows var(--pulse-motion-data) var(--pulse-ease-standard), visibility 0s var(--pulse-motion-data); }
    .pulse-pv-row[data-open] .pulse-pv-reveal { transition-delay: 0s; }
  }
  .pulse-past-vod-actions { display: flex; flex-wrap: wrap; gap: 6px; padding: 2px 10px 10px 84px; }
  .pulse-past-vod-actions > .pulse-quiet-btn { --pulse-btn-h: 28px; font-size: 12px; gap: 5px; padding: 0 10px; }
  @container (max-width: 300px) { .pulse-past-vod-actions { padding-left: 10px; } }
`
}

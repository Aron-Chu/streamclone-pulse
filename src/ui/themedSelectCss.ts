/** The panel's menu (PulseThemedSelect): a grey pill that opens a dark rounded list, a white tick on the picked line. No outlines. */
export const themedSelectCss = `
  .pulse-themed-select { align-items: center; display: inline-flex; flex-shrink: 0; gap: 6px; max-width: 100%; position: relative; }
  .pulse-themed-select[data-full] { align-items: stretch; display: grid; gap: 6px; width: 100%; }
  .pulse-themed-select-label { color: #adadb8; font-size: 11px; font-weight: 800; }
  .pulse-themed-select-trigger { font-family: inherit; align-items: center; background: rgb(255 255 255 / .12); border: 0; border-radius: 99px; color: #fff; cursor: pointer; display: inline-flex; font-size: 11px; font-weight: 700; gap: 8px; line-height: 1.2; max-width: 100%; min-width: 92px; min-height: 30px; padding: 5px 12px; text-align: left; transition: background var(--pulse-motion-interactive, .12s) ease-out; }
  .pulse-themed-select-trigger:is(:hover:not(:disabled), [aria-expanded="true"]) { background: rgb(255 255 255 / .2) !important; }
  .pulse-themed-select[data-full] .pulse-themed-select-trigger { justify-content: space-between; width: 100%; }
  .pulse-themed-select-trigger:disabled, .pulse-themed-select-option:disabled { cursor: default; opacity: 0.55; }
  .pulse-themed-select-value { flex: 1; font-variant-numeric: tabular-nums; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse-themed-select-chevron { flex-shrink: 0; fill: none; height: 10px; opacity: .7; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; transition: transform var(--pulse-motion-interactive, .12s) ease-out; width: 10px; }
  .pulse-themed-select-chevron[data-open="true"] { transform: rotate(180deg); }
  .pulse-themed-select-menu { animation: pulse-select-menu-enter var(--pulse-motion-data, .2s) ease-out both; background: #232325; border: 0; border-radius: 16px; box-shadow: 0 16px 40px rgb(0 0 0 / .55); box-sizing: border-box; display: grid; font-size: 11px; gap: 2px; list-style: none; margin: 0; max-height: 220px; min-width: 100%; overflow-y: auto; padding: 6px; pointer-events: auto; position: absolute; right: 0; scrollbar-width: none; top: calc(100% + 4px); transform-origin: top right; z-index: 40; }
  .pulse-themed-select-option { font-family: inherit; align-items: center; background: transparent; border: 0; border-radius: 10px; color: #c9c9ce; cursor: pointer; display: flex; font-size: inherit; font-weight: 600; gap: 20px; justify-content: space-between; min-height: 32px; padding: 6px 12px; text-align: left; transition: background var(--pulse-motion-interactive, .12s) ease-out; width: 100%; }
  .pulse-themed-select-option svg { fill: none; flex-shrink: 0; height: 12px; stroke: #fff; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 12px; }
  .pulse-themed-select-option[aria-selected="true"] { color: #fff; }
  .pulse-themed-select-option:hover:not(:disabled) { background: rgb(255 255 255 / .1) !important; }
  .pulse-themed-select-option[data-active="true"] { background: rgb(255 255 255 / .16) !important; color: #fff; }
`

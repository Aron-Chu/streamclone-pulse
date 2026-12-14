/**
 * One button set (board settings-motion, B1/B2) for all three style systems:
 * the Pulse panel and the options page take it through theme.ts, the popup
 * through popupStyles.ts with its own colours. Kinds, by class:
 *   .pulse-primary-btn    Primary: filled accent, one per view
 *   .pulse-secondary-btn  Secondary: accent tint
 *   .pulse-quiet-btn      Quiet: outlined
 *   .pulse-icon-btn       Icon: square, 32 px (a bar may set --pulse-btn-h)
 *   .pulse-link-btn       Link out: text, then ↗ in the copy
 * A Quiet button that goes somewhere ends in an icon (ButtonIcon, board
 * settings-roomy ★3A): 30 px, 12.5 px text, the icon grey until hover.
 * States: hover, press (scale .97 at the fast token), focus (each page's one
 * shared ring), off (:disabled or aria-disabled) and busy (aria-busy: the label
 * hides but keeps its width while a ring turns). Busy is only for a button
 * that waits on the network, and its result is the caller's copy.
 * Also the switch (MO3: the knob settles) and the two-part Choice.
 * Colours come in as tokens so the panel keeps its Twitch light twins and the
 * popup its light scheme. Keep explanatory comments out of the CSS.
 */
export interface ButtonPaint {
  /** Quiet and Icon text, and their hover text. */
  fg: string
  fgHi: string
  /** Quiet outline, Icon outline, and both outlines on hover. */
  line: string
  edge: string
  lineHi: string
  /** Icon ground at rest; Quiet and Icon ground on hover. */
  wash: string
  hover: string
  /** Secondary text; Link text and its hover. */
  ink: string
  link: string
  linkHi: string
  /** The switch track when off. */
  track: string
}

/** How long a network button shows its result ("Connected") before its label returns. */
export const BUTTON_RESULT_MS = 1_400

const KINDS = '.pulse-primary-btn,.pulse-secondary-btn,.pulse-quiet-btn,.pulse-icon-btn'
const ALL = `:is(${KINDS},.pulse-link-btn)`
const LIVE = ':not(:disabled,[aria-disabled="true"],[aria-busy="true"])'
const T = (prop: string) => `${prop} var(--pulse-motion-interactive) var(--pulse-ease-standard)`

export const buttonSetCss = (p: ButtonPaint): string => `
:is(${KINDS}){-webkit-tap-highlight-color:transparent;align-items:center;appearance:none;border:1px solid transparent;border-radius:9px;box-sizing:border-box;cursor:pointer;display:inline-flex;flex:none;font-family:inherit;font-size:13px;font-weight:600;gap:7px;height:var(--pulse-btn-h,34px);justify-content:center;line-height:1;padding:0 14px;position:relative;text-decoration:none;white-space:nowrap;transition:${['background-color', 'border-color', 'color', 'filter', 'opacity', 'transform'].map(T).join()}}
${ALL}:active${LIVE}{transform:scale(.97);transition-duration:var(--pulse-motion-fast);transition-timing-function:var(--pulse-ease-out)}
${ALL}:is(:disabled,[aria-disabled="true"]){cursor:not-allowed;filter:none;opacity:.45;transform:none}
.pulse-primary-btn{background:var(--pulse-accent-strong,#7c3aed);color:var(--pulse-on-accent,#fff)}
.pulse-primary-btn:hover${LIVE}{filter:brightness(.88)}
.pulse-primary-btn:active${LIVE}{filter:brightness(.76)}
.pulse-secondary-btn{background:rgba(var(--pulse-accent-rgb,139,92,246),.14);border-color:rgba(var(--pulse-accent-rgb,139,92,246),.32);color:${p.ink}}
.pulse-secondary-btn:hover${LIVE}{background:rgba(var(--pulse-accent-rgb,139,92,246),.2);border-color:rgba(var(--pulse-accent-rgb,139,92,246),.5)}
.pulse-quiet-btn{background:none;border-color:${p.line};color:${p.fg}}
.pulse-icon-btn{background:${p.wash};border-color:${p.edge};color:${p.fg};height:var(--pulse-btn-h,32px);padding:0;width:var(--pulse-btn-h,32px)}
:is(.pulse-quiet-btn,.pulse-icon-btn):hover${LIVE}{background:${p.hover};border-color:${p.lineHi};color:${p.fgHi}}
.pulse-quiet-btn:has(>.pulse-btn-i){--pulse-btn-h:30px;font-size:12.5px;font-weight:500;gap:6px;padding:0 9px 0 12px}
.pulse-btn-i{fill:none;flex:none;height:14px;opacity:.68;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:2.4;transition:${T('color')},${T('opacity')};width:14px}
.pulse-quiet-btn:hover${LIVE}>.pulse-btn-i{color:rgb(var(--pulse-accent-soft-rgb,196,181,253));opacity:1}
.pulse-link-btn{align-items:center;appearance:none;background:none;border:0;border-radius:4px;color:${p.link};cursor:pointer;display:inline-flex;font-family:inherit;font-size:13px;font-weight:600;gap:4px;padding:4px 2px;text-decoration:none;text-underline-offset:3px;transition:${T('color')},${T('opacity')}}
.pulse-link-btn:hover${LIVE}{color:${p.linkHi};text-decoration:underline}
:is(${KINDS})[aria-busy="true"]{color:transparent!important;cursor:progress}
:is(${KINDS})[aria-busy="true"]::after{animation:pulse-btn-spin 700ms linear infinite;border:2px solid rgba(var(--pulse-accent-soft-rgb,196,181,253),.3);border-radius:50%;border-top-color:${p.ink};box-sizing:border-box;content:"";height:14px;position:absolute;width:14px}
.pulse-primary-btn[aria-busy="true"]::after{border-top-color:var(--pulse-on-accent,#fff)}
@keyframes pulse-btn-spin{to{transform:rotate(360deg)}}
.pulse-settings-toggle{appearance:none;background:${p.track};border:0;border-radius:999px;box-sizing:border-box;cursor:pointer;flex:none;height:20px;margin:0;position:relative;transition:${T('background-color')};width:34px}
.pulse-settings-toggle:checked{background:var(--pulse-accent,#8b5cf6)}
.pulse-settings-toggle::after{background:#fff;border-radius:50%;box-shadow:0 1px 2px rgba(0,0,0,.4);content:"";height:14px;left:3px;position:absolute;top:3px;transition:transform var(--pulse-motion-data) var(--pulse-ease-settle);width:14px}
.pulse-settings-toggle:checked::after{background:var(--pulse-on-accent,#fff);transform:translateX(14px)}
.pulse-settings-toggle:disabled{cursor:not-allowed;opacity:.45}
@media (prefers-reduced-motion:reduce){${ALL},.pulse-btn-i,.pulse-settings-toggle,.pulse-settings-toggle::after{transition:none}${ALL}:active${LIVE}{transform:none}:is(${KINDS})[aria-busy="true"]::after{animation:none}}
`

/**
 * The Choice: a two-part segmented control whose thumb slides to the chosen
 * part (data token, ease-out). `group` is the radiogroup selector; its parts
 * are its buttons, and `active` marks the chosen one for its colour.
 */
export const choiceCss = (group: string, active: string, p: { ground: string; line: string; thumb: string; fg: string; fgOn: string }): string => `
${group}{background:${p.ground};border:1px solid ${p.line};border-radius:9px;display:inline-grid;gap:0;grid-auto-columns:1fr;grid-auto-flow:column;isolation:isolate;padding:3px;position:relative}
${group}::before{background:${p.thumb};border:1px solid rgba(var(--pulse-accent-rgb,139,92,246),.55);border-radius:6px;bottom:3px;box-sizing:border-box;content:"";left:3px;position:absolute;top:3px;transition:transform var(--pulse-motion-data) var(--pulse-ease-out);width:calc(50% - 3px);z-index:-1}
${group}:has(> :nth-child(2)[aria-checked="true"])::before{transform:translateX(100%)}
${group} > button{background:none;border:0;border-radius:6px;color:${p.fg};cursor:pointer;font-family:inherit;font-size:12.5px;font-weight:600;justify-content:center;min-height:0;padding:6px 12px;transition:${T('color')};white-space:nowrap}
${group} ${active}{background:none;color:${p.fgOn}}
@media (prefers-reduced-motion:reduce){${group}::before,${group} > button{transition:none}}
`

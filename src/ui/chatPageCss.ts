import { theme } from './theme.ts'

/**
 * Settings > Chat's own styles (src/ui/ChatPage.tsx). They ship with the page
 * in content/chat-page.js; the cards, buttons and fields keep the Settings
 * window's.
 */
const ACCENT = 'rgb(var(--pulse-accent-rgb,139,92,246))'

export const CHAT_PAGE_CSS = `
.pulse-cp-stick{position:sticky;top:-24px;z-index:2;margin:-10px -4px 8px;padding:10px 4px 6px;background:${theme.bgCanvas}}
.pulse-cp-chat{background:#18181b;border-radius:10px;padding:7px 0;color:#efeff1;font:13px/20px ${theme.font};box-shadow:inset 0 0 0 1px rgba(255,255,255,.1)}
.pulse-cp-chat .pulse-cp-line{position:relative;padding:4px 16px;overflow-wrap:anywhere}
.pulse-cp-name{color:#bf94ff;font-weight:700}
.pulse-cp-name[data-who=kestrel_fm]{color:#ff7f50}
.pulse-cp-name[data-who=mothwing]{color:#9acd32}
.pulse-cp-stick .pulse-sw-hint{margin:8px 0 0;line-height:1.4}
.pulse-cp-type{display:flex;align-items:center;gap:8px;margin-top:8px}
.pulse-cp-type label{color:${theme.textSecondary};font-size:13px;font-weight:600}
.pulse-cp-type input.pulse-settings-title-input{flex:1 1 120px;min-width:0;height:32px;font:13px ui-monospace,SFMono-Regular,Menlo,monospace}
.pulse-cp-type button:disabled{opacity:.55;cursor:default}
.pulse-cp-type button{--pulse-btn-h:32px;flex:none;min-width:78px;white-space:nowrap}
.pulse-sw .pulse-cp-make{padding-bottom:14px}
.pulse-sw .pulse-cp-make>*{border-top:0}
.pulse-sw .pulse-cp-make>.pulse-sw-hint{margin:14px 0 0;color:${theme.textSecondary}}
.pulse-cp-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px}
.pulse-sw .pulse-cp-head .pulse-sw-ct{margin:0;color:${theme.textPrimary};font-size:14px}
.pulse-cp-head button,.pulse-cp-about button{--pulse-btn-h:30px;flex:none}
.pulse-cp-slots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.pulse-cp-slots button{display:grid;gap:1px;padding:9px 13px 10px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:rgba(255,255,255,.03);color:${theme.textSecondary};font:500 13px/18px ${theme.font};text-align:left;cursor:pointer}
.pulse-cp-slots b{overflow:hidden;color:${theme.textPrimary};font-size:16px;font-weight:700;line-height:22px;text-overflow:ellipsis;white-space:nowrap}
.pulse-cp-slots button:hover{border-color:rgba(255,255,255,.28)}
.pulse-cp-slots button[aria-selected=true]{border-color:${ACCENT};background:rgba(var(--pulse-accent-rgb,139,92,246),.16);color:${theme.textPrimary}}
.pulse-cp-about{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:14px 0 8px}
.pulse-cp-about p{margin:0;color:${theme.textSecondary};font-size:13px;line-height:18px}
.pulse-cp-about button.pulse-quiet-btn[aria-checked=true]{background:${theme.textPrimary};color:${theme.bgCanvas}}
.pulse-cp-tiles{display:flex;flex-wrap:wrap;gap:8px}
.pulse-cp-tiles>button{flex:1 1 86px}
.pulse-cp-tiles>button[data-v=tape]{flex-basis:122px}
.pulse-cp-four{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.pulse-cp-three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.pulse-cp-family{display:grid;gap:6px;margin-top:14px}
.pulse-cp-about+.pulse-cp-family{margin-top:0}
.pulse-cp-family>p{margin:0;color:${theme.textPrimary};font-size:13px;font-weight:600;line-height:18px}
.pulse-cp-tile{position:relative;display:grid;align-items:center;min-width:0;min-height:52px;padding:0;border:1px solid rgba(255,255,255,.1);border-radius:10px;background:#18181b;color:#efeff1;cursor:pointer;overflow:hidden;scroll-margin:240px 0 16px}
.pulse-cp-tile .pulse-cp-line{position:relative;padding:5px 12px;font:600 14px/20px ${theme.font};text-align:center}
.pulse-cp-framed{min-height:88px;grid-template-rows:minmax(0,1fr) auto;padding-bottom:8px}
.pulse-cp-framed .pulse-cp-line{padding-inline:18px;text-align:left}
.pulse-cp-framed>b{color:${theme.textPrimary};font:600 13px/18px ${theme.font}}
.pulse-cp-tile:hover{border-color:rgba(255,255,255,.3)}
.pulse-cp-tile[aria-checked=true]{border-color:${ACCENT};box-shadow:0 0 0 1px ${ACCENT}}
:is(.pulse-cp-tile,.pulse-cp-slots button,.pulse-cp-about button):focus-visible{outline:2px solid ${theme.accentSoft};outline-offset:2px}
@media (max-width:640px){
.pulse-cp-stick{top:-14px}
.pulse-cp-type{display:grid;grid-template-columns:minmax(0,1fr) auto}
.pulse-cp-type input.pulse-settings-title-input{width:100%;box-sizing:border-box}
.pulse-cp-stick .pulse-cp-line:first-child,.pulse-cp-type label{display:none}
.pulse-cp-family .pulse-cp-tiles>button{flex-basis:40%}
.pulse-cp-slots button{padding:8px 10px}
.pulse-cp-four{grid-template-columns:repeat(2,minmax(0,1fr))}
}
`

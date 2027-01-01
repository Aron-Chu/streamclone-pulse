import { theme } from './theme.ts'

/**
 * Settings > Chat's own styles (src/ui/ChatPage.tsx). They ship with the page
 * in content/chat-page.js; the cards, buttons and fields keep the Settings
 * window's.
 */

export const CHAT_PAGE_CSS = `
.pulse-cp-room{container-type:inline-size}
.pulse-cp-page{display:grid;grid-template-columns:minmax(0,1fr)}
.pulse-cp-stick{box-sizing:border-box;min-width:0;margin:0 0 16px;padding:10px 12px 12px;border-radius:20px;background:#1f1f21}
.pulse-cp-chat{background:#18181b;border-radius:14px;padding:7px 0;color:#efeff1;font:13px/20px ${theme.font}}
.pulse-cp-chat .pulse-cp-line{position:relative;padding:4px 16px;overflow-wrap:anywhere}
.pulse-cp-name{color:#bf94ff;font-weight:700}
.pulse-cp-name[data-who=kestrel_fm]{color:#ff7f50}
.pulse-cp-name[data-who=mothwing]{color:#9acd32}
.pulse-cp-stick .pulse-sw-hint{margin:8px 0 0;line-height:1.4}
.pulse-cp-type{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;margin-top:8px}
.pulse-cp-type label{grid-column:1/-1;color:${theme.textSecondary};font-size:13px;font-weight:600}
.pulse-cp-type input.pulse-settings-title-input{box-sizing:border-box;width:100%;min-width:0;height:32px;font:13px ui-monospace,SFMono-Regular,Menlo,monospace}
.pulse-cp-type button:disabled{opacity:.55;cursor:default}
.pulse-cp-type button{--pulse-btn-h:32px;min-width:78px;white-space:nowrap}
.pulse-sw .pulse-cp-make{padding-bottom:14px}
.pulse-sw .pulse-cp-make>*{border-top:0}
.pulse-sw .pulse-cp-make>.pulse-sw-hint{margin:14px 0 0;color:${theme.textSecondary}}
.pulse-cp-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px}
.pulse-sw .pulse-cp-head .pulse-sw-ct{margin:0;color:${theme.textPrimary};font-size:14px}
.pulse-cp-head button,.pulse-cp-about button{--pulse-btn-h:30px;flex:none}
.pulse-cp-slots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.pulse-cp-slots button{display:grid;gap:1px;padding:9px 13px 10px;border:0;border-radius:14px;background:rgba(255,255,255,.08);color:${theme.textSecondary};font:500 13px/18px ${theme.font};text-align:left;cursor:pointer}
.pulse-cp-slots b{overflow:hidden;color:${theme.textPrimary};font-size:16px;font-weight:700;line-height:22px;text-overflow:ellipsis;white-space:nowrap}
.pulse-cp-slots button:hover{background:rgba(255,255,255,.12)}
.pulse-cp-slots button[aria-selected=true]{background:rgba(255,255,255,.2);color:${theme.textPrimary}}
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
.pulse-cp-tile{position:relative;display:grid;align-items:center;min-width:0;min-height:52px;padding:0;border:0;border-radius:14px;background:#18181b;color:#efeff1;cursor:pointer;overflow:hidden;scroll-margin:16px 0}
.pulse-cp-tile .pulse-cp-line{position:relative;padding:5px 12px;font:600 14px/20px ${theme.font};text-align:center}
.pulse-cp-framed{min-height:88px;grid-template-rows:minmax(0,1fr) auto;padding-bottom:8px}
.pulse-cp-framed .pulse-cp-line{padding-inline:18px;text-align:left}
.pulse-cp-framed>b{color:${theme.textPrimary};font:600 13px/18px ${theme.font}}
.pulse-cp-tile:hover{background:#232327}
.pulse-cp-tile[aria-checked=true]{background:#3a3a3d}
.pulse-cp-tile[aria-checked=true]::after{content:"";position:absolute;top:6px;right:6px;width:16px;height:16px;border-radius:50%;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 8.4l2.6 2.6L12 5.4' fill='none' stroke='%230b0b0c' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/12px no-repeat}
:is(.pulse-cp-tile,.pulse-cp-slots button,.pulse-cp-about button):focus-visible{outline:2px solid ${theme.accentSoft};outline-offset:2px}
@container (min-width:720px){
.pulse-cp-page{grid-template-columns:minmax(0,1fr) 292px;column-gap:16px;align-items:start}
.pulse-cp-page>*{grid-column:1}
.pulse-cp-page>.pulse-cp-stick{grid-column:2;grid-row:1/span 9;position:sticky;top:0;margin:0}
.pulse-cp-family .pulse-cp-tiles>:is([data-v=tape],:nth-child(5)){max-width:154px}
}
@media (max-width:640px){
.pulse-cp-family .pulse-cp-tiles>button{flex-basis:40%}
.pulse-cp-head{flex-wrap:wrap}
.pulse-cp-slots button{padding:8px;font-size:12px}
.pulse-cp-slots span{overflow:hidden;text-overflow:ellipsis}
.pulse-cp-slots b{font-size:14px}
.pulse-cp-four{grid-template-columns:repeat(2,minmax(0,1fr))}
}
`

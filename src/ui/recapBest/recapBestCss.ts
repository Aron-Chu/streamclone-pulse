import { theme } from '../theme.ts'

/**
 * Top moments and the story, to the lists Aron picked (30 and 31 Dec): the
 * panel's own cards, no outlines, whole pictures. A stream picture never fades
 * into its card and never carries text; a white one turned the card grey.
 */
export const RECAP_CSS = `
.prb>p,.prb-head p,.prb-list,.prb-tl{margin:0;padding:0;list-style:none}
.prb-h{margin:0;color:${theme.textPrimary};font-size:15px;font-weight:700;line-height:1.35}
.prb-mut{color:${theme.textSecondary};font-size:13px;line-height:1.4;font-variant-numeric:tabular-nums}
.prb-shot{position:relative;display:block;overflow:hidden;aspect-ratio:16/9;border-radius:9px;background:rgb(127 127 140/.18)}
.prb-shot>*{height:100%}
.prb-shot img:not(.pmf-tile img,.pmf-big){display:block;width:100%;height:100%;object-fit:cover}
.prb-shot :is(.pmf-chip,.pmf-time,.pmf-peak,.pmf-rail){display:none!important}
.prb-shot .pmf-pic{width:100%;height:100%;aspect-ratio:auto;border-radius:0;background:none}
.prb-tx{display:grid;gap:1px;min-width:0}
.prb-tx b{color:${theme.textPrimary};font-size:15px;font-weight:700;line-height:1.3;letter-spacing:-.01em;overflow-wrap:anywhere}
.prb-swap{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;animation:prb-up .4s cubic-bezier(.2,.8,.2,1) both}
.prb-seen{display:grid}
.prb-seen b{color:${theme.textPrimary};font-size:26px;font-weight:800;line-height:1;letter-spacing:-.035em}
.prb-pill{display:inline-flex;flex:none;align-items:center;justify-content:center;gap:7px;min-height:36px;padding:0 15px;border:0;border-radius:99px;font:inherit;font-size:14px;font-weight:700;line-height:1;white-space:nowrap;cursor:pointer;transition:transform .16s}
.prb-go{background:${theme.textPrimary};color:#111}
.prb-pill:active,button.prb-li:active,button.prb-ev:active{transform:scale(.98)}
:is(.prb-li,.prb-ev,.prb-pill):focus-visible{outline:2px solid ${theme.textPrimary};outline-offset:2px}
.prb-list{display:grid;gap:1px}
.prb .prb-list{margin:0 -6px -4px}
.prb-li{display:flex;align-items:center;gap:12px;width:100%;box-sizing:border-box;padding:4px 6px;border:0;border-radius:12px;background:none;color:inherit;font:inherit;text-align:left}
.prb-shot[data-emote]{display:grid;grid-template:100%/100%;place-items:center;background:#2a2a2d}
.prb-shot[data-emote]>img{width:auto;max-width:88%;height:70%;object-fit:contain}
.prb-li .prb-shot{flex:none;width:84px}
.prb-li .prb-shot[data-emote]~.prb-e{display:none!important}
.prb-li .prb-tx{flex:1}
.prb-tag{margin-left:3px;color:${theme.textSecondary};font-size:13px;font-weight:400;letter-spacing:0}
.prb-e{flex:none}
button.prb-li,button.prb-ev{cursor:pointer;transition:transform .16s,background .16s}
button.prb-li:hover,.prb-li[aria-current],.prb-li[aria-pressed=true],button.prb-ev:hover{background:rgb(127 127 140/.16)}
.prb-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px}
.prb-foot .pulse-tm-more{width:auto;margin:0;color:${theme.textPrimary};text-align:left}
.prb-tl{position:relative;display:grid}
.prb .prb-tl{margin:2px -6px -4px 0}
.prb-tl:before{content:"";position:absolute;left:5px;top:14px;bottom:30px;width:2px;border-radius:9px;background:linear-gradient(#a78bfa,#34d399);opacity:.55;transform-origin:50% 0;animation:prb-line .8s cubic-bezier(.2,.8,.2,1) both}
.prb-tl li{position:relative;padding:var(--gap) 0 0 16px}
.prb-tl li:before{content:"";position:absolute;left:2px;top:calc(var(--gap) + 11px);width:8px;height:8px;border-radius:50%;background:${theme.textSecondary}}
.prb-tl li[data-lead]:before{left:-1px;top:calc(var(--gap) + 8px);width:14px;height:14px;background:#a78bfa}
.prb-ev{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;width:100%;box-sizing:border-box;padding:6px;border:0;border-radius:14px;background:none;color:inherit;font:inherit;text-align:left}
.prb-tl time{color:${theme.textSecondary};font-size:13px;line-height:1.35;font-variant-numeric:tabular-nums}
.prb-ev .prb-shot{width:88px}
.prb-ev .prb-mut{display:flex;align-items:center;gap:6px}
li[data-lead] .prb-ev{grid-template-columns:minmax(0,1fr);gap:9px}
li[data-lead] .prb-tx b{font-size:18px;letter-spacing:-.02em}
li[data-lead] .prb-shot{width:100%;border-radius:12px}
@keyframes prb-up{from{opacity:0;transform:translateY(6px)}}
@keyframes prb-line{from{transform:scaleY(0)}}
@media(prefers-reduced-motion:reduce){.prb,.prb *,.prb *:before{animation:none!important;transition:none!important}}
`

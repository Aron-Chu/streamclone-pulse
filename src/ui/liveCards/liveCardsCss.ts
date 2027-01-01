import { theme } from '../theme.ts'
import { RECAP_CSS } from '../recapBest/recapBestCss.ts'

/** Catch up wears the recap list's own rows; only its fold and the card that reacts are new (mock of 30 Dec). */
export const LIVE_CARDS_CSS = `${RECAP_CSS}
.plc{position:relative;animation:prb-up .4s cubic-bezier(.2,.8,.2,1) both}
.plc-t{display:flex;align-items:center;gap:5px;margin:0 -6px;padding:3px 6px;border:0;border-radius:8px;background:none;color:${theme.textSecondary};font:inherit;font-size:13px;line-height:1.4;text-align:left;cursor:pointer}
.plc-t:hover{color:${theme.textPrimary}}
.plc-t svg{flex:none;transition:transform .28s cubic-bezier(.2,.8,.2,1)}
.plc-t[aria-expanded=true] svg{transform:rotate(180deg)}
.plc-x{flex:none;display:grid;place-items:center;width:28px;height:28px;margin:0 -6px 0 -8px;padding:0;border:0;border-radius:50%;background:none;color:${theme.textSecondary};cursor:pointer}
.plc-x:hover{background:rgb(127 127 140/.2);color:${theme.textPrimary}}
.plc-w{margin-right:auto;min-width:0}
.plc .prb-h{letter-spacing:-.015em}
.plc .prb-go{padding:0 14px}
.plc-f{display:grid;grid-template-rows:0fr;visibility:hidden;transition:grid-template-rows .36s cubic-bezier(.2,.8,.2,1),visibility 0s .36s}
.plc-f>*{min-height:0;overflow:hidden}
.plc-f[data-open]{grid-template-rows:1fr;visibility:visible;transition-delay:0s}
.plc-f .prb-list{margin:8px -6px -4px}
.pln{position:relative;isolation:isolate;overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;justify-content:end;height:124px;margin:0 0 10px;padding:14px;border-radius:24px;corner-shape:superellipse(1.4);background:#141415;color:#fff}
.pln canvas{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .7s}
.pln:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(rgb(0 0 0/.12),rgb(0 0 0/.88) 62%);opacity:0;transition:opacity .7s}
.pln-l{margin:0;color:${theme.textSecondary};font-size:13px;line-height:1.4}
.pln-n{margin:0;font-size:38px;font-weight:800;line-height:1;letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.pln-e{position:absolute;right:14px;bottom:14px;display:flex;opacity:0;transform:scale(.6) rotate(-8deg);transition:opacity .3s,transform .45s cubic-bezier(.2,1.5,.4,1)}
.pln[data-hot] :is(canvas,.pln-e),.pln[data-hot]:after{opacity:1}
.pln[data-hot] .pln-e{transform:none}
.pln[data-hot] .pln-l{color:#e6e6ec}
@media(prefers-reduced-motion:reduce){.plc,.plc *,.pln,.pln *,.pln:after{animation:none!important;transition:none!important}}
`

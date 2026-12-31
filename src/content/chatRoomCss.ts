/**
 * The chat's own extras, beside chatEffectsCss(): Chants, the preview above the
 * chat box, and the FX button with its picker. Settings' Chat page, which draws
 * sample lines, doesn't carry them.
 */
export function chatRoomCss(): string {
  // These frames reserve the right side of a message for an illustration.
  // In a two-column picker scale only its artwork, never the sample or hit area.
  const illustrated = '.sp-fx-ch:is([data-v=outrun],[data-v=vhs],[data-v=tape],[data-v=rune],[data-v=holo],[data-v=ink],[data-v=ticket])'
  // Chants: a 2 px violet rail down the run, drawn as a background so nothing moves; ×N on the newest line.
  return '[data-sp-fx-r]{--sp-r:#a78bfa;background-image:linear-gradient(var(--sp-r),var(--sp-r))!important;background-repeat:no-repeat!important;background-size:2px 100%!important;background-position:9px 0!important}'
    + '[data-sp-fx-r="f"]{background-size:2px calc(100% - 7px)!important;background-position:9px 7px!important}[data-sp-fx-r="l"]{background-size:2px calc(100% - 7px)!important}'
    + '[data-sp-fx-o]{--sp-r:#a78bfa4d}html.tw-root--theme-light [data-sp-fx-r]{--sp-r:#7c3aed}html.tw-root--theme-light [data-sp-fx-o]{--sp-r:#7c3aed4d}'
    + '[data-sp-fx-n]::after{content:"×" attr(data-sp-fx-n);display:inline-grid;place-items:center;box-sizing:border-box;height:18px;min-width:26px;padding:0 6px;margin-left:8px;border-radius:5px;background:#a78bfa29;color:#c4b5fd;font-size:11.5px;font-weight:700;font-style:normal;font-variant-numeric:tabular-nums;line-height:1;vertical-align:1px;animation:sp-fx-pop .16s ease-out}@keyframes sp-fx-pop{from{transform:scale(1.2)}}'
    + 'html.tw-root--theme-light [data-sp-fx-n]::after{background:#7c3aed1f;color:#6d28d9}[data-sp-fx-o] [data-sp-fx-n]::after{background:#ffffff0f;color:#adadb8}html.tw-root--theme-light [data-sp-fx-o] [data-sp-fx-n]::after{background:#0000000d;color:#53535f}'
    // Preview while you type (chatEffectsPreview.ts): a card floating just above the chat box, over the newest lines, so nothing moves.
    + '.sp-fx-pv-at{position:relative;height:0;z-index:1}'
    + '.sp-fx-pv{position:absolute;left:0;right:0;bottom:6px;padding:8px 0 6px;border-radius:14px;background:#232325;box-shadow:0 10px 30px #0000008c;pointer-events:none;animation:sp-fx-pv .18s ease-out}@keyframes sp-fx-pv{from{opacity:0;transform:translateY(4px)}}.sp-fx-pv-out{animation:sp-fx-pv-o .14s ease-in forwards}@keyframes sp-fx-pv-o{to{opacity:0;transform:translateY(2px)}}'
    + '.sp-fx-pv::before{content:"";position:absolute;left:0;right:0;bottom:100%;height:22px;background:linear-gradient(#18181b00,#18181b)}'
    + '.sp-fx-pv-k{margin:0;padding:0 10px;color:#adadb8;font-size:11.5px;line-height:16px;font-weight:600}'
    + '.sp-fx-pv-ln{padding:2px 10px;font-size:14px;line-height:22px;color:var(--color-text-base);overflow-wrap:anywhere}.sp-fx-pv-ph{color:#8b8b96;font-style:italic}'
    + 'html.tw-root--theme-light .sp-fx-pv{background:#f7f7f8;box-shadow:0 10px 30px #00000029}html.tw-root--theme-light .sp-fx-pv::before{background:linear-gradient(#fff0,#fff)}html.tw-root--theme-light .sp-fx-pv-k{color:#53535f}html.tw-root--theme-light .sp-fx-pv-ph{color:#666670}'
    // The FX button (chatEffectsPicker.ts): one of Twitch's 32 px round icon buttons, just left of its emote button; the text keeps clear of it.
    // It and its picker take their colours from these, so the light theme is one rule. None may share a name with a
    // motion's (--sp-i, --sp-k): the picker's line sits inside it, and a colour there made the motions' timing invalid.
    + '.sp-fx-bt-at,.sp-fx-pk{--sp-n:#efeff1;--sp-l:#adadb8;--sp-b:#ffffff38;--sp-f:#ffffff12;--sp-x:#fff;--sp-g:#0e0e10;--sp-e:#ffffff1f}'
    + 'html.tw-root--theme-light .sp-fx-bt-at,html.tw-root--theme-light .sp-fx-pk{--sp-n:#0e0e10;--sp-l:#53535f;--sp-b:#0000002e;--sp-f:#0000000d;--sp-x:#0e0e10;--sp-g:#fff;--sp-e:#0000001a}'
    + '.sp-fx-bt-at{display:inline-block;vertical-align:top}.sp-fx-bt{display:inline-grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:50%;background:none;color:var(--sp-n);cursor:pointer;transition:background-color .12s}'
    + '.sp-fx-bt:hover,.sp-fx-bt[aria-expanded="true"]{background:var(--sp-e)}.sp-fx-bt:focus-visible{outline:2px solid var(--sp-x);outline-offset:1px}'
    + '.chat-input__textarea:has(.sp-fx-bt) .chat-wysiwyg-input-box>div{padding-inline-end:var(--sp-fx-pad,97px)!important}'
    // Its picker: the preview's card, taking clicks.
    + '.sp-fx-pk{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto 1fr auto auto;box-sizing:border-box;max-height:var(--sp-room);overflow:auto;overscroll-behavior:contain;gap:8px;padding:10px;border-radius:16px;pointer-events:auto;container-type:inline-size;scrollbar-width:thin}'
    + '.sp-fx-pk p{display:flex;align-items:center;gap:6px;margin:0;color:var(--sp-l);font-size:12px;line-height:1.35}.sp-fx-pk-h b{color:var(--sp-x);font-size:13px;font-weight:700}.sp-fx-pk-h button{margin-left:auto;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:var(--sp-e);color:var(--sp-x);font-size:18px;cursor:pointer}'
    + '.sp-fx-pk-r{overflow:auto;min-height:66px;max-height:238px;overscroll-behavior:contain;scrollbar-width:thin;color:var(--sp-l);font-size:11.5px;font-weight:600;scroll-padding:4px}.sp-fx-pk-r[hidden]{display:none!important}'
    + '.sp-fx-pk-r>span{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:4px}.sp-fx-sl+.sp-fx-pk-r{min-height:34px}.sp-fx-sl+.sp-fx-pk-r>span{grid-template-columns:repeat(8,minmax(0,1fr));justify-items:center}.sp-fx-pk-r+.sp-fx-pk-r+.sp-fx-pk-r>span{grid-template-columns:repeat(2,minmax(0,1fr))}'
    + '@container(max-width:262px){.sp-fx-sl button{padding:5px 4px;text-align:center}.sp-fx-sl+.sp-fx-pk-r>span{grid-template-columns:repeat(4,minmax(0,1fr))}.sp-fx-pk-r>span{grid-template-columns:repeat(2,minmax(0,1fr))}}'
    + '.sp-fx-ch{display:inline-flex;align-items:center;gap:5px;min-height:24px;padding:0 8px;border:0;border-radius:999px;background:var(--sp-f);color:var(--sp-l);font:inherit;line-height:1;cursor:pointer;transition:background-color .12s,color .12s}'
    + '.sp-fx-ch:hover{background:var(--sp-e);color:var(--sp-x)}.sp-fx-ch[aria-pressed="true"]{background:var(--sp-b);color:var(--sp-x)}.sp-fx-ch[aria-pressed="true"]>span:last-child::before{content:"✓ "}.sp-fx-ch[data-k="c"] i{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;color:#0e0e10;font-size:12px;font-style:normal;font-weight:800;transition:transform .12s}.sp-fx-ch[aria-pressed="true"] i::after{content:"✓"}'
    + '.sp-fx-ch[data-k="c"]{justify-content:center;width:26px;height:26px;min-height:0;padding:0;background:none}.sp-fx-ch[data-k="c"]:is(:hover,[aria-pressed="true"]) i{transform:scale(1.2)}'
    + '.sp-fx-ch[data-v="neon"] i{box-shadow:0 0 0 1.5px #ff7ae2,0 0 6px #ff4fd8}html.tw-root--theme-light .sp-fx-ch[data-v="neon"] i{box-shadow:0 0 0 1.5px #db2777}'
    + '.sp-fx-ch[data-k="m"]{display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;gap:1px;min-height:48px;padding:6px 2px 4px;border-radius:12px;font-size:11.5px;overflow:hidden}.sp-fx-ch .sp-fx-pv-ln{font-weight:700}'
    + '.sp-fx-pk-l{max-height:64px;overflow:auto;overflow-wrap:anywhere;padding:6px 0;border-radius:12px;background:var(--sp-g)}.sp-fx-pk .sp-fx-pv-ln{padding:0}.sp-fx-pk-l .sp-fx-pv-ln{padding:2px 18px}.sp-fx-pk-n{color:var(--sp-n);font-weight:700}'
    + '.sp-fx-sl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;padding:3px;border-radius:14px;background:var(--sp-f)}.sp-fx-sl button{display:grid;grid-template-columns:minmax(0,1fr);gap:1px;padding:5px 8px;border:0;border-radius:11px;background:none;color:var(--sp-l);font:inherit;font-size:11.5px;font-weight:600;line-height:1.3;text-align:left;cursor:pointer}.sp-fx-sl em{font-style:normal;font-weight:700;font-size:12px;color:var(--sp-x)}.sp-fx-sl button[aria-selected="true"]{background:var(--sp-b);color:var(--sp-x)}'
    + '.sp-fx-sl button>*,.sp-fx-ch>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}.sp-fx-ch[data-k="a"]{display:grid;grid-template-columns:minmax(0,1fr);gap:0;min-height:74px;padding:4px 2px 6px;align-content:space-between;border-radius:12px;font-size:12px;overflow:hidden}.sp-fx-ch[data-k="a"]>span:first-child{display:block}.sp-fx-ch[data-k="a"] .sp-fx-pv-ln{display:block;box-sizing:border-box;width:100%;padding-left:16px;text-align:left;line-height:20px;font-size:13px;color:var(--sp-x)}'
    + `@container(max-width:262px){${illustrated} .sp-fr{zoom:.64}${illustrated} .sp-fx-pv-ln{padding-left:12px}}`
    + `@container(max-width:210px){${illustrated} .sp-fr{zoom:.4}${illustrated} .sp-fx-pv-ln{padding-left:8px}}`
    + '.sp-fx-ft{display:flex;gap:6px}.sp-fx-ft button{min-height:30px;min-width:0;padding:4px 12px;border:0;border-radius:99px;background:var(--sp-e);color:var(--sp-x);font:inherit;font-size:12px;font-weight:600;cursor:pointer;overflow-wrap:anywhere}.sp-fx-ft button:last-child{background:none;color:var(--sp-l)}.sp-fx-pk button:focus-visible{outline:2px solid var(--sp-x);outline-offset:1px}'
    + '@media (prefers-reduced-motion:reduce){.sp-fx-pv,[data-sp-fx-n]::after{animation:none!important}.sp-fx-bt,.sp-fx-ch{transition:none}}'
}

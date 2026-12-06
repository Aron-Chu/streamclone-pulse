// @ts-nocheck -- ported from the reviewed backgrounds board, ★E3 Emote night
// (artifacts/extension-polish-audit-20261126/backgrounds-30nov). Its typed boundary is
// src/shared/wallpaperContract.ts, reached only through ./index.ts.
/* ---------- Shelf: Emotes. Made of this stream's own emotes (C.E: pictures at their own size, most used first, with use counts),
   drawn on the viewer's screen only. Each emote keeps its own colours, and small pictures scale with hard pixels so they stay crisp.
   With no pictures yet, each draws only its sky. ---------- */
export function install(WP) {
  const { cv, mixc, css, sstep, TAU, WHITE, glow, pinStars, skyBase, skyStars, putEmote } = WP.H;
  const OWN = { flat: 1, grain: 0, e: 1 }, memo = new Map();
  const once = (id, make) => { if (!memo.has(id)) { if (memo.size > 40) memo.delete(memo.keys().next().value); memo.set(id, make()); } return memo.get(id); };

  /* Points along the picture's edges, spaced out: the stars of the emote constellation. */
  function edgeStars(src, rnd) {
    const N = 64, c = cv(N, N), g = c.getContext('2d'); g.drawImage(src, 0, 0, N, N);
    const d = g.getImageData(0, 0, N, N).data, L = new Float32Array(N * N), cand = [], out = [];
    for (let i = 0; i < N * N; i++) L[i] = d[i * 4 + 3] / 255 * (.25 + .75 * (.2126 * d[i * 4] + .7152 * d[i * 4 + 1] + .0722 * d[i * 4 + 2]) / 255);
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x, e = Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + N] - L[i - N]); if (e > .22) cand.push([x, y, Math.min(1, e)]); }
    for (let i = cand.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [cand[i], cand[j]] = [cand[j], cand[i]]; }
    for (const p of cand) { if (out.length > 90) break; if (out.every(q => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 > 12)) out.push(p); }
    return out.map(([x, y, e]) => [x / N, y / N, e]);
  }

  WP.add('chat', {
    enight: { ...OWN, n: 'Emote night', d: "The top emote is the moon; the others are stars, sized by how much they're used", p: 'none',
      draw(g, C) {
        const { w, h, E, rnd } = C, mx = w - 62, my = C.sky * .5;
        skyBase(g, C, '#0b1226', '#070a16');
        skyStars(g, C, .8, (x, y) => sstep(30, 90, Math.hypot(x - mx, y - my)));
        if (!E.length) return;
        const top = E[0];
        glow(g, mx, my, 92, top.avg, .26); glow(g, mx, my, 34, mixc(top.avg, WHITE, .5), .22);
        putEmote(g, top, mx, my, 44);
        const maxn = E[1] ? E[1].n : 1, spots = [];
        const free = (x, y, s) => Math.hypot(x - mx, y - my) > 44 && spots.every(([a, b, t]) => Math.hypot(a - x, b - y) > (s + t) * .7);
        for (const e of E.slice(1)) {
          const copies = 1 + Math.round(3 * e.n / maxn);
          for (let k = 0; k < copies; k++) for (let tries = 0; tries < 30; tries++) {
            const s = 12 + Math.round(5 * e.n / maxn), zone = rnd();
            const x = zone < .55 ? 10 + rnd() * (w - 20) : (rnd() < .5 ? 4 + rnd() * 6 : w - 10 + rnd() * 6);
            const y = zone < .55 ? 8 + rnd() * (C.sky - 16) : C.sky + rnd() * (h - C.sky - 20);
            if (!free(x, y, s)) continue;
            spots.push([x, y, s]); glow(g, x, y, s * 1.3, e.avg, .22); putEmote(g, e, x, y, s, .95); break;
          }
        }
      } },

    emoon: { ...OWN, n: 'Emote moon', d: 'The top emote hangs large over the open sky, the next few in a row beside it', p: 'glass',
      draw(g, C) {
        const { w, h, E } = C;
        if (!E.length) { skyBase(g, C, '#0d1934', '#080d1c'); skyStars(g, C, .6); return; }
        const top = E[0], c = top.avg;
        g.fillStyle = '#060609'; g.fillRect(0, 0, w, h);
        const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, css(mixc(c, [8, 8, 12], .55))); v.addColorStop(Math.min(.5, C.sky * 1.6 / h), css(mixc(c, [7, 7, 11], .84))); v.addColorStop(Math.min(.8, .42 + C.sky / h), '#08080c'); v.addColorStop(1, '#060609'); g.fillStyle = v; g.fillRect(0, 0, w, h);
        glow(g, w - 70, 20, 190, c, .3);
        g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 24; g.shadowOffsetY = 10; putEmote(g, top, w - 76, 30, 136); g.restore();
        const rest = E.slice(1, 6), maxn = rest[0] ? rest[0].n : 1; let x = 14;
        for (const e of rest) { const s = Math.round(14 + 8 * e.n / maxn); if (x + s > w - 150) break; putEmote(g, e, x + s / 2, C.sky * .56, s, .95); x += s + 9; }
        pinStars(g, w, h, C.rnd, Math.round(w * h / 900), (x, y) => y > C.sky ? .6 : .2, [WHITE]);
      } },

    econst: { ...OWN, n: 'Emote constellation', d: 'The top emote, traced in sharp stars across the open sky', p: 'glass',
      draw(g, C) {
        const { w, E, rnd } = C;
        skyBase(g, C, '#0a1428', '#070b17');
        skyStars(g, C, .7);
        if (!E.length) return;
        const S = Math.min(w * .62, 170), ox = w - S - 12, oy = 6;
        const pts = once(`${WP.epoch}:${C.s}`, () => edgeStars(E[0].img, rnd)), at = pts.map(([x, y, e]) => [ox + x * S, oy + y * S, e]), lim = (S / 64 * 4.6) ** 2;
        glow(g, ox + S / 2, oy + S / 2, S * .7, E[0].avg, .1);
        g.strokeStyle = 'rgba(205,218,255,.28)'; g.lineWidth = .5;
        at.forEach((p, i) => { let best = -1, bd = lim; at.forEach((q, j) => { if (j !== i) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < bd) { bd = d; best = j; } } }); if (best >= 0) { const q = at[best]; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); } });
        for (const [x, y, e] of at) {
          const r = .45 + .85 * e * e, col = mixc(WHITE, E[0].avg, .2 + .25 * rnd());
          if (e > .7) glow(g, x, y, r * 4.5, col, .3);
          g.fillStyle = css(mixc(col, WHITE, .5), .95); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        }
      } },
  });
}

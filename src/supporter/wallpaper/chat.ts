// @ts-nocheck -- ported from the reviewed backgrounds board, ★E3 Emote night
// (artifacts/extension-polish-audit-20261126/backgrounds-30nov). Its typed boundary is
// src/shared/wallpaperContract.ts, reached only through ./index.ts.
/* ---------- Shelf: Emotes. Made of this stream's own emotes (C.E: pictures at their own size, most used first, with use counts),
   drawn on the viewer's screen only. Each emote keeps its own colours, and small pictures scale with hard pixels so they stay crisp.
   With no pictures yet, each draws only its sky. ---------- */
export function install(WP) {
  const { mixc, css, sstep, WHITE, COOL, vgrad, glow, fieldIn, skyBase, skyStars, putEmote } = WP.H;
  const OWN = { flat: 1, grain: 0, e: 1 };

  /* Emote harbour and Emote reel are drawn for where a wallpaper is seen on Twitch: only a 32 px strip of open sky (T) shows
     plainly; below it the cards show colour and light, not detail. lit: an emote's colour at full light, its hue kept.
     out: the most used in the middle, the rest alternating outwards from it, the seed choosing the side that starts. */
  const T = 32, lit = c => { const m = Math.max(...c, 1); return c.map(v => v * 235 / m); }, across = (e, H) => H * e.w / e.h;
  const out = (list, rnd) => { const f = rnd() < .5, o = []; list.forEach((x, i) => (i & 1) ^ f ? o.unshift(x) : o.push(x)); return o; };

  /* The open sky above the header card on Twitch (32 px since ★G1, 10 Dec): Emote night keeps every emote
     inside it, whole, so none is cut by the card or blurred by its frost. An emote fitted in a W×H box keeps its shape. */
  const OPEN = 32, fit = (g, e, x, y, W, H, a) => putEmote(g, e, x, y, Math.max(e.w, e.h) * Math.min(W / e.w, H / e.h), a);
  WP.add('chat', {
    /* The top emote is the moon at the right of the open sky, in a thin halo ring; the next six are stars to its left,
       the most used largest and brightest. Below, a quiet night
       lit by the top emote's colour. */
    enight: { ...OWN, n: 'Emote night', d: "The top emote is the moon; the others are stars, sized by how much they're used", p: 'none',
      draw(g, C) {
        const { w, h, E, rnd } = C, mx = w - 38, my = OPEN / 2;
        skyBase(g, C, '#0c1430', '#070a16');
        if (!E.length) { skyStars(g, C, .8); return; }
        const top = E[0], c = mixc(top.avg, WHITE, .55), R = 46, ring = g.createRadialGradient(mx, my, R - 5, mx, my, R + 5);
        glow(g, mx, my + 30, 200, mixc(top.avg, COOL, .4), .15);
        skyStars(g, C, .75, (x, y) => sstep(20, 56, Math.hypot(x - mx, y - my)));
        ring.addColorStop(0, css(c, 0)); ring.addColorStop(.62, css(c, .17)); ring.addColorStop(1, css(c, 0));
        g.fillStyle = ring; g.fillRect(mx - R - 6, my - R - 6, R * 2 + 12, R * 2 + 12);
        glow(g, mx, my, 38, c, .3); fit(g, top, mx, my, 58, 27);
        const rest = E.slice(1, 7), maxn = rest[0] ? rest[0].n : 1, spots = [[mx, my, 40, 18]];
        for (const e of rest) {
          const u = (e.n / maxn) ** .75, H = 10 + 11 * u, k = Math.min(H * 2 / e.w, H / e.h), hw = e.w * k / 2, hh = e.h * k / 2;
          for (let t = 0; t < 50; t++) {
            const x = 9 + hw + rnd() * (mx - 50 - 2 * hw), y = hh + 3 + rnd() * Math.max(0, OPEN - 2 * hh - 7);
            if (spots.every(([p, q, a, b]) => Math.abs(p - x) > hw + a + 13 || Math.abs(q - y) > hh + b + 3)) {
              spots.push([x, y, hw, hh]); glow(g, x, y, hh * 2.5, e.avg, .22); fit(g, e, x, y, H * 2, H, .82 + .15 * u); break;
            }
          }
        }
      } },

    eharbour: { ...OWN, n: 'Emote harbour', d: 'Emotes as lights on a far shore, each reflected down the water in its own colour', p: 'none',
      draw(g, C) {
        const { w, h, E, rnd } = C, hz = 26, c0 = E[0] ? lit(E[0].avg) : [150, 170, 220], row = [];
        vgrad(g, w, h, [[0, '#090c18'], [Math.min(1, hz / h), css(mixc([18, 20, 36], c0, .3))], [Math.min(1, hz / h), css(mixc([10, 13, 24], c0, .14))], [Math.min(1, 160 / h), '#070910'], [1, '#040509']]);
        for (let i = w / 4; i-- > 0;) { g.fillStyle = css(WHITE, .15 + .7 * rnd() ** 3); g.fillRect(rnd() * w, rnd() * (hz - 5), .8, .8); }
        /* The shore: as many as fit, sized by use, spaced evenly give or take. */
        for (const e of E) { const k = Math.sqrt(e.n / E[0].n), H = 12 + 10 * k | 0, W = across(e, H); if (row.reduce((s, r) => s + r.W + 10, W + 16) > w) break; row.push({ e, k, H, W }); }
        const gap = (w - row.reduce((s, r) => s + r.W, 0)) / (row.length + 1); let x = gap;
        for (const r of out(row, rnd)) { r.x = x + r.W / 2 + (rnd() - .5) * gap * .6; x += r.W + gap; }
        g.globalCompositeOperation = 'lighter';
        for (const r of row) {
          const c = lit(r.e.avg), L = (h - hz) * (.3 + .7 * r.k ** 1.5), sw = Math.max(8, r.W * .6);
          glow(g, r.x, hz - r.H / 2, r.H * 2.2, c, .14 * (1 + r.k));
          /* A soft column, so the cards show the colour, and sharp glints, so the gaps and the bare picture show the water;
             the glints fade in below the waterline, so the strip shows light there, not marks. */
          g.save(); g.beginPath(); g.rect(0, hz, w, h); g.clip(); g.translate(r.x, hz); g.scale(sw * 1.6, L); glow(g, 0, 0, 1, c, .33 * (1 + r.k) * (1 - sstep(140, 235, Math.min(...c)) * .6)); g.restore();
          for (let y = hz + 2; y < hz + L; y += 1.4 + (y - hz) * .016) for (let i = 1 + rnd() * 2.4 | 0, f = (y - hz) / L, len; i--;) {
            len = 1 + rnd() * sw * (.4 + f) | 0;
            g.fillStyle = css(mixc(c, WHITE, .5 - f / 2), (.95 - .8 * f) * rnd() ** .6 * (.4 + .6 * r.k) * sstep(4, 16, y - hz));
            g.fillRect(r.x + (rnd() - .5) * sw * (1 + 2.4 * f) - len / 2 | 0, y | 0, len, 1);
          }
        }
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = css(mixc(c0, WHITE, .5), .25); g.fillRect(0, hz, w, 1);
        for (const r of row) putEmote(g, r.e, r.x, hz - 1 - r.H / 2, r.H * Math.max(1, r.e.w / r.e.h));
      } },

    ereel: { ...OWN, n: 'Emote reel', d: "This stream's emotes on a strip of film, the top one's light falling down the panel", p: 'none',
      draw(g, C) {
        const { w, h, E, rnd } = C, fr = [];
        vgrad(g, w, h, [[0, '#0c0b0d'], [.4, '#08080a'], [1, '#050506']]);
        /* One frame per emote, as many as fit (one too wide is passed over), the most used in the middle; the spare
           frames go last, so out() puts them at the ends: blank, like film leader, so no emote is ever shown twice. */
        let s = w - 5, x;
        for (const e of E) { const W = Math.min(64, Math.max(21, across(e, 19) + 4)); if (W + 3 <= s) s -= W + 3, fr.push({ e, W }); }
        for (x = s / 26 | 0; x--;) fr.push({ W: 23, e: 0 });
        x = 4 + s % 26 / 2;
        for (const f of out(fr, rnd)) f.x = x, x += f.W + 3;
        const top = fr.find(f => f.e === E[0]), c = top ? mixc(lit(top.e.avg), WHITE, .3) : [255, 236, 214];
        /* The beam: from the top one's frame, widening down the panel in its colour, with dust in it. */
        const bx = top ? top.x + top.W / 2 : w / 2, bw = top ? top.W / 2 : 12, lean = (rnd() - .5) * w * .35;
        g.globalCompositeOperation = 'lighter';
        fieldIn(g, w, h, .25, (x, y, o) => { const t = (y - T) / (h - T); [o[0], o[1], o[2]] = c; o[3] = t < 0 ? 0 : 255 * (1 - sstep(.15, 1, Math.abs(x - bx - lean * t) / (bw + t * w * .6))) * (.45 - .34 * t ** .4); }, T - 2);
        glow(g, bx, T, 34, c, .22);
        for (let i = w * h / 2400, t; i-- > 0;) { t = rnd() ** .7; g.fillStyle = css(c, (.15 + .5 * rnd()) * (1 - t * .6)); g.fillRect(bx + lean * t + (rnd() - .5) * 2 * (bw + t * w * .5), T + t * (h - T), 1, 1); }
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = '#14110e'; g.fillRect(0, 1, w, 30);
        g.fillStyle = 'rgba(255,236,214,.2)';
        for (let x = 2.5; x < w; x += 7) { g.fillRect(x, 2.5, 3.5, 2.4); g.fillRect(x, 26.6, 3.5, 2.4); }
        for (const f of fr) {
          g.fillStyle = f.e ? css(mixc([20, 17, 14], lit(f.e.avg), f === top ? .5 : .3)) : '#1a1714'; g.fillRect(f.x, 6.5, f.W, 19);
          f.e && putEmote(g, f.e, f.x + f.W / 2, 16, 19 * Math.max(1, f.e.w / f.e.h), f === top ? 1 : .82);
        }
      } },
  });
}

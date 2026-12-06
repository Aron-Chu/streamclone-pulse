// @ts-nocheck -- ported unchanged in substance from the reviewed looks board
// (artifacts/extension-polish-audit-20261126/looks). Its typed boundary is
// src/shared/wallpaperContract.ts, reached only through ./index.ts.
/* ---------- Shelf: Art & patterns. Our own drawings after public-domain paintings and prints, and patterns centuries old (Contours, Ink, Silk and Mesh are in wallpapers.js). Ported from the reviewed looks board. ---------- */
export function install(WP) {
  const { mixc, css, sstep, darkFoot } = WP.H;
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0], WARMY = [250, 214, 120];
  const sky = (g, w, y1, stops) => { const s = g.createLinearGradient(0, 0, 0, y1); for (const [t, c] of stops) s.addColorStop(t, css(c)); g.fillStyle = s; g.fillRect(0, 0, w, y1); };
  const glow = (g, x, y, r, col, a) => { if (r <= 0) return; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, css(col, a)); gr.addColorStop(.3, css(col, a * .4)); gr.addColorStop(1, css(col, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const disc = (g, x, y, r, col, a = 1) => { g.fillStyle = css(col, a); g.beginPath(); g.arc(x, y, Math.max(0, r), 0, 6.2832); g.fill(); };
  /* One brush dab: a short round-capped stroke. */
  const dab = (g, x, y, len, wid, ang, col, a) => { const c = Math.cos(ang) * len / 2, s = Math.sin(ang) * len / 2; g.strokeStyle = css(col, a); g.lineWidth = Math.max(.8, wid); g.beginPath(); g.moveTo(x - c, y - s); g.lineTo(x + c, y + s); g.stroke(); };

  WP.add('art', {
    /* A harbour in morning fog, all brush dabs: a small orange sun high up, where the panel's top glass sits, so it glows
       through the glass; its broken reflection runs down between the cards. Cranes and masts faint behind, three boats. From the
       glass-islands board (gi-monet.js). ./index.ts puts it first in every list. */
    sunrise: { n: 'Impression, sunrise', d: "After Monet's Impression, Sunrise (1872, public domain). Its sun sits behind the top glass and glows through it; its orange reflection shows between the cards.", p: 'ember', grain: 1.2,
      draw(g, C) {
        const { w, h, rnd, N } = C, H = Math.min(h, w * 1.6), U = Math.min(w, H);
        const FOG = [58, 82, 96], FOG2 = [96, 114, 120], NIGHT = [24, 36, 50], DEEPW = [22, 38, 50], TEALW = [46, 82, 90], OR = [246, 110, 42], OR2 = [255, 170, 96], SHIP = [20, 28, 38];
        const hz = H * .5, sx = w * .64, sy = Math.min(H * .2, 104), sr = U * .045, st = Math.max(3, U * .014), qc = mixc(FOG, SHIP, .4);
        sky(g, w, hz + 2, [[0, mixc(NIGHT, FOG, .4)], [1, FOG2]]);
        const wa = g.createLinearGradient(0, hz, 0, h); wa.addColorStop(0, css(TEALW)); wa.addColorStop(1, css(DEEPW)); g.fillStyle = wa; g.fillRect(0, hz, w, h - hz);
        glow(g, sx, sy, U * .55, OR2, .32);
        g.lineCap = 'round';
        for (let y = 0; y < hz; y += st * .8) for (let x = -st; x < w + st; x += st * 1.5) {
          const px = x + (rnd() - .5) * st * 2, py = y + (rnd() - .5) * st, v = N.fbm(px / U * 2, py / U * 3, 3), warm = Math.exp(-Math.hypot(px - sx, (py - sy) * 1.4) / (U * .28));
          dab(g, px, py, st * (2.4 + 2 * rnd()), st * (.6 + .3 * rnd()), -.2 + (rnd() - .5) * .5, mixc(mixc(mixc(NIGHT, FOG, .5), FOG2, v), OR2, warm * .55), .7);
        }
        /* The far quay: cranes, masts and chimneys, barely there, with smoke leaning right. */
        for (let i = 0; i < 26; i++) { const x = rnd() * w, t = U * (.05 + .14 * rnd()); dab(g, x, hz - t / 2, t, Math.max(1, st * .25), Math.PI / 2 + (rnd() - .5) * .08, qc, .45); }
        for (let i = 0; i < 6; i++) { const x = w * (.05 + .9 * rnd()), t = U * (.1 + .08 * rnd()); dab(g, x, hz - t / 2, t, st * .5, Math.PI / 2, qc, .55); for (let k = 0; k < 6; k++) dab(g, x + k * st * 1.2, hz - t - k * st * .5, st * 2.2, st * .9, -.3, mixc(FOG2, qc, .3), .28); }
        for (let y = hz; y < h; y += st * .7) for (let x = -st; x < w + st; x += st * 1.7) {
          const px = x + (rnd() - .5) * st * 2, py = y + (rnd() - .5) * st, v = N.fbm(px / U * 2.5, py / U * 7, 3);
          dab(g, px, py, st * (2.6 + 2.4 * rnd()), st * (.5 + .35 * rnd()), (rnd() - .5) * .12, mixc(mixc(TEALW, DEEPW, v), FOG2, .18 * N.n2(px / U * 4, py / U * 9)), .75);
        }
        /* The sun's reflection: short orange strokes, wider the nearer they come. */
        for (let y = hz + st; y < H * .95; y += st * 1.1) {
          const f = (y - hz) / (H - hz), n = 1 + Math.floor(rnd() * 2);
          for (let k = 0; k < n; k++) dab(g, sx + (rnd() - .5) * U * (.04 + .1 * f), y, U * (.03 + .05 * rnd()) * (1 + f), st * (.6 + .5 * f), (rnd() - .5) * .1, mixc(OR, OR2, rnd()), .88 - .4 * f);
        }
        glow(g, sx, sy, sr * 3, OR, .5);
        disc(g, sx, sy, sr, OR);
        const boat = (x, y, s) => {
          g.fillStyle = css(SHIP, .92); g.beginPath(); g.moveTo(x - s, y); g.quadraticCurveTo(x, y + s * .35, x + s, y - s * .05); g.lineTo(x - s, y); g.fill();
          dab(g, x - s * .15, y - s * .35, s * .62, s * .16, Math.PI / 2, SHIP, .95);
          dab(g, x + s * .25, y - s * .1, s * .9, Math.max(1, s * .06), -.9, SHIP, .85);
          for (let k = 0; k < 4; k++) dab(g, x + (rnd() - .5) * s * 1.6, y + s * (.25 + .12 * k), s * (1 - k * .15), s * .08, (rnd() - .5) * .1, mixc(SHIP, DEEPW, .35), .5);
        };
        boat(w * .38, H * .74, U * .07); boat(w * .2, H * .62, U * .045); boat(w * .82, H * .66, U * .03);
        darkFoot(g, C, Math.min(.9, H * .92 / h), .8);
      } },

    wave: { n: 'Woodblock sea', d: "After Hokusai's Great Wave (about 1831, public domain)", p: 'frost', grain: 1.2,
      draw(g, C) {
        const { w, h, P, rnd } = C, H = Math.min(h, w * 1.15), U = Math.min(w, H), FOAM = mixc(P.c, [246, 240, 226], .5), BODY = mixc(P.a, P.b, .55), DEEP = mixc(P.sky, P.a, .6), LINE = mixc(P.b, P.c, .45), PI = Math.PI;
        g.fillStyle = css(P.sky); g.fillRect(0, 0, w, h);
        sky(g, w, H, [[0, mixc(P.sky, P.a, .5)], [.55, mixc(P.a, P.b, .22)], [1, P.sky]]);
        for (let i = 0; i < 5; i++) { const y = H * (.05 + .3 * rnd()), x = rnd() * w, cw = U * (.3 + .4 * rnd()); g.fillStyle = css(mixc(P.a, P.c, .18), .35); g.beginPath(); g.roundRect(x - cw / 2, y, cw, U * .018, U * .009); g.fill(); }
        const mx = w * .84, mb = H * .665, mw = U * .28, mh = U * .12;
        g.fillStyle = css(mixc(P.a, P.b, .3)); g.beginPath(); g.moveTo(mx - mw / 2, mb); g.lineTo(mx - mw * .06, mb - mh); g.lineTo(mx + mw * .06, mb - mh); g.lineTo(mx + mw / 2, mb); g.fill();
        g.fillStyle = css(FOAM); g.beginPath(); g.moveTo(mx - mw * .06, mb - mh); g.lineTo(mx + mw * .06, mb - mh); for (let k = 0; k <= 6; k++) g.lineTo(mx + mw * (.25 - .5 * k / 6), mb - mh * (.55 + (k % 2) * .13)); g.closePath(); g.fill();
        /* The crest is a spiral that tightens as it curls: left, over the top, and down into the hollow. */
        const cx = w * .47, cy = H * .33, R0 = U * .3, ax = 1.15, T0 = PI, T1 = PI * 2.75;
        const rr = t => R0 * (1 - .74 * (t - T0) / (T1 - T0)), S = (t, s = 1) => [cx + Math.cos(t) * rr(t) * s * ax, cy + Math.sin(t) * rr(t) * s];
        const nrm = t => { const a = Math.cos(t) * ax, b = Math.sin(t), l = Math.hypot(a, b); return [a / l, b / l]; };
        const along = (a, b, s, st = .04) => { if (a < b) for (let t = a; t <= b; t += st) g.lineTo(...S(t, s)); else for (let t = a; t >= b; t -= st) g.lineTo(...S(t, s)); };
        const pr = S(2.12 * PI), bg = g.createLinearGradient(0, cy - R0, 0, H); bg.addColorStop(0, css(BODY)); bg.addColorStop(1, css(DEEP));
        g.fillStyle = bg; g.beginPath(); g.moveTo(-5, h); g.lineTo(-5, cy + R0 * .9); g.quadraticCurveTo(cx - R0 * 1.25, cy + R0 * .45, ...S(T0)); along(T0, 2.12 * PI, 1); g.quadraticCurveTo(pr[0] + R0 * .15, cy + R0 * 1.2, w * .74, H * .665); g.lineTo(w + 5, H * .665); g.lineTo(w + 5, h); g.closePath(); g.fill();
        g.strokeStyle = css(LINE, .35); g.lineWidth = 1; for (let k = 0; k < 4; k++) { const y = H * (.69 + .025 * k); g.beginPath(); g.moveTo(w * (.76 + .03 * k), y); g.lineTo(w + 5, y); g.stroke(); }
        g.fillStyle = css(mixc(DEEP, P.sky, .3)); g.beginPath(); g.moveTo(...S(1.35 * PI, .6)); along(1.35 * PI, T1, .6); g.closePath(); g.fill();
        g.fillStyle = css(mixc(BODY, LINE, .35)); g.beginPath(); g.moveTo(...S(1.85 * PI)); along(1.85 * PI, T1, 1); along(T1, 1.85 * PI, .6); g.closePath(); g.fill();
        g.strokeStyle = css(LINE, .75); g.lineCap = 'round'; g.lineWidth = U * .006;
        for (let k = 1; k <= 7; k++) { const s = 1 - k * .055, t0 = T0 + .1 + k * .03; g.beginPath(); g.moveTo(...S(t0, s)); along(t0, 2.05 * PI, s); g.stroke(); }
        for (let k = 1; k <= 5; k++) { const y0 = cy + R0 * (.95 + .12 * k); g.beginPath(); g.moveTo(-5, y0 + R0 * .2); g.quadraticCurveTo(cx - R0 * 1.1, y0 - R0 * .1, cx - R0 * (.75 - .05 * k), cy + R0 * (.2 + .1 * k)); g.stroke(); }
        g.strokeStyle = css(FOAM); g.lineWidth = U * .02; g.beginPath(); g.moveTo(...S(1.18 * PI)); along(1.18 * PI, T1, 1, .03); g.stroke();
        g.lineWidth = U * .008; g.beginPath(); g.moveTo(...S(2.1 * PI, .6)); along(2.1 * PI, T1, .6, .03); g.stroke();
        const claw = (x, y, nx, ny, L) => { const tx = -ny, ty = nx; for (const f of [-.35, 0, .35]) { const l = L * (1 - Math.abs(f) * .6), ex = x + nx * l * .7 + (tx + nx * f) * l * .8, ey = y + ny * l * .7 + (ty + ny * f) * l * .8; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + nx * l, y + ny * l, ex, ey); g.stroke(); disc(g, ex, ey, U * .006, FOAM); } };
        g.strokeStyle = css(FOAM); g.lineWidth = U * .008;
        for (let t = 1.5 * PI; t < T1 - .05; t += .09) { const [x, y] = S(t), [nx, ny] = nrm(t); claw(x, y, nx, ny, U * (.03 + .025 * rnd()) * (t > 2.25 * PI ? .65 : 1)); }
        for (let i = 0; i < 90; i++) { const t = 1.55 * PI + rnd() * 1.05 * PI, [x, y] = S(t), [nx, ny] = nrm(t), d = U * (.03 + .14 * rnd() ** 2); disc(g, x + nx * d, y + ny * d, .6 + 1.4 * rnd(), FOAM, .55 + .4 * rnd()); }
        /* A smaller wave in front, its foam reaching the same way. */
        const fy = H * .88, Fy = x => fy - H * .14 * Math.exp(-(((x - w * .3) / (w * .24)) ** 2)) - H * .035 * Math.exp(-(((x - w * .86) / (w * .16)) ** 2));
        const fg = g.createLinearGradient(0, fy - H * .14, 0, H); fg.addColorStop(0, css(BODY)); fg.addColorStop(1, css(DEEP)); g.fillStyle = fg;
        g.beginPath(); g.moveTo(-5, h); for (let x = -5; x <= w + 5; x += 3) g.lineTo(x, Fy(x)); g.lineTo(w + 5, h); g.closePath(); g.fill();
        g.strokeStyle = css(LINE, .6); g.lineWidth = U * .005; for (let k = 1; k <= 4; k++) { g.beginPath(); for (let x = -5; x <= w * .62; x += 3) g.lineTo(x, Fy(x) + k * U * .028); g.stroke(); }
        g.strokeStyle = css(FOAM); g.lineWidth = U * .014; g.beginPath(); for (let x = w * .1; x <= w * .52; x += 3) g.lineTo(x, Fy(x)); g.stroke();
        g.lineWidth = U * .006; for (let x = w * .14; x < w * .5; x += U * .045) { const d = (Fy(x + 1) - Fy(x - 1)) / 2, l = Math.hypot(1, d); claw(x, Fy(x), d / l, -1 / l, U * (.022 + .015 * rnd())); }
        darkFoot(g, C, Math.min(.92, H * .97 / h), .85);
      } },

    swirl: { n: 'Swirling stars', d: "After Van Gogh's The Starry Night (1889, public domain)", p: 'frost', grain: 1,
      draw(g, C) {
        const { w, h, P, rnd, N } = C, H = Math.min(h, w * 1.2), U = Math.min(w, H), hz = H * .74, WY = mixc(WARMY, P.c, .25);
        g.fillStyle = css(P.sky); g.fillRect(0, 0, w, h);
        sky(g, w, H, [[0, mixc(P.sky, P.a, .7)], [.7, mixc(P.a, P.b, .35)], [1, P.sky]]);
        const ST = [...Array(8)].map(() => [w * (.08 + .84 * rnd()), H * (.05 + .48 * rnd()), U * (.011 + .015 * rnd())]), moon = [w * (.76 + .12 * rnd()), H * .11, U * .045], LIGHTS = ST.concat([moon]);
        const V = [[w * .45, H * .36, 1.2, U * .22], [w * .74, H * .3, -.9, U * .14], [w * .2, H * .22, -.7, U * .12]];
        const ang = (x, y) => {
          let vx = 1, vy = (N.n2(x / U * 2.5, y / U * 2.5) - .5) * 2.2;
          for (const [cx, cy, s, r] of V) { const dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy, f = s * Math.exp(-d2 / (r * r)) * 3, d = Math.sqrt(d2) + 1; vx -= dy / d * f; vy += dx / d * f; }
          for (const [sx, sy, sr] of LIGHTS) { const dx = x - sx, dy = y - sy, d = Math.hypot(dx, dy) + 1, f = Math.exp(-d / (sr * 5)) * 3; vx -= dy / d * f; vy += dx / d * f; }
          return Math.atan2(vy, vx);
        };
        const near = (x, y) => { let m = 0; for (const [sx, sy, sr] of LIGHTS) m = Math.max(m, Math.exp(-Math.hypot(x - sx, y - sy) / (sr * 3.4))); return m; };
        const step = Math.max(3.4, U * .014); g.lineCap = 'round'; g.lineWidth = step * .55;
        for (let y = 0; y < hz + step; y += step * .8) for (let x = -step; x < w + step; x += step) {
          const px = x + (rnd() - .5) * step, py = y + (rnd() - .5) * step, a = ang(px, py), L = step * (1.1 + .7 * rnd()), v = N.fbm(px / U * 3, py / U * 3, 3), k = near(px, py);
          const col = mixc(v < .45 ? mixc(P.a, P.b, sstep(.22, .45, v)) : mixc(P.b, P.c, sstep(.45, .8, v) * .75), WY, k * .85), c = Math.cos(a) * L / 2, s = Math.sin(a) * L / 2;
          g.strokeStyle = css(col, .88); g.beginPath(); g.moveTo(px - c, py - s); g.lineTo(px + c, py + s); g.stroke();
        }
        g.lineWidth = step * .45;
        for (const [sx, sy, sr] of ST) {
          glow(g, sx, sy, sr * 5, WY, .3);
          for (let k = 3; k >= 1; k--) { g.strokeStyle = css(mixc(WY, P.c, k * .2), .55); for (let a = rnd(); a < 6.28; a += .55) { g.beginPath(); g.arc(sx, sy, sr * (1 + k * 1.1), a, a + .36); g.stroke(); } }
          disc(g, sx, sy, sr, mixc(WY, WHITE, .5));
        }
        const [mxx, myy, mr] = moon; glow(g, mxx, myy, mr * 5, WY, .35);
        for (let k = 3; k >= 1; k--) { g.strokeStyle = css(mixc(WY, WHITE, .2), .5); for (let a = rnd(); a < 6.28; a += .45) { g.beginPath(); g.arc(mxx, myy, mr * (1.2 + k * .7), a, a + .3); g.stroke(); } }
        disc(g, mxx, myy, mr, mixc(WY, WHITE, .3)); disc(g, mxx + mr * .55, myy - mr * .3, mr * .8, mixc(mixc(P.a, P.b, .6), WY, .25));
        const HILL = mixc(P.sky, P.a, .55);
        g.fillStyle = css(HILL); g.beginPath(); g.moveTo(-5, h); for (let x = -5; x <= w + 5; x += 3) g.lineTo(x, hz - H * .07 * N.fbm(x / w * 2 + 4, 1.1, 3) + H * .02 * Math.sin(x / w * 5)); g.lineTo(w + 5, h); g.closePath(); g.fill();
        g.strokeStyle = css(mixc(HILL, P.b, .35), .6); g.lineWidth = step * .4; for (let i = 0; i < w / 3; i++) { const x = rnd() * w, y = hz + H * (.0 + .08 * rnd()); g.beginPath(); g.moveTo(x, y); g.lineTo(x + step * 1.6, y + step * .3 * (rnd() - .5)); g.stroke(); }
        const VIL = mixc(P.sky, P.a, .25), vb = hz + H * .1;
        for (let i = 0; i < 16; i++) {
          const x = w * (.32 + .62 * rnd()), hw = U * (.03 + .025 * rnd()), hh = hw * (.6 + .3 * rnd()), y = vb + H * .03 * rnd();
          g.fillStyle = css(VIL); g.fillRect(x - hw / 2, y - hh, hw, hh); g.beginPath(); g.moveTo(x - hw * .6, y - hh); g.lineTo(x, y - hh - hw * .45); g.lineTo(x + hw * .6, y - hh); g.fill();
          if (rnd() < .65) { g.fillStyle = css(WY); g.fillRect(x - hw * .15, y - hh * .6, hw * .22, hh * .28); }
        }
        const chx = w * .56; g.fillStyle = css(VIL); g.fillRect(chx - U * .018, vb - U * .07, U * .036, U * .07); g.beginPath(); g.moveTo(chx - U * .018, vb - U * .07); g.lineTo(chx, vb - U * .2); g.lineTo(chx + U * .018, vb - U * .07); g.fill();
        /* The cypress: a dark flame up the left side, brushed in long strokes. */
        const x0 = w * .14, tip = H * .08, base = H * 1.02, CY = mixc(P.sky, [14, 26, 18], .5), wd = t => U * .11 * Math.sin(Math.PI * Math.min(1, t * .95 + .05) ** .75) * (.75 + .25 * t);
        g.fillStyle = css(CY); g.beginPath();
        for (let t = 0; t <= 1; t += .02) { const y = tip + (base - tip) * t; g.lineTo(x0 - wd(t) / 2 + Math.sin(t * 19) * U * .008, y); }
        for (let t = 1; t >= 0; t -= .02) { const y = tip + (base - tip) * t; g.lineTo(x0 + wd(t) / 2 + Math.sin(t * 23 + 1) * U * .008, y); }
        g.closePath(); g.fill();
        g.lineWidth = step * .5;
        for (let i = 0; i < 260; i++) { const t = rnd(), y = tip + (base - tip) * t, half = wd(t) / 2 * .85, x = x0 + (rnd() * 2 - 1) * half, L = step * (1.6 + 1.6 * rnd()), sw = Math.sin(t * 14 + x * .1) * .5; g.strokeStyle = css(mixc(CY, mixc(P.a, [40, 74, 52], .45), .3 + .5 * rnd()), .9); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + sw * L * .4, y - L * .5, x + sw * L * .2, y - L); g.stroke(); }
        darkFoot(g, C, Math.min(.92, H * .98 / h), .85);
      } },

    bauhaus: { n: 'Bauhaus', d: 'Circles, quarters and bars in the Bauhaus manner', p: 'etched', grain: .6,
      draw(g, C) {
        const { w, h, P, rnd } = C, s = w / 4, rows = Math.ceil(h / s), INK = [P.c, P.b, P.h[1], P.h[2]], BG = [P.sky, mixc(P.sky, P.a, .55), P.a], PI = Math.PI;
        const big = [((rnd() * 3) | 0) + (((rnd() * Math.max(1, rows - 1)) | 0) * 4)];
        for (let j = 0; j < rows; j++) for (let i = 0; i < 4; i++) {
          const x = i * s, y = j * s, bg = BG[(rnd() * 3) | 0], c1 = INK[(rnd() * INK.length) | 0], c2 = INK[(rnd() * INK.length) | 0], kind = (rnd() * 8) | 0, rot = ((rnd() * 4) | 0) * PI / 2;
          g.fillStyle = css(bg); g.fillRect(x, y, s + .5, s + .5);
          g.save(); g.translate(x + s / 2, y + s / 2); g.rotate(rot); g.globalAlpha = .9;
          if (kind === 0) { g.fillStyle = css(c1); g.beginPath(); g.moveTo(-s / 2, -s / 2); g.arc(-s / 2, -s / 2, s, 0, PI / 2); g.closePath(); g.fill(); }
          else if (kind === 1) { g.fillStyle = css(c1); g.beginPath(); g.arc(0, s / 2, s / 2, PI, 0); g.fill(); disc(g, 0, s / 2, s * .18, bg); }
          else if (kind === 2) { disc(g, 0, 0, s * .38, c1); disc(g, s * .08, -s * .08, s * .16, c2); }
          else if (kind === 3) { g.fillStyle = css(c1); g.beginPath(); g.moveTo(-s / 2, s / 2); g.lineTo(s / 2, s / 2); g.lineTo(-s / 2, -s / 2); g.closePath(); g.fill(); }
          else if (kind === 4) { g.fillStyle = css(c1); for (let k = 0; k < 4; k++) g.fillRect(-s / 2, -s / 2 + k * s / 4, s, s / 9); }
          else if (kind === 5) { g.fillStyle = css(c1); g.beginPath(); g.arc(-s / 2, 0, s / 2, -PI / 2, PI / 2); g.fill(); g.fillStyle = css(c2); g.beginPath(); g.arc(s / 2, 0, s / 4, PI / 2, PI * 1.5); g.fill(); }
          else if (kind === 6) { g.strokeStyle = css(c1); g.lineWidth = s * .07; g.beginPath(); g.arc(0, 0, s * .32, 0, 6.2832); g.stroke(); }
          else disc(g, 0, 0, s * .07, c1);
          g.restore();
        }
        for (const b of big) { const i = b % 4, j = (b / 4) | 0, x = i * s, y = j * s; g.fillStyle = css(P.sky); g.fillRect(x, y, s * 2, s * 2); disc(g, x + s, y + s, s * .92, P.c, .9); g.fillStyle = css(P.b, .9); g.beginPath(); g.arc(x + s, y + s, s * .92, 0, PI); g.fill(); g.fillStyle = css(P.sky); g.fillRect(x + s * .1, y + s * .98, s * 1.8, s * .06); }
        darkFoot(g, C, .42, .78);
      } },

    seigaiha: { n: 'Seigaiha', d: 'The blue-wave pattern from Japan, centuries old', p: 'glass', grain: .7,
      draw(g, C) {
        const { w, h, P, N } = C, R = Math.max(18, w / 7);
        g.fillStyle = css(P.sky); g.fillRect(0, 0, w, h);
        for (let j = -1; j < h / (R / 2) + 2; j++) for (let i = -1; i <= w / (2 * R) + 1; i++) {
          const cx = i * 2 * R + (j & 1 ? R : 0), cy = j * R / 2, v = N.fbm(cx / w * 2, cy / w * 2, 3), base = mixc(P.a, P.b, .15 + .7 * v), line = mixc(base, P.c, .42);
          disc(g, cx, cy, R, base); g.strokeStyle = css(line); g.lineWidth = R * .07;
          for (const k of [.82, .64, .46, .28]) { g.beginPath(); g.arc(cx, cy, R * k, Math.PI, 0); g.stroke(); }
          disc(g, cx, cy, R * .12, line); g.strokeStyle = css(P.sky); g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy, R, Math.PI, 0); g.stroke();
        }
        darkFoot(g, C, .42, .75);
      } },

    memphis: { n: 'Memphis', d: 'Squiggles and confetti in the 1980s Memphis style', p: 'holo', grain: .6,
      draw(g, C) {
        const { w, h, P, rnd } = C, cell = Math.max(34, w / 6), INK = [...P.h, P.c];
        g.fillStyle = css(P.sky); g.fillRect(0, 0, w, h);
        g.fillStyle = css(mixc(P.sky, P.a, .7)); for (let y = 6, r = 0; y < h; y += 12, r++) for (let x = 6 + (r & 1) * 6; x < w; x += 12) g.fillRect(x, y, 1.6, 1.6);
        g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowOffsetX = 2; g.shadowOffsetY = 2;
        for (let y = cell / 2; y < h + cell / 2; y += cell) for (let x = cell / 2; x < w + cell / 2; x += cell) {
          const px = x + (rnd() - .5) * cell * .5, py = y + (rnd() - .5) * cell * .5, col = INK[(rnd() * INK.length) | 0], kind = (rnd() * 8) | 0, s = cell * (.28 + .16 * rnd());
          g.save(); g.translate(px, py); g.rotate(rnd() * 6.28); g.fillStyle = css(col); g.strokeStyle = css(col); g.lineWidth = Math.max(2, cell * .07); g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
          if (kind === 0) { for (let t = 0; t <= 1.001; t += .05) g.lineTo(-s + 2 * s * t, Math.sin(t * 12.57) * s * .25); g.stroke(); }
          else if (kind === 1) { g.moveTo(-s, 0); for (let k = 1; k <= 5; k++) g.lineTo(-s + k * s * .4, k % 2 ? -s * .25 : s * .25); g.stroke(); }
          else if (kind === 2) { g.moveTo(0, -s * .6); g.lineTo(s * .55, s * .4); g.lineTo(-s * .55, s * .4); g.closePath(); g.fill(); }
          else if (kind === 3) { g.moveTo(0, -s * .6); g.lineTo(s * .55, s * .4); g.lineTo(-s * .55, s * .4); g.closePath(); g.stroke(); }
          else if (kind === 4) { g.arc(0, 0, s * .4, 0, 6.2832); g.stroke(); }
          else if (kind === 5) { g.arc(0, 0, s * .3, 0, 6.2832); g.fill(); }
          else if (kind === 6) { g.arc(0, 0, s * .45, Math.PI, 0); g.closePath(); g.fill(); }
          else { for (let k = 0; k < 3; k++) { g.moveTo(-s * .4 + k * s * .4, -s * .2); g.lineTo(-s * .2 + k * s * .4, s * .2); } g.stroke(); }
          g.restore();
        }
        g.shadowColor = 'transparent'; g.shadowOffsetX = g.shadowOffsetY = 0;
        darkFoot(g, C, .42, .78);
      } },

    terrazzo: { n: 'Terrazzo', d: 'Stone chips set in a polished floor', p: 'halo', grain: .9,
      draw(g, C) {
        const { w, h, P, rnd } = C, BG = mixc(P.sky, P.a, .45), INK = [P.h[0], P.h[1], P.h[3], P.c, mixc(P.b, WHITE, .2), mixc(P.sky, P.a, .1)], cell = Math.max(16, w / 14);
        g.fillStyle = css(BG); g.fillRect(0, 0, w, h);
        for (let i = 0; i < w * h / 30; i++) { g.fillStyle = css(rnd() < .5 ? P.c : P.sky, .12 + .2 * rnd()); g.fillRect(rnd() * w, rnd() * h, 1, 1); }
        for (let y = -cell; y < h + cell; y += cell) for (let x = -cell; x < w + cell; x += cell) {
          if (rnd() < .22) continue;
          const big = rnd() < .1, r = cell * (big ? .95 : .2 + .24 * rnd()), cx = x + rnd() * cell, cy = y + rnd() * cell, col = INK[(rnd() * INK.length) | 0], n = 4 + ((rnd() * 4) | 0), rot = rnd() * 6.28, sq = .65 + .35 * rnd(), pts = [];
          for (let k = 0; k < n; k++) { const a = rot + k / n * 6.28 + (rnd() - .5) * .8, q = r * (.55 + .45 * rnd()); pts.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q * sq]); }
          g.fillStyle = css(col, .94); g.beginPath(); pts.forEach(([a, b], k) => k ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath(); g.fill();
          g.strokeStyle = css(WHITE, .1); g.lineWidth = 1; g.beginPath(); g.moveTo(...pts[0]); g.lineTo(...pts[1]); g.stroke();
        }
        const sh = g.createLinearGradient(0, 0, w, h * .6); sh.addColorStop(0, 'rgba(255,255,255,.06)'); sh.addColorStop(.5, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(0, 0, w, h);
        darkFoot(g, C, .42, .78);
      } },
  });
}

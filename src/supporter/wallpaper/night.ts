// @ts-nocheck -- ported from the reviewed backgrounds board, ★N1 Open sky
// (artifacts/extension-polish-audit-20261126/backgrounds-30nov). Its typed boundary is
// src/shared/wallpaperContract.ts, reached only through ./index.ts.
/* ---------- Shelf: Night sky. Real sky colours on deep ink and sharp stars, never the Paint's tint. Each subject sits in the
   open sky above the header card (C.sky), so the cards cover sky, not the subject. ---------- */
export function install(WP) {
  const { cv, mixc, css, sstep, TAU, clamp, WHITE, WARM, glow, fieldIn, pinStars, skyBase, skyStars, mulberry } = WP.H;
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const phase = () => { const p = ((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1; return p < 0 ? p + 1 : p; };
  const lit = p => (1 - Math.cos(p * TAU)) / 2;
  /* Own colours: no Paint tint, no vignette or grain over a sky drawn to be sharp. */
  const OWN = { flat: 1, grain: 0 };

  WP.add('night', {
    aurora: { ...OWN, n: 'Aurora', d: 'Green and violet curtains hanging in the open sky', p: 'glass',
      draw(g, C) {
        const { N, w } = C;
        skyBase(g, C, '#04161c', '#061019');
        skyStars(g, C, 1.1);
        g.save(); g.globalCompositeOperation = 'lighter';
        const curtain = (base, amp, len, alpha, sx) => {
          for (let x = 0; x < w; x += 1) {
            const n = N.fbm(x / 80 + sx, .5, 4), yb = base + amp * Math.sin(x / 48 + sx) + 30 * (n - .5);
            const ray = .35 + .65 * Math.pow(clamp(N.n2(x / 2.6 + sx * 7, 1.7), 0, 1), 1.3), L = len * (.7 + .7 * n), top = yb - L;
            const gr = g.createLinearGradient(0, top, 0, yb + 10);
            gr.addColorStop(0, 'rgba(120,60,255,0)'); gr.addColorStop(.3, `rgba(150,70,255,${.16 * alpha * ray})`); gr.addColorStop(.7, `rgba(40,220,160,${.34 * alpha * ray})`);
            gr.addColorStop(.93, `rgba(150,255,205,${.75 * alpha * ray})`); gr.addColorStop(1, 'rgba(40,220,160,0)');
            g.fillStyle = gr; g.fillRect(x, top, 1, yb + 10 - top);
          }
        };
        curtain(C.sky * .62, 9, 130, 1, .3 + C.s % 7);
        curtain(C.sky * 1.7, 14, 110, .45, 4.1 + C.s % 5);
        g.restore();
        glow(g, w * .5, C.sky * .7, w * .9, [30, 200, 150], .06);
      } },

    moon: { ...OWN, n: "Tonight's moon", p: 'glass',
      get d() { const p = phase(), l = lit(p), nm = l < .03 ? 'New moon' : l > .97 ? 'Full moon' : (p < .5 ? 'Waxing ' : 'Waning ') + (l < .4 ? 'crescent' : l < .6 ? 'half moon' : 'gibbous'); return `${nm} tonight, ${Math.round(l * 100)}% lit, drawn for the date you see it`; },
      draw(g, C) {
        const { w, N } = C, Rm = 27, mx = w - 64, my = C.sky * .5, p = phase(), th = p * TAU, sx = Math.sin(th), sz = -Math.cos(th), L1 = lit(p);
        skyBase(g, C, '#0d1934', '#080d1c');
        glow(g, mx, my, Rm * 6, [170, 195, 255], .16 * (.35 + .65 * L1));
        skyStars(g, C, .9, (x, y) => sstep(Rm * 1.6, Rm * 5, Math.hypot(x - mx, y - my)));
        const D = Math.ceil(Rm * 4), disc = cv(D, D), x = disc.getContext('2d'), im = x.createImageData(D, D), d = im.data;
        for (let j = 0, i = 0; j < D; j++) for (let k = 0; k < D; k++, i += 4) {
          const nx = (k + .5) / D * 2 - 1, ny = (j + .5) / D * 2 - 1, rr = nx * nx + ny * ny; if (rr > 1) continue;
          const nz = Math.sqrt(1 - rr), L0 = sstep(-.04, .2, nx * sx + nz * sz);
          const mar = sstep(.48, .62, N.fbm(nx * 1.4 + 3, ny * 1.4 + 7, 4)), tex = .82 + .18 * N.fbm(nx * 7, ny * 7, 3);
          const L = (L0 * (1 - .32 * mar) * tex) * (.75 + .25 * nz) + .05 * (1 - L0);
          d[i] = 238 * L + 6; d[i + 1] = 236 * L + 8; d[i + 2] = 226 * L + 14; d[i + 3] = 255 * Math.min(1, (1 - Math.sqrt(rr)) * D * .5);
        }
        x.putImageData(im, 0, 0); g.drawImage(disc, mx - Rm, my - Rm, Rm * 2, Rm * 2);
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i++) { g.save(); g.translate(w * (.2 + .3 * i), C.sky * (.75 + .1 * i)); g.scale(w * .5, 5); glow(g, 0, 0, 1, [120, 140, 190], .1); g.restore(); }
        g.globalCompositeOperation = 'source-over';
      } },

    planet: { ...OWN, n: 'Ringed planet', d: 'A Saturn-coloured giant rising from the corner, its rings across the open sky', p: 'etched',
      draw(g, C) {
        const { N } = C, Rp = 62, cx = 58, cy = -6, tilt = -.3;
        skyBase(g, C, '#0a0f1e', '#070a15');
        skyStars(g, C, 1, (x, y) => sstep(Rp * .95, Rp * 1.25, Math.hypot(x - cx, y - cy)));
        const ring = front => {
          g.save(); g.translate(cx, cy); g.rotate(tilt); g.beginPath(); g.rect(-4 * Rp, front ? 0 : -4 * Rp, 8 * Rp, 4 * Rp); g.clip();
          for (let r = Rp * 1.3; r < Rp * 2.3; r += .6) {
            const t = r / Rp - 1.3; let dd = (.35 + .65 * N.n2(t * 40, 3.3)) * sstep(0, .06, t) * (1 - sstep(.92, 1, t)); if (Math.abs(t - .62) < .035) dd *= .05;
            g.strokeStyle = css(mixc([196, 164, 118], [240, 222, 186], N.n2(t * 9, 1)), dd * (front ? .8 : .55)); g.lineWidth = .8; g.beginPath(); g.ellipse(0, 0, r, r * .24, 0, 0, TAU); g.stroke();
          }
          g.restore();
        };
        ring(false);
        const D = Math.ceil(Rp * 4), ball = cv(D, D), x = ball.getContext('2d'), im = x.createImageData(D, D), d = im.data, cs = Math.cos(tilt), sn = Math.sin(tilt);
        const BANDS = [[0, hex('#8a5e34')], [.3, hex('#c99a63')], [.5, hex('#e8cf9e')], [.7, hex('#b98552')], [1, hex('#f1dfb8')]];
        const band = v => { for (let i = 1; i < BANDS.length; i++) if (v <= BANDS[i][0]) return mixc(BANDS[i - 1][1], BANDS[i][1], (v - BANDS[i - 1][0]) / (BANDS[i][0] - BANDS[i - 1][0])); return BANDS[4][1]; };
        for (let j = 0, i = 0; j < D; j++) for (let k = 0; k < D; k++, i += 4) {
          const nx = (k + .5) / D * 2 - 1, ny = (j + .5) / D * 2 - 1, rr = nx * nx + ny * ny; if (rr > 1) continue;
          const nz = Math.sqrt(1 - rr), by = -nx * sn + ny * cs, tb = N.fbm(nx * 3 + 9, by * 9, 3), v = clamp(.5 + .5 * Math.sin(by * 13 + tb * 3.5), 0, 1);
          const L = .04 + .96 * sstep(-.15, .8, nx * .55 + ny * .45 + nz * .7), c = band(v);
          d[i] = c[0] * L; d[i + 1] = c[1] * L; d[i + 2] = c[2] * L; d[i + 3] = 255 * Math.min(1, (1 - Math.sqrt(rr)) * D * .5);
        }
        x.putImageData(im, 0, 0); g.drawImage(ball, cx - Rp, cy - Rp, Rp * 2, Rp * 2);
        ring(true);
        glow(g, cx + Rp * .9, cy + Rp * .7, Rp * 2.2, [230, 190, 130], .07);
      } },

    eclipse: { ...OWN, n: 'Eclipse', d: 'The sun behind the moon, its corona and a diamond ring showing', p: 'etched',
      draw(g, C) {
        const { N, w, h } = C, cx = w * .5, cy = C.sky * .46, Rs = 17;
        skyBase(g, C, '#081026', '#060a18');
        skyStars(g, C, .8, (x, y) => sstep(Rs * 2.2, Rs * 5, Math.hypot(x - cx, y - cy)));
        g.save(); g.globalCompositeOperation = 'lighter';
        fieldIn(g, w, h, .5, (x, y, out) => {
          const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy) / Rs; out[3] = 0; if (r <= 1) return;
          const a = Math.atan2(dy, dx), ca = Math.cos(a), sa = Math.sin(a), st = N.fbm(ca * 2.4 + 5, sa * 2.4 + 3, 4), fine = N.n2(ca * 18 + 1, sa * 18 + 9);
          const I = Math.min(1.3, Math.exp(-(r - 1) / (.18 + 1.1 * st * st + .12 * fine)) * (.45 + .55 * fine) + .6 * Math.exp(-(r - 1) / .06));
          const col = I > .6 ? mixc([200, 222, 255], WHITE, (I - .6) * 1.6) : mixc([60, 90, 170], [200, 222, 255], I / .6);
          out[0] = col[0]; out[1] = col[1]; out[2] = col[2]; out[3] = 255 * clamp(I, 0, 1) * .85;
        }, 0, Math.min(h, 190));
        g.restore();
        g.fillStyle = '#020308'; g.beginPath(); g.arc(cx, cy, Rs, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(235,240,255,.7)'; g.lineWidth = .7; g.beginPath(); g.arc(cx, cy, Rs + .2, 0, TAU); g.stroke();
        for (let i = 0; i < 3; i++) { const a = -2.2 + i * 1.9; glow(g, cx + Math.cos(a) * Rs, cy + Math.sin(a) * Rs, 3 + i, [255, 120, 150], .7); }
        const a = -.75, bx = cx + Math.cos(a) * Rs, by = cy + Math.sin(a) * Rs; glow(g, bx, by, 14, WHITE, .6); g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by, 1.8, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = .6; g.beginPath(); g.moveTo(bx - 16, by); g.lineTo(bx + 16, by); g.moveTo(bx, by - 16); g.lineTo(bx, by + 16); g.stroke();
      } },

    milky: { ...OWN, n: 'Milky Way', d: "The galaxy's band falling across the open sky, dust lanes and all", p: 'none',
      draw(g, C) {
        const { N, w, h } = C, ax = w * 1.05, ay = -10, bx = -w * .25, by = C.sky * 3.4, L = Math.hypot(bx - ax, by - ay), H = Math.min(h, C.sky * 4);
        skyBase(g, C, '#0a0e1d', '#070914');
        const dist = (x, y) => Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / L;
        g.save(); g.globalCompositeOperation = 'lighter';
        fieldIn(g, w, h, .5, (x, y, out) => {
          const d = dist(x, y) / 46, t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (L * L), f = N.fbm(x / 60, y / 60, 5);
          const dust = sstep(.5, .7, N.fbm(x / 26 + 4, y / 26 + 2, 4)) * Math.exp(-((d * 1.3) ** 2));
          const band = Math.exp(-(d * d)) * (.35 + .9 * f) * (1 - .85 * dust), core = Math.exp(-((d / .5) ** 2)) * Math.exp(-(((t - .18) / .22) ** 2)) * (1 - dust);
          const c = mixc([70, 90, 150], [255, 214, 160], core), k = band * .55 + core * .6;
          out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k; out[3] = 255;
        }, 0, H);
        g.restore();
        pinStars(g, w, H, C.rnd, 1400, (x, y) => .08 + .92 * Math.exp(-((dist(x, y) / 40) ** 2)));
        skyStars(g, C, .6);
      } },

    meteors: { ...OWN, n: 'Meteor shower', d: 'Streaks running out from one point past the corner', p: 'glass',
      draw(g, C) {
        const { w, h } = C, rx = w + 40, ry = -40, rnd = mulberry(C.s * 3 + 1);
        skyBase(g, C, '#0a1226', '#070b18');
        skyStars(g, C, 1);
        g.save(); g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 9; i++) {
          const tx = rnd() * w * .9, ty = i < 6 ? 8 + rnd() * (C.sky - 14) : C.sky + rnd() * h * .6, dx = tx - rx, dy = ty - ry, d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, Ln = 26 + 60 * rnd() ** 1.5;
          const gr = g.createLinearGradient(tx - ux * Ln, ty - uy * Ln, tx, ty), col = [WHITE, [180, 255, 220], WARM][i % 3];
          gr.addColorStop(0, css(col, 0)); gr.addColorStop(.85, css(col, .55)); gr.addColorStop(1, css(WHITE, .95));
          g.strokeStyle = gr; g.lineWidth = 1.1 + rnd(); g.lineCap = 'round'; g.beginPath(); g.moveTo(tx - ux * Ln, ty - uy * Ln); g.lineTo(tx, ty); g.stroke();
          glow(g, tx, ty, 4, col, .5);
        }
        g.restore();
      } },
  });
}

// @ts-nocheck -- ported unchanged in substance from the reviewed looks board
// (artifacts/extension-polish-audit-20261126/looks). Its typed boundary is
// src/shared/wallpaperContract.ts, reached only through ./index.ts.
/* ---------- Shelf: Pixel & retro. A pixel city (and Emote City, built from chat), synthwave, pixel peaks, an arcade starfield, a dithered sunset, a lava lamp. Ported from the reviewed looks board. ---------- */
import { WALLPAPER_REPAINT_EVENT } from '../../shared/wallpaperContract.ts';

export function install(WP) {
  const { mixc, css, sstep, lut, stars, darkFoot, pix, bayer, dith } = WP.H;
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0], WIN = [255, 212, 140];
  /* A pixel buffer: set (with optional alpha), rect, get, then put into the small canvas. d is its pixels. */
  function buf(pw, ph) {
    const d = new Uint8ClampedArray(pw * ph * 4);
    const set = (x, y, c, a = 1) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= pw || y >= ph || a <= 0) return; const i = (y * pw + x) * 4; for (let q = 0; q < 3; q++) d[i + q] = a >= 1 ? c[q] : d[i + q] + (c[q] - d[i + q]) * a; d[i + 3] = 255; };
    const rect = (x, y, w, h, c) => { for (let j = y | 0; j < y + h; j++) for (let i = x | 0; i < x + w; i++) set(i, j, c); };
    const get = (x, y) => { x = Math.max(0, Math.min(pw - 1, x | 0)); y = Math.max(0, Math.min(ph - 1, y | 0)); const i = (y * pw + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const disc = (cx, cy, r, c, test) => { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) { const dx = x + .5 - cx, dy = y + .5 - cy; if (dx * dx + dy * dy <= r * r && (!test || test(x, y, dx, dy))) set(x, y, typeof c === 'function' ? c(x, y, dx, dy) : c); } };
    return { d, set, rect, get, disc, put: pg => pg.putImageData(new ImageData(d, pw, ph), 0, 0) };
  }
  /* Pixel city's sky, stars, moon and its first n rows of buildings (3: all of them). on(row, x, w, top, box, colour) sees each building. */
  function back(B, P, rnd, pw, H, base, n, on) {
    const sky = [P.sky, mixc(P.sky, P.a, .5), P.a, mixc(P.a, P.b, .5)];
    for (let y = 0; y < base; y++) for (let x = 0; x < pw; x++) B.set(x, y, dith(sky, (y / base) ** 1.5, x, y));
    for (let i = 0; i < pw * base / 45; i++) { const x = rnd() * pw, y = rnd() * base * .7, c = mixc(WHITE, P.c, .4), a = .35 + .65 * rnd(); B.set(x, y, c, a); if (a > .93) { B.set(x - 1, y, c, .45); B.set(x + 1, y, c, .45); B.set(x, y - 1, c, .45); B.set(x, y + 1, c, .45); } }
    const mr = Math.max(3, pw * .055), mx = pw * (.7 + .15 * rnd()), my = H * .15; B.disc(mx, my, mr + 2, mixc(P.a, P.c, .15), (x, y) => bayer(x, y) < .4); B.disc(mx, my, mr, mixc(P.c, WHITE, .55), (x, y, dx, dy) => (dx + mr * .5) ** 2 + (dy - mr * .2) ** 2 > (mr * .9) ** 2);
    const layers = [[mixc(mixc(P.a, P.b, .3), P.sky, .15), .2, .46, 0], [mixc(P.sky, P.a, .55), .14, .36, .2], [mixc(P.sky, BLACK, .35), .08, .27, .34]].slice(0, n);
    layers.forEach(([col, h0, h1, lit], li) => {
      let x = -((rnd() * 6) | 0);
      while (x < pw) {
        const bw = 5 + ((rnd() * 11) | 0), bh = Math.round(H * (h0 + (h1 - h0) * rnd() ** 1.3)), top = base - bh; B.rect(x, top, bw, bh, col);
        const box = rnd() < .3; if (box) { B.rect(x + 2, top - 3, bw - 4, 3, col); }
        if (rnd() < .28) { const ax = x + (bw >> 1), al = 3 + ((rnd() * 5) | 0); B.rect(ax, top - al, 1, al, col); if (lit > .3) B.set(ax, top - al - 1, [255, 80, 90]); }
        if (lit) for (let wy = top + 2; wy < base - 2; wy += 3) for (let wx = x + 1; wx < x + bw - 1; wx += 2) { const r = rnd(); if (r < lit) B.set(wx, wy, mixc(WIN, P.c, .25 + .3 * rnd()), .55 + .45 * rnd()); else if (r < lit + .2) B.set(wx, wy, mixc(col, P.a, .5)); }
        on?.(li, x, bw, top, box, col);
        x += bw + (rnd() < .25 ? 1 : 0);
      }
    });
  }

  /* Emote City's drawing is its own script on Twitch (./city.ts, content/wallpaper-city.js), asked for (WP.ask) the first time
     it draws; extension pages hand it over at once. Till then: its sky, stars and moon alone, the same as it will draw them,
     and each canvas that drew that paints again when it arrives, and says so, so the panel reads its frost again. */
  const WINTER = { sky: [4, 7, 15], a: [16, 35, 71], b: [59, 109, 176], c: [219, 234, 254] };
  let city = null, asked = 0;
  WP.city = make => {
    if (city) return;
    city = make(WP, buf, back, WINTER); WP.epoch++;
    for (const el of WP.wait) if (el.isConnected) try { if (WP.paintInto(el, ...el.__p)) el.dispatchEvent(new Event(WALLPAPER_REPAINT_EVENT)); } catch { /* drawn again on its next paint */ }
    WP.wait.clear();
  };
  const ask = () => { if (asked || !WP.ask) return; asked = 1; Promise.resolve().then(WP.ask).catch(() => {}).then(() => { if (!city) asked = 0; }); };

  WP.add('retro', {
    pcity: { n: 'Pixel city', d: 'A skyline at night, every window a pixel', p: 'none', grain: 0,
      draw(g, C) {
        const { P, rnd, N } = C;
        pix(g, C, 3, (pg, pw, ph) => {
          const B = buf(pw, ph), H = Math.min(ph, pw * 1.35), base = Math.round(H * .64);
          back(B, P, rnd, pw, H, base, 3);
          /* The river: the city upside down, broken by ripples, fading into the dark. */
          for (let y = base; y < ph; y++) {
            const k = y - base, src = base - 1 - Math.round(k * 1.15), fade = Math.max(0, 1 - k / (base * .9));
            for (let x = 0; x < pw; x++) {
              const off = Math.round(Math.sin(y * 1.3 + N.n2(x * .15, y * .4) * 5) * (1 + k * .04)), c = src >= 0 ? B.get(x + off, src) : P.sky;
              B.set(x, y, mixc(mixc(P.sky, BLACK, .2), c, fade * (bayer(x, y) < .75 ? .6 : .35)));
            }
          }
          B.put(pg);
        });
      } },

    ecity: { n: 'Emote City', d: "Pixel city built from this stream's chat, its emotes lit up as signs on the roofs", p: 'none', grain: 0, flat: 1, e: 1, mv: 1, chat: 1, wi: 1,
      draw(g, C) {
        if (city) return city.draw(g, C);
        C.hint.wait = 1; ask();
        pix(g, C, 3, (pg, pw, ph) => { const B = buf(pw, ph), H = Math.min(ph, pw * 1.35); back(B, C.winter ? WINTER : C.P, C.rnd, pw, H, Math.round(H * .64), 0); B.put(pg); });
      },
      /* Its moving layer starts the city's own once it has arrived (the repaint kicks it). */
      fx(env) {
        let f = null; const F = () => f || (city && (f = city.fx(env)));
        return { step(...a) { F()?.step(...a); }, draw(g) { F()?.draw(g); }, settled: () => !F() || F().settled(), still() {} };
      } },

    synth: { n: 'Synthwave', d: 'A grid running out to a striped sun', p: 'halo', grain: .8,
      draw(g, C) {
        const { w, h, P, rnd } = C, H = Math.min(h, w * 1.25), hz = H * .58, R = Math.min(w, H) * .27, sx = w / 2, sy = hz - R * .32, LINE = mixc(P.c, P.h[2], .35);
        const sk = g.createLinearGradient(0, 0, 0, hz); sk.addColorStop(0, css(P.sky)); sk.addColorStop(.55, css(mixc(P.sky, P.a, .85))); sk.addColorStop(1, css(mixc(P.a, P.b, .55))); g.fillStyle = sk; g.fillRect(0, 0, w, hz);
        stars(g, C, w * hz / 900, 0, hz / h * .7, .6);
        const gl = g.createRadialGradient(sx, sy, R * .7, sx, sy, R * 2.6); gl.addColorStop(0, css(P.b, .35)); gl.addColorStop(1, css(P.b, 0)); g.fillStyle = gl; g.fillRect(0, 0, w, hz);
        /* The sun, cut by stripes that thicken towards the horizon. */
        const s = WP.H.cv(R * 2 * 2, R * 2 * 2), sg = s.getContext('2d'); sg.scale(2, 2);
        const sf = sg.createLinearGradient(0, 0, 0, R * 2); sf.addColorStop(0, css(mixc(P.c, WHITE, .5))); sf.addColorStop(.5, css(P.c)); sf.addColorStop(1, css(mixc(P.b, P.h[2], .4))); sg.fillStyle = sf; sg.beginPath(); sg.arc(R, R, R, 0, 6.2832); sg.fill();
        sg.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 7; k++) { const y = R * (.5 + k * .12), t = R * (.014 + .014 * k); sg.fillRect(0, y, R * 2, t); }
        g.drawImage(s, sx - R, sy - R, R * 2, R * 2);
        /* Mountains either side, outlined like a wireframe. */
        for (const side of [-1, 1]) {
          const pts = [[sx + side * R * .55, hz]]; let x = sx + side * R * .55;
          while (side > 0 ? x < w + 20 : x > -20) { x += side * (R * (.22 + .3 * rnd())); pts.push([x, hz - H * (.04 + .13 * rnd())]); }
          pts.push([side > 0 ? w + 20 : -20, hz]);
          g.fillStyle = css(mixc(P.sky, BLACK, .25)); g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath(); g.fill();
          g.strokeStyle = css(P.b, .55); g.lineWidth = 1; g.stroke();
          g.strokeStyle = css(P.b, .18); g.lineWidth = .6; g.beginPath(); for (let i = 1; i < pts.length - 1; i++) { g.moveTo(pts[i][0], pts[i][1]); g.lineTo((pts[i][0] + pts[i - 1][0]) / 2, hz); } g.stroke();
        }
        const fl = g.createLinearGradient(0, hz, 0, h); fl.addColorStop(0, css(mixc(P.sky, P.a, .45))); fl.addColorStop(.4, css(P.sky)); g.fillStyle = fl; g.fillRect(0, hz, w, h - hz);
        const grid = (lw, a) => {
          const st = g.createLinearGradient(0, hz, 0, Math.min(h, hz + (H - hz) * 1.6)); st.addColorStop(0, css(LINE, a * .08)); st.addColorStop(1, css(LINE, a)); g.strokeStyle = st; g.lineWidth = lw; g.beginPath();
          for (let k = 0; k < 60; k++) { const d = .22 + k * k * .03, y = hz + (H - hz) * .55 / d; if (y < hz + .6) break; if (y < h + 4) { g.moveTo(0, y); g.lineTo(w, y); } }
          const dh = (H - hz) * .55 / Math.max(1, h - hz); for (let i = -40; i <= 40; i++) { const X = i * w * .09; g.moveTo(sx, hz); g.lineTo(sx + X / dh * .9, h); }
          g.stroke();
        };
        grid(3, .16); grid(1, .7);
        const hl = g.createLinearGradient(0, hz - 2, 0, hz + 2); hl.addColorStop(0, css(LINE, 0)); hl.addColorStop(.5, css(mixc(LINE, WHITE, .4), .8)); hl.addColorStop(1, css(LINE, 0)); g.fillStyle = hl; g.fillRect(0, hz - 2, w, 4);
        darkFoot(g, C, Math.min(.92, H / h + .02), .55);
      } },

    ppeaks: { n: 'Pixel peaks', d: 'Mountains in a handful of colours', p: 'ember', grain: 0,
      draw(g, C) {
        const { P, rnd, N } = C;
        pix(g, C, 3, (pg, pw, ph) => {
          const B = buf(pw, ph), H = Math.min(ph, pw * 1.2), sky = [P.sky, mixc(P.sky, P.a, .6), P.a, mixc(P.a, P.b, .55), mixc(P.b, P.c, .35)];
          for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) B.set(x, y, dith(sky, Math.min(1, (y / (H * .62)) ** 1.4), x, y));
          const sx = pw * (.25 + .5 * rnd()), sy = H * .36, sr = Math.max(4, pw * .09);
          B.disc(sx, sy, sr * 1.9, mixc(P.b, P.c, .5), (x, y, dx, dy) => bayer(x, y) < .55 * (1 - Math.hypot(dx, dy) / (sr * 1.9)) * 1.6);
          B.disc(sx, sy, sr, mixc(P.c, WHITE, .45));
          for (let i = 0; i < 3; i++) { const cx = pw * rnd(), cy = H * (.12 + .2 * rnd()), cw = 6 + rnd() * 10; for (let j = 0; j < 4; j++) B.disc(cx + (j - 1.5) * cw * .35, cy - (j % 3 ? 1.5 : 0), cw * (.28 + .1 * (j % 2)), mixc(P.a, P.c, .28)); B.rect(cx - cw * .75, cy, cw * 1.5, 2, mixc(P.a, P.c, .28)); }
          for (let j = 0; j < 4; j++) {
            const base = H * (.5 + .13 * j), amp = H * (.3 - .055 * j), col = mixc(mixc(mixc(P.b, P.a, .45), P.c, .12), mixc(P.sky, BLACK, .3), (j / 3) ** .8), snow = mixc(P.c, WHITE, .55);
            if (j) for (let y = Math.round(base - amp * .4); y < base; y++) for (let x = 0; x < pw; x++) if (bayer(x, y) < .2 * (y - (base - amp * .4)) / (amp * .4)) B.set(x, y, mixc(B.get(x, y), mixc(P.a, P.b, .4), .5));
            for (let x = 0; x < pw; x++) {
              const top = Math.round(base - amp * sstep(.2, .95, N.ridge(x / pw * (1.5 + .55 * j) + j * 7.3, j * 2.1 + .5, 4)));
              for (let y = top; y < ph; y++) B.set(x, y, col);
              if (j === 0 && base - top > amp * .58) for (let y = top; y < top + 1 + (base - top - amp * .58) * .35; y++) B.set(x, y, snow);
              if (j === 3 && rnd() < .08) { const th = 4 + ((rnd() * 5) | 0); for (let k = 0; k < th; k++) B.rect(x - (k >> 1), top - th + k, 1 + (k & ~1), 1, mixc(col, BLACK, .3)); }
            }
          }
          B.put(pg);
        });
      } },

    arcade: { n: 'Arcade stars', d: 'A starfield from an old shooter, mid-scroll', p: 'glass', grain: 0,
      draw(g, C) {
        const { P, rnd, N } = C;
        pix(g, C, 2, (pg, pw, ph) => {
          const B = buf(pw, ph), neb = [mixc(P.sky, P.a, .55), mixc(P.a, P.b, .35)];
          for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const v = N.fbm(x / pw * 2.6, y / pw * 2.6, 4), t1 = sstep(.48, .74, v) * .7, t2 = sstep(.62, .82, v) * .5; B.set(x, y, bayer(x, y) < t2 ? neb[1] : bayer(x, y) < t1 ? neb[0] : P.sky); }
          for (let i = 0; i < pw * ph / 28; i++) B.set(rnd() * pw, rnd() * ph, mixc(WHITE, P.c, .5), .25 + .35 * rnd());
          for (let i = 0; i < pw * ph / 1500; i++) { const x = rnd() * pw, y = rnd() * ph, L = 3 + ((rnd() * 5) | 0), c = mixc(WHITE, P.c, .3 * rnd()); for (let k = 0; k < L; k++) B.set(x, y + k, c, (k + 1) / L * .9); }
          for (let i = 0; i < 2; i++) {
            const r = Math.max(5, pw * (.06 + .06 * rnd())), cx = pw * (.15 + .7 * rnd()), cy = ph * (i ? .55 + .3 * rnd() : .1 + .2 * rnd()), hue = P.h[(rnd() * 4) | 0], cols = [mixc(hue, BLACK, .75), mixc(hue, BLACK, .4), hue, mixc(hue, WHITE, .45)], ring = i === 0;
            const ringAt = (x, y) => { const dx = (x + .5 - cx) / (r * 1.9), dy = (y + .5 - cy) / (r * .55); return Math.abs(dx * dx + dy * dy - 1) < .14; };
            if (ring) for (let y = Math.floor(cy - r); y < cy + r; y++) for (let x = Math.floor(cx - r * 2); x < cx + r * 2; x++) if (y + .5 < cy && ringAt(x, y)) B.set(x, y, mixc(P.c, hue, .4));
            B.disc(cx, cy, r, (x, y, dx, dy) => { const nz = Math.sqrt(Math.max(0, 1 - (dx * dx + dy * dy) / (r * r))), l = Math.max(0, (-dx * .6 - dy * .5) / r + nz * .62); return dith(cols, l * .95 + .05 * Math.sin(dy * 1.4), x, y); });
            if (ring) for (let y = Math.floor(cy); y < cy + r; y++) for (let x = Math.floor(cx - r * 2); x < cx + r * 2; x++) if (ringAt(x, y)) B.set(x, y, mixc(P.c, hue, .4));
          }
          for (let i = 0; i < 6; i++) { const x = rnd() * pw | 0, y = rnd() * ph | 0, c = mixc(P.c, WHITE, .5); B.set(x, y, WHITE); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { B.set(x + a, y + b, c, .8); B.set(x + 2 * a, y + 2 * b, c, .35); } }
          B.put(pg);
        });
      } },

    dither: { n: 'Dither sunset', d: 'A sunset in ordered dithering, like an old screen', p: 'ember', grain: 0,
      draw(g, C) {
        const { P, rnd, N } = C, cols = [P.sky, mixc(P.sky, P.a, .75), mixc(P.a, P.b, .6), mixc(P.b, P.c, .5), mixc(P.c, WHITE, .55)];
        pix(g, C, 2, (pg, pw, ph) => {
          const B = buf(pw, ph), H = Math.min(ph, pw * 1.3), hz = Math.round(H * .6), sx = pw * (.5 + (rnd() - .5) * .3), sr = Math.min(pw, H) * .15, sy = hz - sr * .45;
          C.hint.hz = hz * 2; C.hint.mx = sx * 2;
          const skyV = (x, y) => {
            const t = y / hz, d = Math.hypot(x - sx, y - sy) / sr; let v = .06 + .6 * t ** 1.7 + (d > 1 ? .34 * Math.exp(-(d - 1) * .9) : .95);
            const cl = N.fbm(x / pw * 1.6 + 3, y / H * 7, 4); if (t > .2 && t < .92 && cl > .56) v = d < 1 && cl < .6 ? v : v * .45 + (cl < .6 ? .22 : .05);
            return Math.min(.999, v);
          };
          for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
            let v;
            if (y < hz) v = skyV(x, y);
            else { const k = y - hz, t = k / Math.max(1, ph - hz); v = skyV(x, hz - 1 - k * .9) * (.62 - .3 * t); if (Math.abs(x - sx) < sr * (1.1 + t * 1.5) * (.7 + .5 * bayer(x, y)) &&Math.sin(y * 1.9 + N.n2(x * .25, y * .6) * 7) > .35) v = Math.max(v, .72 - .55 * t); }
            B.set(x, y, dith(cols, v, x, y));
          }
          for (let x = 0; x < pw; x++) { const top = Math.round(hz - 1 - Math.max(0, N.fbm(x / pw * 3 + 8, 2, 3) - .5) * H * .18); for (let y = top; y < hz; y++) B.set(x, y, mixc(P.sky, BLACK, .3)); }
          B.put(pg);
        });
      } },

    lava: { n: 'Lava lamp', d: 'Warm wax blobs, caught mid-rise', q: .5, p: 'ember',
      px(C) {
        const { P, w, h, rnd } = C, n = 4 + Math.round(h / w * 1.5), bl = [...Array(n)].map((_, i) => [w * (.16 + .68 * rnd()), h * (.06 + .8 * (i + rnd() * .8) / n), w * (.07 + .09 * rnd()), .7 + .5 * rnd()]);
        bl.push([w * .5, h + w * .12, w * .34, 1]);
        const WAX = lut([[0, mixc(P.b, BLACK, .35)], [.55, P.b], [.85, mixc(P.b, P.c, .6)], [1, mixc(P.c, WHITE, .4)]]);
        return (x, y, o) => {
          let f = 0; for (const [bx, by, r, s] of bl) { const dx = x - bx, dy = (y - by) * s, q = (dx * dx + dy * dy) / (4 * r * r); if (q < 1) f += (1 - q) ** 3 * 2.4; }
          const ny = y / h, light = .45 + .55 * ny;
          if (f > 1) { const rim = Math.exp(-(f - 1) * 2.6), i = (Math.min(1, (.3 + .5 * rim) * light + .25 * rim) * 255) | 0; o[0] = WAX[i * 3]; o[1] = WAX[i * 3 + 1]; o[2] = WAX[i * 3 + 2]; }
          else { const gl = f * f * .55 * light; for (let q = 0; q < 3; q++) o[q] = P.sky[q] + (P.a[q] - P.sky[q]) * (.2 + .35 * ny) + P.b[q] * gl; }
        };
      },
      draw(g, C) { const { w, h } = C, s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(.16, 'rgba(255,255,255,.05)'); s.addColorStop(.24, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, w, h); } },
  });
}

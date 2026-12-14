// @ts-nocheck -- ported unchanged in substance from the reviewed looks board
// (artifacts/extension-polish-audit-20261126/looks). Its typed boundary is
// src/shared/wallpaperContract.ts, reached only through ./index.ts.
/* Wallpapers: our own, drawn on the device. The engine and its first recipes; each shelf file adds more.
   Any recipe × 4 Paints × any seed, so a variant costs no download. */
/* A small seeded random source, so a wallpaper and its seed always draw the same picture. */
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const WP = (() => {
  // Static intermediate canvases are sampled for contrast or copied into another
  // canvas. Set their readback hint on creation, before any recipe obtains a
  // context. The visible panel canvas and its moving layer keep the default.
  const cv = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    c.getContext('2d', { willReadFrequently: true });
    return c;
  };
  const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const css = (c, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`;
  const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  /* Each Paint brings a dark sky, three lights, and four hues for the colour-field recipes (Mesh, Bokeh). */
  const WPAL = {
    none: { sky: '#07060c', a: '#1c1240', b: '#5a3fae', c: '#c4b5fd', h: ['#5b3fb0', '#8b5cf6', '#4f6ee8', '#c084fc'] },
    glass: { sky: '#040a0e', a: '#0b2c3a', b: '#2a9fb8', c: '#b6f3ff', h: ['#1f8fa6', '#3f6fe0', '#8b7cf6', '#5fd4e6'] },
    etched: { sky: '#090705', a: '#2c1f0a', b: '#b07a22', c: '#ffe8a6', h: ['#8a5a14', '#efc96a', '#c2703a', '#e9b44c'] },
    halo: { sky: '#0a060a', a: '#311330', b: '#b3629e', c: '#fbcfe8', h: ['#9d4f8a', '#e6a9d6', '#8b7cf6', '#f0a6a0'] },
  };
  /* Value noise with a quintic fade, fractal sums of it, and a ridged version for mountains. */
  function makeNoise(seed) {
    const r = mulberry(seed * 7919 + 13), P = new Uint8Array(512), G = new Float32Array(256);
    for (let i = 0; i < 256; i++) { P[i] = i; G[i] = r(); }
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = P[i]; P[i] = P[j]; P[j] = t; }
    for (let i = 0; i < 256; i++) P[i + 256] = P[i];
    const n2 = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
      const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
      const a = G[P[P[X] + Y]], b = G[P[P[X + 1] + Y]], c = G[P[P[X] + Y + 1]], d = G[P[P[X + 1] + Y + 1]];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const fbm = (x, y, o = 5) => { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * n2(x * f + i * 31.7, y * f - i * 17.3); n += a; f *= 2.03; a *= .5; } return s / n; };
    const ridge = (x, y, o = 5) => { let s = 0, a = .5, f = 1, n = 0, wt = 1; for (let i = 0; i < o; i++) { let v = 1 - Math.abs(n2(x * f + i * 31.7, y * f) * 2 - 1); v *= v; s += a * v * wt; wt = Math.min(1, v * 1.7); n += a; f *= 2.03; a *= .5; } return s / n; };
    return { n2, fbm, ridge };
  }
  function lut(stops) {
    const L = new Uint8ClampedArray(768);
    for (let i = 0; i < 256; i++) {
      const t = i / 255; let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      const [t0, c0] = stops[k], [t1, c1] = stops[k + 1], u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0 || 1)));
      for (let j = 0; j < 3; j++) L[i * 3 + j] = c0[j] + (c1[j] - c0[j]) * u;
    }
    return L;
  }
  /* Per-pixel recipes run at part resolution and are scaled up; grain hides the step. */
  function field(w, h, fn) {
    const c = cv(w, h), g = c.getContext('2d'), im = g.createImageData(c.width, c.height), d = im.data, o = [0, 0, 0, 255];
    for (let y = 0, i = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) { o[3] = 255; fn(x, y, o); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = o[3]; }
    g.putImageData(im, 0, 0); return c;
  }
  function stars(g, C, n, y0, y1, amax, band) {
    const { w, h, rnd, P } = C;
    for (let i = 0; i < n; i++) {
      const x = rnd() * w, fy = y0 + (y1 - y0) * rnd(), y = h * fy, m = rnd() ** 7, keep = rnd();
      if (band && keep > band(x, y)) continue;
      const r = .35 + 1.5 * m, a = amax * (.25 + .75 * rnd() ** 2.5) * (1 - .6 * (fy - y0) / (y1 - y0 || 1)), col = mixc([255, 255, 255], P.c, rnd() * .45);
      if (m > .4) { const R = r * 5, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, css(col, a * .5)); gr.addColorStop(1, css(col, 0)); g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2); }
      g.fillStyle = css(col, a); g.beginPath(); g.arc(x, y, r * .6, 0, 6.2832); g.fill();
    }
  }
  const darkFoot = (g, C, from, a = .9) => { const { w, h, P } = C, v = g.createLinearGradient(0, h * from, 0, h); v.addColorStop(0, css(P.sky, 0)); v.addColorStop(.35, css(P.sky, a)); v.addColorStop(1, css(P.sky)); g.fillStyle = v; g.fillRect(0, h * from, w, h * (1 - from)); };
  /* Pixel art: draw at 1/s size, then scale up with no smoothing so each pixel stays square. */
  function pix(g, C, s, fn) {
    const pw = Math.ceil(C.w / s), ph = Math.ceil(C.h / s), c = cv(pw, ph), pg = c.getContext('2d');
    fn(pg, pw, ph);
    g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, pw * s, ph * s); g.imageSmoothingEnabled = true;
  }
  /* Ordered (Bayer 4×4) dithering: the threshold for a pixel, and a colour picked from a list of stops by it. */
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], bayer = (x, y) => (BAY[(y & 3) * 4 + (x & 3)] + .5) / 16;
  const dith = (cols, t, x, y) => { const f = Math.max(0, Math.min(.9999, t)) * (cols.length - 1), i = f | 0; return cols[f - i > bayer(x, y) ? i + 1 : i]; };
  const RECIPES = {
    topo: { n: 'Contours', d: 'A map of hills, every fifth line heavier', q: .75,
      px(C) {
        const { N, P, w, h } = C, H = new Float32Array(w * h), S = P.sky, A = P.a, Bc = P.b, Cc = P.c;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = N.fbm(x / w * 2.2, y / w * 2.2, 5) * 34;
        return (x, y, o) => {
          const i = y * w + x, v = H[i], gx = (H[i + (x < w - 1 ? 1 : 0)] - H[i - (x ? 1 : 0)]) * .5, gy = (H[i + (y < h - 1 ? w : 0)] - H[i - (y ? w : 0)]) * .5;
          const f = v - Math.floor(v), dl = Math.min(f, 1 - f) / (Math.hypot(gx, gy) + 1e-4), major = Math.round(v) % 5 === 0;
          const ny = y / h, lit = Math.exp(-((x / w - .3) ** 2 + (ny - .1) ** 2 * 2.5) / .12), fade = 1 - .6 * sstep(.25, 1, ny);
          const line = Math.max(0, 1 - dl / (major ? 1.15 : .65)) * (major ? .75 : .4) * (.45 + .55 * lit) * fade;
          for (let q = 0; q < 3; q++) { const base = S[q] + (A[q] - S[q]) * (.22 + .6 * lit) * fade; o[q] = base + ((major ? Cc[q] : Bc[q]) - base) * line; }
        };
      } },

    ink: { n: 'Marble', d: 'Dark stone with lit veins', q: .5,
      px(C) {
        const { N, P, w, h } = C, S = P.sky, A = P.a, Bc = P.b, Cc = P.c;
        return (x, y, o) => {
          const X = x / w * 1.5, Y = y / w * 1.5, wx = X + 1.2 * N.fbm(X * 1.2, Y * 1.2, 4), wy = Y + 1.2 * N.fbm(X * 1.2 + 3.3, Y * 1.2 + 7.1, 4);
          const ph = (wx * 1.1 + wy * 2.4) * 4.6 + 5.5 * N.fbm(wx * 1.7, wy * 1.7, 3), s = Math.sin(ph);
          const v1 = Math.pow(1 - Math.abs(s), 26), v2 = Math.pow(1 - Math.abs(Math.sin(ph * 2.3 + 1.7)), 60) * .5, wash = .5 + .5 * Math.sin(ph * .5 + 1), L = .35 + .65 * Math.exp(-(y / h) * 1.6);
          for (let q = 0; q < 3; q++) o[q] = S[q] + (A[q] - S[q]) * wash * .75 * L + Bc[q] * v2 * .35 * L + Cc[q] * v1 * .42 * L;
        };
      } },

    silk: { n: 'Silk', d: 'Folds catching a soft light', q: .5,
      px(C) {
        const { N, P, w, h } = C, S = P.sky, A = P.a, Bc = P.b, Cc = P.c;
        return (x, y, o) => {
          const X = x / w, Y = y / w, u = X * .78 + Y * .62, v = -X * .62 + Y * .78;
          const yy = v * 3.6 + .5 * Math.sin(u * 3.4 + 5 * (N.fbm(u * 1.1, v * 1.1, 4) - .5)) + .3 * N.fbm(u * 2.2, v * 2.2, 3);
          const shade = .5 + .5 * Math.sin(yy * 4.4), sp = Math.pow(Math.max(0, Math.sin(yy * 4.4 + .5)), 18), ny = y / h;
          const L = Math.exp(-((X - .28) ** 2 * 1.4 + (ny - .08) ** 2 * 3) / .35);
          for (let q = 0; q < 3; q++) o[q] = S[q] + (A[q] - S[q]) * shade * .85 * (.25 + .75 * L) + Bc[q] * sp * .38 * L + Cc[q] * sp * sp * sp * .3 * L;
        };
      } },

    /* Colour fields laid over each other, not added: each hue stays itself where it is strongest. */
    mesh: { n: 'Mesh', d: 'Soft colour fields with film grain', grain: 1.4,
      draw(g, C) {
        const { P, w, h, rnd } = C, H = Math.min(h, w * 1.4), t = cv(Math.ceil(w / 4), Math.ceil(H / 4)), tg = t.getContext('2d'), s = t.width / w, R = Math.max(w, H);
        tg.fillStyle = css(mixc(P.sky, P.a, .5)); tg.fillRect(0, 0, t.width, t.height);
        const fields = [[mixc(P.a, P.sky, .3), .95], ...P.h.map(c => [mixc(c, P.sky, .28), .78]), [P.b, .5], [mixc(P.c, P.b, .45), .32]];
        fields.forEach(([col, a], i) => {
          const x = w * ((i * .618 + .15 + .2 * rnd()) % 1), y = H * (.06 + .62 * rnd()), r = R * (.3 + .26 * rnd()), gr = tg.createRadialGradient(x * s, y * s, 0, x * s, y * s, r * s);
          gr.addColorStop(0, css(col, a)); gr.addColorStop(.55, css(col, a * .42)); gr.addColorStop(1, css(col, 0)); tg.fillStyle = gr; tg.fillRect(0, 0, t.width, t.height);
        });
        g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, w, H);
        if (h > H) { g.fillStyle = css(P.sky); g.fillRect(0, H - 1, w, h - H + 1); }
        darkFoot(g, C, Math.min(.8, H * .62 / h), .82);
      } },

  };

  /* Shelves: how the library is sorted. Each recipe also names the Paint it looks best in (p). */
  const SHELVES = [
    { k: 'moving', n: 'Moving', d: "Moves with this stream's chat and settles when it's quiet." },
    { k: 'night', n: 'Night sky', d: "Tonight's moon, a ringed planet and what crosses the dark, in the sky's own colours." },
    { k: 'chat', n: 'Emotes', d: "Made from this stream's own emotes, drawn on your screen only." },
    { k: 'retro', n: 'Pixel & retro', d: 'Pixel art, dithering and old-screen colour.' },
    { k: 'art', n: 'Art & patterns', d: 'Homages to public-domain paintings and prints, and patterns centuries old.' },
  ];
  const FIRST = { topo: ['art', 'glass'], ink: ['art', 'none'], silk: ['art', 'halo'], mesh: ['art', 'halo'] };
  for (const k in FIRST) [RECIPES[k].sh, RECIPES[k].p] = FIRST[k];
  /* Kept as the same object, so a recipe may describe itself live (Tonight's moon names tonight's phase). */
  const add = (sh, recipes) => { for (const k in recipes) { recipes[k].sh = sh; RECIPES[k] = recipes[k]; } };

  let GR = null;
  function grainTile() {
    if (GR) return GR; const c = cv(160, 160), g = c.getContext('2d'), im = g.createImageData(160, 160), r = mulberry(99);
    for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (r() - .5) * 120; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); return (GR = c);
  }
  /* Every wallpaper ends the same way: a vignette and a little grain, so none of them reads as a flat gradient.
     A recipe marked flat (pixel art, a printed chart) keeps its edges: no vignette. */
  function finish(g, C, k, grain, flat) {
    const { w, h } = C, v = g.createRadialGradient(w * .5, h * .28, Math.min(w, h) * .2, w * .5, h * .5, Math.hypot(w, h) * .62);
    if (!flat) { v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = v; g.fillRect(0, 0, w, h); }
    g.setTransform(1, 0, 0, 1, 0, 0); if (!grain) return; g.globalCompositeOperation = 'overlay'; g.globalAlpha = Math.min(1, .12 * grain);
    g.fillStyle = g.createPattern(grainTile(), 'repeat'); g.fillRect(0, 0, w * k, h * k); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  /* The open sky above the header card on the reviewed board. On Twitch it is 32 px since 10 Dec (★G1, was 40-96 px);
     subjects keep this placement, so their lower part sits behind the header card's frost. */
  const SKY = 72;
  const cache = new Map();
  /* The last full-size picture, one only: the panel paints again at the same size when it is first observed or remounted,
     and the slowest recipes take 40-60 ms in Chromium. Small pictures (Settings thumbnails) stay in the map above. */
  let last = null;
  /* winter: a recipe that has a Winter mood (wi) draws it; chat recipes redraw when the chat minutes change (ce). */
  function render(key, paint, seed, w, h, k = Math.min(devicePixelRatio || 1, 2), bare = false, winter = false) {
    const R = RECIPES[key]; w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h)); bare = !!(bare && R.mv); winter = !!(winter && R.wi);
    const id = [key, paint, seed, w, h, k, R.e ? api.epoch : '', bare ? 'b' : '', R.chat ? api.ce : '', winter ? 'w' : ''].join('|'); if (cache.has(id)) return cache.get(id);
    if (last && last.id === id) return last.out;
    const pal = WPAL[paint], P = { sky: rgb(pal.sky), a: rgb(pal.a), b: rgb(pal.b), c: rgb(pal.c), h: pal.h.map(rgb) };
    /* E: the stream's emote pictures at their own size (up to 128 px), most used first, with their use counts.
       sky: the open sky above the header card, which subjects are placed against. bare: a moving one without its still frame. */
    const base = { N: makeNoise(seed * 31 + key.length), P, paint, s: seed, E: R.e ? emotes() : [], sky: SKY, bare, winter };
    const out = cv(w * k, h * k), g = out.getContext('2d');
    g.fillStyle = pal.sky; g.fillRect(0, 0, out.width, out.height);
    if (R.px) {
      const q = R.q || .5, fw = Math.max(4, Math.round(w * q)), fh = Math.max(4, Math.round(h * q));
      g.imageSmoothingQuality = 'high'; g.drawImage(field(fw, fh, R.px({ ...base, w: fw, h: fh, rnd: mulberry(seed * 977 + 3) })), 0, 0, out.width, out.height);
    }
    g.setTransform(k, 0, 0, k, 0, 0);
    /* hint: positions a recipe shares with its moving parts (a meteor radiant, a horizon), kept on the picture. */
    const C = { ...base, w, h, rnd: mulberry(seed * 977 + 5), hint: {} };
    if (R.draw) R.draw(g, C);
    out.__hint = C.hint;
    finish(g, C, k, R.grain ?? 1, R.flat);
    if (out.width * out.height <= 1 << 16) { if (cache.size > 48) cache.delete(cache.keys().next().value); cache.set(id, out); }
    else last = { id, out };
    return out;
  }
  /* Draws a wallpaper into a canvas at its laid-out size. The canvas stops at 2× pixels, so on a sharper screen a pixel-art scene is
     scaled with hard cells, never smoothed. The canvas keeps the picture's hint, and a moving layer over it draws once more. */
  function paintInto(el, key, paint, seed, bare, winter) {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return null;
    const src = render(key, paint, seed, w, h, undefined, bare, winter); el.width = src.width; el.height = src.height; el.style.imageRendering = RECIPES[key].pixelArt ? 'pixelated' : ''; el.getContext('2d').drawImage(src, 0, 0);
    /* Its arguments stay on it, and a picture still waiting for part of its recipe (Emote City's own script) keeps it in wait,
       so it paints again when that arrives (./retro.ts). */
    el.__hint = src.__hint; el.__p = [key, paint, seed, bare, winter]; if (src.__hint.wait) api.wait.add(el); api.repainted?.(el); return src;
  }
  /* The stream's minutes, kept as chat per minute (null: a missing minute), for recipes built from it (Emote City's skyline). */
  function setChat(list) { const a = list?.length ? list.map(r => r.missing ? null : r.chatCount) : null; if (String(a) === String(api.chat)) return; api.chat = a; api.ce++; }
  /* The brightest pixel inside a box: the worst place for text that sits over it. */
  function brightest(src, cssW, x, y, w, h) {
    const k = src.width / cssW, X = Math.max(0, Math.floor(x * k)), Y = Math.max(0, Math.floor(y * k)), W = Math.max(1, Math.min(src.width - X, Math.floor(w * k))), H = Math.max(1, Math.min(src.height - Y, Math.floor(h * k)));
    const d = src.getContext('2d').getImageData(X, Y, W, H).data; let best = -1, bi = 0;
    for (let i = 0; i < d.length; i += 8) { const l = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; if (l > best) { best = l; bi = i; } }
    return [d[bi], d[bi + 1], d[bi + 2]];
  }
  /* sprites() and counts are set by ./index.ts: epoch goes up when the emote pictures arrive, so emote wallpapers redraw. */
  const AVG = new WeakMap();
  /* An emote's own colour: its opaque pixels, the saturated ones counting most. */
  function avgColour(img) {
    if (AVG.has(img)) return AVG.get(img);
    let out = [140, 120, 200];
    try {
      const c = cv(10, 10), x = c.getContext('2d'); x.drawImage(img, 0, 0, 10, 10);
      const d = x.getImageData(0, 0, 10, 10).data; let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a < .5) continue; const s = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]), wt = a * (.3 + s / 255); r += d[i] * wt; gg += d[i + 1] * wt; b += d[i + 2] * wt; n += wt; }
      if (n) out = [r / n, gg / n, b / n];
    } catch { /* a picture that cannot be read keeps the plain colour */ }
    AVG.set(img, out); return out;
  }
  const emotes = () => (api.sprites ? api.sprites() : []).filter(Boolean).map((img, i) => ({ img, w: img.width, h: img.height, n: api.counts[i] || 1, avg: avgColour(img) }));
  /* ---- Sky helpers shared by the Night sky, Emotes and Moving shelves: real sky colours, sharp pinpoint stars. ---- */
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const WHITE = [255, 255, 255], WARM = [255, 214, 170], COOL = [190, 214, 255];
  function vgrad(g, w, h, stops) { const l = g.createLinearGradient(0, 0, 0, h); for (const [t, c] of stops) l.addColorStop(t, c); g.fillStyle = l; g.fillRect(0, 0, w, h); }
  function glow(g, x, y, r, col, a) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, css(col, a)); gr.addColorStop(1, css(col, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  /* A per-pixel field in CSS pixels at part resolution, scaled up into g between rows y0 and y1. */
  function fieldIn(g, w, h, q, fn, y0 = 0, y1 = h) {
    const fw = Math.max(2, Math.round(w * q)), fh = Math.max(2, Math.round((y1 - y0) * q)), c = cv(fw, fh), x = c.getContext('2d'), im = x.createImageData(fw, fh), d = im.data, o = [0, 0, 0, 0];
    for (let j = 0, i = 0; j < fh; j++) for (let k = 0; k < fw; k++, i += 4) { o[3] = 255; fn((k + .5) / q, y0 + (j + .5) / q, o); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = o[3]; }
    x.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, y0, w, y1 - y0);
  }
  /* Sharp pinpoint stars, 0.45-1.3 px, a glow only on the brightest. */
  function pinStars(g, w, h, rnd, n, dens, cols = [WHITE, WHITE, COOL, WARM], amax = 1) {
    for (let i = 0; i < n; i++) {
      const x = rnd() * w, y = rnd() * h;
      if (dens && rnd() > dens(x, y)) continue;
      const m = rnd() ** 5, r = .45 + .85 * m, a = amax * (.4 + .6 * rnd() ** 1.4), col = cols[(rnd() * cols.length) | 0];
      if (m > .55) glow(g, x, y, r * 4.5, col, a * .28);
      g.fillStyle = css(col, a); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      if (m > .8) { g.strokeStyle = css(col, a * .5); g.lineWidth = .5; g.beginPath(); g.moveTo(x - r * 5, y); g.lineTo(x + r * 5, y); g.moveTo(x, y - r * 5); g.lineTo(x, y + r * 5); g.stroke(); }
    }
  }
  /* Deep ink below, the sky's own colour in the open sky above the header. */
  const skyBase = (g, C, top = '#0a1428', mid = '#070b17') => vgrad(g, C.w, C.h, [[0, top], [Math.min(.35, C.sky * 2.4 / C.h), mid], [.55, '#05070e'], [1, '#04050a']]);
  const skyStars = (g, C, n = 1, avoid) => pinStars(g, C.w, C.h, C.rnd, Math.round(C.w * C.h / 210 * n), (x, y) => (.25 + .75 * (1 - sstep(0, C.h * .7, y))) * (avoid ? avoid(x, y) : 1));
  /* An emote centred at x,y, its long side s; hard pixels when scaled up, so it stays crisp. */
  function putEmote(g, e, x, y, s, a = 1) {
    const k = s / Math.max(e.w, e.h), w = e.w * k, h = e.h * k;
    g.save(); g.globalAlpha = a; g.imageSmoothingEnabled = k < 1.4; g.imageSmoothingQuality = 'high';
    g.drawImage(e.img, Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h)); g.restore();
  }
  /* An emote picked at random, the more used ones more often. */
  function weighted(E, rnd) { const tot = E.reduce((s, e) => s + e.n, 0); let r = rnd() * tot; for (const e of E) { r -= e.n; if (r <= 0) return e; } return E[0]; }
  const api = {
    RECIPES, WPAL, SHELVES, add, render, paintInto, brightest, setChat, epoch: 0, sprites: null, counts: [], chat: null, ce: 0, wait: new Set(),
    H: { cv, rgb, mixc, css, sstep, makeNoise, lut, field, stars, darkFoot, pix, bayer, dith, TAU, clamp, WHITE, WARM, COOL, vgrad, glow, fieldIn, pinStars, skyBase, skyStars, putEmote, weighted, mulberry },
    get keys() { return Object.keys(RECIPES); },
    shelf: k => Object.keys(RECIPES).filter(r => RECIPES[r].sh === k),
  };
  return api;
})();

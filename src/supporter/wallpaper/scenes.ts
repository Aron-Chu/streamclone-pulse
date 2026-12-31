// @ts-nocheck -- ported from the reviewed wallpaper redraws (artifacts/ext-life-20261229/board4/live/remakes.js).
// Its typed boundary is src/shared/wallpaperContract.ts, reached only through ./withCity.ts and
// src/content/wallpaperScenes.ts.
/* The six redrawn wallpapers (30 Dec): Rain on the window, Relief map, Coast road, Paper sea, Mosaic dome, The late show.
   Each keeps the key of the one it replaced, so a saved pick shows its redraw. Drawn by code from the seed, with the
   engine's own helpers (WP.H) where they are the same.
   draw(g, C): the still picture; C.hint.scene is what its moving part needs. move(env, scene): step(seconds) and draw(g),
   on a layer the engine has already cleared. The engine paces and stops it (./engine.ts scene). */
export function wallpaperScenes(WP) {
  const { TAU, cv, css, field, putEmote, mixc: mix, sstep: ss, mulberry: rng } = WP.H, { sin, cos, abs, min, max, exp, hypot, floor, sqrt, PI } = Math
  /* Softer than the engine's noise, and the redraws were tuned on it. */
  const noise = seed => {
    const r = rng(seed * 7919 + 13), P = new Uint8Array(512), G = new Float32Array(256)
    for (let i = 0; i < 256; i++) { P[i] = i; G[i] = r() }
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = P[i]; P[i] = P[j]; P[j] = t }
    for (let i = 0; i < 256; i++) P[i + 256] = P[i]
    const n2 = (x, y) => {
      const xi = floor(x), yi = floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
      const a = G[P[P[X] + Y]], b = G[P[P[X + 1] + Y]], c = G[P[P[X] + Y + 1]], d = G[P[P[X + 1] + Y + 1]]
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
    }
    const fbm = (x, y, o = 5) => { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * n2(x * f + i * 31.7, y * f - i * 17.3); n += a; f *= 2.03; a *= .5 } return s / n }
    return { n2, fbm }
  }
  const grad = (g, x0, y0, x1, y1, ...st) => { const l = g.createLinearGradient(x0, y0, x1, y1); st.forEach(([t, c]) => l.addColorStop(t, c)); return l }
  const glow = (g, x, y, r, col, a) => { const l = g.createRadialGradient(x, y, 0, x, y, r); l.addColorStop(0, css(col, a)); l.addColorStop(.4, css(col, a * .4)); l.addColorStop(1, css(col, 0)); g.fillStyle = l; g.fillRect(x - r, y - r, r * 2, r * 2) }
  /* A soft copy: drawn small, then drawn large. */
  const soft = (c, n) => { let a = c; for (let s = 2; s <= n; s *= 2) { const b = cv(c.width / s, c.height / s), x = b.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, b.width, b.height); a = b } return a }
  const scaleOf = g => g.getTransform().a

  /* ---- 1. Rain on the window ---- */
  /* The street behind the glass, out of focus: lamps and cars run to one far point, their light smeared down the wet road. */
  const street = (w, h, seed) => {
    const r = rng(seed * 977 + 5), S = cv(w, h), s = S.getContext('2d'), vx = w * (.36 + .28 * r()), vy = min(h * .3, 168)
    s.fillStyle = grad(s, 0, 0, 0, h, [0, '#0c2030'], [.3, '#21384a'], [.36, '#15242f'], [1, '#081018']); s.fillRect(0, 0, w, h)
    for (let i = 0; i < 9; i++) for (const q of [-1, 1]) { const p = .82 ** i, x = vx + q * p * w * .75, b = 60 * p; s.fillStyle = css(mix([32, 50, 64], [8, 14, 20], p), .8); s.fillRect(q < 0 ? x - b : x, vy - h * (.2 + .3 * r()) * p, b, h * .32 * p) }
    glow(s, vx, vy, w * .9, [255, 140, 70], .42)
    s.globalCompositeOperation = 'lighter'
    const disc = (x, y, R, c, a) => {
      const l = s.createRadialGradient(x, y, 0, x, y, R); l.addColorStop(0, css(c, a * .62)); l.addColorStop(.8, css(c, a * .8)); l.addColorStop(.92, css(c, a)); l.addColorStop(1, css(c, 0)); s.fillStyle = l; s.beginPath(); s.arc(x, y, R, 0, TAU); s.fill()
      const y1 = max(y, vy) + abs(y - vy) * 1.5 + R * 14; s.fillStyle = grad(s, 0, vy, 0, y1, [0, css(c, 0)], [.35, css(c, a * .34)], [1, css(c, 0)]); s.fillRect(x - R * .7, vy, R * 1.4, y1 - vy)
    }
    const amber = [255, 164, 72], red = [255, 48, 34], white = [255, 226, 184], teal = [50, 220, 190], blue = [70, 140, 255], all = [amber, teal, blue, white, red]
    for (let i = 0; i < 11; i++) for (const q of [-1, 1]) { const p = .72 ** i; disc(vx + q * p * w * .6 + r() * 8 * p, vy - p * vy * .8 - r() * 8, 3 + 22 * p, amber, .62) }
    for (let i = 0; i < 30; i++) { const p = r() ** 1.4, q = i & 1 ? -1 : 1; disc(vx + q * w * (.12 + .7 * p + .2 * r() * p), vy + h * (.03 - .36 * r() * p), 3 + 14 * p * r() + 3 * p, all[i % 5], .3 + .35 * r()) }
    for (let i = 0; i < 9; i++) { const p = .74 ** i, q = r() < .5 ? -1 : 1, x = vx + q * w * .24 * p, y = vy + h * .3 * p; for (const e of [-1, 1]) disc(x + e * 22 * p, y, 3 + 10 * p, q < 0 ? white : red, .55) }
    return S
  }
  const rain = {
    draw(g, { w, h, s: seed, hint }) {
      const k = scaleOf(g), W = g.canvas.width, H = g.canvas.height, r = rng(seed * 71 + 9), S = street(w, h, seed), sd = S.getContext('2d').getImageData(0, 0, w, h).data
      g.imageSmoothingQuality = 'high'; g.drawImage(soft(S, 8), 0, 0, w, h)
      g.fillStyle = 'rgba(120,150,170,.08)'; g.fillRect(0, 0, w, h)
      /* Wiped tracks where drops have run, clear through the misted glass. */
      const M = cv(W, H), m = M.getContext('2d'), beads = []
      m.scale(k, k); m.lineCap = m.lineJoin = 'round'
      for (let i = 0; i < 7; i++) {
        let x = w * (i + .1 + .8 * r()) / 7, y = r() < .5 ? -9 : h * r() * .6, v = 0; const R = 2.4 + 2.8 * r(), end = y + h * (.2 + .6 * r()), y0 = y
        for (; y < end; y += 4) { const p = x; v = v * .8 + (r() - .5) * 1.1; x += v; m.lineWidth = R * (.7 + .9 * (y - y0) / (end - y0)); m.beginPath(); m.moveTo(p, y); m.lineTo(x, y + 4); m.stroke(); if (r() < .22) beads.push([x + (r() - .5) * R, y, .5 + r() * 1.4]) }
        beads.push([x, y, R * 1.4])
      }
      const md = m.getImageData(0, 0, W, H).data
      m.globalCompositeOperation = 'source-in'; m.drawImage(soft(S, 2), 0, 0, w, h); g.drawImage(M, 0, 0, w, h)
      const im = g.getImageData(0, 0, W, H), d = im.data
      const drop = (cx, cy, R) => {
        cx *= k; cy *= k; R *= k
        const a = (r() - .5) * .3, b = (r() - .5) * .35
        for (let y = max(0, floor(cy - R * 1.3)); y < min(H, cy + R * 1.3); y++) for (let x = max(0, floor(cx - R * 1.3)); x < min(W, cx + R * 1.3); x++) {
          const u = (x + .5 - cx) / R, v = (y + .5 - cy) / R, q = u * u * (1 + a - v * .22) + v * v * (.86 - a) + b * u * v * v
          if (q > 1) continue
          const e = min(1, (1 - q) * R * .6), f = .5 + .5 * q
          const sx = min(w - 1, max(0, cx / k - u * f * w * .5)) | 0, sy = min(h - 1, max(0, h * .34 - v * f * h * .34)) | 0, j = (sy * w + sx) * 4, i = (y * (W | 0) + x) * 4
          const m = 1.25 - q * q * 1.05, l = max(0, v * .9 + u * .25) * q * (1 - q) * 210 + (R > 5 ? exp(-((u + .34) ** 2 + (v + .42) ** 2) * 26) * 150 : 0)
          d[i] += (sd[j] * m + l - d[i]) * e; d[i + 1] += (sd[j + 1] * m + l * .92 - d[i + 1]) * e; d[i + 2] += (sd[j + 2] * m + l * .85 - d[i + 2]) * e
        }
      }
      const big = []
      const put = (n, lo, hi) => { for (let t = 0; t < n; t++) { const x = r() * w, y = r() * h, R = lo + (hi - lo) * r() ** 2.5; if (md[((y * k | 0) * W + (x * k | 0)) * 4 + 3] > 9 || big.some(b => hypot(b[0] - x, b[1] - y) < b[2] + R + .6)) continue; if (R > 1.1) big.push([x, y, R]); drop(x, y, R) } }
      put(80, 4, 10); put(700, 1.4, 4); put(3600, .4, 1.1)
      beads.forEach(b => drop(...b))
      g.putImageData(im, 0, 0); hint.scene = S
    },
    /* Three drops at a time let go, run in fits and starts, and leave a clear track that mists over again. */
    move({ W, H }, S) {
      const k = min(globalThis.devicePixelRatio || 1, 2), r = rng(44), F = cv(W, H), T = cv(W * k, H * k), D = [0, 1, 2].map(i => ({ w: .1 + i * 2.5 })), f = F.getContext('2d'), m = T.getContext('2d')
      f.scale(1, -1); f.drawImage(S, 0, -H); m.scale(k, k); m.lineCap = 'round'; m.strokeStyle = m.createPattern(S, 'repeat')
      let mist = 0
      return {
        step(t) {
          /* In few, larger steps: a tiny fade each frame rounds away and leaves a grey ghost. */
          if ((mist += t) > .25) { mist = 0; m.globalCompositeOperation = 'destination-out'; m.fillStyle = 'rgba(0,0,0,.1)'; m.fillRect(0, 0, W, H); m.globalCompositeOperation = 'source-over' }
          for (const p of D) {
            if (p.w > 0) { if ((p.w -= t) <= 0) { p.x = W * r(); p.y = -12; p.R = 3.6 + 2.6 * r(); p.v = 0 } continue }
            if (r() < t * 1.6) p.v = r() < .45 ? 4 : 50 + 130 * r()
            m.lineWidth = p.R * 1.5; m.beginPath(); m.moveTo(p.x, p.y); p.x += (r() - .5) * p.v * t * .35; p.y += p.v * t; m.lineTo(p.x, p.y); m.stroke(); if (p.y > H + 20) p.w = 1 + 5 * r()
          }
        },
        draw(g) {
          g.drawImage(T, 0, 0, W, H)
          for (const { x, y, R, w } of D) if (!(w > 0)) {
            g.save(); g.beginPath(); g.ellipse(x, y, R * .92, R * 1.25, 0, 0, TAU); g.clip(); g.drawImage(F, x - W * .03, y - R * 1.6, W * .06, R * 3.6)
            const l = g.createRadialGradient(x, y - R * .1, R * .4, x, y, R * 1.25); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(4,8,12,.75)'); g.fillStyle = l; g.fillRect(x - R, y - R * 2, R * 2, R * 4); g.restore()
            g.fillStyle = 'rgba(255,240,220,.75)'; g.beginPath(); g.arc(x - R * .3, y - R * .5, R * .16, 0, TAU); g.fill()
          }
        },
      }
    },
  }

  /* ---- 2. Relief map ---- */
  const topo = {
    draw(g, { w, h, s: seed, hint }) {
      const q = min(1.4, max(1, scaleOf(g))), W = w * q | 0, H = h * q | 0, r = rng(seed * 53 + 1), N = noise(seed * 31 + 4), Z = new Float32Array(W * H), S = new Float32Array(W * H)
      const ph = r() * TAU, a1 = .15 + .1 * r()
      const vx = y => .5 + a1 * sin(y * 4.4 + ph) + .05 * sin(y * 12 + ph * 2) + .012 * sin(y * 37 + ph)
      /* Noise whose slopes flatten what is added on them, which carves ridges and gullies. */
      const E = .01, terr = (x, y) => { let s = 0, a = 1, dx = 0, dy = 0; for (let o = 0; o < 7; o++) { const n = N.n2(x, y); if (o < 3) { dx += (N.n2(x + E, y) - n) / E * .8; dy += (N.n2(x, y + E) - n) / E * .8 } s += a * n / (1 + dx * dx + dy * dy); a *= .47; const t = (.8 * x - .6 * y) * 2; y = (.6 * x + .8 * y) * 2 + 9; x = t } return s }
      for (let y = 0, i = 0; y < H; y++) for (let c = vx(y / W), x = 0; x < W; x++, i++) { const u = abs(x / W - c), v = ss(0, .3, u); Z[i] = u < .009 + .004 * sin(y * .02) ? 0 : .02 + v * .16 + (.1 + .9 * v) * terr(x / W * 3.1 + 7, y / W * 3.1) }
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) S[i] = max(Z[i], y && x ? S[i - W - 1] * .6 + S[i - 1] * .4 - .0065 : 0)
      const im = field(W, H, (x, y, o) => {
        const i = y * W + x, z = Z[i], gx = (Z[i + (x < W - 1)] - Z[i - (x > 0)]) * W * .12, gy = (Z[i + (y < H - 1 ? W : 0)] - Z[i - (y ? W : 0)]) * W * .12
        const n = 1 / sqrt(1 + gx * gx + gy * gy), sun = max(0, (gx * .7 + gy * .5 + .28) * n) * (1 - .92 * ss(0, .05, S[i] - z)), sky = (.62 - gx * .3 - gy * .1) * n
        const t = ss(.1, .9, z), T = t < .5 ? mix([88, 98, 46], [186, 122, 60], t * 2) : mix([186, 122, 60], [226, 178, 130], t * 2 - 1)
        for (let j = 0; j < 3; j++) o[j] = [16, 32, 38][j] * (.5 + sky * 1.5) + T[j] * sun * .95
        if (!z) { const b = .5 + .5 * N.n2(x * .05, y * .05); o[0] = 190 * b; o[1] = 196 * b; o[2] = 176 * b; return }
        const f = z * 19, c = f - floor(f), dl = min(c, 1 - c) / (hypot(gx, gy) * 4.2 * 19 / W + .02), M = Math.round(f) % 5 == 0, L = max(0, 1 - dl / (M ? 1.2 : .75)) * (M ? .42 : .2)
        o[0] += (246 - o[0]) * L; o[1] += (226 - o[1]) * L; o[2] += (180 - o[2]) * L
      })
      g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h)
    },
  }

  /* ---- 3. Coast road ---- */
  const synth = {
    draw(g, { w, h, s: seed, hint }) {
      const q = min(1.5, max(1, scaleOf(g))), W = w * q | 0, H = h * q | 0, r = rng(seed * 53 + 2), N = noise(seed * 31 + 5), hy = min(46 * q, H * .45), f = W, cam = 1.15, flip = r() < .5, o = r() * 90, top = .62
      const c = cv(W, H), x = c.getContext('2d'), im = x.createImageData(W, H), d = im.data, L = cv(W, H), l = L.getContext('2d'), cars = [], rows = []
      /* One row per distance: the shore bends the same amount at every distance, so a headland stands in each part of the picture. */
      for (let z = (cam - top) * f / (H - hy); z < 30; z += min(z * .012, 2.1 * z * z / cam / f)) { const v = Math.log(z); rows.push([z, z * (-.06 + .85 * (N.n2(v * 1.9 + o, 3) - .5) + .14 * (N.n2(v * 6 + o, 5) - .5)), hy + (cam - top) * f / z, mix([48, 68, 90], [190, 118, 90], ss(3, 22, z)), 1 - exp(-z * .12), ss(.9, 14, z)]) }
      const pa = new Float32Array(rows.length), C = [0, 0, 0], LA = [10, 20, 26], LB = [94, 92, 82], LC = [105, 46, 18], SA = [6, 22, 34], SB = [26, 44, 48], SC = [196, 124, 88]
      for (let sx = 0; sx < W; sx++) {
        const dx = (flip ? W - 1 - sx : sx) / W - .46
        let yb = H, pz = 0, pw = 0, zp = 1
        rows.forEach(([z, s0, hi, hz, fog, far], m) => {
          if (hi > yb) { pa[m] = pz = pw = -1; zp = z; return }
          const X = dx * z, s = X - s0
          let a = 0
          /* A smooth hill first, so the road that follows its height bends gently; the rough ground is added away from the road. */
          if (s > 0) { a = min(1, s * 5) * .07 + (1 - exp(-s * 1.5)) * (.1 + .62 * N.fbm(X * 1.1 + 40, z * 1.1, 2)); a = min(top, max(.01, a + (N.fbm(X * 5, z * 5, z < 5 ? 5 : 3) - .5) * .3 * ss(.012, .16, abs(a - .2)) * min(1, s * 8))) }
          const y = hy + (cam - a) * f / z, was = pa[m]; pa[m] = a
          if (y < yb) {
            let u, v, e, fm = 0
            if (a) { v = max(0, min(1, .42 - (was < 0 ? 0 : (a - was) * f / z * (flip ? -.22 : .22)) - (pz < 0 ? 0 : (a - pz) / (z - zp) * .16))); e = exp(-abs(a - .2) * 22) / (1 + z * .1) }
            else { u = N.n2(X * 14, z * 34) * .45 + N.n2(X * 44, z * 100) * .35 + N.n2(X * 130, z * 280) * .2; if (s > -.13) fm = ss(-.13, 0, s) * N.n2(X * 30, z * 30) * (.35 + .65 * N.n2(X * 85, z * 85)) }
            for (let i = 0; i < 3; i++) { let b; if (a) b = LA[i] + LB[i] * v + LC[i] * e; else { b = SA[i] + SB[i] * u; b += (SC[i] - b) * far * (.25 + .7 * u); b += (204 - b) * fm } C[i] = b + (hz[i] - b) * fog }
            for (let j = max(0, y | 0); j < min(H, yb); j++) { const i = (j * W + sx) * 4; d[i] = C[0]; d[i + 1] = C[1]; d[i + 2] = C[2]; d[i + 3] = 255 }
            /* The road is a line of equal height, traced cell by cell. */
            if (a && sx && s < .9 && z < 12 && was > 0 && pz > 0 && pw > 0) for (const t of [0, 1]) { const R = .2 + t * (.012 + .004 * z); if (min(a, was, pz, pw) > R || max(a, was, pz, pw) < R) continue; const P = [], e = (h0, h1, x0, a0, x1, a1) => { const u = (R - h0) / (h1 - h0); if (u >= 0 && u < 1) P.push(sx + x0 + (x1 - x0) * u, hy + (cam - R) * f / (a0 + (a1 - a0) * u)) }; e(pw, pz, -1, zp, 0, zp); e(pw, was, -1, zp, -1, z); e(pz, a, 0, zp, 0, z); e(was, a, -1, z, 0, z); if (P[3]) cars.push([...P, z, t]) }
            if (z > 1.6 && a > .1 && r() < .0012) cars.push([sx, y, sx, y + 1, z, 2])
            yb = y
          }
          pz = a; pw = was; zp = z
        })
        for (let j = 0; j < yb; j++) { const i = (j * W + sx) * 4, t = j / hy, n = N.n2(sx * .008 + j * .02, j * .11) * N.n2(sx * .03, j * .3), e = min(1, t * t * .9 + ss(.2, .8, t) * n * .7); for (let m = 0; m < 3; m++) d[i + m] = [15, 30, 50][m] + [196, 104, 48][m] * e; d[i + 3] = 255 }
      }
      x.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h)
      l.lineCap = 'round'
      for (const [a, b, m, n, z, t] of cars) { l.strokeStyle = t == 1 ? 'rgb(255,50,28)' : 'rgb(255,208,146)'; l.lineWidth = t > 1 ? 1.2 : .9 + 1.3 / z; l.beginPath(); l.moveTo(a, b); l.lineTo(m, n); l.stroke() }
      g.globalCompositeOperation = 'lighter'; for (const n of [1, 2, 8, 32]) g.drawImage(soft(L, n), 0, 0, w, h)
      g.save(); g.scale(1, .28); glow(g, w * (flip ? .72 : .28), 146, w * .6, [255, 150, 70], .46); g.restore()
      g.globalCompositeOperation = 'source-over'; hint.scene = cars.filter(c => c[5] < 2 && c[4] < 10).map(([a, b, , , z, t]) => [a / q, b / q, Math.log(z), t])
    },
    /* Single cars run along the painted line of light. */
    move(env, cars) {
      let t = 0
      return { step(d) { t += d }, draw(g) { g.save(); g.globalCompositeOperation = 'lighter'; for (const [x, y, v, red] of cars) { const p = (v * 1.4 + (red ? -t : t) * .05 + red * .4 + 9) % .5; if (p < .022) { const s = 5 / exp(v * .6) + .8; g.fillStyle = red ? 'rgba(255,84,54,.6)' : 'rgba(255,244,222,.7)'; g.beginPath(); g.arc(x, y, s / 2, 0, TAU); g.fill() } } g.restore() } }
    },
  }

  /* ---- 4. Paper sea ---- */
  const seigaiha = {
    draw(g, { w, h, s: seed, hint }) {
      const k = scaleOf(g), r = rng(seed * 53 + 3), N = noise(seed * 31 + 6), hy = 44, sx = w * (.25 + .5 * r()), B = 150
      g.fillStyle = grad(g, 0, 0, 0, hy + 20, [0, '#16364a'], [1, '#d9a27c']); g.fillRect(0, 0, w, h)
      const cut = (x, y, R, c, blur = 6, oy = 2) => { g.save(); g.shadowColor = 'rgba(2,8,16,.6)'; g.shadowBlur = blur * k; g.shadowOffsetY = oy * k; g.fillStyle = c; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill(); g.restore() }
      cut(sx, hy - 8, 46, '#e8b088'); cut(sx, hy - 8, 34, '#ef8f62'); cut(sx, hy - 8, 23, '#e8573d')
      /* One stack of paper per colour: each inner sheet sits lower, so light from above leaves a shadow inside every ring. */
      const pal = [['#0d2a44', '#123a56', '#0d2a44', '#1b4f69', '#123a56'], ['#0f3550', '#1c5a72', '#0f3550', '#2b7c8b', '#1c5a72'], ['#14506a', '#2f8791', '#14506a', '#63b3ac', '#2f8791'], ['#1d6a7c', '#6fb8ae', '#e9dcc0', '#2f8791', '#e9dcc0'], ['#b9472f', '#e9dcc0', '#d9643f', '#e9dcc0', '#d9643f']]
      const spr = pal.map(cs => { const c = cv(B * 2.3, B * 2.3), x = c.getContext('2d'), m = B * 1.15
        x.save(); x.shadowColor = 'rgba(0,6,14,.75)'; x.shadowBlur = 20; x.shadowOffsetY = -3; x.fillStyle = cs[0]; x.beginPath(); x.arc(m, m, B, 0, TAU); x.fill(); x.restore()
        cs.forEach((c1, i) => { const R = B * (1 - i * .19); x.save(); x.beginPath(); x.arc(m, m, R, 0, TAU); x.clip(); x.fillStyle = c1; x.fillRect(0, 0, m * 2, m * 2)
          if (i) { x.shadowColor = 'rgba(0,6,14,.8)'; x.shadowBlur = 16; x.shadowOffsetY = 9; x.lineWidth = 30; x.strokeStyle = '#000'; x.beginPath(); x.arc(m, m, R + 15, 0, TAU); x.stroke() }
          x.restore(); x.strokeStyle = 'rgba(255,255,255,.2)'; x.lineWidth = 1.4; x.beginPath(); x.arc(m, m, R + (i ? .7 : -.7), PI, TAU); x.stroke() })
        return c })
      for (let i = 0, y = hy + 6, R = 11; y - R < h + 20; i++) {
        for (let j = -1; j < w / R / 2 + 2; j++) {
          const x = (j * 2 + (i & 1)) * R, a = N.fbm(x / 110 + 3, y / 110, 3), yy = y + (N.n2(x / 90, y / 60) - .5) * R * .55, t = a * 2.3 - .68 + (r() - .5) * .25, p = r() < .035 ? 4 : max(0, min(3, t * 4 | 0)), s = R * 1.06 * 2.3
          g.drawImage(spr[p], x - s / 2, yy - s / 2, s, s)
        }
        y += R * .5; R = min(52, R * 1.075)
      }
      g.fillStyle = grad(g, 0, hy, 0, h, [0, 'rgba(6,16,28,0)'], [1, 'rgba(6,16,28,.45)']); g.fillRect(0, hy, w, h)
    },
  }

  /* ---- 5. Mosaic dome ---- */
  const terrazzo = {
    draw(g, { w, h, s: seed, hint }) {
      const k = scaleOf(g), r = rng(seed * 53 + 4), N = noise(seed * 31 + 8), cx = w * (.3 + .4 * r()), cy = 22, far = hypot(max(cx, w - cx), h - cy) + 9, turn = r() * TAU, n = 12 + 2 * (r() * 3 | 0)
      g.fillStyle = '#07080d'; g.fillRect(0, 0, w, h)
      const gold = [232, 172, 66], red = [150, 40, 30], green = [30, 110, 84], cream = [240, 224, 190], lapis = [16, 44, 120], q = 1.44
      for (let R = 15; R < far;) {
        const s = 3.4 + R * .0075, c = Math.round(TAU * R / s), z = Math.log(R / 17) / Math.log(q), j = floor(z), f = z - j, Rm = 17 * q ** (j + .56)
        for (let i = 0; i < c; i++) {
          const a = (i + (r() - .5) * .22) / c * TAU + R, x = cx + cos(a) * R, y = cy + sin(a) * R; if (x < -s || x > w + s || y < -s || y > h + s) continue
          const th = (((a - turn) * n / TAU + (j & 1) * .5) % 1 + 1) % 1 - .5, u = th * TAU / n * R, v = R - Rm, D = hypot(u, v) / (Rm * .155), A = Math.atan2(u, v)
          let C, gd = 0
          if (R < 17) C = cream
          else if (f < .035 || (f > .115 && f < .15)) { C = gold; gd = 1 }
          else if (f < .115) { C = (i >> 1) % 3 ? j & 1 ? red : green : cream }
          else if (D < .24) { C = j & 1 ? red : cream }
          else if (D < .45 + .55 * abs(cos(A * 4)) ** 3) { C = gold; gd = 1 }
          else C = mix(lapis, [24, 92, 160], N.n2(x / 26, y / 26) * r() * 1.3)
          /* Its own tilt decides how much of the opening's light a tile sends back. */
          const L = (.4 + 1.1 * exp(-R / 150)) * (.55 + .6 * r()) + (gd ? 1.5 : .5) * r() ** 9
          const t = a + (r() - .5) * .16, e = s * (.4 + .06 * r()), p = k * cos(t), m = k * sin(t); g.setTransform(p, m, -m, p, x * k, y * k)
          g.fillStyle = css(mix([0, 0, 0], C, min(1, L)).map((v, i) => v + max(0, L - 1) * [120, 110, 80][i])); g.fillRect(-s * .43, -e, s * .86, e * 2)
          g.fillStyle = `rgba(255,240,210,${.22 * L})`; g.fillRect(-s * .43, -e, s * .16, e * 2)
        }
        R += s
      }
      g.setTransform(k, 0, 0, k, 0, 0); glow(g, cx, cy, 150, [255, 214, 150], .3); g.fillStyle = '#fff3da'; g.beginPath(); g.arc(cx, cy, 13, 0, TAU); g.fill(); glow(g, cx, cy, 34, [255, 236, 200], .8)
    },
  }

  /* ---- 6. The late show ---- */
  const ereel = {
    draw(g, { w, h, s: seed, E, hint }) {
      const r = rng(seed * 53 + 5), N = noise(seed * 31 + 9), x0 = w * .09, x1 = w * .91, y0 = 8, y1 = 60, n = min(6, E.length), ew = (x1 - x0) / (n || 1)
      const col = E.slice(0, n).map(e => e.avg), at = u => col[min(n - 1, max(0, u * n | 0))] || [255, 220, 180]
      g.fillStyle = '#060304'; g.fillRect(0, 0, w, h)
      /* Curtains, lit from the screen's edge. */
      for (let x = 0; x < w; x += .5) { const f = .5 + .5 * sin(x * .62 + sin(x * .13) * 2), e = min(abs(x - x0), abs(x - x1)); g.fillStyle = css(mix([26, 3, 6], [176, 34, 28], f * f * exp(-e / 46))); g.fillRect(x, 0, .6, 84) }
      g.fillStyle = grad(g, 0, 46, 0, 84, [0, 'rgba(6,3,4,0)'], [1, '#060304']); g.fillRect(0, 46, w, 40)
      glow(g, w / 2, 40, w * .75, [255, 180, 120], .34)
      g.save(); g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(w / 2, y0 + 6, x1, y0); g.lineTo(x1, y1); g.quadraticCurveTo(w / 2, y1 - 6, x0, y1); g.clip(); g.fillStyle = '#1c120e'; g.fillRect(x0, y0, x1 - x0, y1 - y0)
      col.forEach((c, i) => { const x = x0 + i * ew, m = x + ew / 2; g.fillStyle = grad(g, 0, y0, 0, y1, [0, css(mix(c, [30, 16, 20], .62))], [1, css(mix(c, [30, 16, 20], .2))]); g.fillRect(x + .8, y0, ew - 1.6, 60); glow(g, m, 34, ew * .5, mix(c, [255, 255, 255], .5), .5); putEmote(g, E[i], m, 34.5, 29) })
      g.restore()
      /* One seat back, drawn once: velvet rolled over the top edge, where the screen's light catches it. */
      const B = 160, Q = cv(B, B * 1.3), s = Q.getContext('2d'), shape = (i, t) => { s.beginPath(); s.moveTo(i, B * 1.3); s.lineTo(i, B * .34); s.bezierCurveTo(i, t, i + 14, t, B / 2, t); s.bezierCurveTo(B - i - 14, t, B - i, t, B - i, B * .34); s.lineTo(B - i, B * 1.3); s.fill() }
      s.fillStyle = grad(s, 0, 0, 0, B * 1.2, [0, '#ff9c72'], [.06, '#c22e26'], [.16, '#7a1217'], [.6, '#2c060a'], [1, '#070203']); shape(5, 3)
      s.fillStyle = grad(s, 0, 16, 0, B, [0, '#4a090e'], [.12, '#8a1a1c'], [.5, '#35070b'], [1, '#090203']); shape(22, 18)
      s.globalCompositeOperation = 'source-atop'; s.fillStyle = grad(s, 0, 0, B, 0, [0, 'rgba(0,0,0,.6)'], [.2, 'rgba(0,0,0,0)'], [.8, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.6)']); s.fillRect(0, 0, B, B * 1.3)
      for (let p = .19, i = 0, y = 76; y < h + 20; i++) {
        const z = 78 * p, l = max(0, 1 - (y - 76) / 520)
        for (let j = -floor(w / z / 2) - 1; j <= w / z / 2 + 1; j++) {
          const x = w / 2 + (j + (i & 1) * .5) * z
          if (r() < .2) {
            const R = z * (.2 + .04 * r()), c = mix(at((x - x0) / (x1 - x0)), [255, 176, 128], .5), t = r(), e = (a, b, u, v) => { g.beginPath(); g.ellipse(x + a * R, y + b * R, u * R, v * R, 0, 0, TAU); g.fill() }
            g.fillStyle = grad(g, 0, y - R * 2, 0, y, [0, css(c, .15 + .7 * l)], [.3, css(mix([24, 9, 10], c, .2 * l))], [.75, css([9, 4, 5])])
            e(0, 0, .34, .6); e(0, -.95, .7, .92); e(-.7, -.8, .1, .2); e(.7, -.8, .1, .2); if (t < .25) e(0, -1.92, .34, .3)
            if (t > .7) { g.strokeStyle = css(c, .25 + .5 * l); g.lineWidth = R * .16; g.beginPath(); g.ellipse(x, y - R * .95, R * .78, R * 1.02, 0, PI, TAU); g.stroke(); e(-.76, -.86, .17, .36); e(.76, -.86, .17, .36) }
          }
          g.drawImage(Q, x - z / 2, y, z, z * 1.3)
        }
        g.fillStyle = css([6, 3, 4], .72 * (1 - l)); g.fillRect(0, y, w, z * 1.3)
        p *= 1.17; y += 58 * p
      }
      /* The beam: each emote's colour, from its place on the screen back to the lens. */
      const lx = w / 2, ly = h + 8, q = .5
      const beam = field(w * q, h * q, (x, y, o) => { x /= q; y /= q; o[3] = 0; const v = (ly - y) / (ly - y1); if (v > 1 || v <= 0) return; const u = (x - lx) / (v + .012) / (x1 - x0) + .5; if (u < 0 || u > 1) return
        const i = min(n - 1, u * n | 0), c = at(u), f = u * n % 1, sm = N.fbm(x / 46, y / 70, 4), a = (.13 + .5 * (1 - v) ** 1.5) * (.2 + 1.5 * sm * sm + .3 * sm) * ss(0, .05, u) * ss(1, .95, u) * (n ? .4 + .6 * sin(f * PI) : 1) * ss(1, .9, v)
        for (let t = 0; t < 3; t++) o[t] = c[t] * .8 + 50; o[3] = a * 255 })
      g.globalCompositeOperation = 'lighter'; g.imageSmoothingQuality = 'high'; g.drawImage(beam, 0, 0, w, h)
      glow(g, lx, ly - 4, 100, [255, 226, 190], .75)
      hint.scene = [lx, ly, x1 - x0, ly - y1]; dust(g, hint.scene, r, 200)
      g.globalCompositeOperation = 'source-over'
    },
    /* Dust drifts through the beam, brighter near the lens. */
    move(env, beam) {
      const r = rng(61), D = [...Array(70)].map(() => [r() - .5, r(), r(), r()]); let t = 0
      return { step(d) { t += d; for (const p of D) { p[1] += d * (.008 + .012 * p[2]); p[0] += sin(t * .5 + p[3] * 9) * d * .012; if (p[1] > 1) p[1] = .04 } }, draw(g) { for (const [u, v, a, b] of D) mote(g, beam, u, v, a, b * (.6 + .4 * sin(t * 1.3 + b * 40))) } }
    },
  }
  const mote = (g, [lx, ly, bw, bh], u, v, a, b) => { g.fillStyle = `rgba(255,238,216,${(.12 + .7 * b) * (1.1 - .8 * v)})`; g.beginPath(); g.arc(lx + u * v * bw, ly - v * bh, .35 + .9 * a ** 3, 0, TAU); g.fill() }
  const dust = (g, L, r, n) => { while (n--) mote(g, L, r() - .5, r(), r(), r()) }

  return { rain, topo, synth, seigaiha, terrazzo, ereel };
}

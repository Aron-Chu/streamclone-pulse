// @ts-nocheck -- ported from the reviewed Emote City board, its ★ picks
// (artifacts/emote-city-board-20261210). Its typed boundary is
// src/shared/wallpaperContract.ts (its city hook). Its own script on Twitch,
// content/wallpaper-city.js (src/content/wallpaperCity.ts); extension pages
// hand it over at once (./withCity.ts). Its name and flags stay in ./retro.ts.
/* ---------- Emote City, on the Pixel & retro shelf: Pixel city built from this stream's chat.
   - The front row is the stream so far, left to right like the chart: 8 to 13 buildings, each as tall as its stretch of
     chat (its average and its busiest minute). The last one, under a crane, is now. With no chat yet, a made-up row.
   - The top three emotes are signs on the tallest free roofs. Windows light up as chat picks up; a moment sends a rocket
     up from the newest building that bursts into the top emote's pixels.
   - Night is the sky in the chosen Paint. Winter (picked in Settings, never by date) brings snow at chat's pace, string
     lights in chat colours and the leading emote in the lantern of a harbour tower.
   - Moving: quiet chat reaches its still state by 160 ms (inside the 240 ms rule), then the loop stops.
   WP, buf, back and the Winter sky come from ./retro.ts, which keeps them for the sky it draws before this arrives.
   ---------- */
export function emoteCity(WP, buf, back, WINTER) {
  const { mixc, bayer, clamp, mulberry, cv, pix } = WP.H;
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0], WIN = [255, 212, 140], RED = [255, 80, 90], SNOW = [232, 240, 255], WARM = [255, 236, 200];
  const ease = t => 1 - (1 - t) ** 3, lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
  /* An emote as pixels, its long side n, the opaque ones only; kept per picture. */
  const PX = new WeakMap();
  function epx(e, n) {
    let m = PX.get(e.img); if (!m) PX.set(e.img, (m = {}));
    if (m[n]) return m[n];
    const out = (m[n] = []), k = n / Math.max(e.w, e.h, 1), w = Math.max(1, Math.round(e.w * k)), h = Math.max(1, Math.round(e.h * k));
    try {
      const g = cv(n, n).getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(e.img, (n - w) >> 1, (n - h) >> 1, w, h);
      const d = g.getImageData(0, 0, n, n).data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 110) out.push([(i >> 2) % n, ((i >> 2) / n) | 0, [d[i], d[i + 1], d[i + 2]]]);
    } catch { /* a picture that cannot be read leaves its sign dark */ }
    return out;
  }
  /* What moves, kept across rebuilds of the picture (a new minute of chat, new emotes). lv 1 is chat at its usual pace. */
  const state = () => ({ lv: 1, lvT: 1, share: .23, bump: 0, tf: 0, t: 0, acc: 0, qt: 0, beacon: 1, fx: [], fl: [] });

  /* o: { P (the Paint), seed, E (emotes, most used first), chat (chat per minute, null for a missing one), winter, N (noise) }. */
  function city(pw, ph, o, s) {
    const { E, chat, winter, N, seed } = o, P = winter ? WINTER : o.P, R = Math.random;
    const B = buf(pw, ph), d = B.d, set = B.set, rect = B.rect, H = Math.min(ph, pw * 1.35), base = Math.round(H * .64), mid = [];
    /* Pixel city's sky and two far rows, the same picture for the same pattern; in Winter, snow on their roofs. */
    back(B, P, mulberry(seed * 977 + 5), pw, H, base, 2, (li, x, w, top, box, col) => {
      if (winter) { const sc = mixc(col, SNOW, li ? .7 : .45); rect(x, top, w, 1, sc); if (box) rect(x + 2, top - 3, w - 4, 1, sc); }
      if (li) mid.push({ cx: x + w / 2, top: box ? top - 3 : top });
    });
    /* The river's ripples, and the dark water below them, drawn once. */
    const sk = mixc(P.sky, BLACK, .2), end = Math.min(ph, base + Math.ceil(base * .9)), nz = new Float32Array(pw * ph);
    for (let y = base; y < ph; y++) for (let x = 0; x < pw; x++) if (y < end) nz[y * pw + x] = N.n2(x * .15, y * .4); else set(x, y, sk);
    const bg = d.slice(), fc = mixc(P.sky, BLACK, .35), front = [], wins = [], S = chat?.length ? chat : null;

    if (S) {
      /* A stretch's height mixes its average with its busiest minute, so a long stream still shows its spikes. */
      const len = S.length, n = clamp(Math.round(len / 12), 8, 13), bl = len / n, vals = [];
      for (let i = 0; i < n; i++) {
        const m0 = Math.floor(i * bl), m1 = Math.max(m0 + 1, Math.min(len, Math.floor((i + 1) * bl))); let sum = 0, k = 0, pk = 0;
        for (let m = m0; m < m1; m++) if (S[m] != null) { sum += S[m]; k++; pk = Math.max(pk, S[m]); }
        vals.push(k ? .65 * sum / k + .35 * pk : 0);
      }
      const mx = Math.max(...vals) || 1, ws = vals.map((_, i) => 6 + mulberry(seed * 131 + i * 17)() * 4), f = (pw - 2 - (n - 1)) / ws.reduce((p, q) => p + q, 0);
      let x = 1;
      vals.forEach((v, i) => {
        const br = mulberry(seed * 131 + i * 17), last = i === n - 1, w = Math.max(3, last ? pw - 1 - x : Math.round(ws[i] * f)), h = Math.max(5, Math.round(H * (.065 + .275 * (v / mx) ** 1.15)));
        br(); front.push({ x, w, h, top: base - h, last, br }); x += w + 1;
      });
    } else {
      const fr = mulberry(seed * 19 + 2); let x = -((fr() * 6) | 0);
      while (x < pw) { const w = 5 + ((fr() * 11) | 0), h = Math.round(H * (.08 + .19 * fr() ** 1.3)); front.push({ x, w, h, top: base - h, box: fr() < .3, br: mulberry(seed * 977 + x) }); x += w + (fr() < .25 ? 1 : 0); }
    }
    for (const b of front) for (let y = b.top + (b.last ? 5 : 2); y < base - 2; y += 3) for (let x = b.x + 1; x < b.x + b.w - 1; x += 2) wins.push({ x, y, thr: b.br(), c: mixc(WIN, P.c, .25 + .3 * b.br()), a: .55 + .45 * b.br() });
    const T = front.reduce((p, b) => (b.h > p.h ? b : p), front[0]), tx = T.x + (T.w >> 1), roof = b => (b.box ? b.top - 3 : b.top), ftop = new Int16Array(pw).fill(base);
    for (const b of front) for (let x = Math.max(0, b.x); x < Math.min(pw, b.x + b.w); x++) ftop[x] = Math.min(ftop[x], roof(b));

    /* The top three emotes as rooftop signs, 12, 10 and 8 pixels, on the tallest free roofs; no emote, no sign. Each sign is
       the picture's own shape, so a wide emote is a wide sign (a little bigger, to stay readable), never a dark box with a strip. */
    const signs = [], cands = front.filter(b => b !== T && !b.last).sort((p, q) => p.top - q.top).map(b => ({ cx: b.x + b.w / 2, top: roof(b) }))
      .concat(mid.filter(m => m.top < ftop[clamp(Math.round(m.cx), 0, pw - 1)] - 3).sort((p, q) => p.top - q.top));
    [12, 10, 8].forEach((n, k) => {
      const e = E[k]; if (!e) return;
      const z = Math.round(n * (e.w > e.h * 1.3 ? 1.4 : 1)), f = z / Math.max(e.w, e.h, 1), w = Math.max(1, Math.round(e.w * f)), h = Math.max(1, Math.round(e.h * f));
      for (const c of cands) {
        const x = Math.round(c.cx - w / 2), y = c.top - 3 - h;
        if (c.used || x < 2 || x + w > pw - 2 || y < 3 || Math.abs(x + w / 2 - tx) < w / 2 + 3 || signs.some(g => Math.abs(g.x + g.w / 2 - x - w / 2) < (g.w + w) / 2 + 3)) continue;
        c.used = 1; signs.push({ x, y, z, w, h, base: c.top, e, off: 0 }); break;
      }
    });

    /* Winter adds rooftop lights and a harbour signal tower. */
    const bulbs = [], bc = [0, 1, 2].map(k => (E[k] ? mixc(E[k].avg, WHITE, .3) : [[255, 196, 110], [255, 120, 120], [140, 220, 160]][k]));
    let tower = null;
    if (winter) {
      for (const b of front) for (let x = b.x; x < b.x + b.w; x += 2) bulbs.push({ x, y: b.top + 1, k: bulbs.length % 3, on: !(x & 2) });
      // Prefer a gap between signs. Keep clear of the crane and burst.
      const cx = S ? front.at(-1).x + front.at(-1).w - 2 : -99;
      const score = x => Math.min(Math.abs(x-cx),Math.abs(x-tx),
        ...signs.map(g=>Math.abs(x-g.x-g.w/2)-g.w/2)) - .22*Math.abs(x-pw*.76);
      tower = [.76,.84,.68,.23,.15,.32].map(f=>Math.round(f*pw)).sort((a,b)=>score(b)-score(a))[0];
      for(let i=signs.length-1;i>=0;i--) if(Math.abs(signs[i].x+signs[i].w/2-tower)<signs[i].w/2+6)signs.splice(i,1);
    }

    /* L3: the share of windows lit follows chat, 7% when quiet; a moment adds a little that fades over the next minutes. */
    const target = () => .07 + .16 * Math.min(s.lv, 4) + s.bump;
    const ring = (t, cx, cy, n, r, rot, c) => ({ k: 'g', t, dur: 1.5, cx, cy, n, r, rot, c });
    function burst(f) {
      /* It opens inside the 32 px of open sky above the panel's header card (11 rows at this scale); only the falling sparks
         drop behind the card. */
      const cx = f.bx, cy = f.y1, e = E[0], out = [];
      out.push(e ? { k: 'e', t: 0, dur: 2.6, cx, cy, parts: epx(e, 10).filter(q => lum(q[2]) > 45).map(([x, y, c]) => ({ dx: x - 4.5, dy: y - 4.5, c: mixc(c, WHITE, .12), ph: R() * 6.28, vx: (R() - .5) * 4 })) } : ring(0, cx, cy, 30, 5, 0, [255, 200, 90]),
        ring(-.25, clamp(cx - 22, 6, pw - 6), cy, 14, 4, .3, E[1] ? mixc(E[1].avg, WHITE, .25) : [255, 170, 90]),
        ring(-.5, clamp(cx + 24, 6, pw - 6), cy, 12, 3, .7, E[2] ? mixc(E[2].avg, WHITE, .25) : [255, 225, 150]),
        { k: 'f', t: 0, dur: .3, cx, cy, c: e ? e.avg : [255, 200, 90] });
      return out;
    }

    function step(dt, I, spike, fresh) {
      /* L4: a moment sends the rocket up from the newest building, the stretch of chat that just burst. */
      if (fresh) { s.bump = .15; s.tf = 1.4; const b = S ? front[front.length - 1] : T; s.fx.push({ k: 'r', t: 0, dur: .6, x: S ? b.x + 1 + (((b.w - 2) / 3) | 0) : tx, y0: b.top - 4, y1: 5, bx: Math.round(pw * .45) }); }
      const lvT = (s.lvT = Math.max(I, spike ? 3.4 : 0));
      s.t += dt; s.qt = lvT ? 0 : s.qt + dt;
      /* Quiet: everything reaches its resting state by 160 ms (inside 240 ms with a late frame), then the loop stops. */
      const q = lvT ? 0 : Math.min(1, dt / Math.max(dt, .16 - s.qt + dt)), to = (a, b, r) => a + (b - a) * (lvT ? Math.min(1, dt * r) : q);
      s.lv = to(s.lv, lvT, 3); s.bump = lvT ? Math.max(0, s.bump - dt * .0375) : s.bump * (1 - q); s.tf = lvT ? Math.max(0, s.tf - dt) : 0;
      s.share = to(s.share, target(), 2.5);
      if (q === 1) { s.fx = []; for (const g of signs) g.off = 0; }
      if (lvT) for (let k = s.lv * dt * 6; k > 0 && wins.length; k--) if (k >= 1 || R() < k) wins[(R() * wins.length) | 0].thr = R();
      s.beacon = s.t % 1.2 < .2 ? 1 : 0;
      for (const g of signs) { if (g.off > 0) g.off -= dt; else if (lvT && R() < dt * (.15 + .25 * s.lv)) g.off = .12; }
      const tw = lvT ? dt * (.6 + 1.6 * s.lv) : 0;
      for (const b of bulbs) if (R() < tw) b.on = !b.on;

      const add = [];
      s.fx = s.fx.filter(f => { f.t += dt; if (f.k === 'r' && f.t >= f.dur) { add.push(...burst(f)); return false; } return f.t < f.dur; }).concat(add);
      if (winter) {
        if (lvT) for (s.acc += dt * 14 * s.lv; s.acc >= 1; s.acc--) if (s.fl.length < 140) s.fl.push({ x: R() * pw, y: -1, vy: 7 + R() * 7, ph: R() * 6.28, a: .45 + .55 * R(), f: 1 });
        s.fl = s.fl.filter(f => { f.y += f.vy * dt; f.x += Math.sin(s.t * 1.3 + f.ph) * dt * 2.2; if (!lvT) f.f -= dt / .16; return f.f > 0 && f.y < ph; });
      }
    }
    const busy = () => s.lvT > 0 || s.fx.length > 0 || s.fl.length > 0 || s.bump > 0 || s.tf > 0 || Math.abs(s.lv - s.lvT) > .005 || Math.abs(s.share - target()) > .003;

    function render(flakes = s.fl) {
      d.set(bg);
      for (const b of front) {
        if (b.last) { rect(b.x, b.top + 3, b.w, b.h - 3, fc); for (let y = b.top; y < b.top + 3; y++) for (let x = b.x; x < b.x + b.w; x++) if (!((x + y) & 1) || x === b.x || x === b.x + b.w - 1) set(x, y, fc); }
        else rect(b.x, b.top, b.w, b.h, fc);
        if (b.box) rect(b.x + 2, b.top - 3, b.w - 4, 3, fc);
      }
      if (S) {
        /* L1: the crane stands on the newest building, the stretch of chat happening now. */
        const b = front[front.length - 1], cc = mixc(P.a, P.b, .7), mx = b.x + b.w - 2, top = Math.max(6, b.top - 15), j0 = Math.max(0, mx - 14), hx = clamp(b.x + 1 + (((b.w - 2) / 3) | 0), j0 + 1, mx - 2);
        for (let y = top; y < b.top; y++) { set(mx, y, cc); if (!(y & 1)) set(mx - 1, y, cc, .55); }
        for (let x = j0; x <= Math.min(pw - 1, mx + 3); x++) set(x, top, cc);
        for (let x = j0 + 1; x < mx; x += 2) set(x, top + 1, cc, .5);
        rect(Math.min(pw - 2, mx + 1), top + 1, 2, 2, cc);
        for (let y = top + 1; y < b.top - 3; y++) set(hx, y, cc, .7);
        rect(hx - 1, b.top - 3, 3, 1, cc); set(hx, b.top - 2, WIN, .85);
        set(j0, top - 1, RED, s.beacon ? 1 : .4); set(mx, top - 1, WIN, .7);
      }
      const sh = s.share, dim = mixc(fc, P.a, .5);
      for (const w of wins) if (w.thr < sh) set(w.x, w.y, w.c, w.a); else if (w.thr < sh + .2) set(w.x, w.y, dim);
      if (winter) {
        for (const b of front) { const y = roof(b), x1 = b.box ? b.x + b.w - 2 : b.x + b.w; for (let x = b.box ? b.x + 2 : b.x; x < x1; x++) { set(x, y, mixc(fc, SNOW, .85)); if (bayer(x, y - 1) < .3) set(x, y - 1, SNOW, .8); } }
        for (const b of bulbs) { const c = bc[b.k]; if (b.on) { set(b.x, b.y + 1, c, .25); set(b.x - 1, b.y, c, .15); set(b.x + 1, b.y, c, .15); } set(b.x, b.y, b.on ? c : mixc(fc, c, .3)); }
      }
      rect(tx, T.top - 7, 1, 7, fc); set(tx, T.top - 8, s.beacon ? RED : mixc(RED, fc, .55));
      /* L2: each sign glows in its emote's colour and flickers off now and then while chat is busy. */
      for (const g of signs) {
        const { x, y, z, w, h, e } = g, lit = g.off > 0 ? .3 : 1, FR = [14, 12, 20], IN = [22, 18, 32];
        for (let k = 1; k <= 2; k++) for (let j = y - 1 - k; j <= y + h + k; j++) for (let i = x - 1 - k; i <= x + w + k; i++) if (!(i > x - 1 - k && i < x + w + k && j > y - 1 - k && j < y + h + k) && (k === 1 || bayer(i, j) <= .55)) set(i, j, e.avg, (k === 1 ? .3 : .13) * lit);
        rect(x - 1, y - 1, w + 2, h + 2, FR); rect(x, y, w, h, IN);
        for (let j = y + h + 1; j < g.base; j++) { set(x + 1, j, FR); set(x + w - 2, j, FR); }
        for (const [px, py, c] of epx(e, z)) set(x + px - ((z - w) >> 1), y + py - ((z - h) >> 1), lit < 1 ? mixc(IN, c, .3) : c);
        if (winter) for (let i = x - 1; i <= x + w; i++) { set(i, y - 1, SNOW, .9); if (bayer(i, y - 2) < .45) set(i, y - 2, SNOW, .8); }
      }
      if (tower) {
        // A harbour signal tower. Keep the lantern in the first 11 pixel rows.
        const x = tower, e = E[0], z = pw < 70 ? 7 : 8, u = z >> 1;
        const ink = [13,19,42], steel = [58,78,119], edge = [111,151,186];
        const lit = mixc(WIN, WARM, .46 + .28 * Math.max(0,s.tf/1.4));
        const deck = z + 3, hw = pw < 70 ? 2 : 3;
        for (let y = deck; y < base; y++) {
          const w = hw + Math.floor((y-deck)/23);
          rect(x-w,y,2*w+1,1,ink);
          rect(x-w,y,2,1,steel);set(x-w,y,edge,.8);set(x+w,y,steel);
          const floor=(y-deck)%14;
          if (floor===0) {rect(x-w-1,y,2*w+3,1,steel);rect(x-w,y,2*w+1,1,SNOW,.38)}
          else if (floor===1) rect(x-w,y,2*w+1,1,BLACK,.45);
          else if (floor>=4 && floor<=8) {
            const a = (Math.floor(y/14)%2 ? 1 : -1);
            set(x+a,y,lit,.93);if(floor>4)set(x,y,WIN,.58);
          }else if(floor===11)set(x-w+1,y,SNOW,.36);
          if(y>base-6)rect(x-w-1,y,2*w+3,1,steel);
        }
        rect(x-1,base-4,3,4,ink);set(x,base-5,WIN);
        rect(x-u-2,deck,2*u+5,1,ink);rect(x-u-1,deck+1,z+2,1,steel);
        rect(x-u-1,1,z+2,z+2,ink);
        // Snow ledge, cornice and warm glass uprights.
        rect(x-u-2,1,z+4,1,steel);rect(x-u,0,z,1,SNOW);
        rect(x-u-1,deck+1,z+2,1,steel);
        for(const side of [-1,1]) {
          set(x+side*(u+2),deck-2,RED);set(x+side*(u+2),deck-1,steel);
          for(let y=deck+2;y<deck+5;y++)set(x+side*(u+4-(y-deck)),y,edge);
        }
        for(let a=-1;a<=1;a+=2){
          rect(x+a*(u+1),2,1,z,lit);rect(x+a*(u+2),2,1,z-1,WIN,.26);
          set(x+a*(u+2),deck-1,WIN);
        }
        rect(x-u-2,z+2,z+5,1,lit);
        if(e)for(const [i,j,c] of epx(e,z))set(x-u+i,2+j,c);
        else rect(x-1,3,3,4,lit);
      }
      /* L4: the rocket's path bends toward the burst; the top emote's pixels hold, sparkle, then fall and cool. */
      for (const f of s.fx) {
        const t = f.t;
        if (f.k === 'r') for (let k = 0; k < 4; k++) { const p = Math.max(0, Math.min(1, t / .6) - k * .035); set(Math.round(f.x + (f.bx - f.x) * p), Math.round(f.y0 + (f.y1 - f.y0) * ease(p)), k < 2 ? WARM : WIN, [1, .6, .35, .15][k]); }
        else if (f.k === 'f') { const a = .22 * (1 - t / .3); for (let j = f.cy - 16; j <= f.cy + 16; j++) for (let i = f.cx - 16; i <= f.cx + 16; i++) { const dd = Math.hypot(i - f.cx, j - f.cy); if (dd < 16 && j < base) set(i, j, f.c, a * (1 - dd / 16)); } }
        else if (f.k === 'e') for (const q of f.parts) {
          let x = f.cx + q.dx, y = f.cy + q.dy, a = 1, c = q.c;
          if (t < .45) { const p = ease(t / .45); x = f.cx + q.dx * p; y = f.cy + q.dy * p; a = .45 + .55 * p; }
          else if (t < 1.25) { a = .8 + .2 * Math.sin(t * 22 + q.ph); if (Math.sin(t * 9 + q.ph * 3) > .96) c = WHITE; }
          else { const tt = t - 1.25; x += q.vx * tt; y += 14 * tt * tt; a = 1 - tt / 1.35; c = mixc(q.c, WARM, .7 * tt / 1.35); }
          set(Math.round(x), Math.round(y), c, a);
        }
        else if (t >= 0) for (let i = 0; i < f.n; i++) {
          const ang = i / f.n * 6.2832 + f.rot, c = mixc(f.c, WARM, Math.max(0, t - .4) * .6), tt = t - .4, rr = t < .4 ? f.r * ease(t / .4) : f.r + tt * 2, fall = t < .4 ? 0 : 6 * tt * tt;
          set(Math.round(f.cx + Math.cos(ang) * rr), Math.round(f.cy + Math.sin(ang) * rr + fall), c, t < .4 ? 1 : 1 - tt / 1.1);
          if (t < .5) set(Math.round(f.cx + Math.cos(ang) * rr * .6), Math.round(f.cy + Math.sin(ang) * rr * .6), c, .35);
        }
      }
      /* The river: the city upside down, ripples drifting faster as chat picks up. */
      const rt = s.t * 1.6 * (.6 + .4 * Math.min(s.lv, 2));
      for (let y = base; y < end; y++) {
        const k = y - base, src = base - 1 - Math.round(k * 1.15), fade = Math.max(0, 1 - k / (base * .9)), amp = 1 + k * .04;
        for (let x = 0; x < pw; x++) {
          const i = (y * pw + x) * 4, a = fade * (bayer(x, y) < .75 ? .6 : .35);
          let j = -1; if (src >= 0) j = (src * pw + clamp(x + Math.round(Math.sin(y * 1.3 + rt + nz[y * pw + x] * 5) * amp), 0, pw - 1)) * 4;
          for (let q = 0; q < 3; q++) d[i + q] = sk[q] + ((j < 0 ? P.sky[q] : d[j + q]) - sk[q]) * a;
          d[i + 3] = 255;
        }
      }
      /* Winter: snow along the quay, soft and uneven so it reads as snow, not a drawn line; then the falling flakes. */
      if (winter) for (let x = 0; x < pw; x++) { const n = nz[base * pw + x]; set(x, base, SNOW, .08 + .3 * n * n); if (n > .55 && bayer(x, base + 1) < .35) set(x, base + 1, SNOW, .14); }
      for (const f of flakes) set(f.x, f.y, SNOW, f.a * f.f);
    }
    /* The still frame's snow: 40 flakes in place. */
    const still = () => { const r = mulberry(seed * 41 + 7); return winter ? Array.from({ length: 40 }, () => ({ x: r() * pw, y: r() * ph, a: .4 + .5 * r(), f: 1 })) : []; };
    return { step, busy, render, still, img: new ImageData(d, pw, ph) };
  }

  return {
    draw(g, C) {
      /* Shared with the moving layer, which draws the same city and moves it. */
      const o = (C.hint.city = { P: C.P, seed: C.s, E: C.E, chat: WP.chat, winter: C.winter, N: C.N });
      pix(g, C, 3, (pg, pw, ph) => { const c = city(pw, ph, o, state()); c.render(C.bare ? [] : c.still()); pg.putImageData(c.img, 0, 0); });
    },
    /* The moving layer: the whole city at a third of the size, scaled up with hard pixels, over its picture. */
    fx(env) {
      const s = state(); let c = null, at = null, w = 0, h = 0, sc = null;
      const sync = () => {
        const o = env.base.__hint?.city, pw = Math.ceil(env.W / 3), ph = Math.ceil(env.H / 3);
        if (o && pw && ph && (o !== at || pw !== w || ph !== h)) { at = o; w = pw; h = ph; c = city(pw, ph, o, s); sc = cv(pw, ph); }
      };
      return {
        step(dt, I, spike, fresh) { sync(); c?.step(dt, I, spike, fresh); },
        draw(g) { sync(); if (!c) return; c.render(); sc.getContext('2d').putImageData(c.img, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(sc, 0, 0, w * 3, h * 3); g.imageSmoothingEnabled = true; },
        settled: () => !c || !c.busy(),
        still() {},
      };
    } };
}
// @ts-nocheck -- ported from the reviewed backgrounds board, Moving shelf ★ set
// (artifacts/extension-polish-audit-20261126/backgrounds-30nov). Its typed boundary is
// src/shared/wallpaperContract.ts, reached only through ./index.ts.
/* ---------- Shelf: Moving. Backgrounds that move with the stream's chat: level is chat/min against the stream's usual
   pace (1 = usual), and a spike brings a short burst. Each recipe's picture is its still frame (sky plus a few particles);
   bare, it is the sky alone, and motion() draws the particles on a layer above it.
   - Quiet chat (level 0): no new particles, the rest fade within 240 ms, then the frame loop ends.
   - A hidden tab or a panel off screen pauses the loop; it resumes where it was, with no catch-up.
   - At most 30 frames a second, the layer at most 2x pixels; reduced motion gets no loop (the caller draws the still frame).
   A recipe on another shelf may move too, with its own fx (Emote City): its layer reads the picture's hint (env.base),
   and a repaint of the picture draws the layer once more.
   ---------- */
/* The panel's chat as a level, read here so the Twitch script stays small: chat/min now (else the last finished minute)
   against the average of the last ten finished minutes. */
export function chatLevel(minutes, rate) {
  const done = (minutes || []).filter(r => r.finalized !== false && !r.missing).slice(-10);
  const usual = done.reduce((sum, r) => sum + r.chatCount, 0) / (done.length || 1);
  return usual > 0 ? (rate ?? done[done.length - 1]?.chatCount ?? 0) / usual : 0;
}

export function install(WP) {
  const { TAU, clamp, WHITE, COOL, css, mixc, vgrad, glow, pinStars, skyBase, skyStars, putEmote, weighted, mulberry } = WP.H;
  const FADE = .24;

  const FX = {
    emoterain(env) {
      const back = [], rnd = env.rnd || mulberry(4); let acc = 0, late = 0, lighter = 0;
      const SZ = [15, 20, 26], AL = [.45, .7, .95], SP = [70, 100, 135];
      /* On a spike, two in three are the emote that leads the stream. */
      const mk = (spike, fill) => ({ e: spike && rnd() < .67 ? env.E[0] : weighted(env.E, rnd), z: (rnd() * 3) | 0, x: 8 + rnd() * (env.W - 16), y: fill ? rnd() * env.H : -20, rot: (rnd() - .5) * .5, wob: rnd() * TAU, a: 1 });
      return {
        step(dt, I, spike) {
          // Count actual draw intervals, not skipped animation callbacks. A single
          // hitch or resuming a hidden tab should never thin out the rain.
          late = dt >= .045 && back.length >= 24 ? late + 1 : 0;
          if (late >= 4) lighter = 15;
          else lighter = Math.max(0, lighter - dt);
          const limit = lighter ? (spike ? 44 : 30) : (spike ? 120 : 60);
          if (I > 0 && env.E.length) {
            acc += dt * (I * 5 + (spike ? 22 : 0));
            while (acc >= 1 && back.length < limit) { back.push(mk(spike)); acc--; }
            if (back.length >= limit) acc = 0;
          } else acc = 0;
          for (let i = back.length - 1; i >= 0; i--) {
            const p = back[i]; p.y += SP[p.z] * dt; p.wob += dt * 1.5; p.x += Math.sin(p.wob) * 6 * dt;
            // Fade surplus far particles first. Keep the original fall and the still artwork.
            if (I === 0 || (lighter && i < back.length - limit)) p.a -= dt / FADE;
            if (p.y > env.H + 30 || p.a <= 0) back.splice(i, 1);
          }
        },
        draw(g) {
          back.sort((a, b) => a.z - b.z);
          for (const p of back) { g.save(); g.translate(p.x, p.y); g.rotate(p.rot + Math.sin(p.wob) * .08); putEmote(g, p.e, 0, 0, SZ[p.z], AL[p.z] * clamp(p.a, 0, 1)); g.restore(); }
        },
        settled: () => back.length === 0,
        /* The still frame: a curtain. Columns of emotes, each led by a bright one with fainter, smaller ones trailing above
           it, like a column of falling type. */
        still(g) {
          const { W: w, H: h, E } = env, tall = h > w * 1.3, CS = [13, 17, 23];
          if (!E.length) return;
          for (let x = 10 + rnd() * 12; x < w - 6; x += 30 + rnd() * 16) {
            const z = (rnd() * 3) | 0, s = CS[z], n = 3 + ((rnd() * 4) | 0), head = tall && rnd() < .35 ? 10 + rnd() * 16 : s + rnd() * (h - s * 2);
            for (let k = n; k >= 0; k--) {
              const y = head - k * (s + 5); if (y < -s) continue;
              const e = k ? weighted(E, rnd) : E[(rnd() * Math.min(3, E.length)) | 0], a = (k ? .55 / (k + .6) : 1) * (.55 + .2 * z);
              if (!k) glow(g, x, y, s * 1.4, e.avg, .22);
              putEmote(g, e, x, y, s * (1 - k * .05), a);
            }
          }
        },
      };
    },

    rain(env) {
      const drops = [], spl = [], rnd = mulberry(5); let acc = 0;
      return {
        step(dt, I, spike) {
          if (I > 0) { acc += dt * (I * 110 + (spike ? 160 : 0)); while (acc >= 1 && drops.length < 220) { drops.push({ x: rnd() * (env.W + 80) - 40, y: -20 - rnd() * 40, v: 560 + 240 * rnd(), len: 14 + 10 * rnd(), a: .45 + .5 * rnd(), wind: spike ? .28 : .1 }); acc--; } } else acc = 0;
          for (let i = drops.length - 1; i >= 0; i--) {
            const d = drops[i], y0 = d.y; d.y += d.v * dt; d.x += d.v * d.wind * dt; if (I === 0) d.a -= dt / FADE;
            let hit = false;
            /* Drops that cross a card's top edge in a gap splash on it. */
            for (const c of env.cards) if (d.x > c.x + 8 && d.x < c.x + c.w - 8 && y0 < c.y && d.y >= c.y) { if (rnd() < .45) { hit = true; if (spl.length < 40) spl.push({ x: d.x, y: c.y - 1, t: 0 }); } break; }
            if (hit || d.y > env.H + 20 || d.a <= 0) drops.splice(i, 1);
          }
          for (let i = spl.length - 1; i >= 0; i--) { spl[i].t += dt; if (spl[i].t > .22 || I === 0) spl.splice(i, 1); }
        },
        draw(g) {
          g.lineCap = 'round';
          for (const d of drops) { g.strokeStyle = `rgba(185,210,240,${clamp(d.a, 0, 1) * .75})`; g.lineWidth = 1; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x - d.len * d.wind, d.y - d.len); g.stroke(); }
          for (const s of spl) { const k = s.t / .22; g.strokeStyle = `rgba(200,220,250,${.7 * (1 - k)})`; g.lineWidth = .8; g.beginPath(); g.ellipse(s.x, s.y, 2 + 5 * k, 1 + 1.5 * k, 0, Math.PI, TAU); g.stroke(); }
        },
        settled: () => drops.length === 0 && spl.length === 0,
        still(g) { const r = mulberry(9); for (let i = 0; i < 70; i++) { const x = r() * env.W, y = r() * env.H, L = 10 + 8 * r(); g.strokeStyle = `rgba(175,200,235,${.25 + .3 * r()})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - L * .1, y - L); g.stroke(); } },
      };
    },

    snow(env) {
      const fl = [], rnd = mulberry(3); let acc = 0;
      /* Piles: 3 px columns on each card's top edge, 7 px at most, inside the gap above it. */
      const piles = () => env.cards.map(c => (c.pile ||= new Float32Array(Math.ceil(c.w / 3) + 1), c));
      const spawn = fill => fl.push({ x: rnd() * env.W, y: fill ? rnd() * env.H : -6, r: .8 + 1.7 * rnd() ** 2, v: 45 + 45 * rnd(), ph: rnd() * TAU, a: .55 + .45 * rnd() });
      return {
        step(dt, I, spike) {
          if (I > 0) { acc += dt * (I * 25 + (spike ? 50 : 0)); while (acc >= 1 && fl.length < 160) { spawn(false); acc--; } } else acc = 0;
          const ps = piles();
          for (let i = fl.length - 1; i >= 0; i--) {
            const f = fl[i], y0 = f.y; f.y += f.v * dt; f.ph += dt * 1.4; f.x += Math.sin(f.ph) * 12 * dt; if (I === 0) f.a -= dt / FADE;
            let landed = false;
            for (const c of ps) {
              const k = ((f.x - c.x) / 3) | 0;
              if (f.x > c.x + 10 && f.x < c.x + c.w - 10 && y0 < c.y && y0 >= c.y - 11 && f.y >= c.y - 1 - c.pile[k]) {
                if (rnd() < .4) { for (let j = -2; j <= 2; j++) { const q = k + j; if (q >= 0 && q < c.pile.length) c.pile[q] = Math.min(7, c.pile[q] + f.r * .22 * (1 - Math.abs(j) * .3)); } landed = true; }
                break;
              }
            }
            if (landed || f.y > env.H + 8 || f.a <= 0) fl.splice(i, 1);
          }
        },
        draw(g) {
          for (const c of piles()) {
            const p = c.pile; if (!p.some(v => v > .2)) continue;
            g.fillStyle = 'rgba(236,242,255,.92)'; g.beginPath(); g.moveTo(c.x + 10, c.y + 1);
            for (let k = 0; k < p.length; k++) { const x = c.x + k * 3 + 1.5; if (x < c.x + 10 || x > c.x + c.w - 10) continue; g.lineTo(x, c.y + 1 - ((p[k - 1] ?? p[k]) * .25 + p[k] * .5 + (p[k + 1] ?? p[k]) * .25)); }
            g.lineTo(c.x + c.w - 10, c.y + 1); g.closePath(); g.fill();
          }
          for (const f of fl) { g.fillStyle = `rgba(240,245,255,${clamp(f.a, 0, 1) * .85})`; g.beginPath(); g.arc(f.x, f.y, f.r, 0, TAU); g.fill(); }
        },
        settled: () => fl.length === 0,
        still(g) { for (let i = 0; i < 45; i++) spawn(true); this.draw(g); fl.length = 0; },
      };
    },

  };

  /* A place in the panel's 32 px of open sky, so the picture stands on its own when chat is quiet or motion is off:
     moonlit snowy peaks with pines, or a city in the rain. Its light runs on behind the header card, which frosts it. */
  function land(g, C, snow) {
    const { w, h, rnd, N } = C, t = new Float32Array(w + 2), at = v => Math.min(1, v / h);
    vgrad(g, w, h, snow ? [[0, '#0b1530'], [at(30), '#36507c'], [at(48), '#121d33'], [at(130), '#080c17'], [1, '#05070d']]
      : [[0, '#0b1219'], [at(28), '#2a4250'], [at(48), '#111a22'], [at(130), '#080c11'], [1, '#05070b']]);
    if (snow) { pinStars(g, w, 26, rnd, w / 6, null, [WHITE, COOL], .8); glow(g, w * .7, 24, 120, [180, 205, 250], .16); }
    for (let j = 0; j < 3; j++) {
      for (let x = 0; x <= w + 1; x++) t[x] = snow ? [33, 35, 37][j] - [30, 13, 5][j] * N.ridge(x / [62, 48, 40][j] + j * 7.3, j * 2.1, 4) : 0;
      if (snow) {
        const lo = [[74, 96, 140], [98, 120, 160], [120, 140, 176]][j], f = g.createLinearGradient(0, 10 + j * 9, 0, 44 + j * 10);
        f.addColorStop(0, css(mixc(lo, [226, 234, 248], .55 - j * .1))); f.addColorStop(.4, css(lo, .9)); f.addColorStop(1, '#0a1120'); g.fillStyle = f;
        g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + 1; x++) g.lineTo(x, t[x]); g.lineTo(w + 1, h); g.fill();
        /* Faces turned to the moon (right) catch its light. */
        for (let x = 1; x <= w; x++) { const k = clamp((t[x - 1] - t[x + 1]) * .9, 0, 1); if (k > .05) { g.fillStyle = css([236, 242, 255], k * (.5 - j * .12)); g.fillRect(x, t[x], 1, Math.max(1 + 3 * k, t[x - 1] - t[x] + 1)); } }
      } else {
        /* Towers in three depths, fading into the mist; lit windows, a red light on the tallest. */
        const col = ['#2c414d', '#19262f', '#0b1117'][j], win = [.3, .55, .85][j];
        for (let x = -(rnd() * 8 | 0); x < w;) {
          const tall = j && rnd() < .07, bw = 7 + (rnd() * (12 + j * 4) | 0), top = 12 + j * 7 + rnd() * (16 - j * 2) - (tall ? 9 : 0);
          g.fillStyle = col; g.fillRect(x, top, bw, h);
          if (tall) { g.fillRect(x + bw / 2, top - 6, 1, 6); glow(g, x + bw / 2 + .5, top - 6, 2.5, [255, 80, 64], .7); }
          for (let y = top + 3; y < 64; y += 3) for (let k = x + 2; k < x + bw - 2; k += 2.5) if (rnd() < .2) {
            const warm = rnd() < .6, c = warm ? [255, 206, 140] : [160, 214, 232];
            g.fillStyle = css(c, win * (1 - (y - 20) / 50)); g.fillRect(k, y, 1.3, 1.4); if (warm && rnd() < .15) glow(g, k, y, 5, c, .25 * win);
          }
          x += bw + (rnd() < .3 ? 2 : 0);
        }
        /* Mist over each row's feet; below the nearest, the street sinks into the dark. */
        const y0 = 20 + j * 8, m = g.createLinearGradient(0, y0, 0, y0 + 40); m.addColorStop(0, 'rgba(60,90,104,0)'); m.addColorStop(1, j < 2 ? 'rgba(60,90,104,.55)' : '#070a0f'); g.fillStyle = m; g.fillRect(0, y0, w, h - y0);
      }
    }
    if (snow) {
      /* Pines along the nearest ridge, dark against the snow. */
      g.fillStyle = '#0a1322';
      for (let x = 2; x < w; x += 3 + rnd() * 4) if (N.n2(x / 26, 4.2) > .45) {
        const s = 6 + 9 * rnd(), y = t[x | 0] + 2;
        g.beginPath(); for (let k = 0; k < 3; k++) { const b = y - s * k * .27, r = s * (.3 - k * .07); g.moveTo(x - r, b); g.lineTo(x, b - s * .5); g.lineTo(x + r, b); } g.fill(); g.fillRect(x - .5, y - 1, 1, 3);
      }
    }
  }

  /* The sky each one moves over, then its still frame on top unless drawn bare. */
  const OWN = { flat: 1, grain: 0, mv: 1 };
  const recipe = (key, n, d, sky, extra = {}) => ({ ...OWN, ...extra, n, d, p: 'none',
    draw(g, C) { sky(g, C); if (!C.bare) FX[key]({ W: C.w, H: C.h, sky: C.sky, cards: [], E: C.E, rnd: C.rnd }).still(g); } });
  WP.add('moving', {
    emoterain: recipe('emoterain', 'Emote rain', "This stream's emotes fall in three depths behind the cards, more as chat picks up", (g, C) => { skyBase(g, C, '#0e1124', '#090b18'); skyStars(g, C, .5); }, { e: 1 }),
    rain: recipe('rain', 'Rain', 'A city in the rain; streaks splash on the cards\' top edges, heavier as chat picks up', (g, C) => land(g, C, 0)),
    snow: recipe('snow', 'Snow that settles', 'Snowy peaks under the moon; flakes fall through the gaps and pile up on the cards while chat is busy', (g, C) => land(g, C, 1)),
  });

  /* The cards particles land on: the panel's frosted islands and the Settings sample's cards. */
  const CARDS = '.pulse-section-card, .pulse-clips-section, .pulse-personal-banner, .pulse-supporter-sample';
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Runs one moving background over `base` (already painted bare). Returns null when it cannot move here. */
  const KICK = new WeakMap();
  WP.repainted = el => KICK.get(el)?.();
  WP.motion = (base, key) => {
    const make = FX[key] || WP.RECIPES[key]?.fx;
    if (!make || reduced() || !base.parentElement) return null;
    const layer = document.createElement('canvas');
    layer.className = base.className; layer.setAttribute('aria-hidden', 'true'); layer.dataset.motion = key;
    /* Always laid over its canvas: a canvas in the page's flow (the Settings sample stage) would otherwise put the
       layer under itself, clipped out of view, and the sample would never seem to move. */
    layer.style.position = 'absolute';
    base.after(layer);
    /* The panel's depth scroll moves the picture; the layer moves with it. */
    const sync = () => { layer.style.transform = base.style.transform; };
    sync();
    const env = { W: 0, H: 0, sky: 72, cards: [], E: [], base };
    let fx = null, g = null, level = 0, spikeKey = 0, spikeUntil = 0, fresh = false, raf = 0, last = 0, seen = 0, inView = true, gone = false;
    const setup = () => {
      const k = Math.min(devicePixelRatio || 1, 2);
      env.W = base.clientWidth; env.H = base.clientHeight; env.E = emotes();
      layer.style.left = `${base.offsetLeft}px`; layer.style.top = `${base.offsetTop}px`; layer.style.width = `${env.W}px`; layer.style.height = `${env.H}px`;
      layer.width = Math.max(1, Math.round(env.W * k)); layer.height = Math.max(1, Math.round(env.H * k));
      g = layer.getContext('2d'); if (g) g.setTransform(k, 0, 0, k, 0, 0);
      env.cards = []; fx = make(env); cards();
    };
    const emotes = () => !WP.RECIPES[key].e ? [] : (WP.sprites ? WP.sprites() : []).filter(Boolean).map((img, i) => ({ img, w: img.width, h: img.height, n: WP.counts[i] || 1 }));
    /* Card edges in the layer's own pixels, matched by order so snow piles stay on their card. */
    const cards = () => {
      const box = layer.getBoundingClientRect(), root = base.parentElement?.closest('.pulse-shell, [data-supporter-sample], .pulse-workspace') || base.parentElement;
      const found = [...root.querySelectorAll(CARDS)].map(el => el.getBoundingClientRect()).filter(r => r.width > 20 && r.bottom > box.top && r.top < box.bottom);
      env.cards.length = Math.min(env.cards.length, found.length);
      found.forEach((r, i) => { const c = env.cards[i] ||= {}; c.x = r.left - box.left; c.y = r.top - box.top; c.w = r.width; });
    };
    let dragging = base.hasAttribute('data-dragging');
    const canRun = () => !gone && !dragging && inView && !document.hidden && g;
    const clear = () => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, layer.width, layer.height); g.restore(); };
    function frame(t) {
      raf = 0;
      if (!canRun()) return;
      if (t - last < 32) { raf = requestAnimationFrame(frame); return; }
      const dt = Math.min(.05, (t - last) / 1000); last = t;
      if (env.W !== base.clientWidth || env.H !== base.clientHeight) setup();
      if (t - seen > 400) { seen = t; cards(); if (!env.E.length) env.E = emotes(); }
      const spike = t < spikeUntil;
      fx.step(dt, level, spike, fresh); fresh = false; clear(); fx.draw(g);
      if (fx.settled() && !spike && level === 0) return;
      raf = requestAnimationFrame(frame);
    }
    const kick = () => { if (!raf && canRun()) { last = performance.now() - 33; raf = requestAnimationFrame(frame); } };
    // Observe the drag flag alongside depth changes. Leave the last frame
    // visible while arranging, then resume without replaying elapsed time.
    const mo = new MutationObserver(() => {
      sync();
      const wasDragging = dragging;
      dragging = base.hasAttribute('data-dragging');
      if (wasDragging && !dragging) kick();
    });
    mo.observe(base, { attributes: true, attributeFilter: ['style', 'data-dragging'] });
    /* Settled snow keeps its piles: a scroll redraws them once where their cards now are. */
    let redraw = 0;
    const onScroll = () => { if (raf || redraw || !canRun()) return; redraw = requestAnimationFrame(() => { redraw = 0; if (!canRun()) return; cards(); clear(); fx.draw(g); }); };
    const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(es => { for (const e of es) inView = e.isIntersecting; kick(); }) : null;
    io?.observe(base);
    const vis = () => kick();
    document.addEventListener('visibilitychange', vis);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    setup(); KICK.set(base, kick);
    return {
      /* level: chat/min against the stream's usual pace (0 is quiet). spike: a new value starts a 4 s burst. */
      pace(next, spike) {
        level = next > .25 ? Math.min(FX[key] ? 2.5 : 4, next) : 0;
        if (spike && spike !== spikeKey) { spikeKey = spike; spikeUntil = performance.now() + 4000; fresh = true; }
        kick();
      },
      follow(minutes, rate, spike) { this.pace(chatLevel(minutes, rate), spike); },
      stop() {
        gone = true; cancelAnimationFrame(raf); cancelAnimationFrame(redraw); raf = redraw = 0; KICK.delete(base);
        mo.disconnect(); io?.disconnect();
        document.removeEventListener('visibilitychange', vis); document.removeEventListener('scroll', onScroll, { capture: true });
        layer.remove();
      },
    };
  };
}

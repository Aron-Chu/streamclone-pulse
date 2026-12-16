// @ts-nocheck -- ported from the reviewed backgrounds board, Moving shelf ★ set
// (artifacts/extension-polish-audit-20261126/backgrounds-30nov). Its typed boundary is
// src/shared/wallpaperContract.ts, reached only through ./index.ts.
/* ---------- Shelf: Moving. Four backgrounds that move with the stream's chat: level is chat/min against the stream's usual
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
  const { TAU, clamp, WHITE, COOL, vgrad, glow, pinStars, skyBase, skyStars, putEmote, weighted, mulberry } = WP.H;
  const FADE = .24;

  const FX = {
    emoterain(env) {
      const back = [], rnd = mulberry(4); let acc = 0;
      const SZ = [15, 20, 26], AL = [.45, .7, .95], SP = [70, 100, 135];
      /* On a spike, two in three are the emote that leads the stream. */
      const mk = (spike, fill) => ({ e: spike && rnd() < .67 ? env.E[0] : weighted(env.E, rnd), z: (rnd() * 3) | 0, x: 8 + rnd() * (env.W - 16), y: fill ? rnd() * env.H : -20, rot: (rnd() - .5) * .5, wob: rnd() * TAU, a: 1 });
      return {
        step(dt, I, spike) {
          if (I > 0 && env.E.length) { acc += dt * (I * 5 + (spike ? 22 : 0)); while (acc >= 1 && back.length < (spike ? 120 : 60)) { back.push(mk(spike)); acc--; } } else acc = 0;
          for (let i = back.length - 1; i >= 0; i--) {
            const p = back[i]; p.y += SP[p.z] * dt; p.wob += dt * 1.5; p.x += Math.sin(p.wob) * 6 * dt; if (I === 0) p.a -= dt / FADE;
            if (p.y > env.H + 30 || p.a <= 0) back.splice(i, 1);
          }
        },
        draw(g) {
          back.sort((a, b) => a.z - b.z);
          for (const p of back) { g.save(); g.translate(p.x, p.y); g.rotate(p.rot + Math.sin(p.wob) * .08); putEmote(g, p.e, 0, 0, SZ[p.z], AL[p.z] * clamp(p.a, 0, 1)); g.restore(); }
        },
        settled: () => back.length === 0,
        still(g) { if (!env.E.length) return; for (let i = 0; i < 22; i++) back.push(mk(false, true)); this.draw(g); back.length = 0; },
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

    meteorspike(env) {
      let m = null; const rnd = mulberry(12);
      return {
        step(dt, I, spike, fresh) { if (fresh) m = { t: 0, x0: env.W * (.55 + .4 * rnd()), y0: 4 + rnd() * 10, ang: Math.PI * (.78 + .08 * rnd()), len: 150 + 80 * rnd() }; if (m) { m.t += dt / .8; if (m.t >= 1) m = null; } },
        draw(g) {
          if (!m) return; const e = 1 - (1 - m.t) ** 3, dx = Math.cos(m.ang), dy = Math.sin(m.ang), hx = m.x0 + dx * m.len * e, hy = m.y0 + dy * m.len * e * .4, tl = 46 * (1 - m.t * .6), fade = m.t > .75 ? (1 - m.t) / .25 : 1;
          const gr = g.createLinearGradient(hx - dx * tl, hy - dy * tl * .4, hx, hy); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, `rgba(255,255,255,${.95 * fade})`);
          g.strokeStyle = gr; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(hx - dx * tl, hy - dy * tl * .4); g.lineTo(hx, hy); g.stroke(); glow(g, hx, hy, 6, [220, 240, 255], .7 * fade);
        },
        /* Between spikes it draws nothing at all, at any chat pace. */
        settled: () => !m,
        still() {},
      };
    },
  };

  /* The sky each one moves over, then its still frame on top unless drawn bare. */
  const OWN = { flat: 1, grain: 0, mv: 1 };
  const recipe = (key, n, d, sky, extra = {}) => ({ ...OWN, ...extra, n, d, p: 'none',
    draw(g, C) { sky(g, C); if (!C.bare) FX[key]({ W: C.w, H: C.h, sky: C.sky, cards: [], E: C.E }).still(g); } });
  WP.add('moving', {
    emoterain: recipe('emoterain', 'Emote rain', "This stream's emotes fall in three depths behind the cards, more as chat picks up", (g, C) => { skyBase(g, C, '#0e1124', '#090b18'); skyStars(g, C, .5); }, { e: 1 }),
    rain: recipe('rain', 'Rain', 'Streaks behind the cards that splash on their top edges, heavier as chat picks up', (g, C) => { vgrad(g, C.w, C.h, [[0, '#0b121d'], [.25, '#080d16'], [1, '#05070b']]); pinStars(g, C.w, C.h, C.rnd, 60, (x, y) => y < C.sky ? .5 : .08, [COOL], .5); }),
    snow: recipe('snow', 'Snow that settles', 'Flakes fall through the gaps and pile up on the cards while chat is busy', (g, C) => { vgrad(g, C.w, C.h, [[0, '#101a30'], [.2, '#0a1122'], [1, '#060912']]); pinStars(g, C.w, C.h, C.rnd, 90, (x, y) => y < C.sky ? .6 : .1, [WHITE, COOL], .6); }),
    meteorspike: recipe('meteorspike', 'Meteor on a spike', 'A still starry sky; when chat spikes, one meteor crosses it', (g, C) => { skyBase(g, C, '#0a1226', '#070b18'); skyStars(g, C, 1.1); }),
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
      if (fx.settled() && (key === 'meteorspike' || (!spike && level === 0))) return;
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
      /* level: chat/min against the stream's usual pace (0 is quiet). spike: a new value starts a 4 s burst (one meteor). */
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

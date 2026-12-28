import { CHAT_EFFECT_FRAMES, type ChatEffectFrame } from '../shared/chatEffects.ts'

/**
 * Chat frames: the third word in a message's prefix, `gold:wave:sign: gg`,
 * draws a border round the whole chat line, name included.
 *
 * One aria-hidden element with four pieces sits behind the line's text and
 * emotes (decorateLine adds it), sized by CSS alone: no layout read. It plays
 * once, then rests as a still picture; the still picture is all that reduced
 * motion and No motion get. Frames marked `tint` take the message's colour
 * word. This is a stylesheet only, and it is large, so content/chat-frames.js
 * carries it rather than content/chat-effects.js.
 */

const u = (w: number, h: number, body: string, extra = '') =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'${extra}>${body}</svg>`).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/'/g, '%27')}")`
const mix = (c: string, n: number, to = '#0000') => `color-mix(in srgb,${c} ${n}%,${to})`
/** Only the outline of a box, `w` px thick. */
const ring = (w: number) => `padding:${w}px;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude`
const jitter = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

/** A crackle that tiles: every edge starts and ends on the same point. */
function crackle(seed: number): string {
  const r = jitter(seed), pts: string[] = [], n = 9
  const side = (f: (t: number, o: number) => string) => { for (let i = 0; i < n; i++) pts.push(f(i / n, i ? (r() - .5) * 9 : 0)) }
  side((t, o) => `${14 + t * 72} ${7 + o}`); pts.push('86 7', '93 14')
  side((t, o) => `${93 + o} ${14 + t * 22}`); pts.push('93 36', '86 43')
  side((t, o) => `${86 - t * 72} ${43 + o}`); pts.push('14 43', '7 36')
  side((t, o) => `${7 + o} ${36 - t * 22}`); pts.push('7 14')
  return u(100, 50, `<path d='M${pts.join('L')}Z' fill='none' stroke='#fff' stroke-width='1.6' stroke-linejoin='round'/>`)
}
/** An ice feather: a stem with barbs that shorten toward the tip. */
function feather(x: number, y: number, a: number, len: number): string {
  let d = `M${x} ${y}l${(Math.cos(a) * len).toFixed(1)} ${(Math.sin(a) * len).toFixed(1)}`
  for (let t = .16; t < .95; t += .15) for (const s of [-1, 1]) { const l = Math.min(9, len * .34) * (1 - t) + 1.5, b = a + s * 1; d += `M${(x + Math.cos(a) * len * t).toFixed(1)} ${(y + Math.sin(a) * len * t).toFixed(1)}l${(Math.cos(b) * l).toFixed(1)} ${(Math.sin(b) * l).toFixed(1)}` }
  return d
}
const flower = (x: number, y: number, r: number, c: string, m: string) => `<g transform='translate(${x} ${y})'>${[0, 72, 144, 216, 288].map(a => `<ellipse cy='${-r * .62}' rx='${r * .42}' ry='${r * .6}' fill='${c}' transform='rotate(${a})'/>`).join('')}<circle r='${r * .3}' fill='${m}'/></g>`
const tongue = (x: number, w: number, h: number, H: number) => `M${x} ${H}C${x - w * .1} ${H - h * .45} ${x + w * .42} ${H - h * .5} ${x + w * .34} ${H - h}C${x + w * .8} ${H - h * .62} ${x + w * 1.05} ${H - h * .4} ${x + w} ${H}Z`

interface Frame {
  /** Default colours; a `tint` frame's --c follows the colour word. */
  c: string; d: string; light?: [string, string]; tint?: 1
  /** The line's own padding: [top, bottom, right], when it isn't [9, 9, 20]. */
  pad?: [number, number, number]
  /** Where the box sits inside the line, when it isn't 2px 6px. */
  at?: string
  /** '' is the box; a b c d are its pieces. A key ending in ~ is for light chat. */
  css: Record<string, string>
  /** piece: [keyframes, timing]. The still picture is always where it ends. */
  run: Record<string, [string, string]>
}

const OUT = 'cubic-bezier(.16,1,.3,1)'
const box = 'inset:0;border-radius:inherit;'

const FRAMES: Record<ChatEffectFrame, Frame> = {
  /* ---- lights ---- */
  sign: {
    c: '#ff4fd8', d: '#38e4ff', light: ['#db2777', '#0891b2'], tint: 1,
    css: {
      '': `border-radius:11px;background:radial-gradient(90% 220% at 18% 50%,${mix('var(--c)', 17)},#0000),radial-gradient(70% 220% at 88% 50%,${mix('var(--d)', 15)},#0000),#110e15`,
      '~': `background:${mix('var(--c)', 7, '#fff')}`,
      a: `inset:2px;border-radius:9px;border:2px solid ${mix('var(--c)', 38, '#fff')};box-shadow:0 0 2px var(--c),0 0 7px var(--c),0 0 13px ${mix('var(--c)', 50)},inset 0 0 2px var(--c),inset 0 0 8px ${mix('var(--c)', 70)};clip-path:inset(-24px 34% -24px -24px);opacity:.88`,
      b: `inset:2px;border-radius:9px;border:2px solid ${mix('var(--d)', 38, '#fff')};box-shadow:0 0 2px var(--d),0 0 7px var(--d),0 0 13px ${mix('var(--d)', 50)},inset 0 0 2px var(--d),inset 0 0 8px ${mix('var(--d)', 70)};clip-path:inset(-24px -24px -24px 66%);opacity:.88`,
      'a~': 'border-color:var(--c);box-shadow:none', 'b~': 'border-color:var(--d);box-shadow:none',
      // The glass ends of the two tubes, and the clips that hold them to the wall.
      c: 'inset:0;background:linear-gradient(#c9ccd6,#6b6f7d) 66% 1px/7px 4px,linear-gradient(#c9ccd6,#6b6f7d) 66% calc(100% - 1px)/7px 4px,linear-gradient(#8b8f9d,#4a4d59) 22% 0/3px 6px,linear-gradient(#8b8f9d,#4a4d59) 22% 100%/3px 6px,linear-gradient(#8b8f9d,#4a4d59) 90% 0/3px 6px,linear-gradient(#8b8f9d,#4a4d59) 90% 100%/3px 6px;background-repeat:no-repeat',
      d: `inset:1px;border-radius:10px;${ring(4)}`,
      'd::before': 'width:64px;height:26px;border-radius:50%;background:radial-gradient(closest-side,#fff,#fff0);offset-path:inset(2px round 8px);offset-rotate:0deg;opacity:0',
    },
    run: {
      a: ['0%,9%{opacity:0}10%,15%{opacity:.9}16%,30%{opacity:.12}31%,36%{opacity:1}37%,44%{opacity:.35}46%{opacity:1}', '1.05s linear both'],
      b: ['0%,28%{opacity:0}29%,33%{opacity:.8}34%,52%{opacity:.1}53%,57%{opacity:.95}58%,66%{opacity:.3}68%{opacity:1}', '1.35s linear both'],
      'd::before': ['0%{offset-distance:2%;opacity:0}10%,85%{opacity:1}100%{offset-distance:102%;opacity:0}', '1.35s cubic-bezier(.45,.05,.4,1) 1.15s both'],
    },
  },
  trail: {
    c: '#ff6fcf', d: '#63d8ff', light: ['#db2777', '#0284c7'], tint: 1,
    css: {
      '': `border-radius:11px;background:linear-gradient(90deg,${mix('var(--c)', 11)},#0000 30%,#0000 70%,${mix('var(--d)', 11)})`,
      a: `inset:-10px;border-radius:20px;filter:drop-shadow(0 0 2px ${mix('var(--c)', 75)}) drop-shadow(0 0 6px ${mix('var(--d)', 60)});opacity:.9`,
      'a~': 'filter:none',
      'a::before': `inset:10px;border-radius:11px;background:linear-gradient(90deg,var(--c),var(--d));${ring(2)}`,
      b: 'left:4px;right:4px;top:0;height:2px;filter:drop-shadow(0 0 3px var(--c)) drop-shadow(0 0 7px #fff);clip-path:inset(-14px -4px);opacity:0', c: 'left:4px;right:4px;bottom:0;height:2px;filter:drop-shadow(0 0 3px var(--c)) drop-shadow(0 0 7px #fff);clip-path:inset(-14px -4px);opacity:0',
      'b::before': 'left:-70px;width:70px;height:100%;border-radius:2px;background:linear-gradient(90deg,#fff0,#fff)', 'c::before': 'left:-70px;width:70px;height:100%;border-radius:2px;background:linear-gradient(90deg,#fff0,#fff)',
      d: 'right:-13px;top:calc(50% - 14px);width:28px;height:28px;border-radius:50%;background:radial-gradient(closest-side,#fff,#fff6 25%,#fff0);opacity:0',
    },
    run: {
      a: ['0%{clip-path:inset(0 calc(100% - 16px) 0 0)}100%{clip-path:inset(0 -8px 0 0)}', '1.15s cubic-bezier(.5,.05,.35,1) both'],
      b: ['0%{transform:none;opacity:1}97%{opacity:1}100%{transform:translateX(100%);opacity:0}', '1.15s cubic-bezier(.5,.05,.35,1) both'],
      c: ['0%{transform:none;opacity:1}97%{opacity:1}100%{transform:translateX(100%);opacity:0}', '1.15s cubic-bezier(.5,.05,.35,1) both'],
      d: ['0%{opacity:0;transform:scale(.3)}25%{opacity:1;transform:scale(1.5)}100%{opacity:0;transform:scale(.7)}', '.75s ease-out 1.02s both'],
    },
  },
  storm: {
    c: '#a5d8ff', d: '#3b82f6', light: ['#1d4ed8', '#60a5fa'], tint: 1, pad: [11, 11, 20],
    css: {
      '': `border-radius:10px;background:radial-gradient(closest-side,#0000 60%,${mix('var(--d)', 20)}) ,#0d1017`, '~': `background:${mix('var(--d)', 9, '#fff')}`,
      ...Object.fromEntries(['a', 'b', 'c'].map((k, i) => [k, `inset:-5px;filter:drop-shadow(0 0 1px var(--d)) drop-shadow(0 0 4px var(--d)) drop-shadow(0 0 9px var(--d));opacity:${i ? 0 : .8}`])),
      ...Object.fromEntries(['a', 'b', 'c'].map((k, i) => [`${k}::before`, `inset:0;background:${mix('var(--c)', 45, '#fff')};-webkit-mask-box-image:${crackle([77, 4021, 911][i])} 14/14px round`])),
      'a::before~': 'background:var(--c)', 'b::before~': 'background:var(--c)', 'c::before~': 'background:var(--c)',
    },
    run: {
      a: ['0%,16%{opacity:0}17%,33%{opacity:1}34%,60%{opacity:0}61%,74%{opacity:1}75%,86%{opacity:0}87%{opacity:.95}', '2.1s linear both'],
      b: ['0%,4%{opacity:0}5%,16%{opacity:1}17%,46%{opacity:0}47%,60%{opacity:1}61%,100%{opacity:0}', '2.1s linear both'],
      c: ['0%,33%{opacity:0}34%,46%{opacity:1}47%,74%{opacity:0}75%,86%{opacity:1}87%,100%{opacity:0}', '2.1s linear both'],
    },
  },
  circuit: {
    c: '#34d399', d: '#d9ffe9', light: ['#047857', '#34d399'], tint: 1, pad: [11, 11, 20],
    css: {
      '': `border-radius:4px;background:${mix('var(--c)', 7, '#0b100f')}`, '~': `background:${mix('var(--c)', 7, '#fff')}`,
      a: `inset:0;background:${mix('var(--c)', 72)};-webkit-mask-box-image:${u(96, 36, "<path d='M2 14V7l5-5h7M14 2h12l4 4h16l4-4h32M82 2h7l5 5v7M94 14v8M94 22v7l-5 5h-7M82 34H66l-4-4H46l-4 4H14M14 34H7l-5-5v-7M2 22v-8' fill='none' stroke='#fff' stroke-width='1.5'/><g fill='#fff'><circle cx='7' cy='7' r='2.6'/><circle cx='89' cy='29' r='2.6'/><rect x='34' y='4' width='8' height='4' rx='1'/><rect x='50' y='28' width='8' height='4' rx='1'/></g>")} 14 14/14px round`,
      b: `inset:0;-webkit-mask-box-image:${u(96, 36, "<path d='M2 14V7l5-5h7M14 2h12l4 4h16l4-4h32M82 2h7l5 5v7M94 14v8M94 22v7l-5 5h-7M82 34H66l-4-4H46l-4 4H14M14 34H7l-5-5v-7M2 22v-8' fill='none' stroke='#fff' stroke-width='2.4'/>")} 14 14/14px round`,
      ...Object.fromEntries(['b::before', 'b::after'].map(k => [k, `width:54px;height:24px;border-radius:50%;background:radial-gradient(closest-side,var(--d),${mix('var(--c)', 90)} 45%,#0000);offset-path:inset(3px round 5px);offset-rotate:0deg;opacity:0`])),
      c: `left:5px;top:5px;width:5px;height:5px;border-radius:50%;background:var(--d);box-shadow:0 0 6px var(--c)`, d: `right:5px;bottom:5px;width:5px;height:5px;border-radius:50%;background:var(--d);box-shadow:0 0 6px var(--c)`, 'c~': 'background:var(--c)', 'd~': 'background:var(--c)',
    },
    run: {
      'b::before': ['0%{offset-distance:0%;opacity:1}92%{opacity:1}100%{offset-distance:100%;opacity:0}', '1.9s cubic-bezier(.45,0,.4,1) both'],
      'b::after': ['0%{offset-distance:50%;opacity:1}92%{opacity:1}100%{offset-distance:150%;opacity:0}', '1.9s cubic-bezier(.45,0,.4,1) both'],
      c: ['0%{transform:scale(2.4)}', '.8s ease-out both'], d: ['0%,48%{transform:none}50%{transform:scale(2.4)}', '1.9s ease-out both'],
    },
  },
  outrun: {
    c: '#ff3fa4', d: '#29e0ff', light: ['#db2777', '#0891b2'], pad: [9, 19, 72],
    css: {
      '': 'border-radius:7px;overflow:hidden;background:linear-gradient(#0d0a1c,#1b0d2e 52%,#2b0d31)', '~': 'background:linear-gradient(#eef6ff,#ffeaf5)',
      a: `inset:0;z-index:1;border-radius:7px;background:linear-gradient(#7defff,#29e0ff 30%,#7c4dff 62%,#ff3fa4);${ring(1.5)}`,
      // The floor: straight lines tipped back, so they run to the horizon.
      b: 'left:0;right:0;bottom:0;height:12px;overflow:hidden;border-top:1px solid #ff6fc0;box-shadow:0 -2px 7px #ff3fa4b0;background:linear-gradient(#5a1450,#1c0a26)', 'b~': 'background:#ffd9ec;box-shadow:none',
      'b::before': 'left:-60%;right:-60%;top:0;height:60px;background:repeating-linear-gradient(90deg,#ff5cb8 0 1.500px,#0000 1.500px 24px),repeating-linear-gradient(#ff5cb8 0 1.5px,#0000 1.5px 10px);transform-origin:50% 0;transform:perspective(34px) rotateX(62deg)',
      c: `right:15px;bottom:13px;width:38px;height:19px;overflow:hidden`,
      'c::before': 'left:0;top:0;width:38px;height:38px;border-radius:50%;background:linear-gradient(#ffe66b,#ff9b45 26%,#ff3f8e 50%);-webkit-mask:linear-gradient(#000 7px,#0000 0 8px,#000 0 11px,#0000 0 12.5px,#000 0 15px,#0000 0 17px,#000 0)',
      d: 'inset:0;background:radial-gradient(#fff 45%,#0000 50%) 72% 6px/2px 2px,radial-gradient(#fff 45%,#0000 50%) 64% 12px/1.5px 1.5px,radial-gradient(#fff 45%,#0000 50%) 97% 5px/2px 2px;background-repeat:no-repeat;opacity:.8',
    },
    run: {
      'b::before': ['0%{transform:perspective(34px) rotateX(62deg) translateY(-40px)}', `2.5s ${OUT} both`],
      'c::before': ['0%{transform:translateY(22px)}', `1.5s ${OUT} .1s both`], d: ['0%,30%{opacity:0}', '1.6s ease both'],
    },
  },
  /* ---- retro ---- */
  arcade: {
    c: '#ffd34d', d: '#c81e3a', pad: [13, 13, 24], at: '2px 5px',
    css: {
      '': 'border-radius:9px;background:#141013', '~': 'background:#fffaf0',
      a: `inset:0;border-radius:9px;background:linear-gradient(#e0354f,#a3132c 45%,#7d0f22);box-shadow:inset 0 0 0 1px #ffcf6b,inset 0 1px 0 1px #ff8d9d;${ring(9)}`,
      d: 'inset:8px;border-radius:3px;box-shadow:0 0 0 1px #ffcf6b,inset 0 0 9px #ffb02033',
      ...Object.fromEntries([['b', "cx='14.500' cy='4.500'", 4.5], ['c', "cx='24.500' cy='4.500'", 4.5]].map(([k], i) => { const on = (x: number, y: number) => `<circle cx='${x}' cy='${y}' r='4.4' fill='#ffc83d' opacity='.34'/><circle cx='${x}' cy='${y}' r='2.5' fill='#ffe08a'/><circle cx='${x}' cy='${y}' r='1.3' fill='#fff'/>`, off = (x: number, y: number) => `<circle cx='${x}' cy='${y}' r='2.3' fill='#5a2412'/><circle cx='${x - .6}' cy='${y - .7}' r='.7' fill='#c98a5a'/>`
        const spots: [number, number][] = [[4.5, 4.5], [14, 4.5], [24, 4.5], [33.5, 4.5], [33.5, 14], [33.5, 24], [33.5, 33.5], [24, 33.5], [14, 33.5], [4.5, 33.5], [4.5, 24], [4.5, 14]]
        return [k, `inset:0;border:9px solid #0000;border-image:${u(38, 38, spots.map(([x, y], n) => (n % 2 === i ? on : off)(x, y)).join(''))} 9/9px round;opacity:${i ? 0 : 1}`] })),
    },
    run: {
      b: ['0%,100%{opacity:1}50%{opacity:0}', '.52s steps(1) 5 both'], c: ['0%,100%{opacity:0}50%{opacity:1}', '.52s steps(1) 5 both'], d: ['0%{opacity:0}', '.6s ease both'],
    },
  },
  pixel: {
    c: '#ffffff', d: '#4b63ff', pad: [11, 11, 36], at: '2px 5px',
    css: {
      '': 'border-radius:0',
      a: `inset:0;border:8px solid #0000;border-image:${u(24, 24, "<g><path d='M4 0h16v2h2v2h2v16h-2v2h-2v2H4v-2H2v-2H0V4h2V2h2Z' fill='#05060f'/><path d='M4 2h16v2h2v16h-2v2H4v-2H2V4h2Z' fill='#fff'/><path d='M20 4h2v16h-2v2H4v-2h14v-2h2Z' fill='#9db0ff'/><path d='M6 4h12v2h2v12h-2v2H6v-2H4V6h2Z' fill='#05060f'/><path d='M6 6h12v12H6Z' fill='#141a52'/></g>", " shape-rendering='crispEdges'")} 8 fill/8px stretch`,
      'a~': `border-image:${u(24, 24, "<g><path d='M4 0h16v2h2v2h2v16h-2v2h-2v2H4v-2H2v-2H0V4h2V2h2Z' fill='#1b2059'/><path d='M4 2h16v2h2v16h-2v2H4v-2H2V4h2Z' fill='#fff'/><path d='M6 4h12v2h2v12h-2v2H6v-2H4V6h2Z' fill='#4b63ff'/><path d='M6 6h12v12H6Z' fill='#f3f5ff'/></g>", " shape-rendering='crispEdges'")} 8 fill/8px stretch`,
      b: `right:13px;bottom:10px;width:12px;height:8px;background:${u(12, 8, "<path d='M0 0h12v2h-2v2H8v2H6v2H6V6H4V4H2V2H0Z' fill='#ffd84d'/>", " shape-rendering='crispEdges'")}`, 'b~': 'filter:brightness(.62)',
      ...Object.fromEntries([['c', 'left:-3px;top:-1px'], ['d', 'right:22px;top:-1px']].map(([k, at]) => [k, `${at};width:10px;height:10px;background:${u(10, 10, "<path d='M4 0h2v4h4v2H6v4H4V6H0V4h4Z' fill='#ffd84d'/><path d='M4 4h2v2H4Z' fill='#fff'/>", " shape-rendering='crispEdges'")};opacity:0`])),
    },
    run: {
      a: ['0%{clip-path:inset(12px 48%)}100%{clip-path:inset(0)}', '.4s steps(6) both'], b: ['0%,100%{transform:none}50%{transform:translateY(-4px)}', '.5s steps(2) .4s 4 both'],
      c: ['0%,49%{opacity:0}50%{opacity:1}100%{opacity:0}', '.36s steps(1) .3s 3 both'], d: ['0%,49%{opacity:0}50%{opacity:1}100%{opacity:0}', '.36s steps(1) .48s 3 both'],
    },
  },
  crt: {
    c: '#5cf29a', d: '#b6ffd3', light: ['#15803d', '#15803d'], tint: 1, pad: [11, 11, 24], at: '1px 5px',
    css: {
      '': 'border-radius:12px;background:linear-gradient(#5d5f68,#34363d 12%,#24262b 88%,#45474f);box-shadow:inset 0 1px 0 #7d7f88,inset 0 -1px 0 #0a0a0c', '~': 'background:linear-gradient(#f4f1e8,#d8d4c6);box-shadow:inset 0 0 0 1px #b9b4a3',
      a: `inset:4px;border-radius:9px/11px;background:radial-gradient(110% 170% at 50% 50%,${mix('var(--c)', 28, '#04100a')},${mix('var(--c)', 8, '#030806')} 85%);box-shadow:0 0 0 1px #050506,inset 0 0 10px #000,inset 0 0 0 1px ${mix('var(--c)', 42)},0 0 8px ${mix('var(--c)', 40)}`, 'a~': `background:${mix('var(--c)', 5, '#fff')};box-shadow:0 0 0 1px #a8a494`,
      b: 'inset:4px;border-radius:9px/11px;background:repeating-linear-gradient(#0000 0 2px,#00000070 2px 3px)', 'b~': 'opacity:.12',
      c: 'inset:4px;border-radius:9px/11px;overflow:hidden',
      'c::before': `left:0;right:0;top:-14px;height:14px;background:linear-gradient(#0000,${mix('var(--c)', 11)});opacity:0`, 'c::after': 'left:3%;top:1px;width:34%;height:5px;border-radius:50%;background:linear-gradient(#ffffff3d,#fff0)',
    },
    run: {
      a: ['0%{clip-path:inset(49% 40% round 9px)}25%{clip-path:inset(47% 0 round 9px)}50%{clip-path:inset(0 round 9px);}100%{clip-path:inset(0 round 9px)}', '.95s cubic-bezier(.3,.7,.3,1) both'],
      'c::before': ['0%{opacity:1;transform:none}90%{opacity:1}100%{opacity:0;transform:translateY(70px)}', '.8s linear .7s 2 both'],
    },
  },
  vhs: {
    c: '#ff3b5c', d: '#22d3ee', light: ['#e11d48', '#0891b2'], pad: [10, 13, 48],
    css: {
      '': 'border-radius:3px;background:#0d0d13', '~': 'background:#f6f6fa',
      a: `inset:0;border:2px solid var(--c);border-radius:3px;transform:translate(-2px,0);opacity:.85`, b: `inset:0;border:2px solid var(--d);border-radius:3px;transform:translate(2px,0);opacity:.85`,
      c: `inset:0;border:2px solid #f4f4f8;border-radius:3px;overflow:hidden`, 'c~': 'border-color:#26262e',
      // The tracking bar: torn white dashes on a grey band, and what is left of it along the bottom edge.
      'c::before': `left:0;right:0;bottom:100%;height:13px;background:${u(120, 13, "<path d='M0 1h120v11H0Z' fill='#fff' opacity='.06'/><path d='M3 2h18M34 2h5M62 2h26M100 2h8M12 4.500h30M58 4.500h9M80 4.500h34M0 7h11M22 7h38M76 7h8M96 7h20M8 9.500h16M44 9.500h24M84 9.500h12M106 9.500h10' stroke='#fff' stroke-opacity='.15' stroke-width='1.300'/>")} 0 0/120px 13px`,
      'c::after': `left:0;right:0;bottom:0;height:3px;background:repeating-linear-gradient(90deg,#fff9 0 9px,#0000 9px 14px,#fff6 14px 31px,#0000 31px 47px)`, 'c::after~': 'filter:invert(1);opacity:.5',
      d: `right:14px;top:calc(50% - 6px);width:22px;height:12px;background:${u(22, 12, "<path d='M0 0l10 6L0 12ZM11 0l10 6-10 6Z' fill='#f4f4f8'/>")};filter:drop-shadow(-1px 0 var(--c)) drop-shadow(1px 0 var(--d))`, 'd~': 'filter:invert(.85)',
    },
    run: {
      a: ['0%{transform:translate(-13px,1px)}18%{transform:translate(9px,0)}34%{transform:translate(-7px,-1px)}56%{transform:translate(5px,0)}74%{transform:translate(-4px,0)}', '1.5s steps(9) both'],
      b: ['0%{transform:translate(12px,-1px)}18%{transform:translate(-8px,0)}34%{transform:translate(8px,1px)}56%{transform:translate(-4px,0)}74%{transform:translate(4px,0)}', '1.5s steps(9) both'],
      'c::before': ['0%{transform:translateY(0)}100%{transform:translateY(90px)}', '1.15s linear 2 both'], d: ['0%,49%{opacity:0}50%,100%{opacity:1}', '.6s steps(1) 3 both'],
    },
  },
  tape: {
    c: '#ff8a3d', d: '#2dd4bf', pad: [12, 10, 86], at: '2px 5px',
    css: {
      '': 'border-radius:6px;background:linear-gradient(#2a2a30,#1a1a1f);box-shadow:inset 0 0 0 1px #55555f,inset 0 1px 0 1px #77778333', '~': 'background:linear-gradient(#f7f4ec,#e9e4d6);box-shadow:inset 0 0 0 1px #b5ae9c',
      a: 'left:9px;right:9px;top:4px;height:5px;border-radius:1px;background:linear-gradient(#e5484d 0 1.600px,#0000 0 1.700px,#ff8a3d 0 3.300px,#0000 0 3.400px,#ffd166 0)',
      b: `right:12px;top:calc(50% - 7px);width:58px;height:19px;border-radius:10px;background:linear-gradient(90deg,#0000 17px,#7a4a2b 17px 41px,#0000 41px),#0b0b0e;box-shadow:0 0 0 1px #6b6b76,inset 0 1px 3px #000`,
      ...Object.fromEntries([['c', 'right:54px'], ['d', 'right:14px']].map(([k, at]) => [k, `${at};top:calc(50% - 5px);width:15px;height:15px;background:${u(30, 30, "<circle cx='15' cy='15' r='14.500' fill='#8a5836'/><circle cx='15' cy='15' r='9.500' fill='#f1efe8'/><circle cx='15' cy='15' r='5.200' fill='#101014'/><g stroke='#101014' stroke-width='2.600'><path d='M15 5.500v5M15 19.500v5M5.500 15h5M19.500 15h5'/></g>")} 0 0/100%`])),
      'a::after': 'left:-5px;right:-5px;top:-.5px;height:4px;background:radial-gradient(circle at 2px 2px,#9a9aa6 1.500px,#0000 2px) 0 0/4px 4px no-repeat,radial-gradient(circle at 2px 2px,#9a9aa6 1.500px,#0000 2px) 100% 0/4px 4px no-repeat',
    },
    run: { a: ['0%{transform:scaleX(0)}', `.8s ${OUT} both;transform-origin:0 0`], c: ['0%{transform:rotate(-1080deg)}', '2.5s cubic-bezier(.2,.4,.3,1) both'], d: ['0%{transform:rotate(-1080deg)}', '2.5s cubic-bezier(.2,.4,.3,1) both'] },
  },
  /* ---- elements ---- */
  fire: {
    c: '#ff7a1a', d: '#ffd84d', light: ['#ea580c', '#f59e0b'], pad: [22, 9, 20], at: '14px 6px 2px',
    css: {
      '': 'border-radius:8px;background:linear-gradient(#2e1206,#150b08 60%)', '~': 'background:linear-gradient(#ffe8d3,#fff8f0)',
      ...Object.fromEntries((['a', 'b', 'c'] as const).map((k, i) => [k, `left:4px;right:4px;bottom:calc(100% - 3px);height:${[14, 11, 7][i] + 1}px;overflow:hidden;-webkit-mask:linear-gradient(90deg,#0000,#000 9px calc(100% - 9px),#0000)`])),
      ...Object.fromEntries((['a', 'b', 'c'] as const).map((k, i) => { const W = [64, 46, 34][i], H = [14, 11, 7][i]; const t = [[0, 13, 9], [11, 15, 13], [24, 12, 8], [34, 17, 13], [49, 15, 10]].map(([x, w, h]) => tongue(x * W / 64, w * W / 64, h * H / 14, H)).join(''); return [`${k}::before`, `left:0;width:calc(100% + ${W}px);bottom:0;height:100%;background:${u(W, H + 1, `<path d='${t}' fill='${['#d9340c', '#ff8a1f', '#ffe27a'][i]}'/>`)} 0 100%/${W}px ${H + 1}px repeat-x;transform-origin:50% 100%;transform:scaleY(${[.72, .66, .6][i]})`] })),
      d: `inset:0;border-radius:8px;box-shadow:0 0 0 0 #0000;border:2px solid #ff8a1f;border-color:#ffc14d #ff7a1a #b3310b;filter:drop-shadow(0 -1px 5px #ff6a0099)`, 'd~': 'filter:none',
      'd::before': 'left:0;right:0;bottom:100%;height:26px;background:radial-gradient(#ffe27a 45%,#0000 52%) 14% 90%/3px 3px,radial-gradient(#ffb347 45%,#0000 52%) 37% 60%/3px 3px,radial-gradient(#ffe27a 45%,#0000 52%) 58% 95%/2.500px 2.500px,radial-gradient(#ffb347 45%,#0000 52%) 81% 70%/3px 3px;background-repeat:no-repeat;opacity:0',
    },
    run: {
      'a::before': ['0%{transform:translateX(0) scaleY(0)}18%{transform:translateX(-10px) scaleY(1.05)}38%{transform:translateX(-22px) scaleY(.78)}58%{transform:translateX(-36px) scaleY(1)}78%{transform:translateX(-50px) scaleY(.8)}99.900%{transform:translateX(-64px) scaleY(.72)}', '2.5s linear both'],
      'b::before': ['0%{transform:translateX(-46px) scaleY(0)}22%{transform:translateX(-34px) scaleY(.98)}42%{transform:translateX(-26px) scaleY(.74)}66%{transform:translateX(-14px) scaleY(1)}84%{transform:translateX(-6px) scaleY(.72)}', '2.5s linear both'],
      'c::before': ['0%{transform:translateX(0) scaleY(0)}26%{transform:translateX(-10px) scaleY(1)}48%{transform:translateX(-18px) scaleY(.6)}72%{transform:translateX(-26px) scaleY(.95)}99.900%{transform:translateX(-34px) scaleY(.6)}', '2.5s linear both'],
      'd::before': ['0%{opacity:0;transform:translateY(8px)}25%{opacity:1}100%{opacity:0;transform:translateY(-16px)}', '1.25s ease-out .2s 2 both'],
    },
  },
  frost: {
    c: '#c9f1ff', d: '#4fb8ea', light: ['#0284c7', '#0369a1'], pad: [10, 18, 24], at: '2px 6px 10px',
    css: {
      '': 'border-radius:7px;background:linear-gradient(100deg,#17455c,#0d1a24 26%,#0d1a24 74%,#17455c)', '~': 'background:linear-gradient(100deg,#d6f1fd,#f6fcff 26%,#f6fcff 74%,#d6f1fd)',
      a: 'inset:0;z-index:1;border-radius:7px;border:1.500px solid;border-color:#eafaff #9edcf5 #62bfe8;box-shadow:inset 0 0 7px #8fdcff80,0 0 6px #4fb8ea66', 'a~': 'border-color:#38bdf8 #0ea5e9 #0284c7;box-shadow:none',
      b: `left:0;top:0;width:86px;height:34px;transform-origin:0 0;background:${u(86, 34, `<path d='${feather(0, 0, .03, 80)}${feather(0, 0, 1.54, 26)}' fill='none' stroke='#d8f5ff' stroke-width='1.100' stroke-linecap='round'/>`)} no-repeat;border-radius:7px 0 0;opacity:.62`,
      c: `right:0;bottom:0;width:86px;height:34px;transform-origin:100% 100%;background:${u(86, 34, `<path d='${feather(86, 34, Math.PI + .03, 80)}${feather(86, 34, Math.PI + .62, 30)}${feather(86, 34, Math.PI + 1.54, 28)}' fill='none' stroke='#d8f5ff' stroke-width='1.100' stroke-linecap='round'/>`)} no-repeat;border-radius:0 0 7px;opacity:.62`,
      'b~': 'filter:brightness(.62) saturate(3)', 'c~': 'filter:brightness(.62) saturate(3)',
      d: `left:8px;right:8px;top:calc(100% - 2px);height:11px;transform-origin:0 0;background:${u(74, 11, "<defs><linearGradient id='g' x2='0' y2='1'><stop stop-color='#eafaff'/><stop offset='1' stop-color='#4fb8ea'/></linearGradient></defs><path transform='translate(0 1)' d='M2 0h5L4.500 6ZM12 0h7l-3.500 9ZM25 0h4l-2 4ZM34 0h6l-3 7.500ZM47 0h4l-2 5ZM56 0h7l-3.500 8.500ZM68 0h4l-2 4.500Z' fill='url(%23g)'/>").replace('%2523', '%23')} 0 0/74px 11px round no-repeat`,
    },
    run: { a: ['0%{opacity:0}', '.8s ease both'], b: ['0%{transform:scale(0);opacity:1}70%{opacity:1}', `1.7s ${OUT} both`], c: ['0%{transform:scale(0);opacity:1}70%{opacity:1}', `1.7s ${OUT} .25s both`], d: ['0%{transform:scaleY(0)}', `1.5s ${OUT} .7s both`] },
  },
  aqua: {
    c: '#7ce8ff', d: '#0c7f9e', light: ['#0891b2', '#67e8f9'], pad: [9, 13, 20],
    css: {
      '': 'border-radius:16px;background:#081a22', '~': 'background:#f0fbff',
      a: 'inset:0;border-radius:16px;overflow:hidden',
      ...Object.fromEntries([['a::before', '#08394a', 13], ['a::after', '#0b6a86', 8]].map(([k, f, h]) => [k, `left:0;width:calc(100% + 80px);bottom:0;height:${h}px;background:${u(80, 14, `<path d='M0 3Q10 -1 20 3T40 3T60 3T80 3V14H0Z' fill='${f}'/>`)} 0 0/80px 14px repeat-x`])), 'a::before~': 'opacity:.25', 'a::after~': 'opacity:.3',
      b: 'inset:0;border-radius:16px;border:2px solid;border-color:#c4f6ff #5fd6f0 #2aa9c8;box-shadow:inset 0 2px 0 #ffffff30,0 0 6px #22b8da55', 'b~': 'border-color:#22d3ee #0891b2 #0e7490;box-shadow:none',
      c: 'left:0;right:0;bottom:4px;height:14px;background:radial-gradient(#0000 38%,#b9f3ff 42% 56%,#0000 62%) 12% 80%/6px 6px,radial-gradient(#0000 38%,#b9f3ff 42% 56%,#0000 62%) 43% 30%/4px 4px,radial-gradient(#0000 38%,#b9f3ff 42% 56%,#0000 62%) 71% 90%/7px 7px,radial-gradient(#0000 38%,#b9f3ff 42% 56%,#0000 62%) 92% 40%/5px 5px;background-repeat:no-repeat;opacity:.55',
      d: 'left:14px;top:3px;width:46px;height:3px;border-radius:3px;background:#ffffffb8', 'd::after': 'left:52px;width:7px;height:3px;border-radius:3px;background:#ffffffb8', 'd~': 'opacity:.9',
    },
    run: {
      'a::before': ['0%{transform:translate(0,14px)}35%{transform:translate(-30px,-5px)}99.900%{transform:translate(-80px,0)}', '2.5s ease-out both'], 'a::after': ['0%{transform:translate(-80px,12px)}45%{transform:translate(-40px,-4px)}', '2.5s ease-out both'],
      c: ['0%{transform:translateY(12px);opacity:0}35%{opacity:.5}80%{opacity:.4;transform:translateY(-12px)}81%{opacity:0;transform:none}', '2.2s ease-out .2s both'],
    },
  },
  bloom: {
    c: '#ff9ec4', d: '#5fbf6a', pad: [14, 14, 30], at: '5px 9px',
    css: {
      '': 'border-radius:8px;background:#101a13', '~': 'background:#f6fcf4',
      a: `inset:-6px;border:12px solid #0000;border-image:${u(84, 48, "<g fill='none' stroke='#4e9e58' stroke-width='1.800' stroke-linecap='round'><path d='M6 12Q6 6 12 6Q22 2 32 6T52 6T72 6Q78 6 78 12Q82 18 78 24T78 36Q78 42 72 42Q62 46 52 42T32 42T12 42Q6 42 6 36Q2 30 6 24T6 12'/></g><g fill='#79cf80'><path d='M22 5q1-4 6-4q0 5-6 4ZM42 7q1 4 6 4q0-5-6-4ZM62 5q1-4 6-4q0 5-6 4ZM22 43q1 4 6 4q0-5-6-4ZM42 41q1-4 6-4q0 5-6 4ZM62 43q1 4 6 4q0-5-6-4Z'/></g>")} 12/12px round`, 'a~': 'filter:saturate(1.300) brightness(.8)',
      b: `left:-10px;top:-11px;width:26px;height:26px;background:${u(28, 28, "<path d='M14 14Q23 9 27 13Q21 19 14 14Z' fill='#4e9e58'/>" + flower(13, 13, 10, '#ff9ec4', '#ffd76a'))} 0 0/100%`,
      c: `right:-9px;bottom:-8px;width:26px;height:26px;background:${u(28, 28, "<path d='M14 14Q4 16 1 10Q9 7 14 14Z' fill='#4e9e58'/>" + flower(14, 14, 10, '#ffd1a1', '#e2574c'))} 0 0/100%`,
      d: `right:-1px;top:-8px;width:15px;height:15px;background:${u(28, 28, flower(14, 14, 12, '#c9b6ff', '#ffe08a'))} 0 0/100%`, 'd::after': `right:26px;top:1px;width:11px;height:11px;background:${u(28, 28, flower(14, 14, 12, '#ff9ec4', '#ffd76a'))} 0 0/100%`,
    },
    run: { a: ['0%{clip-path:inset(0 100% 0 0)}100%{clip-path:inset(0)}', '1.3s cubic-bezier(.4,.1,.3,1) both'], b: ['0%{transform:scale(0) rotate(-120deg)}', `1s ${OUT} .1s both`], c: ['0%{transform:scale(0) rotate(120deg)}', `1s ${OUT} 1.1s both`], d: ['0%{transform:scale(0) rotate(90deg)}', `.9s ${OUT} .9s both`] },
  },
  /* ---- treasure ---- */
  gilded: {
    c: '#f5cf6b', d: '#a06a14', pad: [13, 13, 24], at: '3px 5px',
    css: (() => {
      const curl = "<path id='q' d='M2 22V8Q2 2 8 2H22M5.500 22V13Q5.500 5.500 13 5.500H22M5.500 13Q11 13 11 9.500Q11 7 8.800 7Q7.200 7 7.200 8.600M13 5.500Q13 11 9.500 11' fill='none'/>"
      const art = (s: string) => u(60, 60, `<defs><linearGradient id='g' x2='0' y2='1'><stop stop-color='#fff3c4'/><stop offset='.35' stop-color='#f0c04f'/><stop offset='.7' stop-color='#b47a1c'/><stop offset='1' stop-color='#f3d27a'/></linearGradient></defs><g stroke='${s}' stroke-width='1.500' stroke-linecap='round'>${curl}<g transform='matrix(-1 0 0 1 60 0)'>${curl.replace(" id='q'", '')}</g><g transform='matrix(1 0 0 -1 0 60)'>${curl.replace(" id='q'", '')}</g><g transform='matrix(-1 0 0 -1 60 60)'>${curl.replace(" id='q'", '')}</g><path d='M22 2H38M22 5.500H38M22 58H38M22 54.500H38M2 22V38M5.500 22V38M58 22V38M54.500 22V38' fill='none'/></g>`)
      const gem = (c1: string, c2: string, c3: string) => u(20, 14, `<path d='M10 .5L19 7L10 13.500L1 7Z' fill='#7a4d0e'/><path d='M10 2L17 7L10 12L3 7Z' fill='${c1}'/><path d='M10 2L17 7H10Z' fill='${c2}'/><path d='M10 2L3 7H10Z' fill='${c3}'/>`)
      return {
        '': 'border-radius:7px;background:linear-gradient(#241a0b,#14100a 40%,#1d1509)', '~': 'background:linear-gradient(#fffaea,#fff3d2)',
        a: `inset:0;background:linear-gradient(#fff0b8,#eebb48 28%,#a86f18 58%,#f0cb70 86%,#c28a2a);-webkit-mask-box-image:${art('#fff')} 22/18px stretch;`, 'a~': 'filter:brightness(.72) saturate(1.300)',
        b: `inset:0;overflow:hidden;-webkit-mask-box-image:${art('#fff')} 22/18px stretch`,
        'b::before': 'top:-10px;bottom:-10px;left:-90px;width:90px;background:linear-gradient(90deg,#fff0,#fffef0 50%,#fff0);transform:skewX(-24deg)',
        c: `left:calc(50% - 10px);top:-4px;width:20px;height:14px;background:${gem('#c81e4a', '#ff6b8f', '#ffb3c6')}`,
        d: `left:calc(50% - 10px);bottom:-4px;width:20px;height:14px;background:${gem('#c81e4a', '#ff6b8f', '#ffb3c6')}`,
        'c::after': 'left:-5px;top:-8px;width:30px;height:30px;background:radial-gradient(closest-side,#fff,#ff9bb566 30%,#0000);opacity:0',
      }
    })(),
    run: { a: ['0%{opacity:0;transform:scale(1.03,1.2)}', `.6s ${OUT} both`], 'b::before': ['0%{transform:translateX(0) skewX(-24deg)}100%{transform:translateX(520px) skewX(-24deg)}', '1.300s cubic-bezier(.45,0,.4,1) .35s both'], 'c::after': ['0%{opacity:0;transform:scale(.2)}40%{opacity:1;transform:scale(1.200)}100%{opacity:0;transform:scale(.8)}', '.9s ease-out .85s both'] },
  },
  rune: {
    c: '#7cf5d6', d: '#1fae8e', light: ['#0f766e', '#0f766e'], tint: 1, pad: [10, 10, 82],
    css: (() => {
      // Made-up marks, not letters from any real alphabet.
      const marks = u(60, 18, "<g fill='none' stroke='#fff' stroke-width='1.700' stroke-linecap='round' stroke-linejoin='round'><path d='M13.500 4A6.200 6.200 0 1 0 13.500 14M11 9h.01'/><path d='M23.500 5q3-3 6.500 0t6.500 0M23.500 9.500q3-3 6.500 0t6.500 0M30 14h.01'/><path d='M45 15V3h11.500v9h-7V7.500h3'/></g>")
      return {
        '': `border-radius:5px;background:${u(90, 40, "<path d='M0 9l14 3 9-5 17 6 12-4M50 40l6-12 14-3 20 5M8 40l4-9-6-7' fill='none' stroke='#000' stroke-opacity='.35'/><path d='M0 10l14 3 9-5 17 6 12-4M51 40l6-12 14-3 20 5' fill='none' stroke='#fff' stroke-opacity='.05'/>")},linear-gradient(#2d3036,#202227)`, '~': 'background:linear-gradient(#f1f1ee,#dfdfd9)',
        a: 'inset:0;border-radius:5px;border:2px solid;border-color:#7a808c #4a4f59 #33373f #5a606c;box-shadow:inset 0 0 0 1px #0007', 'a~': 'border-color:#c9c9c2 #a3a39b #85857d #b5b5ad;box-shadow:none',
        b: 'right:9px;top:calc(50% - 11px);width:66px;height:22px;border-radius:4px;background:#121317;box-shadow:inset 0 1px 3px #000,0 1px 0 #ffffff14', 'b~': 'background:#cfcfc8;box-shadow:inset 0 1px 2px #0003',
        'b::before': `left:3px;top:2px;width:60px;height:18px;background:#4a4f59;-webkit-mask:${marks}`, 'b::before~': 'background:#9c9c94',
        c: 'right:9px;top:calc(50% - 11px);width:66px;height:22px;filter:drop-shadow(0 0 2px var(--c)) drop-shadow(0 0 6px var(--d))', 'c~': 'filter:none',
        'c::before': `left:3px;top:2px;width:60px;height:18px;background:var(--c);-webkit-mask:${marks}`,
        d: `inset:3px;border-radius:3px;background:linear-gradient(90deg,#0000 35%,var(--c));${ring(1)};opacity:.75`,
      }
    })(),
    run: { 'c::before': ['0%{clip-path:inset(0 100% 0 0)}25%,38%{clip-path:inset(0 66% 0 0)}55%,68%{clip-path:inset(0 33% 0 0)}100%{clip-path:inset(0)}', '1.500s ease-in-out .1s both'], c: ['0%{opacity:.5}70%{opacity:1;transform:none}80%{opacity:1;transform:scale(1.080)}', '2.200s ease both'], d: ['0%,55%{opacity:0}75%{opacity:1}', '2.400s ease both'] },
  },
  holo: {
    c: '#e8ecff', d: '#9fb4ff', light: ['#64748b', '#64748b'], pad: [10, 10, 54],
    css: {
      '': 'border-radius:9px;overflow:hidden;background:#14151b', '~': 'background:#fbfbff',
      // Foil: hatched facets that each catch a different colour as the light passes.
      a: `inset:0;background:linear-gradient(105deg,#ff7a9a,#ffc46b 14%,#e9ff8a 26%,#6bf2b0 40%,#5cc9ff 54%,#a58bff 68%,#ff8ae0 82%,#ffb06b);-webkit-mask:${u(18, 16, "<path d='M0 0h9L4.500 8ZM9 16h9L13.500 8Z' fill='#fff' opacity='.5'/><path d='M9 0h9L13.500 8ZM0 16h9L4.500 8Z' fill='#fff' opacity='.2'/>")};opacity:.34`, 'a~': 'opacity:.42',
      b: 'inset:0;overflow:hidden', 'b::before': 'top:-10px;bottom:-10px;left:-150px;width:150px;background:linear-gradient(100deg,#fff0,#ff9ad214 22%,#fff6b01a 40%,#9dffe021 52%,#8fc4ff1c 66%,#fff0)',
      c: `inset:0;border-radius:9px;background:linear-gradient(105deg,#f4f6ff,#b9c2de 18%,#ffd9ec 34%,#cfd8ff 48%,#d3fff0 62%,#a9b2cc 80%,#fff);${ring(2.5)}`, 'c~': 'filter:brightness(.72)',
      d: `right:13px;top:calc(50% - 11px);width:22px;height:22px;background:conic-gradient(#ff9ab5,#ffe08a,#9dffc4,#8fd0ff,#c3a8ff,#ff9ab5);-webkit-mask:${u(22, 22, `<path fill-rule='evenodd' d='${Array.from({ length: 32 }, (_, i) => `${i ? 'L' : 'M'}${(11 + (i % 2 ? 9.3 : 11) * Math.cos(i * Math.PI / 16)).toFixed(1)} ${(11 + (i % 2 ? 9.3 : 11) * Math.sin(i * Math.PI / 16)).toFixed(1)}`).join('')}ZM11 4.500L12.700 9.300L17.500 11L12.700 12.700L11 17.500L9.300 12.700L4.500 11L9.300 9.300Z' fill='#fff'/>`)}`, 'd~': 'filter:brightness(.75)',
    },
    run: { 'b::before': ['0%{transform:none}100%{transform:translateX(640px)}', '1.900s cubic-bezier(.4,0,.4,1) both'], d: ['0%{transform:rotate(-180deg)}', `2.200s ${OUT} both`], a: ['0%{opacity:.12}50%{opacity:.34}', '2s ease both'] },
  },
  /* ---- paper ---- */
  ink: {
    c: '#ffd12e', d: '#ff4b3e', light: ['#f5b800', '#e23b2e'], tint: 1, pad: [11, 11, 60], at: '2px 5px',
    css: {
      '': 'background:#101014;border-radius:3px', '~': 'background:#fffdf5',
      a: `inset:2px;background:radial-gradient(circle,var(--c) 34%,#0000 39%) 0 0/6px 6px,radial-gradient(circle,var(--c) 34%,#0000 39%) 3px 3px/6px 6px;-webkit-mask:linear-gradient(100deg,#0000 74%,#0006 84%,#000)`,
      b: `right:-1px;top:calc(50% - 21px);width:48px;height:42px;background:${u(48, 42, "<path d='M24 1l4 9 9-6-1 10 11-1-7 8 7 7-10 0 2 10-9-5-5 8-5-8-9 5 1-10-10 0 7-7-7-8 11 1-1-10 9 6Z' fill='#fff' stroke='#0b0b0f' stroke-width='2.500' stroke-linejoin='round'/>")}`,
      'b::after': `left:17px;top:11px;width:14px;height:20px;background:var(--d);-webkit-mask:${u(14, 20, "<path d='M9 0L1 11h5L4 20l9-12H8Z' fill='#fff'/>")}`,
      c: `inset:0;border:7px solid #0000;border-image:${u(80, 44, "<path d='M3 5Q20 2 40 3.500T77 3Q79 14 77.500 22T77 41Q60 42.500 40 41T3 41.500Q1.500 30 3 22T3 5Z' fill='none' stroke='#f7f3e8' stroke-width='3'/><path d='M6.500 7.500Q30 6 73.500 6.800M74 37.500Q40 38.800 7 37.800' fill='none' stroke='#f7f3e8' stroke-width='.9'/>")} 7/7px stretch`, 'c~': 'filter:invert(.93)',
      d: `left:-2px;top:50%;width:30px;height:2px;border-radius:2px;background:#f7f3e8;box-shadow:-6px -9px #f7f3e8,-4px 9px #f7f3e8;opacity:0`,
    },
    run: { c: ['0%{transform:scale(1.050,1.350) rotate(-1.200deg)}55%{transform:scale(.99,.95)}', '.45s cubic-bezier(.3,.7,.3,1) both'], b: ['0%,30%{transform:scale(0) rotate(-40deg)}62%{transform:scale(1.250) rotate(9deg)}', '.8s cubic-bezier(.3,.7,.3,1) both'], a: ['0%{transform:translateX(40px);opacity:0}', `.9s ${OUT} .15s both`], d: ['0%{opacity:1;transform:translateX(150px)}100%{opacity:0;transform:translateX(-14px)}', '.4s ease-out both'] },
  },
  ticket: {
    c: '#f0a83a', d: '#b86a12', light: ['#d97706', '#b45309'], tint: 1, pad: [11, 11, 74], at: '2px 5px',
    css: (() => {
      // The scalloped edge and the tear line are cut out, so chat shows through.
      const cut = '-webkit-mask:radial-gradient(circle at 50% 0,#0000 2.600px,#000 3px) 0 0/9px 51% round no-repeat,radial-gradient(circle at 50% 100%,#0000 2.600px,#000 3px) 0 100%/9px 51% round no-repeat'
      return {
        '': 'border-radius:0',
        a: `left:0;right:54px;top:0;bottom:0;background:linear-gradient(#0000 5px,${mix('var(--c)', 80)} 5px 6px,#0000 6px calc(100% - 6px),${mix('var(--c)', 80)} calc(100% - 6px) calc(100% - 5px),#0000 0),${mix('var(--c)', 22, '#17130d')};${cut}`, 'a~': `background:${mix('var(--c)', 16, '#fff')}`,
        b: `right:0;width:52px;top:0;bottom:0;transform-origin:0 100%;background:linear-gradient(${mix('var(--c)', 96, '#fff')},var(--c));${cut}`,
        'b::before': 'left:16px;top:calc(50% - 10px);width:20px;height:20px;background:#3b2204;clip-path:polygon(50% 0,62% 35%,98% 36%,69% 58%,80% 94%,50% 73%,20% 94%,31% 58%,2% 36%,38% 35%)', 'b::after': 'left:5px;top:6px;bottom:6px;width:1.500px;background:repeating-linear-gradient(#3b220499 0 3px,#0000 3px 6px)',
        c: `right:53px;top:3px;bottom:3px;width:1.500px;background:repeating-linear-gradient(var(--c) 0 3px,#0000 3px 6px)`,
      }
    })(),
    run: { a: ['0%{transform:translateX(-14px);opacity:0}', `.5s ${OUT} both`], b: ['0%{transform:translateX(-10px)}28%{transform:none}48%,66%{transform:translate(5px,-1px) rotate(9deg)}', '1.700s cubic-bezier(.35,.1,.25,1) both'], c: ['0%{opacity:0}', '.5s ease .3s both'] },
  },
  signal: {
    c: '#b9a5ff', d: '#7ee7c7', light: ['#7c3aed', '#0d9488'], tint: 1, pad: [24, 9, 20], at: '16px 6px 2px',
    css: (() => {
      const peaks = 'M0 15H26L31 11L36 15H58L64 4L71 15H92L97 9L102 15H132L139 1L147 15H168L173 11L178 15H210'
      return {
        '': `border-radius:9px;background:linear-gradient(${mix('var(--c)', 16)},#0000 70%),#101017`, '~': `background:linear-gradient(${mix('var(--c)', 12)},#0000 70%),#fff`,
        a: `inset:0;border:2px solid var(--c);border-radius:9px;clip-path:polygon(0 0,24px 0,24px 4px,234px 4px,234px 0,100% 0,100% 100%,0 100%)`,
        b: `left:24px;bottom:calc(100% - 2px);width:210px;height:16px;overflow:hidden;filter:drop-shadow(0 0 4px ${mix('var(--c)', 70)})`, 'b~': 'filter:none',
        'b::before': `inset:0;background:var(--c);-webkit-mask:${u(210, 16, `<path d='${peaks}' fill='none' stroke='#fff' stroke-width='2' stroke-linejoin='round'/>`)}`,
        c: `left:24px;bottom:calc(100% - 2px);width:210px;height:16px;background:linear-gradient(${mix('var(--c)', 55)},#0000);clip-path:path('${peaks}V16H0Z')`,
        d: `left:24px;bottom:calc(100% - 2px);width:210px;height:16px`,
        'd::before': `width:9px;height:9px;border-radius:50%;background:radial-gradient(#fff 30%,var(--d) 60%);box-shadow:0 0 8px var(--d);offset-path:path('${peaks}');offset-rotate:0deg;opacity:0`,
      }
    })(),
    run: { b: ['0%{clip-path:inset(-10px 100% 0 0)}100%{clip-path:inset(-10px 0 0 0)}', '1.700s cubic-bezier(.45,.05,.5,1) both'], c: ['0%,55%{opacity:0}', '2.300s ease both'], 'd::before': ['0%{offset-distance:0%;opacity:1}94%{opacity:1}100%{offset-distance:100%;opacity:0}', '1.700s cubic-bezier(.45,.05,.5,1) both'] },
  },
}
/** Frames that take the message's colour word. */
const TINTED = CHAT_EFFECT_FRAMES.filter(name => FRAMES[name].tint)

/** The colour that goes with each colour word on a two-colour frame: [dark, light]. */
const PAIR: Record<string, [string, string, string, string]> = {
  gold: ['#ffc933', '#ff7a45', '#b45309', '#c2410c'], red: ['#ff5a5f', '#ffb25a', '#dc2626', '#c2410c'], green: ['#4ade80', '#c6f55a', '#15803d', '#4d7c0f'], cyan: ['#22d3ee', '#7c8cff', '#0e7490', '#4338ca'],
  violet: ['#a78bfa', '#ff7ad9', '#7c3aed', '#be185d'], white: ['#f4f4f8', '#8fd3ff', '#52525b', '#0369a1'], glow: ['#fbbf24', '#fff1b8', '#a16207', '#a16207'], neon: ['#ff4fd8', '#38e4ff', '#be185d', '#0891b2'],
}

export function chatFramesCss(): string {
  const light = 'html.tw-root--theme-light '
  let css = '[data-sp-fx-a]{position:relative!important;isolation:isolate;padding-block:9px!important}'
    + '.sp-fr{position:absolute;inset:2px 6px;z-index:-1;pointer-events:none;contain:layout style}.sp-fr i,.sp-fr i::before,.sp-fr i::after{position:absolute;box-sizing:border-box;pointer-events:none}'
  for (const [name, f] of Object.entries(FRAMES)) {
    const line = `[data-sp-fx-a="${name}"]`
    css += `${line}{--c:${f.c};--d:${f.d}${f.pad ? `;padding-block:${f.pad[0]}px ${f.pad[1]}px!important;padding-right:min(${f.pad[2]}px,42%)!important` : ''}}`
    if (f.light) css += `${light}${line}{--c:${f.light[0]};--d:${f.light[1]}}`
    if (f.at) css += `${line}>.sp-fr{inset:${f.at}}`
    for (const [key, rule] of Object.entries(f.css)) {
      const lit = key.endsWith('~'), k = lit ? key.slice(0, -1) : key, [part, pseudo] = k.split('::')
      css += `${lit ? light : ''}${line}>.sp-fr${part ? `>.${part}` : ''}${pseudo ? `::${pseudo}` : ''}{${pseudo && !lit ? 'content:"";' : ''}${rule}}`
    }
    for (const p of ['a', 'b']) for (const [key, [frames, timing]] of Object.entries(f.run)) {
      const [part, pseudo] = key.split('::'), id = `sp-f-${name}-${part}${pseudo ? pseudo[0] : ''}-${p}`
      css += `${line}[data-sp-fx-p="${p}"]>.sp-fr>.${part}${pseudo ? `::${pseudo}` : ''}{animation:${id} ${timing}}@keyframes ${id}{${frames}}`
    }
  }
  const tints = TINTED.map(n => `[data-sp-fx-a="${n}"]`).join()
  for (const [c, [a, b, la, lb]] of Object.entries(PAIR)) css += `[data-sp-fx-c="${c}"]:is(${tints}){--c:${a};--d:${b}}${light}[data-sp-fx-c="${c}"]:is(${tints}){--c:${la};--d:${lb}}`
  // Word colours one step stronger inside a frame, where the plate is a little off the chat's own background.
  for (const [c, dark, lit] of [['red', '#ff9b9b', '#991b1b'], ['gold', '#fbd338', '#784a04'], ['green', '', '#14532d'], ['cyan', '', '#155468'], ['glow', '', '#73350a'], ['neon', '', '#93164a'], ['violet', '#d0c4ff', '#4c1d95']]) css += `${dark ? `[data-sp-fx-a][data-sp-fx-c="${c}"] .sp-fx{color:${dark}}` : ''}${light}[data-sp-fx-a][data-sp-fx-c="${c}"] .sp-fx{color:${lit}}`
  return glowCss() + css + '@media (prefers-reduced-motion:reduce){.sp-fr i,.sp-fr i::before,.sp-fr i::after{animation:none!important}}'
}

/** The two glowing borders are shared by the picker, Settings and chat. */
function glowCss(): string {
  let css = 'html:not(.tw-root--theme-light) [data-sp-fx-c="glow"] .sp-fx{text-shadow:0 0 8px rgba(251,191,36,.42),0 0 2px rgba(251,191,36,.3)}'
  // neon: a tube round the whole message (its text and emotes) and tube-white letters strike on, a light runs along it once, then it rests lit. Light chat: a darker tube and run, no glow.
  const neon = '[data-sp-fx-t]'
  css += `${neon}{--sp-nt:0 0 2px #fff,0 0 7px #ff4fd8,0 0 16px #ff4fd899;--sp-nl:inset 0 0 0 1.5px #ff7ae2,0 0 9px #ff4fd873,inset 0 0 9px #ff4fd838;--sp-nr:inset 0 0 0 1.5px #ff7ae2b3,0 0 6px #ff4fd84d,inset 0 0 6px #ff4fd826;padding:1px 6px;margin:0 -2px;border-radius:7px;-webkit-box-decoration-break:clone;box-decoration-break:clone;text-shadow:var(--sp-nt);background:linear-gradient(100deg,#0000 30%,var(--sp-ns,#ffffff52) 50%,#0000 70%) 160% 0/240% 100% no-repeat,#ff4fd80f;box-shadow:var(--sp-nr)}`
    + `html.tw-root--theme-light ${neon}{--sp-nt:none;--sp-ns:#db27773d;--sp-nl:inset 0 0 0 1.5px #db2777;--sp-nr:inset 0 0 0 1.5px #db2777b3}`
  for (const phase of ['a', 'b']) {
    css += `[data-sp-fx-p="${phase}"] ${neon}{animation:sp-fx-ns-${phase} .9s linear both,sp-fx-nr-${phase} 1.1s cubic-bezier(.4,0,.2,1) .9s both,sp-fx-nd-${phase} .8s ease 2.1s forwards}`
      + `@keyframes sp-fx-ns-${phase}{0%,14%{opacity:.3;box-shadow:none;text-shadow:none}8%,26%,40%,to{opacity:1;box-shadow:var(--sp-nl);text-shadow:var(--sp-nt)}31%{opacity:.6}}@keyframes sp-fx-nr-${phase}{to{background-position:-60% 0,0 0}}@keyframes sp-fx-nd-${phase}{from{box-shadow:var(--sp-nl)}to{box-shadow:var(--sp-nr)}}`
  }
  return css
}

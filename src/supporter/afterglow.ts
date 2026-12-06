import type { AfterglowApi, AfterglowOptions } from '../shared/afterglowContract.ts'

/**
 * Afterglow, the Supporter header look: a thin line of light along the foot of
 * the panel header. When chat spikes, a pulse rolls in from the right edge
 * (now), raises a curtain of light behind the title and leaves a fading trail.
 *
 * One WebGL2 draw a frame, nothing fetched. It redraws at about 30 fps while
 * chat is quiet (a timer waits out each 32 ms slot, so it does not wake every
 * display frame) and every frame while a pulse travels, and stops while the
 * header is off screen or the tab is hidden. The shaders compile after the
 * panel's first paint, without blocking where the browser allows it
 * (KHR_parallel_shader_compile), so the glow may start about a fifth of a second late. Reduced motion keeps the line
 * still and shows a spike as a brief brightening instead of a travelling wave.
 * With `still`, the resting line does not move at all and only a spike does.
 *
 * It only draws: the rate and spikes come from the panel's own live numbers,
 * and nothing here can change them.
 */
const VS = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`

const FS = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform float u_t, u_level, u_age, u_int, u_k, u_y0, u_reduce;
uniform vec3 u_col, u_hot;
out vec4 o;
float g(float u, float s) { return exp(-u * u / (2.0 * s * s)); }
float env() { return u_age < 0.0 ? 0.0 : exp(-u_age * 0.75); }
float pulse() { return u_age < 0.0 ? 0.0 : exp(-u_age * 0.3); }
float front() { float a = clamp(u_age / 2.2, 0.0, 1.0); return 1.06 - 1.2 * (1.0 - (1.0 - a) * (1.0 - a)); }
float curve(float x, float wx, float e) {
  float dx = (x - wx * u_res.x) / u_k;
  float amp = u_res.y * 0.3 * e * (1.0 - u_reduce);
  float blip = amp * (-0.22 * g(dx + 9.0, 3.5) + g(dx, 2.6) - 0.5 * g(dx - 6.5, 3.2) + 0.16 * g(dx - 20.0, 7.0));
  float amb = (1.0 - u_reduce) * u_k * (0.5 + 2.0 * u_level) * sin(x / u_k * 0.045 - u_t * 1.7) * sin(x / u_k * 0.011 + u_t * 0.6);
  return u_y0 + blip + amb;
}
void main() {
  vec2 p = gl_FragCoord.xy;
  float e = env(), eb = pulse(), wx = front(), x = p.x / u_res.x;
  float y = curve(p.x, wx, eb);
  float slope = 0.5 * (curve(p.x + 1.0, wx, eb) - curve(p.x - 1.0, wx, eb));
  float d = abs(p.y - y) / sqrt(1.0 + slope * slope);
  float core = g(d, 0.65 * u_k);
  float bloom = 0.32 * exp(-d / (5.0 * u_k)) + 0.12 * exp(-d / (16.0 * u_k));
  float glint = pow(0.5 + 0.5 * sin(p.x / u_k * 0.021 - u_t * 0.8), 10.0) * (1.0 - u_reduce);
  float rest = 0.42 + 0.3 * u_level + 0.35 * glint;
  float trail = smoothstep(wx - 0.004, wx + 0.02, x) * exp(-(x - wx) * 3.2) * e;
  float band = g((x - wx) * u_res.x / u_k, 13.0) * eb * (1.0 - u_reduce);
  float up = p.y - y;
  float curtain = band * (up > 0.0 ? exp(-up / (u_res.y * 0.5)) : exp(up / (3.0 * u_k)));
  float flash = u_reduce * e;
  float lum = (core + bloom) * (rest + 1.6 * trail + 1.4 * flash + 2.2 * band) + 0.55 * curtain;
  float heat = clamp(core * (1.5 * band + flash) + 0.8 * curtain, 0.0, 1.0);
  float a = clamp(lum * u_int, 0.0, 1.0);
  a = clamp(a + (fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 0.0, 1.0);
  o = vec4(mix(u_col, u_hot, heat) * a, a);
}`

/** KHR_parallel_shader_compile's query: true once the program's compile and link are done. */
const COMPLETION_STATUS_KHR = 0x91B1
/** How often to ask whether the compile is done. The query can wait on a compile in progress, so it is not asked every frame. */
const SETTLE_POLL_MS = 50
/** The first look. Asked at 50 ms on a live panel, the query held the page about 60 ms while the
 *  compile finished behind the wallpaper's first read; by 200 ms it is done and answers at once. */
const FIRST_POLL_MS = 200

const UNIFORMS = ['u_res', 'u_t', 'u_level', 'u_age', 'u_int', 'u_k', 'u_y0', 'u_reduce', 'u_col', 'u_hot'] as const
type Uniform = typeof UNIFORMS[number]

/** A #rrggbb or rgb() colour as 0-1 channels; anything else reads as the accent. */
export function rgb(color: string): [number, number, number] {
  const parts = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(color)
  if (parts) return [Number(parts[1]) / 255, Number(parts[2]) / 255, Number(parts[3]) / 255]
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(color) ? color.slice(1) : 'a78bfa', 16)
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]
}
/** Where the pulse is at a given age in seconds (0 = left edge, 1 = right), the curve the shader uses. */
export const frontAt = (age: number) => 1.06 - 1.2 * (1 - (1 - Math.min(1, Math.max(0, age / 2.2))) ** 2)
export const strengthAt = (age: number) => (age < 0 ? 0 : Math.exp(-age * 0.3))
/** Chat messages per minute → the line's resting energy, 0 to 1. */
export const levelFor = (perMinute: number) => Math.min(1, Math.log1p(Math.max(0, perMinute)) / Math.log1p(400))

export function createAfterglow(canvas: HTMLCanvasElement, opts: AfterglowOptions = {}): AfterglowApi | null {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const still = () => reduce.matches
  let col = rgb(opts.color ?? '#a78bfa')
  let hot = rgb(opts.hot ?? '#ede9fe')
  let intensity = opts.intensity ?? 1
  let prog: WebGLProgram | null = null
  let buf: WebGLBuffer | null = null
  const loc = {} as Record<Uniform, WebGLUniformLocation | null>
  let raf = 0
  // The quiet-time wait for the next 32 ms slot, and the deferred start.
  let timer = 0
  let startRaf = 0
  let startTimer = 0
  let started = false
  let visible = true
  let lost = false
  let clock = 0
  let last = 0
  let lastDraw = 0
  let level = 0.25
  let target = 0.25
  let spikeT = -1e9
  // The title's span across the canvas (0 to 1), measured again after a resize.
  let titleSpan: [number, number] | null = null
  let lit = false
  const resize = opts.title && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { titleSpan = null }) : null
  if (opts.title) { resize?.observe(canvas); resize?.observe(opts.title) }

  function glint(x: number, strength: number): void {
    const title = opts.title
    if (!title || (!lit && x < 0)) return
    if (!titleSpan) {
      const box = canvas.getBoundingClientRect()
      const text = title.getBoundingClientRect()
      titleSpan = box.width ? [(text.left - box.left) / box.width, (text.right - box.left) / box.width] : [0, 0]
    }
    const half = Math.max(0.05, (titleSpan[1] - titleSpan[0]) / 2)
    const d = x < 0 ? 9 : (x - (titleSpan[0] + half)) / (half + 0.08)
    const v = strength * Math.exp(-d * d)
    lit = v > 0.02
    title.style.filter = lit ? `brightness(${(1 + 0.8 * v).toFixed(3)}) drop-shadow(0 0 ${(6 * v).toFixed(1)}px rgb(${hot.map(c => Math.round(c * 255)).join(' ')}))` : ''
  }

  function shader(type: number, source: string): WebGLShader {
    const s = gl!.createShader(type)!
    gl!.shaderSource(s, source)
    gl!.compileShader(s)
    return s
  }
  // Starts the compile and link; nothing here waits for them.
  function build(): void {
    const g = gl!
    prog = g.createProgram()!
    g.attachShader(prog, shader(g.VERTEX_SHADER, VS))
    g.attachShader(prog, shader(g.FRAGMENT_SHADER, FS))
    g.linkProgram(prog)
  }
  // Once linked (a shader that failed to compile fails the link too).
  function finish(): void {
    const g = gl!
    if (!g.getProgramParameter(prog!, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog!) ?? 'link')
    g.useProgram(prog)
    for (const name of UNIFORMS) loc[name] = g.getUniformLocation(prog!, name)
    buf = g.createBuffer()
    g.bindBuffer(g.ARRAY_BUFFER, buf)
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW)
    g.enableVertexAttribArray(0)
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0)
    g.disable(g.BLEND)
  }
  function init(): void { build(); finish() }
  function size(): void {
    const g = gl!
    const k = Math.min(devicePixelRatio || 1, 2)
    const w = Math.max(1, Math.round(canvas.clientWidth * k))
    const h = Math.max(1, Math.round(canvas.clientHeight * k))
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    g.viewport(0, 0, w, h)
    g.uniform2f(loc.u_res, w, h)
    g.uniform1f(loc.u_k, k)
    g.uniform1f(loc.u_y0, (opts.lineFromBottom ?? 6) * k)
  }
  const age = (now: number) => (now - spikeT) / 1000
  const busy = (now: number) => age(now) < 6
  function draw(now: number): void {
    const g = gl!
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    level += (target - level) * (1 - Math.exp(-dt / 1.2))
    if (!still() && (!opts.still || busy(now))) clock += dt * (0.5 + 1.4 * level)
    const a = age(now)
    size()
    g.uniform1f(loc.u_t, clock)
    g.uniform1f(loc.u_level, level)
    g.uniform1f(loc.u_age, a < 0 || a > 8 ? -1 : a)
    g.uniform1f(loc.u_int, intensity)
    g.uniform1f(loc.u_reduce, still() ? 1 : 0)
    g.uniform3fv(loc.u_col, col)
    g.uniform3fv(loc.u_hot, hot)
    g.clearColor(0, 0, 0, 0)
    g.clear(g.COLOR_BUFFER_BIT)
    g.drawArrays(g.TRIANGLES, 0, 3)
    const travelling = a >= 0 && a < 2.3
    const x = !still() && travelling ? frontAt(a) : -1
    glint(x, travelling ? strengthAt(a) : 0)
    opts.onFront?.(x, travelling ? strengthAt(a) : 0)
    lastDraw = now
  }
  function loop(now: number): void {
    raf = 0
    if (lost) return
    if (busy(now) || now - lastDraw > 32) draw(now)
    if (visible && !document.hidden && (!still() && !opts.still || busy(now))) next(now)
    else last = 0
  }
  // Every frame while a pulse travels; while quiet, a timer waits out the 32 ms slot and then takes one frame.
  function next(now: number): void {
    // 33, so the frame the timer takes is past the 32 ms slot and draws.
    const wait = busy(now) ? 0 : 33 - (now - lastDraw)
    if (wait <= 0) { raf = requestAnimationFrame(loop); return }
    timer = window.setTimeout(() => { timer = 0; if (!lost) raf = requestAnimationFrame(loop) }, wait)
  }
  function kick(): void {
    if (!started || raf || lost) return
    if (timer) { clearTimeout(timer); timer = 0 }
    raf = requestAnimationFrame(loop)
  }
  function release(): void {
    if (buf) gl!.deleteBuffer(buf)
    if (prog) gl!.deleteProgram(prog)
    buf = null
    prog = null
  }

  function unavailable(): void {
    release()
    lost = true
    opts.onUnavailable?.()
  }
  // After the panel's first paint (one frame, then a task), so compiling never holds that paint.
  function start(): void {
    if (lost) return
    try { build() } catch { unavailable(); return }
    const parallel = !!gl!.getExtension('KHR_parallel_shader_compile')
    const settle = () => {
      startTimer = 0
      if (lost) return
      if (parallel && !gl!.getProgramParameter(prog!, COMPLETION_STATUS_KHR)) { startTimer = window.setTimeout(settle, SETTLE_POLL_MS); return }
      try { finish() } catch { unavailable(); return }
      started = true
      kick()
    }
    // Asking too soon waits on the compile itself, so the first look comes later than the polls after it.
    if (parallel) startTimer = window.setTimeout(settle, FIRST_POLL_MS)
    else settle()
  }
  startRaf = requestAnimationFrame(() => { startRaf = 0; startTimer = window.setTimeout(() => { startTimer = 0; start() }, 0) })
  const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) kick() })
  io.observe(canvas)
  const onVisibility = () => { if (!document.hidden) kick() }
  const onReduce = () => { lastDraw = 0; kick() }
  const stopTimers = () => {
    cancelAnimationFrame(raf)
    raf = 0
    clearTimeout(timer)
    timer = 0
  }
  const onLost = (event: Event) => { event.preventDefault(); lost = true; stopTimers() }
  const onRestored = () => { lost = false; try { init(); started = true; kick() } catch { lost = true } }
  document.addEventListener('visibilitychange', onVisibility)
  reduce.addEventListener('change', onReduce)
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  return {
    setRate(perMinute) { target = levelFor(perMinute); kick() },
    spike() { spikeT = performance.now(); kick() },
    setColor(color, hotColor) { col = rgb(color); hot = rgb(hotColor); lastDraw = 0; kick() },
    setIntensity(value) { intensity = value; lastDraw = 0; kick() },
    destroy() {
      stopTimers()
      cancelAnimationFrame(startRaf)
      clearTimeout(startTimer)
      lost = true
      io.disconnect()
      resize?.disconnect()
      if (opts.title) opts.title.style.filter = ''
      document.removeEventListener('visibilitychange', onVisibility)
      reduce.removeEventListener('change', onReduce)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      release()
      gl!.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

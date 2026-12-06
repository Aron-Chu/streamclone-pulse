/**
 * Plain round faces drawn on a canvas, for Settings only: they stand in for a
 * chat's emotes so the "From your chat" shelf can be previewed away from
 * Twitch. Settings labels them as stand-ins; the panel never uses them.
 */
const FACES: Array<{ hue: string; rim: string; mouth: 'smile' | 'open' | 'grin' | 'flat' | 'wink' | 'tongue' }> = [
  { hue: '#a78bfa', rim: '#5b3fb0', mouth: 'smile' },
  { hue: '#5fd4e6', rim: '#1f6f86', mouth: 'open' },
  { hue: '#efc96a', rim: '#8a5a14', mouth: 'grin' },
  { hue: '#f0a6c8', rim: '#9d4f8a', mouth: 'wink' },
  { hue: '#86efac', rim: '#2f7a4a', mouth: 'tongue' },
  { hue: '#93c5fd', rim: '#3d5fad', mouth: 'flat' },
]

function face(spec: (typeof FACES)[number]): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  if (!g) return c
  const body = g.createRadialGradient(52, 44, 8, 64, 64, 58)
  body.addColorStop(0, '#ffffff')
  body.addColorStop(0.18, spec.hue)
  body.addColorStop(1, spec.rim)
  g.fillStyle = body
  g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#16121f'
  g.strokeStyle = '#16121f'
  g.lineWidth = 7
  g.lineCap = 'round'
  g.beginPath(); g.ellipse(45, 54, 7, 10, 0, 0, Math.PI * 2); g.fill()
  if (spec.mouth === 'wink') { g.beginPath(); g.moveTo(76, 55); g.lineTo(90, 55); g.stroke() }
  else { g.beginPath(); g.ellipse(83, 54, 7, 10, 0, 0, Math.PI * 2); g.fill() }
  g.beginPath()
  if (spec.mouth === 'open') { g.ellipse(64, 88, 11, 13, 0, 0, Math.PI * 2); g.fill() }
  else if (spec.mouth === 'flat') { g.moveTo(48, 88); g.lineTo(80, 88); g.stroke() }
  else if (spec.mouth === 'grin') { g.moveTo(40, 80); g.quadraticCurveTo(64, 108, 88, 80); g.closePath(); g.fill() }
  else {
    g.moveTo(44, 82); g.quadraticCurveTo(64, 100, 84, 82); g.stroke()
    if (spec.mouth === 'tongue') { g.fillStyle = '#f472b6'; g.beginPath(); g.ellipse(70, 95, 8, 9, 0, 0, Math.PI * 2); g.fill() }
  }
  return c
}

let cached: HTMLCanvasElement[] | null = null

export function standInFaces(): HTMLCanvasElement[] {
  cached ??= FACES.map(face)
  return cached
}

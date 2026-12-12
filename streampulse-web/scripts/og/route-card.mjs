import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

// Only build-known guide, translation and reviewed recap paths. No user-submitted labels or remote media.
export function cardName(path) {
  if (!/^\/(?:((es|pt-br|ja|zh-tw)(?=\/|$))?\/?guides\/[a-z-]+|es|pt-br|ja|zh-tw|recaps|analytics\/[a-z0-9_]+(?:\/\d+)?)$/.test(path)
    || path === '/analytics/emotes' || path === '/analytics/moments') return null
  return 'share/' + path.slice(1).replaceAll('/', '-') + '.png'
}

const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export async function renderCard(dist, path, title) {
  const file = cardName(path)
  if (!file) return
  mkdirSync(join(dist, 'share'), { recursive: true })
  const lines = []
  const text = title.replace(/\s+[—–-]\s+StreamPulse$/, '')
  let line = ''
  for (const word of text.match(/[^\s\u3000-\u9fff]+|[\u3000-\u9fff]/gu) || []) {
    const next = line + (line && !/[\u3000-\u9fff]/u.test(word + line.slice(-1)) ? ' ' : '') + word
    if (line && next.replace(/[^\x00-\xff]/g, 'xx').length > 25) {
      lines.push(line)
      line = word
    } else line = next
  }
  lines.push(line)
  // Keep short Japanese and Chinese titles balanced, including the final word.
  if (/^\/(ja|zh-tw)(\/|$)/.test(path) && lines.length > 1) {
    const units = (value) => value.replace(/[^\x00-\xff]/gu, 'xx').length
    const language = path.startsWith('/ja') ? 'ja' : 'zh-TW'
    const words = [...new Intl.Segmenter(language, { granularity: 'word' }).segment(text)]
    const target = Math.ceil(units(text) / lines.length)
    let row = ''
    lines.length = 0
    for (const { segment } of words) {
      if (row.trim() && units(row + segment) > target + 1 && !/^[、。！？]/.test(segment)) {
        lines.push(row.trim())
        row = ''
      }
      row += segment
    }
    if (row.trim()) lines.push(row.trim())
  }
  const size = Math.min(72, Math.floor(312 / lines.length))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <rect width="1200" height="630" fill="#0b0b0f"/>
    <path transform="translate(66 52)" fill="none" stroke="#2dd4bf" stroke-width="5" stroke-linejoin="round" d="M6 49 H14 L18.5 33 L23 46 L28.5 20 L32 5 L35.5 20 L41 46 L45.5 33 L50 49 H58"/>
    <g font-family="Arial, sans-serif" font-weight="bold" fill="#f6f6fa">
    <text x="148" y="99" font-size="40">StreamPulse</text>
    ${lines.map((s,i) => `<text x="72" y="${222 + size * i * 1.09}" font-size="${size}">${xml(s)}</text>`).join('')}
    </g>
    <path d="M72 505H1128" stroke="#35353b"/>
    <text x="72" y="568" font-family="monospace" font-size="24" fill="#63decc">${xml('streampulse.stream' + path)}</text>
  </svg>`
  await sharp(Buffer.from(svg)).png({palette:true}).toFile(join(dist,file))
}

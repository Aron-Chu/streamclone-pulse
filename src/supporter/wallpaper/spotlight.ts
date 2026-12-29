import './index.ts'
import { WP } from './engine.ts'
import { standInFaces } from './faces.ts'
import { t } from '../../ui/uiText.ts'

/** Only mounted on request. The samples never replace the channel's live sprites. */
export function mountSpotlight(root: HTMLElement, close: (() => void) | null, open: (page: 'wallpapers' | 'updates') => void) {
  root.replaceChildren()
  root.className = 'pulse-news'
  const add = (parent: HTMLElement, tag: string, text = '') => {
    const node = document.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  add(root, 'style', `
    .pulse-news{position:relative;background:#101015;color:#fafafc;border:1px solid #30303b;border-radius:14px;padding:12px;margin:0 0 10px;font-size:13px;line-height:1.45;text-align:left}
    .pulse-news h3{font-size:15px;font-weight:700;line-height:1.3;margin:0;padding-right:26px;color:inherit}
    .pulse-news small,.pulse-news figcaption{color:#bbbaca;font-size:12px}
    .pulse-news div{display:flex;gap:8px;flex-wrap:wrap}
    .pulse-news figure{margin:10px 0 0;flex:1;min-width:0}
    .pulse-news canvas{display:block;width:100%;height:auto;border-radius:9px;margin-bottom:4px}
    .pulse-news p{color:#d6d5df;margin:9px 0 12px}
    .pulse-news button{font:inherit;font-weight:600;cursor:pointer;background:transparent;border:1px solid #525261;border-radius:9px;color:inherit;min-height:32px;padding:5px 9px}
    .pulse-news div button:first-child{background:#30234e;color:#eee8ff;border-color:#7554b2}
    .pulse-news>button{position:absolute;top:4px;right:4px;font-size:18px;width:32px;border:0;padding:0}
    .pulse-news button:hover{background:#483770}.pulse-news button:focus-visible{outline:2px solid #d7c5ff;outline-offset:2px}`)
  // Settings already supplies the version, heading and highlights.
  if (close) {
    add(root, 'h3', t('Two new wallpapers'))
    add(root, 'small', t('New in {version}').replace('{version}', '0.3.3'))
  }
  const grid = add(root, 'div')
  const samples = standInFaces()
  for (const [key, label] of [['ereel', 'Emote reel'], ['eharbour', 'Emote harbour']]) {
    const figure = add(grid, 'figure')
    const canvas = add(figure, 'canvas') as HTMLCanvasElement
    canvas.setAttribute('aria-hidden', 'true')
    canvas.width = 288
    canvas.height = 178
    canvas.getContext('2d')?.drawImage(WP.render(key, 'none', 7, 144, 89, 2, false, false, samples), 0, 0)
    add(figure, 'figcaption', t(label))
  }
  if (close) add(root, 'p', t('Browse all 24 Supporter wallpapers as pictures, with a live preview in Settings.'))
  const actions = add(root, 'div')
  if (!close) actions.style.marginTop = '12px'
  add(actions, 'button', t('See the wallpapers')).onclick = () => open('wallpapers')
  if (close) {
    add(actions, 'button', t('All changes')).onclick = () => open('updates')
    const x = add(root, 'button', '×')
    x.setAttribute('aria-label', t('Close'))
    x.onclick = close
    root.tabIndex = -1
    root.setAttribute('role', 'region')
    root.setAttribute('aria-label', t('Two new wallpapers'))
    root.focus({ preventScroll: true })
    root.scrollIntoView({ block: 'nearest' })
  }
}

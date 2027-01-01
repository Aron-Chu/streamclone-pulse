import { CURRENT_RELEASE, isNewerVersion, type ReleaseEntry } from '../shared/releaseManifest.ts'
import { browserLanguage, languagePreference } from '../shared/uiLanguage.ts'

export function announcesUpdate(reason: string, previous: string | undefined, release?: ReleaseEntry): boolean {
  if (reason !== 'update' || !previous || !release || !(release.new?.length || release.changed?.length)) return false
  return isNewerVersion(release.version, previous)
}

// Serialized by scripting.executeScript. This must not capture the worker's scope.
export function showUpdateStrip(version: string, words: string[]) {
  const id = 'streampulse-update'
  if (document.getElementById(id) || !document.documentElement) return
  const host = document.createElement('div')
  host.id = id
  const root = host.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  // A black glass pill at the top middle (Aron's pick A, 30 Dec). The summary is read out, not drawn.
  style.textContent = `
    :host{all:initial;position:fixed;inset:14px auto auto 50%;translate:-50% 0;z-index:2147483646;max-width:calc(100vw - 24px);color-scheme:dark}
    section{display:flex;align-items:center;gap:10px;box-sizing:border-box;height:48px;overflow:hidden;padding:0 8px 0 15px;border-radius:24px;font:13px/1.4 Inter,system-ui,sans-serif;color:#fff;background:rgb(30 30 33/.72);-webkit-backdrop-filter:blur(26px) saturate(1.7);backdrop-filter:blur(26px) saturate(1.7);box-shadow:0 14px 40px -10px rgb(0 0 0/.65)}
    svg{flex:none;width:20px;height:20px}
    strong{font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    p{position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
    button{flex:none;height:32px;padding:0 14px;border:0;border-radius:16px;color:#0b0b0d;background:#fff;font:650 13px/32px Inter,system-ui,sans-serif;white-space:nowrap;cursor:pointer}
    button:hover{background:#e7e7ea}
    button:last-child{width:32px;padding:0;font-size:18px;color:#fff;background:rgb(255 255 255/.1)}
    button:last-child:hover{background:rgb(255 255 255/.2)}
    button:active{scale:.95}button:focus-visible{outline:2px solid #fff;outline-offset:2px}
    @supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){section{background:#1e1e21}}
    @media(display-mode:fullscreen){:host{display:none!important}}`
  const svg = 'http://www.w3.org/2000/svg'
  const logo = document.createElementNS(svg, 'svg')
  logo.setAttribute('viewBox', '0 0 64 64')
  logo.setAttribute('aria-hidden', 'true')
  // The Chorus mark (src/shared/brandPeak.ts), written out because this function can't import.
  for (const [fill, d] of [
    ['#050608', 'M14 0h36a14 14 0 0 1 14 14v36a14 14 0 0 1-14 14H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0z'],
    ['#2dd4bf', 'M6 29l14-6v19h-7l-7 8zM44 22l14-6v23h-7l-7 8z'],
    ['#d0ff54', 'M25 13l14-6v40h-7l-7 9z'],
  ]) {
    const part = document.createElementNS(svg, 'path')
    part.setAttribute('fill', fill)
    part.setAttribute('d', d)
    logo.append(part)
  }
  const note = document.createElement('section')
  note.setAttribute('role', 'status')
  note.setAttribute('aria-label', `StreamPulse ${version}`)
  const title = document.createElement('strong')
  title.textContent = words[0]
  const summary = document.createElement('p')
  summary.textContent = words[1]
  const reload = document.createElement('button')
  reload.textContent = words[2]
  reload.onclick = () => location.reload()
  const close = document.createElement('button')
  close.textContent = '×'
  close.setAttribute('aria-label', words[3])
  note.append(logo, title, summary, reload, close)
  root.append(style, note)
  const fullscreen = window.matchMedia('(display-mode: fullscreen)')
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let timer: number | undefined
  const dismiss = () => {
    window.clearTimeout(timer)
    document.removeEventListener('fullscreenchange', refresh)
    document.removeEventListener('visibilitychange', refresh)
    fullscreen.removeEventListener('change', refresh)
    const leave = still || host.style.display === 'none' ? undefined : note.animate?.([{}, { opacity: 0, scale: .9 }], { duration: 180, easing: 'ease-in', fill: 'forwards' })
    if (leave) leave.finished.then(() => host.remove(), () => host.remove())
    else host.remove()
  }
  function refresh() {
    window.clearTimeout(timer)
    host.style.display = document.fullscreenElement ? 'none' : 'block'
    if (!host.isConnected || document.hidden || fullscreen.matches || document.fullscreenElement || root.activeElement || note.matches(':hover')) return
    timer = window.setTimeout(dismiss, 5000)
  }
  note.onpointerenter = () => window.clearTimeout(timer)
  note.addEventListener('focusin', () => window.clearTimeout(timer))
  note.onpointerleave = refresh
  note.addEventListener('focusout', () => queueMicrotask(refresh))
  close.onclick = dismiss
  note.onkeydown = event => { if (event.key === 'Escape') { event.stopPropagation(); dismiss() } }
  document.addEventListener('fullscreenchange', refresh)
  document.addEventListener('visibilitychange', refresh)
  fullscreen.addEventListener('change', refresh)
  document.documentElement.append(host)
  refresh()
  if (still || host.style.display === 'none') return
  // It drops in as a round badge, then opens to its words.
  const wide = note.offsetWidth
  note.animate?.([
    { width: '48px', padding: '0 14px', translate: '0 -70px' },
    { width: '48px', padding: '0 14px', translate: '0 0', offset: .42 },
    { width: `${wide}px`, padding: '0 8px 0 15px', translate: '0 0' },
  ], { duration: 1050, easing: 'cubic-bezier(.16,1,.3,1)' })
  ;[title, reload, close].forEach((part, i) => part.animate?.([{ opacity: 0, translate: '14px 0' }, {}], { duration: 420, delay: 560 + i * 60, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }))
}

const copy = {
  en: ['StreamPulse updated', 'Reload to resume live stats.', 'Reload', 'Dismiss'],
  es: ['StreamPulse se actualizó', 'Recarga para ver datos en vivo.', 'Recargar', 'Cerrar'],
  'pt-BR': ['StreamPulse atualizado', 'Recarregue para ver dados ao vivo.', 'Recarregar', 'Fechar'],
  ja: ['StreamPulse を更新しました', '再読み込みでライブ統計を再開します。', '再読み込み', '閉じる'],
  'zh-TW': ['StreamPulse 已更新', '重新載入以恢復即時統計。', '重新載入', '關閉'],
}

export async function announceRelease(reason: string, previous?: string) {
  const release = CURRENT_RELEASE
  if (!release || !announcesUpdate(reason, previous, release)) return
  const version = release.version
  if (chrome.runtime.getManifest().version !== version) return
  const saved = await chrome.storage.local.get('pulseAnnounced')
  if (saved.pulseAnnounced === version) return
  await chrome.storage.local.set({ pulseAnnounced: version, pulseNews: version })
  const pref = languagePreference((await chrome.storage.sync.get('uiLanguage')).uiLanguage)
  const lang = pref === 'auto' ? browserLanguage(chrome.i18n.getUILanguage()) : pref
  const words = [...copy[lang]]
  // Release notes are English, so other languages keep the translated line.
  if (lang === 'en' && version !== '0.3.3') words[1] = release.summary
  const tabs = await chrome.tabs.query({ url: 'https://*.twitch.tv/*' })
  await Promise.allSettled(tabs.map(async tab => {
    if (tab.id == null || tab.discarded || !tab.url || !/^https:\/\/(www\.)?twitch\.tv\//.test(tab.url)) return
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: showUpdateStrip, args: [version, words] })
  }))
}

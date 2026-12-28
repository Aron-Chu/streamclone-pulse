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
  style.textContent = `
    :host{all:initial;position:fixed;inset:12px 12px auto auto;z-index:2147483646;width:min(340px,100vw - 24px);color-scheme:dark}
    section{display:flex;align-items:center;gap:8px;font:13px/1.4 Inter,system-ui,sans-serif;color:#f7f5ff;background:#19191f;border:1px solid #41414b;border-radius:12px;padding:9px 6px 9px 12px;box-shadow:0 6px 18px #0006}
    section::before{content:"";flex:none;width:4px;height:10px;border-radius:1px;background:#52e8d2;box-shadow:6px -4px #a78bfa,12px -8px #52e8d2;transform:translateY(4px);margin-right:14px}
    div{flex:1;overflow-wrap:anywhere}strong{font-weight:650}p{margin:1px 0 0;font-size:12px;color:#c7c5d2}
    button{color:#ede7ff;background:#372762;border:1px solid #7759bd;border-radius:8px;padding:6px 10px;font:600 13px/18px system-ui;cursor:pointer}
    button:last-child{flex:none;font-size:20px;width:32px;padding:6px 0;border-color:transparent;background:transparent}
    button:hover{background:#503b80}button:focus-visible{outline:2px solid #fff;outline-offset:2px}
    @media(prefers-reduced-motion:no-preference){section{animation:drop .16s ease-out}@keyframes drop{from{transform:translateY(-8px);opacity:0}}}
    @media(display-mode:fullscreen){:host{display:none!important}}`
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
  const text = document.createElement('div')
  text.append(title, summary)
  note.append(text, reload, close)
  root.append(style, note)
  const fullscreen = window.matchMedia('(display-mode: fullscreen)')
  let timer: number | undefined
  const dismiss = () => {
    window.clearTimeout(timer)
    document.removeEventListener('fullscreenchange', refresh)
    document.removeEventListener('visibilitychange', refresh)
    fullscreen.removeEventListener('change', refresh)
    host.remove()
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

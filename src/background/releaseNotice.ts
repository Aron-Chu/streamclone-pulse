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
    section{font:13px/1.45 Inter,system-ui,sans-serif;color:#f7f5ff;background:#19152b;border:1px solid #59468a;border-radius:14px;padding:12px 40px 12px 16px;box-shadow:0 8px 26px #0006}
    strong{font-size:14px}p{margin:3px 0 10px;color:#d7d3e6}
    button{color:#ede7ff;background:#372762;border:1px solid #7759bd;border-radius:8px;padding:6px 12px;font:600 13px/18px system-ui;cursor:pointer}
    button:last-child{position:absolute;right:5px;top:5px;font-size:20px;width:32px;padding:6px 0;border-color:transparent;background:transparent}
    button:hover{background:#503b80}button:focus-visible{outline:2px solid #fff;outline-offset:2px}
    @media(prefers-reduced-motion:no-preference){section{animation:drop .16s ease-out}@keyframes drop{from{transform:translateY(-8px);opacity:0}}}
    @media(display-mode:fullscreen){:host{display:none!important}}`
  const note = document.createElement('section')
  note.setAttribute('role', 'status')
  note.setAttribute('aria-label', 'StreamPulse')
  const title = document.createElement('strong')
  title.textContent = words[0].replace('{version}', version)
  const summary = document.createElement('p')
  summary.textContent = words[1]
  const reload = document.createElement('button')
  reload.textContent = words[2]
  reload.onclick = () => location.reload()
  const close = document.createElement('button')
  close.textContent = '×'
  close.setAttribute('aria-label', words[3])
  note.append(title, summary, reload, close)
  root.append(style, note)
  const visibility = () => { host.style.display = document.fullscreenElement ? 'none' : 'block' }
  const dismiss = () => {
    document.removeEventListener('fullscreenchange', visibility)
    host.remove()
  }
  close.onclick = dismiss
  note.onkeydown = event => { if (event.key === 'Escape') { event.stopPropagation(); dismiss() } }
  document.addEventListener('fullscreenchange', visibility)
  visibility()
  document.documentElement.append(host)
}

const copy = {
  en: ['StreamPulse updated to {version}', "Reload this tab to reconnect live updates and see what's new.", 'Reload page', 'Dismiss'],
  es: ['StreamPulse se actualizó a {version}', 'Recarga esta pestaña para volver a recibir actualizaciones en vivo y ver las novedades.', 'Recargar página', 'Cerrar'],
  'pt-BR': ['StreamPulse atualizado para {version}', 'Recarregue esta aba para retomar as atualizações ao vivo e ver as novidades.', 'Recarregar página', 'Fechar'],
  ja: ['StreamPulse を {version} に更新しました', 'このタブを再読み込みして、リアルタイム更新を再開し、新機能を確認しましょう。', '再読み込み', '閉じる'],
  'zh-TW': ['StreamPulse 已更新至 {version}', '重新載入這個分頁，恢復即時更新並查看新功能。', '重新載入', '關閉'],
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
  if (version !== '0.3.3') words[1] = release.summary
  const tabs = await chrome.tabs.query({ url: 'https://*.twitch.tv/*' })
  await Promise.allSettled(tabs.map(async tab => {
    if (tab.id == null || tab.discarded || !tab.url || !/^https:\/\/(www\.)?twitch\.tv\//.test(tab.url)) return
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: showUpdateStrip, args: [version, words] })
  }))
}

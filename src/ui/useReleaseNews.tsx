import { useEffect, useRef, useState } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { t } from './uiText.ts'
import { loadWallpaper } from './PulseWallpaper.tsx'
import type { WallpaperApi } from '../shared/wallpaperContract.ts'

export function useReleaseNews() {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [api, setApi] = useState<WallpaperApi | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.id || !chrome.storage?.local) return
    const version = chrome.runtime.getManifest?.().version
    if (version !== '0.3.3') return
    const read = () => { void chrome.storage.local.get('pulseNews').then(v => setPending(v.pulseNews === version)).catch(() => {}) }
    const changed = (items: Record<string, unknown>, area: string) => { if (area === 'local' && items.pulseNews) read() }
    read()
    chrome.storage.onChanged.addListener(changed)
    return () => chrome.storage.onChanged.removeListener(changed)
  }, [])
  const close = () => {
    const header = button.current?.closest('header')
    if (header) { header.tabIndex = -1; header.focus({ preventScroll: true }) }
    setApi(null)
  }
  const open = (section: 'wallpapers' | 'updates') => {
    void sendBackgroundMessage({ type: 'OPEN_SETTINGS_HOST', section })
  }
  useEffect(() => {
    if (!card.current || !api?.spotlight) return
    api.spotlight(card.current, close, open)
    void chrome.storage.local.remove('pulseNews').catch(() => {})
  }, [api])
  return {
    chip: (pending || api) && <button ref={button} type="button" className="pulse-quiet-btn pulse-news-chip" aria-label={failed ? t('All changes') : t("What's new")} aria-expanded={!!api}
      onClick={async () => {
        if (failed) { void chrome.storage.local.remove('pulseNews').catch(() => {}); return open('updates') }
        if (api) return close()
        const loaded = await loadWallpaper()
        if (loaded?.spotlight) setApi(loaded)
        else setFailed(true)
      }}>{failed ? t('All changes') : t('New')}</button>,
    card: api && <div ref={card} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close() } }} />,
  }
}

import { useEffect, useRef, useState } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { CHANGELOG_URL } from '../shared/siteUrls.ts'
import { t } from './uiText.ts'
import { loadWallpaper } from './PulseWallpaper.tsx'
import type { WallpaperApi } from '../shared/wallpaperContract.ts'

export function useReleaseNews() {
  const [pending, setPending] = useState(false)
  // Only 0.3.3 has a card of its own (spotlight.ts); any other release opens the site's list of changes.
  const [failed, setFailed] = useState(() => typeof chrome !== 'undefined' && chrome.runtime?.getManifest?.().version !== '0.3.3')
  const [api, setApi] = useState<WallpaperApi | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.id || !chrome.storage?.local) return
    const version = chrome.runtime.getManifest?.().version
    if (!version) return
    const read = () => { void chrome.storage.local.get('pulseNews').then(v => setPending(v.pulseNews === version)).catch(() => {}) }
    const changed = (items: Record<string, unknown>, area: string) => { if (area === 'local' && items.pulseNews) read() }
    read()
    chrome.storage.onChanged.addListener(changed)
    // The API can be gone by now: the extension was updated under this page.
    return () => globalThis.chrome?.storage?.onChanged.removeListener(changed)
  }, [])
  const close = () => {
    const header = button.current?.closest('header')
    if (header) { header.tabIndex = -1; header.focus({ preventScroll: true }) }
    setApi(null)
  }
  const open = (section: 'wallpapers' | 'updates') => {
    if (section === 'updates') return void window.open(CHANGELOG_URL, '_blank', 'noopener')
    void sendBackgroundMessage({ type: 'OPEN_SETTINGS_HOST', section })
  }
  useEffect(() => {
    if (!card.current || !api?.spotlight) return
    api.spotlight(card.current, close, open)
    void chrome.storage.local.remove('pulseNews').catch(() => {})
  }, [api])
  return {
    chip: (pending || api) && <button ref={button} type="button" className="pulse-quiet-btn pulse-news-chip" aria-label={t("What's new")} aria-expanded={failed ? undefined : !!api}
      onClick={async () => {
        if (failed) { setPending(false); void chrome.storage.local.remove('pulseNews').catch(() => {}); return open('updates') }
        if (api) return close()
        const loaded = await loadWallpaper()
        if (loaded?.spotlight) setApi(loaded)
        else { setFailed(true); open('updates') }
      }}>{t('New')}</button>,
    card: api && <div ref={card} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close() } }} />,
  }
}

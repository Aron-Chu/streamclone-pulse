import { t } from '../ui/uiText.ts'
import { usePageLanguage } from '../ui/usePageLanguage.ts'
import { useEffect, useState } from 'react'
import { SupporterAccountSection } from '../options/SupporterAccountSection.tsx'
import { ButtonIcon } from '../ui/ButtonIcon.tsx'
import { WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN } from './frameProtocol.ts'

/**
 * Supporter and Account in the Settings window over Twitch (board supporter-door
 * ★2A): our own page, framed in the window's first and last tabs, so they run
 * as on the StreamPulse page. Signing in opens Twitch's own window and
 * checkout opens Stripe's page, both from the worker. Because it sits inside a
 * Twitch tab, the worker lets it do only that (windowFrameRules.ts,
 * supporterFrameMayRun); sign out, account data, devices and Seen in chat
 * stay on the StreamPulse page. Twitch's page never sees what happens here.
 */
export function SupporterFrame() {
  usePageLanguage()
  const [note, setNote] = useState<string | null>(null)
  // Supporter and Account are tabs of their own; the window frames this page once for each.
  // Beside the panel, Supporter's address names the window too (panelTryOn.ts).
  const view = location.hash === '#account' ? 'account' : 'looks'

  // Escape closes the window around the frame, unless something here used it.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      window.parent.postMessage(WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function openPage() {
    setNote(null)
    try {
      const result = await chrome.runtime.sendMessage({ type: 'OPEN_SETTINGS_HOST', section: view === 'account' ? 'account' : 'supporter' }) as { type?: unknown; ok?: unknown } | undefined
      if (result?.type === 'OPEN_SETTINGS_HOST' && result.ok) return
    } catch { /* said below */ }
    setNote('Couldn’t open the StreamPulse page. Try again.')
  }

  return (
    <div className="pulse-wf">
      <main className="pulse-sw-page">
        <SupporterAccountSection view={view} framed={{ openPage: () => void openPage() }} />
      </main>
      <p className="pulse-mm-status" role="status">{note}</p>
    </div>
  )
}

/** Opened as its own tab: Supporter lives on the StreamPulse page. */
export function SupporterAlone() {
  return (
    <main className="pulse-wf-alone">
      <h3 className="pulse-sw-h">{t('Supporter')}</h3>
      <p>This page opens inside StreamPulse’s settings on Twitch. The StreamPulse page has Supporter and your account.</p>
      <a className="pulse-secondary-btn" href={chrome.runtime.getURL('options/index.html#supporter')}>Open the StreamPulse page<ButtonIcon to="stay" /></a>
    </main>
  )
}

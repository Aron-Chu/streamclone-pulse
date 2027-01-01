import type { ReactNode } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import type { FeedbackArea } from '../shared/feedback.ts'
import { WINDOW_FRAME_DOCUMENT, windowFrameAvailable, WINDOW_FRAME_CLOSE } from '../windowFrame/frameProtocol.ts'

/** The extension frame owns every field. The host sees only the selected area and a close signal. */
export function FeedbackButton({ area = 'general', children }: { area?: FeedbackArea; children?: ReactNode }) {
  function open(button: HTMLElement) {
    if (location.protocol === 'https:' && !windowFrameAvailable()) {
      void sendBackgroundMessage({ type: 'OPEN_FEEDBACK', area })
      return
    }
    const dialog = document.createElement('dialog')
    const frame = document.createElement('iframe')
    frame.title = 'Send feedback'
    frame.src = chrome.runtime.getURL(WINDOW_FRAME_DOCUMENT + '?feedback=' + area)
    dialog.setAttribute('aria-label', frame.title)
    dialog.style.cssText = 'pointer-events:auto;padding:0;border:0;border-radius:20px;overflow:hidden;background:#101011;box-shadow:0 24px 70px rgb(0 0 0/.6)'
    frame.style.cssText = 'display:block;width:min(448px,90vw);height:min(568px,88vh);border:0'
    dialog.append(frame)
    const root = button.getRootNode()
    const host = root instanceof ShadowRoot ? root : document.body
    host.append(dialog)
    // Dynamic resource URLs can differ from the actual Chrome extension origin.
    const frameOrigin = chrome.runtime.getURL('').replace(/\/$/, '')
    const packageOrigin = 'chrome-extension://' + chrome.runtime.id
    function close(e: MessageEvent) {
      if (e.source === frame.contentWindow && (e.origin === frameOrigin || e.origin === packageOrigin) && e.data === WINDOW_FRAME_CLOSE) dialog.close()
    }
    window.addEventListener('message', close)
    dialog.onclose = () => {
      window.removeEventListener('message', close)
      dialog.remove()
      button.focus()
    }
    dialog.showModal()
  }
  return <button type="button" aria-haspopup="dialog" aria-label={children ? "Send feedback" : undefined} data-sw-row={children ? 'feedback' : undefined}
    className={children ? 'pulse-sw-row' : 'pulse-link-btn'} onClick={e => open(e.currentTarget)}>
    {children ?? 'Report issue'}
  </button>
}

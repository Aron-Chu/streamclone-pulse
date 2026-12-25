import { t } from './uiText.ts'
import { useEffect, useRef, useState } from 'react'
import { MOMENTSNIP_URL } from '../shared/siteUrls.ts'

/**
 * The bar's Clip button, and Momentsnip above it while the pointer or focus is on either. A press
 * still only presses Twitch's own Clip; Momentsnip is a separate link to its page. Escape puts it
 * away. The clapperboard is drawn by the stylesheet, which also shows the word only when no Hub
 * button follows.
 */
export function ClipButton({ off, press, intent }: { off: boolean; press: () => void; intent: () => unknown }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const key = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      // The link goes away, so focus on it goes back to Clip.
      if (wrap.current?.querySelector('a:focus')) wrap.current.querySelector('button')?.focus()
      setOpen(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])
  const show = (): void => { setOpen(true); intent() }
  return (
    <span ref={wrap} className="pulse-clip-wrap" onPointerEnter={show} onPointerLeave={() => setOpen(false)} onFocus={show}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
      <button type="button" className="pulse-icon-btn pulse-bar-clip" aria-label={t('Clip the last moment on Twitch')}
        title={t('Clip the last moment on Twitch · Alt+X')} aria-disabled={off} onClick={off ? undefined : press}>
        <span>{t('Clip')}</span>
      </button>
      {open ? (
        <a className="pulse-snip" href={MOMENTSNIP_URL} target="_blank" rel="noopener noreferrer">
          <i aria-hidden="true" />
          <span><b>Momentsnip</b> {t('Our own clip tool')}</span>
        </a>
      ) : null}
    </span>
  )
}

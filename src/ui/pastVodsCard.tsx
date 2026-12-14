import { t } from './uiText.ts'
import { FeedbackButton } from './FeedbackButton.tsx'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { PulseSectionCard } from './PulseSectionCard.tsx'

/**
 * The Past streams card's frame and its loading and empty states. They live
 * in content/twitch.js, so the panel draws the card while content/recap.js
 * (which carries src/ui/PastVodsSection.tsx) loads, and draws the failed-load
 * state when that script can't load (src/ui/lazyRecap.tsx).
 */
export function PastVodsCard({ channelOffline, meta, children }: {
  channelOffline: boolean
  meta: string
  children: ReactNode
}) {
  const [open, toggle] = usePastOpen()
  // D1 ★A: the header folds the card to one line ("Past streams 12 ›"); the way back is in the same spot.
  return (
    <PulseSectionCard
      className="pulse-past-island"
      // The card's own heading (h3 and its styles) holds the button; PulseSectionCard types its title as text only.
      title={(
        <button type="button" className="pulse-pv-head" aria-expanded={open} onClick={toggle}>
          {t('Past streams')}<span className="pulse-pv-n">{meta}</span>
          <span className="pulse-tm-chevron" aria-hidden="true">›</span>
        </button>
      ) as unknown as string}
      style={sectionStyle}
    >
      <div className="pulse-pv-fold" data-open={open || undefined}>
        <div>
          <p className="pulse-pv-sub">{t(channelOffline ? 'Recent broadcasts' : 'Stream history · Twitch VOD for playback')}</p>
          {children}
        </div>
      </div>
    </PulseSectionCard>
  )
}

/** Kept on this device, like the panel layout. Read when the panel script loads, long before the card draws, so a folded card never flashes open. */
const PAST_OPEN_KEY = 'pastStreamsOpen'
let pastOpen = true
const local = () => globalThis.chrome?.storage?.local
try { local()?.get(PAST_OPEN_KEY).then(got => { pastOpen = got[PAST_OPEN_KEY] !== false }, () => undefined) } catch { /* no extension context */ }

function usePastOpen(): [boolean, () => void] {
  const [open, setOpen] = useState(pastOpen)
  useEffect(() => {
    // Other tabs, and a read that lands after the first draw.
    const changed = globalThis.chrome?.storage?.onChanged
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[PAST_OPEN_KEY]) setOpen(pastOpen = changes[PAST_OPEN_KEY].newValue !== false)
    }
    setOpen(pastOpen)
    changed?.addListener(listener)
    return () => changed?.removeListener(listener)
  }, [])
  return [open, () => {
    setOpen(pastOpen = !open)
    try { local()?.set({ [PAST_OPEN_KEY]: pastOpen }).catch(() => undefined) } catch { /* no extension context */ }
  }]
}

export function PastVodsLoading() {
  return <div className="pulse-shimmer pulse-pv-loading" aria-hidden="true" />
}

/** No rows: no history yet, or a failed load with a retry. */
export function PastVodsEmpty({ error, hubHref, demoMode = false, onRetry }: {
  error: boolean
  hubHref: string | null
  demoMode?: boolean
  onRetry: () => void
}) {
  return (
    <div className="pulse-pv-empty" data-past-vods-state={error ? 'error' : 'empty'}>
      <strong className="pulse-pv-empty-title">
        {t(error ? "Couldn't load stream history" : 'No stream history yet')}
      </strong>
      <p className="pulse-pv-empty-text">
        {t(error
          ? 'Could not load stream history from StreamPulse.'
          : 'No past streams recorded for this channel.')}
      </p>
      {error ? (
        <button type="button" className="pulse-past-vod-footer pulse-pv-empty-action" onClick={onRetry}>
          {t('Retry stream history')}
        </button>
      ) : null}
      {error && !demoMode ? <FeedbackButton area="streams" /> : null}
      <OutLink href={hubHref} className="pulse-past-vod-footer pulse-pv-empty-action" disabled={demoMode}>
        {t('Open the Hub')} →
      </OutLink>
    </div>
  )
}

/**
 * A link to another page in a new tab, or, with no address (the landing demo, or
 * an address that failed the origin check), the same look as an inert button.
 */
export function OutLink({ href, className, disabled = false, children }: {
  href: string | null
  className: string
  disabled?: boolean
  children: ReactNode
}) {
  return href ? (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">{children}</a>
  ) : (
    <button type="button" className={className} disabled={disabled}>{children}</button>
  )
}

const sectionStyle: CSSProperties = { marginTop: 16 }

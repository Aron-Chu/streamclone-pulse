import { useEffect, useId, useRef, useState } from 'react'
import {
  analyticsBlockedByBrowser,
  analyticsConfigured,
  getAnalyticsPreference,
  setAnalyticsPreference,
  subscribeAnalyticsPreference,
} from '../../lib/productAnalytics'
import { useSiteChrome } from '../../lib/siteChrome'
import { useBrowserReady } from '../hooks/useBrowserReady'
import './AnalyticsPreferences.css'

/** A voluntary footer choice: nothing is collected before the visitor opts in. */
export function AnalyticsPreferences() {
  const { preferences: words } = useSiteChrome()
  const [preference, setPreference] = useState(getAnalyticsPreference)
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const descriptionId = useId()
  // The prerender cannot see the browser's privacy signals or capabilities: match the served text first.
  const browserReady = useBrowserReady()

  useEffect(() => subscribeAnalyticsPreference(() => {
    setPreference(getAnalyticsPreference())
  }), [])

  const blockedByBrowser = browserReady && analyticsBlockedByBrowser()
  const configured = browserReady && analyticsConfigured()
  const unavailable = blockedByBrowser || !configured
  const allowed = preference === 'allowed' && !unavailable
  const status = blockedByBrowser
    ? words?.blocked ?? 'Analytics are off because your browser asks websites not to track.'
    : !configured
      ? words?.unavailable ?? 'Optional website analytics are currently unavailable and off.'
      : allowed
        ? words?.on ?? 'Anonymous website analytics are on. You can turn them off at any time.'
        : words?.off ?? 'Anonymous website analytics are off.'

  return (
    <details className="analytics-preferences" ref={details} onKeyDown={(event) => {
      if (event.key !== 'Escape' || !details.current?.open) return
      event.preventDefault()
      details.current.open = false
      summary.current?.focus()
    }}>
      <summary ref={summary}>{words?.title ?? 'Analytics preferences'}</summary>
      <div className="analytics-preferences__body" aria-describedby={descriptionId}>
        <p id={descriptionId}>
          {words?.description ?? <>If you allow it, PostHog receives anonymous public page categories and clicks on
          Install or Open the Hub to help us improve this website. Selected public summaries
          count only as channel summary or stream recap; selected tools and guides use tool or guide categories; no channel name or stream ID is sent.
          Successful timestamp-link creation adds a fixed tool-completion count, without your link or timestamp.
          After copying a link, you can choose to open a one-question feedback form. PostHog counts when
          it is opened, closed or submitted. Only submitting sends your Yes or Not yet answer and the tool category,
          with a temporary submission ID to avoid duplicate responses.
          Account pages, other analytics pages and your Twitch viewing are excluded. No cookies, session recordings or
          person profiles are used.</>}
        </p>
        <p className="analytics-preferences__status" role="status">{status}</p>
        <div className="analytics-preferences__actions">
          <button type="button" disabled={unavailable} aria-pressed={allowed}
            onClick={() => { if (!allowed) setAnalyticsPreference('allowed') }}>
            {words?.allow ?? 'Allow anonymous analytics'}
          </button>
          <button type="button" aria-pressed={browserReady && preference === 'declined'} onClick={() => setAnalyticsPreference('declined')}>
            {allowed ? words?.disable ?? 'Turn analytics off' : words?.decline ?? 'Keep analytics off'}
          </button>
        </div>
        <p className="analytics-preferences__note">
          {words?.note ?? 'Your choice is saved in this browser. Turning analytics off stops future events; it cannot recall events already sent.'}{' '}
          <a href="/privacy">{words?.policy ?? 'Read the privacy policy'}</a>
        </p>
      </div>
    </details>
  )
}

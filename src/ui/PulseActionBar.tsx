import { t } from './uiText.ts'
import type { ReactNode } from 'react'
import { DEFAULT_WEB_ANALYTICS_BASE_URL, buildHubAnalyticsUrl, defaultWebAnalyticsBaseUrlForApi } from '../shared/analyticsLinks.ts'
import { DISCORD_URL, GITHUB_REPO_URL } from '../shared/siteUrls.ts'
import { SettingsGearIcon } from './SettingsGearIcon.tsx'

export interface PulseActionBarProps {
  backendUrl: string
  onOpenSettings: () => void
  /** The pointer or focus reached the gear: the Settings window's file starts loading. */
  onSettingsIntent?: () => void
  /** The Settings window is open: the gear says so. */
  menuOpen?: boolean
  /** W1: opens the live panel's edit mode; no Arrange button without it. */
  onArrange?: () => void
  /** Edit mode is on: the bar shows its Add widget, Reset and Done instead. */
  arranging?: boolean
  /** ★ P2: the bookmark opens this channel's saves over the panel; no bookmark without it. */
  onMoments?: () => void
  /** Hover or focus on the bookmark: its view's file starts loading. */
  onMomentsIntent?: () => void
  /** That view is open: the bookmark shows pressed. */
  momentsOpen?: boolean
  /** The header already opens the Hub while the live chart is visible. */
  hubInChart?: boolean
  /** What opens from the bar over the panel, just above it: My Moments. */
  children?: ReactNode
}

/** Where the Hub link goes, from the bar or from the panel's own name in the header. */
export const pulseHubHref = (backendUrl: string): string =>
  buildHubAnalyticsUrl(defaultWebAnalyticsBaseUrlForApi(backendUrl)) ?? `${DEFAULT_WEB_ANALYTICS_BASE_URL}/analytics`

/* Settings, community links and the viewer's library. The Hub has one entry point. */
export function PulseActionBar({ backendUrl, onOpenSettings, onSettingsIntent, menuOpen = false, onArrange, arranging = false, onMoments, onMomentsIntent, momentsOpen = false, hubInChart = false, children }: PulseActionBarProps) {
  const hub = pulseHubHref(backendUrl)
  return (
    <div className={`pulse-settings-footer pulse-action-bar${arranging ? ' pulse-arranging' : ''}`}>
      <button
        type="button"
        className="pulse-icon-btn pulse-bar-gear"
        data-pulse-settings-entry="bottom-bar"
        aria-label={t('Open settings')}
        title={t('Settings')}
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? 'pulse-sw' : undefined}
        onClick={onOpenSettings}
        onPointerEnter={onSettingsIntent}
        onFocus={onSettingsIntent}
      >
        <SettingsGearIcon size={18} />
      </button>
      <a
        className="pulse-icon-btn pulse-bar-github"
        data-community-link="github"
        href={GITHUB_REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('GitHub (opens in a new tab)')}
        title={t('GitHub · Extension source code')}
      />
      <a
        className="pulse-icon-btn pulse-hub-discord"
        data-community-link="discord"
        href={DISCORD_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('Join the Discord')}
        title={t('Join the Discord')}
      />
      {onArrange ? (
        <button type="button" className="pulse-icon-btn pulse-bar-arrange" aria-label={t('Arrange the panel')} title={t('Arrange the panel')} onClick={onArrange}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
            <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" /><rect x="9" y="9" width="4.5" height="4.5" rx="1" />
          </svg>
        </button>
      ) : null}
      {onMoments ? (
        <button type="button" className="pulse-icon-btn pulse-bar-moments" aria-label={t('My Moments')} title={t('My Moments')} aria-pressed={momentsOpen}
          onClick={onMoments} onPointerEnter={onMomentsIntent} onFocus={onMomentsIntent}>
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M6 3.5h12v17l-6-4-6 4z" /></svg>
        </button>
      ) : null}
      {hubInChart ? null : (
      <a
        className="pulse-icon-btn pulse-analytics-hub-cta"
        data-pulse-hub-cta="true"
        href={hub}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('Open the Hub')}
        title="Browse full stream history, tracked channels, and deeper analytics"
      >
        {/* The popup's Hub mark: three bars, on the bar's own glass. */}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19v-6M12 19V5M19 19V9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        <span>Hub</span>
      </a>
      )}
      {children}
    </div>
  )
}

import type { ReactNode } from 'react'
import { DEFAULT_WEB_ANALYTICS_BASE_URL, buildHubAnalyticsUrl, defaultWebAnalyticsBaseUrlForApi } from '../shared/analyticsLinks.ts'
import { DISCORD_URL } from '../shared/siteUrls.ts'
import { DiscordMark } from './discordMark.tsx'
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
  /** What opens from the bar over the panel, just above it: My Moments. */
  children?: ReactNode
}

/**
 * Pinned under the Pulse view the way Twitch pins its chat bar: settings and a
 * quiet Discord icon on the left (then Arrange, on the live panel, and the My
 * Moments bookmark), the Hub (the
 * bar's one filled button) on the right. Their look is the shared button set (buttonSet.ts). Discord and the
 * Hub are real links to their pages (D2), so hover shows the address and a
 * middle click opens a background tab.
 */
export function PulseActionBar({ backendUrl, onOpenSettings, onSettingsIntent, menuOpen = false, onArrange, arranging = false, onMoments, onMomentsIntent, momentsOpen = false, children }: PulseActionBarProps) {
  const hub = buildHubAnalyticsUrl(defaultWebAnalyticsBaseUrlForApi(backendUrl)) ?? `${DEFAULT_WEB_ANALYTICS_BASE_URL}/analytics`
  return (
    <div className={`pulse-settings-footer pulse-action-bar${arranging ? ' pulse-arranging' : ''}`}>
      <button
        type="button"
        className="pulse-icon-btn pulse-bar-gear"
        data-pulse-settings-entry="bottom-bar"
        aria-label="Open settings"
        title="Settings"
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
        className="pulse-icon-btn pulse-hub-discord"
        data-community-link="discord"
        href={DISCORD_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Join the Discord"
        title="Join the Discord"
      >
        <DiscordMark />
      </a>
      {onArrange ? (
        <button type="button" className="pulse-icon-btn pulse-bar-arrange" aria-label="Arrange the panel" title="Arrange the panel" onClick={onArrange}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
            <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" /><rect x="9" y="9" width="4.5" height="4.5" rx="1" />
          </svg>
        </button>
      ) : null}
      {onMoments ? (
        <button type="button" className="pulse-icon-btn pulse-bar-moments" aria-label="My Moments" title="My Moments" aria-pressed={momentsOpen}
          onClick={onMoments} onPointerEnter={onMomentsIntent} onFocus={onMomentsIntent}>
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M6 3.5h12v17l-6-4-6 4z" /></svg>
        </button>
      ) : null}
      <a
        className="pulse-primary-btn pulse-analytics-hub-cta"
        data-pulse-hub-cta="true"
        href={hub}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Open analytics hub"
        title="Browse full stream history, tracked channels, and deeper analytics"
      >
        <span><span className="pulse-hub-cta-lead">Analytics </span>Hub</span>
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
          <path d="M4 2h6v6M10 2 3 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
      {children}
    </div>
  )
}

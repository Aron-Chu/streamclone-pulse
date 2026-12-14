import { t } from './uiText.ts'
import type { ReactNode } from 'react'
import type { ClipPressNote } from '../shared/clipPressContract.ts'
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
  /**
   * Clip button board (10 Dec), from useClipPress; no Clip button without it. `press` presses Twitch's own
   * Clip control on the viewer's click, `intent` (hover or focus) starts loading its script, and `note` is
   * the one line above the bar after a press.
   */
  clip?: { note: ClipPressNote | null; press: () => void; intent: () => unknown }
  /** StreamPulse already knows the channel is offline: the button shows off and says why. */
  clipOff?: boolean
  /** 1c-E: the live chart carries the Hub row, so the bar drops its Hub button and Clip gets its word. */
  hubInChart?: boolean
  /** What opens from the bar over the panel, just above it: My Moments. */
  children?: ReactNode
}

/** Where the Hub link goes, from the bar or from the live chart's foot (1c-E). */
export const pulseHubHref = (backendUrl: string): string =>
  buildHubAnalyticsUrl(defaultWebAnalyticsBaseUrlForApi(backendUrl)) ?? `${DEFAULT_WEB_ANALYTICS_BASE_URL}/analytics`

/**
 * Pinned under the Pulse view the way Twitch pins its chat bar: settings and
 * quiet GitHub and Discord icons on the left (then Arrange, on the live panel, and the My
 * Moments bookmark and Clip), the Hub (the
 * bar's one filled button) on the right, unless the live chart carries the Hub row (1c-E). Their look is the shared button set (buttonSet.ts). Discord and the
 * Hub are real links to their pages (D2), so hover shows the address and a
 * middle click opens a background tab.
 */
export function PulseActionBar({ backendUrl, onOpenSettings, onSettingsIntent, menuOpen = false, onArrange, arranging = false, onMoments, onMomentsIntent, momentsOpen = false, clip, clipOff = false, hubInChart = false, children }: PulseActionBarProps) {
  const clipNote = clipOff ? { text: 'No live stream to clip', warn: false } : clip?.note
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
      {clip ? (
        // The clapperboard is drawn by the stylesheet, which also shows the word only when no Hub button follows.
        <button type="button" className="pulse-icon-btn pulse-bar-clip" aria-label={t('Clip the last moment on Twitch')}
          title={t('Clip the last moment on Twitch · Alt+X')} aria-disabled={clipOff}
          onClick={clipOff ? undefined : clip.press} onPointerEnter={clip.intent} onFocus={clip.intent}>
          <span>{t('Clip')}</span>
        </button>
      ) : null}
      {hubInChart ? null : (
      <a
        className="pulse-primary-btn pulse-analytics-hub-cta"
        data-pulse-hub-cta="true"
        href={hub}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('Open the Hub')}
        title="Browse full stream history, tracked channels, and deeper analytics"
      >
        <span>Hub</span>
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
          <path d="M4 2h6v6M10 2 3 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
      )}
      {clip ? <p className={`pulse-clip-note${clipNote?.warn ? ' pulse-note-warn' : ''}`} role="status" title={clipNote?.text}>{clipNote?.text}</p> : null}
      {children}
    </div>
  )
}

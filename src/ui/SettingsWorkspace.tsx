import { SupporterAccountSection } from '../options/SupporterAccountSection.tsx'
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { ProtectChannelSyncStatus, SettingsHostSection } from '../shared/messages.ts'
import { POLICY_LINKS } from '../shared/portalLinks.ts'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { backgroundErrorMessage } from '../shared/backgroundResponse.ts'
import {
  DEFAULT_KEEP_LOCAL_CACHE,
  clearSessionPulseCache,
  countSessionPulseEntries,
  getKeepLocalCache,
  getMomentPicturesEnabled,
  getVodJumpChartPinEnabled,
  MOMENT_PICTURES_KEY,
  setKeepLocalCache,
  setMomentPicturesEnabled,
  setVodJumpChartPinEnabled,
} from '../shared/storage.ts'
import {
  EXTENSION_DIAGNOSTICS_INGEST_ENABLED,
  isDiagnosticsConsentEnabled,
  setDiagnosticsConsentEnabled,
} from '../shared/diagnosticsConsent.ts'
import { momentPictures } from '../shared/momentPictureStore.ts'
import { ANALYTICS_CONSENT_STORAGE, parseAnalyticsConsent, prepareAnalyticsConsentGrant, readAnalyticsConsentState, requestAnalyticsConsentChange } from '../shared/analyticsConsent.ts'
import { EXTENSION_ANALYTICS_INGEST_ENABLED } from '../shared/extensionAnalytics.ts'
import { installedExtensionVersion } from '../shared/releaseManifest.ts'
import { compactViewerSamplingLabel, summarizeViewerSampling } from '../shared/viewerSamplingStatus.ts'
import { ChangelogCard, WhatsNewCard } from './ChangelogCard.tsx'
import { ACCENT_THEME_OPTIONS } from './overlayTheme.ts'
import { ChoicePicker } from './ChoicePicker.tsx'
import { DENSITY_OPTIONS, PLACEMENT_OPTIONS } from './preferenceOptions.ts'
import { AUTO_UPDATE_LABEL, DENSITY_LABEL, DOCK_LABEL, LIVE_SETTINGS_TITLE, PLACEMENT_LABEL, VOD_JUMP_PIN_LABEL } from './settingLabels.ts'
import { withDescriptions } from '../options/preferenceDescriptions.ts'
import { PulseSectionCard } from './PulseSectionCard.tsx'
import { usePulseHealth } from './usePulseHealth.ts'
import { usePulsePreferences } from './usePulsePreferences.ts'
import { PulseBannerControls } from './PulseBanner.tsx'
import { CHAT_CRESTS_KEY, CHAT_PAINT_MOTION_KEY, DEFAULT_CHAT_CRESTS, DEFAULT_CHAT_PAINT_MOTION } from '../shared/chatBadges.ts'
import { useChatBadgeListReceived } from '../options/useChatBadges.ts'

type UpdateCapability = 'loading' | 'supported' | 'browser' | 'development'


function useTransientStatus(): [string, (message?: string) => void] {
  const [status, setStatus] = useState('')
  const timerRef = useRef<number | null>(null)
  const show = useCallback((message = 'Saved') => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current)
    setStatus(message)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setStatus('')
    }, 1_500)
  }, [])
  useEffect(() => () => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current)
  }, [])
  return [status, show]
}

function useAdministrativeSettings() {
  const [keepCache, setKeepCacheState] = useState(DEFAULT_KEEP_LOCAL_CACHE)
  const [cacheEntryCount, setCacheEntryCount] = useState(0)
  const [cacheBusy, setCacheBusy] = useState(false)
  const [analyticsConsent, setAnalyticsConsentState] = useState(false)
  const [analyticsBusy, setAnalyticsBusy] = useState(false)
  const [analyticsAvailability, setAnalyticsAvailability] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [analyticsGrantPreparation, setAnalyticsGrantPreparation] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle')
  const analyticsSaving = useRef(false)
  const analyticsRevision = useRef(0)
  const analyticsMounted = useRef(false)
  const analyticsTicket = useRef<string | null>(null)
  const analyticsTicketRevision = useRef(0)
  const [diagnosticsConsent, setDiagnosticsConsentState] = useState(false)
  const [updateCapability, setUpdateCapability] = useState<UpdateCapability>('loading')
  const [updateStatus, setUpdateStatus] = useState('')
  const [savedStatus, showSavedStatus] = useTransientStatus()
  const [saveError, setSaveError] = useState<string | null>(null)

  const clearAnalyticsGrantPreparation = useCallback(() => {
    analyticsTicketRevision.current += 1
    analyticsTicket.current = null
    setAnalyticsGrantPreparation('idle')
  }, [])

  const prepareAnalyticsGrant = useCallback(() => {
    if (!EXTENSION_ANALYTICS_INGEST_ENABLED) return
    const revision = ++analyticsTicketRevision.current
    analyticsTicket.current = null
    setAnalyticsGrantPreparation('loading')
    void prepareAnalyticsConsentGrant().then(ticket => {
      if (!analyticsMounted.current || analyticsTicketRevision.current !== revision) return
      analyticsTicket.current = ticket
      setAnalyticsGrantPreparation('ready')
    }).catch(() => {
      if (analyticsMounted.current && analyticsTicketRevision.current === revision) {
        setAnalyticsGrantPreparation('unavailable')
      }
    })
  }, [])

  useEffect(() => {
    let mounted = true
    analyticsMounted.current = true
    const loadRevision = analyticsRevision.current
    const readAnalytics = async (revision: number) => {
      const state = await readAnalyticsConsentState().catch(() => 'unavailable' as const)
      if (!mounted || analyticsRevision.current !== revision) return
      if (state === 'unavailable') {
        clearAnalyticsGrantPreparation()
        setAnalyticsAvailability('unavailable')
        return
      }
      setAnalyticsConsentState(state === 'granted')
      setAnalyticsAvailability('ready')
      if (state === 'denied') prepareAnalyticsGrant()
      else clearAnalyticsGrantPreparation()
    }
    const onStorageChange = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area !== 'local' || !changes[ANALYTICS_CONSENT_STORAGE]) return
      const revision = ++analyticsRevision.current
      if (parseAnalyticsConsent(changes[ANALYTICS_CONSENT_STORAGE].newValue)?.granted !== true) {
        setAnalyticsConsentState(false)
        setAnalyticsAvailability('ready')
        prepareAnalyticsGrant()
        return
      }
      clearAnalyticsGrantPreparation()
      setAnalyticsAvailability('loading')
      void readAnalytics(revision)
    }
    chrome.storage.onChanged?.addListener?.(onStorageChange)
    // Consent must load independently: a failed or stalled cache/diagnostics
    // lookup must never make an existing analytics grant appear switched off.
    void readAnalytics(loadRevision)
    void Promise.all([
      getKeepLocalCache(),
      countSessionPulseEntries(),
      isDiagnosticsConsentEnabled(),
    ]).then(([storedCache, cacheCount, storedDiagnosticsConsent]) => {
      if (!mounted) return
      setKeepCacheState(storedCache)
      setCacheEntryCount(cacheCount)
      setDiagnosticsConsentState(storedDiagnosticsConsent)
    }).catch(() => { if (mounted) showSavedStatus('Could not load privacy settings') })
    void sendBackgroundMessage({ type: 'GET_UPDATE_CHECK_CAPABILITY' })
      .catch(() => null)
      .then(capability => {
        if (!mounted) return
        if (capability && 'type' in capability && capability.type === 'UPDATE_CHECK_CAPABILITY') {
          setUpdateCapability(capability.supported ? 'supported' : capability.managedBy)
        } else {
          setUpdateCapability('browser')
        }
      })
    return () => {
      mounted = false
      analyticsMounted.current = false
      analyticsTicketRevision.current += 1
      analyticsTicket.current = null
      chrome.storage.onChanged?.removeListener?.(onStorageChange)
    }
  }, [clearAnalyticsGrantPreparation, prepareAnalyticsGrant, showSavedStatus])

  async function persistSetting<T>(
    setter: (val: T) => void,
    previous: T,
    next: T,
    task: Promise<unknown>,
    errorMessage: string,
  ): Promise<void> {
    setter(next)
    setSaveError(null)
    try {
      await task
      showSavedStatus('Saved')
    } catch {
      setter(previous)
      setSaveError(errorMessage)
      showSavedStatus('Could not save')
    }
  }

  return {
    keepCache,
    cacheEntryCount,
    cacheBusy,
    analyticsConsent,
    analyticsBusy,
    analyticsAvailability,
    analyticsGrantPreparation,
    diagnosticsConsent,
    savedStatus,
    saveError,
    clearSaveError() {
      setSaveError(null)
    },
    updateCapability,
    updateStatus,
    setCache(enabled: boolean) {
      void persistSetting(
        setKeepCacheState,
        keepCache,
        enabled,
        setKeepLocalCache(enabled),
        'Could not update cache preference. Changes were reverted.',
      )
    },
    setAnalytics(enabled: boolean) {
      if (analyticsSaving.current) return
      const ticket = enabled ? analyticsTicket.current : undefined
      if (enabled && !ticket) return
      clearAnalyticsGrantPreparation()
      analyticsSaving.current = true
      const revision = ++analyticsRevision.current
      const previousAvailability = analyticsAvailability
      setAnalyticsBusy(true)
      setAnalyticsConsentState(enabled)
      setSaveError(null)
      void requestAnalyticsConsentChange(enabled, ticket ?? undefined).then(() => {
        if (analyticsRevision.current === revision) {
          setAnalyticsConsentState(enabled)
          setAnalyticsAvailability('ready')
          if (!enabled) prepareAnalyticsGrant()
        }
        showSavedStatus('Saved')
      }).catch(() => {
        if (analyticsRevision.current === revision) {
          setAnalyticsConsentState(analyticsConsent)
          setAnalyticsAvailability(previousAvailability === 'ready' ? 'ready' : 'unavailable')
          if (!analyticsConsent && previousAvailability === 'ready') prepareAnalyticsGrant()
        }
        setSaveError('Could not save analytics sharing. Please try again.')
        showSavedStatus('Could not save')
      }).finally(() => {
        analyticsSaving.current = false
        setAnalyticsBusy(false)
      })
    },
    retryAnalyticsGrant() {
      prepareAnalyticsGrant()
    },
    setDiagnostics(enabled: boolean) {
      void persistSetting(
        setDiagnosticsConsentState,
        diagnosticsConsent,
        enabled,
        setDiagnosticsConsentEnabled(enabled),
        'Could not update crash diagnostics sharing. Changes were reverted.',
      )
    },
    async clearCache(): Promise<void> {
      setCacheBusy(true)
      try {
        await clearSessionPulseCache()
        setCacheEntryCount(await countSessionPulseEntries())
        showSavedStatus('Cache cleared')
      } catch {
        showSavedStatus('Could not clear cache')
      } finally {
        setCacheBusy(false)
      }
    },
    async checkForUpdate(): Promise<void> {
      setUpdateStatus('Checking for updates…')
      try {
        const response = await sendBackgroundMessage({ type: 'CHECK_FOR_UPDATE' })
        const failure = backgroundErrorMessage(response, 'Could not check for updates')
        if (failure) return setUpdateStatus(failure)
        if (!('type' in response) || response.type !== 'UPDATE_CHECK') return setUpdateStatus('Could not check for updates')
        if (response.status === 'current') setUpdateStatus('StreamPulse is up to date')
        else if (response.status === 'update_available') setUpdateStatus(response.version ? `Update ${response.version} is available` : 'An update is available')
        else if (response.status === 'throttled') setUpdateStatus('The browser is checking automatically')
        else if (response.status === 'unsupported') setUpdateStatus('Updates are managed by the browser')
        else setUpdateStatus('Could not check for updates')
      } catch {
        setUpdateStatus('Could not check for updates')
      }
    },
  }
}

export function SettingsWorkspace({
  activeSection = 'pulse',
  developerTools,
  supporterPerks,
}: {
  activeSection?: SettingsHostSection
  developerTools?: ReactNode
  /** Verified by the settings page's Supporter banner; unlocks emote rain. Undefined until it answers. */
  supporterPerks?: boolean
}) {
  const preferences = usePulsePreferences()
  const administrative = useAdministrativeSettings()
  const health = usePulseHealth()
  const visibleSection = activeSection === 'developer' && !developerTools ? 'pulse' : activeSection

  return (
    <div
      className={`pulse-settings-panel pulse-density-${preferences.density}`}
      data-settings-workspace="true"
      data-settings-surface="internal-host"
      data-settings-active-section={visibleSection}
      data-pulse-density={preferences.density}
    >
      <main className="pulse-settings-sections" id="settings-content" tabIndex={-1}>
        {preferences.status || administrative.savedStatus ? (
          <span
            className={(preferences.status || administrative.savedStatus).includes('Could not')
              ? 'pulse-settings-status-fail'
              : 'pulse-settings-saved'}
            role="status"
          >
            {preferences.status || administrative.savedStatus}
          </span>
        ) : null}

        <div
          key={visibleSection}
          className="pulse-settings-section-stage"
          data-settings-section-stage={visibleSection}
        >
          {visibleSection === 'pulse' ? (
            <PulseExperienceSection preferences={preferences} health={health} supporterPerks={supporterPerks} />
          ) : null}
          {visibleSection === 'privacy' ? (
            <PrivacySection settings={administrative} />
          ) : null}
          {visibleSection === 'updates' ? (
            <UpdatesSection settings={administrative} />
          ) : null}
          {visibleSection === 'supporter' ? <SupporterAccountSection /> : null}
          {visibleSection === 'developer' ? developerTools : null}
        </div>
      </main>
    </div>
  )
}

type PulsePreferences = ReturnType<typeof usePulsePreferences>
type PulseHealth = ReturnType<typeof usePulseHealth>
type AdministrativeSettings = ReturnType<typeof useAdministrativeSettings>

function SectionIntro({ title, copy }: { title: string; copy: string }) {
  return (
    <header className="pulse-settings-page-intro">
      <h2>{title}</h2>
      <p>{copy}</p>
    </header>
  )
}

function PulseExperienceSection({ preferences, health, supporterPerks }: { preferences: PulsePreferences; health: PulseHealth; supporterPerks: boolean | undefined }) {
  const reachable = health.health?.ok === true
  const apiStatus = health.checking ? 'checking' : reachable ? 'connected' : 'unreachable'
  const sampler = summarizeViewerSampling(reachable ? health.health?.viewerSampling : undefined)
  return (
    <section data-settings-section="pulse" className="pulse-settings-page-section">
      <SectionIntro title="Pulse on Twitch" copy="Control how Pulse looks, refreshes, and docks alongside Twitch chat." />

      <PulseSectionCard title="Connection" headingLevel={3}>
        <div className="pulse-settings-host-connection">
          <span className={`pulse-settings-status-dot pulse-settings-status-dot-${apiStatus}`} aria-hidden="true" />
          <span>
            <strong data-api-status={apiStatus}>{reachable ? 'Connected to StreamPulse' : health.checking ? 'Checking connection' : health.error ? 'Extension disconnected' : 'API unreachable'}</strong>
            <small data-sampler-status={sampler.state}>Viewer counts · {reachable ? compactViewerSamplingLabel(sampler) : 'Unknown'}</small>
          </span>
          <button type="button" className="pulse-secondary-btn" disabled={health.checking} onClick={() => void health.refresh(true)}>
            {health.checking ? 'Testing…' : 'Test connection'}
          </button>
        </div>
        {health.error ? <p className="pulse-settings-hint" role="status">{health.error}</p> : null}
      </PulseSectionCard>

      <PulseSectionCard title={LIVE_SETTINGS_TITLE} headingLevel={3}>
        <ToggleRow
          id="settings-auto-update"
          label={AUTO_UPDATE_LABEL}
          hint="Auto-update live activity and viewer metrics continuously on open channels."
          checked={preferences.autoUpdate}
          onChange={preferences.setAutoUpdate}
        />
        <ToggleRow
          id="settings-chat-dock"
          label={DOCK_LABEL}
          hint={preferences.placement === 'sidebar' ? 'Show a mini Pulse dock when Twitch chat is hidden.' : 'Docking needs Sidebar placement.'}
          checked={preferences.dock}
          disabled={preferences.placement !== 'sidebar'}
          onChange={preferences.setDock}
        />
        <StoredToggleRow
          id="settings-vod-jump-chart-pin"
          label={VOD_JUMP_PIN_LABEL}
          hint="Keep playback seeking enabled while optionally pinning the jumped-to offset in the activity chart."
          read={getVodJumpChartPinEnabled}
          write={setVodJumpChartPinEnabled}
        />
      </PulseSectionCard>

      <LegacyWatchlistReviewCard />

      <PulseSectionCard title="Appearance & placement" headingLevel={3}>
        <PulseBannerControls perks={supporterPerks} />
        <ChatCrestToggles />
        <div className="pulse-settings-field">
          <span className="pulse-settings-label">Accent</span>
          <ChoicePicker
            kind="accent"
            variant="detailed"
            groupLabel="Accent theme"
            options={withDescriptions('accent', ACCENT_THEME_OPTIONS)}
            value={preferences.accent}
            onChange={next => void preferences.setAccent(next)}
          />
        </div>
        <div className="pulse-settings-field">
          <span className="pulse-settings-label">{DENSITY_LABEL}</span>
          <ChoicePicker
            kind="density"
            variant="detailed"
            groupLabel={DENSITY_LABEL}
            options={withDescriptions('density', DENSITY_OPTIONS)}
            value={preferences.density}
            onChange={next => void preferences.setDensity(next)}
          />
        </div>
        <div className="pulse-settings-field">
          <span className="pulse-settings-label">{PLACEMENT_LABEL}</span>
          <ChoicePicker
            kind="placement"
            variant="detailed"
            groupLabel={PLACEMENT_LABEL}
            options={withDescriptions('placement', PLACEMENT_OPTIONS).map(option => ({
              ...option,
              icon: <span className="pulse-placement-icon" data-placement={option.value} aria-hidden="true" />,
            }))}
            value={preferences.placement}
            onChange={next => void preferences.setPlacement(next)}
          />
        </div>
      </PulseSectionCard>
    </section>
  )
}

function LegacyWatchlistReviewCard() {
  const [legacyChannels, setLegacyChannels] = useState<string[]>([])
  const [channelStates, setChannelStates] = useState<Record<string, ProtectChannelSyncStatus>>({})
  const [busyLogin, setBusyLogin] = useState<string | null>(null)
  const [status, setStatus] = useState('')

  useEffect(() => {
    let mounted = true
    void sendBackgroundMessage({ type: 'LIST_WATCHLIST' })
      .then(response => {
        if (!mounted || !response || !('type' in response) || response.type !== 'WATCHLIST') return
        setLegacyChannels(response.sync?.legacyUnconfirmed ?? [])
        setChannelStates(response.sync?.channels ?? {})
      })
      .catch(() => undefined)
    return () => { mounted = false }
  }, [])

  if (legacyChannels.length === 0 && !status) return null

  async function handleAction(login: string, action: 'confirm' | 'remove'): Promise<void> {
    setBusyLogin(login)
    setStatus('')
    try {
      const response = await sendBackgroundMessage({
        type: action === 'confirm' ? 'ADD_WATCHLIST' : 'REMOVE_WATCHLIST',
        login,
      })
      const failure = backgroundErrorMessage(response, 'Could not update saved channel')
      if (failure || !('type' in response) || response.type !== 'WATCHLIST') {
        setStatus(failure ?? 'Could not update saved channel')
        return
      }
      setLegacyChannels(response.sync?.legacyUnconfirmed ?? [])
      setChannelStates(response.sync?.channels ?? {})
      if (action === 'remove') {
        setStatus(`Removed ${login}`)
      } else {
        const channelState = response.sync?.channels?.[login]?.state
        setStatus(
          channelState === 'protected'
            ? `Confirmed and synced ${login}`
            : channelState === 'cap'
              ? `Watchlist is full. Free a slot, then try again for ${login}.`
              : channelState === 'unauthorized'
                ? `Confirmed ${login}; connect your device to finish syncing`
                : `Confirmed ${login}; sync will retry automatically`,
        )
      }
    } catch {
      setStatus('Could not update saved channel')
    } finally {
      setBusyLogin(null)
    }
  }

  return (
    <PulseSectionCard title="Saved channels to confirm" headingLevel={3}>
      <div data-legacy-watchlist-review="true">
        {legacyChannels.length > 0 ? (
          <>
            <p className="pulse-settings-hint">
              These channels came from an earlier version of Pulse and were not synced automatically. Confirm the ones you want to protect, or remove any you do not recognize.
            </p>
            <ul className="pulse-settings-watchlist">
              {legacyChannels.map(login => {
                const isCap = channelStates[login]?.state === 'cap'
                return (
                  <li key={login} data-legacy-watchlist-channel={login} data-legacy-watchlist-state={channelStates[login]?.state ?? 'pending_confirmation'}>
                    <span>
                      <strong>{login}</strong>
                      <small>
                        {isCap
                          ? 'Watchlist is full. Free a slot, then try again.'
                          : 'Saved locally · waiting for your confirmation'}
                      </small>
                    </span>
                    <div className="pulse-settings-actions-row">
                      <button
                        type="button"
                        className="pulse-secondary-btn"
                        disabled={busyLogin !== null}
                        onClick={() => void handleAction(login, 'confirm')}
                      >
                        {busyLogin === login ? 'Syncing…' : isCap ? 'Try again' : 'Confirm & sync'}
                      </button>
                      <button
                        type="button"
                        className="pulse-link-btn"
                        disabled={busyLogin !== null}
                        onClick={() => void handleAction(login, 'remove')}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        ) : null}
        {status ? <p className="pulse-settings-hint" role="status">{status}</p> : null}
      </div>
    </PulseSectionCard>
  )
}

/** A switch stored on its own key: loads before it can be flipped, and reverts if saving fails. */
/** Viewer controls only appear after this build receives a verified public list. */
export function ChatCrestToggles() {
  const [received] = useChatBadgeListReceived()
  const [crests, setCrests] = useState(DEFAULT_CHAT_CRESTS)
  const [motion, setMotion] = useState(DEFAULT_CHAT_PAINT_MOTION)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  useEffect(() => {
    let mounted = true
    void chrome.storage.sync.get([CHAT_CRESTS_KEY, CHAT_PAINT_MOTION_KEY]).then(stored => {
      if (!mounted) return
      setCrests((stored[CHAT_CRESTS_KEY] ?? DEFAULT_CHAT_CRESTS) !== false)
      setMotion((stored[CHAT_PAINT_MOTION_KEY] ?? DEFAULT_CHAT_PAINT_MOTION) === true)
    }).catch(() => undefined)
    return () => { mounted = false }
  }, [])
  if (!received) return null
  async function save(key: string, next: boolean, apply: (value: boolean) => void, previous: boolean) {
    setSaving(true)
    setStatus('')
    apply(next)
    try {
      await chrome.storage.sync.set({ [key]: next })
      setStatus('Saved')
    } catch {
      apply(previous)
      setStatus('Could not save; changes were reverted.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div data-settings-chat-crests="true">
      <ToggleRow id="settings-chat-crests" label="Show Supporter crests in chat"
        hint="Show crests and name paints for Supporters who chose to be visible. The public list is downloaded without the chat name."
        checked={crests} disabled={saving} onChange={next => save(CHAT_CRESTS_KEY, next, setCrests, crests)} />
      <ToggleRow id="settings-chat-paint-motion" label="Animate paints in chat"
        hint="Always still when your system asks for reduced motion."
        checked={motion} disabled={saving || !crests} onChange={next => save(CHAT_PAINT_MOTION_KEY, next, setMotion, motion)} />
      {status ? <span className="pulse-settings-hint" role="status">{status}</span> : null}
    </div>
  )
}

function StoredToggleRow({ id, label, hint, read, write }: {
  id: string
  label: string
  hint: string
  read: () => Promise<boolean>
  write: (enabled: boolean) => Promise<void>
}) {
  const [enabled, setEnabled] = useState(true)
  const [status, setStatus] = useState('')
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let mounted = true
    void read().then(value => {
      if (!mounted) return
      setEnabled(value)
      setLoaded(true)
    }).catch(() => {
      if (mounted) setStatus('Could not load this setting')
    })
    return () => { mounted = false }
  }, [])
  async function update(next: boolean): Promise<void> {
    const previous = enabled
    setEnabled(next)
    setStatus('')
    try {
      await write(next)
      setStatus('Saved')
    } catch {
      setEnabled(previous)
      setStatus('Could not save; changes were reverted.')
    }
  }
  return (
    <>
      <ToggleRow
        id={id}
        label={label}
        hint={hint}
        checked={enabled}
        disabled={!loaded}
        onChange={update}
      />
      {status ? <span className="pulse-settings-hint" role="status">{status}</span> : null}
    </>
  )
}

/**
 * Turning Moment pictures off keeps no new ones; the pictures already kept
 * with saves and History stay until removed here (or with their moment).
 */
function KeptPicturesOffer() {
  const [kept, setKept] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let mounted = true
    const refresh = () => void Promise.all([getMomentPicturesEnabled(), momentPictures.count()])
      .then(([on, count]) => { if (mounted) setKept(on ? 0 : count) }).catch(() => undefined)
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'sync' && MOMENT_PICTURES_KEY in changes) refresh()
    }
    refresh()
    chrome.storage?.onChanged?.addListener(changed)
    return () => {
      mounted = false
      chrome.storage?.onChanged?.removeListener(changed)
    }
  }, [])
  if (!kept) return null
  return (
    <div className="pulse-settings-cache-meta" data-kept-pictures>
      <span>{kept} saved picture{kept === 1 ? ' is' : 's are'} still kept.</span>
      <button type="button" className="pulse-link-btn" disabled={busy} onClick={() => {
        setBusy(true)
        void momentPictures.clear().then(() => setKept(0)).catch(() => undefined).finally(() => setBusy(false))
      }}>
        {busy ? 'Removing…' : 'Remove pictures'}
      </button>
    </div>
  )
}

function PrivacySection({ settings }: { settings: AdministrativeSettings }) {
  return (
    <section data-settings-section="privacy" className="pulse-settings-page-section">
      <SectionIntro title="Privacy & Data" copy="Choose what stays in this browser and clear temporary Pulse data at any time." />
      {settings.saveError ? (
        <div
          className="pulse-settings-error-banner"
          role="alert"
        >
          <span>{settings.saveError}</span>
          <button
            type="button"
            className="pulse-settings-error-banner-dismiss pulse-link-btn"
            onClick={settings.clearSaveError}
          >
            Dismiss
          </button>
        </div>
      ) : null}
      <PulseSectionCard title="Local data" headingLevel={3}>
        <ToggleRow
          label="Cache recently viewed channel data"
          hint="Keep temporary Pulse snapshots in browser session storage for the current browser session."
          checked={settings.keepCache}
          onChange={settings.setCache}
        />
        <div className="pulse-settings-cache-meta">
          <span>{settings.cacheEntryCount} cached channel{settings.cacheEntryCount === 1 ? '' : 's'}</span>
          <button type="button" className="pulse-link-btn" disabled={settings.cacheBusy || settings.cacheEntryCount === 0} onClick={() => void settings.clearCache()}>
            {settings.cacheBusy ? 'Clearing…' : 'Clear'}
          </button>
        </div>
        <StoredToggleRow
          id="settings-moment-pictures"
          label="Moment pictures"
          hint="Frames of what you watch, for Top Moments and kept with your saves and History. On this device only, never uploaded."
          read={getMomentPicturesEnabled}
          write={setMomentPicturesEnabled}
        />
        <KeptPicturesOffer />
      </PulseSectionCard>
      {(EXTENSION_ANALYTICS_INGEST_ENABLED || EXTENSION_DIAGNOSTICS_INGEST_ENABLED) ? (
        <PulseSectionCard title="Optional sharing" headingLevel={3}>
          {EXTENSION_ANALYTICS_INGEST_ENABLED ? (
            <>
              <ToggleRow label="Share anonymous product usage" hint="Shares when Pulse receives data without a reported error and when a panel rendering error is shown. StreamPulse sends aggregate counts to PostHog to improve the extension. Turning this off stops new events from this browser. Events already sent to StreamPulse may still be added to totals sent to PostHog. PostHog keeps these events for six calendar months, then permanently deletes expired events at the following monthly cleanup." checked={settings.analyticsConsent} disabled={settings.analyticsBusy || settings.analyticsAvailability !== 'ready' || (!settings.analyticsConsent && settings.analyticsGrantPreparation !== 'ready')} onChange={settings.setAnalytics} />
              {settings.analyticsAvailability !== 'ready' ? (
                <div>
                  <p role="status">{settings.analyticsAvailability === 'loading' ? 'Checking your saved analytics choice…' : 'Unable to check your saved analytics choice.'}</p>
                  <button type="button" className="pulse-link-btn" disabled={settings.analyticsBusy} onClick={() => settings.setAnalytics(false)}>Turn off sharing</button>
                </div>
              ) : null}
              {settings.analyticsAvailability === 'ready' && !settings.analyticsConsent && settings.analyticsGrantPreparation !== 'ready' ? (
                <div>
                  <p role="status">{settings.analyticsGrantPreparation === 'unavailable' ? 'Unable to prepare the sharing control.' : 'Preparing the sharing control…'}</p>
                  {settings.analyticsGrantPreparation === 'unavailable' ? <button type="button" className="pulse-link-btn" disabled={settings.analyticsBusy} onClick={settings.retryAnalyticsGrant}>Try again</button> : null}
                </div>
              ) : null}
            </>
          ) : null}
          {EXTENSION_DIAGNOSTICS_INGEST_ENABLED ? <ToggleRow label="Share crash diagnostics" checked={settings.diagnosticsConsent} onChange={settings.setDiagnostics} /> : null}
        </PulseSectionCard>
      ) : null}
      <div className="pulse-settings-policy-links">
        <a className="pulse-settings-policy-link" href={POLICY_LINKS.privacy} target="_blank" rel="noreferrer">Read the privacy policy ↗</a>
        <a className="pulse-settings-policy-link" href={POLICY_LINKS.terms} target="_blank" rel="noreferrer">Terms of use ↗</a>
      </div>
    </section>
  )
}

function UpdatesSection({ settings }: { settings: AdministrativeSettings }) {
  // The What's new card leads; the release list starts folded under it. See all
  // changes unfolds this version's notes, scrolls to them and moves focus there.
  const [seeAll, setSeeAll] = useState(0)
  const historyRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const history = historyRef.current
    if (!seeAll || !history) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    history.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    history.querySelector<HTMLElement>('.pulse-changelog-release[data-changelog-open="true"] .pulse-changelog-toggle')?.focus({ preventScroll: true })
  }, [seeAll])
  return (
    <section data-settings-section="updates" className="pulse-settings-page-section">
      <SectionIntro title="Updates & Changelog" copy="Review the installed build, check update handling, and inspect every published release note." />
      <div className="pulse-settings-version-card">
        <span><small>Installed version</small><strong>v{installedExtensionVersion()}</strong></span>
        <span className="pulse-settings-update-copy">
          {settings.updateCapability === 'loading' ? 'Checking browser update support…' : null}
          {settings.updateCapability === 'supported' ? 'Automatic browser updates are enabled.' : null}
          {settings.updateCapability === 'browser' ? 'Updates are managed by this browser.' : null}
          {settings.updateCapability === 'development' ? 'Development builds update when rebuilt and reloaded.' : null}
        </span>
        {settings.updateCapability === 'supported' ? (
          <button type="button" className="pulse-secondary-btn" onClick={() => void settings.checkForUpdate()}>Check now</button>
        ) : null}
      </div>
      {settings.updateStatus ? <span className="pulse-settings-hint" role="status">{settings.updateStatus}</span> : null}
      <WhatsNewCard onSeeAll={() => setSeeAll(count => count + 1)} />
      <div ref={historyRef} className="pulse-settings-history">
        <ChangelogCard key={seeAll} variant="history" startCollapsed={seeAll === 0} />
      </div>
    </section>
  )
}

function ToggleRow({
  id,
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  id?: string
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void | Promise<void>
}) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const hintId = `${inputId}-hint`
  return (
    <div className="pulse-settings-toggle-row">
      <div>
        <label className="pulse-settings-label" htmlFor={inputId}>{label}</label>
        {hint ? <span className="pulse-settings-hint" id={hintId}>{hint}</span> : null}
      </div>
      <input
        id={inputId}
        type="checkbox"
        className="pulse-settings-toggle"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onChange={event => void onChange(event.target.checked)}
      />
    </div>
  )
}

import { t } from './uiText.ts'
import { ButtonIcon } from './ButtonIcon.tsx'
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { ProtectChannelSyncStatus } from '../shared/messages.ts'
import { PREVIEW_LINKS } from '../shared/portalLinks.ts'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { backgroundErrorMessage } from '../shared/backgroundResponse.ts'
import {
  DEFAULT_KEEP_LOCAL_CACHE,
  clearSessionPulseCache,
  countSessionPulseEntries,
  getKeepLocalCache,
  getMomentPicturesEnabled,
  MOMENT_PICTURES_KEY,
  setKeepLocalCache,
} from '../shared/storage.ts'
import {
  DIAGNOSTICS_CONSENT_STORAGE,
  diagnosticsOffered,
  isDiagnosticsConsentEnabled,
  parseDiagnosticsConsent,
  setDiagnosticsConsentEnabled,
} from '../shared/diagnosticsConsent.ts'
import { momentPictures } from '../shared/momentPictureStore.ts'
import { ANALYTICS_CONSENT_STORAGE, parseAnalyticsConsent, prepareAnalyticsConsentGrant, readAnalyticsConsentState, requestAnalyticsConsentChange } from '../shared/analyticsConsent.ts'
import { EXTENSION_ANALYTICS_INGEST_ENABLED } from '../shared/extensionAnalytics.ts'
import { CURRENT_RELEASE } from '../shared/releaseManifest.ts'
import { ChangelogCard } from './ChangelogCard.tsx'
import { SAVE_FAILED, SaveStatus, useSaveStatus, type SaveState } from './SaveStatus.tsx'
import { SwitchRow, type PageParts } from './settingsWindow/sections.tsx'
import { CHAT_CRESTS_KEY, CHAT_NAME_EFFECTS_KEY, CHAT_PAINT_MOTION_KEY, DEFAULT_CHAT_CRESTS, DEFAULT_CHAT_PAINT_MOTION, chatNameEffectsMode, type ChatNameEffectsMode } from '../shared/chatBadges.ts'
import { ChoicePicker, type ChoiceOption } from './ChoicePicker.tsx'
import { useChatBadgeListReceived } from '../options/useChatBadges.ts'

/**
 * The StreamPulse page's own rows (board settings-window, Phase 2). The page
 * shows the Settings window (SettingsPage), and these run there in place of
 * its ↗ rows: they read what a Twitch tab can't (kept pictures, the session
 * cache, sharing choices, every release note). They are written as the
 * window's rows, so the page and the window look and read alike.
 */
export function usePageParts(extra?: Partial<PageParts>): PageParts {
  const settings = useAdministrativeSettings()
  return {
    legacyWatchlist: <LegacyWatchlistReviewCard />,
    keptPictures: <KeptPicturesOffer />,
    cache: <CacheRows settings={settings} />,
    sharing: EXTENSION_ANALYTICS_INGEST_ENABLED || diagnosticsOffered() ? <SharingCard settings={settings} /> : null,
    inTheWorks: <InTheWorksCard />,
    releasePreview: <ReleasePreview />,
    releaseNotes: <ReleaseNotes />,
    chat: <ChatCrestToggles />,
    ...extra,
  }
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
  const diagnosticsRevision = useRef(0)
  const [loadError, setLoadError] = useState(false)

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
    const diagnosticsLoadRevision = diagnosticsRevision.current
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
    const readDiagnostics = async (revision: number) => {
      const enabled = await isDiagnosticsConsentEnabled().catch(() => false)
      if (mounted && diagnosticsRevision.current === revision) setDiagnosticsConsentState(enabled)
    }
    const onStorageChange = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area !== 'local') return
      if (changes[DIAGNOSTICS_CONSENT_STORAGE]) {
        const diagRev = ++diagnosticsRevision.current
        if (!diagnosticsOffered() || parseDiagnosticsConsent(changes[DIAGNOSTICS_CONSENT_STORAGE].newValue)?.enabled !== true) {
          setDiagnosticsConsentState(false)
        } else {
          void readDiagnostics(diagRev)
        }
      }
      if (!changes[ANALYTICS_CONSENT_STORAGE]) return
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
    // A stalled or failed cache read must not hide either saved sharing choice.
    void readAnalytics(loadRevision)
    void readDiagnostics(diagnosticsLoadRevision)
    void Promise.all([getKeepLocalCache(), countSessionPulseEntries()]).then(([storedCache, cacheCount]) => {
      if (!mounted) return
      setKeepCacheState(storedCache)
      setCacheEntryCount(cacheCount)
    }).catch(() => { if (mounted) setLoadError(true) })
    return () => {
      mounted = false
      analyticsMounted.current = false
      analyticsTicketRevision.current += 1
      analyticsTicket.current = null
      chrome.storage.onChanged?.removeListener?.(onStorageChange)
    }
  }, [clearAnalyticsGrantPreparation, prepareAnalyticsGrant])

  /** Shows the change at once and reverts it if the write fails; resolves to whether it saved. */
  async function persistSetting<T>(setter: (val: T) => void, previous: T, next: T, task: Promise<unknown>): Promise<boolean> {
    setter(next)
    try {
      await task
      return true
    } catch {
      setter(previous)
      return false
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
    loadError,
    setCache(enabled: boolean) {
      return persistSetting(setKeepCacheState, keepCache, enabled, setKeepLocalCache(enabled))
    },
    /** Undefined when no write starts (one is already running, or a grant is not ready). */
    setAnalytics(enabled: boolean): Promise<boolean> | undefined {
      if (analyticsSaving.current) return
      const ticket = enabled ? analyticsTicket.current : undefined
      if (enabled && !ticket) return
      clearAnalyticsGrantPreparation()
      analyticsSaving.current = true
      const revision = ++analyticsRevision.current
      const previousAvailability = analyticsAvailability
      setAnalyticsBusy(true)
      setAnalyticsConsentState(enabled)
      return requestAnalyticsConsentChange(enabled, ticket ?? undefined).then(() => {
        if (analyticsRevision.current === revision) {
          setAnalyticsConsentState(enabled)
          setAnalyticsAvailability('ready')
          if (!enabled) prepareAnalyticsGrant()
        }
        return true
      }, () => {
        if (analyticsRevision.current === revision) {
          setAnalyticsConsentState(analyticsConsent)
          setAnalyticsAvailability(previousAvailability === 'ready' ? 'ready' : 'unavailable')
          if (!analyticsConsent && previousAvailability === 'ready') prepareAnalyticsGrant()
        }
        return false
      }).finally(() => {
        analyticsSaving.current = false
        setAnalyticsBusy(false)
      })
    },
    retryAnalyticsGrant() {
      prepareAnalyticsGrant()
    },
    setDiagnostics(enabled: boolean) {
      const revision = ++diagnosticsRevision.current
      const previous = diagnosticsConsent
      setDiagnosticsConsentState(enabled)
      return setDiagnosticsConsentEnabled(enabled).then(() => true, () => {
        if (diagnosticsRevision.current === revision) setDiagnosticsConsentState(previous)
        return false
      })
    },
    async clearCache(): Promise<boolean> {
      setCacheBusy(true)
      try {
        await clearSessionPulseCache()
        setCacheEntryCount(await countSessionPulseEntries())
        return true
      } catch {
        return false
      } finally {
        setCacheBusy(false)
      }
    },
  }
}

type AdministrativeSettings = ReturnType<typeof useAdministrativeSettings>

/** As in the window: a switch shows its own change, so only a failure is written out. */
function Failed({ state, copy = SAVE_FAILED }: { state: SaveState; copy?: string }) {
  return state === 'failed' ? <span className="pulse-sw-hint pulse-save-failure" role="alert">{copy}</span> : null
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
    <div className="pulse-sw-row pulse-sw-indent" data-kept-pictures>
      <span>{kept} saved picture{kept === 1 ? ' is' : 's are'} still kept.</span>
      <button type="button" className="pulse-secondary-btn" disabled={busy} onClick={() => {
        setBusy(true)
        void momentPictures.clear().then(() => setKept(0)).catch(() => undefined).finally(() => setBusy(false))
      }}>
        {busy ? 'Removing…' : 'Remove pictures'}
      </button>
    </div>
  )
}

/** Cache recently viewed channel data: the switch, then how much is kept and Clear. */
function CacheRows({ settings }: { settings: AdministrativeSettings }) {
  const [cacheSave, reportCache] = useSaveStatus()
  const [clearSave, reportClear] = useSaveStatus()
  const count = settings.cacheEntryCount
  return <>
    <SwitchRow
      label="Cache recently viewed channel data"
      hint="Keep temporary Pulse snapshots in browser session storage for the current browser session."
      note={settings.loadError ? <span className="pulse-sw-hint pulse-save-failure" role="status">Could not load privacy settings</span> : <Failed state={cacheSave} />}
      checked={settings.keepCache}
      onChange={next => settings.setCache(next).then(reportCache)}
    />
    <div className="pulse-sw-row pulse-sw-indent" data-cache-count>
      <span>
        {count} cached channel{count === 1 ? '' : 's'}
        <Failed state={clearSave} copy="Could not clear cache" />
      </span>
      <button type="button" className="pulse-secondary-btn" aria-busy={settings.cacheBusy || undefined} disabled={settings.cacheBusy || count === 0} onClick={() => void settings.clearCache().then(reportClear)}>
        {settings.cacheBusy ? 'Clearing…' : 'Clear'}
      </button>
    </div>
  </>
}

/** Share usage and Share crash diagnostics: they change what leaves this computer. */
function SharingCard({ settings }: { settings: AdministrativeSettings }) {
  const [analyticsSave, reportAnalytics] = useSaveStatus()
  const [diagnosticsSave, reportDiagnostics] = useSaveStatus()
  const changeAnalytics = (enabled: boolean) => settings.setAnalytics(enabled)?.then(reportAnalytics)
  const waiting = settings.analyticsAvailability !== 'ready'
    ? settings.analyticsAvailability === 'loading' ? 'Checking your saved analytics choice…' : 'Unable to check your saved analytics choice.'
    : !settings.analyticsConsent && settings.analyticsGrantPreparation !== 'ready'
      ? settings.analyticsGrantPreparation === 'unavailable' ? 'Unable to prepare the sharing control.' : 'Preparing the sharing control…'
      : ''
  return (
    <div className="pulse-sw-card">
      <p className="pulse-sw-ct">Optional sharing</p>
      {EXTENSION_ANALYTICS_INGEST_ENABLED ? <>
        <SwitchRow
          label="Share anonymous product usage"
          hint="Shares when Pulse receives data without a reported error and when a panel rendering error is shown. StreamPulse sends aggregate counts to PostHog to improve the extension. Turning this off stops new events from this browser. Events already sent to StreamPulse may still be added to totals sent to PostHog. PostHog’s event retention period is six months; it removes expired events in monthly batches once a calendar month has expired, so some events can remain for up to about two additional months and backup copies for about two weeks after deletion."
          note={<>
            {waiting ? <span className="pulse-sw-hint" role="status">{waiting}</span> : null}
            <Failed state={analyticsSave} copy="Could not save analytics sharing. Please try again." />
          </>}
          checked={settings.analyticsConsent}
          disabled={settings.analyticsBusy || settings.analyticsAvailability !== 'ready' || (!settings.analyticsConsent && settings.analyticsGrantPreparation !== 'ready')}
          onChange={changeAnalytics}
        />
        {settings.analyticsAvailability !== 'ready' ? (
          <div className="pulse-sw-foot"><button type="button" className="pulse-quiet-btn" disabled={settings.analyticsBusy} onClick={() => void changeAnalytics(false)}>Turn off sharing</button></div>
        ) : settings.analyticsGrantPreparation === 'unavailable' && !settings.analyticsConsent ? (
          <div className="pulse-sw-foot"><button type="button" className="pulse-quiet-btn" disabled={settings.analyticsBusy} onClick={settings.retryAnalyticsGrant}>{t('Try again')}</button></div>
        ) : null}
      </> : null}
      {diagnosticsOffered() ? (
        <SwitchRow
          label="Share crash diagnostics"
          hint="Help fix bugs by sharing which part failed, the error type, code locations, extension version and browser. Reports exclude error text, chat, channel names, page addresses and debug logs. StreamPulse forwards reports to Sentry, which stores them in the United States for 90 days. Turning this off stops new reports."
          note={<Failed state={diagnosticsSave} />}
          checked={settings.diagnosticsConsent} onChange={next => settings.setDiagnostics(next).then(reportDiagnostics)} />
      ) : null}
    </div>
  )
}

function ReleasePreview() {
  const preview = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (CURRENT_RELEASE?.version !== '0.3.3') return
    let active = true
    void import('../supporter/wallpaper/spotlight.ts').then(({ mountSpotlight }) => {
      if (active && preview.current) mountSpotlight(preview.current, null, () => { window.location.hash = 'wallpapers' })
    }).catch(() => { /* The text release notes remain available. */ })
    return () => { active = false }
  }, [])
  return <div ref={preview} />
}

/** Every published release, folded, under the window's What's new. */
function ReleaseNotes() {
  return (
    <div className="pulse-sw-notes">
      <p className="pulse-sw-ct">{t('All release notes')}</p>
      <ChangelogCard variant="history" startCollapsed />
    </div>
  )
}

/** B1 (30 Nov): each hint on Pulse on Twitch is one line, word for word from the board. */
const HINTS = {
  dock: 'Floats on the right until chat is back.',
  accent: 'The active tab and the Hub button.',
  chatEffects: 'Messages that start with gold: or wave: show in colour or move once.',
  // Shown in Privacy & data, and word for word in Quick settings.
  momentPictures: 'Frames for Top moments, saves and History. Kept on this device.',
  crests: 'Crests and name paints for Supporters who chose to be seen.',
  paintMotion: 'Always still with reduced motion.',
  nameEffects: 'Calm plays only the quiet part of each effect, with no particles. Off shows crest and paint only.',
} as const

const NAME_EFFECTS_OPTIONS: ReadonlyArray<ChoiceOption<ChatNameEffectsMode>> = [
  { value: 'full', label: 'Full' },
  { value: 'calm', label: 'Calm' },
  { value: 'off', label: 'Off' },
]

/**
 * Channels an earlier version saved on this device but never synced: each
 * waits here for Confirm & sync or Remove, and nothing is added for the user.
 * Shown at the top of Panel on the StreamPulse page, and only while one waits.
 */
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
    <div className="pulse-sw-card" data-legacy-watchlist-review="true">
      <p className="pulse-sw-ct">Saved channels to confirm</p>
      {legacyChannels.length > 0 ? <>
        <p className="pulse-settings-hint">
          These channels came from an earlier version of Pulse and were not synced automatically. Confirm the ones you want to protect, or remove any you do not recognize.
        </p>
        {legacyChannels.map(login => {
          const isCap = channelStates[login]?.state === 'cap'
          return (
            <div key={login} className="pulse-sw-row" data-legacy-watchlist-channel={login} data-legacy-watchlist-state={channelStates[login]?.state ?? 'pending_confirmation'}>
              <span>
                {login}
                <span className="pulse-sw-hint">{isCap ? 'Watchlist is full. Free a slot, then try again.' : 'Saved locally · waiting for your confirmation'}</span>
              </span>
              <span className="pulse-sw-buttons">
                <button type="button" className="pulse-secondary-btn" disabled={busyLogin !== null} onClick={() => void handleAction(login, 'confirm')}>
                  {busyLogin === login ? 'Syncing…' : isCap ? 'Try again' : 'Confirm & sync'}
                </button>
                <button type="button" className="pulse-quiet-btn" disabled={busyLogin !== null} onClick={() => void handleAction(login, 'remove')}>
                  {t('Remove')}
                </button>
              </span>
            </div>
          )
        })}
      </> : null}
      {status ? <p className="pulse-settings-hint" role="status">{status}</p> : null}
    </div>
  )
}

/** Viewer controls only appear after this build receives a verified public list. */
export function ChatCrestToggles() {
  const [received, , , nameEffects] = useChatBadgeListReceived()
  const [crests, setCrests] = useState(DEFAULT_CHAT_CRESTS)
  const [motion, setMotion] = useState(DEFAULT_CHAT_PAINT_MOTION)
  // Undefined until the stored value arrives: the picker waits, disabled.
  const [effects, setEffects] = useState<ChatNameEffectsMode>()
  const [saving, setSaving] = useState(false)
  const [crestsSave, reportCrests] = useSaveStatus()
  const [motionSave, reportMotion] = useSaveStatus()
  const [effectsSave, reportEffects] = useSaveStatus()
  useEffect(() => {
    let mounted = true
    void chrome.storage.sync.get([CHAT_CRESTS_KEY, CHAT_PAINT_MOTION_KEY, CHAT_NAME_EFFECTS_KEY]).then(stored => {
      if (!mounted) return
      setCrests((stored[CHAT_CRESTS_KEY] ?? DEFAULT_CHAT_CRESTS) !== false)
      setMotion((stored[CHAT_PAINT_MOTION_KEY] ?? DEFAULT_CHAT_PAINT_MOTION) === true)
      setEffects(chatNameEffectsMode(stored[CHAT_NAME_EFFECTS_KEY]))
    }).catch(() => undefined)
    return () => { mounted = false }
  }, [])
  if (!received) return null
  async function save<T>(key: string, next: T, apply: (value: T) => void, previous: T, report: (ok: boolean) => void) {
    setSaving(true)
    apply(next)
    try {
      await chrome.storage.sync.set({ [key]: next })
      report(true)
    } catch {
      apply(previous)
      report(false)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div data-settings-chat-crests="true">
      <ToggleRow id="settings-chat-crests" label="Show Supporter crests in chat"
        hint={HINTS.crests}
        checked={crests} disabled={saving} status={<SaveStatus state={crestsSave} />}
        onChange={next => save(CHAT_CRESTS_KEY, next, setCrests, crests, reportCrests)} />
      {/* Indented under crests: paints only show where crests do. */}
      <div className="pulse-settings-dependent">
        <ToggleRow id="settings-chat-paint-motion" label="Animate paints in chat"
          hint={HINTS.paintMotion}
          checked={motion} disabled={saving || !crests} status={<SaveStatus state={motionSave} />}
          onChange={next => save(CHAT_PAINT_MOTION_KEY, next, setMotion, motion, reportMotion)} />
        {/* Only once someone on the list has a name effect: a control that does nothing never shows. */}
        {nameEffects ? (
          <fieldset className="pulse-sw-field pulse-sw-three" disabled={saving || !crests} data-settings-chat-name-effects="true">
            <span>Supporter name effects</span>
            <ChoicePicker kind="density" groupLabel="Supporter name effects" options={NAME_EFFECTS_OPTIONS} value={effects}
              onChange={next => { if (effects !== undefined) void save(CHAT_NAME_EFFECTS_KEY, next, setEffects, effects, reportEffects) }} />
            <span className="pulse-settings-hint">{HINTS.nameEffects}</span>
            <SaveStatus state={effectsSave} />
          </fieldset>
        ) : null}
      </div>
    </div>
  )
}

/**
 * The website's "Also in the works" (LandingInTheWorks.tsx), word for word,
 * as a quiet card under What's new. Neither tool is out: no date, no sign-up,
 * nothing collected. The pictures are stills of the site's demos (made-up
 * streams, and the card says so). Only BrainChat has a page to link to.
 */
const IN_THE_WORKS = [
  {
    id: 'brainchat',
    name: 'BrainChat',
    line: 'Says what Twitch chat was about around a moment, and answers questions about a stream.',
    note: 'It runs on your own PC and isn’t connected to the extension. There’s no date and nothing to sign up for.',
    picture: 'previews/brainchat.webp',
    label: 'Picture of BrainChat on a made-up stream: chat peaks at Moment 8, 41:20, and it answers “When did chat go off?”',
    link: PREVIEW_LINKS.brainchat,
  },
  {
    id: 'replayforge',
    name: 'ReplayForge',
    line: 'Turns a good moment into a vertical clip you check and download.',
    note: 'You check the framing and the captions, then download it. Nothing is posted for you.',
    picture: 'previews/replayforge.webp',
    label: 'Picture of ReplayForge turning a StreamPulse moment into a vertical clip with captions, ready to download.',
    link: null,
  },
] as const

function previewPictureUrl(path: string) {
  try {
    return chrome.runtime.getURL(path)
  } catch {
    return ''
  }
}

function InTheWorksCard() {
  const titleId = useId()
  const pictureId = useId()
  const [pickedId, setPickedId] = useState<(typeof IN_THE_WORKS)[number]['id']>('brainchat')
  const picked = IN_THE_WORKS.find(tool => tool.id === pickedId) ?? IN_THE_WORKS[0]
  const src = previewPictureUrl(picked.picture)
  const demo = picked.link ? (
    <div className="pulse-changelog-links">
      <a className="pulse-quiet-btn" href={picked.link} target="_blank" rel="noopener noreferrer">See the demo<ButtonIcon to="away" /></a>
    </div>
  ) : null
  return (
    <article className="pulse-itw" data-in-the-works="true" aria-labelledby={titleId}>
      <header>
        <h3 id={titleId} className="pulse-itw-title">{t('Also in the works')}</h3>
        <span className="pulse-itw-chip">Coming later</span>
      </header>
      <p className="pulse-changelog-summary-copy">Two tools we’re building next to the extension. Neither is out yet.</p>
      <div className="pulse-itw-body">
        {/* Wide: the names on the left, the picked one boxed with its note. Narrow: they become a switch. */}
        <ul className="pulse-itw-picks" aria-label="Tools in the works">
          {IN_THE_WORKS.map(tool => {
            const on = tool.id === picked.id
            return (
              <li key={tool.id} data-on={on || undefined}>
                <button type="button" aria-pressed={on} aria-controls={pictureId} onClick={() => setPickedId(tool.id)}>
                  <strong>{tool.name}</strong>
                  <span>{tool.line}</span>
                </button>
                {on ? <div className="pulse-itw-more"><p>{tool.note}</p>{demo}</div> : null}
              </li>
            )
          })}
        </ul>
        {/* Narrow only: the picked tool's words around its picture, as on the site. */}
        <p className="pulse-changelog-summary-copy pulse-itw-narrow">{picked.line}</p>
        <figure id={pictureId} className="pulse-itw-figure">
          {/* Keyed by the pick, so a new picture arrives with the fade instead of swapping in place. */}
          {src ? <img key={picked.id} src={src} alt={picked.label} width={644} height={479} decoding="async" /> : null}
          <figcaption>Made-up stream and clips. A simplified picture of the app’s real screen.</figcaption>
        </figure>
        <div className="pulse-itw-more pulse-itw-narrow"><p>{picked.note}</p>{demo}</div>
      </div>
    </article>
  )
}

function ToggleRow({
  id,
  label,
  hint,
  checked,
  disabled = false,
  status,
  help,
  spot,
  onChange,
}: {
  id?: string
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  /** This switch's save status, shown between its text and the switch. */
  status?: ReactNode
  /** A "?" link to this setting's help, just before the switch. */
  help?: ReactNode
  /** The parts of the sample panel this setting changes (All settings' preview). */
  spot?: string
  onChange: (checked: boolean) => unknown
}) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const hintId = `${inputId}-hint`
  return (
    <div className="pulse-settings-toggle-row" data-spot={spot}>
      <div>
        <label className="pulse-settings-label" htmlFor={inputId}>{label}</label>
        {hint ? <span className="pulse-settings-hint" id={hintId}>{hint}</span> : null}
      </div>
      {status}
      {help}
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

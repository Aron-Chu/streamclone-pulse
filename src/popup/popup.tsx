import { t } from '../ui/uiText.ts'
import { usePageLanguage } from '../ui/usePageLanguage.ts'
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useId, useState, type MouseEvent, type ReactNode } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { getBackendUrl, getThemePreference, setOverlayMode, setSidebarTab } from '../shared/storage.ts'
import { extensionBackendSourceCaption, extensionBackendSourceLabel, resolveExtensionBackendSource } from '../shared/backendSource.ts'
import { installedExtensionVersion } from '../shared/releaseManifest.ts'
import { DEFAULT_WEB_ANALYTICS_BASE_URL, buildAnalyticsUrl, buildHubAnalyticsUrl, defaultWebAnalyticsBaseUrlForApi } from '../shared/analyticsLinks.ts'
import { applyAccentTheme } from '../ui/overlayTheme.ts'
import { replayUrl, vodReplaySecond, type MomentReference } from '../ui/library/model.ts'
import { rememberMomentArrival } from '../shared/momentArrival.ts'
import type { PopupHubSnapshot as HubSnapshot } from '../background/hubSnapshot.ts'
import type { MyMomentsRecent } from '../shared/myMoments.ts'
import { popupStyles } from './popupStyles.ts'
import { CrestIcon } from '../ui/CrestIcon.tsx'
import { PICK_YOUR_LOOK, SUPPORTER_PRICE_LINE, useCheckoutAvailability } from '../ui/supporterOffer.ts'
import { TWITCH_SIGNIN_STAGE } from '../shared/twitchSignIn.ts'
import { EmoteTicker, StillEmote } from './EmoteTicker.tsx'
import { formatAgo, formatMomentOffset } from '@streampulse/pulse-core'
import {
  formatCount,
  notChartedNote,
  popupShowsDeviceHistory,
  popupTabView,
  safeImageUrl,
  sparkGeometry,
  summarizeChannel,
  type PopupChannelSummary,
  type PopupTabView,
} from './popupModel.ts'

type Health = { state: 'checking' } | { state: 'ok'; version?: string } | { state: 'down' }
type ChannelLoad =
  | { status: 'loading' }
  | { status: 'ready'; summary: PopupChannelSummary }
  | { status: 'error' }
/** Whole minutes since an older copy of the hub numbers was taken, or null when they are fresh. */
function hubAgeMinutes(hub: HubLoad): number | null {
  const asOf = hub.status === 'ready' ? hub.snapshot.asOf : undefined
  return typeof asOf === 'number' ? Math.max(1, Math.round((Date.now() - asOf) / 60_000)) : null
}

type HubLoad = { status: 'loading' } | { status: 'ready'; snapshot: HubSnapshot } | { status: 'error' }

const PULSE_TIMEOUT_MS = 8_000
const TWITCH_URL = 'https://www.twitch.tv'
/** Links out open a new tab and say nothing about where they came from (D2). */
const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' } as const

/**
 * A plain left click that the popup handles itself (it saves a note first);
 * a middle click, a modified click or the context menu keeps the link's own behaviour.
 */
function plainClick(event: MouseEvent<HTMLAnchorElement>, run: () => void): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  run()
}

function PopupApp() {
  usePageLanguage()
  const [backendUrl, setBackendUrl] = useState('')
  const [health, setHealth] = useState<Health>({ state: 'checking' })
  const [view, setView] = useState<PopupTabView | null>(null)
  const [tabId, setTabId] = useState<number | null>(null)
  const [channel, setChannel] = useState<ChannelLoad>({ status: 'loading' })
  const [avatar, setAvatar] = useState<string | null>(null)
  const [hub, setHub] = useState<HubLoad>({ status: 'loading' })
  const [recent, setRecent] = useState<MyMomentsRecent | null>(null)
  // The tab answered that no Pulse panel can show there (an offline channel without chat).
  const [panelHidden, setPanelHidden] = useState(false)
  const [tabUnavailable, setTabUnavailable] = useState(false)

  // The hub could not be reached and these are older numbers: the popup says so and drops the green.
  const hubAge = hubAgeMinutes(hub)
  const checkHealth = useCallback(async () => {
    setHealth({ state: 'checking' })
    try {
      const res = await sendBackgroundMessage({ type: 'HEALTH' })
      setHealth('type' in res && res.type === 'HEALTH' && res.ok ? { state: 'ok', version: res.version } : { state: 'down' })
    } catch {
      setHealth({ state: 'down' })
    }
  }, [])

  const loadChannel = useCallback(async (login: string) => {
    setChannel({ status: 'loading' })
    try {
      const res = await Promise.race([
        sendBackgroundMessage({ type: 'GET_PULSE', login, window: 'recent' }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), PULSE_TIMEOUT_MS)),
      ])
      if (!('type' in res) || res.type !== 'PULSE_UPDATE' || (!res.payload && res.error)) {
        setChannel({ status: 'error' })
        return
      }
      setChannel({ status: 'ready', summary: summarizeChannel(login, res.payload, res.coverageTier) })
    } catch {
      setChannel({ status: 'error' })
    }
  }, [])

  useEffect(() => {
    void getThemePreference().then(applyAccentTheme).catch(() => null)
    void getBackendUrl().then(setBackendUrl).catch(() => null)
    void checkHealth()
    void (async () => {
      let tab: chrome.tabs.Tab | undefined
      try {
        ;[tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      } catch {
        // Restricted contexts cannot read the active tab.
      }
      const next = popupTabView(tab?.url)
      setView(next)
      if (typeof tab?.id === 'number') setTabId(tab.id)
      if (next.kind === 'elsewhere' || next.kind === 'browsing') {
        void sendBackgroundMessage({ type: 'HUB_SNAPSHOT' })
          .then(res => setHub('type' in res && res.type === 'HUB_SNAPSHOT' && res.snapshot ? { status: 'ready', snapshot: res.snapshot } : { status: 'error' }))
          .catch(() => setHub({ status: 'error' }))
        // A private window never reads this profile's history or saves.
        if (popupShowsDeviceHistory(next, await popupWindowIncognito(tab))) {
          void sendBackgroundMessage({ type: 'MY_MOMENTS', action: 'recent' })
            .then(res => { if ('type' in res && res.type === 'MY_MOMENTS_RECENT') setRecent(res.recent) })
            .catch(() => null)
        }
      }
      if (next.kind !== 'channel') return
      const id = tab?.id
      if (typeof id !== 'number') { void loadChannel(next.login); return }
      void readChannelAvatar(id, next.login).then(first => { if (first) setAvatar(first) })
      // Twitch may draw the avatar after the popup opens: read it once more when the channel has loaded,
      // and fall back to the letter only when both reads find nothing.
      void loadChannel(next.login)
        .then(() => readChannelAvatar(id, next.login))
        .then(second => { if (second) setAvatar(current => current ?? second) })
    })()

    const storageChanged = globalThis.chrome?.storage?.onChanged
    if (!storageChanged?.addListener) return
    const listener = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.themePreference) void getThemePreference().then(applyAccentTheme).catch(() => null)
      if (changes.backendUrl) void getBackendUrl().then(setBackendUrl).catch(() => null)
    }
    storageChanged.addListener(listener)
    return () => storageChanged.removeListener(listener)
  }, [checkHealth, loadChannel])

  const supporterLine = useSupporterLine()

  async function openPulsePanel(): Promise<void> {
    if (tabId === null) return
    await Promise.all([
      setSidebarTab('pulse').catch(() => null),
      setOverlayMode('expanded').catch(() => null),
    ])
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'OPEN_PULSE_SIDEBAR' })
    } catch {
      // After an extension update an old tab can keep its panel but lose
      // its listener. Never reload a viewer's video or discard their draft.
      setTabUnavailable(true)
      return
    }
    setTabUnavailable(false)
    // Nothing would open (an offline channel page has no chat to sit beside): keep the
    // popup and offer the channel in the Hub instead of closing on nothing.
    if (view?.kind === 'channel' && !(await pulsePanelShown(tabId))) {
      setPanelHidden(true)
      return
    }
    await chrome.tabs.update(tabId, { active: true }).catch(() => null)
    window.close()
  }

  // The note is written before the tab opens: the popup closes with it.
  async function replay(url: string, moment: MomentReference): Promise<void> {
    await rememberMomentArrival({ vodId: moment.vodId, offsetSeconds: moment.offsetSeconds, source: 'popup',
      login: moment.channel, streamId: moment.streamId, title: moment.title,
      vodSecond: vodReplaySecond(moment), vodOriginDeltaSeconds: moment.vodOriginDeltaSeconds })
    await openUrl(url)
  }

  async function openUrl(url: string): Promise<void> {
    try {
      await chrome.tabs.create({ url })
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  /** Opens a live channel with the Pulse panel already showing. */
  async function openStream(login: string): Promise<void> {
    await Promise.all([
      setSidebarTab('pulse').catch(() => null),
      setOverlayMode('expanded').catch(() => null),
    ])
    await openUrl(`${TWITCH_URL}/${login}`)
    window.close()
  }

  async function openSettings(section: 'moments' | 'pulse' = 'pulse'): Promise<void> {
    const request = section === 'moments'
      ? { type: 'OPEN_SETTINGS_HOST' as const, section: 'moments' as const }
      : { type: 'OPEN_SETTINGS_HOST' as const, section: 'pulse' as const }
    await sendBackgroundMessage(request).catch(() => null)
  }

  /**
   * Supporter's row (board supporter-door ★1C): on a Twitch channel whose panel can show,
   * the panel opens its Settings window at Supporter; anywhere else the StreamPulse page opens there.
   */
  async function openSupporter(): Promise<void> {
    if (view?.kind === 'channel' && tabId !== null) {
      const heard = await chrome.tabs.sendMessage(tabId, { type: 'OPEN_PULSE_SIDEBAR', supporter: true }).catch(() => false)
      if (heard === true && await pulsePanelShown(tabId)) {
        await chrome.tabs.update(tabId, { active: true }).catch(() => null)
        window.close()
        return
      }
    }
    await sendBackgroundMessage({ type: 'OPEN_SETTINGS_HOST', section: 'supporter' }).catch(() => null)
  }

  const source = backendUrl ? resolveExtensionBackendSource(backendUrl) : 'hosted'

  return (
    <main className="pp">
      <header className="pp-top">
        <img className="pp-mark" src="../icons/icon48.png" alt="" />
        <p className="pp-word">StreamPulse</p>
        <button
          type="button"
          className="pp-icon pulse-icon-btn"
          data-popup-action="open-settings"
          aria-label={t('Open settings')}
          title={t('Settings')}
          onClick={() => void openSettings()}
        >
          <GearIcon />
        </button>
      </header>
      {tabUnavailable && <p role="status" className="pp-note">{t('Pulse couldn’t reach this tab. Refresh the Twitch tab after saving any drafts, then try again.')}</p>}

      {view?.kind === 'channel' ? (
        <ChannelCard login={view.login} load={channel} avatar={avatar} onOpen={() => void openPulsePanel()} onRetry={() => void loadChannel(view.login)}
          analyticsHref={buildAnalyticsUrl({ webAnalyticsBaseUrl: defaultWebAnalyticsBaseUrlForApi(backendUrl), channelLogin: view.login }) ?? buildAnalyticsUrl({ webAnalyticsBaseUrl: DEFAULT_WEB_ANALYTICS_BASE_URL, channelLogin: view.login })}
          noPanel={panelHidden} />
      ) : view?.kind === 'vod' ? (
        <section className="pp-card pp-hero" aria-labelledby="pp-hero-title">
          <h1 id="pp-hero-title">Watching a replay</h1>
          <p>Pulse charts this VOD’s chat beside the video, with its biggest moments ready to jump to.</p>
          <button type="button" className="pp-primary pulse-primary-btn" data-popup-action="open-pulse" onClick={() => void openPulsePanel()}>
            Open Pulse panel <ArrowIcon />
          </button>
        </section>
      ) : view ? (
        <>
          {recent ? <JumpBackIn recent={recent} onReplay={(url, moment) => void replay(url, moment)} /> : null}
          {hub.status === 'error' ? (
            <section className="pp-card pp-hero" aria-labelledby="pp-hero-title">
              <h1 id="pp-hero-title">{view.kind === 'browsing' ? 'Pick a stream' : 'Pulse lives beside Twitch chat'}</h1>
              <p>{view.kind === 'browsing'
                ? 'Pulse appears beside chat on every channel page.'
                : 'Open any stream to see its chat activity, biggest moments and top clips.'}</p>
              {view.kind === 'elsewhere' ? (
                <a className="pp-primary pulse-primary-btn" data-popup-action="open-pulse" href={TWITCH_URL} {...NEW_TAB}>
                  Open Twitch
                </a>
              ) : null}
            </section>
          ) : (
            <LiveNow
              title={view.kind === 'browsing' ? 'Pick a stream' : hubAge === null ? 'Live on Pulse now' : 'On Pulse earlier'}
              hub={hub}
              ageMinutes={hubAge}
              onOpenStream={login => void openStream(login)}
              offerTwitch={view.kind === 'elsewhere'}
            />
          )}
        </>
      ) : (
        <section className="pp-card" aria-busy="true" aria-label="Loading">
          <SkeletonChannel />
        </section>
      )}

      <nav className="pp-links" aria-label="StreamPulse">
        <LinkTile
          label={t('My Moments')}
          description={t('Saves & history')}
          icon={<BookmarkIcon />}
          action="open-moments"
          onClick={() => void openSettings('moments')}
        />
        {/* Analytics hub is the shared hub address, like the panel's Hub button: a real link (D2). */}
        <LinkTile
          label="Hub"
          accessibleName={t('Open the Hub')}
          description={t('Stream history')}
          icon={<ChartIcon />}
          action="open-hub"
          href={buildHubAnalyticsUrl(defaultWebAnalyticsBaseUrlForApi(backendUrl)) ?? `${DEFAULT_WEB_ANALYTICS_BASE_URL}/analytics`}
        />
        {/* Supporter (board supporter-door ★1C, ★3A): the same tile across both columns; its second line follows the state. */}
        <LinkTile
          label={t('Supporter')}
          description={t(supporterLine)}
          icon={<CrestIcon size={16} className="pp-crest" />}
          action="open-supporter"
          wide
          onClick={() => void openSupporter()}
        />
      </nav>

      <footer className="pp-foot">
        <span className="pp-dot" data-tone={health.state === 'down' ? 'bad' : health.state === 'ok' && hubAge === null ? 'ok' : undefined} aria-hidden="true" />
        <span role="status" title={backendUrl ? extensionBackendSourceCaption(backendUrl) + (health.state === 'ok' && health.version ? ` · API ${health.version}` : '') : undefined}>
          {health.state === 'ok' ? hubAge === null ? 'Connected' : `Numbers are from ${hubAge} min ago` : health.state === 'down' ? 'Can’t reach StreamPulse' : 'Checking connection…'}
        </span>
        {health.state === 'down' ? (
          <button type="button" className="pp-inline" onClick={() => void checkHealth()}>{t('Retry')}</button>
        ) : null}
        {source !== 'hosted' ? <span className="pp-source">{extensionBackendSourceLabel(source)}</span> : null}
        <span className="pp-version">v{installedExtensionVersion()}</span>
      </footer>
    </main>
  )
}

function ChannelCard({ login, load, avatar, onOpen, onRetry, analyticsHref = null, noPanel = false }: {
  login: string
  load: ChannelLoad
  avatar: string | null
  onOpen: () => void
  onRetry: () => void
  /** The channel in the Hub: an offline channel's one-click button, and the way on when the tab said no panel can show. */
  analyticsHref?: string | null
  /** The tab said no Pulse panel can show there. */
  noPanel?: boolean
}) {
  if (load.status === 'loading') {
    return (
      <section className="pp-card" aria-busy="true" aria-label={`Loading ${login}`}>
        <SkeletonChannel />
      </section>
    )
  }
  const summary = load.status === 'ready' ? load.summary : null
  const notCharted = notChartedNote(summary)
  const name = summary?.displayName ?? login
  const isLive = summary?.isLive ?? false
  // 'Last live' is a label and the Hub's time its value (Z08): 'Yesterday 12:00 PM', 'Nov 10, 1:05 PM'.
  const meta = !summary ? null
    : isLive ? [summary.category, summary.uptime].filter(Boolean).join(' · ')
    : summary.endedAt ? <><span className="pp-k">Last live</span> {formatAgo(summary.endedAt, Date.now())}{summary.category ? ` · ${summary.category}` : ''}</>
    : summary.category

  return (
    <section className="pp-card" aria-labelledby="pp-channel-name">
      <div className="pp-chan">
        <ChannelPicture className="pp-avatar" src={avatar} name={name} live={isLive} />
        <div className="pp-who">
          <h1 className="pp-name" id="pp-channel-name">{name}</h1>
          {meta ? <p className="pp-meta">{meta}</p> : null}
        </div>
        {summary ? <span className="pp-badge" data-tone={isLive ? undefined : 'offline'}>{isLive ? 'Live' : 'Offline'}</span> : null}
      </div>

      {load.status === 'error' ? (
        <p className="pp-note">
          <strong>Couldn’t load chat activity</strong>
          The Pulse panel may still have it. <button type="button" className="pp-inline" onClick={onRetry}>{t('Try again')}</button>
        </p>
      ) : notCharted ? (
        <p className="pp-note">
          <strong>{notCharted.title}</strong>
          {notCharted.reason}
        </p>
      ) : summary ? (
        <ChannelPulse summary={summary} />
      ) : null}

      {analyticsHref && (noPanel || (summary && !isLive && !notCharted)) ? <>
        {noPanel ? <p className="pp-note" role="status">The Pulse panel opens beside Twitch chat, and this page has none.</p> : null}
        <a className="pp-primary pulse-primary-btn" data-popup-action="open-analytics" href={analyticsHref} {...NEW_TAB}>
          {t('{login} in the Hub').replace('{login}', login)} <ExternalIcon />
          <span className="pp-sr"> {t('(opens in a new tab)')}</span>
        </a>
      </> : notCharted ? null : <button type="button" className="pp-primary pulse-primary-btn" data-popup-action="open-pulse" onClick={onOpen}>
        Open Pulse panel <ArrowIcon />
      </button>}
    </section>
  )
}

/** A channel's picture, or its first letter when there is none or it fails to load (never a broken-image icon). */
function ChannelPicture({ className, src, name, live }: { className: string, src: string | null, name: string, live?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null)
  const ring = live ? '' : undefined
  return src && failed !== src
    ? <img className={className} src={src} alt="" data-live={ring} onError={() => setFailed(src)} />
    : <span className={className} aria-hidden="true" data-live={ring}>{name.charAt(0).toUpperCase()}</span>
}

function ChannelPulse({ summary }: { summary: PopupChannelSummary }) {
  const gradientId = 'pp-spark-fill'
  // Matches the card's content box so the stroke is not stretched.
  const width = 270
  const height = 44
  const geometry = sparkGeometry(summary.spark, width, height)
  const hasSpark = geometry.line !== ''
  const span = Math.min(summary.spark.length, 30)
  const label = summary.isLive ? `Chat activity · last ${span} min` : 'Last stream · chat activity'
  const description = summary.isLive && summary.chatPerMinute !== null
    ? `${label}. Latest minute: ${formatCount(summary.chatPerMinute)} messages.`
    : label

  return (
    <>
      <div className="pp-activity">
        <div className="pp-row">
          <p className="pp-label">{label}</p>
          {summary.isLive && summary.chatPerMinute !== null ? (
            <span className="pp-rate">{formatCount(summary.chatPerMinute)} <small>chat/min</small></span>
          ) : null}
        </div>
        {hasSpark ? (
          <>
            <svg className="pp-spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={description}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" className="pp-spark-fill-top" />
                  <stop offset="1" className="pp-spark-fill-bottom" />
                </linearGradient>
              </defs>
              <path className="pp-spark-area" d={geometry.area} />
              <path className="pp-spark-line" d={geometry.line} pathLength={1} />
              {summary.isLive && geometry.last ? (
                <>
                  <circle className="pp-spark-halo" cx={geometry.last.x} cy={geometry.last.y} r={3} />
                  <circle className="pp-spark-dot" cx={geometry.last.x} cy={geometry.last.y} r={3} />
                </>
              ) : null}
            </svg>
            <div className="pp-axis" aria-hidden="true">
              <span>{summary.isLive ? t('{minutes} min ago').replace('{minutes}', String(span)) : t('Start')}</span>
              <span>{t(summary.isLive ? 'Now' : 'End')}</span>
            </div>
          </>
        ) : (
          <p className="pp-note">{t(summary.isLive ? 'Waiting for the first minute of chat.' : 'No chat activity recorded for the last stream.')}</p>
        )}
      </div>

      {summary.viewers !== null || summary.topEmote ? (
        <dl className="pp-stats">
          {summary.viewers !== null ? (
            <div className="pp-stat">
              <dt>Watching now</dt>
              <dd><span>{formatCount(summary.viewers)}</span></dd>
            </div>
          ) : null}
          {summary.topEmote ? (
            <div className="pp-stat pp-stat-wide">
              <dt>Top emote · this stream</dt>
              <dd>
                <StillEmote imageUrl={summary.topEmote.imageUrl} className="pp-emote" />
                <span>{summary.topEmote.name}</span>
                <small>{formatCount(summary.topEmote.count)} {t('uses')}</small>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {summary.topMoment ? (
        <p className="pp-moment">
          <BoltIcon />
          {/* The reason wins the line: a Stream start / end tag that can't fit beside it drops to a hidden second line, still read out (E1). */}
          <span className="pp-moment-what">
            <span><b>Top moment</b> · {summary.topMoment.label}</span>
            {summary.topMoment.edge ? <>{' '}<span className="pp-edge">{summary.topMoment.edge}</span></> : null}
          </span>{' '}
          <time>{t('at')} {summary.topMoment.approximate ? 'about ' : ''}{summary.topMoment.clock}</time>
        </p>
      ) : null}
    </>
  )
}

/**
 * A tile: a real link when it leaves for a web page (`href`), a button when it
 * opens an extension page, which only the worker can open or focus.
 */
function LinkTile({ label, accessibleName, description, icon, action, href, onClick, wide }: {
  label: string
  accessibleName?: string
  description: string
  icon: ReactNode
  action: string
  href?: string
  onClick?: () => void
  /** Across both columns, with a chevron at its end. */
  wide?: boolean
}) {
  const id = useId()
  const external = Boolean(href)
  const props = {
    className: wide ? 'pp-link pp-link-wide' : 'pp-link',
    'data-popup-action': action,
    'aria-label': accessibleName,
    'aria-labelledby': accessibleName ? undefined : `${id}-label`,
    'aria-describedby': `${id}-desc`,
  }
  const body = <>
    <span className="pp-link-icon" aria-hidden="true">{icon}</span>
    <span className="pp-link-label" id={`${id}-label`}>{label}{external ? <ExternalIcon /> : null}</span>
    <span className="pp-link-desc" id={`${id}-desc`}>{description}{external ? <span className="pp-sr"> {t('(opens in a new tab)')}</span> : null}</span>
    {wide ? <span className="pp-link-go" aria-hidden="true"><ChevronIcon /></span> : null}
  </>
  return href
    ? <a {...props} href={href} {...NEW_TAB}>{body}</a>
    : <button type="button" {...props} onClick={onClick}>{body}</button>
}

/** The last moments jumped to on this device, and its saves; only shown when one can be replayed. */
function JumpBackIn({ recent, onReplay }: {
  recent: MyMomentsRecent
  onReplay: (url: string, moment: MomentReference) => void
}) {
  // Two rows at most (H3): the latest save, and the latest replayable watch of another moment.
  // A save with no replay gets no row (★R1, 2 Dec): it only opened My Moments, the tile right above.
  const save = recent.deviceSaves > 0 ? recent.latestSave : null
  const saveUrl = save ? replayUrl(save) : null
  const key = (m: MomentReference) => `${m.channel}:${m.streamId || m.vodId}:${Math.floor(m.offsetSeconds ?? 0)}`
  const watched = recent.watched.flatMap(moment => {
    const url = replayUrl(moment)
    return url && (!save || key(save) !== key(moment)) ? [{ moment, url }] : []
  }).slice(0, 1)
  if (watched.length === 0 && !saveUrl) return null
  const saves = `${recent.deviceSaves === 1 ? '1 save' : `${formatCount(recent.deviceSaves)} saves`} on this device`
  return (
    <section className="pp-card" aria-labelledby="pp-jump-title">
      <p className="pp-label" id="pp-jump-title">Jump back in</p>
      <ul className="pp-jump-list">
        {saveUrl && save ? (
          <li>
            <a className="pp-jump" data-popup-action="replay-save" href={saveUrl} {...NEW_TAB}
              onClick={event => plainClick(event, () => onReplay(saveUrl, save))}>
              <span className="pp-jump-icon" aria-hidden="true"><BookmarkIcon /></span>
              <span className="pp-jump-text">
                <b>{`${save.channel} · ${save.title}`}</b>
                <small>{`Last saved · ${saves}`}</small>
              </span>
              <span className="pp-jump-go" aria-hidden="true">Watch ›</span>
            </a>
          </li>
        ) : null}
        {watched.map(({ moment, url }) => (
          <li key={moment.id}>
            <a className="pp-jump" data-popup-action="replay" href={url} {...NEW_TAB} onClick={event => plainClick(event, () => onReplay(url, moment))}>
              <span className="pp-jump-icon" aria-hidden="true"><BoltIcon /></span>
              <span className="pp-jump-text">
                <b>{moment.channel} · {moment.title}</b>
                <small><span className="pp-k">Last watched</span> {formatAgo(moment.jumpedAt, Date.now())} · replay at {formatMomentOffset(moment.offsetSeconds ?? 0)}</small>
              </span>
              <span className="pp-jump-go" aria-hidden="true">Watch ›</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The busiest chats Pulse is reading right now, each one click from its stream. */
function LiveNow({ title, hub, ageMinutes = null, onOpenStream, offerTwitch = false }: {
  title: string
  hub: Exclude<HubLoad, { status: 'error' }>
  /** Older numbers, served because the hub could not be reached: not shown as live. */
  ageMinutes?: number | null
  onOpenStream: (login: string) => void
  /** Away from Twitch: an empty list offers Twitch itself. */
  offerTwitch?: boolean
}) {
  const snapshot = hub.status === 'ready' ? hub.snapshot : null
  const busiest = snapshot ? Math.max(...snapshot.channels.map(channel => channel.chatPerMin), 1) : 1
  return (
    <section className="pp-card pp-live" aria-labelledby="pp-live-title" aria-busy={snapshot ? undefined : true}>
      {snapshot && snapshot.topEmotes.length > 0 ? <EmoteTicker emotes={snapshot.topEmotes} /> : null}
      <div className="pp-row">
        <h1 className="pp-live-title" id="pp-live-title">{title}</h1>
        {snapshot ? <span className="pp-live-count" data-stale={ageMinutes === null ? undefined : ''}>{formatCount(snapshot.liveChannels)} {ageMinutes === null ? 'live' : 'were live'}</span> : null}
      </div>
      {snapshot && ageMinutes !== null ? <p className="pp-live-asof" role="status">As of {ageMinutes} min ago. StreamPulse can’t be reached right now.</p> : null}
      {snapshot && (snapshot.viewers !== null || snapshot.emotesPerMin !== null) ? (
        <p className="pp-live-stats">
          {snapshot.viewers !== null ? <><b>{formatCount(snapshot.viewers)}</b> watching</> : null}
          {snapshot.viewers !== null && snapshot.emotesPerMin !== null ? ' · ' : null}
          {snapshot.emotesPerMin !== null ? <><b>{formatCount(snapshot.emotesPerMin)}</b> emotes/min</> : null}
        </p>
      ) : null}
      <ul className="pp-chan-list">
        {snapshot ? snapshot.channels.map(channel => {
          const avatar = safeImageUrl(channel.avatarUrl)
          const rate = Math.round(channel.chatPerMin)
          return (
            <li key={channel.login}>
              {/* A real link to the stream; a plain click also opens the Pulse panel there. */}
              <a
                className="pp-chan-row"
                data-popup-action="open-stream"
                href={`${TWITCH_URL}/${encodeURIComponent(channel.login)}`}
                {...NEW_TAB}
                aria-label={`Watch ${channel.displayName} with Pulse. ${formatCount(channel.viewers)} watching, ${formatCount(rate)} chat messages a minute.`}
                onClick={event => plainClick(event, () => onOpenStream(channel.login))}
              >
                <ChannelPicture className="pp-chan-avatar" src={avatar} name={channel.displayName} />
                <span className="pp-chan-text">
                  <b>{channel.displayName}</b>
                  <small>{formatCount(channel.viewers)} watching{channel.category ? ` · ${channel.category}` : ''}</small>
                </span>
                <span className="pp-chan-rate" aria-hidden="true">
                  <b>{formatCount(rate)}<small>/min</small></b>
                  <span className="pp-chan-bar"><span style={{ width: `${Math.max(6, Math.round(channel.chatPerMin / busiest * 100))}%` }} /></span>
                </span>
              </a>
            </li>
          )
        }) : [0, 1, 2].map(index => (
          <li key={index} className="pp-chan-row" aria-hidden="true">
            <span className="pp-chan-avatar pp-skel" />
            <span className="pp-chan-text"><span className="pp-skel" style={{ height: 11, width: 96 }} /><span className="pp-skel" style={{ height: 9, width: 140 }} /></span>
          </li>
        ))}
      </ul>
      {snapshot && snapshot.channels.length === 0 ? <p className="pp-note">No chats are busy enough to show right now.</p> : null}
      {/* The rows already open Twitch; the plain link is only for an empty list. */}
      {offerTwitch && snapshot && snapshot.channels.length === 0 ? (
        <a className="pp-quiet pulse-quiet-btn" data-popup-action="open-pulse" href={TWITCH_URL} {...NEW_TAB}>Open Twitch</a>
      ) : null}
    </section>
  )
}


function SkeletonChannel() {
  return (
    <>
      <div className="pp-chan">
        <span className="pp-avatar pp-skel" />
        <div style={{ display: 'grid', gap: 6 }}>
          <span className="pp-skel" style={{ height: 10, width: 56 }} />
          <span className="pp-skel" style={{ height: 14, width: 120 }} />
        </div>
      </div>
      <span className="pp-skel" style={{ display: 'block', height: 56, marginTop: 14 }} />
      <span className="pp-skel" style={{ display: 'block', height: 40, marginTop: 12, borderRadius: 8 }} />
    </>
  )
}

/**
 * Whether the popup is showing in a private window: the active tab says so,
 * else the popup's own window. Undefined when neither can be read.
 */
async function popupWindowIncognito(tab: chrome.tabs.Tab | undefined): Promise<boolean | undefined> {
  if (typeof tab?.incognito === 'boolean') return tab.incognito
  try {
    const current = await chrome.windows.getCurrent()
    return typeof current?.incognito === 'boolean' ? current.incognito : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether the tab shows its Pulse panel after OPEN_PULSE_SIDEBAR, read from the
 * page so the content script carries no extra code (its bundle is at budget).
 * The content script hides its host with display:none when nothing can show;
 * no host yet (still loading) counts as shown, so the stored mode opens Pulse
 * when it mounts, as before.
 */
async function pulsePanelShown(tabId: number): Promise<boolean> {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      // The content script's panel host id (PANEL_HOST_ID in src/content/mount.tsx).
      args: ['streamclone-pulse-root'],
      func: (id: string) => {
        const host = document.getElementById(id)
        return !host || getComputedStyle(host).display !== 'none'
      },
    })
    return result?.result !== false
  } catch {
    return true
  }
}

/** Reads the channel avatar Twitch already shows, so the popup sends no request of its own. */
async function readChannelAvatar(tabId: number, login: string): Promise<string | null> {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      args: [login],
      func: (channel: string) => {
        for (const image of document.querySelectorAll<HTMLImageElement>('.channel-info-content img.tw-image-avatar')) {
          if (image.alt.trim().toLowerCase() === channel) return image.currentSrc || image.src
        }
        return null
      },
    })
    return safeImageUrl(typeof result?.result === 'string' ? result.result : null)
  } catch {
    return null
  }
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  )
}

function BookmarkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 4h12v16l-6-4-6 4V4Z" />
    </svg>
  )
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  )
}

function BoltIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

/**
 * Supporter's second line (board supporter-door ★1C): Your look for a Supporter, the price once
 * checkout is open to this Twitch account (that ends early access, as on the settings page), Pick
 * your look during early access, else the looks to try (★3A). Empty until the worker says
 * whether this is a Supporter, and empty when it can't check, so a Supporter is never shown the offer.
 */
function useSupporterLine(): string {
  const [member, setMember] = useState<boolean | null>(null)
  // Early access (supporterEarlyAccess.ts): every look is free, so the row offers the looks, not the price.
  const [early, setEarly] = useState(false)
  const sale = useCheckoutAvailability(TWITCH_SIGNIN_STAGE !== 'off') === 'open'
  useEffect(() => {
    void sendBackgroundMessage({ type: 'SUPPORTER_APPEARANCE' })
      .then(reply => {
        if (!('type' in reply) || reply.type !== 'SUPPORTER_APPEARANCE' || reply.unverified) return
        setEarly(reply.early === true)
        setMember(reply.perks === true && reply.early !== true)
      })
      .catch(() => null)
  }, [])
  return member === null ? '' : member ? 'Your look' : sale ? SUPPORTER_PRICE_LINE : early ? PICK_YOUR_LOOK : 'Try the looks'
}

function ExternalIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 17 17 7M8 7h9v9" />
    </svg>
  )
}

const styleElement = document.createElement('style')
styleElement.id = 'streampulse-popup-styles'
styleElement.textContent = popupStyles
document.head.append(styleElement)
createRoot(document.getElementById('root')!).render(<PopupApp />)

import { lazy, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { SiteLanguageSuggestion } from '../../ui/components/SiteLanguageSuggestion'
import { Link } from 'react-router-dom'
import { ArrowRight, LineChart } from 'lucide-react'
import '../../ui/tokens.css'
import '../../ui/components/landing/landing.css'
import './growth-guides.css'
import { buttonClass } from '../../ui/primitives'
import { HeroBackdrop } from '../../ui/components/landing/HeroBackdrop'
import { useStillOnLeave } from '../../ui/components/landing/useStillOnLeave'
import { EmoteTicker } from '../../ui/components/landing/EmoteTicker'
import { buildEmoteTicker, buildMoverTicker } from '../../ui/components/landing/landingData'
import { DesktopInstallLinks, InstallCta } from '../../ui/components/InstallCta'
import { SiteHeader, SiteHeaderStepBack } from '../../ui/components/SiteHeader'
import { SiteFooter } from '../../ui/components/SiteFooter'
import { StreamerChatStats } from '../../ui/components/StreamerChatStats'
import { capturePublicCta } from '../../lib/productAnalytics'
import type { HubLiveChannel } from '../../lib/publicHub'
// The hub's own search: the same suggestions and Enter rules, styled for this page in landing.css.
import { HubV5SearchBox } from '../../ui/components/hub/v5/HubV5SearchBox'
import { searchListState, type SearchListState } from '../../ui/components/hub/v5/hubSearchChoice'
import { HubV5DockSearch } from '../../ui/components/hub/v5/HubV5TopBar'
import { HubV5Avatar } from '../../ui/components/hub/v5/HubV5Avatar'
import { channelHref, channelsByViewers, formatHubInt, hubCategoryArt, hubSearchEmotes, hubSearchGames, whereChatIs, type HubSearchEmote, type HubSearchGame } from '../../ui/components/hub/v5/hubV5Model'
import { createHubV5SearchStore, HubV5SearchContext, useHubV5SearchStore } from '../../ui/components/hub/v5/hubV5SearchStore'

import { LandingScrollCue } from '../../ui/components/landing/LandingScrollCue'
import { LandingInTheWorks } from './LandingInTheWorks'
import { DeferredDemo, useHeroButtonsInView, useHomeHub, useLiveNowShown } from '../../ui/components/landing/landingShared'

const replayHome = import.meta.env.VITE_PUBLIC_REPLAY_HOME === 'on'
// Use the same grid, media aspect ratio and timeline in the initial document and on navigation.
function ReplaySlot({ reduced, phone }: { reduced: boolean; phone: boolean }) {
  const [Replay, setReplay] = useState<typeof import('../../ui/components/landing/replay/Replay').Replay | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!replayHome) return
    let active = true
    void import('../../ui/components/landing/replay/Replay').then(
      module => { if (active) setReplay(() => module.Replay) },
      () => { if (active) setFailed(true) },
    )
    return () => { active = false }
  }, [])
  if (Replay) return <Replay state="ready" reduced={reduced} phone={phone} />
  return <div className="r r-pending" aria-busy={!failed}>
    <div className="r-media" />
    <div className="r-cap" role="status">{failed ? 'Sample replay unavailable.' : 'Loading sample replay…'}</div>
    <div className="r-chat" />
    <div className="r-plate" />
    <div className="r-line"><div className="r-graph" /><div className="r-ruler" /></div>
  </div>
}
const subscribeMedia = (notify: () => void) => {
  const queries = ['(max-width: 719px)', '(prefers-reduced-motion: reduce)'].map(q => window.matchMedia(q))
  queries.forEach(q => q.addEventListener('change', notify))
  return () => queries.forEach(q => q.removeEventListener('change', notify))
}

function ReplayIntro() {
  const phone = useSyncExternalStore(subscribeMedia, () => window.matchMedia('(max-width: 719px)').matches, () => false)
  const reduced = useSyncExternalStore(subscribeMedia, () => window.matchMedia('(prefers-reduced-motion: reduce)').matches, () => false)
  return <section className="b3" aria-labelledby="hero-headline" data-motion={reduced ? 'reduced' : 'full'}>
    <div className="b3-wrap b3-hero">
      <h1 id="hero-headline"><span>Jump to the moment</span> <span>chat lost it.</span></h1>
      <div className="b3-dek">
        <p>Find the biggest reactions in Twitch streams and replay exactly what happened.</p>
        <div className="b3-act sl-hero__actions">
          <InstallCta className="b3-cta" data-cta="chrome-install-hero" icon="mark" />
          <Link to="/analytics" className="b3-link" onPointerEnter={prepareHub} onFocus={prepareHub}
            onClick={() => capturePublicCta('open_analytics')}>Open the Hub</Link>
        </div>
        <p className="b3-desk">Desktop extension for Chrome, Edge and Firefox</p>
      </div>
    </div>
    <div className="b3-wrap" id="demo" tabIndex={-1} data-nosnippet="">
      <ReplaySlot reduced={reduced} phone={phone} />
    </div>
    <div className="b3-wrap b3-phone-act sl-hero__actions">
      <Link to="/analytics" className="b3-cta" onClick={() => capturePublicCta('open_analytics')}>Open the Hub</Link>
      <p className="b3-desk">Desktop extension for Chrome, Edge and Firefox</p>
    </div>
  </section>
}

// The demo video beside Twitch chat: its code loads only when the section comes into view.
const LandingDemoFilm = lazy(() => import('../../ui/components/landing/LandingDemoFilm').then(module => ({ default: module.LandingDemoFilm })))

const NO_LIVE: readonly HubLiveChannel[] = []

// Leave cold marketing visits alone. Start the route chunk on deliberate navigation intent.
function prepareHub() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (!connection?.saveData) void import('../analytics/AnalyticsHubV5Page').catch(() => undefined)
}

/**
 * Docks the hero's search in the header once the field has gone up under it, as the hub's
 * hero does with its bar (HubV5Hero): the header then shows the same box (HubV5DockSearch).
 */
function useDockedSearch(fieldRef: RefObject<HTMLElement | null>) {
  const store = useHubV5SearchStore()
  useEffect(() => {
    if (replayHome) { store.set({ docked: true }); return () => store.set({ docked: false }) }
    const field = fieldRef.current
    if (!field || typeof IntersectionObserver === 'undefined') return undefined
    const header = Math.round(document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0)
    const io = new IntersectionObserver(([entry]) => {
      if (entry) store.set({ docked: !entry.isIntersecting && entry.boundingClientRect.bottom <= header + 1 })
    }, { rootMargin: `${-header}px 0px 0px 0px` })
    io.observe(field)
    return () => {
      io.disconnect()
      store.set({ docked: false })
    }
  }, [fieldRef, store])
}

/**
 * The site's one header (SiteHeader) with the front page's pieces: the hub's docked search (11-18), and
 * Add to Chrome with Open the Hub, which step back while the hero's own buttons show (11-22).
 */
function LandingHeader({ heroButtons, live, games, emotes, list }: { heroButtons: boolean; live: readonly HubLiveChannel[]; games: readonly HubSearchGame[]; emotes: readonly HubSearchEmote[]; list: SearchListState }) {
  return (
    <SiteHeader
      mainId="landing-main"
      variant="public"
      dock={(
        // From 1100 px a field on the bar's middle, narrower a search button (landing.css).
        <div className="sl-dock">
          <HubV5DockSearch live={live} games={games} emotes={emotes} list={list} />
        </div>
      )}
      install={(
        <SiteHeaderStepBack hidden={heroButtons}>
          <InstallCta className="site-header__install" label="short" icon="mark" data-cta="chrome-install-nav" />
          <Link to="/analytics" className="site-header__hub" onClick={() => capturePublicCta('open_analytics')}>
            Open the Hub
          </Link>
        </SiteHeaderStepBack>
      )}
    />
  )
}

/** Only searching and reading are promised here: rating and commenting on a moment ask for a sign-in. */
const SEARCH_IS_FREE = 'Free to search. No account needed.'

/** Five live channels to try, busiest first, as on the hub. */
function TryChannels({ live }: { live: readonly HubLiveChannel[] }) {
  const channels = useMemo(() => channelsByViewers(live).slice(0, 5), [live])
  // Keep one chip row reserved while empty (see .sl-try min-height).
  // Longer desktop names may still wrap; phones keep a scrollable row.
  return (
    <p className="sl-try">
      {channels.length ? <span className="sl-try__label">Try</span> : null}
      {channels.map((c) => (
        <Link
          key={c.login}
          className="sl-try__chip"
          to={channelHref(c)}
          aria-label={`${c.displayName || c.login}, live, ${formatHubInt(c.viewers || 0)} viewers`}
        >
          <HubV5Avatar login={c.login} name={c.displayName} src={c.profileImageUrl} size={22} />
          <span>{c.displayName || c.login}</span>
        </Link>
      ))}
    </p>
  )
}

/** / and Ctrl/⌘K focus the search box on show, as on the hub: the header's once docked (opening its row when narrow), else the hero's. */
function useSearchShortcut() {
  const store = useHubV5SearchStore()
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const inField = Boolean(target && (/INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable))
      const cmdK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'
      const slash = event.key === '/' && !inField && !event.metaKey && !event.ctrlKey && !event.altKey
      if (!cmdK && !slash) return
      event.preventDefault()
      const { inputs } = store
      const dock = store.get().docked ? inputs.dock : null
      if (dock && !dock.getClientRects().length) inputs.openDock?.()
      const input = dock ?? inputs.hero
      input?.focus()
      input?.select()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [store])
}

/**
 * The front page is this hero and the demo (Aron's F2 pick, 11-02): find a
 * streamer, see what is trending, then add the extension or open the Hub.
 */
function Hero({
  live,
  games,
  emotes,
  list,
  emoteItems,
  moverItems,
  failed,
}: {
  live: readonly HubLiveChannel[]
  /** What the top search offers besides channels (3A): games live now and the top emotes. */
  games: readonly HubSearchGame[]
  emotes: readonly HubSearchEmote[]
  /** Whether the live channels are in, still loading or not coming. */
  list: SearchListState
  emoteItems: ReturnType<typeof buildEmoteTicker>
  moverItems: ReturnType<typeof buildMoverTicker>
  /** The live read failed with nothing on screen: the strip's place says so. */
  failed: boolean
}) {
  const searchRef = useRef<HTMLDivElement>(null)
  useSearchShortcut()
  useDockedSearch(searchRef)
  if (replayHome) return <>
    <ReplayIntro />
    <section className="sl-container b3-search-real" aria-labelledby="home-search-title">
      <h2 id="home-search-title">Explore the Twitch channels we track</h2>
      <div className="sl-search" ref={searchRef}>
        <HubV5SearchBox live={live} variant="hero" games={games} emotes={emotes} list={list} />
      </div>
      <p className="sl-search__free">{SEARCH_IS_FREE}</p>
      <TryChannels live={live} />
    </section>
  </>
  return (
    <section className="sl-hero sl-hero--stage" aria-labelledby="hero-headline">
      <div className="sl-stage">
        <h1 id="hero-headline">
          Find the Twitch moments people <span className="sl-accent">actually reacted to.</span>
        </h1>
        <p>Chat, emotes and top moments for the Twitch channels we track, minute by minute.</p>
        <div className="sl-search" ref={searchRef}>
          <HubV5SearchBox live={live} variant="hero" games={games} emotes={emotes} list={list} />
        </div>
        <p className="sl-search__free">{SEARCH_IS_FREE}</p>
        <TryChannels live={live} />
        <div className="sl-tickwrap" role="group" aria-label="Latest available emote and channel snapshot">
          <EmoteTicker variant="a" label="Trending emotes" items={emoteItems} />
          <EmoteTicker variant="b" label="Trending channels" items={moverItems} />
          {failed ? <p className="sl-tick-none" role="status">Live numbers aren’t loading right now.</p> : null}
        </div>
        <div className="sl-hero__actions">
          <InstallCta className={buttonClass('default', 'lg')} data-cta="chrome-install-hero" icon="mark" />
          {/* a phone leads with this one, filled, and no install button (P1, 11-02; landing.css) */}
          <Link to="/analytics" className={buttonClass('outline', 'lg', { className: 'sl-hero__hub' })}
            onPointerEnter={prepareHub} onFocus={prepareHub} onClick={() => capturePublicCta('open_analytics')}>
            <LineChart size={17} aria-hidden="true" />
            Open the Hub
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <DesktopInstallLinks>{(chrome, edge, firefox) => <>Desktop extension for {chrome}, {edge} and {firefox}</>}</DesktopInstallLinks>
        {/* ★ A1: the way down to the demo, which it starts from the top */}
        <LandingScrollCue />
      </div>
    </section>
  )
}

export default function Landing() {
  const hub = useHomeHub()
  const { data, loadSource, hubEndpointOk, error, dataAsOf } = hub
  const list = searchListState(hub)
  const emoteItems = useMemo(() => buildEmoteTicker(data), [data])
  const moverItems = useMemo(() => buildMoverTicker(data), [data])
  const live = data?.liveChannels ?? NO_LIVE
  // S1: only a Hub answer read just now confirms who is live, and only for ten minutes (useLiveNowShown).
  const hubFresh = Boolean(data) && loadSource === 'full' && hubEndpointOk && !error
  const confirmedLive = useLiveNowShown(hubFresh, data, dataAsOf) ? live : undefined
  const searchGames = useMemo(() => hubSearchGames(whereChatIs(live, undefined, '30m'), hubCategoryArt(data?.livePulseMoments ?? [])), [live, data?.livePulseMoments])
  const searchEmotes = useMemo(() => hubSearchEmotes([{ topEmotes: data?.topEmotes }]), [data?.topEmotes])
  // One store for the box and the / shortcut.
  const [searchStore] = useState(createHubV5SearchStore)
  const mainRef = useRef<HTMLElement | null>(null)
  const heroButtons = useHeroButtonsInView(mainRef)
  const pageRef = useRef<HTMLDivElement>(null)
  useStillOnLeave(pageRef)

  useEffect(() => {
    const root = mainRef.current
    if (!root) return
    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'))
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      targets.forEach((el) => el.classList.add('is-in'))
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in')
            io.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' },
    )
    targets.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <HubV5SearchContext.Provider value={searchStore}>
      <div className="sp-landing" ref={pageRef}>
        {!replayHome && <HeroBackdrop data={data} />}
        <LandingHeader heroButtons={heroButtons} live={live} games={searchGames} emotes={searchEmotes} list={list} />
        <SiteLanguageSuggestion />
        <main id="landing-main" tabIndex={-1} className="sl-main" ref={mainRef}>
          <Hero live={live} games={searchGames} emotes={searchEmotes} list={list} emoteItems={emoteItems} moverItems={moverItems} failed={Boolean(error) && !data} />

          {/* tabIndex: the hero's cue moves focus here, so a keyboard carries on from the demo */}
          {!replayHome && <section data-nosnippet="" id="demo" className="sl-section" aria-labelledby="demo-title" tabIndex={-1}>
            <div className="sl-container">
              <div className="sl-section-head" data-reveal>
                <h2 id="demo-title">See it beside Twitch chat</h2>
                <p>To see chat activity while watching Twitch, select Pulse beside Chat on a channel we track.</p>
              </div>
              <DeferredDemo><LandingDemoFilm /></DeferredDemo>
              {/* The film shows moving backgrounds and two clip tools that aren't out, so the caption says so. */}
              <p className="sl-demo-note">
                Sample data. Some of what it shows isn’t out yet. <Link to="/guides/find-twitch-moments#data-details">How to read the chart</Link> · <Link to="/guides/find-twitch-moments#review-moment">Find highlights in a Twitch VOD</Link>
              </p>
            </div>
          </section>}
          {/* ★ A (board demos-1dec): BrainChat, ReplayForge and ClipFind, coming later */}
          <LandingInTheWorks />
          <div className="sl-container sl-streamer-stats"><StreamerChatStats live={confirmedLive} /></div>
          <section className="sl-section" aria-labelledby="about-title">
            <div className="sl-container">
              <div className="sl-section-head" data-reveal>
                <h2 id="about-title">What is StreamPulse?</h2>
                <p>
                  StreamPulse counts Twitch chat and top emotes, 7TV ones included, minute by minute for the channels we
                  track, and marks the reaction moments when chat jumps.
                </p>
                <p>
                  Open the Hub on this website to look up a channel. There’s nothing to install. To see the numbers while you
                  watch, add the free desktop extension for Chrome, Edge or Firefox. It puts a Pulse panel beside Twitch chat.
                </p>
                {replayHome && <DesktopInstallLinks className="sl-replay-install">{(chrome, edge, firefox) => <>
                  Install StreamPulse for {chrome}, {edge} or {firefox}. On a tracked channel, select Pulse beside Chat to see minute-by-minute activity.
                </>}</DesktopInstallLinks>}
              </div>
            </div>
          </section>
          <section className="sl-section" aria-labelledby="guides-title">
            <div className="sl-container">
              <div className="sl-section-head sl-section-head--start" data-reveal>
                <h2 id="guides-title">Guides</h2>
              </div>
              <nav className="growth-guide__related" aria-labelledby="guides-title">
                <Link to="/guides/twitch-vod-timestamps">Create a Twitch VOD timestamp link</Link>
                <Link to="/guides/find-twitch-moments">Find and bookmark Twitch moments</Link>
              </nav>
            </div>
          </section>
        </main>
        <SiteFooter />
      </div>
    </HubV5SearchContext.Provider>
  )
}

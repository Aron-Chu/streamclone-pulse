import { Fragment, lazy, useMemo, useRef } from 'react'
import { Link, useLocation, type LinkProps } from 'react-router-dom'
import { ArrowRight, LineChart } from 'lucide-react'
import '../../../ui/tokens.css'
import '../../../ui/components/landing/landing.css'
import '../growth-guides.css'
import './localized.css'
import { buttonClass } from '../../../ui/primitives'
import { usePublicHubData } from '../../../hooks/usePublicHubData'
import { HeroBackdrop } from '../../../ui/components/landing/HeroBackdrop'
import { EmoteTicker } from '../../../ui/components/landing/EmoteTicker'
import { buildEmoteTicker, buildMoverTicker } from '../../../ui/components/landing/landingData'
import { LandingScrollCue } from '../../../ui/components/landing/LandingScrollCue'
import { DeferredDemo, useHeroButtonsInView, useLiveNowShown } from '../../../ui/components/landing/landingShared'
import { DesktopInstallLinks, InstallCta } from '../../../ui/components/InstallCta'
import { PublicLayout } from '../../../ui/components/PublicLayout'
import { SiteHeader, SiteHeaderStepBack } from '../../../ui/components/SiteHeader'
import { SiteFooter } from '../../../ui/components/SiteFooter'
import { HubV5Avatar } from '../../../ui/components/hub/v5/HubV5Avatar'
import { channelHref, channelsByViewers } from '../../../ui/components/hub/v5/hubV5Model'
import { capturePublicCta } from '../../../lib/productAnalytics'
import { HELP_PATH } from '../../../lib/externalLinks'
import { SiteChromeContext } from '../../../lib/siteChrome'
import { hubLinkState, localizedPath } from '../../../lib/siteLocales'
import type { HubLiveChannel } from '../../../lib/publicHub'
import { TimestampLinkBuilder } from '../TimestampLinkBuilder'
import type { LocalizedSiteContent } from './localizedContent'

/**
 * The home page and the two guides in another language (src/lib/siteLocales.ts).
 * Same layout, classes and buttons as the English pages; the words come from
 * the language's content. Left out for now, because they lead into English
 * screens: the home page's search, its "in the works" cards and the streamer
 * chat stats, and the guides' feedback question and streamer list.
 */

const LandingBesideChat = lazy(() => import('../../../ui/components/landing/besideChat/LandingBesideChat').then(module => ({ default: module.LandingBesideChat })))

const NO_LIVE: readonly HubLiveChannel[] = []

/** A link to the Hub that tells it which language page the visitor came from, so it can offer the way back (board 6 Dec ★H1). */
export function HubLink(props: Omit<LinkProps, 'to' | 'state'>) {
  const { pathname } = useLocation()
  return <Link {...props} to="/analytics" state={hubLinkState(pathname)} />
}

/** A viewer count grouped the language's way (12.000 in Spanish and Portuguese), or a dash for a missing one. */
function formatViewers(value: number, locale: string): string {
  return Number.isFinite(value) ? new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value) : '—'
}

/** Five live channels to try, busiest first, as on the English home page. */
function TryChannels({ live, content }: { live: readonly HubLiveChannel[]; content: LocalizedSiteContent }) {
  const channels = useMemo(() => channelsByViewers(live).slice(0, 5), [live])
  return (
    <p className="sl-try">
      {channels.length ? <span className="sl-try__label">{content.landing.tryLabel}</span> : null}
      {channels.map((c) => (
        <Link
          key={c.login}
          className="sl-try__chip"
          to={channelHref(c)}
          aria-label={content.landing.liveChannelLabel(c.displayName || c.login, formatViewers(c.viewers || 0, content.locale))}
        >
          <HubV5Avatar login={c.login} name={c.displayName} src={c.profileImageUrl} size={22} />
          <span>{c.displayName || c.login}</span>
        </Link>
      ))}
    </p>
  )
}

export function LocalizedLanding({ content }: { content: LocalizedSiteContent }) {
  const { landing, locale } = content
  // One bounded snapshot for the backdrop, tickers and channels to try, as on the English home page.
  const { data, loadSource, hubEndpointOk, error, dataAsOf } = usePublicHubData({ pollMs: 0, activityWindow: '30m', projection: 'tickers' })
  const emoteItems = useMemo(() => buildEmoteTicker(data), [data])
  const moverItems = useMemo(() => buildMoverTicker(data), [data])
  // Only a Hub answer read just now names who is live, and only for ten minutes, as on the English page.
  const hubFresh = Boolean(data) && loadSource === 'full' && hubEndpointOk && !error
  const live = useLiveNowShown(hubFresh, data, dataAsOf) ? data?.liveChannels ?? NO_LIVE : NO_LIVE
  const mainRef = useRef<HTMLElement | null>(null)
  const heroButtons = useHeroButtonsInView(mainRef)
  return (
    <SiteChromeContext.Provider value={content.chrome}>
      <div className="sp-landing">
        <HeroBackdrop data={data} />
        <SiteHeader
          mainId="landing-main"
          variant="public"
          install={(
            <SiteHeaderStepBack hidden={heroButtons}>
              <InstallCta className="site-header__install" label="short" icon="mark" data-cta="chrome-install-nav" />
              <HubLink className="site-header__hub" onClick={() => capturePublicCta('open_analytics')}>
                {landing.openHub}
              </HubLink>
            </SiteHeaderStepBack>
          )}
        />
        <main id="landing-main" tabIndex={-1} className="sl-main" ref={mainRef}>
          <section className="sl-hero sl-hero--stage" aria-labelledby="hero-headline">
            <div className="sl-stage">
              <h1 id="hero-headline">
                {landing.headlineLead}<span className="sl-accent">{landing.headlineAccent}</span>
              </h1>
              <p>{landing.lead}</p>
              <TryChannels live={live} content={content} />
              <div className="sl-tickwrap" aria-label={landing.tickerLabel}>
                <EmoteTicker variant="a" label={landing.trendingEmotes} items={emoteItems}
                  pauseLabel={landing.tickerPause(landing.trendingEmotes)} playLabel={landing.tickerPlay(landing.trendingEmotes)} />
                <EmoteTicker variant="b" label={landing.trendingChannels} items={moverItems}
                  pauseLabel={landing.tickerPause(landing.trendingChannels)} playLabel={landing.tickerPlay(landing.trendingChannels)} />
              </div>
              <div className="sl-hero__actions">
                <InstallCta className={buttonClass('default', 'lg')} data-cta="chrome-install-hero" icon="mark" />
                <HubLink className={buttonClass('outline', 'lg', { className: 'sl-hero__hub' })} onClick={() => capturePublicCta('open_analytics')}>
                  <LineChart size={17} aria-hidden="true" />
                  {landing.openHub}
                  <ArrowRight size={16} aria-hidden="true" />
                </HubLink>
              </div>
              <DesktopInstallLinks>{landing.desktopNote}</DesktopInstallLinks>
              {landing.openHubNote ? <p className="sl-hero__desk sl-hero__hub-note">{landing.openHubNote}</p> : null}
              <LandingScrollCue label={landing.scrollCue} />
            </div>
          </section>

          <section id="demo" className="sl-section" aria-labelledby="demo-title" tabIndex={-1}>
            <div className="sl-container">
              <div className="sl-section-head">
                <h2 id="demo-title">{landing.demoTitle}</h2>
                <span className="sl-sample-label">{landing.demoSample}</span>
                <p>{landing.demoText}</p>
              </div>
              <DeferredDemo fallbackText={landing.demoFallback}><LandingBesideChat /></DeferredDemo>
            </div>
          </section>
          <section className="sl-section" aria-labelledby="about-title">
            <div className="sl-container">
              <div className="sl-section-head">
                <h2 id="about-title">{landing.aboutTitle}</h2>
                <p>{landing.aboutText}</p>
              </div>
            </div>
          </section>
          <section className="sl-section" aria-labelledby="guides-title">
            <div className="sl-container">
              <div className="sl-section-head">
                <h2 id="guides-title">{landing.guidesTitle}</h2>
                <p>{landing.englishNote}</p>
              </div>
              <nav className="growth-guide__related" aria-labelledby="guides-title">
                <Link to={localizedPath(locale, '/guides/twitch-vod-timestamps')}>{landing.timestampsGuide}</Link>
                <Link to={localizedPath(locale, '/guides/find-twitch-moments')}>{landing.momentsGuide}</Link>
              </nav>
            </div>
          </section>
        </main>
        <SiteFooter />
      </div>
    </SiteChromeContext.Provider>
  )
}

const TWITCH_VOD_GUIDE = 'https://help.twitch.tv/s/article/video-on-demand'
const TWITCH_SHARE_GUIDE = 'https://help.twitch.tv/s/article/how-to-share-a-stream'

export function LocalizedTimestampsGuide({ content }: { content: LocalizedSiteContent }) {
  const { timestamps: t, locale, inEnglish } = content
  return (
    <SiteChromeContext.Provider value={content.chrome}>
      <PublicLayout><article className="panel public-document growth-guide">
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
        <p>{t.builderIntro}</p>
        <TimestampLinkBuilder copy={t.builder} feedback={false} />
        <p>{t.shareTip}</p>
        <h2>{t.whichTimeTitle}</h2>
        {t.whichTime.map(text => <p key={text}>{text}</p>)}
        <h2>{t.whyTitle}</h2>
        <p>{t.whyIntro}</p>
        <ul>{t.retention.map(text => <li key={text}>{text}</li>)}</ul>
        <p>{t.whyOutro}<a href={TWITCH_VOD_GUIDE} target="_blank" rel="noopener noreferrer">{t.twitchVodGuide}</a></p>
        <h2>{t.checkTitle}</h2>
        <ol>{t.checkSteps.map(text => <li key={text}>{text}</li>)}</ol>
        <p>{t.backupNote}</p>
        <div className="public-document__actions">
          <InstallCta className="btn btn-primary" />
          <HubLink className="btn btn-secondary">{t.exploreHub}</HubLink>
        </div>
        <nav className="growth-guide__related" aria-label={t.relatedLabel}>
          <Link to={localizedPath(locale, '/guides/find-twitch-moments')}>{t.relatedMoments}</Link>
          <Link to={HELP_PATH}>{t.relatedHelp}{inEnglish}</Link>
        </nav>
        <p className="growth-guide__source">{t.sourceNote}<a href={TWITCH_SHARE_GUIDE} target="_blank" rel="noopener noreferrer">{t.twitchShareGuide}</a></p>
      </article></PublicLayout>
    </SiteChromeContext.Provider>
  )
}

export function LocalizedMomentsGuide({ content }: { content: LocalizedSiteContent }) {
  const { moments: m, locale, inEnglish } = content
  return (
    <SiteChromeContext.Provider value={content.chrome}>
      <PublicLayout><article className="panel public-document growth-guide">
        <h1>{m.title}</h1>
        <p>{m.intro}</p>
        <nav className="public-toc" aria-label={m.tocLabel}>
          <a href="#coverage-first">{m.toc.coverage}</a>
          <a href="#data-details">{m.toc.data}</a>
          <a href="#review-moment">{m.toc.review}</a>
          <a href="#save-context">{m.toc.save}</a>
          <a href="#editor-workflow">{m.toc.editor}</a>
          <a href="#chat-stats-questions">{m.toc.questions}</a>
        </nav>
        <section id="coverage-first"><h2>{m.coverage.title}</h2>
          {m.coverage.paragraphs.map((text, index) => <p key={index}>{text}</p>)}</section>
        <section id="data-details"><h2>{m.data.title}</h2>
          {m.data.items.map(item => <p key={item.term}><strong>{item.term}</strong>{item.text}</p>)}</section>
        <section id="review-moment"><h2>{m.review.title}</h2>
          {m.review.paragraphs.map(text => <p key={text}>{text}</p>)}
          {m.workedExample ? (
            <aside className="moments-walkthrough" aria-labelledby="worked-example-title">
              <h3 id="worked-example-title">{m.workedExample.title}</h3>
              <p>{m.workedExample.summary}</p>
              <p className="moments-ui-path" aria-label={m.workedExample.uiPathLabel}>
                {m.workedExample.uiPath.map((step, i) => (
                  <Fragment key={step}>
                    {i > 0 ? <span className="moments-ui-path__sep" aria-hidden="true">→</span> : null}
                    <span className="moments-ui-path__pill">{step}</span>
                  </Fragment>
                ))}
              </p>
              <ol>{m.workedExample.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
              <p className="moments-walkthrough__note">{m.workedExample.note}</p>
            </aside>
          ) : null}
        </section>
        <section id="save-context"><h2>{m.save.title}</h2>
          {m.save.paragraphs.map((text, index) => <p key={index}>{text}</p>)}</section>
        <section id="editor-workflow"><h2>{m.editor.title}</h2>
          <ol>{m.editor.steps.map(text => <li key={text}>{text}</li>)}</ol>
          <p>{m.editor.outro}</p></section>
        <section id="chat-stats-questions"><h2>{m.questions.title}</h2>
          {m.questions.items.map(item => <Fragment key={item.question}><h3>{item.question}</h3><p>{item.answer}</p></Fragment>)}</section>
        {m.publicExamples ? (
          <div className="moments-examples" aria-labelledby="public-examples-title">
            <h2 id="public-examples-title">{m.publicExamples.title}</h2>
            <p>{m.publicExamples.intro}</p>
            <ul className="moments-examples__list">
              {m.publicExamples.items.map(item => (
                <li key={item.to}>
                  <Link to={item.to}>
                    <span className="moments-examples__name">{item.name}{inEnglish}</span>
                    <span className="moments-examples__stat">{item.stat}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="moments-examples__all"><Link to="/recaps">{m.publicExamples.recapsLabel}{inEnglish}</Link></p>
          </div>
        ) : null}
        <div className="public-document__actions">
          <InstallCta className="btn btn-primary" />
          <Link className="btn btn-secondary" to="/help#install">{m.installGuide}{inEnglish}</Link>
        </div>
        <nav className="growth-guide__related" aria-label={m.relatedLabel}>
          <Link to={localizedPath(locale, '/guides/twitch-vod-timestamps')}>{m.relatedTimestamps}</Link>
          <Link to={HELP_PATH}>{m.relatedHelp}{inEnglish}</Link>
        </nav>
      </article></PublicLayout>
    </SiteChromeContext.Provider>
  )
}

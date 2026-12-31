import FindTwitchMomentsGuide from './routes/public/FindTwitchMomentsGuide'
import TwitchVodTimestampsGuide from './routes/public/TwitchVodTimestampsGuide'
import GuidesIndex from './routes/public/guides/GuidesIndex'
import SaveTwitchStreamsGuide from './routes/public/guides/SaveTwitchStreamsGuide'
import WatchOldTwitchStreamsGuide from './routes/public/guides/WatchOldTwitchStreamsGuide'
import RewindTwitchStreamGuide from './routes/public/guides/RewindTwitchStreamGuide'
import TwitchChatHistoryGuide from './routes/public/guides/TwitchChatHistoryGuide'
import DocsHome from './routes/public/docs/DocsHome'
import ApiReference from './routes/public/docs/ApiReference'
import Connector from './routes/public/docs/Connector'
import { Suspense } from 'react'
import Recaps from './routes/public/Recaps'
export { GROWTH_PAGES } from './lib/growthPages'
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import Landing from './routes/public/Landing'
import Help from './routes/public/Help'
import Privacy from './routes/public/Privacy'
import Terms from './routes/public/Terms'
import Refunds from './routes/public/Refunds'
import Withdraw from './routes/public/Withdraw'
import Supporter from './routes/public/Supporter'
import SupporterThanks from './routes/public/SupporterThanks'
import Discord from './routes/public/Discord'
import Status from './routes/public/Status'
import Changelog from './routes/public/Changelog'
import BrainChat from './routes/public/BrainChat'
import DataPage, { type DataPagePayload } from './routes/public/DataPage'
import NotFound from './routes/public/NotFound'
import { PublicLayout } from './ui/components/PublicLayout'
import { AnalyticsRouteFallback } from './routes/AnalyticsRouteFallback'
import AnalyticsHubV5Page from './routes/analytics/AnalyticsHubV5Page'
import AnalyticsEmotesPage from './routes/analytics/AnalyticsEmotesPage'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as Es from './routes/public/localized/es'
import * as PtBr from './routes/public/localized/pt-br'
import * as Ja from './routes/public/localized/ja'
import * as ZhTw from './routes/public/localized/zh-tw'
import { splitLocalePath, type TranslatedLocale } from './lib/siteLocales'

const DATA_PAGES = Object.values(import.meta.glob<DataPagePayload>('./generated/data-pages/*.json', { eager: true, import: 'default' }))

const LOCALIZED_MODULES: Record<TranslatedLocale, typeof Es> = { es: Es, 'pt-BR': PtBr, ja: Ja, 'zh-TW': ZhTw }

/** The home page or a guide in another language, for /es, /ja/guides/… and so on. */
function localizedPage(path: string) {
  const { locale, path: englishPath } = splitLocalePath(path)
  if (locale === 'en') return null
  const pages = LOCALIZED_MODULES[locale]
  return englishPath === '/' ? <pages.Landing />
    : englishPath === '/guides/twitch-vod-timestamps' ? <pages.TimestampsGuide />
    : englishPath === '/guides/find-twitch-moments' ? <pages.MomentsGuide />
    : null
}

/** The loading shells, and the address each is drawn for: "-" is no channel, so that one names no page and lights Hub. */
const waitsAt: Record<string, string> = { '/analytics-fallback': '/analytics/-', '/analytics-moments-fallback': '/analytics/moments' }

/** Render the actual public components, without a network request or private state. */
export function prerenderPublicPage(path: string): string {
  // The builder's old address shows the guide it moved into; the old help pages show Help. Both point search to the new page.
  const data = DATA_PAGES.find((candidate) => candidate.path === path)
  const page = data ? <DataPage page={data} /> : localizedPage(path) ?? (path === '/guides/twitch-vod-timestamps' || path === '/tools/twitch-vod-timestamp-link' ? <TwitchVodTimestampsGuide />
    : path === '/guides/find-twitch-moments' ? <FindTwitchMomentsGuide />
    : path === '/guides' ? <GuidesIndex />
    : path === '/guides/save-twitch-streams' ? <SaveTwitchStreamsGuide />
    : path === '/guides/watch-old-twitch-streams' ? <WatchOldTwitchStreamsGuide />
    : path === '/guides/rewind-twitch-stream' ? <RewindTwitchStreamGuide />
    : path === '/guides/twitch-chat-history' ? <TwitchChatHistoryGuide />
    : path === '/recaps' ? <Recaps />
    : path === '/' ? <Landing />
    : path === '/docs' ? <DocsHome />
    : path === '/docs/api' ? <ApiReference />
    : path === '/docs/connector' ? <Connector />
    : ['/help', '/support', '/feedback'].includes(path) || path.startsWith('/docs/') ? <Help />
    : path === '/privacy' ? <Privacy />
    : path === '/terms' ? <Terms />
    : path === '/refunds' ? <Refunds />
    : path === '/withdraw' ? <Withdraw />
    : path === '/supporter' ? <Supporter />
    : path === '/supporter/thanks' ? <SupporterThanks />
    : path === '/discord' ? <Discord />
    : path === '/status' ? <Status />
    : path === '/changelog' ? <Changelog />
    : path === '/brainchat' ? <BrainChat />
    // The hub as it first renders, waiting on its data: main.tsx loads it before the first render, so it never flashes.
    : path === '/analytics' ? <QueryClientProvider client={new QueryClient()}><AnalyticsHubV5Page /></QueryClientProvider>
    // The Emotes page the same way; scripts/prerender.mjs asks for it only in a build with the page (VITE_PUBLIC_EMOTES_PAGE).
    : path === '/analytics/emotes' ? <QueryClientProvider client={new QueryClient()}><AnalyticsEmotesPage /></QueryClientProvider>
    // Stream, channel and recap documents keep the loading shell: their pages load after the first render.
    : waitsAt[path]
      ? <><AnalyticsRouteFallback /><noscript><style>{'[data-analytics-route-skeleton]{display:none}'}</style><PublicLayout><article className="panel public-document"><h1>StreamPulse Analytics</h1>
        <p>Explore aggregate Twitch activity, timestamped moments, emotes, and tracked channels.</p>
        <p>Live measurements load when JavaScript is available. Coverage and freshness are shown with the data.</p>
        <a href="/help#hub">Read how the Hub works</a></article></PublicLayout></noscript></>
      : <NotFound />)
  // In the boundary the routes draw every page in (src/routes/index.tsx), so main.tsx can hydrate the markup.
  const routed = <StaticRouter location={waitsAt[path] ?? path}><Suspense fallback={null}>{page}</Suspense></StaticRouter>
  if (path !== '/analytics' && path !== '/analytics/emotes') return renderToString(routed)
  // The hub (and the emote map on its own page) measures itself in layout effects, which run once it mounts in the browser. On the server
  // React warns, once per component, that they do nothing; that is expected here, so it is not printed.
  const error = console.error
  console.error = (...args: unknown[]) => {
    if (!(typeof args[0] === 'string' && args[0].startsWith('Warning: useLayoutEffect does nothing on the server'))) error(...args)
  }
  try {
    return renderToString(routed)
  } finally {
    console.error = error
  }
}

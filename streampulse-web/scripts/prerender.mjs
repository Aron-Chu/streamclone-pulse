/**
 * Post-build prerender: emit static HTML shells for public routes (WEB-002).
 * /admin stays SPA-only.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer, loadConfigFromFile, loadEnv } from 'vite'
import { dataPageMetadata, dataPageSlug, emotePagePaths, filesUnder, isDocument, readDataPages, sitemapWithDataPages } from './data-pages.mjs'
import { emotesStructuredData, readEmoteSnapshot } from './emote-snapshot.mjs'
import { ACCOUNT_SHELLS } from './public-page-list.mjs'
import { recordBuild, structuredDataTag } from './published-pages.mjs'
import { readBuildPilot, readRecapPictures, recapFile, renderRecapDocument, recapRedirects, sitemapWithRecaps } from './recap-pilot.mjs'
import { sitemapWithStatedDates, statedUpdateDate } from './sitemap-lastmod.mjs'
import { SEARCH_START, sitemapWithoutWaiting, waitingForSearch } from './search-schedule.mjs'
import { accountMomentsOn, accountRedirects } from './account-redirects.mjs'
import { momentPageRedirects } from './moment-page-redirects.mjs'
import { emotesPageListed, emotesPageOn, emotesPageRedirects, sitemapWithEmotes } from './emotes-page-build.mjs'

import { withCriticalCss } from './critical-css.mjs'
import { cardName, renderCard } from './og/route-card.mjs'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const dist = join(root, 'dist')
const indexPath = join(dist, 'index.html')
const indexHtml = readFileSync(indexPath, 'utf8')
const origin = 'https://streampulse.stream'
const pilotPages = readBuildPilot(root)
const recapPictures = readRecapPictures(root)
const dataPages = readDataPages(root)
// The Emotes page is prerendered only in a build with its switch on (the env vite build read).
const buildEnv = { ...process.env, ...loadEnv('production', root, ['VITE_']) }
const emotesPage = emotesPageOn(buildEnv)
const emoteSnapshot = readEmoteSnapshot(root)
const emotesListed = emotesPage && emotesPageListed(emoteSnapshot)
const analyticsCriticalStyles = readdirSync(join(dist, 'assets'))
  .filter(name => /^figma-analytics-.+\.css$/.test(name))
  .map(name => `<link rel="stylesheet" href="/assets/${name}">`)
  .join('\n    ')
// Public pages load on demand (src/routes/index.tsx). Each prerendered page
// preloads its own chunks, so they download beside the entry, not after it.
const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'))
const publicPageSources = {
  '': 'Landing',
  'tools/twitch-vod-timestamp-link': 'TwitchVodTimestampsGuide',
  'guides/find-twitch-moments': 'FindTwitchMomentsGuide',
  'guides/twitch-vod-timestamps': 'TwitchVodTimestampsGuide',
  'guides': 'guides/GuidesIndex',
  'guides/save-twitch-streams': 'guides/SaveTwitchStreamsGuide',
  'guides/watch-old-twitch-streams': 'guides/WatchOldTwitchStreamsGuide',
  'guides/rewind-twitch-stream': 'guides/RewindTwitchStreamGuide',
  'guides/twitch-chat-history': 'guides/TwitchChatHistoryGuide',
  help: 'Help', docs: 'docs/DocsHome', 'docs/api': 'docs/ApiReference', 'docs/connector': 'docs/Connector', status: 'Status', privacy: 'Privacy', terms: 'Terms', refunds: 'Refunds', withdraw: 'Withdraw',
  supporter: 'Supporter', 'supporter/thanks': 'SupporterThanks', support: 'Help',
  feedback: 'Help', discord: 'Discord', changelog: 'Changelog', recaps: 'Recaps', brainchat: 'BrainChat',
}
function chunkFiles(key, files = new Set()) {
  const chunk = manifest[key]
  if (!chunk || files.has(chunk.file)) return files
  files.add(chunk.file)
  for (const imported of chunk.imports ?? []) chunkFiles(imported, files)
  return files
}
const entryChunks = chunkFiles('index.html')
/** A chunk's styles in the order Vite's preload adds them: what it imports first, then its own. */
function chunkStyles(key, styles = new Set(), seen = new Set()) {
  const chunk = manifest[key]
  if (!chunk || seen.has(key)) return styles
  seen.add(key)
  for (const imported of chunk.imports ?? []) chunkStyles(imported, styles, seen)
  for (const file of chunk.css ?? []) styles.add(file)
  return styles
}
const entryStyles = chunkStyles('index.html')
function pageSource(path) {
  return dataPages.some(page => page.path === `/${path}`) ? 'src/routes/public/DataPageRoute.tsx'
    : path === 'analytics' ? 'src/routes/analytics/AnalyticsHubV5Page.tsx'
    : path === 'analytics/emotes' ? 'src/routes/analytics/AnalyticsEmotesPage.tsx'
    : publicPageSources[path] != null ? `src/routes/public/${publicPageSources[path]}.tsx` : null
}
/** The document's stylesheets, in the same order, ahead of its first script. */
function stylesFirst(html) {
  const styles = html.match(/\s*<link rel="stylesheet"[^>]*>/g) ?? []
  for (const style of styles) html = html.replace(style, '')
  return html.replace(/\s*<script type="module"/, (script) => styles.join('') + script)
}
/**
 * The page's own chunks, beside the entry. Its styles that are not in the
 * first stylesheet come with the document too, so a prerendered page (the hub,
 * the home page) paints styled; Vite's loader finds them there and adds none.
 */
function pagePreloads(sources, { styles: withStyles = true } = {}) {
  const styles = new Set()
  const scripts = new Set()
  for (const source of sources) {
    if (withStyles) for (const file of chunkStyles(source)) styles.add(file)
    for (const file of chunkFiles(source)) scripts.add(file)
  }
  return [
    ...[...styles].filter(file => !entryStyles.has(file) && !analyticsCriticalStyles.includes(`/${file}"`))
      .map(file => `<link rel="stylesheet" crossorigin href="/${file}">`),
    ...[...scripts].filter(file => !entryChunks.has(file)).map(file => `<link rel="modulepreload" crossorigin href="/${file}">`),
  ].join('\n    ')
}
// Stream and channel pages: their document preloads the console's code, so it
// downloads beside the entry instead of after the first render asks for it.
// That includes what the console view imports on demand (one level): when the
// console package loads through import(), it is a dynamic import of the view,
// which the static walk above does not follow.
// Scripts only: the loading shell paints with the analytics styles it already has.
const consoleView = 'src/routes/analytics/ConsoleChannelView.tsx'
const consolePreloads = pagePreloads(['src/routes/analytics/ChannelAnalyticsPage.tsx', consoleView,
  ...(manifest[consoleView]?.dynamicImports ?? [])], { styles: false })
// The Hub's first script (scripts/hub-early.js): it asks the API for the live numbers with the document.
const apiOrigin = buildEnv.VITE_BACKEND_URL?.trim().replace(/\/+$/, '') || 'https://api.streampulse.stream'
const hubEarly = readFileSync(join(root, 'scripts', 'hub-early.js'), 'utf8').replace(/^\/\*[\s\S]*?\*\/\s*/, '')
const hubEarlyPath = `/assets/hub-early-${createHash('sha256').update(hubEarly).digest('hex').slice(0, 8)}.js`
writeFileSync(join(dist, hubEarlyPath), hubEarly)
// Hub and stream pages show Twitch and 7TV pictures; open those connections
// with the document. No crossorigin: the pictures load as plain images.
const imagePreconnects = ['https://static-cdn.jtvnw.net', 'https://cdn.7tv.app']
  .map(href => `<link rel="preconnect" href="${href}" />`).join('\n    ')
// No preload for the page font: the size-matched stand-in in portal-fonts.css already keeps its swap from
// moving text. A preload (tried 11-23) took bandwidth from the stylesheets, and the font then often landed before the
// app mounted; the app's fresh headline, a little larger than in the stand-in, became a second largest paint about
// 0.5 s after the first on phones and tablets.
// Pictures a prerendered page imports render with their source paths on the
// server; the document must name the files the build emitted.
function builtAssetPaths(markup) {
  return markup.replace(/(?<=["'(\s,])\/src\/[^"'\s)?#,]+/g, (path) => {
    const file = manifest[path.slice(1)]?.file
    // The 0.3.0 Jump confirmation is small enough for Vite to inline. SSR still returns its source path.
    if (!file && path === '/src/demo/pictures/beside-vod-jumped.webp') {
      return 'data:image/webp;base64,' + readFileSync(join(root, path.slice(1))).toString('base64')
    }
    if (!file) throw new Error(`prerender: no built asset for ${path}`)
    return `/${file}`
  })
}
// Reuse the Vite source aliases/shims; no second page copy and no browser/network fetch.
const loaded = await loadConfigFromFile({ command: 'serve', mode: 'production' }, undefined, root)
if (!loaded) throw new Error('Missing Vite configuration for public prerender')
const nativePackages = ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query']
const aliases = Object.fromEntries(Object.entries(loaded.config.resolve?.alias ?? {})
  .filter(([name]) => !nativePackages.includes(name)))
// The account documents' card: the route fallback's account variant, rendered
// in the same module graph as the public pages so React and the router match.
const accountShellId = 'virtual:streampulse-account-shell'
const accountShellPlugin = {
  name: 'streampulse-prerender-account-shell',
  resolveId: (id) => (id === accountShellId ? `\0${accountShellId}` : undefined),
  load: (id) => (id === `\0${accountShellId}` ? [
    "import { createElement } from 'react'",
    "import { renderToString } from 'react-dom/server'",
    "import { StaticRouter } from 'react-router-dom'",
    "import { AnalyticsRouteFallback } from '/src/routes/AnalyticsRouteFallback.tsx'",
    'export function renderAccountShell(location) {',
    "  return renderToString(createElement(StaticRouter, { location }, createElement(AnalyticsRouteFallback, { variant: 'account' })))",
    '}',
  ].join('\n') : undefined),
}
const server = await createServer({
  ...loaded.config, configFile: false, root, mode: 'production',
  plugins: [...(loaded.config.plugins ?? []), accountShellPlugin],
  // This middleware server must not rewrite a running dev server's optimizer
  // metadata. Concurrent builds otherwise invalidate already-served imports.
  cacheDir: join(root, 'node_modules/.cache/streampulse-prerender'),
  resolve: { ...loaded.config.resolve, alias: aliases },
  ssr: { external: nativePackages },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null }, appType: 'custom',
})
let prerenderPublicPage, GROWTH_PAGES, GITHUB_REPO_URL, renderAccountShell, resolvePageMetadata
let LOCALIZED_PAGES, pageAlternates, pageLocale, siteConfig
try {
  ;({ prerenderPublicPage, GROWTH_PAGES } = await server.ssrLoadModule('/src/prerender.tsx'))
  siteConfig = await server.ssrLoadModule('/src/lib/publicSiteConfig.ts')
  ;({ GITHUB_REPO_URL } = await server.ssrLoadModule('/src/lib/externalLinks.ts'))
  ;({ renderAccountShell } = await server.ssrLoadModule(accountShellId))
  ;({ resolvePageMetadata } = await server.ssrLoadModule('/src/lib/pageMetadata.ts'))
  ;({ LOCALIZED_PAGES } = await server.ssrLoadModule('/src/lib/localizedPageMetadata.ts'))
  ;({ pageAlternates, pageLocale } = await server.ssrLoadModule('/src/lib/siteLocales.ts'))
} catch (error) {
  await server.close()
  throw error
}

// The help pages that became sections of /help, and the timestamp builder's old
// address. The edge 301s each to its new place (public/_redirects), so these
// pages serve a local preview, which has no edge rules, and the link checks
// that read this list. Search is pointed at the new page and they stay out of the sitemap.
const helpPage = {
  title: 'Help — StreamPulse',
  description: 'Install the free StreamPulse extension, fix common problems, or ask us on Discord, on GitHub or with the private feedback form.',
  canonicalPath: '/help',
}
const timestampGuide = GROWTH_PAGES.find((page) => page.path === 'guides/twitch-vod-timestamps')
// The home page and guides in each other language (src/lib/localizedPageMetadata.ts): es.html,
// es/guides/twitch-vod-timestamps.html and so on. Each language's pages come from one module.
for (const page of LOCALIZED_PAGES) publicPageSources[page.path] = `localized/${page.path.split('/')[0]}`
const routes = [
  // One emote, the emote ranking, stream times and the busiest chats (scripts/data-pages.mjs).
  ...dataPages.map(page => ({ path: page.path.slice(1), ...dataPageMetadata(page), data: page })),
  ...GROWTH_PAGES,
  ...LOCALIZED_PAGES.map(({ path, title, description, canonicalPath }) => ({ path, title, description, canonicalPath, robots: 'index,follow' })),
  { ...timestampGuide, path: 'tools/twitch-vod-timestamp-link', robots: 'noindex,nofollow' },
  {
    path: 'supporter/thanks',
    title: 'Return to your extension — StreamPulse',
    description: 'Return to StreamPulse to check your membership after Checkout.',
    canonicalPath: '/supporter/thanks',
    robots: 'noindex,nofollow',
  },
  {
    path: '',
    title: 'StreamPulse: Twitch Chat Stats & Top Moments',
    description: 'Explore Twitch chat stats, top emotes and reaction moments for tracked streams. Add the free Chrome, Edge or Firefox extension beside Twitch chat.',
    canonicalPath: '/',
    robots: 'index,follow',
  },
  {
    path: 'analytics',
    title: 'Twitch Chat Analytics: Live Stats & Top Emotes | StreamPulse',
    description: 'Search tracked Twitch channels to compare messages per minute, see top Twitch and 7TV emotes, and find the moments that sparked a reaction.',
    canonicalPath: '/analytics',
    robots: 'index,follow',
  },
  // The Emotes page: the hub's emote map on its own address, in a build with VITE_PUBLIC_EMOTES_PAGE on.
  // Its title and description are the ones the page shows at runtime (src/lib/pageMetadata.ts).
  ...(emotesPage ? [{ path: 'analytics/emotes', ...resolvePageMetadata('/analytics/emotes'), robots: emotesListed ? 'index,follow' : 'noindex,nofollow' }] : []),
  // One key per line: the extension's link checks read `path: '…',` at the start of a line.
  {
    path: 'help',
    ...helpPage,
    robots: 'index,follow',
  },
  {
    path: 'status',
    title: 'Service Status — StreamPulse',
    description: 'Is StreamPulse working right now? Live status of the website, live Twitch chat tracking and the Twitch panel data, with when it was last checked.',
    canonicalPath: '/status',
    robots: 'index,follow',
  },
  {
    path: 'privacy',
    title: 'Privacy Policy — StreamPulse',
    description: 'How the StreamPulse browser extension and website observe, send, and store data.',
    canonicalPath: '/privacy',
    robots: 'index,follow',
  },
  {
    path: 'terms',
    ...resolvePageMetadata('/terms'),
  },
  {
    path: 'refunds',
    // "and", not "&": renderShell splices the title in raw, and the same string
    // is reused inside og:/twitter: content attributes.
    title: 'Cancellation and Refunds — StreamPulse',
    description: 'How cancelling the optional Pulse Supporter membership works: no fee or minimum term, access until the paid period ends, and when a charge is refunded.',
    canonicalPath: '/refunds',
    robots: 'index,follow',
  },
  {
    path: 'withdraw',
    title: 'Withdraw from your contract — StreamPulse',
    description: 'Send a withdrawal request for your Pulse Supporter subscription.',
    canonicalPath: '/withdraw',
    robots: 'noindex,nofollow',
  },
  {
    path: 'supporter',
    ...resolvePageMetadata('/supporter'),
  },
  // The extension's "Send feedback" opens /feedback, and its billing help opens /support.
  {
    path: 'support',
    ...helpPage,
    robots: 'noindex,nofollow',
  },
  {
    path: 'feedback',
    ...helpPage,
    robots: 'noindex,nofollow',
  },
  {
    // The extension's "Join Discord" opens this page. It only forwards to the
    // build-time invite (or says there is none), so it stays out of search and
    // out of public/sitemap.xml.
    path: 'discord',
    title: 'Discord — StreamPulse',
    description: 'Join the public StreamPulse community on Discord.',
    canonicalPath: '/discord',
    robots: 'noindex,nofollow',
  },
  {
    // The extension's "Release details" links open this page. It describes only
    // released versions, so it is indexed and listed in public/sitemap.xml.
    path: 'changelog',
    title: 'Changelog — StreamPulse',
    description: 'What changed in each released version of the StreamPulse browser extension, newest first, with new features, fixes and known limitations.',
    canonicalPath: '/changelog',
    robots: 'index,follow',
  },
  {
    // The extension's BrainChat card links here. BrainChat is not out, so the
    // page stays out of search and out of public/sitemap.xml until it is.
    path: 'brainchat',
    title: 'BrainChat — StreamPulse',
    description: 'BrainChat reads Twitch chat around a moment and says what it was about. Coming later.',
    canonicalPath: '/brainchat',
    robots: 'noindex,nofollow',
  },
]

// Fallback for pages without an editorial share card: one shared 1200x630 card
// (public/og-default.png, source in scripts/og/). The ?v= changes the URL, so
// link-preview caches fetch the card again after a logo change.
const shareImage = {
  url: `${origin}/og-default.png?v=chorus`,
  type: 'image/png',
  width: '1200',
  height: '630',
  alt: 'StreamPulse: find the Twitch moments people actually reacted to.',
}

// The newest released version, from the release notes the extension and /changelog share. The manifest
// already names the version in development, which the stores do not have yet.
const releaseNotes = JSON.parse(readFileSync(join(root, '..', 'src', 'shared', 'release-notes.json'), 'utf8'))
const releasedVersion = releaseNotes.releases.find((release) => release.status === 'released')?.version
if (!releasedVersion) throw new Error('src/shared/release-notes.json names no released version')

// The extension's store listings, which the home page's structured data names as the same product.
const storeListings = [
  siteConfig.CHROME_WEB_STORE_LISTING_URL,
  siteConfig.FIREFOX_ADDONS_LISTING_URL,
  siteConfig.EDGE_ADDONS_LISTING_URL,
]

function escapeAttribute(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function upsertMeta(html, attribute, key, content) {
  const tag = `<meta ${attribute}="${key}" content="${escapeAttribute(content)}" />`
  const pattern = new RegExp(`<meta\\s+${attribute}="${key}"[^>]*>`, 'i')
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace('</head>', `    ${tag}\n  </head>`)
}

// Addresses whose route draws something else than the document shows (a redirect), and the hub and its emote map,
// whose first layout effects resize what was served: hydrated, that is a real layout shift. Status says how long ago it was checked.
const startFresh = new Set(['support', 'feedback', 'tools/twitch-vod-timestamp-link', 'analytics', 'analytics/emotes', 'status'])

function renderShell(metadata) {
  // null for the 404, which is not a page of its own.
  const canonical = metadata.canonicalPath == null ? null : new URL(metadata.canonicalPath, origin).toString()
  let html = indexHtml.replace(/<title>[\s\S]*?<\/title>/i, `<title>${metadata.title}</title>`)
  // The Hub and the Emotes page show Twitch and 7TV pictures and paint with the analytics styles.
  const hubDocument = metadata.path === 'analytics' || metadata.path === 'analytics/emotes'
  if (hubDocument) {
    const apiPreconnect = /<link rel="preconnect" href="https:\/\/api\.streampulse\.stream" crossorigin \/>/
    html = apiPreconnect.test(html)
      ? html.replace(apiPreconnect, (tag) => `${tag}\n    ${imagePreconnects}`)
      : html.replace('</head>', `    ${imagePreconnects}\n  </head>`)
  }
  if (metadata.path === 'analytics' && !metadata.rootPath) {
    html = html.replace('<link rel="icon"', () => `<script async src="${hubEarlyPath}" data-api="${apiOrigin}"></script>\n    <link rel="icon"`)
  }
  if (hubDocument && analyticsCriticalStyles) {
    html = html.replace('</head>', `    ${analyticsCriticalStyles}\n  </head>`)
  }
  // Stream, channel, recap and account documents render a loading shell, not
  // the page (rootPath, markup below), and name their own preloads.
  const source = pageSource(metadata.path)
  const sources = source ? [source] : []
  if (metadata.data) sources.push(`src/generated/data-pages/${dataPageSlug(metadata.canonicalPath)}.json`)
  if (metadata.path === '' && buildEnv.VITE_PUBLIC_REPLAY_HOME === 'on') sources.push('src/ui/components/landing/replay/Replay.tsx')
  const preloads = metadata.preloads ?? (metadata.rootPath || !source ? '' : pagePreloads(sources))
  if (preloads) html = html.replace('</head>', `    ${preloads}\n  </head>`)
  // The month's emote page asks for its stylesheets before any script. On a slowed phone its first and largest paint
  // came 0.45 s sooner (median of six pairs). Measured on this page only, so no other page changes its order.
  if (metadata.path === 'emotes') html = stylesFirst(html)
  html = upsertMeta(html, 'name', 'description', metadata.description)
  html = upsertMeta(html, 'name', 'robots', metadata.robots)
  html = upsertMeta(html, 'property', 'og:title', metadata.title)
  html = upsertMeta(html, 'property', 'og:description', metadata.description)
  html = canonical ? upsertMeta(html, 'property', 'og:url', canonical) : html.replace(/\s*<meta\s+property="og:url"[^>]*>/i, '')
  html = upsertMeta(html, 'property', 'og:type', 'website')
  html = upsertMeta(html, 'property', 'og:site_name', 'StreamPulse')
  const name = cardName(metadata.canonicalPath ?? '')
  const image = name ? { ...shareImage, url: origin + '/' + name, alt: metadata.title } : shareImage
  html = upsertMeta(html, 'property', 'og:image', image.url)
  html = upsertMeta(html, 'property', 'og:image:type', shareImage.type)
  html = upsertMeta(html, 'property', 'og:image:width', shareImage.width)
  html = upsertMeta(html, 'property', 'og:image:height', shareImage.height)
  html = upsertMeta(html, 'property', 'og:image:alt', image.alt)
  html = upsertMeta(html, 'name', 'twitter:card', 'summary_large_image')
  html = upsertMeta(html, 'name', 'twitter:title', metadata.title)
  html = upsertMeta(html, 'name', 'twitter:description', metadata.description)
  html = upsertMeta(html, 'name', 'twitter:image', image.url)
  html = upsertMeta(html, 'name', 'twitter:image:alt', image.alt)
  const canonicalTag = `<link rel="canonical" href="${canonical}" />`
  if (!canonical) html = html.replace(/\s*<link\s+rel="canonical"[^>]*>/i, '')
  else html = /<link\s+rel="canonical"[^>]*>/i.test(html)
    ? html.replace(/<link\s+rel="canonical"[^>]*>/i, canonicalTag)
    : html.replace('</head>', `    ${canonicalTag}\n  </head>`)
  // A translated page names its language, and every version of it lists the others for search
  // (hreflang, with x-default on English). No one is redirected by country or browser language.
  if (metadata.canonicalPath != null) {
    html = html.replace(/<html lang="en">/, `<html lang="${pageLocale(metadata.canonicalPath)}">`)
    if (metadata.robots === 'index,follow') {
      const alternates = pageAlternates(metadata.canonicalPath)
        .map(({ hreflang, path }) => `<link rel="alternate" hreflang="${hreflang}" href="${new URL(path, origin).toString()}" />`)
      if (alternates.length) html = html.replace('</head>', `    ${alternates.join('\n    ')}\n  </head>`)
    }
  }
  if (metadata.robots === 'index,follow' && canonical &&
      (/^(?:(?:es|pt-br|ja|zh-tw)\/)?guides\//.test(metadata.path) || ['recaps', 'guides', 'help', 'changelog', 'docs', 'docs/api'].includes(metadata.path))) {
    const language = pageLocale(metadata.canonicalPath)
    const isGuide = metadata.path.includes('guides/') || metadata.path === 'docs/api'
    const homePath = language === 'en' ? '/' : '/' + metadata.path.split('/')[0]
    const page = {
      '@context': 'https://schema.org',
      '@type': isGuide ? 'TechArticle' : ['help', 'docs'].includes(metadata.path) ? 'WebPage' : 'CollectionPage',
      name: metadata.title, url: canonical, inLanguage: language, description: metadata.description,
      ...(isGuide ? { headline: metadata.title, author: { '@type': 'Organization', name: 'StreamPulse', url: origin } } : {}),
      breadcrumb: { '@type': 'BreadcrumbList', name: metadata.title, itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'StreamPulse', item: origin + homePath },
        { '@type': 'ListItem', position: 2, name: metadata.title, item: canonical },
      ] },
    }
    const json = JSON.stringify(page).replaceAll('<', '\\u003c')
    html = html.replace('</head>', () => `    <script type="application/ld+json">${json}</script>\n  </head>`)
  }
  if (metadata.data) {
    html = html.replace('</head>', () => `    ${structuredDataTag(metadata.data)}\n  </head>`)
  }
  if (metadata.path === 'analytics/emotes') {
    const json = JSON.stringify(emotesStructuredData({ title: metadata.title, description: metadata.description, url: canonical }, emoteSnapshot)).replaceAll('<', '\\u003c')
    html = html.replace('</head>', () => `    <script type="application/ld+json">${json}</script>\n  </head>`)
  }
  if (metadata.path === '') {
    const software = {
      '@type': 'SoftwareApplication',
      '@id': `${origin}/#extension`,
      isAccessibleForFree: true,
      // The product's name, as the Organization and WebSite nodes give it; the page title is not a name.
      name: 'StreamPulse',
      applicationCategory: 'BrowserApplication',
      operatingSystem: ['Windows', 'macOS', 'Linux', 'ChromeOS'],
      softwareRequirements: 'A desktop version of Chrome, Edge or Firefox.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      url: origin,
      downloadUrl: storeListings[0],
      installUrl: storeListings[0],
      sameAs: storeListings,
      softwareVersion: releasedVersion,
      description: metadata.description,
      publisher: { '@id': `${origin}/#organization` },
    }
    // Who makes it and what the site is, for search results: the store listings and the public source code.
    const site = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'Organization', '@id': `${origin}/#organization`, name: 'StreamPulse', url: origin, logo: `${origin}/apple-touch-icon.png?v=chorus`, sameAs: [...storeListings, GITHUB_REPO_URL] },
        { '@type': 'WebSite', '@id': `${origin}/#website`, name: 'StreamPulse', alternateName: 'Stream Pulse', url: origin,
          inLanguage: pageAlternates('/').map(link => link.hreflang).filter(lang => lang !== 'x-default'),
          publisher: { '@id': `${origin}/#organization` } },
        software,
      ],
    }
    html = html.replace('</head>', `    <script type="application/ld+json">${JSON.stringify(site)}</script>\n  </head>`)
  }
  const path = metadata.rootPath ?? (metadata.path == null ? '/404' : `/${metadata.path}`)
  // Static rendering has no window. Use the same closed set of page categories as the browser.
  const category = siteConfig.storeLinkPageForPath(path)
  const body = builtAssetPaths(metadata.markup ?? prerenderPublicPage(path))
    .replaceAll(escapeAttribute(siteConfig.chromeWebStoreUrlForPage('home')), escapeAttribute(siteConfig.chromeWebStoreUrlForPage(category)))
  // Only approved, unexpired recap records. Preserve the source date and link even without JavaScript.
  const includeSample = /^(?:1|on)$/.test(buildEnv.VITE_PUBLIC_RECAP_EXAMPLE ?? '')
  const sample = includeSample && !metadata.rootPath && hubDocument
    ? pilotPages.filter(p => p.topEmotes.length).sort((a,b) => b.startedAt.localeCompare(a.startedAt))[0] : null
  let content = body
  if (sample) {
    const emote = sample.topEmotes[0]
    const source = `<aside class="public-document" aria-label="Reviewed example"><p>From the archive · ${escapeAttribute(sample.startedAt.slice(0,10))} UTC</p><p>${escapeAttribute(sample.displayName)} · ${escapeAttribute(emote.code)} appeared ${emote.count.toLocaleString('en-US')} times in the measured data. <a href="${escapeAttribute(sample.path)}">Read the chat recap</a></p></aside>`
    content = body.replace('</main>', () => source + '</main>')
  }
  // The app hydrates a document that is its route's own page. Loading shells, account cards and the 404 start fresh.
  const hydrate = metadata.markup == null && metadata.rootPath == null && metadata.path != null && !startFresh.has(metadata.path)
  const markup = `<div id="root" data-prerendered${hydrate ? ` data-hydrate="${path}"` : ''}>${content}</div>`
  const boundary = /<!--public-root:start-->[\s\S]*?<!--public-root:end-->/
  if (!boundary.test(html)) throw new Error('Missing public root markers: run Vite build before prerender')
  return html.replace(boundary, () => `<!--public-root:start-->${markup}<!--public-root:end-->`)
}

// Each prerendered page answers at one URL: its trailing-slash twin moves to the page, unless
// public/_redirects already sends it somewhere.
// Pages applies a redirect even where an asset matches; first match wins, so these go first.
function slashRedirects(source, paths) {
  const rules = paths.filter((path) => !source.split('\n').some((line) => line.startsWith(`/${path}/ `))).map((path) => `/${path}/ /${path} 301`)
  return rules.length ? `# Inserted at build time: one URL per prerendered page.\n${rules.join('\n')}\n\n${source}` : source
}

// New pages open to search one a day. One still waiting keeps its picture for shared links.
const waiting = waitingForSearch()
if (waiting.length) console.log(`Kept out of search for now (start date ${SEARCH_START ?? 'not set'}): ${waiting.join(', ')}`)

// The date each page states it was last updated (privacy, terms, refunds), for the sitemap's <lastmod>.
const statedDates = new Map()
for (const route of routes) {
  if (route.robots === 'index,follow' || route.data || waiting.includes(route.canonicalPath)) await renderCard(dist, route.canonicalPath, route.title)
  const html = renderShell(route)
  const stated = route.robots === 'index,follow' ? statedUpdateDate(html) : null
  if (route.path === 'changelog') {
    const latest = releaseNotes.releases.find(release => release.status === 'released')
    if (latest?.releasedAt) statedDates.set(origin + '/changelog', latest.releasedAt)
  }
  if (stated) statedDates.set(new URL(route.canonicalPath, origin).toString(), stated)
  if (!route.path) {
    writeFileSync(indexPath, html)
    continue
  }
  // Pages and Vite preview both serve /route from route.html, and the rule above sends /route/ there,
  // so a route/index.html copy would never be served. Keep route.html: with only route/index.html,
  // Pages sends /route to /route/ and that rule sends it back, a redirect loop.
  const file = join(dist, `${route.path}.html`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, html)
  // Pages serves /analytics/emotes from this folder (scripts/emotes-page-build.mjs); Vite preview serves the file above.
  if (route.path === 'analytics/emotes') {
    mkdirSync(join(dist, 'analytics-emotes'), { recursive: true })
    writeFileSync(join(dist, 'analytics-emotes', 'index.html'), html)
  }
}

writeFileSync(
  join(dist, '404.html'),
  renderShell({
    title: 'Page not found — StreamPulse',
    description: 'The requested URL is not a public StreamPulse page.',
    canonicalPath: null,
    robots: 'noindex,nofollow',
    preloads: pagePreloads(['src/routes/public/NotFound.tsx']),
  }),
)

// A separate document prevents noindex on unreviewed paths from affecting the hub.
const fallback = renderShell({ path: 'analytics', rootPath: '/analytics-fallback', title: 'StreamPulse Analytics',
  description: 'Explore tracked Twitch streams. Coverage and replay availability load with the data.',
  canonicalPath: '/analytics-fallback', robots: 'noindex,nofollow' })
mkdirSync(join(dist, 'analytics-fallback'), { recursive: true })
writeFileSync(join(dist, 'analytics-fallback', 'index.html'), fallback)
writeFileSync(join(dist, 'analytics-fallback.html'), fallback)

// Stream and channel pages (public/_redirects): the same loading shell, with
// the console's code preloaded. Explore, clip and old story addresses keep the one above.
const consoleFallback = renderShell({ path: 'analytics', rootPath: '/analytics-fallback', preloads: consolePreloads,
  title: 'StreamPulse Analytics', description: 'Explore tracked Twitch streams. Coverage and replay availability load with the data.',
  canonicalPath: '/analytics-console-fallback', robots: 'noindex,nofollow' })
mkdirSync(join(dist, 'analytics-console-fallback'), { recursive: true })
writeFileSync(join(dist, 'analytics-console-fallback', 'index.html'), consoleFallback)
writeFileSync(join(dist, 'analytics-console-fallback.html'), consoleFallback)

// The Moments list: the same loading shell, with that page's code and styles in the document, so they download
// beside the entry instead of after it has run.
const momentsFallback = renderShell({ path: 'analytics', rootPath: '/analytics-moments-fallback', preloads: pagePreloads(['src/routes/analytics/AnalyticsMomentsPage.tsx']),
  title: 'StreamPulse Analytics', description: 'Explore tracked Twitch streams. Coverage and replay availability load with the data.',
  canonicalPath: '/analytics-moments-fallback', robots: 'noindex,nofollow' })
mkdirSync(join(dist, 'analytics-moments-fallback'), { recursive: true })
writeFileSync(join(dist, 'analytics-moments-fallback', 'index.html'), momentsFallback)
writeFileSync(join(dist, 'analytics-moments-fallback.html'), momentsFallback)

// What each big page downloads beyond the entry, for src/lib/pageLinks.ts to fetch before its link is followed.
const pageFiles = (...sources) => {
  const files = new Set(sources.flatMap(source => [...chunkFiles(source), ...chunkStyles(source)]))
  return [...files].filter(file => !entryChunks.has(file) && !entryStyles.has(file))
}
writeFileSync(join(dist, 'page-files.json'), JSON.stringify({
  hub: pageFiles('src/routes/analytics/AnalyticsHubV5Page.tsx'),
  moments: pageFiles('src/routes/analytics/AnalyticsMomentsPage.tsx'),
  channel: pageFiles('src/routes/analytics/ChannelAnalyticsPage.tsx', consoleView, ...(manifest[consoleView]?.dynamicImports ?? [])),
  ...(emotesPage ? { emotes: pageFiles('src/routes/analytics/AnalyticsEmotesPage.tsx') } : {}),
}))

// Checked at build time, because CI runs the unit tests before it builds and
// scripts/prerender-preloads.test.mjs never sees a fresh dist there. The
// console fallback preloads the console view, all it imports and what it
// imports on demand; the plain fallback preloads none of it.
{
  const preloaded = (html) => new Set([...html.slice(0, html.indexOf('</head>'))
    .matchAll(/<link rel="modulepreload"[^>]*\shref="\/([^"]+)"/g)].map(match => match[1]))
  const view = manifest[consoleView]
  const consoleCode = new Set()
  for (const key of view ? [consoleView, ...(view.dynamicImports ?? [])] : []) {
    for (const file of chunkFiles(key)) if (!entryChunks.has(file)) consoleCode.add(file)
  }
  const inConsole = preloaded(consoleFallback)
  const inPlain = preloaded(fallback)
  const missing = view ? [...consoleCode].filter(file => !inConsole.has(file)) : [consoleView]
  const leaked = [...consoleCode].filter(file => inPlain.has(file))
  if (!view || !inConsole.has(view.file) || missing.length || leaked.length) {
    await server.close()
    throw new Error(`prerender: the console fallback must preload the console's code and the plain fallback must not (missing: ${missing.join(', ') || 'none'}; in the plain fallback: ${leaked.join(', ') || 'none'})`)
  }
}

// Each account address (public/_redirects) opens on the account card, with its
// page's code preloaded and its own title; noindex, and no account data.
for (const [slug, page] of Object.entries(ACCOUNT_SHELLS)) {
  const location = `/account/${slug}`
  const metadata = resolvePageMetadata(location)
  const html = renderShell({ ...metadata, path: `account-fallback/${slug}`, robots: 'noindex,nofollow',
    preloads: pagePreloads([`src/routes/account/${page}.tsx`]), markup: renderAccountShell(location) })
  mkdirSync(join(dist, 'account-fallback', slug), { recursive: true })
  writeFileSync(join(dist, 'account-fallback', slug, 'index.html'), html)
  // Vite preview serves /account/<slug> from here; Pages takes the rewrite first.
  mkdirSync(dirname(join(dist, `${location.slice(1)}.html`)), { recursive: true })
  writeFileSync(join(dist, `${location.slice(1)}.html`), html)
}

for (const page of pilotPages) {
  await renderCard(dist, page.path, page.title)
  const html = renderRecapDocument(renderShell({ ...routes.find(route => route.path === 'analytics'),
    canonicalPath: page.path, title: page.title, rootPath: '/analytics-fallback', preloads: consolePreloads }), page, pilotPages, emotePagePaths(dataPages), recapPictures)
  const asset = join(dist, recapFile(page))
  mkdirSync(dirname(asset), { recursive: true })
  writeFileSync(asset, html)
}
// A Moment's own page keeps its rewrite lines only in a build with its switch on (the env vite build read).
// Bare /account then follows the My Moments switch this build read (scripts/account-redirects.mjs).
// /analytics/emotes is the Hub's old alias, or the Emotes page's own rewrite in a build that has the page.
const redirects = emotesPageRedirects(accountRedirects(momentPageRedirects(readFileSync(join(root, 'public', '_redirects'), 'utf8'), buildEnv), accountMomentsOn(buildEnv)), emotesPage)
writeFileSync(join(dist, '_redirects'), slashRedirects(recapRedirects(redirects, pilotPages), routes.map((route) => route.path).filter(Boolean)))
writeFileSync(join(dist, 'sitemap.xml'), sitemapWithStatedDates(sitemapWithDataPages(sitemapWithRecaps(sitemapWithEmotes(sitemapWithoutWaiting(readFileSync(join(root, 'public', 'sitemap.xml'), 'utf8'), waiting), emotesListed), pilotPages), dataPages), statedDates))

// Each document, once its markup is final, carries its first screen's styles and no longer waits for its sheets.
const sheets = new Map()
const sheet = (path) => sheets.get(path) ?? sheets.set(path, readFileSync(join(dist, path), 'utf8')).get(path)
for (const file of filesUnder(dist).filter(isDocument)) {
  const html = readFileSync(file, 'utf8')
  const styled = withCriticalCss(html, sheet)
  if (styled !== html) writeFileSync(file, styled)
}

// Last: what the upload gate compares dist with.
recordBuild(root)
await server.close()
console.log('prerender: wrote rendered public pages, analytics loading content, and 404 fallback')

#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { loadEnv } from 'vite'
import { ACCOUNT_HOME_RULES, ACCOUNT_SETTINGS_ALIASES, accountMomentsOn } from './account-redirects.mjs'
import { dataPageMetadata, emotePagePaths, readDataPages } from './data-pages.mjs'
import { readEmoteSnapshot } from './emote-snapshot.mjs'
import { EMOTES_ALIAS_RULES, EMOTES_PAGE_RULES, emotesPageListed, emotesPageOn } from './emotes-page-build.mjs'
import { policyResults } from './audit-ai-crawl.mjs'
import { STATIC_PAGES } from './public-page-list.mjs'
import { SEARCH_ORDER, waitingForSearch } from './search-schedule.mjs'
import { builtPageBlockers, strayDocuments } from './published-pages.mjs'
import { readBuildPilot, metadataForPage, recapFile } from './recap-pilot.mjs'
import { textContainsHostedApiOrigin } from '../../scripts/lib/hosted-api-origin.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const dist = join(root, '..', 'dist')

const pilotPages = readBuildPilot(join(root, '..'))
// A new page is out of search until its day; the list says how each ends up.
const waiting = waitingForSearch().map(path => `https://streampulse.stream${path}`)
const expected = STATIC_PAGES.map(([file, title, robots, canonical]) => [file, title, waiting.includes(canonical) ? 'noindex,nofollow' : robots, canonical])

// The Emotes page, only in a build with its switch on (the env the build read).
const emotesPage = emotesPageOn(loadEnv('production', join(root, '..'), ['VITE_']))
// Unlisted at first (EMOTES_PAGE_LISTED in scripts/emotes-page-build.mjs).
if (emotesPage) expected.push(['analytics/emotes.html', 'Most Used Twitch Emotes Right Now, Counted From Chat — StreamPulse', emotesPageListed(readEmoteSnapshot(join(root, '..'))) ? 'index,follow' : 'noindex,nofollow', 'https://streampulse.stream/analytics/emotes'])

for (const page of readDataPages(join(root, '..'))) {
  const { title, robots, canonicalPath } = dataPageMetadata(page)
  expected.push([`${page.path.slice(1)}.html`, title, robots, `https://streampulse.stream${canonicalPath}`])
}

for (const page of pilotPages) {
  const metadata = metadataForPage(page)
  expected.push([recapFile(page), metadata.title, metadata.robots, `https://streampulse.stream${page.path}`])
}

import { cardName } from './og/route-card.mjs'

function decodeHtml(value) {
  return value?.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')
}

function metaContent(html, attribute, key) {
  // Keys are fixed literals of letters, '_' and ':', so they need no regex escaping.
  const tags = html.match(new RegExp(`<meta\\s+${attribute}="${key}"[^>]*>`, 'gi')) ?? []
  if (tags.length !== 1) return tags.length === 0 ? undefined : null
  return decodeHtml(/content="([^"]*)"/.exec(tags[0])?.[1])
}

/** Link previews: every page names the shared 1200x630 card and its own title/description. */
function linkPreviewFailures(relativePath, html, title, canonical) {
  const out = []
  const asset = canonical ? cardName(new URL(canonical).pathname) : null
  const SHARE_IMAGE = 'https://streampulse.stream/' + (asset || 'og-default.png?v=chorus')
  if (asset) {
    const png = readFileSync(join(dist, asset))
    if (png.toString('ascii', 1, 4) !== 'PNG' || png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) out.push(asset + ': invalid preview image')
  }
  const description = metaContent(html, 'name', 'description')
  if (!description) out.push(`${relativePath}: missing description`)
  const expectTag = (attribute, key, value) => {
    const actual = metaContent(html, attribute, key)
    if (actual === null) out.push(`${relativePath}: duplicate ${key}`)
    else if (actual !== value) out.push(`${relativePath}: ${key} is ${actual === undefined ? 'missing' : 'incorrect'}`)
  }
  expectTag('property', 'og:type', 'website')
  expectTag('property', 'og:site_name', 'StreamPulse')
  expectTag('property', 'og:title', title)
  expectTag('property', 'og:description', description)
  if (canonical) expectTag('property', 'og:url', canonical)
  else if (metaContent(html, 'property', 'og:url') !== undefined) out.push(`${relativePath}: og:url on a page with no canonical URL`)
  expectTag('property', 'og:image', SHARE_IMAGE)
  expectTag('property', 'og:image:type', 'image/png')
  expectTag('property', 'og:image:width', '1200')
  expectTag('property', 'og:image:height', '630')
  if (!metaContent(html, 'property', 'og:image:alt')) out.push(`${relativePath}: og:image:alt is missing`)
  expectTag('name', 'twitter:card', 'summary_large_image')
  expectTag('name', 'twitter:title', title)
  expectTag('name', 'twitter:description', description)
  expectTag('name', 'twitter:image', SHARE_IMAGE)
  if (!metaContent(html, 'name', 'twitter:image:alt')) out.push(`${relativePath}: twitter:image:alt is missing`)
  return out
}

const failures = builtPageBlockers(join(root, '..'), { recaps: pilotPages, emotePages: emotePagePaths(readDataPages(join(root, '..'))) })
for (const file of strayDocuments(join(root, '..'), new Set(expected.map(([file]) => file)))) failures.push(`${file}: a document no page in this build owns`)
const sharePath = join(dist, 'og-default.png')
if (!existsSync(sharePath)) failures.push('og-default.png: missing link-preview image')
else {
  const png = readFileSync(sharePath)
  const isPng = png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (!isPng || png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) failures.push('og-default.png: not a 1200x630 PNG')
}
const manifestPath = join(dist, '.vite', 'manifest.json')
if (!existsSync(manifestPath)) failures.push('Missing emitted Vite manifest')
else {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  for (const name of ['AccountPage', 'AccountSettings', 'BillingPage', 'AccountRestore']) {
    const chunk = manifest[`src/routes/account/${name}.tsx`]
    if (!chunk?.file || !existsSync(join(dist, chunk.file))) failures.push(`${name}: missing emitted account route`)
  }
}
for (const [relativePath, title, robots, canonical] of expected) {
  const absolutePath = join(dist, relativePath)
  if (!existsSync(absolutePath)) {
    failures.push(`${relativePath}: missing`)
    continue
  }
  const html = readFileSync(absolutePath, 'utf8')
  if (['index.html', 'analytics.html'].includes(relativePath)) {
    for (const host of ['chromewebstore.google.com', 'microsoftedge.microsoft.com', 'addons.mozilla.org']) {
      if (!html.includes(`href="https://${host}/`)) failures.push(`${relativePath}: missing ${host} install link`)
    }
    const explanation = /<p class="streamer-chat-stats__intro">([\s\S]*?)<\/p>/.exec(html)?.[1]
    if (!explanation?.includes('which emotes chat used most') || !explanation.includes('Each use counts')) failures.push(`${relativePath}: missing channel emote explanation`)
  }
  if (relativePath === 'index.html' && !html.includes('select Pulse beside Chat')) failures.push('Missing live chat workflow')
  if (relativePath === 'guides/find-twitch-moments.html' && !html.includes('shortlist reactions')) failures.push('Missing editor workflow')
  const actualTitle = decodeHtml(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1])
  if (actualTitle !== title) failures.push(`${relativePath}: incorrect title`)
  if (!html.includes(`<meta name="robots" content="${robots}" />`)) failures.push(`${relativePath}: incorrect robots policy`)
  if (canonical ? !html.includes(`<link rel="canonical" href="${canonical}" />`) : /<link\s+rel="canonical"/i.test(html)) failures.push(`${relativePath}: incorrect canonical URL`)
  // A prerendered page's trailing-slash twin redirects to it (scripts/prerender.mjs slashRedirects),
  // or, where the edge 301s the page itself elsewhere (an old help address), to the same place.
  const page = /^(?!_recap-pages\/|analytics-fallback\/|analytics-console-fallback\/|analytics-moments-fallback\/|account-fallback\/)(.+?)(?:\/index)?\.html$/.exec(relativePath)?.[1]
  const folder = page === 'index' || page === '404' ? undefined : page
  if (folder && existsSync(join(dist, '_redirects'))) {
    const rules = readFileSync(join(dist, '_redirects'), 'utf8').split(/\r?\n/)
    const ruleFor = (source) => rules.find((line) => line.startsWith(`${source} `))?.slice(source.length + 1)
    const bare = ruleFor(`/${folder}`)
    const wanted = bare?.endsWith(' 301') ? bare : `/${folder} 301`
    if (ruleFor(`/${folder}/`) !== wanted) failures.push(`${relativePath}: /${folder}/ does not redirect to ${wanted.split(' ')[0]}`)
  }
  failures.push(...linkPreviewFailures(relativePath, html, title, canonical))
  if (!textContainsHostedApiOrigin(html)) failures.push(`${relativePath}: hosted API CSP missing`)
  if (!relativePath.startsWith('account-fallback/') && !/<div id="root"[^>]*>[\s\S]*?<h1\b/.test(html)) failures.push(`${relativePath}: missing meaningful prerendered heading`)
  // Crawlers that read the raw HTML count every h1, a template's included.
  if ((html.match(/<h1\b/gi) ?? []).length > 1) failures.push(`${relativePath}: more than one h1 in the HTML`)
  if (/https?:\/\/(?:localhost|127\.0\.0\.1)/i.test(html)) failures.push(`${relativePath}: local URL leaked into artifact`)
}

// Each version of a translated page names its language and lists every version, its own included,
// with x-default on English. Every other page is English and lists none.
const PAGE_LANGUAGES = [['en', ''], ['es', 'es'], ['pt-BR', 'pt-br'], ['ja', 'ja'], ['zh-TW', 'zh-tw']]
const TRANSLATED_PAGES = ['', 'guides/twitch-vod-timestamps', 'guides/find-twitch-moments']
const translatedFiles = new Set()
for (const page of TRANSLATED_PAGES) {
  const address = (prefix) => [prefix, page].filter(Boolean).join('/')
  const url = (prefix) => `https://streampulse.stream/${address(prefix)}`
  const wanted = [...PAGE_LANGUAGES.map(([lang, prefix]) => `${lang} ${url(prefix)}`), `x-default ${url('')}`].sort().join('\n')
  for (const [lang, prefix] of PAGE_LANGUAGES) {
    const file = `${address(prefix) || 'index'}.html`
    translatedFiles.add(file)
    if (!existsSync(join(dist, file))) continue
    const html = readFileSync(join(dist, file), 'utf8')
    if (!html.includes(`<html lang="${lang}">`)) failures.push(`${file}: <html lang> is not ${lang}`)
    const listed = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)" \/>/g)].map(([, hreflang, href]) => `${hreflang} ${href}`)
    if (listed.sort().join('\n') !== wanted) failures.push(`${file}: hreflang alternates do not list every version once`)
  }
}
for (const [relativePath] of expected) {
  if (translatedFiles.has(relativePath) || !existsSync(join(dist, relativePath))) continue
  const html = readFileSync(join(dist, relativePath), 'utf8')
  if (!html.includes('<html lang="en">')) failures.push(`${relativePath}: <html lang> is not en`)
  // A link in the body may name its destination language without declaring a translation of this page.
  if (/<link\b[^>]*\shreflang\s*=/i.test(html)) failures.push(`${relativePath}: hreflang on a page with no other language`)
}

// /analytics/emotes: the page's own document and rewrite with its switch on; the alias to the Hub, and no page, with it off.
{
  const rules = existsSync(join(dist, '_redirects')) ? readFileSync(join(dist, '_redirects'), 'utf8').split(/\r?\n/) : []
  const wanted = emotesPage ? EMOTES_PAGE_RULES : EMOTES_ALIAS_RULES
  const unwanted = emotesPage ? EMOTES_ALIAS_RULES : EMOTES_PAGE_RULES
  for (const rule of wanted) if (!rules.includes(rule)) failures.push(`_redirects: missing ${rule}`)
  for (const rule of unwanted) if (rules.includes(rule)) failures.push(`_redirects: ${rule} does not belong in this build`)
  const served = join(dist, 'analytics-emotes', 'index.html')
  const preview = join(dist, 'analytics', 'emotes.html')
  if (emotesPage) {
    if (!existsSync(served)) failures.push('analytics-emotes/index.html: missing')
    else if (existsSync(preview) && readFileSync(served, 'utf8') !== readFileSync(preview, 'utf8')) failures.push('analytics-emotes/index.html: differs from analytics/emotes.html')
  } else {
    for (const file of [served, preview]) if (existsSync(file)) failures.push(`${file.slice(dist.length + 1)}: the Emotes page was written with its switch off`)
    if (existsSync(join(dist, 'sitemap.xml')) && readFileSync(join(dist, 'sitemap.xml'), 'utf8').includes('/analytics/emotes')) failures.push('sitemap.xml: lists the Emotes page with its switch off')
  }
}

for (const relativePath of ['robots.txt', 'sitemap.xml', '_headers', '_redirects']) {
  if (!existsSync(join(dist, relativePath))) failures.push(`${relativePath}: missing`)
}

// A sitemap URL must be a page that asks to be indexed: listing a noindex page is a Search Console error.
if (existsSync(join(dist, 'sitemap.xml'))) {
  const indexable = new Set(expected.filter(([, , robots]) => robots === 'index,follow').map(([, , , canonical]) => canonical))
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8')
  for (const [, loc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    if (!indexable.has(loc)) failures.push(`sitemap.xml: ${loc} is not an indexable page`)
  }
  for (const url of SEARCH_ORDER.map(path => `https://streampulse.stream${path}`)) {
    if (!waiting.includes(url) && !sitemap.includes(`<loc>${url}</loc>`)) failures.push(`sitemap.xml: ${url} is open to search but not listed`)
  }
  // A <lastmod> is a W3C date no later than today; pages that state no date carry none (scripts/sitemap-lastmod.mjs).
  for (const [, lastmod] of sitemap.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)) {
    const valid = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/.test(lastmod) && Date.parse(lastmod) <= Date.now() + 86_400_000
    if (!valid) failures.push(`sitemap.xml: lastmod ${lastmod} is not a past W3C date`)
  }
}

// The home page names the product, who makes it and the site, for search results.
if (existsSync(join(dist, 'index.html'))) {
  const entities = [...readFileSync(join(dist, 'index.html'), 'utf8').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .flatMap(([, json]) => { const data = JSON.parse(json); return data['@graph'] ?? [data] })
  const types = entities.map(item => item['@type'])
  const app = entities.find(item => item['@type'] === 'SoftwareApplication')
  const site = entities.find(item => item['@type'] === 'WebSite')
  const organization = entities.find(item => item['@type'] === 'Organization')
  const publisher = organization?.['@id']
  if (organization?.logo !== 'https://streampulse.stream/apple-touch-icon.png?v=chorus' || !existsSync(join(dist, 'apple-touch-icon.png'))) failures.push('index.html: missing or incorrect organization logo')
  if (!publisher || app?.publisher?.['@id'] !== publisher || site?.publisher?.['@id'] !== publisher) failures.push('index.html: missing publisher link')
  if (!app?.['@id'] || !app.installUrl || !app.sameAs?.includes(app.installUrl) || !app.isAccessibleForFree) failures.push('index.html: check extension identity, store and free access')
  if (!Array.isArray(site?.inLanguage) || site.inLanguage.includes('x-default') || !['en', 'es', 'pt-BR', 'ja', 'zh-TW'].every(lang => site.inLanguage.includes(lang))) failures.push('index.html: missing or invalid site languages')
  for (const type of ['SoftwareApplication', 'Organization', 'WebSite']) {
    if (!types.includes(type)) failures.push(`index.html: missing ${type} structured data`)
  }
}

for (const route of ['analytics', 'help', 'docs', 'status', 'privacy', 'terms', 'refunds', 'supporter', 'support', 'feedback', 'discord', 'changelog']) {
  const aliasPath = join(dist, `${route}.html`)
  if (!existsSync(aliasPath)) failures.push(`${route}.html: missing clean-route Vite fallback alias`)
}

if (existsSync(join(dist, 'robots.txt'))) {
  const robots = readFileSync(join(dist, 'robots.txt'), 'utf8')
  const contentSignal = readFileSync(join(dist, '_headers'), 'utf8').match(/^\s+Content-Signal: ([^\r\n]+)/m)?.[1].trim()
  if (!policyResults(robots, contentSignal).ready) failures.push('crawl policy: retrieval, private routes, training and content signals disagree')
  if (!robots.includes('Content-signal: search=yes, ai-input=yes, ai-train=no')) {
    failures.push('robots.txt: missing AI content-use policy')
  }
  for (const agent of ['CCBot', 'ClaudeBot', 'GPTBot', 'meta-externalagent']) {
    const escapedAgent = agent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const agentBlock = new RegExp(`User-agent: ${escapedAgent}\\s+Disallow: /`, 'i')
    if (!agentBlock.test(robots)) failures.push(`robots.txt: ${agent} is not disallowed`)
  }
}

if (existsSync(join(dist, '_headers'))) {
  const headers = readFileSync(join(dist, '_headers'), 'utf8')
  const enforced = headers.split(/\r?\n/).find(line => /^\s+Content-Security-Policy:/.test(line))
  if (!enforced || !enforced.includes("object-src 'none'") || !enforced.includes("frame-ancestors 'none'") || enforced.includes("'unsafe-eval'")) {
    failures.push('_headers: missing or weakened enforcing Content-Security-Policy')
  }
  if (!headers.includes('Content-Signal: search=yes, ai-input=yes')) {
    failures.push('_headers: missing AI content-use policy')
  }
}

if (existsSync(join(dist, '_redirects'))) {
  const redirects = readFileSync(join(dist, '_redirects'), 'utf8')
  for (const rule of [
    '/install /help#install 302',
    '/install/ /help#install 302',
    '/extension /help#install 302',
    '/extension/ /help#install 302',
    '/analytics/streams /analytics 301',
    '/analytics/hub /analytics 301',
    '/atlas /analytics 301',
    '/docs/getting-started /help#install 301',
    '/docs/coverage /help#coverage 301',
    '/analytics/clips/:clipId /analytics-fallback/ 200',
    '/analytics/newsroom/:storyId /analytics-fallback/ 200',
    '/analytics/:login/:streamId /analytics-console-fallback/ 200',
    '/s/:login /analytics-console-fallback/ 200',
    '/analytics/moments /analytics-moments-fallback/ 200',
    '/account/sign-in /account-fallback/sign-in/ 200',
  ]) {
    if (!redirects.includes(rule)) failures.push(`_redirects: missing ${rule}`)
  }
  // Bare /account follows the My Moments switch this build read (scripts/account-redirects.mjs).
  const lines = redirects.split(/\r?\n/)
  const momentsOn = accountMomentsOn(loadEnv('production', join(root, '..'), ['VITE_']))
  const moments = `My Moments ${momentsOn ? 'on' : 'off'}`
  const [wanted, unwanted] = momentsOn ? [ACCOUNT_HOME_RULES, ACCOUNT_SETTINGS_ALIASES] : [ACCOUNT_SETTINGS_ALIASES, ACCOUNT_HOME_RULES]
  for (const rule of wanted) if (!lines.includes(rule)) failures.push(`_redirects: missing ${rule} (${moments})`)
  for (const rule of unwanted) if (lines.includes(rule)) failures.push(`_redirects: ${rule} does not belong in a build with ${moments}`)
}

// Entry JS budget guard: reviewed-channel-stats HTML must stay out of the shared entry chunk
// so adding reviewed creator profiles never bloats all public pages.
const budgetPath = join(dist, 'public-entry-budget.json')
if (!existsSync(budgetPath)) {
  failures.push('public-entry-budget.json: missing')
} else {
  const budget = JSON.parse(readFileSync(budgetPath, 'utf8'))
  if (budget.reviewedChannelStatsInEntry?.length) {
    failures.push(`public-entry-budget.json: reviewed-channel-stats leaked into shared entry (${budget.reviewedChannelStatsInEntry.join(', ')})`)
  }
  // Baseline 48ee84ef total static entry JS was 105,228 B gzip across entry chunks; keep within +2 KB ceiling (107,228 B).
  const MAX_ENTRY_GZIP_BYTES = 107_228
  if (typeof budget.entryJavaScriptGzipBytes !== 'number' || budget.entryJavaScriptGzipBytes > MAX_ENTRY_GZIP_BYTES) {
    failures.push(`public-entry-budget.json: shared entry JS gzip (${budget.entryJavaScriptGzipBytes} B) exceeds ${MAX_ENTRY_GZIP_BYTES} B budget`)
  }
  // One big shared script runs as one long task and holds back the first screen of the pages that open on a
  // placeholder (Moments). React itself is the largest by nature, at about 46,000 B.
  const MAX_ONE_ENTRY_SCRIPT_GZIP_BYTES = 60_000
  for (const file of budget.staticJavaScript ?? []) {
    const size = gzipSync(readFileSync(join(dist, file))).length
    if (size > MAX_ONE_ENTRY_SCRIPT_GZIP_BYTES) failures.push(`${file}: ${size} B gzip in one shared entry script exceeds ${MAX_ONE_ENTRY_SCRIPT_GZIP_BYTES} B`)
  }
}

if (failures.length > 0) {
  console.error('Public Pages artifact check failed:')
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

console.log(`check:public-pages OK (${expected.length} HTML artifacts + crawl policy files)`)

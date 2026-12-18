#!/usr/bin/env node
// Tells IndexNow search engines (Bing, Yandex, Seznam, Naver, Yep) which public
// pages changed, so they recrawl sooner. Google ignores IndexNow: request
// indexing in Search Console for Google (docs/website-portal/weekly-indexing.md).
//
// Run after a production Pages deploy:
//   npm run indexnow                  dry run: lists what would be sent
//   npm run indexnow -- --submit      sends it
//   --url <absolute url>              also send a page whose text changed but
//                                     whose sitemap entry did not (repeatable)
//
// It compares the live sitemap with the copy saved at the last accepted submit
// (.indexnow/last-sitemap.xml, local and gitignored), and sends new, removed and
// re-dated URLs. With no saved copy, every sitemap URL is sent once.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SITE = 'https://streampulse.stream'
export const ENDPOINT = 'https://api.indexnow.org/indexnow'
const KEY_FILE = /^[0-9a-f]{32}\.txt$/
const TIMEOUT_MS = 15_000
const MAX_URLS = 10_000
const ANSWERS = {
  400: 'bad request',
  403: 'key not valid: the key file is missing or does not match',
  422: 'a URL is not on this host, or the key does not match the protocol',
  429: 'too many requests: try again later',
}

/** Sitemap XML → Map of absolute URL → lastmod ('' when the entry has none). */
export function sitemapEntries(xml) {
  // Refuse a partial response before treating missing pages as removals.
  if (!/^\s*(?:<\?xml[^>]*>\s*)?<urlset\b[^>]*>[\s\S]*<\/urlset>\s*$/.test(xml)) {
    throw new Error('expected a complete sitemap')
  }
  const entries = new Map()
  for (const [, block] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/.exec(block)
    if (!loc || block.match(/<loc\b/g)?.length !== 1) throw new Error('invalid sitemap entry')
    const lastmod = /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/.exec(block)
    entries.set(loc[1].replace(/&amp;/g, '&'), lastmod ? lastmod[1] : '')
  }
  if (!entries.size || entries.size !== xml.match(/<url\b/g)?.length ||
      entries.size !== xml.match(/<\/url>/g)?.length) throw new Error('invalid sitemap entries')
  return entries
}

/** URLs that are new, re-dated or gone since `previous`; every URL when there is no previous copy. */
export function changedUrls(previous, current) {
  if (!previous) return [...current.keys()]
  const changed = []
  for (const [url, lastmod] of current) {
    if (previous.get(url) !== lastmod) changed.push(url)
  }
  for (const url of previous.keys()) {
    if (!current.has(url)) changed.push(url)
  }
  return changed
}

/** The single `<key>.txt` in public/, which must hold only its own key. */
export function findKey(publicDir) {
  const files = readdirSync(publicDir).filter(name => KEY_FILE.test(name))
  if (files.length !== 1) throw new Error(`expected one IndexNow key file in public/, found ${files.length}`)
  const key = files[0].slice(0, -'.txt'.length)
  if (readFileSync(join(publicDir, files[0]), 'utf8') !== key) throw new Error(`IndexNow file must contain only its key`)
  return key
}

/** The IndexNow request body; refuses URLs on any other host. */
export function payload(key, urls, site = SITE) {
  const host = new URL(site).host
  for (const value of urls) {
    const url = new URL(value)
    if (url.origin !== site || url.username || url.password || url.hash || url.protocol !== 'https:') {
      throw new Error('expected a public URL on the configured origin')
    }
  }
  if (urls.length > MAX_URLS) throw new Error(`IndexNow takes at most ${MAX_URLS} URLs per request`)
  return { host, key, keyLocation: `${site}/${key}.txt`, urlList: urls }
}

function parseArgs(argv) {
  const options = { submit: false, extra: [] }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--submit') options.submit = true
    else if (argv[i] === '--url' && argv[i + 1]) options.extra.push(new URL(argv[++i]).href)
    else throw new Error(`unknown argument: ${argv[i]}`)
  }
  return options
}

async function getText(url, fetchImpl) {
  const res = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`Live file answered ${res.status}`)
  return res.text()
}

export async function run(argv, {
  fetchImpl = fetch,
  webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  log = console.log,
} = {}) {
  const { submit, extra } = parseArgs(argv)
  const key = findKey(join(webRoot, 'public'))
  const stateFile = join(webRoot, '.indexnow', 'last-sitemap.xml')
  const liveXml = await getText(`${SITE}/sitemap.xml`, fetchImpl)
  const current = sitemapEntries(liveXml)
  payload(key, [...current.keys()])
  const previous = existsSync(stateFile) ? sitemapEntries(readFileSync(stateFile, 'utf8')) : null
  const urls = [...new Set([...changedUrls(previous, current), ...extra])]
  log(previous ? `Live sitemap: ${current.size} URLs. Changed since the last submit: ${urls.length}.`
    : `Live sitemap: ${current.size} URLs. No saved copy, so all of them go once.`)
  if (urls.length === 0) return { urls, submitted: false }
  const body = payload(key, urls)
  for (const url of urls) log(`  ${url.slice(SITE.length)}`)
  if (!submit) {
    log('Dry run. Add --submit to send these.')
    return { urls, submitted: false }
  }
  if ((await getText(body.keyLocation, fetchImpl)).trim() !== key) {
    throw new Error(`Live file does not serve the key yet: deploy it first`)
  }
  const res = await fetchImpl(ENDPOINT, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (res.status !== 200 && res.status !== 202) {
    throw new Error(`IndexNow answered ${res.status}${ANSWERS[res.status] ? `: ${ANSWERS[res.status]}` : ''}`)
  }
  mkdirSync(dirname(stateFile), { recursive: true })
  const pending = stateFile + '.' + process.pid + '.tmp'
  writeFileSync(pending, liveXml)
  renameSync(pending, stateFile)
  log(`IndexNow accepted ${urls.length} URL(s) (${res.status}).`)
  return { urls, submitted: true }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch(error => {
    console.error(`indexnow: ${error.message}`)
    process.exit(1)
  })
}

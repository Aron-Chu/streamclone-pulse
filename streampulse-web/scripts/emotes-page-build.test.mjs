import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { EMOTES_ALIAS_RULES, EMOTES_PAGE_LISTED, EMOTES_PAGE_RULES, EMOTES_PAGE_URL, emotesPageOn, emotesPageRedirects, sitemapWithEmotes } from './emotes-page-build.mjs'

const redirects = readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8')
const sitemap = readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8')

/** The first rule matching the path exactly, as Cloudflare Pages picks it. */
function resolve(rules, path) {
  for (const line of rules.split('\n')) {
    const [from, to, status] = line.trim().split(/\s+/)
    if (!from || from.startsWith('#')) continue
    if (from === path) return `${to} ${status ?? '302'}`
  }
  return null
}
const sources = (rules) => rules.split('\n').map((line) => line.trim().split(/\s+/)[0]).filter((from) => from && !from.startsWith('#'))

test('only the spellings emotesPageEnabled reads turn the page on', () => {
  assert.equal(emotesPageOn({ VITE_PUBLIC_EMOTES_PAGE: 'on' }), true)
  assert.equal(emotesPageOn({ VITE_PUBLIC_EMOTES_PAGE: '1' }), true)
  for (const value of [undefined, '', 'true', 'ON', ' on', '0', 'off']) assert.equal(emotesPageOn({ VITE_PUBLIC_EMOTES_PAGE: value }), false)
  assert.equal(emotesPageOn(undefined), false)
})

test('with the switch off, the redirects are public/_redirects unchanged: the address opens the Hub', () => {
  const rules = emotesPageRedirects(redirects, false)
  assert.equal(rules, redirects)
  assert.equal(resolve(rules, '/analytics/emotes'), '/analytics 301')
  assert.equal(resolve(rules, '/analytics/emotes/'), '/analytics 301')
})

test('with the switch on, the address serves its own page, above the channel-page rule, and nothing else changes', () => {
  const rules = emotesPageRedirects(redirects, true)
  assert.equal(resolve(rules, '/analytics/emotes'), '/analytics-emotes/ 200')
  assert.equal(resolve(rules, '/analytics/emotes/'), '/analytics/emotes 301')
  const order = sources(rules)
  assert.ok(order.indexOf('/analytics/emotes') < order.indexOf('/analytics/:login'), 'the page keeps its line above /analytics/:login')
  // every other line is as it was, in place
  const before = redirects.split('\n')
  const after = rules.split('\n')
  assert.equal(after.length, before.length)
  const changed = after.filter((line, index) => line !== before[index]).map((line) => line.replace(/\r$/, ''))
  assert.deepEqual(changed, [...EMOTES_PAGE_RULES])
  for (const rule of EMOTES_ALIAS_RULES) assert.ok(!after.map((line) => line.replace(/\r$/, '')).includes(rule))
})

test('a CRLF checkout keeps its line endings', () => {
  const crlf = redirects.replace(/\r?\n/g, '\r\n')
  const rules = emotesPageRedirects(crlf, true)
  assert.ok(rules.includes('/analytics/emotes /analytics-emotes/ 200\r\n'))
  assert.ok(!/[^\r]\n/.test(rules))
})

test('a missing or moved alias fails the build in either state', () => {
  const missing = redirects.split('\n').filter((line) => !line.startsWith('/analytics/emotes/ ')).join('\n')
  const apart = redirects.replace('/analytics/emotes /analytics 301', '/analytics/emotes /analytics 301\n# a line between')
  for (const on of [false, true]) {
    assert.throws(() => emotesPageRedirects(missing, on), /two adjacent lines/)
    assert.throws(() => emotesPageRedirects(apart, on), /two adjacent lines/)
  }
})

test('the page starts unlisted: out of the sitemap even with its switch on (call 37)', () => {
  // Flip together with EMOTES_PAGE_METADATA.robots once the prerender carries a dated snapshot.
  assert.equal(EMOTES_PAGE_LISTED, false)
  const pageMetadata = readFileSync(new URL('../src/lib/pageMetadata.ts', import.meta.url), 'utf8')
  const block = pageMetadata.slice(pageMetadata.indexOf('export const EMOTES_PAGE_METADATA'))
  assert.match(block.slice(0, block.indexOf('\n}')), /robots: 'noindex,nofollow'/)
})

test('once listed, the sitemap carries the page once, right after the Hub', () => {
  assert.equal(sitemapWithEmotes(sitemap, false), sitemap)
  assert.ok(!sitemap.includes(EMOTES_PAGE_URL))
  const listed = sitemapWithEmotes(sitemap, true)
  const locs = [...listed.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])
  assert.equal(locs.filter((loc) => loc === EMOTES_PAGE_URL).length, 1)
  assert.equal(locs[locs.indexOf('https://streampulse.stream/analytics') + 1], EMOTES_PAGE_URL)
  assert.equal(locs.length, [...sitemap.matchAll(/<loc>/g)].length + 1)
  assert.equal(sitemapWithEmotes(listed, true), listed)
  assert.throws(() => sitemapWithEmotes('<urlset></urlset>', true), /must list/)
})

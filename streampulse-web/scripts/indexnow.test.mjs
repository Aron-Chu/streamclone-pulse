import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENDPOINT, SITE, changedUrls, findKey, payload, run, sitemapEntries } from './indexnow.mjs'

const KEY = '0123456789abcdef0123456789abcdef'
const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function sitemap(entries) {
  const urls = entries.map(([loc, lastmod]) =>
    `  <url>\n    <loc>${loc}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}\n  </url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

function tempWeb(t, files = { [`${KEY}.txt`]: KEY }) {
  const root = mkdtempSync(join(tmpdir(), 'indexnow-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'public'))
  for (const [name, body] of Object.entries(files)) writeFileSync(join(root, 'public', name), body)
  return root
}

function fakeFetch(routes) {
  const calls = []
  const impl = async (url, init = {}) => {
    calls.push({ url, init })
    const answer = routes[url]
    if (!answer) return new Response('not found', { status: 404 })
    return typeof answer === 'function' ? answer(init) : new Response(answer, { status: 200 })
  }
  return { impl, calls }
}

const quiet = () => {}

test('reads loc and lastmod from each url entry', () => {
  const entries = sitemapEntries(sitemap([[`${SITE}/`, ''], [`${SITE}/privacy`, '2026-12-15'], [`${SITE}/a?x=1&amp;y=2`, '']]))
  assert.deepEqual([...entries], [[`${SITE}/`, ''], [`${SITE}/privacy`, '2026-12-15'], [`${SITE}/a?x=1&y=2`, '']])
})

test('sends every URL when there is no saved copy', () => {
  const current = new Map([[`${SITE}/`, ''], [`${SITE}/help`, '']])
  assert.deepEqual(changedUrls(null, current), [`${SITE}/`, `${SITE}/help`])
})

test('sends new, re-dated and removed URLs, and nothing that stayed the same', () => {
  const previous = new Map([[`${SITE}/`, ''], [`${SITE}/privacy`, '2026-11-05'], [`${SITE}/old`, '']])
  const current = new Map([[`${SITE}/`, ''], [`${SITE}/privacy`, '2026-12-15'], [`${SITE}/recaps/new`, '']])
  assert.deepEqual(changedUrls(previous, current), [`${SITE}/privacy`, `${SITE}/recaps/new`, `${SITE}/old`])
  assert.deepEqual(changedUrls(current, current), [])
})

test('the repo ships exactly one key file holding only its key', () => {
  assert.match(findKey(join(webRoot, 'public')), /^[0-9a-f]{32}$/)
})

test('refuses a missing, doubled or wrong key file', t => {
  assert.throws(() => findKey(join(tempWeb(t, {}), 'public')), /found 0/)
  const two = tempWeb(t, { [`${KEY}.txt`]: KEY, [`${'f'.repeat(32)}.txt`]: 'f'.repeat(32) })
  assert.throws(() => findKey(join(two, 'public')), /found 2/)
  const wrong = tempWeb(t, { [`${KEY}.txt`]: `${KEY}\n` })
  assert.throws(() => findKey(join(wrong, 'public')), /only its key/)
})

test('builds the request for this host only', () => {
  assert.deepEqual(payload(KEY, [`${SITE}/help`]), {
    host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: [`${SITE}/help`],
  })
  assert.throws(() => payload(KEY, ['https://example.com/help']), /configured origin/)
})

test('a dry run sends nothing and saves nothing', async t => {
  const root = tempWeb(t)
  const { impl, calls } = fakeFetch({ [`${SITE}/sitemap.xml`]: sitemap([[`${SITE}/`, '']]) })
  const result = await run([], { fetchImpl: impl, webRoot: root, log: quiet })
  assert.deepEqual(result, { urls: [`${SITE}/`], submitted: false })
  assert.equal(calls.some(call => call.url === ENDPOINT), false)
  assert.equal(existsSync(join(root, '.indexnow')), false)
})

test('refuses to submit before the key is live', async t => {
  const root = tempWeb(t)
  const { impl, calls } = fakeFetch({ [`${SITE}/sitemap.xml`]: sitemap([[`${SITE}/`, '']]) })
  await assert.rejects(run(['--submit'], { fetchImpl: impl, webRoot: root, log: quiet }), /answered 404/)
  assert.equal(calls.some(call => call.url === ENDPOINT), false)
})

test('submits the changed URLs, saves the sitemap, then has nothing left to send', async t => {
  const root = tempWeb(t)
  const xml = sitemap([[`${SITE}/`, ''], [`${SITE}/help`, '']])
  let sent = null
  const { impl } = fakeFetch({
    [`${SITE}/sitemap.xml`]: xml,
    [`${SITE}/${KEY}.txt`]: KEY,
    [ENDPOINT]: init => { assert.equal(init.redirect, 'error'); sent = JSON.parse(init.body); return new Response('', { status: 202 }) },
  })
  const extra = `${SITE}/guides/find-twitch-moments`
  const first = await run(['--submit', '--url', extra], { fetchImpl: impl, webRoot: root, log: quiet })
  assert.equal(first.submitted, true)
  assert.deepEqual(sent, {
    host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`,
    urlList: [`${SITE}/`, `${SITE}/help`, extra],
  })
  assert.equal(readFileSync(join(root, '.indexnow', 'last-sitemap.xml'), 'utf8'), xml)
  const second = await run(['--submit'], { fetchImpl: impl, webRoot: root, log: quiet })
  assert.deepEqual(second, { urls: [], submitted: false })
})

test('keeps the saved copy when IndexNow refuses', async t => {
  const root = tempWeb(t)
  const { impl } = fakeFetch({
    [`${SITE}/sitemap.xml`]: sitemap([[`${SITE}/`, '']]),
    [`${SITE}/${KEY}.txt`]: KEY,
    [ENDPOINT]: () => new Response('', { status: 403 }),
  })
  await assert.rejects(run(['--submit'], { fetchImpl: impl, webRoot: root, log: quiet }), /403: key not valid/)
  assert.equal(existsSync(join(root, '.indexnow')), false)
})

test('rejects incomplete and ambiguous snapshots before posting removals', async t => {
  const root = tempWeb(t)
  const xml = sitemap([[`${SITE}/`, ''], [`${SITE}/help`, '']])
  mkdirSync(join(root, '.indexnow'))
  const state = join(root, '.indexnow', 'last-sitemap.xml')
  writeFileSync(state, xml)
  for (const bad of [xml.split('</urlset>')[0], xml.replace('<loc>', '<bad>'), xml.replace('/help', '/')]) {
    const { impl, calls } = fakeFetch({ [`${SITE}/sitemap.xml`]: bad })
    await assert.rejects(run(['--submit'], { fetchImpl: impl, webRoot: root, log: quiet }), /sitemap/)
    assert.equal(calls.length, 1)
    assert.equal(readFileSync(state, 'utf8'), xml)
  }
})

test('rejects other protocols, user information and fragments', () => {
  for (const url of [SITE.replace('https:', 'http:'), SITE.replace('//', '//user@'), SITE + '/#part']) {
    assert.throws(() => payload(KEY, [url]), /configured origin/)
  }
})

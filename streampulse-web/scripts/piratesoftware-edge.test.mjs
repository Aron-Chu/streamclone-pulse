import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { validatePilot, renderRecapDocument } from './recap-pilot.mjs'
import { channelBroadcast, channelSource } from './fixtures/channel-stats.mjs'
import { handleRequest, PirateSoftwareStats } from '../dist-edge/piratesoftware/worker.mjs'

const home = 'https://streampulse.stream/analytics/piratesoftware'
const page = validatePilot(JSON.parse(readFileSync(new URL('../content/recap-pilot.json', import.meta.url))), { warn() {} })
  .find(item => item.path === '/analytics/piratesoftware')
const shell = '<html><head><title>Analytics</title><link rel="canonical" href="https://streampulse.stream/analytics" /></head><body><!--public-root:start--><!--public-root:end--></body></html>'
const html = renderRecapDocument(shell, page)
const login = page.login
const fixtures = [
  channelBroadcast(login, '99101', '2026-11-29T01:00:00Z'),
  channelBroadcast(login, '99102', '2026-11-29T02:00:00Z'),
  channelBroadcast(login, '99103', '2026-11-29T03:00:00Z'),
]
fixtures[0].summary.topEmotes[0].name = '</script><b>escape</b>'
fixtures[2].recap.totalMessages = 4

test('one fixed route serves verified snapshots in raw HTML, retains them on outage and blocks unapproved pages', async t => {
  let saved, alarm, generation = 1, outage = false, hit = 0
  const storage = {
    get: async () => saved,
    put: async (_key, value) => { saved = value },
    getAlarm: async () => alarm ?? null,
    setAlarm: async value => { alarm = value },
    transaction: fn => fn(storage),
  }
  let object = new PirateSoftwareStats({ storage })
  const env = { PIRATE_STATS: { idFromName: v => v,
    get: () => ({ fetch: url => object.fetch(new Request(url)) }) } }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(url.startsWith('https://api.streampulse.stream/v1/portal/analytics/'))
    assert.deepEqual(options.headers, { Accept: 'application/json' })
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'manual')
    if (outage) return new Response('', { status: 503 })
    return Response.json(await channelSource(login, fixtures.slice(0, generation))(url.split('/v1/portal/analytics')[1]))
  })
  const get = (url = home, opts = {}, upstreamHtml = html, headers = {}) => handleRequest(new Request(url, opts), env, async (address, options) => {
    hit++
    assert.equal(address, home)
    assert.deepEqual(options.headers, { Accept: 'text/html' })
    assert.equal(options.credentials, 'omit')
    return new Response(upstreamHtml, { headers: { 'Content-Type': 'text/html', ETag: '"original"', ...headers } })
  })
  assert.match(await (await get()).text(), /15,359/)
  assert.ok(alarm > Date.now())
  await object.alarm()
  const response = await get(home + '?source=untrusted', { headers: { Cookie: 'private=test', Authorization: 'Bearer test', 'User-Agent': 'Googlebot' } })
  const first = await response.text()
  assert.match(first, /piratesoftware\/99101/)
  assert.match(first, /Latest qualifying finished broadcast/)
  assert.equal(response.headers.get('etag'), null)
  assert.ok(!first.includes('</script><b>escape</b>'))
  assert.equal((await get(home, { method: 'HEAD' })).body, null)

  generation = 3
  await object.alarm()
  assert.equal(saved.sample.streamId, '99102')
  assert.match(await (await get()).text(), /piratesoftware\/99102/)
  outage = true
  await object.alarm()
  object = new PirateSoftwareStats({ storage })
  assert.match(await (await get()).text(), /piratesoftware\/99102/)
  const old = await get(home, {}, '<meta name="robots" content="noindex,nofollow">')
  assert.equal(await old.text(), '<meta name="robots" content="noindex,nofollow">')
  assert.equal((await get(home, {}, html, { 'X-Robots-Tag': 'noindex' })).headers.get('x-robots-tag'), 'noindex')
  const before = hit
  for (const url of [home + '/', home + '/123', home + 'x', 'https://other.example/analytics/piratesoftware', 'https://streampulse.stream/v1/account/me']) {
    assert.equal((await get(url)).status, 404)
  }
  assert.equal((await get(home, { method: 'POST' })).status, 405)
  assert.equal(hit, before)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEMO_CHANNELS, demoPage, demoSnapshot } from './fixtures/usual-demo.mjs'
import { clockDistance, clockWords, dayWords, lengthWords, periodWords, startTimeTest, usualFacts, usualFreshUntil, usualIsFresh, usualStartIn } from './usual-times.mjs'
import { localOnlyDeployBlockers, metadataForPage, recapIndex, recapStructuredData, renderRecapDocument, renderRecapSummary, sitemapWithRecaps, validatePilot, writeRuntimeManifests } from './recap-pilot.mjs'
import { emoteSnapshotShown, emotesStructuredData, localSnapshotBlockers, prepareEmoteSnapshot, validateEmoteSnapshot } from './emote-snapshot.mjs'

const now = new Date('2026-12-25T15:00:00Z')
const DAY = 86_400_000
const demo = () => DEMO_CHANNELS.map(channel => demoPage(channel, now))
const approve = page => ({ ...page, review: { ...page.review, approved: true } })
const check = (pages, options = {}) => validatePilot({ schemaVersion: 1, pages }, { now, ...options })
const byLogin = (pages, login) => pages.find(page => page.login === login)

test('clock and day words read as a person would say them', () => {
  assert.equal(clockWords(19 * 60 + 2), '7:02 PM')
  assert.equal(clockWords(1439), '11:59 PM')
  assert.equal(clockWords(12 * 60), '12:00 PM')
  assert.equal(clockDistance(10, 1430), 20)
  assert.equal(clockDistance(1430, 10), -20)
  assert.equal(dayWords([0, 1, 2, 3, 4]), 'Monday to Friday')
  assert.equal(dayWords([0, 4, 5, 6]), 'Friday to Monday')
  assert.equal(dayWords([1, 3]), 'Tuesday and Thursday')
  assert.equal(dayWords([0, 1, 2, 3, 4, 5, 6]), 'every day')
  assert.equal(dayWords([]), null)
  assert.equal(lengthWords(310), '5 h 10 min')
})

test('a start time is steady only when the newer half still keeps the older half’s time', () => {
  assert.equal(startTimeTest([1140, 1150, 1130, 1145, 1138, 1142, 1139, 1151, 1129, 1140]).steady, true)
  assert.equal(startTimeTest([1430, 5, 1435, 10, 1438, 2, 1425, 8, 0, 1439]).steady, true)
  // Moved from 7 PM to 10 PM halfway through.
  assert.equal(startTimeTest([1140, 1140, 1140, 1140, 1140, 1320, 1320, 1320, 1320, 1320]).steady, false)
  const loose = startTimeTest([600, 700, 800, 900, 1000, 1100, 1200, 1300, 100, 300])
  assert.equal(loose.steady, false)
  assert.ok(loose.within < 8)
})

test('the time shown, its hour either side, the count and the 80% test all use one whole minute', () => {
  // Ten of twelve sit within an hour of 10:26. From 10:25, the time a page once rounded to, only nine would.
  const starts = [626, 626, 626, 620, 630, 640, 610, 626, 566, 686, 400, 900]
  const test = startTimeTest(starts)
  assert.deepEqual([test.usualMinute, clockWords(test.usualMinute), test.within, test.total], [626, '10:26 AM', 10, 12])
  assert.equal(starts.filter(minute => Math.abs(clockDistance(minute, 625)) <= 60).length, 9)
  // An even count can put the middle on a half minute; the page has no half minutes, so the count has none either.
  const half = startTimeTest([600, 601, 600, 601, 600, 601, 600, 601, 600, 601])
  assert.equal(Number.isInteger(half.usualMinute), true)
  assert.equal(startTimeTest([1439, 0, 1439, 0, 1439, 0, 1439, 0, 1439, 0]).usualMinute, 0)
})

test('needs ten streams with 90% of their time measured, joins restarts, and keeps Eastern days across midnight', () => {
  const { streams } = demo()[0].usual
  assert.equal(usualFacts(streams.slice(-9), { now }), null)
  assert.equal(usualFacts(streams.map(stream => ({ ...stream, measuredMinutes: Math.floor(stream.measuredMinutes * 0.8) })), { now }), null)
  const facts = usualFacts(streams, { now })
  assert.equal(facts.steady, true)
  assert.equal(facts.total, streams.length)
  // A second broadcast 10 minutes after one ended is the same stream, so the start count does not move.
  const first = streams[0]
  const again = { ...first, streamId: '1', startedAt: new Date(Date.parse(first.startedAt) + first.durationSeconds * 1000 + 600_000).toISOString(), durationSeconds: 3600, measuredMinutes: 60, messages: 9000, hourlyRates: [150] }
  assert.equal(usualFacts([...streams, again], { now }).total, streams.length)
  // 11:55 PM ET, half of them running late past midnight: every one still counts for the evening it was due.
  const late = streams.filter((_, index) => index < 20).map((stream, index) => ({ ...stream, durationSeconds: 7200, measuredMinutes: 120, messages: 12000, hourlyRates: [100, 100],
    startedAt: new Date(Date.UTC(2026, 11, 5 + index, 4, index % 2 ? 50 : 65)).toISOString() }))
  const midnight = usualFacts(late, { now })
  assert.equal(midnight.steady, true)
  assert.equal(midnight.days.reduce((sum, day) => sum + day.weeks, 0), 20)
})

test('the steady page leads with the time, how often it holds, and only true structured data', () => {
  const pages = check(demo(), { localOnlyFrom: 0 })
  const page = byLogin(pages, 'maplepixel')
  assert.equal(page.title, 'When does MaplePixel stream? Usual times and chat stats — StreamPulse')
  assert.ok(metadataForPage(page).description.length <= 200)
  const html = renderRecapSummary(page, pages)
  assert.match(html, /<h1>When does MaplePixel stream\?<\/h1>/)
  // The served page names its dates and stays in the past tense, so it is still true long after it was built.
  assert.match(html, /From Nov 27 to Dec 24, 2026, MaplePixel usually went live around <strong>6:58 PM ET<\/strong>, mostly <strong>Monday to Friday<\/strong>/)
  assert.match(html, /\d+ of the \d+ streams began within an hour of that, and they usually ran/)
  assert.match(html, /data-usual-start data-minute="\d+" data-days="0,1,2,3,4" data-zone="America\/New_York" data-at="2026-12-24T23:45:00Z">Reference clock: Eastern Time, New York\./)
  assert.match(html, /data-usual-fresh-until="2027-01-0\d[^"]*">Last measured stream: <time[^>]*>Thu, Dec 24<\/time>\./)
  assert.doesNotMatch(html, /usually goes live|the last four weeks/i)
  assert.match(html, /Saturday: [\s\S]*?<strong>1<\/strong> of 4/)
  assert.match(html, /twitch\.tv\/maplepixel\/schedule/)
  assert.match(html, /41,200 uses/)
  assert.match(html, /We only save each stream’s 15 most used emotes, so uses outside them aren’t in these counts\./)
  assert.doesNotMatch(html, /minimum/i)
  assert.doesNotMatch(html, /Ran on past the edge/)
  // A shared start time, never the streamer without one.
  assert.match(html, /href="\/analytics\/briarfoxtv"/)
  assert.doesNotMatch(html, /href="\/analytics\/junodrift"/)
  const data = JSON.parse(recapStructuredData(page))
  assert.equal(data['@type'], 'WebPage')
  assert.equal(data.breadcrumb['@type'], 'BreadcrumbList')
  assert.equal(data.mainEntity, undefined)
  assert.equal(html.match(/<h1>/g).length, 1)
})

test('an hour is called the fastest only when it clearly leads the next one', () => {
  const pages = check(demo(), { localOnlyFrom: 0 })
  const page = byLogin(pages, 'maplepixel')
  const withHours = (hours) => renderRecapSummary({ ...page, usual: { ...page.usual, facts: { ...page.usual.facts, hours, busiestHour: 1 } } }, pages)
  assert.doesNotMatch(withHours([100, 104, 90]), /fastest/)
  assert.match(withHours([100, 106, 90]), /fastest in the second hour/)
})

test('a count from several services says how much came from each, and an unknown one is named', () => {
  const [maple] = demo(), [emote, ...rest] = maple.usual.emotes
  const split = { ...emote, services: [{ provider: 'ffz', count: emote.count - 1200 }, { provider: 'seventv', count: 1200 }] }
  const page = change => ({ ...maple, usual: { ...maple.usual, emotes: [split, ...rest], ...change } })
  const shown = value => renderRecapSummary(check([approve(value)])[0])
  assert.match(shown(page()), new RegExp(`recap-emote__provider--split">FFZ ${(emote.count - 1200).toLocaleString('en-US')}, 7TV 1,200<`))
  assert.match(shown(page()), /<h2 id="usual-emotes-title">Most used emotes<\/h2>/)
  const unknown = shown(page({ emotesUnsettled: ['DemoWave', 'DemoGrin'] }))
  assert.match(unknown, /<h2 id="usual-emotes-title">Emotes we could count<\/h2>/)
  assert.match(unknown, /We left out DemoWave and DemoGrin\. In some saved minutes those names have the same count twice, and we can’t tell if that is one emote or two\./)
  const bad = (services, message) => assert.throws(() => check([approve(page({ emotes: [{ ...emote, services }, ...rest] }))]), message)
  bad(undefined, /needs the services/)
  bad([{ provider: 'ffz', count: emote.count - 1 }], /do not add up/)
  bad([{ provider: 'ffz', count: emote.count - 1200 }, { provider: 'ffz', count: 1200 }], /one service twice/)
  bad([{ provider: 'ffz', count: 1200 }, { provider: 'seventv', count: emote.count - 1200 }], /most to least/)
  bad([{ provider: 'kick', count: emote.count }], /unsupported/)
  assert.throws(() => check([approve(page({ emotesUnsettled: [emote.code.toLowerCase()] }))]), /named twice/)
  assert.throws(() => check([approve({ ...page({ emotesUnsettled: ['DemoWave'] }), summary: `${emote.code} was used most.` })]), /can't name a most used emote/)
})

test('no steady time is said plainly and keeps the page’s own title', () => {
  const page = byLogin(check(demo(), { localOnlyFrom: 0 }), 'junodrift')
  assert.equal(page.title, 'JunoDrift Twitch chat stats — StreamPulse')
  const html = renderRecapSummary(page)
  assert.match(html, /<strong>no steady start time<\/strong>/)
  assert.doesNotMatch(html, /usually (?:goes|went) live|usual-week__band"|data-usual-start/)
  // A stream still running at the chart's edge is marked, so it never reads as a short one.
  assert.match(html, /usual-week__bar--cut/)
  assert.match(html, /Ran on past the edge/)
})

test('after 14 days without a new stream nothing is called usual', () => {
  const later = new Date(now.getTime() + 15 * DAY)
  const page = byLogin(validatePilot({ schemaVersion: 1, pages: demo() }, { now: later, localOnlyFrom: 0 }), 'maplepixel')
  const html = renderRecapSummary(page)
  assert.equal(page.title, 'MaplePixel Twitch chat stats — StreamPulse')
  assert.match(html, /No new streams measured since <time/)
  assert.doesNotMatch(html, /usually (?:goes|went) live|than usual<|data-usual-start/)
  assert.doesNotMatch(metadataForPage(page).description + recapStructuredData(page), /usually/)
})

test('a pattern is current for exactly 14 days after its last stream ended', () => {
  const { streams } = demo()[0].usual
  const { lastEnd, freshUntil } = usualFacts(streams, { now })
  const cutoff = usualFreshUntil(lastEnd)
  assert.equal(cutoff - Date.parse(lastEnd), 14 * DAY)
  assert.equal(freshUntil, new Date(cutoff).toISOString())
  for (const [at, fresh] of [[cutoff - 1, true], [cutoff, true], [cutoff + 1, false]]) {
    assert.equal(usualIsFresh(lastEnd, at), fresh)
    assert.equal(usualFacts(streams, { now: new Date(at) }).fresh, fresh)
  }
})

test('the dates a page covers are written out, with both years across New Year', () => {
  assert.equal(periodWords('2026-11-21', '2026-12-21'), 'Nov 21 to Dec 21, 2026')
  assert.equal(periodWords('2026-12-10', '2027-01-06'), 'Dec 10, 2026 to Jan 6, 2027')
})

test('a usual start moves its days with its time, across midnight, daylight saving and half hours', () => {
  const evening = { minute: 22 * 60, days: [0, 2], timeZone: 'America/New_York' }
  const winter = Date.parse('2026-12-26T12:00:00Z')
  assert.deepEqual(usualStartIn(evening, 'Europe/London', winter), { minute: 3 * 60, days: [1, 3], dayShift: 1 })
  assert.deepEqual(usualStartIn(evening, 'America/Phoenix', winter), { minute: 20 * 60, days: [0, 2], dayShift: 0 })
  assert.deepEqual(usualStartIn(evening, 'Asia/Kolkata', winter), { minute: 8 * 60 + 30, days: [1, 3], dayShift: 1 })
  // Back across midnight: a Monday morning in Tokyo is Sunday in New York.
  assert.deepEqual(usualStartIn({ minute: 9 * 60, days: [0], timeZone: 'Asia/Tokyo' }, 'America/New_York', winter), { minute: 19 * 60, days: [6], dayShift: -1 })
  // New York changes its clocks on 14 March 2027 and Arizona never does.
  assert.equal(usualStartIn(evening, 'America/Phoenix', Date.parse('2027-03-13T17:00:00Z')).minute, 20 * 60)
  assert.equal(usualStartIn(evening, 'America/Phoenix', Date.parse('2027-03-15T17:00:00Z')).minute, 19 * 60)
  // For two weeks in March New York has changed and London has not.
  assert.equal(usualStartIn(evening, 'Europe/London', Date.parse('2027-03-20T12:00:00Z')).minute, 2 * 60)
  assert.throws(() => usualStartIn(evening, 'Mars/Olympus', winter), RangeError)
})

test('the gates refuse a thin, unreviewed, mismatched or near-identical page', () => {
  const [maple] = demo()
  assert.throws(() => check([maple]), /manual review/)
  assert.throws(() => check([approve({ ...maple, usual: { ...maple.usual, streams: maple.usual.streams.slice(-9) } })]), /usual needs 10 ended streams/)
  assert.throws(() => check([approve({ ...maple, usual: { ...maple.usual, streams: maple.usual.streams.slice(0, -1) } })]), /newest usual stream/)
  const twin = { ...maple, login: 'maplepixeltwo', displayName: 'MapleTwo', title: 'MapleTwo stats — StreamPulse', description: 'Another.', summary: 'Another.',
    review: { ...maple.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/maplepixeltwo/live' } }
  assert.throws(() => check([maple, twin].map(approve)), /fewer than 3 facts differ/)
  assert.equal(metadataForPage(check([approve(maple)])[0]).robots, 'index,follow')
})

test('a local draft is marked, unlisted, unindexed, and blocks a deploy', () => {
  const pages = check(demo(), { localOnlyFrom: 0 })
  assert.equal(metadataForPage(pages[0]).robots, 'noindex,nofollow')
  assert.equal(sitemapWithRecaps('<urlset></urlset>', pages), '<urlset>\n</urlset>')
  assert.deepEqual(recapIndex(pages), [])
  const shell = '<html><head><title>x</title><link rel="canonical" href="x"></head><body><!--public-root:start--><!--public-root:end--></body></html>'
  const html = renderRecapDocument(shell, pages[0], pages)
  assert.match(html, /name="robots" content="noindex,nofollow"/)
  const root = mkdtempSync(join(tmpdir(), 'usual-'))
  try {
    mkdirSync(join(root, 'src', 'generated'), { recursive: true })
    assert.deepEqual(localOnlyDeployBlockers(root, {}), [])
    writeRuntimeManifests(root, pages)
    const metadata = JSON.parse(readFileSync(join(root, 'src', 'generated', 'recap-page-metadata.json'), 'utf8'))
    assert.ok(Object.values(metadata).every(page => page.draft === true))
    assert.match(localOnlyDeployBlockers(root, {})[0], /maplepixel/)
    assert.equal(localOnlyDeployBlockers(root, { RECAP_PILOT_LOCAL_EXTRA: 'x' }).length, 2)
    mkdirSync(join(root, 'dist', '_recap-pages', 'maplepixel'), { recursive: true })
    writeFileSync(join(root, 'dist', '_recap-pages', 'maplepixel', 'index.html'), html)
    assert.equal(localOnlyDeployBlockers(root, {}).length, 2)
    // The same document with its marker lost is still at an address nobody approved.
    writeFileSync(join(root, 'dist', '_recap-pages', 'maplepixel', 'index.html'), html.replaceAll('data-local-candidate', 'data-copy'))
    assert.match(localOnlyDeployBlockers(root, {})[1], /1 unapproved page\(s\): maplepixel\/index\.html/)
    mkdirSync(join(root, 'content')); writeFileSync(join(root, 'content', 'recap-pilot.json'), JSON.stringify({ pages: [approve(demo()[0])] }))
    assert.equal(localOnlyDeployBlockers(root, {}).length, 1)
    // An approved address is one document, not a folder of them.
    cpSync(join(root, 'dist', '_recap-pages', 'maplepixel', 'index.html'), join(root, 'dist', '_recap-pages', 'maplepixel', 'copy.html'))
    assert.match(localOnlyDeployBlockers(root, {})[1], /maplepixel\/copy\.html/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('the emote ranking is shown only while fresh and at least twenty long', () => {
  const snapshot = validateEmoteSnapshot(demoSnapshot(now, demo()))
  assert.equal(snapshot.moments.length, 3)
  assert.equal(emoteSnapshotShown(snapshot, { now }), true)
  assert.equal(emoteSnapshotShown(snapshot, { now: new Date(now.getTime() + 2 * DAY) }), false)
  assert.equal(emoteSnapshotShown({ ...snapshot, emotes: snapshot.emotes.slice(0, 19) }, { now }), false)
  assert.equal(emoteSnapshotShown(null, { now }), false)
  const change = (index, part) => ({ ...snapshot, emotes: snapshot.emotes.map((emote, at) => at === index ? { ...emote, ...part } : emote) })
  assert.throws(() => validateEmoteSnapshot(change(3, { uses: 999999 })), /most to least/)
  assert.throws(() => validateEmoteSnapshot(change(0, { channels: 900 })), /more channels/)
  assert.throws(() => validateEmoteSnapshot(change(0, { imageUrl: 'https://example.com/x.png' })), /own picture/)
  assert.throws(() => validateEmoteSnapshot(change(0, { meaning: { text: 'Laughing.' } })), /needs its source/)
  const data = emotesStructuredData({ title: 'T', description: 'D', url: 'https://streampulse.stream/analytics/emotes' }, snapshot)
  assert.deepEqual(data.mainEntity.itemListElement.slice(0, 2).map(item => item.name), ['LUL (Twitch)', 'o7 (7TV)'])
  assert.equal(data.mainEntity.itemListElement.length, 25)
  assert.equal(emotesStructuredData({ title: 'T', description: 'D', url: 'https://streampulse.stream/analytics/emotes' }, null).mainEntity, undefined)
})

test('made-up emote numbers block a deploy, and no saved ranking means null', () => {
  const root = mkdtempSync(join(tmpdir(), 'emotes-'))
  try {
    mkdirSync(join(root, 'src', 'generated'), { recursive: true })
    assert.equal(prepareEmoteSnapshot(root, { now, local: undefined }), null)
    assert.equal(readFileSync(join(root, 'src', 'generated', 'emote-snapshot.json'), 'utf8'), 'null\n')
    assert.deepEqual(localSnapshotBlockers(root, {}), [])
    const local = join(root, 'demo.json')
    writeFileSync(local, JSON.stringify(demoSnapshot(now)))
    assert.equal(prepareEmoteSnapshot(root, { now, local }).localOnly, true)
    assert.equal(localSnapshotBlockers(root, { EMOTE_SNAPSHOT_LOCAL: local }).length, 2)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

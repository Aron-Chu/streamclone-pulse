import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { dataPageMetadata, dataPageStructuredData, emotePagePaths, hasDataPages, hourlyLooks, localDataPageBlockers, prepareDataPages, rankable, readDataPages, sitemapWithDataPages, validateDataPages } from './data-pages.mjs'
import { builtPageBlockers, recordBuild, unapprovedCopies, strayDocuments, structuredDataTag } from './published-pages.mjs'
import { DEMO_IMAGE, demoChat, demoDetail, demoEmote, demoFile, demoRanking, demoReport, demoTime, demoTimes, demoUnsettled, demoWindow } from './fixtures/data-pages-demo.mjs'

const now = new Date('2026-12-25T15:00:00Z')
const check = (pages, options) => validateDataPages(demoFile(pages, options?.approved), { now, ...options })
/** The whole set with one thing changed. */
const every = () => demoFile([demoEmote('LUL', 1), demoEmote('KEKW', 2), demoRanking(7500), demoTimes(), demoReport()])
const refuses = (change, message) => { const file = every(); change(file, file.pages); assert.throws(() => validateDataPages(file, { now, local: true }), message) }

test('an approved set is indexed, a draft never is', () => {
  const [page] = check([demoEmote('LUL', 1)])
  assert.equal(dataPageMetadata(page).robots, 'index,follow')
  assert.throws(() => check([demoEmote('LUL', 1)], { approved: false }), /approve/)
  const [draft] = check([demoEmote('LUL', 1)], { approved: false, local: true })
  assert.equal(dataPageMetadata(draft).robots, 'noindex,nofollow')
  assert.equal(sitemapWithDataPages('<urlset></urlset>', [draft]), '<urlset></urlset>')
  assert.match(sitemapWithDataPages('<urlset></urlset>', [page]), /<loc>https:\/\/streampulse\.stream\/emotes\/lul<\/loc><lastmod>2026-12-24T10:00:00Z/)
})

test('the whole made-up set passes as it is', () => {
  assert.equal(validateDataPages(every(), { now }).length, 5)
})

// Every one of these used to reach a preview, some of them silently.
test('padded, impossible and offsite rows are refused', () => {
  refuses((file) => { file.window.channels[1] = file.window.channels[0] }, /demo1 is listed twice/)
  refuses((_, pages) => { pages[3].rows[1] = pages[3].rows[0] }, /demo1 is listed twice/)
  refuses((_, pages) => { pages[0].rows[1] = pages[0].rows[0] }, /demo1 is listed twice/)
  refuses((_, pages) => { pages[4].rows[1] = pages[4].rows[0] }, /demo1 is listed twice/)
  refuses((_, pages) => { pages[0].with[0].share = 112 }, /over 100%/)
  refuses((_, pages) => { pages[3].hours[0] = -500 }, /number of 0 or more/)
  refuses((_, pages) => { pages[3].hours[0] = 11 }, /more streamers live than there are/)
  refuses((file) => { file.window.messages = 1 }, /not the sum of its channels/)
  refuses((_, pages) => { pages[0].rows[0].perThousand = 99999 }, /does not follow from its uses/)
  refuses((_, pages) => { pages[2].rows[0].imageUrl = 'https://example.invalid/pic' }, /own picture/)
  refuses((_, pages) => { pages[2].rows[0].imageUrl = 'https://cdn.7tv.app.example.invalid/emote/1' }, /own picture/)
  refuses((_, pages) => { pages[0].rows[0].path = '/account' }, /links to another channel/)
  refuses((_, pages) => { pages[2].rows[0].path = 'https://example.invalid/hold' }, /unknown key path/)
  refuses((_, pages) => { pages[0].rows[0].login = 'spaces here' }, /channel login/)
  refuses((_, pages) => { pages[2].rows = Array(5000).fill(pages[2].rows[0]) }, /at most 100 rows/)
  refuses((_, pages) => { pages[0].heading = 'Audit <strong>sample</strong>' }, /may not hold < or >/)
  refuses((_, pages) => { pages[0].days[0]++ }, /days do not add up/)
})

test('one page may not contradict another, or the sample', () => {
  refuses((_, pages) => { pages[4].rows[0].messages = 9999 }, /not the sample's/)
  refuses((_, pages) => { pages[4].rows[1].perThousandViewers = 50 }, /does not follow from its speed/)
  refuses((_, pages) => { pages[4].eligible = 9 }, /not the one on \/stream-times/)
  refuses((_, pages) => { pages[4].schedule.pop() }, /not the one on \/stream-times/)
  refuses((_, pages) => { pages[4].minutes.pop() }, /every channel needs a busiest minute/)
  refuses((_, pages) => { pages[3].tracked = 11 }, /every chat/)
  refuses((_, pages) => { pages[2].rows[0].topCount = { ...pages[2].rows[0].top, ...demoChat(2), uses: 10_000, perThousand: 1000 } }, /leaders disagree/)
  refuses((file) => { file.window.to = '2026-12-32' }, /must be a date/)
  refuses((file) => { file.window.to = '2026-12-19' }, /days of the first start and the last end/)
  refuses((file) => { file.window.note = 'x' }, /unknown key note/)
  refuses((_, pages) => { pages[0].peak.at = '2026-12-23T10:00:00Z' }, /inside the window/)
  // The same code on both pages has to say the same.
  refuses((_, pages) => { pages[2].rows[0].code = 'LUL' }, /disagrees with \/emotes\/lul/)
})

// A count nobody can settle is left out by name. It is never shown as a number, a floor or a rank.
test('an emote with an unknown count says which chats, and gives no total', () => {
  const [page] = check([demoUnsettled('LUL', 1)])
  assert.equal(page.uses, null)
  const bad = (change, message) => assert.throws(() => check([{ ...demoUnsettled('LUL', 1), ...change }]), message)
  bad({ uses: 9000 }, /its uses, or the chats/)
  bad({ unsettled: undefined }, /its uses, or the chats/)
  bad({ unsettled: [] }, /at least 1 rows/)
  bad({ unsettled: [demoChat(1)] }, /demo1 is listed twice/)
  bad({ days: demoEmote('LUL', 1).days }, /no daily counts/)
  bad({ services: demoEmote('LUL', 1).services }, /no count while its total is unknown/)
  bad({ services: [{ provider: 'seventv', imageUrl: DEMO_IMAGE }] }, /own picture/)
})

test('an emote without a trusted count is named beside the ranking, never in it', () => {
  const ranking = change => ({ ...demoRanking(), leftOut: [{ code: 'KEKW', chats: [demoChat(3)] }, { code: 'LOL', chats: [demoChat(2)] }], ...change })
  assert.equal(check([ranking()])[0].leftOut.length, 2)
  const bad = (change, message) => assert.throws(() => check([ranking(change)]), message)
  bad({ leftOut: undefined }, /leftOut must be a list/)
  bad({ leftOut: ranking().leftOut.toReversed() }, /alphabetical/)
  bad({ leftOut: [{ code: 'e3', chats: [demoChat(3)] }] }, /e3 is listed twice/)
  bad({ leftOut: [{ code: ':)', chats: [demoChat(3)] }] }, /could not be ranked anyway/)
  bad({ leftOut: [{ code: 'KEKW', chats: [{ login: 'stranger', name: 'Stranger' }] }] }, /not one of the channels/)
  bad({ leftOut: [{ code: 'KEKW', chats: [demoChat(3)], uses: 5 }] }, /unknown key uses/)
  bad({ description: 'LOL was used most.' }, /names LOL, which has no count/)
  assert.equal(check([ranking({ description: 'LOLs aside, E0 led.' })]).length, 1)
  // Its own page has to say the same.
  assert.throws(() => check([demoUnsettled('KEKW', 2), ranking()]), /disagrees with \/emotes\/kekw/)
  assert.equal(check([demoUnsettled('KEKW', 2), ranking({ leftOut: [{ code: 'KEKW', path: '/emotes/kekw', chats: [demoChat(10)] }] })]).length, 2)
})

test('one rule decides which names are ranked, and the same emote never takes two places', () => {
  assert.deepEqual(['LUL', '<3', ':)', '???', '15%', '0-0', 'x0r', '草'].filter(rankable), ['LUL', 'x0r'])
  refuses((_, pages) => { pages[2].rows[3].code = '???' }, /no letter from A to Z/)
  refuses((_, pages) => { pages[2].rows[3].code = 'e4' }, /e4 is listed twice/)
  refuses((file) => { delete file.counting }, /counting must be an object/)
  refuses((file) => { file.counting.leftOut = file.counting.names + 1 }, /more left out than there were/)
})

test('a peak, a picture and a leader have to fit the counts beside them', () => {
  refuses((_, pages) => { pages[0].peak.uses = 6001; pages[0].peak.messages = 6001 }, /more uses in a minute/)
  refuses((_, pages) => { pages[4].minutes[0].emote = { code: 'LUL', uses: 5 } }, /more uses of LUL than emotes/)
  refuses((_, pages) => { pages[2].rows[0] = demoDetail(pages[2].rows[0], 'e0'); pages[2].rows[0].detail.rows[1].uses = 8500; pages[2].rows[0].detail.rows[1].perThousand = 850 }, /most to least|disagrees with its row/)
  const paired = change => {
    const lul = demoEmote('LUL', 1), row = { code: 'LUL', provider: 'twitch', providers: ['twitch'], imageUrl: DEMO_IMAGE, uses: lul.uses, chats: lul.chats, allChats: lul.allChats, top: lul.rows[0], topCount: lul.rows[0],
      detail: { slug: 'lul', pace: lul.pace, rows: lul.rows.slice(0, 5), peak: lul.peak, with: lul.with } }
    const ranking = demoRanking(); ranking.rows[0] = structuredClone(row); change?.(ranking.rows[0])
    return check([lul, ranking])
  }
  assert.equal(paired()[1].rows[0].path, '/emotes/lul')
  // A ranked emote that vanishes would move every place below it.
  assert.throws(() => check([demoEmote('LUL', 1), demoRanking()]), /LUL has a page but no place here/)
  assert.throws(() => check([demoUnsettled('KEKW', 2), demoRanking()]), /KEKW has a page but no place here/)
  for (const change of [row => { row.detail.peak.uses++ }, row => { row.detail.pace = 9 }, row => { row.detail.with[0].share++ }, row => { row.imageUrl = row.imageUrl.replace('425618', '1') }]) assert.throws(() => paired(change), /disagrees with \/emotes\/lul/)
})

test('how often each hour was looked at follows from the window alone', () => {
  assert.equal(hourlyLooks(demoWindow(), 'America/New_York').reduce((sum, value) => sum + value), 660)
  assert.deepEqual(hourlyLooks({ from: '2026-12-01', to: '2026-12-04' }, 'America/New_York').slice(6, 8), [1, 2])
  refuses((_, pages) => { pages[3].hourSamples[1] *= 2 }, /27 looks at that hour, not 54/)
})

test('a later edition says what it corrected', () => {
  refuses((file) => { delete file.revision }, /revision must be an object/)
  refuses((file) => { file.revision.number = 2 }, /revision.note/)
  assert.equal(validateDataPages({ ...every(), revision: { number: 2, date: '2026-12-25', note: 'The hourly averages.' } }, { now })[0].revision.number, 2)
})

test('a thin emote page is refused', () => {
  const thin = (change, message) => assert.throws(() => check([{ ...demoEmote('LUL', 1), ...change }]), message)
  thin({ chats: 4 }, /needs 5 chats/)
  thin({ uses: 4000 }, /5000 uses/)
  thin({ words: 'Laughing.' }, /must be an object/)
  thin({ words: { say: 'Laughing.', like: [], qa: [] } }, /needs its source/)
  thin({ rows: demoEmote('LUL', 1).rows.slice(0, 4) }, /chats to compare/)
  thin({ services: [{ provider: 'twitch', uses: 1, imageUrl: DEMO_IMAGE }] }, /do not add up/)
  thin({ services: [{ provider: 'twitch', uses: 6001, imageUrl: 'https://example.com/a.png' }] }, /own picture/)
  thin({ path: '/analytics/lul' }, /disagree/)
})

test('two emotes with the same facts do not both get a page', () => {
  assert.equal(check([demoEmote('LUL', 1), demoEmote('KEKW', 2)]).length, 2)
  assert.throws(() => check([demoEmote('LUL', 1), demoEmote('KEKW', 1)]), /fewer than 3 facts differ/)
  assert.throws(() => check([demoEmote('LUL', 1), { ...demoEmote('KEKW', 2), title: 'LUL on Twitch' }]), /same title/)
})

const SAID = { say: 'Laughing.', sourceUrl: 'https://example.com/lul', like: [], qa: [] }
test('what an emote means needs a source before it is approved, and a page without it is fine', () => {
  assert.equal(check([demoEmote('LUL', 1)])[0].words, undefined)
  assert.equal(check([{ ...demoEmote('LUL', 1), words: SAID }]).length, 1)
  const { sourceUrl: _, ...unsourced } = SAID
  const draft = demoFile([{ ...demoEmote('LUL', 1), words: unsourced }], false)
  assert.equal(validateDataPages(draft, { now, local: true })[0].words.say, 'Laughing.')
  const wrong = (change, message) => assert.throws(() => check([{ ...demoEmote('LUL', 1), words: { ...SAID, ...change } }, demoEmote('KEKW', 2)]), message)
  wrong({ sourceUrl: 'http://example.com' }, /needs its source/)
  wrong({ say: '<b>Laughing</b>' }, /may not hold/)
  wrong({ like: ['LOL'] }, /LOL has no page/)
  wrong({ like: ['LUL'] }, /listed twice/)
  wrong({ qa: [{ q: 'Is it rude?', a: 'No.', by: 'me' }] }, /unknown key by/)
  wrong({ meaning: 'x' }, /unknown key meaning/)
})

test('an emote like this one gets its address and picture from its own page', () => {
  const [lul] = check([{ ...demoEmote('LUL', 1), words: { ...SAID, like: ['KEKW'] } }, demoEmote('KEKW', 2)])
  assert.deepEqual(lul.words.like, [{ code: 'KEKW', path: '/emotes/kekw', imageUrl: DEMO_IMAGE }])
})

test('each emote listed by feeling opens its page or its section, with a source for what it means', () => {
  const ranking = demoRanking()
  ranking.rows[0] = demoDetail(ranking.rows[0], 'e0')
  const group = (emotes) => [{ ...ranking, feelings: [{ name: 'Laughing', emotes }] }]
  const sourceUrl = 'https://example.com/e0'
  assert.deepEqual(check(group([{ code: 'E0', short: 'Laughing out loud', sourceUrl }]))[0].feelings[0].emotes[0].href, '#emote-e0')
  assert.throws(() => check(group([{ code: 'E0', short: 'Laughing' }])), /what E0 means needs its source/)
  assert.throws(() => check(group([{ code: 'E1', short: 'Laughing', sourceUrl }])), /no page and no section/)
  assert.throws(() => check(group([{ code: 'E0', short: 'Laughing', sourceUrl }, { code: 'E0', short: 'Again', sourceUrl }])), /listed twice/)
})

test('a section of the ranking links to the code’s own page only when that page is in the file', () => {
  const ranking = demoRanking()
  ranking.rows[0] = demoDetail(ranking.rows[0], 'e0')
  const [alone] = check([ranking])
  assert.equal(alone.rows[0].path, undefined)
  assert.deepEqual(emotePagePaths([alone]), { '': '/emotes', E0: '/emotes#emote-e0' })
  assert.equal(dataPageStructuredData(alone).mainEntity.itemListElement[0].url, 'https://streampulse.stream/emotes#emote-e0')
  assert.equal(dataPageStructuredData(alone).mainEntity.itemListElement[1].url, undefined)
  const wrong = structuredClone(ranking); wrong.rows[0].detail.rows.pop()
  assert.throws(() => check([wrong]), /first 5 chats/)
})

const at = (iso, page = demoTimes()) => validateDataPages(demoFile([page]), { now: new Date(iso) })[0]

test('the start-time overview keeps its dated finding and drops every row past 14 days', () => {
  const today = at('2026-12-26T12:00:00Z'), later = at('2027-01-06T12:00:00Z')
  assert.equal(today.rows.filter(row => row.fresh).length, 10)
  assert.equal(later.rows.filter(row => row.fresh).length, 0)
  // Said once, in the past tense, so the served words are true on any day they are read.
  for (const key of ['title', 'heading', 'description']) assert.equal(today[key], later[key])
  assert.match(later.description, /^7 of 10 big Twitch streamers kept a steady start time from Nov 21 to Dec 20, 2026\./)
  assert.doesNotMatch(JSON.stringify(dataPageStructuredData(later)), /usual|today|now/i)
  // The last moment of the 14 days still counts; a second later it doesn't.
  assert.equal(at('2027-01-03T09:00:00Z').rows[0].fresh, true)
  assert.equal(at('2027-01-03T09:00:01Z').rows[0].fresh, false)
  assert.equal(dataPageStructuredData(today).temporalCoverage, '2026-11-21/2026-12-20')
})

test('a malformed start-time row is refused', () => {
  const bad = (change, message) => assert.throws(() => at('2026-12-26T12:00:00Z', demoTimes({}, change)), message)
  bad({ lastEnd: undefined }, /lastEnd/)
  bad({ lastEnd: '2026-12-29T09:00:00Z' }, /past UTC/)
  bad({ lastEnd: '2026-12-20T02:00:00Z' }, /ended before it began/)
  bad({ within: 11 }, /more streams fit/)
  bad({ within: 5 }, /not steady/)
  bad({ total: 9 }, /at least 10/)
  bad({ total: 31 }, /more starts than/)
  bad({ usualDays: [7] }, /days 0 to 6/)
  bad({ days: 'every day' }, /must name its usualDays/)
  bad({ usualMinute: 1440 }, /minute of the day/)
  bad({ clocks: ['10:00 PM'] }, /every clock/)
  bad({ clocks: ['10:00 PM', '4:00 AM'] }, /not that start in London/)
  bad({ path: '/analytics/other' }, /another channel/)
  assert.throws(() => at('2026-12-26T12:00:00Z', demoTimes({ timeZone: 'Mars/Olympus' })), /timeZone/)
  assert.throws(() => at('2026-12-26T12:00:00Z', demoTimes({ hours: Array(23).fill(2) })), /24 hours/)
  assert.throws(() => at('2026-12-26T12:00:00Z', demoTimes({ heading: '7 of 10' })), /unknown key heading/)
})

test('a report cannot list a chat it says it left out, or run out of order', () => {
  assert.equal(check([demoReport()]).length, 1)
  const left = demoReport(); left.minutes[0] = { ...left.minutes[0], ...demoChat(1) }
  assert.throws(() => check([left]), /left out of the busiest minutes/)
  assert.throws(() => check([demoReport({ minutes: demoReport().minutes.toReversed() })]), /most to least/)
  assert.throws(() => check([demoReport({ rows: demoReport().rows.toReversed() })]), /fastest to slowest/)
  assert.throws(() => check([demoReport({ excluded: undefined })]), /excluded must be a list/)
  // Why a reading is odd is not ours to say, so there is no field for it.
  const reason = demoReport(); reason.excluded[0].why = 'Somebody asked for it.'
  assert.throws(() => check([reason]), /unknown key why/)
})

function inRoot(callback) {
  const root = mkdtempSync(join(tmpdir(), 'data-pages-'))
  const write = (path, words) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), words) }
  try { mkdirSync(join(root, 'src', 'generated'), { recursive: true }); callback(root, write) } finally { rmSync(root, { recursive: true, force: true }) }
}

test('the prepared files round-trip, link to each other and block a deploy while they are drafts', () => inRoot(root => {
  const local = join(root, 'drafts.json')
  writeFileSync(local, JSON.stringify(demoFile([demoEmote('LUL', 1), demoRanking(7500)], false)))
  const pages = prepareDataPages(root, { now, local })
  assert.deepEqual(readDataPages(root).map(page => page.path).sort(), ['/emotes', '/emotes/lul'])
  assert.equal(hasDataPages(root), true)
  assert.deepEqual(emotePagePaths(pages), { LUL: '/emotes/lul', '': '/emotes' })
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'src', 'generated', 'data-page-links.json'), 'utf8')).map(link => [link.path, link.localOnly]), [['/emotes', true]])
  assert.equal(localDataPageBlockers(root, {}).length, 2)
  assert.equal(localDataPageBlockers(root, { DATA_PAGES_LOCAL: local }).length, 3)
  // Without drafts the next prepare clears them.
  prepareDataPages(root, { now, local: undefined })
  assert.deepEqual(localDataPageBlockers(root, {}), [])
  assert.equal(hasDataPages(root), false)
}))

test('a build with an emote page but no emote list is refused', () => inRoot(root => {
  const local = join(root, 'drafts.json')
  writeFileSync(local, JSON.stringify(demoFile([demoEmote('LUL', 1)], false)))
  assert.throws(() => prepareDataPages(root, { now, local }), /need the \/emotes page/)
  assert.equal(hasDataPages(root), false)
}))

test('a draft left in any one place stops a deploy', () => {
  const blocked = (path, words, message) => inRoot((root, write) => { write(path, words); assert.match(localDataPageBlockers(root, {}).join('\n'), message) })
  blocked('dist/chat-report.html', '<p data-local-candidate="">Local draft</p>', /dist holds unapproved pages: dist\/chat-report\.html/)
  blocked('dist/emotes/lul.html', '<p data-local-candidate="">Local draft</p>', /emotes\/lul\.html/)
  blocked('dist/assets/emotes--lul.js', 'const e={kind:"emote",localOnly:!0};export{e as default}', /assets\/emotes--lul\.js/)
  blocked('src/generated/data-pages/emotes.json', '{"localOnly":true}', /holds 1 unapproved/)
  blocked('src/generated/data-page-links.json', '[{"path":"/emotes","localOnly":true}]', /links to 1 unapproved/)
  // The marker can be lost. An address nobody approved is refused all the same.
  blocked('dist/chat-report.html', '<h1>Busiest</h1>', /dist holds unapproved pages: dist\/chat-report\.html/)
  blocked('dist/renamed.html', '<h1>Busiest</h1>', /dist\/renamed\.html/)
  blocked('dist/quiet/index.xhtml', '<h1>Busiest</h1>', /quiet\/index\.xhtml/)
  blocked('dist/404.html', '<p data-local-candidate="">Local draft</p>', /dist\/404\.html/)
  blocked('src/generated/data-pages/chat-report.json', '{"path":"/chat-report"}', /holds 1 unapproved/)
  blocked('src/generated/data-page-links.json', '[{"path":"/chat-report"}]', /links to 1 unapproved/)
  blocked('content/data-pages.json', '{"schemaVersion":1}', /content\/data-pages\.json: /)
  // Nothing, a normal page, and code that only mentions the flag are fine.
  inRoot(root => assert.deepEqual(localDataPageBlockers(root, {}), []))
  approvedBuild(({ root, write }) => {
    write('dist/404.html', '<h1>Not found</h1>'); write('dist/assets/app.js', 'if(page.localOnly)warn(page)')
    assert.deepEqual(localDataPageBlockers(root, {}), [])
    // The same address with other numbers in it is not what was approved.
    const page = readDataPages(root)[0]; page.rows[0].hours++
    write('src/generated/data-pages/chat-report.json', JSON.stringify(page))
    assert.match(localDataPageBlockers(root, {}).join(), /holds 1 unapproved/)
  })
})

/** A build of one approved page. */
function approvedBuild(callback) {
  inRoot((root, write) => {
    write('content/data-pages.json', JSON.stringify(demoFile([demoReport()])))
    prepareDataPages(root, { now, local: '' })
    write('dist/chat-report.html', `<head>${structuredDataTag(readDataPages(root)[0])}</head><h1>Busiest</h1>`)
    write('dist/.vite/manifest.json', '{}'); write('dist/assets/app.js', 'start()'); write('dist/assets/app.js.map', '{}')
    recordBuild(root)
    callback({ root, write })
  })
}

test('only the exact files the build wrote may be uploaded', () => {
  const after = (change, message) => approvedBuild(({ root, write }) => { change(root, write); assert.match(builtPageBlockers(root).join('\n'), message) })
  approvedBuild(({ root }) => {
    assert.deepEqual(builtPageBlockers(root), [])
    // Source maps are deleted between the build and the upload.
    rmSync(join(root, 'dist', 'assets', 'app.js.map'))
    assert.deepEqual(builtPageBlockers(root), [])
    assert.deepEqual(strayDocuments(root, new Set(['chat-report.html'])), [])
    assert.deepEqual(strayDocuments(root, new Set()), ['chat-report.html'])
  })
  after((_, write) => write('dist/renamed.html', '<h1>Draft</h1>'), /did not write: renamed\.html/)
  after((_, write) => write('dist/assets/app.js', 'document.body.append(draft)'), /changed since the build: assets\/app\.js/)
  after((_, write) => write('dist/chat-report.html', '<h1>Busiest</h1>'), /changed since the build: chat-report\.html[\s\S]*approved structured data/)
  after(root => rmSync(join(root, 'dist', 'chat-report.html')), /has lost files the build wrote: chat-report\.html/)
  after((_, write) => write('src/generated/emote-snapshot.json', '{}'), /src\/generated changed after dist was built/)
  after(root => rmSync(join(root, 'dist', '.vite', 'pages.json')), /no record of its build/)
})

test('a build that copied a file nobody approved is refused, whatever git ignores', () => {
  const refused = (name, text, message) => approvedBuild(({ root, write }) => {
    write(`public/${name}`, text); write(`dist/${name}`, text)
    // Before the record is made, and again before the upload if an older script made it.
    assert.throws(() => recordBuild(root), message)
    assert.match(builtPageBlockers(root).join('\n'), message)
  })
  // Both of streampulse-web/.gitignore's own hiding places.
  refused('coverage/start-times.json', '{"approved":false}', /public holds files no page asked for: coverage\/start-times\.json[\s\S]*dist holds data nobody approved: coverage\/start-times\.json/)
  refused('jynxzi_minutes.json', '[]', /jynxzi_minutes\.json/)
  // Another ending does not make it something else.
  refused('coverage/notes.txt', '{"rows":[]}', /dist holds data nobody approved: coverage\/notes\.txt/)
  refused('samples/tiltup/stills/draft.csv', 'a,b', /draft\.csv/)
  // Data written straight into dist.
  approvedBuild(({ root, write }) => { write('dist/assets/minutes.json', '{}'); assert.throws(() => recordBuild(root), /nobody approved: assets\/minutes\.json/) })
  // The site's own files, and what the build writes for itself, pass, and the digest still guards them.
  approvedBuild(({ root, write }) => {
    for (const name of ['_routes.json', '_worker.js', 'robots.txt', 'samples/snip.svg', 'samples/tiltup/stills/scene-640.webp', 'samples/tiltup/media/sample-1080.mp4']) { write(`public/${name}`, '{}'); write(`dist/${name}`, '{}') }
    write('dist/public-entry-budget.json', '{}')
    // Only the named data file may be data: the worker, robots and picture stand-ins above must not be.
    for (const name of ['_worker.js', 'robots.txt', 'samples/snip.svg']) write(`dist/${name}`, 'plain')
    assert.deepEqual(unapprovedCopies(root), [])
    recordBuild(root)
    assert.deepEqual(builtPageBlockers(root), [])
    write('dist/robots.txt', 'changed')
    assert.match(builtPageBlockers(root).join(), /changed since the build: robots\.txt/)
  })
})

test('every file kept in public is one the build may copy', () => {
  assert.deepEqual(unapprovedCopies(join(import.meta.dirname, '..')).filter(line => line.startsWith('public')), [])
})

test('structured data names the page’s own trail and list', () => {
  const [one, all] = check([demoEmote('LUL', 1), demoRanking(7500)])
  assert.deepEqual(dataPageStructuredData(one).breadcrumb.itemListElement.map(item => item.name), ['Home', 'Twitch emotes', 'LUL'])
  assert.equal(dataPageStructuredData(all).mainEntity.numberOfItems, 10)
})

test('the fixture’s clocks are worked out, not typed', () => {
  assert.deepEqual(demoTime(1).clocks, ['10:00 PM', '3:00 AM'])
})

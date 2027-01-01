import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { preparePilot, readBuildPilot, validatePilot, metadataForPage, writeRuntimeManifests, recapIndex, readRecapPictures, renderRecapSummary, renderRecapDocument, recapStructuredData, recapRedirects, sitemapWithRecaps, replayUrl, recapHeading, otherRecaps, selectCrosslink, avatarInitials, shortDuration } from './recap-pilot.mjs'

import { fixture } from './fixtures/recap-pilot.mjs'
const now = new Date('2026-10-31T18:00:00Z')

function validate(page) { return validatePilot({ schemaVersion: 1, pages: [page] }, { now })[0] }
const broadcastStats = { messages: 4000, peakPerMinute: 90 }
const RECAP_WORDS = 'Synthetic fixture: StreamPulse counted 4,000 chat messages in the minutes it measured. Chat peaked at 90 messages in one minute.'

test('a reviewed channel sample links its measured broadcast and respects the window and review dates', () => {
  const { streamId, ...base } = fixture()
  const sample = { streamId, firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80 }
  const input = { ...base, kind: 'channel', channelSample: sample,
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' } }
  const page = validate(input)
  assert.equal(page.path, '/analytics/fixturechan')
  assert.match(renderRecapSummary(page), /href="\/analytics\/fixturechan\/123"/)
  assert.match(renderRecapSummary(page), /4,200/)
  assert.match(renderRecapSummary(page), /We missed the first minute\./)
  assert.doesNotMatch(renderRecapSummary(page), /Recorded duration/)
  assert.throws(() => validate({ ...input, channelSample: { ...sample, messages: 8000 } }), /measurements disagree/)
  assert.throws(() => validate({ ...input, channelSample: { ...sample, firstMinuteOffsetSeconds: 220 } }), /outside measured window/)
  assert.throws(() => validate({ ...input, startedAt: input.review.reviewedAt }), /ends after its review/)
  assert.throws(() => validate({ ...input, review: { ...input.review, approved: false } }), /manual review/)
  assert.throws(() => validate({ ...input, review: { ...input.review, expiresAt: undefined } }), /review expiresAt/)
  assert.throws(() => validate({ ...input, review: { ...input.review, scope: 'rolling-channel' } }), /unsupported field scope/)
  // After the review window the channel page stays, without its link to the live timeline.
  const archived = validatePilot({ schemaVersion: 1, pages: [input] }, { now: new Date(input.review.expiresAt) })[0]
  assert.equal(archived.archived, true)
  assert.match(renderRecapSummary(archived), /4,200/)
  assert.doesNotMatch(renderRecapSummary(archived), /See every minute/)
})

test('uses canonical draft OR alternatives and honest partial coverage', () => {
  assert.equal(validate(fixture()).path, '/analytics/fixturechan/123')
  assert.equal(validate(fixture({ durationSeconds: 3000, nonMissingRollupMinutes: 30 })).coverage.state, 'partial')
  assert.throws(() => validate(fixture({ durationSeconds: 3000, nonMissingRollupMinutes: 29 })), /duration/)
  assert.throws(() => validate(fixture({ durationSeconds: 1000, nonMissingRollupMinutes: 30 })), /exceed/)
})

test('fails closed for fewer than three moments, unknown coverage and an unapproved, future-dated or inverted review', () => {
  assert.throws(() => validate(fixture({ moments: [{ offsetSeconds: 100, score: 90 }, { offsetSeconds: 200, score: 80 }] })), /top 3/)
  assert.throws(() => validate(fixture({ moments: [] })), /top 3/)
  assert.throws(() => validate(fixture({ moments: Array.from({ length: 21 }, (_, i) => ({ offsetSeconds: i * 60, score: 50 })) })), /top 3/)
  assert.throws(() => validate(fixture({ coverage: { state: 'unknown', description: 'Unknown.' } })), /coverage/)
  for (const review of [{ ...fixture().review, approved: false }, { ...fixture().review, reviewedAt: '2026-11-01T17:00:00Z' }, { ...fixture().review, reviewedAt: '2026-10-31T17:00:00Z', expiresAt: '2026-10-31T17:00:00Z' }]) {
    assert.throws(() => validatePilot({ schemaVersion: 1, pages: [fixture({ review })] }, { now }), /review/)
  }
})

// A second, distinct reviewed page, so one can expire while the other stays.
function second() {
  return fixture({ streamId: '124', title: 'Second fixture recap — StreamPulse', description: 'A second synthetic aggregate fixture for the expiry tests.',
    summary: 'Second synthetic fixture: a different reviewed summary for the expiry tests.',
    review: { ...fixture().review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/streams/124/recap' } })
}

test('after its review window a page stays up as a dated archive, without live links (owner decision 2026-12-04)', () => {
  const expired = fixture({ review: { ...fixture().review, expiresAt: now.toISOString() } })
  const pages = validatePilot({ schemaVersion: 1, pages: [expired, second()] }, { now })
  assert.deepEqual(pages.map(page => [page.path, page.archived]), [['/analytics/fixturechan/123', true], ['/analytics/fixturechan/124', false]])
  // Its replay check is still current, but an archive carries no replay links.
  assert.equal(pages[0].replay, null)
  assert.equal(metadataForPage(pages[0]).robots, 'index,follow')
  const html = renderRecapSummary(pages[0])
  assert.match(html, /<\/h1><p class="recap-archived">Archived snapshot · Reviewed <time datetime="[^"]+">[A-Z][a-z]{2} \d{1,2}, \d{4}<\/time><\/p>/)
  assert.doesNotMatch(html, /twitch\.tv\/videos/)
  assert.doesNotMatch(renderRecapSummary(pages[1]), /Archived snapshot/)
})

test('a build keeps its prepared state across the review window and the next build keeps the page as an archive', () => {
  const expiresAt = '2026-10-31T18:00:00.000Z'
  const { streamId, ...base } = fixture()
  const page = {
    ...base,
    kind: 'channel',
    channelSample: { streamId, firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80 },
    review: { ...base.review, expiresAt, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' },
  }
  const input = { schemaVersion: 1, pages: [page] }
  const beforeExpiry = new Date(Date.parse(expiresAt) - 1)
  const atExpiry = new Date(expiresAt)
  const canonicalPath = '/analytics/fixturechan'
  const redirectMarker = '# Reviewed recap pilot routes are inserted here at build time.\n'
  const parent = resolve(tmpdir())
  const dir = mkdtempSync(join(parent, 'streampulse-recap-build-test-'))
  const manifest = name => JSON.parse(readFileSync(join(dir, 'src', 'generated', `${name}.json`), 'utf8'))

  try {
    mkdirSync(join(dir, 'content'))
    writeFileSync(join(dir, 'content', 'recap-pilot.json'), JSON.stringify(input))
    preparePilot(dir, { now: beforeExpiry, build: true })
    assert.equal(validatePilot(input, { now: atExpiry })[0].archived, true)
    const pages = readBuildPilot(dir)
    assert.deepEqual(pages.map(entry => [entry.path, entry.archived]), [[canonicalPath, false]])
    assert.equal(manifest('recap-page-list')[0].path, canonicalPath)
    const channelManifest = JSON.parse(readFileSync(join(dir, 'src', 'generated', 'reviewed-channel-stats', 'fixturechan.json'), 'utf8'))
    assert.equal(channelManifest.path, canonicalPath)
    assert.equal(channelManifest.html, renderRecapSummary(pages[0], pages))
    assert.ok(recapRedirects(redirectMarker, pages).includes(canonicalPath))
    assert.ok(sitemapWithRecaps('<urlset></urlset>', pages).includes(canonicalPath))
    assert.deepEqual(readBuildPilot(dir), pages)

    preparePilot(dir, { now: atExpiry, build: true })
    const nextBuild = readBuildPilot(dir)
    assert.deepEqual(nextBuild.map(entry => [entry.path, entry.archived]), [[canonicalPath, true]])
    assert.equal(manifest('recap-page-list')[0].path, canonicalPath)
    const archivedManifest = JSON.parse(readFileSync(join(dir, 'src', 'generated', 'reviewed-channel-stats', 'fixturechan.json'), 'utf8'))
    assert.equal(archivedManifest.html, renderRecapSummary(nextBuild[0], nextBuild))
    assert.match(archivedManifest.html, /Archived snapshot/)
    assert.ok(recapRedirects(redirectMarker, nextBuild).includes(canonicalPath))
    assert.ok(sitemapWithRecaps('<urlset></urlset>', nextBuild).includes(canonicalPath))
  } finally {
    if (dirname(resolve(dir)) !== parent || !resolve(dir).startsWith(join(parent, 'streampulse-recap-build-test-'))) throw new Error('Refusing unsafe test cleanup')
    rmSync(dir, { recursive: true })
  }
})

test('an archived page is still fully validated and still counts toward duplicates', () => {
  const expiredReview = { ...fixture().review, expiresAt: now.toISOString() }
  assert.throws(() => validatePilot({ schemaVersion: 1, pages: [fixture({ review: expiredReview, rawChat: ['private'] })] }, { now }), /unsupported field/)
  assert.throws(() => validatePilot({ schemaVersion: 1, pages: [fixture({ review: { ...expiredReview, approved: false } })] }, { now }), /manual review/)
  assert.throws(() => validatePilot({ schemaVersion: 1, pages: [fixture({ review: expiredReview }), fixture()] }, { now }), /duplicate/)
})

test('a stream qualifies on its own top 3, whatever their absolute scores (owner decision 2026-11-05)', () => {
  const quiet = [{ offsetSeconds: 100, score: 41 }, { offsetSeconds: 200, score: 22 }, { offsetSeconds: 300, score: 9 }]
  assert.equal(validate(fixture({ moments: quiet })).moments.length, 3)
  // The old alternative gate is gone, not silently ignored.
  assert.throws(() => validate(fixture({ peakChatThreshold: { minimum: 100, observed: 120, rationale: 'Retired.' } })), /unsupported field peakChatThreshold/)
})

test('rejects raw/private fields, unsafe identities and mismatched provenance', () => {
  assert.throws(() => validate(fixture({ rawChat: ['private'] })), /unsupported field/)
  assert.throws(() => validate(fixture({ login: '../bad' })), /login/)
  assert.throws(() => validate(fixture({ login: 123 })), /login/)
  assert.throws(() => validate(fixture({ streamId: 123 })), /identity/)
  assert.throws(() => validate(fixture({ login: 'moments' })), /login/)
  assert.throws(() => validate(fixture({ review: { ...fixture().review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/streams/999/recap' } })), /identity/)
  assert.throws(() => validate(fixture({ review: { ...fixture().review, sourceUrl: 'https://user:pass@api.streampulse.stream/v1/portal/analytics/streams/123/recap' } })), /identity/)
  assert.throws(() => validate(fixture({ moments: [{ offsetSeconds: -1, score: 80 }, ...fixture().moments.slice(1)] })), /nonnegative/)
})

test('deduplicates output paths, summaries and timestamps', () => {
  assert.throws(() => validatePilot({ schemaVersion: 1, pages: [fixture(), fixture()] }, { now }), /duplicate/)
  assert.throws(() => validatePilot({ schemaVersion: 1, pages: [fixture(), fixture({ streamId: '124', summary: 'A different unique reviewed summary.', review: { ...fixture().review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/streams/124/recap' } })] }, { now }), /duplicate/)
  assert.throws(() => validate(fixture({ moments: [{ offsetSeconds: 100, score: 75 }, { offsetSeconds: 100, score: 90 }, { offsetSeconds: 300, score: 60 }] })), /duplicate/)
})

test('maps verified replay offsets and keeps useful expired archives without replay promises', () => {
  const page = validate(fixture())
  assert.equal(replayUrl(page, page.moments[0]), 'https://www.twitch.tv/videos/456?t=95s')
  assert.equal(replayUrl(page, { offsetSeconds: 0 }), null)
  assert.equal(replayUrl(page, { offsetSeconds: 7500 }), null)
  const expired = validate(fixture({ replay: { ...fixture().replay, expiresAt: '2026-10-31T17:30:00Z' } }))
  assert.equal(expired.replay, null)
  assert.equal(metadataForPage(expired).robots, 'index,follow')
  assert.match(renderRecapSummary(expired), /This recap keeps totals, not every minute\. This recap has no replay link\.</)
  assert.doesNotMatch(renderRecapSummary(expired), /twitch.tv\/videos/)
})

test('writes coverage, the top three and counts in plain words for readers', () => {
  const page = validate(fixture({
    moments: [{ offsetSeconds: 2979, score: 61, chatCount: 1679, emoteCount: 862 }, { offsetSeconds: 1159, score: 46, chatCount: 1 }, { offsetSeconds: 300, score: 9 }, { offsetSeconds: 600, score: 3 }],
    topEmotes: [{ code: 'KEKW', count: 3602 }, { code: 'hasL', count: 1 }],
  }))
  const html = renderRecapSummary(page)
  assert.ok(html.includes(page.coverage.description))
  // No score, and no raw coverage state: a reader has no use for either.
  assert.doesNotMatch(html, /score|partial:|complete:/)
  assert.match(html, /Chat reacted hardest at <b>0:49:39<\/b><\/p><p>1,679 messages and 862 emotes, all in one minute\.<\/p>/)
  assert.match(html, /<p><b>0:19:19<\/b><span>1 message<\/span><\/p>/)
  assert.match(html, /<p><b>0:05:00<\/b><span><\/span><\/p>/)
  // Every play link goes to that moment's own second of the replay, 5 seconds before our clock.
  assert.deepEqual([...html.matchAll(/href="https:\/\/www\.twitch\.tv\/videos\/456\?t=(\d+)s"[^>]* data-recap-play="([\d:]+)"/g)].map(match => match.slice(1)),
    [['2974', '0:49:39'], ['1154', '0:19:19'], ['295', '0:05:00']])
  assert.match(html, /<b>KEKW<\/b><span>3,602<span class="sr-only"> uses<\/span><\/span>/)
  assert.match(html, /<b>hasL<\/b><span>1<span class="sr-only"> use<\/span><\/span>/)
  // The page data names the three it shows by their counts, never by a bare score.
  const names = JSON.parse(recapStructuredData(page)).mainEntity.itemListElement.map(item => item.name)
  assert.deepEqual(names, ['Reaction at 0:49:39: 1,679 chat messages and 862 emote uses', 'Reaction at 0:19:19: 1 chat message', 'Reaction at 0:05:00'])
})

test('escapes HTML and JSON-LD instead of treating external text as code', () => {
  const page = validate(fixture({ title: '</script><img src=x onerror=alert(1)>', topEmotes: [{ code: '<3', count: 3 }], game: '<img src=x onerror=alert(1)>' }))
  const html = renderRecapSummary(page)
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /&lt;3/)
  assert.doesNotMatch(recapStructuredData(page), /<\/script>/)
  assert.equal(JSON.parse(recapStructuredData(page)).name, page.title)
})

test('Cloudflare eligible rules precede dynamic catchalls and aliases resolve to same asset', () => {
  const page = validate(fixture())
  const source = '# Reviewed recap pilot routes are inserted here at build time.\n/analytics/:login/:streamId /analytics-fallback/ 200\n'
  const rules = recapRedirects(source, [page]).split('\n').filter(line => line.startsWith('/'))
  assert.equal(rules[0], '/analytics/fixturechan/123 /_recap-pages/fixturechan/123/ 200')
  assert.ok(rules.indexOf('/analytics/:login/:streamId /analytics-fallback/ 200') > 0)
  assert.ok(rules.includes('/analytics/fixturechan/s/123 /_recap-pages/fixturechan/123/ 200'))
  assert.ok(rules.includes('/s/fixturechan/123 /_recap-pages/fixturechan/123/ 200'))
  // One URL per recap: every trailing-slash form redirects to the canonical path, never a second 200 copy.
  for (const alias of ['/analytics/fixturechan/123/', '/s/fixturechan/123/', '/analytics/fixturechan/s/123/']) {
    assert.ok(rules.includes(`${alias} /analytics/fixturechan/123 301`), alias)
  }
  assert.ok(rules.every(rule => !/\/ \S+ 200$/.test(rule) || rule.startsWith('/analytics/:login')), 'no trailing-slash 200 rewrite for a recap')
  assert.ok(rules.indexOf('/analytics/fixturechan/123/ /analytics/fixturechan/123 301') < rules.indexOf('/analytics/:login/:streamId /analytics-fallback/ 200'))
  assert.doesNotMatch(recapRedirects(source, []), /fixturechan/)
  assert.throws(() => recapRedirects('', [page]), /marker/)
})

test('one heading without the brand, a breadcrumb back to /recaps and links to the other recaps', () => {
  const page = validate(fixture())
  const sameChannel = validate(fixture({ streamId: '124', title: 'Fixture Channel second recap — StreamPulse', description: 'Second synthetic fixture.', summary: 'Second synthetic summary.', startedAt: '2026-10-29T12:00:00Z', review: { ...fixture().review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/streams/124/recap' } }))
  const otherChannel = validate(fixture({ login: 'otherchan', displayName: 'Other', streamId: '125', title: 'Other recap — StreamPulse', description: 'Third synthetic fixture.', summary: 'Third synthetic summary.', startedAt: '2026-10-30T18:00:00Z', review: { ...fixture().review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/streams/125/recap' } }))
  assert.equal(recapHeading(page), 'Fixture Channel reaction recap')
  const html = renderRecapSummary(page, [page, otherChannel, sameChannel])
  assert.deepEqual([...html.matchAll(/<h1>([^<]*)<\/h1>/g)].map(m => m[1]), ['Fixture Channel reaction recap'])
  assert.doesNotMatch(html, /<h[1-6]>\s*<\/h[1-6]>/)
  assert.match(html, /<nav[^>]*aria-label="Breadcrumb"><a href="\/">Home<\/a>.*<a href="\/recaps">Recaps<\/a><\/nav>/)
  // This channel's other recap comes first, then other channels; never the page itself.
  assert.deepEqual(otherRecaps(page, [page, otherChannel, sameChannel]).map(other => other.path), ['/analytics/fixturechan/124', '/analytics/otherchan/125'])
  const more = html.slice(html.indexOf('>More recaps</h2>'))
  assert.deepEqual([...more.matchAll(/<li><a href="(\/analytics\/[^"]+)">/g)].map(match => match[1]), ['/analytics/fixturechan/124', '/analytics/otherchan/125'])
  assert.match(more, /<b>Other<span class="sr-only"> Twitch chat recap<\/span><\/b>/)
  assert.doesNotMatch(renderRecapSummary(page, [page]), /More recaps/)
  const breadcrumb = JSON.parse(recapStructuredData(page)).breadcrumb
  assert.equal(breadcrumb.name, 'Fixture Channel reaction recap')
  const crumbs = breadcrumb.itemListElement
  assert.deepEqual(crumbs.map(crumb => [crumb.position, crumb.name, crumb.item]), [[1, 'Home', 'https://streampulse.stream/'], [2, 'Recaps', 'https://streampulse.stream/recaps'], [3, 'Fixture Channel reaction recap', 'https://streampulse.stream/analytics/fixturechan/123']])
})

test('initial reviewed HTML has its own metadata/content and keeps real asset references', () => {
  const page = validate(fixture({ title: 'Reactions & moments $& — StreamPulse' }))
  const shell = '<html><head><title>Generic</title><meta name="robots" content="noindex,nofollow" /><meta name="description" content="Generic" /><link rel="canonical" href="https://streampulse.stream/analytics-fallback" /><script src="/assets/real-build.js"></script></head><body><!--public-root:start--><div id="root">Loading</div><!--public-root:end--></body></html>'
  const html = renderRecapDocument(shell, page)
  assert.match(html, /<title>Reactions &amp; moments \$&amp; — StreamPulse<\/title>/)
  assert.match(html, /content="index,follow"/)
  assert.doesNotMatch(html, /noindex/)
  assert.match(html, /href="https:\/\/streampulse.stream\/analytics\/fixturechan\/123"/)
  assert.match(html, /data-recap-summary/)
  // The summary is written once: one h1, and the app fills the empty template from #root.
  assert.equal(html.match(/<h1\b/g)?.length, 1)
  assert.match(html, /<template id="reviewed-recap-summary" data-canonical-path="\/analytics\/fixturechan\/123"><\/template>/)
  assert.match(html, /\/assets\/real-build.js/)
  assert.match(html, /application\/ld\+json/)
})

test('sitemap contains only explicitly reviewed pilot URLs with genuine review dates', () => {
  const page = validate(fixture())
  assert.match(sitemapWithRecaps('<urlset></urlset>', [page]), /<loc>https:\/\/streampulse.stream\/analytics\/fixturechan\/123<\/loc>/)
  assert.doesNotMatch(sitemapWithRecaps('<urlset></urlset>', []), /fixturechan/)
})

test('runtime classification manifest contains paths and coarse categories only', () => {
  const parent = resolve(tmpdir())
  const dir = mkdtempSync(join(parent, 'streampulse-recap-test-'))
  try {
    writeRuntimeManifests(dir, [validate(fixture({ broadcastStats, summary: RECAP_WORDS }))])
    const entries = JSON.parse(readFileSync(join(dir, 'src/generated/recap-page-paths.json'), 'utf8'))
    assert.deepEqual(entries, [{ path: '/analytics/fixturechan/123', category: 'stream_recap' }])
    const list = JSON.parse(readFileSync(join(dir, 'src/generated/recap-page-list.json'), 'utf8'))
    assert.deepEqual(list.map(({ path, heading, description }) => ({ path, heading, description })),
      [{ path: '/analytics/fixturechan/123', heading: 'Fixture Channel reaction recap', description: 'A deliberately synthetic aggregate fixture for the recap tests.' }])
  } finally {
    if (dirname(resolve(dir)) !== parent || !resolve(dir).startsWith(join(parent, 'streampulse-recap-test-'))) throw new Error('Refusing unsafe test cleanup')
    rmSync(dir, { recursive: true })
  }
})

test('a broadcast recap without figures fails before any generated file is replaced', () => {
  const parent = resolve(tmpdir())
  const dir = mkdtempSync(join(parent, 'streampulse-recap-test-'))
  try {
    writeRuntimeManifests(dir, [validate(fixture({ broadcastStats, summary: RECAP_WORDS }))])
    const generated = join(dir, 'src/generated')
    const kept = join(generated, 'reviewed-channel-stats/keptchannel.json')
    writeFileSync(kept, '{"path":"/analytics/keptchannel"}\n')
    const list = readFileSync(join(generated, 'recap-page-list.json'), 'utf8')
    assert.throws(() => writeRuntimeManifests(dir, [validate(fixture({ summary: RECAP_WORDS }))]), /needs broadcastStats/)
    assert.equal(readFileSync(kept, 'utf8'), '{"path":"/analytics/keptchannel"}\n')
    assert.equal(readFileSync(join(generated, 'recap-page-list.json'), 'utf8'), list)
  } finally {
    if (dirname(resolve(dir)) !== parent || !resolve(dir).startsWith(join(parent, 'streampulse-recap-test-'))) throw new Error('Refusing unsafe test cleanup')
    rmSync(dir, { recursive: true })
  }
})

test('the production manifest has no synthetic review candidates', () => {
  const manifest = JSON.parse(readFileSync(new URL('../content/recap-pilot.json', import.meta.url), 'utf8'))
  assert.doesNotMatch(JSON.stringify(manifest), /fixturechan|Synthetic fixture/)
})

test('recap dates read as a plain UTC day, with the exact time kept in the tag', () => {
  const page = validate(fixture({ startedAt: '2026-10-30T23:30:00Z' }))
  const html = renderRecapSummary(page)
  assert.match(html, /<p><time datetime="2026-10-30T23:30:00Z" data-local-day="year">Oct 30, 2026<\/time>, 2h 0m live\.<\/p>/)
  assert.match(html, /Reviewed <time datetime="[^"]+">[A-Z][a-z]{2} \d{1,2}, \d{4}<\/time>\./)
  // No raw ISO stamp is left in the text a reader sees.
  assert.doesNotMatch(html.replace(/datetime="[^"]*"/g, ''), /\d{4}-\d{2}-\d{2}T/)
})

test('validates and renders optional channel profile enhancements (avatar, activity chart, emote shares, recent streams, cross-links)', () => {
  const { streamId, ...base } = fixture()
  const sample = {
    streamId,
    firstMinuteOffsetSeconds: 60,
    messages: 4200,
    peakPerMinute: 80,
    totalEmoteUses: 5000,
    peakViewers: 12500,
    activityBins: [20, 35, 50, 80, 40, 30, 60, 75, 45, 25, 55, 70],
    recentStreams: [
      { streamId: '123', startedAt: '2026-10-30T12:00:00Z', durationSeconds: 7200, messages: 4200, peakViewers: 12500, game: 'Just Chatting' },
    ],
  }
  const input = {
    ...base,
    kind: 'channel',
    avatarUrl: 'https://static-cdn.jtvnw.net/jtv_user_pictures/abc123-profile_image-300x300.png',
    channelSample: sample,
    moments: base.moments.map((m, i) => i === 0 ? { ...m, topEmotes: [{ code: 'KEKW', count: 40 }] } : m),
    topEmotes: [{ code: 'KEKW', count: 1000, provider: 'ffz' }, { code: 'LUL', count: 500, provider: 'twitch' }],
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' },
  }
  const channelPage = validate(input)
  const sameChannelRecap = validate(fixture({ streamId: '999', title: 'Fixture Channel Oct recap — StreamPulse', description: 'Same channel recap.', summary: 'Different summary for same channel recap.', review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/streams/999/recap' } }))
  const html = renderRecapSummary(channelPage, [channelPage, sameChannelRecap])
  // A picture that does not load leaves the initials under it.
  assert.match(html, /<span class="recap-show__face" aria-hidden="true"><span>FC<\/span><img src="https:\/\/static-cdn\.jtvnw\.net\/jtv_user_pictures\/abc123-profile_image-150x150\.png" alt=""/)
  assert.match(html, /<path class="recap-show__line"/)
  assert.doesNotMatch(html, /<svg[^>]*>[\s\S]*?<text\b/)
  assert.match(html, /5,000 emotes counted in 70 minutes\./)
  assert.match(html, /<p>40 KEKW, all in one minute\.<\/p>/)
  // Its only recorded stream is this one, so there are no others to list.
  assert.doesNotMatch(html, /Other Fixture Channel streams/)
  assert.match(html, /<li><a href="\/analytics\/fixturechan\/999">/)
  const ld = JSON.parse(recapStructuredData(channelPage))
  assert.equal(ld.about['@type'], 'Person')
  assert.equal(ld.about.sameAs, 'https://www.twitch.tv/fixturechan')
  // Reject non-Twitch avatar host, out-of-range/all-zero activityBins, invalid totalEmoteUses, fractional counts, duplicate recentStreams, featured message mismatch, and impossible moment topEmotes.
  assert.throws(() => validate({ ...input, avatarUrl: 'https://evil.example/a.png' }), /avatarUrl/)
  assert.throws(() => validate({ ...input, channelSample: { ...sample, activityBins: [999, ...sample.activityBins.slice(1)] } }), /activityBins/)
  assert.throws(() => validate({ ...input, channelSample: { ...sample, activityBins: Array(12).fill(0) } }), /activityBins maximum must equal/)
  assert.throws(() => validate({ ...input, channelSample: { ...sample, activityBins: Array(12).fill(70) } }), /activityBins maximum must equal/)
  assert.throws(() => validate({ ...input, channelSample: { ...sample, totalEmoteUses: 100 } }), /totalEmoteUses/)
  assert.throws(() => validate({ ...input, channelSample: { ...sample, recentStreams: [sample.recentStreams[0], sample.recentStreams[0]] } }), /duplicate recentStreams/)
  assert.throws(() => validate({ ...input, channelSample: { ...sample, recentStreams: [{ ...sample.recentStreams[0], messages: 4201 }] } }), /featured recentStreams message total/)
  assert.throws(() => validate({ ...input, topEmotes: [{ code: 'KEKW', count: 10.5, provider: 'ffz' }] }), /safe integer/)
  assert.throws(() => validate({ ...input, topEmotes: [{ code: 'KEKW', count: 100, provider: 'invalid' }] }), /unsupported emote provider/)
  assert.throws(() => validate({ ...input, moments: base.moments.map((m, i) => i === 0 ? { ...m, emoteCount: 30, topEmotes: [{ code: 'KEKW', count: 40 }] } : m) }), /exceeds moment\.emoteCount/)
  assert.throws(() => validate({ ...input, moments: base.moments.map((m, i) => i === 0 ? { ...m, chatCount: 12.5 } : m) }), /safe integer/)
  // Archived channel omits recent broadcast timeline links.
  const archived = validatePilot({ schemaVersion: 1, pages: [input] }, { now: new Date(input.review.expiresAt) })[0]
  assert.doesNotMatch(renderRecapSummary(archived), /href="\/analytics\/fixturechan\/123"/)
})

test('the chart: each reaction sits on its true minute, and only a pin that would cover a stronger one is left out', () => {
  const { streamId, ...base } = fixture()
  const moment = (offsetSeconds, score) => ({ offsetSeconds, score, topEmotes: [{ code: 'KEKW', count: 9 }] })
  const chart = (moments, pictures) => {
    const page = validate({ ...base, kind: 'channel', moments,
      channelSample: { streamId, firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80, activityBins: [20, 35, 50, 80, 40, 30, 60, 75, 45, 25, 55, 70] },
      review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' } })
    const html = renderRecapSummary(page, [page], {}, pictures)
    return html.slice(html.indexOf('recap-show__whole'), html.indexOf('</section>', html.indexOf('recap-show__whole')))
  }
  const pictures = { emotes: { fixturechan: { KEKW: 'https://cdn.7tv.app/emote/01FIXTURE/4x.webp' } } }
  const spread = chart([moment(660, 90), moment(3630, 80), moment(6600, 70)], pictures)
  assert.deepEqual([...spread.matchAll(/class="recap-show__dot[^"]*" style="left:([\d.]+)%/g)].map(match => match[1]), ['8.4', '50', '91.6'])
  assert.deepEqual([...spread.matchAll(/<a class="recap-show__pin[^"]*" href="#moment-(\d+)" aria-label="Go to the reaction at ([\d:]+)"/g)].map(match => match.slice(1)),
    [['660', '0:11:00'], ['3630', '1:00:30'], ['6600', '1:50:00']])
  // Every pin has a place to go.
  const close = chart([moment(3630, 90), moment(3700, 80), moment(4400, 70)], pictures)
  assert.equal(close.match(/recap-show__dot/g).length, 3 + 1)
  assert.deepEqual([...close.matchAll(/href="#moment-(\d+)"/g)].map(match => match[1]), ['3630', '4400'])
  assert.match(close, /recap-show__pin recap-show__pin--wide" href="#moment-4400"/)
  // With no pictures the pins are times.
  assert.match(chart([moment(660, 90), moment(3630, 80), moment(6600, 70)], {}), /recap-show__chart--times[\s\S]*<span>0:11:00<\/span>/)
})

test('a recap never denies the minutes or the replay its stream page can have, and its cards open there', () => {
  const { streamId, replay, ...base } = fixture()
  const page = validate({ ...base, kind: 'channel',
    channelSample: { streamId, firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80 },
    moments: [660, 3630, 6600].map((offsetSeconds, index) => ({ offsetSeconds, score: 90 - index, chatCount: 50, emoteCount: 5 })),
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' } })
  const html = renderRecapSummary(page)
  assert.match(html, /See every minute/)
  assert.doesNotMatch(html, /not every minute|don’t have a replay/)
  assert.match(html, /This recap has no replay link\. If we have one, it’s on the stream page\./)
  assert.deepEqual([...html.matchAll(/recap-show__open" href="([^"]+)" aria-label="([^"]+)"/g)].map(match => match.slice(1)), [
    ['/analytics/fixturechan/123#t=3630', 'Open the stream at 1:00:30'],
    ['/analytics/fixturechan/123#t=6600', 'Open the stream at 1:50:00'],
  ])
  // An archived recap may have outlived its stream page: no link, and words that stay true.
  const archived = renderRecapSummary({ ...page, archived: true })
  assert.doesNotMatch(archived, /recap-show__open|on the stream page/)
  assert.match(archived, /This recap keeps totals, not every minute\. This recap has no replay link\.</)
})

test('a date in a recap heading follows the same day as the line under it', () => {
  const page = validate(fixture({ title: 'Fixture Channel Twitch chat recap, Oct 30, 2026 — StreamPulse', startedAt: '2026-10-30T23:30:00Z' }))
  assert.match(renderRecapSummary(page), /<h1>Fixture Channel Twitch chat recap, <time datetime="2026-10-30T23:30:00Z" data-local-day="year">Oct 30, 2026<\/time><\/h1>/)
})

test('a channel recap that names no stream links no timeline', () => {
  const { streamId, ...base } = fixture()
  const page = validate({ ...base, kind: 'channel', broadcastStats: { messages: 4000, peakPerMinute: 90 },
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' } })
  for (const html of [renderRecapSummary(page), renderRecapSummary({ ...page, replay: null })]) {
    assert.match(html, /The whole stream/)
    assert.doesNotMatch(html, /See every minute|undefined/)
  }
})

test('initials read a creator name the way the account page does', () => {
  assert.equal(avatarInitials('KaiCenat'), 'KA')
  assert.equal(avatarInitials('caseoh_'), 'CA')
  assert.equal(avatarInitials('Pirate Software'), 'PS')
  assert.equal(avatarInitials('xqc'), 'XQ')
  assert.equal(avatarInitials('x'), 'X')
  assert.equal(avatarInitials(''), '·')
})

test('pictures: a replay frame only with its replay, an emote only from its own channel, and no emote claimed for a minute that kept none', () => {
  const page = validate(fixture({ topEmotes: [{ code: 'LUL', count: 40 }, { code: 'KEKW', count: 9 }] }))
  const url = 'https://cdn.7tv.app/emote/01FIXTURE/4x.webp'
  const pictures = { emotes: { fixturechan: { LUL: url } }, faces: {}, frames: { 456: { 100: { sheet: 'https://example.cloudfront.net/sheet-0.jpg', tile: 7 } } } }
  const html = renderRecapSummary(page, [page], {}, pictures)
  assert.match(html, /recap-show__frame" style="background-image:url\('https:\/\/example\.cloudfront\.net\/sheet-0\.jpg'\);background-position:50\.00% 11\.11%"/)
  assert.equal(html.match(/recap-show__frame"/g).length, 1)
  assert.match(html, /<p>Most used all stream<\/p>/)
  // An emote with no picture is still named and counted.
  assert.match(html, /<li style="--scale:[\d.]+"><b>KEKW<\/b><span>9</)
  // Gone with the replay: the frame, the play buttons and every link to the video.
  const later = renderRecapSummary({ ...page, replay: null }, [page], {}, pictures)
  assert.doesNotMatch(later, /recap-show__frame"|data-recap-play|twitch\.tv\/videos/)
  assert.match(later, /recap-show__hero--still/)
  assert.match(later, /href="https:\/\/www\.twitch\.tv\/fixturechan"[^>]*>Open on Twitch/)
  // Another channel's picture is never borrowed, and a page with no pictures at all still says everything.
  const bare = renderRecapSummary(page, [page], {}, { emotes: { other: { LUL: url } } })
  assert.doesNotMatch(bare, /<img/)
  assert.match(bare, /<b>LUL<\/b>/)
})

test('durations follow one convention: lengths round to the nearest minute, everywhere they are written', () => {
  assert.equal(shortDuration(9871), '2h 45m')
  assert.equal(shortDuration(9861), '2h 44m')
  assert.equal(shortDuration(14751), '4h 6m')
  assert.equal(shortDuration(1799), '30m')
  const manifest = JSON.parse(readFileSync(new URL('../content/recap-pilot.json', import.meta.url), 'utf8'))
  const channel = login => manifest.pages.find(page => page.kind === 'channel' && page.login === login)
  // The reviewed descriptions name the Twitch archive's length.
  for (const login of ['hasanabi', 'caseoh_', 'kaicenat']) {
    const page = channel(login)
    assert.match(page.coverage.description, new RegExp(`\\(${shortDuration(page.replay.durationSeconds)} Twitch archive\\)`), login)
  }
  // The translated guides share the English example now, which names no archive length: none may bring one back unchecked.
  for (const name of ['es', 'pt-br', 'ja', 'zh-tw']) {
    const guide = readFileSync(new URL(`../src/routes/public/localized/${name}.tsx`, import.meta.url), 'utf8')
    assert.doesNotMatch(guide, /\d+\s?h \d+\s?m\b/, name)
  }
})

test('a profile states only what it checked: unchecked lengths, absent per-moment emotes and ambiguous units stay off the page', () => {
  const { streamId, ...base } = fixture()
  const page = validate({
    ...base, kind: 'channel',
    channelSample: { streamId, firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80,
      recentStreams: [
        { streamId: '123', startedAt: '2026-10-30T12:00:00Z', durationSeconds: 7200, messages: 4200 },
        // A recorded end that only closed when the next broadcast started: its length was never checked.
        { streamId: '122', startedAt: '2026-10-28T12:00:00Z', durationSeconds: 86224, messages: 9000 },
      ] },
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' },
  })
  const html = renderRecapSummary(page)
  assert.match(html, /<time datetime="2026-10-30T12:00:00Z" data-local-day="year">Oct 30, 2026<\/time>, 2h 0m live\. 4,200 messages\./)
  // The other stream is listed by its day and messages only.
  assert.match(html, /<h2 id="recap-others">Other Fixture Channel streams that week<\/h2><ul><li><a href="\/analytics\/fixturechan\/122"><time datetime="2026-10-28T12:00:00Z" data-local-day="day">Oct 28<\/time><\/a><span><\/span><span>9,000 messages<\/span><\/li><\/ul>/)
  assert.doesNotMatch(html, /23h 57m/)
  // With no checked length, the page says how much chat it counted instead.
  const unchecked = renderRecapSummary({ ...page, channelSample: { ...page.channelSample, recentStreams: undefined } })
  assert.match(unchecked, /, 1h 10m of chat counted\./)
})

test('selectCrosslink picks newest opposite-kind recap deterministically, and More recaps lists each once', () => {
  const { streamId, ...base } = fixture()
  const channelPage = validate({
    ...base,
    kind: 'channel',
    channelSample: { streamId, firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80 },
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' },
  })
  const olderRecap = validate(fixture({
    streamId: '801', startedAt: '2026-10-20T12:00:00Z',
    title: 'Fixture Channel Oct 20 recap — StreamPulse', description: 'Older recap.', summary: 'Older recap summary.',
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/streams/801/recap' },
  }))
  const newerRecap = validate(fixture({
    streamId: '802', startedAt: '2026-10-28T12:00:00Z',
    title: 'Fixture Channel Oct 28 recap — StreamPulse', description: 'Newer recap.', summary: 'Newer recap summary.',
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/streams/802/recap' },
  }))
  const pages = [channelPage, olderRecap, newerRecap]
  assert.equal(selectCrosslink(channelPage, pages)?.path, '/analytics/fixturechan/802')
  assert.equal(selectCrosslink(olderRecap, pages)?.path, '/analytics/fixturechan')
  // The page itself lists each of the creator's other recaps once.
  const html = renderRecapSummary(channelPage, pages)
  for (const path of ['/analytics/fixturechan/801', '/analytics/fixturechan/802']) assert.equal(html.split(`href="${path}"`).length, 2, path)
})

// Clock tests run on a synthetic schedule whose dates never move, so they read the same in any year.
// The production manifest is checked separately below, against its own dates.
const T0 = Date.parse('2026-10-31T17:00:00Z')
const at = hours => new Date(T0 + hours * 3600e3)
const iso = hours => at(hours).toISOString()

function schedulePage({ kind = 'stream', login = 'fixturechan', streamId = '123', reviewedAt = 0, reviewEnds, replayEnds }) {
  const name = `${login}-${kind}-${streamId}`
  const { streamId: _unused, ...base } = fixture()
  return {
    ...base,
    kind, login, displayName: login,
    ...(kind === 'stream' ? { streamId } : { channelSample: { streamId, firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80 } }),
    title: `Schedule ${name} recap — StreamPulse`,
    description: `Synthetic schedule page ${name} for the clock tests.`,
    summary: `Synthetic schedule page ${name}: a reviewed summary that exists only for the clock tests.`,
    review: { ...base.review, reviewedAt: iso(reviewedAt), expiresAt: iso(reviewEnds),
      sourceUrl: kind === 'stream' ? `https://api.streampulse.stream/v1/portal/analytics/streams/${streamId}/recap` : `https://api.streampulse.stream/v1/portal/analytics/channels/${login}/live` },
    replay: { ...base.replay, checkedAt: iso(reviewedAt), expiresAt: iso(replayEnds) },
  }
}

// One creator with a profile and two reviewed broadcasts, plus a second creator, each on its own dates (hours after T0).
const schedule = () => [
  schedulePage({ kind: 'channel', reviewEnds: 720, replayEnds: 504 }),
  schedulePage({ streamId: '123', reviewEnds: 48, replayEnds: 24 }),
  schedulePage({ streamId: '124', reviewEnds: 240, replayEnds: 120 }),
  schedulePage({ kind: 'channel', login: 'secondchan', streamId: '200', reviewEnds: 336, replayEnds: 168 }),
]
const states = (pages, hours) => Object.fromEntries(validatePilot({ schemaVersion: 1, pages }, { now: at(hours) })
  .map(page => [page.path, page.archived ? 'archived' : page.replay ? 'replay' : 'no replay']))

test('on a fixed synthetic clock each page changes state on its own dates and nowhere else', () => {
  const A = '/analytics/fixturechan', B = '/analytics/fixturechan/123', C = '/analytics/fixturechan/124', D = '/analytics/secondchan'
  // Before and after a replay check ends, after a review window ends, and long after hosted data is purged.
  const expected = [
    [0, { [A]: 'replay', [B]: 'replay', [C]: 'replay', [D]: 'replay' }],
    [24, { [A]: 'replay', [B]: 'no replay', [C]: 'replay', [D]: 'replay' }],
    [48, { [A]: 'replay', [B]: 'archived', [C]: 'replay', [D]: 'replay' }],
    [120, { [A]: 'replay', [B]: 'archived', [C]: 'no replay', [D]: 'replay' }],
    [168, { [A]: 'replay', [B]: 'archived', [C]: 'no replay', [D]: 'no replay' }],
    [240, { [A]: 'replay', [B]: 'archived', [C]: 'archived', [D]: 'no replay' }],
    // One profile expires; the other creator's profile and replay stay as they were.
    [336, { [A]: 'replay', [B]: 'archived', [C]: 'archived', [D]: 'archived' }],
    [504, { [A]: 'no replay', [B]: 'archived', [C]: 'archived', [D]: 'archived' }],
    [720, { [A]: 'archived', [B]: 'archived', [C]: 'archived', [D]: 'archived' }],
    [24 * 220, { [A]: 'archived', [B]: 'archived', [C]: 'archived', [D]: 'archived' }],
  ]
  for (const [hours, want] of expected) {
    assert.deepEqual(states(schedule(), hours), want, `state at T0+${hours}h`)
    // One millisecond earlier, every boundary above still shows the earlier state.
    if (hours > 0 && hours <= 720) assert.notDeepEqual(states(schedule(), hours - 1 / 3600e3), want, `boundary at T0+${hours}h`)
  }
  for (const hours of [0, 24, 48, 240, 720, 24 * 220]) {
    const pages = validatePilot({ schemaVersion: 1, pages: schedule() }, { now: at(hours) })
    // Archives stay published and indexable, in the sitemap and the redirects, at every date.
    assert.deepEqual(pages.map(page => sitemapWithRecaps('<urlset></urlset>', pages).includes(page.path)), pages.map(() => true))
    for (const page of pages) {
      const html = renderRecapSummary(page, pages)
      assert.equal(metadataForPage(page).robots, 'index,follow')
      assert.equal(/twitch\.tv\/videos\//.test(html), Boolean(page.replay), `${page.path} replay links at T0+${hours}h`)
      assert.equal(/twitch\.tv\/videos\//.test(recapStructuredData(page)), Boolean(page.replay))
      assert.equal(/Archived snapshot/.test(html), page.archived)
      if (page.archived) assert.doesNotMatch(html, /See every minute/)
    }
  }
})

test('a review updated after the original test date, and a creator added later, leave the other pages alone', () => {
  // The profile is reviewed again at T0+600h, before its first window (720h) ends.
  const rereviewed = () => schedule().map(page => page.kind === 'channel' && page.login === 'fixturechan'
    ? schedulePage({ kind: 'channel', reviewedAt: 600, reviewEnds: 1320, replayEnds: 1100 }) : page)
  // A clock fixed before the new review rejects it as future-dated, which is why the clock tests use synthetic dates.
  assert.throws(() => states(rereviewed(), 0), /review is future-dated/)
  assert.equal(states(rereviewed(), 720)['/analytics/fixturechan'], 'replay')
  assert.equal(states(rereviewed(), 1100)['/analytics/fixturechan'], 'no replay')
  assert.equal(states(rereviewed(), 1320)['/analytics/fixturechan'], 'archived')
  for (const hours of [720, 1320]) {
    const { '/analytics/fixturechan': _a, ...others } = states(rereviewed(), hours)
    const { '/analytics/fixturechan': _b, ...before } = states(schedule(), hours)
    assert.deepEqual(others, before)
  }

  // A new eligible creator reviewed at T0+400h joins without changing anyone else's state.
  const added = () => [...schedule(), schedulePage({ kind: 'channel', login: 'newchan', streamId: '300', reviewedAt: 400, reviewEnds: 1120, replayEnds: 904 })]
  assert.throws(() => states(added(), 300), /review is future-dated/)
  for (const hours of [400, 904, 1120]) {
    const { '/analytics/newchan': fresh, ...others } = states(added(), hours)
    assert.deepEqual(others, states(schedule(), hours))
    assert.equal(fresh, hours < 904 ? 'replay' : hours < 1120 ? 'no replay' : 'archived')
  }
  const pages = validatePilot({ schemaVersion: 1, pages: added() }, { now: at(400) })
  assert.ok(sitemapWithRecaps('<urlset></urlset>', pages).includes('/analytics/newchan'))
  assert.ok(recapRedirects('# Reviewed recap pilot routes are inserted here at build time.\n', pages).includes('/analytics/newchan'))
})

test('the production manifest changes state on its own dates, whenever this test runs', () => {
  const manifest = JSON.parse(readFileSync(new URL('../content/recap-pilot.json', import.meta.url), 'utf8'))
  // Current time: the whole manifest validates now, and each page's state follows its own dates.
  const nowMs = Date.now()
  const current = validatePilot(manifest, { now: new Date(nowMs) })
  for (const page of current) {
    assert.equal(page.archived, Date.parse(page.review.expiresAt) <= nowMs, `${page.path} archived now`)
    assert.equal(Boolean(page.replay), !page.archived && page.replay?.state === 'available' && Date.parse(page.replay.expiresAt) > nowMs)
    assert.doesNotMatch(page.description, /verified replay/i)
    assert.equal(metadataForPage(page).robots, 'index,follow')
  }
  // Each page alone, at its own boundaries. No fixed calendar date, so a re-review or a new page keeps this valid.
  for (const entry of manifest.pages) {
    const one = when => validatePilot({ schemaVersion: 1, pages: [entry] }, { now: new Date(when) })[0]
    const reviewEnds = Date.parse(entry.review.expiresAt)
    const replayEnds = entry.replay?.state === 'available' ? Date.parse(entry.replay.expiresAt) : null
    const opened = Math.max(Date.parse(entry.review.reviewedAt), entry.replay?.checkedAt ? Date.parse(entry.replay.checkedAt) : 0)
    const label = one(opened).path
    if (opened < reviewEnds) {
      const first = one(opened)
      assert.equal(first.archived, false, `${label} is current when reviewed`)
      assert.equal(Boolean(first.replay), replayEnds !== null && replayEnds > opened)
      if (first.replay) assert.match(renderRecapSummary(first), /twitch\.tv\/videos\//)
    }
    if (replayEnds !== null && replayEnds > opened && replayEnds < reviewEnds) {
      assert.ok(one(replayEnds - 1).replay, `${label} replay before its check ends`)
      const lapsed = one(replayEnds)
      assert.equal(lapsed.replay, null)
      assert.equal(lapsed.archived, false)
      assert.doesNotMatch(renderRecapSummary(lapsed), /twitch\.tv\/videos\//)
    }
    if (opened < reviewEnds) assert.equal(one(reviewEnds - 1).archived, false, `${label} current until its window ends`)
    for (const when of [reviewEnds, reviewEnds + 400 * 86400e3]) {
      const archived = one(when)
      assert.equal(archived.archived, true, `${label} archived after its window`)
      assert.equal(archived.replay, null)
      assert.equal(metadataForPage(archived).robots, 'index,follow')
      const html = renderRecapSummary(archived)
      assert.match(html, /Archived snapshot/)
      assert.doesNotMatch(html, /twitch\.tv\/videos\/|See every minute/)
    }
  }
})

test('/recaps reads each page from the manifest: profiles from their sample, broadcast recaps from explicit measurements', () => {
  const { streamId, ...base } = fixture()
  const profile = { ...base, kind: 'channel', title: 'Fixture Channel stats — StreamPulse', description: 'Synthetic profile fixture.', summary: 'Synthetic profile summary.',
    startedAt: '2026-10-31T08:00:00Z', durationSeconds: 7200,
    channelSample: { streamId: '124', firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80, activityBins: Array.from({ length: 12 }, (_, index) => index === 5 ? 80 : 10) },
    moments: [{ offsetSeconds: 300, score: 40 }, { offsetSeconds: 200, score: 72, chatCount: 70, topEmotes: [{ code: 'LUL', count: 9 }] }, { offsetSeconds: 400, score: 50 }],
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' } }
  const pages = validatePilot({ schemaVersion: 1, pages: [fixture({ broadcastStats, summary: RECAP_WORDS, replay: undefined }), profile] }, { now })
  const [first, second] = recapIndex(pages)
  assert.equal(first.path, '/analytics/fixturechan')
  assert.deepEqual([first.kind, first.messages, first.peakPerMinute, first.related], ['channel', 4200, 80, '/analytics/fixturechan/123'])
  // The stream's own top three, highest score first.
  assert.deepEqual(first.moments.map(moment => moment.score), [72, 50, 40])
  assert.deepEqual(first.strip, { lengthSeconds: 7200, recordedSeconds: null, measuredFromSeconds: 60, measuredToSeconds: 60 + 70 * 60, gapsKept: true, bins: profile.channelSample.activityBins })
  assert.deepEqual(first.replay, { url: 'https://www.twitch.tv/videos/456?t=195s', vodSeconds: 195, checkedAt: '2026-10-31T17:00:00Z', shiftSeconds: -5, topEmotes: [{ code: 'LUL', count: 9 }] })
  assert.deepEqual([second.kind, second.messages, second.peakPerMinute, second.related, second.replay], ['stream', 4000, 90, '/analytics/fixturechan', undefined])
  // A partial broadcast recap kept no gap positions, so its strip says so instead of drawing one solid stretch.
  assert.equal(second.strip.gapsKept, false)
  assert.throws(() => validatePilot({ schemaVersion: 1, pages: [{ ...profile, broadcastStats }] }, { now }), /conflicting broadcast measurements/)
  const index = overrides => recapIndex(validatePilot({ schemaVersion: 1, pages: [fixture(overrides)] }, { now }))
  assert.throws(() => index({ summary: RECAP_WORDS }), /needs broadcastStats/)
  assert.throws(() => index({ broadcastStats: { messages: 9000, peakPerMinute: 90 } }), /figures disagree/)
  assert.throws(() => index({ broadcastStats: { messages: 100, peakPerMinute: 1.5 } }), /integer/)
  const [peakFirst] = index({ summary: 'Chat peaked at 90 messages in one minute. There were 1,200 chat messages.',
    broadcastStats: { messages: 1200, peakPerMinute: 90 } })
  assert.deepEqual([peakFirst.messages, peakFirst.peakPerMinute], [1200, 90])
})

test('the production manifest gives /recaps every figure it shows', () => {
  const pages = validatePilot(JSON.parse(readFileSync(new URL('../content/recap-pilot.json', import.meta.url), 'utf8')), { now: new Date() })
  const index = recapIndex(pages)
  assert.equal(index.length, pages.length)
  for (const entry of index) {
    assert.ok(entry.messages > 0 && entry.peakPerMinute > 0 && entry.peakPerMinute <= entry.messages, entry.path)
    assert.equal(entry.moments.length, 3, entry.path)
  }
  // The directory reads structured figures, so a wording edit cannot change them; this keeps the two
  // from drifting apart: each broadcast's own reviewed words still state the figures /recaps shows,
  // and no field states a different total or peak.
  for (const page of pages.filter(page => page.broadcastStats)) {
    const { messages, peakPerMinute } = page.broadcastStats
    const stated = { totals: [], peaks: [] }
    for (const field of ['description', 'summary']) {
      const claims = chatClaims(page[field])
      assert.deepEqual(claims.totals.filter(total => total !== messages), [], `${page.path}: ${field} states another message total`)
      assert.deepEqual(claims.peaks.filter(peak => peak !== peakPerMinute), [], `${page.path}: ${field} states another busiest minute`)
      stated.totals.push(...claims.totals)
      stated.peaks.push(...claims.peaks)
    }
    assert.ok(stated.totals.length > 0, `${page.path}: reviewed words do not state the message total`)
    assert.ok(stated.peaks.length > 0, `${page.path}: reviewed words do not state the busiest minute`)
  }
})

// Whole claims, so "1,703" never passes for 703 and a moment's own minute count is not read as a total.
const TOTAL_CLAIMS = [/StreamPulse counted ([\d,]+) (?:chat )?messages/g, /: ([\d,]+) messages,/g]
const PEAK_CLAIMS = [/peak(?:ed)? (?:of|at) ([\d,]+) (?:messages )?(?:a|in one) minute/g, /\b([\d,]+)-message peak/g, /chat peak of ([\d,]+) messages/g]
function chatClaims(words) {
  const read = patterns => patterns.flatMap(pattern => [...words.matchAll(pattern)].map(match => Number(match[1].replaceAll(',', ''))))
  return { totals: read(TOTAL_CLAIMS), peaks: read(PEAK_CLAIMS) }
}

test('the recap claim reader takes whole figures and sees a conflicting claim', () => {
  assert.deepEqual(chatClaims(RECAP_WORDS), { totals: [4000], peaks: [90] })
  assert.deepEqual(chatClaims('Chat stats: 101,856 messages, a peak of 1,703 a minute, a 1,284-message peak minute.'),
    { totals: [101856], peaks: [1703, 1284] })
  assert.deepEqual(chatClaims('That minute had 511 messages, the minute after the measured chat peak of 1,284 messages.'),
    { totals: [], peaks: [1284] })
})

test('a /recaps cover is an emote its top minute used, with the picture we checked for it', () => {
  const page = fixture({ broadcastStats: { messages: 4000, peakPerMinute: 90 }, summary: RECAP_WORDS })
  page.moments = page.moments.map((moment, index) => index ? moment : { ...moment, score: 99, topEmotes: [{ code: 'TopMinute', count: 9 }] })
  const pictured = pictures => recapIndex(validatePilot({ schemaVersion: 1, pages: [page] }, { now }), pictures)[0]
  assert.equal(pictured({}).cover, undefined)
  const url = 'https://cdn.7tv.app/emote/01FIXTURE/4x.webp'
  assert.deepEqual(pictured({ emotes: { fixturechan: { TopMinute: url } } }).cover, { code: 'TopMinute', imageUrl: url, of: 'minute' })
  // Another channel's picture is never borrowed: two channels can use one code for different emotes.
  assert.equal(pictured({ emotes: { someoneelse: { TopMinute: url } } }).cover, undefined)
})

test('a recap card shows the stream only while there is a recording to take it from', () => {
  const top = { sheet: 'https://example.cloudfront.net/a_1/storyboards/456-high-0.jpg', tile: 7 }
  const card = (overrides, pictures) => recapIndex(validatePilot({ schemaVersion: 1, pages: [fixture({ broadcastStats, summary: RECAP_WORDS, ...overrides })] }, { now }), pictures)[0]
  const offset = card({}, {}).moments[0].offsetSeconds
  const frames = { 456: { [offset]: top } }
  assert.deepEqual(card({}, { frames }).frame, top)
  // No checked replay: nothing to show, unless the stream's own recording is named. That adds a picture, never a link.
  assert.equal(card({ replay: undefined }, { frames }).frame, undefined)
  const named = card({ replay: undefined }, { frames, recordings: { [fixture().streamId]: '456' } })
  assert.deepEqual([named.frame, named.replay], [top, undefined])
  assert.equal(card({}, {}).frame, undefined)
})

test('every recording named for a card belongs to a recap that shows it', () => {
  const pictures = readRecapPictures(fileURLToPath(new URL('..', import.meta.url)))
  const pages = validatePilot(JSON.parse(readFileSync(new URL('../content/recap-pilot.json', import.meta.url), 'utf8')), { now: new Date() })
  const index = recapIndex(pages, pictures)
  for (const vodId of Object.values(pictures.recordings)) assert.ok(index.some(entry => entry.frame?.sheet.includes(`/${vodId}-`)), vodId)
})

test('every kept emote picture is the emote service\'s own', () => {
  const pictures = readRecapPictures(fileURLToPath(new URL('..', import.meta.url)))
  assert.ok(Object.keys(pictures.emotes).length && Object.keys(pictures.faces).length)
  // Every moment we can play has its picture, so a recap with a replay never opens on an empty stage.
  const manifest = JSON.parse(readFileSync(new URL('../content/recap-pilot.json', import.meta.url), 'utf8'))
  for (const page of manifest.pages.filter(page => page.replay?.state === 'available')) {
    for (const moment of [...page.moments].sort((a, b) => b.score - a.score).slice(0, 3)) {
      assert.ok(pictures.frames[page.replay.vodId]?.[moment.offsetSeconds], `${page.login} at ${moment.offsetSeconds}`)
    }
  }
})

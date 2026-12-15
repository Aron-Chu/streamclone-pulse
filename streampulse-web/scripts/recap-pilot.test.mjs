import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { preparePilot, readBuildPilot, validatePilot, metadataForPage, writeRuntimeManifests, renderRecapSummary, renderRecapDocument, recapStructuredData, recapRedirects, sitemapWithRecaps, replayUrl, recapHeading, otherRecaps } from './recap-pilot.mjs'

import { fixture } from './fixtures/recap-pilot.mjs'
const now = new Date('2026-10-31T18:00:00Z')

function validate(page) { return validatePilot({ schemaVersion: 1, pages: [page] }, { now })[0] }

test('a reviewed channel sample links its measured broadcast and respects the window and review dates', () => {
  const { streamId, ...base } = fixture()
  const sample = { streamId, firstMinuteOffsetSeconds: 60, messages: 4200, peakPerMinute: 80 }
  const input = { ...base, kind: 'channel', channelSample: sample,
    review: { ...base.review, sourceUrl: 'https://api.streampulse.stream/v1/portal/analytics/channels/fixturechan/live' } }
  const page = validate(input)
  assert.equal(page.path, '/analytics/fixturechan')
  assert.match(renderRecapSummary(page), /href="\/analytics\/fixturechan\/123"/)
  assert.match(renderRecapSummary(page), /4,200/)
  assert.match(renderRecapSummary(page), /12:01 to 14:00 UTC/)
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
  assert.doesNotMatch(renderRecapSummary(archived), /Explore this broadcast/)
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
  assert.match(html, /<\/h1><p class="muted recap-archived">Archived snapshot · Reviewed <time datetime="[^"]+">[A-Z][a-z]{2} \d{1,2}, \d{4}<\/time><\/p>/)
  assert.doesNotMatch(html, /twitch\.tv\/videos|This summary is a reviewed snapshot/)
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
    assert.equal(manifest('reviewed-channel-stats')[canonicalPath], renderRecapSummary(pages[0], pages))
    assert.ok(recapRedirects(redirectMarker, pages).includes(canonicalPath))
    assert.ok(sitemapWithRecaps('<urlset></urlset>', pages).includes(canonicalPath))
    assert.deepEqual(readBuildPilot(dir), pages)

    preparePilot(dir, { now: atExpiry, build: true })
    const nextBuild = readBuildPilot(dir)
    assert.deepEqual(nextBuild.map(entry => [entry.path, entry.archived]), [[canonicalPath, true]])
    assert.equal(manifest('recap-page-list')[0].path, canonicalPath)
    assert.equal(manifest('reviewed-channel-stats')[canonicalPath], renderRecapSummary(nextBuild[0], nextBuild))
    assert.match(manifest('reviewed-channel-stats')[canonicalPath], /Archived snapshot/)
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
  assert.match(renderRecapSummary(expired), /No verified Twitch replay is currently available for this stream, so the times above have no replay links\./)
  assert.doesNotMatch(renderRecapSummary(expired), /twitch.tv\/videos/)
})

test('writes coverage, reaction rows and counts in plain words for readers', () => {
  const page = validate(fixture({
    moments: [{ offsetSeconds: 2979, score: 61, chatCount: 1679, emoteCount: 862 }, { offsetSeconds: 1159, score: 46, chatCount: 1 }, { offsetSeconds: 300, score: 9 }],
    topEmotes: [{ code: 'KEKW', count: 3602 }, { code: 'hasL', count: 1 }],
  }))
  const html = renderRecapSummary(page)
  // The coverage state is in the description's words, never printed as a raw label.
  assert.doesNotMatch(html, /<h2>Coverage<\/h2><p>(partial|complete):/)
  assert.match(html, new RegExp(`<h2>Coverage</h2><p>${page.coverage.description.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</p>`))
  assert.doesNotMatch(html, /reaction recorded|watch the reaction|— score /)
  // A row with a verified replay links its time; the others show the time alone.
  assert.match(html, /<li id="moment-2979">(<a [^>]*>Watch 0:49:39 on Twitch<\/a>|0:49:39) — 1,679 chat messages and 862 emote uses in that minute\. Reaction score 61 of 100\.<\/li>/)
  assert.match(html, /<li id="moment-1159">(<a [^>]*>Watch 0:19:19 on Twitch<\/a>|0:19:19) — 1 chat message in that minute\. Reaction score 46 of 100\.<\/li>/)
  assert.match(html, /<li id="moment-300">(<a [^>]*>Watch 0:05:00 on Twitch<\/a>|0:05:00) — Reaction score 9 of 100\.<\/li>/)
  assert.match(html, /<li>KEKW: 3,602 uses<\/li><li>hasL: 1 use<\/li>/)
  // The page data names each reaction by its counts, never by a bare score.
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
  assert.match(html, /<nav[^>]*aria-label="Breadcrumb"><a href="\/">Home<\/a>.*<a href="\/recaps">Recaps<\/a>.*<span aria-current="page">Fixture Channel reaction recap<\/span><\/nav><h1>/)
  // This channel's other recap comes first, then other channels; never the page itself.
  assert.deepEqual(otherRecaps(page, [page, otherChannel, sameChannel]).map(other => other.path), ['/analytics/fixturechan/124', '/analytics/otherchan/125'])
  assert.match(html, /<h2>More recaps<\/h2><ul><li><a href="\/analytics\/fixturechan\/124">Fixture Channel second recap<\/a><\/li><li><a href="\/analytics\/otherchan\/125">Other recap<\/a><\/li><\/ul>/)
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
    writeRuntimeManifests(dir, [validate(fixture())])
    const entries = JSON.parse(readFileSync(join(dir, 'src/generated/recap-page-paths.json'), 'utf8'))
    assert.deepEqual(entries, [{ path: '/analytics/fixturechan/123', category: 'stream_recap' }])
    const list = JSON.parse(readFileSync(join(dir, 'src/generated/recap-page-list.json'), 'utf8'))
    assert.deepEqual(list, [{ path: '/analytics/fixturechan/123', heading: 'Fixture Channel reaction recap', description: 'A deliberately synthetic aggregate fixture for the recap tests.' }])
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
  assert.match(html, /Stream started <time datetime="2026-10-30T23:30:00Z">Oct 30, 2026<\/time>\./)
  assert.match(html, /Reviewed <time datetime="[^"]+">[A-Z][a-z]{2} \d{1,2}, \d{4}<\/time>\./)
  // No raw ISO stamp is left in the text a reader sees.
  assert.doesNotMatch(html.replace(/datetime="[^"]*"/g, ''), /\d{4}-\d{2}-\d{2}T/)
})

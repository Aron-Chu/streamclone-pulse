import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSnapshot, run, snapshotRows } from './check-data-snapshot.mjs'
import { demoEmote, demoFile, demoRanking, demoTimes } from './fixtures/data-pages-demo.mjs'
import { DEMO_CHANNELS, demoPage } from './fixtures/usual-demo.mjs'

const now = new Date('2026-12-25T15:00:00Z')
const NOW = now.toISOString()
const data = uses => demoFile([demoRanking(uses), demoTimes()], false)

function folders(callback) {
  const root = mkdtempSync(join(tmpdir(), 'snapshot-'))
  const folder = (name, pages, uses) => {
    mkdirSync(join(root, name))
    writeFileSync(join(root, name, 'streamers.json'), JSON.stringify({ schemaVersion: 1, pages }))
    writeFileSync(join(root, name, 'data-pages.json'), JSON.stringify(data(uses)))
    return join(root, name)
  }
  try { callback(folder, root) } finally { rmSync(root, { recursive: true, force: true }) }
}
const demo = at => DEMO_CHANNELS.map(channel => demoPage(channel, at))
const quiet = () => {}

test('it says which rows are the same, changed, new, gone and expired', () => folders((folder) => {
  const [maple, briar, juno] = demo(now)
  const old = folder('old', [demoPage(DEMO_CHANNELS[0], new Date(now.getTime() - 86_400_000)), briar], 500)
  const fresh = folder('new', [maple, juno], 600)
  const state = rows => Object.fromEntries(rows.map(row => [row.page, row.state]))
  assert.deepEqual(state(run(['--snapshot', fresh, '--previous', old, '--now', NOW], quiet)), { '/analytics/maplepixel': 'changed', '/analytics/junodrift': 'new', '/emotes': 'changed', '/stream-times': 'same', '/analytics/briarfoxtv': 'gone' })
  assert.deepEqual(state(run(['--snapshot', fresh, '--previous', fresh, '--now', NOW], quiet)), { '/analytics/maplepixel': 'same', '/analytics/junodrift': 'same', '/emotes': 'same', '/stream-times': 'same' })
  // The same file, read after New Year: its start times have run out.
  assert.equal(state(run(['--snapshot', fresh, '--now', '2027-01-20T12:00:00Z'], quiet))['/analytics/maplepixel'], 'expired')
  assert.equal(state(run(['--snapshot', fresh, '--now', '2027-01-20T12:00:00Z'], quiet))['/stream-times'], 'expired')
}))

test('any change shows, even one no summary line mentions, and only the review date does not', () => {
  const file = () => demoFile([demoEmote('LUL', 1), demoTimes()], false)
  const compare = (change, at = now) => { const next = file(); change(next); return snapshotRows(checkSnapshot([{ schemaVersion: 1, pages: [] }, next], at), checkSnapshot([{ schemaVersion: 1, pages: [] }, file()], at)) }
  const only = (rows, page) => rows.find(row => row.page === page)
  const days = only(compare(next => { next.pages[0].days[0]--; next.pages[0].days[1]++ }), '/emotes/lul')
  assert.deepEqual([days.state, days.changes], ['changed', ['changed: days']])
  assert.deepEqual(only(compare(next => { next.pages[1].hours[3] = 3 }), '/stream-times').changes, ['changed: hours'])
  assert.deepEqual(compare(next => { next.review.reviewedAt = '2026-12-25T10:00:00Z' }).map(row => row.state), ['same', 'same'])
  // Fifteen days on, a page that did not change has aged: expired, not changed.
  assert.equal(only(compare(() => {}, new Date('2027-01-06T12:00:00Z')), '/stream-times').state, 'expired')
})

test('it copies only a snapshot that passes, never into content/, and approves nothing', () => folders((folder, root) => {
  const good = folder('good', demo(now), 500), out = join(root, 'drafts'), lines = []
  run(['--snapshot', good, '--now', NOW, '--out', out], line => lines.push(line))
  assert.ok(existsSync(join(out, 'streamers.json')) && existsSync(join(out, 'data-pages.json')))
  assert.match(lines.join('\n'), /0 of 3 streamer pages; the other pages: no/)
  assert.throws(() => run(['--snapshot', good, '--now', NOW, '--out', fileURLToPath(new URL('../content', import.meta.url))], quiet), /may not be content/)
  const [maple] = demo(now)
  const bad = folder('bad', [{ ...maple, usual: { ...maple.usual, streams: maple.usual.streams.slice(-3) } }], 500), refused = join(root, 'refused')
  assert.throws(() => run(['--snapshot', bad, '--now', NOW, '--out', refused], quiet), /usual needs 10 ended streams/)
  assert.equal(existsSync(refused), false)
}))

test('it refuses a missing or broken file and unknown options', () => folders((folder, root) => {
  const good = folder('good', demo(now), 500)
  writeFileSync(join(good, 'data-pages.json'), '{ not json')
  assert.throws(() => run(['--snapshot', good, '--now', NOW], quiet), /not valid JSON/)
  assert.throws(() => run(['--snapshot', join(root, 'nowhere')], quiet), /is missing/)
  assert.throws(() => run([], quiet), /--snapshot/)
  assert.throws(() => run(['--publish', 'yes'], quiet), /unknown or empty option/)
}))

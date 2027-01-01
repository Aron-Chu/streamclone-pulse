/**
 * Checks a snapshot of measured pages a person hands it, before anybody builds with it, and says what moved since
 * the snapshot before. It reads only the files named on the command line: no network, no approval, no schedule.
 *
 *   node scripts/check-data-snapshot.mjs --snapshot <folder> [--previous <folder>] [--now 2027-01-06T12:00:00Z] [--out <folder>]
 *
 * A folder holds streamers.json (content/recap-pilot.json's shape) and data-pages.json. `--out` copies the two files
 * there once both pass, for a local draft build; it refuses this repo's content/ folder, which holds what is live.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { validateDataPages } from './data-pages.mjs'
import { validatePilot } from './recap-pilot.mjs'
import { clockWords } from './usual-times.mjs'

export const FILES = ['streamers.json', 'data-pages.json']
const CONTENT = fileURLToPath(new URL('../content', import.meta.url))
const stop = message => { throw new Error(`Snapshot: ${message}`) }

function readFolder(folder) {
  return FILES.map(name => {
    const path = join(folder, name)
    if (!existsSync(path)) stop(`${path} is missing`)
    try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return stop(`${path} is not valid JSON`) }
  })
}

/** Both files through the same gates a build uses, as drafts: an unapproved snapshot stays unapproved. */
export function checkSnapshot([streamers, data], now) {
  const channels = validatePilot(streamers, { now, localOnlyFrom: 0 })
  const pages = validateDataPages(data, { now, local: true })
  return { channels, pages, approved: { streamers: streamers.pages.filter(page => page.review?.approved === true).length, pages: data.review?.approved === true } }
}

/** What the page works out from its streams (scripts/usual-times.mjs). */
const facts = page => page.usual?.facts
const start = usual => !usual ? 'no pattern' : !usual.fresh ? 'expired' : usual.steady ? `${clockWords(usual.usualMinute)}, ${usual.within} of ${usual.total}` : 'no steady start'

/** What one page holds, without who has checked it and without what was worked out from the date it is read on. */
function content(page) {
  const { reviewedAt, localOnly, review, revision, facts: _, usual, rows, ...rest } = page
  return { ...rest, ...(usual ? { usual: { ...usual, facts: undefined } } : {}), ...(rows ? { rows: page.kind === 'times' ? rows.map(({ fresh, ...row }) => row) : rows } : {}) }
}
/** The names of the parts that differ, so nothing that changed can read as "same". */
export function changedParts(old, page) {
  const [a, b] = [content(old), content(page)]
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
}

/** One line per page: its state now, and what is different from the snapshot before. */
export function snapshotRows(current, previous) {
  const before = new Map(previous ? [...previous.channels.map(page => [page.login, page]), ...previous.pages.map(page => [page.path, page])] : [])
  const rows = [
    ...current.channels.map(page => {
      const old = before.get(page.login), changes = []
      if (old) {
        if (start(facts(old)) !== start(facts(page))) changes.push(`start: ${start(facts(old))} → ${start(facts(page))}`)
        if (old.startedAt !== page.startedAt) changes.push(`last stream: ${old.startedAt.slice(0, 10)} → ${page.startedAt.slice(0, 10)}`)
        if (facts(old)?.rate !== facts(page)?.rate) changes.push(`messages a minute: ${facts(old)?.rate} → ${facts(page)?.rate}`)
        const parts = changedParts(old, page)
        if (parts.length) changes.push(`changed: ${parts.join(', ')}`)
      }
      return { page: `/analytics/${page.login}`, start: start(facts(page)), until: facts(page)?.freshUntil?.slice(0, 16) ?? '', state: facts(page) && !facts(page).fresh ? 'expired' : old ? (changes.length ? 'changed' : 'same') : previous ? 'new' : 'current', changes }
    }),
    ...current.pages.map(page => {
      const old = before.get(page.path)
      const parts = old ? changedParts(old, page) : []
      const expired = page.kind === 'times' && !page.rows.some(row => row.fresh)
      return { page: page.path, start: '', until: '', state: expired ? 'expired' : old ? (parts.length ? 'changed' : 'same') : previous ? 'new' : 'current',
        changes: [...(old && old.period !== page.period ? [`period: ${old.period} → ${page.period}`] : []), ...(parts.length ? [`changed: ${parts.join(', ')}`] : [])] }
    }),
  ]
  const here = new Set([...current.channels.map(page => page.login), ...current.pages.map(page => page.path)])
  return [...rows, ...[...before.keys()].filter(key => !here.has(key)).map(key => ({ page: key.startsWith('/') ? key : `/analytics/${key}`, start: '', until: '', state: 'gone', changes: [] }))]
}

export function run(args, log = console.log) {
  const known = ['--snapshot', '--previous', '--now', '--out'], given = {}
  for (let index = 0; index < args.length; index += 2) {
    if (!known.includes(args[index]) || !args[index + 1]) stop(`unknown or empty option ${args[index]}; use ${known.join(', ')}`)
    given[args[index].slice(2)] = args[index + 1]
  }
  if (!given.snapshot) stop('name the reviewed folder with --snapshot')
  const now = given.now ? new Date(given.now) : new Date()
  if (Number.isNaN(now.getTime())) stop('--now must be a date')
  const out = given.out && resolve(given.out)
  if (out) {
    const inside = relative(CONTENT, out)
    if (!inside.startsWith('..') && resolve(inside) !== inside) stop('--out may not be content/: a person moves approved pages there by hand')
  }
  const current = checkSnapshot(readFolder(given.snapshot), now)
  // The old snapshot is read on the same day, so a row that only aged shows as expired, not as changed data.
  const previous = given.previous ? checkSnapshot(readFolder(given.previous), now) : null
  const rows = snapshotRows(current, previous)
  for (const row of rows) log([row.state.padEnd(8), row.page.padEnd(30), row.start.padEnd(22), row.until && `current until ${row.until}Z`, row.changes.join('; ')].filter(Boolean).join('  ').trimEnd())
  const many = state => rows.filter(row => row.state === state).length
  log(`\nChecked for ${now.toISOString()}. ${rows.length} pages: ${['current', 'new', 'changed', 'same', 'expired', 'gone'].filter(many).map(state => `${many(state)} ${state}`).join(', ')}.`)
  log(`Approved by a person: ${current.approved.streamers} of ${current.channels.length} streamer pages; the other pages: ${current.approved.pages ? 'yes' : 'no'}. This command never changes that.`)
  if (out) {
    mkdirSync(out, { recursive: true })
    for (const name of FILES) copyFileSync(join(given.snapshot, name), join(out, name))
    log(`Copied to ${out} for a local draft build.`)
  }
  return rows
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { run(process.argv.slice(2)) } catch (error) { console.error(error.message); process.exitCode = 1 }
}

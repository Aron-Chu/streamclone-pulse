/**
 * The last look at a build before it is uploaded. Prerendering is the last step that writes to dist, so it records a
 * digest of every file and of the generated records they were built from. Anything added, changed or removed after
 * that, or built from records that have since changed, stops the upload, whatever the page says about itself.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { dataPageStructuredData, filesUnder, isDocument, readDataPages } from './data-pages.mjs'
import { STATIC_FILES } from './public-page-list.mjs'
import { readRecapPictures, recapFile, renderRecapSummary } from './recap-pilot.mjs'

const RECORD = '.vite/pages.json'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const some = files => `${files.slice(0, 5).join(', ')}${files.length > 5 ? ` and ${files.length - 5} more` : ''}`

/** Every file under a folder with its digest. Source maps are deleted before the upload, so they are left out. */
function digests(folder) {
  return Object.fromEntries(filesUnder(folder).map(file => [relative(folder, file).replaceAll('\\', '/'), file])
    .filter(([name]) => name !== RECORD && !name.endsWith('.map')).sort(([a], [b]) => a < b ? -1 : 1)
    .map(([name, file]) => [name, digest(readFileSync(file))]))
}
const sourceDigest = root => digest(JSON.stringify(digests(join(root, 'src', 'generated'))))

/**
 * What public/ may hold. Vite copies that folder into dist as it stands, git-ignored files included, so a saved
 * record left there would be published without anyone approving it. A new public file has to be named here.
 */
const PUBLIC_FILES = new Set(['.well-known/security.txt', '_headers', '_redirects', '_routes.json', '_worker.js', 'apple-touch-icon.png', 'brand-peak.svg', 'favicon.ico', 'favicon.svg', 'og-default.png', 'robots.txt', 'sitemap.xml',
  'samples/snip.svg', 'samples/tiltup/fonts/Archivo-OFL.txt', 'samples/tiltup/media/NOTICE.txt'])
const PUBLIC_MEDIA = /^samples\/tiltup\/(?:fonts\/[\w-]+\.woff2|media\/[\w-]+\.mp4|stills\/[\w-]+\.webp)$/
/** The data files a build writes for itself. Every other one is a record nobody approved. */
const BUILD_DATA = new Set(['_routes.json', 'page-files.json', 'public-entry-budget.json', '.vite/manifest.json', RECORD])
const MEDIA = /\.(?:avif|gif|ico|jpe?g|mp4|png|webm|webp|woff2?)$/i

function isData(name, file) {
  if (/\.(?:csv|json[l5]?|ndjson|tsv)$/i.test(name)) return true
  if (MEDIA.test(name)) return false
  const text = readFileSync(file, 'utf8').trim()
  if (!/^[[{]/.test(text)) return false
  try { JSON.parse(text); return true } catch { return false }
}
/** Files copied from public/ that nobody named, and data in dist that the build did not write. */
export function unapprovedCopies(root) {
  const named = folder => filesUnder(folder).map(file => [relative(folder, file).replaceAll('\\', '/'), file])
  const strangers = named(join(root, 'public')).map(([name]) => name).filter(name => !PUBLIC_FILES.has(name) && !PUBLIC_MEDIA.test(name)).sort()
  const records = named(join(root, 'dist')).filter(([name, file]) => !name.endsWith('.map') && !BUILD_DATA.has(name) && isData(name, file)).map(([name]) => name).sort()
  return [
    ...(strangers.length ? [`public holds files no page asked for: ${some(strangers)}. Move them out of public, or name them in scripts/published-pages.mjs`] : []),
    ...(records.length ? [`dist holds data nobody approved: ${some(records)}. Delete dist and build again without it`] : []),
  ]
}

/** Call once, after the last write to dist. Refuses a build that copied something nobody approved. */
export function recordBuild(root) {
  const dist = join(root, 'dist')
  const copies = unapprovedCopies(root)
  if (copies.length) throw new Error(copies.join('\n'))
  writeFileSync(join(dist, RECORD), `${JSON.stringify({ source: sourceDigest(root), files: digests(dist) })}\n`)
}

/** Files in dist that no longer match what was built, and pages that don't say what their record says. */
export function builtPageBlockers(root, { recaps = [], emotePages = {} } = {}) {
  const dist = join(root, 'dist')
  const recordFile = join(dist, RECORD)
  if (!existsSync(recordFile)) return [`dist has no record of its build (${RECORD}). Delete dist and build again`]
  const record = JSON.parse(readFileSync(recordFile, 'utf8'))
  const now = digests(dist)
  const blockers = unapprovedCopies(root)
  const report = (words, names) => { if (names.length) blockers.push(`${words}: ${some(names)}. Delete dist and build again`) }
  report('dist holds files the build did not write', Object.keys(now).filter(name => !(name in record.files)))
  report('dist has lost files the build wrote', Object.keys(record.files).filter(name => !(name in now)))
  report('dist holds files changed since the build', Object.keys(now).filter(name => name in record.files && record.files[name] !== now[name]))
  if (record.source !== sourceDigest(root)) blockers.push('src/generated changed after dist was built from it. Delete dist and build again')
  const html = name => existsSync(join(dist, name)) ? readFileSync(join(dist, name), 'utf8') : ''
  for (const page of readDataPages(root)) {
    const name = `${page.path.slice(1)}.html`
    if (!html(name).includes(structuredDataTag(page))) blockers.push(`dist/${name} does not carry its approved structured data`)
  }
  const pictures = readRecapPictures(root)
  for (const page of recaps) {
    if (!html(recapFile(page)).includes(renderRecapSummary(page, recaps, emotePages, pictures))) blockers.push(`dist/${recapFile(page)} does not show its approved summary`)
  }
  return blockers
}
export const structuredDataTag = page => `<script type="application/ld+json">${JSON.stringify(dataPageStructuredData(page)).replaceAll('<', '\\u003c')}</script>`

/** Documents at an address nothing in this build owns. */
export function strayDocuments(root, known) {
  const dist = join(root, 'dist')
  return Object.keys(digests(dist)).filter(name => isDocument(name) && !STATIC_FILES.has(name) && !known.has(name))
}

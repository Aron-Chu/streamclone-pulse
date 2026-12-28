import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { emotePagePaths, LOCAL_DATA_PAGES_ENV, prepareDataPages } from './data-pages.mjs'
import { prepareEmoteSnapshot } from './emote-snapshot.mjs'
import { LOCAL_EXTRA_ENV, preparePilot } from './recap-pilot.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const snapshot = prepareEmoteSnapshot(root)
const dataPages = prepareDataPages(root)
const pages = preparePilot(root, { build: process.argv[2] === '--build', emotePages: emotePagePaths(dataPages) })
const local = pages.filter(page => page.localOnly)
console.log(`recap-pilot: ${pages.length - local.length} manually reviewed pages; unapproved pages remain noindex`)
if (local.length) console.warn(`recap-pilot: LOCAL DEMO BUILD (${LOCAL_EXTRA_ENV}), never to be deployed: ${local.map(page => page.path).join(', ')}`)
console.log(`emote-snapshot: ${snapshot ? `${snapshot.emotes.length} emotes counted ${snapshot.takenAt}${snapshot.localOnly ? ' (LOCAL DEMO, never to be deployed)' : ''}` : 'none fresh enough to show'}`)
console.log(`data-pages: ${dataPages.length ? `${dataPages.length} pages${dataPages[0].localOnly ? ` (LOCAL DRAFTS, ${LOCAL_DATA_PAGES_ENV}, never to be deployed)` : ''}` : 'none'}`)

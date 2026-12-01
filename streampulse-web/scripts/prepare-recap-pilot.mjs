import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preparePilot } from './recap-pilot.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pages = preparePilot(root, { build: process.argv[2] === '--build' })
console.log(`recap-pilot: ${pages.length} manually reviewed pages; unapproved pages remain noindex`)

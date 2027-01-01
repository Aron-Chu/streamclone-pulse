import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The Hub's first script as it ships: scripts/hub-early.js without its opening comment, named by its content. */
export function hubEarlyAsset(webRoot) {
  const code = readFileSync(join(webRoot, 'scripts', 'hub-early.js'), 'utf8').replace(/^\/\*[\s\S]*?\*\/\s*/, '')
  return { name: `hub-early-${createHash('sha256').update(code).digest('hex').slice(0, 8)}.js`, code }
}

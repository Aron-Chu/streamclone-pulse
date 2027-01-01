import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { stageExtensionAttribution } from '../scripts/stage-extension-attribution.mjs'

it('ships the installed React, React DOM and Scheduler licenses with the extension', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pulse-notices-'))
  const read = (file: string) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim()
  try {
    stageExtensionAttribution(dir)
    const notices = read(join(dir, 'third-party-notices.txt'))
    for (const name of ['react', 'react-dom', 'scheduler']) {
      expect(notices, name).toContain(read(join('node_modules', name, 'LICENSE')))
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

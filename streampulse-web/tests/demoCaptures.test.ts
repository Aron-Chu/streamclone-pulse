import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import manifest from '../../manifest.json'
import captures from '../src/demo/pictures/captures.json'

// Captured with the CWS package on the synthetic store VOD fixture, IRL, 1:37:00.
// Refresh both surfaces together. Check the row, Jump target and result before recording hashes.
it('shows the manifest version on both the home and Hub demos', () => {
  expect(captures.version, 'Retake the extension panel pictures for this release').toBe(manifest.version)
  for (const [file, expected] of Object.entries(captures.sha256)) {
    const bytes = readFileSync(resolve('src/demo/pictures', file))
    expect(createHash('sha256').update(bytes).digest('hex'), file).toBe(expected)
  }
})

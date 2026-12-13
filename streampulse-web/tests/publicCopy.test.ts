import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

const root = resolve(__dirname, '../..')
const internalTerms = /\b(?:IRC|collectors?)\b|\b(?:tracking|tracked|live) pool\b|\btop[ -]?\d+ live channels\b/i

it('keeps the public guides and viewer copy in plain language', () => {
  const files = readdirSync(root).filter(name => /^(README.*|CONTRIBUTING)\.md$/.test(name))
  const hits: string[] = []
  for (const dir of ['docs', 'streampulse-web/src', 'packages/analytics-console/src']) {
    for (const path of readdirSync(resolve(root, dir), { recursive: true, encoding: 'utf8' })) {
      if (/\.(md|tsx?)$/.test(path) && !path.includes('.test.')) files.push(`${dir}/${path}`)
    }
  }
  for (const file of files) {
    const lines = readFileSync(resolve(root, file), 'utf8').split('\n')
    lines.forEach((line, index) => {
      if (!file.endsWith('.md') && (/^\s*(?:\/\/|\/\*|\*|\{\/\*)/.test(line) || line.includes('.startsWith('))) return
      if (internalTerms.test(line.replace(/'irc'/g, ''))) hits.push(`${file}:${index + 1}`)
    })
  }
  expect(hits).toEqual([])
})

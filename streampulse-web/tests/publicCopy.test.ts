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

// The backend is private: public guides and agent notes name what it does, not its files.
const backendPaths = /\binternal\/[a-z0-9_]+(?:\/|\.go\b)|\b[a-z0-9_]+\.go\b|\b(?:0000\d{2}|1000\d{2})_[a-z]|\bmigrations? \d{5,6}\b/i

it('keeps private backend file and migration names out of the public guides', () => {
  const files = readdirSync(root).filter(name => /\.md$/.test(name))
  for (const dir of ['docs', '.cursor']) {
    for (const path of readdirSync(resolve(root, dir), { recursive: true, encoding: 'utf8' })) {
      if (/\.mdc?$/.test(path)) files.push(`${dir}/${path}`)
    }
  }
  const hits = files.flatMap(file =>
    readFileSync(resolve(root, file), 'utf8')
      .split('\n')
      .flatMap((line, index) => (backendPaths.test(line) ? [`${file}:${index + 1}`] : [])),
  )
  expect(hits).toEqual([])
})

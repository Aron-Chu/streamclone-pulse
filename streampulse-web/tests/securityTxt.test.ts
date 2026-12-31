import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

it('publishes a current security.txt that sends reports to the private form in SECURITY.md', () => {
  const root = resolve(__dirname, '../..')
  const fields = Object.fromEntries(
    readFileSync(resolve(root, 'streampulse-web/public/.well-known/security.txt'), 'utf8')
      .split(/\r?\n/).filter(line => line && !line.startsWith('#'))
      .map(line => { const at = line.indexOf(': '); return [line.slice(0, at), line.slice(at + 2)] }),
  )
  const repository = 'https://github.com/Aron-Chu/streamclone-pulse'
  expect(fields.Contact).toBe(`${repository}/security/advisories/new`)
  expect(fields.Policy).toBe(`${repository}/blob/master/SECURITY.md`)
  expect(existsSync(resolve(root, 'SECURITY.md'))).toBe(true)
  expect(fields.Canonical).toBe('https://streampulse.stream/.well-known/security.txt')
  // RFC 9116: a past date tells people to ignore the file, and it should be under a year ahead.
  const ahead = Date.parse(fields.Expires) - Date.now()
  expect(ahead, 'renew Expires in security.txt').toBeGreaterThan(0)
  expect(ahead).toBeLessThan(365 * 24 * 60 * 60 * 1000)
})

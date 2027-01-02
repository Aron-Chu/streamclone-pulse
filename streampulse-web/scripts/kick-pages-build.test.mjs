import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { KICK_PAGE_RULES, kickPageRedirects, kickPagesOn } from './kick-pages-build.mjs'

const source = readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8')

test('the Kick pages are off unless the build says on or 1', () => {
  for (const value of [undefined, '', 'true', 'ON', '0', 'off']) assert.equal(kickPagesOn({ VITE_PUBLIC_KICK_PAGES: value }), false)
  for (const value of ['on', '1']) assert.equal(kickPagesOn({ VITE_PUBLIC_KICK_PAGES: value }), true)
})

test('only a build with the Kick pages serves their addresses', () => {
  assert.equal(kickPageRedirects(source, false), source)
  assert.doesNotMatch(source, /^\/kick/m)
  const on = kickPageRedirects(source, true)
  assert.ok(on.startsWith(source.trimEnd()))
  assert.ok(KICK_PAGE_RULES.includes('/kick/:slug/ /kick/:slug 301'), 'a channel address with a slash at the end')
  for (const rule of KICK_PAGE_RULES) assert.ok(on.split(/\r?\n/).includes(rule), rule)
})

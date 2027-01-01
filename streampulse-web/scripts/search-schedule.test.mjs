import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { STATIC_PAGES } from './public-page-list.mjs'
import { SEARCH_ORDER, SEARCH_START, sitemapWithoutWaiting, waitingForSearch } from './search-schedule.mjs'

const sitemap = readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8')
const count = xml => xml.match(/<loc>/g).length

test('only the first page is open until the start date is set, and on the start day', () => {
  assert.deepEqual(waitingForSearch('2027-01-10', null), SEARCH_ORDER.slice(1))
  assert.deepEqual(waitingForSearch('2027-01-10', '2027-01-10'), SEARCH_ORDER.slice(1))
  assert.deepEqual(waitingForSearch('2027-01-09', '2027-01-10'), SEARCH_ORDER.slice(1))
})

test('one more opens each day, a missed day catches up, and none closes again', () => {
  const days = ['2027-01-28', '2027-01-29', '2027-01-30', '2027-01-31', '2027-02-01', '2027-02-02', '2027-02-03']
  days.forEach((day, index) => assert.deepEqual(waitingForSearch(day, '2027-01-28'), SEARCH_ORDER.slice(1 + index), day))
  assert.deepEqual(waitingForSearch('2027-02-03', '2027-01-28'), [])
  assert.deepEqual(waitingForSearch('2028-02-03', '2027-01-28'), [])
})

test('a start date that is not a date stops the build', () => {
  for (const start of ['', 'soon', '2027-1-5', '2027-02-30']) assert.throws(() => waitingForSearch('2027-01-10', start), /is not a date/)
  assert.doesNotThrow(() => waitingForSearch(undefined, SEARCH_START))
})

test('every scheduled page is a real page with a sitemap line, which goes only while it waits', () => {
  assert.equal(new Set(SEARCH_ORDER).size, SEARCH_ORDER.length)
  for (const path of SEARCH_ORDER) {
    assert.ok(STATIC_PAGES.some(([, , robots, canonical]) => robots === 'index,follow' && canonical === `https://streampulse.stream${path}`), path)
    assert.equal(count(sitemap) - count(sitemapWithoutWaiting(sitemap, [path])), 1, path)
  }
  assert.equal(count(sitemap) - count(sitemapWithoutWaiting(sitemap, waitingForSearch('2027-01-10', null))), 6)
  assert.equal(sitemapWithoutWaiting(sitemap, []), sitemap)
})

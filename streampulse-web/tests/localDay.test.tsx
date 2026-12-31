import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { localDay, showLocalDays, useLocalDay } from '../src/lib/localDay'

const started = '2026-12-17T01:30:37Z'
function Day() { return <>{useLocalDay()(started)}</> }

describe('one date rule for a stream', () => {
  it('is the reader’s day, not the UTC one', () => {
    expect(localDay(started, true, 'America/Phoenix')).toBe('Dec 16, 2026')
    expect(localDay(started, false, 'UTC')).toBe('Dec 17')
  })

  it('rewrites only a built recap’s start days', () => {
    const root = document.createElement('div')
    root.innerHTML = `<time datetime="${started}" data-local-day="year">built</time><time datetime="${started}" data-local-day="day">built</time><time datetime="${started}">Dec 18, 2026</time><time datetime="soon" data-local-day="day">kept</time>`
    showLocalDays(root)
    expect([...root.querySelectorAll('time')].map((time) => time.textContent)).toEqual([localDay(started), localDay(started, false), 'Dec 18, 2026', 'kept'])
  })

  it('builds the page with the UTC day, so a hydrated page matches its file', () => {
    expect(renderToString(<Day />)).toBe('Dec 17, 2026')
  })
})

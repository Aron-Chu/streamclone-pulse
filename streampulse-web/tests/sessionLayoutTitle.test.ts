import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/generated/recap-page-metadata.json', () => ({ default: {
  '/analytics/fixturechan/123': { title: 'Fixture reaction recap — StreamPulse', description: 'Reviewed synthetic metadata.',
    canonicalPath: '/analytics/fixturechan/123', robots: 'index,follow' },
} }))

import { resolvePageMetadata, sessionPageTitle } from '../src/lib/pageMetadata'

const STARTED = '2026-12-09T18:42:00Z'
const PHOENIX = 'America/Phoenix'

describe('session layout v2: the session tab names its stream date', () => {
  it('titles an unreviewed session page with the login and the stream date', () => {
    expect(sessionPageTitle('/analytics/zackrawrr/319604372099', STARTED, PHOENIX)).toBe('zackrawrr, Dec 9 stream — StreamPulse')
    expect(sessionPageTitle('/analytics/some_channel/s/42/', STARTED, PHOENIX)).toBe('some channel, Dec 9 stream — StreamPulse')
  })

  it('leaves reviewed recaps, channel pages and unread streams alone', () => {
    expect(sessionPageTitle('/analytics/fixturechan/123', STARTED, PHOENIX)).toBeNull()
    expect(sessionPageTitle('/analytics/fixturechan/s/123', STARTED, PHOENIX)).toBeNull()
    expect(sessionPageTitle('/analytics/zackrawrr', STARTED, PHOENIX)).toBeNull()
    expect(sessionPageTitle('/analytics/zackrawrr/1', undefined, PHOENIX)).toBeNull()
    expect(sessionPageTitle('/help', STARTED, PHOENIX)).toBeNull()
  })

  it('keeps robots and canonical as they were (only the title changes)', () => {
    expect(resolvePageMetadata('/analytics/zackrawrr/319604372099')).toMatchObject({
      canonicalPath: '/analytics/zackrawrr/319604372099',
      robots: 'noindex,nofollow',
    })
    expect(resolvePageMetadata('/analytics/fixturechan/123')).toMatchObject({ robots: 'index,follow', canonicalPath: '/analytics/fixturechan/123' })
  })
})

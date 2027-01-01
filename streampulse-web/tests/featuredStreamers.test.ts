import { describe, expect, it } from 'vitest'
// @ts-expect-error -- plain .mjs check without type declarations
import { checkFeatured, featuredLogins } from '../scripts/check-featured-streamers.mjs'

const reply = (items: unknown[], ok = true) => ({ ok, json: async () => ({ items }) })

describe('check:featured-streamers', () => {
  it('reads every name from the component, none of them the channel that has no recording', () => {
    const logins = featuredLogins() as string[]
    expect(logins.length).toBeGreaterThan(10)
    expect(new Set(logins).size).toBe(logins.length)
    expect(logins).not.toContain('adinross')
  })

  it('reads a name in either kind of quotes', () => {
    expect(featuredLogins(`const STREAMERS = [\n  { login: "one" },\n  { login: 'two' },\n]`)).toEqual(['one', 'two'])
  })

  it('names a listed channel with no recording, and keeps a failed check apart from it', async () => {
    const asked: string[] = []
    const result = await checkFeatured(['recorded', 'never', 'refused', 'offline'], async (url: string) => {
      asked.push(url)
      if (url.includes('/recorded/')) return reply([{ streamId: '1' }])
      if (url.includes('/never/')) return reply([])
      if (url.includes('/refused/')) return reply([], false)
      throw new Error('no network')
    })
    expect(result).toEqual({ empty: ['never'], unknown: ['refused', 'offline'] })
    expect(asked[0]).toBe('https://api.streampulse.stream/v1/portal/analytics/channels/recorded/streams?limit=1')
  })
})

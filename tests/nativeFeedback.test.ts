import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendFeedback } from '../src/background/api.ts'
import { isSenderAuthorizedForMessage } from '../src/background/pulseBroadcastTargets.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import type { FeedbackBody } from '../src/shared/feedback.ts'

const body: FeedbackBody = { id: '6c7ee6d1-4550-447c-b555-1b2e25ff25d5', category: 'bug', area: 'moments', message: 'Fixture' }
afterEach(() => vi.unstubAllGlobals())

describe('native extension feedback', () => {
  it('restricts the feedback frame to submission and keeps Twitch out of the sending path', () => {
    const id = 'abcdefghijklmnopabcdefghijklmnop'
    const tab = { url: 'https://www.twitch.tv/fixturechan' }
    const origin = 'chrome-extension://' + id
    const frame = { id, tab, url: origin + '/window-frame/index.html?feedback=streams', origin, frameId: 7 }
    expect(isSenderAuthorizedForMessage('SUBMIT_FEEDBACK', undefined, frame, id)).toBe(true)
    expect(isSenderAuthorizedForMessage('MY_MOMENTS', undefined, frame, id)).toBe(false)
    expect(isSenderAuthorizedForMessage('SUBMIT_FEEDBACK', undefined, { ...frame, url: origin + '/window-frame/index.html#all' }, id)).toBe(false)
    expect(isSenderAuthorizedForMessage('SUBMIT_FEEDBACK', undefined, { id, tab, frameId: 0, url: tab.url }, id)).toBe(false)
  })

  it('accepts only the intended fields and fixed contextual choices', () => {
    const parse = (extra: object) => parseBackgroundRequest({ type: 'SUBMIT_FEEDBACK', body: { ...body, ...extra } })
    expect(parse({})).toEqual({ type: 'SUBMIT_FEEDBACK', body })
    for (const extra of [{ to: 'a@example.com' }, { area: 'unknown' }, { message: ' ' }, { message: '猫'.repeat(1500) },
      { reply: 'bad address' }, { details: 'raw logs' }, { id: 'wrong' }, { category: 'unlisted' }]) expect(parse(extra)).toBeNull()
    expect(parseBackgroundRequest({ type: 'OPEN_FEEDBACK', area: 'constructor' })).toBeNull()
  })

  it('holds store feedback before fetch, even if a frame requests a send', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.resetModules()
    vi.doMock('../src/shared/feedbackPolicy.ts', () => ({ NATIVE_FEEDBACK_ENABLED: false }))
    try {
      const api = await import('../src/background/api.ts')
      expect(await api.sendFeedback(body)).toEqual({ type: 'FEEDBACK', result: 'unavailable' })
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      vi.doUnmock('../src/shared/feedbackPolicy.ts')
      vi.resetModules()
    }
  })

  it('uses the fixed API without cookies or redirects and requires a matching receipt', async () => {
    const send = vi.fn().mockResolvedValueOnce(Response.json({ accepted: true, id: body.id }))
    vi.stubGlobal('fetch', send)
    expect(await sendFeedback(body)).toEqual({ type: 'FEEDBACK', result: 'accepted' })
    expect(send).toHaveBeenCalledWith('https://api.streampulse.stream/v1/extension/feedback',
      expect.objectContaining({ method: 'POST', credentials: 'omit', redirect: 'error', body: JSON.stringify(body) }))
    for (const [status, result] of [[429, 'busy'], [400, 'invalid'], [404, 'unavailable'], [503, 'unavailable'], [502, 'unknown'], [200, 'unknown']] as const) {
      send.mockResolvedValueOnce(Response.json({ accepted: true, id: 'other' }, { status }))
      expect(await sendFeedback(body)).toEqual({ type: 'FEEDBACK', result })
    }
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { channelUsualEnabled } from '../src/lib/channelUsualFlag'
import { parseChannelUsual, portalAnalyticsApi } from '../src/lib/streamcloneAnalytics'

const apiClientMock = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/apiClient', () => ({
  apiClient: apiClientMock,
  getBackendUrl: () => 'http://127.0.0.1:8081',
}))

const ready = {
  channel: 'made_up', state: 'ready', windowDays: 30, streams: 12, chatPerMinute: 42.5, slotMinutes: 10,
  slots: [{ chatPerMinute: 30, streams: 12 }, { chatPerMinute: 0, streams: 4 }],
}

beforeEach(() => apiClientMock.mockReset())
afterEach(() => vi.unstubAllEnvs())

describe('channelUsualEnabled', () => {
  it('is off unless the build says on or 1', () => {
    for (const value of ['', 'off', 'true', '0']) {
      vi.stubEnv('VITE_PUBLIC_CHANNEL_USUAL', value)
      expect(channelUsualEnabled()).toBe(false)
    }
    for (const value of ['on', '1']) {
      vi.stubEnv('VITE_PUBLIC_CHANNEL_USUAL', value)
      expect(channelUsualEnabled()).toBe(true)
    }
  })
})

describe('parseChannelUsual', () => {
  it('keeps a whole reply, a measured 0 slot and an empty slot list', () => {
    expect(parseChannelUsual(ready, 'Made_Up')).toBe(ready)
    expect(parseChannelUsual({ ...ready, slots: [] }, 'made_up')).not.toBeNull()
  })

  it.each([
    ['nothing', null],
    ['text', 'ready'],
    ['not enough history', { channel: 'made_up', state: 'not_enough', windowDays: 30, streams: 1 }],
    ['an unknown state', { ...ready, state: 'soon' }],
    ['another channel', { ...ready, channel: 'someone_else' }],
    ['no channel', { ...ready, channel: undefined }],
    ['a zero average', { ...ready, chatPerMinute: 0 }],
    ['a negative average', { ...ready, chatPerMinute: -1 }],
    ['an average that is not a number', { ...ready, chatPerMinute: Number.NaN }],
    ['an endless average', { ...ready, chatPerMinute: Infinity }],
    ['an average as text', { ...ready, chatPerMinute: '42' }],
    ['no days', { ...ready, windowDays: undefined }],
    ['no streams', { ...ready, streams: 0 }],
    ['no slot length', { ...ready, slotMinutes: 0 }],
    ['a part-minute slot', { ...ready, slotMinutes: 2.5 }],
    ['no slots', { ...ready, slots: undefined }],
    ['a slot that is nothing', { ...ready, slots: [null] }],
    ['a negative slot', { ...ready, slots: [{ chatPerMinute: -3, streams: 4 }] }],
    ['a slot from no streams', { ...ready, slots: [{ chatPerMinute: 3, streams: 0 }] }],
  ])('drops %s', (_why, value) => {
    expect(parseChannelUsual(value, 'made_up')).toBeNull()
  })
})

describe('getChannelUsual', () => {
  it('asks the portal route and leaves the open stream out', async () => {
    apiClientMock.mockResolvedValue({ data: ready })
    await expect(portalAnalyticsApi.getChannelUsual!('made_up', 'k:1/2')).resolves.toEqual(ready)
    expect(apiClientMock).toHaveBeenCalledTimes(1)
    expect(apiClientMock.mock.calls[0]![0]).toBe('/v1/portal/analytics/channels/made_up/usual?exclude=k%3A1%2F2')
  })

  it('answers null for a 404 or a failure, once', async () => {
    apiClientMock.mockRejectedValue(new Error('HTTP 404'))
    await expect(portalAnalyticsApi.getChannelUsual!('made_up', '1')).resolves.toBeNull()
    expect(apiClientMock).toHaveBeenCalledTimes(1)
  })
})

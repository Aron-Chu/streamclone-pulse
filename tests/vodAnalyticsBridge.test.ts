import { afterEach, expect, it, vi } from 'vitest'
import { VOD_ANALYTICS_BRIDGE_STORAGE_KEY, readVodAnalyticsBridge, rememberVodAnalyticsBridge } from '../src/shared/vodAnalyticsBridge.ts'

afterEach(() => vi.unstubAllGlobals())

/** Content scripts get storage.local only, which a private window shares with the normal one. */
function browser(incognito: boolean) {
  const kept: Record<string, unknown> = {}
  vi.stubGlobal('chrome', {
    extension: { inIncognitoContext: incognito },
    storage: { local: {
      get: async (key: string) => ({ [key]: kept[key] }),
      set: async (values: Record<string, unknown>) => { Object.assign(kept, values) },
    } },
  })
  return kept
}

it('keeps the replay link from a normal window', async () => {
  const kept = browser(false)
  await rememberVodAnalyticsBridge({ vodId: '2903344433', login: 'ZackRawrr', streamId: '123456' })
  expect(kept[VOD_ANALYTICS_BRIDGE_STORAGE_KEY]).toMatchObject({ vodId: '2903344433', login: 'zackrawrr', streamId: '123456' })
  expect(await readVodAnalyticsBridge('2903344433')).toEqual({ login: 'zackrawrr', streamId: '123456' })
})

it('writes nothing from a private window', async () => {
  const kept = browser(true)
  await rememberVodAnalyticsBridge({ vodId: '2903344433', login: 'zackrawrr', streamId: '123456' })
  expect(kept).toEqual({})
})

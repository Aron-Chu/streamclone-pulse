import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleMyMoments } from '../src/background/myMoments.ts'
import { addWatchedMinute, emptyPersonalData, prunePersonalData, type PersonalData } from '../src/background/myMomentsStore.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'

const f = vi.hoisted(() => ({ data: new Map<string, PersonalData>() }))
vi.mock('../src/background/privateExtensionStorage.ts', () => import('./helpers/privateRecords.ts'))
vi.mock('../src/background/supporterAccountRuntime.ts', () => ({ bindAccountDataForget: () => undefined, supporterAccount: { isInstallationIdentity: async () => false, run: async () => ({ state: 'signed_out' }) } }))
vi.mock('../src/background/api.ts', () => ({ fetchPulseBookmarks: async () => ({ items: [] }), createPulseBookmark: vi.fn(), deletePulseBookmark: vi.fn(), accountHistoryRequest: vi.fn() }))
vi.mock('../src/background/myMomentsStore.ts', async original => ({ ...await original<object>(), personalTransaction: async (scope: string, update?: (value: PersonalData) => PersonalData) => {
  const value = f.data.get(scope) ?? emptyPersonalData()
  if (!update) return value
  const next = update(value); f.data.set(scope, next); return next
} }))

const SCOPE = 'https://api.streampulse.stream|local'
const STREAM = '322042621792'
const vod = { tab: { url: 'https://www.twitch.tv/videos/2967923651' } } as chrome.runtime.MessageSender
const ask = (minute?: number, sender = vod) => handleMyMoments({ type: 'MOMENT_CAPTURE', action: 'watched', stream: STREAM, ...(minute === undefined ? {} : { minute }) }, sender) as Promise<{ enabled: boolean; watched: number[][] }>
const on = (): PersonalData => ({ ...emptyPersonalData(), preferences: { captureHistory: true, retentionDays: 7 } })

describe('minutes watched', () => {
  beforeEach(() => { f.data.clear(); vi.stubGlobal('chrome', { extension: { inIncognitoContext: false }, storage: { sync: { get: async () => ({}) }, local: { get: async () => ({}) } }, runtime: { sendMessage: async () => undefined }, tabs: { query: async () => [] } }) })

  it('takes only a stream id and a whole minute', () => {
    const ok = { type: 'MOMENT_CAPTURE', action: 'watched', stream: STREAM }
    expect(parseBackgroundRequest(ok)).toEqual(ok)
    expect(parseBackgroundRequest({ ...ok, minute: 7 })).toEqual({ ...ok, minute: 7 })
    for (const bad of [{ minute: -1 }, { minute: 1.5 }, { minute: 10_081 }, { minute: '3' }, { stream: 'xqc' }, { stream: 5 }, { url: 'x' }]) expect(parseBackgroundRequest({ ...ok, ...bad })).toBeNull()
  })

  it('keeps nothing while History is off', async () => {
    expect(await ask(3)).toMatchObject({ enabled: false, watched: [] })
    expect(f.data.get(SCOPE)?.watched).toBeUndefined()
  })

  it('joins minutes side by side, and adds them only from a VOD page', async () => {
    f.data.set(SCOPE, on())
    for (const minute of [5, 7, 6, 20]) await ask(minute)
    expect(await ask()).toMatchObject({ enabled: true, watched: [[5, 7], [20, 20]] })
    await ask(40, { tab: { url: 'https://www.twitch.tv/xqc' } } as chrome.runtime.MessageSender)
    expect((await ask()).watched).toEqual([[5, 7], [20, 20]])
  })

  it('goes when History is cleared, and stops growing while it is off', async () => {
    const command = (value: object) => handleMyMoments({ type: 'MY_MOMENTS', action: 'mutate', scope: SCOPE, command: value } as never, vod)
    f.data.set(SCOPE, on()); await ask(5)
    await command({ kind: 'clear-history' })
    expect((await ask()).watched).toEqual([])
    await ask(5)
    await command({ kind: 'preferences', value: { captureHistory: true, retentionDays: 30 } })
    expect((await ask()).watched).toEqual([[5, 5]])
    await command({ kind: 'preferences', value: { captureHistory: false, retentionDays: 30 } })
    expect(await ask(9)).toMatchObject({ enabled: false, watched: [[5, 5]] })
  })

  it('keeps a stream as long as History does, and the newest 60', () => {
    const now = 1_798_000_000_000
    let data = on()
    for (let i = 0; i < 70; i++) data = addWatchedMinute(data, `${1_000_000 + i}`, 1, now + i)
    expect(Object.keys(data.watched!)).toHaveLength(60)
    expect(data.watched!['1000000']).toBeUndefined()
    expect(prunePersonalData(data, now + 8 * 86_400_000).watched).toEqual({})
  })
})

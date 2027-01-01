import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { removePanelBookmark, savePanelBookmark } from '../src/background/myMoments.ts'
import { emptyPersonalData, type PersonalData } from '../src/background/myMomentsStore.ts'
import { MY_MOMENTS_CHANGED } from '../src/shared/myMoments.ts'

/**
 * A save or remove from the Twitch panel tells an open My Moments page, as a
 * History entry already did, so the page shows it without a reload.
 */
const f = vi.hoisted(() => ({ accountId: null as string | null, pages: vi.fn(), save: vi.fn(), remove: vi.fn(), data: new Map<string, PersonalData>() }))
vi.mock('../src/background/privateExtensionStorage.ts', () => import('./helpers/privateRecords.ts'))
vi.mock('../src/background/supporterAccountRuntime.ts', () => ({ bindAccountDataForget: () => undefined, supporterAccount: { isInstallationIdentity: async () => false, run: async () => f.accountId ? { state: 'linked', accountId: f.accountId } : { state: 'signed_out' } } }))
vi.mock('../src/background/api.ts', () => ({ fetchPulseBookmarks: f.pages, createPulseBookmark: f.save, deletePulseBookmark: f.remove }))
vi.mock('../src/background/myMomentsStore.ts', async original => ({ ...await original<object>(), personalTransaction: async (scope: string, update?: (value: PersonalData) => PersonalData) => {
  const value = f.data.get(scope) ?? emptyPersonalData()
  if (!update) return value
  const next = update(value); f.data.set(scope, next); return next
} }))

const sendMessage = vi.fn(async () => undefined)
beforeEach(() => {
  f.accountId = null; f.data.clear(); f.pages.mockReset(); f.save.mockReset(); f.remove.mockReset(); sendMessage.mockClear()
  const local: Record<string, unknown> = {}
  vi.stubGlobal('chrome', { runtime: { sendMessage }, storage: { local: {
    get: async (key: string) => ({ [key]: local[key] }),
    set: async (values: Record<string, unknown>) => Object.assign(local, values),
  } } })
})
afterEach(() => vi.unstubAllGlobals())
// The send is queued after the change resolves, so let it run.
const settle = () => new Promise(resolve => setTimeout(resolve, 0))
const changed = () => sendMessage.mock.calls.filter(([message]) => (message as { type?: string }).type === MY_MOMENTS_CHANGED).length
const save = { type: 'SAVE_BOOKMARK' as const, bookmark: { login: 'xqc', streamId: '123456', offsetSeconds: 120, source: 'extension' as const } }

it('tells an open My Moments page after a device save and after its remove', async () => {
  const saved = await savePanelBookmark(save, {})
  await settle()
  expect(saved).toMatchObject({ type: 'BOOKMARK', device: true })
  expect(changed()).toBe(1)
  const id = (saved as { item: { id: string } }).item.id
  expect(await removePanelBookmark({ type: 'REMOVE_BOOKMARK', id, login: 'xqc', streamId: '123456' }, {})).toEqual({ type: 'REMOVE_BOOKMARK', ok: true, device: true })
  await settle()
  expect(changed()).toBe(2)
})

it('tells it after an account save and an account remove, and not after a remove that failed', async () => {
  f.accountId = 'one'
  const item = { id: 'bk', login: 'xqc', streamId: '123456', offsetSeconds: 120, label: '', notes: '', createdAt: new Date().toISOString() }
  f.save.mockResolvedValue(item)
  expect(await savePanelBookmark(save, {})).toEqual({ type: 'BOOKMARK', item })
  await settle()
  expect(changed()).toBe(1)
  f.pages.mockResolvedValue({ items: [] })
  await expect(removePanelBookmark({ type: 'REMOVE_BOOKMARK', id: 'bk', login: 'xqc', streamId: '123456' }, {})).rejects.toThrow('bookmark_not_found')
  await settle()
  expect(changed()).toBe(1)
  f.pages.mockResolvedValue({ items: [item] })
  expect(await removePanelBookmark({ type: 'REMOVE_BOOKMARK', id: 'bk', login: 'xqc', streamId: '123456' }, {})).toEqual({ type: 'REMOVE_BOOKMARK', ok: true })
  await settle()
  expect(changed()).toBe(2)
})

it('a page that is not open (nobody listening) never fails the save', async () => {
  sendMessage.mockRejectedValueOnce(new Error('Could not establish connection. Receiving end does not exist.'))
  expect(await savePanelBookmark(save, {})).toMatchObject({ type: 'BOOKMARK', device: true })
  await settle()
})

import { describe, expect, it } from 'vitest'
import { rememberVodOwner, VOD_OWNERS_KEPT, vodOwnerOf, type VodOwnerStore } from '../src/background/vodOwners.ts'

function memory(initial?: unknown): VodOwnerStore & { value: unknown } {
  const store = {
    value: initial,
    read: async () => store.value,
    write: async (owners: unknown) => { store.value = owners },
  }
  return store
}

describe('vodOwners', () => {
  it('keeps the channel the server named for a VOD, lowercased', async () => {
    const store = memory()
    await rememberVodOwner('2903344433', 'XQC', store)
    expect(await vodOwnerOf('2903344433', store)).toBe('xqc')
    expect(await vodOwnerOf('1111111111', store)).toBeNull()
  })

  it('ignores anything that is not a VOD id and a login', async () => {
    const store = memory()
    for (const [vod, login] of [['abc', 'xqc'], ['', 'xqc'], ['123', ''], ['123', null], ['123', '../x'], ['123', '__vod__:123']] as const) {
      await rememberVodOwner(vod, login, store)
    }
    expect(store.value).toBeUndefined()
    expect(await vodOwnerOf('abc', store)).toBeNull()
  })

  it('takes the newest answer for a VOD and drops the oldest past the limit', async () => {
    const store = memory()
    await rememberVodOwner('1', 'first', store)
    await rememberVodOwner('1', 'second', store)
    expect(await vodOwnerOf('1', store)).toBe('second')
    // VOD ids are integer-like: the oldest goes first, whatever the numbers.
    for (let index = 0; index < VOD_OWNERS_KEPT; index++) await rememberVodOwner(String(9_000_000_000 - index), 'xqc', store)
    expect(await vodOwnerOf('1', store)).toBeNull()
    expect(await vodOwnerOf('9000000000', store)).toBe('xqc')
    expect((store.value as unknown[]).length).toBe(VOD_OWNERS_KEPT)
  })

  it('keeps both of two answers that arrive together', async () => {
    const store = memory()
    await Promise.all([rememberVodOwner('10', 'aaa', store), rememberVodOwner('20', 'bbb', store)])
    expect(await vodOwnerOf('10', store)).toBe('aaa')
    expect(await vodOwnerOf('20', store)).toBe('bbb')
  })

  it('reads a damaged entry as unknown, never as a channel', async () => {
    const store = memory([['5', 'XQC'], ['6', 42], 'junk', ['abc', 'xqc'], ['7', 'shroud']])
    expect(await vodOwnerOf('5', store)).toBeNull()
    expect(await vodOwnerOf('6', store)).toBeNull()
    expect(await vodOwnerOf('7', store)).toBe('shroud')
    expect(await vodOwnerOf('1', memory({ 1: 'xqc' }))).toBeNull()
  })
})

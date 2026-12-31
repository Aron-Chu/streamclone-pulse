import { describe, expect, it } from 'vitest'
import { looseName, nearestChannels, RECAP_CHANNELS, sameName } from '../src/lib/channelNames'

const names = (list: { login: string }[]) => list.map((c) => c.login)
const channels = [{ login: 'xqc', displayName: 'xQc' }, { login: 'kaicenat', displayName: 'Kai Cenat' }, { login: 'caseoh_', displayName: 'CaseOh' }, { login: 'rivers_kr', displayName: '리버스' }]

describe('channel names', () => {
  it('reads a name the same however it is spaced', () => {
    expect(['Kai Cenat', 'kai.cenat', 'KAI_CENAT', 'kai-cenat'].map(looseName)).toEqual(Array(4).fill('kaicenat'))
    expect(sameName(channels[2]!, 'case oh')).toBe(true)
    expect(sameName(channels[2]!, '_')).toBe(false)
  })

  it('offers the nearest names for a typo, nearest first and two at most', () => {
    expect(names(nearestChannels(channels, 'xcq'))).toEqual(['xqc'])
    expect(names(nearestChannels(channels, 'kia cenatt'))).toEqual(['kaicenat'])
    expect(names(nearestChannels([{ login: 'harborr' }, { login: 'harbo' }, { login: 'harbox' }, { login: 'harbour' }], 'harbor'))).toHaveLength(2)
  })

  it('offers nothing for an exact name, a very short one or one that is far off', () => {
    for (const text of ['xqc', 'xq', 'pokimane', '']) expect(nearestChannels(channels, text)).toEqual([])
  })

  it('lists each channel with a recap once, by the name people know', () => {
    expect(new Set(names([...RECAP_CHANNELS])).size).toBe(RECAP_CHANNELS.length)
    expect(RECAP_CHANNELS.find((c) => c.login === 'zackrawrr')).toMatchObject({ displayName: 'Asmongold' })
    expect(RECAP_CHANNELS.find((c) => c.login === 'hasanabi')).toMatchObject({ displayName: 'HasanAbi', href: '/analytics/hasanabi' })
  })
})

import { describe, expect, it } from 'vitest'
import type { HubActivityPoint, HubBucketEmote } from '../src/lib/publicHub'
import {
  EMOTE_FIELD_INSET,
  EMOTE_PROVIDERS,
  EMOTE_REFLOW_GONE,
  emoteCutKey,
  emoteFieldName,
  emoteInWindow,
  emoteMapData,
  emoteMapHeight,
  emoteMapLayout,
  emoteMapMeta,
  emoteMapNext,
  emoteMapTip,
  emoteMapValue,
  emoteProviderTotals,
  emoteWindowKey,
  emoteWindowLabel,
  emoteWindowMinutes,
  emoteWindowThe,
  emoteWindowWords,
  fieldOf,
  isEmoteRange,
  sameEmoteWindow,
  providerName,
  splitFieldOf,
} from '../src/ui/components/hub/v5/hubV5EmoteMapModel'
import type { EmoteMapRange } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'

// The Emotes page's map: four provider fields, one provider alone, a picked hour, and the re-flow move.
// The Hub passes none of these; the last block checks it gets what it always got.

const T0 = Date.UTC(2026, 9, 19, 12, 0)
const MIN = 60_000
const BM = 6

const em = (name: string, provider: string, count: number): HubBucketEmote => ({ name, provider, count, imageUrl: `https://img.test/${provider}/${name}.png` })
const point = (i: number, top: HubBucketEmote[]): HubActivityPoint => ({ t: T0 + i * BM * MIN, chat: 0, seventv: 0, viewers: 0, emotes: 100, topEmotes: top })

const PROVS = ['twitch', 'seventv', 'bttv', 'ffz', 'kick'] as const
/** 10 intervals of 6 min; 60 emotes over four providers and one the split calls Other. FFZ only chats in the last two. */
function points(): HubActivityPoint[] {
  const pts: HubActivityPoint[] = []
  for (let i = 0; i < 10; i += 1) {
    const top: HubBucketEmote[] = []
    for (let k = 0; k < 60; k += 1) {
      const prov = PROVS[k % 5]!
      if (prov === 'ffz' && i < 8) continue
      top.push(em(`Em${k}`, prov, Math.round(4000 / (k + 1) ** 1.4) + 1))
    }
    pts.push(point(i, top))
  }
  return pts
}

const d = emoteMapData(points(), BM)!
const W = 800
const H = emoteMapHeight(W, false, false)
const SPLIT = { split: true }

describe('the provider split', () => {
  it('names the four providers in a fixed order, and anything else Other', () => {
    expect(EMOTE_PROVIDERS).toEqual(['twitch', 'seventv', 'bttv', 'ffz'])
    expect(EMOTE_PROVIDERS.map((p) => emoteFieldName(p, true))).toEqual(['Twitch', '7TV', 'BTTV', 'FFZ'])
    expect(splitFieldOf('bttv')).toBe('bttv')
    expect(splitFieldOf('ffz')).toBe('ffz')
    expect(splitFieldOf('kick')).toBe('other')
    // The indexer writes "7tv" as well as "seventv": both are 7TV, never Other or a raw key.
    expect(splitFieldOf('7tv')).toBe('seventv')
    expect(fieldOf('7tv')).toBe('seventv')
    expect(providerName('7tv')).toBe('7TV')
    expect(emoteFieldName('other', true)).toBe('Other')
    // the Hub's three fields are unchanged
    expect(emoteFieldName('other')).toBe('BTTV & FFZ')
    expect(fieldOf('ffz')).toBe('other')
  })

  it('lays the fields out in that order, not by size, each tile in its provider\'s frame and sized by uses', () => {
    const lay = emoteMapLayout(d, 'all', W, H, null, undefined, SPLIT)
    expect(lay.fields.map((f) => f.field)).toEqual(['twitch', 'seventv', 'bttv', 'ffz', 'other'])
    expect(lay.fields.map((f) => f.name)).toEqual(['Twitch', '7TV', 'BTTV', 'FFZ', 'Other'])
    expect(lay.tiles).toHaveLength(60)
    const e = 1e-6
    for (const t of lay.tiles) {
      expect(splitFieldOf(t.a.prov)).toBe(t.field)
      const f = lay.fields.find((x) => x.field === t.field)!
      expect(t.x).toBeGreaterThanOrEqual(f.x + EMOTE_FIELD_INSET - e)
      expect(t.x + t.w).toBeLessThanOrEqual(f.x + f.w - EMOTE_FIELD_INSET + e)
    }
    // a field's area is its uses: sizes stay honest across providers
    const per = lay.fields.map((f) => (f.w * f.h) / f.v)
    for (const p of per) expect(p).toBeCloseTo(per[0]!, 6)
    expect(lay.shareTotal).toBeUndefined()
  })

  it('counts each provider\'s emotes and uses in a window', () => {
    const all = emoteProviderTotals(d, 'all')
    expect(all.by.twitch.n + all.by.seventv.n + all.by.bttv.n + all.by.ffz.n + all.by.other.n).toBe(60)
    expect(all.by.ffz.n).toBe(12)
    expect(all.total).toBe(Object.values(all.by).reduce((s, g) => s + g.v, 0))
    // FFZ chats only in the last two intervals: a range before them has none
    const early = emoteProviderTotals(d, { from: T0, to: T0 + 3 * BM * MIN, label: 'early' })
    expect(early.by.ffz).toEqual({ n: 0, v: 0 })
    expect(early.by.twitch.n).toBe(12)
  })
})

describe('one provider alone', () => {
  const all = emoteMapLayout(d, 'all', W, H, null, undefined, SPLIT)
  const bttv = emoteMapLayout(d, 'all', W, H, null, undefined, { split: true, only: 'bttv' })

  it('lays out only that provider, and keeps every share a share of all emote uses', () => {
    expect(bttv.tiles.length).toBe(12)
    expect(bttv.fields.map((f) => f.field)).toEqual(['bttv'])
    for (const t of bttv.tiles) expect(t.a.prov).toBe('bttv')
    expect(bttv.shareTotal).toBe(all.total)
    expect(bttv.total).toBeLessThan(all.total)
    // the same emote has the same share alone as among all providers
    for (const t of bttv.tiles) expect(t.share).toBe(all.tiles.find((x) => x.a.id === t.a.id)!.share)
    expect(bttv.fields[0]!.share).toBe(all.fields.find((f) => f.field === 'bttv')!.share)
    // and its tiles are still sized by uses, among themselves
    const per = bttv.tiles.map((t) => (t.w * t.h) / t.v)
    for (const p of per) expect(p).toBeCloseTo(per[0]!, 6)
  })

  it('has nothing to lay out for a provider with no emotes in the window', () => {
    const early: EmoteMapRange = { from: T0, to: T0 + 3 * BM * MIN, label: '12:00–12:18 PM' }
    const none = emoteMapLayout(d, early, W, H, null, undefined, { split: true, only: 'ffz' })
    expect(none.tiles).toEqual([])
    expect(none.count).toBe(0)
  })

  it('says which provider the count is', () => {
    expect(emoteMapMeta(d, bttv, 'all', null, 'BTTV')).toBe(`12 BTTV emotes · sized by counted uses · last ${d.windowLabel}`)
  })

  it('keys the cut, and no cut keys as nothing', () => {
    expect(emoteCutKey(null)).toBe('')
    expect(emoteCutKey({})).toBe('')
    expect(emoteCutKey(SPLIT)).toBe('s|')
    expect(emoteCutKey({ split: true, only: 'ffz' })).toBe('s|ffz')
    expect(emoteCutKey({ split: true, only: null, fold: false })).toBe('s||all')
    expect(emoteCutKey({ split: true, only: null, fold: true })).toBe('s|')
  })
})

describe('a picked hour (range)', () => {
  const r: EmoteMapRange = { from: T0 + 2 * BM * MIN, to: T0 + 5 * BM * MIN, label: '12:12–12:30 PM' }

  it('counts only from <= t < to', () => {
    const a = d.emotes.find((x) => x.e.name === 'Em0')!
    const want = a.series.filter((x) => x.t >= r.from && x.t < r.to).reduce((s, x) => s + x.c, 0)
    expect(emoteMapValue(a, r, d)).toBe(want)
    expect(emoteInWindow(d, a, r)).toMatchObject({ v: want, n: 3, intervals: 3 })
    expect(emoteWindowMinutes(d, r)).toBe(18)
  })

  it('names itself by its label', () => {
    expect(emoteWindowLabel(d, r)).toBe(r.label)
    expect(emoteWindowWords(d, r)).toBe(r.label)
    expect(emoteWindowThe(d, r)).toBe(r.label)
    expect(emoteWindowThe(d, 'all')).toBe(`the last ${d.windowLabel}`)
    const lay = emoteMapLayout(d, r, W, H, null, undefined, SPLIT)
    expect(emoteMapMeta(d, lay, r)).toBe(`${lay.count} emotes · sized by counted uses · ${r.label}`)
  })

  it('is the same window whatever its label, and never a chip\'s', () => {
    expect(isEmoteRange(r)).toBe(true)
    expect(isEmoteRange(60)).toBe(false)
    expect(sameEmoteWindow(r, { ...r, label: 'other words' })).toBe(true)
    expect(sameEmoteWindow(r, { ...r, to: r.to + MIN })).toBe(false)
    expect(sameEmoteWindow(r, 60)).toBe(false)
    expect(sameEmoteWindow('all', 'all')).toBe(true)
    expect(emoteWindowKey(r)).toBe(`r:${r.from}-${r.to}`)
    expect(emoteWindowKey(60)).toBe('60')
  })
})

describe('the re-flow move', () => {
  const opts = { reflow: true, cut: SPLIT }
  const first = emoteMapNext(null, d, 'all', W, H, opts)
  const r: EmoteMapRange = { from: T0, to: T0 + 3 * BM * MIN, label: '12:00–12:18 PM' }

  it('re-flows the same layer on another window, from the old layout', () => {
    expect(first).toMatchObject({ move: 'first', gen: 1, cut: 's|' })
    const next = emoteMapNext(first, d, r, W, H, opts)
    expect(next).toMatchObject({ move: 'reflow', gen: 1, tid: 2 })
    expect(next.layers).toHaveLength(1)
    expect(next.from).toBe(first.layers[0]!.layout)
    // FFZ has no emotes in the range: its frame and its named tiles leave and fade where they were
    expect(next.goneFields!.map((f) => f.field)).toEqual(['ffz'])
    for (const t of next.gone) {
      expect(t.name).toBe(true)
      expect(t.a.prov).toBe('ffz')
    }
  })

  it('re-flows on a provider picked alone, and back', () => {
    const alone = emoteMapNext(first, d, 'all', W, H, { reflow: true, cut: { split: true, only: 'twitch' } })
    expect(alone).toMatchObject({ move: 'reflow', gen: 1, cut: 's|twitch' })
    expect(alone.goneFields!.map((f) => f.field)).toEqual(['seventv', 'bttv', 'ffz', 'other'])
    // only named tiles fade out, the biggest first and at most EMOTE_REFLOW_GONE; smaller ones just go
    expect(alone.gone.length).toBeGreaterThan(0)
    expect(alone.gone.length).toBeLessThanOrEqual(EMOTE_REFLOW_GONE)
    for (const t of alone.gone) {
      expect(t.name).toBe(true)
      expect(t.a.prov).not.toBe('twitch')
    }
    const areas = alone.gone.map((t) => t.w * t.h)
    expect(areas).toEqual(areas.slice().sort((p, q) => q - p))
    const back = emoteMapNext(alone, d, 'all', W, H, opts)
    expect(back).toMatchObject({ move: 'reflow', cut: 's|', goneFields: [], gone: [] })
  })

  it('cross-fades instead under reduced motion, and lays out still when nothing is left', () => {
    const reduced = emoteMapNext(first, d, r, W, H, { ...opts, reduce: true })
    expect(reduced.move).toBe('fade')
    expect(reduced.layers.map((l) => [l.gen, !!l.out])).toEqual([[1, true], [2, false]])
    const none = emoteMapNext(first, d, r, W, H, { reflow: true, cut: { split: true, only: 'ffz' } })
    expect(none.move).toBe('still')
    expect(none.layers.at(-1)!.layout.tiles).toEqual([])
  })

  it('stays put when nothing changed', () => {
    const same = emoteMapNext(first, d, 'all', W, H, opts)
    expect(same.move).toBe('glide')
    expect(same.gone).toEqual([])
  })
})

describe('the Hub, which passes none of this', () => {
  it('gets the same layout, moves and words as before', () => {
    expect(emoteMapLayout(d, 'all', W, H, null, undefined, null)).toEqual(emoteMapLayout(d, 'all', W, H))
    const hub = emoteMapLayout(d, 'all', W, H)
    expect(hub.fields.map((f) => f.field).sort()).toEqual(['other', 'seventv', 'twitch'])
    expect(hub.fields.find((f) => f.field === 'other')!.name).toBe('BTTV & FFZ')
    expect('shareTotal' in hub).toBe(false)
    const first = emoteMapNext(null, d, 'all', W, H)
    expect('cut' in first).toBe(false)
    const hour = emoteMapNext(first, d, 60, W, H)
    expect(hour.move).toBe('fade')
    expect('cut' in hour).toBe(false)
    expect('goneFields' in hour).toBe(false)
    expect(emoteMapTip(d)).not.toContain('double line')
    expect(emoteMapTip(d, true)).toContain('double line')
  })
})

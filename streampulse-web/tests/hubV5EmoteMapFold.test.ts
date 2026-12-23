import { describe, expect, it } from 'vitest'
import type { HubActivityPoint, HubBucketEmote } from '../src/lib/publicHub'
import {
  EMOTE_CHANGE_UNKNOWN,
  EMOTE_TILE_AREA,
  EMOTE_TILE_MIN,
  EMOTE_ZOOM_MAX,
  MAP_VIEW_1X,
  emoteChange,
  emoteCountedNote,
  emoteCoverWords,
  emoteMapData,
  emoteMapHeight,
  emoteMapLayout,
  emoteMapMeta,
  emoteTileLimit,
  fieldMapView,
  findMapEmote,
  foldFace,
  foldWhat,
  foldsOpen,
  tilePic,
  type MapFold,
  type MapLayout,
  type MapTile,
} from '../src/ui/components/hub/v5/hubV5EmoteMapModel'

// P3 (14 Dec, Aron's ★): on the Emotes page each provider's smaller emotes fold into one "+N more" tile as big as
// their uses together; it opens when zoomed into, tapped or holding what Find emote found. The Hub never folds.
// Also P1's counted-uses note and P5's "too little history" change.

const T0 = Date.UTC(2026, 11, 14, 12, 0)
const MIN = 60_000
const BM = 6
const PROVS = ['twitch', 'seventv', 'bttv', 'ffz'] as const

const em = (name: string, provider: string, count: number): HubBucketEmote => ({ name, provider, count, imageUrl: `https://img.test/${provider}/${name}.png` })
/** 10 intervals; 400 emotes over the four providers, a long tail of small ones as in a real day. */
function points(): HubActivityPoint[] {
  return Array.from({ length: 10 }, (_, i) => ({
    t: T0 + i * BM * MIN, chat: 0, seventv: 0, viewers: 0, emotes: 100,
    topEmotes: Array.from({ length: 400 }, (_, k) => em(`Em${k}`, PROVS[k % 4]!, Math.round(40000 / (k + 1) ** 1.3) + 1)),
  })) as HubActivityPoint[]
}

const d = emoteMapData(points(), BM)!
// a 390 px phone's map
const W = 358
const H = emoteMapHeight(390, true, false)
const SPLIT = { split: true }
const lay = emoteMapLayout(d, 'all', W, H, null, undefined, SPLIT)

const inside = (r: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }) =>
  r.x >= o.x - 1e-6 && r.y >= o.y - 1e-6 && r.x + r.w <= o.x + o.w + 1e-6 && r.y + r.h <= o.y + o.h + 1e-6
/** The tiles a fold holds, the folds inside it included. */
function held(l: MapLayout, f: MapFold): MapTile[] {
  const keys = new Set([f.key])
  for (const g of l.folds) if (g.parent && keys.has(g.parent)) keys.add(g.key)
  return l.tiles.filter((t) => t.in && keys.has(t.in))
}

describe('the tile limit', () => {
  it('draws about one tile per EMOTE_TILE_AREA square px, and at least EMOTE_TILE_MIN', () => {
    expect(emoteTileLimit(358, 351)).toBe(Math.round((358 * 351) / EMOTE_TILE_AREA))
    expect(emoteTileLimit(100, 100)).toBe(EMOTE_TILE_MIN)
    expect(emoteTileLimit(358, 351, 500)).toBe(Math.round((358 * 351) / 500))
  })
})

describe('desktop draws every emote (call 2C)', () => {
  it('folds nothing with fold: false, a tile at rest for every emote', () => {
    const all = emoteMapLayout(d, 'all', W, H, null, undefined, { split: true, fold: false })
    expect(all.folds).toHaveLength(0)
    expect(all.tiles.filter((t) => !t.in)).toHaveLength(400)
  })
})

describe('the "+N more" fold (P3)', () => {
  const limit = emoteTileLimit(W, H)
  const atRest = lay.tiles.filter((t) => !t.in)

  it('draws at most the limit at rest, each provider keeping its first 3, and folds the rest per provider', () => {
    expect(atRest.length).toBeLessThanOrEqual(limit + 3 * PROVS.length)
    expect(atRest.length).toBeGreaterThanOrEqual(limit - 3)
    for (const p of PROVS) expect(atRest.filter((t) => t.field === p).length).toBeGreaterThanOrEqual(3)
    const top = lay.folds.filter((f) => f.parent == null)
    expect(top.map((f) => f.field)).toEqual([...PROVS])
    expect(top.map((f) => f.key)).toEqual(PROVS.map((p) => `${p}/1`))
    // the drawn tiles are each field's most used: no folded emote outranks a drawn one in its field
    for (const p of PROVS) {
      const worstDrawn = Math.max(...atRest.filter((t) => t.field === p).map((t) => t.rank))
      const bestFolded = Math.min(...lay.tiles.filter((t) => t.field === p && t.in).map((t) => t.rank))
      expect(bestFolded).toBeGreaterThan(worstDrawn)
    }
  })

  it('still holds every emote: a tile each, the count and the ranking unchanged, Find finds a folded one', () => {
    expect(lay.tiles).toHaveLength(400)
    expect(lay.count).toBe(400)
    expect(lay.ranked).toHaveLength(400)
    expect(new Set(lay.tiles.map((t) => t.a.id)).size).toBe(400)
    const last = lay.ranked[lay.ranked.length - 1]!
    expect(findMapEmote(lay.ranked, last.a.e.name)?.a.id).toBe(last.a.id)
    expect(lay.tiles.find((t) => t.a.id === last.a.id)!.in).toBeTruthy()
    expect(emoteMapMeta(d, lay, 'all', null, null, true)).toMatch(/^400 emotes appeared in a top-10 interval · sized by counted uses · /)
  })

  it('takes the area its emotes’ uses together would, so the map still shows volume', () => {
    for (const f of lay.folds.filter((g) => g.parent == null)) {
      const tiles = held(lay, f)
      expect(f.n).toBe(tiles.length)
      expect(f.v).toBe(tiles.reduce((s, t) => s + t.v, 0))
      // px² per use: the fold's and a drawn tile's in the same field match (squarify keeps areas exact)
      const t = atRest.find((x) => x.field === f.field)!
      expect((f.w * f.h) / f.v).toBeCloseTo((t.w * t.h) / t.v, 6)
      expect(f.share).toMatch(/%$/)
    }
  })

  it('comes last in its field, as on the ★ board: the last row fills what is left, at the frame’s bottom-right', () => {
    for (const f of lay.folds.filter((g) => g.parent == null)) {
      const p = lay.fields.find((x) => x.field === f.field)!
      const inset = p.w > 12 && p.h > 12 ? 4 : 0
      // rows shrink what is left from its left or top, so only the last row ends at the inner bottom-right corner
      expect(f.x + f.w).toBeCloseTo(p.x + p.w - inset, 6)
      expect(f.y + f.h).toBeCloseTo(p.y + p.h - inset, 6)
    }
  })

  it('lays its emotes out inside it, folding a long tail again, never into a fold of one', () => {
    for (const f of lay.folds) {
      expect(f.n).toBeGreaterThanOrEqual(2)
      for (const t of lay.tiles.filter((x) => x.in === f.key)) expect(inside(t, f)).toBe(true)
      if (f.parent) {
        const p = lay.folds.find((g) => g.key === f.parent)!
        expect(inside(f, p)).toBe(true)
        expect(f.depth).toBe(p.depth + 1)
        expect(f.key).toBe(`${f.field}/${f.depth}`)
      }
      // a fold draws at most the limit of its own before it folds again
      expect(lay.tiles.filter((x) => x.in === f.key).length).toBeLessThanOrEqual(limit)
    }
    // a parent comes before the folds inside it
    lay.folds.forEach((f, i) => { if (f.parent) expect(lay.folds.findIndex((g) => g.key === f.parent)).toBeLessThan(i) })
  })

  it('keeps its rows on a poll (M1 sticky rows), the fold among them', () => {
    expect(lay.memo.tiles.twitch!.flat()).toContain('fold:twitch/1')
    expect(lay.memo.tiles['twitch/1']).toBeTruthy()
    const again = emoteMapLayout(d, 'all', W, H, lay.memo, undefined, SPLIT)
    expect(again.folds.map((f) => [f.key, f.x, f.y, f.w, f.h])).toEqual(lay.folds.map((f) => [f.key, f.x, f.y, f.w, f.h]))
  })

  it('draws every emote when the map has room for them all, and never folds on the Hub', () => {
    const roomy = emoteMapLayout(d, 'all', W, H, null, undefined, SPLIT, 100)
    expect(roomy.folds).toEqual([])
    expect(roomy.tiles.some((t) => t.in)).toBe(false)
    const hub = emoteMapLayout(d, 'all', W, H)
    expect(hub.folds).toEqual([])
    expect(hub.tiles).toHaveLength(400)
    expect(hub.tiles.some((t) => t.in)).toBe(false)
  })

  it('names what it holds', () => {
    expect(foldWhat('twitch')).toBe('Twitch emotes')
    expect(foldWhat('seventv')).toBe('7TV emotes')
    expect(foldWhat('other')).toBe('emotes from other providers')
  })

  it('shows its count, share and "tap to zoom" as its size on screen allows', () => {
    expect(foldFace(140, 80)).toBe(3)
    expect(foldFace(250, 60)).toBe(3)
    expect(foldFace(100, 60)).toBe(2)
    expect(foldFace(140, 70)).toBe(2)
    expect(foldFace(80, 96)).toBe(3)
    expect(foldFace(80, 80)).toBe(2)
    expect(foldFace(50, 30)).toBe(1)
    expect(foldFace(30, 30)).toBe(0)
  })
})

describe('when a fold opens', () => {
  const twitch = lay.folds.find((f) => f.key === 'twitch/1')!

  it('stays shut at 1×, and opens once flown into', () => {
    expect(foldsOpen(lay.folds, MAP_VIEW_1X, W, H).size).toBe(0)
    const into = fieldMapView(twitch, W, H)
    expect(foldsOpen(lay.folds, into, W, H).has('twitch/1')).toBe(true)
  })

  it('opens when asked, with the folds it sits in, and a fold inside stays shut until its own turn', () => {
    const nested = lay.folds.find((f) => f.parent === 'twitch/1')
    const slight = { k: 1.2, tx: 0, ty: 0 }
    if (nested) {
      const open = foldsOpen(lay.folds, slight, W, H, nested.key)
      expect(open.has('twitch/1')).toBe(true)
      expect(open.has(nested.key)).toBe(true)
      expect(foldsOpen(lay.folds, fieldMapView(twitch, W, H), W, H).has(nested.key)).toBe(fieldMapView(twitch, W, H).k >= EMOTE_ZOOM_MAX - 1e-3)
    }
    expect(foldsOpen(lay.folds, slight, W, H, 'twitch/1').has('twitch/1')).toBe(true)
  })

  it('opens what is on screen at the closest zoom, so Find can reach the smallest emote', () => {
    const last = lay.tiles.find((t) => t.a.id === lay.ranked[lay.ranked.length - 1]!.a.id)!
    const k = EMOTE_ZOOM_MAX
    const v = { k, tx: W / 2 - (last.x + last.w / 2) * k, ty: H / 2 - (last.y + last.h / 2) * k }
    const open = foldsOpen(lay.folds, v, W, H)
    expect(open.has(last.in!)).toBe(true)
    // a fold off screen stays shut
    expect(open.has('ffz/1') && open.has('twitch/1')).toBe(false)
  })
})

describe('a big tile’s picture (P3)', () => {
  it('grows with the tile on the Emotes page, up to 128 px, and stays as it was on the Hub', () => {
    expect(tilePic('xl', 300, 260, true)).toBe(128)
    expect(tilePic('xl', 200, 150, true)).toBe(88)
    expect(tilePic('xl', 118, 104, true)).toBe(48)
    expect(tilePic('xl', 300, 260)).toBe(109)
    expect(tilePic('xl', 400, 400)).toBe(112)
  })
})

describe('counted uses (P1) and too little history (P5)', () => {
  it('says how much of chat the top-10 lists hold, in words', () => {
    expect(emoteCoverWords(22)).toBe('about a fifth')
    expect(emoteCoverWords(26)).toBe('about a quarter')
    expect(emoteCoverWords(40)).toBe('about 40%')
    expect(emoteCountedNote({ ...d, cover: 22 })).toBe('Counted: uses in each 6-minute interval’s top 10, about a fifth of all emote uses, so real totals are higher. % = share of what was counted.')
    expect(emoteCountedNote({ ...d, cover: 0 })).toBe('Counted: uses in each 6-minute interval’s top 10, so real totals are higher. % = share of what was counted.')
    expect(emoteCountedNote({ ...d, cover: null })).toBe('Counted: uses in each 6-minute interval’s top 10, so real totals are higher. % = share of what was counted.')
  })

  it('shows "—" instead of a change for an emote in half the window’s intervals or fewer', () => {
    const a = { c1h: 30, pace: 2, isNew: false }
    expect(emoteChange({ ...a, n: 200 }, '24 h', 239).text).not.toBe(EMOTE_CHANGE_UNKNOWN)
    const short = emoteChange({ ...a, n: 119 }, '24 h', 239)
    expect(short.text).toBe(EMOTE_CHANGE_UNKNOWN)
    expect(short.words).toBe('too little history to compare')
    expect(emoteChange({ ...a, n: 120 }, '24 h', 239).text).not.toBe(EMOTE_CHANGE_UNKNOWN)
    // without the counts it reads as before
    expect(emoteChange(a, '24 h').text).not.toBe(EMOTE_CHANGE_UNKNOWN)
  })
})
